import argparse
import json
import os
import re
import secrets
import threading
import time
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import huawei_maas
from accounts import ACCOUNT_LIFETIME, AccountError, Accounts, profile_data
from archive import Archive
from collector import Collector, now_ms
from community import Community, number
from radar import AUTO_INTERVAL, MAX_RANK_ITEMS, PRESETS, Radar, ranking_key, resolve_profile
from sources import DOMAINS

SITE = Path(__file__).resolve().parent.parent
STATIC_FILES = {"index.html", "app.js", "account-client.js", "events.js", "i18n.js", "events-en.js", "workspace.js", "community.js", "community.css", "style.css", "motion.js", "spectrum-wave.jpg", "favicon.ico"}
BODY_LIMIT = 16000
SESSION_LIFETIME = 6 * 3600
ACCOUNT_COOKIE = "spectrum_account"
MODEL_COOKIE = "spectrum_model"


def https_origin(value):
    try:
        url = urlsplit(value)
        if re.fullmatch(r"[a-z0-9][a-z0-9.-]*(?::[0-9]{1,5})?", url.netloc) and value == f"https://{url.netloc}":
            if url.port is None or url.port > 0:
                return value
    except ValueError:
        pass
    raise argparse.ArgumentTypeError("expected an HTTPS origin, such as https://spectrum.example.com")


class Server(ThreadingHTTPServer):
    def __init__(self, host, port, database, public_origin=None):
        super().__init__((host, port), Handler)
        self.public_origin = public_origin
        self.public_host = urlsplit(public_origin).netloc if public_origin else None
        self.collector = Collector(database)
        self.accounts = Accounts(self.collector.connect)
        self.archive = Archive(self.collector.connect)
        self.community = Community(self.collector.connect)
        self.radar = Radar(self.collector)
        self.sessions = {}
        self.lock = threading.Lock()

    def session(self, session_id):
        with self.lock:
            now = time.monotonic()
            for key in [key for key,value in self.sessions.items() if now - value["at"] > SESSION_LIFETIME and not value["busy"]]:
                del self.sessions[key]
            settings = self.sessions.get(session_id)
            if settings:
                settings["at"] = now
            return settings

    def save_config(self, config, owner):
        with self.lock:
            token = secrets.token_urlsafe(24)
            self.sessions[token] = {
                "config": config, "owner": owner, "at": time.monotonic(), "busy": False,
                "last": float("-inf"), "verified": False, "rank_key": None, "results": {},
            }
            return token


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(SITE), **kwargs)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def json_response(self, data, status=200, cookies=()):
        payload = json.dumps(data, ensure_ascii=False, allow_nan=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        for cookie in cookies:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        if self.command != "HEAD":
            try:
                self.wfile.write(payload)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def valid_host(self):
        if self.server.public_host:
            return (self.headers.get("Host") == self.server.public_host
                    and self.headers.get("X-Forwarded-Proto") == "https")
        _, port = self.server.server_address
        return self.headers.get("Host") in {f"127.0.0.1:{port}", f"localhost:{port}"}

    def cookie_header(self, name, token="", max_age=0):
        secure = "; Secure" if self.server.public_origin else ""
        return f"{name}={token}; HttpOnly; SameSite=Strict; Path=/; Max-Age={max_age}{secure}"

    def cookie_value(self, name):
        try:
            cookie = SimpleCookie(self.headers.get("Cookie", ""))
            return cookie[name].value if name in cookie else ""
        except ValueError:
            return ""

    def account(self):
        return self.server.accounts.session_account(self.cookie_value(ACCOUNT_COOKIE))

    def account_owner(self):
        account = self.account()
        return account["id"] if account else None

    def clear_model_session(self):
        with self.server.lock:
            self.server.sessions.pop(self.cookie_value(MODEL_COOKIE), None)
        return self.cookie_header(MODEL_COOKIE)

    def model_session(self):
        session = self.server.session(self.cookie_value(MODEL_COOKIE))
        if session and session["owner"] != self.account_owner():
            return None
        return session

    def do_GET(self):
        if not self.valid_host():
            return self.json_response({"error":"请从站点配置的地址访问。"}, 403)
        url = urlsplit(self.path)
        path = url.path
        if path == "/api/account":
            return self.json_response(self.server.accounts.public_account(self.account()))
        if path == "/api/account/notes":
            account = self.account()
            if account is None:
                return self.json_response({"code":"sign_in_required"}, 401)
            try:
                fields = parse_qs(url.query)
                expected = fields.get("owner", [None])[0]
                if expected is not None and expected != str(account["id"]):
                    raise AccountError("account_changed", 409)
                event_id = fields.get("event", [""])[0]
                return self.json_response(self.server.accounts.notes(account, event_id))
            except AccountError as error:
                return self.json_response({"code":error.code}, error.status)
        if path == "/api/feed":
            return self.json_response(self.server.collector.read())
        if path == "/api/archive" or path.startswith("/api/community/"):
            fields = {key: values[0] for key, values in parse_qs(url.query).items()}
            try:
                if path == "/api/archive":
                    return self.json_response(self.server.archive.get(fields))
                return self.community_get(path, fields)
            except AccountError as error:
                return self.json_response({"code":error.code}, error.status)
        if path == "/api/model":
            session = self.model_session()
            model = session["config"] if session else {}
            state = {"provider":huawei_maas.PROVIDER,"configured":bool(session),"verified":bool(session and session["verified"]),"model":model.get("model"),"region":model.get("region")}
            return self.json_response(state)
        if path == "/" or path[1:] in STATIC_FILES or re.fullmatch(r"/vendor/(?:[a-zA-Z0-9-]+/)*[a-zA-Z0-9][a-zA-Z0-9._-]*", path):
            if path == "/":
                self.path = "/index.html"
            return super().do_GET()
        return self.json_response({"error":"找不到该页面。"}, 404)

    do_HEAD = do_GET

    def read_body(self):
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 < size <= BODY_LIMIT or self.headers.get_content_type() != "application/json":
            raise ValueError("请求内容大小或格式无效。")
        data = json.loads(self.rfile.read(size))
        if not isinstance(data, dict):
            raise ValueError("请求格式无效。")
        return data

    def do_POST(self):
        origin = self.headers.get("Origin")
        expected = self.server.public_origin or "http://" + self.headers.get("Host", "")
        origin_required = self.server.public_origin is not None
        if not self.valid_host() or ((origin_required or origin) and origin != expected):
            return self.json_response({"error":"请求必须来自本站页面。"}, 403)
        path = urlsplit(self.path).path
        if path == "/api/refresh":
            self.server.collector.wake.set()
            return self.json_response({"ok":True}, 202)
        try:
            data = self.read_body()
            if path.startswith("/api/account/"):
                return self.account_post(path, data)
            if path.startswith("/api/community/"):
                return self.community_post(path, data)
            if path == "/api/model":
                owner = self.account_owner()
                self.check_owner(data, owner)
                settings = huawei_maas.config(data)
                self.clear_model_session()
                session = self.server.save_config(settings, owner)
                return self.json_response(
                    {"provider":huawei_maas.PROVIDER,"configured":True,"verified":False,"model":settings["model"],"region":settings["region"]},
                    cookies=(self.cookie_header(MODEL_COOKIE, session, SESSION_LIFETIME),),
                )
            if path == "/api/model/forget":
                self.check_owner(data, self.account_owner())
                return self.json_response({"ok":True}, cookies=(self.clear_model_session(),))
            if path == "/api/radar":
                account = self.account()
                self.check_owner(data, account["id"] if account else None)
                return self.json_response(self.radar_view(data, account))
            if path == "/api/rank":
                self.rank(data)
                return
        except AccountError as error:
            return self.json_response({"code":error.code}, error.status)
        except huawei_maas.BadConfiguration as error:
            return self.json_response({"error":str(error)}, 400)
        except ValueError:
            return self.json_response({"error":"画像或资讯请求格式无效。"}, 400)
        return self.json_response({"error":"找不到该功能。"},404)

    def community_get(self, path, fields):
        community = self.server.community
        action = path.removeprefix("/api/community/")
        if action == "circles":
            return self.json_response(community.circles(fields))
        if action in {"posts", "questions"}:
            if action == "questions":
                account = self.account()
                choice = fields.get("choice")
                if choice and (account or choice in PRESETS):
                    profile, _ = resolve_profile({"choice": choice}, account)
                    fields["domains"] = ",".join(profile["domains"])
            return self.json_response(community.posts(fields, questions=action == "questions"))
        if action == "updates":
            return self.json_response(community.updates(number(fields.get("after"))))
        if action == "thread":
            return self.json_response(community.thread(number(fields.get("id")), self.account_owner(), number(fields.get("offset"))))
        if action == "reputation":
            return self.json_response(community.reputation(self.account_owner()))
        raise AccountError("community_not_found", 404)

    def community_post(self, path, data):
        viewer = self.account_owner()
        if viewer is None:
            raise AccountError("sign_in_required", 401)
        self.check_owner(data, viewer)
        community = self.server.community
        action = path.removeprefix("/api/community/")
        if action == "circle":
            return self.json_response(community.create_circle(data, viewer, now_ms()), 201)
        if action == "post":
            return self.json_response(community.create_post(data, viewer, now_ms()), 201)
        if action == "reply":
            return self.json_response(community.reply(data, viewer, now_ms()), 201)
        if action == "rate":
            return self.json_response(community.rate(data, viewer))
        raise AccountError("community_not_found", 404)

    def account_post(self, path, data):
        accounts = self.server.accounts
        token = self.cookie_value(ACCOUNT_COOKIE)
        if path == "/api/account/logout":
            accounts.logout(token)
            return self.json_response({"account":None},
                                      cookies=(self.cookie_header(ACCOUNT_COOKIE), self.clear_model_session()))
        if path in {"/api/account/register", "/api/account/login"}:
            registering = path.endswith("/register")
            fresh = accounts.authenticate(data, registering=registering, old_token=token)
            return self.json_response(accounts.public_account(accounts.session_account(fresh)), 201 if registering else 200,
                                      cookies=(self.cookie_header(ACCOUNT_COOKIE, fresh, ACCOUNT_LIFETIME), self.clear_model_session()))
        account = self.account()
        if account is None:
            raise AccountError("sign_in_required", 401)
        self.check_owner(data, account["id"])
        if path == "/api/account/profile":
            return self.json_response(accounts.save_profile(account, data))
        if path == "/api/account/notes":
            if not isinstance(data.get("note"), str):
                raise AccountError("invalid_note")
            return self.json_response(accounts.notes(account, data.get("event"), data["note"]), 201)
        return self.json_response({"error":"找不到该功能。"}, 404)

    @staticmethod
    def check_owner(data, owner):
        if "owner" in data and (data["owner"] != owner or type(data["owner"]) is not type(owner)):
            raise AccountError("account_changed", 409)

    def radar_view(self, data, account):
        profile, automatic = resolve_profile(data, account)
        locale = "en" if data.get("locale") == "en" else "zh-CN"
        session = self.model_session()
        results, ready = {}, False
        if session:
            with self.server.lock:
                if session["rank_key"] == ranking_key(profile, locale):
                    results = session["results"].copy()
                ready = automatic and not session["busy"] and time.monotonic() - session["last"] >= AUTO_INTERVAL
        return self.server.radar.view(data, profile, results, ready)

    def rank(self, data):
        account = self.account()
        self.check_owner(data, account["id"] if account else None)
        session = self.model_session()
        if not session:
            return self.json_response({"error":"请在站点页面配置华为云 MaaS API Key。"}, 412)
        model = session["config"]
        locale = "en" if data.get("locale") == "en" else "zh-CN"
        legacy = "ids" in data
        automatic = not legacy and data.get("automatic") is True
        if legacy:
            profile = profile_data(data.get("profile"))
            ids = data["ids"]
            if not isinstance(ids, list) or not 0 < len(ids) <= MAX_RANK_ITEMS or any(
                not isinstance(key, str) or len(key) > 240 for key in ids
            ):
                return self.json_response({"error":"资讯选择无效。"}, 400)
            items = self.server.collector.select(list(dict.fromkeys(ids)))
            if not items:
                return self.json_response({"error":"目前没有可用于排序的已同步资讯。"}, 409)
        else:
            profile, allowed = resolve_profile(data, account)
            if data.get("mode") == "cases":
                return self.json_response({"error":"资讯选择无效。"}, 400)
            if automatic and not allowed:
                return self.json_response({"skip": "disabled"})
            eligible, _, _ = self.server.radar.records(data, profile)
        key = ranking_key(profile, locale)
        with self.server.lock:
            now = time.monotonic()
            if automatic and now - session["last"] < AUTO_INTERVAL:
                return self.json_response({"skip": "cooldown"})
            if session["busy"] or now - session["last"] < 12:
                return self.json_response({"error":"刚请求过排序，请稍等几秒再试。"}, 429)
            if not legacy:
                known = session["results"] if session["rank_key"] == key else {}
                items = self.server.radar.candidates(eligible, known, profile, 10 if automatic else MAX_RANK_ITEMS)
                if not items or automatic and len(items) < 3:
                    return self.json_response({"skip": "no_candidates"})
            session["busy"], session["last"] = True, now
        try:
            model_profile = {**profile, "domains": [DOMAINS[field] for field in profile["domains"] if field in DOMAINS]}
            result = huawei_maas.rank(model, model_profile, items, locale=locale)
            with self.server.lock:
                session["verified"] = True
                if not legacy:
                    previous = session["results"] if session["rank_key"] == key else {}
                    session["rank_key"] = key
                    session["results"] = dict(list({**previous, **result}.items())[-2000:])
            reply = {"provider": huawei_maas.PROVIDER, "model": model["model"]}
            if legacy:
                reply["results"] = result
            else:
                reply["view"] = self.radar_view(data, account)
            return self.json_response(reply)
        except huawei_maas.ModelError as error:
            return self.json_response({"error":str(error)}, 502)
        finally:
            with self.server.lock:
                session["busy"] = False


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--public-origin", type=https_origin, help="HTTPS origin served by a local reverse proxy")
    parser.add_argument("--no-collection", action="store_true", help="serve an existing database without background imports")
    parser.add_argument("--db", type=Path, default=Path.home()/".local"/"share"/"spectrum-radar"/"radar.sqlite")
    args = parser.parse_args()
    os.umask(0o077)
    args.db.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with args.db.open("ab") as database:
        os.fchmod(database.fileno(), 0o600)
    with Server("127.0.0.1", args.port, str(args.db), args.public_origin) as server:
        if not args.no_collection:
            server.collector.start()
            server.archive.start()
        origin = args.public_origin or f"http://127.0.0.1:{server.server_port}"
        print(f"Spectrum Radar · {origin}/", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
