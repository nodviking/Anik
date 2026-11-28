"""Security item 3: the training password and second-factor code reach the sign-in page only in training mode."""

from fastapi.testclient import TestClient

from app.main import app

c = TestClient(app, base_url="https://testserver")


def test_no_training_aids_outside_training_mode(monkeypatch) -> None:
    monkeypatch.setenv("ANIK_TRAINING_MODE", "0")
    assert c.get("/api/auth/training-info").status_code == 404
    pending = c.post("/api/auth/login", json={"officer_id": "RJ-CYB-2231", "password": "Anik@2026"})
    assert pending.status_code == 200 and pending.json()["training"] is False
    assert c.get("/api/auth/training-code").status_code == 404


def test_training_aids_in_training_mode(monkeypatch) -> None:
    monkeypatch.setenv("ANIK_TRAINING_MODE", "1")
    info = c.get("/api/auth/training-info").json()
    assert info["password"] == "Anik@2026" and {"id": "RJ-AUD-0207", "label": "Insp. Vikram Joshi, Auditor"} in info["accounts"]
    c.post("/api/auth/login", json={"officer_id": "RJ-CYB-2231", "password": "Anik@2026"})
    assert len(c.get("/api/auth/training-code").json()["code"]) == 6
