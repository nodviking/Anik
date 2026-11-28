# TRINETRA: full build prompt

You are a senior product engineer and product designer. Build **TRINETRA**, a CDR and IPDR investigation workspace for cyber police officers, as a working web application. The attached specification PDF, `TRINETRA_Product_IA_UX_Architecture_Spec.pdf`, is the single source of truth. This prompt restates it in build order. Where this prompt and the PDF differ, the PDF wins. Build every one of the 101 routes listed in Part 7 of this prompt. Do not skip, merge or rename routes.

Read this whole prompt and the whole PDF before writing any code.

---

## 1. Product in one paragraph

TRINETRA runs on a unit or state police server, with no internet dependency. A **case** holds everything for one investigation: legal authority and scope, members, evidence files exactly as received (hashed, read-only), normalised records, standard analyses, conversations with an AI assistant, link analysis boards, findings verified by a second officer, reports, requisitions and an append-only audit trail. The software does the mechanical work (cleaning, joining, counting, mapping) and shows facts with their sources. The officer makes every judgement. Nothing in the product names a culprit or ranks people by guilt.

**Users.** Officers aged 30 to 50, experienced investigators, moderate software confidence. They work on 21 to 24 inch station desktops (1920 by 1080), some 1366 by 768 laptops, Chrome or Edge on Windows, often on shared computers, with frequent interruptions. They print a lot. They use Hindi and English.

**Roles.** Investigating Officer (IO), Analyst (AN), Supervisor (SV), Administrator (AD), Legal reviewer (RV), Auditor (AU). PDF Chapter 2 and Chapter 8 define what each role can do. The access list on every route in Part 7 of this prompt is binding.

---

## 2. Product principles (enforce in every screen)

1. **Every number has a source.** Each count, time, place or statement links to the record rows behind it, and each row links to the original file and row number, with the file's SHA-256 hash. A figure without a source is not shown.
2. **The officer decides.** Analyses and assistant answers carry the label *Unverified* until a different officer verifies them. No "prime suspect", no guilt scores, no verdict language. "Who is most connected" answers show the factors.
3. **Plain words, same place every time.** Officers' own vocabulary (calls, numbers, towers, handset, FIR). The primary action always sits top right of the content area. Buttons carry text labels.
4. **Calm by default.** Two colours. No animation for attention, no badges, no gamification, no alarm colours. Urgency shows through wording and ordering.
5. **Lawful by design.** Files enter only through a case with recorded legal authority and scope. Access is need-to-know per case. Every action goes into a hash-chained audit log.
6. **Nothing lost, nothing silent.** Drafts autosave. Bad rows get flagged and kept. Deletion needs two approvals. Errors say what happened and what to do next.
7. **Works on the station network.** Fast on modest hardware, survives short outages, prints cleanly in one colour.

---

## 3. Visual direction

### 3.1 Reference images
The reference images sit in the references folder inside the TRINETRA project directory (for example `TRINETRA/references/`). Before writing any UI code:

1. Open every image in that folder.
2. For each image, write down in a scratch file (`docs/visual-notes.md`) what to take from it: grid, margins, type scale, use of rules and whitespace, how lists and tables are laid out, how headings are cropped and sized, how imagery is framed.
3. Note what **not** to take: anything that clashes with the two-colour rule, the readability rules, or the "calm, not gamified" principle below.

The references have a clear character, and the product should inherit it:
- **Editorial, magazine-like layout**: a warm off-white paper background, oversized condensed display type used sparingly for page and case titles, thin horizontal rules dividing sections, lists set as ruled tables with small uppercase labels, generous margins, asymmetric grids with a narrow text column beside a wide content column, large numerals for key counts.
- **Investigation board idea**: cards pinned on a surface and joined by lines, with a printed-newspaper summary card. Keep the *structure* (cards, connecting lines, a summary clipping, status stamps). Drop pixel art, cork textures, cartoon portraits and game-style lettering. PDF Chapter 16 sets the board style: grid paper, rectangles, straight labelled lines, printable.

### 3.2 Design tokens (exact)
- **Colours.** Exactly two colour families.
  - Ink `#161616` with tints: 65 percent for secondary text, 30 percent for borders, 8 percent for table headers and quiet fills.
  - Accent navy `#1F3A68` with a 12 percent tint for selected rows and active navigation.
  - Page background: an off-white paper tint `#F7F5EF`; cards and inputs on pure white.
  - No red, amber, green, purple or gradients anywhere, including charts, maps, focus rings and status labels.
- **Type.**
  - Fira Sans for interface text, Fira Mono for numbers, IMEI, hashes and times in tables, Noto Sans Devanagari for Hindi. Bebas Neue (or a similar condensed grotesque) only for the case title in the case strip, the sign-in hero and dashboard greeting numerals.
  - Sizes: page title 28 px SemiBold; section title 20 px SemiBold; body 16 px with line height 1.5; table text 15 px; labels 13 px Medium; minimum 13 px anywhere.
  - Serve all fonts from the app itself. No font CDN.
- **Spacing.** 8 px base unit; panels 16 px padding; 24 px between panels; left navigation 240 px fixed; side panel 360 px; dialogs 560 or 800 px; content max width 1440 px; 12-column grid with 24 px gutters.
- **Targets.** Buttons and table rows at least 40 px tall. Whole rows are clickable.
- **Borders and corners.** 1 px rules in Ink 30. Corner radius 2 to 4 px. No pill shapes except filter chips. No drop shadows except a single soft one on dialogs and the side panel.
- **Icons.** One simple outline set at 20 px, always next to a text label. Only search and help in the top bar may appear alone, and both still carry tooltips and accessible names.

### 3.3 Shells (fixed on every page)
- **Top bar** (48 px, Ink background, white text):
  - product name;
  - global search with the hint "Search numbers, IMEI, IP, cases, people (/)";
  - Inbox with unread count;
  - Help;
  - officer name menu (profile, switch unit, lock, sign out).
- **Global left navigation** (outside a case): Dashboard, Cases, Search, Inbox, Tasks, Records check, Requisitions, Playbooks, Reference data, Supervision, Administration. Show only the areas the officer's role allows.
- **Case strip** (inside a case): case number, case title in the condensed display face, a status label in words, IO name, legal hold, retention date.
- **Case left navigation**: Overview, Evidence, Records, Subjects, Analysis (expanded: Contacts, Common numbers, Timeline, Location, Co-location, Devices, IPDR, Patterns), Network, Assistant, Boards, Findings, Reports, Notes, Tasks, Linked cases, Legal, Members, Activity, Settings.
- **Admin and account shells**: their own left navigation, listed in Part 7.
- **Page layout**: the page title sits top left with a one-line subtitle in Ink 65, and the primary action top right. Tabs sit directly under the title. Side panels open on the right and never cover the primary action.

### 3.4 Components (one look, one behaviour)
Build each once, in a shared component library with a visible catalogue page at `/dev/components`. That page is for development builds only and does not count among the 101 routes.

| Component | Rules |
|---|---|
| Primary button | Filled navy, at most one per page or dialog. Labels are verbs that say what happens ("Verify finding", never "OK" or "Submit"). |
| Secondary button | Ink outline. |
| Destructive action | Never primary, never colour-coded. Always followed by a confirmation dialog that names the object and the effect. |
| Text field | Label above the field. Required fields marked with an asterisk explained at the top of the form. Help text below in 13 px. Errors appear below the field as a full sentence. |
| Table | Every header sorts, and the sorted column says "(sorted)" in words. Numbers right aligned. Identifiers in mono. Optional thin count bars. A row click opens the side panel. Totals cover all matching rows. 50 rows per page. |
| Filter chips | Navy outline, removable one at a time. "+ Add filter" opens the filter panel. "Clear all" sits at the end. |
| Citation chip | Mono text such as `opY_B #1203`; "+N more" opens all cited rows. Identical in answers, findings, boards and reports. |
| Status label | Words in an outlined label. Only Verified, Approved and Issued use filled navy. |
| Banner | One sentence and one link, navy outline on a 7 percent navy tint. Never more than one per page. |
| Side panel | Title, then facts, then actions. Closes with Escape or the browser Back button. |
| Dialog | Title is a question that names the object. The body states the consequences. Escape cancels. |
| Stepper | Named steps; progress saved at every step. |
| Map | MapLibre with offline vector tiles served by the app. Towers as small triangles with area names. Sequences as numbered navy stops on a navy line; a comparison subject uses a dashed line. The caption "Tower shows approximate coverage area, not an exact position" is always visible and printed. |
| Charts | Ink tints for ordinary values, navy for the values asked about (for example night hours). A table alternative sits one click away. |
| Empty state | One sentence saying what is missing plus one action. No illustrations. |

---

## 4. Anti-slop rules (hard requirements)

The finished UI must read as a serious government work tool built by people who know the job. Treat each item below as a failing test.

**Banned visuals**
- AI-generated images, stock photos, 3D renders, abstract blobs, mesh gradients.
- Glassmorphism, neon, glows, sparkle or magic-wand icons for AI.
- Emoji anywhere.
- Illustrations in empty states.
- Purple or teal accents, rainbow charts.
- Rounded "bento" card grids, oversized drop shadows, floating action buttons.
- Avatars generated from initials in bright colours.
- Skeuomorphic cork boards, pixel art, game fonts.

**Banned copy**
- Marketing voice ("Unlock", "Supercharge", "Seamless", "Revolutionise", "AI-powered insights", "Let's get started!").
- Exclamation marks in interface text.
- Filler greetings and "Welcome back!" banners.
- Lorem ipsum.
- Fake testimonials or statistics.
- Questions the system asks itself ("Want to know more?").
- Conditional "if this, then that" phrasing in labels, help text or messages. State the behaviour directly: write "Rows with invalid dates stay flagged and visible" instead of a conditional sentence.
- Em dashes and en dashes anywhere: interface text, code comments, seed data, generated documents and exports. Use commas, full stops, colons or the word "to" for ranges ("22:00 to 06:00", "01-09 to 31-10").

**Banned behaviour**
- Auto-playing animation, confetti, celebratory toasts, streaks, scores, badges, leaderboards.
- An AI answer without citations.
- Any wording that calls a person a culprit, mastermind, kingpin or guilty.

**Required instead**
- Real, specific synthetic data from Section 5 in every screen and every screenshot.
- The voice of a careful senior colleague: brief, precise, neutral. PDF Chapter 13 gives the vocabulary list and before-and-after wording examples.

**Verification step before every commit:** run a search over the repository for the characters U+2013 and U+2014 and for the words "if" plus "then" within one sentence in user-facing strings. The commit fails while any match remains.

---

## 5. Synthetic data (seed exactly this, nothing real)

Create a deterministic seed for a training case. Use the same numbers everywhere: in UI examples, tests and documentation.

**Case.**
- `CR-2026-0142`, "Online investment fraud, Jaipur".
- FIR 0142/2026, Cyber PS Jaipur.
- Requisition `REQ/CYB/2026/118` dated 02-11-2026, authorised by DCP Cyber, Jaipur.
- Scope: 3 target numbers, 01-09-2026 to 31-10-2026, CDR, IPDR and tower list.
- Lead IO: Insp. Rajveer Shekhawat (Officer ID RJ-CYB-2231).
- Other members: SI M. Choudhary (co-investigator), HC Pooja Meena (analyst).
- Supervisor: ACP Sunita Meena. Unit administrator: SI Amit Rathore.

**Subjects.**

| Subject | Number | File | Format |
|---|---|---|---|
| A | +91 98291 10210 | `suspectA_operatorX.csv` | Operator X layout: CALLING_NO, CALLED_NO, CALL_DATE_TIME, DURATION, CALL_TYPE (MOC/MTC/SMSMO/SMSMT), FIRST_CELL_ID, IMEI, IMSI |
| B | +91 94144 41044 | `suspectB_operatorY.xlsx` | Operator Y layout: Target No, Other Party, Call Date, Call Time, Dur(s), Call Type (Outgoing/Incoming/SMS Out/SMS In), First Cell ID, IMEI, IMSI, Roaming Circle; DD/MM/YY dates; includes 7 exact duplicates and 6 rows with the invalid date "31/02/26" |
| C | +91 80030 27302 | `suspectC_operatorX.csv` | Operator X layout |

About 430, 360 and 300 records for A, B and C, spread over 01-09-2026 to 31-10-2026, with realistic daytime peaks and a share of night calls (22:00 to 06:00).

**Planted facts** (the analyses must find them):
- **Shared numbers.**
  - +91 98293 01930 is contacted by A, B and C: about 110, 90 and 64 times, many at night.
  - +91 90015 52855 is shared by A and B.
  - +91 94143 30733 is shared by A and C.
  - +91 81122 90229 is shared by B and C.
  - A and B also call each other directly.
- **Night of 14-10-2026** (tower sequence):

  | Time | Subject | Event | Tower |
  |---|---|---|---|
  | 18:12 | A | call | C-Scheme |
  | 20:47 | A | call | MI Road |
  | 22:31 | A | SMS to +91 94143 30733 | Bani Park |
  | 23:51 | B | call to +91 98293 01930 | Raja Park (JP-RJP-0117) |
  | 23:58 | A | outgoing call to +91 98293 01930, 312 seconds | Raja Park (JP-RJP-0117) |
  | 01:36 (15-10) | A | call | Malviya Nagar |
  | 04:10 (15-10) | A | call | Jagatpura |

  This gives a co-location of A and B at Raja Park.
- **Handset change.** A moves from IMEI 356938035643417 to 864712090388903 at 12-10-2026 21:14.
- **SIM change.** C's IMSI changes from 404700000007302 to 404700000009876 at 19-10-2026 09:02.
- **Burst then silence.** A makes 51 calls to +91 63761 19911 between 15-10 09:00 and 16-10 13:00, then none.
- **IPDR.** `ipdr_sessions.csv` holds 180 sessions for B on shared CGNAT addresses 49.36.112.12 and 49.36.113.12. Destinations fall in ranges labelled (indicative) WhatsApp/Meta 157.240.16.x, Telegram 149.154.167.x, Google 142.250.183.x, Microsoft 13.107.42.x and a CDN 103.21.244.x.
- **Towers.** `cell_tower_list.csv`, all in Jaipur:

  | Cell ID | Area | Cell ID | Area |
  |---|---|---|---|
  | JP-CSC-0412 | C-Scheme | JP-PRN-0610 | Pratap Nagar |
  | JP-MIR-0388 | MI Road | JP-SNG-0655 | Sanganer |
  | JP-BNP-0291 | Bani Park | JP-MSR-0201 | Mansarovar |
  | JP-RJP-0117 | Raja Park | JP-VSN-0720 | Vaishali Nagar |
  | JP-MVN-0140 | Malviya Nagar | JP-JTW-0233 | Jhotwara |
  | JP-JGP-0503 | Jagatpura | JP-DGP-0777 | Durgapura |

  Use plausible latitude and longitude for each area.
- **Other cases.**
  - `CR-2026-0131` "Extortion calls, Kota" contains +91 98293 01930 about 53 times. This drives the cross-case suggestion.
  - `CR-2025-0877` "Loan app harassment, Jaipur" is closed.
- **Records-check stand-in.** Seed a few people, clearly synthetic, with statuses that include "Acquitted" and "Under investigation". One of them, "Imran Qureshi", holds +91 98293 01930.

All files must be downloadable from the Data tab as sample files so the importer can be demonstrated by drag and drop.

---

## 6. Architecture and stack (PDF Part V)

- **Frontend.**
  - React, TypeScript, React Router (one module per route, named by route ID, for example `routes/C3-case-overview.tsx`).
  - TanStack Query with case-scoped cache keys; MapLibre GL with offline tiles.
  - Boards as SVG with Yjs for live collaboration.
  - i18n catalogues in English and Hindi; separate print CSS for tables, maps, boards and reports (A4 and A3, monochrome).
  - First load under 300 KB of script.
- **Backend.**
  - Python FastAPI services behind Nginx: identity, case, ingestion, analytics, assistant orchestrator, board sync, report, notification, jobs.
  - PostgreSQL 16 with row-level security per case; per-case Parquet record versions queried with DuckDB.
  - MinIO object store with object lock for originals; PostgreSQL-backed job queue.
- **AI.**
  - A local open 7B to 8B instruction model with function calling, served by vLLM or llama.cpp. No external AI API, no internet calls.
  - The model only picks tools and phrases results. Numbers and citations come from tool output through templates.
  - Validators reject any answer that lacks citations, holds a number absent from the tool result, or uses conclusive words.
- **Analytics.** Named, versioned SQL queries per PDF Chapter 37:
  - contacts, common, direct_links, timeline, tower_sequence, usual_towers;
  - colocation, device_changes, ipdr_match, patterns;
  - most_connected (factors listed; prior record capped and shown separately).

  The same queries power analysis pages, assistant tools, board drafting and report inserts.
- **Assistant tool catalogue** (PDF Chapter 15): top_contacts, top_numbers_case, common_contacts, direct_links, calls_in_window, calls_with_number, tower_sequence, usual_towers, colocation, device_changes, ipdr_lookup, ipdr_destinations, patterns, most_connected, case_summary, cross_case_identifiers, persons_of_interest.
  - Refusal forms: data does not support, outside scope, judgement of guilt requested, ambiguous question (ask one clarifying question with choices).
  - Hindi, English and Hinglish input.
- **Ingestion pipeline.**
  1. Hash in the browser and on the server; the two hashes must match.
  2. Store the original write-once.
  3. Detect the file type and the operator from a header fingerprint.
  4. Map columns against saved operator formats.
  5. Normalise: E.164 numbers, IST times, durations in seconds, MO/MT/SMS-O/SMS-T/DATA types, direction from the target number.
  6. Run quality checks: duplicates, invalid dates, missing cells, unknown towers, out of scope, IMEI check digit.
  7. Write an immutable dataset version. Every record keeps file_id, row_no and the original row text.
- **Security.**
  - Directory or local accounts; mandatory second factor (TOTP or WebAuthn; WebAuthn for SV and AD).
  - Sessions of 8 hours, idle lock at 15 minutes.
  - RBAC plus case membership on every request, enforced again by database RLS.
  - TLS 1.3, AES-256 at rest, per-case keys in a vault.
  - Audit chain `h_n = SHA-256(h_(n-1) || event_n)` with daily verification.
  - No record data in browser storage; only short note drafts queue during outages.
- **API.** Implement the endpoint table in PDF Chapter 41, each endpoint mapped to its routes.
- **Packaging.** Docker Compose for a single unit server; the same images work on Kubernetes. Offline signed update bundles.

---

## 7. Every route (build all 101)

Each entry below gives the path, type, access, the shell and example URL, purpose, screen elements in order, actions, states, rules, audit events, shortcuts and related routes. The PDF holds the annotated wireframe for each route at the page listed in its route inventory (PDF Chapter 7). Match its layout and element order; style it with the tokens in Section 3.

**Standard states for every route** (PDF Chapter 14), in addition to the route-specific ones below:

| State | Behaviour |
|---|---|
| Loading | A skeleton of the same layout, plus an explanatory line after 3 seconds. |
| Empty | One sentence and one action. |
| Partial data | Results with a banner naming what is missing. |
| Error | Plain message, a reference number, Try again, and Report to administrator, with typed work kept. |
| No access | Names the missing permission and who grants it, without confirming whether the item exists. |
| Read-only | A banner, with editing actions hidden. |
| Background job | Progress in words and minutes. |
| Offline | A banner, reading continues, note drafts queue. |
| Success | A small "Saved" next to the changed element. |

### Access and session

#### A1  Sign in
- Path: `/login` (static)
- Access: Not signed in
- Reached from: Browser bookmark, desktop shortcut or session end.
- Layout: access layout (no navigation); active nav item: none; example URL `/login`
- Purpose: Let an authorised officer start a session on the unit server with an Officer ID and password, as the first of two factors. Nothing about cases is visible before sign-in.
- Screen elements, in order:
  1. Officer ID is the service ID issued by the unit, not an email address. It is remembered on this device only when the officer turns that on in Preferences.
  2. Show password helps officers who type slowly or on unfamiliar keyboards. Off by default.
  3. Continue leads to the second factor. The button label never says Sign in until both factors pass.
  4. Help opens the access help page with the administrator contact for this unit; there is no self-service email reset.
  5. Caps Lock warning appears only when relevant.
  6. Legal notice stays visible on the left and is repeated in the printed audit report.
- Actions (action: result, who):
  - Enter Officer ID and password, press Continue: Credentials checked against the unit directory; on success go to A2 (Anyone)
  - Press Enter in any field: Same as Continue (Anyone)
  - Open help: Go to A5 Access help (Anyone)
- Information shown: Unit server name and software version, so officers know which installation they are on. No case names, counts or other data appear before sign-in.
- Route-specific states: **Wrong credentials**: Message: "Officer ID or password is not correct." Fields keep the Officer ID. After 5 failed attempts in 15 minutes the account locks for 15 minutes and the unit administrator is notified. **Account disabled**: Message names the reason category (transferred, suspended, expired) and the administrator to contact. **Loading**: Button shows "Checking" and is disabled to prevent double submission.
- Rules and safeguards: Passwords follow the unit policy (minimum 12 characters, no reuse of the last 5). Generic error text never reveals whether the Officer ID exists. Sign-in is rate-limited per device and per Officer ID. The page works without any internet connection.
- Design notes: Large, high-contrast fields (minimum 44 px tall) for officers using older monitors or reading glasses. The cursor starts in Officer ID; Tab order is strictly top to bottom.
- Audit events: `auth.login.attempt`, `auth.login.failed`, `auth.account.locked`
- Related: A2, A5

#### A2  Second factor
- Path: `/login/verify` (static)
- Access: Not signed in
- Reached from: A1 after correct password.
- Layout: access layout (no navigation); active nav item: none; example URL `/login/verify`
- Purpose: Confirm the officer with a second factor: a one-time code from the issued authenticator app or a hardware security key. Required on every new session.
- Screen elements, in order:
  1. Two methods; the last used one is preselected.
  2. Code box accepts typing or paste, ignores spaces and submits automatically on the sixth digit.
  3. Trusting the computer is offered only on devices registered to the unit network and is never allowed for Administrator accounts.
  4. Verify completes sign-in and opens the page the officer was trying to reach, or the dashboard.
- Actions (action: result, who):
  - Enter code: Session created; go to the intended page or B1 Dashboard (Anyone at this step)
  - Use security key: Browser prompt for the key; success creates the session (Anyone at this step)
  - Back: Return to A1 with Officer ID kept (Anyone at this step)
- Route-specific states: **Expired code**: Message: "This code has expired. Enter the new code from your app." Field clears and keeps focus. **Too many attempts**: After 5 wrong codes the sign-in restarts at A1 and the event is reported to the administrator.
- Rules and safeguards: Codes are time-based and valid for 30 seconds with one step of tolerance. Administrator and Supervisor roles must use a hardware key in deployment.
- Design notes: Digits are shown large and spaced, because officers often read codes from a phone held at arm length.
- Audit events: `auth.mfa.success`, `auth.mfa.failed`, `auth.session.created`
- Related: A1, A3

#### A3  Choose working unit
- Path: `/login/unit` (static)
- Access: Every signed-in user
- Reached from: After A2 when the officer has more than one posting.
- Layout: access layout (no navigation); active nav item: none; example URL `/login/unit`
- Purpose: For officers posted to more than one unit (for example a district cyber cell and a range office), choose the unit context for this session. Cases, members and retention rules follow the unit.
- Screen elements, in order:
  1. Each unit shows its full name and the number of open cases the officer can see there.
  2. Read-only postings are labelled clearly so the officer knows they cannot edit.
  3. Continue sets the unit for the session; the unit name then stays visible in the top bar on every page.
- Actions (action: result, who):
  - Choose a unit and continue: Session scoped to that unit; go to B1 (Officers with more than one posting)
  - Switch unit later: Top bar name menu, Switch unit, returns to this page (Same)
- Route-specific states: **Single unit**: This page is skipped automatically.
- Rules and safeguards: Data from different units never mixes in one view, except in cross-case lookup routes where both units have authorised it.
- Audit events: `auth.unit.selected`
- Related: A2, B1

#### A4  Screen locked
- Path: `/session/locked` (static)
- Access: Every signed-in user
- Reached from: Automatic after inactivity, or Ctrl+L.
- Layout: access layout (no navigation); active nav item: none; example URL `/session/locked`
- Purpose: Protect an unattended screen. After 15 minutes without activity the workspace blurs and asks for the password again, keeping unsaved work in place.
- Screen elements, in order:
  1. Password only; the second factor is not asked again within 8 hours of the original sign-in.
  2. Sign out ends the session and returns to A1. Drafts remain saved on the server.
  3. Reassurance line so officers do not lose trust after stepping away.
- Actions (action: result, who):
  - Unlock: Return to the same page and scroll position (Session owner)
  - Sign out: End session; go to A6 (Session owner)
- Route-specific states: **Different officer**: Another officer who needs the computer chooses Sign out; nobody can unlock as someone else.
- Rules and safeguards: Idle time is configurable by the administrator between 5 and 30 minutes. Screen content is blurred and also removed from the page so screenshots of a locked screen show nothing.
- Audit events: `auth.session.locked`, `auth.session.unlocked`
- Keyboard: Ctrl+L locks immediately
- Related: A1, A6

#### A5  Access help
- Path: `/access-help` (static)
- Access: Not signed in
- Reached from: Link on A1 and A2.
- Layout: access layout (no navigation); active nav item: none; example URL `/access-help`
- Purpose: Explain how to regain access without exposing account details: who to call, what to bring, and what happens next. No self-service email reset, because many officer accounts are shared-device and email is not trusted.
- Screen elements, in order:
  1. Steps: contact administrator, verify identity in person or by official phone, receive a temporary password valid for 24 hours, set a new one at first sign-in.
  2. Steps to revoke a lost device and register a new one; the lost device is disabled immediately on report.
  3. Administrator details come from the unit configuration and can be printed for the notice board.
- Actions (action: result, who):
  - Back to sign in: Go to A1 (Anyone)
  - Print this page: Printable version for the station notice board (Anyone)
- Rules and safeguards: No form on this page accepts an Officer ID, to avoid account enumeration.
- Related: A1

#### A6  Signed out
- Path: `/logout` (static)
- Access: Not signed in
- Reached from: User menu Sign out, A4, expiry, administrator action.
- Layout: access layout (no navigation); active nav item: none; example URL `/logout`
- Purpose: Confirm that the session ended and that nothing remains on the screen. Also used when a session is ended by the administrator or expires.
- Screen elements, in order:
  1. Clear instruction for shared computers in police stations.
  2. Reason line distinguishes: you signed out, the session expired after 8 hours, an administrator ended the session, or the account was disabled.
- Actions (action: result, who):
  - Sign in again: Go to A1 (Anyone)
- Rules and safeguards: All cached case data in the browser is cleared on this page, including downloaded previews held in memory.
- Audit events: `auth.session.ended`
- Related: A1


### Home, inbox and personal pages

#### B1  Dashboard
- Path: `/dashboard` (static)
- Access: Every signed-in user
- Reached from: After sign-in; TRINETRA logo; G then D.
- Layout: global shell (top bar + global left nav); active nav item: Dashboard; example URL `/dashboard`
- Purpose: Give each officer one calm starting page that answers three questions: what needs me today, what changed in my cases since I last looked, and where do I continue. It is a work queue, not a statistics wall.
- Screen elements, in order:
  1. Needs your attention lists items that block someone else or expire: findings waiting for your verification, review comments from the supervisor, data quality problems on new uploads, requisitions near their deadline. Each item has one clear button.
  2. Continue shows the last four places the officer worked (a record filter, a board, a draft report) with time and case name, so a day interrupted by court duty can resume in one click.
  3. My open cases is sorted by last activity, with a plain next step suggested from the case state, for example "2 files need column mapping" or "Report draft not reviewed".
  4. Data jobs shows imports and analyses running in the background with progress, so officers do not wait on a spinner.
  5. Requisitions awaiting reply with days remaining against the unit SOP target.
  6. New case and Open a case are the two most common first actions and always sit in the same place.
- Actions (action: result, who):
  - Open an attention item: Go straight to the item, for example I2 Finding detail in verification mode (Item owner)
  - Dismiss an attention item: Hidden for today only; an unresolved item returns tomorrow (Item owner)
  - Resume a recent place: Opens the exact route with its saved filters and scroll position (Officer)
  - Open a case: C3 Case overview (Case members)
  - New case: C2 New case (IO, SV)
- Information shown: Counts are limited to cases the officer is a member of. Times are shown in IST as relative ("2 hours ago") with the exact time on hover and in print.
- Route-specific states: **First day**: A short welcome panel replaces "Continue" with three links: a 4 minute video, the sample training case and the shortcuts sheet. **Nothing pending**: Needs your attention shows "Nothing needs you right now" in plain text, without illustrations.
- Rules and safeguards: The dashboard never shows an AI summary of a case; summaries live inside the case with their citations.
- Design notes: Maximum six panels; no charts. Officers in the 30 to 50 age group reported that dense dashboards hide what is urgent. Every list item is a full-width click target with a visible button, not a hidden row action.
- Audit events: `ui.dashboard.view`
- Keyboard: G then D: go to dashboard; N: new case
- Related: B2, B3, C1, C3

#### B2  Inbox
- Path: `/inbox` (static)
- Access: Every signed-in user
- Reached from: Top bar Inbox, dashboard attention items.
- Layout: global shell (top bar + global left nav); active nav item: Inbox; example URL `/inbox?filter=unread`
- Purpose: Collect every notification in one place with a clear reason and a single action, so that nothing important is lost in chat messages or phone calls.
- Screen elements, in order:
  1. Filters by reason. Each notification belongs to exactly one category, so filters never overlap.
  2. Each row shows the reason in words ("SI Choudhary asked you to verify Finding F-07"), the case, and the time. Unread rows have a bold title and a left bar in the accent colour.
  3. The reading pane shows the full context without leaving the inbox.
  4. One primary action per notification; it opens the exact place in the case.
- Actions (action: result, who):
  - Open a notification: Reading pane opens; notification marked read (Recipient)
  - Primary action: Go to the target route (Recipient)
  - Mark all as read: All visible notifications marked read after confirmation (Recipient)
  - Notification settings: B7 Preferences, Notifications section (Recipient)
- Information shown: Notifications are kept for 180 days. Items tied to an open verification stay pinned until resolved.
- Route-specific states: **Empty**: "Your inbox is empty." with a link to notification settings.
- Rules and safeguards: Notifications never contain record content (numbers, names) in the preview line; the detail is shown only after opening, which is logged.
- Design notes: Same two-pane pattern as email clients officers already know.
- Audit events: `notify.read`, `notify.action`
- Keyboard: G then I: inbox; J / K: next or previous item; Enter: primary action
- Related: B1, B3, I2

#### B3  My tasks
- Path: `/tasks` (static)
- Access: Every signed-in user
- Reached from: Global navigation; dashboard.
- Layout: global shell (top bar + global left nav); active nav item: Tasks; example URL `/tasks?due=this-week`
- Purpose: List every task assigned to the officer across cases, with due dates. Tasks are small, concrete pieces of investigative work ("Send requisition to operator for IMEI 8647...") that come from the officer, the supervisor or a playbook.
- Screen elements, in order:
  1. Due filters; overdue is shown first and counted in the title.
  2. Tick to complete; completing a task asks for an optional one-line outcome that is stored in the case activity.
  3. New task asks for title, case, due date and assignee (self by default).
- Actions (action: result, who):
  - Complete a task: Marked complete with optional outcome note (Assignee)
  - Open a task: Goes to the linked route inside the case, for example D4 mapping (Assignee)
  - Reassign: Choose a case member; both officers are notified (Assignee, SV)
  - New task: Dialog; task appears in the case and in the assignee list (Case members)
- Route-specific states: **Empty**: "No open tasks." with a link to completed tasks.
- Rules and safeguards: A task cannot be assigned to an officer who is not a member of the case.
- Audit events: `task.created`, `task.completed`, `task.reassigned`
- Related: C9, B1

#### B4  Global search
- Path: `/search` (static)
- Query: `q` search text; `type` optional forced type: number, imei, ip, case, person, tower
- Access: Every signed-in user
- Reached from: Top bar search; / key.
- Layout: global shell (top bar + global left nav); active nav item: Search; example URL `/search?q=9829301930`
- Purpose: Find anything the officer is authorised to see by typing what they have: a phone number, IMEI, IP address, case number, FIR number, name or tower ID. The search recognises the type of input and shows the right kind of results.
- Screen elements, in order:
  1. Single search box, also reachable from the top bar with the / key. Input is normalised (spaces, +91, leading zero) before searching.
  2. Recognised type is stated so officers trust what was searched. One click changes a misread type.
  3. Result groups with counts; only groups with results are shown.
  4. For numbers, IMEI and IP addresses a direct link to the matching lookup route (L1, L2, L3).
  5. Each case result shows why it matched ("number appears 266 times as B-party").
- Actions (action: result, who):
  - Search: Results grouped by type (Every signed-in user)
  - Open a result: Route of that object (Every signed-in user)
  - Request access to a restricted case: Sends a request to that case IO and the supervisor with the reason typed by the officer (Every signed-in user)
- Information shown: Restricted matches are counted but not shown: "1 more case in your unit (restricted)".
- Route-specific states: **No results**: "Nothing found for 9829301930 in cases you can access." The officer can ask to search the whole unit, which requires a reason and is logged.
- Rules and safeguards: Every search is logged with its query because searching a number is itself sensitive. Partial numbers need at least 6 digits.
- Design notes: The search box keeps the exact text the officer typed, even after normalisation, to avoid confusion.
- Audit events: `search.query`, `search.access_request`
- Keyboard: /: focus search
- Related: L1, L2, L3, C3

#### B5  My profile
- Path: `/account/profile` (static)
- Access: Every signed-in user
- Reached from: Name menu in the top bar.
- Layout: account shell (top bar + account left nav); active nav item: Profile; example URL `/account/profile`
- Purpose: Show the officer what the system knows about them: rank, unit postings, roles and case memberships. Most fields are managed by the administrator and are read-only here.
- Screen elements, in order:
  1. Identity fields come from the unit directory. The signature block is used on reports and certificates.
  2. Postings and roles explain what the officer can do in each unit.
  3. Case memberships list every case the officer can open, with their role in it.
  4. Request a change sends a message to the administrator; officers cannot edit rank or roles themselves.
- Actions (action: result, who):
  - Request a change: Administrator notified with the requested change (Every signed-in user)
  - Open a case membership: C3 Case overview (Every signed-in user)
- Audit events: `account.change_requested`
- Related: B6, B7, P3

#### B6  Sign-in and security
- Path: `/account/security` (static)
- Access: Every signed-in user
- Reached from: Name menu.
- Layout: account shell (top bar + account left nav); active nav item: Security; example URL `/account/security`
- Purpose: Let the officer change the password, manage second-factor devices and see active sessions, so that a lost phone or a forgotten logged-in computer can be dealt with immediately.
- Screen elements, in order:
  1. Change password asks for the current password and the new one twice, with live checks against the policy written as plain sentences.
  2. Devices can be renamed ("Personal phone") or removed. At least one must remain.
  3. Sessions show the computer name and unit network, with "This computer" marked.
  4. One button ends every other session, for example when a shared station computer was left signed in.
- Actions (action: result, who):
  - Change password: Password updated; other sessions stay signed in unless the officer ticks "Sign out elsewhere" (Account owner)
  - Add device: Shows a QR code for the authenticator app or prompts for a security key (Account owner)
  - Remove device: Confirmation; cannot remove the last device (Account owner)
  - End a session: That session ends at once and its screen shows A6 (Account owner)
- Rules and safeguards: Changing security settings asks for the password again once 5 minutes have passed since the last confirmation.
- Audit events: `account.password.changed`, `account.mfa.added`, `account.mfa.removed`, `auth.session.revoked`
- Related: B5, A2

#### B7  Preferences
- Path: `/account/preferences` (static)
- Access: Every signed-in user
- Reached from: Name menu.
- Layout: account shell (top bar + account left nav); active nav item: Preferences; example URL `/account/preferences`
- Purpose: Let each officer adjust the workspace to their eyes and habits: text size, row density, language of the interface, date format, start page and notifications. Defaults are chosen for readability.
- Screen elements, in order:
  1. Reading comfort settings change the whole application, including tables, the map and the board.
  2. Live preview so officers can judge without leaving the page.
  3. Interface language: English or Hindi. Record data is never translated; only labels change.
  4. Notification matrix: officers choose how they are told about each event; verification requests can never be switched off.
- Actions (action: result, who):
  - Change any setting: Saved at once; a small "Saved" confirmation appears next to the setting (Account owner)
  - Reset to defaults: Confirmation; all preferences return to unit defaults (Account owner)
- Design notes: Default text size is 16 px with a line height of 1.5, larger than typical enterprise software. Hindi interface uses Devanagari with a font tested on Windows 10 station computers.
- Audit events: `account.preferences.changed`
- Related: B5, B10

#### B8  Help centre
- Path: `/help` (static)
- Access: Every signed-in user
- Reached from: Top bar Help; F1 key.
- Layout: account shell (top bar + account left nav); active nav item: Help; example URL `/help`
- Purpose: Answer "how do I" questions inside the product, written for investigators rather than engineers, with short task-based articles and the unit contact for anything else.
- Screen elements, in order:
  1. Help search covers article titles and the glossary.
  2. Articles grouped by task. Each article is short, uses screenshots from the training case and ends with "Did this help?".
  3. Human contacts are always one click away.
- Actions (action: result, who):
  - Search help: Matching articles (Every signed-in user)
  - Open an article: B9 (Every signed-in user)
  - Contact administrator: Opens a message form addressed to the unit administrator (Every signed-in user)
- Keyboard: F1 or ?: open help for the current page
- Related: B9, B10

#### B9  Help article
- Path: `/help/:articleId` (dynamic) | Params: `:articleId` readable slug of the article
- Access: Every signed-in user
- Reached from: B8, F1 on any page.
- Layout: account shell (top bar + account left nav); active nav item: Help; example URL `/help/map-operator-columns`
- Purpose: Show one task-based help article. When opened with F1 from a page, the article for that page opens directly.
- Screen elements, in order:
  1. Numbered steps with one screenshot each.
  2. Contents list for longer articles.
  3. Takes the officer to the route the article describes, in their current case.
  4. Feedback goes to the unit administrator and the product team.
- Actions (action: result, who):
  - Print article: Printable layout without navigation (Every signed-in user)
  - Give feedback: Stored with the article ID (Every signed-in user)
- Route-specific states: **Unknown article**: Help centre search opens with the slug as the search text.
- Related: B8

#### B10  Keyboard shortcuts
- Path: `/help/shortcuts` (static)
- Access: Every signed-in user
- Reached from: Help centre; ? key.
- Layout: account shell (top bar + account left nav); active nav item: Shortcuts; example URL `/help/shortcuts`
- Purpose: One printable sheet of all keyboard shortcuts. Shortcuts are optional; every action is also reachable with the mouse.
- Screen elements, in order:
  1. Shortcuts grouped by where they work; the full list is in Appendix C.
  2. Print gives an A4 sheet that fits beside a monitor.
- Actions (action: result, who):
  - Print: A4 sheet (Every signed-in user)
- Related: B8


### Cases

#### C1  Case list
- Path: `/cases` (static)
- Query: `status` active, review, closed, archived; `sort` column key; `io` officer ID; `head` crime head
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer, Auditor
- Reached from: Global navigation.
- Layout: global shell (top bar + global left nav); active nav item: Cases; example URL `/cases?status=active&sort=last-activity`
- Purpose: Find and open any case the officer is a member of, or any case in the unit for supervisors. It is a plain, sortable register that looks like the station case diary, not a card gallery.
- Screen elements, in order:
  1. Quick filter matches case number, FIR number, title words and IO name as the officer types.
  2. Filters stay in the address bar, so a filtered list can be bookmarked or shared with a colleague who has access.
  3. Columns are fixed and printable. Clicking a column header sorts; the sorted column is labelled.
  4. New case is shown to IO and Supervisor roles only. Export creates a CSV of the visible list for the station register.
- Actions (action: result, who):
  - Open a case: C3 Case overview (Members, SV)
  - Sort and filter: List updates; URL updates (Members, SV)
  - Export list: CSV of visible columns, no record data (IO, SV)
  - New case: C2 (IO, SV)
- Information shown: Crime head values follow the state classification (online financial fraud, extortion, sextortion, identity theft, other). Closed cases show the closure date and retention end date.
- Route-specific states: **Empty**: For a new officer: "You are not a member of any case yet. Cases appear here when an IO adds you, or when you create one."
- Rules and safeguards: Analysts see only cases they are members of. Supervisors see all cases of their unit, read-only unless also members.
- Audit events: `case.list.view`, `case.list.export`
- Keyboard: G then C: cases
- Related: C2, C3

#### C2  New case
- Path: `/cases/new` (static)
- Query: `step` 1 to 4
- Access: Investigating Officer, Supervisor
- Reached from: Dashboard New case; case list; N key.
- Layout: global shell (top bar + global left nav); active nav item: Cases; example URL `/cases/new?step=2`
- Purpose: Open a case correctly the first time. A four-step form captures the identity of the case, the legal authority for processing telecom data, the team, and the playbook. Uploads are not possible until the legal step is complete.
- Screen elements, in order:
  1. Four steps with names, so officers know how much is left. Progress is saved after each step as a draft case.
  2. Requisition reference and date are required. They appear on every export and certificate draft.
  3. Scope in the officer own words; the assistant uses it to warn when a question goes outside the scope (for example a date range outside it).
  4. Explicit purpose confirmation, recorded with name and time.
  5. Side panel explains each field in plain language with the relevant unit SOP paragraph.
- Actions (action: result, who):
  - Step 1 Case details: Title, crime head, short description, complainant reference (no victim personal data required) (IO, SV)
  - Step 3 Team: Add members by name with roles: co-investigator, analyst, reviewer (IO, SV)
  - Step 4 Playbook: Choose a playbook (M1) or none; it adds standard tasks and questions (IO, SV)
  - Create case: Case created; C3 opens with a checklist "Add evidence files" (IO, SV)
  - Save and finish later: Draft listed on the dashboard (IO, SV)
- Route-specific states: **Duplicate FIR**: FIR number already present in the unit: "A case with this FIR exists (CR-2026-0131). Open it instead, or continue for a separate investigation." Continuing requires a reason.
- Rules and safeguards: Case number is assigned by the system in the unit format and cannot be edited later. All required fields are marked with an asterisk and explained; errors appear next to the field in sentences.
- Design notes: Field order follows the paper case file officers already use, so it can be filled from the FIR copy in hand.
- Audit events: `case.draft.saved`, `case.created`, `case.purpose.confirmed`
- Related: C1, C3, M1

#### C3  Case overview
- Path: `/cases/:caseId` (dynamic) | Params: `:caseId` case number, for example CR-2026-0142
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer, Auditor
- Reached from: Case list, dashboard, search.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Overview; example URL `/cases/CR-2026-0142`
- Purpose: The home page of one case. It summarises the state of the evidence and the investigation in one screen and tells the officer the sensible next step. It shows facts with sources, never conclusions.
- Screen elements, in order:
  1. Five counts, each a link to the place where those items are listed.
  2. Next steps combine the playbook checklist with system checks (unmapped columns, unverified findings, missing scope). Officers tick or dismiss items.
  3. Case summary is generated from data only: periods covered, subjects, strongest shared contacts and data gaps. Each sentence carries a citation. It is labelled "Automatic summary, not a finding".
  4. Subjects table: the target numbers with their labels (for example "A, primary accused (alleged)").
  5. Recent activity of members, newest first, from the case audit trail.
- Actions (action: result, who):
  - Open any count: Relevant list route (Members)
  - Tick a next step: Marked done with name and time (Members except RV, AU)
  - Refresh summary: Summary recomputed after new data (IO, AN)
  - Edit case details: C4 (IO, SV)
- Route-specific states: **No evidence yet**: Counts show 0 and the next steps panel opens with one large action: "Add evidence files". **Closed case**: A banner states the closure date and that the case is read-only; actions are hidden, not disabled.
- Rules and safeguards: Opening a case is logged with the officer and time. The summary never names a culprit or ranks people.
- Design notes: Same layout for every case so officers know where to look.
- Audit events: `case.view`
- Keyboard: G then O: case overview
- Related: C1, D1, I1

#### C4  Edit case details
- Path: `/cases/:caseId/edit` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Supervisor
- Reached from: C3 Edit details.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Overview; example URL `/cases/CR-2026-0142/edit`
- Purpose: Correct or update the descriptive details of the case: title, crime head, description, complainant reference and case instructions for the assistant. Legal authority is edited separately in C5.
- Screen elements, in order:
  1. Title and crime head appear on every page header and export.
  2. Case instructions are given to the assistant with every question in this case, and shown to the officer under "Context used" on every answer.
  3. Save shows a summary of what changed before confirming.
- Actions (action: result, who):
  - Save changes: Details updated; change recorded in C10 Activity with old and new values (IO, SV)
  - Cancel: Back to C3; unsaved changes prompt a confirmation (IO, SV)
- Rules and safeguards: Case number and creation date cannot be changed. Description is limited to 2,000 characters and must not contain victim bank details; typing digits that resemble an account number shows a warning.
- Audit events: `case.updated`
- Related: C3, C5

#### C5  Legal authority and scope
- Path: `/cases/:caseId/legal` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Supervisor, Legal reviewer, Auditor
- Reached from: Case navigation; warnings elsewhere link here.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Legal; example URL `/cases/CR-2026-0142/legal`
- Purpose: Keep the legal basis of the data in one place: requisitions, authority letters, permitted scope and their history. Every file in the case must point to one of these authorities.
- Screen elements, in order:
  1. Each authority with its document. "Files linked" shows how many evidence files rely on it.
  2. Scope shown as structured fields that the system can check against the data.
  3. Out-of-scope data is flagged, not deleted. The officer decides to exclude it from analysis or record a justification.
  4. Every change to authority or scope is kept in history.
- Actions (action: result, who):
  - Add authority: Form like C2 step 2; new authority available for linking files (IO, SV)
  - Edit scope: Requires a reason; history keeps old values (IO, SV)
  - Exclude out-of-scope rows: Rows hidden from analysis, still kept and visible in D6 (IO)
  - Open document: PDF opens in the browser viewer (Members)
- Rules and safeguards: An authority cannot be deleted while files are linked to it. Legal reviewers can read everything here and add comments, but not change values.
- Audit events: `legal.authority.added`, `legal.scope.changed`, `legal.rows.excluded`
- Related: C2, D1, D5

#### C6  Case members
- Path: `/cases/:caseId/members` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Supervisor, Auditor
- Reached from: Case navigation.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Members; example URL `/cases/CR-2026-0142/members`
- Purpose: Control who can see and work on this case and in which role. Access is need-to-know: being in the same unit does not give access to a case.
- Screen elements, in order:
  1. Current members with their role and last time they opened the case.
  2. Role table written in plain verbs, so the IO knows what they are granting.
  3. Add member searches the unit directory; supervisors can add officers from other units for joint investigations, with a reason.
- Actions (action: result, who):
  - Add member: Dialog: officer, case role, reason; member notified (Lead IO, SV)
  - Change role: Takes effect immediately (Lead IO, SV)
  - Remove member: Confirmation; access ends at once; their findings and notes stay with their name (Lead IO, SV)
  - Transfer lead IO: Requires supervisor approval (SV)
- Rules and safeguards: There is always exactly one Lead IO. Removing a member does not delete their work.
- Audit events: `case.member.added`, `case.member.removed`, `case.member.role_changed`, `case.lead.transferred`
- Related: C3, P3

#### C7  Linked cases
- Path: `/cases/:caseId/linked` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Analyst, Supervisor
- Reached from: Case navigation; pattern banner on C3.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Linked cases; example URL `/cases/CR-2026-0142/linked`
- Purpose: Show which other cases share identifiers (numbers, IMEI, IP addresses) with this case, and let the IO formally link related cases so that their shared context can be used. This is how patterns across investigations become visible.
- Screen elements, in order:
  1. Linked cases with the identifiers they share and who linked them.
  2. Suggestions: "+91 98293 01930 appears 53 times in CR-2026-0131 (Extortion calls, Kota)". Only counts and identifiers are shown, never the other case records.
  3. Linking is a deliberate act with a reason; the other case IO is notified and must accept.
- Actions (action: result, who):
  - Link case: Request sent to the other IO; on acceptance shared identifiers appear on boards and in answers (IO, SV)
  - Dismiss suggestion: Hidden with optional reason; new shared identifiers bring it back (IO)
  - Unlink: Context from the other case is removed from future answers; past findings keep their citation (IO, SV)
  - Open shared identifier: L1, L2 or L3 lookup (Members)
- Rules and safeguards: Suggestions only consider cases the unit allows cross-case matching for. Raw rows of the other case stay under that case access rules.
- Audit events: `case.link.requested`, `case.link.accepted`, `case.link.removed`
- Related: L1, C3

#### C8  Case notes
- Path: `/cases/:caseId/notes` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: Case navigation.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Notes; example URL `/cases/CR-2026-0142/notes`
- Purpose: A shared, dated notebook for the case: observations, phone calls with operators, instructions from seniors. Notes can cite records and be pinned to boards.
- Screen elements, in order:
  1. Notes list, newest first, with author and time.
  2. Note body with simple formatting (bold, lists).
  3. Citations to records or subjects added with the @ key.
- Actions (action: result, who):
  - New note: Editor opens; autosaves every few seconds (Members except AU)
  - Cite a record: Type @ and a row or number (Members except AU)
  - Edit own note: New version saved; earlier versions visible (Author)
  - Pin to board: Choose board; note card added (IO, AN)
- Rules and safeguards: Notes cannot be deleted, only struck out with a reason, because they may form part of the case diary.
- Audit events: `note.created`, `note.edited`, `note.struck`
- Related: H2, C3

#### C9  Case tasks
- Path: `/cases/:caseId/tasks` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Analyst, Supervisor
- Reached from: Case navigation; C3 next steps.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Tasks; example URL `/cases/CR-2026-0142/tasks`
- Purpose: Plan and track investigative work for the case in a simple list: who does what by when. Playbooks add standard tasks; officers add their own.
- Screen elements, in order:
  1. Open and done tabs with counts.
  2. Task table with tick boxes; source shows Self, Supervisor or the playbook name.
- Actions (action: result, who):
  - New task: Dialog with title, assignee, due date, linked item (Members except RV, AU)
  - Complete task: Outcome note optional (Assignee)
  - Change due date: Assignee and creator notified (Assignee, creator, SV)
- Audit events: `task.created`, `task.completed`
- Related: B3

#### C10  Case activity
- Path: `/cases/:caseId/activity` (dynamic) | Params: `:caseId` case number
- Query: `type` event category; `officer` officer ID; `from, to` dates
- Access: Investigating Officer, Supervisor, Legal reviewer, Auditor
- Reached from: Case navigation.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Activity; example URL `/cases/CR-2026-0142/activity?type=export`
- Purpose: Show the complete, unchangeable history of the case: who uploaded, viewed, queried, edited, verified and exported what, and when. Used for supervision, court questions and internal audit.
- Screen elements, in order:
  1. Filters by officer, event type and date range.
  2. Every event in plain words ("Viewed 172 rows cited in answer 14"), with a link to the item.
  3. Chain column shows a short hash; a tick means the chain is intact from the previous entry.
- Actions (action: result, who):
  - Filter: List updates (Allowed roles)
  - Export activity log: PDF or CSV with the verification hash of the range (IO, SV, AU)
- Rules and safeguards: Nothing on this page can be edited or deleted by anyone, including administrators.
- Audit events: `audit.case.viewed`, `audit.case.exported`
- Related: P8, P9

#### C11  Case settings and closure
- Path: `/cases/:caseId/settings` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Supervisor
- Reached from: Case navigation.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Settings; example URL `/cases/CR-2026-0142/settings`
- Purpose: Manage the life of the case: status, legal hold, retention, cross-case matching permission, and closure. Every change here has legal consequences, so each one explains its effect before it is applied.
- Screen elements, in order:
  1. Status changes what members can do; each option is described in one line.
  2. Legal hold prevents any deletion until released by a supervisor, regardless of retention.
  3. Retention policy and earliest deletion date in plain dates.
  4. Cross-case matching can be switched off for sensitive cases (for example cases involving minors).
  5. Closing requires: all findings verified or rejected, a final report, and a closure reason. The dialog lists anything missing.
- Actions (action: result, who):
  - Change status: Confirmation describing the effect (IO, SV)
  - Place or release legal hold: Requires reason; release requires supervisor (IO places, SV releases)
  - Close case: Checklist dialog; case becomes read-only; retention clock starts (IO with SV approval)
- Rules and safeguards: Deletion is never available on this page; it happens only through the retention process (P7) with two approvals.
- Audit events: `case.status.changed`, `case.hold.placed`, `case.hold.released`, `case.closed`
- Related: P7, C3


### Evidence intake

#### D1  Evidence files
- Path: `/cases/:caseId/evidence` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer, Auditor
- Reached from: Case navigation; C3 counts.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Evidence; example URL `/cases/CR-2026-0142/evidence`
- Purpose: List every file received for the case with its legal authority, hash, processing state and data quality, so the officer always knows which data the analysis rests on.
- Screen elements, in order:
  1. Each file once: what it is, which subject it belongs to, its row count after cleaning, and the first 10 characters of its SHA-256 hash.
  2. Status reads in words: Needs mapping, Processing, Ready, Ready with warnings, Excluded.
  3. Coverage chart shows which days each subject is covered, so gaps in the data are visible before anyone draws a conclusion from absence.
  4. Processing queue for files being parsed or analysed.
  5. Add files opens D2. Hash report gives a PDF of all file hashes for the case diary.
- Actions (action: result, who):
  - Open a file: D3 File detail (Members)
  - Add files: D2 (IO, AN)
  - Download hash report: PDF with file names, sizes, hashes, upload officer and time (Members)
  - Exclude a file from analysis: Confirmation with reason; file stays stored and listed (IO)
- Route-specific states: **No files**: Large drop area with the text "Add the CDR, IPDR and tower files received from operators." and the list of accepted formats.
- Rules and safeguards: Files can never be edited or replaced. A corrected file from an operator is added as a new file and the old one is marked Superseded.
- Design notes: Coverage gaps are drawn as empty space with a label, not hidden.
- Audit events: `evidence.list.view`, `evidence.hashreport.download`, `evidence.excluded`
- Related: D2, D3, C5

#### D2  Add evidence files
- Path: `/cases/:caseId/evidence/upload` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Analyst
- Reached from: D1 Add files; C3 next steps.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Evidence; example URL `/cases/CR-2026-0142/evidence/upload`
- Purpose: Receive files from any operator in any common format, record where they came from, and start processing. The officer states the legal authority and source for each batch; the system detects the format.
- Screen elements, in order:
  1. Drop area accepts many files at once. Password-protected ZIP files ask for the password, which is not stored.
  2. Each file is hashed in the browser while uploading and again on the server; both values must match. Detected type and operator are shown as soon as the header is read.
  3. Provenance for the whole batch: authority, sender, date and medium. These go into the chain-of-custody record and the certificate draft.
  4. Upload starts processing in the background; the officer can leave the page.
- Actions (action: result, who):
  - Add files: Upload, hash, store original read-only, start parsing; D1 shows progress (IO, AN)
  - Remove a file before upload: Removed from the batch (IO, AN)
  - Change detected type: Officer can override CDR, IPDR, tower list, subscriber details, other (IO, AN)
- Route-specific states: **Duplicate file**: "This file is identical to suspectB_operatorY.xlsx added on 13-11-2026 (same SHA-256)." The upload is skipped unless the officer gives a reason. **Unknown format**: File is stored and marked Needs mapping; D4 opens with a manual mapping table. **Hash mismatch**: Upload stops: "The file changed during transfer. Please try again." Nothing is stored.
- Rules and safeguards: Accepted only after the case has a legal authority (C5). Executable files and macros are rejected. Files never leave the unit server.
- Design notes: Large files show time remaining in minutes, not percentages only.
- Audit events: `evidence.uploaded`, `evidence.duplicate_skipped`, `evidence.hash.recorded`
- Related: D1, D4, C5

#### D3  File detail and chain of custody
- Path: `/cases/:caseId/evidence/:fileId` (dynamic) | Params: `:caseId` case number; `:fileId` file identifier, for example F-0003
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer, Auditor
- Reached from: D1.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Evidence; example URL `/cases/CR-2026-0142/evidence/F-0003`
- Purpose: Show everything about one evidence file: what it is, where it came from, its hash, how it was processed, who touched it, and how its rows are used in findings.
- Screen elements, in order:
  1. Tabs keep long histories out of the way.
  2. Summary fields are the ones a court or senior officer usually asks for.
  3. Quality summary with a link to D5.
  4. Custody events: received, uploaded, hash verified, mapped, viewed, exported, certificate drafted. Each row shows that the hash still matches.
- Actions (action: result, who):
  - Download original: Exact bytes as received; logged with reason (IO, SV)
  - Preview rows: D6 (Members)
  - Re-verify hash: Hash recomputed and recorded (Members)
  - Draft certificate details: D7 (IO)
  - Mark superseded: Link to the corrected file; analysis switches to the new one after confirmation (IO)
- Rules and safeguards: Download of originals requires a reason that is printed in the custody log.
- Audit events: `evidence.viewed`, `evidence.original.downloaded`, `evidence.hash.reverified`
- Related: D1, D5, D6, D7

#### D4  Column mapping
- Path: `/cases/:caseId/evidence/:fileId/mapping` (dynamic) | Params: `:caseId` case number; `:fileId` file identifier
- Access: Investigating Officer, Analyst
- Reached from: D1 status Needs mapping; D2.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Evidence; example URL `/cases/CR-2026-0142/evidence/F-0003/mapping`
- Purpose: Turn an operator file with its own headers into the standard record format. The system proposes the mapping from saved operator formats; the officer checks it against a preview and confirms.
- Screen elements, in order:
  1. Which saved format matched and how confident the match is, in words.
  2. One row per file column with a real example value and a drop-down of standard fields. Unmapped columns are highlighted; "Not needed" is a valid choice.
  3. Preview recalculates as mappings change, including normalised numbers (+91) and IST times.
  4. The target number decides direction (incoming or outgoing); the officer confirms it.
  5. Apply processes all rows and opens the quality report.
- Actions (action: result, who):
  - Change a mapping: Preview updates (IO, AN)
  - Apply mapping: Rows normalised; D5 opens (IO, AN)
  - Save as new operator format: Format stored in N3 for the unit after supervisor approval (IO, AN)
  - Set date format: Choose DD-MM-YYYY, MM-DD-YYYY or YYYY-MM-DD when ambiguous (IO, AN)
- Route-specific states: **Ambiguous dates**: When both 03-04 and 04-03 readings are possible, the page asks the officer to choose and shows three example rows under each reading.
- Rules and safeguards: Required standard fields for CDR: A-party or target, B-party, start time, call type. Others are optional. Mapping is stored with the file and can be reviewed later; reapplying creates a new processing version.
- Design notes: Uses the same words as operator letters (Calling No, Called No) next to the standard field names.
- Audit events: `evidence.mapping.applied`, `format.saved`
- Related: D2, D5, N3

#### D5  Data quality report
- Path: `/cases/:caseId/evidence/:fileId/quality` (dynamic) | Params: `:caseId` case number; `:fileId` file identifier
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: After D4; D3.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Evidence; example URL `/cases/CR-2026-0142/evidence/F-0003/quality`
- Purpose: Report every problem found while cleaning a file, so that officers and courts can see exactly what was kept, corrected or set aside. Nothing is dropped silently.
- Screen elements, in order:
  1. Counts of each problem type.
  2. One row per problem with example rows linked to D6.
  3. For each problem the officer chooses: keep as flagged, exclude from analysis, or record a manual correction with a reason (the original value is always kept).
  4. Plain list of automatic normalisations: number format, time zone, duration units, call type labels.
- Actions (action: result, who):
  - Open example rows: D6 filtered to those rows (Members)
  - Decide on a problem: Decision stored with name, time and reason (IO, AN)
  - Export report: PDF for the case file (Members)
- Rules and safeguards: Manual corrections never overwrite the original value; both are stored and shown. Excluded rows remain visible in D6 with the reason.
- Audit events: `quality.decision`, `quality.report.exported`
- Related: D4, D6, C5

#### D6  Rows as received
- Path: `/cases/:caseId/evidence/:fileId/preview` (dynamic) | Params: `:caseId` case number; `:fileId` file identifier
- Query: `row` row number to highlight
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer, Auditor
- Reached from: Any citation chip; D3.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Evidence; example URL `/cases/CR-2026-0142/evidence/F-0003/preview?row=1203`
- Purpose: Show the original rows exactly as the operator sent them, next to the normalised values. This is the page an officer opens when someone asks "show me where it says that".
- Screen elements, in order:
  1. Jump straight to a row number; citations elsewhere open this page at the right row.
  2. Switch between original, normalised and side-by-side views.
  3. Grid shows the operator columns and spelling unchanged.
  4. Flags and decisions about the selected row.
- Actions (action: result, who):
  - Go to row: Grid scrolls and highlights the row (Members)
  - Copy row: Copies the original text of the row (Members)
  - Open in records explorer: E2 for the normalised record (Members)
- Rules and safeguards: Read-only. No cell can be edited here.
- Audit events: `evidence.rows.viewed`
- Related: E2, D5

#### D7  Certificate details draft
- Path: `/cases/:caseId/evidence/:fileId/certificate` (dynamic) | Params: `:caseId` case number; `:fileId` file identifier
- Access: Investigating Officer, Supervisor, Legal reviewer
- Reached from: D3.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Evidence; example URL `/cases/CR-2026-0142/evidence/F-0003/certificate`
- Purpose: Help the officer prepare the information needed for the certificate for electronic records under Section 63 of the Bharatiya Sakshya Adhiniyam, 2023: file identity, hash values and algorithm, the device and process, and the persons responsible. The page drafts; it never certifies.
- Screen elements, in order:
  1. Statement of limits shown first and printed on the draft.
  2. Values the system knows exactly, with their source.
  3. Fields only the responsible persons can provide.
  4. Download in the unit template; signatures are done on paper or through the state e-sign process outside this system.
- Actions (action: result, who):
  - Save draft: Stored with version number (IO)
  - Download draft: DOCX and PDF with watermark DRAFT (IO, SV)
  - Send for review: Legal reviewer notified (IO)
- Rules and safeguards: Hash is re-verified at the moment the draft is downloaded and the time is printed. Wording of the template is controlled by the administrator (P1) to match current state guidance.
- Audit events: `certificate.draft.saved`, `certificate.draft.downloaded`
- Related: D3, I5


### Records and subjects

#### E1  Records explorer
- Path: `/cases/:caseId/records` (dynamic) | Params: `:caseId` case number
- Query: `view` contacts, records, towers, days; `sort` column key; `s` subject letters; `from, to` dates; `tod` night, day, custom; `min` minimum count
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: Case navigation.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Records; example URL `/cases/CR-2026-0142/records?view=contacts&sort=count`
- Purpose: Browse, filter and sort every normalised record in the case. By default the table is grouped by contact and sorted by highest frequency, because "who talks to whom most" is the first question in most cases.
- Screen elements, in order:
  1. Four views of the same data. Contacts by frequency is the default.
  2. Active filters shown as chips that can be removed one by one; filters are reflected in the URL.
  3. Count column sorted highest first with a small bar; clicking a header changes the sort and the label says which column is sorted.
  4. Filter panel in plain words; "Night" is defined once as 22:00 to 06:00 and the definition is editable per case.
  5. Saved views appear in the case navigation under Records for quick return; Export gives CSV or XLSX of the filtered table.
- Actions (action: result, who):
  - Sort by any column: Table re-sorts; URL updates (Members)
  - Open a contact row: Side panel with the underlying records and a link to E6 (Members)
  - Open a record (All records view): E2 (Members)
  - Save view: Named view at E3 (Members except AU)
  - Export: CSV or XLSX with filter description and case header; logged (IO, AN, SV)
  - Ask about this view: G1 with the current filter attached as context (IO, AN)
- Information shown: Talk time in hours and minutes; counts include voice and SMS unless filtered. Shared numbers carry a label "shared" and subject numbers a label with the subject letter.
- Route-specific states: **Filter returns nothing**: "No records match these filters." with the list of active filters and a Clear all button. **Large result**: Tables page in 50 rows; totals are always computed on all matching rows.
- Rules and safeguards: Exports include a header with case number, filters, officer, time and the hashes of the source files.
- Design notes: Rows are 40 px tall in Comfortable mode; numbers use a monospace font so digits line up.
- Audit events: `records.viewed`, `records.exported`, `records.view.saved`
- Keyboard: F: focus filters; Arrow keys: move between rows; Enter: open row
- Related: E2, E3, E6, G1

#### E2  Record detail
- Path: `/cases/:caseId/records/:recordId` (dynamic) | Params: `:caseId` case number; `:recordId` record identifier
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer, Auditor
- Reached from: Citation chips, E1, E5.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Records; example URL `/cases/CR-2026-0142/records/R-88231`
- Purpose: Show one normalised call, SMS or data session with all its fields, the original row, and where it is used. Citation chips across the product open this route.
- Screen elements, in order:
  1. All standard fields in readable form.
  2. The source row, with file name, row number and file hash.
  3. Findings, answers, boards and reports that cite this record.
  4. Records just before and after, to see the context of the event.
- Actions (action: result, who):
  - Open original row: D6 at this row (Members)
  - Add to board: Card added to a chosen board (IO, AN)
  - Cite in note: New note with this citation (Members except AU)
- Audit events: `record.viewed`
- Related: D6, E1, H2

#### E3  Saved view
- Path: `/cases/:caseId/records/views/:viewId` (dynamic) | Params: `:caseId` case number; `:viewId` saved view identifier
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: Case navigation under Records; links in notes.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Records; example URL `/cases/CR-2026-0142/records/views/V-12`
- Purpose: Reopen a named combination of filters and sorting, for example "B night calls October". Saved views make repeated checks fast and let colleagues look at exactly the same slice.
- Screen elements, in order:
  1. Description of the saved filters in a sentence, so anyone understands what they are looking at.
  2. Update overwrites the saved filters with the current ones; Share makes the view visible to all case members.
- Actions (action: result, who):
  - Change filters: Behaves like E1; view marked "changed" (Members)
  - Update view: Saved (Creator)
  - Share with members: View listed for everyone in the case (Creator)
  - Delete view: Removed; records are not affected (Creator, IO)
- Audit events: `records.view.opened`, `records.view.updated`
- Related: E1

#### E4  Subjects
- Path: `/cases/:caseId/subjects` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: Case navigation.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Subjects; example URL `/cases/CR-2026-0142/subjects`
- Purpose: List the people and numbers under investigation in this case. A subject is a target number (and later, a person) whose records were obtained. Labels are neutral and allegations are marked as such.
- Screen elements, in order:
  1. Subjects with a short letter (A, B, C) used everywhere in the product, a neutral label written by the IO, and their numbers and devices.
  2. Numbers the officer has flagged as of interest without obtaining their records yet; one click starts a requisition draft (K2).
- Actions (action: result, who):
  - Open subject: E5 (Members)
  - Add subject: Usually automatic from a new CDR file; manual for persons without data yet (IO, AN)
  - Edit label: Saved with history (IO)
  - Request records for a number of interest: K2 prefilled (IO)
- Rules and safeguards: Labels may not contain the words "accused" or "culprit" unless the case status is Charge sheet filed; the system suggests "alleged" wording.
- Audit events: `subject.added`, `subject.label.changed`
- Related: E5, K2

#### E5  Subject profile
- Path: `/cases/:caseId/subjects/:subjectId` (dynamic) | Params: `:caseId` case number; `:subjectId` subject letter
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: E4, chips with subject letters.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Subjects; example URL `/cases/CR-2026-0142/subjects/A`
- Purpose: Bring together everything the records say about one subject: numbers, devices, contacts, places, activity hours and linked persons, each with sources. It is a fact sheet, not a character assessment.
- Screen elements, in order:
  1. Tabs mirror the analysis routes but filtered to this subject.
  2. Identity facts derived from the data only.
  3. Top contacts with counts, linking to E6.
  4. Most used towers split by night and day.
  5. Activity by hour with night hours in the accent colour.
  6. Persons linked through records check (J2), shown with the match confidence and the reminder that a prior record is context only.
- Actions (action: result, who):
  - Ask about this subject: G1 with the subject attached (IO, AN)
  - Open on board: Board with the subject card selected (IO, AN)
  - Link a person: J1 prefilled with the number (IO)
- Audit events: `subject.viewed`
- Related: E4, F2, F5, J1

#### E6  Number in case
- Path: `/cases/:caseId/numbers/:msisdn` (dynamic) | Params: `:caseId` case number; `:msisdn` number in E.164 digits
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: Any number link.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Records; example URL `/cases/CR-2026-0142/numbers/919829301930`
- Purpose: Show what the case data says about any phone number, including numbers that are not subjects: who it talked to, when, how often, and whether it appears in other authorised cases.
- Screen elements, in order:
  1. Labels explain the number role in plain words.
  2. Key counts; "other case" appears only for linked or permitted cases.
  3. Weekly contact pattern per subject.
  4. Per-subject summary with links to the records.
- Actions (action: result, who):
  - Mark as number of interest: Listed in E4 with a reason (IO, AN)
  - Ask about this number: G1 with the number attached (IO, AN)
  - Open lookup across cases: L1 (Members)
- Audit events: `number.viewed`
- Related: L1, E1, F3

#### E7  Device in case
- Path: `/cases/:caseId/devices/:imei` (dynamic) | Params: `:caseId` case number; `:imei` 15 digit IMEI
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: F7, E5, E2.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Devices; example URL `/cases/CR-2026-0142/devices/864712090388903`
- Purpose: Show one handset (IMEI) as seen in the case: which SIMs and numbers were used in it and when, so handset and SIM swaps are easy to explain.
- Screen elements, in order:
  1. Bars show when each number or SIM was active in this handset.
  2. Exact first and last records for each combination.
  3. Standing caution written in plain language.
- Actions (action: result, who):
  - Draft requisition: K2 prefilled with IMEI and period (IO)
  - Open records: E1 filtered by IMEI (Members)
- Audit events: `device.viewed`
- Related: F7, L2, K2


### Analysis

#### F1  Analysis home
- Path: `/cases/:caseId/analysis` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: Case navigation.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Analysis; example URL `/cases/CR-2026-0142/analysis`
- Purpose: Offer the standard analyses as a short menu of questions in plain words, each with a one-line answer computed from the data, so the officer can see at a glance where to look first.
- Screen elements, in order:
  1. Headings are questions an investigator asks, not technical names. The technical name (for example "co-location") appears inside the analysis.
  2. Each card shows its top result, for example "A to +91 98293 01930: 110 calls". Numbers are computed, not written by the assistant.
  3. The network card opens F11; all others open their F route.
- Actions (action: result, who):
  - Open an analysis: Matching F route (Members)
  - Pin a card result to a board: Card added with its citations (IO, AN)
- Route-specific states: **Not enough data**: Cards that need two subjects (shared numbers, together) explain "Needs records of at least two subjects" instead of showing zero.
- Audit events: `analysis.home.view`
- Related: F2, F3, F4, F5, F6, F7, F8, F9, F11

#### F2  Contact frequency
- Path: `/cases/:caseId/analysis/contacts` (dynamic) | Params: `:caseId` case number
- Query: `subject` letter or all; `measure` count, duration, days; `from, to` period
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: F1, E5.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Contacts; example URL `/cases/CR-2026-0142/analysis/contacts?subject=A`
- Purpose: Rank the contacts of each subject by number of calls and messages, with talk time, direction and night share. This is the first analysis in almost every case.
- Screen elements, in order:
  1. One subject at a time by default to keep the chart readable; All subjects shows a combined ranking.
  2. Measure can be count, talk time or number of distinct days in contact; the chart title changes accordingly.
  3. Horizontal bars with the number and value written at the end of each bar, readable when printed in black and white.
  4. Table with the same rows; selecting a row highlights the bar and opens the records in a side panel.
- Actions (action: result, who):
  - Change subject or measure: Chart and table update (Members)
  - Open a contact: E6 Number in case (Members)
  - Pin to board: Card "Top contacts of A" with citations (IO, AN)
  - Export: CSV and PNG of the chart (IO, AN, SV)
- Rules and safeguards: Subject-to-subject contacts are labelled with the subject letter so they are not mistaken for outside numbers.
- Audit events: `analysis.contacts.run`
- Related: E1, E6, F3

#### F3  Common numbers
- Path: `/cases/:caseId/analysis/common` (dynamic) | Params: `:caseId` case number
- Query: `subjects` comma separated letters; `tod` time of day; `min` minimum per subject
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: F1, assistant answers.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Common numbers; example URL `/cases/CR-2026-0142/analysis/common?subjects=A,B,C&tod=night`
- Purpose: Find numbers contacted by two or more subjects, and direct links between subjects. Shared contacts often point to a coordinator, a common handler or a shared service; the page shows the facts and leaves the interpretation to the officer.
- Screen elements, in order:
  1. Subjects to compare and a time-of-day filter. The night definition is shown on the chip.
  2. Simple overlap diagram with counts in each region; clicking a region filters the table.
  3. Table of shared numbers with counts per subject. Known service numbers (banks, delivery, operator helplines) from reference data are labelled and can be hidden.
  4. Calls and messages between subjects themselves.
- Actions (action: result, who):
  - Change subjects or filters: Results update (Members)
  - Open a shared number: E6 (Members)
  - Hide service numbers: Known service ranges hidden; count shown (Members)
  - Pin to board: Card with the shared numbers and citations; strings to each subject (IO, AN)
  - Ask about these: G1 with the result attached (IO, AN)
- Rules and safeguards: Requires records of at least two subjects.
- Design notes: The overlap diagram uses outlines and numbers only, so it prints clearly in one colour.
- Audit events: `analysis.common.run`
- Related: F2, E6, H2

#### F4  Activity timeline
- Path: `/cases/:caseId/analysis/timeline` (dynamic) | Params: `:caseId` case number
- Query: `from, to` date and time; `subjects` letters
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: F1, E5 activity tab.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Timeline; example URL `/cases/CR-2026-0142/analysis/timeline?from=2026-10-14T18:00&to=2026-10-15T06:00`
- Purpose: Lay out the events of all subjects on one time axis, from a two-month overview down to minute-by-minute for one evening, so sequences ("B called X right after A called X") become visible.
- Screen elements, in order:
  1. Zoom presets in words; scrolling the mouse wheel over the axis zooms in place.
  2. Exact range entry for precise questions from complaints ("between 10 and 11 pm on 14 October").
  3. One lane per subject; marks for calls, messages and data sessions. Events involving shared numbers are drawn in the accent colour and joined by a thin line across lanes.
  4. Chronological list of the same events; selecting a mark selects the row and the reverse.
- Actions (action: result, who):
  - Zoom or set range: Axis and list update; URL updates (Members)
  - Select an event: Row highlighted; side panel with record (Members)
  - Pin range to board: Timeline card on the board with the range and citations (IO, AN)
- Design notes: Times shown in 24 hour IST everywhere; the axis label states IST.
- Audit events: `analysis.timeline.run`
- Related: F5, E2

#### F5  Location and movement
- Path: `/cases/:caseId/analysis/location` (dynamic) | Params: `:caseId` case number
- Query: `subject` letter; `from, to` date and time; `compare` letter
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: F1, E5 places tab.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Location; example URL `/cases/CR-2026-0142/analysis/location?subject=A&from=2026-10-14T18:00`
- Purpose: Show where a subject phone was served from over a chosen period, as an ordered sequence of towers on a map with playback. The page is explicit that a tower is an approximate area, not a position.
- Screen elements, in order:
  1. Subject and window. Night windows are the default because most questions are about nights.
  2. A second subject can be overlaid with a dashed path; places where both were served by the same tower within 45 minutes are ringed.
  3. Offline map of the district with numbered stops; towers are drawn as small triangles with their area name.
  4. Playback steps through the sequence; the current step is highlighted in the list.
  5. Ordered list of stops with times and citations, and the usual night and day towers.
- Actions (action: result, who):
  - Change subject or window: Map and list update (Members)
  - Play: Steps through the sequence every second; Pause stops (Members)
  - Select a stop: Map centres on it; records shown (Members)
  - Open tower: F10 Tower in case (Members)
  - Export map: PNG and PDF with legend and caveat (IO, AN, SV)
- Route-specific states: **Unknown towers**: Records whose cell ID is not in the tower list are counted under the map: "9 records at unknown towers. Import the tower list in N2."
- Rules and safeguards: The caveat "Tower shows approximate coverage area, not an exact position" is printed on every export. Map tiles are served from the unit server; no external map service is called.
- Audit events: `analysis.location.run`, `analysis.location.exported`
- Related: F6, F10, N1

#### F6  Co-location
- Path: `/cases/:caseId/analysis/colocation` (dynamic) | Params: `:caseId` case number
- Query: `pair` two letters; `gap` minutes
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: F1.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Co-location; example URL `/cases/CR-2026-0142/analysis/colocation?gap=30`
- Purpose: List every occasion when two subjects were served by the same tower within a chosen time gap. Useful for meetings, handovers and alibi checks, with clear limits stated.
- Screen elements, in order:
  1. Pair, time gap and time of day filters.
  2. Each occasion with its tower and the two records that produce it.
  3. Map highlights the tower of the selected occasion.
  4. Short explanation: same tower does not mean same place; large rural cells cover kilometres.
- Actions (action: result, who):
  - Change filters: Results update (Members)
  - Open an occasion: Both records side by side (Members)
  - Pin to board: Place card linked to both subjects (IO, AN)
- Audit events: `analysis.colocation.run`
- Related: F5

#### F7  Handset and SIM changes
- Path: `/cases/:caseId/analysis/devices` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: F1.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Devices; example URL `/cases/CR-2026-0142/analysis/devices`
- Purpose: Detect when a subject number moved to a new handset (IMEI change) or a handset received a new SIM (IMSI change), with the exact records before and after.
- Screen elements, in order:
  1. One row per change with the last record before and first record after.
  2. Usage bars of the old and new handset.
  3. Records around the change, to see whether contacts also changed.
- Actions (action: result, who):
  - Open device: E7 (Members)
  - Draft requisition for new IMEI: K2 prefilled (IO)
  - Pin to board: Device card linked to the subject (IO, AN)
- Rules and safeguards: Changes are reported only when supported by at least one record on each side; single malformed IMEI values are listed separately as "possible data errors".
- Audit events: `analysis.devices.run`
- Related: E7, L2

#### F8  IPDR sessions and IP attribution
- Path: `/cases/:caseId/analysis/ipdr` (dynamic) | Params: `:caseId` case number
- Query: `ip` address; `port` number; `t` time
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: F1.
- Layout: case shell (top bar + case strip + case left nav); active nav item: IPDR; example URL `/cases/CR-2026-0142/analysis/ipdr`
- Purpose: Answer "which subscriber used this public IP and port at this time?" from IPDR files, and summarise sessions by destination. Shared (CGNAT) addresses are handled explicitly so that an IP alone is never treated as one person.
- Screen elements, in order:
  1. IP, port and time; all three are recommended. The time accepts the formats used in platform replies (for example 2026-10-23T15:44:05Z), and converts to IST.
  2. Result sentence with citation. For a shared IP entered without a port, the page lists all matching subscribers instead of choosing one.
  3. Destination summary uses the reference list of IP ranges (N5) and is labelled indicative.
  4. All sessions table, sortable and filterable.
- Actions (action: result, who):
  - Find session: Matching sessions listed (Members)
  - Pin attribution to board: Card linked to the subject (IO, AN)
  - Open session record: E2 (Members)
- Rules and safeguards: Time zone of the input is asked when it cannot be detected; a 60 second tolerance is applied and stated.
- Audit events: `analysis.ipdr.lookup`
- Related: L3, N5

#### F9  Patterns and anomalies
- Path: `/cases/:caseId/analysis/patterns` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: F1.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Patterns; example URL `/cases/CR-2026-0142/analysis/patterns`
- Purpose: Surface behaviour that often deserves a closer look: night activity, bursts of calls followed by silence, sudden new contacts, long silences and one-way contacts. Each pattern is a rule with visible thresholds, not a black box.
- Screen elements, in order:
  1. Each detected pattern in one sentence ("A: 51 calls to +91 63761 19911 between 15-10 and 16-10, then none").
  2. Thresholds in plain words, editable per case.
  3. Applying recalculates; the thresholds used are printed on every export so results can be reproduced.
- Actions (action: result, who):
  - Open a pattern: Records behind it (Members)
  - Change thresholds: Recalculated; logged (IO, AN)
  - Pin to board: Card with the pattern sentence (IO, AN)
  - Dismiss a pattern: Hidden with a reason, listed under Dismissed (IO, AN)
- Rules and safeguards: Patterns are called "patterns to check", never "suspicious".
- Audit events: `analysis.patterns.run`, `analysis.thresholds.changed`
- Related: F2, M2

#### F10  Tower in case
- Path: `/cases/:caseId/analysis/towers/:cellId` (dynamic) | Params: `:caseId` case number; `:cellId` cell identifier
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: F5, E5, records.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Location; example URL `/cases/CR-2026-0142/analysis/towers/JP-RJP-0117`
- Purpose: Show which subjects used one tower, when, and how often, with the tower reference details. Helps answer questions about a specific place, such as the area of a complainant or an ATM.
- Screen elements, in order:
  1. Map centred on the tower.
  2. Reference data with its source.
  3. When each subject used the tower.
- Actions (action: result, who):
  - Open records at this tower: E1 filtered by tower (Members)
  - Pin to board: Place card (IO, AN)
- Audit events: `analysis.tower.viewed`
- Related: F5, N1

#### F11  Contact network
- Path: `/cases/:caseId/network` (dynamic) | Params: `:caseId` case number
- Query: `min` minimum contacts; `tod` night
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: Case navigation; F1.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Network; example URL `/cases/CR-2026-0142/network?min=6`
- Purpose: Draw who is connected to whom across all subjects as a network: subjects, shared numbers and their own contacts, with line thickness by volume. Lets officers see structure such as one number linking three subjects.
- Screen elements, in order:
  1. Threshold and filters keep the graph readable; the count of hidden nodes is shown.
  2. Subjects are dark circles with their letter; shared numbers are outlined in the accent colour; other numbers are small grey dots.
  3. Details of the selected node with actions.
  4. Open as board copies the current graph into a new evidence board page for editing.
- Actions (action: result, who):
  - Select a node: Side panel details (Members)
  - Drag a node: Moves it for this session (Members)
  - Open as board: H2 new page (IO, AN)
  - Export image: PNG or PDF with legend (IO, AN, SV)
- Design notes: Never more than 150 nodes on screen; above that the page asks the officer to raise the threshold.
- Audit events: `analysis.network.run`
- Related: H2, F3


### AI assistant

#### G1  Assistant: new conversation
- Path: `/cases/:caseId/assistant` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Analyst, Supervisor
- Reached from: Case navigation; "Ask about this" buttons on analysis pages.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Assistant; example URL `/cases/CR-2026-0142/assistant`
- Purpose: Let the officer ask questions about the case in plain English or Hindi. The page opens with questions already prepared from the data and the case playbook, so most work starts with one click.
- Screen elements, in order:
  1. A permanent one-line statement of what the assistant does and does not do.
  2. Suggested questions grouped (Frequency, Shared contacts, Places, Devices, IPDR, Case summary) and written with real values from the data, for example "Which numbers did A and B both contact after 10 pm?". Playbook questions are marked.
  3. Earlier conversations in this case, by date and first question.
  4. Question box with examples in the placeholder. Enter sends, Shift+Enter adds a line.
- Actions (action: result, who):
  - Ask a question: Creates a conversation; G2 opens with the answer (IO, AN, SV)
  - Pick a suggested question: Same as asking it (IO, AN, SV)
  - Open earlier conversation: G2 (Members)
- Route-specific states: **No data yet**: Suggestions are replaced by "Add evidence files first. The assistant only answers from case records."
- Design notes: Supervisors can ask but their questions are labelled as supervisor queries in the activity log.
- Audit events: `assistant.opened`
- Keyboard: G then A: assistant
- Related: G2

#### G2  Assistant conversation
- Path: `/cases/:caseId/assistant/:threadId` (dynamic) | Params: `:caseId` case number; `:threadId` conversation identifier
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: G1.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Assistant; example URL `/cases/CR-2026-0142/assistant/T-0021`
- Purpose: Show a conversation with answers that can be checked. Each answer states the method used, the rows behind it and the context it considered, and says plainly when the data cannot answer.
- Screen elements, in order:
  1. The officer question as typed, in English or Hindi.
  2. The answer: a short sentence first, then a list or small table. Figures are computed by an analysis tool, not written by the language model.
  3. Citation chips (file and row). Clicking opens the evidence panel at the right.
  4. Method line: the analysis tool and parameters used, number of rows, and the label Unverified. Buttons: Add to findings, Pin to board, Open as analysis.
  5. Evidence panel lists every row the answer rests on, with links to the original row (D6).
  6. Context used: case instructions, scope, linked cases, playbook. Officers see exactly what the assistant considered.
- Actions (action: result, who):
  - Ask a follow-up: Answer appended; earlier context kept (IO, AN, SV)
  - Add to findings: Draft finding created with the answer text and citations; opens I2 (IO, AN)
  - Pin to board: Card on chosen board (IO, AN)
  - Open as analysis: Matching F route with the same parameters (Members)
  - Report a wrong answer: Stored with the conversation for the AI quality review; no data leaves the server (Members)
  - Rename conversation: Saved (Creator)
- Route-specific states: **Cannot answer**: The answer begins "The case data does not support an answer" and says what is missing (for example subscriber details), with the route that could help (J1 Records check, K2 Requisition). **Outside scope**: A question about dates or numbers outside the legal scope gets an answer that says so, with no computation. **Ambiguous question**: The assistant asks one clarifying question with choices (for example which subject), instead of guessing.
- Rules and safeguards: The language model never sees whole files; it calls read-only analysis tools and receives their results. Answers never contain words like "culprit", "guilty" or "mastermind"; ranking questions are answered as "who is most connected" with the factors shown. Every question, tool call and answer is logged.
- Design notes: Answers are short by default; a Show more link expands long lists, so the screen stays calm.
- Audit events: `assistant.question`, `assistant.tool_call`, `assistant.answer`, `assistant.feedback`
- Related: G1, G3, I2, H2

#### G3  Answer evidence view
- Path: `/cases/:caseId/assistant/:threadId/answers/:answerId` (dynamic) | Params: `:caseId` case number; `:threadId` conversation; `:answerId` answer number
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer, Auditor
- Reached from: Finding citations, notes, report references.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Assistant; example URL `/cases/CR-2026-0142/assistant/T-0021/answers/2`
- Purpose: Give each answer a permanent address with its full evidence, so a supervisor or reviewer can open exactly what the officer saw, even weeks later. The answer is frozen with the data version it used.
- Screen elements, in order:
  1. Who asked and on which data version; later data changes do not alter this page.
  2. Exact tool and parameters, so the result can be reproduced.
  3. All rows, with links to originals.
- Actions (action: result, who):
  - Re-run on current data: New answer in the same conversation; differences highlighted (IO, AN)
  - Copy link: Address copied for a note or message (Members)
- Audit events: `assistant.answer.viewed`
- Related: G2, I2


### Link analysis boards

#### H1  Boards
- Path: `/cases/:caseId/boards` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: Case navigation.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Boards; example URL `/cases/CR-2026-0142/boards`
- Purpose: List the link analysis boards of the case. A board is a working diagram of subjects, numbers, places, devices and notes connected by lines. The system can draft the first board from the data; officers own and edit it.
- Screen elements, in order:
  1. Draft creates a new board from current data; Blank board starts empty.
  2. Boards with status Working, Shared for review, or Frozen (attached to a report).
  3. Explanation of the drafting rules so officers know what the system put on the board and why.
- Actions (action: result, who):
  - Open board: H2 (Members)
  - Draft a board: New board with automatic layout; opens H2 (IO, AN)
  - Blank board: Empty board (IO, AN)
  - Duplicate: Copy with all cards and lines (IO, AN)
  - Archive: Hidden from list; recoverable (Creator, IO)
- Audit events: `board.created`, `board.archived`
- Related: H2

#### H2  Board editor
- Path: `/cases/:caseId/boards/:boardId` (dynamic) | Params: `:caseId` case number; `:boardId` board identifier
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: H1, Pin to board actions, F11 Open as board.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Boards; example URL `/cases/CR-2026-0142/boards/BD-03`
- Purpose: Build and refine the picture of the case on a calm, grid-based canvas. Every card that comes from data keeps its sources; officers add notes, lines and labels; the board can also be changed by typing instructions.
- Screen elements, in order:
  1. Tools as labelled buttons, not icons only. Select and Connect are modes; the active mode is filled.
  2. Versions, Print and Share for review. Sharing freezes a copy and notifies the supervisor.
  3. Canvas on a light grid. Subject cards have a dark border, shared numbers an accent border, places and devices a grey fill, notes a plain outline. Lines are straight and labelled with counts. No decorative effects.
  4. Inspector panel for the selected card or line: facts, sources and actions.
  5. Instruction box. Typed changes are previewed as a list of edits ("Add line A to C") and applied only after the officer confirms.
- Actions (action: result, who):
  - Move card: Drag; snaps to the grid (IO, AN)
  - Connect two cards: Connect mode, click two cards; line label optional (IO, AN)
  - Add data card: Search a subject, number, tower, device, record or finding; card keeps its sources (IO, AN)
  - Add note card: Free text card, marked as officer note (IO, AN)
  - Edit text: Double-click or Edit label; history kept (IO, AN)
  - Mark a card: Status markers: To check, Checked, Ruled out, Needs requisition (IO, AN)
  - Typed instruction: Preview of edits, then Apply or Cancel (IO, AN)
  - Undo or redo: Ctrl+Z, Ctrl+Y; 100 steps (IO, AN)
  - Auto arrange: Layered layout: subjects top, shared numbers middle, places and devices below (IO, AN)
  - Comment: Reviewers can pin comments to cards without changing the board (SV, RV)
- Information shown: Each data card shows a short fact and a count of source rows; the facts update when data changes, with a dot showing "changed since last viewed".
- Route-specific states: **Frozen board**: Board attached to a report is read-only and labelled with the report number; Duplicate to keep working. **Another officer editing**: Their name and cursor appear; changes merge live. Conflicting edits on the same card ask which to keep.
- Rules and safeguards: The board never shows a ranking of suspects or a "prime suspect" card. A "Most connected" card can be added on request; it lists the factors and is labelled as an observation from the data. Deleting a data card does not delete data; it only removes the card from this board.
- Design notes: Keyboard and mouse both work; every tool also has a menu entry, for officers who do not use shortcuts. Text on cards is at least 13 px at 100 percent zoom.
- Audit events: `board.edited`, `board.instruction.applied`, `board.shared`, `board.comment`
- Keyboard: V select, C connect, N note; Ctrl+Z undo; Space+drag pan; Ctrl+0 fit to screen
- Related: H1, H3, H4, F11

#### H3  Board versions
- Path: `/cases/:caseId/boards/:boardId/versions` (dynamic) | Params: `:caseId` case number; `:boardId` board identifier
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: H2 Versions.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Boards; example URL `/cases/CR-2026-0142/boards/BD-03/versions`
- Purpose: Show how a board changed over time and restore earlier versions. Important when a board is shown to seniors or used in a report and the officer needs to explain what it looked like then.
- Screen elements, in order:
  1. Versions saved automatically every 10 minutes of editing and on every share; named versions can be added.
  2. Read-only preview of the selected version.
  3. Restore creates a new version identical to the old one; nothing is overwritten.
- Actions (action: result, who):
  - Name a version: Label saved (IO, AN)
  - Compare: Added, removed and changed cards highlighted (Members)
  - Restore: New version created (IO, AN)
- Audit events: `board.version.restored`
- Related: H2

#### H4  Board print layout
- Path: `/cases/:caseId/boards/:boardId/print` (dynamic) | Params: `:caseId` case number; `:boardId` board identifier
- Query: `size` A4 or A3
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: H2 Print.
- Layout: print layout with settings panel; active nav item: none; example URL `/cases/CR-2026-0142/boards/BD-03/print?size=A3`
- Purpose: Produce a clean A3 or A4 printout of a board for briefings and the case file, with a legend, the case header and a numbered source list.
- Screen elements, in order:
  1. Case header with time printed.
  2. Legend and a numbered source list (file, row) for every data card.
  3. Print settings; the preview follows them.
- Actions (action: result, who):
  - Print: Browser print with the chosen paper size (Members)
  - Save as PDF: PDF stored in the case reports area and logged (IO, AN, SV)
- Rules and safeguards: Prints in one colour plus greys; nothing relies on colour to be understood.
- Audit events: `board.printed`
- Related: H2, I5


### Findings and reports

#### I1  Findings
- Path: `/cases/:caseId/findings` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: Case navigation, inbox verification requests.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Findings; example URL `/cases/CR-2026-0142/findings?status=unverified`
- Purpose: Keep the list of investigative findings: short statements supported by cited records, each with a verification status. Only verified findings can enter a final report.
- Screen elements, in order:
  1. Status filters with counts.
  2. Statement written by the officer or taken from an assistant answer; one or two sentences.
  3. Status: Unverified, Verified, Rejected, Superseded. Verifier is a different officer from the author for Verified.
- Actions (action: result, who):
  - Open finding: I2 (Members)
  - New finding: I2 in edit mode with an empty statement (IO, AN)
  - Filter by status: List updates (Members)
- Rules and safeguards: A finding without at least one citation cannot be saved, except as an Officer observation, which is labelled as such.
- Audit events: `finding.list.view`
- Related: I2, I5

#### I2  Finding detail and verification
- Path: `/cases/:caseId/findings/:findingId` (dynamic) | Params: `:caseId` case number; `:findingId` finding identifier
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: I1, inbox, assistant Add to findings.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Findings; example URL `/cases/CR-2026-0142/findings/F-07`
- Purpose: Write, check and verify one finding. The verifier sees the statement, all cited rows and how the finding was produced, then verifies or rejects with a reason. This is the human check that stands between the data and any report.
- Screen elements, in order:
  1. Status label at the top in words.
  2. Statement in plain language; the editor warns about words that claim more than the data (for example "proves", "guilty").
  3. Origin of the finding with a link back to the answer or analysis.
  4. All cited rows, each opening the original row.
  5. Verification checklist. The three ticks are required before Verify becomes active.
- Actions (action: result, who):
  - Edit statement: Allowed while Unverified; version kept (Author)
  - Add or remove citations: Select rows from records or analyses (Author)
  - Request verification: Choose a verifier; notified in the inbox (Author)
  - Verify: Status Verified with name, time and checklist (Another IO, SV)
  - Reject: Status Rejected with comment; author notified (Another IO, SV)
  - Supersede: Link to a newer finding (Author, IO)
- Route-specific states: **Data changed**: A cited row excluded, or a file superseded, after verification brings a banner asking for re-verification and the finding returns to Unverified.
- Rules and safeguards: Four-eyes rule: author and verifier must be different officers. Verified findings are locked; changes create a new finding that supersedes the old one.
- Design notes: The checklist reflects what senior officers already ask juniors before accepting a call analysis.
- Audit events: `finding.created`, `finding.edited`, `finding.verification.requested`, `finding.verified`, `finding.rejected`
- Related: I1, G3, I5

#### I3  Reports
- Path: `/cases/:caseId/reports` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: Case navigation.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Reports; example URL `/cases/CR-2026-0142/reports`
- Purpose: List the reports of the case: analysis reports for seniors, call analysis annexures for the charge sheet, and certificate drafts, with their review state.
- Screen elements, in order:
  1. Status: Draft, In review, Changes requested, Approved, Issued. Issued reports are locked and carry a hash.
  2. New report starts I4.
- Actions (action: result, who):
  - Open report: I5 (Members)
  - New report: I4 (IO, AN)
  - Download issued report: PDF with hash (Members)
- Audit events: `report.list.view`
- Related: I4, I5

#### I4  New report
- Path: `/cases/:caseId/reports/new` (dynamic) | Params: `:caseId` case number
- Access: Investigating Officer, Analyst
- Reached from: I3 New report.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Reports; example URL `/cases/CR-2026-0142/reports/new`
- Purpose: Choose a report template and the material to include. Templates follow unit formats, so the output looks like documents seniors and courts already know.
- Screen elements, in order:
  1. Templates with a preview; administrators manage templates.
  2. Material to include. Unverified findings can only go in a clearly marked appendix and never in charge sheet annexures.
  3. Create draft opens the editor.
- Actions (action: result, who):
  - Create draft: I5 with the chosen material inserted (IO, AN)
- Rules and safeguards: Charge sheet annexure templates accept verified findings only.
- Audit events: `report.created`
- Related: I3, I5

#### I5  Report editor
- Path: `/cases/:caseId/reports/:reportId` (dynamic) | Params: `:caseId` case number; `:reportId` report identifier
- Access: Investigating Officer, Analyst, Supervisor, Legal reviewer
- Reached from: I3, I4.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Reports; example URL `/cases/CR-2026-0142/reports/RP-02`
- Purpose: Write and assemble the report in a document editor that keeps every inserted figure linked to its source. Text is the officer own; inserted tables and figures are live until the report is issued.
- Screen elements, in order:
  1. Outline of sections; drag to reorder.
  2. Editor with standard formatting only (headings, bold, lists, tables), matching office documents.
  3. Inserted live table with a source column; it follows data changes until the report is issued.
  4. Insert panel: verified findings, analyses, board snapshots, record tables, hash table.
  5. Checks before sending: unverified material, missing citations, wording that claims guilt, figures that changed since insertion.
- Actions (action: result, who):
  - Write and format: Autosaved every few seconds; version history (IO, AN)
  - Insert material: Placed at the cursor with citations (IO, AN)
  - Preview: I7 preview (Members)
  - Send for review: Reviewer chosen; status In review; I6 (IO, AN)
  - Comment: Margin comments (SV, RV)
- Rules and safeguards: The editor does not generate prose by itself. An optional "Draft this section" button proposes text from verified findings only; proposed text is marked until the officer edits or accepts it.
- Design notes: Line length and font size match an A4 printout, so what officers see is what prints.
- Audit events: `report.edited`, `report.review.requested`
- Related: I4, I6, I7

#### I6  Report review
- Path: `/cases/:caseId/reports/:reportId/review` (dynamic) | Params: `:caseId` case number; `:reportId` report identifier
- Access: Supervisor, Legal reviewer, Investigating Officer
- Reached from: Inbox, supervision queue.
- Layout: case shell (top bar + case strip + case left nav); active nav item: Reports; example URL `/cases/CR-2026-0142/reports/RP-02/review`
- Purpose: Let a supervisor or legal reviewer read the report with its evidence, comment on specific passages, request changes or approve. Approval is recorded and required before issue.
- Screen elements, in order:
  1. Read-only view of the report at the submitted version.
  2. Select text to comment; commented passages are highlighted.
  3. Comment thread per passage; author replies.
  4. Decision buttons.
- Actions (action: result, who):
  - Comment: Comment saved and author notified (SV, RV)
  - Request changes: Status Changes requested (SV, RV)
  - Approve: Status Approved (SV)
  - Open citation: Evidence opens in a side panel (SV, RV)
- Audit events: `report.commented`, `report.changes_requested`, `report.approved`
- Related: I5, I7, O2

#### I7  Report preview and issue
- Path: `/cases/:caseId/reports/:reportId/export` (dynamic) | Params: `:caseId` case number; `:reportId` report identifier
- Access: Investigating Officer, Supervisor, Legal reviewer
- Reached from: I5 Preview.
- Layout: print layout with settings panel; active nav item: none; example URL `/cases/CR-2026-0142/reports/RP-02/export`
- Purpose: Show the exact output document, choose format and issue it. Issuing locks the report, computes its hash and records the issue in the case diary.
- Screen elements, in order:
  1. Exact output as it will print.
  2. Output options; DOCX available for units that must edit in office software after issue, marked "derived copy".
  3. Issue is possible only after approval.
- Actions (action: result, who):
  - Issue report: Report locked, hashed, stored; issue number assigned; download available (IO after approval)
  - Download draft copy: Watermarked DRAFT (Members)
- Rules and safeguards: Issued reports cannot be edited; a correction is a new report that references the old one.
- Audit events: `report.issued`, `report.downloaded`
- Related: I5, I6


### Records check

#### J1  Records check
- Path: `/records-check` (static)
- Access: Investigating Officer, Supervisor
- Reached from: Global navigation; E5 Link a person.
- Layout: global shell (top bar + global left nav); active nav item: Records check; example URL `/records-check`
- Purpose: Search authorised police records (through the state crime records system connector) for a person or number linked to a case. Each search must be tied to a case and a reason, and results are context for the investigation, never evidence of the present offence.
- Screen elements, in order:
  1. Search by name, number or both; more fields improve matching.
  2. Case and reason are required; the search appears in that case activity log.
  3. Search runs against the connector; results open J2.
  4. Plain guidance: what the check covers, that names can match different people, that absence of a record proves nothing, and how results may be used.
- Actions (action: result, who):
  - Search records: J2 with matches (IO, SV)
  - Open history: J3 (IO, SV, AU)
- Route-specific states: **Connector unavailable**: "The state records service is not reachable from this server right now. Your request is saved and will run when it is back." The request is queued, never sent elsewhere.
- Rules and safeguards: Analysts cannot run records checks. A unit-wide daily limit per officer is configurable; high volumes are reported to the supervisor. Searches without a case are not possible.
- Audit events: `records_check.requested`
- Related: J2, J3, E5

#### J2  Records check result
- Path: `/records-check/:requestId` (dynamic) | Params: `:requestId` records check request identifier
- Access: Investigating Officer, Supervisor, Auditor
- Reached from: J1, J3.
- Layout: global shell (top bar + global left nav); active nav item: Records check; example URL `/records-check/RC-1182`
- Purpose: Show possible matches with the reasons for each match and the full record status, including acquittals and closures, and let the officer attach a confirmed match to the case as a person of interest.
- Screen elements, in order:
  1. Each match explains on which fields it matched and how strongly.
  2. Record list with status exactly as in the source system.
  3. The officer confirms identity before attaching; rejecting a match is also recorded.
  4. Standing reminder on every result.
- Actions (action: result, who):
  - Attach to case: Person of interest added to the case, linked to the number, visible on subject profile and boards with label "context only" (IO)
  - Not the same person: Match dismissed with reason (IO)
  - Print result: Printable sheet with search reason and time (IO, SV)
- Route-specific states: **No match**: "No record found for these details." followed by "This does not mean the person has no record. Spelling, aliases and unlinked numbers can hide matches."
- Rules and safeguards: Result pages expire from view after 30 days unless attached to a case; the request and its reason stay in the log. In any analysis weighting, a prior record can never count for more than a small, fixed share and is always shown separately.
- Audit events: `records_check.viewed`, `records_check.attached`, `records_check.rejected`
- Related: J1, E5, H2

#### J3  Records check history
- Path: `/records-check/history` (static)
- Access: Investigating Officer, Supervisor, Auditor
- Reached from: J1.
- Layout: global shell (top bar + global left nav); active nav item: Records check; example URL `/records-check/history`
- Purpose: Show past records checks with their reasons and outcomes. Officers see their own; supervisors and auditors see the unit.
- Screen elements, in order:
  1. Filters; supervisors can choose any officer of the unit.
  2. Each search with its reason and outcome (attached, dismissed, no match).
- Actions (action: result, who):
  - Open a request: J2 (Owner, SV, AU)
  - Export: CSV for audit (SV, AU)
- Audit events: `records_check.history.viewed`
- Related: J1, J2


### Requisitions

#### K1  Requisitions
- Path: `/requisitions` (static)
- Access: Investigating Officer, Supervisor, Auditor
- Reached from: Global navigation; dashboard panel.
- Layout: global shell (top bar + global left nav); active nav item: Requisitions; example URL `/requisitions?status=awaiting`
- Purpose: Track requests for records sent to operators and platforms: what was asked, when, under which authority, and whether data arrived. The system drafts and tracks letters; it does not fetch data from operators.
- Screen elements, in order:
  1. Status filters; overdue means past the unit SOP target for that recipient.
  2. Due date computed from the SOP target; days remaining shown in words.
- Actions (action: result, who):
  - Open requisition: K3 (IO, SV)
  - New requisition: K2 (IO)
- Audit events: `requisition.list.view`
- Related: K2, K3

#### K2  New requisition
- Path: `/requisitions/new` (static)
- Query: `case, number, imei, ip` prefill values
- Access: Investigating Officer
- Reached from: K1; E4, E7, F7 buttons.
- Layout: global shell (top bar + global left nav); active nav item: Requisitions; example URL `/requisitions/new?case=CR-2026-0142&imei=864712090388903`
- Purpose: Draft a records request letter from a template, prefilled from the case (numbers, IMEI, IP and period), for the officer to check, print or send through the official channel.
- Screen elements, in order:
  1. Recipient list maintained by the administrator with SOP response targets.
  2. Identifiers prefilled when opened from a device, number or IP page.
  3. Live preview of the letter in the unit format.
  4. Mark as sent records date and channel; the letter PDF is stored in the case legal folder.
- Actions (action: result, who):
  - Save draft: Listed in K1 as Draft (IO)
  - Print or download letter: PDF and DOCX (IO)
  - Mark as sent: Status Sent; due date set (IO)
- Rules and safeguards: Identifiers outside the case scope trigger a warning and require an updated authority (C5).
- Audit events: `requisition.drafted`, `requisition.sent`
- Related: K1, K3, C5

#### K3  Requisition detail
- Path: `/requisitions/:requisitionId` (dynamic) | Params: `:requisitionId` requisition identifier
- Access: Investigating Officer, Supervisor, Auditor
- Reached from: K1, dashboard.
- Layout: global shell (top bar + global left nav); active nav item: Requisitions; example URL `/requisitions/RQ-0451`
- Purpose: Follow one request from draft to data received, with reminders and the link to the evidence files that answered it.
- Screen elements, in order:
  1. Progress in four named steps.
  2. Details of the request.
  3. Events with dates; reminders drafted automatically at half and full SOP time.
  4. When data arrives the officer links the uploaded evidence files to this request.
- Actions (action: result, who):
  - Record reply received: Asks which evidence files answered it; status Data received (IO)
  - Send reminder: Reminder letter drafted (IO)
  - Close without data: Reason required (IO, SV)
- Audit events: `requisition.reply`, `requisition.reminder`, `requisition.closed`
- Related: K1, D2


### Cross-case lookup

#### L1  Number lookup
- Path: `/lookup/number/:msisdn` (dynamic) | Params: `:msisdn` number in E.164 digits
- Access: Investigating Officer, Analyst, Supervisor
- Reached from: Search, E6.
- Layout: global shell (top bar + global left nav); active nav item: Search; example URL `/lookup/number/919829301930`
- Purpose: Show where a phone number appears across all cases the officer may see, and how much of it exists in cases they may not see, so connected investigations are discovered without breaking need-to-know.
- Screen elements, in order:
  1. Counts at a glance.
  2. Cases the officer can open, with the number role (subject, shared contact, other).
  3. Restricted matches are counted only.
  4. A request reaches that case IO with the officer reason; the IO decides what to share.
- Actions (action: result, who):
  - Open a case: C3 or E6 in that case (Members of that case)
  - Request contact: Message to the other IO and supervisor (IO, AN, SV)
- Rules and safeguards: Cases with cross-case matching switched off (C11) are not counted.
- Audit events: `lookup.number`, `lookup.contact_requested`
- Related: B4, E6, C7

#### L2  IMEI lookup
- Path: `/lookup/imei/:imei` (dynamic) | Params: `:imei` 15 digit IMEI
- Access: Investigating Officer, Analyst, Supervisor
- Reached from: Search, E7.
- Layout: global shell (top bar + global left nav); active nav item: Search; example URL `/lookup/imei/864712090388903`
- Purpose: Find a handset across cases: which numbers used it in which cases and when. Handsets move between offenders more often than numbers.
- Screen elements, in order:
  1. Each case and number combination.
  2. Combined timeline; restricted cases appear as grey bars without details.
- Actions (action: result, who):
  - Open device in case: E7 (Members of that case)
- Audit events: `lookup.imei`
- Related: E7, F7

#### L3  IP address lookup
- Path: `/lookup/ip/:ip` (dynamic) | Params: `:ip` IPv4 or IPv6 address
- Access: Investigating Officer, Analyst, Supervisor
- Reached from: Search, F8.
- Layout: global shell (top bar + global left nav); active nav item: Search; example URL `/lookup/ip/49.36.112.12`
- Purpose: Find an IP address in IPDR data across cases, with a strong reminder that public addresses are shared and need port and time to attribute.
- Screen elements, in order:
  1. Shared-address warning.
  2. Port and time narrow the result to one session where possible.
  3. Matching sessions grouped by case and subscriber.
- Actions (action: result, who):
  - Narrow down: Results filtered to matching sessions (IO, AN, SV)
  - Open in case: F8 with the same values (Members of that case)
- Audit events: `lookup.ip`
- Related: F8


### Playbooks

#### M1  Playbooks
- Path: `/playbooks` (static)
- Access: Every signed-in user
- Reached from: Global navigation; C2 step 4.
- Layout: global shell (top bar + global left nav); active nav item: Playbooks; example URL `/playbooks`
- Purpose: Offer standard methods for common case types (online financial fraud, extortion, sextortion, missing person, SIM box). A playbook adds tasks, prepared questions, thresholds and a report outline to a case, so every officer follows a sound, consistent method.
- Screen elements, in order:
  1. Approved playbooks with version and the officer who approved them.
  2. New playbook is available to supervisors.
- Actions (action: result, who):
  - Open playbook: M2 (Every signed-in user)
  - New playbook: M3 (SV)
- Related: M2, M3, C2

#### M2  Playbook detail
- Path: `/playbooks/:playbookId` (dynamic) | Params: `:playbookId` playbook identifier
- Access: Every signed-in user
- Reached from: M1.
- Layout: global shell (top bar + global left nav); active nav item: Playbooks; example URL `/playbooks/online-financial-fraud`
- Purpose: Show exactly what a playbook does to a case before it is applied: the tasks it adds, the questions it prepares, the thresholds it sets and the report outline.
- Screen elements, in order:
  1. Tabs for each part of the playbook.
  2. Tasks with timing rules (for example "after first CDR file is mapped").
  3. Apply asks for the case and shows what will be added.
- Actions (action: result, who):
  - Apply to a case: Tasks and questions added; thresholds set; logged in case activity (IO, SV)
  - Edit: M3 (SV)
- Audit events: `playbook.applied`
- Related: M1, M3, F9

#### M3  Edit playbook
- Path: `/playbooks/:playbookId/edit` (dynamic) | Params: `:playbookId` playbook identifier
- Access: Supervisor
- Reached from: M2 Edit.
- Layout: global shell (top bar + global left nav); active nav item: Playbooks; example URL `/playbooks/online-financial-fraud/edit`
- Purpose: Let a supervisor write or update a playbook and publish it after approval. Changes are versioned; cases keep the version they were started with unless the IO updates.
- Screen elements, in order:
  1. Sections of the playbook.
  2. Questions as officers will see them; placeholders like {subject} are filled from data.
  3. Editor for the selected item.
  4. A second supervisor approves before publishing.
- Actions (action: result, who):
  - Save draft: Stored as draft version (SV)
  - Submit for approval: Approver notified (SV)
  - Approve and publish: New version available for new cases (Another SV)
- Audit events: `playbook.edited`, `playbook.published`
- Related: M2


### Reference data

#### N1  Cell towers
- Path: `/reference/towers` (static)
- Access: Investigating Officer, Analyst, Supervisor, Administrator
- Reached from: Global navigation; F5 unknown towers note.
- Layout: global shell (top bar + global left nav); active nav item: Reference data; example URL `/reference/towers?operator=X`
- Purpose: Maintain the list of cell sites (cell ID, operator, location, azimuth, area name) used to place records on the map. Lists come from operators with requisition replies and are merged with their source recorded.
- Screen elements, in order:
  1. Filters.
  2. Cells with the import they came from.
  3. Map of filtered cells.
- Actions (action: result, who):
  - Import tower list: N2 (IO, AN, AD)
  - Correct a cell: Edit with reason; previous value kept (AD)
  - Open cell: Details and which cases used it (Members of those cases)
- Audit events: `reference.tower.edited`
- Related: N2, F5

#### N2  Import tower list
- Path: `/reference/towers/import` (static)
- Access: Investigating Officer, Analyst, Administrator
- Reached from: N1.
- Layout: global shell (top bar + global left nav); active nav item: Reference data; example URL `/reference/towers/import`
- Purpose: Import an operator tower list file, map its columns, and see how it will change the reference data before applying.
- Screen elements, in order:
  1. Four steps.
  2. Summary of effect including records in cases that will now appear on maps.
  3. Changes list; large moves (over 2 km) are highlighted for checking.
  4. Applying updates analyses; affected cases get a note in their activity.
- Actions (action: result, who):
  - Apply import: Reference data updated; previous values versioned (IO, AN, AD)
- Audit events: `reference.towers.imported`
- Related: N1

#### N3  Operator file formats
- Path: `/reference/operator-formats` (static)
- Access: Investigating Officer, Analyst, Supervisor, Administrator
- Reached from: Global navigation; D4.
- Layout: global shell (top bar + global left nav); active nav item: Reference data; example URL `/reference/operator-formats`
- Purpose: Keep the saved column layouts for each operator and record type, so files are recognised automatically. New formats saved by officers wait for supervisor approval.
- Screen elements, in order:
  1. Each format with how many files it has matched, so unused formats can be retired.
- Actions (action: result, who):
  - Open format: N4 (Allowed roles)
  - Approve format: Becomes available for matching (SV, AD)
- Audit events: `format.approved`
- Related: N4, D4

#### N4  Operator format detail
- Path: `/reference/operator-formats/:formatId` (dynamic) | Params: `:formatId` format identifier
- Access: Investigating Officer, Analyst, Supervisor, Administrator
- Reached from: N3.
- Layout: global shell (top bar + global left nav); active nav item: Reference data; example URL `/reference/operator-formats/operator-y-v2`
- Purpose: Show one saved format: header fingerprint, column mappings, date format, call type labels and test results on sample files.
- Screen elements, in order:
  1. Mappings.
  2. How the system recognises a file of this format.
  3. Results of parsing sample files, including error counts.
- Actions (action: result, who):
  - Test on a file: Choose a file from an authorised case; results shown without changing anything (IO, AN, AD)
  - Approve: Status Approved (SV, AD)
  - Retire: No longer used for automatic matching (AD)
- Audit events: `format.tested`, `format.retired`
- Related: N3, D4

#### N5  IP ranges and service numbers
- Path: `/reference/ip-ranges` (static)
- Access: Investigating Officer, Analyst, Supervisor, Administrator
- Reached from: Global navigation.
- Layout: global shell (top bar + global left nav); active nav item: Reference data; example URL `/reference/ip-ranges`
- Purpose: Maintain two lookup lists that make results easier to read: IP ranges of common services (used to label IPDR destinations as indicative) and known service numbers (banks, delivery, helplines) that can be hidden from contact analyses.
- Screen elements, in order:
  1. Two lists on tabs.
  2. Each range or number with the source of the label and when it was last checked.
- Actions (action: result, who):
  - Add or import: Form or CSV import (AD, SV)
  - Edit label: Versioned (AD)
- Rules and safeguards: Labels derived from these lists are always marked indicative in analyses.
- Audit events: `reference.iprange.changed`, `reference.servicenumber.changed`
- Related: F8, F3


### Supervision

#### O1  Unit supervision
- Path: `/supervision` (static)
- Access: Supervisor
- Reached from: Global navigation.
- Layout: global shell (top bar + global left nav); active nav item: Supervision; example URL `/supervision`
- Purpose: Give the station or unit supervisor an overview of caseload, progress and pending decisions, focused on what needs their action rather than on rankings of officers.
- Screen elements, in order:
  1. Counts of decisions waiting for the supervisor; each opens O2 filtered.
  2. Cases by stage with inactivity highlighted after 14 days.
  3. Usage summary: imports, records checks, assistant questions, exports, so unusual activity is visible.
- Actions (action: result, who):
  - Open review queue: O2 (SV)
  - Open case: C3 read-only unless member (SV)
- Audit events: `supervision.view`
- Related: O2, I6

#### O2  Review queue
- Path: `/supervision/reviews` (static)
- Access: Supervisor
- Reached from: O1, inbox.
- Layout: global shell (top bar + global left nav); active nav item: Supervision; example URL `/supervision/reviews?type=report`
- Purpose: One list of everything waiting for supervisory approval: reports, finding verifications, format approvals, playbook approvals, legal hold releases and out-of-unit member requests.
- Screen elements, in order:
  1. Filter by type with counts.
  2. Oldest first; items past their due time are marked.
- Actions (action: result, who):
  - Open item: The relevant review route (I6, I2, N4, M3, C11) (SV)
- Related: O1, I6, I2


### Administration

#### P1  Administration overview
- Path: `/admin` (static)
- Access: Administrator
- Reached from: Global navigation.
- Layout: admin shell (top bar + admin left nav); active nav item: Overview; example URL `/admin`
- Purpose: Give the unit administrator a status page: users, storage, background jobs, AI service, audit chain and backups, with anything needing action at the top.
- Screen elements, in order:
  1. One-line status of the most important checks.
  2. Health counts linking to P10.
  3. Account requests, disabled sign-ins, approaching retention dates.
  4. Links to report templates, certificate template, notification settings, unit details.
- Actions (action: result, who):
  - Open any item: The relevant admin route (AD)
- Audit events: `admin.view`
- Related: P2, P10

#### P2  Users
- Path: `/admin/users` (static)
- Access: Administrator
- Reached from: P1.
- Layout: admin shell (top bar + admin left nav); active nav item: Users; example URL `/admin/users?status=active`
- Purpose: Manage officer accounts for the unit: create, disable, reset second factor, and see roles at a glance.
- Screen elements, in order:
  1. Filters.
  2. Users with roles and last sign-in; accounts unused for 60 days are marked for review.
- Actions (action: result, who):
  - Add user: P4 (AD)
  - Open user: P3 (AD)
  - Import from directory: Sync with the state police directory, where configured (AD)
- Audit events: `admin.user.list`
- Related: P3, P4

#### P3  User detail
- Path: `/admin/users/:userId` (dynamic) | Params: `:userId` Officer ID
- Access: Administrator, Auditor
- Reached from: P2.
- Layout: admin shell (top bar + admin left nav); active nav item: Users; example URL `/admin/users/RJ-CYB-2231`
- Purpose: Manage one account: roles per unit, second factor devices, sessions and account status, with the history of changes.
- Screen elements, in order:
  1. Roles per unit; changes require a reason.
  2. Security facts.
  3. Every change to the account with who and why.
  4. Disabling ends all sessions; case memberships stay so work remains attributed.
- Actions (action: result, who):
  - Change roles: Reason required; officer notified (AD)
  - Reset second factor: Officer must register a device at next sign-in (AD)
  - Disable or enable: Reason required (AD)
  - Issue temporary password: Shown once; valid 24 hours (AD)
- Rules and safeguards: Administrators cannot change their own roles. Administrator accounts have no access to case data unless separately added to a case, which is flagged to the supervisor.
- Audit events: `admin.user.roles_changed`, `admin.user.disabled`, `admin.user.mfa_reset`
- Related: P2, P5

#### P4  Add user
- Path: `/admin/users/new` (static)
- Access: Administrator
- Reached from: P2 Add user.
- Layout: admin shell (top bar + admin left nav); active nav item: Users; example URL `/admin/users/new`
- Purpose: Create an account for a new officer with the minimum roles needed. The officer sets their password and second factor at first sign-in.
- Screen elements, in order:
  1. Identity fields, checked against the directory when connected.
  2. Roles with a reminder about least privilege.
  3. Reason, usually the posting order number.
- Actions (action: result, who):
  - Create account: Account created; one-time sign-in instructions printed for handover (AD)
- Rules and safeguards: Officer ID must be unique across the state.
- Audit events: `admin.user.created`
- Related: P2, P3

#### P5  Roles and permissions
- Path: `/admin/roles` (static)
- Access: Administrator, Auditor
- Reached from: P1.
- Layout: admin shell (top bar + admin left nav); active nav item: Roles; example URL `/admin/roles`
- Purpose: Show what each role can do in plain language, and allow limited, audited adjustments within the boundaries set at state level.
- Screen elements, in order:
  1. Matrix of permissions in words ("Run records check", "Download original evidence"); adjustments are marked and dated.
- Actions (action: result, who):
  - Adjust a permission: Allowed only where the state baseline permits; reason and second administrator approval required (AD)
- Rules and safeguards: Some permissions are fixed: nobody can delete audit entries; nobody can verify their own finding; analysts cannot run records checks.
- Audit events: `admin.role.adjusted`
- Related: P3

#### P6  Units
- Path: `/admin/units` (static)
- Access: Administrator
- Reached from: P1.
- Layout: admin shell (top bar + admin left nav); active nav item: Units; example URL `/admin/units`
- Purpose: Maintain unit details used across the product: names, codes, case number format, letterhead, administrator contacts, working hours and SOP targets for requisitions.
- Screen elements, in order:
  1. Units on this server.
  2. Settings for the selected unit.
  3. Requisition recipients and their reply targets used by K1 to K3.
- Actions (action: result, who):
  - Save unit settings: Applied to new documents and cases (AD)
- Audit events: `admin.unit.changed`
- Related: K2

#### P7  Retention and deletion
- Path: `/admin/retention` (static)
- Access: Administrator, Supervisor, Auditor
- Reached from: P1.
- Layout: admin shell (top bar + admin left nav); active nav item: Retention; example URL `/admin/retention`
- Purpose: Apply retention rules safely. Lists cases and files reaching the end of retention, checks legal holds, and runs deletion only after two approvals, leaving a deletion certificate.
- Screen elements, in order:
  1. Policy in words.
  2. Cases due for review; any legal hold blocks deletion and is shown first.
  3. Deletion request by an administrator.
  4. Approval by the unit supervisor; deletion runs and a certificate lists what was deleted, with hashes, and what was kept (audit log).
- Actions (action: result, who):
  - Request deletion: Request created; supervisor notified (AD)
  - Approve deletion: Deletion job runs; certificate stored (SV)
  - Extend retention: Reason required (SV)
- Rules and safeguards: Audit log entries are never deleted. No deletion while a legal hold exists.
- Audit events: `retention.requested`, `retention.approved`, `retention.deleted`
- Related: C11, P8

#### P8  Audit log
- Path: `/admin/audit` (static)
- Access: Administrator, Auditor
- Reached from: P1.
- Layout: admin shell (top bar + admin left nav); active nav item: Audit log; example URL `/admin/audit?event=evidence.original.downloaded`
- Purpose: Search the unit-wide, append-only audit log across all cases and system events, for internal audit and for answering questions about who did what.
- Screen elements, in order:
  1. Filters by officer, event, case and dates.
  2. Entries with their chain hash.
- Actions (action: result, who):
  - Export range: Signed export with the hash of the first and last entry (AD, AU)
- Rules and safeguards: Auditors see event metadata but not record contents.
- Audit events: `audit.searched`, `audit.exported`
- Related: P9, C10

#### P9  Audit chain verification
- Path: `/admin/audit/verify` (static)
- Access: Administrator, Auditor
- Reached from: P1.
- Layout: admin shell (top bar + admin left nav); active nav item: Audit verification; example URL `/admin/audit/verify`
- Purpose: Prove that the audit log has not been altered by recomputing the hash chain over a chosen range, and record the result.
- Screen elements, in order:
  1. Range to verify; an automatic daily run covers the last day.
  2. Result sentence with first and last hash.
  3. History of verification runs.
- Actions (action: result, who):
  - Verify now: Chain recomputed; result stored (AD, AU)
  - Download result: Signed PDF (AD, AU)
- Route-specific states: **Break found**: The page shows the first entry where the chain breaks, alerts the supervisor and the state security cell, and locks administrator changes until reviewed.
- Audit events: `audit.verified`
- Related: P8

#### P10  System health and jobs
- Path: `/admin/system` (static)
- Access: Administrator
- Reached from: P1.
- Layout: admin shell (top bar + admin left nav); active nav item: System health; example URL `/admin/system`
- Purpose: Show the health of the services on the unit server: storage, database, analysis jobs, the local AI model and the map tile service, with plain explanations and safe actions.
- Screen elements, in order:
  1. Services: web, database, analytics engine, AI service, file store, map tiles, records connector.
  2. AI service details including the result of the last offline evaluation set.
  3. Jobs with progress; failed jobs can be retried.
- Actions (action: result, who):
  - Retry job: Job restarted (AD)
  - Restart a service: Confirmation; users see a short notice (AD)
  - Run AI evaluation: Fixed test set of questions on the training case; result stored (AD)
- Audit events: `admin.service.restarted`, `admin.ai.evaluated`
- Related: P1, P11

#### P11  Backups
- Path: `/admin/backups` (static)
- Access: Administrator
- Reached from: P1.
- Layout: admin shell (top bar + admin left nav); active nav item: Backups; example URL `/admin/backups`
- Purpose: Show backup status and let the administrator test a restore. Backups are encrypted and stored on the unit backup device or the state data centre, never on public cloud storage.
- Screen elements, in order:
  1. Key dates; a restore test older than 30 days is flagged.
  2. Backup history with verification.
- Actions (action: result, who):
  - Back up now: Job started (AD)
  - Test restore: Restores into an isolated test area and compares hashes (AD)
- Audit events: `backup.run`, `backup.restore_tested`
- Related: P10


### System pages

#### Q1  Not permitted
- Path: `/403` (static)
- Access: Every signed-in user
- Reached from: Any link the officer cannot open.
- Layout: plain system page; active nav item: none; example URL `/cases/CR-2026-0131`
- Purpose: Explain calmly that the officer does not have access, without revealing whether the item exists, and show how to ask for access.
- Screen elements, in order:
  1. Same message whether the case exists or not.
  2. Request access sends a message with the officer reason to the case IO for an existing case; a request for a missing case is quietly discarded and logged.
- Actions (action: result, who):
  - Request access: Reason form; request logged (Every signed-in user)
- Audit events: `access.denied`, `access.requested`
- Related: C6

#### Q2  Page not found
- Path: `/404` (static)
- Access: Every signed-in user
- Reached from: Mistyped or retired links.
- Layout: plain system page; active nav item: none; example URL `/cases/CR-2026-0142/reprots`
- Purpose: Help the officer recover from a wrong or old link.
- Screen elements, in order:
  1. Suggests the closest valid route when the link is close to a known one.
- Actions (action: result, who):
  - Open suggestion: Suggested route (Every signed-in user)
  - Search: B4 (Every signed-in user)
- Related: B4

#### Q3  Something went wrong
- Path: `/500` (static)
- Access: Every signed-in user
- Reached from: Unexpected failures.
- Layout: plain system page; active nav item: none; example URL `/cases/CR-2026-0142/analysis/common`
- Purpose: Handle unexpected errors honestly: say what happened in plain words, keep the officer work, and give a reference number for the administrator.
- Screen elements, in order:
  1. Reference number matches the server log entry.
  2. Report sends the reference and page address; no case data is included.
- Actions (action: result, who):
  - Try again: Reloads (Every signed-in user)
  - Report: Message to administrator (Every signed-in user)
- Audit events: `system.error`
- Related: P10

#### Q4  Maintenance
- Path: `/maintenance` (static)
- Access: Every signed-in user
- Reached from: During maintenance.
- Layout: plain system page; active nav item: none; example URL `/maintenance`
- Purpose: Inform officers about planned maintenance in advance and during the window, with the time it will end.
- Screen elements, in order:
  1. Exact times; a banner on all pages announces the window 24 hours ahead.
- Related: P10

#### Q5  Connection lost
- Path: `/offline` (static)
- Access: Every signed-in user
- Reached from: Automatic.
- Layout: global shell (top bar + global left nav); active nav item: Cases; example URL `/cases/CR-2026-0142/notes`
- Purpose: Station networks drop often. When the connection to the unit server is lost, the page keeps what is on screen readable, queues typed notes, and reconnects on its own.
- Screen elements, in order:
  1. Persistent banner with time and retry status; notes typed while offline are saved locally (encrypted) and sent when the connection returns, with a confirmation.
- Actions (action: result, who):
  - Retry now: Immediate reconnection attempt (Every signed-in user)
- Rules and safeguards: Evidence files and record tables are never stored in browser storage; only short note drafts are queued.
- Audit events: `client.offline`, `client.reconnected`
- Related: C8

---

## 8. Build order

Work in this order. Finish each stage completely, with tests, before starting the next.

1. **Foundations.**
   - Design tokens, fonts, the three shells, the component library page.
   - Routing for all 101 paths with placeholder pages that already enforce access rules.
   - Audit logging middleware and the hash chain.
2. **Access and home.** A1 to A6, then B1 to B10.
3. **Cases and legal.** C1 to C11, including the four-step new case form and the legal authority gate on uploads.
4. **Evidence.** D1 to D7, covering hashing, format detection, mapping, quality report, rows as received and certificate draft. Seed the training case through the real importer, never through direct database inserts.
5. **Records.** E1 to E7, with the frequency-sorted explorer, saved views, subject profile, number and device pages.
6. **Analysis.** F1 to F11 on the versioned query catalogue. Golden tests must reproduce every planted fact from Section 5.
7. **Assistant.** G1 to G3: tool catalogue, validators, refusal forms, Hindi input, the evaluation set of 100 questions per language.
8. **Boards.** H1 to H4: drafting rules from PDF Chapter 16, editing tools, typed instructions with a preview before applying, versions, print layout.
9. **Findings and reports.** I1 to I7, with the four-eyes verification checklist, report templates, review, issue with hash.
10. **Tools.** J1 to J3, K1 to K3, L1 to L3, M1 to M3, N1 to N5, O1 and O2.
11. **Administration and system pages.** P1 to P11, Q1 to Q5.
12. **Hardening.**
    - Print layouts for every list, map, board and report.
    - Hindi catalogue.
    - WCAG 2.2 AA pass: keyboard on board and map, contrast, screen reader labels.
    - Performance targets from PDF Chapter 37.

---

## 9. Acceptance checklist

The build is complete only when all of the following hold.

**Coverage and data**
- [ ] All 101 routes exist at the exact paths in Section 7, with the listed access rules, elements, actions and states.
- [ ] The planted facts in Section 5 appear correctly in F2 to F11, in assistant answers and in the drafted board, each with working citations down to the original row.
- [ ] Shared number +91 98293 01930 appears as a cross-case suggestion with CR-2026-0131.

**Officer-facing behaviour**
- [ ] No screen, answer, board card or report uses guilt language. "Most connected" always lists its factors and labels prior records as context only.
- [ ] Uploads are impossible before a legal authority exists.
- [ ] Originals stay byte-identical, and their hash re-verifies on download.
- [ ] A finding cannot be verified by its author.
- [ ] Issued reports are locked and hashed.
- [ ] The audit chain verifies in P9, and every action named in the route audit lists writes an event.

**Visual rules**
- [ ] Only Ink and Navy colour families appear in the UI, charts, maps and prints.
- [ ] No emoji, illustrations, generated images, gradients or game styling.
- [ ] A repository-wide search finds zero U+2013 and U+2014 characters and no conditional "if this, then that" sentences in user-facing text.
- [ ] Base text is 16 px, nothing is smaller than 13 px, targets are at least 40 px, and every action has a text label.
- [ ] Every table sorts on every column and states the sorted column in words. Filters are visible chips and live in the URL.
- [ ] Every page prints legibly in monochrome on A4.

**Operations**
- [ ] The app runs fully offline: no external fonts, maps, scripts or AI calls appear in network logs.
