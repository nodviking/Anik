"""Automatic intake: known formats import, everything else waits; nothing is guessed."""

import os
import re
import shutil
import time
from pathlib import Path

from app import auditlog
from app.analytics import ps03
from app.automation import casestore as cs
from app.automation import intake, items, load_all, settings
from app.jobs import runner

load_all()
CASE = "CR-2026-0214"
AIRTEL = next(Path(p) for p in ps03.default_files() if p.endswith("9667204418_1.csv"))
JIO_IMEI = next(Path(p) for p in ps03.default_files() if "86617960298290" in p)


def drop(src: Path, name: str | None = None, text: str | None = None) -> Path:
    d = cs.intake_dir(CASE)
    dst = d / (name or src.name)
    if text is None:
        shutil.copyfile(src, dst)
    else:
        dst.write_text(text, encoding="utf-8")
    old = time.time() - 5
    os.utime(dst, (old, old))  # settled
    return dst


def run() -> None:
    intake.poll()
    runner.run_due()


def test_known_format_imports_on_its_own(fresh_state) -> None:
    drop(AIRTEL)
    run()
    f = cs.originals(CASE)
    assert len(f) == 1 and f[0]["status"] == cs.IMPORTED and f[0]["status_text"] == "Imported automatically"
    assert f[0]["operator"] == "Airtel" and f[0]["rows"] == len(ps03._rows(AIRTEL)) and f[0]["job_id"]
    v = cs.latest_version(CASE)
    assert v["version"] == 1 and len(v["files"]) == 1
    stored = Path(f[0]["path"])
    assert cs.sha256_file(stored) == cs.sha256_file(AIRTEL) and not os.access(stored, os.W_OK)  # write-once copy
    whats = [c["what"] for c in f[0]["custody"]]
    assert any("intake folder" in w for w in whats) and any("SHA-256 at intake" in w for w in whats) and any("SHA-256 again" in w for w in whats)
    assert not list(cs.intake_dir(CASE).glob("*.csv"))  # moved out of the intake folder
    assert any(e["event"] == "evidence.intake.imported" for e in auditlog.events("evidence."))


def test_unknown_format_waits_for_mapping(fresh_state) -> None:
    drop(AIRTEL, "mystery.csv", "Number,Other,When,Seconds\n9001472836,9772650381,01/09/2026 10:00:00,30\n")
    run()
    f = cs.originals(CASE)[0]
    assert f["status"] == cs.NEEDS_MAPPING and f["status_text"] == "Needs your mapping" and cs.latest_version(CASE) is None
    it = items.for_officer("RJ-CYB-2231")
    assert it and "waits for your mapping" in it[0]["title"] and it[0]["case_id"] == CASE
    assert not items.for_officer("RJ-CYB-2417")  # only the lead IO is told


def test_dates_that_contradict_the_format_wait(fresh_state) -> None:
    text = re.sub(r"'(\d{2})/(\d{2})/(\d{4})'", lambda m: f"'{m[2]}/{m[1]}/{m[3]}'", AIRTEL.read_text())  # month first
    drop(AIRTEL, "monthfirst.csv", text)
    run()
    f = cs.originals(CASE)[0]
    assert f["status"] == cs.AMBIGUOUS and cs.latest_version(CASE) is None
    r = intake.resolve(CASE, f["sha256"], f["seen_at"], "import_day_first", "RJ-CYB-2231")  # a person decides
    assert r["dataset_version"] == 1


def test_duplicate_hash_waits(fresh_state) -> None:
    drop(AIRTEL)
    run()
    drop(AIRTEL, "copy of airtel.csv")
    run()
    f = cs.originals(CASE)
    assert [x["status"] for x in f] == [cs.IMPORTED, cs.DUPLICATE]
    assert f[1]["status_text"] == f"Duplicate of {AIRTEL.name}" and cs.latest_version(CASE)["version"] == 1


def test_same_file_never_queued_twice(fresh_state) -> None:
    drop(AIRTEL)
    intake.poll()
    intake.poll()
    assert len(runner.list_jobs(types=["intake.file"])) == 1


def test_paused_case_leaves_the_file_in_place(fresh_state) -> None:
    settings.set_case(CASE, "paused", True, "RJ-CYB-2231")
    p = drop(AIRTEL)
    run()
    assert p.exists() and not cs.originals(CASE)


def test_unsettled_file_is_not_taken(fresh_state) -> None:
    d = cs.intake_dir(CASE) / AIRTEL.name
    shutil.copyfile(AIRTEL, d)  # just written
    intake.poll()
    assert not runner.list_jobs()


def test_new_version_queues_refresh_once(fresh_state) -> None:
    drop(AIRTEL)
    run()
    drop(JIO_IMEI)
    run()
    assert cs.latest_version(CASE)["version"] == 2 and len(cs.latest_version(CASE)["files"]) == 2


def test_training_seed_matches_the_shipped_folder(fresh_state) -> None:
    v = intake.seed_training(CASE)
    assert len(v["files"]) == len(ps03.default_files())
    with cs.using_version(CASE, v["version"]):
        assert ps03.load().height == ps03._load(ps03.default_files()).height
    assert intake.seed_training(CASE) is None  # only once
