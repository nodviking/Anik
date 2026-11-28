# ANIK

CDR and IPDR investigation workspace for cyber police officers. Built from `docs/ANIK_Product_IA_UX_Architecture_Spec.pdf`. All data is synthetic.

## Run it

```
make dev             # unit server on :8000 and the web app on http://localhost:5173, together
```

`make dev` needs `backend/.venv` (see `backend/pyproject.toml`) and `web/node_modules` (`cd web && npm install`).

**Local AI.** Ask chooses its tool with `qwen3:8b` on the local Ollama, through the unit server. Nothing leaves the machine.
- Install and start Ollama, then run `ollama pull qwen3:8b`.
- Check it with `make ai`. It prints the AI mode and routes one question through the model.
- The Ask page loads the model in the background when it opens, so the first answer does not wait about 15 seconds.

When Ollama is down, Ask routes questions with the built-in rules and says so. The web app needs the unit server: every case, file and answer comes from it.

Or as a container on a unit server (no internet needed at runtime):

```
docker compose up --build    # http://localhost:8080
```

### Training accounts

Password for every account: `Anik@2026`. The second-factor step shows the current training code.

| Officer ID | Person | Role |
|---|---|---|
| RJ-CYB-2231 | Insp. Rajveer Shekhawat | Investigating Officer, lead IO of the demo case CR-2026-0301 |
| RJ-CYB-2417 | SI M. Choudhary | Investigating Officer, co-investigator |
| RJ-CYB-3058 | HC Pooja Meena | Analyst |
| RJ-CYB-1102 | ACP Sunita Meena | Supervisor (security key) |
| RJ-CYB-1187 | DSP Arvind Singh | Second supervisor, for four-eyes approvals |
| RJ-CYB-2690 | SI Amit Rathore | Administrator (no case data) |
| RJ-LGL-0412 | Sh. R. K. Bhatia | Legal reviewer |
| RJ-AUD-0207 | Insp. Vikram Joshi | Auditor (metadata only) |

## What is in it

- **One product, one engine.** Every case lives on the unit server (`backend/app/ingest/`): files are imported through the
  layout registry (12 operator layouts, CSV and Excel), stored write-once with SHA-256, read into Parquet and queried with
  DuckDB. Records, Analyse, Ask, Findings and the report all read from there. There is no data inside the web page.
- **Demo case.** `CR-2026-0301`, "Online extortion with morphed photos, Ajmer", is synthetic (`seed/demo_story.py`) and is
  imported through the same importer when the unit server first starts (`scripts/seed_demo_case.py` does it by hand).
  The planted patterns are in `seed/demo_facts.json`; `scripts/seed_demo_case.py --check --ask` finds every one.
- **Ask** uses the model only to choose an analysis and its parameters; every fact in an answer comes from the rows and
  cites its file and line (`backend/app/ingest/assist.py`).
- **Security.** Signed, expiring sessions issued after password and second factor; roles per case on the unit server;
  every action in a hash-chained audit log, checked at start and every night with the backup (`backend/app/upkeep.py`).

## Checks

```
make check    # types, copy rules, the Hindi catalogue, ruff and mypy
make test     # web unit tests and backend tests
make egress   # no outbound connection while serving every endpoint
backend/.venv/bin/python scripts/vapt_retest.py    # with make dev running
```

The v6 report with every result is in `docs/v6-report.md`.
