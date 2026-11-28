# Automation (v4)

Automation runs on the unit server (`backend/app/automation`, `backend/app/jobs`). It prepares, suggests and drafts. A person still verifies findings, signs the Section 63 certificate, submits requisitions, closes cases, decides on data quality and handles originals.

Every job runs as **"Automation, on behalf of <officer ID>"** with exactly that officer's roles and case membership. The unit's own nightly and daily jobs run as `AUTOMATION`, with no case membership. Every queue, start, result, skip, failure, retry and cancel, and every accept or dismiss of an automatic item, is written to the hash-chained audit log, `h_n = SHA-256(h_(n-1) || event_n)`. The log is kept in the state database and verified across restarts.

When the unit server is down, every place below says **"Automation is paused because the unit server is not running."** and the manual path keeps working. The page never fakes an automatic result.

## Where to see and control it

| Place | What it shows |
|---|---|
| Inbox and bell | Automatic items, tagged **Automatic**. The tag opens the job record (`/automation/jobs/:id`). |
| Case settings, Automation | One switch per automation, **Pause all automation for this case**, and the last 50 runs with Run again. Only the lead IO and supervisors can change these. |
| Supervision, Automation (`/supervision/automation`) | Jobs by case, failures and paused cases across the unit (supervisors). |
| Settings, System health, Automation | Runner state, queue, last failures, last nightly run, last digest, and **Run the nightly checks now**. |
| Preferences | **Daily automation digest** switch; the briefing follows the interface language. |

## The automations

| Automation (switch) | Trigger | What it does | What it may not do | Output appears |
|---|---|---|---|---|
| Intake (`intake`) | A settled file in `backend/data/intake/<case>/`, polled every 5 s, or a file added through Evidence, **Add evidence** (sent to `POST /api/cases/<case>/evidence`, the same job; it imports even when the intake switch is off, because the officer chose the file) | SHA-256, write-once copy, hash again, header fingerprint against the saved operator formats, every date checked against the format's order, duplicate hash check, rows parsed with file and row, new dataset version | Guess a layout or date order; import a duplicate; change or delete an original | Evidence, **Intake folder** tab (Imported automatically, Needs your mapping, Duplicate of ...); Inbox item to the lead IO when a file waits |
| Case refresh (`refresh`) | Every new dataset version; skipped when a newer version exists | Runs the playbook queries on the version through the tool registry and stores a snapshot. Writes **What changed** against the previous version: new common numbers, device and SIM changes, tower dump presence, co-travel, silent handover, direct contact, lead scores, unknown towers, quality problems, cross-case identifiers. Each line cites query, version and rows and passes the validator. | Write a finding; show a figure that is not in the query output | Case overview, **What changed** (Pin to board, Draft finding); one Inbox item per member |
| Briefing (`briefing`) | After each refresh | Fixed answer structure (key findings, evidence, why this data, method, limits), Hindi for officers who read Hindi. The model only ranks result sets (names and row counts); the composer writes every word. | Name a subscriber, infer ownership, use guilt or certainty words (the same validator and refusal guard as Ask) | Ask page, first item, with Ask about this; Inbox item to the lead IO and co-investigators |
| Watchlists (`watchlist`) | Every new dataset version, in any case | Checks numbers and IMEIs against active entries | Show case data to an officer who is not a member of the case with the hit | Bell and Inbox. Members get the records; others get "This identifier also appears in another case. Ask your supervisor for access." |
| Enrichment (`enrichment`) | Part of each refresh | Handset from the TAC list, operator and circle from the number series list, service from IP ranges: labelled values beside rows, each naming its list and version, or "Not in reference list" | Change a record | What changed, Handset and SIM changes; lists under Settings, Reference, **Enrichment lists** (administrator edits) |
| Drafted requisitions (`drafts`) | After each refresh | Drafts for identifiers with no data in the case (outside leads, new SIMs in subject handsets, new IMEIs), linked to rows, with a suggested recipient | Send or submit for approval (there is no code path for it); fill the legal authority, the date range justification or the signature | Requisitions, **Drafted automatically**, with Open as requisition; one Inbox item per refresh |
| Reports (`reports`) | A person verifies a finding | Rechecks the SHA-256 of the originals it cites. The page then refreshes the citing draft reports and marks them **Draft updated automatically on <date>** until a person reviews them, and attaches the recheck to the Section 63 draft. | Verify, sign, issue, or fill the certifying officer | Report editor banner; Section 63 page banner; a mismatch alerts the supervisors and the lead IO |
| Nightly (unit) | 01:30 IST | Audit chain, SHA-256 of every original, watchlist expiry, the saved question set on the router, refresh of stale cases | Run the model evaluation (that stays a manual run) | System health; a chain break alerts supervisors and the administrator; a mismatch alerts supervisors (and the administrator without case data) |
| Daily digest (unit) | 09:00 IST | One Inbox item per officer: files imported, files waiting, refreshes, watchlist hits, drafted requisitions | Include findings and approvals, which live in the page (on Home) | Inbox; off in Preferences |

## Turning it off

- **One automation in one case:** Case settings, Automation, its switch.
- **Everything in one case:** **Pause all automation for this case**. Queued jobs for the case are skipped, and intake leaves new files in the folder.
- **The digest for yourself:** Preferences, **Daily automation digest**.
- **The whole unit server:** start it with `ANIK_AUTOMATION=0`. The worker does not start; the API still answers.

## Storage

`backend/data/state/anik.db` (SQLite, standard library, git ignored) holds jobs, the audit chain, dataset versions, automation items, refresh snapshots, briefings, watchlists, reference lists, drafts and settings. Originals are kept write-once under `backend/data/state/cases/<case>/originals/<sha256>/`. The interface is narrow (docs/decisions.md, item 19), so it can move to the PostgreSQL job queue in compose.
