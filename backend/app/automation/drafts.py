"""Drafted requisitions: when the refresh finds an identifier the case has no data for, prepare a draft for the IO.

A draft names the identifier, the record kind, a suggested recipient from the number series list (or "operator to
confirm"), the lead it came from and the cited rows. The legal authority, the date range justification and the
signature are left for the IO. Drafts are never sent and never submitted for approval: there is no code path for it.
"""

from __future__ import annotations

import json
import time
from typing import Any

from .. import state
from ..analytics import ps03
from ..auditlog import audit
from ..auth import officers
from ..jobs import runner
from . import casestore as cs
from . import items, reference, refresh, settings

state.add_schema("""
CREATE TABLE IF NOT EXISTS requisition_drafts (
  id TEXT PRIMARY KEY, case_id TEXT NOT NULL, kind TEXT NOT NULL, id_type TEXT NOT NULL, id_value TEXT NOT NULL, recipient TEXT NOT NULL,
  lead TEXT NOT NULL, sources TEXT NOT NULL, dataset_version INTEGER NOT NULL, job_id TEXT, created_at REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', decided_by TEXT, decided_at REAL, UNIQUE (case_id, id_type, id_value));
""")

NOTE = "Drafted automatically from {lead}. Check before submitting."
LEFT_FOR_IO = ["legal authority", "date range and its justification", "signature"]


def _id() -> str:
    n = state.kv_get("draft_seq", 0) + 1
    state.kv_set("draft_seq", n)
    return f"RD-{n:04d}"


def candidates(snap: dict[str, Any], targets: set[str], imei_targets: set[str]) -> list[dict[str, Any]]:
    """Identifiers with no records of their own in the case: outside numbers that are leads, new SIMs in subject
    handsets, and new IMEIs, each with the lead that found it and its rows."""
    out: list[dict[str, Any]] = []
    for r in snap["lead_hunter"]["rows"]:
        if r["number"] not in targets:
            out.append({"kind": "CDR", "id_type": "Number", "id_value": r["number"], "lead": f"Lead Hunter: {r['number']}, score {r['score']}, {r['why']}", "sources": r["sources"]})
    for r in snap["device_changes"]["rows"]:
        if r["kind"] == "new SIM in a subject handset" and r["to"] not in targets:
            out.append({"kind": "CDR", "id_type": "Number", "id_value": r["to"], "lead": f"New SIM {r['to']} in the handset of {r['from_code']}", "sources": r["sources"]})
        if r["kind"] == "handset change" and r["to"][:14] not in imei_targets:
            out.append({"kind": "CDR", "id_type": "IMEI", "id_value": r["to"], "lead": f"Handset change of {r['subject']} to IMEI {r['to']}", "sources": r["sources"]})
    seen: set[tuple[str, str]] = set()
    uniq = []
    for c in out:
        k = (c["id_type"], c["id_value"])
        if k not in seen:
            seen.add(k)
            uniq.append(c)
    return uniq


def drafts(case_id: str, status: str | None = "open") -> list[dict[str, Any]]:
    sql, args = "SELECT * FROM requisition_drafts WHERE case_id = ?", [case_id]
    if status:
        sql += " AND status = ?"
        args.append(status)
    rows = state.query(sql + " ORDER BY created_at DESC", args)
    for r in rows:
        r["sources"] = json.loads(r["sources"])
        r["note"] = NOTE.format(lead=r["lead"])
        r["left_for_io"] = LEFT_FOR_IO
    return rows


def decide(case_id: str, draft_id: str, what: str, by: str) -> dict[str, Any]:
    """dismiss, or used (the IO opened it as a new requisition). Neither sends anything."""
    if what not in ("dismiss", "used"):
        raise ValueError("Choose dismiss or used.")
    r = state.one("SELECT * FROM requisition_drafts WHERE id = ? AND case_id = ?", (draft_id, case_id))
    if not r:
        raise KeyError("No such draft.")
    state.execute("UPDATE requisition_drafts SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?", ("dismissed" if what == "dismiss" else "used", by, time.time(), draft_id))
    audit(by, f"requisition.draft.{'dismissed' if what == 'dismiss' else 'opened'}", None, draft=draft_id, case=case_id)
    return {**r, "sources": json.loads(r["sources"]), "status": "dismissed" if what == "dismiss" else "used"}


@runner.register("requisition.drafts", "Draft requisitions for identifiers with no data", timeout_s=120, max_attempts=2)
def make_drafts(ctx: runner.JobCtx) -> dict[str, Any]:
    case_id, v = ctx.case_id or "", int(ctx.inputs["version"])
    if not settings.enabled(case_id, "drafts"):
        raise runner.Skip("Drafted requisitions are off or paused for this case.")
    snap = refresh.snapshot(case_id, v)
    if not snap:
        raise runner.Skip(f"No refresh of dataset version {v}.")
    with cs.using_version(case_id, v):
        df = ps03.load()
    targets = set(df.filter(df["req"] == "number")["target"].unique().to_list())
    imei_targets = {i[:14] for i in df.filter(df["req"] == "imei")["imei"].unique().to_list() if len(i) >= 14}  # handsets with an IMEI-wise CDR
    new = []
    for c in candidates(snap["results"], targets, imei_targets):
        if state.one("SELECT 1 FROM requisition_drafts WHERE case_id = ? AND id_type = ? AND id_value = ?", (case_id, c["id_type"], c["id_value"])):
            continue
        rec = reference.look_up("number_series", c["id_value"]).split(",")[0] if c["id_type"] == "Number" else reference.NOT_FOUND
        recipient = rec if rec != reference.NOT_FOUND else "Operator to confirm"
        did = _id()
        state.execute("INSERT INTO requisition_drafts (id, case_id, kind, id_type, id_value, recipient, lead, sources, dataset_version, job_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                      (did, case_id, c["kind"], c["id_type"], c["id_value"], recipient, c["lead"], json.dumps(c["sources"]), v, ctx.job["id"], time.time()))
        audit(ctx.actor(), "requisition.draft.prepared", None, draft=did, case=case_id, id_type=c["id_type"], id_value=c["id_value"], job=ctx.job["id"])
        new.append(did)
    if new:
        lead = officers.LEAD_IO.get(case_id, ctx.officer.id)
        items.deliver(lead, kind="requisition.drafts", category="Requisition", case_id=case_id, job_id=ctx.job["id"], href=f"/requisitions?case={case_id}#drafted",
                      action="Review the drafts", title=f"{len(new)} requisition {'draft' if len(new) == 1 else 'drafts'} prepared for {case_id}. Check each before submitting.",
                      body={"drafts": new}, dedupe=f"drafts:{ctx.job['id']}")
    return {"dataset_version": v, "new_drafts": new}


refresh.AFTER_REFRESH.append("requisition.drafts")
