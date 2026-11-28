"""Automation items: what automation delivers to an officer's Inbox. Every accept and dismiss is audited.

An item holds only what its recipient may see: case items go to members, and a non-member never gets case data.
"""

from __future__ import annotations

import json
import time
from typing import Any

from .. import state
from ..auditlog import audit

state.add_schema("""
CREATE TABLE IF NOT EXISTS automation_items (
  id TEXT PRIMARY KEY, to_officer TEXT NOT NULL, case_id TEXT, kind TEXT NOT NULL, category TEXT NOT NULL, title TEXT NOT NULL,
  body TEXT NOT NULL, href TEXT, action TEXT, job_id TEXT, created_at REAL NOT NULL, read INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'open', decided_at REAL, dedupe TEXT UNIQUE);
CREATE INDEX IF NOT EXISTS items_to ON automation_items(to_officer, created_at);
""")

# Inbox categories shown in the page; automation adds "Automation" next to the existing ones.
CATEGORIES = ("Automation", "Data", "Requisition", "Case", "System")


def _id() -> str:
    n = state.kv_get("item_seq", 0) + 1
    state.kv_set("item_seq", n)
    return f"AI-{n:06d}"


def deliver(to: str, *, kind: str, title: str, body: dict[str, Any] | None = None, case_id: str | None = None, category: str = "Automation", href: str | None = None,
            action: str | None = None, job_id: str | None = None, dedupe: str | None = None) -> dict[str, Any] | None:
    """Puts one item in one officer's Inbox. With a dedupe key, the same item is never delivered twice."""
    if dedupe and state.one("SELECT id FROM automation_items WHERE dedupe = ?", (dedupe,)):
        return None
    iid = _id()
    state.execute("INSERT INTO automation_items (id, to_officer, case_id, kind, category, title, body, href, action, job_id, created_at, dedupe) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                  (iid, to, case_id, kind, category, title, json.dumps(body or {}, default=str), href, action, job_id, time.time(), dedupe))
    audit("Automation", "automation.item.delivered", None, item=iid, to=to, kind=kind, case=case_id, job=job_id)
    return get(iid)


def get(iid: str) -> dict[str, Any] | None:
    r = state.one("SELECT * FROM automation_items WHERE id = ?", (iid,))
    if r:
        r["body"] = json.loads(r["body"])
        r["read"] = bool(r["read"])
    return r


def for_officer(officer_id: str, limit: int = 200, case_id: str | None = None, kind: str | None = None) -> list[dict[str, Any]]:
    sql, args = "SELECT * FROM automation_items WHERE to_officer = ? AND state != 'dismissed'", [officer_id]
    if case_id:
        sql += " AND case_id = ?"
        args.append(case_id)
    if kind:
        sql += " AND kind = ?"
        args.append(kind)
    rows = state.query(sql + " ORDER BY created_at DESC, id DESC LIMIT ?", [*args, limit])
    for r in rows:
        r["body"] = json.loads(r["body"])
        r["read"] = bool(r["read"])
    return rows


def decide(iid: str, officer_id: str, what: str) -> dict[str, Any]:
    """read, accept or dismiss; only the recipient decides. Accept and dismiss are human decisions and are audited."""
    it = get(iid)
    if not it or it["to_officer"] != officer_id:
        raise KeyError("No such item in your Inbox.")
    if what == "read":
        state.execute("UPDATE automation_items SET read = 1 WHERE id = ?", (iid,))
    elif what in ("accept", "dismiss"):
        state.execute("UPDATE automation_items SET read = 1, state = ?, decided_at = ? WHERE id = ?", ("accepted" if what == "accept" else "dismissed", time.time(), iid))
        audit(officer_id, f"automation.item.{what}ed", None, item=iid, kind=it["kind"], case=it["case_id"], job=it["job_id"])
    else:
        raise ValueError("Choose read, accept or dismiss.")
    return get(iid)  # type: ignore[return-value]
