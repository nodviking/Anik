"""Findings and the draft report on any case (v5).

An answer of the assistant, or a result of an analysis, is saved as an observation. It becomes a finding only when
an officer who may verify findings has checked each cited row and verified it (or rejects it). The draft report
holds the case summary, the files, the verified findings and every cited row exactly as received, as PDF and Excel.
"""

from __future__ import annotations

import io
import json
import secrets
import time
from pathlib import Path
from typing import Any

import duckdb

from .. import state
from ..auditlog import audit
from . import analyses, store
from .query import Scope

state.add_schema("""
CREATE TABLE IF NOT EXISTS v5_findings (id TEXT PRIMARY KEY, case_id TEXT NOT NULL, text TEXT NOT NULL, facts TEXT NOT NULL, source TEXT NOT NULL,
  status TEXT NOT NULL, created_by TEXT NOT NULL, created_at REAL NOT NULL, verified_by TEXT, verified_at REAL, note TEXT);
""")


def create(case_id: str, text: str, facts: list[dict[str, Any]], source: str, by: str) -> dict[str, Any]:
    cited = [f for f in facts if f.get("cite") and f["cite"].get("file_id")]
    if not cited:
        raise ValueError("An observation needs at least one cited row.")
    fid = "OB-" + secrets.token_hex(3).upper()
    state.execute("INSERT INTO v5_findings (id, case_id, text, facts, source, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, 'observation', ?, ?)",
                  (fid, case_id, text.strip()[:2000], json.dumps(cited), source[:200], by, time.time()))
    audit(by, "finding.observation.saved", None, case=case_id, finding=fid, source=source[:80], citations=len(cited))
    return get(fid) or {}


def get(fid: str) -> dict[str, Any] | None:
    r = state.one("SELECT * FROM v5_findings WHERE id = ?", (fid,))
    if r:
        r["facts"] = json.loads(r["facts"])
    return r


def list_(case_id: str) -> list[dict[str, Any]]:
    out = state.query("SELECT * FROM v5_findings WHERE case_id = ? ORDER BY created_at", (case_id,))
    for r in out:
        r["facts"] = json.loads(r["facts"])
    return out


def decide(fid: str, by: str, verify: bool, checked: int, note: str) -> dict[str, Any]:
    f = get(fid)
    if not f:
        raise KeyError("No such observation.")
    if f["status"] != "observation":
        raise ValueError("This one was already decided.")
    if verify and checked < len(f["facts"]):
        raise ValueError("Open and tick every cited row before verifying.")
    state.execute("UPDATE v5_findings SET status = ?, verified_by = ?, verified_at = ?, note = ? WHERE id = ?",
                  ("finding" if verify else "rejected", by, time.time(), note.strip()[:1000], fid))
    audit(by, "finding.verified" if verify else "finding.rejected", None, case=f["case_id"], finding=fid)
    return get(fid) or {}


def draft(case_id: str) -> dict[str, Any]:
    """The officer's report draft: title, introduction, conclusion and the verified findings to include (all by default)."""
    d: dict[str, Any] = state.kv_get(f"report_draft:{case_id}") or {}
    return {"title": d.get("title") or "", "intro": d.get("intro") or "", "conclusion": d.get("conclusion") or "", "exclude": d.get("exclude") or [],
            "saved_at": d.get("saved_at"), "saved_by": d.get("saved_by")}


def save_draft(case_id: str, body: dict[str, Any], by: str) -> dict[str, Any]:
    intro, concl = str(body.get("intro") or "")[:6000], str(body.get("conclusion") or "")[:6000]
    d: dict[str, Any] = {"title": str(body.get("title") or "")[:200], "intro": intro, "conclusion": concl,
         "exclude": [str(x) for x in (body.get("exclude") or [])][:200], "saved_at": time.time(), "saved_by": by}
    state.kv_set(f"report_draft:{case_id}", d)
    audit(by, "report.draft.saved", None, case=case_id, chars=len(intro) + len(concl))
    return draft(case_id)


def cited_rows(case_id: str, facts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Each cited row exactly as received, with its file and line."""
    out = []
    con = duckdb.connect()
    try:
        for x in facts:
            c = x.get("cite") or {}
            f = store.file(c.get("file_id") or "")
            if not f or f["case_id"] != case_id or not f["parquet"] or c.get("line") is None:
                continue
            r = con.execute(f"SELECT raw FROM '{f['parquet']}' WHERE line_no = ?", [int(c["line"])]).fetchone()
            if r:
                out.append({"file": f["name"], "line": int(c["line"]), "header": ",".join(f["header"] or []), "raw": r[0], "operator": f["operator"], "layout": f["layout"]})
    finally:
        con.close()
    return out


def _summary(case_id: str) -> dict[str, Any]:
    s = Scope(case_id)
    summ = analyses.summary(s)
    files = store.files(case_id)
    subs = store.subjects(case_id)
    ex = set(draft(case_id)["exclude"])
    found = [f for f in list_(case_id) if f["status"] == "finding" and f["id"] not in ex]
    return {"summary": summ, "files": files, "subjects": subs, "findings": found, "rows": [r for f in found for r in cited_rows(case_id, f["facts"])]}


X: dict[str, dict[str, Any]] = {
    "en": {"sheets": ("Summary", "Files", "Findings", "Cited rows"), "case": "Case", "title": "Title", "intro": "Introduction", "conclusion": "Conclusion",
           "records": "Records", "first": "First record", "last": "Last record", "verified": "Verified findings", "subjects": "Subjects",
           "files": ["File", "Operator", "Layout", "Record type", "Rows", "SHA-256", "Status", "Received from", "Nodal officer", "Received on", "How received", "Reference"],
           "findings": ["No.", "Finding", "Verified by", "Fact", "File", "Line"], "rows": ["File", "Line", "Operator", "Layout", "Header as received", "Row as received"]},
    "hi": {"sheets": ("सारांश", "फ़ाइलें", "निष्कर्ष", "उद्धृत पंक्तियाँ"), "case": "केस", "title": "शीर्षक", "intro": "परिचय", "conclusion": "निष्कर्ष टिप्पणी",
           "records": "रिकॉर्ड", "first": "पहला रिकॉर्ड", "last": "आख़िरी रिकॉर्ड", "verified": "सत्यापित निष्कर्ष", "subjects": "सब्जेक्ट",
           "files": ["फ़ाइल", "ऑपरेटर", "लेआउट", "रिकॉर्ड प्रकार", "पंक्तियाँ", "SHA-256", "स्थिति", "किससे प्राप्त", "नोडल अधिकारी", "प्राप्ति की तारीख", "कैसे प्राप्त", "संदर्भ"],
           "findings": ["क्रमांक", "निष्कर्ष", "किसने सत्यापित किया", "तथ्य", "फ़ाइल", "लाइन"], "rows": ["फ़ाइल", "लाइन", "ऑपरेटर", "लेआउट", "जैसा मिला वैसा हेडर", "जैसी मिली वैसी पंक्ति"]},
}


def report_xlsx(case_id: str, title: str, lang: str = "en") -> bytes:
    """The draft report as Excel, sheet and column names in the officer's language; record values as received."""
    from openpyxl import Workbook
    h = X.get(lang, X["en"])
    d = _summary(case_id)
    dr = draft(case_id)
    wb = Workbook()
    ws = wb.active
    ws.title = h["sheets"][0]
    ws.append([h["case"], case_id])
    ws.append([h["title"], dr["title"] or title])
    if dr["intro"]:
        ws.append([h["intro"], dr["intro"]])
    ws.append([h["records"], d["summary"]["rows"]])
    ws.append([h["first"], d["summary"]["first"]])
    ws.append([h["last"], d["summary"]["last"]])
    ws.append([h["verified"], len(d["findings"])])
    if dr["conclusion"]:
        ws.append([h["conclusion"], dr["conclusion"]])
    ws.append([])
    ws.append([h["subjects"]])
    for idx, x in enumerate(d["subjects"]):
        ws.append([_subject_line(x, idx), x["value"], x["kind"], x["label"]])
    wf = wb.create_sheet(h["sheets"][1])
    wf.append(h["files"])
    for f in d["files"]:
        pv = f.get("provenance") or {}
        wf.append([f["name"], f["operator"], f["layout"], f["kind"], (f["quality"] or {}).get("rows"), f["sha256"], f["status"], pv.get("sender", ""), pv.get("nodal_officer", ""),
                   _when(pv.get("received_on", "")), pv.get("medium", ""), pv.get("reference", "")])
    wn = wb.create_sheet(h["sheets"][2])
    wn.append(h["findings"])
    for i, f in enumerate(d["findings"], 1):
        for x in f["facts"]:
            wn.append([i, f["text"], f["verified_by"], x["text"], x["cite"].get("file"), x["cite"].get("line")])
    wr = wb.create_sheet(h["sheets"][3])
    wr.append(h["rows"])
    for r in d["rows"]:
        wr.append([r["file"], r["line"], r["operator"], r["layout"], r["header"], r["raw"]])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


FONTS = Path(__file__).resolve().parents[1] / "assets" / "fonts"
H: dict[str, dict[str, str]] = {
    "en": {"title": "Draft analysis report: {case}", "prepared": "Prepared by {by} on {at} IST. Draft: not for issue until reviewed.", "summary": "Case summary",
           "summary_line": "{rows} records in {files} files, from {first} to {last}.", "subjects": "Subjects", "files": "Evidence files", "file": "File",
           "op": "Operator and layout", "rows": "Rows", "sha": "SHA-256", "received": "Received from, on", "findings": "Verified findings", "none": "No finding has been verified yet.",
           "verified": "Verified by {who} on {at}.", "source": "Source: {file}, line {line}", "cited": "Cited rows as received", "header": "Header as received", "row": "Row as received", "intro": "Introduction", "conclusion": "Conclusion",
           "capped": "Showing {n} of {total} cited rows. See the Excel report for all rows.", "officer": "Officer: {name}, {designation} ({id})",
           "cert": "Certificate under Section 63, Bharatiya Sakshya Adhiniyam, 2023 (draft)",
           "cert_body": (
               "I, {name}, {designation}, certify that the electronic records listed under Evidence files were produced from the computer system ANIK, which was in regular use for the analysis of call and internet records received from telecom operators. "
               "During the period of use the system operated properly. "
               "The records were received as stated against each file, their SHA-256 values were computed on receipt and are shown above, and they were not altered. "
               "This certificate is a draft and must be reviewed, completed and signed before it is issued."
           ),
           "sign": "Signature: ____________________     Place: ____________________     Date: ____________________"},
    "hi": {"title": "मसौदा विश्लेषण रिपोर्ट: {case}", "prepared": "{by} द्वारा {at} IST पर तैयार। मसौदा: समीक्षा से पहले जारी नहीं।", "summary": "केस सारांश",
           "summary_line": "{files} फ़ाइलों में {rows} रिकॉर्ड, {first} से {last} तक।", "subjects": "सब्जेक्ट", "files": "साक्ष्य फ़ाइलें", "file": "फ़ाइल",
           "op": "ऑपरेटर और लेआउट", "rows": "पंक्तियाँ", "sha": "SHA-256", "received": "किससे, कब मिली", "findings": "सत्यापित निष्कर्ष", "none": "अभी कोई निष्कर्ष सत्यापित नहीं हुआ।",
           "verified": "{who} द्वारा {at} को सत्यापित।", "source": "स्रोत: {file}, लाइन {line}", "cited": "जैसी मिलीं वैसी उद्धृत पंक्तियाँ", "header": "जैसा मिला वैसा हेडर", "row": "जैसी मिली वैसी पंक्ति", "intro": "परिचय", "conclusion": "निष्कर्ष टिप्पणी",
           "capped": "{total} में से {n} उद्धृत पंक्तियाँ दिखाई गई हैं। सभी पंक्तियों के लिए Excel रिपोर्ट देखें।", "officer": "अधिकारी: {name}, {designation} ({id})",
           "cert": "भारतीय साक्ष्य अधिनियम, 2023 की धारा 63 के अंतर्गत प्रमाणपत्र (मसौदा)",
           "cert_body": (
               "मैं, {name}, {designation}, प्रमाणित करता/करती हूँ कि साक्ष्य फ़ाइलें शीर्षक के अंतर्गत सूचीबद्ध इलेक्ट्रॉनिक अभिलेख कंप्यूटर प्रणाली ANIK से तैयार किए गए हैं, जो टेलीकॉम ऑपरेटरों से प्राप्त कॉल और इंटरनेट अभिलेखों के विश्लेषण के लिए नियमित उपयोग में थी। "
               "उपयोग की अवधि में प्रणाली ठीक से कार्य कर रही थी। "
               "अभिलेख प्रत्येक फ़ाइल के सामने लिखे अनुसार प्राप्त हुए, प्राप्ति पर उनके SHA-256 मान निकाले गए जो ऊपर दिए गए हैं, और उनमें कोई बदलाव नहीं किया गया। "
               "यह प्रमाणपत्र मसौदा है और जारी करने से पहले इसकी समीक्षा, पूर्ति और हस्ताक्षर आवश्यक हैं।"
           ),
           "sign": "हस्ताक्षर: ____________________     स्थान: ____________________     तारीख: ____________________"},
}
PDF_ROWS = 50


def _group55(val: str) -> str:
    s = "".join(ch for ch in (val or "") if ch.isdigit())
    if len(s) == 12 and s.startswith("91") and s[2] in "6789":
        s = s[2:]
    if len(s) == 11 and s.startswith("0") and s[1] in "6789":
        s = s[1:]
    return f"{s[:5]} {s[5:]}" if len(s) == 10 else (val or "")


def _subject_line(x: dict[str, Any], index: int = 0) -> str:
    import re as _re
    lbl = str(x.get("label") or "").strip()
    val = str(x.get("value") or "").strip()
    m = _re.match(r"^(?:Suspect|Subject)\s+([A-Za-z0-9]+)", lbl, _re.I)
    if m:
        code = f"S{m[1]}" if m[1].isdigit() else m[1][:4].upper()
    elif _re.match(r"^(?:Complainant|Victim)\b", lbl, _re.I):
        code = "V"
    elif x.get("kind") == "imei":
        code = f"IMEI {val[-4:]}"
    else:
        code = f"S{index + 1}"
    role = lbl or ("Complainant" if code == "V" else "")
    grouped = _group55(val)
    return f"{code} · {grouped} · {role}" if role else f"{code} · {grouped}"


def _when(v: str) -> str:
    from .custody import _when as w
    return w(v)


def report_pdf(case_id: str, title: str, by: str, lang: str = "en") -> bytes:
    """The draft report as PDF in English or Hindi. Text is shaped with HarfBuzz, so Devanagari headings come out
    right and stay text (searchable, copyable). Record data is printed as received, never translated."""
    from fpdf import FPDF

    h = H.get(lang, H["en"])
    d = _summary(case_id)
    pdf = FPDF(format="A4")
    pdf.set_margins(15, 15, 15)
    pdf.set_auto_page_break(True, 15)
    for style, w in (("", "400"), ("B", "600")):
        pdf.add_font("Noto", style, str(FONTS / f"NotoSansDevanagari-latin-{w}.ttf"))
        pdf.add_font("NotoDeva", style, str(FONTS / f"NotoSansDevanagari-devanagari-{w}.ttf"))
    pdf.set_fallback_fonts(["NotoDeva"])
    pdf.set_text_shaping(True)
    pdf.set_title(h["title"].format(case=case_id))
    from ..auth.officers import DIRECTORY
    off = DIRECTORY.get(by, {})
    name, desig = off.get("name", by), off.get("designation", "")
    pdf.set_author(name)
    pdf.add_page()

    def para(text: str, size: float = 10, bold: bool = False, gap: float = 1.5) -> None:
        pdf.set_font("Noto", "B" if bold else "", size)
        pdf.multi_cell(0, size * 0.5, str(text), new_x="LMARGIN", new_y="NEXT")
        pdf.ln(gap)

    dr = draft(case_id)
    para(h["title"].format(case=case_id), 16, True)
    para(dr["title"] or title, 11)
    para(h["prepared"].format(by=name, at=time.strftime("%d-%m-%Y %H:%M")), 9)
    para(h["officer"].format(name=name, designation=desig, id=by), 9)
    sm = d["summary"]
    if dr["intro"]:
        para(h["intro"], 13, True)
        para(dr["intro"], 10)
    para(h["summary"], 13, True)
    para(h["summary_line"].format(rows=f"{sm['rows']:,}", files=len(sm["per_file"]), first=_when(str(sm["first"] or "")), last=_when(str(sm["last"] or ""))))
    para(h["subjects"], 13, True)
    for idx, x in enumerate(d["subjects"]):
        para(_subject_line(x, idx), gap=0.5)
    para(h["files"], 13, True)
    pdf.set_font("Noto", "", 7)
    with pdf.table(col_widths=(60, 34, 14, 40, 32), text_align="LEFT", line_height=3.5) as t:
        t.row([h["file"], h["op"], h["rows"], h["received"], h["sha"]])
        for f in d["files"]:
            pv = f.get("provenance") or {}
            t.row([f["name"], f"{f['operator'] or ''} {f['layout'] or ''}", str((f["quality"] or {}).get("rows", "")), f"{pv.get('sender', '')} {_when(pv.get('received_on', ''))}".strip(), f["sha256"]])
    pdf.ln(3)
    para(h["findings"], 13, True)
    if not d["findings"]:
        para(h["none"])
    for i, f in enumerate(d["findings"], 1):
        para(f"{i}. {f['text']}", 11, True, 0.5)
        para(h["verified"].format(who=f["verified_by"], at=time.strftime("%d-%m-%Y %H:%M", time.localtime(f["verified_at"]))), 9)
        for x in f["facts"]:
            c = x["cite"]
            para(f"{x['text']}  [{h['source'].format(file=c.get('file'), line=c.get('line'))}]", 9, gap=0.8)
    if dr["conclusion"]:
        para(h["conclusion"], 13, True)
        para(dr["conclusion"], 10)
    para(h["cited"], 13, True)
    if len(d["rows"]) > PDF_ROWS:
        para(h["capped"].format(n=PDF_ROWS, total=len(d["rows"])), 9, True)
    for r in d["rows"][:PDF_ROWS]:
        para(f"{r['file']}, {h['source'].format(file='', line=r['line']).split(',')[-1].strip()} ({r['operator']} {r['layout']})", 9, True, 0.3)
        para(f"{h['header']}: {r['header'][:1500]}", 7, gap=0.3)
        para(f"{h['row']}: {r['raw'][:1500]}", 7, gap=2)
    pdf.add_page()
    para(h["cert"], 13, True)
    para(h["cert_body"].format(name=name, designation=desig or by), 10, gap=6)
    para(h["sign"], 9)
    return bytes(pdf.output())
