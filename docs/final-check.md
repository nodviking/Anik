# ANIK final check (29-11-2026)

Branch `ui/v5`, tag `v1.0-submission`. Safety branch `submission-safety` holds the owner's work as found
(commit `wip: owner features before final pass`).

## Decisions taken without asking

- Step 1 (green UI): most of the restore was already in the owner's staged work. Tokens, Saathi, A1, A2 and C1 match
  `a887f83` exactly. Shells and B1 are the `a887f83` versions plus the owner's Boards links and a title truncation.
  `v6.css`, its import and `v5/workspace.tsx` are deleted. The owner's newer analysis, records and map code is kept;
  it is built on the green components.
- Records: choosing one operator or one file now opens "As received" by default (the brief says these views show the
  original columns). "Normalised" is one click away. The pager (Previous / Next, "Rows 1 to 100 of N") was missing
  from the owner's rework and is back.
- `web/tools/v5-flows.mjs`: Excel export moved into the "More actions" menu, so the flow test now opens that menu. The
  app was right and the test was out of date. No test was deleted.
- Report PDF: findings are numbered (1, 2, ...) and the internal finding ID no longer shows. The Excel sheet does the
  same. Cited rows in the PDF are capped at 50, with "See the Excel report for all rows".
- Screenshots: the 150 older shots in `ss/` were left as they are. New shots of the demo case are in `ss/final/`
  (synthetic data, lead IO RJ-CYB-2231, no console errors).

## Step 2 items

| # | Item | Status |
|---|------|--------|
| 1 | Sign in, second factor, sign out, language switch | Works (flow test). Session expiry: not re-tested in this pass |
| 2 | Home | Works (screenshot `ss/final/00`) |
| 3 | Cases: list, new case wizard saves, open case | Works (flow test creates and opens a case) |
| 4 | Upload: chunked, custody fields, validation report | Works (18 of 18 files, custody recorded). Duplicate and damaged-spreadsheet warnings: not re-tested in this pass |
| 5 | Records: normalised, as received, row detail, export | Fixed (pager restored, as received by default). All 4 operators match the source headers; one line matched the source byte for byte; CSV and Excel export work |
| 6 | Analyse: contacts, common, devices, night, IPDR, compare | Works for both All files and one file. IPDR lookup by IP, port and time works |
| 7 | Map | Works: stops in order, tiles load offline, no console errors. Fixed: the missing-tiles and missing-fonts messages now read "Map background not installed..." in English and Hindi. Known issue: the Stops header count (300) and "first 200 of N transitions" don't match; the map snapshot isn't embedded in the PDF yet (Export map prints the view) |
| 8 | Ask | Works: 8 of 8 questions in English, Hindi and Hinglish gave cited answers that opened the right row; the unanswerable question was refused. Rule-based fallback covered by `scripts/ask_eval.py` (40 of 40 earlier) |
| 9 | Findings | Works: a finding becomes verified only after every cited row is ticked; only verified findings reach the report |
| 10 | Report | Fixed: Section 63 BSA certificate draft (English and Hindi), officer name and designation, DD-MM-YYYY dates, numbered findings, PDF row cap. Devanagari font embedded and checked visually. Known issue: charts and the map snapshot are not in the PDF yet |
| 11 | Admin: audit log, health, backups | Audit log records 13 kinds of event (flow test). Users, roles and the Ollama / Groq switch: not re-tested in this pass |
| 12 | Global search | Not re-tested in this pass (older shots `ss/013` to `ss/015`) |
| 13 | Saathi walkthrough | Not re-tested in this pass; component unchanged from `a887f83` |

Step 3 (full UI polish pass in both languages) was not done because of time.

## Gates run at the end

- `make check`: typecheck, copy gate, i18n gate (every language complete), no innerHTML, ruff, mypy: pass
  (one mypy error fixed in `backend/app/ingest/analyses.py`)
- `make test`: web 32 of 32, backend 103 of 103: pass
- `web/tools/v5-flows.mjs`: 31 of 31, page errors 0
- `scripts/vapt_retest.py`: 64 of 64 checks as expected
- `eslint` on the edited web files: no errors

## Remaining issues

- Charts and map snapshot inside the PDF report.
- Map Stops count label disagrees with the "first 200 of N" note.
- Records header is crowded at 1366 px wide (four buttons beside the title).
- 8 of 22 route files still have literal English strings (i18n gate report: 71 strings).
- `web/tools/shot.mjs` `#ask=` uses an old input id (`#v5q`).
- Not re-tested in this pass: session expiry, duplicate and damaged-file warnings, admin users and roles, the AI
  provider switch, global search, Saathi replay.

## Run the demo

```sh
export ANIK_STATE_DIR=~/Library/Caches/anik-demo
backend/.venv/bin/python scripts/seed_demo_case.py   # creates CR-2026-0301; does nothing when it exists
make dev-training           # unit server :8000 and web :5173, training sign-in aids on
```

Open http://localhost:5173, sign in as **RJ-CYB-2231** (lead IO of the demo case) with the training password shown on
the sign-in page, and enter the code shown on the second-factor page. Run `ANIK_STATE_DIR` with the same value for
both the seed and `make dev-training`.

## 5-minute demo script for judges

1. (30 s) Sign in as RJ-CYB-2231. Home shows the last case; open **CR-2026-0301, Online extortion with morphed photos,
   Ajmer**.
2. (45 s) Evidence: files with operator, layout, SHA-256 and custody (received from, on). Records: pick Airtel to show
   the columns exactly as received, then switch to Normalised; click a row to show both views.
3. (60 s) Analyse: Contacts, Common numbers, Night activity, then Map: Suspect 1's tower stops in order; press
   playback and pick a second subject in "Compare with".
4. (90 s) Ask these four questions:
   - "Who did 7001100001 talk to most?"
   - "Which numbers are common to the suspects?"
   - "7001100001 रात में किससे बात करता है?"
   - "What was the weather in Ajmer?" (answer: the uploaded data does not show this)
   Click a citation to open the exact row.
5. (60 s) Make a finding from the first answer, tick every cited row, verify it. Findings and reports: export the PDF
   (show the cited rows and the Section 63 certificate page) and the Excel file. Switch the language to Hindi and
   export the PDF again to show the Hindi headings.
