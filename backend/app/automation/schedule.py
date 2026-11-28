"""Scheduled jobs, in IST, without a cron library.

Nightly at 01:30: audit chain verification, hash recheck of every original, watchlist expiry, the AI evaluation on
the saved question set (the offline router path; the model evaluation stays a manual run because it needs Ollama
for minutes, or would send questions to Groq), and a refresh of every case whose latest version has none.
Results go to System health. A chain break or a hash mismatch alerts the supervisors and the administrator.

Daily at 09:00: a digest per officer (switch off in Preferences) of what automation did in the last 24 hours.
"""

from __future__ import annotations

import json
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from .. import auditlog, state
from ..ai import assistant
from ..auth import officers
from ..jobs import runner, worker
from . import casestore as cs
from . import items, refresh, settings, watchlist

IST = timedelta(hours=5, minutes=30)
NIGHTLY = (1, 30)
DIGEST = (9, 0)
SYSTEM = "AUTOMATION"  # the unit's own jobs run as the system, with no case membership


def ist_now(now: float | None = None) -> datetime:
    return datetime.fromtimestamp(now or time.time(), UTC).replace(tzinfo=None) + IST


def due(hm: tuple[int, int], last_day: str | None, now: float | None = None) -> str | None:
    """The IST date (dd-mm-yyyy) to run for, when the time of day has passed and today's run has not happened."""
    t = ist_now(now)
    day = t.strftime("%d-%m-%Y")
    return day if (t.hour, t.minute) >= hm and last_day != day else None


@worker.hook("schedule.tick", every_s=30.0)
def tick(now: float | None = None) -> list[str]:
    out = []
    d = due(NIGHTLY, state.kv_get("nightly_day"), now)
    if d:
        state.kv_set("nightly_day", d)
        out.append(runner.enqueue("unit.nightly", on_behalf=SYSTEM, trigger=f"nightly run of {d}, 01:30 IST", key=f"nightly:{d}")["id"])
    d = due(DIGEST, state.kv_get("digest_day"), now)
    if d:
        state.kv_set("digest_day", d)
        out.append(runner.enqueue("unit.digest", on_behalf=SYSTEM, trigger=f"daily digest of {d}, 09:00 IST", key=f"digest:{d}")["id"])
    return out


def recheck_all() -> dict[str, Any]:
    checked, bad = 0, []
    for r in state.query("SELECT case_id, name, sha256, path FROM originals WHERE path IS NOT NULL AND status = ?", (cs.IMPORTED,)):
        checked += 1
        p = Path(r["path"])
        if not p.exists() or cs.sha256_file(p) != r["sha256"]:
            bad.append({"case_id": r["case_id"], "name": r["name"]})
    return {"ok": not bad, "checked": checked, "mismatches": bad}


def router_eval() -> dict[str, Any]:
    qs = json.loads((Path(__file__).resolve().parents[2] / "tests" / "ai_eval" / "questions.json").read_text())

    def choice(q: str) -> str:
        t, p = assistant.route(q)
        return t if t else ("refuse" if p == "guilt" else "cannot" if p == "missing" else "clarify")

    tools = [x for x in qs if x["expect"] not in ("refuse", "cannot")]
    refusals = [x for x in qs if x["expect"] in ("refuse", "cannot")]
    ok_t = sum(choice(x["q"]) == x["expect"] for x in tools)
    ok_r = sum(choice(x["q"]) == x["expect"] for x in refusals)
    return {"ok": ok_t / len(tools) >= 0.95 and ok_r == len(refusals), "questions": len(qs), "tool_choice": f"{ok_t}/{len(tools)}", "refusals": f"{ok_r}/{len(refusals)}",
            "path": "rule router (offline); the model evaluation is run by hand"}


@runner.register("unit.nightly", "Nightly checks of the unit server", timeout_s=900, max_attempts=1)
def nightly(ctx: runner.JobCtx) -> dict[str, Any]:
    chain = {"ok": auditlog.verify_chain(), "events": len(auditlog.AUDIT)}
    hashes = recheck_all()
    expired = watchlist.expire_due()
    ev = router_eval()
    stale = refresh.queue_missing("nightly refresh of a stale case")
    results = {"audit_chain": chain, "hash_recheck": hashes, "watchlist_expiry": {"ok": True, "expired": len(expired)}, "ai_evaluation": ev,
               "stale_refresh": {"ok": True, "queued": len(stale)}}
    state.kv_set("last_nightly", {"at": time.time(), "job": ctx.job["id"], "results": results})
    if not chain["ok"]:
        for o in officers.SUPERVISORS + officers.ADMINS:
            items.deliver(o, kind="alert.audit", category="System", title="The audit chain did not verify in the nightly check. Open Audit verification.",
                          href="/admin/audit/verify", action="Open audit verification", job_id=ctx.job["id"], dedupe=f"chain:{ctx.job['id']}:{o}")
    if not hashes["ok"]:
        for o in officers.SUPERVISORS:
            items.deliver(o, kind="hash.mismatch", category="Case", title=f"Nightly hash recheck: {len(hashes['mismatches'])} original(s) no longer match their SHA-256: "
                          + ", ".join(f"{m['name']} ({m['case_id']})" for m in hashes["mismatches"][:5]), job_id=ctx.job["id"], dedupe=f"nightly-mm:{ctx.job['id']}:{o}")
        for o in officers.ADMINS:  # administrators see no case data
            items.deliver(o, kind="hash.mismatch", category="System", title="Nightly hash recheck found an original that no longer matches its hash. The supervisors have the details.",
                          job_id=ctx.job["id"], dedupe=f"nightly-mm:{ctx.job['id']}:{o}")
    return results


SINGULAR = {"files imported": "file imported", "files waiting for you": "file waiting for you", "refreshes": "refresh", "watchlist hits": "watchlist hit",
            "drafted requisitions waiting": "drafted requisition waiting"}


def digest_for(officer_id: str, since: float) -> dict[str, int]:
    o = officers.get(officer_id)
    cases = sorted(o.cases)
    q = ",".join("?" * len(cases)) or "''"
    imported = state.one(f"SELECT COUNT(*) AS n FROM originals WHERE case_id IN ({q}) AND status = ? AND seen_at >= ? AND job_id IS NOT NULL", (*cases, cs.IMPORTED, since))["n"]  # type: ignore[index]
    held = state.one(f"SELECT COUNT(*) AS n FROM originals WHERE case_id IN ({q}) AND status != ? AND seen_at >= ?", (*cases, cs.IMPORTED, since))["n"]  # type: ignore[index]
    refreshes = state.one(f"SELECT COUNT(*) AS n FROM jobs WHERE type = 'case.refresh' AND status = 'done' AND case_id IN ({q}) AND finished_at >= ?", (*cases, since))["n"]  # type: ignore[index]
    hits = state.one("SELECT COUNT(*) AS n FROM automation_items WHERE to_officer = ? AND kind = 'watchlist.hit' AND created_at >= ?", (officer_id, since))["n"]  # type: ignore[index]
    drafts = 0
    if "IO" in o.roles:
        drafts = state.one(f"SELECT COUNT(*) AS n FROM requisition_drafts WHERE case_id IN ({q}) AND status = 'open'", tuple(cases))["n"]  # type: ignore[index]
    return {"files imported": imported, "files waiting for you": held, "refreshes": refreshes, "watchlist hits": hits, "drafted requisitions waiting": drafts}


@runner.register("unit.digest", "Daily digest for each officer", timeout_s=300, max_attempts=1)
def digest(ctx: runner.JobCtx) -> dict[str, Any]:
    since = time.time() - 86400
    sent = {}
    for oid, (roles, cases) in officers.DEV_OFFICERS.items():
        if settings.pref(oid, "digest", "on") != "on" or not cases or not any(r in ("IO", "AN", "SV") for r in roles):
            continue
        d = digest_for(oid, since)
        parts = [f"{v} {k}" if v != 1 else f"1 {SINGULAR.get(k, k)}" for k, v in d.items() if v]
        if not parts:
            continue
        items.deliver(oid, kind="digest", title="Since yesterday: " + ", ".join(parts) + ". Findings and approvals waiting are on Home.",
                      href="/inbox?filter=Automation", action="Open the Inbox", job_id=ctx.job["id"], body=d, dedupe=f"digest:{ctx.job['id']}:{oid}")
        sent[oid] = d
    state.kv_set("last_digest", time.time())
    return {"sent": sent}
