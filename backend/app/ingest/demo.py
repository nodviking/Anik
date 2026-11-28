"""The demo case on the v5 path: CR-2026-0301, synthetic, seeded once through the v5 importer when the unit server
starts. It holds one file of every layout (data/synthetic_v5) and the case's story at a believable size (about
280,000 rows from _generators/ps03/synth_story.py, generated on this machine). No real record is used.

ANIK_DEMO_SEED=0 turns it off. The case is the first an officer sees: its members are the unit's demo officers.
"""

from __future__ import annotations

import hashlib
import importlib.util
import json
import logging
import shutil
import sys
import threading
from pathlib import Path
from typing import Any

from .. import state
from . import store

CASE = "CR-2026-0301"
TITLE = "Sextortion calls and money mules, Jaipur"
ROOT = Path(__file__).resolve().parents[3]
LAYOUTS = ROOT / "data" / "synthetic_v5"
MEMBERS = [["RJ-CYB-2231", "Lead IO"], ["RJ-CYB-2417", "Co-investigator"], ["RJ-CYB-3058", "Analyst"], ["RJ-LGL-0412", "Reviewer"], ["RJ-AUD-0207", "Auditor"]]
_lock = threading.Lock()
log = logging.getLogger("anik.demo")


def _story(out: Path) -> dict[str, Any]:
    gen = ROOT / "_generators" / "ps03" / "synth_story.py"
    spec = importlib.util.spec_from_file_location("synth_story", gen)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    sys.path.insert(0, str(gen.parent))
    try:
        spec.loader.exec_module(mod)
        argv, sys.argv = sys.argv, ["synth_story", str(out)]
        try:
            mod.main()
        finally:
            sys.argv = argv
    finally:
        sys.path.remove(str(gen.parent))
    data: dict[str, Any] = json.loads((out / "story.json").read_text())
    return data


def seed() -> dict[str, Any] | None:
    """Creates and imports the demo case once. Returns None when it already exists."""
    with _lock:
        if any(c["id"] == CASE for c in store.cases()):
            return None
        if not LAYOUTS.exists():
            log.warning("demo seed skipped: %s is missing", LAYOUTS)
            return None
        src = state.state_dir() / "demo-src"
        shutil.rmtree(src, ignore_errors=True)
        story = _story(src)
        store.create_case(CASE, TITLE, MEMBERS[0][0], {"members": MEMBERS, "fir": "301/2026", "ps": "Cyber PS Jaipur", "crime_head": "Extortion", "severity": "S2",
                                                        "description": "Synthetic training case. Threatening calls from February 2026; money handed over near Vaishali Nagar, Ajmer on 20-07-2026 between 15:00 and 17:00."})
        for s in story["subjects"]:
            store.add_subject(CASE, s["value"], s["label"], "Training seed")
        for p in sorted(LAYOUTS.glob("*.csv")):
            store.new_file(CASE, p.name, p, hashlib.sha256(p.read_bytes()).hexdigest(), "Training seed", wait=True)
        for f in story["files"]:
            p = src / f["file"]
            if (store.root(CASE) / "originals").exists() and any(x["name"] == p.name for x in store.files(CASE)):
                p = p.with_name("story_" + p.name)
                (src / f["file"]).rename(p)
            store.new_file(CASE, p.name, p, hashlib.sha256(p.read_bytes()).hexdigest(), "Training seed", move=True, wait=True)
        shutil.rmtree(src, ignore_errors=True)
        log.info("demo case %s seeded: %s rows", CASE, story["rows"])
        return story
