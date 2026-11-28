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
