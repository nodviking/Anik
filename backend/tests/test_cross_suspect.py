"""Cross-suspect forensic modules (F20-F23): relay, silence, overlap, territory, RBAC, Ask, Explain, and audit chain."""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from app.ingest import assist
from app.main import AUDIT, app, verify_chain
from tests.helpers import auth

c = TestClient(app)


def test_cross_suspect_analyses_on_demo_case(demo_case: str) -> None:
    h = auth("RJ-CYB-2231")

    # F20: Sequential relay
    r = c.post(f"/api/v5/cases/{demo_case}/analyse/relay", json={"relay_gap_min": 5}, headers=h)
    assert r.status_code == 200, r.text
    d = r.json()
    assert d["rows"] >= 4 and d["relay_gap_min"] == 5
    hit = next((x for x in d["chains"] if (x["origin"], x["bridge"], x["target"]) == ("7001100001", "7001300003", "7001200002")), None)
    assert hit and hit["chain_count"] >= 4 and hit["tower_shift_count"] >= 2 and hit["median_lag_sec"] <= 60
    assert hit["cite_e1"] and hit["cite_e2"]
    assert all(f["operator"] for f in d["files_used"])
    assert not any("21007" in f["name"] and f.get("kind") == "tower" for f in d["files_used"])

    # F21: Collective silence (daytime 10-08-2026 outscores overnight sleep)
    r = c.post(
        f"/api/v5/cases/{demo_case}/analyse/silence",
        json={"min_silence_min": 120, "subjects": ["7001100001", "7001200002", "7001300003", "7001400004"], "handover_at": "2026-08-12 21:40:00"},
        headers=h,
    )
    assert r.status_code == 200, r.text
    ds = r.json()
    assert ds["rows"] >= 1 and ds["handover_frac"] is not None
    w_aug10 = next((w for w in ds["windows"] if w["start"].startswith("2026-08-10") and w["subject_count"] == 4), None)
    assert w_aug10 and w_aug10["duration_min"] >= 240 and w_aug10["anomaly_score"] > 0
    assert all(b["last_before_cite"] and b["first_after_cite"] for b in w_aug10["boundaries"])
    # Verify daytime window scores higher per hour than overnight sleep window (00:00-06:00)
    sleep_w = next((w for w in ds["windows"] if " 00:" in w["start"] or " 01:" in w["start"]), None)
    if sleep_w:
        assert (w_aug10["anomaly_score"] / w_aug10["duration_min"]) > (sleep_w["anomaly_score"] / sleep_w["duration_min"])

    # F22: Circle overlap UpSet + sync bursts
    r = c.post(f"/api/v5/cases/{demo_case}/analyse/overlap", json={"sync_window_min": 15}, headers=h)
    assert r.status_code == 200, r.text
    do = r.json()
    assert len(do["combinations"]) >= 2 and do["total_sync_bursts"] >= 3
    hub = next((x for x in do["numbers"] if x["number"] == "7001800008"), None)
    courier = next((x for x in do["numbers"] if x["number"] == "7001700077"), None)
    assert hub and hub["subjects"] == 6 and hub["cite"]
    assert courier and courier["subjects"] >= 3 and courier["sync_bursts"] >= 3 and courier["burst_samples"]

    # F23: Asset & territory matrix
    r = c.post(f"/api/v5/cases/{demo_case}/analyse/territory", json={"top_k": 3}, headers=h)
    assert r.status_code == 200, r.text
    dt = r.json()
    assert dt["tower_count"] >= 1 and dt["asset_count"] >= 2
    assert any(m["kind"] == "imei" and m["key"] == "35700000000888" for m in dt["matrix"])
    assert any(m["kind"] == "ip_prefix" and m["key"] == "49.36.21.0/24" for m in dt["matrix"])
    assert any(m["kind"] == "tower" and m["subject_count"] >= 2 for m in dt["matrix"])


@pytest.mark.parametrize("tool", ["relay", "silence", "overlap", "territory"])
def test_cross_suspect_rbac_and_audit_chain(demo_case: str, tool: str) -> None:
    for oid in ("RJ-CYB-2231", "RJ-CYB-3058", "RJ-CYB-1102", "RJ-LGL-0412"):  # IO, AN, SV, RV
        r = c.post(f"/api/v5/cases/{demo_case}/analyse/{tool}", json={"threshold_changed": True}, headers=auth(oid))
        assert r.status_code == 200, (tool, oid, r.status_code)
    for oid in ("RJ-AUD-0207", "RJ-CYB-2690"):  # AU, AD blocked
        r = c.post(f"/api/v5/cases/{demo_case}/analyse/{tool}", json={}, headers=auth(oid))
        assert r.status_code == 403, (tool, oid, r.status_code)

    events = [json.loads(e["body"])["event"] for e in AUDIT[-4:]]
    assert "analysis.view" in events and "analysis.threshold.changed" in events
    assert verify_chain()


def test_cross_suspect_routes_explain_and_ask(demo_case: str) -> None:
    me_io = c.get("/api/me", headers=auth("RJ-CYB-2231")).json()
    me_au = c.get("/api/me", headers=auth("RJ-AUD-0207")).json()
    assert {"F22", "F23", "F24", "F25"} <= set(me_io["routes"])
    assert not ({"F22", "F23", "F24", "F25"} & set(me_au["routes"]))

    h = auth("RJ-CYB-2231")
    for view in ("relay", "silence", "overlap", "territory"):
        ex_en = c.post(f"/api/v5/cases/{demo_case}/explain/{view}", json={}, headers=h).json()
        ex_hi = c.post(f"/api/v5/cases/{demo_case}/explain/{view}?lang=hi", json={}, headers=h).json()
        assert ex_en["how"] and ex_en["facts"] and all(f["cite"] for f in ex_en["facts"])
        assert ex_hi["how"] and ex_hi["facts"]

    for q, want in (
        ("Show sequential relay chains within 5 minutes", "relay"),
        ("Show collective silence radio-dark windows across suspects", "silence"),
        ("Show circle overlap and synchronized bursts across subjects", "overlap"),
        ("Show shared territory towers, IMEIs and IP prefixes across suspects", "territory"),
    ):
        ans = assist.ask(demo_case, q, {}, use_model=False)
        assert ans["intent"] == want and ans["facts"], (q, ans)
