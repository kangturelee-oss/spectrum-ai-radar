import calendar
import json
import re
import threading
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from zoneinfo import ZoneInfo

from sources import AI, DOMAINS, KINDS, arxiv_page, fetch, fetch_json, item, timestamp

LOCAL = ZoneInfo("Asia/Kuala_Lumpur")
DAY = 86_400_000
PAGE = 36
WEEK = timedelta(days=7)

JOURNAL_ARCHIVES = [
    ("jair", "JAIR", "1076-9757", "models"),
    ("pami", "IEEE TPAMI", "0162-8828", "vision"),
    ("nature", "Nature Machine Intelligence", "2522-5839", "models"),
    ("artint", "Artificial Intelligence", "0004-3702", "models"),
    ("ijcv", "International Journal of Computer Vision", "0920-5691", "vision"),
    ("robotics", "Science Robotics", "2470-9476", "robotics"),
    ("digitalmedicine", "npj Digital Medicine", "2398-6352", "health"),
]
ARXIV_QUERY = """(cat:cs.AI OR cat:cs.LG OR cat:cs.CL OR cat:cs.CV OR cat:cs.RO OR cat:stat.ML OR (
    (cat:cs.GR OR cat:q-fin.* OR cat:q-bio.QM OR cat:cs.SD OR cat:eess.AS OR cat:cs.CY OR cat:cs.SE OR cat:cs.DC)
    AND (abs:"machine learning" OR abs:neural OR abs:"language model" OR abs:diffusion
    OR abs:"neural rendering" OR abs:"gaussian splatting" OR abs:"artificial intelligence")))"""
HN_SEARCH = ("machine learning", "LLM", "AI agent", "Blender AI", "quant trading AI", "AI robotics")

def window():
    today = datetime.now(LOCAL).date()
    year, month = divmod(today.year * 12 + today.month - 4, 12)
    month += 1
    start = date(year, month, min(today.day, calendar.monthrange(year, month)[1]))
    return start, today


def day_stamp(day):
    return int(datetime(day.year, day.month, day.day, tzinfo=LOCAL).timestamp() * 1000)


def ms():
    return time.time_ns() // 1_000_000


def arxiv_windows(start, today):
    first = start - timedelta(days=1)
    first -= timedelta(days=first.weekday())
    end = today + timedelta(days=1)
    ranges = []
    while first < end:
        boundary = min(first + WEEK, end)
        ranges.append((first, boundary))
        first = boundary
    return ranges[::-1]


def arxiv_pages(start, end):
    # Weekly UTC slices keep the API query below its total result cap.
    last = end - timedelta(days=1)
    query = " ".join(ARXIV_QUERY.split()) + f" AND submittedDate:[{start:%Y%m%d}0000 TO {last:%Y%m%d}2359]"
    offset, size = 0, 800
    while True:
        total, rows = arxiv_page(query, offset=offset, size=size)
        yield [record for title, summary, url, stamp in rows if stamp and
               (record := item(title, summary, url, stamp, "arXiv", "preprint"))]
        offset += len(rows)
        if offset >= total:
            return


def journal_pages(spec, start, end):
    _, name, issn, domain = spec
    cursor, size = "*", 100
    while cursor:
        params = urlencode({"filter":f"type:journal-article,from-pub-date:{start},until-pub-date:{end}", "rows":size,
                            "select":"DOI,title,published-online,published,abstract,subject", "cursor":cursor})
        try:
            message = fetch_json(f"https://api.crossref.org/journals/{issn}/works?{params}", timeout=22)["message"]
        except HTTPError as error:
            if error.code != 429:
                raise
            alternative = params.replace("filter=", f"filter=issn%3A{issn}%2C", 1)
            message = fetch_json(f"https://api.crossref.org/works?{alternative}", timeout=22)["message"]
        works = message["items"]
        results = []
        for work in works:
            title = (work.get("title") or [""])[0]
            summary = work.get("abstract")
            if domain == "health" and not AI.search(title + " " + str(summary or "")):
                continue
            stamp = timestamp((work.get("published-online") or work.get("published") or {}).get("date-parts", [[]])[0])
            record = item(title, summary, "https://doi.org/" + work["DOI"], stamp, name, "journal", domain)
            if record and day_stamp(start) <= stamp < day_stamp(end + timedelta(days=1)):
                results.append(record)
        yield results
        next_cursor = message.get("next-cursor")
        if len(works) < size or not next_cursor:
            break
        cursor = next_cursor


def hn_pages(query, start, end):
    page = 0
    while True:
        params = urlencode({"query":query, "tags":"story", "hitsPerPage":100, "page":page,
                            "numericFilters":f"created_at_i>={day_stamp(start)//1000},created_at_i<{day_stamp(end+timedelta(days=1))//1000}"})
        response = fetch_json("https://hn.algolia.com/api/v1/search_by_date?" + params, timeout=18)
        if page == 0 and response["nbHits"] > response["nbPages"] * 100 and start < end:
            midpoint = start + (end - start) // 2
            yield from hn_pages(query, midpoint + timedelta(days=1), end)
            yield from hn_pages(query, start, midpoint)
            return
        yield [record for row in response["hits"]
               if (record := item(row.get("title"), row.get("story_text"), row.get("url") or
                                  f"https://news.ycombinator.com/item?id={row['objectID']}",
                                  timestamp(row.get("created_at")), "Hacker News", "analysis", links=[
                                      ("Hacker News discussion", f"https://news.ycombinator.com/item?id={row['objectID']}")]))]
        page += 1
        if page >= response["nbPages"]:
            break


def acl_pages(conference, year, start, end):
    collection = f"{year}.{conference}"
    root = ET.fromstring(fetch(f"https://raw.githubusercontent.com/acl-org/acl-anthology/master/data/xml/{collection}.xml", timeout=25))
    batch = []
    for volume in root.findall("volume"):
        month = (volume.findtext("meta/month") or "").split()
        if not month or month[0] not in calendar.month_name:
            continue
        month_number = list(calendar.month_name).index(month[0])
        if date(year, month_number, 1) > end or date(year, month_number, calendar.monthrange(year, month_number)[1]) < start:
            continue
        stamp = day_stamp(max(start, date(year, month_number, 1)))
        for paper in volume.findall("paper"):
            title, abstract = paper.find("title"), paper.find("abstract")
            if title is None:
                continue
            url = f"https://aclanthology.org/{collection}-{volume.get('id')}.{paper.get('id')}/"
            doi = paper.findtext("doi")
            record = item("".join(title.itertext()), "".join(abstract.itertext()) if abstract is not None else "",
                          url, stamp, f"ACL Anthology · {conference.upper()}", "proceedings", None)
            if not record:
                continue
            if doi:
                record["id"] = "doi:" + doi.casefold()
            record["month"] = f"{year}-{month_number:02d}"
            batch.append(record)
            if len(batch) == 150:
                yield batch
                batch = []
    if batch:
        yield batch


def anthropic_pages(start, end):
    # The public newsroom embeds dated article records inside its navigation payload.
    page = fetch("https://www.anthropic.com/news", timeout=20).decode()
    rows = {}
    for payload in re.findall(r"<script>self\.__next_f\.push\((.*?)\)</script>", page, re.S):
        message = json.loads(payload)
        if len(message) < 2 or not isinstance(message[1], str):
            continue
        for match in re.finditer(r'\{"_id":"[^"]+","_type":"article",', message[1]):
            try:
                article = json.JSONDecoder().raw_decode(message[1], match.start())[0]
            except json.JSONDecodeError:
                continue
            slug = (article.get("slug") or {}).get("current")
            published = article.get("publishedOn")
            if article.get("articleType") != "news" or not slug or not published:
                continue
            if not start.isoformat() <= published[:10] <= end.isoformat():
                continue
            record = item(article.get("title"), "", "https://www.anthropic.com/news/" + quote(slug, safe=""),
                          timestamp(published), "Anthropic News", "official")
            if record:
                rows[record["id"]] = record
    if not rows:
        raise ValueError("No dated newsroom records were found")
    yield list(rows.values())


class Archive:
    def __init__(self, connect):
        self.connect = connect
        with connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS archive_jobs (
                    id TEXT PRIMARY KEY, checked INTEGER NOT NULL, count INTEGER NOT NULL, error TEXT
                );
                CREATE INDEX IF NOT EXISTS events_published ON events(CAST(json_extract(data,'$.stamp') AS INTEGER) DESC);
            """)

    def start(self):
        threading.Thread(target=self.run, name="archive-backfill", daemon=True).start()

    def run(self):
        while True:
            try:
                self.collect()
            except Exception as error:
                print(f"Archive storage error: {type(error).__name__}", flush=True)
            time.sleep(900)

    def collect(self):
        start, today = window()
        last = today + timedelta(days=1)
        with ThreadPoolExecutor(max_workers=4, thread_name_prefix="archive") as pool:
            futures = [pool.submit(self.supplement, key, reader, today)
                       for key, reader in self.supplements(start, today)]
            for first, end in arxiv_windows(start, today):
                self.import_job(f"arxiv:{first}:{end}", "archive:arxiv", arxiv_pages, first, end,
                                refresh=3600 if end == last else None)
            for future in futures:
                future.result()
        with self.connect() as db:
            db.execute("DELETE FROM archive_jobs WHERE checked < ?", (day_stamp(start),))

    @staticmethod
    def supplements(start, today):
        for spec in JOURNAL_ARCHIVES:
            yield spec[0], lambda spec=spec: journal_pages(spec, start, today)
        for slug, phrase in enumerate(HN_SEARCH):
            yield f"hn-complete:{slug}", lambda phrase=phrase: hn_pages(phrase, start, today)
        for year in range(start.year, today.year + 1):
            for conference in ("acl", "emnlp", "aacl", "findings"):
                yield f"{conference}:{year}", (
                    lambda conference=conference, year=year: acl_pages(conference, year, start, today))
        yield "anthropic", lambda: anthropic_pages(start, today)

    def supplement(self, key, reader, today):
        source = "archive:hn" if key.startswith("hn-complete:") else "archive:" + key
        self.import_job(f"{key}:{today}", source, reader)

    def import_job(self, job, source, reader, *args, refresh=None):
        with self.connect() as db:
            previous = db.execute("SELECT * FROM archive_jobs WHERE id=?", (job,)).fetchone()
        if previous and (ms() - previous["checked"] < (600 if previous["error"] else refresh or float("inf")) * 1000):
            return
        count, error = 0, None
        try:
            for batch in reader(*args):
                seen = ms()
                with self.connect() as db:
                    db.executemany("INSERT OR REPLACE INTO events(source,id,seen,data) VALUES(?,?,?,?)", (
                        (source, record["id"], seen, json.dumps(record, ensure_ascii=False)) for record in batch
                    ))
                count += len(batch)
        except Exception as exc:
            error = "HTTP " + str(exc.code) if hasattr(exc, "code") else type(exc).__name__
            print(f"Archive {job}: {count} records, {error}", flush=True)
        with self.connect() as db:
            db.execute("INSERT OR REPLACE INTO archive_jobs VALUES(?,?,?,?)", (job, ms(), count, error))

    def get(self, fields):
        start, end = window()
        token = fields.get("page", "")
        kind = fields.get("kind")
        domain = fields.get("domain")
        source = fields.get("source", "")[:200]
        query = fields.get("q", "")[:160].strip()
        try:
            position, record_id = token.split("~", 1)
            after = (int(position), record_id) if position.isdecimal() and len(position) <= 14 else None
        except ValueError:
            after = None
        args = [day_stamp(start), day_stamp(end + timedelta(days=1))]
        conditions = []
        if kind in KINDS:
            conditions.append("json_extract(e.data,'$.kind')=?")
            args.append(kind)
        if domain in DOMAINS:
            conditions.append("EXISTS(SELECT 1 FROM json_each(e.data,'$.domains') WHERE value=?)")
            args.append(domain)
        if source:
            conditions.append("json_extract(e.data,'$.source')=?")
            args.append(source)
        if query:
            terms = query.casefold().split()[:8]
            conditions.append("search_norm(json_extract(e.data,'$.title'), json_extract(e.data,'$.summary'), json_extract(e.data,'$.source'))")
        base = """
            SELECT e.id,e.data,CAST(json_extract(e.data,'$.stamp') AS INTEGER) AS stamp,e.source,e.seen
            FROM events e WHERE CAST(json_extract(e.data,'$.stamp') AS INTEGER) BETWEEN ? AND ?-1
        """
        matching = base + "".join(" AND " + condition for condition in conditions)
        with self.connect() as db:
            if query:
                def matches(*fields):
                    text = " ".join(fields).casefold()
                    return all(term in text for term in terms)
                db.create_function("search_norm", 3, matches)
            total = db.execute("SELECT COUNT(DISTINCT id) FROM (" + matching + ")", args).fetchone()[0]
            providers = [row[0] for row in db.execute("SELECT DISTINCT json_extract(data,'$.source') FROM (" + base + ") ORDER BY 1", args[:2])]
            rows = db.execute("""
                WITH matching AS (""" + matching + """),
                ranked AS (
                    SELECT id, data, stamp, seen, ROW_NUMBER() OVER(PARTITION BY id ORDER BY
                        CASE json_extract(data,'$.kind') WHEN 'journal' THEN 0 WHEN 'proceedings' THEN 1 ELSE 2 END,
                        length(json_extract(data,'$.summary')) DESC, stamp DESC, source
                    ) AS rank FROM matching
                )
                SELECT data,stamp,id,seen FROM ranked WHERE rank=1
            """ + (" AND (stamp,id) < (?,?)" if after else "") + " ORDER BY stamp DESC,id DESC LIMIT ?",
                [*args, *(after or ()), PAGE + 1]).fetchall()
            coverage = db.execute("""
                SELECT COUNT(CASE WHEN error IS NULL THEN 1 END) AS complete,
                    COUNT(CASE WHEN error IS NOT NULL THEN 1 END) AS failed
                FROM archive_jobs WHERE checked >= ?
            """, (day_stamp(end),)).fetchone()
            weeks = [f"arxiv:{first}:{stop}" for first, stop in arxiv_windows(start, end)]
            imported = db.execute("""
                SELECT COUNT(*) FROM archive_jobs WHERE error IS NULL AND id IN (SELECT value FROM json_each(?))
            """, (json.dumps(weeks),)).fetchone()[0]
        boundary = rows[PAGE-1] if len(rows) > PAGE else None
        return {"items":[{**json.loads(row["data"]), "collectedAt": row["seen"]} for row in rows[:PAGE]],
                "total":total, "sources":providers,
                "next":f"{boundary['stamp']}~{boundary['id']}" if boundary else None,
                "from":start.isoformat(), "to":end.isoformat(),
                "coverage":{**dict(coverage), "arxivPending":len(weeks) - imported}}
