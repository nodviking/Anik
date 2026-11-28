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
    wf.append(["File", "Operator", "Layout", "Record type", "Rows", "SHA-256", "Status"])
    for f in d["files"]:
        wf.append([f["name"], f["operator"], f["layout"], f["kind"], (f["quality"] or {}).get("rows"), f["sha256"], f["status"]])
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


def report_pdf(case_id: str, title: str, by: str) -> bytes:
    from xml.sax.saxutils import escape

    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    d = _summary(case_id)
    st = getSampleStyleSheet()
    small = st["BodyText"].clone("small", fontSize=7.5, leading=9, fontName="Courier")
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm, topMargin=15 * mm, bottomMargin=15 * mm,
                            title=f"Draft report {case_id}", author=by, pageCompression=0)
    def p(text: Any, style: Any = "BodyText") -> Any:
        return Paragraph(escape(str(text)), st[style] if isinstance(style, str) else style)

    story: list[Any] = [p(f"Draft analysis report: {case_id}", "Title"), p(title), p(f"Prepared by {by} on {time.strftime('%d-%m-%Y %H:%M')} IST. Draft: not for issue until reviewed."), Spacer(1, 6)]
    sm = d["summary"]
    story += [p("Case summary", "Heading2"), p(f"{sm['rows']} records in {len(sm['per_file'])} files, from {sm['first']} to {sm['last']}.")]
    story += [p("Subjects", "Heading2")] + [p(f"{s['value']} ({s['label']})") for s in d["subjects"]]
    story += [p("Evidence files", "Heading2")]
    rows = [["File", "Operator / layout", "Rows", "SHA-256"]] + [[Paragraph(escape(f["name"]), small), f"{f['operator']} {f['layout']}", str((f["quality"] or {}).get("rows", "")), Paragraph(f["sha256"], small)] for f in d["files"]]
    t = Table(rows, colWidths=[60 * mm, 35 * mm, 15 * mm, 70 * mm], repeatRows=1)
    t.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.3, colors.grey), ("FONTSIZE", (0, 0), (-1, -1), 7.5), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    story += [t, p("Verified findings", "Heading2")]
    if not d["findings"]:
        story.append(p("No finding has been verified yet."))
    for f in d["findings"]:
        story += [p(f"{f['id']}: {f['text']}", "Heading3"), p(f"Verified by {f['verified_by']} on {time.strftime('%d-%m-%Y %H:%M', time.localtime(f['verified_at']))}.")]
        for x in f["facts"]:
            c = x["cite"]
            story.append(p(f"{x['text']} [Source: {c.get('file')}, line {c.get('line')}]"))
    story += [p("Cited rows as received", "Heading2")]
    for r in d["rows"]:
        story += [p(f"{r['file']}, line {r['line']} ({r['operator']} {r['layout']})", "Heading4"), Paragraph(escape(r["header"])[:1500], small), Paragraph(escape(r["raw"])[:1500], small), Spacer(1, 4)]
    doc.build(story)
    return buf.getvalue()
