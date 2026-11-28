"""Automatic case briefing after each refresh, in the assistant's fixed structure: key findings, evidence, why this
data, method and limits. Built from the refresh snapshot only and checked by the assistant validator.

The model (local Ollama, or Groq when the officer chose it) may only choose which result sets lead the briefing; the
composer writes every word. When no model is reachable the fixed order is used and the Method line says so.
Prepared automatically, for the IO to review; never a finding.
"""

from __future__ import annotations

import json
import time
from typing import Any

import httpx

from .. import state
from ..ai import assistant, provider
from ..auditlog import audit
from ..auth import officers
from ..jobs import runner
from . import casestore as cs
from . import items, refresh, settings

state.add_schema("""
CREATE TABLE IF NOT EXISTS briefings (case_id TEXT NOT NULL, version INTEGER NOT NULL, lang TEXT NOT NULL, created_at REAL NOT NULL, job_id TEXT, body TEXT NOT NULL,
  PRIMARY KEY (case_id, version, lang));
""")

ORDER = ["common_contacts", "device_changes", "co_travel", "dump_presence", "silent_handover", "lead_hunter", "direct_pairs"]  # data quality goes in Limits
MARK = {"en": "Prepared automatically. For the IO to review.", "hi": "स्वचालित रूप से तैयार। IO की समीक्षा के लिए।"}
H = {
    "en": {"title": "Case briefing", "key": "Key findings", "evidence": "Evidence", "why": "Why this data", "method": "Method", "limits": "Limits"},
    "hi": {"title": "केस ब्रीफिंग", "key": "मुख्य तथ्य", "evidence": "साक्ष्य", "why": "यह डेटा क्यों", "method": "तरीका", "limits": "सीमाएँ"},
}


def model_order(snapshot: dict[str, Any]) -> tuple[list[str], str]:
    """Asks the model which result sets matter most. Returns the order and who chose it."""
    names = [n for n in ORDER if snapshot.get(n, {}).get("rows")]
    counts = {n: len(snapshot[n]["rows"]) for n in names}
    schema = {"type": "object", "properties": {"order": {"type": "array", "items": {"type": "string", "enum": names}, "minItems": 1, "maxItems": len(names)}}, "required": ["order"]}
    system = ("You rank analysis result sets for a police case briefing. Return the names in the order an investigating officer should read them. "
              "Only rank; do not write any text. Result sets and row counts: " + json.dumps(counts))
    try:
        if provider.load()["provider"] == "groq":
            m, _ = provider.groq_choose(system, schema, "Rank the result sets.", 30)
            by = f"{provider.GROQ_MODEL} on Groq"
        else:
            st = assistant.model_status()
            if st["mode"] != "model":
                return names, "template"
            r = httpx.post(assistant._local_only(assistant.OLLAMA) + "/api/chat", timeout=60, json={
                "model": assistant.MODEL, "think": False, "stream": False, "keep_alive": assistant.KEEP_ALIVE, "format": schema, "options": {"temperature": 0},
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": "Rank the result sets."}]})
            r.raise_for_status()
            m = json.loads(r.json()["message"]["content"])
            by = f"{assistant.MODEL} on Ollama"
        order = [n for n in m.get("order", []) if n in names]
        return order + [n for n in names if n not in order], by
    except (httpx.HTTPError, ValueError, KeyError, RuntimeError):
        return names, "template"


def _bullet(name: str, r: dict[str, Any], hi: bool) -> str | None:
    """One key finding from one result row; figures come straight from the row."""
    w = refresh.when
    if name == "common_contacts":
        return (f"{r['number']} से {r['subjects']} संदिग्धों ({', '.join(r['who'])}) का संपर्क, {r['records']} रिकॉर्ड।" if hi
                else f"{r['number']} was in contact with {r['subjects']} subjects ({', '.join(r['who'])}), {r['records']} records.")
    if name == "device_changes":
        if r["kind"] == "handset change":
            return f"{r['subject']} का हैंडसेट बदला: IMEI {r['from']} से {r['to']}, {w(r['at'])}।" if hi else f"{r['subject']} changed handset: IMEI {r['from']} to {r['to']} on {w(r['at'])}."
        return (f"{r['from_code']} के हैंडसेट ({r['handset']}) में नया SIM {r['to']}, {w(r['at'])} से।" if hi
                else f"New SIM {r['to']} in the handset of {r['from_code']} ({r['handset']}) from {w(r['at'])}.")
    if name == "co_travel":
        return (f"{r['number']} {r['subject']} के साथ {r['sites']} टावर डंप स्थलों पर, हर बार 15 मिनट के भीतर।" if hi
                else f"{r['number']} was at {r['sites']} of the same tower dump sites as {r['subject']}, each time within 15 minutes.")
    if name == "dump_presence":
        return f"{r['code']} टावर डंप में {r['site']} पर, {w(r['first'])}।" if hi else f"{r['code']} appears in the tower dumps at {r['site']} on {w(r['first'])}."
    if name == "silent_handover":
        return (f"{r['from']} {w(r['stopped'])} को बंद, {r['to']} उसी हैंडसेट पर {w(r['started'])} से।" if hi
                else f"{r['from']} stopped on {w(r['stopped'])} and {r['to']} started on the same handset on {w(r['started'])}.")
    if name == "lead_hunter":
        return f"लीड {r['number']}, स्कोर {r['score']}: {r['why']}।" if hi else f"Lead {r['number']}, score {r['score']}: {r['why']}."
    if name == "direct_pairs":
        a, b = r["pair"].split("-")
        return f"{a} और {b} के बीच सीधी कॉल: {r['records']}।" if hi else f"Direct calls between {a} and {b}: {r['records']}."
    if name == "data_quality" and r["problem"] != "records not received":
        return f"डेटा गुणवत्ता: {r['detail']}, {r['rows']} रिकॉर्ड।" if hi else f"Data quality: {r['detail']}, {r['rows']} records."
    return None


def compose(case_id: str, v: int, snap: dict[str, Any], order: list[str], chosen_by: str, lang: str = "en") -> dict[str, Any]:
    hi = lang == "hi"
    key: list[dict[str, Any]] = []
    for depth in range(2):  # one line from each result set in the chosen order, then a second line from each
        for name in order:
            rows = snap[name]["rows"]
            if depth < len(rows) and len(key) < 6:
                r = rows[depth]
                t = _bullet(name, r, hi)
                if t and r.get("sources"):
                    key.append({"text": t, "sources": r["sources"][:3], "query": snap[name]["query"], "rows": [r]})
    files = cs.files_of(case_id, v)
    ops = sorted({o["operator"] for o in cs.originals(case_id, cs.IMPORTED) if o["operator"]})
    evidence = [{"query": snap[n]["query"], "rows": len(snap[n]["rows"]), "sources": [s for r in snap[n]["rows"][:3] for s in (r.get("sources") or [])][:3]} for n in order]
    why = (f"डेटासेट संस्करण {v}: {len(files)} फ़ाइलें ({', '.join(ops)})। हर पंक्ति अपनी फ़ाइल और पंक्ति संख्या रखती है।" if hi
           else f"Dataset version {v}: {len(files)} files from {', '.join(ops) or 'the operators'}. Every row keeps its file and row number.")
    method = (("क्रम " + chosen_by + " ने चुना; " if chosen_by != "template" else "मॉडल उपलब्ध नहीं था, तय क्रम और टेम्पलेट से; ") + "शब्द टेम्पलेट से, आंकड़े केवल टूल आउटपुट से।" if hi
              else (f"Order chosen by {chosen_by}; " if chosen_by != "template" else "No model was reachable, so the fixed order and the template composer were used; ")
              + f"text from the template composer, figures only from the queries ({', '.join(snap[n]['query'] for n in order)}).")
    dq = [r for r in snap.get("data_quality", {}).get("rows", []) if r["problem"] != "records not received"]
    dq_en = f" Data quality: {len(dq)} problems to read first in Data quality ({snap['data_quality']['query']})." if dq else ""
    dq_hi = f" डेटा गुणवत्ता: {len(dq)} समस्याएँ, पहले Data quality देखें।" if dq else ""
    limits = ("लीड जाँच के लिए हैं, निष्कर्ष नहीं। स्थान टावर क्षेत्र है, सटीक स्थिति नहीं। IPDR प्राप्त नहीं हुआ। कुछ विश्लेषण अभी स्वचालित नहीं: " + ", ".join(refresh.NOT_AUTOMATED) + "।" + dq_hi if hi
              else "Leads to check, not conclusions. Location is a tower area, not an exact position. No IPDR was received. Not automated yet: " + ", ".join(refresh.NOT_AUTOMATED) + "." + dq_en)
    allowed = assistant.numbers_in(snap) | assistant.numbers_in([v, len(files), 15])
    errs = assistant.validate(" ".join(k["text"] for k in key) + " " + why + dq_en, [{"text": k["text"], "sources": k["sources"]} for k in key], allowed)
    return {"title": H[lang]["title"], "headings": H[lang], "mark": MARK[lang], "lang": lang, "case_id": case_id, "dataset_version": v, "key_findings": key, "evidence": evidence,
            "why_this_data": why, "method": method, "limits": limits, "chosen_by": chosen_by, "validator": errs, "status": "Unverified"}


def latest(case_id: str, lang: str = "en") -> dict[str, Any] | None:
    r = state.one("SELECT * FROM briefings WHERE case_id = ? AND lang = ? ORDER BY version DESC LIMIT 1", (case_id, lang)) or state.one(
        "SELECT * FROM briefings WHERE case_id = ? ORDER BY version DESC LIMIT 1", (case_id,))
    if not r:
        return None
    return {**json.loads(r["body"]), "created_at": r["created_at"], "job_id": r["job_id"]}


def answer(o: Any, case_id: str, question: str) -> dict[str, Any]:
    """A briefing asked for in words. Identity and guilt questions are refused exactly as in Ask (the same guard)."""
    t, p = assistant.route(question)
    if t is None and p in ("guilt", "missing"):
        kind = "refuse" if p == "guilt" else "cannot"
        return {"kind": kind, "lead": assistant.LEADS[kind]}
    b = latest(case_id, settings.pref(o.id, "language", "en"))
    return {"kind": "briefing", "briefing": b} if b else {"kind": "none", "lead": "No briefing yet. It is prepared after the next automatic refresh."}


@runner.register("case.briefing", "Prepare the case briefing", timeout_s=180, max_attempts=2)
def case_briefing(ctx: runner.JobCtx) -> dict[str, Any]:
    case_id, v = ctx.case_id or "", int(ctx.inputs["version"])
    if not settings.enabled(case_id, "briefing"):
        raise runner.Skip("Automatic briefing is off or paused for this case.")
    snap = refresh.snapshot(case_id, v)
    if not snap:
        raise runner.Skip(f"No refresh of dataset version {v} to brief from.")
    order, by = model_order(snap["results"])
    recipients = officers.members(case_id, roles=("IO",))
    langs = sorted({settings.pref(o, "language", "en") for o in recipients} | {"en"})
    out = {}
    for lang in langs:
        b = compose(case_id, v, snap["results"], order, by, lang)
        if b["validator"]:
            raise RuntimeError("The briefing failed the validator: " + "; ".join(b["validator"][:3]))
        state.execute("INSERT OR REPLACE INTO briefings (case_id, version, lang, created_at, job_id, body) VALUES (?,?,?,?,?,?)",
                      (case_id, v, lang, time.time(), ctx.job["id"], json.dumps(b, default=str)))
        out[lang] = len(b["key_findings"])
    for o in recipients:
        lang = settings.pref(o, "language", "en")
        items.deliver(o, kind="briefing", case_id=case_id, job_id=ctx.job["id"], href=f"/cases/{case_id}/assistant", action="Open the briefing",
                      title=(f"केस ब्रीफिंग, डेटासेट संस्करण {v}। {MARK['hi']}" if lang == "hi" else f"Case briefing for dataset version {v}. {MARK['en']}"),
                      body={"version": v, "chosen_by": by}, dedupe=f"briefing:{case_id}:v{v}:{o}")
    audit(ctx.actor(), "case.briefing.prepared", None, case=case_id, job=ctx.job["id"], dataset_version=v, chosen_by=by, languages=langs)
    return {"dataset_version": v, "chosen_by": by, "key_findings": out, "recipients": recipients}


refresh.AFTER_REFRESH.append("case.briefing")
