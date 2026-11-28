"""Security item 4: public health says only that the server is up; API docs and detailed health need a signed-in
administrator; the permission matrix needs a signed-in officer."""

from fastapi.testclient import TestClient

from app.main import app
from tests.helpers import auth

c = TestClient(app, base_url="https://testserver")
ADMIN, IO = auth("RJ-CYB-2690"), auth("RJ-CYB-2231")


def test_public_health_is_only_status_ok() -> None:
    for p in ("/health", "/api/health"):
        r = c.get(p)
        assert r.status_code == 200 and r.json() == {"status": "ok"}


def test_api_docs_need_an_administrator() -> None:
    for p in ("/openapi.json", "/docs", "/redoc"):
        assert c.get(p).status_code == 404
    assert c.get("/api/admin/openapi.json").status_code == 401
    assert c.get("/api/admin/openapi.json", headers=IO).status_code == 403
    assert "/api/auth/login" in c.get("/api/admin/openapi.json", headers=ADMIN).json()["paths"]


def test_detailed_health_needs_an_administrator() -> None:
    assert c.get("/api/health/detail").status_code == 401
    assert c.get("/api/health/detail", headers=IO).status_code == 403
    d = c.get("/api/health/detail", headers=ADMIN).json()
    assert {"model", "audit_chain", "cases"} <= set(d) and "endpoint" in d["model"]


def test_signed_in_status_has_no_server_details() -> None:
    assert c.get("/api/status").status_code == 401
    s = c.get("/api/status", headers=IO).json()
    assert s["ai"] in ("model", "fallback") and "cases" in s
    assert not {"endpoint", "version", "keep_alive", "models", "error", "vram_bytes"} & set(s["model"]) and "audit_chain" not in s


def test_permission_matrix_needs_a_session() -> None:
    assert c.get("/api/permissions").status_code == 401
    assert c.get("/api/permissions", headers=IO).status_code == 200
