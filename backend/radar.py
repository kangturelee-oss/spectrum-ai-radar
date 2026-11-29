import json
import re

from accounts import profile_data
from collector import STAR_SECONDS, now_ms
from sources import DOMAINS, KINDS

PRESETS = {
    "tf": {"role": "TensorFlow 项目维护者", "tools": "TensorFlow、Transformers 4.x",
           "goals": "评估主版本升级与兼容性", "domains": ["models"]},
    "pt": {"role": "PyTorch 学习者", "tools": "PyTorch、torch.compile",
           "goals": "训练入门和模型实验", "domains": ["models", "vision"]},
    "ops": {"role": "推理部署工程师", "tools": "vLLM、PyTorch、CUDA",
            "goals": "模型服务稳定性与推理性能", "domains": ["infra"]},
}
SEARCH_ALIASES = {
    "models": "Models and frameworks", "agents": "Agents and software",
    "infra": "Inference and compute", "graphics": "3D, Blender, and rendering",
    "quant": "Quant AI and finance", "robotics": "Robotics",
    "health": "Health and life sciences", "vision": "Vision and multimodal",
    "arXiv AI・机器学习・语言": "arXiv AI, ML, and language",
    "arXiv 视觉・图形学": "arXiv vision and graphics",
    "arXiv 量化金融": "arXiv quantitative finance",
    "arXiv 量化机器学习检索": "arXiv quant ML search",
    "arXiv Blender・ComfyUI 检索": "arXiv Blender and ComfyUI search",
    "arXiv 机器人": "arXiv robotics",
    "arXiv 定量生物与医学": "arXiv quantitative biology and medicine",
    "PMLR 会议论文集": "PMLR proceedings",
    "Blender 官方开发博客": "Blender developer blog",
}
REASONS = {
    15: "条目包含你希望降低优先级的主题。",
    25: "当前未匹配到你关注的工具或领域。",
    54: "资讯覆盖你关注的领域。",
    66: "标题或摘要与画像中的工具匹配。",
    72: "标题或摘要与画像中的工具匹配。",
}
RULE_ACTION = "查看原文并核对它是否影响当前任务。华为云模型可给出更具体的理由和建议。"
MODES = ("cases", "live", "morning", "evening", "stars")
HOUR = 3_600_000
MAX_RANK_ITEMS = 18
AUTO_INTERVAL = 600


def resolve_profile(data, account):
    choice, custom = data.get("choice"), data.get("profile")
    if account is not None:
        choice = account["profile_choice"]
        custom = json.loads(account["profile"]) if account["profile"] else None
    if choice == "custom" and isinstance(custom, dict):
        profile = profile_data(custom)
        profile["domains"] = sorted({key for key in profile["domains"] if key in DOMAINS})
        return profile, custom.get("auto") is True
    if isinstance(choice, str) and choice in PRESETS:
        return PRESETS[choice], False
    return PRESETS["tf"], False


def ranking_key(profile, locale):
    return json.dumps([profile, locale], ensure_ascii=False, sort_keys=True)


def terms(value):
    return [term.strip() for term in re.split(r"[、，,；;/|\n]+", value.lower()) if len(term.strip()) >= 2]


def level(score):
    if score >= 85:
        return "优先提醒"
    if score >= 65:
        return "建议试用"
    if score >= 40:
        return "收入简报"
    return "跨领域发现"


class Preview:
    def __init__(self, profile):
        self.tools = [re.sub(r"\s+v?\d[\d.x-]*$", "", tool) for tool in terms(profile["tools"])]
        self.exclude = terms(profile.get("exclude", ""))
        self.domains = set(profile["domains"])

    def score(self, item):
        text = " ".join(item[key] for key in ("title", "source", "summary")).lower()
        if any(word in text for word in self.exclude):
            return 15
        followed = not self.domains.isdisjoint(item["domains"])
        if any(tool in text for tool in self.tools):
            return 72 if followed else 66
        return 54 if followed else 25


def brief_end(stamp, mode):
    midnight = ((stamp + 8 * HOUR) // (24 * HOUR)) * 24 * HOUR - 8 * HOUR
    end = midnight + (8 if mode == "morning" else 20) * HOUR
    return end if end <= stamp else end - 24 * HOUR


def publication_order(item, now):
    published = 0 < item["stamp"] <= now
    return published, item["stamp"] if published else item.get("collectedAt", 0)


def matches(item, query):
    source = item["source"]
    fields = [item["title"], source, item["summary"], item.get("repo", ""), SEARCH_ALIASES.get(source, "")]
    for domain in item["domains"]:
        fields += [DOMAINS.get(domain, ""), SEARCH_ALIASES.get(domain, "")]
    return query in " ".join(fields).lower()


def case_items(raw):
    if not isinstance(raw, list) or len(raw) > 8:
        raise ValueError("invalid cases")
    result = []
    for row in raw:
        if not isinstance(row, dict):
            raise ValueError("invalid case")
        domains = row.get("domains")
        if not isinstance(domains, list) or not domains or any(
            not isinstance(domain, str) or domain not in DOMAINS for domain in domains
        ):
            raise ValueError("invalid case fields")
        keys = ("id", "title", "source", "summary")
        if any(not isinstance(row.get(key), str) or len(row[key]) > 900 for key in keys):
            raise ValueError("invalid case text")
        result.append({key: row[key] for key in (*keys, "domains")})
    return result


class Radar:
    def __init__(self, collector):
        self.collector = collector

    def records(self, request, profile):
        mode = request.get("mode", "live")
        limit = request.get("limit", 30)
        if mode not in MODES:
            raise ValueError("invalid feed mode")
        if type(limit) is not int or limit < 1:
            raise ValueError("invalid limit")
        if mode == "cases":
            return case_items(request.get("cases", [])), None, None
        domain, kind, query = (request.get(key, "") for key in ("domain", "kind", "query"))
        if not all(isinstance(value, str) for value in (domain, kind, query)):
            raise ValueError("invalid filters")
        if (domain and domain not in DOMAINS) or (kind and kind not in KINDS):
            raise ValueError("unknown filter")
        query = query.strip().lower()[:240]
        items = self.collector.star_records() if mode == "stars" else list(self.collector.catalogue().values())
        edition = reading = None
        if mode in ("morning", "evening"):
            end = brief_end(now_ms(), mode)
            items = [item for item in items if end - 12 * HOUR < item["stamp"] <= end]
            edition = {"end": end, "count": len(items)}
            if not (domain or kind or query):
                for case in case_items(request.get("cases", [])):
                    followed = case["domains"][0] in profile["domains"]
                    if followed == (mode == "morning"):
                        reading = case
                        break
        items = [item for item in items if
                 (not domain or domain in item["domains"]) and
                 (not kind or mode == "stars" or kind == item["kind"]) and
                 (not query or matches(item, query))]
        return items, edition, reading

    @staticmethod
    def candidates(items, known, profile, limit):
        preview = Preview(profile)
        now = now_ms()
        pending = sorted((item for item in items if item["id"] not in known),
                         key=lambda item: (preview.score(item), *publication_order(item, now)), reverse=True)
        focus = limit * 78 // 100
        selected = pending[:focus]
        covered = {domain for item in selected for domain in item["domains"]}
        other = []
        for item in pending[focus:]:
            if len(selected) < limit and any(
                domain not in covered for domain in item["domains"]
            ):
                selected.append(item)
                covered.update(item["domains"])
            else:
                other.append(item)
        return (selected + other)[:limit]

    def view(self, request, profile, results, can_auto):
        mode = request.get("mode", "live")
        limit = request.get("limit", 30)
        items, edition, reading = self.records(request, profile)
        preview = Preview(profile)
        if mode == "cases":
            return {"cases": {item["id"]: self.assessment(preview.score(item)) for item in items}}
        scored = {item["id"]: preview.score(item) for item in items}
        ranked = {item["id"]: results[item["id"]] for item in items if item["id"] in results}
        if mode != "stars" or ranked:
            now = now_ms()

            def order(item):
                score = ranked.get(item["id"], {}).get("score", scored[item["id"]])
                return score, *publication_order(item, now)

            items.sort(key=order, reverse=True)
        sources = self.collector.source_status()
        relevant = [source for source in sources if (source["kind"] == "github") == (mode == "stars")]
        page = [{**item, "assessment": self.assessment(scored[item["id"]], ranked.get(item["id"]))}
                for item in items[:limit]]
        return {
            "items": page, "total": len(items),
            "reading": reading["id"] if reading else None,
            "readingAssessment": self.assessment(preview.score(reading)) if reading else None,
            "edition": edition, "sources": relevant,
            "health": {"total": len(relevant), "healthy": sum(bool(source.get("ok")) and not source.get("error") for source in relevant),
                       "errors": sum(bool(source.get("error")) for source in relevant)},
            "starInterval": STAR_SECONDS, "rankable": bool(items),
            "canAutoRank": can_auto and len(items) - len(ranked) >= 3,
            "ranked": len(ranked), "priorityAlerts": sum(result["score"] >= 85 for result in ranked.values()),
        }

    @staticmethod
    def assessment(score, model=None):
        if model is not None:
            return {**model, "level": level(model["score"]), "origin": "model"}
        return {"score": score, "level": level(score), "reason": REASONS[score],
                "action": RULE_ACTION, "origin": "rule"}
