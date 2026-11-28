"""Training officers known to the unit server: roles and the directory the page shows. Case membership is kept with
each case on the unit server (ingest/store.py, v5_members)."""

from __future__ import annotations

from .permissions import Officer

DEV_OFFICERS: dict[str, tuple[tuple[str, ...], set[str]]] = {
    "RJ-CYB-2231": (("IO",), set()),
    "RJ-CYB-2417": (("IO",), set()),
    "RJ-CYB-3058": (("AN",), set()),
    "RJ-CYB-1102": (("SV",), set()),
    "RJ-CYB-1187": (("SV",), set()),
    "RJ-CYB-2690": (("AD",), set()),
    "RJ-LGL-0412": (("RV",), set()),
    "RJ-AUD-0207": (("AU",), set()),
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
SUPERVISORS = [o for o, (r, _) in DEV_OFFICERS.items() if "SV" in r]
ADMINS = [o for o, (r, _) in DEV_OFFICERS.items() if "AD" in r]


SYSTEM = "AUTOMATION"  # the unit's own scheduled jobs: no role in the permission table, no case membership


def get(officer_id: str, device: str | None = None) -> Officer:
    if officer_id == SYSTEM:
        return Officer(SYSTEM, ("SYS",), set(), device=None)
    roles, cases = DEV_OFFICERS[officer_id]
    return Officer(officer_id, roles, set(cases), device=device)
