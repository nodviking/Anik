"""Checks that every planted pattern of seed/demo_facts.json is found by its analysis (and, with --ask, by the
assistant). Run against a case already seeded:  backend/.venv/bin/python seed/check_facts.py [--ask]"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
FACTS = json.loads((ROOT / "seed" / "demo_facts.json").read_text())


def found(f: dict[str, Any], r: dict[str, Any]) -> tuple[bool, str]:
    e = f["expect"]
    if f["id"] == "hub":
        top = (r.get("numbers") or [{}])[0]
        return top.get("number") == e["number"] and top.get("subjects") == e["subjects"], f"top shared number {top.get('number')} with {top.get('subjects')} suspects"
    if f["id"] == "night":
        top = (r.get("pairs") or [{}])[0]
        return top.get("number") == e["number"], f"most night contact {top.get('number')}"
    if f["id"] == "handset_swap":
        h = next((x for x in r["handset_changes"] if x["number"] == e["handset_change"]), None)
        ok = bool(h) and len(h["imeis"]) >= 2 and any(i["first"][:10] >= e["since"] for i in h["imeis"][1:])
        return ok, f"{len(h['imeis']) if h else 0} handsets for {e['handset_change']}"
    if f["id"] == "sim_swap":
        hit = [x for x in r["sim_changes"] if set(e["sim_change_numbers"]) <= {n["number"] for n in x["numbers"]}]
        return bool(hit), f"{len(hit)} handset(s) with both numbers"
    if f["id"] == "colocation":
        m = [x for x in r["moments"] if [x["a"], x["b"]] == e["moment"] and x["cell"] == e["cell"] and x["minutes"] <= e["max_minutes"]]
        return bool(m), f"{len(m)} moment(s) on {e['cell']}" + (f", {m[0]['minutes']} minutes apart" if m else "")
    if f["id"] == "ip_lookup":
        return r["subscribers"] == e["subscribers"], f"subscribers {r['subscribers']}"
    if f["id"] == "burst":
        b = [x for x in r["patterns"] if x["rule"] == "burst" and x["number"] == e["burst_number"] and x["to"] <= e["before"] and x["events"] >= e["min_events"]]
        return bool(b), f"{len(b)} burst(s), largest {max((x['events'] for x in b), default=0)} calls"
    if f["id"] == "relay":
        hit = next((c for c in r["chains"] if (c["origin"], c["bridge"], c["target"]) == (e["origin"], e["bridge"], e["target"])), None)
        ok = bool(hit) and hit["chain_count"] >= e["min_chains"] and hit["tower_shift_count"] >= e["min_shifts"]
        return ok, f"{hit['chain_count'] if hit else 0} chains, {hit['tower_shift_count'] if hit else 0} shifts"
    if f["id"] == "silence":
        hit = [w for w in r["windows"] if w["start"].startswith(e["date"]) and w["subject_count"] >= e["min_subjects"] and w["duration_min"] >= e["min_duration"]]
        return bool(hit), f"{len(hit)} window(s) on {e['date']}"
    if f["id"] == "overlap":
        hit = next((x for x in r["numbers"] if x["number"] == e["number"]), None)
        ok = bool(hit) and hit["subjects"] >= e["min_subjects"] and hit["sync_bursts"] >= e["min_sync_bursts"]
        return ok, f"{hit['subjects'] if hit else 0} subjects, {hit['sync_bursts'] if hit else 0} sync bursts"
    if f["id"] == "territory":
        has_imei = any(x["kind"] == "imei" and x["key"] == e["imei"] for x in r["matrix"])
        has_ip = any(x["kind"] == "ip_prefix" and x["key"] == e["ip_prefix"] for x in r["matrix"])
        return has_imei and has_ip, f"imei={has_imei}, ip_prefix={has_ip}"
    return False, "unknown fact"


def check(case_id: str, ask: bool = False) -> list[dict[str, Any]]:
    sys.path.insert(0, str(ROOT / "backend"))
    from app.ingest import analyses, assist
    from app.ingest.query import Scope
    out = []
    for f in FACTS["facts"]:
        p = dict(f["params"])
        r = analyses.run(f["analysis"], Scope.of(case_id, p), p)
        ok, why = found(f, r)
        row = {"fact": f["id"], "plain": f["plain"], "analysis": ok, "evidence": why}
        if ask:
            a = assist.ask(case_id, f["ask"], {})
            row["ask"] = {"question": f["ask"], "intent": a["intent"], "facts": len(a["facts"]), "routed_by": a["routed_by"].get("by")}
            row["ask_ok"] = bool(a["facts"])
        out.append(row)
    return out


if __name__ == "__main__":
    res = check(FACTS["case"], "--ask" in sys.argv)
    for r in res:
        print(f"{'PASS' if r['analysis'] else 'FAIL'} {r['fact']:13} {r['evidence']}" + (f" | ask: {'PASS' if r['ask_ok'] else 'FAIL'} {r['ask']['intent']} ({r['ask']['facts']} facts)" if "ask" in r else ""))
    sys.exit(0 if all(r["analysis"] and r.get("ask_ok", True) for r in res) else 1)
