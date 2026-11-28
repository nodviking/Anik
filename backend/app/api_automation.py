"""Automation API: jobs, runner status, automation items and settings. Every endpoint goes through the permission
table; auditors and administrators see job metadata only, never case data."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from .auditlog import audit
from .auth.officers import is_lead_or_supervisor
from .auth.permissions import Officer, allowed
from .jobs import runner

router = APIRouter()
META = ("id", "type", "label", "case_id", "status", "attempts", "max_attempts", "trigger", "on_behalf", "created_at", "started_at", "finished_at", "duration_ms", "inputs_hash", "outputs_hash")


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

    @router.get("/api/automation/status")
    def automation_status(o: Officer = Depends(officer)) -> dict[str, Any]:
        if not allowed(o, "automation.unit"):
            raise HTTPException(403, "Automation status is open to supervisors, administrators and auditors.")
        s = runner.status()
        s["failures"] = [{k: f[k] for k in ("id", "type", "label", "finished_at")} | {"case_id": f["case_id"] if "SV" in o.roles else None,
                         "error": f["error"].splitlines()[0][:200] if f["error"] and "SV" in o.roles else "Details are open to case members."} for f in s["failures"]]
        return s

    app.include_router(router)
