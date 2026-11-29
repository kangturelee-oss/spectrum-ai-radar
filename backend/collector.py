import json
import os
import socket
import sqlite3
import ssl
import threading
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import contextmanager
from functools import partial
from urllib.error import HTTPError, URLError

from archive import day_stamp, window
from sources import (
    ARXIV_FEEDS, DOMAINS, FEEDS, JOURNALS, KINDS, REPOS, SourcePayloadError,
    read_arxiv, read_curated_papers, read_feed, read_journal, read_releases, read_stars,
)

DAY = 86400000
PREFERENCE = {"journal": 0, "proceedings": 1, "preprint": 2, "release": 3, "official": 4, "analysis": 5, "social": 6}
GITHUB_TOKEN = os.getenv("GITHUB_TOKEN", "")
STAR_SECONDS = 180 if GITHUB_TOKEN else 900
GITHUB_HEADERS = {"Accept": "application/vnd.github+json"}
if GITHUB_TOKEN:
    GITHUB_HEADERS["Authorization"] = "Bearer " + GITHUB_TOKEN


def now_ms():
    return round(time.time() * 1000)


def source_error(error):
    if isinstance(error, HTTPError):
        detail = {401: "需要认证", 403: "访问受限", 404: "来源不存在", 429: "请求过多"}.get(error.code)
        return f"HTTP {error.code}" + (f" · {detail}" if detail else "")
    if isinstance(error, URLError):
        error = error.reason
    if isinstance(error, TimeoutError):
        return "请求超时"
    if isinstance(error, socket.gaierror):
        return "DNS 解析失败"
    if isinstance(error, ssl.SSLError):
        return "TLS 连接或证书校验失败"
    if isinstance(error, ConnectionRefusedError):
        return "来源拒绝连接"
    if isinstance(error, ConnectionError):
        return "连接中断"
    if isinstance(error, ET.ParseError):
        return "来源 XML 格式无效"
    if isinstance(error, json.JSONDecodeError):
        return "来源 JSON 格式无效"
    if isinstance(error, SourcePayloadError):
        return str(error)
    if isinstance(error, OSError) and error.errno is not None:
        return f"网络请求失败 · errno {error.errno}"
    return f"读取失败 · {type(error).__name__}"


class Collector:
    def __init__(self, db):
        self.db = db
        self.wake = threading.Event()
        self.pool = ThreadPoolExecutor(max_workers=7, thread_name_prefix="feed")
        self.tasks = {}
        for spec in FEEDS:
            self.tasks[spec[0]] = (spec[1], spec[2], 3600 if spec[2] in {"journal", "preprint", "proceedings"} else 1800, partial(read_feed, spec))
        for spec in JOURNALS:
            self.tasks[spec[0]] = (spec[1], "journal", 7200, partial(read_journal, spec))
        self.tasks["hf-papers"] = ("Hugging Face Daily Papers", "preprint", 3600, read_curated_papers)
        for repo in ("huggingface/transformers", "pytorch/pytorch", "vllm-project/vllm", "comfyanonymous/ComfyUI",
                     "microsoft/qlib", "AI4Finance-Foundation/FinRL", "carson-katri/dream-textures"):
            self.tasks["releases:" + repo] = (REPOS[repo][0] + " Releases", "release", 3600, partial(read_releases, repo, GITHUB_HEADERS))
        for repo, (label, _) in REPOS.items():
            self.tasks["stars:" + repo] = (label, "github", STAR_SECONDS, partial(read_stars, repo, GITHUB_HEADERS))
        for spec in ARXIV_FEEDS:
            self.tasks[spec[0]] = (spec[1], spec[2], 3600, partial(read_arxiv, spec))
        with self.connect() as db:
            db.executescript("""
                PRAGMA journal_mode=WAL;
                CREATE TABLE IF NOT EXISTS status (
                    id TEXT PRIMARY KEY, checked INTEGER NOT NULL, ok INTEGER, count INTEGER, error TEXT
                );
                CREATE TABLE IF NOT EXISTS events (
                    source TEXT NOT NULL, id TEXT NOT NULL, seen INTEGER NOT NULL, data TEXT NOT NULL,
                    PRIMARY KEY (source, id)
                );
                CREATE TABLE IF NOT EXISTS stars (
                    repo TEXT NOT NULL, stamp INTEGER NOT NULL, count INTEGER NOT NULL,
                    PRIMARY KEY (repo, stamp)
                );
            """)

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.db, timeout=12)
        try:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys = ON")
            with db:
                yield db
        finally:
            db.close()

    def start(self):
        threading.Thread(target=self.run, name="source-collector", daemon=True).start()

    def run(self):
        while True:
            self.wake.clear()
            try:
                self.collect_due()
            except Exception as error:
                print("Collector storage error:", type(error).__name__, flush=True)
            self.wake.wait(20)

    def collect_due(self):
        with self.connect() as db:
            checks = {row["id"]: row for row in db.execute("SELECT * FROM status")}
        now = now_ms()
        due = {}
        for key, (_, kind, interval, reader) in self.tasks.items():
            check = checks.get(key)
            retry = 600 if key.startswith("arxiv-") and check and check["error"] else interval
            if check and now - check["checked"] < retry * 1000:
                continue
            due[self.pool.submit(reader)] = (key, kind)
        for future in as_completed(due):
            key, kind = due[future]
            seen = now_ms()
            try:
                records = future.result()
            except Exception as error:
                with self.connect() as db:
                    db.execute("""INSERT INTO status VALUES (?, ?, NULL, 0, ?)
                        ON CONFLICT(id) DO UPDATE SET checked=excluded.checked,error=excluded.error""",
                        (key, seen, source_error(error)))
                continue
            with self.connect() as db:
                if kind == "github":
                    db.execute("INSERT OR REPLACE INTO stars(repo,count,stamp) VALUES(?,?,?)", records)
                    count = 1
                else:
                    count = len(records)
                    db.executemany("INSERT OR REPLACE INTO events VALUES(?, ?, ?, ?)", (
                        (key, record["id"], seen, json.dumps(record, ensure_ascii=False)) for record in records
                    ))
                db.execute("INSERT OR REPLACE INTO status VALUES (?, ?, ?, ?, NULL)", (key, seen, seen, count))
        if due:
            with self.connect() as db:
                db.execute("""DELETE FROM events WHERE seen < ? AND
                    CAST(json_extract(data,'$.stamp') AS INTEGER) < ?""", (now - 2 * DAY, day_stamp(window()[0])))
                db.execute("DELETE FROM stars WHERE stamp < ?", (now - 30 * DAY,))

    def catalogue(self):
        result = {}
        with self.connect() as db:
            rows = db.execute("SELECT data,seen FROM events WHERE source NOT GLOB 'archive:*' ORDER BY seen DESC")
            for row in rows:
                item = json.loads(row["data"])
                item["collectedAt"] = row["seen"]
                previous = result.get(item["id"])
                if not previous:
                    result[item["id"]] = item
                    continue
                if PREFERENCE[item["kind"]] < PREFERENCE[previous["kind"]]:
                    item, previous = previous, item
                    result[previous["id"]] = previous
                previous["summary"] = previous["summary"] or item["summary"]
                previous["stamp"] = previous["stamp"] or item["stamp"]
                previous["domains"] = sorted(set(previous["domains"] + item["domains"]))
                known_links = {previous["url"], *(r["url"] for r in previous["links"])}
                for link in [{"title": item["source"], "url": item["url"]}, *item["links"]]:
                    if link["url"] not in known_links and len(previous["links"]) < 7:
                        previous["links"].append(link)
                        known_links.add(link["url"])
        return result

    def star_records(self):
        records = []
        with self.connect() as db:
            for repo, (label, domain) in REPOS.items():
                rows = db.execute("SELECT stamp,count FROM stars WHERE repo=? ORDER BY stamp DESC LIMIT 2", (repo,)).fetchall()
                if not rows:
                    continue
                latest = rows[0]
                before = db.execute(
                    "SELECT count,stamp FROM stars WHERE repo=? AND stamp<=? ORDER BY stamp DESC LIMIT 1",
                    (repo, latest["stamp"] - DAY),
                ).fetchone()
                records.append({
                    "id": "stars:" + repo, "title": label, "repo": repo, "kind": "github", "source": "GitHub",
                    "url": "https://github.com/" + repo, "stamp": latest["stamp"], "domains": [domain],
                    "summary": "GitHub 仓库收藏量采样。" if len(rows) > 1 else "已建立首个星标快照，新增历史采样后计算净变化。",
                    "stars": latest["count"], "previousStamp": rows[1]["stamp"] if len(rows)>1 else None,
                    "delta": latest["count"] - rows[1]["count"] if len(rows)>1 else None,
                    "delta24h": latest["count"] - before["count"] if before else None,
                    "baseline24h": before["stamp"] if before else None,
                    "links": [{"title":"仓库星标列表", "url":"https://github.com/" + repo + "/stargazers"}],
                })
        return sorted(records, key=lambda r: (r["delta24h"] is not None, r["delta24h"] or 0, r["delta"] or 0, r["stars"]), reverse=True)

    def source_status(self):
        with self.connect() as db:
            statuses = {row["id"]: dict(row) for row in db.execute("SELECT * FROM status")}
        return [
            {"id":key,"name":name,"kind":kind,"interval":interval,**statuses.get(key,{})}
            for key,(name,kind,interval,_) in self.tasks.items()
        ]

    def read(self):
        return {
            "items": sorted(self.catalogue().values(), key=lambda r:r["stamp"], reverse=True),
            "stars": self.star_records(), "sources": self.source_status(), "domains": DOMAINS, "kinds": KINDS,
            "starInterval": STAR_SECONDS,
        }

    def select(self, ids):
        catalogue = self.catalogue()
        if any(key.startswith("stars:") for key in ids):
            catalogue.update((record["id"], record) for record in self.star_records())
        return [catalogue[key] for key in ids if key in catalogue]
