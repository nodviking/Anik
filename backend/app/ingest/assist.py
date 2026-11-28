"""Ask on any case (v5): a question in English, Hindi or Hinglish is routed to one of the analyses, and the answer
is written from its result. Every fact carries a citation (file, line, number or time); a question the data cannot
answer gets "The uploaded data does not show this." Nothing is guessed and no model writes a fact.

The router is rules over the question text (keywords in the three ways officers ask, plus the numbers, IMEIs, IP
addresses and times found in it). The answer language follows the question: Devanagari or Hinglish gets Hindi.
"""

from __future__ import annotations

import re
from typing import Any

from . import analyses, store
from .query import Scope, norm_number

NO_DATA = {"en": "The uploaded data does not show this.", "hi": "अपलोड किए गए डेटा में यह नहीं दिखता।"}
HINGLISH = re.compile(r"\b(kis|kisse|kisne|kaun|kahan|kab|kitn[ie]|kitne|raat|sabse|zyada|jyada|baat|dono|badla|badli|mein|ka|ki|ke|hai|tha|thi|kya|wala|wale|dikhao|batao)\b", re.I)
INTENTS: list[tuple[str, re.Pattern[str]]] = [
    ("ipdr", re.compile(r"\b\d{1,3}(\.\d{1,3}){3}\b|[0-9a-f]{1,4}(:[0-9a-f]{0,4}){3,7}|\bip\b|आईपी|cgnat", re.I)),
    ("devices", re.compile(r"imei|handset|phone (change|badl)|sim (change|badl|swap)|फ़ोन बदल|फोन बदल|सिम बदल|हैंडसेट|device", re.I)),
    ("between", re.compile(r"between|beech|बीच|calls? (with|to)|से (कितनी|कब)", re.I)),
    ("common", re.compile(r"common|shared|both|dono|सामान्य|साझा|दोनों", re.I)),
    ("night", re.compile(r"night|raat|रात|late|after 10", re.I)),
    ("locations", re.compile(r"where|kahan|कहाँ|कहां|location|tower|टावर|sthan|स्थान|place", re.I)),
    ("summary", re.compile(r"summary|overview|saar|सारांश|kul|कुल records|how many records", re.I)),
    ("contacts", re.compile(r"who|most|top|frequent|talk|call|contact|kisse|sabse|सबसे|किससे|बात|संपर्क|कॉल", re.I)),
]


def lang_of(q: str) -> str:
    return "hi" if re.search(r"[ऀ-ॿ]", q) or len(HINGLISH.findall(q)) >= 2 else "en"


def entities(q: str) -> dict[str, Any]:
    nums = [norm_number(m) for m in re.findall(r"(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{9}(?!\d)", q)]
    imeis = re.findall(r"(?<!\d)\d{14,16}(?!\d)", q)
    ips = re.findall(r"\b\d{1,3}(?:\.\d{1,3}){3}\b", q)
    port = re.search(r"port\s*:?\s*(\d{2,5})|:(\d{2,5})\b", q, re.I)
    when = re.search(r"(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}-\d{2}-\d{2})[ T,]*(\d{2}:\d{2}(?::\d{2})?)?", q)
    return {"numbers": [n for n in nums if n not in imeis], "imeis": imeis, "ips": ips, "port": int(port.group(1) or port.group(2)) if port else None,
            "at": (when.group(1).replace("/", "-") + " " + (when.group(2) or "00:00:00")) if when else None}


def _cite(names: dict[str, str], c: dict[str, Any] | None, **extra: Any) -> dict[str, Any] | None:
    if not c:
        return None
    return {"file_id": c["file_id"], "file": names.get(c["file_id"], c["file_id"]), "line": c["line"], **extra}


def ask(case_id: str, question: str, params: dict[str, Any]) -> dict[str, Any]:
    lang = lang_of(question)
    e = entities(question)
    intent = next((name for name, rx in INTENTS if rx.search(question)), None)
    s = Scope.of(case_id, params)
    names = {f["id"]: f["name"] for f in store.imported(case_id)}
    facts: list[dict[str, Any]] = []
    H = lang == "hi"  # noqa: N806

    def fact(text_en: str, text_hi: str, cite: dict[str, Any] | None) -> None:
        if cite:  # a fact without a source is not said
            facts.append({"text": text_hi if H else text_en, "cite": cite})

    subj = e["numbers"][0] if e["numbers"] else (params.get("subject") or None)
    try:
        if intent == "ipdr" and e["ips"] and e["at"]:
            r = analyses.ipdr_lookup(s, e["ips"][0], e["port"], e["at"])
            for x in r["sessions"][:5]:
                if x["port_unknown"]:
                    continue
                fact(f"{x['subscriber']} held {e['ips'][0]} port {x['public_port']} from {x['start']} to {x['end']} (IMEI {x['imei']}, private IP {x['private_ip']}).",
                     f"{x['subscriber']} के पास {x['start']} से {x['end']} तक {e['ips'][0]} पोर्ट {x['public_port']} था (IMEI {x['imei']}, निजी IP {x['private_ip']})।",
                     _cite(names, x["cite"], number=x["subscriber"], time=x["start"]))
        elif intent == "ipdr":
            r = analyses.cgnat(s)
            for x in r["shared"][:5]:
                fact(f"{x['ip']} was shared by {x['subscribers']} subscribers between {x['first']} and {x['last']}.",
                     f"{x['ip']} को {x['first']} से {x['last']} के बीच {x['subscribers']} ग्राहकों ने साझा किया।", _cite(names, x["cite"], time=x["first"]))
        elif intent == "devices":
            r = analyses.devices(s)
            hs = [h for h in r["handset_changes"] if not subj or h["number"] == subj][:5]
            for h in hs:
                for i in h["imeis"][:4]:
                    fact(f"{h['number']} used handset IMEI {i['imei']} from {i['first']} to {i['last']} ({i['events']} records).",
                         f"{h['number']} ने IMEI {i['imei']} वाला हैंडसेट {i['first']} से {i['last']} तक चलाया ({i['events']} रिकॉर्ड)।", _cite(names, i["cite_first"], number=h["number"], time=i["first"]))
            if not subj:
                for sm in r["sim_changes"][:3]:
                    for n in sm["numbers"][:3]:
                        fact(f"Handset {sm['imei']} carried SIM {n['number']} from {n['first']} to {n['last']}.",
                             f"हैंडसेट {sm['imei']} में {n['first']} से {n['last']} तक सिम {n['number']} थी।", _cite(names, n["cite_first"], number=n["number"], time=n["first"]))
        elif intent == "between" and len(e["numbers"]) >= 2:
            a, b = e["numbers"][:2]
            r = analyses.contacts(Scope.of(case_id, params), subject=a, limit=500)
            x = next((c for c in r["contacts"] if c["number"] == b), None)
            if x:
                fact(f"{a} and {b}: {x['events']} calls and SMS ({x['calls']} calls, {x['sms']} SMS); first contact {x['first']}.",
                     f"{a} और {b}: {x['events']} कॉल और SMS ({x['calls']} कॉल, {x['sms']} SMS); पहला संपर्क {x['first']}।", _cite(names, x["cite_first"], number=b, time=x["first"]))
                fact(f"Last contact between them: {x['last']}.", f"उनके बीच अंतिम संपर्क: {x['last']}।", _cite(names, x["cite_last"], number=b, time=x["last"]))
        elif intent == "common":
            r = analyses.common(s, e["numbers"] if len(e["numbers"]) >= 2 else None)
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
                fact(f"{subj} was on cell {x['cell']}{' (' + x['place'] + ')' if x['place'] else ''} from {x['first']} to {x['last']}.",
                     f"{subj} {x['first']} से {x['last']} तक सेल {x['cell']}{' (' + x['place'] + ')' if x['place'] else ''} पर था।", _cite(names, x["cite"], number=subj, time=x["first"]))
        elif intent == "summary":
            r = analyses.summary(s)
            for x in r["per_file"][:10]:
                fact(f"{x['file']}: {x['rows']} rows, {x['first']} to {x['last']}.", f"{x['file']}: {x['rows']} पंक्तियाँ, {x['first']} से {x['last']}।",
                     {"file_id": x["file_id"], "file": x["file"], "line": None, "time": x["first"]})
        elif intent == "contacts":
            r = analyses.contacts(s, subj)
            for x in r["contacts"][:5]:
                who = subj or "the subjects"
                fact(f"{x['number']} was in contact with {who} {x['events']} times ({x['calls']} calls, {x['sms']} SMS), first on {x['first']}.",
                     f"{x['number']} का {subj or 'सब्जेक्ट'} से {x['events']} बार संपर्क ({x['calls']} कॉल, {x['sms']} SMS), पहली बार {x['first']}।",
                     _cite(names, x["cite_first"], number=x["number"], time=x["first"]))
        else:
            r = {"files_used": s.used()}
    except (ValueError, KeyError):
        r = {"files_used": s.used()}
    if not facts:
        return {"lang": lang, "intent": intent, "answer": NO_DATA[lang], "facts": [], "files_used": r.get("files_used", s.used()), "grounded": True}
    lead = {"en": f"From the uploaded data ({len(r.get('files_used', []))} files):", "hi": f"अपलोड किए गए डेटा से ({len(r.get('files_used', []))} फ़ाइलें):"}[lang]
    return {"lang": lang, "intent": intent, "answer": lead, "facts": facts, "files_used": r.get("files_used", []), "grounded": True}
