# ANIK v6 report

## 1.1 Route inventory and decisions

Every route of `web/tools/allroutes.txt` and `web/tools/v5routes.txt` (121 routes in `web/src/routeTable.ts`). Keep: 43. Merge into another page: 39. Delete: 39.

| Route | Title | Path | Decision | Where it goes |
|---|---|---|---|---|
| A1 | Sign in | `/login` | Keep | Sign-in, redesigned as a split card (4.3) |
| A2 | Second factor | `/login/verify` | Keep | Second factor on the same card |
| A3 | Choose working unit | `/login/unit` | Keep | Working unit |
| A4 | Screen locked | `/session/locked` | Keep | Screen locked |
| A5 | Access help | `/access-help` | Keep | Access help |
| A6 | Signed out | `/logout` | Keep | Signed out |
| B1 | Home | `/home` | Keep | Home: greeting, Continue, four counts, Today |
| B1d | Home | `/dashboard` | Merge | Alias of Home |
| B2 | Inbox | `/inbox` | Merge | Inbox: replaced by the activity panel and Home "Today" |
| B3 | My tasks | `/tasks` | Delete | My tasks: not used by the v5 path |
| B4 | Global search | `/search` | Keep | Global search, rebuilt on the v5 store with inline answers (4.4) |
| B5 | My profile | `/account/profile` | Keep | My profile |
| B6 | Sign-in and security | `/account/security` | Keep | Sign-in and security |
| B7 | Preferences | `/account/preferences` | Keep | Preferences |
| B8 | Help centre | `/help` | Keep | Help centre |
| S1 | Security | `/security` | Merge | Security status: into System health (P10) |
| B10 | Keyboard shortcuts | `/help/shortcuts` | Keep | Keyboard shortcuts |
| B9 | Help article | `/help/:articleId` | Keep | Help article |
| C1 | Case list | `/cases` | Keep | Case list |
| C2 | New case | `/cases/new` | Keep | New case |
| C3 | Case overview | `/cases/:caseId` | Keep | Case workspace (Overview), rebuilt after the reference dashboard (4.2) |
| C4 | Edit case details | `/cases/:caseId/edit` | Merge | Edit case details: into the workspace |
| C5 | Legal authority and scope | `/cases/:caseId/legal` | Merge | Legal authority: entered in New case, shown in the workspace |
| C6 | Case members | `/cases/:caseId/members` | Merge | Members: shown in the workspace |
| C7 | Linked cases | `/cases/:caseId/linked` | Delete | Linked cases |
| C8 | Case notes | `/cases/:caseId/notes` | Delete | Case notes |
| C9 | Case tasks | `/cases/:caseId/tasks` | Delete | Case tasks |
| C10 | Case activity | `/cases/:caseId/activity` | Merge | Case activity: the workspace activity panel |
| C11 | Case settings and closure | `/cases/:caseId/settings` | Delete | Case settings and closure |
| D1 | Evidence files | `/cases/:caseId/evidence` | Keep | Evidence files |
| D2 | Add evidence files | `/cases/:caseId/evidence/upload` | Keep | Add evidence, with custody details |
| D3 | File detail and chain of custody | `/cases/:caseId/evidence/:fileId` | Keep | File detail and chain of custody, rebuilt on v5 (validation report, custody log, hashes) |
| D4 | Column mapping | `/cases/:caseId/evidence/:fileId/mapping` | Keep | Column mapping |
| D5 | Data quality report | `/cases/:caseId/evidence/:fileId/quality` | Merge | Data quality: into File detail |
| D6 | Rows as received | `/cases/:caseId/evidence/:fileId/preview` | Merge | Rows as received: Records, original view |
| D7 | Certificate details draft | `/cases/:caseId/evidence/:fileId/certificate` | Keep | Court certificate draft (Sec. 63 BSA), rebuilt on v5 custody |
| E1 | Records explorer | `/cases/:caseId/records` | Keep | Records |
| E3 | Saved view | `/cases/:caseId/records/views/:viewId` | Delete | Saved views |
| E2 | Record detail | `/cases/:caseId/records/:recordId` | Merge | Record detail: Records side panel |
| E4 | Subjects | `/cases/:caseId/subjects` | Merge | Subjects: the workspace subject strip |
| E5 | Subject profile | `/cases/:caseId/subjects/:subjectId` | Merge | Subject profile: the workspace |
| E6 | Number in case | `/cases/:caseId/numbers/:msisdn` | Merge | Number in case: global search and Records filter |
| E7 | Device in case | `/cases/:caseId/devices/:imei` | Merge | Device in case: handset and SIM changes |
| F1 | Analysis home | `/cases/:caseId/analysis` | Keep | Analyse: one card per question |
| F2 | Contact frequency | `/cases/:caseId/analysis/contacts` | Merge | Contact frequency: Analyse question "Who talks to whom" |
| F3 | Common numbers | `/cases/:caseId/analysis/common` | Merge | Common numbers: Analyse question |
| F4 | Activity timeline | `/cases/:caseId/analysis/timeline` | Merge | Activity timeline: the workspace timeline |
| F5 | Location and movement | `/cases/:caseId/analysis/location` | Keep | Map, rebuilt on v5 with the scrubber and co-location |
| F6 | Co-location | `/cases/:caseId/analysis/colocation` | Merge | Co-location: Map and Analyse |
| F7 | Handset and SIM changes | `/cases/:caseId/analysis/devices` | Merge | Handset and SIM changes: Analyse question |
| F8 | IPDR sessions and IP attribution | `/cases/:caseId/analysis/ipdr` | Merge | IPDR: Analyse question "Internet sessions" |
| F9 | Patterns and anomalies | `/cases/:caseId/analysis/patterns` | Merge | Patterns: Analyse, "Who talks to whom" tab |
| F10 | Tower in case | `/cases/:caseId/analysis/towers/:cellId` | Delete | Tower in case: tower detail in the Map side panel |
| F11 | Contact network | `/cases/:caseId/network` | Keep | Network graph, rebuilt on v5 with Explain |
| F19 | Tower dumps | `/cases/:caseId/analysis/dumps` | Merge | Tower dumps: Records (one file) and Analyse |
| D8 | Data quality | `/cases/:caseId/quality` | Merge | Case data quality: File detail |
| F12 | CGNAT resolver | `/cases/:caseId/analysis/cgnat` | Merge | CGNAT resolver: Analyse, Internet sessions |
| F13 | Co-travel and convoy | `/cases/:caseId/analysis/cotravel` | Delete | Co-travel: replaced by co-location |
| F14 | Silent handover | `/cases/:caseId/analysis/handover` | Delete | Silent handover |
| F15 | Dark calls | `/cases/:caseId/analysis/darkcalls` | Delete | Dark calls: service indicators in Internet sessions |
| F16 | Lead Hunter | `/cases/:caseId/analysis/leads` | Delete | Lead Hunter |
| F17 | Calls between subjects | `/cases/:caseId/analysis/direct` | Merge | Calls between subjects: Ask and Analyse |
| F20 | Analysis question | `/cases/:caseId/analysis/q/:tool` | Keep | Analysis question |
| F21 | Compare files | `/cases/:caseId/analysis/compare` | Keep | Compare files |
| F18 | Night activity | `/cases/:caseId/analysis/night` | Merge | Night activity: Analyse question |
| G1 | Assistant: new conversation | `/cases/:caseId/assistant` | Keep | Ask |
| G2 | Assistant conversation | `/cases/:caseId/assistant/:threadId` | Merge | Assistant conversation: Ask |
| G3 | Answer evidence view | `/cases/:caseId/assistant/:threadId/answers/:answerId` | Merge | Answer evidence: citations open Records |
| H0 | All boards | `/boards` | Delete | All boards |
| H1 | Boards | `/cases/:caseId/boards` | Delete | Boards |
| H2 | Board editor | `/cases/:caseId/boards/:boardId` | Delete | Board editor |
| H3 | Board versions | `/cases/:caseId/boards/:boardId/versions` | Delete | Board versions |
| H4 | Board print layout | `/cases/:caseId/boards/:boardId/print` | Delete | Board print |
| I1 | Findings | `/cases/:caseId/findings` | Keep | Findings and report |
| I2 | Finding detail and verification | `/cases/:caseId/findings/:findingId` | Merge | Finding detail: the checklist in Findings |
| I8 | Courtroom storyboard | `/cases/:caseId/storyboard` | Delete | Courtroom storyboard |
| I9 | Court certificate (Sec. 63 BSA) | `/cases/:caseId/section63` | Merge | Section 63 pack: Court certificate draft (D7) |
| I3 | Reports | `/cases/:caseId/reports` | Merge | Reports: Findings and report |
| I4 | New report | `/cases/:caseId/reports/new` | Merge | New report: Findings and report |
| I5 | Report editor | `/cases/:caseId/reports/:reportId` | Merge | Report editor: Findings and report |
| I6 | Report review | `/cases/:caseId/reports/:reportId/review` | Delete | Report review workflow |
| I7 | Report preview and issue | `/cases/:caseId/reports/:reportId/export` | Merge | Report preview: PDF and Excel export |
| J1 | Records check | `/records-check` | Delete | Records check |
| J3 | Records check history | `/records-check/history` | Delete | Records check history |
| J2 | Records check result | `/records-check/:requestId` | Delete | Records check result |
| K1 | Requisitions | `/requisitions` | Delete | Requisitions |
| K2 | New requisition | `/requisitions/new` | Delete | New requisition |
| K3 | Requisition detail | `/requisitions/:requisitionId` | Delete | Requisition detail |
| L1 | Number lookup | `/lookup/number/:msisdn` | Merge | Number lookup: global search |
| L2 | IMEI lookup | `/lookup/imei/:imei` | Merge | IMEI lookup: global search |
| L3 | IP address lookup | `/lookup/ip/:ip` | Merge | IP lookup: global search and Internet sessions |
| M1 | Playbooks | `/playbooks` | Delete | Playbooks |
| M2 | Playbook detail | `/playbooks/:playbookId` | Delete | Playbook detail |
| M3 | Edit playbook | `/playbooks/:playbookId/edit` | Delete | Edit playbook |
| N1 | Cell towers | `/reference/towers` | Keep | Cell towers: tower list import (2.4) |
| N2 | Import tower list | `/reference/towers/import` | Merge | Import tower list: Cell towers |
| N3 | Operator file formats | `/reference/operator-formats` | Delete | Operator file formats: the layout registry is automatic |
| N4 | Operator format detail | `/reference/operator-formats/:formatId` | Delete | Operator format detail |
| N5 | IP ranges and service numbers | `/reference/ip-ranges` | Delete | IP ranges and service numbers |
| T3 | Enrichment lists | `/reference/enrichment` | Delete | Enrichment lists |
| O1 | Unit supervision | `/supervision` | Delete | Unit supervision: supervisors use the case list |
| T2 | Unit automation | `/supervision/automation` | Delete | Unit automation |
| O2 | Review queue | `/supervision/reviews` | Delete | Review queue |
| P1 | Administration overview | `/admin` | Keep | Administration overview |
| P2 | Users | `/admin/users` | Keep | Users (read-only from the unit server) |
| P4 | Add user | `/admin/users/new` | Delete | Add user: done on the unit server |
| P3 | User detail | `/admin/users/:userId` | Delete | User detail |
| P5 | Roles and permissions | `/admin/roles` | Keep | Roles and permissions |
| P6 | Units | `/admin/units` | Delete | Units |
| P7 | Retention and deletion | `/admin/retention` | Keep | Retention and deletion |
| P8 | Audit log | `/admin/audit` | Keep | Audit log |
| P9 | Audit chain verification | `/admin/audit/verify` | Merge | Audit chain verification: System health |
| P10 | System health and jobs | `/admin/system` | Keep | System health |
| P12 | Devices | `/admin/devices` | Delete | Devices: device certificates stay in ops scripts |
| P11 | Backups | `/admin/backups` | Keep | Backups |
| T1 | Automatic job | `/automation/jobs/:jobId` | Delete | Automatic job |
| Q1 | Not permitted | `/403` | Keep | Not permitted |
| Q2 | Page not found | `/404` | Keep | Page not found |
| Q3 | Something went wrong | `/500` | Keep | Something went wrong |
| Q4 | Maintenance | `/maintenance` | Keep | Maintenance |
| Q5 | Connection lost | `/offline` | Keep | Connection lost |

## 1.2 and 1.4 One product on the v5 engine

Removed:

- Unit server: the old tool registry and its tools (`app/ai/registry.py`, `app/ai/tools/`), the PS03 analytics
  (`app/analytics/`, including `ps03.py` with its hard-coded `SUBJECTS`), the v4 automation and job runner
  (`app/automation/`, `app/jobs/`, `app/api_automation.py`), the old evidence API (`app/evidence_api.py`), the legacy
  switch (`app/legacy.py`, `ANIK_LEGACY_DEMO`), the fixed case memberships and lead IOs of the old demo cases
  (`auth/officers.py`), the hard-coded case table (`cases_meta.py`), the old model evaluation endpoint and its file.
  The nightly work that was worth keeping (audit chain check, backup, restore test) is now `app/upkeep.py`.
- Data: `data/ps03/` (the old demo case files), `backend/data/` (the old training fixture), `_generators/ps03/synth_story.py`.
  The layout generator moved to `seed/synth_layouts.py`.
- Web: 77 route files merged or deleted as in the table above; the in-page server's case data and analysis code
  (`server/api2.ts`, `api4.ts`, `api5.ts`, `analytics*.ts`, `assistant.ts`, `boards.ts`, `automation.ts`, `seedFiles.ts`,
  `fixtures.ts`, `cgnatSamples.ts`, `ingest.ts`, `server/ps03/`), the old components that read it (boards, watch list,
  briefing, requisition drafts, intake panel, the old evidence panel and chart data), the old in-page tests and the
  parser parity test, the developer pages, and 14 browser scripts written for the old case.
- Tests: 17 test files of the old pipeline. The API, page-data, session, mTLS and public-surface tests now run on the
  demo case through the v5 endpoints, and add an IDOR test (another case, its files and rows by id).

Rebuilt on the unit server in this item: File detail (D3, now with the validation report and custody), Location (F5) and
Network (F11) as the v5 analysis views, New case (C2, one card), System health (P10) and Backups (P11) on
`/api/admin/health` and `/api/admin/backups` (real disk, imports, model, audit chain, backup and restore test; the old
page showed made-up services). The egress check, the AI check, the VAPT retest and the desktop smoke test and drills
now use the demo case and the v5 endpoints.

Not offered until their item is done (`PENDING` in `backend/app/auth/routes.py`): D7 court certificate draft (2.3) and
N1 cell towers (2.4).

Grep proof, run after the change, outside docs and the progress log:

```
$ git grep -nE "CR-2026-0214|CR-2026-0142|CR-2026-0131|CR-2026-0160|CR-2025-0877|CR-2026-0098|\bSUBJECTS\b|ps03|PS03|LEGACY_DEMO|legacyOn|ANIK_PS03|\blegacy\b" \
    -- . ':!docs' ':!PROGRESS.md' ':!BUGS.md' ':!MORNING.md' ':!ss' ':!web/package-lock.json'
(no output)
```

## 2.1 Field check on the organisers' sample

Done in the previous round and part of the pass criteria of `scripts/v5_parser_coverage.py` since then. Run again on
29-11-2026 (counts only, file names never printed): 110 files, 110 recognised, 0 sent to mapping, 0 silent zeros,
0 crashes, none below 98 percent read; field check: 0 files flagged.

## 2.2 Excel and spreadsheet damage

- Excel versions of one layout per operator (Airtel CDR, Jio CDR, Vodafone Idea CDR, BSNL CDR) are made from the
  synthetic CSVs in the test, the way a spreadsheet stores them (numbers as numbers, dates as dates, `="..."` cells as
  their values). Each reads to the same layout, row count and values as its CSV (`backend/tests/test_v5_sheets.py`),
  and the older .xls format too.
- A file opened in a spreadsheet and saved again is found. Numbers in E+ form (7.0011E+09) in any number, IMEI, IMSI
  or cell ID cell, and IMEIs that lost their leading zero (14 digits where a zero in front gives a valid check digit;
  decided per file, because a real 14 digit IMEI passes that test only one time in ten) are blanked in the normalised
  row, so no search, analysis or answer ever uses them. The row is kept and marked damaged, and File detail says why
  in plain words and asks for the file again as sent. A test with 14 digit IMEIs that are not damaged checks that
  nothing is flagged by mistake.
- On the organisers' sample (counts only): 4 IPDR files carry numbers in E+ form (17,576 rows; IMSI, device ID and
  cell ID columns, and in one file the mobile number). They are now marked damaged with the reason. No IMEI was found
  without its leading zero. 110 of 110 files still recognised, field check 0 flagged.

## 2.3 Custody details, custody log, Section 63 draft

- Add evidence asks who sent the files (the operator's office), the operator's nodal officer, when they were
  received, how (email, operator portal, pen drive, disc, by hand) and the request or reference number. These are
  stored with the file's SHA-256 and written into the audit chain on receipt. The demo files carry synthetic values.
- File detail shows them beside the hash, and a custody log: every audit event that names the file (received and
  hashed, read into the case, mapping, rows opened, used in analyses, answers and the report, hash checks, certificate
  drafts), newest first. "Check the hash now" re-hashes the write-once original.
- Court certificate draft (D7) makes Part A of the certificate under Section 63(4)(c) BSA as PDF in English or Hindi,
  from those details. It re-checks the hash first and refuses a file that no longer matches. Investigating officers
  and supervisors may draft it; analysts may not. Part B (the expert) is left blank, and the draft says to attach the
  operator's own certificate and to sign by hand.
- Tests: `backend/tests/test_custody.py` (details, log, hash check, both languages, roles, a changed original refused).

## 2.4 Cell tower list

- Cell towers (N1) imports the unit's tower list from CSV or Excel. The cell ID, latitude, longitude, azimuth, address
  and operator columns are found by their names (CGI, Cell ID, Latitude, Long and similar), after any banner lines;
  when the cell ID or the position cannot be found, the officer chooses the columns from a preview. Rows without a cell
  ID, with an unreadable position or a position outside India are counted and left out. A new list adds to the old
  one; a tower in both takes the new position. Investigating officers, supervisors and administrators may import;
  analysts may read.
- Records and the list are joined on the cell ID with punctuation and case removed, so 404-70-1402-21007 and
  40470140221007 are the same tower. The position comes from the row itself, then from any row of the case for that
  cell, then from the list. A tower in none of them is "position unknown" in the location view, with a count and a link
  to import a list; nothing is guessed.
- The demo seed imports a synthetic Ajmer tower list (24 cells of 6 sites) and leaves the seventh site out on purpose.
- Tests: `backend/tests/test_towers.py` (names found, mapping by hand, Excel, skipped rows, unknown positions, roles).

## 2.5 Validation report

File detail (D3) now opens with one line an officer can read at a glance: rows read out of data lines with the
percentage, lines left out, exact duplicates, rows damaged by a spreadsheet, a stated total that differs, rows outside
the requested period, or "Nothing else to check". It is marked amber when something needs a look. The full report
(layout, header row, the reasons lines were left out, empty fields, timings) opens under "Show the full validation
report". The custody details follow, with dates as DD-MM-YYYY (also in the PDF report).

## 3.1 and 3.2 Router and understanding

- The model only routes: JSON constrained to a schema and checked again by hand (unknown keys, wrong types, an
  unknown analysis all fail). It has 8 seconds (`ANIK_ROUTER_BUDGET_S`); after that, or on any invalid reply, the rules
  route and the answer says so. Numbers, labels, IPs and dates the model returns are kept only when the question holds
  them. A new analysis can be chosen: co-location (two subjects on one tower).
- Numbers are found however written (+91 70011 00001, 070011-00001, Devanagari digits). Subjects are found by label:
  suspect 2, S2, suspect no. 1, the complainant, victim, संदिग्ध 2, शिकायतकर्ता. Dates: kal raat or last night
  (18:00 to 06:00), yesterday, parso, today, last N days, last week, this week, pichle mahine, 12 August, 12 अगस्त,
  12-08-2026; counted from the last record of the case.
- Tests: `backend/tests/test_ask_understanding.py` (29 cases, including a slow model, invalid replies, a made-up
  number dropped, and injection attempts never routed).

## 3.3 Answer format

An answer is one line (a short sentence per analysis, with the dates used), then up to five facts each citing file
and line, a bar chart of the same rows where numbers compare, the rows as a table behind "Show the rows", "Open in
Records" with the same filters (number, dates, night), "Keep as an observation", which model routed it, and two or
three follow-up questions as buttons. Everything is in the language of the question. Subjects show by their short
label (7001100001 (Suspect 1)); dates read DD-MM-YYYY. The Ask page shows where questions go: "Local model, nothing
leaves this computer", "Groq, only your question is sent" or "Built-in rules". v5 flow: 31 of 31.

## 3.4 Explain

Every analysis view, including the network graph (Numbers shared by suspects), has an Explain button. It opens a panel
under the filters with how to read the view in plain words, then the view's answer and its main facts, each citing its
file and line, in the officer's language. It is written from the view's own rows by templates, never by the model, and
audited (`analysis.explained`). Two views were added to Analyse: "Were suspects on the same tower" (co-location) and
"Anything unusual" (patterns, including call bursts). Co-location now joins on cell and 15 minute time bucket instead
of a range join: 0.5 s instead of 31 s on the 470,000 row demo case.

## 3.5 Case summary

"Case summary" on the case Overview builds one page in the officer's language: the data held (records, files, dates,
operators), findings checked by an officer with who checked them and when, observations kept but not yet checked
(labelled "Not yet checked by an officer"), and what the main analyses show (shared numbers, night contacts, handset
and SIM changes, co-location, unusual patterns), also labelled as not yet checked. Every fact cites its file and line;
nothing is written by the model. It prints from the browser. Under a second on the demo case.

## 3.6 Prompt injection

- Questions: control and direction characters are removed, Devanagari digits made plain, length cut to 1,000. Attempts
  to change the rules, reveal the prompt or keys, switch roles, delete or export are caught by a guard before any model
  and answered "The uploaded data does not show this". The system prompt also tells the model the question is data.
- The model's reply is validated against the schema by hand; unknown keys (a "case" key, for example), wrong types and
  unknown analyses fall back to the rules, and numbers it adds that the question does not hold are dropped. The answer
  is always written from the rows of this case only.
- Evidence files: nothing from them is ever sent to the model, nor are subject labels. Text in a cell, such as an
  instruction or HTML, is shown only as a cited value. Found and fixed during this item: the map built tower names with
  innerHTML, and a tower name comes from operator files; it is now text only, and `make check` fails on any innerHTML.
- Tests: `backend/tests/test_injection.py` (8: file content never in any model prompt, instructions in rows shown as
  cited data, a reply that names another case or adds a number, five injected questions) and the 7 injection cases in
  `test_ask_understanding.py`. `scripts/vapt_retest.py` repeats them against the running server.

## 3.7 Ask evaluation

`backend/tests/ask_eval.json`: 40 questions on the demo case (14 Hinglish or Hindi), 32 answerable with the analysis
they need and, for 17, a value a cited fact must hold (the hub number, the night contact, the swapped handset, the new
SIM, the subscriber behind IP and port, the meeting tower); 8 unanswerable (weather, guilt twice, name and address,
call content, an injection, a cricket score). Run with `backend/.venv/bin/python scripts/ask_eval.py [--provider
ollama|groq]`; the rules-only run is also a test (`test_ask_eval.py`). Results on 29-11-2026:

| Router | Right | Unanswerable refused | Routed by the model | Median time |
|---|---|---|---|---|
| Rules only (no model) | 40 of 40 (100%) | 8 of 8 | 0 | 27 ms |
| Local model (qwen3:8b on Ollama) | 40 of 40 (100%) | 8 of 8 | 35 | 4.0 s |
| Groq (gpt-oss-120b), paced to its rate limit | 40 of 40 (100%) | 8 of 8 | 35 | 0.75 s |

Targets: 90 percent with a model, 60 percent without, every unanswerable refused: all met. Found and fixed while
building the set: the model filled in dates the question never gave (dates now come only from the question), "between"
missed a single SMS outside the first 500 contacts, "who will win" was routed to contacts, and "change their SIM" was
missed. The rules score is on questions written alongside the rules, so it is an upper bound; the model scores are the
ones that carry over to new wording. A first unpaced Groq run hit its free tier rate limit on 7 questions; the rules
answered those correctly, as designed.

## 4.2 Shell and case workspace

- A dark frame holds a narrow icon rail (Home, Cases, Search, New case, Settings, Help, the officer) and the warm grey
  stage. Settings has two pill groups, "My settings" and "Unit administration", each with its own pages.
- A case opens as a workspace: a round close button, the case title and number, and pill tabs Overview, Records,
  Analyse, Map, Ask, Findings and report. The tabs keep the chosen dates, subject and files.
- Overview: the subject strip (choose one to filter every tab), the case figures as big numbers with small units, the
  next step, the investigation timeline (handset and SIM changes, the rarest co-locations, call bursts; each card
  opens its row; the newest marked in lime) with period pills, then operators, FIR and team.
- A collapsible activity panel on the right (what was done in the case, newest first; the choice is remembered) and
  the date scrubber along the bottom: records per day, drag to choose a period, arrow keys move it, Escape clears it.
  The period goes into the address and every tab uses it.
- Layout checked at 1024, 1366, 1440 wide without sideways scroll; wide tables and the timeline scroll inside their card.

## 4.3 Sign-in

One split card on the dark frame: the form on the left (ANIK mark, language picker, the greeting heading the brief names, pill fields for
Officer ID and password with show or hide, one pill button), an abstract forest and lime field on the right, no social
buttons. The second factor keeps the same card. All text is in the catalogue.

## 4.4 Pages

- Home: a greeting, Continue on the case worked last (files, records, last work), four counts that open their lists,
  and "Today in your cases" (the latest events).
- Cases: the unit server's list with pills (All, Mine, Needing action), search by title, number or FIR, and a table:
  title and number, crime head, files (and how many wait), records, observations to check, lead officer, last work.
- Analyse: one card per question with its one sentence and a small chart of the same numbers. Two views added:
  "Network of shared numbers" and the co-location and patterns views from 3.4.
- Network: the subjects and the numbers they share; the hub (the number most subjects are in touch with) in lime;
  choosing a number fills the side panel (who it is in touch with, how often, the source row); Explain on top.
- Map: compare a second subject on the same map, co-location moments as lime rings with a count, one marker per tower,
  the last 30 towers unless dates are chosen, Play on the scrubber steps through the days; without map tiles the case
  data is drawn on a plain background with "Map background not installed".
- Ask: suggested questions, cited cards, the model badge (3.3).
- Findings and report: a checklist (observations to check first, then decided ones) beside a report editor (title,
  introduction, verified findings to include, conclusion), saved on the unit server as you type, with a live preview.
  The PDF and the Excel carry the draft and use the officer's language for headings, sheet and column names.
- Settings: "My settings" and "Unit administration" as separate pill groups; the admin pages are plain tables.
- Saathi: a quieter six step walkthrough on first sign-in (skip any time, replay from Help), in both languages.
