"""Tests for MarginNotes (/api/cases/{case_id}/annotations): CRUD, RBAC 403s, staleDataset, H2/I1 promotion, audit chain."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app import auditlog, state
from app.ingest import boards, demo, outcome, store
from app.main import app
from tests.helpers import auth

CASE = "CR-2026-0301"
IO_LEAD = "RJ-CYB-2231"
IO_OTHER = "RJ-CYB-2290"
AN_MEMBER = "RJ-CYB-3058"
SV = "RJ-CYB-1102"
RV = "RJ-LGL-0412"
AU = "RJ-AUD-0207"
AD = "RJ-CYB-2690"

c = TestClient(app, base_url="https://testserver")


def _sample_file_and_row() -> tuple[str, int]:
    import duckdb

    demo.seed(scale=0.1)
    files = [f for f in store.files(CASE) if f.get("status") == "imported" and f.get("parquet")]
    assert files, "expected demo imported files"
    f = files[0]
    con = duckdb.connect()
    try:
        r = con.execute(f"SELECT line_no FROM '{f['parquet']}' LIMIT 1").fetchone()
    finally:
        con.close()
    assert r is not None
    return str(f["id"]), int(r[0])


def _sample_file_id() -> str:
    fid, _ = _sample_file_and_row()
    return fid


def test_crud_hinglish_ist_and_non_destructive_integrity(fresh_state) -> None:
    fid = _sample_file_id()
    before_dv = store.dataset_version(CASE)
    note_text = "Check why S1 called 3 mins before Vaishali Nagar handover · वैशाली नगर टॉवर देखें"

    r = c.post(
        f"/api/cases/{CASE}/annotations",
        headers=auth(IO_LEAD),
        json={
            "routeCode": "F11",
            "routeUrl": f"/cases/{CASE}/network?subjects=%2B919829011101",
            "targetAnchor": {
                "kind": "row",
                "selectorKey": "common:+919772650381",
                "label": "+919772650381 (3 subjects, 97 events)",
                "citations": [{"fileId": fid, "row": 14}],
            },
            "tag": "Verify link",
            "noteText": note_text,
            "showLeaderLine": True,
        },
    )
    assert r.status_code == 200, r.text
    ann = r.json()
    assert ann["id"].startswith("ann_")
    assert ann["caseId"] == CASE
    assert ann["datasetVersion"] == before_dv
    assert ann["staleDataset"] is False
    assert ann["createdAtIst"].endswith("+05:30")
    assert ann["createdBy"] == {
        "userId": IO_LEAD,
        "name": "Insp. Rajveer Shekhawat",
        "role": "IO",
    }
    assert ann["noteText"] == note_text
    assert store.dataset_version(CASE) == before_dv

    listed = c.get(f"/api/cases/{CASE}/annotations", headers=auth(IO_LEAD)).json()
    assert listed["canWrite"] is True
    assert listed["datasetVersion"] == before_dv
    assert any(x["id"] == ann["id"] for x in listed["annotations"])

    upd = c.patch(
        f"/api/cases/{CASE}/annotations/{ann['id']}",
        headers=auth(IO_LEAD),
        json={"noteText": "Updated timing check", "clearTag": True, "showLeaderLine": False},
    )
    assert upd.status_code == 200, upd.text
    u = upd.json()
    assert u["noteText"] == "Updated timing check"
    assert u["tag"] is None
    assert u["showLeaderLine"] is False
    assert u["updatedAtIst"] is not None

    deleted = c.delete(f"/api/cases/{CASE}/annotations/{ann['id']}", headers=auth(IO_LEAD))
    assert deleted.status_code == 200
    assert deleted.json()["ok"] is True

    after = c.get(f"/api/cases/{CASE}/annotations", headers=auth(IO_LEAD)).json()
    assert not any(x["id"] == ann["id"] for x in after["annotations"])


def test_rbac_blocks_au_ad_enforces_rv_sv_and_author_ownership(fresh_state) -> None:
    fid = _sample_file_id()
    payload = {
        "routeCode": "F2",
        "routeUrl": f"/cases/{CASE}/analysis/q/contacts",
        "targetAnchor": {
            "kind": "row",
            "selectorKey": "contact:all:9772650381",
            "label": "9772650381 · 97 calls",
            "citations": [{"fileId": fid, "row": 7}],
        },
        "tag": "Check timing",
        "noteText": "Initial IO margin note",
        "showLeaderLine": True,
    }
    created = c.post(f"/api/cases/{CASE}/annotations", headers=auth(IO_LEAD), json=payload)
    assert created.status_code == 200, created.text
    ann_id = created.json()["id"]

    # AU (even if a case member) and AD must have ZERO access to record-level annotations
    for blocked in (AU, AD):
        assert c.get(f"/api/cases/{CASE}/annotations", headers=auth(blocked)).status_code == 403
        assert c.post(f"/api/cases/{CASE}/annotations", headers=auth(blocked), json=payload).status_code == 403
        assert c.patch(f"/api/cases/{CASE}/annotations/{ann_id}", headers=auth(blocked), json={"noteText": "x"}).status_code == 403
        assert c.delete(f"/api/cases/{CASE}/annotations/{ann_id}", headers=auth(blocked)).status_code == 403
        assert c.post(f"/api/cases/{CASE}/annotations/{ann_id}/promote", headers=auth(blocked), json={"target": "board"}).status_code == 403

    # RV is strictly read-only
    rv_list = c.get(f"/api/cases/{CASE}/annotations", headers=auth(RV))
    assert rv_list.status_code == 200
    assert rv_list.json()["canWrite"] is False
    assert c.post(f"/api/cases/{CASE}/annotations", headers=auth(RV), json=payload).status_code == 403
    assert c.patch(f"/api/cases/{CASE}/annotations/{ann_id}", headers=auth(RV), json={"noteText": "rv edit"}).status_code == 403
    assert c.delete(f"/api/cases/{CASE}/annotations/{ann_id}", headers=auth(RV)).status_code == 403
    assert c.post(f"/api/cases/{CASE}/annotations/{ann_id}/promote", headers=auth(RV), json={"target": "board"}).status_code == 403

    # Another case member (AN) cannot edit/delete IO's note, though AN can create their own
    assert c.patch(f"/api/cases/{CASE}/annotations/{ann_id}", headers=auth(AN_MEMBER), json={"noteText": "an overwrite"}).status_code == 403
    assert c.delete(f"/api/cases/{CASE}/annotations/{ann_id}", headers=auth(AN_MEMBER)).status_code == 403
    an_own = c.post(f"/api/cases/{CASE}/annotations", headers=auth(AN_MEMBER), json=payload)
    assert an_own.status_code == 200
    assert an_own.json()["createdBy"]["role"] == "AN"

    # Non-member IO is blocked (IDOR)
    assert c.get(f"/api/cases/{CASE}/annotations", headers=auth(IO_OTHER)).status_code == 403
    assert c.post(f"/api/cases/{CASE}/annotations", headers=auth(IO_OTHER), json=payload).status_code == 403

    # SV can inspect and edit/delete annotations, but cannot create or promote
    sv_list = c.get(f"/api/cases/{CASE}/annotations", headers=auth(SV))
    assert sv_list.status_code == 200
    assert sv_list.json()["canWrite"] is False
    assert c.post(f"/api/cases/{CASE}/annotations", headers=auth(SV), json=payload).status_code == 403
    assert c.post(f"/api/cases/{CASE}/annotations/{ann_id}/promote", headers=auth(SV), json={"target": "board"}).status_code == 403
    assert c.patch(f"/api/cases/{CASE}/annotations/{ann_id}", headers=auth(SV), json={"noteText": "Supervisor review edit"}).status_code == 200
    assert c.delete(f"/api/cases/{CASE}/annotations/{ann_id}", headers=auth(SV)).status_code == 200


def test_stale_dataset_on_version_bump_and_closed_case_guard(fresh_state) -> None:
    fid = _sample_file_id()
    r = c.post(
        f"/api/cases/{CASE}/annotations",
        headers=auth(IO_LEAD),
        json={
            "routeCode": "F5",
            "routeUrl": f"/cases/{CASE}/analysis/location",
            "targetAnchor": {
                "kind": "tower",
                "selectorKey": "map-tower:404-10-4402-11921",
                "label": "Vaishali Nagar (404-10-4402-11921)",
                "citations": [{"fileId": fid, "row": 3}],
            },
            "tag": "Tower gap",
            "noteText": "Check tower handover gap",
            "showLeaderLine": True,
        },
    )
    assert r.status_code == 200
    ann_id = r.json()["id"]
    orig_dv = r.json()["datasetVersion"]

    new_dv = store.bump_dataset_version(CASE)
    assert new_dv == orig_dv + 1
    listed = c.get(f"/api/cases/{CASE}/annotations", headers=auth(IO_LEAD)).json()
    match = next(x for x in listed["annotations"] if x["id"] == ann_id)
    assert match["datasetVersion"] == orig_dv
    assert match["staleDataset"] is True

    # Closed case refuses mutations
    row = state.one("SELECT body FROM v5_cases WHERE id = ?", (CASE,))
    assert row is not None
    import json
    body = json.loads(row["body"])
    body["status"] = "Closed"
    state.execute("UPDATE v5_cases SET body = ? WHERE id = ?", (json.dumps(body), CASE))

    ro_list = c.get(f"/api/cases/{CASE}/annotations", headers=auth(IO_LEAD)).json()
    assert ro_list["canWrite"] is False
    assert c.patch(f"/api/cases/{CASE}/annotations/{ann_id}", headers=auth(IO_LEAD), json={"noteText": "blocked"}).status_code == 403


def test_promote_to_board_and_finding_with_audit_chain(fresh_state) -> None:
    fid, row_no = _sample_file_and_row()
    created = c.post(
        f"/api/cases/{CASE}/annotations",
        headers=auth(IO_LEAD),
        json={
            "routeCode": "F22",
            "routeUrl": f"/cases/{CASE}/analysis/relay",
            "targetAnchor": {
                "kind": "row",
                "selectorKey": "relay-row:c1",
                "label": "+919829011101 -> +919772650381 -> +918107354926",
                "citations": [{"fileId": fid, "row": row_no}],
            },
            "tag": "Verify link",
            "noteText": "Verify relay between S1 bridge and target 8107354926",
            "showLeaderLine": True,
        },
    )
    assert created.status_code == 200
    ann_id = created.json()["id"]

    # Pin to H2 board
    pin = c.post(f"/api/cases/{CASE}/annotations/{ann_id}/promote", headers=auth(IO_LEAD), json={"target": "board"})
    assert pin.status_code == 200, pin.text
    pin_data = pin.json()
    assert pin_data["target"] == "board"
    b = boards.get_board(CASE, pin_data["boardId"], IO_LEAD)
    note_card = next((card for card in b["state"]["cards"] if card["id"] == pin_data["cardId"]), None)
    assert note_card is not None
    assert note_card["kind"] == "note"
    assert note_card["citations"] == [{"fileId": fid, "row": row_no}]

    # Promote to I1 observation draft
    prom = c.post(f"/api/cases/{CASE}/annotations/{ann_id}/promote", headers=auth(IO_LEAD), json={"target": "finding"})
    assert prom.status_code == 200, prom.text
    prom_data = prom.json()
    assert prom_data["target"] == "finding"
    f_list = outcome.list_(CASE)
    draft = next((x for x in f_list if x["id"] == prom_data["findingId"]), None)
    assert draft is not None
    assert draft["status"] == "observation"
    assert draft["source"] == f"margin:/cases/{CASE}/analysis/relay"
    assert any(
        f["cite"]["file_id"] == fid and f["cite"]["line"] == row_no
        for f in draft["facts"]
    )
    rows = outcome.cited_rows(CASE, draft["facts"])
    assert any(int(rw["line"]) == row_no for rw in rows)

    # Uncited annotation cannot promote to finding draft
    uncited = c.post(
        f"/api/cases/{CASE}/annotations",
        headers=auth(IO_LEAD),
        json={
            "routeCode": "F1",
            "routeUrl": f"/cases/{CASE}/analysis",
            "targetAnchor": {
                "kind": "chart-mark",
                "selectorKey": "hub-start:shared",
                "label": "Shared hub",
                "citations": [],
            },
            "noteText": "Check hub distribution",
            "showLeaderLine": False,
        },
    )
    assert uncited.status_code == 200
    bad_prom = c.post(
        f"/api/cases/{CASE}/annotations/{uncited.json()['id']}/promote",
        headers=auth(IO_LEAD),
        json={"target": "finding"},
    )
    assert bad_prom.status_code == 400

    # Patch + Delete to record every audit event kind, then verify SHA-256 hash chain
    assert c.patch(f"/api/cases/{CASE}/annotations/{ann_id}", headers=auth(IO_LEAD), json={"noteText": "Checked relay"}).status_code == 200
    assert c.delete(f"/api/cases/{CASE}/annotations/{ann_id}", headers=auth(IO_LEAD)).status_code == 200

    assert auditlog.verify_chain() is True
    events = {e["event"] for e in auditlog.events("annotation.") if e.get("case") == CASE}
    for expected in ("annotation.created", "annotation.updated", "annotation.promoted", "annotation.deleted"):
        assert expected in events
