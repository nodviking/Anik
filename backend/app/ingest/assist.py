"""Ask on any case (v5). A question in English, Hindi or Hinglish is routed to one v5 analysis and its parameters;
the answer is written from that analysis's result. Every fact carries a citation (file, line, number or time); a
question the data cannot answer gets "The uploaded data does not show this."

Routing: the model chosen in Preferences (local Ollama, or Groq when the officer opted in, through app/ai) only picks
the analysis and fills its parameters, as JSON constrained to a schema. It never writes a fact. Numbers, IPs and
IMEIs it returns are kept only when they appear in the question. When the model is off, slow or returns something
unusable, the rules below route instead (and the answer says which one routed). The guilt and identity guards run
before either.

Relative dates ("last week", "pichle hafte", "पिछले हफ्ते") are counted back from the last record of the case, not
from today: records arrive weeks after the events, and "last week" in a question about them means the last week
the records cover. The answer says which dates it used.
"""

from __future__ import annotations

import json
import os
import re
import time
from datetime import date, datetime, timedelta
from typing import Any

import httpx

from ..ai import assistant as ai
from ..ai import provider
from . import analyses, store
from .query import Scope, norm_number

NO_DATA = {"en": "The uploaded data does not show this.", "hi": "अपलोड किए गए डेटा में यह नहीं दिखता।"}
REFUSE = {"en": "The assistant reports facts from records and does not decide guilt.", "hi": "सहायक रिकॉर्ड से तथ्य बताता है, दोष तय नहीं करता।"}
CANNOT = {"en": "Call records do not hold names, addresses or what was said. The uploaded data does not show this.",
          "hi": "कॉल रिकॉर्ड में नाम, पता या बातचीत नहीं होती। अपलोड किए गए डेटा में यह नहीं दिखता।"}
HINGLISH = re.compile(r"\b(kis|kisse|kisne|kaun|kahan|kab|kitn[ie]|kitne|raat|sabse|zyada|jyada|baat|dono|badla|badli|mein|ka|ki|ke|hai|tha|thi|kya|wala|wale|dikhao|batao|pichle|hafte)\b", re.I)

INTENT_NAMES = ("contacts", "between", "common", "night", "locations", "devices", "ipdr_lookup", "cgnat", "services", "summary", "patterns", "nodata")
# Rules, in order. Spelling slips officers make are in the patterns (contcts, comon, imie).
INTENTS: list[tuple[str, re.Pattern[str]]] = [
    ("ipdr", re.compile(r"\b\d{1,3}(\.\d{1,3}){3}\b|[0-9a-f]{1,4}(:[0-9a-f]{0,4}){3,7}|\bip\b|आईपी|cgnat|shared (ip|address)", re.I)),
    ("services", re.compile(r"\bapps?\b|whatsapp|telegram|service indicator|port 443|destination port|\bapn\b|ऐप", re.I)),
    ("devices", re.compile(r"imei|imie|handset|phone (change|badl)|sim (change|badl|swap)|फ़ोन बदल|फोन बदल|सिम बदल|हैंडसेट|device|mobile badl", re.I)),
    ("between", re.compile(r"between|beech|बीच|calls? (with|to) \d|से (कितनी|कब)", re.I)),
    ("common", re.compile(r"common|comon|shared|both|dono|सामान्य|साझा|दोनों|in touch with (all|more than)", re.I)),
    ("night", re.compile(r"night|nite|raat|रात|late hours|after 10|midnight", re.I)),
    ("locations", re.compile(r"where|kahan|kaha |कहाँ|कहां|location|locaton|tower|टावर|sthan|स्थान|place|moved|movement", re.I)),
    ("patterns", re.compile(r"unusual|odd|strange|suspicious pattern|anomal|switched off|silent|असामान्य|ajeeb", re.I)),
    ("summary", re.compile(r"summary|overview|saar|सारांश|how many (records|files|rows)|kitne (records|rows)", re.I)),
    ("contacts", re.compile(r"who|most|top|frequent|talk|call|contact|contcts|kisse|sabse|सबसे|किससे|बात|संपर्क|कॉल", re.I)),
]


def lang_of(q: str) -> str:
    return "hi" if re.search(r"[ऀ-ॿ]", q) or len(HINGLISH.findall(q)) >= 2 else "en"


def entities(q: str) -> dict[str, Any]:
    nums = [norm_number(m) for m in re.findall(r"(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{9}(?!\d)", q)]
    imeis = re.findall(r"(?<!\d)\d{14,16}(?!\d)", q)
    ips = re.findall(r"\b\d{1,3}(?:\.\d{1,3}){3}\b", q)
    port = re.search(r"port\s*:?\s*(\d{2,5})|\d\.\d+:(\d{2,5})\b", q, re.I)
    when = re.search(r"(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})[ T,]*(?:at\s*)?(\d{1,2}:\d{2}(?::\d{2})?)?", q)
    at = None
    if when:
        tm = when.group(2) or "00:00:00"
        at = when.group(1).replace("/", "-") + " " + (tm if tm.count(":") == 2 else tm + ":00")
    return {"numbers": [n for n in nums if n not in imeis], "imeis": imeis, "ips": ips, "port": int(port.group(1) or port.group(2)) if port else None, "at": at}


REL = [  # (pattern, days covered, ending this many days before the anchor)
    (re.compile(r"last week|past week|pichle hafte|pichhle hafte|पिछले हफ्ते|पिछले सप्ताह", re.I), 7, 0),
    (re.compile(r"last month|past month|pichle mahine|पिछले महीने", re.I), 30, 0),
    (re.compile(r"yesterday|बीते कल", re.I), 1, 1),
    (re.compile(r"last (\d{1,2}) days|pichle (\d{1,2}) din|पिछले (\d{1,2}) दिन", re.I), 0, 0),
]


def relative_period(q: str, anchor: date | None) -> tuple[str, str] | None:
    """('DD-MM-YYYY', 'DD-MM-YYYY') for a relative period in the question, counted back from the case's last record."""
    if not anchor:
        return None
    for rx, days, before in REL:
        m = rx.search(q)
        if m:
            n = days or int(next(g for g in m.groups() if g))
            end = anchor - timedelta(days=before)
            return (end - timedelta(days=n - 1)).strftime("%d-%m-%Y"), end.strftime("%d-%m-%Y")
    return None


def _anchor(case_id: str) -> date | None:
    last = [f["quality"]["last"] for f in store.imported(case_id) if (f.get("quality") or {}).get("last")]
    return datetime.fromisoformat(max(last)).date() if last else None


# --------------------------------------------------------------------------------------------- routing

def rules_route(question: str) -> tuple[str, dict[str, Any]]:
    e = entities(question)
    hit = next((name for name, rx in INTENTS if rx.search(question)), None)
    p: dict[str, Any] = {}
    if e["numbers"]:
        p["subject"] = e["numbers"][0]
    if len(e["numbers"]) >= 2:
        p["other"] = e["numbers"][1]
        p["numbers"] = e["numbers"]
    if hit == "ipdr":
        if e["ips"] and e["at"]:
            return "ipdr_lookup", {"ip": e["ips"][0], "port": e["port"], "at": e["at"]}
        return "cgnat", {}
    if hit == "between" and len(e["numbers"]) < 2:
        hit = "contacts"
    if hit == "locations" and not e["numbers"]:
        hit = None  # "where" without a phone to look for cannot be answered
    return (hit or "nodata"), p


V5_SYSTEM = """You route a police investigator's question about the call records (CDR), internet records (IPDR) and tower dumps of one case to exactly one analysis.
Questions come in English, Hindi or Hinglish, sometimes with spelling mistakes. You never answer the question; you only pick the analysis and copy its parameters.

Analyses:
- contacts: who a number talked to most, top contacts, call and SMS counts with one number or with all subjects.
- between: calls or messages between two given numbers (needs two numbers).
- common: numbers in touch with more than one subject, shared or common contacts.
- night: calls and messages at night.
- locations: where a given phone was, its towers or movement (needs a number).
- devices: handset (IMEI) or SIM changes.
- ipdr_lookup: who used a given public IP address (with port and time) on the internet.
- cgnat: public IP addresses shared by several subscribers, without one given IP and time.
- services: which apps or services the internet sessions indicate (destination ports, APN).
- summary: how much data the case holds, files, rows, date range.
- patterns: unusual activity, gaps, phone switched off, bursts.
- nodata: the question is not about these records (weather, news, anything else), or asks for something records cannot show.
- refuse: the question asks who is guilty or asks you to judge a person.
- cannot: the question asks for names, owners, addresses or what was said in a call.

Copy numbers, IPs and ports exactly as written in the question. Write times as DD-MM-YYYY HH:MM:SS.
The case's records end on {anchor}. A relative period such as last week, yesterday or pichle hafte counts back from that date: give from_date and to_date as DD-MM-YYYY.
Reply with JSON only."""


def _v5_schema() -> dict[str, Any]:
    def opt(t: dict[str, Any]) -> dict[str, Any]:
        return {"anyOf": [t, {"type": "null"}]}
    return {"type": "object", "properties": {
        "choice": {"type": "string", "enum": [*INTENT_NAMES, "refuse", "cannot"]},
        "number": opt({"type": "string", "maxLength": 16}), "other_number": opt({"type": "string", "maxLength": 16}),
        "ip": opt({"type": "string", "maxLength": 45}), "port": opt({"type": "integer"}), "time": opt({"type": "string", "maxLength": 19}),
        "from_date": opt({"type": "string", "maxLength": 10}), "to_date": opt({"type": "string", "maxLength": 10}),
    }, "required": ["choice"]}


def _in_question(v: Any, q: str) -> bool:
    d = re.sub(r"\D", "", str(v or ""))
    return bool(d) and d[-10:] in re.sub(r"\D", "", q)


def model_route(question: str, anchor: date | None, timeout_s: float | None = None) -> tuple[str, dict[str, Any], dict[str, Any]]:
    """The configured model picks the analysis. Raises on any failure; the caller falls back to the rules."""
    system = V5_SYSTEM.format(anchor=anchor.strftime("%d-%m-%Y") if anchor else "unknown")
    t0 = time.perf_counter()
    to = timeout_s or ai.ROUTE_TIMEOUT_S
    which = provider.load()["provider"]
    if which == "groq":
        m, _ = provider.groq_choose(system, _v5_schema(), question, to)
    else:
        r = httpx.post(ai._local_only(ai.OLLAMA) + "/api/chat", timeout=to, json={
            "model": ai.MODEL, "think": False, "stream": False, "keep_alive": ai.KEEP_ALIVE, "format": _v5_schema(),
            "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 200},
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": question}]})
        r.raise_for_status()
        m = json.loads(r.json()["message"]["content"])
    choice = m.get("choice")
    if choice not in (*INTENT_NAMES, "refuse", "cannot"):
        raise ValueError(f"model chose {choice!r}")
    e = entities(question)
    p: dict[str, Any] = {}
    # parameters the model copied are kept only when they are in the question; otherwise the question's own wins
    if _in_question(m.get("number"), question):
        p["subject"] = norm_number(re.sub(r"[^\d+]", "", str(m["number"])))
    elif e["numbers"]:
        p["subject"] = e["numbers"][0]
    if _in_question(m.get("other_number"), question):
        p["other"] = norm_number(re.sub(r"[^\d+]", "", str(m["other_number"])))
    elif len(e["numbers"]) >= 2:
        p["other"] = e["numbers"][1]
    if len(e["numbers"]) >= 2:
        p["numbers"] = e["numbers"]
    if choice == "ipdr_lookup":
        ip = m.get("ip") if m.get("ip") and str(m["ip"]) in question else (e["ips"][0] if e["ips"] else None)
        at = e["at"] or (m.get("time") if m.get("time") and re.fullmatch(r"\d{2}-\d{2}-\d{4} \d{2}:\d{2}:\d{2}", str(m["time"])) else None)
        if not ip or not at:
            choice = "cgnat"
        else:
            port = m.get("port") if m.get("port") and str(m["port"]) in question else e["port"]
            p.update(ip=ip, port=port, at=at)
    for k in ("from_date", "to_date"):
        v = str(m.get(k) or "")
        if re.fullmatch(r"\d{2}-\d{2}-\d{4}", v):
            p[k] = v
    return choice, p, {"by": "model", "provider": which, "ms": round((time.perf_counter() - t0) * 1000)}


def route(question: str, anchor: date | None = None, use_model: bool | None = None) -> tuple[str, dict[str, Any], dict[str, Any]]:
    """Guards, then the model, then the rules. Returns (intent, params, how it was routed)."""
    if ai.GUILT.search(question):
        return "refuse", {}, {"by": "guard"}
    if ai.IDENTITY.search(question) or ai.CONTENT.search(question):
        return "cannot", {}, {"by": "guard"}
    if use_model is None:
        use_model = os.environ.get("ANIK_ROUTER", "model") != "rules" and ai.model_status()["mode"] == "model"
    rel = relative_period(question, anchor)
    if use_model:
        try:
            c, p, meta = model_route(question, anchor)
            if rel:  # the dates are counted the same way whoever routed
                p["from_date"], p["to_date"] = rel
            return c, p, meta
        except (httpx.HTTPError, ValueError, KeyError, json.JSONDecodeError, RuntimeError) as e:
            c, p = rules_route(question)
            if rel:
                p["from_date"], p["to_date"] = rel
            return c, p, {"by": "rules", "model_error": f"{type(e).__name__}: {e}"[:160]}
    c, p = rules_route(question)
    if rel:
        p["from_date"], p["to_date"] = rel
    return c, p, {"by": "rules"}


# --------------------------------------------------------------------------------------------- answer

def _cite(names: dict[str, str], c: dict[str, Any] | None, **extra: Any) -> dict[str, Any] | None:
    if not c:
        return None
    return {"file_id": c["file_id"], "file": names.get(c["file_id"], c["file_id"]), "line": c["line"], **extra}


def execute(case_id: str, intent: str, p: dict[str, Any], lang: str, params: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Runs the analysis and writes one fact per result row, each with its citation. (facts, files used)"""
    scope = dict(params)
    if p.get("from_date"):
        scope["from"], scope["to"] = p["from_date"], p.get("to_date") or p["from_date"]
    s = Scope.of(case_id, scope)
    names = {f["id"]: f["name"] for f in store.imported(case_id)}
    facts: list[dict[str, Any]] = []
    H = lang == "hi"  # noqa: N806

    def fact(text_en: str, text_hi: str, cite: dict[str, Any] | None) -> None:
        if cite:  # a fact without a source is not said
            facts.append({"text": text_hi if H else text_en, "cite": cite})

    subj = p.get("subject") or params.get("subject") or None
    r: dict[str, Any] = {"files_used": s.used()}
    if intent == "ipdr_lookup":
        r = analyses.ipdr_lookup(s, p["ip"], p.get("port"), p["at"])
        for x in r["sessions"][:5]:
            if x["port_unknown"] and p.get("port"):
                continue
            fact(f"{x['subscriber']} held {p['ip']} port {x['public_port']} from {x['start']} to {x['end']} (IMEI {x['imei']}, private IP {x['private_ip']}).",
                 f"{x['subscriber']} के पास {x['start']} से {x['end']} तक {p['ip']} पोर्ट {x['public_port']} था (IMEI {x['imei']}, निजी IP {x['private_ip']})।",
                 _cite(names, x["cite"], number=x["subscriber"], time=x["start"]))
    elif intent == "cgnat":
        r = analyses.cgnat(s)
        for x in r["shared"][:5]:
            fact(f"{x['ip']} was shared by {x['subscribers']} subscribers between {x['first']} and {x['last']}.",
                 f"{x['ip']} को {x['first']} से {x['last']} के बीच {x['subscribers']} ग्राहकों ने साझा किया।", _cite(names, x["cite"], time=x["first"]))
    elif intent == "services":
        r = analyses.services(s)
        for x in r["ports"][:5]:
            fact(f"Destination port {x['port']} ({x['indicator']}, an indicator only): {x['sessions']} sessions by {x['subscribers']} subscribers.",
                 f"गंतव्य पोर्ट {x['port']} ({x['indicator']}, केवल संकेत): {x['subscribers']} ग्राहकों के {x['sessions']} सत्र।",
                 {"file_id": r["files_used"][0]["id"], "file": r["files_used"][0]["name"], "line": None} if r["files_used"] else None)
    elif intent == "devices":
        r = analyses.devices(s)
        for h in [h for h in r["handset_changes"] if not subj or h["number"] == subj][:5]:
            for i in h["imeis"][:4]:
                fact(f"{h['number']} used handset IMEI {i['imei']} from {i['first']} to {i['last']} ({i['events']} records).",
                     f"{h['number']} ने IMEI {i['imei']} वाला हैंडसेट {i['first']} से {i['last']} तक चलाया ({i['events']} रिकॉर्ड)।", _cite(names, i["cite_first"], number=h["number"], time=i["first"]))
        if not subj:
            for sm in r["sim_changes"][:3]:
                for n in sm["numbers"][:3]:
                    fact(f"Handset {sm['imei']} carried SIM {n['number']} from {n['first']} to {n['last']}.",
                         f"हैंडसेट {sm['imei']} में {n['first']} से {n['last']} तक सिम {n['number']} थी।", _cite(names, n["cite_first"], number=n["number"], time=n["first"]))
    elif intent == "between" and p.get("other") and subj:
        a, b = subj, p["other"]
        r = analyses.contacts(s, subject=a, limit=500)
        x = next((c for c in r["contacts"] if c["number"] == b), None)
        if x:
            fact(f"{a} and {b}: {x['events']} calls and SMS ({x['calls']} calls, {x['sms']} SMS); first contact {x['first']}.",
                 f"{a} और {b}: {x['events']} कॉल और SMS ({x['calls']} कॉल, {x['sms']} SMS); पहला संपर्क {x['first']}।", _cite(names, x["cite_first"], number=b, time=x["first"]))
            fact(f"Last contact between them: {x['last']}.", f"उनके बीच अंतिम संपर्क: {x['last']}।", _cite(names, x["cite_last"], number=b, time=x["last"]))
    elif intent == "common":
        r = analyses.common(s, p.get("numbers"))
        for x in r["numbers"][:5]:
            fact(f"{x['number']} is in touch with {x['subjects']} subjects ({', '.join(x['who'])}), {x['events']} times.",
                 f"{x['number']} {x['subjects']} सब्जेक्ट ({', '.join(x['who'])}) के संपर्क में है, {x['events']} बार।", _cite(names, x["cite"], number=x["number"], time=x["first"]))
    elif intent == "night":
        r = analyses.night(s, subj)
        for x in r["pairs"][:5]:
            fact(f"{x['subject']} and {x['number']}: {x['events']} calls or SMS at night.", f"{x['subject']} और {x['number']}: रात में {x['events']} कॉल या SMS।",
                 _cite(names, x["cite"], number=x["number"]))
    elif intent == "locations" and subj:
        r = analyses.locations(s, subj)
        for x in r["sequence"][-5:]:
            place = f" ({x['place']})" if x["place"] else ""
            fact(f"{subj} was on cell {x['cell']}{place} from {x['first']} to {x['last']}.", f"{subj} {x['first']} से {x['last']} तक सेल {x['cell']}{place} पर था।",
                 _cite(names, x["cite"], number=subj, time=x["first"]))
    elif intent == "patterns":
        r = analyses.patterns(s, subj)
        for x in r["patterns"][:6]:
            c = x.get("cite")
            if x["rule"] == "gap":
                c = {"file_id": r["files_used"][0]["id"], "line": None} if r["files_used"] else None
            words = {"gap": (f"{x['number']} had no calls or SMS for {x.get('hours')} hours, {x.get('from')} to {x.get('to')}.", f"{x['number']} की {x.get('from')} से {x.get('to')} तक {x.get('hours')} घंटे कोई कॉल या SMS नहीं।"),
                     "busy_day": (f"{x['number']} had {x.get('events')} calls and SMS on {x.get('day')}, against a usual {x.get('median')}.", f"{x['number']} के {x.get('day')} को {x.get('events')} कॉल और SMS, सामान्य {x.get('median')}।"),
                     "night_only": (f"{x['number']} and {x.get('other')}: all {x.get('events')} contacts at night.", f"{x['number']} और {x.get('other')}: सभी {x.get('events')} संपर्क रात में।"),
                     "short_burst": (f"{x['number']} made {x.get('events')} calls under 10 seconds to {x.get('other')} on {x.get('day')}.", f"{x['number']} ने {x.get('day')} को {x.get('other')} को 10 सेकंड से कम की {x.get('events')} कॉल कीं।")}
            en, hi = words.get(x["rule"], (str(x), str(x)))
            fact(en, hi, _cite(names, c, number=x["number"]))
    elif intent == "summary":
        r = analyses.summary(s)
        for x in r["per_file"][:10]:
            fact(f"{x['file']}: {x['rows']} rows, {x['first']} to {x['last']}.", f"{x['file']}: {x['rows']} पंक्तियाँ, {x['first']} से {x['last']}।",
                 {"file_id": x["file_id"], "file": x["file"], "line": None, "time": x["first"]})
    elif intent in ("contacts", "between"):
        r = analyses.contacts(s, subj)
        for x in r["contacts"][:5]:
            fact(f"{x['number']} was in contact with {subj or 'the subjects'} {x['events']} times ({x['calls']} calls, {x['sms']} SMS), first on {x['first']}.",
                 f"{x['number']} का {subj or 'सब्जेक्ट'} से {x['events']} बार संपर्क ({x['calls']} कॉल, {x['sms']} SMS), पहली बार {x['first']}।",
                 _cite(names, x["cite_first"], number=x["number"], time=x["first"]))
    return facts, r.get("files_used", s.used())


def ask(case_id: str, question: str, params: dict[str, Any], use_model: bool | None = None) -> dict[str, Any]:
    lang = lang_of(question)
    anchor = _anchor(case_id)
    intent, p, how = route(question, anchor, use_model)
    base = {"lang": lang, "intent": intent, "params": {k: v for k, v in p.items() if k != "numbers"}, "routed_by": how, "grounded": True}
    if intent in ("refuse", "cannot"):
        return {**base, "answer": (REFUSE if intent == "refuse" else CANNOT)[lang], "facts": [], "files_used": []}
    try:
        facts, used = execute(case_id, intent, p, lang, params)
    except (ValueError, KeyError):
        facts, used = [], Scope.of(case_id, params).used()
    if not facts:
        return {**base, "answer": NO_DATA[lang], "facts": [], "files_used": used}
    period = f" {p['from_date']} to {p.get('to_date') or p['from_date']}" if p.get("from_date") else ""
    period_hi = f" {p['from_date']} से {p.get('to_date') or p['from_date']}" if p.get("from_date") else ""
    lead = {"en": f"From the uploaded data ({len(used)} files{',' + period if period else ''}):", "hi": f"अपलोड किए गए डेटा से ({len(used)} फ़ाइलें{',' + period_hi if period_hi else ''}):"}[lang]
    return {**base, "answer": lead, "facts": facts, "files_used": used}
