# ANIK v5: make it work on real operator data (paste into Claude Code)

You are working on ANIK (repo root: this folder, branch `ui/storeenv-redesign`). Read this whole file before starting. Work in the order of the parts below, commit after each numbered item, and do not stop to ask unless an item is impossible. At the end, write `docs/v5-test-report.md` with the results of Part D.

---

## Part A. What a test run on 28-11-2026 found (fix all of it)

### A1. Import works on 27 of 111 real files
The organisers' sample is in `data/cdr_ipdr_td_sample_data copy/` (111 files, 482 MB, described row by row in `SAMPLE_INDEX.csv`: operator, record type, layout code). Running ANIK's own parser (`web/src/server/ps03/parse.ts`) over every file gave:

| Result | Files | Detail |
|---|---|---|
| Imported correctly | 27 | Airtel CDR and tower dump (AIRTEL26), Jio CDR (DOT22, some), Jio cell |
| Recognised, **0 rows, no error** | 26 | Every Vodafone Idea CDR and `__Voice` export (DOT22). Silent failure: the user is told the import worked. |
| Recognised, **crashed** | 6 | Jio files with a subscriber block or a different banner: `Cannot read properties of undefined (reading 'length')` |
| **Not recognised at all** | 52 | Every IPDR (Airtel AIRTEL28 IPv4/IPv6, Jio DOT31/DOT35 IPv4/IPv6, Vi VIL18_GPRS and VIL27), BSNL tower dumps and CDR (BSNL22_XLQ), Vi `_CH_1_1_H` files, Jio DOT15 |

Causes: `detect()` matches exact banner text (`^BHARTI AIRTEL LIMITED`, but some files say `BHARTI AIRTEL LTD` or have a trailing space); the Airtel branch reads a fixed line index (`lines[4]`); there is no IPDR parser; BSNL is not handled; Vi parsing assumes one layout. `backend/app/analytics/ps03.py` mirrors the same limits.

The problem statement's **must have** is "import and normalise at least two CDR formats and one IPDR file". Today **no IPDR file from the sample imports**.

### A2. The analysis only knows the demo case
`backend/app/analytics/ps03.py` hard-codes `SUBJECTS = {"S1": "9001472836", …}`, and demo numbers or `CR-2026-0214` appear in 12 non-seed files (`api3.ts`, `boot.ts`, `help.ts`, `officers.py`, `cases_meta.py`, `security.py`, `ai/registry.py`, `auth_api.py`, `intake.py`, `ps03.py`, `ps03_tools.py`, `Components.tsx`). A new case with other numbers will not get the same analysis. Subjects must come from the case (target numbers found in the imported files, plus any the officer adds).

### A3. Big files cannot be uploaded
- `D2-add-evidence.tsx` reads the whole file into browser memory (`file.arrayBuffer()`).
- `backend/app/evidence_api.py` reads the whole body into memory and rejects anything over 200 MB.
- Requirement: **files up to 5 GB each**, imported and ready to analyse in seconds (targets in B2).

### A4. Hindi covers almost nothing
`web/src/i18n/index.ts` has about 28 strings; most pages are English whatever the language setting.

### A5. No view of the original operator columns
Records always shows the normalised columns. There is no way to see an Airtel file exactly as Airtel sent it.

### A6. Analysis cannot be limited to one file or compare files
No analysis page has a file selector.

### A7. Privacy: the sample looks like real data
Several files contain subscriber names, fathers' names and home addresses, and `SAMPLE_INDEX.csv` lists original paths such as `D:\Cyber Case Data\…`. The problem statement says never to use real personal data. Therefore:
- Never commit anything from `data/cdr_ipdr_td_sample_data copy/` (add it to `.gitignore` now).
- Use it only for local parser tests that print counts, never values.
- For the demo, screenshots and committed tests, **generate synthetic files in every one of those layouts** (extend the existing generator under `_generators/ps03/`, as `_format_notes.md` already does for four layouts), with fake numbers, names and addresses.

---

## Part B. Build

### B1. Format-agnostic import (layouts from `SAMPLE_INDEX.csv`)
1. Replace exact-text detection with a **layout registry**: each layout is a small config (operator, record type, how to find the header row, column aliases, date/time formats, how to read the banner's metadata) plus a scoring detector that looks at the first 64 KB (banner keywords, header column names, file name pattern). Cover every layout in the index: AIRTEL26, AIRTEL28 (IPv4 and IPv6, including "Dynamic IPDR OF Mobile No / PUBLIC IP4 / PRIVATE IP6" banners), DOT15, DOT22, DOT31, DOT35, VIL18_GPRS, VIL27, BSNL22_XLQ, Vi `_CH_1_1_H`, Vi fixed-dash banners, Jio with and without the subscriber block, and the "?" layouts in the index.
2. **Unknown layout**: find the header row automatically (first row whose cells look like column names), propose a column mapping by alias and value shape, and open the existing column-mapping screen (D4) for the officer to confirm. Saved mappings are reused automatically next time.
3. **Never a silent zero.** If a recognised file yields 0 rows, or fewer than 95% of its data lines, mark it failed with a plain reason ("Recognised as Vodafone Idea CDR, but 0 of 297 rows could be read: date format 20-07-2026 not expected").
4. Data-quality report per file: rows read, rows skipped (with reason counts), missing fields, dates outside the banner period, duplicates, and the declared total if the banner has one ("Total Records: 3709" vs rows read).
5. Normalised schema for CDR and tower dump: target, other party, direction, service, start (IST), duration, first/last cell, IMEI, IMSI, LRN operator, roaming circle, plus `file_id`, `line_no`. For IPDR: subscriber number, public IP, public port, private IP, private port, destination IP/port, session start/end (IST; convert UTC where the layout is UTC), bytes up/down, cell, IMEI, APN/service.
6. Keep the **original row exactly as received** (all original columns and their original header names) next to every normalised row.

### B2. Large files: 5 GB per file
- Upload: chunked, resumable (e.g. 8 MB chunks, retry per chunk), streamed to disk on the unit server, SHA-256 computed while streaming (server side; the browser hashes in chunks too, never loading the whole file). Remove the 200 MB limit; set the limit to 5 GB per file, configurable.
- Parse with a columnar engine on the unit server (DuckDB `read_csv` with the layout's skip/header/columns, or Polars streaming), writing one Parquet file per evidence file. All analytics query Parquet with filters pushed down; the browser receives aggregates and paged rows, never the whole dataset.
- Progress: show bytes uploaded, then "Reading rows: 3.2 million so far" live.
- **Targets on an M-series MacBook Air, measure and report:** first preview (layout, header, first 50 rows) in under 3 s from the end of upload; 1 GB CDR fully normalised in under 15 s; 5 GB in under 75 s; Records page opens on a 5 GB case in under 2 s; any single analysis on 50 million rows in under 5 s. If a target is missed, report the measured number honestly and what limits it.
- Add `scripts/make_big_sample.py` that writes a synthetic 5 GB file in an Airtel layout and a 1 GB IPDR for this benchmark.

### B3. Records: original view per operator, combined view for all
- File and operator filter at the top of Records: **All files** (default) / Airtel / Jio / Vodafone Idea / BSNL / one specific file.
- **All files**: the normalised columns, as now.
- **One operator with one layout, or one file**: show the **original columns with the operator's original header names, in the original order, values exactly as received** (no reformatting of dates or numbers). If an operator has more than one layout in the case, show a layout chooser ("Airtel CDR (26 columns)" / "Airtel IPDR (28 columns)").
- Every row, in both views, shows the file name and line number and opens the row-detail panel with both the original and the normalised values side by side.
- Export from either view (CSV, Excel) keeps the columns as shown.

### B4. Analyse per file and compare files
- Every analysis page gets a **Files** selector (All / pick one or more) next to the subject selector. Results and the AI assistant's answers respect it and say which files they used.
- New **Compare** view: pick two or more files (or two subjects, or two date ranges) and see side by side: record count, date range, top contacts, common numbers, common towers, common IMEIs, night activity, in/out ratio. Show differences first.

### B5. Must-have and good-to-have features working on any case
Each item must work on a **new, empty case** after importing the synthetic files, with no demo-specific code:
- Contact network graph; common numbers across selected subjects; tower-location timeline on the map; tower usage sequence.
- Top contacts, call counts and durations, incoming/outgoing ratio, night activity (22:00 to 06:00, configurable), first and last contact, unusual patterns.
- IMEI/SIM change detection.
- IPDR: given public IP + port + time, find the subscriber session; shared CGNAT address view; app/service indicators only where the data has them (destination IP/port, APN), clearly labelled as indicators.
- AI assistant: answers with a citation to file, line, number or time on every fact; says "The uploaded data does not show this" when it can't answer; Hindi and Hinglish questions.
- Case summary; draft report export to **PDF and Excel** (check both files open and contain the cited rows).
- Roles, query and activity log, and human verification before an AI observation becomes a finding.

### B6. Multilingual interface
- Move **every** user-visible string (pages, buttons, errors, empty states, help, Saathi, chart labels, exported report headings) into the i18n catalogue. Add a check that fails the build on an untranslated string in `en` or `hi`.
- Ship **English and Hindi complete**. Structure the catalogue so another language is one file; add a language picker on the sign-in page and in the top bar, not only in Preferences.
- Numbers, dates and durations formatted per language (Hindi labels, DD-MM-YYYY in both).
- Data values (numbers, IMEIs, operator column names in the original view) are never translated.

### B7. Simplify: remove what officers don't use
- **Home**: one greeting, "Continue: <last case>" button, at most four tiles (Cases needing action, Findings to verify, Files processing, Requests awaiting reply). Remove everything else from Home.
- **Analysis home ("UI1")**: one question per card in plain words ("Who talks to whom", "Numbers shared by suspects", "Where was this phone", "Did anyone change phone or SIM", "Night activity", "Internet sessions (IPDR)", "Compare files"). Each card shows one sentence of result and opens the full tool. No charts on the analysis home. Subjects and Files selectors once, at the top.
- **Remove from main screens**: internal IDs (T-, RP-, BD-, F-, L1 codes), dataset version numbers, SHA-256 hashes (keep them on the Evidence file detail and chain-of-custody page only), "Pipeline health", MSC ID, IN TG, OUT TG, Call FOW No, SMSC No and LRN numbers in the normalised view (they stay available in the original view and the row detail).
- Remove dead code, unused routes, unused fixtures and the old training files from the sample list.
- Plain words: "High priority" not "S2"; "Court certificate (Sec. 63 BSA)" not "Section 63 pack"; full words for every abbreviation on first use, with a tooltip.
- Every empty state says why it's empty and what to do next.

---

## Part C. Keep
Security fixes from the VAPT (signed sessions, no secrets in the browser, training mode off by default) must stay green; re-run `scripts/vapt_retest.py` at the end.

---

## Part D. Test everything, as a real case

Run on your Mac with `make dev` (unit server + web). Record each result as Pass / Fail with evidence in `docs/v5-test-report.md`.

1. **Parser coverage on the real sample (local only, counts only):** for each of the 111 files: detected layout, rows read vs data lines, skipped rows with reasons. Target: 111 of 111 recognised or sent to mapping, 0 silent zeros, 0 crashes, at least 98% of data rows read per recognised file.
2. **Synthetic layouts:** the same check on the generated synthetic file for every layout; these become committed tests.
3. **End-to-end real-case flow** in the browser (Playwright, written to `web/tools/v5-flows.mjs`): sign in → new case → upload one synthetic file of every layout (including a 1 GB file) → data quality → Records in All / each operator / one file, checking original column names and order against the source header → each analysis with Files = All and Files = one file → Compare two files → map timeline → IPDR lookup by IP+port+time → Ask 8 questions (4 English, 2 Hindi, 2 Hinglish) and open each citation → verify a finding → draft report → export PDF and Excel and open both → audit log shows every step.
4. **Filters:** every filter on Records and each analysis (date range, night only, direction, service, subject, operator, file, tower, IMEI) changes the counts correctly; check three of them against a direct DuckDB query on the same Parquet.
5. **Benchmarks** from B2 with the 1 GB and 5 GB synthetic files; report measured times.
6. **Language:** switch to Hindi, walk every route (`web/tools/allroutes.txt`), fail on any English UI string left.
7. **Existing checks:** backend tests, web tests, copy gate, no-egress, accessibility, navigation, overflow sweep, VAPT retest.
8. **Screenshots:** clear `ss/` and retake every route and dialog with `web/tools/capture-all.mjs`, using only synthetic data.

Finish with a short summary: what passes, what fails, measured benchmark numbers, and anything not done.
