"""Reference lists for offline enrichment: IMEI TAC to handset make and model, IP ranges to service name, number series
to operator and circle. Versioned, edited by the administrator only, each version with a source note. Seeded with
synthetic rows (the labels say so): real lists come from the unit's licensed sources.

Enrichment adds labelled values beside a record ("Handset (from TAC list v3)") and never changes the original row.
"""

from __future__ import annotations

import ipaddress
import json
import time
from typing import Any

from .. import state
from ..auditlog import audit

state.add_schema("""
CREATE TABLE IF NOT EXISTS reference_lists (list TEXT NOT NULL, version INTEGER NOT NULL, created_at REAL NOT NULL, by TEXT NOT NULL, source_note TEXT NOT NULL,
  rows TEXT NOT NULL, PRIMARY KEY (list, version));
""")

LISTS: dict[str, dict[str, Any]] = {
    "tac": {"title": "IMEI TAC to handset", "key": "tac", "columns": ["tac", "make", "model"], "label": "Handset"},
    "ip_ranges": {"title": "IP ranges to service", "key": "cidr", "columns": ["cidr", "service", "category"], "label": "Service"},
    "number_series": {"title": "Number series to operator and circle", "key": "series", "columns": ["series", "operator", "circle"], "label": "Operator and circle"},
}
NOT_FOUND = "Not in reference list"
SYN = "Synthetic training data, not a real assignment"

SEED: dict[str, list[dict[str, str]]] = {
    "tac": [{"tac": t, "make": f"Make {m} (synthetic)", "model": model} for t, m, model in [
        ("01304812", "Alpha", "A21"), ("35092379", "Beta", "B7 Lite"), ("86940736", "Gamma", "G3"), ("35585697", "Alpha", "A35"), ("86744122", "Delta", "D10"),
        ("86617960", "Gamma", "G5 Pro"), ("35082981", "Beta", "B9"), ("01232125", "Epsilon", "E2"), ("35419865", "Alpha", "A12"), ("01451276", "Zeta", "Z1 feature phone")]],
    "ip_ranges": [{"cidr": c, "service": s, "category": k} for c, s, k in [
        ("203.0.113.0/24", "Messaging service A (synthetic)", "messaging"), ("198.51.100.0/24", "Social platform B (synthetic)", "social"),
        ("192.0.2.0/24", "Payments app C (synthetic)", "payments"), ("49.36.112.0/24", "Operator Y CGNAT pool (synthetic)", "operator NAT")]],
    "number_series": [{"series": p, "operator": o, "circle": "Rajasthan"} for p, o in [
        ("9001", "Airtel (synthetic series)"), ("9667", "Airtel (synthetic series)"), ("9829", "Airtel (synthetic series)"), ("7340", "Jio (synthetic series)"),
        ("6377", "Jio (synthetic series)"), ("9784", "Vodafone Idea (synthetic series)"), ("9799", "Vodafone Idea (synthetic series)"), ("9772", "Vodafone Idea (synthetic series)"),
        ("9785", "Vodafone Idea (synthetic series)"), ("9351", "Airtel (synthetic series)"), ("9460", "Airtel (synthetic series)"), ("8955", "Jio (synthetic series)"),
        ("8107", "Jio (synthetic series)"), ("7023", "Jio (synthetic series)")]],
}


def ensure_seed() -> None:
    for name, rows in SEED.items():
        if not state.one("SELECT 1 FROM reference_lists WHERE list = ?", (name,)):
            state.execute("INSERT INTO reference_lists (list, version, created_at, by, source_note, rows) VALUES (?,?,?,?,?,?)",
                          (name, 1, time.time(), "Training seed", SYN, json.dumps(rows)))


def latest(name: str) -> dict[str, Any]:
    ensure_seed()
    r = state.one("SELECT * FROM reference_lists WHERE list = ? ORDER BY version DESC LIMIT 1", (name,))
    if not r:
        raise KeyError(f"No reference list {name}.")
    return {**r, "rows": json.loads(r["rows"]), **LISTS[name], "name": name}


def history(name: str) -> list[dict[str, Any]]:
    ensure_seed()
    return [{**r, "count": len(json.loads(r.pop("rows")))} for r in state.query("SELECT * FROM reference_lists WHERE list = ? ORDER BY version DESC", (name,))]


def save(name: str, rows: list[dict[str, str]], source_note: str, by: str) -> dict[str, Any]:
    """A new version of a list. Every row needs every column; IP ranges must be valid networks."""
    if name not in LISTS:
        raise KeyError(f"No reference list {name}.")
    if not source_note.strip():
        raise ValueError("Give the source of this list.")
    cols = LISTS[name]["columns"]
    clean = []
    for i, r in enumerate(rows, 1):
        if any(not str(r.get(c, "")).strip() for c in cols):
            raise ValueError(f"Row {i} misses a value; every row needs {', '.join(cols)}.")
        row = {c: str(r[c]).strip() for c in cols}
        if name == "ip_ranges":
            try:
                ipaddress.ip_network(row["cidr"], strict=False)
            except ValueError as e:
                raise ValueError(f"Row {i}: {row['cidr']} is not an IP range.") from e
        if name == "tac" and not (row["tac"].isdigit() and len(row["tac"]) == 8):
            raise ValueError(f"Row {i}: a TAC is the first 8 digits of an IMEI.")
        clean.append(row)
    v = latest(name)["version"] + 1
    state.execute("INSERT INTO reference_lists (list, version, created_at, by, source_note, rows) VALUES (?,?,?,?,?,?)", (name, v, time.time(), by, source_note.strip(), json.dumps(clean)))
    audit(by, "reference.list.saved", None, list=name, version=v, rows=len(clean), source=source_note.strip())
    return latest(name)


def label(name: str) -> str:
    lst = latest(name)
    return f"{LISTS[name]['label']} (from {LISTS[name]['title'].split(' to ')[0]} list v{lst['version']})"


def look_up(name: str, value: str) -> str:
    lst = latest(name)
    if name == "tac":
        hit = next((r for r in lst["rows"] if value[:8] == r["tac"]), None)
        return f"{hit['make']}, {hit['model']}" if hit else NOT_FOUND
    if name == "number_series":
        d = value[-10:]
        hit = next((r for r in sorted(lst["rows"], key=lambda r: -len(r["series"])) if d.startswith(r["series"])), None)
        return f"{hit['operator']}, {hit['circle']}" if hit else NOT_FOUND
    try:
        ip = ipaddress.ip_address(value)
    except ValueError:
        return NOT_FOUND
    hit = next((r for r in lst["rows"] if ip in ipaddress.ip_network(r["cidr"], strict=False)), None)
    return f"{hit['service']} ({hit['category']})" if hit else NOT_FOUND


def enrich(imeis: set[str], numbers: set[str], ips: set[str] | None = None) -> dict[str, Any]:
    """Labelled values for identifiers, with each list's version. The original rows are not touched."""
    return {"lists": {n: latest(n)["version"] for n in LISTS}, "labels": {n: label(n) for n in LISTS},
            "imei": {i: look_up("tac", i) for i in sorted(imeis) if len(i) >= 8},
            "number": {n: look_up("number_series", n) for n in sorted(numbers) if n.isdigit() and len(n) >= 10},
            "ip": {i: look_up("ip_ranges", i) for i in sorted(ips or set())}}
