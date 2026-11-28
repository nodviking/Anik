"""Per case automation switches and pause, and per officer preferences (daily digest). Changes are audited."""

from __future__ import annotations

from typing import Any

from .. import state
from ..auditlog import audit

state.add_schema("""
CREATE TABLE IF NOT EXISTS case_automation (case_id TEXT NOT NULL, key TEXT NOT NULL, enabled INTEGER NOT NULL, by TEXT, at REAL, PRIMARY KEY (case_id, key));
CREATE TABLE IF NOT EXISTS officer_prefs (officer TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (officer, key));
""")

AUTOMATIONS: dict[str, str] = {
    "intake": "Import files from the intake folder",
    "refresh": "Run the analyses after every new dataset version",
    "briefing": "Prepare a case briefing after each refresh",
    "watchlist": "Check new data against watchlists",
    "enrichment": "Add handset, service and operator names from reference lists",
    "drafts": "Draft requisitions for identifiers with no data",
    "reports": "Update draft reports when a finding is verified",
}
PAUSE = "paused"


def case_settings(case_id: str) -> dict[str, Any]:
    rows = {r["key"]: r for r in state.query("SELECT * FROM case_automation WHERE case_id = ?", (case_id,))}
    return {"paused": bool(rows.get(PAUSE, {}).get("enabled", 0)), "paused_by": rows.get(PAUSE, {}).get("by"),
            "automations": [{"key": k, "label": v, "enabled": bool(rows[k]["enabled"]) if k in rows else True, "by": rows.get(k, {}).get("by"), "at": rows.get(k, {}).get("at")}
                            for k, v in AUTOMATIONS.items()]}


def enabled(case_id: str | None, key: str) -> bool:
    """On unless the case is paused or this automation is switched off for it."""
    if not case_id:
        return True
    rows = {r["key"]: r["enabled"] for r in state.query("SELECT key, enabled FROM case_automation WHERE case_id = ?", (case_id,))}
    return not rows.get(PAUSE, 0) and bool(rows.get(key, 1))


def set_case(case_id: str, key: str, on: bool, by: str) -> dict[str, Any]:
    import time

    if key != PAUSE and key not in AUTOMATIONS:
        raise ValueError(f"Unknown automation {key}.")
    state.execute("INSERT INTO case_automation (case_id, key, enabled, by, at) VALUES (?,?,?,?,?) ON CONFLICT(case_id, key) DO UPDATE SET enabled = excluded.enabled, by = excluded.by, at = excluded.at",
                  (case_id, key, int(on), by, time.time()))
    audit(by, "automation.paused" if key == PAUSE and on else "automation.resumed" if key == PAUSE else "automation.setting.changed", None, case=case_id, key=key, enabled=on)
    return case_settings(case_id)


def pref(officer: str, key: str, default: str) -> str:
    r = state.one("SELECT value FROM officer_prefs WHERE officer = ? AND key = ?", (officer, key))
    return r["value"] if r else default


def set_pref(officer: str, key: str, value: str) -> None:
    state.execute("INSERT INTO officer_prefs (officer, key, value) VALUES (?,?,?) ON CONFLICT(officer, key) DO UPDATE SET value = excluded.value", (officer, key, value))
    audit(officer, "automation.preference.changed", None, key=key, value=value)
