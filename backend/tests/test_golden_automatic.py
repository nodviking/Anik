"""Golden path, automatic: every PS03 operator file is dropped into the intake folder of a fresh CR-2026-0214 and
only the job runner runs. The automatic path must reproduce the facts of the independent oracle
(tools/ps03_oracle.py, the same oracle as test_ps03_facts.py), with no manual step."""

import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

import pytest

from app import auditlog
from app.ai import assistant, provider
from app.analytics import ps03, ps03_tools
from app.automation import briefing, drafts, items, load_all, refresh
from app.automation import casestore as cs
from app.jobs import runner, worker

load_all()
ROOT = Path(__file__).resolve().parents[2]
CASE = "CR-2026-0214"
BY = {v: k for k, v in ps03.SUBJECTS.items()}


@pytest.fixture(scope="module")
def oracle() -> dict:
    out = subprocess.run([sys.executable, str(ROOT / "tools" / "ps03_oracle.py"), str(ROOT / "data" / "ps03")], capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def test_drop_every_file_and_let_automation_do_the_rest(fresh_state, oracle, monkeypatch) -> None:
    monkeypatch.setattr(assistant, "model_status", lambda max_age_s=5.0: {"mode": "fallback"})  # no model needed for the facts
    monkeypatch.setattr(provider, "load", lambda: {"provider": "ollama", "groq_key": ""})
    files = [Path(p) for p in ps03.default_files()]
    d = cs.intake_dir(CASE)
    for p in files:  # the officer copies the operator exports into the folder
        shutil.copyfile(p, d / p.name)
        old = time.time() - 5
        os.utime(d / p.name, (old, old))

    last: dict[str, float] = {}
    for _ in range(40):  # the worker's own loop, driven synchronously: intake polling, scheduler, due jobs
        worker.tick(time.time(), last)
        last.pop("intake.poll", None)
        if not runner.list_jobs(status="queued") and not runner.list_jobs(status="running") and not list(d.glob("*.csv")):
            break

    # every file imported automatically, one dataset version per file, nothing guessed or held
    orig = cs.originals(CASE)
    assert len(orig) == len(files) and all(o["status"] == cs.IMPORTED and o["job_id"] for o in orig)
    v = cs.latest_version(CASE)
    assert v["version"] == len(files) and len(v["files"]) == len(files)
    assert not [j for j in runner.list_jobs(limit=500) if j["status"] == "failed"]

    # the facts, on the automatic dataset version
    with cs.using_version(CASE, v["version"]):
        df = ps03.load()
        for name, c in oracle["row_counts"].items():
            assert df.filter(df["file"] == name).height == c["manifest"], name
        assert ps03.hub_counts(oracle["hub"]) == oracle["hub_voice_records"]
        assert ps03.direct_pairs() == oracle["direct_pairs"]
        at3 = sorted(BY.get(n, n) for n, k in ps03.dump_sites_per_number().items() if k == 3)
        assert at3 == sorted(oracle["dump_numbers_at_all_three_sites"])
        changes = {(BY.get(ps03.SUBJECTS[c["subject"]], c["subject"]), c["from"], c["to"]) for c in ps03_tools.device_changes() if c["kind"] == "handset change"}
        assert {(h["who"], h["from"], h["to"]) for h in oracle["handset_changes"]} <= changes

    # the refresh of the last version holds the same facts, cited, and the follow-up work happened
    snap = refresh.latest(CASE)
    assert snap["version"] == v["version"] and not snap["rejected"]
    r = snap["results"]
    assert {x["pair"]: x["records"] for x in r["direct_pairs"]["rows"]} == oracle["direct_pairs"]
    hub = next(x for x in r["common_contacts"]["rows"] if x["number"] == oracle["hub"])
    assert hub["subjects"] == 6 and hub["records"] == sum(oracle["hub_voice_records"].values())
    assert any(x["number"] == "8107354926" and x["subject"] == "S1" and x["sites"] == 3 for x in r["co_travel"]["rows"])
    assert any(x["kind"] == "new SIM in a subject handset" and x["to"] == "7023849156" for x in r["device_changes"]["rows"])
    b = briefing.latest(CASE)
    assert b and b["dataset_version"] == v["version"] and not b["validator"]
    assert any(x["id_value"] == "8107354926" for x in drafts.drafts(CASE))
    assert items.for_officer("RJ-CYB-2231", kind="refresh.changed") and items.for_officer("RJ-CYB-2231", kind="briefing")
    assert auditlog.verify_chain()


def _drain(d: Path) -> None:
    last: dict[str, float] = {}
    for _ in range(40):
        worker.tick(time.time(), last)
        last.pop("intake.poll", None)
        if not runner.list_jobs(status="queued") and not runner.list_jobs(status="running") and not list(d.glob("*.csv")):
            break


def test_add_evidence_runs_the_same_automation_as_the_intake_folder(fresh_state, monkeypatch) -> None:
    """Security item 5 (demo gap): a file added through Evidence, Add evidence, gets the same treatment as one dropped
    into the intake folder: write-once original, new dataset version, refresh with What changed, briefing."""
    import hashlib

    from fastapi.testclient import TestClient

    from app.main import app
    from tests.helpers import auth

    monkeypatch.setattr(assistant, "model_status", lambda max_age_s=5.0: {"mode": "fallback"})
    monkeypatch.setattr(provider, "load", lambda: {"provider": "ollama", "groq_key": ""})
    imei = "LEA20261003094512870114_VVM_86617960298290_2119.csv"
    files = [Path(p) for p in ps03.default_files()]
    d = cs.intake_dir(CASE)
    for p in files:
        if p.name != imei:
            shutil.copyfile(p, d / p.name)
            old = time.time() - 5
            os.utime(d / p.name, (old, old))
    _drain(d)
    before = cs.latest_version(CASE)["version"]
    assert not any(x["kind"] == "new SIM in a subject handset" and x["to"] == "7023849156" for x in refresh.latest(CASE)["results"]["device_changes"]["rows"])

    body = next(p for p in files if p.name == imei).read_bytes()
    c = TestClient(app, base_url="https://testserver")
    url = f"/api/cases/{CASE}/evidence?name={imei}&sha256="
    assert c.post(url + hashlib.sha256(body).hexdigest(), content=body, headers={**auth("RJ-AUD-0207"), "content-type": "application/octet-stream"}).status_code == 403
    assert c.post(url + "0" * 64, content=body, headers={**auth("RJ-CYB-2231"), "content-type": "application/octet-stream"}).status_code == 400
    r = c.post(url + hashlib.sha256(body).hexdigest(), content=body, headers={**auth("RJ-CYB-2231"), "content-type": "application/octet-stream"})
    assert r.status_code == 202 and r.json()["job_id"]
    _drain(d)

    # the same pipeline: imported, a new dataset version, its refresh with the new SIM in What changed, a briefing
    o = next(x for x in cs.originals(CASE) if x["name"] == imei)
    assert o["status"] == cs.IMPORTED and "Add evidence" in o["placed_by"]
    v = cs.latest_version(CASE)["version"]
    assert v == before + 1
    snap = refresh.latest(CASE)
    assert snap["version"] == v and any(x["kind"] == "new SIM in a subject handset" and x["to"] == "7023849156" for x in snap["results"]["device_changes"]["rows"])
    assert any("7023849156" in ln["text"] for ln in snap["lines"])
    b = briefing.latest(CASE)
    assert b and b["dataset_version"] == v
    assert items.for_officer("RJ-CYB-2231", kind="refresh.changed")
    # the same file again is a duplicate, held, not a second version
    r2 = c.post(url + hashlib.sha256(body).hexdigest(), content=body, headers={**auth("RJ-CYB-2231"), "content-type": "application/octet-stream"})
    _drain(d)
    assert r2.status_code == 202 and cs.latest_version(CASE)["version"] == v
    assert auditlog.verify_chain()
