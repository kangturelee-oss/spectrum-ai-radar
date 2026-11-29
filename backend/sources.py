import email.utils
import hashlib
import html
import json
import re
import threading
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen

DOMAINS = {
    "models": "模型与框架", "agents": "智能体与软件开发", "infra": "推理与算力",
    "graphics": "3D・Blender・渲染", "quant": "AI 量化与金融", "robotics": "机器人",
    "health": "医疗与生命科学", "vision": "视觉与多模态",
}
KINDS = {
    "release": "项目发布", "journal": "期刊论文", "preprint": "预印本",
    "proceedings": "会议论文", "official": "官方公告", "analysis": "资讯与分析",
    "social": "社交动态", "github": "GitHub 星标",
}
TOPICS = {
    "models": r"\b(llms?|language models?|foundation models?|fine[- ]tun\w+|transformers?|qwen|gemini)\b",
    "agents": r"\b(agents?|agentic|rag|mcp|coding assistant|code generation|tool call\w*)\b",
    "infra": r"\b(inference|serving|vllm|cuda|quantization|throughput|latency|gpu)\b",
    "graphics": r"\b(blender|3d|text[- ]to[- ]mesh|text[- ]to[- ]3d|neural rendering|gaussian splatting|nerf|textur\w* generat\w*)\b",
    "quant": r"\b(quantitative finance|trading|market microstructure|asset pricing|portfolio|financial markets?|stock prices?|backtest\w*|alpha factors?|option pricing)\b",
    "robotics": r"\b(robot\w*|embodied ai|dexterous manipulation|sim[- ]to[- ]real)\b",
    "health": r"\b(medic\w*|clinical|pathology|patient\w*|healthcare|radiolog\w*|biomedic\w*)\b",
    "vision": r"\b(multimodal|computer vision|image generat\w+|diffusion|vision[- ]language|image segmentation)\b",
}
AI = re.compile(r"\b(ai|machine learning|deep learning|neural|llms?|language model|generati\w+|diffusion|foundation model|gaussian splatting|nerf|comfyui|stable diffusion|torch|tensorflow|learned|reinforcement learning|segmentation|computer vision|neural network|xgboost|gradient boosting|random forest)\b", re.I)

# Source rows carry a source type and default field. Industry feeds can require AI-related evidence.
FEEDS = [
    ("jmlr", "JMLR", "journal", "models", "https://www.jmlr.org/jmlr.xml"),
    ("nature-ml", "Nature Machine Intelligence", "journal", "models", "https://www.nature.com/natmachintell.rss"),
    ("pmlr", "PMLR 会议论文集", "proceedings", "models", "https://proceedings.mlr.press/feed.xml"),
    ("openai-news", "OpenAI News", "official", "models", "https://openai.com/news/rss.xml"),
    ("deepmind", "Google DeepMind", "official", "models", "https://blog.google/innovation-and-ai/models-and-research/google-deepmind/rss/"),
    ("hf-blog", "Hugging Face Blog", "official", "models", "https://huggingface.co/blog/feed.xml"),
    ("qwen-blog", "Qwen Blog", "official", "models", "https://qwenlm.github.io/blog/index.xml"),
    ("nvidia-blog", "NVIDIA Developer Blog", "official", None, "https://developer.nvidia.com/blog/feed/"),
    ("tldr-ai", "TLDR AI", "analysis", None, "https://tldr.tech/api/rss/ai"),
    ("latent-space", "Latent Space", "analysis", "agents", "https://www.latent.space/feed"),
    ("simon-blog", "Simon Willison", "analysis", "agents", "https://simonwillison.net/atom/everything/"),
    ("ahead-of-ai", "Ahead of AI・Sebastian Raschka", "analysis", "models", "https://magazine.sebastianraschka.com/feed"),
    ("blender-dev", "Blender 官方开发博客", "official", "graphics", "https://code.blender.org/feed/"),
    ("blendernation", "BlenderNation", "analysis", "graphics", "https://www.blendernation.com/feed/"),
    ("quantocracy", "Quantocracy", "analysis", "quant", "https://quantocracy.com/feed/"),
    ("quantpedia", "Quantpedia", "analysis", "quant", "https://quantpedia.com/feed/"),
    ("robotwealth", "Robot Wealth", "analysis", "quant", "https://robotwealth.com/feed/"),
    ("simon-social", "Simon Willison・Bluesky", "social", "agents", "https://bsky.app/profile/simonwillison.net/rss"),
    ("blender-social", "Blender・Bluesky", "social", "graphics", "https://bsky.app/profile/blender.org/rss"),
    ("aws-ml", "AWS Machine Learning Blog", "official", None, "https://aws.amazon.com/blogs/machine-learning/feed/"),
    ("google-ai", "Google AI", "official", None, "https://blog.google/technology/ai/rss/"),
    ("microsoft-ai", "Microsoft Research", "official", None, "https://www.microsoft.com/en-us/research/feed/"),
    ("comfy-blog", "ComfyUI Blog", "official", "graphics", "https://blog.comfy.org/feed"),
    ("gradient", "The Gradient", "analysis", None, "https://thegradient.pub/rss/"),
    ("import-ai", "Import AI・Jack Clark", "analysis", None, "https://importai.substack.com/feed"),
    ("anthropic-social", "Anthropic・Bluesky", "social", "models", "https://bsky.app/profile/anthropic.com/rss"),
]
ARXIV_FEEDS = [
    ("arxiv-ai", "arXiv AI・机器学习・语言", "preprint", "models", "cat:cs.AI OR cat:cs.LG OR cat:cs.CL"),
    ("arxiv-vision", "arXiv 视觉・图形学", "preprint", "vision", "cat:cs.CV OR cat:cs.GR"),
    ("arxiv-quant", "arXiv 量化金融", "preprint", "quant", "cat:q-fin.CP OR cat:q-fin.ST OR cat:q-fin.TR"),
    ("arxiv-ml-quant", "arXiv 量化机器学习检索", "preprint", "quant",
     "(cat:q-fin.CP OR cat:q-fin.ST OR cat:q-fin.TR) AND (all:learning OR all:neural OR all:transformer)"),
    ("arxiv-ml-3d", "arXiv Blender・ComfyUI 检索", "preprint", "graphics",
     "(cat:cs.GR OR cat:cs.CV) AND (all:blender OR all:comfyui)"),
    ("arxiv-robot", "arXiv 机器人", "preprint", "robotics", "cat:cs.RO"),
    ("arxiv-health", "arXiv 定量生物与医学", "preprint", "health", "cat:q-bio.QM"),
]
JOURNALS = [("pami", "IEEE TPAMI", "0162-8828", "vision"), ("jair", "JAIR", "1076-9757", "models")]
REPOS = {
    "huggingface/transformers": ("Transformers","models"),
    "pytorch/pytorch": ("PyTorch","models"),
    "vllm-project/vllm": ("vLLM","infra"),
    "comfyanonymous/ComfyUI": ("ComfyUI","vision"),
    "Tencent-Hunyuan/Hunyuan3D-2": ("Hunyuan3D 2","graphics"),
    "carson-katri/dream-textures": ("Dream Textures for Blender","graphics"),
    "microsoft/qlib": ("Qlib","quant"),
    "AI4Finance-Foundation/FinRL": ("FinRL","quant"),
    "huggingface/lerobot": ("LeRobot","robotics"),
    "Project-MONAI/MONAI": ("MONAI","health"),
    "langchain-ai/langgraph": ("LangGraph","agents"),
    "QwenLM/Qwen3": ("Qwen3","models"),
    "microsoft/markitdown": ("MarkItDown","agents"),
}
GITHUB_API = "https://api.github.com/repos/"
LIMIT = 16_000_000
ARXIV_LOCK = threading.Lock()
arxiv_last_request = float("-inf")


class SourcePayloadError(ValueError):
    pass


def fetch(url, *, headers=None, payload=None, timeout=13):
    request = Request(url, data=payload, headers={
        "User-Agent": "Spectrum-Radar/0.2 (public technical feed reader)", **(headers or {})
    })
    with urlopen(request, timeout=timeout) as response:
        data = response.read(LIMIT + 1)
    if len(data) > LIMIT:
        raise SourcePayloadError("来源响应超过大小上限")
    return data


def fetch_json(url, **kwargs):
    return json.loads(fetch(url, **kwargs))


def plain(value, limit=660):
    value = html.unescape(str(value or ""))
    value = re.sub(r"<(?:script|style)\b[^>]*>.*?</(?:script|style)>", " ", value, flags=re.I | re.S)
    value = re.sub(r"<[^>]*>|\[([^\]]+)\]\([^)]+\)", lambda m: m.group(1) or " ", value)
    return " ".join(value.split())[:limit]


def http_url(value):
    value = str(value or "").strip()
    try:
        parsed = urlsplit(value)
        if parsed.scheme in {"https", "http"} and parsed.hostname and not parsed.username and not parsed.password:
            return value
    except ValueError:
        pass
    return ""


def timestamp(value):
    if not value:
        return 0
    if isinstance(value, list):
        try:
            value = datetime(*(value + [1, 1])[:3], tzinfo=timezone.utc)
            return int(value.timestamp() * 1000)
        except (ValueError, TypeError):
            return 0
    try:
        parsed = datetime.fromisoformat(value)
    except (ValueError, TypeError):
        try:
            parsed = email.utils.parsedate_to_datetime(value)
        except (ValueError, TypeError, OverflowError):
            return 0
    return int(parsed.replace(tzinfo=parsed.tzinfo or timezone.utc).timestamp() * 1000)


def identity(title, url):
    arxiv = re.search(r"arxiv\.org/(?:abs|pdf)/([\w./-]+)", url)
    doi = re.search(r"doi\.org/(10\.\S+?)(?:[?#]|$)", url, re.I)
    if arxiv:
        key = "arxiv:" + re.sub(r"v\d+$", "", arxiv.group(1).removesuffix(".pdf"))
        return key
    if doi:
        return "doi:" + doi.group(1).lower()
    if "proceedings.mlr.press" in url:
        return "pmlr:" + urlsplit(url).path.rstrip("/")
    normalized = re.sub(r"[\W_]+", " ", title.casefold()).strip()
    key = normalized if len(normalized) >= 22 else urlsplit(url)._replace(query="", fragment="").geturl()
    return hashlib.sha256(key.encode()).hexdigest()[:24]


def classify(title, summary, default):
    signals = " ".join([title, summary[:440]])
    domains = [domain for domain, pattern in TOPICS.items() if re.search(pattern, signals, re.I)]
    if default and default not in domains:
        domains.append(default)
    return domains or ["models"]


def item(title, summary, url, stamp, source, kind, default=None, *, links=()):
    title, summary, url = plain(title, 240), plain(summary), http_url(url)
    if not title or not url:
        return None
    return {
        "id": identity(title, url), "title": title, "summary": summary, "url": url,
        "stamp": stamp, "source": source, "kind": kind,
        "domains": classify(title, summary, default),
        "links": [{"title": name, "url": target} for name, target in links if http_url(target)][:5],
    }


def entries(data):
    root = ET.fromstring(data)
    if root.tag.split("}")[-1] not in {"rss", "feed", "RDF"}:
        raise SourcePayloadError("来源未返回 RSS 或 Atom 订阅")
    return feed_entries(root)


def feed_entries(root):
    for node in root.iter():
        if node.tag.split("}")[-1] not in {"item", "entry"}:
            continue
        children = {}
        link = ""
        for child in node:
            name = child.tag.split("}")[-1]
            if name == "link" and child.get("rel", "alternate") == "alternate":
                link = child.get("href") or child.text or link
            elif child.text:
                children.setdefault(name, "".join(child.itertext()))
        yield (
            children.get("title"), children.get("summary") or children.get("description") or children.get("encoded"),
            link or children.get("id") or children.get("guid"),
            timestamp(children.get("published")) or timestamp(children.get("pubDate")) or timestamp(children.get("date")),
        )


def arxiv_page(query, *, offset=0, size=30):
    params = urlencode({"search_query": query, "start": offset, "max_results": size,
                        "sortBy": "submittedDate", "sortOrder": "descending"})
    global arxiv_last_request
    # Live feeds and archive imports share one connection and arXiv's three-second request interval.
    with ARXIV_LOCK:
        time.sleep(max(0, arxiv_last_request + 3 - time.monotonic()))
        arxiv_last_request = time.monotonic()
        data = fetch("https://export.arxiv.org/api/query?" + params, timeout=35)
    root = ET.fromstring(data)
    total = root.findtext("{http://a9.com/-/spec/opensearch/1.1/}totalResults")
    rows = list(feed_entries(root))
    if any("arxiv.org/api/errors" in str(row[2]) for row in rows):
        raise SourcePayloadError("arXiv API 返回查询错误")
    if total is None or not total.isdecimal() or (int(total) > offset and not rows):
        raise SourcePayloadError("arXiv API 返回不完整的分页")
    return int(total), rows


def citations(text):
    refs = re.findall(r"""https?://[^\s"'<>]+""", str(text or ""))
    links = []
    for ref in refs:
        url = html.unescape(ref).rstrip(".,);]")
        host = urlsplit(http_url(url)).hostname
        if host in {"arxiv.org", "doi.org", "github.com", "huggingface.co", "openreview.net"} and url not in {link for _, link in links}:
            links.append((host, url))
    return links[:5]


def read_feed(spec):
    return feed_records(spec, entries(fetch(spec[4])))


def read_arxiv(spec):
    _, rows = arxiv_page(spec[4])
    return feed_records(spec, rows)


def feed_records(spec, rows):
    key, name, kind, domain, _ = spec
    results = []
    for title, summary, link, stamp in sorted(rows, key=lambda row: row[3], reverse=True):
        if key in {"arxiv-quant","arxiv-health","blender-dev","blendernation","quantocracy","quantpedia","robotwealth","simon-social","simon-blog","microsoft-ai"}:
            if not AI.search(str(title) + " " + plain(summary)):
                continue
        if kind == "social" and not plain(title):
            title = " ".join(plain(summary).split()[:12])[:115]
        record = item(title, summary, link, stamp, name, kind, domain, links=citations(summary))
        if not record:
            continue
        results.append(record)
    return results


def read_journal(spec):
    _, name, issn, domain = spec
    url = "https://api.crossref.org/journals/" + issn + "/works?filter=type:journal-article&sort=published&order=desc&rows=10"
    works = fetch_json(url)["message"]["items"]
    return [
        record for work in works
        if (record := item(
            (work.get("title") or [""])[0], work.get("abstract"), "https://doi.org/" + work["DOI"],
            timestamp((work.get("published-online") or work.get("published") or {}).get("date-parts", [[]])[0]),
            name, "journal", domain,
        ))
    ]


def read_curated_papers():
    return [
        record for entry in fetch_json("https://huggingface.co/api/daily_papers")[:12]
        if (paper := entry.get("paper", {})).get("id") and (record := item(
            paper.get("title"), paper.get("summary"),
            "https://arxiv.org/abs/" + quote(paper["id"], safe="/."), timestamp(paper.get("publishedAt")),
            "Hugging Face Daily Papers", "preprint", links=[("Hugging Face 讨论", "https://huggingface.co/papers/" + quote(paper["id"]))],
        ))
    ]


def read_releases(repo, headers):
    name, domain = REPOS[repo]
    data = fetch_json(GITHUB_API + repo + "/releases?per_page=40", headers=headers)
    cutoff = int((time.time() - 95 * 86400) * 1000)
    results = []
    for row in data:
        stamp = timestamp(row["published_at"])
        if row["draft"] or row["prerelease"] or stamp < cutoff:
            continue
        summary = " ".join(plain(row.get("body")).split()[:20])[:220]
        record = item(name + " " + row["tag_name"], summary, row["html_url"], stamp, name, "release", domain)
        if record:
            results.append(record)
    return results


def read_stars(repo, headers):
    data = fetch_json(GITHUB_API + repo, headers=headers)
    return repo, int(data["stargazers_count"]), round(time.time() * 1000)
