"""Case details the page shows, held on the unit server. Who may see what is decided here: case details for anyone
who may read the case, subjects and operator files only for roles that may read records. The page receives only
what the signed-in officer may see; nothing about a case is built into the page."""

from __future__ import annotations

import time
from typing import Any

from .auth import officers

CASES: dict[str, dict[str, Any]] = {
    "CR-2026-0214": {
        "title": "Extortion with morphed photos, Ajmer", "fir": "214/2026", "ps": "Cyber PS Ajmer", "crime_head": "Extortion", "status": "Active", "severity": "S2",
        "created": "2026-09-26T12:00", "complainant_ref": "Complaint of 26-09-2026, Cyber PS Ajmer",
        "description": "u/s 308(2), 308(5), 61(2) BNS and 66D IT Act. Repeated threatening calls from 4 Sep 2026; money handed over near Panchsheel Circle, Vaishali Nagar, Ajmer on 24 Sep 2026.",
        "instructions": "Records period 01-09-2026 to 10-10-2026, IST. Treat the complainant as a witness, never as a subject. Hand over window 24-09-2026 15:00 to 17:00.",
        "handover": {"at": "2026-09-24T15:30", "label": "Reported hand over spot (from complaint): Panchsheel Circle, Vaishali Nagar, Ajmer", "site": "Vaishali Nagar, Ajmer"},
        "members": [["RJ-CYB-2231", "Lead IO"], ["RJ-CYB-2417", "Co-investigator"], ["RJ-CYB-3058", "Analyst"], ["RJ-LGL-0412", "Reviewer"]],
        "authority": {"id": "LA-14", "kind": "Requisition under authority of SP Ajmer", "ref": "REQ/CYB-AJM/2026/214", "date": "2026-09-27T00:00", "authorised_by": "SP Ajmer",
                      "from": "2026-09-01T00:00", "to": "2026-10-10T23:59", "types": ["CDR", "CDR by IMEI", "Tower dump", "Tower list"],
                      "purpose": "Investigation of FIR 214/2026: CDRs of six numbers and the complainant (with consent), two IMEI wise CDRs, one further number, and tower dumps of 24-09-2026."},
        "subjects": [["S1", "+919001472836", "Airtel, Jaipur (Malviya Nagar). CDR in two parts", "subject"], ["S2", "+917340512998", "Jio. The number that called the complainant", "subject"],
                     ["S3", "+919784031562", "Vodafone Idea, Ajmer", "subject"], ["S4", "+919667204418", "Airtel, Ajmer", "subject"], ["S5", "+919799163240", "Vodafone Idea, Kishangarh", "subject"],
                     ["S6", "+916377912045", "Jio, Jaipur (Jhotwara)", "subject"], ["V", "+919829563104", "Complainant. Records given with consent", "complainant"],
                     ["N1", "+919772650381", "Number that came up in the first analysis. CDR received later", "related"]],
    },
    "CR-2025-0877": {"title": "Loan app harassment, Jaipur", "fir": "0877/2025", "ps": "Cyber PS Ajmer", "crime_head": "Online financial fraud", "status": "Closed", "severity": "S3",
                     "created": "2025-07-14T10:00", "description": "Example, no data.", "members": [["RJ-CYB-2231", "Lead IO"]], "subjects": []},
    "CR-2026-0098": {"title": "SIM swap fraud, Ajmer Road", "fir": "0098/2026", "ps": "Cyber PS Ajmer", "crime_head": "Identity theft", "status": "Closed", "severity": "S3",
                     "created": "2026-07-19T15:00", "description": "Example, no data.", "members": [["RJ-CYB-2417", "Lead IO"], ["RJ-CYB-2231", "Co-investigator"]], "subjects": []},
}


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
    from . import legacy
    for cid, c in {**(CASES if legacy.on() else {}), **_v5_cases()}.items():
        if not allowed(o, "case.read", cid):
            continue
        records = allowed(o, "records.read", cid)
        out.append({"id": cid, **{k: v for k, v in c.items() if k != "subjects"}, "subjects": c["subjects"] if records else [], "records": records,
                    "lead": officers.LEAD_IO.get(cid) or next((m[0] for m in c.get("members", []) if m[1] == "Lead IO"), None)})
    return out
