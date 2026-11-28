"""v5 import on synthetic files in every layout of the organisers' index, and the whole flow on a new, empty case:
chunked upload, quality report, records in both views, row detail, analyses, compare, IPDR lookup and exports.
No demo number appears here: the case is created by the test and its subjects come from the files."""

from __future__ import annotations

import hashlib
import io
import json
import subprocess
import sys
import time
from pathlib import Path

import duckdb
import pytest
from fastapi.testclient import TestClient

from app.ingest import detect, engine

from .helpers import auth

ROOT = Path(__file__).resolve().parents[2]
GEN = ROOT / "_generators" / "ps03" / "synth_layouts.py"


@pytest.fixture(scope="module")
def synth(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, dict]:
    d = tmp_path_factory.mktemp("synth")
    subprocess.run([sys.executable, str(GEN), str(d)], check=True, capture_output=True)
    return d, json.loads((d / "manifest.json").read_text())


def test_every_layout_detects_and_reads_every_row(synth: tuple[Path, dict], tmp_path: Path) -> None:
    d, man = synth
    layouts = set()
    for f in man["files"]:
        det = detect.detect(d / f["file"])
        assert det.layout is not None, f["file"]
        assert (det.layout.code, det.layout.operator, det.kind) == (f["layout"], f["operator"], f["kind"]), f["file"]
        q = engine.run(d / f["file"], det, "F1", tmp_path / f["file"])
        assert q["status"] == "imported" and q["rows"] == f["rows"] == q["data_lines"], (f["file"], q)
        layouts.add((f["layout"], f["operator"]))
    from app.ingest.layouts import LAYOUTS
    assert layouts == {(x.code, x.operator) for x in LAYOUTS}  # every layout in the registry has a synthetic file


def test_original_columns_kept_exactly(synth: tuple[Path, dict], tmp_path: Path) -> None:
    d, man = synth
    f = next(x for x in man["files"] if x["layout"] == "BSNL22_XLQ")
    det = detect.detect(d / f["file"])
    out = engine.run(d / f["file"], det, "F1", tmp_path / "b")["parquet"]
    lines = (d / f["file"]).read_text().splitlines()
    con = duckdb.connect()
    ln, raw = con.execute(f"SELECT line_no, raw FROM '{out}' ORDER BY line_no LIMIT 1").fetchone()  # type: ignore[misc]
    assert raw == lines[ln - 1]  # the row exactly as received, at its physical line


def test_never_a_silent_zero(tmp_path: Path) -> None:
    p = tmp_path / "vi.csv"
    hdr = "Target /A PARTY NUMBER,CALL_TYPE,Type of Connection,B PARTY NUMBER,LRN- B Party Number,Translation of LRN,Call date,Call Initiation Time,Call Duration,First BTS Location,First Cell Global Id,Last BTS Location,Last Cell Global Id,SMS Centre Number,Service Type,IMEI,IMSI,Call Forwarding Number,Roaming Network/Circle,MSC ID,In TG ,Out TG "  # noqa: E501
    rows = [f"917000100001,Outgoing,PREPAID,917000900001,1234,X,2026.07.{d:02d}T10,10:00:00,30,Place,404601000011001,Place,404601000011001,-,Voice,356900000010016,404700000010001,-,R,1,-,-" for d in range(1, 21)]
    p.write_text("\n".join(["Vodafone Idea Call Data Records", "MSISDN : - 917000100001", "", hdr, *rows]) + "\n")
    det = detect.detect(p)
    assert det.layout and det.layout.code == "DOT22"
    q = engine.run(p, det, "F1", tmp_path / "vi")
    assert q["status"] == "failed" and q["rows"] == 0
    assert "0 of 20 rows could be read" in q["reason"] and "date format 2026.07.01T10 not expected" in q["reason"]


def test_unknown_layout_goes_to_mapping_and_mapping_is_reused(fresh_state: Path, tmp_path: Path) -> None:
    from app.ingest import store
    store.create_case("NEW-0001", "Mapping case", "RJ-CYB-2231", {})
    p = tmp_path / "odd.csv"
    p.write_text("Some Operator export\n\nSubscriber,Partner,Dir,When,Seconds,Tower\n" + "\n".join(f"7000100001,70009000{k:02d},MO,0{1 + k % 9}/07/2026 10:00:00,{k},CELL{k % 3}" for k in range(30)) + "\n")
    fid = store.new_file("NEW-0001", "odd.csv", p, hashlib.sha256(p.read_bytes()).hexdigest(), "RJ-CYB-2231", wait=True)
    f = store.file(fid)
    assert f and f["status"] == "needs mapping"
    assert f["progress"]["proposed"]["target"] == "Subscriber"
    store.save_mapping(fid, {"target": "Subscriber", "other": "Partner", "direction": "Dir", "start": "When", "duration": "Seconds", "cell_first": "Tower"}, "Other", "cdr", "DMY", "RJ-CYB-2231")
    for _ in range(100):
        if (store.file(fid) or {}).get("status") == "imported":
            break
        time.sleep(0.05)
    assert (store.file(fid) or {})["quality"]["rows"] == 30
    p2 = tmp_path / "odd2.csv"
    p2.write_text(p.read_text().replace("7000100001", "7000100002"))
    fid2 = store.new_file("NEW-0001", "odd2.csv", p2, hashlib.sha256(p2.read_bytes()).hexdigest(), "RJ-CYB-2231", wait=True)
    assert (store.file(fid2) or {})["status"] == "imported"  # the saved mapping applies by itself next time


def _upload(c: TestClient, h: dict, case: str, path: Path, chunk: int | None = None) -> dict:
    data = path.read_bytes()
    r = c.post(f"/api/v5/cases/{case}/uploads", json={"name": path.name, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()}, headers=h)
    assert r.status_code == 200, r.text
    u = r.json()
    size = u["chunk"]
    n = -(-len(data) // size)
    for k in reversed(range(n)):  # out of order on purpose: the server hashes the whole file at the end then
        assert c.post(f"/api/v5/uploads/{u['id']}/chunks/{k}", content=data[k * size:(k + 1) * size], headers=h).status_code == 200
    r = c.post(f"/api/v5/uploads/{u['id']}/complete", headers=h)
    assert r.status_code == 200, r.text
    return r.json()


def _wait(c: TestClient, h: dict, case: str, n: int) -> list[dict]:
    for _ in range(400):
        fs = c.get(f"/api/v5/cases/{case}/files", headers=h).json()["files"]
        if len(fs) >= n and all(f["status"] not in ("queued", "reading", "detecting") for f in fs):
            return fs
        time.sleep(0.05)
    raise AssertionError("imports did not finish")


def test_new_case_end_to_end(fresh_state: Path, synth: tuple[Path, dict]) -> None:
    from app import main
    d, man = synth
    c = TestClient(main.app)
    io_, outsider = auth("RJ-CYB-2290"), auth("RJ-CYB-3311")  # an IO with no cases yet, and an analyst who is not a member
    assert c.post("/api/v5/cases", json={"id": "NEW-2026-0001", "title": "Synthetic case"}, headers=io_).status_code == 200
    assert c.get("/api/v5/cases/NEW-2026-0001/files", headers=outsider).status_code == 403
    for f in man["files"]:
        _upload(c, io_, "NEW-2026-0001", d / f["file"])
    fs = _wait(c, io_, "NEW-2026-0001", len(man["files"]))
    assert all(f["status"] == "imported" for f in fs), [(f["name"], f["status"], f["reason"]) for f in fs]
    assert "sha256" not in fs[0]  # the hash stays on the file detail
    ex = man["expect"]
    subs = {s["value"] for s in c.get("/api/v5/cases/NEW-2026-0001/subjects", headers=io_).json()}
    assert {ex["subjects"]["SA"], ex["subjects"]["SJ"], ex["subjects"]["SV"], ex["subjects"]["SB"]} <= subs  # subjects come from the files

    # Records: all files normalised; one file in the operator's own columns, in order, values as received
    r = c.get("/api/v5/cases/NEW-2026-0001/records", params={"limit": 5}, headers=io_).json()
    assert r["total"] == sum(f["rows"] for f in man["files"]) and r["rows"][0]["file"] and r["rows"][0]["line"]
    bs = next(f for f in fs if f["layout"] == "BSNL22_XLQ" and f["kind"] == "cdr")
    r = c.get("/api/v5/cases/NEW-2026-0001/records", params={"view": "original", "files": bs["id"], "limit": 3}, headers=io_).json()
    src_lines = (d / bs["name"]).read_text().splitlines()
    assert r["columns"] == src_lines[5].split(",")
    assert r["rows"][0]["cells"][0] == '="7000400004"'  # as received, = and quotes included
    assert ",".join(r["rows"][0]["cells"]) == src_lines[r["rows"][0]["line"] - 1]
    r = c.get("/api/v5/cases/NEW-2026-0001/records", params={"view": "original", "operator": "Airtel"}, headers=io_).json()
    assert r.get("needs_layout") and len(r["layouts"]) == 3  # Airtel CDR, IPDR and private-IP report: the officer chooses
    det = c.get(f"/api/v5/cases/NEW-2026-0001/records/{bs['id']}/7", headers=io_).json()
    assert det["original"][0]["column"] == "Target/A-Party Number" and det["normalised"]["target"] == ex["subjects"]["SB"]

    # Filters agree with a direct DuckDB query on the same Parquet
    from app.ingest import store
    pq = [f["parquet"] for f in store.imported("NEW-2026-0001")]
    con = duckdb.connect()
    direct = con.execute(f"SELECT count(*) FROM read_parquet({pq!r}, union_by_name=true) WHERE (hour(start) >= 22 OR hour(start) < 6) AND direction = 'OUT'").fetchone()[0]  # type: ignore[index]
    got = c.get("/api/v5/cases/NEW-2026-0001/records", params={"night": "1", "direction": "OUT", "limit": 1}, headers=io_).json()["total"]
    assert got == direct
    sa_file = next(f for f in fs if f["layout"] == "AIRTEL26" and f["kind"] == "cdr")
    direct = con.execute(f"SELECT count(*) FROM '{store.file(sa_file['id'])['parquet']}' WHERE service = 'SMS' AND start >= '2026-07-10' AND start <= '2026-07-20 23:59:59'").fetchone()[0]  # type: ignore[index]
    got = c.get("/api/v5/cases/NEW-2026-0001/records", params={"files": sa_file["id"], "service": "SMS", "from": "10-07-2026", "to": "20-07-2026", "limit": 1}, headers=io_).json()["total"]
    assert got == direct

    dump = ex["dump_cell_airtel"]
    direct = con.execute(f"SELECT count(*) FROM read_parquet({pq!r}, union_by_name=true) WHERE (cell_first = '{dump}' OR cell_last = '{dump}') AND left(imei, 14) IS NOT NULL").fetchone()[0]  # type: ignore[index]
    got = c.get("/api/v5/cases/NEW-2026-0001/records", params={"tower": dump, "limit": 1}, headers=io_).json()["total"]
    assert got == direct and got > 0
    im = ex["sj_imeis"][1]
    direct = con.execute(f"SELECT count(*) FROM read_parquet({pq!r}, union_by_name=true) WHERE left(imei, 14) = '{im}'").fetchone()[0]  # type: ignore[index]
    assert c.get("/api/v5/cases/NEW-2026-0001/records", params={"imei": im, "limit": 1}, headers=io_).json()["total"] == direct > 0

    # Analyses on the new case, with Files = all and Files = one file
    post = lambda name, body: c.post(f"/api/v5/cases/NEW-2026-0001/analyse/{name}", json=body, headers=io_).json()  # noqa: E731
    com = post("common", {"subjects": [ex["subjects"][k] for k in ("SA", "SJ", "SV", "SB")]})
    assert com["numbers"][0]["number"] == ex["common_all"] and com["numbers"][0]["subjects"] == 4
    one = post("contacts", {"files": sa_file["id"]})
    assert [f["id"] for f in one["files_used"]] == [sa_file["id"]] and one["contacts"][0]["cite_first"]["file_id"] == sa_file["id"]
    dev = post("devices", {})
    assert any(h["number"] == ex["subjects"]["SJ"] and {i["imei"] for i in h["imeis"]} == set(ex["sj_imeis"]) for h in dev["handset_changes"])
    assert any(s["imei"] == ex["sv_imei"] and ex["sv_sim2"] in {n["number"] for n in s["numbers"]} for s in dev["sim_changes"])
    loc = post("locations", {"subject": ex["subjects"]["SA"]})
    assert loc["points"] and loc["placed"] > 0 and loc["sequence"]
    nt = post("night", {"subject": ex["subjects"]["SA"]})
    assert nt["pairs"][0]["number"] == ex["common_all"]
    lk = post("ipdr_lookup", ex["lookup"])
    assert lk["subscribers"] == [ex["lookup"]["subscriber"]] and lk["sessions"][0]["cite"]
    cg = post("cgnat", {})
    assert cg["shared"][0]["ip"] == ex["cgnat_ip"] and cg["shared"][0]["subscribers"] >= 3
    home = post("home", {})
    assert set(home["cards"]) >= {"contacts", "common", "locations", "devices", "night", "cgnat"} and all("headline" in v for v in home["cards"].values())
    jio = [f for f in fs if f["operator"] == "Jio" and f["kind"] == "cdr"]
    cmp_ = c.post("/api/v5/cases/NEW-2026-0001/compare", json={"sides": [{"files": sa_file["id"]}, {"files": jio[0]["id"]}]}, headers=io_).json()
    assert ex["common_all"] in cmp_["common_numbers"] and len(cmp_["sides"]) == 2

    # Ask in English, Hindi and Hinglish: every fact cited; an unanswerable question says so
    ask = lambda q: c.post("/api/v5/cases/NEW-2026-0001/ask", json={"question": q}, headers=io_).json()  # noqa: E731
    a = ask(f"Who did {ex['subjects']['SA']} talk to most?")
    assert a["lang"] == "en" and a["facts"] and all(f["cite"]["file"] and f["cite"]["line"] for f in a["facts"]) and ex["common_all"] in a["facts"][0]["text"]
    h = ask(f"{ex['subjects']['SJ']} ने फ़ोन कब बदला? IMEI")
    assert h["lang"] == "hi" and any(ex["sj_imeis"][1] in f["text"] for f in h["facts"])
    g = ask(f"raat mein {ex['subjects']['SA']} kisse baat karta hai")
    assert g["lang"] == "hi" and g["facts"] and g["facts"][0]["cite"]["line"]
    ip = ask(f"Who used {ex['lookup']['ip']} port {ex['lookup']['port']} at 20-07-2026 10:15:30?")
    assert ip["facts"] and ip["facts"][0]["text"].startswith(ex["lookup"]["subscriber"])
    none = ask("What was the weather in Jaipur?")
    assert none["facts"] == [] and none["answer"] == "The uploaded data does not show this."

    # An observation becomes a finding only after a person checks every cited row
    ob = c.post("/api/v5/cases/NEW-2026-0001/findings", json={"text": "SA calls C1 at night", "facts": g["facts"], "source": "assistant"}, headers=io_).json()
    assert ob["status"] == "observation"
    assert c.post(f"/api/v5/cases/NEW-2026-0001/findings/{ob['id']}/decide", json={"verify": True, "checked": 0}, headers=io_).status_code == 400
    rows = c.post(f"/api/v5/cases/NEW-2026-0001/findings/{ob['id']}/rows", headers=io_).json()
    assert rows and rows[0]["raw"]
    ok = c.post(f"/api/v5/cases/NEW-2026-0001/findings/{ob['id']}/decide", json={"verify": True, "checked": len(g["facts"])}, headers=io_).json()
    assert ok["status"] == "finding"
    pdf = c.get("/api/v5/cases/NEW-2026-0001/report.pdf", headers=io_)
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF") and len(pdf.content) > 2000
    from pypdf import PdfReader
    text = "".join(p.extract_text() for p in PdfReader(io.BytesIO(pdf.content)).pages)
    assert "Cited rows as received" in text and rows[0]["raw"][:20] in text
    hi = "".join(p.extract_text() for p in PdfReader(io.BytesIO(c.get("/api/v5/cases/NEW-2026-0001/report.pdf?lang=hi", headers=io_).content)).pages)
    hi = "".join(ch for ch in hi if ch >= " " or ch == "\n")  # text extraction adds control characters at conjunct glyphs
    # Hindi headings, shaped; extraction keeps the title exact (a vowel sign drawn before its consonant can come out in
    # display order elsewhere, a limit of PDF text extraction, not of the page)
    assert "मसौदा विश्लेषण रिपोर्ट" in hi and sum("\u0900" <= ch <= "\u097f" for ch in hi) > 150
    xl = c.get("/api/v5/cases/NEW-2026-0001/report.xlsx", headers=io_)
    from openpyxl import load_workbook as lw
    wb = lw(io.BytesIO(xl.content), read_only=True)
    cited = list(wb["Cited rows"].iter_rows(values_only=True))
    assert len(cited) == 1 + len(g["facts"]) and cited[1][5] == rows[0]["raw"]

    # Exports keep the columns as shown
    x = c.get("/api/v5/cases/NEW-2026-0001/export", params={"view": "original", "files": bs["id"], "format": "csv"}, headers=io_)
    assert x.status_code == 200 and x.text.splitlines()[0].startswith("File,Line,Target/A-Party Number,Call_Type")
    x = c.get("/api/v5/cases/NEW-2026-0001/export", params={"files": sa_file["id"], "format": "xlsx"}, headers=io_)
    from openpyxl import load_workbook
    ws = load_workbook(io.BytesIO(x.content), read_only=True)["Records"]
    assert next(ws.iter_rows(values_only=True))[:4] == ("File", "Line", "target", "other")

    # The audit log has every step
    from app import auditlog
    ev = {e["event"] for e in auditlog.events("", 5000)}
    assert {"case.created", "evidence.upload.started", "evidence.uploaded", "evidence.imported", "records.viewed", "record.viewed", "analysis.run", "analysis.compare", "records.exported",
            "assistant.question", "finding.observation.saved", "finding.verified", "report.exported"} <= ev


def test_upload_limits(fresh_state: Path) -> None:
    from app import main
    c = TestClient(main.app)
    h = auth("RJ-CYB-2290")
    c.post("/api/v5/cases", json={"id": "NEW-2026-0002", "title": "Limits"}, headers=h)
    r = c.post("/api/v5/cases/NEW-2026-0002/uploads", json={"name": "big.csv", "size": 6 * 1024**3, "sha256": "0" * 64}, headers=h)
    assert r.status_code == 400 and "5 GB" in r.json()["detail"]
    ok = c.post("/api/v5/cases/NEW-2026-0002/uploads", json={"name": "big.csv", "size": 4 * 1024**3, "sha256": "0" * 64}, headers=h)
    assert ok.status_code == 200  # 4 GB is accepted (the part file is sparse until chunks arrive)
    again = c.post("/api/v5/cases/NEW-2026-0002/uploads", json={"name": "big.csv", "size": 4 * 1024**3, "sha256": "0" * 64}, headers=h).json()
    assert again["resumed"] and again["id"] == ok.json()["id"]  # the same file resumes
