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

When the unit server or Ollama is down, Ask uses the rule-based router and the answer's Method line says so. Running `npm run dev` alone starts only the web app, with the in-page server and no model.

Or as a container on a unit server (no internet needed at runtime):

```
docker compose up --build    # http://localhost:8080
```

### Training accounts

Password for every account: `Anik@2026`. The second-factor step shows the current training code.

| Officer ID | Person | Role |
|---|---|---|
| RJ-CYB-2231 | Insp. Rajveer Shekhawat | Investigating Officer, lead IO of CR-2026-0214 |
| RJ-CYB-2417 | SI M. Choudhary | Investigating Officer, co-investigator |
| RJ-CYB-3058 | HC Pooja Meena | Analyst |
| RJ-CYB-1102 | ACP Sunita Meena | Supervisor (security key) |
| RJ-CYB-1187 | DSP Arvind Singh | Second supervisor, for four-eyes approvals |
| RJ-CYB-2690 | SI Amit Rathore | Administrator (no case data) |
| RJ-LGL-0412 | Sh. R. K. Bhatia | Legal reviewer |
| RJ-AUD-0207 | Insp. Vikram Joshi | Auditor (metadata only) |

## What is built

- **All 101 routes** at the exact paths of the route inventory, one module per route named by ID (`web/src/routes/C3-case-overview.tsx`), with the access list of each route enforced in the router and again in every API call. `web/src/routeTable.ts` is the inventory.
- **Shells**: top bar, global navigation, case strip and case navigation, account and admin shells, access layout, print layouts.
- **Component library** with a catalogue at `/dev/components` (development builds only).
- **Unit server module** (`web/src/server`), implementing the Chapter 41 API as functions:
  - Ingestion pipeline: SHA-256 in the browser (WebCrypto) and again on the "server" (independent implementation), both must match; write-once originals; header fingerprint matching against saved operator formats; column mapping with date-order ambiguity detection; E.164, IST, durations, call types, direction; quality checks (duplicates, invalid dates, missing and unknown cells, out of scope, IMEI check digit, impossible durations); versioned datasets; every record keeps file, row number and the original row text.
  - Named, versioned analytics queries (contacts, common, direct links, timeline, tower sequence, usual towers, co-location, device changes, IPDR match and destinations, patterns, most connected with prior record capped and shown separately, case summary, cross-case identifiers). The same functions feed analysis pages, the assistant, board drafting and reports.
  - Assistant orchestrator with the 17-tool catalogue, English, Hindi and Hinglish parsing, template answers whose figures come only from tool output, validators (citations required, numbers must appear in the tool result, conclusive words rejected), and the four refusal forms.
  - Board drafting per Chapter 16, typed instructions previewed before applying, versions, print with numbered sources; live merge between open windows through a Yjs document.
  - Hash-chained audit log `h_n = SHA-256(h_(n-1) || event_n)` with verification (P9), written by every action named in the route specifications.
- **Training seed**: the operator files of Section 5 are generated deterministically as real CSV and XLSX bytes and pass through the importer. Download them from any case: Evidence, tab "Data (sample files)", then drag them back into Add evidence files.

## v3 additions (27-11-2026)

- StoreEnv layout: icon rail, section panel, command palette (Ctrl K or /), bell, notes drawer (N). Eight case items in three groups.
- Analyse: Lead Hunter, CGNAT resolver, co-travel with replay and alerts, silent handover, dark calls, contact network on Cytoscape.
- Records: virtual table for 200,000 rows, filter bar, record drawer, Export dialog: CSV, XLSX with hashed header, PDF, JSON, Parquet, i2.
- Ask: fixed answer structure with key findings, evidence, why this data, method and limits; stricter validator with template fallback.
- Evidence board redesign; storyboard; Section 63 pack with hash recheck; case severity; device certificates.
- `backend/`: FastAPI, Polars and DuckDB analytics, tool registry, permission matrix, 60 question AI evaluation, mTLS test, no-egress check.

## v4 automation (28-11-2026)

Work an officer used to start by hand now starts on its own on the unit server and lands in the Inbox for review. Nothing automatic changes evidence, decides a finding or sends anything out of the case. See `docs/automation.md` (every automation, its trigger, its limits and how to turn it off), `docs/automation-plan.md` and the 3 minute demo in `docs/automation-demo.md` (`make demo-automation`).

- **Job runner** (`backend/app/jobs`): SQLite state through the standard library, retries with backoff, time limits, idempotency keys, cancel, crash recovery. Jobs run as "Automation, on behalf of" an officer, with that officer's roles. The audit chain is persisted and verified across restarts.
- **Intake** from `backend/data/intake/<case>/`: known formats import on their own; unknown layouts, contradicting dates and duplicates wait in Evidence. A parity test shows the Python and TypeScript parsers agree on all 29 PS03 files.
- **Refresh and What changed** after every dataset version; **briefing** on the Ask page; **watchlists** with alerts across cases; **enrichment** from versioned reference lists; **drafted requisitions**, never sent; **draft report and Section 63 hash recheck** after a person verifies.
- **Nightly checks** at 01:30 IST and a **daily digest** at 09:00; **controls** per case (Case settings, Automation) and for supervisors (Supervision, Automation).
- **Saathi**, the guide character: first-run walkthrough (replay from Help), tips, Ask states and empty states.
- Tests: golden automatic path against the oracle, runner, intake, refresh, briefing, watchlists, reference lists, drafts, reports, schedule, permissions by role, audit at 1,000 jobs, and end-to-end flows.

## Checks

```
make check              # typecheck, copy gate, ruff, mypy
make test               # web unit tests (76) and backend tests (60)
make egress             # no outbound network calls
node tools/axe.mjs      # accessibility, every route (dev server running)
node tools/perf.mjs     # performance budget
node tools/sweep.mjs    # screenshots and overflow check of every route
npm run verify          # typecheck, golden tests, copy gate
npm run check:flows     # end-to-end flows (dev server running)
npm run check:offline   # fails when any request leaves the app origin
```

- `src/server/golden.test.ts`: 22 tests reproducing every planted fact (shared number 110 / 90 / 64, pairwise shares, 16 direct contacts, the 14-10 tower sequence, Raja Park co-location 7 minutes apart, the IMEI change at 12-10 21:14, the IMSI change at 19-10 09:02, the 51-call burst, CGNAT attribution with port and time, 9 unknown-tower records, the CR-2026-0131 suggestion at 53), plus assistant tool choice, refusals and validators, board drafting and the audit chain.
- `tools/lint-copy.mjs`: no U+2013 or U+2014, no emoji, no exclamation marks in interface text, no marketing voice, no guilt wording, no "if ... then" sentences.
- First load: 205 KB of gzipped script. MapLibre, the spreadsheet reader and Yjs load only on the pages that need them.

## Design decisions

- **Colour**: StoreEnv language from the v3 build prompt: warm grey page `--bg`, white rounded blocks, ink pills and one orange accent. Every colour lives in `web/src/styles/tokens.css`; the copy gate fails on any colour literal elsewhere.
- **Layout language**: icon rail, section panel and content block, as in the StoreEnv settings screen. See `docs/display-principles.md`.
- **Motion**: quiet entrance fades, staggered list rows, side panel slide, line draw on drafted boards. Nothing loops or pulses. "Reduce motion" in Preferences, or the operating system setting, turns it all off.

## What this build does not include yet

Be clear about these before a pilot:

0. **Automation runs on the unit server only, beside the page's in-memory data.** Files added through Add evidence in the page do not create a unit server dataset version; drop them into the intake folder for automation. Findings, approvals and reports live in the page, so the digest does not count them and report updates are applied by the page from the job result. Patterns, co-location of two subjects, usual towers and the timeline are page-only queries and are not automated. IMSI and IP watchlist entries never hit yet (the unit server's parsed rows hold numbers and IMEIs; no IPDR in this case). See `docs/security/vapt-2026-11-28.md` before any pilot: officer identity is still a request header (F1) and most authorisation runs in the browser (F2).
1. **Most of the unit server still runs in the page.** The FastAPI service (`backend/`, `uvicorn app.main:app --port 8000`; Vite proxies `/api` to it) serves Ask tool choice, the PS03 case files with the manifest check, records, and the PS03 analyses; Data quality, Tower dumps and Handset and SIM changes show its figures beside the page's. Everything else (cases, boards, findings, reports, audit) still runs as the in-page module. PostgreSQL, MinIO and the job queue are not exercised.
2. **State is in memory and resets on a full page reload** to the training seed (the session survives). Navigation inside the app keeps all changes. This also satisfies "no record data in browser storage", but it is not persistence.
3. **The local model chooses the tool; it does not write answers.** With the FastAPI unit server and Ollama running (`qwen3:8b`, thinking off, keep alive 30m), Ask sends the question to `POST /api/cases/{id}/route`; the model picks the tool and its slots, and the composer writes the answer from tool output only, with the same validators. A guilt question is refused by a guard before the model. When the unit server, Ollama or the model is not reachable, the rule-based parser chooses and the answer says so. The model evaluation runs with `cd backend && .venv/bin/python -m tests.ai_eval.run_eval` and System health shows its last result.
4. **Authentication is simulated** on the training server: TOTP codes are real RFC 6238 codes from a derived secret, the security key step is a stand-in for WebAuthn, and there is no directory, TLS or key vault.
5. **Collaboration** on boards merges between windows of the same browser; there is no board sync service.
6. **Map** uses a simplified Jaipur base layer served by the app instead of vector tiles; labels are drawn as markers.
7. **Hindi**: navigation, shell and common labels are translated; page bodies are English. The assistant accepts Hindi and Hinglish and answers Hindi questions in Hindi.
8. **WCAG 2.2 AA** has not been formally audited. Keyboard paths exist for tables, inbox, board and map; contrast follows the tokens.
9. **Exports**: CSV, text and print-to-PDF are generated in the page; DOCX downloads are plain-text Word documents, not templated DOCX.
