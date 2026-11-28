"""Training officers known to the unit server: roles, case membership and the lead IO of each case.
Mirrors the in-page seed (web/src/server/seed.ts)."""

from __future__ import annotations

from .permissions import Officer

DEV_OFFICERS: dict[str, tuple[tuple[str, ...], set[str]]] = {
    "RJ-CYB-2231": (("IO",), {"CR-2026-0142", "CR-2026-0131", "CR-2026-0160", "CR-2026-0214", "CR-2025-0877", "CR-2026-0098"}),
    "RJ-CYB-2417": (("IO",), {"CR-2026-0142", "CR-2026-0214", "CR-2026-0098"}),
    "RJ-CYB-3058": (("AN",), {"CR-2026-0142", "CR-2026-0131", "CR-2026-0214"}),
    "RJ-CYB-1102": (("SV",), set()),
    "RJ-CYB-1187": (("SV",), set()),
    "RJ-CYB-2690": (("AD",), set()),
    "RJ-LGL-0412": (("RV",), {"CR-2026-0142", "CR-2026-0214"}),
    "RJ-AUD-0207": (("AU",), {"CR-2026-0142"}),
    "RJ-CYB-2290": (("IO",), set()),
    "RJ-CYB-3311": (("AN",), set()),
}
# Public directory fields (no secrets): what the page shows for an officer.
DIRECTORY: dict[str, dict[str, str]] = {
    "RJ-CYB-2231": {"name": "Insp. Rajveer Shekhawat", "rank": "Inspector", "designation": "SHO, Cyber PS Jaipur"},
    "RJ-CYB-2417": {"name": "SI M. Choudhary", "rank": "Sub-Inspector", "designation": "Cyber PS Jaipur"},
    "RJ-CYB-3058": {"name": "HC Pooja Meena", "rank": "Head Constable", "designation": "Analyst, Cyber Cell Jaipur"},
    "RJ-CYB-1102": {"name": "ACP Sunita Meena", "rank": "ACP", "designation": "ACP Cyber, Jaipur"},
    "RJ-CYB-1187": {"name": "DSP Arvind Singh", "rank": "DSP", "designation": "DSP Cyber, Jaipur Range"},
    "RJ-CYB-2690": {"name": "SI Amit Rathore", "rank": "Sub-Inspector", "designation": "Unit IT officer"},
    "RJ-CYB-2290": {"name": "Insp. Kavita Sharma", "rank": "Inspector", "designation": "Cyber PS Jaipur"},
    "RJ-LGL-0412": {"name": "Sh. R. K. Bhatia", "rank": "APP", "designation": "Assistant Public Prosecutor, Jaipur"},
    "RJ-AUD-0207": {"name": "Insp. Vikram Joshi", "rank": "Inspector", "designation": "State security cell, internal audit"},
    "RJ-CYB-3311": {"name": "Const. Deepak Saini", "rank": "Constable", "designation": "Cyber PS Jaipur"},
}
LEAD_IO: dict[str, str] = {"CR-2025-0877": "RJ-CYB-2231", "CR-2026-0098": "RJ-CYB-2417", "CR-2026-0214": "RJ-CYB-2231", "CR-2026-0142": "RJ-CYB-2231", "CR-2026-0131": "RJ-CYB-2231", "CR-2026-0160": "RJ-CYB-2231"}
SUPERVISORS = [o for o, (r, _) in DEV_OFFICERS.items() if "SV" in r]
ADMINS = [o for o, (r, _) in DEV_OFFICERS.items() if "AD" in r]


SYSTEM = "AUTOMATION"  # the unit's own scheduled jobs: no role in the permission table, no case membership


def get(officer_id: str, device: str | None = None) -> Officer:
    if officer_id == SYSTEM:
        return Officer(SYSTEM, ("SYS",), set(), device=None)
    roles, cases = DEV_OFFICERS[officer_id]
    return Officer(officer_id, roles, set(cases), device=device)


def members(case_id: str, roles: tuple[str, ...] = ("IO", "AN")) -> list[str]:
    """Case members with one of the given roles, lead IO first."""
    out = [o for o, (r, cs) in DEV_OFFICERS.items() if case_id in cs and any(x in roles for x in r)]
    lead = LEAD_IO.get(case_id)
    return sorted(out, key=lambda o: (o != lead, o))


def is_lead_or_supervisor(o: Officer, case_id: str) -> bool:
    return LEAD_IO.get(case_id) == o.id or "SV" in o.roles
