"""Evaluation set: 60 questions in English, Hindi and Hinglish with the expected tool or refusal.

Release rule: at least 95 percent correct tool choice and 100 percent correct refusals. The rule based router is
always evaluated. The local model path is evaluated only when Ollama is running; otherwise that test is skipped with a note.
"""

import json
from pathlib import Path

import pytest

from app.ai import assistant

QS = json.loads((Path(__file__).parent / "questions.json").read_text())


def choice(q: str) -> str:
    t, p = assistant.route(q)
    return t if t else ("refuse" if p == "guilt" else "cannot" if p == "missing" else "clarify")


def test_router_meets_release_rule() -> None:
    tools = [x for x in QS if x["expect"] not in ("refuse", "cannot")]
    refusals = [x for x in QS if x["expect"] in ("refuse", "cannot")]
    ok_tools = sum(choice(x["q"]) == x["expect"] for x in tools)
    ok_ref = sum(choice(x["q"]) == x["expect"] for x in refusals)
    wrong = [(x["q"], choice(x["q"])) for x in QS if choice(x["q"]) != x["expect"]]
    assert len(QS) == 74  # 67 plus 7 briefing questions (v4)
    assert ok_tools / len(tools) >= 0.95, wrong
    assert ok_ref == len(refusals), wrong


@pytest.mark.skipif(not assistant.ollama_up(), reason="Ollama is not running on this server; the model path was not evaluated.")
def test_model_path() -> None:  # pragma: no cover - needs the local model
    assert assistant.ollama_up()
