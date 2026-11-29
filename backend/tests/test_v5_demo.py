"""One product: only v5 pages and cases exist. The demo case is seeded through the real importer and every planted
fact of seed/demo_facts.json is found."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from .helpers import auth


def test_one_product_only_v5_pages_and_cases(fresh_state: Path) -> None:
    from app import main
    from app.auth import routes
    c = TestClient(main.app)
    me = c.get("/api/me", headers=auth("RJ-CYB-2231")).json()
    assert "legacy" not in me and "H1" not in me["routes"] and "J1" not in me["routes"] and "C3" in me["routes"]
    assert not {"H1", "J1", "K1", "M1", "O2", "T1"} & set(routes.ROUTES)
    assert c.get("/api/cases/CR-2026-0300/files", headers=auth("RJ-CYB-2231")).status_code == 404  # the old endpoints are gone


def test_demo_case_seeds_through_v5_and_every_planted_fact_is_found(fresh_state: Path) -> None:
    import sys

    from app.ingest import demo, store
    story = demo.seed(scale=0.15)
    assert story
    fs = store.files(demo.CASE)
    layouts = {(f["layout"], f["operator"]) for f in fs}
    assert len(layouts) == 12 and all(f["status"] == "imported" for f in fs)  # every layout of the index
    assert all((f.get("provenance") or {}).get("sender") for f in fs)  # custody details on every file
    labels = {s["value"]: s["label"] for s in store.subjects(demo.CASE)}
    assert labels["7001900009"] == "Complainant" and labels["7001100001"].startswith("Suspect 1")
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "seed"))
    from check_facts import check
    res = check(demo.CASE)
    assert all(r["analysis"] for r in res), [(r["fact"], r["evidence"]) for r in res if not r["analysis"]]
    assert demo.seed() is None  # once only


def test_explain_every_view_with_cited_facts_in_both_languages(demo_case: str) -> None:
    from app.main import app
    c = TestClient(app)
    h = auth("RJ-CYB-2231")
    for view in ("contacts", "common", "network", "night", "devices", "ipdr", "colocation", "patterns", "summary"):
        r = c.post(f"/api/v5/cases/{demo_case}/explain/{view}", json={}, headers=h).json()
        assert r["how"] and r["answer"] and all(f["cite"] for f in r["facts"]), view
    r = c.post(f"/api/v5/cases/{demo_case}/explain/locations?lang=hi", json={"subject": "7001100001"}, headers=h).json()
    assert r["facts"] and "सेल" in r["how"]
    assert c.post(f"/api/v5/cases/{demo_case}/explain/nothing", json={}, headers=h).status_code == 404
    assert c.post(f"/api/v5/cases/{demo_case}/explain/common", json={}, headers=auth("RJ-AUD-0207")).status_code == 403


def test_case_summary_labels_what_no_officer_checked(demo_case: str) -> None:
    from app.ingest import outcome
    from app.main import app
    c, h = TestClient(app), auth("RJ-CYB-2231")
    a = c.post(f"/api/v5/cases/{demo_case}/ask", json={"question": "Which number do all the suspects call?"}, headers=h).json()
    ob = outcome.create(demo_case, a["answer"], a["facts"], "test", "RJ-CYB-2231")
    s = c.get(f"/api/v5/cases/{demo_case}/summary", headers=h).json()
    assert "records in 22 files" in s["data"] and not s["verified"]["items"]
    assert ob["id"] in [x["id"] for x in s["unverified"]["items"]] and s["unverified"]["heading"] == "Not yet checked by an officer"
    assert {x["analysis"] for x in s["leads"]["items"]} >= {"common", "devices"} and "not yet checked" in s["leads"]["heading"]
    assert all(f["cite"] for x in s["leads"]["items"] for f in x["facts"])
    outcome.decide(ob["id"], "RJ-CYB-2231", True, len(ob["facts"]), "rows opened")
    s = c.get(f"/api/v5/cases/{demo_case}/summary?lang=hi", headers=h).json()
    assert s["verified"]["items"][0]["checked"].startswith("Insp. Rajveer Shekhawat द्वारा") and s["title"] == "केस सारांश"
