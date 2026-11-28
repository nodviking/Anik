"""Routing score for v5 Ask: 15 varied questions (English, Hindi, Hinglish, unusual wording, typos, relative dates)
routed with the model off (rules), with the local Ollama model, and with Groq when a key is stored.

    backend/.venv/bin/python scripts/v5_route_eval.py [rules,ollama,groq]
Builds a throw-away case from data/synthetic_v5 in a temporary state folder. A question routes correctly when the
analysis is the expected one and the expected parameters were found; the answer must also hold cited facts (or say
the data does not show this, for the questions that expect that). Writes artifacts/ai_eval/v5_routing.json.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
os.environ["ANIK_STATE_DIR"] = tempfile.mkdtemp(prefix="anik-route-")
os.environ["ANIK_AUTOMATION"] = "0"
sys.path.insert(0, str(ROOT / "backend"))

from app.ai import provider  # noqa: E402
from app.ingest import assist, store  # noqa: E402

SYN = ROOT / "data" / "synthetic_v5"
EX = json.loads((SYN / "manifest.json").read_text())["expect"]
SA, SJ, SV = EX["subjects"]["SA"], EX["subjects"]["SJ"], EX["subjects"]["SV"]
C1, C2 = EX["common_all"], EX["common_sa_sj"]

# (question, expected analysis, expected parameters, answer kind: "facts" or "nodata" or "guard")
QUESTIONS: list[tuple[str, str, dict[str, Any], str]] = [
    (f"Who did {SA} talk to the most?", "contacts", {"subject": SA}, "facts"),
    (f"How many times did {SA} and {C2} speak, and when was the first call?", "between", {"subject": SA, "other": C2}, "facts"),
    ("Is there any number that all our suspects keep calling?", "common", {}, "facts"),
    (f"Which number did {SA} ring late at night?", "night", {"subject": SA}, "facts"),
    (f"Trace the movement of {SA} across towers on 20-07-2026", "locations", {"subject": SA}, "facts"),
    (f"{SJ} ने फ़ोन कब बदला?", "devices", {"subject": SJ}, "facts"),
    (f"{SA} रात में किससे बात करता है?", "night", {"subject": SA}, "facts"),
    ("संदिग्धों के साझा नंबर कौन से हैं?", "common", {}, "facts"),
    (f"{SV} pichle hafte kahan kahan gaya tha", "locations", {"subject": SV, "from_date": True}, "facts"),
    (f"bhai {SA} ka sabse zyada baat kisse hoti hai", "contacts", {"subject": SA}, "facts"),
    (f"who usd ip {EX['lookup']['ip']} port {EX['lookup']['port']} on 20-07-2026 10:15:30", "ipdr_lookup", {"ip": EX["lookup"]["ip"], "port": EX["lookup"]["port"]}, "facts"),
    ("which apps or services do the internet sessions show", "services", {}, "facts"),
    (f"any phone swaps or imie changes for {SJ} last week?", "devices", {"subject": SJ, "from_date": True}, "nodata"),
    ("Anything odd in the records, like the phone going quiet for days?", "patterns", {}, "any"),  # the synthetic data has no quiet days: either answer is right
    ("What was the weather in Jaipur on the day of the hand over?", "nodata", {}, "nodata"),
]


def build_case() -> str:
    case = "EVAL-0001"
    store.create_case(case, "Routing evaluation", "RJ-CYB-2290", {})
    for p in sorted(SYN.glob("*.csv")):
        store.new_file(case, p.name, p, hashlib.sha256(p.read_bytes()).hexdigest(), "RJ-CYB-2290", wait=True)
    return case


def check(q: tuple[str, str, dict[str, Any], str], intent: str, params: dict[str, Any], ans: dict[str, Any]) -> tuple[bool, str]:
    text, want, want_p, kind = q
    if intent != want:
        return False, f"routed to {intent}, expected {want}"
    for k, v in want_p.items():
        if v is True and not params.get(k):
            return False, f"no {k}"
        if v is not True and str(params.get(k)) != str(v):
            return False, f"{k}={params.get(k)!r}, expected {v!r}"
    if kind == "facts" and not (ans["facts"] and all(f["cite"].get("file") for f in ans["facts"])):
        return False, "no cited facts"
    if kind == "nodata" and ans["facts"]:
        return False, "answered where the data does not show it"
    return True, "ok"


def main() -> None:
    modes = (sys.argv[1] if len(sys.argv) > 1 else "rules,ollama,groq").split(",")
    case = build_case()
    stored = provider.load()
    out: dict[str, Any] = {"questions": [q[0] for q in QUESTIONS], "modes": {}}
    for mode in modes:
        if mode == "groq" and not stored["groq_key"]:
            print("groq: no key stored, skipped")
            continue
        if mode != "rules":
            provider._cache = {"provider": mode, "groq_key": stored["groq_key"]}  # this run only; the settings file is not changed
        rows, ok, fell = [], 0, 0
        t0 = time.time()
        for q in QUESTIONS:
            ans = assist.ask(case, q[0], {}, use_model=mode != "rules")
            how = ans["routed_by"]
            good, why = check(q, ans["intent"], ans["params"], ans)
            fell += how.get("by") == "rules" and mode != "rules"
            ok += good
            rows.append({"q": q[0], "want": q[1], "got": ans["intent"], "params": ans["params"], "by": ans["routed_by"].get("by"), "ok": good, "why": why})
            print(f"{mode:6} {'PASS' if good else 'FAIL'} {ans['intent']:12} by {ans['routed_by'].get('by'):5} {why:40} {q[0][:70]}")
        out["modes"][mode] = {"correct": ok, "of": len(QUESTIONS), "fell_back_to_rules": fell, "seconds": round(time.time() - t0, 1), "rows": rows}
        print(f"{mode}: {ok} of {len(QUESTIONS)} routed correctly ({fell} fell back to the rules)\n")
    provider._cache = None
    (ROOT / "artifacts" / "ai_eval").mkdir(parents=True, exist_ok=True)
    (ROOT / "artifacts" / "ai_eval" / "v5_routing.json").write_text(json.dumps(out, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()
