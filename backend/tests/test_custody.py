"""Item 2.3: custody details stored with the SHA-256, the custody log from the audit chain, a hash check against the
write-once original, and the Section 63 certificate draft (English and Hindi) that refuses a changed file."""

import hashlib
import io
import os
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from tests.helpers import auth

ROOT = Path(__file__).resolve().parents[2]
PROV = {"sender": "Airtel law enforcement cell", "nodal_officer": "R. Verma", "received_on": "2026-08-02T11:00", "medium": "Email", "reference": "REQ/CYB/2026/118"}


def _text(pdf: bytes) -> str:
    from pypdf import PdfReader
    return "".join(ch for ch in "".join(p.extract_text() for p in PdfReader(io.BytesIO(pdf)).pages) if ch.isprintable() or ch == "\n")


def test_custody_details_log_hash_and_certificate(fresh_state: Path) -> None:
    from app.ingest import store
    store.create_case("CU-0001", "Custody", "RJ-CYB-2231", {"members": [["RJ-CYB-2231", "Lead IO"], ["RJ-CYB-3058", "Analyst"]]})
    src = ROOT / "data" / "synthetic_v5" / "7000100001_1.csv"
    fid = store.new_file("CU-0001", src.name, src, hashlib.sha256(src.read_bytes()).hexdigest(), "RJ-CYB-2231", wait=True, provenance=PROV)
    c, io_h = TestClient(app), auth("RJ-CYB-2231")
    f = c.get(f"/api/v5/cases/CU-0001/files/{fid}", headers=io_h).json()
    assert f["provenance"] == PROV and len(f["sha256"]) == 64
    c.get(f"/api/v5/cases/CU-0001/records/{fid}/8", headers=io_h)
    log = c.get(f"/api/v5/cases/CU-0001/files/{fid}/custody", headers=io_h).json()["log"]
    ev = [e["event"] for e in log]
    assert ev[:2] == ["evidence.uploaded", "evidence.imported"] and "record.viewed" in ev and "evidence.viewed" in ev
    assert c.post(f"/api/v5/cases/CU-0001/files/{fid}/check-hash", headers=io_h).json()["ok"]
    en = c.get(f"/api/v5/cases/CU-0001/files/{fid}/certificate.pdf", headers=io_h)
    assert en.status_code == 200
    tx = _text(en.content)
    for want in ("Section 63(4)(c)", "R. Verma", "REQ/CYB/2026/118", f["sha256"], "DRAFT"):
        assert want in tx.replace("\n", ""), want
    hi = c.get(f"/api/v5/cases/CU-0001/files/{fid}/certificate.pdf?lang=hi", headers=io_h)
    assert hi.status_code == 200 and f["sha256"] in _text(hi.content).replace("\n", "")
    assert c.get(f"/api/v5/cases/CU-0001/files/{fid}/certificate.pdf", headers=auth("RJ-CYB-3058")).status_code == 403  # analysts do not certify
    assert c.get(f"/api/v5/cases/CU-0001/files/{fid}/custody", headers=auth("RJ-CYB-2290")).status_code == 403  # not a member
    assert "evidence.certificate.drafted" in [e["event"] for e in c.get(f"/api/v5/cases/CU-0001/files/{fid}/custody", headers=io_h).json()["log"]]
    orig = Path(store.file(fid)["original"])  # someone changes the original on disk
    os.chmod(orig, 0o644)
    orig.write_bytes(orig.read_bytes() + b" ")
    assert not c.post(f"/api/v5/cases/CU-0001/files/{fid}/check-hash", headers=io_h).json()["ok"]
    r = c.get(f"/api/v5/cases/CU-0001/files/{fid}/certificate.pdf", headers=io_h)
    assert r.status_code == 409 and "no longer matches" in r.json()["detail"]
