import hashlib
import hmac
import json
import secrets
import sqlite3
import threading
import time
import unicodedata
from collections import deque

from sources import DOMAINS

ACCOUNT_LIFETIME = 7 * 24 * 3600
PROFILE_CHOICES = {"tf", "pt", "ops", "custom"}
PROFILE_FIELDS = {"role": 120, "tools": 420, "goals": 520, "exclude": 280}


class AccountError(Exception):
    def __init__(self, code, status=400):
        super().__init__(code)
        self.code = code
        self.status = status


def profile_data(raw):
    if not isinstance(raw, dict):
        raise ValueError("画像格式无效")
    profile = {
        key: str(raw.get(key) or "").strip()[:limit]
        for key, limit in PROFILE_FIELDS.items()
    }
    fields = raw.get("domains", [])
    if not isinstance(fields, list):
        raise ValueError("关注领域格式无效")
    profile["domains"] = [field for field in fields if isinstance(field, str)][:12]
    if not any(profile.values()):
        raise ValueError("请先填写技术栈、目标或关注领域")
    return profile


def normalize_username(value):
    if not isinstance(value, str):
        return ""
    return unicodedata.normalize("NFKC", value).strip()


def password_digest(password, salt):
    # scrypt with N=2^15, r=8, p=3. Each account has its own random salt.
    return hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**15, r=8, p=3, maxmem=64*1024*1024)


def token_digest(token):
    return hashlib.sha256(token.encode("utf-8")).digest()


class Accounts:
    def __init__(self, connect):
        self.connect = connect
        self.auth_jobs = threading.BoundedSemaphore(3)
        self.rate_lock = threading.Lock()
        self.attempts = deque()
        self.dummy_salt = secrets.token_bytes(16)
        with self.connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS accounts (
                    id INTEGER PRIMARY KEY,
                    username TEXT NOT NULL,
                    username_key TEXT NOT NULL UNIQUE,
                    salt BLOB NOT NULL,
                    password_hash BLOB NOT NULL,
                    profile TEXT,
                    profile_choice TEXT NOT NULL DEFAULT 'tf'
                );
                CREATE TABLE IF NOT EXISTS account_sessions (
                    token_hash BLOB PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                    expires_at INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS account_notes (
                    id INTEGER PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                    event_id TEXT NOT NULL,
                    body TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS account_notes_owner ON account_notes(user_id, event_id, id);
            """)

    def session_account(self, token):
        if not token or len(token) > 100:
            return None
        with self.connect() as db:
            return db.execute("""
                SELECT accounts.id, username, profile, profile_choice
                FROM account_sessions JOIN accounts ON accounts.id = account_sessions.user_id
                WHERE token_hash = ? AND expires_at > ?
            """, (token_digest(token), int(time.time()))).fetchone()

    def authenticate(self, data, *, registering, old_token):
        username = normalize_username(data.get("username"))
        password = data.get("password")
        if not 3 <= len(username) <= 32 or not all(c.isalnum() or c in "_-" for c in username):
            raise AccountError("invalid_username" if registering else "invalid_credentials", 400 if registering else 401)
        try:
            valid_password = isinstance(password, str) and 0 < len(password.encode("utf-8")) <= 512 and len(password) <= 128
        except UnicodeEncodeError:
            valid_password = False
        if not valid_password or (registering and len(password) < 15):
            raise AccountError("invalid_password" if registering else "invalid_credentials", 400 if registering else 401)
        with self.rate_lock:
            now = time.monotonic()
            while self.attempts and now - self.attempts[0] >= 60:
                self.attempts.popleft()
            if len(self.attempts) >= 16 or not self.auth_jobs.acquire(blocking=False):
                raise AccountError("auth_throttled", 429)
            self.attempts.append(now)

        try:
            key = username.casefold()
            if registering:
                salt = secrets.token_bytes(16)
                digest = password_digest(password, salt)
                with self.connect() as db:
                    try:
                        cursor = db.execute("INSERT INTO accounts (username, username_key, salt, password_hash) VALUES (?, ?, ?, ?)",
                                            (username, key, salt, digest))
                    except sqlite3.IntegrityError:
                        raise AccountError("username_taken", 409) from None
                    return self.issue_session(db, cursor.lastrowid, old_token)

            with self.connect() as db:
                record = db.execute("SELECT id, salt, password_hash FROM accounts WHERE username_key = ?", (key,)).fetchone()
            actual = password_digest(password, record["salt"] if record else self.dummy_salt)
            expected = record["password_hash"] if record else bytes(len(actual))
            if not hmac.compare_digest(actual, expected) or record is None:
                raise AccountError("invalid_credentials", 401)
            with self.connect() as db:
                return self.issue_session(db, record["id"], old_token)
        finally:
            self.auth_jobs.release()

    def issue_session(self, db, user_id, old_token):
        now = int(time.time())
        token = secrets.token_urlsafe(32)
        db.execute("DELETE FROM account_sessions WHERE expires_at <= ?", (now,))
        if old_token and len(old_token) <= 100:
            db.execute("DELETE FROM account_sessions WHERE token_hash = ?", (token_digest(old_token),))
        db.execute("INSERT INTO account_sessions VALUES (?, ?, ?)", (token_digest(token), user_id, now + ACCOUNT_LIFETIME))
        return token

    def logout(self, token):
        if token and len(token) <= 100:
            with self.connect() as db:
                db.execute("DELETE FROM account_sessions WHERE token_hash = ?", (token_digest(token),))

    @staticmethod
    def public_account(record):
        if record is None:
            return {"account": None}
        return {
            "account": {"id": record["id"], "username": record["username"]},
            "profile": json.loads(record["profile"]) if record["profile"] else None,
            "choice": record["profile_choice"],
        }

    def save_profile(self, account, data):
        choice = data.get("choice")
        if not isinstance(choice, str) or choice not in PROFILE_CHOICES:
            raise AccountError("invalid_profile")
        if "profile" in data:
            try:
                raw = data["profile"]
                profile = profile_data(raw)
                profile["domains"] = list(dict.fromkeys(item for item in profile["domains"] if item in DOMAINS))
                profile["auto"] = raw.get("auto") is True
                if not any(profile[key] for key in ("role", "tools", "goals", "domains")):
                    raise ValueError
            except ValueError:
                raise AccountError("invalid_profile") from None
        else:
            profile = json.loads(account["profile"]) if account["profile"] else None
        if choice == "custom" and not profile:
            raise AccountError("invalid_profile")
        with self.connect() as db:
            if "profile" in data:
                db.execute("UPDATE accounts SET profile = ?, profile_choice = ? WHERE id = ?",
                           (json.dumps(profile, ensure_ascii=False), choice, account["id"]))
            else:
                db.execute("UPDATE accounts SET profile_choice = ? WHERE id = ?", (choice, account["id"]))
        return {"profile": profile, "choice": choice}

    def notes(self, account, event_id, new_note=None):
        if not isinstance(event_id, str) or not 1 <= len(event_id) <= 240:
            raise AccountError("invalid_note")
        if new_note is not None:
            if not isinstance(new_note, str) or not 1 <= len(new_note.strip()) <= 600:
                raise AccountError("invalid_note")
            new_note = new_note.strip()
        with self.connect() as db:
            if new_note is not None:
                db.execute("INSERT INTO account_notes (user_id, event_id, body) VALUES (?, ?, ?)",
                           (account["id"], event_id, new_note))
            rows = db.execute("SELECT body FROM account_notes WHERE user_id = ? AND event_id = ? ORDER BY id",
                              (account["id"], event_id))
            return {"notes": [row["body"] for row in rows]}
