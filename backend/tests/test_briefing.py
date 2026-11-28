"""Automatic briefing: fixed structure, figures from tool output only, template when no model, Hindi path,
IO recipients only, and the same refusals as Ask."""

import pytest

from app.ai import assistant, provider
from app.auth.officers import get
from app.automation import briefing, intake, items, load_all, refresh, settings
from app.jobs import runner

load_all()
CASE = "CR-2026-0214"


@pytest.fixture
def seeded(fresh_state, monkeypatch):
    monkeypatch.setattr(assistant, "model_status", lambda max_age_s=5.0: {"mode": "fallback"})  # no model: template path
    monkeypatch.setattr(provider, "load", lambda: {"provider": "ollama", "groq_key": ""})
    intake.seed_training(CASE)
    intake.after_new_version(CASE, 1, "RJ-CYB-2231", "seed")
    runner.run_due()
    return fresh_state


def test_briefing_follows_refresh_with_the_fixed_structure(seeded) -> None:
    b = briefing.latest(CASE)
    assert b and b["dataset_version"] == 1 and b["status"] == "Unverified" and not b["validator"]
    assert b["mark"] == "Prepared automatically. For the IO to review."
    assert 3 <= len(b["key_findings"]) <= 8 and all(k["sources"] and k["query"].endswith(" v1") for k in b["key_findings"])
    assert "9772650381" in b["key_findings"][0]["text"] and "460" in b["key_findings"][0]["text"]
    assert b["evidence"] and "Dataset version 1" in b["why_this_data"] and "template composer" in b["method"] and "No model was reachable" in b["method"]
    assert "not conclusions" in b["limits"]


def test_every_figure_comes_from_the_snapshot(seeded) -> None:
    snap = refresh.snapshot(CASE, 1)["results"]
    b = briefing.compose(CASE, 1, snap, briefing.ORDER, "template")
    allowed = assistant.numbers_in(snap) | {"1", "29", "15"}
    for k in b["key_findings"]:
        assert not assistant.validate(k["text"], [k], allowed), k["text"]
    snap["common_contacts"]["rows"][0]["sources"] = []  # a finding without a source is dropped, never shown
    b2 = briefing.compose(CASE, 1, snap, ["common_contacts"], "template")
    assert all("9772650381" not in k["text"] for k in b2["key_findings"])


def test_goes_to_lead_io_and_co_investigator_only(seeded) -> None:
    for o, n in [("RJ-CYB-2231", 1), ("RJ-CYB-2417", 1), ("RJ-CYB-3058", 0), ("RJ-LGL-0412", 0)]:
        assert len(items.for_officer(o, kind="briefing")) == n, o


def test_hindi_briefing_for_an_officer_who_reads_hindi(fresh_state, monkeypatch) -> None:
    monkeypatch.setattr(assistant, "model_status", lambda max_age_s=5.0: {"mode": "fallback"})
    monkeypatch.setattr(provider, "load", lambda: {"provider": "ollama", "groq_key": ""})
    settings.set_pref("RJ-CYB-2417", "language", "hi")
    intake.seed_training(CASE)
    intake.after_new_version(CASE, 1, "RJ-CYB-2231", "seed")
    runner.run_due()
    hi = briefing.latest(CASE, "hi")
    assert hi["lang"] == "hi" and hi["headings"]["key"] == "मुख्य तथ्य" and "स्वचालित" in hi["mark"] and not hi["validator"]
    assert "केस ब्रीफिंग" in items.for_officer("RJ-CYB-2417", kind="briefing")[0]["title"]
    assert "Case briefing" in items.for_officer("RJ-CYB-2231", kind="briefing")[0]["title"]


def test_identity_and_guilt_are_refused_as_in_ask(seeded) -> None:
    io = get("RJ-CYB-2231")
    assert briefing.answer(io, CASE, "Brief me: who is the mastermind?")["kind"] == "refuse"
    assert briefing.answer(io, CASE, "In the briefing, give the name of the owner of 9772650381")["kind"] == "cannot"
    assert briefing.answer(io, CASE, "Brief me on the case")["kind"] == "briefing"
    assert assistant.route("Brief me on the case")[0] == "case_briefing"


def test_switched_off_briefing_is_skipped(fresh_state) -> None:
    settings.set_case(CASE, "briefing", False, "RJ-CYB-2231")
    intake.seed_training(CASE)
    intake.after_new_version(CASE, 1, "RJ-CYB-2231", "seed")
    runner.run_due()
    assert briefing.latest(CASE) is None
    assert any(j["status"] == "skipped" for j in runner.list_jobs(types=["case.briefing"]))
