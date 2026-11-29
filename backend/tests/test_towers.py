"""Item 2.4: the unit's tower list from CSV or Excel, columns found by name or mapped by hand, joined to call records by
cell ID (punctuation and case ignored); towers missing from the list have no position ("position unknown")."""

import hashlib
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from tests.helpers import auth

ROOT = Path(__file__).resolve().parents[2]


def test_tower_list_import_mapping_and_unknown_positions(fresh_state: Path, tmp_path: Path) -> None:
    from app.ingest import analyses, query, store, towers
    c, io_h = TestClient(app), auth("RJ-CYB-2231")
    # a case whose CDR has cells without positions in the rows (Jio layout)
    store.create_case("TW-0001", "Towers", "RJ-CYB-2231", {"members": [["RJ-CYB-2231", "Lead IO"]]})
    src = ROOT / "data" / "synthetic_v5" / "LEA00000000000000000001_VVM_7000200002_100.csv"
    store.new_file("TW-0001", src.name, src, hashlib.sha256(src.read_bytes()).hexdigest(), "RJ-CYB-2231", wait=True)
    before = analyses.run("locations", query.Scope.of("TW-0001", {}), {})
    cells = sorted({p["cell"] for p in before["points"]})
    assert cells and before["unknown_count"] == len(cells)  # no position anywhere yet
    # the list writes the CGI without dashes and in lower case, and leaves the last cell out
    lst = tmp_path / "list.csv"
    lst.write_text("Tower list of the unit\n\nCGI ID,Lat,Long,Site Address\n" + "".join(f"{x.replace('-', '').lower()},26.9{i},75.7{i},Site {i}\n" for i, x in enumerate(cells[:-1]))
                   + "BAD,not a number,75.1,x\n,26.1,75.1,no cell\n")
    r = c.post("/api/v5/towers/upload?name=list.csv", content=lst.read_bytes(), headers=io_h).json()
    assert r["towers"] == len(cells) - 1 and r["skipped"] == {"position not readable": 1, "no cell ID": 1}
    after = analyses.run("locations", query.Scope.of("TW-0001", {}), {})
    assert after["unknown_count"] == 1 and after["unknown_towers"] == [cells[-1]]
    assert all(p["lat"] is not None for p in after["points"] if p["cell"] != cells[-1])
    # columns the reader cannot name: the officer maps them
    odd = tmp_path / "odd.csv"
    odd.write_text("Cell ID,Y,X\n" + f"{cells[-1]},26.5,74.5\n")
    r = c.post("/api/v5/towers/upload?name=odd.csv", content=odd.read_bytes(), headers=io_h).json()
    assert r["needs_mapping"] and r["proposed"]["cell"] == "Cell ID" and r["proposed"]["lat"] is None
    assert c.post("/api/v5/towers/map", json={"token": r["token"], "mapping": {"cell": "Cell ID"}}, headers=io_h).status_code == 400
    m = c.post("/api/v5/towers/map", json={"token": r["token"], "mapping": {"cell": "Cell ID", "lat": "Y", "lon": "X"}}, headers=io_h).json()
    assert m["towers"] == len(cells)
    assert analyses.run("locations", query.Scope.of("TW-0001", {}), {})["unknown_count"] == 0
    assert c.get("/api/v5/towers?q=site 0", headers=auth("RJ-CYB-3058")).json()["total"] >= 1
    assert c.post("/api/v5/towers/upload?name=x.csv", content=b"a", headers=auth("RJ-CYB-3058")).status_code == 403  # analysts read, do not change
    assert c.get("/api/v5/towers", headers=auth("RJ-AUD-0207")).status_code == 403
    assert towers.meta()["towers"] == len(cells)


def test_tower_list_from_excel(fresh_state: Path, tmp_path: Path) -> None:
    from openpyxl import Workbook
    wb = Workbook()
    ws = wb.active
    ws.append(["Operator", "CGI", "Latitude", "Longitude", "Azimuth"])
    ws.append(["Airtel", "404-70-1402-21001", 26.4499, 74.6399, 120])
    x = tmp_path / "t.xlsx"
    wb.save(x)
    r = TestClient(app).post("/api/v5/towers/upload?name=t.xlsx", content=x.read_bytes(), headers=auth("RJ-CYB-2690")).json()
    assert r["towers"] == 1 and r["source"] == "t.xlsx"
