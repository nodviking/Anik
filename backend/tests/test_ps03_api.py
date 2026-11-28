"""PS03 case on the unit server: case data, analysis tools, Ask, and the fallback when Ollama is down."""

import pytest
from fastapi.testclient import TestClient

from app.ai import assistant
from app.main import app
from tests.helpers import auth

c = TestClient(app)
K = "CR-2026-0214"
IO = auth("RJ-CYB-2231")


@pytest.fixture
def ollama_down(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(assistant, "OLLAMA", "http://127.0.0.1:9")
    monkeypatch.setattr(assistant, "_status_cache", None)


def test_case_files_match_manifest() -> None:
    r = c.get(f"/api/cases/{K}/files", headers=IO).json()
    assert len(r["files"]) == 29 and r["all_match"]


def test_case_data_needs_membership() -> None:
    assert c.get(f"/api/cases/{K}/files", headers=auth("RJ-CYB-2690")).status_code == 403
    assert c.get(f"/api/cases/{K}/records?number=9772650381&limit=5", headers=IO).json()["total"] > 0


@pytest.mark.parametrize(("tool", "params", "check"), [
    ("calls_with_number", {"number": "9772650381"}, lambda rows: {r["subject"]: r["records"] for r in rows} == {"S1": 97, "S2": 88, "S3": 69, "S4": 77, "S5": 58, "S6": 71}),
    ("dump_presence", {"site": "Vaishali Nagar, Ajmer"}, lambda rows: sorted({r["code"] for r in rows}) == ["7023849156", "8107354926", "S1", "S3", "S4", "V"]),
    ("numbers_outside", {}, lambda rows: {r["number"] for r in rows} == {"9772650381", "7023849156", "9785517093", "8107354926"}),
    ("data_quality", {}, lambda rows: {r["problem"]: r["rows"] for r in rows if r["rows"]} == {"spreadsheet damaged copy": 3574, "overlapping parts of one subject": 949, "exact duplicate rows": 12, "cell missing from the tower list": 11}),
])
def test_ps03_tools_reproduce_the_oracle(tool: str, params: dict, check) -> None:  # type: ignore[no-untyped-def]
    r = c.post(f"/api/cases/{K}/tools/{tool}", json=params, headers=IO)
    assert r.status_code == 200, r.text
    rows = r.json()["rows"]
    assert check(rows), rows
    assert all(x["sources"] for x in rows if x.get("rows", 1))


def test_fallback_when_ollama_is_down(ollama_down: None) -> None:
    h = c.get("/api/status", headers=IO).json()
    assert h["ai"] == "fallback" and h["model"]["up"] is False
    r = c.post(f"/api/cases/{K}/ask", json={"question": "Which records are unreliable, duplicated or incomplete?"}, headers=IO).json()
    assert r["mode"] == "fallback" and r["chosen_by"] == "router" and r["tool"] == "data_quality"
    r = c.post(f"/api/cases/{K}/ask", json={"question": "Which records are unreliable?", "use_model": True}, headers=IO).json()
    assert r["mode"] == "fallback" and "model_error" in r


def test_guilt_guard_runs_before_the_model() -> None:
    r = c.post(f"/api/cases/{K}/route", json={"question": "Who is the mastermind?"}, headers=IO).json()
    assert r["choice"] == "refuse" and r["by"] == "guard"


@pytest.mark.skipif(not assistant.ollama_up(), reason="Ollama is not running on this server.")
def test_model_routes_a_ps03_question() -> None:  # pragma: no cover - needs the local model
    r = c.post(f"/api/cases/{K}/route", json={"question": "Did anyone change handset or SIM?"}, headers=IO).json()
    assert r["by"] == "model" and r["choice"] == "device_changes"
