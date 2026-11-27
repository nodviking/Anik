# Morning summary, v3.3 (StoreEnv polish, data storytelling, Ask charts, desktop app), 28-11-2026

## Run it

- **Desktop:** open `/Applications/TRINETRA.app`, which starts its own unit server. Rebuild with `make app && make install-app`.
- **Browser:** `make dev`, then http://localhost:5173.

## What changed

**Security (selling point 1)**
- **Security page** (rail, shield icon). The hero shows "All controls passing" or names the failing control. Every control has its evidence and the time it was checked:
  - device identity and session
  - network (the no-egress check)
  - AI (local model and its digest)
  - evidence integrity and the audit chain (length, head hash)
  - access
  - data protection (unmasked numbers, with who and when)
- **Verify now** rehashes every original with a progress bar and verifies the chain. The report export is audited.
- **Unmasking is audited.** When Lead Hunter shows a tower-dump number such as 8107354926, the audit log records it once.
- **Desktop app:**
  - The unit server binds to loopback with a 256-bit token per launch; requests without it are refused.
  - Capabilities are denied by default, with a strict CSP and no devtools.
  - The app locks after 15 minutes idle and on screen lock; Touch ID unlocks it.
  - Exports go only through the save dialog.

**Showing data (selling point 2)**
- **Shared charts** in `web/src/viz`: ranked bars, activity calendar, swimlanes, route chart, handset ribbon, presence dots, file bars and big number. Rules are in `docs/data-display.md`. Chart data is tested against the oracle.
- **Analyse** opens on three key leads, each with a sentence, a figure and a mini chart:
  - 9772650381 links all six subjects
  - S6's old handset carries 7023849156
  - 8107354926 followed S1's route

  Then: Start here (four real charts), More tools, and Needs data.
- **Ask answers carry a chart** built from the tool output, never by the model. All seven suggested questions show the right chart, and their values match the oracle.
- **Every main page has one hero.** `web/tools/hierarchy.mjs` passes on 99 routes.

**StoreEnv look**
- **Grey page with floating white cards.** The tokens are copied from storeenv.app's public stylesheet (accent `#ff5a1f`).
- **StoreEnv sidebar:** logo, ⌘K search, "+ New case" pill and the officer block.
- **No duplicate panels:** Cases, Boards and Inbox have no section panel.
- **Ask page:** recent questions on the page, a quiet key hint, and six suggestions.
- Reference captures and the pattern mapping are in `docs/reference/storeenv/`.

**Fixed**
- **Board zoom and pan.** Zoom runs from 10 to 400 percent, and panning no longer scrolls the page.
- **Home is a real page.** It opens after sign-in: Needs you as the hero, then folders, alerts, continue, security and AI.
- **Real streets offline.** `make maps` ran: 131 MB covering Jaipur to Ajmer and Delhi, with its hash in `ops/maps/MANIFEST`. Board place cards show map tiles.
- **Python tools on PS03.** Co-travel, silent handover, coverage and call pairing now read PS03; the IPDR tools say "Needs IPDR". The seven edge cases are tests.
- **A bug the edge tests caught.** The Python dump intersection counted unknown cells as a site.

## Desktop app results (`docs/morning/v33/TEST_REPORT.md`)

- **Smoke test, 17 of 17:** launch and health, token enforcement, local model, basemap, manifest match, the seven questions, export, co-travel, audit chain, window captures, clean quit.
- **Failure drills, 6 of 6:** Ollama stopped (fallback) and back, unit server killed (restarted in about 2 s), offline (only loopback sockets), relaunch (work restored), tampered original (flagged).
- **67-question evaluation through the installed app:** 52 of 52 tool choices, 15 of 15 refusals, median answer 1.7 s, p95 5.6 s.

## Screenshots

`docs/morning/v33/`:
- **Browser, after:** Home, Cases, Overview, Evidence, Analyse, Ask, Map, Board, Security.
- **Installed app captures:** `app-*.png`.

**Before**, in `docs/morning/v31/`: Home, Cases, Overview, Ask, Analyse, Map, Network, Board.

## Still open

1. **StoreEnv screens behind sign-in.** Projects, Invitations and Settings need the owner's account to capture, so patterns for those screens come from the screenshots in the prompts.
2. **The Wi-Fi drill was checked by sockets.** Switching Wi-Fi off would have cut the test session.
3. **Ad hoc signing only.** Developer ID signing and notarisation are documented in `docs/desktop.md` for later.
4. **Unit server mode** (mutual TLS with the Keychain certificate) is described, but this build ships local-only mode.

# Morning summary, v3.1 completed on the PS03 case, 27-11-2026

## How to run it

`make dev` starts the unit server and the web app together at http://localhost:5173. `make ai` checks the local model.

## Fixed today

- **Analyse was slow.** It took about 12 s to open, and the co-travel and Lead Hunter pages each took about 6 s.
  - Cause: co-travel rescanned all 38,677 records for every subject, day and pair.
  - Fix: the per-day sequences are indexed once, and results are cached until the case data changes.
  - The board and every tool page now open in under 1 s (`tools/analyse-perf.mjs`).
- **The local model was installed but never used.** Ollama 0.40.18 with `qwen3:8b` was running, but nothing started the unit server, so Ask always used the rule router.
  - `make dev` now starts both.
  - The Ask page loads the model when it opens, so the first answer doesn't wait about 15 s.
  - AI evaluation: 52 of 52 tool choices and 15 of 15 refusals right, median answer 2.3 s.
  - `tools/ask-model.mjs` confirms each answer's Method line names `qwen3:8b`.

## v3.1, all sections

| Section | Done | Level 1 or check |
|---|---|---|
| 1 Hierarchy | Ask answers in three levels; Overview leads with the next step; mono only for identifiers | Squint shots in `artifacts/squint/` (96 routes) |
| 2 Less dark | Accent primary pills; black only on the selected section item, segmented controls, tooltips, toasts | |
| 3 Accent switcher | OKLCH derivation, eight presets, `?accent=` | Home in all eight presets below |
| 4 Analyse board | Widgets with live results, customise mode (drag, keys, sizes, hide, reset), `All tools` back, tool switcher | `tools/customise.mjs` |
| 5 Hide panel | Panel, tray and Library hide with `[` | `tools/hidepanel.mjs`: 94 routes |
| 6 Cases as folders | Folder cards, Library panel with collections, Grid or List, drop files on a folder | |
| 7 Home | Needs you, My cases, Replies due, Alerts, Continue, Unit pulse (SV) | |
| 8 Real map | PMTiles reader, Protomaps style from tokens, `make maps`, banner when tiles are missing, places from cell_master, hand over marker | `tools/mapcheck.mjs` |
| 9 Contact network | Who links the subjects (no overlapping labels), Matrix, Full graph, layered board | |
| 10 Board | Evidence images (three synthetic, no faces), tray, link types with counts from records, three Tidy layouts, focus mode, readable Fit, Undo in toasts | `tools/boardcheck.mjs` |
| 11 Nav map | Longest matched path wins; exactly one item selected | `tools/navcheck.mjs`, unit test |
| v3.2 Records | Operator column with dump and IMEI tags, sender ID and bystander tags, presets (night, reported day, hand over window, tower dump rows, IMEI wise CDRs, service senders, each operator) | |
| 12 Experience | Back links on detail pages, Undo on board actions, `?` for the keyboard map, defaults from the case | Full sweep: 96 routes, no console errors, no overflow; axe: no serious violations |

## Screenshots, after (`docs/morning/v31/`)

- Home, Cases (folders), Overview, Ask thread, Analyse board.
- Map, Contact network, Board, image evidence.
- Home in all eight accent presets: `accent-home-<preset>.png`.

Before (v3, the old invented case): `docs/morning/home.png`, `overview.png`, `board.png`.

## Clicks for common journeys

| Journey | v3 | Now |
|---|---|---|
| Open a tool from Analyse | 2 | 2 |
| Switch to another tool | 1 (third column) | 1 (switcher) or 2 (All tools, then widget) |
| Open a case from Home | 2 | 1 (folder in My cases) |
| Put an evidence image on the board | not possible | 2 (Images tab, drag or Enter) |
| Undo a tidy | 1 (Ctrl Z) | 1 (toast or Ctrl Z) |

## Still open (BUGS.md)

1. **Basemap tiles.** They need `make maps` once on a machine with internet, because the archive is not in git. Until then maps show the banner over a plain background.
2. **Place cards** show the sector drawing, not a map tile; tiles need the basemap.
3. **Python analysis tools.** The CGNAT, co-travel, handover and dark calls tools still read the old fixture. The Python PS03 parser is checked against the oracle.

# Morning summary, v3.2 (PS03 dataset), 27-11-2026

## What changed

- **The demo case is the organisers' dataset.** CR-2026-0214, "Extortion with morphed photos, Ajmer". All 30 files go through the real importer: tower list, 12 CDRs, 2 IMEI-wise CDRs, the damaged copy and 17 tower dumps.
  - Each file is hashed and checked against `MANIFEST.csv`.
  - The old invented case is now only a unit-test fixture.
- **Importer for the real formats:** Airtel, Jio and Vodafone Idea exports, each by number, by IMEI and by cell. Three kinds of repetition are kept apart:
  - exact duplicate rows,
  - the same event received in another file,
  - calls seen from both ends.
- **Facts match an independent oracle** (`tools/ps03_oracle.py`, pandas, no TRINETRA code):
  - 9772650381 links all six subjects: 97, 88, 69, 77, 58 and 71 records.
  - The direct contact counts for each pair of subjects match.
  - 949 overlapping S1 rows; 12 duplicates in S6.
  - The damaged spreadsheet copy is detected.
  - The missing cell is used 11 times.
  - Handset and SIM changes: 7023849156 in S6's old handset, 9785517093 on S3's handset.
  - S1 and 8107354926 are at all three tower-dump sites.
- **New and changed tools:**
  - Tower dumps.
  - Handset and SIM changes on IMEI evidence.
  - A ranked case Data quality page.
  - Lead Hunter checks for this pattern. Top leads: 9772650381, 7023849156, 8107354926, 9785517093.
  - Co-travel fed from tower dumps.
  - A drafted board for this case.
  - The IO's five questions, plus two Hinglish ones, in Ask with tests.
  - CGNAT resolver and Dark calls say they need IPDR.
- **v3.1 work done before the switch:**
  - Hierarchy rules and quiet citations.
  - A lighter interface; the accent switcher with OKLCH-derived colours.
  - One nav map, so exactly one item is selected on every route.
  - The hide-panel change.
- **Checks:**
  - 143 web tests and 64 backend tests pass; 1 is skipped (needs Ollama).
  - Copy gate, ruff and mypy are clean.
  - The PS03 demo journey runs end to end with no console errors.

## Screenshots

`docs/morning/ps03/`:
- Evidence, Data quality, Ask, Tower dumps.
- Co-travel replay, Board, Section 63 pack.

## Top open items (BUGS.md)

1. The offline Protomaps basemap for the Jaipur to Ajmer corridor and Delhi is not done.
2. v3.1 is unfinished:
   - Widget board for Analyse and Home.
   - Cases as folders.
   - Layered contact network.
   - Board images.
3. The Python registry tools still read the old fixture.
4. Records columns and filter presets for operator, request type and party kind are not added.
5. Hindi page bodies.

# Morning summary, 27-11-2026

## What shipped

- **StoreEnv look and shell:**
  - Grey page, white rounded blocks, black pill active states, an orange accent and an orange full stop after page titles.
  - Icon rail, section panel, command palette (Ctrl K or /), bell, and a notes drawer (N).
  - Inside a case: eight items in three groups. Every subtitle is one line.
- **Screens:**
  - Rebuilt: Sign in, Second factor, Home Today, Inbox, Cases, Overview, Evidence (with a six-stage pipeline), Records, Ask, Boards, Findings and reports, and Case settings.
  - Restyled: Map, Contact frequency and Contact network.
- **Features:** each has tests.
  - Analyse with tools:
    - CGNAT resolver.
    - Co-travel, with replay and alerts.
    - Silent handover.
    - Dark calls.
    - Lead Hunter.
  - Export in six formats.
  - Structured Ask answers with Why this data.
  - Evidence board redesign.
  - Courtroom storyboard.
  - Section 63 pack with a hash recheck.
  - Case severity.
  - Device certificates.
  - Location explainer and coverage panel.
- **Backend (`backend/`):**
  - FastAPI with Polars and DuckDB analytics. It agrees with the web build on every planted fact.
  - Tool registry with permissions.
  - Local Ollama client with a validator and the rule-based router as fallback.
  - 60-question evaluation set.
  - Permission matrix tested across every endpoint and role.
  - mTLS proxy rules (Caddy, plus a Python stand-in for tests).
  - PostgreSQL RLS, an isolated compose stack, and the no-egress check.
- **Checks, all green:**
  - 76 web unit tests and 60 backend tests (1 skipped: Ollama not installed).
  - Copy gate.
  - ruff and mypy.
  - axe on every route: no serious or critical findings.
  - End-to-end flows.
  - Performance:
    - 200,000 rows and a 60-card board, at one frame median.
    - Analyses return in under 2 s.

## Behind flags or not yet done

- The model path runs only when Ollama is installed on the unit server. Today the rule-based router answers, and the app says so.
- The Python backend is not yet wired in as the web client's data source.

## Top five open bugs (full list in BUGS.md)

1. Section 4 screens D2, F4, E2, K2, K3, J1, J2 and M1 still have their older structure.
2. The finding drawer has no inline checklist.
3. Section 63 wording templates are not admin-editable.
4. UI strings are not centralised in copy JSON; Hindi covers navigation only.
5. Notes typed offline are not queued for sync.

## Screenshots

- Home: `docs/morning/home.png`
- Case overview: `docs/morning/overview.png`
- CGNAT result: `docs/morning/cgnat.png`
- Convoy replay: `docs/morning/convoy.png`
- Board: `docs/morning/board.png`
- Section 63 pack: `docs/morning/section63.png`
