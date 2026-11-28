"""Watchlists: an officer watches a number, IMEI, IMSI or IP for a case, with a reason, an owner and an expiry date.

Every new dataset version in any case on the unit server is checked against every active entry. A hit in a case the
recipient is a member of carries the record citations; a hit in a case the recipient is not a member of carries only
"This identifier also appears in another case. Ask your supervisor for access." with no case data, the same rule as the
cross-case suggestion. Every add, hit and expiry is audited.
"""

from __future__ import annotations

import json
import re
import time
from typing import Any

import polars as pl

from .. import state
from ..analytics import ps03
from ..auditlog import audit
from ..auth import officers
from ..auth.permissions import Officer, allowed
from ..jobs import runner
from . import casestore as cs
from . import items, settings

state.add_schema("""
CREATE TABLE IF NOT EXISTS watchlist (
  id TEXT PRIMARY KEY, case_id TEXT NOT NULL, kind TEXT NOT NULL, value TEXT NOT NULL, reason TEXT NOT NULL, owner TEXT NOT NULL,
  created_at REAL NOT NULL, expires_at REAL NOT NULL, status TEXT NOT NULL DEFAULT 'active', expired_at REAL, expired_by TEXT);
CREATE TABLE IF NOT EXISTS watch_hits (entry TEXT NOT NULL, case_id TEXT NOT NULL, version INTEGER NOT NULL, rows INTEGER NOT NULL, sources TEXT NOT NULL,
  at REAL NOT NULL, job_id TEXT, PRIMARY KEY (entry, case_id, version));
""")

KINDS = {"number": "Number", "imei": "IMEI", "imsi": "IMSI", "ip": "IP address"}
NOT_MEMBER = "This identifier also appears in another case. Ask your supervisor for access."
MAX_DAYS = 366


def normalise(kind: str, value: str) -> str:
    v = value.strip()
    if kind == "number":
        d = re.sub(r"\D", "", v)
        d = d[2:] if len(d) == 12 and d.startswith("91") else d[1:] if len(d) == 11 and d.startswith("0") else d
        if len(d) != 10:
            raise ValueError("A number has 10 digits.")
        return d
    if kind == "imei":
        d = re.sub(r"\D", "", v)
        if len(d) not in (14, 15):
            raise ValueError("An IMEI has 14 or 15 digits.")
        return d[:14]  # the 15th digit is a check digit; operators differ on sending it
    if kind == "imsi":
        d = re.sub(r"\D", "", v)
        if len(d) != 15:
            raise ValueError("An IMSI has 15 digits.")
        return d
    if kind == "ip":
        if not re.fullmatch(r"\d{1,3}(\.\d{1,3}){3}|[0-9a-fA-F:]+", v):
            raise ValueError("Give an IPv4 or IPv6 address.")
        return v.lower()
    raise ValueError("Choose number, IMEI, IMSI or IP.")


def _id() -> str:
    n = state.kv_get("watch_seq", 0) + 1
    state.kv_set("watch_seq", n)
    return f"W-{n:05d}"


def add(o: Officer, case_id: str, kind: str, value: str, reason: str, expires_in_days: int) -> dict[str, Any]:
    if not allowed(o, "watchlist.edit", case_id):
        raise PermissionError("Watchlists are open to IOs, analysts and supervisors of the case.")
    if not reason.strip():
        raise ValueError("Give the reason for watching this identifier.")
    if not 1 <= expires_in_days <= MAX_DAYS:
        raise ValueError(f"Choose an expiry between 1 and {MAX_DAYS} days.")
    v = normalise(kind, value)
    if state.one("SELECT id FROM watchlist WHERE case_id = ? AND kind = ? AND value = ? AND status = 'active'", (case_id, kind, v)):
        raise ValueError("This identifier is already on the watchlist of this case.")
    wid, now = _id(), time.time()
    state.execute("INSERT INTO watchlist (id, case_id, kind, value, reason, owner, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?)",
                  (wid, case_id, kind, v, reason.strip(), o.id, now, now + expires_in_days * 86400))
    audit(o.id, "watchlist.added", o.device, entry=wid, case=case_id, kind=kind, value=v, reason=reason.strip(), expires_in_days=expires_in_days)
    return get(wid)  # type: ignore[return-value]


def get(wid: str) -> dict[str, Any] | None:
    return state.one("SELECT * FROM watchlist WHERE id = ?", (wid,))


def entries(case_id: str | None = None, active_only: bool = False) -> list[dict[str, Any]]:
    sql, args = "SELECT * FROM watchlist WHERE 1=1", []
    if case_id:
        sql += " AND case_id = ?"
        args.append(case_id)
    if active_only:
        sql += " AND status = 'active'"
    rows = state.query(sql + " ORDER BY created_at DESC", args)
    for r in rows:
        r["hits"] = state.query("SELECT case_id, version, rows, at FROM watch_hits WHERE entry = ? ORDER BY at DESC", (r["id"],))
    return rows


def visible(o: Officer, e: dict[str, Any]) -> dict[str, Any] | None:
    """Members and supervisors see the entry; hits in cases the officer is not a member of show no case number."""
    if not (allowed(o, "watchlist.edit", e["case_id"]) or allowed(o, "watchlist.supervise")):
        return None
    hits = [h if (allowed(o, "case.read", h["case_id"])) else {"case_id": None, "version": None, "rows": None, "at": h["at"], "note": NOT_MEMBER} for h in e.get("hits", [])]
    return {**e, "hits": hits}


def expire(o: Officer, wid: str, why: str = "expired by hand") -> dict[str, Any]:
    e = get(wid)
    if not e:
        raise KeyError("No such watchlist entry.")
    if e["owner"] != o.id and not allowed(o, "watchlist.supervise"):
        raise PermissionError("Only the owner or a supervisor can expire this entry.")
    if e["status"] == "active":
        state.execute("UPDATE watchlist SET status = 'expired', expired_at = ?, expired_by = ? WHERE id = ?", (time.time(), o.id, wid))
        audit(o.id, "watchlist.expired", o.device, entry=wid, case=e["case_id"], why=why)
    return get(wid)  # type: ignore[return-value]


def expire_due(now: float | None = None) -> list[str]:
    """Nightly: entries past their expiry date are expired by the system and audited."""
    now = now or time.time()
    due = [r["id"] for r in state.query("SELECT id FROM watchlist WHERE status = 'active' AND expires_at <= ?", (now,))]
    for wid in due:
        state.execute("UPDATE watchlist SET status = 'expired', expired_at = ?, expired_by = 'Automation' WHERE id = ?", (now, wid))
        audit("Automation", "watchlist.expired", None, entry=wid, why="expiry date reached")
    return due


def _matches(df: pl.DataFrame, kind: str, value: str) -> pl.DataFrame:
    if kind == "number":
        return df.filter((pl.col("target") == value) | (pl.col("other") == value))
    if kind == "imei":
        return df.filter(pl.col("imei").str.slice(0, 14) == value)
    return df.clear()  # IMSI and IP are not in the unit server's parsed rows yet (BUGS.md)


@runner.register("watchlist.check", "Check a new dataset version against every watchlist", timeout_s=120, max_attempts=2)
def check(ctx: runner.JobCtx) -> dict[str, Any]:
    case_id, v = ctx.case_id or "", int(ctx.inputs["version"])
    active = entries(active_only=True)
    if not active:
        return {"dataset_version": v, "entries": 0, "hits": 0}
    with cs.using_version(case_id, v):
        df = ps03.load()
    hits = 0
    for e in active:
        if not settings.enabled(e["case_id"], "watchlist"):
            continue
        m = _matches(df, e["kind"], e["value"])
        if not m.height or state.one("SELECT 1 FROM watch_hits WHERE entry = ? AND case_id = ? AND version = ?", (e["id"], case_id, v)):
            continue
        src = [f"{r['file']} : {r['row_no']}" for r in m.head(5).iter_rows(named=True)]
        state.execute("INSERT INTO watch_hits (entry, case_id, version, rows, sources, at, job_id) VALUES (?,?,?,?,?,?,?)",
                      (e["id"], case_id, v, m.height, json.dumps(src), time.time(), ctx.job["id"]))
        audit(ctx.actor(), "watchlist.hit", None, entry=e["id"], watch_case=e["case_id"], hit_case=case_id, dataset_version=v, rows=m.height, job=ctx.job["id"])
        hits += 1
        label = f"{KINDS[e['kind']]} {e['value']}"
        recipients = sorted({e["owner"], *officers.members(e["case_id"], roles=("IO",))})
        for r in recipients:
            off = officers.get(r)
            if allowed(off, "case.read", case_id):
                items.deliver(r, kind="watchlist.hit", case_id=case_id, job_id=ctx.job["id"], href=f"/cases/{case_id}/records?q={e['value']}", action="Open the records",
                              title=f"Watchlist hit: {label} appears in {m.height} records of {case_id}, dataset version {v}.",
                              body={"entry": e["id"], "reason": e["reason"], "sources": src, "rows": m.height}, dedupe=f"watch:{e['id']}:{case_id}:v{v}:{r}")
            else:
                items.deliver(r, kind="watchlist.hit", case_id=None, job_id=None, href=None, action=None, title=f"Watchlist {e['id']}, {label}: {NOT_MEMBER}",
                              body={"entry": e["id"]}, dedupe=f"watch:{e['id']}:{case_id}:v{v}:{r}")
    return {"dataset_version": v, "entries": len(active), "hits": hits}
