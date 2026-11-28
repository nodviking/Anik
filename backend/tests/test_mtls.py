"""Mutual TLS end to end with the dev CA: no certificate is refused at the proxy, a revoked one is refused,
a valid one reaches the API, and the device ID appears in the audit event."""

import asyncio
import ssl
import subprocess
import sys
import threading
import time
from pathlib import Path

import httpx
import pytest
import uvicorn

ROOT = Path(__file__).resolve().parents[2]
PKI = ROOT / "ops" / "pki" / "out"
sys.path.insert(0, str(ROOT / "ops" / "proxy"))
import mtls_proxy  # noqa: E402

from app.main import AUDIT, app  # noqa: E402
from tests.helpers import auth  # noqa: E402

API_PORT, PROXY_PORT = 18000, 18443


@pytest.fixture(scope="module", autouse=True)
def stack() -> None:
    subprocess.run(["sh", str(ROOT / "ops" / "pki" / "make-dev-certs.sh"), str(PKI)], check=True, capture_output=True)
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=API_PORT, log_level="error"))
    threading.Thread(target=server.run, daemon=True).start()
    ctx = mtls_proxy.context(str(PKI / "ca.crt"), str(PKI / "localhost.crt"), str(PKI / "localhost.key"), str(PKI / "ca.crl"))
    loop = asyncio.new_event_loop()

    def run() -> None:
        asyncio.set_event_loop(loop)
        loop.run_until_complete(mtls_proxy.serve(PROXY_PORT, ("127.0.0.1", API_PORT), ctx))
        loop.run_forever()

    threading.Thread(target=run, daemon=True).start()
    time.sleep(1.2)


def client(name: str | None) -> httpx.Client:
    ctx = ssl.create_default_context(cafile=str(PKI / "ca.crt"))
    if name:
        ctx.load_cert_chain(str(PKI / f"{name}.crt"), str(PKI / f"{name}.key"))
    return httpx.Client(verify=ctx, base_url=f"https://localhost:{PROXY_PORT}", timeout=5)


def call(name: str | None) -> httpx.Response:
    with client(name) as c:
        return c.post("/api/v5/cases/CR-2026-0301/analyse/contacts", json={}, headers={**auth("RJ-CYB-2231"), "X-Client-Cert-Subject": "CN=forged"})


def test_without_certificate_is_refused() -> None:
    with pytest.raises((httpx.ConnectError, httpx.ReadError, httpx.RemoteProtocolError, ssl.SSLError)):
        call(None)


def test_revoked_certificate_is_refused() -> None:
    with pytest.raises((httpx.ConnectError, httpx.ReadError, httpx.RemoteProtocolError, ssl.SSLError)):
        call("STN-JPR-DESK-09")


def test_valid_certificate_reaches_api_and_device_is_audited(demo_case: str) -> None:
    r = call("STN-JPR-DESK-04")
    assert r.status_code == 200
    assert '"device": "CN=STN-JPR-DESK-04"' in AUDIT[-1]["body"]
    assert "forged" not in AUDIT[-1]["body"]
