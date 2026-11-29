You are finishing ANIK for a hackathon submission due in about 60 minutes. Repo: this folder, branch `ui/v5`. Work fast and safely. Do not ask questions; decide and note the decision in `docs/final-check.md`. Do not start big refactors or new features. Every change must leave the app working.

## Step 0: safety first (2 minutes)
- The working tree has uncommitted work: about 80 files, some staged and some not, including the owner's new features. Do not discard any of it. Commit it all as `wip: owner features before final pass`.
- Create a safety branch at that commit: `git branch submission-safety`.
- If anything later breaks badly, go back to `submission-safety` rather than debugging for long.

## Step 1: bring back the old green UI (keep every feature)
The owner wants the forest green, lime and cream look with Saathi from commit `4398a90` ("v5 forest, lime and cream theme; Saathi the guide"), as it stood at `a887f83`. That is the last commit before the v6 restyle (`0ab03bd` to `6f712b9`). The v6 restyle must go; the features must stay.

- Restore the visual layer from `a887f83`: `web/src/styles/tokens.css`, `web/src/shells/Shells.tsx` (shell, sidebar, top bar), `web/src/components/Saathi.tsx`, and the look of `A1-sign-in`, `A2-second-factor`, `B1-dashboard` and `C1-case-list`. Remove `web/src/styles/v6.css` and its import, and the v6 workspace shell and pill-tab frame.
- Keep everything functional added since then:
  - routes and API calls
  - i18n keys in `en.ts` and `hi.ts` (add any missing keys; never drop Hindi)
  - analyses, Explain buttons, case summary, map compare and playback, findings checklist
  - custody fields, tower list import, Excel import, the assistant router
  - the owner's uncommitted features from Step 0
- Where a v6 page has no green-era version, keep its content but style it with the green tokens and existing UI-kit components, so it looks like the rest of the app.
- Check: `npm run typecheck`, the web tests and the i18n gate pass; every page opens with no console errors.

## Step 2: test every feature as an officer, fix what is weak
Run `make dev` (unit server and web). Use the synthetic demo case and a new empty case. Go through each item below in the browser (use `web/tools/v5-flows.mjs` and `capture-all.mjs` where they help). A feature is done only if it works on real clicks, shows correct numbers, handles empty, loading and error states, works in English and Hindi, and has no layout bugs at 1366×768 and 1440×900.

1. Sign in, second factor, sign out, session expiry, language switch.
2. Home: numbers correct, every tile and button goes somewhere real.
3. Cases: list, search, filters, new case wizard (it must save), open a case.
4. Upload: chunked upload with progress, custody fields, validation report, duplicate warning, damaged spreadsheet warning, CSV and Excel.
5. Records:
   - All files shows the normalised view.
   - One operator or one file shows the original columns exactly as received.
   - Filters, sort and paging work; the row detail panel opens.
   - CSV and Excel export match what's on screen.
6. Analyse: contacts, common numbers, network graph, night activity, handset and SIM changes, IPDR (IP + port + time lookup), patterns, co-location, compare files. Check each with All files and with one file, and check that Explain works.
7. **Map: fix it fully.**
   - The tower timeline draws for the selected subject and date range, with stops in order.
   - Playback runs, comparing two subjects works, and co-location points are highlighted.
   - Tiles load offline. If tiles are missing, show tower dots on a plain background with "Map background not installed", never a blank map or an error.
   - No console errors.
   - Export the map view (PNG or PDF) and include it in the report.
8. Ask:
   - English, Hindi and Hinglish questions get cited answers; every citation opens the right row.
   - Unanswerable questions get "The uploaded data does not show this."
   - The model badge is correct; with no model running, it falls back to rules without breaking.
9. Findings: create from an answer, tick every cited row, verify. Verified findings only go to the report.
10. **Report generation: fix it fully.**
    - Draft report, case summary, live preview.
    - **Export PDF and Excel, then open both files and check them.**
    - Headings are in the officer's language, Hindi renders correctly (embed a Devanagari font in the PDF), and tables don't overflow the page.
    - The report includes verified findings with their cited rows (file, line, number, time), charts and the map snapshot, and case and officer details.
    - The Section 63 BSA certificate draft is included.
    - Exports must not fail on large cases: cap rows in the PDF with "see Excel for all rows".
11. Admin and settings: users, roles, audit log (the chain verifies), system health, backups. The Ollama / Groq switch works.
12. Global search: number, IMEI and IP give inline results.
13. Saathi walkthrough: shows once, can be skipped, can be replayed from Help, never blocks work.

For each item, fix bugs directly. Low or "mid" quality means wrong numbers, dead buttons, unclear text, missing empty or error states, internal codes on screen, English left in Hindi mode, overflow or misalignment, slow pages, or console errors. Fix all of these. Use plain language, no internal IDs on screen, DD-MM-YYYY dates, and no exclamation marks.

## Step 3: UI polish pass
Walk every page once more in both languages and fix:
- broken or uneven spacing, overlapping or cut-off text, horizontal scroll, misaligned cards, inconsistent buttons
- missing hover and focus states, icons without labels
- charts without axis labels or units, tables wider than the page
- anything that looks unfinished

Keep the green design consistent everywhere.

## Step 4: final checks (start this no later than 15 minutes before the deadline)
- `make check` and `make test` (backend and web) pass. If a test fails because of an intended change, update the test; never delete a test to make it pass.
- `scripts/vapt_retest.py` still passes.
- A fresh `make demo` (or `make dev` plus the seed) works first time and opens on the demo case.
- Retake screenshots into `ss/` with synthetic data only.
- Never commit anything from `data/cdr_ipdr_td_sample_data copy/`.
- Commit with clear messages, then tag `v1.0-submission`.
- Write `docs/final-check.md`: one line per numbered item in Step 2 (Works / Fixed / Known issue), the exact commands to run the demo, and the 5-minute demo script for judges (which case to open, which 4 questions to ask the assistant, how to export the report).

If time runs short, stop fixing at 15 minutes before the deadline, make sure the app runs and everything is committed and tagged, and list the remaining issues in `docs/final-check.md`.
