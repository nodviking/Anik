# Bugs

## Open

v4 automation and security (28-11-2026):
- **Security, retest of 28-11-2026** (docs/security/vapt-2026-11-28.md): F1 to F5 fixed. Still open:
  - **F11 (Medium, before any pilot):** every account starts with the training password (`ANIK_TRAINING_PASSWORD`, default `Anik@2026`) even outside training mode. Issue random temporary passwords instead and refuse to start without the variable.
  - **F6 (Low):** the intake response carries the absolute server folder path; failed jobs keep a short Python traceback.
  - **F10 (Low):** with Groq on, the typed question leaves the machine unmasked; a system prompt request is refused with the guilt sentence.
- **Desktop smoke, drill and eval scripts not run** after the sign-in change: they need the built app and its sidecar (`desktop/sidecar/anik-unit` is missing on this machine).
- **Page-only queries are not automated:** patterns, co-location of two subjects, usual towers, timeline. The refresh lists them under "Not automated yet".
- **IMSI and IP watchlist entries never hit:** the unit server keeps numbers and IMEIs only, and this case has no IPDR.
- **The digest does not count findings or approvals waiting** (they live in the page); it points to Home instead.
- **Nightly AI evaluation uses the rule router.** The model evaluation stays a manual run (`python -m tests.ai_eval.run_eval`).
- **UI review of 28-11-2026, sections 2 to 4 still open:** plain words over codes (severity done), one next action per page, teaching empty states (Saathi added, texts not yet rewritten), table readability, search answers in place, `/cases/:id/map` alias, My settings versus Unit administration, map without tiles, date pickers in DD-MM-YYYY, 1366 by 768 layouts.
- **The lead reason text from Lead Hunter shows a raw timestamp** ("from 2026-09-23 08:00:16"); it comes from `ps03_tools.leads()`.


0. **v3.2 items not yet done:**
   - The basemap archive is not installed on this machine, because it needs internet once (`make maps`). Until then every map shows the "Map tiles not installed" banner over a plain background. `tools/mapcheck.mjs` checks the rendered roads and labels once the archive is present.
   - The Python registry tools (CGNAT, co-travel, handover, dark calls) still read the old fixture files. `backend/app/analytics/ps03.py` reads the PS03 files, and `tests/test_ps03_facts.py` checks it against the oracle.
   - Place cards on the board show the sector drawing, not a rendered map tile; tiles need the basemap archive.

1. **Section 4 screens not yet rebuilt in the v3 layout.** They work and use the new tokens, but keep their older structure:
   - Add evidence (D2): still one page, not the three step sheet.
   - Activity timeline (F4): no brush zoom or swimlane redesign.
   - Subject (E2): no drawer with tabs.
   - Admin landing (K2): no tiles.
   - Audit log (K3): not virtualised.
   - Records check (J1) and Requisitions (J2): not restyled.
   - Component catalogue (M1): not rebuilt.
   - Steps: open any of these routes at 1440 by 900 and compare with section 4 of the v3 prompt.
2. **Finding drawer has no checklist.** Verify and Reject open the full finding page. Steps: Findings, click a row, press Verify or reject.
3. **Report templates are fixed.** Section 63 wording templates are not editable or versioned in Settings > Unit.
4. **Python backend is behind Ask and three analysis pages only.** Ask tool choice (local model or router), the PS03 case files and records, and the unit server check on Data quality, Tower dumps and Handset and SIM changes come from FastAPI. Answers, boards, findings and every other page still use the in-page server. PostgreSQL and MinIO are configured in compose and not exercised here.
   - The model sometimes takes a "whose number is" question as a number lookup instead of refusing it as subscriber identity.
   - The calls_with_number answer for 9772650381 counts the hub's own CDR (N1 6635) and shows one group with no subject label; this comes from the composer, not the model.
5. **Copy strings are not centralised.** UI strings live in components, not `copy/en.json` and `hi.json`. Hindi covers navigation and common labels only; page bodies are English.
6. **Hex lint covers the web code.** There is no ESLint hex rule; the copy gate does the check.
7. **The repository layout differs from the prompt.** It keeps `web/` and `backend/` rather than `frontend/`. See docs/decisions.md.
8. **Records scroll p95 frame time is about 50 ms** when jumping 900 px per frame. The median is fine.
9. **Board export to PDF uses the print layout.** There is no direct PDF writer.
10. **Notes typed offline are kept only in the open drawer.** There is no queued sync.

## Fixed

- Supervision shown as a kanban by stage, severity first (K1).

- Duplicate file id after the first upload (seed reset the counter): d49e5a7.
- Clicking a citation chip blanked the app (providers outside the router): fixed before v3.
- 105 serious or critical axe findings: 9c6275d.
