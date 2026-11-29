"""One glossary for Pratap's explanations, the column hover cards and the page guides (glossary.json, English and
Hindi). Operator columns are matched to terms by the words they contain, so a header like CALLED_PARTY_NO or
IMEI_NUMBER gets the right meaning in any of the 12 layouts. Nothing here reads case data."""

from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

PATH = Path(__file__).with_name("glossary.json")
# Checked before the longest-match rule: a header like "First CGI Lat/Long" is a position, "LRN- B Party Number" is an LRN.
FIRST = ("lat_long", "lrn", "ip_type", "session_start", "session_end", "mac_id")
EXACT = {"ip": "public_ip", "address": "subscriber_details", "date": "call_date", "time": "call_time"}


@lru_cache(maxsize=1)
def data() -> dict[str, Any]:
    d: dict[str, Any] = json.loads(PATH.read_text(encoding="utf-8"))
    return d


def terms() -> dict[str, dict[str, Any]]:
    return {t["id"]: t for t in data()["terms"]}


def norm(h: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", h.lower())).strip()


@lru_cache(maxsize=2048)
def term_for_column(header: str) -> str | None:
    """The glossary term an operator column means, or None when the meaning is not added yet."""
    h = norm(header)
    if not h:
        return None
    if h in EXACT:
        return EXACT[h]
    if h.startswith("date ") or h.startswith("date of"):
        return "call_date"
    if "time of destination" in h:
        return "call_time"
    ts = terms()
    for tid in FIRST:
        if any(p in h for p in ts[tid]["columns"]):
            return tid
    best: tuple[int, str] | None = None
    for t in ts.values():
        for p in t["columns"]:
            if p in h and (best is None or len(p) > best[0]):
                best = (len(p), t["id"])
    return best[1] if best else None


NORMALISED = {  # ANIK's own column names
    "target": "a_party", "other": "b_party", "direction": "call_type", "service": "call_type", "start": "call_time", "end": "session_end",
    "duration": "duration", "cell_first": "first_cell", "cell_last": "last_cell", "bts_first": "bts_location", "lat": "lat_long", "lon": "lat_long",
    "imei": "imei", "imsi": "imsi", "lrn_operator": "lrn", "roaming": "roaming", "public_ip": "public_ip", "public_port": "port", "private_ip": "private_ip",
    "private_port": "port", "dest_ip": "destination", "dest_port": "destination", "bytes_up": "data_volume", "bytes_down": "data_volume", "apn": "apn",
    "rat": "rat", "connection": "connection_type", "protocol": "protocol",
}


def card(term_id: str, lang: str = "en", column: str | None = None) -> dict[str, Any] | None:
    t = terms().get(term_id)
    if not t:
        return None
    L = t["hi" if lang == "hi" else "en"]  # noqa: N806
    return {"id": t["id"], "short": t["short"], "full": L["full"], "meaning": L["meaning"], "example": L["example"], "related": t["related"],
            "column": column}


def column_card(header: str, lang: str = "en") -> dict[str, Any]:
    tid = NORMALISED.get(header) or term_for_column(header)
    c = card(tid, lang, header) if tid else None
    return c or {"id": None, "short": header, "full": header, "meaning": "अर्थ अभी जोड़ा नहीं गया।" if lang == "hi" else "Meaning not added yet.", "example": "",
                 "related": [], "column": header}


def missing(headers: list[str]) -> list[str]:
    return sorted({h.strip() for h in headers if h.strip() and not term_for_column(h)})


# ---------------------------------------------------------------- finding a term or a page in a question

WHAT = re.compile(r"\b(what (is|does|are)|meaning|means|mean\b|explain|full form|stand for|matlab|kya hai|kya hota|samjhao)\b|मतलब|क्या है|क्या होता|समझाओ|अर्थ|पूरा नाम", re.I)
PAGE_Q = re.compile(r"what (is|does|are) (this|the) (page|screen|chart|map|table|view)|(this|the) (page|screen) (is )?for\b|explain (this|the) (page|screen)|"
                    r"what am i looking at|(ye|yeh|is) page (kya|ka|kis)|(यह|ये) पेज (किस|क्या)|इस पेज का|इस पन्ने", re.I)


@lru_cache(maxsize=1)
def _term_patterns() -> list[tuple[re.Pattern[str], str]]:
    out: list[tuple[re.Pattern[str], str]] = []
    for t in data()["terms"]:
        words = {t["short"], t["en"]["full"].split(" (")[0]}
        words |= {w for w in t["hi"]["full"].replace("(", " (").split(" (") if w.strip()}
        for w in words:
            w = w.strip()
            if len(w) >= 2:
                out.append((re.compile(r"(?<![\wऀ-ॿ])" + re.escape(w) + r"(?![\wऀ-ॿ])", re.I), t["id"]))
    out.sort(key=lambda x: -len(x[0].pattern))
    return out


def term_in(q: str) -> str | None:
    for rx, tid in _term_patterns():
        if rx.search(q):
            return tid
    return None


def howto_in(q: str) -> dict[str, Any] | None:
    low = q.lower()
    for h in data()["howto"]:
        if any(all(w in low for w in m.split()) for m in h["match"]):
            return dict(h)
    return None


def page_for(path: str) -> dict[str, Any] | None:
    """The guide whose path pattern matches the longest part of the page path."""
    best: tuple[int, dict[str, Any]] | None = None
    for p in data()["pages"]:
        rx = "^" + re.sub(r":[A-Za-z]+", "[^/]+", p["path"]) + "$"
        if re.match(rx, path.split("?")[0]) and (best is None or len(p["path"]) > best[0]):
            best = (len(p["path"]), p)
    if best:
        return best[1]
    if re.match(r"^/cases/[^/]+/(assistant|pratap)", path):
        found: dict[str, Any] = next(p for p in data()["pages"] if p["id"] == "pratap")
        return found
    return None
