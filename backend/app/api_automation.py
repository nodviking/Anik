"""Automation API: jobs, runner status, automation items and settings. Every endpoint goes through the permission
table; auditors and administrators see job metadata only, never case data."""

from __future__ import annotations

import json
import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from . import state
from .auditlog import audit
from .auth.officers import LEAD_IO, is_lead_or_supervisor
from .auth.permissions import Officer, allowed
from .jobs import runner

router = APIRouter()
META = ("id", "type", "label", "case_id", "status", "attempts", "max_attempts", "trigger", "on_behalf", "created_at", "started_at", "finished_at", "duration_ms", "inputs_hash", "outputs_hash")


class AskIn(BaseModel):
    question: str


class PrefsIn(BaseModel):
    language: str | None = None
    digest: bool | None = None


class WatchIn(BaseModel):
    case_id: str
    kind: str
    value: str
    reason: str
    expires_in_days: int = 30


class ListIn(BaseModel):
    rows: list[dict[str, str]]
    source_note: str


class VerifiedIn(BaseModel):
    finding_id: str
    files: list[dict[str, str]]
    reports: list[str]


class SettingIn(BaseModel):
    key: str
    enabled: bool


class Resolve(BaseModel):
    sha256: str
    seen_at: float
    action: str


def job_view(o: Officer, j: dict[str, Any]) -> dict[str, Any] | None:
    """What this officer may see of a job: full record, metadata only, or nothing."""
    meta = {k: j[k] for k in META} | {"metadata_only": True}
    if j["case_id"] is None:
        return ({**meta, "metadata_only": False, "inputs": json.loads(j["inputs"]), "output": json.loads(j["output"]) if j["output"] else None, "error": j["error"]}
                if allowed(o, "automation.unit") or j["on_behalf"] == o.id else None)
    if any(r in ("AD", "AU") for r in o.roles):
        return meta if (allowed(o, "automation.unit") or allowed(o, "automation.read", j["case_id"])) else None
    if not allowed(o, "automation.read", j["case_id"]):
        return None
    return {**meta, "metadata_only": False, "inputs": json.loads(j["inputs"]), "output": json.loads(j["output"]) if j["output"] else None, "error": j["error"]}


def mount(app: Any, officer: Any) -> None:
    @router.get("/api/jobs")
    def jobs_list(case: str | None = None, status: str | None = None, limit: int = 50, o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        if case and not (allowed(o, "automation.read", case) or allowed(o, "automation.unit")):
            raise HTTPException(403, "You are not a member of this case.")
        if not case and not allowed(o, "automation.unit") and not o.cases:
            raise HTTPException(403, "Automation jobs are open to case members, supervisors, administrators and auditors.")
        rows = runner.list_jobs(case, status, max(1, min(limit, 200)))
        return [v for j in rows if (v := job_view(o, j))]

    @router.get("/api/jobs/{job_id}")
    def job_get(job_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        j = runner.get(job_id)
        v = job_view(o, j) if j else None
        if not v:
            raise HTTPException(404, "No such job, or it is not yours to see.")
        audit(o.id, "job.viewed", o.device, job=job_id)
        return v

    def _manage(o: Officer, j: dict[str, Any] | None) -> dict[str, Any]:
        if not j:
            raise HTTPException(404, "No such job.")
        ok = (j["case_id"] and allowed(o, "automation.manage", j["case_id"]) and is_lead_or_supervisor(o, j["case_id"])) or j["on_behalf"] == o.id or (
            j["case_id"] is None and "SV" in o.roles)
        if not ok:
            raise HTTPException(403, "Only the lead IO of the case or a supervisor can change its automation.")
        return j

    @router.post("/api/jobs/{job_id}/cancel")
    def job_cancel(job_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _manage(o, runner.get(job_id))
        return job_view(o, runner.cancel(job_id, o.id)) or {}

    @router.post("/api/jobs/{job_id}/rerun")
    def job_rerun(job_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _manage(o, runner.get(job_id))
        return job_view(o, runner.rerun(job_id, o.id)) or {}

    @router.post("/api/automation/nightly/run")
    def nightly_now(o: Officer = Depends(officer)) -> dict[str, Any]:
        if not any(r in ("SV", "AD") for r in o.roles):
            raise HTTPException(403, "Supervisors and administrators run the nightly checks by hand.")
        j = runner.enqueue("unit.nightly", on_behalf="AUTOMATION", trigger=f"nightly checks run by hand by {o.id}", key=f"nightly:manual:{int(time.time())}")
        audit(o.id, "automation.nightly.requested", o.device, job=j["id"])
        return job_view(o, j) or {}

    @router.get("/api/automation/status")
    def automation_status(o: Officer = Depends(officer)) -> dict[str, Any]:
        if not allowed(o, "automation.unit"):
            raise HTTPException(403, "Automation status is open to supervisors, administrators and auditors.")
        s = runner.status()
        s["failures"] = [{k: f[k] for k in ("id", "type", "label", "finished_at")} | {"case_id": f["case_id"] if "SV" in o.roles else None,
                         "error": f["error"].splitlines()[0][:200] if f["error"] and "SV" in o.roles else "Details are open to case members."} for f in s["failures"]]
        return s

    # ---------------------------------------------------------------- intake and evidence
    from .automation import casestore as cs
    from .automation import intake, items

    def _case(o: Officer, case_id: str, action: str = "case.read") -> None:
        if not allowed(o, action, case_id):
            audit(o.id, "access.denied", o.device, case=case_id, action=action)
            raise HTTPException(403, "You are not a member of this case.")

    @router.get("/api/cases/{case_id}/intake")
    def intake_list(case_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        _case(o, case_id)
        meta_only = "AU" in o.roles
        files = cs.originals(case_id)
        if meta_only:
            files = [{k: f[k] for k in ("sha256", "status", "status_text", "seen_at", "dataset_version", "job_id", "size")} for f in files]
        else:
            for f in files:
                f.pop("path", None)
        cur = cs.latest_version(case_id)
        return {"folder": str(cs.intake_dir(case_id)), "files": files, "version": cur["version"] if cur else None, "version_files": len(cur["files"]) if cur else 0,
                "metadata_only": meta_only}

    @router.post("/api/cases/{case_id}/intake/resolve")
    def intake_resolve(case_id: str, body: Resolve, o: Officer = Depends(officer)) -> dict[str, Any]:
        _case(o, case_id, "evidence.upload")
        try:
            return intake.resolve(case_id, body.sha256, body.seen_at, body.action, o.id)
        except KeyError as e:
            raise HTTPException(404, str(e)) from e
        except ValueError as e:
            raise HTTPException(422, str(e)) from e

    # ---------------------------------------------------------------- case refresh
    from .automation import refresh

    @router.get("/api/cases/{case_id}/refresh/latest")
    def refresh_latest(case_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        if not allowed(o, "automation.read", case_id):
            raise HTTPException(403, "You are not a member of this case.")
        s = refresh.latest(case_id)
        if not s:
            return {"version": None}
        prev = state.one("SELECT version FROM refresh_snapshots WHERE case_id = ? AND version < ? ORDER BY version DESC LIMIT 1", (case_id, s["version"]))
        base = {"version": s["version"], "previous": prev["version"] if prev else None, "created_at": s["created_at"], "job_id": s["job_id"], "not_automated": refresh.NOT_AUTOMATED,
                "queries": [{"name": k, "query": v["query"], "rows": len(v["rows"]), "ms": v["ms"]} for k, v in s["results"].items() if k != "enrichment"]}
        if any(r in ("AU", "AD") for r in o.roles):
            return {**base, "lines": len(s["lines"]), "metadata_only": True}
        enr = s["results"].get("enrichment", {}).get("rows", [None])[0]
        return {**base, "lines": s["lines"], "rejected": len(s["rejected"]), "enrichment": enr, "metadata_only": False}

    # ---------------------------------------------------------------- briefing and preferences
    from .automation import briefing, settings

    @router.get("/api/cases/{case_id}/briefing/latest")
    def briefing_latest(case_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        if not allowed(o, "ask", case_id):
            raise HTTPException(403, "The briefing is open to case members with IO, AN or SV roles.")
        return briefing.latest(case_id, settings.pref(o.id, "language", "en")) or {"dataset_version": None}

    @router.post("/api/cases/{case_id}/briefing/ask")
    def briefing_ask(case_id: str, body: AskIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        if not allowed(o, "ask", case_id):
            raise HTTPException(403, "The briefing is open to case members with IO, AN or SV roles.")
        out = briefing.answer(o, case_id, body.question)
        audit(o.id, "case.briefing.asked", o.device, case=case_id, kind=out["kind"])
        return out

    @router.get("/api/automation/prefs")
    def prefs_get(o: Officer = Depends(officer)) -> dict[str, Any]:
        return {"language": settings.pref(o.id, "language", "en"), "digest": settings.pref(o.id, "digest", "on") == "on"}

    @router.post("/api/automation/prefs")
    def prefs_set(body: PrefsIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        if body.language is not None:
            if body.language not in ("en", "hi"):
                raise HTTPException(422, "Language must be en or hi.")
            settings.set_pref(o.id, "language", body.language)
        if body.digest is not None:
            settings.set_pref(o.id, "digest", "on" if body.digest else "off")
        return prefs_get(o)

    # ---------------------------------------------------------------- watchlists
    from .automation import watchlist

    @router.get("/api/watchlist")
    def watch_list(case: str | None = None, o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        if case and not (allowed(o, "watchlist.edit", case) or allowed(o, "watchlist.supervise")):
            raise HTTPException(403, "Watchlists are open to IOs, analysts and supervisors of the case.")
        if not case and not allowed(o, "watchlist.supervise") and not any(allowed(o, "watchlist.edit", c) for c in o.cases):
            raise HTTPException(403, "Watchlists are open to IOs, analysts and supervisors.")
        return [v for e in watchlist.entries(case) if (v := watchlist.visible(o, e))]

    @router.post("/api/watchlist")
    def watch_add(body: WatchIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        try:
            return watchlist.add(o, body.case_id, body.kind, body.value, body.reason, body.expires_in_days)
        except PermissionError as e:
            raise HTTPException(403, str(e)) from e
        except ValueError as e:
            raise HTTPException(422, str(e)) from e

    @router.post("/api/watchlist/{entry_id}/expire")
    def watch_expire(entry_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        try:
            return watchlist.expire(o, entry_id)
        except PermissionError as e:
            raise HTTPException(403, str(e)) from e
        except KeyError as e:
            raise HTTPException(404, str(e)) from e

    # ---------------------------------------------------------------- reference lists and enrichment
    from .automation import reference

    @router.get("/api/reference/{name}")
    def ref_get(name: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        if not allowed(o, "reference.read"):
            raise HTTPException(403, "Reference lists are open to IOs, analysts, supervisors and administrators.")
        try:
            return {**reference.latest(name), "history": reference.history(name), "can_edit": allowed(o, "reference.edit")}
        except KeyError as e:
            raise HTTPException(404, str(e)) from e

    @router.post("/api/reference/{name}")
    def ref_save(name: str, body: ListIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        if not allowed(o, "reference.edit"):
            raise HTTPException(403, "Only the administrator edits reference lists.")
        try:
            return reference.save(name, body.rows, body.source_note, o.id)
        except KeyError as e:
            raise HTTPException(404, str(e)) from e
        except ValueError as e:
            raise HTTPException(422, str(e)) from e

    @router.get("/api/cases/{case_id}/enrichment")
    def case_enrichment(case_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        if not allowed(o, "analysis.run", case_id):
            raise HTTPException(403, "You are not a member of this case.")
        s = refresh.latest(case_id)
        enr = (s or {}).get("results", {}).get("enrichment", {}).get("rows", [None])[0] if s else None
        return enr or {"lists": {}, "labels": {}, "imei": {}, "number": {}, "ip": {}, "none": True}

    # ---------------------------------------------------------------- drafted requisitions (never sent)
    from .automation import drafts

    @router.get("/api/requisition-drafts")
    def drafts_all(o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        if not any(r in ("IO", "SV") for r in o.roles):
            raise HTTPException(403, "Requisitions are open to IOs and supervisors.")
        cases = [r["case_id"] for r in state.query("SELECT DISTINCT case_id FROM requisition_drafts")]
        return [d for cid in cases if allowed(o, "automation.read", cid) for d in drafts.drafts(cid)]

    @router.get("/api/cases/{case_id}/requisition-drafts")
    def drafts_list(case_id: str, o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        if not (allowed(o, "automation.read", case_id) and any(r in ("IO", "SV") for r in o.roles)):
            raise HTTPException(403, "Requisitions are open to IOs and supervisors of the case.")
        return drafts.drafts(case_id)

    @router.post("/api/cases/{case_id}/requisition-drafts/{draft_id}/{what}")
    def drafts_decide(case_id: str, draft_id: str, what: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        if not (allowed(o, "case.read", case_id) and "IO" in o.roles):
            raise HTTPException(403, "Only an IO of the case acts on a drafted requisition.")
        try:
            return drafts.decide(case_id, draft_id, what, o.id)
        except KeyError as e:
            raise HTTPException(404, str(e)) from e
        except ValueError as e:
            raise HTTPException(422, str(e)) from e

    # ---------------------------------------------------------------- reports after a person verifies a finding
    @router.post("/api/cases/{case_id}/automation/finding-verified")
    def finding_verified(case_id: str, body: VerifiedIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        if not allowed(o, "finding.verify", case_id):
            raise HTTPException(403, "Only an IO or supervisor of the case verifies findings.")
        audit(o.id, "finding.verified.reported", o.device, case=case_id, finding=body.finding_id, reports=body.reports)
        j = runner.enqueue("report.recheck", on_behalf=o.id, trigger=f"finding {body.finding_id} verified by {o.id}", case_id=case_id,
                           inputs={"finding_id": body.finding_id, "files": body.files, "reports": body.reports}, key=f"recheck:{case_id}:{body.finding_id}:{int(time.time())}")
        return job_view(o, j) or {}

    # ---------------------------------------------------------------- automation controls
    @router.get("/api/cases/{case_id}/automation")
    def case_automation(case_id: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        if not allowed(o, "automation.read", case_id):
            raise HTTPException(403, "You are not a member of this case.")
        runs = [v for j in runner.list_jobs(case_id, limit=50) if (v := job_view(o, j))]
        return {**settings.case_settings(case_id), "runs": runs, "can_change": allowed(o, "automation.manage", case_id) and is_lead_or_supervisor(o, case_id)}

    @router.post("/api/cases/{case_id}/automation")
    def case_automation_set(case_id: str, body: SettingIn, o: Officer = Depends(officer)) -> dict[str, Any]:
        if not (allowed(o, "automation.manage", case_id) and is_lead_or_supervisor(o, case_id)):
            raise HTTPException(403, "Only the lead IO of the case or a supervisor can change its automation.")
        try:
            return settings.set_case(case_id, body.key, body.enabled, o.id)
        except ValueError as e:
            raise HTTPException(422, str(e)) from e

    @router.get("/api/automation/unit")
    def automation_unit(o: Officer = Depends(officer)) -> dict[str, Any]:
        if "SV" not in o.roles:
            raise HTTPException(403, "The unit view of automation is open to supervisors.")
        cases = sorted({r["case_id"] for r in state.query("SELECT DISTINCT case_id FROM jobs WHERE case_id IS NOT NULL")} | set(LEAD_IO))
        out = []
        for cid in cases:
            c = {r["status"]: r["n"] for r in state.query("SELECT status, COUNT(*) AS n FROM jobs WHERE case_id = ? GROUP BY status", (cid,))}
            last = state.one("SELECT finished_at FROM jobs WHERE case_id = ? AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1", (cid,))
            st = settings.case_settings(cid)
            out.append({"case_id": cid, "counts": c, "last_run": last["finished_at"] if last else None, "paused": st["paused"], "paused_by": st["paused_by"],
                        "off": [a["key"] for a in st["automations"] if not a["enabled"]]})
        fails = [job_view(o, j) for j in runner.list_jobs(status="failed", limit=20)]
        return {"cases": out, "failures": [f for f in fails if f], "runner": runner.status()["running"]}

    # ---------------------------------------------------------------- Inbox items
    @router.get("/api/automation/items")
    def items_mine(case: str | None = None, kind: str | None = None, o: Officer = Depends(officer)) -> list[dict[str, Any]]:
        return items.for_officer(o.id, case_id=case, kind=kind)

    @router.post("/api/automation/items/{item_id}/{what}")
    def items_decide(item_id: str, what: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        try:
            return items.decide(item_id, o.id, what)
        except KeyError as e:
            raise HTTPException(404, str(e)) from e
        except ValueError as e:
            raise HTTPException(422, str(e)) from e

    app.include_router(router)
