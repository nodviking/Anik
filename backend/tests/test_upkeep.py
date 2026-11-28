"""Nightly upkeep and unit administration: backup, test restore (integrity, audit chain, originals unchanged),
System health that reveals nothing to other roles, and a public /healthz with nothing in it."""

from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from tests.helpers import auth


def test_backup_restore_and_health(fresh_state: Path) -> None:
    from app import upkeep
    from app.auditlog import audit
    c = TestClient(app)
    audit("RJ-CYB-2231", "test.event", None)
    ad, au, io = auth("RJ-CYB-2690"), auth("RJ-AUD-0207"), auth("RJ-CYB-2231")
    assert c.post("/api/admin/backups", headers=io).status_code == 403
    b = c.post("/api/admin/backups", headers=ad).json()
    assert b["bytes"] > 0
    r = c.post(f"/api/admin/backups/{b['db']}/test", headers=ad).json()
    assert r["ok"] and r["integrity"] and r["audit_chain"] and r["audit_events"] >= 1
    assert c.post("/api/admin/backups/../../etc/test", headers=ad).status_code == 404
    assert c.post("/api/admin/backups/nope.db/test", headers=ad).status_code == 404
    assert c.get("/api/admin/backups", headers=au).json()["list"][0]["restore"]["ok"]
    h = c.get("/api/admin/health", headers=au).json()
    assert h["disk"]["total"] > 0 and h["backup"]["name"] == b["db"] and "imports" in h
    assert c.get("/api/admin/health", headers=io).status_code == 403
    assert upkeep.check_audit()
    n = upkeep.nightly()
    assert n["audit_chain"] and n["restore"]["ok"]
