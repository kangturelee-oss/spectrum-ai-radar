import json
import sqlite3
import unicodedata

from accounts import AccountError
from sources import classify, DOMAINS

PAGE_SIZE = 24
XP_PER_LEVEL = 100


def query_text(text):
    return unicodedata.normalize("NFKC", text).casefold()


def required(data, key, maximum, minimum=1):
    value = data.get(key)
    if not isinstance(value, str) or not minimum <= len(value.strip()) <= maximum or "\x00" in value:
        raise AccountError("invalid_community_input")
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        raise AccountError("invalid_community_input") from None
    return value.strip()


def number(value, default=0, maximum=2**31-1):
    try:
        parsed = int(value) if type(value) in {str, int} else -1
    except ValueError:
        parsed = -1
    return parsed if 0 <= parsed <= maximum else default


def page(items, offset):
    return {"items": items[:PAGE_SIZE], "next": offset + PAGE_SIZE if len(items) > PAGE_SIZE else None}


class Community:
    def __init__(self, connect):
        self.connect = connect
        with connect() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS community_circles (
                    id INTEGER PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE,
                    description TEXT NOT NULL, author INTEGER NOT NULL REFERENCES accounts(id),
                    created INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS community_posts (
                    id INTEGER PRIMARY KEY, circle INTEGER REFERENCES community_circles(id),
                    author INTEGER NOT NULL REFERENCES accounts(id), title TEXT NOT NULL, body TEXT NOT NULL,
                    search_text TEXT NOT NULL, tags TEXT NOT NULL, created INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS community_replies (
                    id INTEGER PRIMARY KEY, post INTEGER NOT NULL REFERENCES community_posts(id),
                    author INTEGER NOT NULL REFERENCES accounts(id), body TEXT NOT NULL, created INTEGER NOT NULL
                );
                CREATE TABLE IF NOT EXISTS community_scores (
                    reply INTEGER NOT NULL REFERENCES community_replies(id),
                    voter INTEGER NOT NULL REFERENCES accounts(id),
                    score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 5),
                    PRIMARY KEY (reply, voter)
                );
                CREATE INDEX IF NOT EXISTS community_posts_circle ON community_posts(circle, id DESC);
                CREATE INDEX IF NOT EXISTS community_replies_post ON community_replies(post, id);
                CREATE INDEX IF NOT EXISTS community_replies_author ON community_replies(author);
            """)

    def circles(self, fields):
        offset = number(fields.get("offset"))
        query = query_text(fields.get("q", "")[:100].strip())
        with self.connect() as db:
            db.create_function("search_text", 1, query_text)
            rows = db.execute("""
                SELECT c.id, c.name, c.description, a.username,
                    (SELECT COUNT(*) FROM community_posts p WHERE p.circle=c.id) AS posts
                FROM community_circles c JOIN accounts a ON a.id=c.author
                WHERE instr(search_text(c.name || ' ' || c.description), ?) > 0
                ORDER BY c.id DESC LIMIT ? OFFSET ?
            """, (query, PAGE_SIZE + 1, offset))
            return page([dict(row) for row in rows], offset)

    def posts(self, fields, questions):
        offset = number(fields.get("offset"))
        circle = number(fields.get("circle"))
        query = query_text(fields.get("q", "")[:100].strip())
        domains = list(dict.fromkeys(key for key in fields.get("domains", "").split(",") if key in DOMAINS))
        sort = fields.get("sort")
        data = {"circle": None}
        with self.connect() as db:
            if circle and not questions:
                record = db.execute("SELECT id,name,description FROM community_circles WHERE id=?", (circle,)).fetchone()
                if not record:
                    raise AccountError("community_not_found", 404)
                data["circle"] = dict(record)
            db.create_function("search_text", 1, query_text)
            order = "p.id DESC"
            if questions and sort == "recommended":
                order = """(2 * EXISTS(SELECT 1 FROM json_each(p.tags)
                    WHERE value IN (SELECT value FROM json_each(?))) + (replies=0)) DESC, p.id DESC"""
            sql = """
                SELECT p.id, p.title, substr(p.body,1,280) AS excerpt, p.tags, p.created, p.circle,
                    a.username, c.name AS circle_name,
                    (SELECT COUNT(*) FROM community_replies r WHERE r.post=p.id) AS replies
                FROM community_posts p JOIN accounts a ON a.id=p.author
                LEFT JOIN community_circles c ON c.id=p.circle
                WHERE (p.circle IS NULL)=? AND (?=0 OR p.circle=?)
                    AND (instr(p.search_text, ?) > 0 OR EXISTS (
                        SELECT 1 FROM community_replies r WHERE r.post=p.id AND instr(search_text(r.body), ?) > 0
                    ))
            """
            params = [questions, circle, circle, query, query]
            if questions and sort == "unanswered":
                sql += " AND NOT EXISTS (SELECT 1 FROM community_replies r WHERE r.post=p.id)"
            if questions and sort == "recommended":
                params.append(json.dumps(domains))
            params.extend([PAGE_SIZE + 1, offset])
            items = []
            for row in db.execute(sql + " ORDER BY " + order + " LIMIT ? OFFSET ?", params):
                entry = dict(row)
                entry["tags"] = json.loads(entry["tags"])
                items.append(entry)
            return {**data, **page(items, offset)}

    def updates(self, after):
        with self.connect() as db:
            row = db.execute("""
                SELECT COALESCE(MAX(id),0) AS latest, COUNT(CASE WHEN id > ? THEN 1 END) AS new
                FROM community_posts WHERE circle IS NULL
            """, (after,)).fetchone()
            return dict(row)

    def thread(self, post_id, viewer, offset=0):
        with self.connect() as db:
            post = db.execute("""
                SELECT p.id,p.title,p.body,p.circle,p.created,p.tags,c.name AS circle_name,a.username
                FROM community_posts p LEFT JOIN community_circles c ON c.id=p.circle
                JOIN accounts a ON a.id=p.author WHERE p.id=?
            """, (post_id,)).fetchone()
            if not post:
                raise AccountError("community_not_found", 404)
            replies = db.execute("""
                SELECT r.id,r.body,r.created,a.username,(r.author=?) AS mine, COUNT(s.score) AS votes,
                    ROUND(AVG(s.score),2) AS average, MAX(CASE WHEN s.voter=? THEN s.score END) AS my_score,
                    CAST(COALESCE(10.0 * AVG(s.score),0) AS INTEGER) AS xp
                FROM community_replies r JOIN accounts a ON a.id=r.author
                LEFT JOIN community_scores s ON s.reply=r.id
                WHERE r.post=?
                GROUP BY r.id ORDER BY r.id DESC LIMIT ? OFFSET ?
            """, (viewer, viewer, post_id, PAGE_SIZE + 1, offset))
            data = dict(post)
            data["tags"] = json.loads(data["tags"])
            answers = []
            for row in replies:
                answer = dict(row)
                answer["mine"] = bool(answer["mine"])
                answers.append(answer)
            return {"post":data, "replies":page(answers, offset)}

    def reputation(self, viewer):
        with self.connect() as db:
            rows = db.execute("""
                WITH rated AS (
                    SELECT r.author, AVG(s.score) AS average, COUNT(s.score) AS votes,
                        SUM(s.score) AS total
                    FROM community_replies r JOIN community_posts p ON p.id=r.post
                    JOIN community_scores s ON s.reply=r.id
                    WHERE p.circle IS NULL GROUP BY r.id
                ), totals AS (
                    SELECT author, SUM(CAST(10.0 * average AS INTEGER)) AS xp,
                        SUM(votes) AS votes, COUNT(*) AS rated, ROUND(1.0 * SUM(total) / SUM(votes),2) AS average
                    FROM rated GROUP BY author
                )
                SELECT a.id,a.username,COALESCE(t.xp,0) AS xp, COALESCE(t.votes,0) AS votes,
                    COALESCE(t.rated,0) AS rated,t.average
                FROM accounts a LEFT JOIN totals t ON t.author=a.id
                WHERE t.author IS NOT NULL OR a.id=?
                ORDER BY xp DESC, votes DESC, a.id
            """, (viewer,))
            top, me = [], None
            for row in rows:
                entry = dict(row)
                owner = entry.pop("id")
                entry["level"] = 1 + entry["xp"] // XP_PER_LEVEL
                if owner == viewer:
                    me = entry
                if entry["votes"] and len(top) < 20:
                    top.append(entry)
            return {"me":me, "leaders":top, "perLevel":XP_PER_LEVEL}

    def create_circle(self, data, viewer, stamp):
        name = required(data, "name", 55, 2)
        description = required(data, "description", 400)
        with self.connect() as db:
            try:
                result = db.execute("""
                    INSERT INTO community_circles (name,name_key,description,author,created) VALUES (?,?,?,?,?)
                """, (name, query_text(name), description, viewer, stamp))
            except sqlite3.IntegrityError as error:
                if error.sqlite_errorcode != sqlite3.SQLITE_CONSTRAINT_UNIQUE:
                    raise
                raise AccountError("circle_name_taken", 409) from None
            return {"id":result.lastrowid}

    def create_post(self, data, viewer, stamp):
        title, body = required(data, "title", 140, 3), required(data, "body", 3000)
        circle = data.get("circle")
        if circle is not None and not number(circle):
            raise AccountError("invalid_community_input")
        domain = data.get("domain")
        if not isinstance(domain, str) or domain not in DOMAINS:
            domain = None
        tags = classify(title, body, domain)
        with self.connect() as db:
            if circle is not None and not db.execute("SELECT 1 FROM community_circles WHERE id=?", (circle,)).fetchone():
                raise AccountError("community_not_found", 404)
            result = db.execute("""
                INSERT INTO community_posts (circle,author,title,body,search_text,tags,created) VALUES (?,?,?,?,?,?,?)
            """, (circle, viewer, title, body, query_text(title + " " + body), json.dumps(tags), stamp))
            return {"id":result.lastrowid}

    def reply(self, data, viewer, stamp):
        body, post = required(data, "body", 2000), number(data.get("post"))
        with self.connect() as db:
            if not db.execute("SELECT 1 FROM community_posts WHERE id=?", (post,)).fetchone():
                raise AccountError("community_not_found", 404)
            result = db.execute("""
                INSERT INTO community_replies (post,author,body,created) VALUES (?,?,?,?)
            """, (post, viewer, body, stamp))
            return {"id":result.lastrowid}

    def rate(self, data, viewer):
        reply, score = number(data.get("reply")), data.get("score")
        if type(score) is not int or not 0 <= score <= 5:
            raise AccountError("invalid_rating")
        with self.connect() as db:
            answer = db.execute("""
                SELECT r.author,p.circle FROM community_replies r JOIN community_posts p ON p.id=r.post WHERE r.id=?
            """, (reply,)).fetchone()
            if not answer or answer["circle"] is not None:
                raise AccountError("community_not_found", 404)
            if answer["author"] == viewer:
                raise AccountError("cannot_rate_self", 403)
            db.execute("""
                INSERT INTO community_scores (reply,voter,score) VALUES (?,?,?)
                ON CONFLICT(reply,voter) DO UPDATE SET score=excluded.score
            """, (reply, viewer, score))
            row = db.execute("SELECT COUNT(*) AS votes, ROUND(AVG(score),2) AS average, "
                             "CAST(10.0 * AVG(score) AS INTEGER) AS xp FROM community_scores WHERE reply=?", (reply,)).fetchone()
            return {**dict(row), "my_score":score}
