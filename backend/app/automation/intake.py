"""Automatic intake: a file placed in a case's intake folder goes through the same steps as Add evidence.

SHA-256 at intake, write-once original, hash again after the copy, header fingerprint against the saved operator
formats, date order checked against the format, duplicate hash check, rows parsed with file and row kept, then a new
dataset version. Nothing is guessed: an unknown layout, dates that contradict the saved format, or a duplicate hash
waits in Evidence and the lead IO gets an Inbox item.
"""

from __future__ import annotations

import os
import shutil
import time
from pathlib import Path
from typing import Any

from .. import state
from ..analytics import ps03
from ..auditlog import audit
from ..auth.officers import LEAD_IO
from ..jobs import runner, worker
from . import casestore as cs
from . import items, settings

STATION = os.environ.get("ANIK_STATION", "STN-JPR-DESK-04")
SETTLE_S = 1.0  # a file must be unchanged this long before it is taken (it may still be copying)


def pending(case_id: str) -> list[Path]:
    d = cs.intake_dir(case_id)
    now = time.time()
    return sorted(p for p in d.iterdir() if p.is_file() and not p.name.startswith(".") and not p.name.endswith(".part") and now - p.stat().st_mtime >= SETTLE_S)


@worker.hook("intake.poll", every_s=5.0)
def poll() -> int:
    """Queues one intake job per settled new file in every case's intake folder."""
    n = 0
    root = cs.intake_root()
    cases = set(LEAD_IO) | {p.name for p in root.iterdir() if p.is_dir() and not p.name.startswith(("_", "."))}
    for case_id in sorted(cases):
        if not settings.enabled(case_id, "intake"):
            continue
        for p in pending(case_id):
            st = p.stat()
            sha = cs.sha256_file(p)
            lead = LEAD_IO.get(case_id)
            if not lead:
                continue
            runner.enqueue("intake.file", on_behalf=lead, trigger=f"new file in the intake folder: {p.name}", case_id=case_id,
                           inputs={"path": str(p), "name": p.name, "sha256": sha, "size": st.st_size, "seen_at": time.time(), "placed_by": f"intake folder {p.parent}", "station": STATION},
                           key=f"intake:{case_id}:{sha}:{p.name}:{st.st_size}:{st.st_mtime_ns}")
            n += 1
    return n


def _move_done(p: Path) -> None:
    done = p.parent / ".processed"
    done.mkdir(exist_ok=True)
    if p.exists():
        shutil.move(str(p), done / f"{int(time.time() * 1000)}_{p.name}")


@runner.register("intake.file", "Import a file from the intake folder", timeout_s=120, max_attempts=2)
def intake_file(ctx: runner.JobCtx) -> dict[str, Any]:
    case_id, i = ctx.case_id or "", ctx.inputs
    manual = bool(i.get("manual"))  # added by an officer in Evidence, Add evidence: the officer chose to import it
    if not manual and not settings.enabled(case_id, "intake"):
        raise runner.Skip("Automatic intake is off or paused for this case.")
    src = Path(i["path"])
    if not src.exists():
        raise runner.Skip("The file is no longer in the intake folder.")
    where = "Added through Add evidence" if manual else "Placed in the intake folder"
    sha_now = cs.sha256_file(src)
    if sha_now != i["sha256"]:
        raise RuntimeError("The file changed after it was seen; it will be taken again when it settles.")
    stored = cs.keep_original(case_id, src, sha_now)
    stored_sha = cs.sha256_file(stored)
    seen = float(i["seen_at"])
    custody = [
        {"at": seen, "by": i["placed_by"], "what": f"{where} on station {i['station']}", "hashOk": True},
        {"at": seen, "by": ctx.actor(), "what": f"SHA-256 at intake {sha_now}", "hashOk": True},
        {"at": time.time(), "by": ctx.actor(), "what": f"Write-once copy kept; SHA-256 again {stored_sha}", "hashOk": stored_sha == sha_now},
    ]
    if stored_sha != sha_now:
        raise RuntimeError("The write-once copy does not match the file in the intake folder.")
    base = {"sha256": sha_now, "name": i["name"], "size": i["size"], "path": str(stored), "seen_at": seen, "placed_by": f"{i['placed_by']}, station {i['station']}", "job_id": ctx.job["id"]}
    lead = LEAD_IO.get(case_id, ctx.officer.id)

    dup = state.one("SELECT name, status FROM originals WHERE case_id = ? AND sha256 = ? AND status != ? ORDER BY seen_at LIMIT 1", (case_id, sha_now, cs.DUPLICATE))
    if dup:
        cs.record(case_id, **base, status=cs.DUPLICATE, duplicate_of=dup["name"], reason=f"Same SHA-256 as {dup['name']}; not imported again.",
                  custody=[*custody, {"at": time.time(), "by": ctx.actor(), "what": f"Held: duplicate of {dup['name']}", "hashOk": True}])
        _held(ctx, case_id, lead, i["name"], f"{i['name']} is a duplicate of {dup['name']}. It was not imported again.", "duplicate")
        _move_done(src)
        return {"status": cs.DUPLICATE, "duplicate_of": dup["name"], "sha256": sha_now}

    text = stored.read_text(encoding="utf-8", errors="replace")
    fmt = ps03.detect(text)
    if fmt is None:
        cs.record(case_id, **base, status=cs.NEEDS_MAPPING, reason="The layout matches no saved operator format. Map its columns in Add evidence.",
                  custody=[*custody, {"at": time.time(), "by": ctx.actor(), "what": "Held: layout matches no saved operator format", "hashOk": True}])
        _held(ctx, case_id, lead, i["name"], f"{i['name']} waits for your mapping: its layout matches no saved operator format.", "mapping")
        _move_done(src)
        return {"status": cs.NEEDS_MAPPING, "sha256": sha_now}
    readings = ps03.date_readings(stored)
    if readings == ["MDY"]:  # the saved formats are day first; dates that only read month first contradict the format
        cs.record(case_id, **base, status=cs.AMBIGUOUS, operator=fmt[0], req=fmt[1], reason="Its dates read month first, but the saved format is day first. Choose the date order.",
                  custody=[*custody, {"at": time.time(), "by": ctx.actor(), "what": "Held: date order contradicts the saved format", "hashOk": True}])
        _held(ctx, case_id, lead, i["name"], f"{i['name']} waits for you: its dates contradict the saved {fmt[0]} format. Choose the date order.", "dates")
        _move_done(src)
        return {"status": cs.AMBIGUOUS, "sha256": sha_now, "readings": readings}

    rows = ps03._rows(stored)
    cs.record(case_id, **base, status=cs.IMPORTED, operator=fmt[0], req=fmt[1], rows=len(rows), damaged=int(any(r["damaged"] for r in rows)),
              custody=[*custody, {"at": time.time(), "by": ctx.actor(), "what": f"Imported{'' if manual else ' automatically'}: {fmt[0]} by {fmt[1]}, {len(rows)} rows, each keeping file and row", "hashOk": True}])
    v = cs.new_version(case_id, f"{'Add evidence' if manual else 'intake'} of {i['name']}", ctx.job["id"])
    cs.update(case_id, sha_now, seen, dataset_version=v["version"])
    audit(ctx.actor(), "evidence.intake.imported", None, case=case_id, job=ctx.job["id"], file=i["name"], sha256=sha_now, rows=len(rows), dataset_version=v["version"])
    _move_done(src)
    queued = after_new_version(case_id, v["version"], ctx.officer.id, f"dataset version {v['version']} from {i['name']}")
    return {"status": cs.IMPORTED, "sha256": sha_now, "operator": fmt[0], "request": fmt[1], "rows": len(rows), "dataset_version": v["version"], "queued": queued}


def after_new_version(case_id: str, v: int, on_behalf: str, why: str) -> list[str]:
    """Queues the work that follows every new dataset version (manual or automatic). One job per version and kind."""
    out = []
    for t in ("case.refresh", "watchlist.check"):
        if t in runner.TYPES:
            out.append(runner.enqueue(t, on_behalf=on_behalf, trigger=why, case_id=case_id, inputs={"version": v}, key=f"{t}:{case_id}:v{v}")["id"])
    return out


def _held(ctx: runner.JobCtx, case_id: str, lead: str, name: str, text: str, why: str) -> None:
    audit(ctx.actor(), "evidence.intake.held", None, case=case_id, job=ctx.job["id"], file=name, why=why)
    items.deliver(lead, kind="intake.held", category="Data", case_id=case_id, title=text, href=f"/cases/{case_id}/evidence?tab=intake", action="Open Evidence",
                  job_id=ctx.job["id"], body={"file": name, "why": why})


def resolve(case_id: str, sha: str, seen_at: float, action: str, by: str) -> dict[str, Any]:
    """A person's decision on a held file: import it with the saved day-first order, or dismiss it. Audited."""
    r = state.one("SELECT * FROM originals WHERE case_id = ? AND sha256 = ? AND seen_at = ?", (case_id, sha, seen_at))
    if not r:
        raise KeyError("No such held file.")
    if action == "import_day_first":
        if r["status"] != cs.AMBIGUOUS:
            raise ValueError("Only a file held for its date order can be imported this way.")
        rows = ps03._rows(Path(r["path"]))
        cs.update(case_id, sha, seen_at, status=cs.IMPORTED, rows=len(rows), reason=f"Day first order chosen by {by}")
        v = cs.new_version(case_id, f"{by} chose the date order of {r['name']}", None)
        cs.update(case_id, sha, seen_at, dataset_version=v["version"])
        audit(by, "evidence.intake.resolved", None, case=case_id, file=r["name"], decision="day first", dataset_version=v["version"])
        after_new_version(case_id, v["version"], by, f"dataset version {v['version']} after {by} chose the date order")
        return {"status": cs.IMPORTED, "dataset_version": v["version"]}
    if action == "dismiss":
        cs.update(case_id, sha, seen_at, reason=(r["reason"] or "") + f" Dismissed by {by}.")
        audit(by, "evidence.intake.dismissed", None, case=case_id, file=r["name"], status=r["status"])
        return {"status": r["status"], "dismissed": True}
    raise ValueError("Choose import_day_first or dismiss.")


def seed_training(case_id: str = "CR-2026-0214", hold_back: tuple[str, ...] = ()) -> dict[str, Any] | None:
    """Training seed: the shipped PS03 operator files become dataset version 1 of the case, so automation starts from
    the same data the page shows. hold_back keeps named files out (for the demo, which drops them into intake)."""
    if cs.latest_version(case_id):
        return None
    now = time.time()
    for p in (Path(x) for x in ps03.default_files()):
        if p.name in hold_back:
            continue
        sha = cs.sha256_file(p)
        stored = cs.keep_original(case_id, p, sha)
        fmt = ps03.detect(p.read_text(encoding="utf-8", errors="replace")) or ("", "")
        cs.record(case_id, sha256=sha, name=p.name, size=p.stat().st_size, path=str(stored), status=cs.IMPORTED, operator=fmt[0], req=fmt[1], rows=None, damaged=None,
                  seen_at=now, placed_by="training seed (data/ps03)", custody=[{"at": now, "by": "Training seed", "what": f"Copied from data/ps03; SHA-256 {sha}", "hashOk": True}])
    v = cs.new_version(case_id, "training seed", None)
    state.execute("UPDATE originals SET dataset_version = ? WHERE case_id = ? AND dataset_version IS NULL", (v["version"], case_id))
    audit("Automation", "dataset.seeded", None, case=case_id, dataset_version=v["version"], files=len(v["files"]))
    return v
