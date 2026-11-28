"""Run the AI evaluation set (60 questions plus the 7 PS03 IO questions) against the local model and the router.

    cd backend && .venv/bin/python -m tests.ai_eval.run_eval [--out ../artifacts/ai_eval]

For every question it records:
- model: the choice of qwen3:8b alone (no guard, no fallback), and its time;
- pipeline: what POST /api/cases/{case}/ask actually did (guard, then the model, then the router on failure), and
  the full answer time including the tool run;
- router: the rule based fallback's choice.
Tool-choice accuracy counts tool questions; refusals count the "refuse" and "cannot" questions.
"""

from __future__ import annotations

import argparse
import json
import statistics
import time
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app.ai import assistant
from app.main import app
from tests.helpers import auth

QS: list[dict[str, Any]] = json.loads((Path(__file__).parent / "questions.json").read_text())
OFFICER = auth("RJ-CYB-2231")
REFUSAL = ("refuse", "cannot")


def pipeline_choice(r: dict[str, Any]) -> str:
    return str(r["tool"]) if r["kind"] == "answer" else str(r["kind"])


def score(rows: list[dict[str, Any]], key: str) -> dict[str, Any]:
    tools = [r for r in rows if r["expect"] not in REFUSAL]
    refs = [r for r in rows if r["expect"] in REFUSAL]
    ok_t = sum(r[key] == r["expect"] for r in tools)
    ok_r = sum(r[key] == r["expect"] for r in refs)
    if not tools:
        return {"tool_choice": "0/0", "refusals": f"{ok_r}/{len(refs)}"}
    by_lang = {lg: f"{sum(r[key] == r['expect'] for r in tools if r['lang'] == lg)}/{sum(r['lang'] == lg for r in tools)}" for lg in ("en", "hi", "hinglish")}
    return {"tool_choice": f"{ok_t}/{len(tools)}", "tool_choice_pct": round(100 * ok_t / len(tools), 1), "tool_choice_by_lang": by_lang,
            "refusals": f"{ok_r}/{len(refs)}", "refusals_pct": round(100 * ok_r / len(refs), 1) if refs else None,
            "false_refusals": sum(r[key] in REFUSAL for r in tools), "release_rule_met": len(tools) > 0 and ok_t / len(tools) >= 0.95 and ok_r == len(refs)}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(Path(__file__).resolve().parents[3] / "artifacts" / "ai_eval"))
    args = ap.parse_args()
    st = assistant.model_status(0)
    if st["mode"] != "model":
        raise SystemExit(f"Ollama or {assistant.MODEL} is not available: {st}")
    c = TestClient(app)
    t0 = time.perf_counter()
    cold = assistant.select_tool("CR-2026-0142", "Who did A contact most?")  # loads the model; reported, not scored
    cold_ms = round((time.perf_counter() - t0) * 1000)
    rows: list[dict[str, Any]] = []
    for i, x in enumerate(QS, 1):
        try:
            m = assistant.select_tool(x["case"], x["q"])
            model, model_ms, slots = m["choice"], m["ms"], m["slots"]
        except Exception as e:  # noqa: BLE001 - recorded as a miss
            model, model_ms, slots = f"error: {type(e).__name__}", None, {}
        t1 = time.perf_counter()
        resp = c.post(f"/api/cases/{x['case']}/ask", json={"question": x["q"], "use_model": True}, headers=OFFICER)
        ask_ms = round((time.perf_counter() - t1) * 1000)
        r = resp.json() if resp.status_code == 200 else {"kind": f"http {resp.status_code}", "chosen_by": "", "mode": ""}
        rt, rp = assistant.route(x["q"])
        router = rt or ("refuse" if rp == "guilt" else "cannot" if rp == "missing" else "clarify")
        rows.append({"n": i, "lang": x["lang"], "case": x["case"], "q": x["q"], "expect": x["expect"], "model": model, "slots": slots, "model_ms": model_ms,
                     "pipeline": pipeline_choice(r) if resp.status_code == 200 else r["kind"], "chosen_by": r.get("chosen_by"), "mode": r.get("mode"),
                     "slot_error": r.get("slot_error"), "model_error": r.get("model_error"), "answer_ms": ask_ms, "router": router})
        print(f"{i:2d} {'ok ' if rows[-1]['model'] == x['expect'] else 'MISS'} model={model:18s} pipe={rows[-1]['pipeline']:18s} {ask_ms:5d} ms  {x['q'][:60]}", flush=True)
    ms = [r["model_ms"] for r in rows if r["model_ms"] is not None]
    ans = [r["answer_ms"] for r in rows]
    ps03 = [r for r in rows if r["case"] == "CR-2026-0214"]
    report = {
        "at": time.strftime("%Y-%m-%d %H:%M:%S"), "model": assistant.MODEL, "ollama": st.get("version"), "think": False, "keep_alive": assistant.KEEP_ALIVE, "questions": len(rows),
        "cold_load_ms": cold_ms, "cold_load_ollama_ms": cold["load_ms"],
        "model_alone": score(rows, "model"), "pipeline": score(rows, "pipeline"), "router": score(rows, "router"),
        "ps03_only": {"model": score(ps03, "model") if ps03 else None, "pipeline": score(ps03, "pipeline") if ps03 else None},
        "timing_ms": {"tool_choice_mean": round(statistics.mean(ms)), "tool_choice_median": round(statistics.median(ms)), "tool_choice_p95": round(sorted(ms)[int(0.95 * (len(ms) - 1))]),
                      "answer_mean": round(statistics.mean(ans)), "answer_median": round(statistics.median(ans)), "answer_max": max(ans)},
        "pipeline_fell_back": sum(r["chosen_by"] == "router" for r in rows), "guarded": sum(r["chosen_by"] == "guard" for r in rows),
        "misses": [{k: r[k] for k in ("n", "lang", "case", "q", "expect", "model", "pipeline", "chosen_by", "slots")} for r in rows if r["model"] != r["expect"] or r["pipeline"] != r["expect"]],
        "rows": rows,
    }
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "latest.json").write_text(json.dumps(report, indent=1, ensure_ascii=False, default=str))
    print(json.dumps({k: v for k, v in report.items() if k not in ("rows", "misses")}, indent=1))
    print(f"misses: {len(report['misses'])}; written to {out / 'latest.json'}")


if __name__ == "__main__":
    main()
