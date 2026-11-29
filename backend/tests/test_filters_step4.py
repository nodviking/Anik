"""Step 4 tests: custom AST filter builder + schema rejection, saved filters + RBAC + audit, and plain-words filter planner."""

from __future__ import annotations

import json

from fastapi.testclient import TestClient

from app.auditlog import events, verify_chain
from app.main import app
from tests.helpers import auth

c = TestClient(app)


def test_custom_ast_nested_groups_and_injection_rejection(demo_case: str) -> None:
    io = auth("RJ-CYB-2417")
    ast = {
        "kind": "group",
        "op": "AND",
        "children": [
            {
                "kind": "group",
                "op": "OR",
                "children": [
                    {"kind": "cond", "field": "direction", "operator": "is", "value": "OUT"},
                    {"kind": "cond", "field": "duration", "operator": "gt", "value": "120"},
                ],
            },
            {"kind": "cond", "field": "time", "operator": "between", "value": "22:00", "value2": "02:00"},
            {"kind": "cond", "field": "tower_place", "operator": "contains", "value": "Vaishali"},
        ],
    }
    res = c.get(f"/api/v5/cases/{demo_case}/records", params={"ast": json.dumps(ast), "limit": 20}, headers=io)
    assert res.status_code == 200
    body = res.json()
    assert body["total"] > 0
    for row in body["rows"]:
        v = row["values"]
        hh = int(str(v["start"])[11:13])
        assert hh >= 22 or hh < 2
        assert v["direction"] == "OUT" or int(v.get("duration") or 0) > 120

    # Schema rejection: raw SQL / unknown field / bad op / bad time must return 400
    for bad in (
        {"kind": "cond", "field": "target; DROP TABLE v5_files", "operator": "is", "value": "1"},
        {"kind": "cond", "field": "direction", "operator": "raw_sql", "value": "OUT"},
        {"kind": "cond", "field": "time", "operator": "between", "value": "99:99", "value2": "02:00"},
        {"kind": "group", "op": "XOR", "children": []},
    ):
        r = c.get(f"/api/v5/cases/{demo_case}/records", params={"ast": json.dumps(bad)}, headers=io)
        assert r.status_code == 400


def test_saved_filters_rbac_visibility_and_audit(demo_case: str) -> None:
    io = auth("RJ-CYB-2417")
    sv = auth("RJ-CYB-1102")
    au = auth("RJ-AUD-0207")

    # Save private and team filters
    priv = c.post(
        f"/api/v5/cases/{demo_case}/saved-filters",
        json={
            "name": "My Late Night Burst",
            "description": "Private check",
            "visibility": "private",
            "params": {"time_from": "22:00", "time_to": "02:00"},
            "ast": {"kind": "group", "op": "AND", "children": [{"kind": "cond", "field": "direction", "operator": "is", "value": "OUT"}]},
        },
        headers=io,
    )
    assert priv.status_code == 200
    pid = priv.json()["id"]

    team = c.post(
        f"/api/v5/cases/{demo_case}/saved-filters",
        json={
            "name": "Vaishali Calls",
            "visibility": "team",
            "params": {"tower": "Vaishali"},
            "ast": {},
        },
        headers=io,
    )
    assert team.status_code == 200
    tid = team.json()["id"]

    # IO sees both; SV sees only team; Global saved-filters lists accessible ones; AU blocked (403)
    assert {x["id"] for x in c.get(f"/api/v5/cases/{demo_case}/saved-filters", headers=io).json()} >= {pid, tid}
    sv_ids = {x["id"] for x in c.get(f"/api/v5/cases/{demo_case}/saved-filters", headers=sv).json()}
    assert tid in sv_ids and pid not in sv_ids
    assert any(x["id"] == pid for x in c.get("/api/v5/saved-filters", headers=io).json())
    assert c.get(f"/api/v5/cases/{demo_case}/saved-filters", headers=au).status_code == 403
    assert c.post(f"/api/v5/cases/{demo_case}/saved-filters", json={"name": "X"}, headers=au).status_code == 403

    # SV cannot delete IO private filter (403), IO can delete own filter (writes audit)
    assert c.delete(f"/api/v5/cases/{demo_case}/saved-filters/{pid}", headers=sv).status_code == 403
    assert c.delete(f"/api/v5/cases/{demo_case}/saved-filters/{pid}", headers=io).status_code == 200
    assert c.delete(f"/api/v5/cases/{demo_case}/saved-filters/{tid}", headers=sv).status_code == 200

    # Hash-chained audit log remains valid and records filter.saved / filter.deleted
    assert verify_chain() is True
    ev_types = {e["event"] for e in events("filter.")}
    assert {"filter.saved", "filter.deleted"} <= ev_types


def test_plain_words_filter_planner_previews_valid_ast(demo_case: str) -> None:
    io = auth("RJ-CYB-2417")
    res = c.post(
        f"/api/v5/cases/{demo_case}/filters/plan-text",
        json={"text": "S1 outgoing voice calls over 1 minutes between 22:00 and 04:00 near Vaishali Nagar"},
        headers=io,
    )
    assert res.status_code == 200
    planned = res.json()
    assert planned["matched"] >= 4
    ast = planned["ast"]
    fields = {ch.get("field") for ch in ast["children"] if ch.get("kind") == "cond"}
    assert {"direction", "service", "duration", "time", "tower_place"} <= fields

    # Running records with the previewed AST executes cleanly without error
    rec = c.get(f"/api/v5/cases/{demo_case}/records", params={"ast": json.dumps(ast), "limit": 5}, headers=io)
    assert rec.status_code == 200
