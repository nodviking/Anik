"""After a person verifies a finding: the originals are rechecked; a mismatch alerts supervisors; nothing is signed."""

import os
import stat
from pathlib import Path

from fastapi.testclient import TestClient

from app.automation import casestore as cs
from app.automation import intake, items, load_all
from app.jobs import runner
from app.main import SESSION_TOKEN, app

load_all()
CASE = "CR-2026-0214"
c = TestClient(app)


def h(o: str) -> dict:
    return {"X-Officer-Id": o, "X-Anik-Token": SESSION_TOKEN}


def test_recheck_after_verification(fresh_state) -> None:
    intake.seed_training(CASE)
    f = cs.originals(CASE)[0]
    body = {"finding_id": "F-02", "files": [{"name": f["name"], "sha256": f["sha256"]}, {"name": "photo.jpg", "sha256": "x"}], "reports": ["R-01"]}
    assert c.post(f"/api/cases/{CASE}/automation/finding-verified", json=body, headers=h("RJ-CYB-3058")).status_code == 403  # analysts do not verify
    j = c.post(f"/api/cases/{CASE}/automation/finding-verified", json=body, headers=h("RJ-CYB-2417")).json()
    runner.run_due()
    out = c.get(f"/api/jobs/{j['id']}", headers=h("RJ-CYB-2417")).json()["output"]
    assert out["all_ok"] and out["checks"][0]["ok"] and out["checks"][1]["ok"] is None and out["reports"] == ["R-01"]
    assert not items.for_officer("RJ-CYB-1102", kind="hash.mismatch")


def test_mismatch_alerts_supervisors_and_lead(fresh_state) -> None:
    intake.seed_training(CASE)
    f = cs.originals(CASE)[0]
    p = Path(f["path"])
    os.chmod(p, stat.S_IWUSR | stat.S_IRUSR)
    p.write_bytes(p.read_bytes() + b"tampered")
    body = {"finding_id": "F-02", "files": [{"name": f["name"], "sha256": f["sha256"]}], "reports": []}
    j = c.post(f"/api/cases/{CASE}/automation/finding-verified", json=body, headers=h("RJ-CYB-2417")).json()
    runner.run_due()
    assert not runner.get(j["id"])["status"] == "failed"
    for o in ("RJ-CYB-1102", "RJ-CYB-1187", "RJ-CYB-2231"):
        assert items.for_officer(o, kind="hash.mismatch"), o
