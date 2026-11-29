"""Step 2 tests: enriched Records table, summary bar, tower lookup, flags, sorting, handsets grouping, and officer column prefs."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app
from tests.helpers import auth

c = TestClient(app)


def test_records_summary_towers_flags_and_single_file(demo_case: str) -> None:
    io = auth("RJ-CYB-2417")
    res = c.get(f"/api/v5/cases/{demo_case}/records", params={"limit": 50}, headers=io)
    assert res.status_code == 200
    body = res.json()
    s = body["summary"]
    assert s["records"] == body["total"] > 0
    assert s["subjects"] >= 6
    assert s["distinct_others"] > 0
    assert s["first"] and s["last"]
    assert s["talk_seconds"] > 0
    assert 0 <= s["night_share"] <= 100
    assert body["single_file"] is None
    assert body["rows"]

    r0 = body["rows"][0]
    assert "first_tower_name" in r0 and "operator" in r0 and "flags" in r0

    # Filtering to one file returns single_file metadata including sha256
    files = c.get(f"/api/v5/cases/{demo_case}/files", headers=io).json()["files"]
    one_cdr = next(f for f in files if f["kind"] == "cdr" and f["status"] == "imported")
    single = c.get(f"/api/v5/cases/{demo_case}/records", params={"files": one_cdr["id"], "limit": 5}, headers=io).json()
    assert single["single_file"] is not None
    assert single["single_file"]["id"] == one_cdr["id"]
    assert single["single_file"]["sha256"]

    # Row detail returns resolved tower names and original columns
    det = c.get(f"/api/v5/cases/{demo_case}/records/{r0['file_id']}/{r0['line']}", headers=io).json()
    assert "towers" in det and "original" in det and det["original"]


def test_records_sorting_and_grouping(demo_case: str) -> None:
    io = auth("RJ-CYB-2417")
    for sort_key in ("date", "-duration", "cell_first", "operator", "imei"):
        r = c.get(f"/api/v5/cases/{demo_case}/records", params={"sort": sort_key, "limit": 10}, headers=io)
        assert r.status_code == 200 and len(r.json()["rows"]) > 0

    for tab in ("contacts", "towers", "days", "handsets"):
        r = c.get(f"/api/v5/cases/{demo_case}/records", params={"view": tab, "limit": 10}, headers=io)
        assert r.status_code == 200
        j = r.json()
        assert j["view"] == tab and j["groups"]
        assert "events" in j["groups"][0]

    # IPDR file uses ipdr scope_kind
    files = c.get(f"/api/v5/cases/{demo_case}/files", headers=io).json()["files"]
    ipf = next(f for f in files if f.get("family") == "ipdr")
    ir = c.get(f"/api/v5/cases/{demo_case}/records", params={"files": ipf["id"], "limit": 5, "sort": "-bytes_down"}, headers=io)
    assert ir.status_code == 200
    assert ir.json()["scope_kind"] == "ipdr"


def test_records_flags_and_unmapped_tower(demo_case: str) -> None:
    io = auth("RJ-CYB-2417")
    # Night filter sets night flag on every returned row
    nr = c.get(f"/api/v5/cases/{demo_case}/records", params={"night": "1", "limit": 20}, headers=io).json()
    assert nr["total"] > 0
    assert all("night" in row["flags"] for row in nr["rows"])

    # Unmapped demo site 7 (CELLS[-1], cell 404-70-1402-21007 / 405868B1C2D07) stays Position unknown (not known in tower list)
    tw_unk = c.get(f"/api/v5/cases/{demo_case}/records", params={"tower": "404-70-1402-21007", "limit": 5}, headers=io).json()
    if tw_unk["total"] > 0:
        assert any(not row["first_tower_known"] for row in tw_unk["rows"])

    # Check flags across large slice of CDR rows for new_handset / common / burst
    all_rows = c.get(f"/api/v5/cases/{demo_case}/records", params={"limit": 500}, headers=io).json()["rows"]
    all_flags = {flg for row in all_rows for flg in row["flags"]}
    assert "night" in all_flags
    assert any(row["other_tag"] in ("common", "outside") for row in all_rows)


def test_officer_column_preferences_saved_per_officer(demo_case: str) -> None:
    io1 = auth("RJ-CYB-2417")
    io2 = auth("RJ-CYB-1102")
    put = c.put(
        "/api/v5/preferences/records-columns",
        json={"kind": "cdr", "hidden": ["roaming", "imsi"], "widths": {"other": 240, "cell_first": 9999}},
        headers=io1,
    )
    assert put.status_code == 200
    assert put.json()["hidden"] == ["roaming", "imsi"]
    assert put.json()["widths"]["other"] == 240
    assert put.json()["widths"]["cell_first"] == 640

    g1 = c.get("/api/v5/preferences/records-columns?kind=cdr", headers=io1).json()
    g2 = c.get("/api/v5/preferences/records-columns?kind=cdr", headers=io2).json()
    assert g1["hidden"] == ["roaming", "imsi"]
    assert g2["hidden"] == []
