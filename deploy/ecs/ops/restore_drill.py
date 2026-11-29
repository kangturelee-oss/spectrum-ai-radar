import argparse
import hashlib
import json
import secrets
import sqlite3
import sys
import tempfile
from contextlib import closing, contextmanager
from http.cookiejar import CookieJar
from pathlib import Path
from threading import Thread
from urllib.request import HTTPCookieProcessor, Request, build_opener

from backup import snapshot

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "backend"))
from server import Server


@contextmanager
def temporary_instance(database):
    with Server("127.0.0.1", 0, str(database)) as server:
        thread = Thread(target=server.serve_forever)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}"
        finally:
            server.shutdown()
            thread.join()


def client(origin):
    opener = build_opener(HTTPCookieProcessor(CookieJar()))

    def request(path, payload=None):
        data = None if payload is None else json.dumps(payload).encode()
        request = Request(origin + path, data=data,
                          headers={"Content-Type": "application/json", "Origin": origin})
        with opener.open(request, timeout=12) as response:
            return json.load(response)

    return request


def content_checks(database):
    queries = {
        "accounts": "SELECT id, username_key, salt, password_hash FROM accounts ORDER BY id",
        "posts": "SELECT id, author, title, body FROM community_posts ORDER BY id",
        "news": "SELECT source, id, seen, data FROM events ORDER BY source, id",
    }
    with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True)) as conn:
        result = {}
        for name, query in queries.items():
            digest = hashlib.sha256()
            count = 0
            for row in conn.execute(query):
                digest.update(repr(row).encode())
                count += 1
            result[name] = (count, digest.digest())
        return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("backup", type=Path)
    args = parser.parse_args()
    username = "restore_" + secrets.token_hex(6)
    credentials = {"username": username, "password": secrets.token_urlsafe(24)}
    with tempfile.TemporaryDirectory(prefix="spectrum-restore-") as temporary:
        folder = Path(temporary)
        restored = folder / "restored.sqlite"
        snapshot(args.backup, restored)
        original = content_checks(args.backup)
        if content_checks(restored) != original:
            raise RuntimeError("Restored production records differ from the backup")
        with temporary_instance(restored) as origin:
            request = client(origin)
            archive = request("/api/archive")
            if not archive["items"]:
                raise RuntimeError("Restored archive is empty")
            account = request("/api/account/register", credentials)["account"]
            post = request("/api/community/post", {
                "owner": account["id"], "title": "SQLite restore drill",
                "body": "Temporary recovery validation.", "domain": "infra",
            })["id"]

        seeded_backup = folder / "seeded-backup.sqlite"
        snapshot(restored, seeded_backup)
        second_restore = folder / "rehearsal.sqlite"
        snapshot(seeded_backup, second_restore)
        with temporary_instance(second_restore) as origin:
            request = client(origin)
            if request("/api/account/login", credentials)["account"] != account:
                raise RuntimeError("Recovered account failed the login check")
            thread = request("/api/community/thread?id=" + str(post))
            if thread["post"]["body"] != "Temporary recovery validation.":
                raise RuntimeError("Recovered post differs from the original")
            result = request("/api/archive")
            if result["total"] != archive["total"] or result["items"][0]["id"] != archive["items"][0]["id"]:
                raise RuntimeError("Recovered archive differs from the original")
        print(json.dumps({
            "production_records_verified": {name: value[0] for name, value in original.items()},
            "archive_records_served": archive["total"],
            "temporary_fixture_login": "passed",
            "temporary_fixture_post": "passed",
        }), flush=True)


if __name__ == "__main__":
    main()
