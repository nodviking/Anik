"""Permission matrix: one table, mirrored to the frontend through GET /api/permissions.

Every route and every tool checks the role here and the officer's case membership. PostgreSQL row level
security applies the same membership rule a second time (ops/postgres/rls.sql).
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field

ROLES = ("IO", "AN", "SV", "AD", "RV", "AU")

# action -> roles allowed
PERMISSIONS: dict[str, frozenset[str]] = {
    "case.read": frozenset({"IO", "AN", "SV", "RV", "AU"}),
    "records.read": frozenset({"IO", "AN", "SV", "RV"}),
    "records.export": frozenset({"IO", "AN", "SV"}),
    "evidence.upload": frozenset({"IO", "AN"}),
    "analysis.run": frozenset({"IO", "AN", "SV", "RV"}),
    "ask": frozenset({"IO", "AN", "SV"}),
    "finding.create": frozenset({"IO", "AN"}),
    "finding.verify": frozenset({"IO", "SV"}),
    "report.approve": frozenset({"SV"}),
    "board.edit": frozenset({"IO", "AN"}),
    "section63.prepare": frozenset({"IO", "SV"}),
    "severity.set": frozenset({"IO", "SV"}),
    "severity.approve_s1": frozenset({"SV"}),
    "breakglass.grant": frozenset({"SV"}),
    "admin.users": frozenset({"AD"}),
    "admin.devices": frozenset({"AD"}),
    "audit.read": frozenset({"AD", "AU"}),
    "health.read": frozenset({"AD", "AU"}),
    # v4 automation
    "automation.read": frozenset({"IO", "AN", "SV", "RV", "AU"}),  # auditors get metadata only
    "automation.manage": frozenset({"IO", "SV"}),  # and only the lead IO among IOs (checked by the caller)
    "automation.unit": frozenset({"SV", "AD", "AU"}),  # runner state; administrators and auditors see no case data
    "watchlist.edit": frozenset({"IO", "AN", "SV"}),
    "watchlist.supervise": frozenset({"SV"}),
    "reference.read": frozenset({"IO", "AN", "SV", "AD"}),
    "reference.edit": frozenset({"AD"}),
}
# actions that need membership of the case (or a supervisor in the unit, or a live break glass grant)
CASE_SCOPED = {"automation.read", "automation.manage", "watchlist.edit", "case.read", "records.read", "records.export", "evidence.upload", "analysis.run", "ask", "finding.create", "finding.verify", "board.edit", "section63.prepare", "severity.set"}


@dataclass
class Officer:
    id: str
    roles: tuple[str, ...]
    cases: set[str] = field(default_factory=set)
    device: str | None = None


@dataclass
class Grant:
    officer: str
    case: str
    by: str
    reason: str
    until: float


GRANTS: list[Grant] = []


def break_glass(by: Officer, officer_id: str, case_id: str, reason: str, hours: int = 24) -> Grant:
    if "SV" not in by.roles:
        raise PermissionError("Only a supervisor grants temporary access.")
    if not reason.strip():
        raise ValueError("Give a reason.")
    g = Grant(officer_id, case_id, by.id, reason, time.time() + hours * 3600)
    GRANTS.append(g)
    return g


def allowed(o: Officer, action: str, case_id: str | None = None) -> bool:
    if not any(r in PERMISSIONS.get(action, frozenset()) for r in o.roles):
        return False
    if action in CASE_SCOPED and case_id is not None:
        from .. import legacy
        if case_id in legacy.CASES and not legacy.on():
            return False  # the old demo cases exist only with ANIK_LEGACY_DEMO=1
        member = case_id in o.cases
        grant = any(g.officer == o.id and g.case == case_id and g.until > time.time() for g in GRANTS)
        return member or grant or ("SV" in o.roles and action in {"automation.read", "automation.manage", "watchlist.edit", "case.read", "records.read", "records.export", "analysis.run", "ask", "finding.verify", "section63.prepare", "severity.set"})
    return True


def matrix() -> dict[str, list[str]]:
    return {a: sorted(r) for a, r in PERMISSIONS.items()}
