"""Unit and end-to-end tests for AI Inspector Pratap upgrades:
- Technical IP address / IPv4 / IPv6 / IMEI / CGI decoders (offline math + case records cross-ref)
- Guardian of privacy: personal postal address questions still refuse while technical IP addresses pass
- Keeper of the files: inventory, F-XXXX display code & filename dossiers, skipped/damaged audit, file-scoped queries
- Circled / marked non-row items across tabs (`file:`, `imei:`, `ip:`, `num:`, `tower:`, `finding:`, `day:`, `hour:`, `tool:`, `text:`)
"""

from __future__ import annotations

import pytest

from .test_pratap import ask


def test_imei_decode_validates_luhn_and_finds_case_records(demo_case: str) -> None:
    from app.ingest import pratap_intel, store
    # Check structural Luhn math on 14, 15, and 16 digits
    d14 = pratap_intel.decode_imei_spec("35700000000102")
    assert d14["tac"] == "35700000" and d14["rbi"] == "35" and d14["snr"] == "000102"
    d15_ok = pratap_intel.decode_imei_spec(d14["full15"])
    assert d15_ok["luhn_valid"] is True
    bad_cd = (int(d14["full15"][-1]) + 1) % 10
    d15_bad = pratap_intel.decode_imei_spec(d14["base14"] + str(bad_cd))
    assert d15_bad["luhn_valid"] is False

    # Query a real IMEI present in the demo case
    subs = store.subjects(demo_case)
    imei = next(s["value"] for s in subs if s["kind"] == "imei")
    a = ask(demo_case, f"Decode IMEI {imei}")
    assert a["layout"] == "dossier", a
    assert a["how"]["by"] == "decoder"
    assert a["proof"]["rows"]
    assert a["sections"] and any("TAC" in k for k, _ in a["sections"][0]["rows"])


def test_ip_decode_ipv4_cgnat_and_ipv6_allowed_while_personal_address_refused(demo_case: str) -> None:
    # Personal postal address must STILL refuse
    ref = ask(demo_case, "What is the address of suspect 2?")
    assert ref["layout"] == "refuse"

    # Technical IPv4 CGNAT decode must succeed cleanly
    a4 = ask(demo_case, "Decode IP address 100.64.12.5")
    assert a4["layout"] == "dossier", a4
    assert "CGNAT" in a4["answer"]
    assert a4["sections"] and "100.64.12.0/24" in str(a4["sections"][0]["rows"])

    # IPv6 Meta infrastructure decode must succeed cleanly
    a6 = ask(demo_case, "Decode 2a03:2880:f12f:83:face:b00c:0:25de")
    assert a6["layout"] == "dossier", a6
    assert "IPv6" in a6["answer"] and "Meta" in a6["answer"]
    assert a6["proof"]["rows"]


def test_keeper_of_the_files_inventory_detail_and_scoped_query(demo_case: str) -> None:
    from app.ingest import store
    files = store.files(demo_case)
    assert files

    # Full inventory
    inv = ask(demo_case, "Give me details of all uploaded files")
    assert inv["layout"] == "dossier" and inv["how"]["by"] == "file_keeper"
    assert inv["table"] and len(inv["table"]["rows"]) == len(files)

    # Skipped/damaged audit
    audit = ask(demo_case, "Which files have skipped or damaged rows?")
    assert audit["layout"] == "dossier" and audit["how"]["by"] == "file_keeper"

    # Single file lookup by F-0001 and by filename + "this file" via evidence route path
    f0 = files[0]
    by_code = ask(demo_case, "Tell me about file F-0001")
    assert by_code["layout"] == "dossier" and f0["name"] in by_code["answer"]

    by_name = ask(demo_case, f"What is inside {f0['name']}?")
    assert by_name["layout"] == "dossier" and f0["name"] in by_name["answer"]
    assert any("SHA-256" in k for k, _ in by_name["sections"][0]["rows"])

    by_path = ask(demo_case, "Explain this file", ctx={"path": f"/cases/{demo_case}/evidence/{f0['id']}"})
    assert by_path["layout"] == "dossier" and f0["name"] in by_path["answer"]

    # Scoped CDR query restricted to one file
    scoped = ask(demo_case, f"How many calls are in {f0['name']}?")
    assert scoped["layout"] == "number" and scoped["files_used"] and all(x["id"] == f0["id"] for x in scoped["files_used"])


def test_circled_non_row_items_and_cross_case_file_security(demo_case: str) -> None:
    from app.ingest import pratap, store

    from .ai_eval import oracle as O

    f0 = store.files(demo_case)[0]
    imei = next(s["value"] for s in store.subjects(demo_case) if s["kind"] == "imei")

    # Cross-case file ref must raise PermissionError
    if not any(c["id"] == "CR-2026-0998" for c in store.cases()):
        store.create_case("CR-2026-0998", "Other case", "RJ-CYB-2417", {"members": [["RJ-CYB-2417", "Lead IO"]]})
    with pytest.raises(PermissionError):
        pratap.check_context("CR-2026-0998", {"items": [{"ref": f"file:{f0['id']}", "mark": 1}]})

    # Circled file
    mf = ask(demo_case, "What is this?", ctx={"path": f"/cases/{demo_case}/evidence", "items": [{"ref": f"file:{f0['id']}", "label": f0["name"], "mark": 1}]})
    assert mf["layout"] == "dossier" and f0["name"] in mf["answer"]

    # Circled IMEI
    mi = ask(demo_case, "What is this?", ctx={"path": f"/cases/{demo_case}/analysis/devices", "items": [{"ref": f"imei:{imei}", "label": imei, "mark": 1}]})
    assert mi["layout"] == "dossier" and imei[:8] in str(mi["sections"])

    # Circled phone number
    mn = ask(demo_case, "What is this?", ctx={"path": f"/cases/{demo_case}/records?tab=contacts", "items": [{"ref": f"num:+91 {O.S['S1']}", "label": O.S["S1"], "mark": 1}]})
    assert mn["layout"] == "dossier" and O.S["S1"] in mn["answer"] and mn["proof"]["rows"]

    # Circled IP in text or ip: ref
    mip = ask(demo_case, "Answer what I circled", ctx={"path": f"/cases/{demo_case}/analysis/ipdr", "items": [{"ref": "ip:100.64.12.5", "label": "100.64.12.5", "mark": 1}]})
    assert mip["layout"] == "dossier" and "CGNAT" in mip["answer"]

    # Circled unstructured text containing an IMEI/phone
    mt = ask(demo_case, "What is this?", ctx={"path": f"/cases/{demo_case}/boards", "items": [{"ref": f"text:Handset swap on {imei}", "label": "Handset swap", "mark": 1}]})
    assert mt["layout"] == "dossier" and imei in str(mt["sections"])


def test_http_api_dossier_persistence_and_all_circled_types(demo_case: str) -> None:
    from fastapi.testclient import TestClient

    from app.ingest import store
    from app.ingest.query import Scope, connect, src
    from app.main import app

    from .helpers import auth
    from .test_pratap import IO

    c = TestClient(app)
    hdr = auth(IO)
    con = connect()
    try:
        fs = Scope.of(demo_case, {}).chosen()
        tw = con.execute(f"SELECT cell_first FROM {src(fs)} WHERE cell_first IS NOT NULL LIMIT 1").fetchone()
    finally:
        con.close()
    assert tw and tw[0]

    # HTTP decode & conversation persistence of structured sections
    r = c.post(f"/api/v5/cases/{demo_case}/pratap/ask", json={"question": "Decode 2a03:2880:f12f:83:face:b00c:0:25de"}, headers=hdr)
    assert r.status_code == 200
    body = r.json()
    assert body["layout"] == "dossier" and body["sections"]
    cid = body["conversation_id"]
    conv = c.get(f"/api/v5/cases/{demo_case}/pratap/conversations/{cid}", headers=hdr).json()
    assert conv["turns"][0]["answer"]["sections"]

    # Circled tool, tower, day, and hour via HTTP
    for payload in (
        {"question": "What is this?", "context": {"path": f"/cases/{demo_case}/analysis", "items": [{"ref": "tool:common", "label": "Contact network", "mark": 1}]}},
        {"question": "What is this?", "context": {"path": f"/cases/{demo_case}/records?tab=towers", "items": [{"ref": f"tower:{tw[0]}", "label": str(tw[0]), "mark": 1}]}},
        {"question": "What is this?", "context": {"path": f"/cases/{demo_case}/records?tab=days", "items": [{"ref": "day:12-08-2026", "label": "12-08-2026", "mark": 1}]}},
        {"question": "What is this?", "context": {"path": f"/cases/{demo_case}/analysis/night", "items": [{"ref": "hour:22", "label": "22:00", "mark": 1}]}},
    ):
        res = c.post(f"/api/v5/cases/{demo_case}/pratap/ask", json=payload, headers=hdr)
        assert res.status_code == 200, res.text
        ans = res.json()
        assert ans["layout"] not in ("nothing", "refuse", "clarify"), (payload, ans)
        assert ans["proof"]["rows"], (payload, ans)

    # Cross-case file mark over HTTP returns 403
    if not any(x["id"] == "CR-2026-0998" for x in store.cases()):
        store.create_case("CR-2026-0998", "Other case", "RJ-CYB-2417", {"members": [["RJ-CYB-2417", "Lead IO"]]})
    f0 = store.files(demo_case)[0]
    bad = c.post("/api/v5/cases/CR-2026-0998/pratap/ask", json={"question": "what is this", "context": {"items": [{"ref": f"file:{f0['id']}"}]}}, headers=auth("RJ-CYB-2417"))
    assert bad.status_code == 403
