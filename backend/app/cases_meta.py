"""Case details the page shows, held on the unit server. Who may see what is decided here: case details for anyone
who may read the case, subjects and operator files only for roles that may read records. The page receives only
what the signed-in officer may see; nothing about a case is built into the page."""

from __future__ import annotations

import time
from typing import Any


def _v5_cases() -> dict[str, dict[str, Any]]:
    """Cases opened on the unit server (v5): their members and subjects come from the case store."""
    from .ingest import store
    out: dict[str, dict[str, Any]] = {}
    for c in store.cases():
        b = c["body"]
        members = store.members(c["id"])
        subs = [[f"S{i + 1}", "+91" + x["value"] if x["kind"] == "number" and len(x["value"]) == 10 else x["value"], x["label"] or "", "subject"] for i, x in enumerate(store.subjects(c["id"]))]
        out[c["id"]] = {"title": c["title"], "fir": b.get("fir") or "", "ps": b.get("ps") or "", "crime_head": b.get("crime_head") or "", "status": "Active", "severity": b.get("severity") or "S3",
                        "created": time.strftime("%Y-%m-%dT%H:%M", time.localtime(c["created_at"])), "description": b.get("description") or "", "members": members, "subjects": subs, "v5": True}
    return out


def visible(o: Any, allowed: Any) -> list[dict[str, Any]]:
    out = []
    for cid, c in _v5_cases().items():
        if not allowed(o, "case.read", cid):
            continue
        records = allowed(o, "records.read", cid)
        out.append({"id": cid, **{k: v for k, v in c.items() if k != "subjects"}, "subjects": c["subjects"] if records else [], "records": records,
                    "lead": next((m[0] for m in c.get("members", []) if m[1] == "Lead IO"), None)})
    return out
