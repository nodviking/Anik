# Automation plan (v4)

Written before the code. The goal: work an officer starts by hand today starts on its own, runs in the background on the unit server and lands in the Inbox for review. Nothing automatic changes evidence, decides a finding or sends anything out of the case.

## Where things live today

| Piece | Where | Reused as |
|---|---|---|
| Cases, members, findings, reports, boards, Inbox, requisitions, playbooks | In-page server (`web/src/server`), in memory, resets on reload | Stays in-page. The page reads automation results from the unit server and shows them beside its own data. |
| PS03 operator files, parsers, analytics (contacts, common, direct links, device changes, dump presence, co-travel, silent handover, leads, data quality, case files with manifest check) | FastAPI unit server, `backend/app/analytics/ps03.py`, `ps03_tools.py` | The case refresh runs these named queries, unchanged except that they read a dataset version's files instead of the whole folder. |
| Tool registry with permission tags and row budgets | `backend/app/ai/registry.py` | Every automatic query goes through `registry.run` as the officer on whose behalf the job runs. |
| Assistant validator, template composer, refusal forms, model choice (Ollama or Groq) | `backend/app/ai/assistant.py` | The briefing composer calls `validate`, `numbers_in` and the same refusal guard. |
| Permission matrix and membership | `backend/app/auth/permissions.py` | New actions added (`automation.read`, `automation.manage`, `watchlist.edit`, `watchlist.supervise`, `reference.edit`). |
| Hash chained audit | `backend/app/main.py` `audit()` (memory only) | Moved to `backend/app/auditlog.py`, kept in memory and appended to the state database so it survives a restart. Same formula. |
| Python and TypeScript PS03 parsers | `backend/app/analytics/ps03.py`, `web/src/server/ps03/parse.ts` | A parity test compares both on every PS03 file. |
| System health, Case settings, Requisitions, Inbox, bell, Preferences, Evidence, Case overview, Ask | Web routes P10, C11, K1/K2, B2, shell Bell, B7, D1, C3, G1 | Each gets an automation section fed by the unit server; when it is down they say "Automation is paused because the unit server is not running" and keep the manual path. |

## What gets added

All automation lives on the unit server, because the page is not running at night and its state resets on reload.

1. **State database**: SQLite through the standard library (`sqlite3`), file `backend/data/state/anik.db` (git ignored). No new dependency. Tables: jobs, job_events, case_store (originals and dataset versions), automation_items (Inbox items), refresh snapshots, watchlist, reference lists, requisition drafts, case automation settings, officer preferences, audit.
2. **Job runner** (`backend/app/jobs/`): registry of job types by name, one asyncio worker started in the FastAPI lifespan, retries with backoff, a time limit per job (run in a worker thread, the attempt is abandoned and marked failed when it overruns), idempotency keys, cancel, and restart recovery (jobs left `running` by a crash go back to `queued`). The narrow interface (`enqueue`, `get`, `list`, `cancel`, `register`) is what a PostgreSQL queue would implement later.
3. **Case store and intake** (`backend/app/automation/intake.py`): one intake folder per case, polled every 5 seconds. A file is hashed, kept write-once under `backend/data/state/cases/<case>/originals/<sha256>`, detected by the same header fingerprint the parser uses, checked for date-order ambiguity and duplicate hash, and either imported (new dataset version) or held as "Needs your mapping" or "Duplicate of <file>" with an Inbox item for the lead IO. Chain of custody: intake folder, station, seen at, hash at intake and hash after the write-once copy.
4. **Case refresh** (`refresh.py`): runs on every new dataset version. Runs the playbook steps plus the full list of unit server queries, stores a snapshot, compares it with the previous version and writes "What changed" lines, each citing query, version and rows.
5. **Briefing** (`briefing.py`): the fixed answer structure from the snapshot only, through the validator. The model (when up) picks which results to lead with; the composer writes every word. Hindi path for officers whose preference is Hindi.
6. **Watchlists** (`watchlist.py`): entries with reason, owner, expiry; checked against every new dataset version in any case on the server. Members get the hit with citations; non-members get only the sentence about another case.
7. **Reference lists and enrichment** (`reference.py`): TAC, IP ranges, number series. Versioned, administrator edits only, seeded with synthetic rows. Enrichment adds labelled values beside the original, never in it.
8. **Drafted requisitions** (`drafts.py`): from leads with no data in the case. Never sent, never submitted.
9. **Report refresh and hash recheck**: the page reports a person's verification to the unit server, a job rechecks the originals and returns the result; the page marks the report "Draft updated automatically on <date>" only from that job's result.
10. **Scheduler**: nightly 01:30 IST and daily 09:00 IST, computed in IST without a cron library.
11. **API**: `/api/jobs`, `/api/automation/*`, `/api/cases/{id}/automation`, `/api/watchlist`, `/api/reference/*`, all through the permission table.
12. **Web**: a small client (`web/src/server/automation.ts`), an "Automatic" tag that opens the job record (new route `/automation/jobs/:jobId`), sections on Inbox, bell, Evidence, Case overview, Ask, Requisitions, Case settings (Automation tab), Preferences (digest), System health, three reference pages and a supervisor view (`/supervision/automation`). Hindi labels for new navigation.

## Order of work

Each step is tested and committed before the next.

1. Plan (this file), state database, audit persistence, job runner, jobs API, System health section, paused banner.
2. Case store, dataset versions, intake polling, parity test, Evidence section.
3. Case refresh, What changed, Inbox items, Case overview card.
4. Briefing, Ask page item, evaluation questions.
5. Watchlists, add from identifiers, alerts, supervisor expiry.
6. Reference lists and enrichment.
7. Drafted requisitions.
8. Report refresh and Section 63 hash recheck.
9. Scheduler: nightly and daily digest, Preferences toggle.
10. Automation controls in Case settings, supervisor view, Automatic tags.
11. Golden automatic path test, permission tests for every new endpoint, audit at 1,000 jobs, end-to-end flows, docs (automation.md, demo script, README, BUGS).

## Known conflicts, decided in favour of existing decisions

- **Queries that exist only in the page** (patterns, co-location of two subjects, usual towers, timeline) cannot run on the unit server without rewriting them in Python. The refresh runs every unit server query and lists the page-only ones as not yet automated (BUGS.md).
- **Findings and reports live in the page.** Automation never writes them. The page asks the unit server to recheck hashes when a person verifies; the label changes only from the job result.
- **The PostgreSQL job queue in compose is not exercised** (README, item 1). The SQLite store keeps the same interface (docs/decisions.md).
