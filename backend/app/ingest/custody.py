"""Chain of custody of one evidence file: the details given when it was received (who sent it, the operator's nodal
officer, when, how, the request reference), its SHA-256, the custody log read from the audit chain, a check of the
hash against the write-once original, and a draft certificate under Section 63 of the Bharatiya Sakshya Adhiniyam,
2023 (Part A), in English or Hindi, for the officer to check, complete and sign by hand.
"""

from __future__ import annotations

import hashlib
import json
import time
from pathlib import Path
from typing import Any

from ..auditlog import AUDIT, _load, audit
from . import store


def _sha(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def log(case_id: str, fid: str, limit: int = 500) -> list[dict[str, Any]]:
    """Every audit event that names this file, oldest first: when, who, what, and the details that matter."""
    if not AUDIT:
        _load()
    out: list[dict[str, Any]] = []
    for e in AUDIT:
        try:
            b = json.loads(e["body"])
        except ValueError:
            continue
        if b.get("case") != case_id:
            continue
        if b.get("file_id") != fid and fid not in (b.get("files") or []):
            continue
        keep = {k: b[k] for k in ("sha256", "size", "rows", "status", "ok", "line", "format", "view", "lang") if k in b}
        out.append({"at": b.get("at"), "officer": b.get("officer"), "event": b.get("event"), "device": b.get("device"), "detail": keep})
    return out[-limit:]


def check_hash(case_id: str, fid: str, by: str, device: str | None = None) -> dict[str, Any]:
    f = store.file(fid)
    if not f or f["case_id"] != case_id:
        raise KeyError("No such file.")
    now = _sha(Path(f["original"]))
    ok = now == f["sha256"]
    audit(by, "evidence.hash.checked", device, case=case_id, file_id=fid, sha256=now, ok=ok)
    return {"ok": ok, "sha256": now, "at": time.time()}


T: dict[str, dict[str, str]] = {
    "en": {
        "title": "Certificate under Section 63(4)(c) of the Bharatiya Sakshya Adhiniyam, 2023",
        "part": "Part A (to be filled by the party). DRAFT: check every line, complete the blanks and sign by hand.",
        "case": "Case {case}: {title}",
        "s1": "I, {name}, {designation}, state as follows about the electronic record described below.",
        "s2": "The record is a copy of {kind} received from {sender}{nodal} on {received} by {medium}{ref}.",
        "s3": "On receipt it was stored without change, write once, on the ANIK unit server of this unit, where the officers of the case read it through the software. The original as received is kept; nothing is edited in it.",
        "s4": "Its SHA-256 hash value was computed when it was received and again on {checked}. Both are the value given below, so the record is the same as received.",
        "s5": "The computer system was in regular use for this purpose and worked properly during the period; any fault would not affect the record or its accuracy.",
        "s6": "The certificate of the service provider for its own system, given with the record, is to be attached.",
        "rec": "The electronic record", "file": "File name", "size": "Size", "bytes": "{n} bytes", "op": "Operator and kind", "rows": "Rows read",
        "sha": "SHA-256 hash value", "recv": "Received from", "nodal": "Nodal officer", "on": "Received on", "how": "How received", "refno": "Request or reference number",
        "device": "Computer system", "device_v": "ANIK unit server, case store (write-once originals)",
        "place": "Place: ________________", "date": "Date: {date}", "sign": "Signature: ________________", "name_l": "Name and designation: {name}, {designation}",
        "partb": "Part B (to be filled by the expert) is left blank in this draft.",
        "not_given": "not given", "cdr": "call detail records", "ipdr": "internet session records", "tower": "tower dump records",
    },
    "hi": {
        "title": "भारतीय साक्ष्य अधिनियम, 2023 की धारा 63(4)(ग) के अंतर्गत प्रमाण पत्र",
        "part": "भाग क (पक्षकार द्वारा भरा जाए)। मसौदा: हर पंक्ति जाँचें, रिक्त स्थान भरें और हाथ से हस्ताक्षर करें।",
        "case": "केस {case}: {title}",
        "s1": "मैं, {name}, {designation}, नीचे बताए इलेक्ट्रॉनिक अभिलेख के बारे में यह कथन करता/करती हूँ।",
        "s2": "यह अभिलेख {kind} की प्रति है, जो {sender}{nodal} से {received} को {medium} द्वारा प्राप्त हुई{ref}।",
        "s3": "प्राप्त होते ही इसे बिना बदलाव के, केवल एक बार लिखे जाने योग्य रूप में, इस इकाई के ANIK यूनिट सर्वर पर रखा गया, जहाँ केस के अधिकारी सॉफ़्टवेयर से इसे पढ़ते हैं। प्राप्त मूल प्रति रखी गई है; उसमें कोई बदलाव नहीं किया गया।",
        "s4": "इसका SHA-256 हैश मान प्राप्ति पर और फिर {checked} को निकाला गया। दोनों नीचे दिया गया मान हैं, अतः अभिलेख वैसा ही है जैसा प्राप्त हुआ था।",
        "s5": "कंप्यूटर प्रणाली इस काम के लिए नियमित उपयोग में थी और इस अवधि में ठीक से काम कर रही थी; कोई भी खराबी अभिलेख या उसकी शुद्धता को प्रभावित नहीं करती।",
        "s6": "सेवा प्रदाता का अपनी प्रणाली के लिए, अभिलेख के साथ दिया गया प्रमाण पत्र संलग्न किया जाए।",
        "rec": "इलेक्ट्रॉनिक अभिलेख", "file": "फ़ाइल का नाम", "size": "आकार", "bytes": "{n} बाइट", "op": "ऑपरेटर और प्रकार", "rows": "पढ़ी गई पंक्तियाँ",
        "sha": "SHA-256 हैश मान", "recv": "किससे प्राप्त", "nodal": "नोडल अधिकारी", "on": "प्राप्ति की तारीख", "how": "कैसे प्राप्त", "refno": "माँग या संदर्भ संख्या",
        "device": "कंप्यूटर प्रणाली", "device_v": "ANIK यूनिट सर्वर, केस भंडार (एक बार लिखी मूल प्रतियाँ)",
        "place": "स्थान: ________________", "date": "तारीख: {date}", "sign": "हस्ताक्षर: ________________", "name_l": "नाम और पद: {name}, {designation}",
        "partb": "भाग ख (विशेषज्ञ द्वारा भरा जाए) इस मसौदे में खाली छोड़ा गया है।",
        "not_given": "नहीं दिया गया", "cdr": "कॉल विवरण अभिलेख", "ipdr": "इंटरनेट सत्र अभिलेख", "tower": "टावर डंप अभिलेख",
    },
}


def _when(v: str) -> str:
    """'2026-09-01T10:00' as 01-09-2026 10:00 IST; anything else as given."""
    if len(v) >= 10 and v[4] == "-" and v[7] == "-":
        return f"{v[8:10]}-{v[5:7]}-{v[0:4]}" + (f" {v[11:16]} IST" if len(v) >= 16 else "")
    return v


def certificate_pdf(case_id: str, fid: str, by: str, lang: str = "en") -> bytes:
    """Draft Part A certificate. The hash is checked against the original first; a mismatch stops the draft."""
    from fpdf import FPDF

    from ..auth.officers import DIRECTORY
    from .outcome import FONTS

    f = store.file(fid)
    if not f or f["case_id"] != case_id:
        raise KeyError("No such file.")
    chk = check_hash(case_id, fid, by)
    if not chk["ok"]:
        raise ValueError("The file no longer matches the SHA-256 taken when it was received. Do not certify it; tell the unit administrator.")
    h = T.get(lang, T["en"])
    c = next((x for x in store.cases() if x["id"] == case_id), {"title": ""})
    me = DIRECTORY.get(by, {"name": by, "designation": ""})
    pv = f.get("provenance") or {}
    ng = h["not_given"]
    pdf = FPDF(format="A4")
    pdf.set_margins(18, 18, 18)
    pdf.set_auto_page_break(True, 18)
    for style, w in (("", "400"), ("B", "600")):
        pdf.add_font("Noto", style, str(FONTS / f"NotoSansDevanagari-latin-{w}.ttf"))
        pdf.add_font("NotoDeva", style, str(FONTS / f"NotoSansDevanagari-devanagari-{w}.ttf"))
    pdf.set_fallback_fonts(["NotoDeva"])
    pdf.set_text_shaping(True)
    pdf.set_title(h["title"])
    pdf.set_author(by)
    pdf.add_page()

    def para(text: str, size: float = 10, bold: bool = False, gap: float = 2) -> None:
        pdf.set_font("Noto", "B" if bold else "", size)
        pdf.multi_cell(0, size * 0.55, text, new_x="LMARGIN", new_y="NEXT")
        pdf.ln(gap)

    para(h["title"], 14, True, 1)
    para(h["part"], 9, gap=3)
    para(h["case"].format(case=case_id, title=c["title"]), 10, True)
    kind = h.get(f.get("kind") or "cdr", h["cdr"])
    para("1. " + h["s1"].format(name=me["name"], designation=me.get("designation", "")))
    para("2. " + h["s2"].format(kind=kind, sender=pv.get("sender") or ng, nodal=f", {pv['nodal_officer']}" if pv.get("nodal_officer") else "",
                                 received=_when(pv.get("received_on", "")) or ng, medium=pv.get("medium") or ng,
                                 ref=(f" ({h['refno']}: {pv['reference']})" if pv.get("reference") else "")))
    para("3. " + h["s3"])
    para("4. " + h["s4"].format(checked=time.strftime("%d-%m-%Y %H:%M IST", time.localtime(chk["at"]))))
    para("5. " + h["s5"])
    para("6. " + h["s6"], gap=4)
    para(h["rec"], 11, True, 1)
    pdf.set_font("Noto", "", 8.5)
    rows = [(h["file"], f["name"]), (h["size"], h["bytes"].format(n=f"{f['size']:,}")), (h["op"], f"{f.get('operator') or ''}, {kind}"),
            (h["rows"], f"{(f.get('quality') or {}).get('rows', 0):,}"), (h["sha"], f["sha256"]), (h["recv"], pv.get("sender") or ng),
            (h["nodal"], pv.get("nodal_officer") or ng), (h["on"], _when(pv.get("received_on", "")) or ng), (h["how"], pv.get("medium") or ng),
            (h["refno"], pv.get("reference") or ng), (h["device"], h["device_v"])]
    with pdf.table(col_widths=(45, 129), text_align="LEFT", line_height=4.5) as t:
        for a, b in rows:
            t.row([a, b])
    pdf.ln(6)
    para(h["place"], gap=1)
    para(h["date"].format(date=time.strftime("%d-%m-%Y")), gap=1)
    para(h["name_l"].format(name=me["name"], designation=me.get("designation", "")), gap=1)
    para(h["sign"], gap=5)
    para(h["partb"], 9)
    audit(by, "evidence.certificate.drafted", None, case=case_id, file_id=fid, sha256=f["sha256"], lang=lang)
    return bytes(pdf.output())
