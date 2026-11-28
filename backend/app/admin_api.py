"""Unit administration on the unit server: System health (disk, import queue, model, audit chain, backups) and
Backups (list, back up now, test a restore). Administrators manage; auditors read System health."""

from __future__ import annotations

import shutil
import time
from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from . import state, upkeep
from .ai import assistant, provider
from .auditlog import audit
from .auth.permissions import Officer, allowed

STARTED = time.time()


def mount(app: Any, officer: Any) -> None:
    r = APIRouter(prefix="/api/admin")

    def need(o: Officer, action: str) -> None:
        if not allowed(o, action):
            raise HTTPException(403, "This page is for the unit administrator.")

    @r.get("/health")
    def health(o: Officer = Depends(officer)) -> dict[str, Any]:
        need(o, "health.read")
        du = shutil.disk_usage(state.state_dir())
        counts = {row["status"]: row["n"] for row in state.query("SELECT status, COUNT(*) AS n FROM v5_files GROUP BY status")} \
            if state.one("SELECT name FROM sqlite_master WHERE name = 'v5_files'") else {}
        st = assistant.model_status()
        b = upkeep.backups()
        last = upkeep.last_check()
        return {
            "uptime_s": round(time.time() - STARTED),
            "disk": {"free": du.free, "total": du.total},
            "imports": {"waiting": counts.get("queued", 0) + counts.get("uploading", 0), "reading": counts.get("reading", 0), "failed": counts.get("failed", 0),
                        "needs_mapping": counts.get("needs mapping", 0), "imported": counts.get("imported", 0)},
            "model": {"mode": st.get("mode"), "provider": provider.public().get("provider"), "model": st.get("model"), "up": st.get("up"), "external": st.get("external")},
            "audit": {"ok": last["audit_ok"], "checked_at": last["audit_at"]},
            "backup": b[0] if b else None,
            "nightly": state.kv_get("last_nightly"),
        }

    @r.get("/backups")
    def backups(o: Officer = Depends(officer)) -> dict[str, Any]:
        need(o, "health.read")
        return {"list": upkeep.backups(), "keep_days": 14, "hour": "01:30"}

    @r.post("/backups")
    def backup_now(o: Officer = Depends(officer)) -> dict[str, Any]:
        need(o, "admin.users")
        return upkeep.backup_now(by=o.id)

    @r.post("/backups/{name}/test")
    def test_restore(name: str, o: Officer = Depends(officer)) -> dict[str, Any]:
        need(o, "admin.users")
        try:
            return upkeep.test_restore(name, by=o.id)
        except ValueError as e:
            raise HTTPException(404, str(e)) from e

    @r.post("/audit/check")
    def audit_check(o: Officer = Depends(officer)) -> dict[str, Any]:
        need(o, "health.read")
        ok = upkeep.check_audit()
        audit(o.id, "audit.chain.checked", o.device, ok=ok)
        return upkeep.last_check()

    app.include_router(r)
