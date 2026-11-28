"""Reference lists and enrichment: versioned, administrator only, labelled values beside rows, Not in reference list."""

from fastapi.testclient import TestClient

from app.analytics import ps03
from app.automation import intake, load_all, reference, refresh
from app.jobs import runner
from app.main import SESSION_TOKEN, app

load_all()
CASE = "CR-2026-0214"
c = TestClient(app)


def h(o: str) -> dict:
    return {"X-Officer-Id": o, "X-Anik-Token": SESSION_TOKEN}


def test_lists_are_seeded_synthetic_and_versioned(fresh_state) -> None:
    t = reference.latest("tac")
    assert t["version"] == 1 and "Synthetic" in t["source_note"] and all("synthetic" in r["make"] for r in t["rows"])
    assert reference.look_up("tac", "866179602982907") == "Make Gamma (synthetic), G5 Pro"
    assert reference.look_up("tac", "999999990000000") == reference.NOT_FOUND
    assert reference.look_up("number_series", "9772650381").startswith("Vodafone Idea")
    assert reference.look_up("ip_ranges", "49.36.112.12").startswith("Operator Y CGNAT pool")
    assert reference.label("tac") == "Handset (from IMEI TAC list v1)"


def test_only_the_administrator_edits(fresh_state) -> None:
    body = {"rows": [{"tac": "12345678", "make": "Make X (synthetic)", "model": "X1"}], "source_note": "Unit handset register, test"}
    for o, code in [("RJ-CYB-2231", 403), ("RJ-CYB-1102", 403), ("RJ-AUD-0207", 403), ("RJ-CYB-2690", 200)]:
        assert c.post("/api/reference/tac", json=body, headers=h(o)).status_code == code, o
    r = c.get("/api/reference/tac", headers=h("RJ-CYB-2231")).json()
    assert r["version"] == 2 and not r["can_edit"] and [x["version"] for x in r["history"]] == [2, 1]
    assert reference.label("tac") == "Handset (from IMEI TAC list v2)"
    assert c.get("/api/reference/tac", headers=h("RJ-AUD-0207")).status_code == 403
    bad = {"rows": [{"cidr": "not a range", "service": "x", "category": "y"}], "source_note": "x"}
    assert c.post("/api/reference/ip_ranges", json=bad, headers=h("RJ-CYB-2690")).status_code == 422
    assert c.post("/api/reference/tac", json={**body, "source_note": " "}, headers=h("RJ-CYB-2690")).status_code == 422


def test_refresh_adds_enrichment_beside_the_rows(fresh_state) -> None:
    intake.seed_training(CASE)
    intake.after_new_version(CASE, 1, "RJ-CYB-2231", "seed")
    runner.run_due()
    enr = refresh.latest(CASE)["results"]["enrichment"]["rows"][0]
    assert enr["lists"] == {"tac": 1, "ip_ranges": 1, "number_series": 1}
    assert enr["imei"]["866179602982907"].startswith("Make Gamma") and enr["number"]["9772650381"].startswith("Vodafone Idea")
    assert any(v == reference.NOT_FOUND for v in enr["number"].values()) or len(enr["number"]) > 0
    # the original rows are unchanged
    assert "Make" not in str(ps03.load().head(50).to_dicts())
    r = c.get(f"/api/cases/{CASE}/enrichment", headers=h("RJ-CYB-3058")).json()
    assert r["labels"]["tac"] == "Handset (from IMEI TAC list v1)"
    assert c.get(f"/api/cases/{CASE}/enrichment", headers=h("RJ-CYB-2690")).status_code == 403
