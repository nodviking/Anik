"""The demo starts on the v5 path: without ANIK_LEGACY_DEMO the old cases and pages are not offered, and the
synthetic demo case is seeded through the v5 importer."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from .helpers import auth


def test_legacy_off_hides_old_case_and_pages(fresh_state: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from app import legacy, main
    from app.auth import routes
    from app.auth.permissions import allowed
    from app.main import DEV_OFFICERS, Officer
    monkeypatch.delenv("ANIK_LEGACY_DEMO", raising=False)
    c = TestClient(main.app)
    h = auth("RJ-CYB-2231")
    ids = {x["id"] for x in c.get("/api/cases", headers=h).json()}
    assert "CR-2026-0214" not in ids
    me = c.get("/api/me", headers=h).json()
    assert me["legacy"] is False and set(me["routes"]) <= legacy.V5_ROUTES and "F5" not in me["routes"] and "H1" not in me["routes"]
    o = Officer("RJ-CYB-2231", DEV_OFFICERS["RJ-CYB-2231"][0], set(DEV_OFFICERS["RJ-CYB-2231"][1]))
    assert not allowed(o, "records.read", "CR-2026-0214")
    assert c.get("/api/cases/CR-2026-0214/records?limit=1", headers=h).status_code == 403
    monkeypatch.setenv("ANIK_LEGACY_DEMO", "1")
    assert "F5" in routes.allowed(("IO",)) and allowed(o, "records.read", "CR-2026-0214")


def test_demo_case_seeds_through_v5(fresh_state: Path) -> None:
    from app.ingest import demo, store
    story = demo.seed()
    assert story and story["rows"] > 200_000
    fs = store.files(demo.CASE)
    assert len(fs) == 31 and all(f["status"] == "imported" for f in fs)
    assert sum(f["quality"]["rows"] for f in fs) > 240_000
    labels = {s["value"]: s["label"] for s in store.subjects(demo.CASE)}
    assert labels["7000100001"] == "Caller who threatened the victims"
    assert demo.seed() is None  # once only
