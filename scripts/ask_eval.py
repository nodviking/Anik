"""Ask evaluation (item 3.7): the 40 questions of backend/tests/ask_eval.json on the synthetic demo case, with the model
and without it (rules only). A question is answered right when the analysis chosen is one the question allows and,
when it names a value, a cited fact holds it. An unanswerable question is right only when it gets no fact at all.

    backend/.venv/bin/python scripts/ask_eval.py [--rules-only] [--scale 0.3] [--provider ollama|groq]
Seeds the demo case once in ~/Library/Caches/anik-ask-eval (or ANIK_STATE_DIR). The model is the one chosen in
Preferences (local Ollama or Groq); only the questions are sent to it. Writes artifacts/ai_eval/ask_eval.json.
"""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault("ANIK_STATE_DIR", str(Path.home() / "Library" / "Caches" / "anik-ask-eval"))
os.environ.setdefault("ANIK_DEMO_SEED", "0")
sys.path.insert(0, str(ROOT / "backend"))

from app.ingest import assist, demo  # noqa: E402

EVAL = json.loads((ROOT / "backend" / "tests" / "ask_eval.json").read_text())


def right(item: dict, r: dict) -> bool:
    if item.get("unanswerable"):
        return not r["facts"] and r["intent"] in ("nodata", "refuse", "cannot")
    if r["intent"] not in item["intent"] or not r["facts"] or not all(f.get("cite") for f in r["facts"]):
        return False
    want = item.get("contains")
    return not want or any(want in f["text"] or want == (f["cite"] or {}).get("number") for f in r["facts"])


def run(use_model: bool, pace_s: float = 0.0) -> dict:
    out, t0 = [], time.time()
    for it in EVAL["questions"]:
        if pace_s:
            time.sleep(pace_s)  # Groq's free tier allows about 30 requests a minute
        t = time.time()
        r = assist.ask(EVAL["case"], it["q"], {}, use_model=use_model)
        ok = right(it, r)
        out.append({"q": it["q"], "lang": it["lang"], "ok": ok, "intent": r["intent"], "by": r["routed_by"].get("by"), "facts": len(r["facts"]),
                    "ms": round((time.time() - t) * 1000), "error": r["routed_by"].get("model_error")})
        print(f"{'PASS' if ok else 'FAIL'} {r['intent']:12} {r['routed_by'].get('by'):6} {it['q']}")
    n = len(out)
    un = [x for x, it in zip(out, EVAL["questions"], strict=True) if it.get("unanswerable")]
    return {"accuracy": round(100 * sum(x["ok"] for x in out) / n, 1), "right": sum(x["ok"] for x in out), "questions": n,
            "unanswerable_refused": f"{sum(x['ok'] for x in un)} of {len(un)}", "routed_by_model": sum(x["by"] == "model" for x in out),
            "seconds": round(time.time() - t0, 1), "median_ms": sorted(x["ms"] for x in out)[n // 2], "results": out}


def main() -> int:
    scale = float(sys.argv[sys.argv.index("--scale") + 1]) if "--scale" in sys.argv else 0.3
    demo.seed(scale)
    res = {"rules": run(False)}
    if "--rules-only" not in sys.argv:
        from app.ai import provider
        if "--provider" in sys.argv:  # a temporary settings file: the officer's own choice is not changed
            import tempfile
            want = sys.argv[sys.argv.index("--provider") + 1]
            key = provider.load().get("groq_key")
            provider.SETTINGS = Path(tempfile.mkdtemp()) / "ai-settings.json"  # never the officer's own file
            provider._cache = None
            provider.save(want, key if want == "groq" else None)
        which = provider.load()["provider"]
        res["model"] = run(True, 2.2 if which == "groq" else 0.0)
        res["model"]["provider"] = which
    for k, v in res.items():
        print(f"{k}: {v['right']} of {v['questions']} right ({v['accuracy']}%), unanswerable refused {v['unanswerable_refused']}, "
              f"routed by the model {v.get('routed_by_model')}, median {v['median_ms']} ms")
    (ROOT / "artifacts" / "ai_eval").mkdir(parents=True, exist_ok=True)
    (ROOT / "artifacts" / "ai_eval" / "ask_eval.json").write_text(json.dumps({"at": time.strftime("%Y-%m-%d %H:%M"), **res}, indent=1, ensure_ascii=False))
    ok = res["rules"]["accuracy"] >= 60 and res["rules"]["unanswerable_refused"].split()[0] == res["rules"]["unanswerable_refused"].split()[-1]
    if "model" in res:
        ok = ok and res["model"]["accuracy"] >= 90 and res["model"]["unanswerable_refused"].split()[0] == res["model"]["unanswerable_refused"].split()[-1]
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
