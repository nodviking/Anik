"""B2 benchmarks on the synthetic big files (scripts/make_big_sample.py), in a state folder of their own.

    backend/.venv/bin/python scripts/v5_bench.py [bench_dir]
Measures: chunked upload and first preview (1 GB IPDR), full import of a 1 GB CDR, a 1 GB IPDR and the 5 GB CDR,
the Records page (first page and count) on the 5 GB case, and each analysis on about 50 million rows (the 5 GB
file's rows read twice, because the disk has no room for 10 GB of input). Prints JSON; writes artifacts/bench/v5.json.
"""

from __future__ import annotations

import json
import os
import shutil
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BENCH = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / "Library" / "Caches" / "anik-bench"  # outside any synced folder
STATE = BENCH / "state"
shutil.rmtree(STATE, ignore_errors=True)
os.environ["ANIK_STATE_DIR"] = str(STATE)
os.environ["ANIK_AUTOMATION"] = "0"
sys.path.insert(0, str(ROOT / "backend"))

from app.automation import casestore as cs  # noqa: E402
from app.ingest import analyses, query, store  # noqa: E402

CASE = "BENCH-0001"
OUT: dict[str, object] = {"machine": os.popen("sysctl -n machdep.cpu.brand_string").read().strip(), "memory_gb": round(int(os.popen("sysctl -n hw.memsize").read()) / 1024**3)}


def wait(fid: str) -> dict:
    while True:
        f = store.file(fid) or {}
        if f.get("status") not in ("queued", "reading", "detecting"):
            return f
        time.sleep(0.05)


def upload(path: Path) -> tuple[str, float, float]:
    """The page's protocol: start, 8 MB chunks in order (hashed while streaming), complete. Returns (file, upload s, preview s)."""
    t = time.time()
    u = store.start_upload(CASE, path.name, path.stat().st_size, "pending", "RJ-CYB-2290")
    with open(path, "rb") as f:
        n = 0
        while chunk := f.read(u["chunk"]):
            store.put_chunk(u["id"], n, chunk)
            n += 1
    t_up = time.time() - t
    t = time.time()
    rec = store.complete_upload(u["id"], "RJ-CYB-2290")
    return rec["id"], t_up, time.time() - t


def imported(fid: str, label: str, t0: float) -> None:
    f = wait(fid)
    q = f["quality"] or {}
    OUT[label] = {"status": f["status"], "rows": q.get("rows"), "import_s": round(time.time() - t0, 2), "engine_s": q.get("seconds"), "gb": round(f["size"] / 1024**3, 2)}
    print(label, OUT[label], flush=True)


def main() -> None:
    store.create_case(CASE, "Benchmark", "RJ-CYB-2290", {})
    big, ip = BENCH / "bench_airtel26_5gb.csv", BENCH / "bench_airtel28_1gb.csv"
    one = BENCH / "bench_airtel26_1gb.csv"  # the first 1 GB of the CDR, ending on a whole line
    with open(big, "rb") as r, open(one, "wb") as w:
        w.write(r.read(1024**3))
        w.write(r.readline())

    fid, t_up, t_prev = upload(ip)
    OUT["upload_1gb_ipdr"] = {"upload_s": round(t_up, 2), "first_preview_s": round(t_prev, 2), "preview_rows": len((store.file(fid) or {}).get("preview", {}).get("rows", []))}
    print("upload", OUT["upload_1gb_ipdr"], flush=True)
    imported(fid, "import_1gb_ipdr", time.time() - t_prev)

    for path, label in ((one, "import_1gb_cdr"), (big, "import_5gb_cdr")):
        t = time.time()
        sha = cs.sha256_file(path)
        t_sha = time.time() - t
        t = time.time()
        fid = store.new_file(CASE, path.name, path, sha, "RJ-CYB-2290", move=True)  # moved in: the disk has no room for a second 5 GB copy
        OUT[label + "_preview"] = {"first_preview_s": round(time.time() - t, 2), "sha256_s": round(t_sha, 2)}
        imported(fid, label, t)
        if label == "import_1gb_cdr":
            os.chmod((store.file(fid) or {})["original"], 0o644)
            store.state.execute("UPDATE v5_files SET excluded = 1 WHERE id = ?", (fid,))  # keep the 5 GB case to the 5 GB file and the IPDR

    s = query.Scope(CASE)
    rows_total = analyses.count(s)
    t = time.time()
    r = query.records(query.Scope(CASE), "normalised", 0, 100)
    OUT["records_open_s"] = round(time.time() - t, 2)
    t = time.time()
    query.records(query.Scope(CASE, files=[x["id"] for x in store.imported(CASE) if x["layout"] == "AIRTEL26"]), "original", 0, 100)
    OUT["records_original_s"] = round(time.time() - t, 2)
    t = time.time()
    query.records(query.Scope.of(CASE, {"night": "1", "direction": "OUT", "from": "01-03-2026", "to": "30-06-2026"}), "normalised", 500, 100, "-start")
    OUT["records_filtered_sorted_s"] = round(time.time() - t, 2)
    OUT["case_rows"] = rows_total
    OUT["records_total"] = r["total"]
    print("records", OUT["records_open_s"], OUT["records_original_s"], OUT["records_filtered_sorted_s"], rows_total, flush=True)

    cdr = next(x for x in store.imported(CASE) if x["layout"] == "AIRTEL26")
    twice = query.Scope(CASE, picked=[cdr, {**cdr, "id": cdr["id"]}])
    n50 = analyses.count(twice)
    OUT["analysis_rows"] = n50
    times = {}
    for name, kw in (("contacts", {}), ("common", {"subjects": ["7000100001", "7000100002", "7000100003"]}), ("network", {}), ("night", {}), ("ratio", {}), ("devices", {}),
                     ("locations", {"subject": "7000100001"}), ("patterns", {"subject": "7000100001"}), ("summary", {})):
        t = time.time()
        analyses.ANALYSES[name](query.Scope(CASE, picked=twice.picked), **kw)
        times[name] = round(time.time() - t, 2)
        print(name, times[name], flush=True)
    ipf = next(x for x in store.imported(CASE) if x["layout"] == "AIRTEL28")
    t = time.time()
    analyses.ipdr_lookup(query.Scope(CASE, picked=[ipf]), "106.0.10.10", None, "2026-01-05 10:00:00")
    times["ipdr_lookup_1gb"] = round(time.time() - t, 2)
    t = time.time()
    analyses.cgnat(query.Scope(CASE, picked=[ipf]))
    times["cgnat_1gb"] = round(time.time() - t, 2)
    OUT["analyses_s"] = times
    (ROOT / "artifacts" / "bench").mkdir(parents=True, exist_ok=True)
    (ROOT / "artifacts" / "bench" / "v5.json").write_text(json.dumps(OUT, indent=1))
    print(json.dumps(OUT, indent=1))
    for f in store.files(CASE):  # put the 5 GB input back for the next run; drop the 1 GB cut
        o = Path(f["original"])
        os.chmod(o, 0o644)
        if f["name"] == big.name:
            shutil.move(str(o), big)
    shutil.rmtree(STATE, ignore_errors=True)


if __name__ == "__main__":
    main()
