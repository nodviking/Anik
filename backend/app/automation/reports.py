"""After a person verifies a finding: recheck the SHA-256 of every original the citing reports rely on, so the page can
refresh those draft reports and attach the result to the Section 63 draft. Automation never verifies, signs or issues.

A mismatch alerts the supervisors and the lead IO and is audited; the page then blocks the pack as before.
"""

from __future__ import annotations

import time
from pathlib import Path
from typing import Any

from .. import state
from ..auditlog import audit
from ..auth import officers
from ..jobs import runner
from . import casestore as cs
from . import items, settings


def recheck(case_id: str, files: list[dict[str, str]]) -> list[dict[str, Any]]:
    """Each named original: the hash the page recorded, the hash kept at intake, and the hash of the copy now."""
    held = {r["name"]: r for r in state.query("SELECT name, sha256, path FROM originals WHERE case_id = ? AND status = ?", (case_id, cs.IMPORTED))}
    out: list[dict[str, Any]] = []
    for f in files:
        h = held.get(f["name"])
        if not h:
            out.append({"name": f["name"], "recorded": f.get("sha256"), "kept": None, "now": None, "ok": None, "note": "Not held on the unit server; rechecked in the page only."})
            continue
        now = cs.sha256_file(Path(h["path"]))
        ok = now == h["sha256"] and (not f.get("sha256") or f["sha256"] == now)
        out.append({"name": f["name"], "recorded": f.get("sha256"), "kept": h["sha256"], "now": now, "ok": ok})
    return out


@runner.register("report.recheck", "Recheck originals after a finding is verified", timeout_s=180, max_attempts=2)
def report_recheck(ctx: runner.JobCtx) -> dict[str, Any]:
    case_id, i = ctx.case_id or "", ctx.inputs
    if not settings.enabled(case_id, "reports"):
        raise runner.Skip("Report updates are off or paused for this case.")
    checks = recheck(case_id, i.get("files", []))
    bad = [c for c in checks if c["ok"] is False]
    audit(ctx.actor(), "report.hashes.rechecked", None, case=case_id, job=ctx.job["id"], finding=i.get("finding_id"), reports=i.get("reports", []),
          files=len(checks), mismatches=[b["name"] for b in bad])
    if bad:
        for o in sorted(set(officers.SUPERVISORS) | {officers.LEAD_IO.get(case_id, ctx.officer.id)}):
            items.deliver(o, kind="hash.mismatch", category="Case", case_id=case_id, job_id=ctx.job["id"], href=f"/cases/{case_id}/evidence", action="Open evidence",
                          title=f"Hash mismatch in {case_id}: {', '.join(b['name'] for b in bad)} no longer matches the SHA-256 kept at receipt.",
                          body={"files": [b["name"] for b in bad]}, dedupe=f"mismatch:{ctx.job['id']}:{o}")
    return {"finding_id": i.get("finding_id"), "reports": i.get("reports", []), "checks": checks, "all_ok": not bad and all(c["ok"] is not False for c in checks), "at": time.time()}
