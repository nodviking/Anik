"""Item 3.7 in the test suite: the 40 questions of ask_eval.json with the rules alone (no model) on the demo case.
At least 60 percent right, and every unanswerable question refused. scripts/ask_eval.py runs the model too."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_ask_eval_without_the_model(demo_case: str) -> None:
    sys.path.insert(0, str(ROOT / "scripts"))
    from ask_eval import EVAL, right

    from app.ingest import assist
    ok, refused, un = 0, 0, 0
    for it in EVAL["questions"]:
        r = assist.ask(demo_case, it["q"], {}, use_model=False)
        good = right(it, r)
        ok += good
        if it.get("unanswerable"):
            un += 1
            refused += good
    assert len(EVAL["questions"]) == 40 and un == 8
    assert refused == un, "an unanswerable question got an answer"
    assert ok / 40 >= 0.6, f"{ok} of 40"
    assert json.loads((ROOT / "backend" / "tests" / "ask_eval.json").read_text())["case"] == demo_case
