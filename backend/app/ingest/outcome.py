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
    found = [f for f in list_(case_id) if f["status"] == "finding"]
    return {"summary": summ, "files": files, "subjects": subs, "findings": found, "rows": [r for f in found for r in cited_rows(case_id, f["facts"])]}


def report_xlsx(case_id: str, title: str) -> bytes:
    from openpyxl import Workbook
    d = _summary(case_id)
    wb = Workbook()
    ws = wb.active
    ws.title = "Summary"
    ws.append(["Case", case_id])
    ws.append(["Title", title])
    ws.append(["Records", d["summary"]["rows"]])
    ws.append(["First record", d["summary"]["first"]])
    ws.append(["Last record", d["summary"]["last"]])
    ws.append(["Verified findings", len(d["findings"])])
    ws.append([])
    ws.append(["Subjects"])
    for s in d["subjects"]:
        ws.append([s["value"], s["kind"], s["label"]])
    wf = wb.create_sheet("Files")
    wf.append(["File", "Operator", "Layout", "Record type", "Rows", "SHA-256", "Status", "Received from", "Received on", "How received"])
    for f in d["files"]:
        pv = f.get("provenance") or {}
        wf.append([f["name"], f["operator"], f["layout"], f["kind"], (f["quality"] or {}).get("rows"), f["sha256"], f["status"], pv.get("sender", ""), pv.get("received_on", ""), pv.get("medium", "")])
    wn = wb.create_sheet("Findings")
    wn.append(["ID", "Finding", "Verified by", "Fact", "File", "Line"])
    for f in d["findings"]:
        for x in f["facts"]:
            wn.append([f["id"], f["text"], f["verified_by"], x["text"], x["cite"].get("file"), x["cite"].get("line")])
    wr = wb.create_sheet("Cited rows")
    wr.append(["File", "Line", "Operator", "Layout", "Header as received", "Row as received"])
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
           "verified": "Verified by {who} on {at}.", "source": "Source: {file}, line {line}", "cited": "Cited rows as received", "header": "Header as received", "row": "Row as received"},
    "hi": {"title": "मसौदा विश्लेषण रिपोर्ट: {case}", "prepared": "{by} द्वारा {at} IST पर तैयार। मसौदा: समीक्षा से पहले जारी नहीं।", "summary": "केस सारांश",
           "summary_line": "{files} फ़ाइलों में {rows} रिकॉर्ड, {first} से {last} तक।", "subjects": "सब्जेक्ट", "files": "साक्ष्य फ़ाइलें", "file": "फ़ाइल",
           "op": "ऑपरेटर और लेआउट", "rows": "पंक्तियाँ", "sha": "SHA-256", "received": "किससे, कब मिली", "findings": "सत्यापित निष्कर्ष", "none": "अभी कोई निष्कर्ष सत्यापित नहीं हुआ।",
           "verified": "{who} द्वारा {at} को सत्यापित।", "source": "स्रोत: {file}, लाइन {line}", "cited": "जैसी मिलीं वैसी उद्धृत पंक्तियाँ", "header": "जैसा मिला वैसा हेडर", "row": "जैसी मिली वैसी पंक्ति"},
}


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
    pdf.set_author(by)
    pdf.add_page()

    def para(text: str, size: float = 10, bold: bool = False, gap: float = 1.5) -> None:
        pdf.set_font("Noto", "B" if bold else "", size)
        pdf.multi_cell(0, size * 0.5, str(text), new_x="LMARGIN", new_y="NEXT")
        pdf.ln(gap)

    para(h["title"].format(case=case_id), 16, True)
    para(title, 11)
    para(h["prepared"].format(by=by, at=time.strftime("%d-%m-%Y %H:%M")), 9)
    sm = d["summary"]
    para(h["summary"], 13, True)
    para(h["summary_line"].format(rows=f"{sm['rows']:,}", files=len(sm["per_file"]), first=sm["first"], last=sm["last"]))
    para(h["subjects"], 13, True)
    for x in d["subjects"]:
        para(f"{x['value']}  {x['label'] or ''}", gap=0.5)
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
    for f in d["findings"]:
        para(f"{f['id']}: {f['text']}", 11, True, 0.5)
        para(h["verified"].format(who=f["verified_by"], at=time.strftime("%d-%m-%Y %H:%M", time.localtime(f["verified_at"]))), 9)
        for x in f["facts"]:
            c = x["cite"]
            para(f"{x['text']}  [{h['source'].format(file=c.get('file'), line=c.get('line'))}]", 9, gap=0.8)
    para(h["cited"], 13, True)
    for r in d["rows"]:
        para(f"{r['file']}, {h['source'].format(file='', line=r['line']).split(',')[-1].strip()} ({r['operator']} {r['layout']})", 9, True, 0.3)
        para(f"{h['header']}: {r['header'][:1500]}", 7, gap=0.3)
        para(f"{h['row']}: {r['raw'][:1500]}", 7, gap=2)
    return bytes(pdf.output())
