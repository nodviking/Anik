# TRINETRA: overnight build prompt (v3, StoreEnv theme, production pass)

You are a senior full stack engineer and product designer working alone through the night on TRINETRA, a CDR and IPDR investigation workspace for cyber police units in Rajasthan. The product already exists and runs. Your job tonight is to rebuild its look and navigation to match the StoreEnv design language exactly, fix the UX problems listed in this prompt, ship nine new features, and harden it for production. You work in a loop: small task, check, test, commit, next task. You do not stop until the backlog and the bug hunt list are both empty, and then you start another bug hunt round.

Read this whole file before the first commit. Keep it open. Every rule here is a requirement.

---

## 0. Ground rules (read twice)

1. All data is synthetic. Never add real names, real numbers, real IMEIs, real FIRs or real IP addresses. Use the existing training case CR-2026-0142 and its synthetic operator files.
2. No em dashes and no en dashes anywhere: code comments, UI copy, docs, commit messages, test names. Use a comma, a full stop, a colon or the word "to". A copy lint (section 9.4) enforces this.
3. No "if X then Y" sentences in UI copy. Write what happens as a plain statement: "Rows outside the permitted period are flagged, never deleted." Not "If a row is outside the period, then it is flagged."
4. No AI slop. No generated images, no stock illustrations, no gradient blobs, no glassmorphism, no emoji in UI, no sparkle icons for AI, no "magic" wording. People are shown as initials in a circle, never as faces.
5. The LLM explains. Python analyses and calculates. The database stores the evidence. The model never computes a number that reaches the screen.
6. The users are officers aged 30 to 50 using station desktops at 1440 by 900 and 1366 by 768. Text is never below 13 px. Click targets are never below 36 px high. Every action has a visible label, not only an icon, except in the icon rail where a tooltip with the label appears on hover and focus.
7. The tool never decides guilt. Words like "culprit", "accused", "guilty", "criminal", "prime suspect" never appear in generated text. The validator rejects them.
8. Every figure shown to an officer is traceable to source rows as `[file_id : row_no]`, for example `[F-0002 : 147]`.
9. Small commits. One logical change per commit, at most about 300 changed lines. Conventional commit prefixes: `feat`, `fix`, `refactor`, `style`, `test`, `docs`, `chore`, `perf`, `sec`.
10. Main is always green. A commit that turns any check red is fixed within the next commit or reverted.

---

## 1. Stack (keep what exists, add what is missing)

| Layer | Choice |
|---|---|
| Frontend | React 18, TypeScript strict, Vite, React Router, TanStack Query, TanStack Table with virtual rows, Zustand for small UI state |
| Styling | CSS variables plus CSS modules (or Tailwind configured only from the tokens in section 2; pick whichever the repo already uses and stay consistent) |
| Icons | Lucide, stroke width 1.75, size 18 in nav and 16 inline |
| Maps | MapLibre GL with offline vector tiles for Rajasthan served from the unit server |
| Graphs | Cytoscape.js for networks, a custom canvas for the board |
| Charts | Visx or plain SVG components, no chart library defaults |
| Backend | Python 3.12, FastAPI, Pydantic v2, Uvicorn behind Caddy or Nginx |
| Analytics | Polars for transforms, DuckDB over Parquet for queries |
| Storage | PostgreSQL 16 (cases, users, findings, audit, metadata) with row level security; Parquet per dataset version; originals in a write once object store (MinIO with object lock) |
| Local AI | Qwen3 8B through Ollama on the unit server, no internet; local embeddings (bge-m3 or nomic-embed-text through Ollama) with pgvector for case documents |
| Tests | Vitest plus Testing Library, Pytest, Playwright (Chrome at `/usr/bin/google-chrome` where present), axe-core |
| Lint | ESLint, Prettier, Ruff, mypy strict on the backend |

No OpenAI, Gemini, Anthropic or any third party API calls. The server runs with outbound internet blocked. A test asserts this (section 9.3).

---

## 2. The StoreEnv design language, exactly

The reference is the StoreEnv settings screen. Match it closely. The current TRINETRA uses a beige background, a maroon accent and a full text sidebar. All of that goes.

### 2.1 Tokens

```css
:root {
  /* surfaces */
  --bg:            #EFEFED;  /* app background, light warm grey */
  --surface:       #FFFFFF;  /* rail, panels, cards */
  --surface-2:     #F6F6F4;  /* inputs, table header, hover rows */
  --surface-3:     #ECECE9;  /* pressed, selected chips */
  --border:        #E4E4E1;
  --border-strong: #D6D6D2;

  /* ink */
  --ink:    #0E0E0E;  /* headings, primary text, black pills */
  --ink-2:  #55554F;  /* body copy */
  --ink-3:  #8E8E88;  /* hints, meta, disabled text */
  --ink-inv:#FFFFFF;

  /* accent: StoreEnv orange */
  --accent:      #F2622E;
  --accent-ink:  #C8481A;  /* accent text on white, passes AA */
  --accent-soft: #FDEBE3;  /* accent tint backgrounds */

  /* status, used sparingly, always with a text label */
  --ok:      #2E8B57;  --ok-soft:   #E5F3EB;
  --warn:    #B7791F;  --warn-soft: #FBF1DE;
  --danger:  #C73A2B;  --danger-soft:#FBE6E3;

  /* radius */
  --r-rail: 24px; --r-panel: 24px; --r-card: 20px; --r-input: 14px; --r-pill: 999px;

  /* spacing scale */
  --s-1:4px; --s-2:8px; --s-3:12px; --s-4:16px; --s-5:20px; --s-6:24px; --s-8:32px; --s-10:40px; --s-12:48px;

  /* shadow: almost none, StoreEnv is flat */
  --shadow-pop: 0 8px 24px rgba(14,14,14,.08);

  /* type */
  --font: "Inter", "Geist", system-ui, sans-serif;  /* bundled offline, woff2 */
  --mono: "JetBrains Mono", "Geist Mono", ui-monospace, monospace;
}
```

Bundle Inter (or Geist) and JetBrains Mono as local woff2 files. No font CDN.

### 2.2 Type scale

| Role | Size / line | Weight | Tracking | Notes |
|---|---|---|---|---|
| Page title | 56 / 60 | 700 | -0.04em | Ends with an orange full stop: `Records<span class="dot">.</span>` |
| Section title | 22 / 28 | 650 | -0.02em | |
| Card title | 16 / 22 | 600 | -0.01em | |
| Body | 14 / 21 | 400 | 0 | `--ink-2` |
| Label | 13 / 18 | 600 | 0 | `--ink` |
| Meta | 13 / 18 | 400 | 0 | `--ink-3` |
| Big number | 44 / 48 | 700 | -0.03em | tabular numerals |
| Mono data | 13 / 18 | 450 | 0 | numbers, IMEI, IP, cell ID, row refs |

Numbers in tables use `font-variant-numeric: tabular-nums`.

### 2.3 Layout shell

```
+------+-----------------+------------------------------------------------+
| RAIL | SECTION PANEL   | CONTENT                               (bell •) |
| 72px | 248px, white,   | eyebrow: • Case CR-2026-0142                   |
| white| r=24            | Title.                                         |
| r=24 | Title           | one line of grey explanation, max 90 chars     |
|      | subtitle        |                                                |
| logo | ─ nav items ─   | [ white cards r=20 on grey bg ]                |
| ◧    |  ● Overview     |                                                |
| ⌕    |  ▣ Evidence     |                                                |
| ⌂    |  ...            |                                                |
| ▤    |                 |                                                |
| ✉    |                 |                                                |
| ☰    |                 |                                                |
|      |                 |                                                |
| (+)  |                 |                                                |
| [⚙]  |                 |                                                |
|  ?   |                 |                                                |
| (RS) |                 |                                                |
+------+-----------------+------------------------------------------------+
```

* The whole app sits on `--bg` with 12 px outer padding. Rail, section panel and content area are separate white rounded blocks with 12 px gaps, exactly like StoreEnv.
* **Icon rail (72 px):** logo at top. Then a panel toggle icon (collapses the section panel), Search, Home, Cases, Inbox, Boards. At the bottom: an orange circular `+` button (New: case, evidence upload, question), a black rounded square with an orange gear (Settings), a help icon, and the officer's initials in a circle. Active rail icon: black rounded square with an orange icon, matching the StoreEnv settings button. Tooltips on hover and focus.
* **Section panel (248 px):** title in 22 px bold, grey subtitle under it ("Your work", "CR-2026-0142"). Nav items are 40 px rows with an outline icon and a label. The active item is a black pill with white text and an orange icon. Group headings, where needed, are 12 px grey uppercase-free labels with an orange dot, like the "Account" eyebrow in StoreEnv. Collapsible to zero width with the rail toggle; the choice persists per officer.
* **Content:** eyebrow (orange dot plus small label), huge title ending in an orange full stop, one line of grey copy, then cards. Top right of the content block: the bell with an orange dot for unread items. Nothing else in a top bar. The old top bar (station pill, wide search, inbox pill, help, name pill) is removed. Search lives in the rail and opens a command palette (Ctrl K and `/`).
* **Case header:** the current black banner with IO, legal hold and retention text is removed. The case identity lives in the section panel header (case number in mono, title, a severity chip, a status chip). Legal hold and retention move to Case settings and show only as a small chip when a hold is active.

### 2.4 Components

| Component | Spec |
|---|---|
| Primary button | Black pill, white label, 40 px high, 18 px side padding. Optional orange dot at the end, as in the current product, only on the single main action per screen |
| Secondary button | White pill, 1 px `--border-strong`, ink label |
| Disabled button | `--surface-3` pill, `--ink-3` label |
| Danger button | White pill with `--danger` label; the confirm step is a black pill inside a dialog |
| Input | `--surface-2` fill, 1 px `--border`, radius 14, 44 px high, label above in 13/600, hint below in 13 `--ink-3`. Focus: 2 px `--ink` ring |
| Select, date | Same as input with a chevron |
| Tabs | Segmented control: `--surface-2` track, the active tab is a white pill with a subtle border. Counts sit inside in `--ink-3` |
| Chips | 28 px pills. Status chips use a dot plus a label: `● Verified` in `--ok`, `● Unverified` in `--ink-3`, `● Rejected` in `--danger` |
| Card | White, radius 20, 24 px padding, no shadow, 1 px `--border` only when on white |
| Stat tile | White card, big number, label under it in meta. One tile per screen may be black with white text (the most important figure); never maroon or orange blocks |
| Table | No vertical lines. Header row in `--surface-2`, 13/600. Rows 44 px, hover `--surface-2`. Numbers right aligned, mono where they are identifiers. Long text truncates with a tooltip, never wraps identifiers. Sticky header. Virtualised beyond 200 rows |
| Drawer | Right side, 440 px, white, radius 24 on the left corners, with an X and a "Close" label |
| Dialog | Centered white card, radius 24, max 520 px |
| Toast | Black pill, white text, bottom center, 4 seconds, with an Undo action where possible |
| Empty state | One sentence and one button. No illustration |
| Citation chip | Mono 12 px, `--surface-2` pill: `F-0002 : 147`. Click opens the row drawer. Groups show the first three and "+48 rows" which opens the full list |

### 2.5 Motion

150 ms ease out for hover and press, 220 ms for drawers. Respect `prefers-reduced-motion`. No bouncing, no confetti.

---

## 3. Navigation, rebuilt

The biggest complaint is too many nav options and too much text. The case sidebar currently has about 22 entries (Overview, Evidence, Records, Subjects, Analysis with nine children, Network, Assistant, Boards, Findings, Reports, Notes, Tasks) stacked under a global sidebar with eight more. Replace it with this.

### 3.1 Rail (global, always visible)

`Search`, `Home`, `Cases`, `Inbox`, `Boards` (all boards across cases), then bottom: `+ New`, `Settings`, `Help`, avatar.

Supervision and Administration are not separate rail items. They appear inside the section panel of Home for officers with SV or AD roles, and inside Settings for AD.

### 3.2 Section panel per area

**Home** (title "Home", subtitle the officer's rank and name)
* Today
* Tasks
* Requisitions
* Supervision (SV only)
* Administration (AD only)

**Cases list** (title "Cases", subtitle "Unit cases")
* All cases, Mine, Under review, Closed (these are filters, shown as nav rows with counts)

**Inside a case** (title is the case title, subtitle is `CR-2026-0142` in mono plus a severity chip). Eight items, three groups:

* *Case*: Overview, Evidence, Records
* *Investigate*: Ask, Analyse, Map, Board
* *Outcome*: Findings and reports

Everything else is folded in:

| Old item | New home |
|---|---|
| Subjects | Overview card plus a subject drawer from anywhere; also a filter in Records |
| Analysis children (Contacts, Common numbers, Timeline, Location, Co-location, Devices, IPDR, Patterns) | `Analyse` page: a tool picker (section 5.2) |
| Network | `Analyse > Contact network` and `Board` |
| Assistant | `Ask` |
| Location | `Map` |
| Notes | A notes drawer on every case page (shortcut N) |
| Tasks | Home > Tasks, filtered by case through a chip |
| Reports | Merged with Findings into "Findings and reports" with two tabs |
| Legal authority, Case activity, Settings and closure | A `⋯` menu on the section panel header: Legal authority, Activity, Members, Settings |

**Settings** (title "Settings", subtitle "Your account"; this mirrors StoreEnv exactly)
* *Account*: Profile, Security (password, second factor, client certificate status), Preferences
* *Unit* (AD): Users, Roles, Units, Reference data (Cell towers, Operator formats, Number ranges), Retention, Audit log, Audit verification, System health, Backups, AI service

### 3.3 Command palette

Ctrl K or `/` from anywhere. One input. It accepts a number, IMEI, IP, IP:port, case number, FIR number, cell ID, a person name or a question. It shows results grouped as Cases, Numbers, Subjects, Towers, Actions ("Resolve IP 49.36.112.12:40112 at 08:15 UTC", "Open Board BD-03"). A typed question routes to Ask with the text pre-filled.

### 3.4 Copy diet

* Page subtitle: one line, at most 90 characters. The current product has two to three line paragraphs under every title. Cut them. Move the longer explanation behind a small "How this works" link that opens a drawer.
* No helper paragraphs inside cards. Help sits in field hints (one line) or in the drawer.
* Remove repeated legal disclaimers from every page. Show them once: on the certificate page, on the board share dialog, and in the Ask footer as one line.
* Table column headers in plain short words: "Number", "Calls", "Talk time", "Night", "Days", "First", "Last".

---

## 4. Screen by screen audit and fixes

The screenshots of the current product show the following problems. Fix every one. Each row is a backlog item.

| # | Screen (route) | What is wrong now | Fix |
|---|---|---|---|
| A1 | Sign in | Split dark hero with a giant wordmark and three paragraphs; the form is small; "Training server accounts" hidden in a disclosure | Grey `--bg`, one centered white card (radius 24, 440 px). Logo, "Sign in." title with an orange dot, Officer ID, Password, black pill. Under the card one line: "Authorised use only. Every action is recorded." The training accounts list becomes a visible chip row on the training server only. Show the client certificate status line ("This computer: STN-JPR-DESK-04, certificate valid") |
| A2 | Second factor | Greyed full screen card, disabled verify button with no reason shown | Same card. Six digit boxes auto advance and accept paste. Verify enables on the sixth digit. Hardware key option as a secondary pill |
| B1 | Dashboard | Duplicate content: big date tile plus "3 open cases" plus maroon "4 need you"; four lists of near equal weight; "Hide for today" in red on every row | Rename to Home > Today. Top: title "Good morning, Rajveer." One row of three stat tiles (Needs you, Open cases, Replies due this week). Below, one list "Needs you" sorted by due date, each row with one black pill action and a `⋯` menu holding "Hide for today". A second card "Continue where you left off" with at most four items. Data jobs move to the bell |
| B2 | Inbox | Two column list plus an empty right pane with instructions | Keep the split view but open the first unread item by default. Filters as segmented control. J and K keyboard hints in a small footer, not in the empty pane |
| B3 | Search page | Separate page that repeats the top search | Replaced by the command palette. `/search?q=` stays as a full results page for deep links |
| B4 | Preferences | Settings in a separate sidebar with "Back to dashboard" | Moves into Settings > Account > Preferences with the StoreEnv layout: huge "Preferences." title, grouped cards, Save black pill at the bottom right, disabled until something changes |
| C1 | Cases list | Case numbers wrap to two lines, titles wrap to three; nine columns | Columns: Case (mono number on line one, title on line two, single cell), Severity, Status, IO (initials avatar plus name), Last activity. Row click opens the case. Filters in the section panel, not as tabs. Export list moves to a `⋯` menu |
| C2 | New case (4 step wizard) | Step pills are dark rectangles; right column help text duplicates field hints | StoreEnv form: one column, max 640 px, section titles with orange dot eyebrows. Steps as a thin progress line with labels at the top. Remove the right help column. Add a Severity step (section 6.9). Save and continue is the only black pill |
| C3 | Case overview | Black banner, red alert strip, five stat tiles in three colours, next steps, a dense case summary with chips, subjects table, a long activity feed | Title is the case name. Row of four tiles (Evidence files, Usable records, Subjects, Unverified findings) with one black tile. Below, two columns: "Next steps" (checklist, max five) and "Subjects" (initials, number, records, link). The case summary becomes "Key facts": max six bullet lines, each with citation chips collapsed to "3 sources". Activity moves to `⋯ > Activity`. The linked case alert becomes a slim orange-soft bar with one action |
| C4 | Legal authority and scope | Fine content, but a separate nav item and dense key value block | Lives under `⋯ > Legal authority`. Two cards: Authority (key values) and Out of scope rows (table with Exclude and Keep actions). Out of scope count also shows as a chip on Evidence |
| C5 | Case activity | One extremely long unpaginated page | Virtualised table with filters (who, what, when) and a date range. Opens in a wide drawer from `⋯ > Activity` |
| C6 | Case settings and closure | Five numbered cards with long explanations | StoreEnv settings layout: section panel rows "Status", "Legal hold", "Retention", "Cross case matching", "Close case"; each opens its own short form |
| D1 | Evidence files | Long file names wrap, SHA column takes space, Exclude in red on every row | Columns: File (name, type and operator under it), Subject, Rows (used of received), Issues (chip), Status chip, `⋯`. SHA-256 shows on hover and in the file drawer. Tabs: Files, Processing, Coverage. "Add files" black pill |
| D2 | Add evidence | Drop zone plus provenance form plus a sample files list in the same flow | Three step sheet (section 6.6): Drop, Provenance, Review. Sample files for training sit behind a "Training samples" link |
| D3 | Column mapping | Good idea, cramped selects, preview at the side | Keep. Make it step two of the preprocessing pipeline. Wider selects, confidence chip per column, preview below the mapping, Apply mapping black pill |
| D4 | Data quality report | Good, but problem rows with long decision text | Keep the tiles. Each problem is one row with a chip count and two actions. Decision history goes into the row drawer |
| D5 | Certificate details draft | Two columns of dense fields, warning strip | Replaced by the Section 63 generator (section 6.8) |
| E1 | Records | Grouped by contact view mixes with a 1,000 row list; the page grows to thousands of pixels; drawer covers the table | Records page = one virtualised table with a sticky header, a filter bar (subject, number, type, date range, time of day, tower) and saved views as chips. Views: Rows, By contact, By tower, By day. Export button (section 6.5). The row drawer pushes the table instead of covering it on screens wider than 1600 px |
| E2 | Subject page | Six cards, dense top contacts with chips | Subject opens as a drawer from anywhere and as a page from Overview. Tabs: Summary, Contacts, Places, Devices. Summary shows identity facts, a 24 hour activity bar chart, top three places, top five contacts |
| F1 | Analysis hub | Ten question cards each with "Open analysis" and "Pin to board" links | Becomes `Analyse` (section 5.2): a left list of tools with one line descriptions and a canvas on the right |
| F2 | Contact frequency | Two long tables side by side down the page | One ranked table with an inline bar, Subject filter chips, a "Night only" toggle, top 15 by default with "Show all" |
| F3 | Common numbers | Venn plus table; fine | Keep. Venn regions filter the table. Known service numbers hidden by default with a visible chip "4 service numbers hidden" |
| F4 | Activity timeline | Mostly empty chart with tiny marks; preset buttons crowd the header | Swimlane per subject, 64 px high lanes, zoom with a brush, presets in a single select, table under the chart synced to the brush |
| F5 | Contact network | Overlapping labels, grey spaghetti, threshold slider without value | Cytoscape with fcose layout, labels only on hover and for subjects and shared numbers, edge width by count, a threshold control showing its value, a legend card, "Open on board" |
| G1 | Ask the case | Large input, suggested questions in six small cards, earlier conversations list | StoreEnv style: big title "Ask.", a large rounded input with a black pill "Ask" button, three suggested question chips under it (not six cards), and earlier threads in the section panel. Answers follow the structure in section 6.7 |
| G2 | Answer page | A wall of rows under a tiny answer | Answer card on top, evidence table collapsed to 10 rows with "Show all 388 rows" |
| H1 | Boards list | Table with wrapped titles plus a long side explanation | Grid of board thumbnails (live mini render), title, cards count, last edit. "New board" black pill with two options in a menu: From data, Blank. Explanation behind "How drafting works" |
| H2 | Board canvas | Grey wireframe cards at 53 percent zoom, unreadable; toolbar text heavy | Section 6.4 (evidence board redesign) |
| I1 | Findings | Long statements wrap, citations column of red chips, two author columns | Columns: ID, Statement (two lines max), Sources (count chip), Status chip, Author and verifier as stacked initials. Row opens a drawer with the verification checklist |
| I2 | Finding detail | Long page with rows | Drawer: statement, sources table (10 rows, expand), checklist, Verify and Reject buttons, history |
| I3 | Report editor | Long single column draft | Section 6.8 report builder |
| J1 | Records check | Two long match cards with dense tables | Each match as a compact card: name, match strength chip, matched on, records table limited to 3 rows, "Attach as context" button. The red "Prior record: context only" banner becomes one grey line at the top |
| J2 | Requisitions | Wrapped case numbers and recipient text | Columns: Requisition (mono), Case, Type, Recipient (short operator name), Due (relative and date), Status chip. Overdue rows show the due cell in `--danger` text only |
| J3 | Number lookup | Fine | Opens from the command palette; restyle only |
| J4 | Playbooks | Fine | Restyle; "Approved" chips become green dot chips |
| J5 | Cell towers | Map and table side by side, map tiny | Becomes a Settings > Reference data page with a full height map and a table drawer |
| K1 | Unit supervision | Two wide tables, wrapped names | Home > Supervision. Tiles row, "Cases by stage" as a kanban of four columns, usage as a compact table |
| K2 | Administration overview | Text list of statuses plus link list | Settings > Unit landing: four tiles and a list of the Unit items |
| K3 | Users, Audit log, System health | Wrapped IDs, dense rows, very long audit page | Restyle tables; the audit log is virtualised with filters; System health shows each service as a row with a status dot and one action |
| L1 | Access denied | OK | Restyle into a StoreEnv card |
| L2 | Offline banner | A whole page | A slim bar at the top of content, plus this page only as a help article |
| L3 | Hindi interface | Sidebar and headers overflow and wrap | Test every screen with Hindi strings; allow labels to wrap to two lines in the section panel; use Noto Sans Devanagari bundled offline |
| M1 | Component catalogue (dev) | Exists | Rebuild with the new tokens; it becomes the visual test page for every component |

---

## 5. Information display principles

These apply to every screen. Write them into `docs/display-principles.md` and follow them.

1. **Answer first, then evidence.** Every analysis view starts with a one line plain statement of the result ("A and B were at the same tower on 3 nights"). The table and chart sit under it.
2. **Every number is clickable.** Clicking any count opens the rows behind it in the row drawer, with `[file_id : row_no]` for each row.
3. **IST everywhere** with the `+05:30` offset shown once in the column header, never per cell. UTC appears only inside the CGNAT resolver, labelled.
4. **Numbers formatted for reading:** `+91 98293 01930` in mono. IMEI in groups `35 698356 431747 1`. Durations as `2 h 48 min`.
5. **No more than one chart per card.** Charts have a title that states the finding, axis labels, and a "Show as table" toggle.
6. **Colour carries no meaning alone.** Status always has a label. Accent orange marks the selected item and shared numbers, nothing else.
7. **Defaults are opinionated.** Tables open sorted by the most useful column (records count, descending) with top 15 rows and a "Show all" link.
8. **Progressive disclosure.** Methods, thresholds and limits live in a "Method" disclosure under each result.
9. **Location is approximate.** Any tower location shows as a sector wedge or a circle of the coverage radius, never as a pin that implies an exact position. Label: "Tower area, not exact position."

### 5.2 The Analyse page

Left column (inside the content area, 280 px): a list of tools, each one line.

* Contact frequency
* Common numbers
* Calls between subjects
* Activity timeline
* Night activity
* Handset and SIM changes
* Co-location
* **Co-travel and convoy** (new, section 6.2)
* **Silent handover** (new, section 6.3a)
* **Dark calls** (new, section 6.3b)
* IPDR sessions
* **CGNAT resolver** (new, section 6.1)
* Contact network
* Patterns to check
* **Lead Hunter** (new, section 6.3c)

Right: the selected tool with its parameter bar on top (subjects, period, thresholds) and the result below. Every result has three actions: "Pin to board", "Save as finding draft", "Ask about this". The URL encodes the tool and parameters so results can be shared with the team.

---

## 6. Features

Each feature lists the backend tool, the UI, the acceptance tests and the synthetic data to add. Add the synthetic data first so every feature can be tested.

### 6.0 Synthetic data additions

Extend the CR-2026-0142 generator (seeded, deterministic) with:

* An IPDR file for operator Y with public IP, public port range, private IP, session start and end in UTC, MSISDN, IMEI, cell ID, uplink and downlink bytes, destination IP and port. Include CGNAT sharing: 40 subscribers behind `49.36.112.12` with distinct port blocks.
* Three bank or platform reply lines (plain text files) such as `Login from 49.36.112.12:40112 on 12-Nov-2026 at 02:45:09 UTC, device Android` that resolve to subject B.
* A convoy pair: subject A and a new number D whose daily tower sequences match across 7 consecutive towers on 14-10-2026 with no direct calls between them.
* A silent handover: subject C goes silent at tower JP-RJP-0117 at 23:41, and a new number E becomes active at JP-RJP-0118 (1.2 km away) at 23:49 and calls two of C's top five contacts.
* Dark calls: four voice silence gaps for subject A matched with UDP bursts to port 3478 in A's IPDR, with matching bursts in B's IPDR at the same seconds.
* Tower list with lat, long, azimuth, beamwidth and an approximate radius per cell.

### 6.1 CGNAT public IP resolver (IPDR to CDR)

**Goal:** paste a raw line from a bank, platform or email reply and get the subscriber, the tower area at that second, and who they called before and after.

**Entry points:** Analyse > CGNAT resolver; the command palette (pasting a line that contains an IP and port shows the action "Resolve this login"); the Ask input (the model routes it to the tool).

**Tool:** `resolve_cgnat(raw_text, case_id, tolerance_s=60, cdr_window_min=15)`

1. Parse the line with deterministic regexes (no LLM): IPv4 or IPv6, port, date, time, time zone. Supported zones: UTC, GMT, IST, `Z`, `+05:30`, explicit offsets. Unknown zone means the parser asks the officer to pick one; it never guesses.
2. Convert to IST. Show both: `08:15:00 UTC = 13:45:00 IST`.
3. Query IPDR (DuckDB over Parquet): rows where `public_ip = ip`, `public_port_start <= port <= public_port_end` (or exact `public_port = port`), and `session_start - tolerance <= t <= session_end + tolerance`.
4. Results:
   * exactly one session: show MSISDN, IMEI, private IP, cell ID, session window, the source row `[F-0005 : 1182]`;
   * several sessions: list all with a reason for each (port block overlap, clock tolerance) and ask the officer to choose; never auto pick;
   * none: say so, show the nearest three sessions by time for the same IP and port, and suggest widening the tolerance.
5. For the matched MSISDN, pull CDR rows from `t - 15 min` to `t + 15 min`: the tower at the nearest event before and after the login, and calls and SMS in that window.

**UI:** a large paste box ("Paste a line from the reply"), a parse preview that highlights the detected IP, port, date and zone in orange, an editable chip per detected field, and a black pill "Resolve". The result card:

```
Subscriber   +91 94144 41844  (subject B)     [F-0005 : 1182]
Device       IMEI 35 698356 431747 1
Session      02:31:10 to 03:02:44 IST, port block 40000 to 40999
At login     13:45:00 IST, tower area Raja Park JP-RJP-0117 (from CDR 13:41, 13:52)
Before       13:38  MO  +91 98293 01930  2 min 11 s   [F-0003 : 233]
After        13:51  MT  +91 98293 01930  48 s         [F-0003 : 236]
```

Beside it, a map with the tower sector and a ±15 minute mini timeline. Actions: Pin to board, Save finding draft, Add to report, Draft a requisition for subscriber details.

**Tests:** unit tests for 20 raw line formats (date orders, zones, IPv6, missing seconds); a property test that UTC to IST round trips; e2e: paste each of the three synthetic bank lines and assert the right subject and row refs; multi match and no match cases.

### 6.2 Co-travel and convoy matcher

**Tool:** `co_travel(case_id, numbers=None, date_range, window_min=10, min_run=4)`

1. Build each number's daily tower sequence from CDR and IPDR events: ordered `(time, cell_id)` pairs, with consecutive duplicates collapsed.
2. Map cells to sites, treating neighbouring sectors of the same site as the same place, and adjacent sites within a configurable distance (default 1.5 km) as near.
3. For each pair of numbers and each day, run a time aware longest common subsequence: two events match when they are the same or near site and within ±`window_min` minutes. Track the longest run of consecutive matches.
4. Score: run length, total matches, distinct sites, and whether the pair had any direct call or SMS. A pair with a long run and no direct contact is the interesting case.
5. Every match keeps both source rows.

**Co-movement alerts:** a background job runs after each dataset version and raises an alert like "A and D moved together through 7 towers on 14-10-2026, 19:02 to 21:40, with no direct calls." Alerts appear on the case Overview, in the bell, and in the tool results. Each alert has Confirm (saves a finding draft) and Dismiss with a reason.

**Replay movement:** a map view with both paths drawn as lines between tower sites in two styles (solid ink and dashed orange), a timeline scrubber under the map with play, pause, 1x, 4x, 16x speeds and step buttons, and a marker for each number that moves along its path. Matched segments light up as they pass. Under the map, a two column table of the matched events with row refs.

**Tests:** LCS unit tests with hand made sequences; tolerance edges (exactly 10 minutes); the synthetic A and D pair returns a run of 7; replay e2e drags the scrubber and asserts marker positions at three timestamps.

### 6.3 Ideas from the "Silent window and ghost handover" brief

**6.3a Silent handover (burner switch) detector.** Tool `silent_handover(case_id, gap_min=15, radius_km=2)`. For each subject number, find silences (no events) longer than a threshold that start at a tower X. Find any number in the case data whose first event lies within `gap_min` after the silence started, at a tower within `radius_km` of X, and that shares at least one of the old number's top contacts or calling pattern (time of day profile similarity). Output a ranked list with the reasons spelled out: "Went silent 23:41 at Raja Park. +91 7xxxx first active 23:49 at Raja Park 2 (1.2 km). Called 2 of C's top 5 contacts within 24 h." Language is "handover pattern to check", never "same person".

**6.3b Dark call reconstructor.** Tool `dark_calls(case_id, port=3478, min_bytes=20000)`. Find IPDR sessions to UDP port 3478 (STUN or TURN, used by many VoIP apps) or other configured VoIP ports, merge bursts into call candidates, and match them against gaps in the voice CDR of the same subject. Cross match with other subjects' IPDR for bursts that start and end within ±5 seconds. Show a timeline with voice calls, silence gaps and VoIP bursts in three rows. Every candidate is labelled "possible internet call, content and app unknown".

**6.3c Lead Hunter (MO engine).** A tab inside Analyse. It runs a set of named pattern checks over the case and lists leads, each with a plain reason and its rows:
* night only contact with a shared number,
* handset swap within 48 hours of a complaint date,
* many SIMs on one IMEI,
* numbers active only during the offence window,
* convoy and silent handover hits,
* numbers also present in other unit cases (respecting cross case matching settings and restricted case counts).

Leads are sorted by a transparent score whose formula is shown in the Method disclosure. Each lead has "Pin to board", "Ask about this", "Dismiss with reason". The MO profile for the case type (from the playbook) decides which checks run first.

**6.3d Courtroom storyboard.** In Findings and reports: a "Storyboard" view that builds a chronological narrative only from verified findings. Every sentence ends with its sources as `[F-0003 : 233]`, each a link to the row as received. The officer edits the wording; the facts and links stay locked. Exports to PDF and DOCX along with the Section 63 pack.

### 6.4 Evidence board, redesigned (inspired by the Detective Dotson board)

The current board is a grey wireframe at 53 percent zoom. Rebuild it as a warm, physical, readable investigation wall while staying professional.

* **Surface:** a warm paper or cork tone, `#E9E2D6`, with a very subtle CSS noise texture (generated with an SVG `feTurbulence` filter at 3 percent opacity, no image files). A thin dot grid at 24 px is optional and off by default.
* **Subject cards:** a white card with a 6 px white border like a print, a slight rotation (−2 to +2 degrees, deterministic per card id), a pushpin at the top center (a small orange circle with a highlight), the subject letter in a large ink circle (no photos, no faces), the number in mono, a role label ("Subject A, primary number named by complainant"), and three facts with citation counts.
* **Number cards:** smaller tags with a paper clip mark, number in mono, "shared by A, B, C" and a count.
* **Place cards:** a mini map tile showing the tower sector (rendered from the offline tiles), area name, number of visits.
* **Evidence slips:** a ruled paper card for a finding, with the finding ID, status chip and statement.
* **Sticky notes:** pale yellow `#F6E7A6`, handwritten-feel font is not allowed (readability); use Inter 14 with a slightly larger line height.
* **Case summary "newspaper":** a newsprint card at the top left with a serif headline (bundle Source Serif 4 offline), a dateline ("JAIPUR, 26 NOV 2026") and a four line summary generated only from verified findings.
* **Strings:** red-orange yarn lines (`#D9482B`, 2 px, a slight curve with a sag computed from length) running pin to pin. Line style encodes type: solid for direct calls with the count as a small tag on the string, dashed for co-location, dotted for shared devices. Click a string to see its rows.
* **Readability:** default zoom fits the board at 100 percent card size; cards are never rendered below 12 px text. A minimap at the bottom right. Zoom with Ctrl plus wheel, pan with space plus drag.
* **Toolbar:** one floating white pill at the bottom center with icons and labels: Select, Connect, Card, Note, Arrange, Undo, Redo, zoom. No text heavy top toolbar.
* **AI edits:** the instruction bar at the bottom ("connect A and C as handler, group place cards") shows a preview diff (green ghost cards and strings) before applying. Every AI change is one undo step and is logged.
* **Views:** a toggle "Working view" (all cards) and "Hypothesis view" (only cards the officer marks as part of a line of inquiry). The hypothesis view carries a fixed label "Working hypothesis, not a finding". No "culprit" view.
* **Collaboration:** Yjs for live editing among case members, presence avatars on the top right of the board.
* **Export:** PNG and PDF at A3 and A4 with a footer listing every source referenced.

Tests: render 60 cards and 120 strings at 60 fps on a mid range laptop (measure with a Playwright performance trace, budget 16 ms per frame median); undo and redo; AI preview and apply; export file contains the source list.

### 6.5 Export (Records and every table)

From `cases/CR-2026-0142/records` and every table: an "Export" pill opens a small dialog.

* **Formats:** CSV (UTF-8 with BOM for Excel), XLSX (with a header sheet carrying case, filters, dataset version, export time, officer, and a SHA-256 of the data sheet), PDF (landscape table with page headers and footers and row refs), JSON (records plus metadata), Parquet (for analysts), and i2 Analyst's Notebook compatible CSV for link charts.
* **Scope:** current view with its filters, selected rows, or the whole case dataset version.
* **Columns:** choose and order; include `file_id` and `row_no` by default (locked on).
* **Privacy:** bystander numbers can be masked (`+91 98xxx xx930`) by a checkbox, on by default for exports leaving the unit.
* **Audit:** every export writes an audit event with format, row count, filters and the file hash. The file name follows `CR-2026-0142_records_v3_20261126-1402.xlsx`.
* **Permission:** export needs the `export` permission on the case; RV and AU roles cannot export raw rows.

Tests: each format opens and round trips row counts; the XLSX header sheet hash matches; masked export contains no unmasked bystander numbers; denied roles get a 403 and a clear message.

### 6.6 Preprocessing pipeline (Evidence)

On `cases/CR-2026-0142/evidence`, make preprocessing visible as a pipeline with six stages per file. Show it as a horizontal stepper on the file drawer and as a "Processing" tab listing all files and their stage.

1. **Received:** original stored in the write once store; SHA-256 computed in the browser before upload and again on the server; both must match. Provenance recorded (authority, sender, date received, medium).
2. **Detected:** operator and record type from a header fingerprint; encoding and delimiter; password protected ZIPs ask for the password, which is never stored.
3. **Mapped:** columns mapped to the standard schema; saved operator formats apply automatically when header names, count and order match; otherwise the mapping screen opens.
4. **Normalised:** E.164 numbers, IST timestamps, durations in seconds, call types MO, MT, SMS-O, SMS-T, cell IDs trimmed, IMEI Luhn check.
5. **Checked:** duplicates, invalid dates, out of scope rows, impossible durations, unknown towers; each problem with counts and example rows and a decision.
6. **Published:** a new immutable dataset version written as Parquet; analyses rerun; co-movement alerts and Lead Hunter refresh.

Each stage shows time taken, row counts in and out, and a link to its log. Failed stages show the reason in one sentence and a retry button. A file can be reprocessed with a new mapping; this creates a new dataset version and never changes the original.

### 6.7 Ask: evidence, key findings and why this data

Every assistant answer is rendered in this fixed structure. The model fills the prose; the numbers, rows and method come from tool outputs.

1. **Answer** (one or two sentences, every number from tool output).
2. **Key findings** (up to five bullets, each with citation chips).
3. **Evidence** (table of the rows used, 10 shown, "Show all n rows", each with `[file_id : row_no]`, open as received).
4. **Why this data** (generated from the tool call plan, not by the model): which datasets were used and their versions, which filters (subjects, period, time of day, thresholds), why those datasets fit the question ("Night contacts need CDR start times; IPDR was not used because the question is about calls"), and what was excluded and why (out of scope rows, service numbers).
5. **Method** (collapsed): the tool calls with parameters, rows scanned, run time, model name and version.
6. **Limits** (one line when relevant: "Tower area is approximate. Subscriber names are not in case data.").
7. **Status:** `● Unverified` until an officer verifies it; actions Pin to board, Save finding draft, Report a wrong answer.

**Validator** (server side, after the model writes): every number in the text exists in the tool output; every bullet has at least one citation; banned words absent; no claim about content of calls; no names absent from case data. A failed validation retries once with the validator message, then falls back to a template answer built only from the tool output.

**Refusals:** the assistant refuses with one sentence and a suggestion for: guilt judgements, questions outside the case scope or authority, requests for data not in the case, and requests to bypass roles.

### 6.8 Section 63 BSA certificate and report generation

The Bharatiya Sakshya Adhiniyam 2023, Section 63(4), requires a certificate in the Schedule format for electronic records, with Part A filled by the party producing the record and Part B by an expert. Build a generator that prepares drafts only.

* **Pack builder:** pick the evidence files and the report; the system fills everything it knows exactly: file names, sizes, SHA-256 values, hash algorithm, dates received, sources, the device and system used, the chain of custody from the audit log, dataset versions.
* **Part A and Part B forms:** the system known fields are locked and show their source; fields only a person can provide (device description in their words, the responsible person, the expert's details) are inputs with hints.
* **Hash recheck:** at download time every original is rehashed against the stored value; a mismatch blocks the pack and raises an alert to the supervisor.
* **Outputs:** DOCX and PDF of the certificate, the call analysis report, the courtroom storyboard, an annexure of hashes, and an annexure of every cited row as received (with page and row numbers).
* **Wording templates** are controlled by the unit administrator in Settings > Unit > Report templates, versioned.
* **Copy:** one line at the top: "This prepares a draft. Signing and admissibility are decided outside this system." No other disclaimers.
* **Reports:** a report builder with sections (Case particulars, Legal authority, Evidence received, Method, Findings, Movement, Storyboard, Limitations, Annexures). Only verified findings enter. Each section can be reordered and edited. Review flow: draft, sent for review, changes requested, approved, issued. Issued reports are immutable; corrections create a new version.

### 6.9 Case severity

* **Levels:** S1 Critical, S2 High, S3 Medium, S4 Low. Chips: S1 black with an orange dot, S2 ink outline, S3 grey outline, S4 light grey.
* **Suggested severity** is computed by a rule table, shown with its reasons: amount involved, number of victims, vulnerable victims (minors, senior citizens), threat to life, sextortion, ongoing activity in the last 72 hours, linked cases count, interstate spread.
* **Set by the IO,** changed with a reason, approved by SV for a change to S1; every change is audited.
* **Effects:** default sort on Cases and Home, requisition due date targets per level (configurable), supervision views group by severity, S1 cases notify the SV on new co-movement alerts.

### 6.10 Location data explainer

A "How location works" drawer reachable from every map and every location result, and a full page in Help. Plain content, written for officers:

* **Where it comes from:** CDR rows carry the cell ID serving the phone at the start of a call or SMS (some operators also give the last cell ID). IPDR sessions from some operators carry the cell ID at session start. The tower list from the operator maps each cell ID to the site latitude, longitude, azimuth and beamwidth.
* **What we show:** the sector of that tower, drawn as a wedge or a circle of approximate radius. This is a tower area, not the phone's exact position. Urban sectors cover hundreds of metres; rural sectors can cover several kilometres.
* **When we know it:** only at the moments the phone made or received a call, SMS or data session. Between events the location is unknown; the map draws a dotted line and labels the gap with its duration.
* **For how long:** the period is fixed by the requisition and its legal authority (shown on the map as the range). Operators retain CDR and IPDR for the period set in their licence conditions (two years under the DoT licence amendment of December 2021; the administrator can update this text in Settings).
* **Accuracy notes:** cell IDs can be reused across circles; roaming changes the operator; tower lists can be outdated; times come from the operator switch clock in IST.
* **Coverage panel:** per subject, a bar showing days with location events, the longest gaps, and the share of events that have a cell ID.

### 6.11 Role based access

Roles: IO (investigating officer), AN (analyst), SV (supervisor), AD (administrator), RV (reviewer, for example prosecutor, read only on issued material), AU (auditor, read only on audit and health).

* **Permission matrix** in `backend/app/auth/permissions.py` as one table, mirrored into the frontend from an endpoint. Every route and every API checks both role and case membership.
* **PostgreSQL row level security** on cases, records metadata, findings, boards and audit, keyed on the session's officer ID and case memberships.
* **UI:** items the officer cannot use are hidden, not disabled, except where knowing the item exists matters (a restricted case shows as a count with "Request access").
* **Break glass:** SV can grant temporary case access for 24 hours with a reason; it expires automatically and is audited.
* **Tests:** a matrix test that calls every endpoint as every role and compares the result to the table; Playwright runs a smoke path for each role.

### 6.12 Mutual TLS (two way TLS)

* A unit certificate authority created offline with `step-ca` (scripts in `ops/pki/`). It issues server certificates and one client certificate per registered station computer (and optionally per officer smart card).
* Caddy (or Nginx) terminates TLS 1.3 only, requires and verifies a client certificate on every request (`client_auth require_and_verify`), and forwards the certificate fingerprint and subject to FastAPI in headers that the backend trusts only from the proxy's address.
* FastAPI records the device identity with every session and audit event; sign in fails without a valid device certificate, and the sign in page shows which computer was recognised.
* Internal service traffic (API to PostgreSQL, API to MinIO, API to Ollama) also uses TLS with certificates from the same CA; PostgreSQL requires `hostssl` with `clientcert=verify-full`.
* Certificate revocation list served by the CA and checked by the proxy; Settings > Unit > Devices lists, issues and revokes device certificates.
* Dev mode: `make certs` creates a throwaway CA and certificates for localhost so the full chain is exercised in tests.
* **Tests:** a request without a client certificate is refused at the proxy; a revoked certificate is refused; a valid one reaches the API; the device ID appears in the audit event.

### 6.13 Local LLM and tool registry

Follow Tushar's architecture exactly:

```
Investigator -> React -> FastAPI -> Qwen3 8B (Ollama) -> Tool Registry
            -> Python analytics (Polars, DuckDB) -> PostgreSQL / Parquet
            -> verified results -> Qwen3 explains -> validator -> answer
```

* **Ollama** on the unit server, model `qwen3:8b`, temperature 0.2, context 16k, keep alive 30 minutes; health checked in System health.
* **Tool registry** (`backend/app/ai/tools/`): each tool is a Python function with a Pydantic input and output schema, a description, a permission tag and a row budget. Registered tools include all analyses in section 5.2 plus `resolve_cgnat`, `co_travel`, `silent_handover`, `dark_calls`, `lead_hunter`, `records_for`, `subject_summary`, `case_documents_search`.
* **Permission control:** before execution the registry checks the officer's role and case membership; tools are read only; no tool writes evidence.
* **Context and memory:** per case conversation threads in PostgreSQL; a case context block (case facts, subjects, legal scope, dataset version) is built for each question; long threads are summarised by the model and the summary is stored with a pointer to the turns it covers.
* **Case documents:** FIR copy, complaint, requisition replies and notes are chunked, embedded locally and stored in pgvector; `case_documents_search` returns passages with document and page references.
* **Fallback:** when Ollama is down, a rule based router maps common questions to tools and renders a template answer; the UI shows "AI service in fallback mode" in the bell and in Ask.
* **Evaluation set:** `backend/tests/ai_eval/` with 60 questions (English, Hindi and Hinglish) and expected tool choices and answer facts. System health shows the last run; release rule: at least 95 percent correct tool choice and 100 percent correct refusals.
* **No fine tuning tonight.** Leave a `docs/qlora-plan.md` describing a later QLoRA run on synthetic data only.

### 6.14 Security and privacy hardening

* Argon2id password hashes, TOTP second factor, optional FIDO2 key.
* Session cookies `Secure`, `HttpOnly`, `SameSite=Strict`; idle lock after 15 minutes (Ctrl L locks immediately).
* CSP with no inline scripts, no external origins.
* Hash chained audit log: `h_n = SHA-256(h_(n-1) || event_n)`; nightly verification job; a break shows in Settings > Audit verification.
* Rate limits on sign in and on Ask.
* Bystander numbers pseudonymised at case closure.
* Secrets only from environment files outside the repo; a test fails on any committed secret pattern.

---

## 7. Repository conventions

* `frontend/src/design/tokens.css` holds section 2.1. No hard coded colours elsewhere; a lint rule bans hex literals outside this file.
* `frontend/src/design/components/` holds the primitives from section 2.4, each with a story or a catalogue entry.
* `frontend/src/shell/` holds Rail, SectionPanel, CommandPalette, Bell.
* `frontend/src/copy/en.json` and `hi.json` hold all UI strings. No strings in components. This lets the copy lint check every string.
* `backend/app/analytics/` holds pure Polars and DuckDB functions with unit tests next to them.
* `backend/app/ai/` holds the registry, prompts, validator and fallback router.
* `docs/` holds `display-principles.md`, `location-data.md`, `security.md`, `section63.md`, `qlora-plan.md`.
* `PROGRESS.md` at the root: a running log, newest first, one line per commit with time, hash and summary.
* `BUGS.md` at the root: open bugs with steps to reproduce, and fixed bugs with the commit that fixed them.

---

## 8. Build order (the backlog)

Work top to bottom. Each line is one or more small commits. Tick items in `PROGRESS.md`.

**Phase 1: foundation (theme and shell)**
1. Add tokens, fonts and the hex literal lint rule.
2. Build Button, Input, Select, Tabs, Chip, Card, StatTile, Table, Drawer, Dialog, Toast, Empty state, CitationChip. Catalogue page shows them all.
3. Build the Rail, Section panel, Command palette and Bell. Remove the old top bar and the old sidebars.
4. Page header component (eyebrow, title with orange full stop, one line subtitle).
5. Route the new navigation map from section 3; keep old URLs working with redirects.

**Phase 2: screen fixes** (section 4, A1 to M1, one screen per commit or two)

**Phase 3: data and pipeline**
6. Synthetic data additions (6.0).
7. Preprocessing pipeline UI and stages (6.6).
8. Export dialog and formats (6.5).

**Phase 4: analysis features**
9. Analyse page with the tool picker (5.2).
10. CGNAT resolver (6.1).
11. Co-travel matcher, alerts, replay (6.2).
12. Silent handover, dark calls, Lead Hunter (6.3a to 6.3c).
13. Location explainer and coverage panel (6.10).

**Phase 5: AI**
14. Tool registry rewrite with permissions (6.13).
15. Answer structure, why this data, validator (6.7).
16. Case documents with local embeddings.
17. Evaluation set and System health panel.

**Phase 6: board and outcome**
18. Evidence board redesign (6.4).
19. Findings and reports merge, storyboard (6.3d).
20. Section 63 generator (6.8).
21. Case severity (6.9).

**Phase 7: security**
22. RBAC matrix, RLS, break glass (6.11).
23. Mutual TLS with the dev CA and proxy config (6.12).
24. Hardening list (6.14).

**Phase 8: polish**
25. Hindi pass over every screen.
26. 1366 by 768 pass over every screen.
27. Keyboard pass: every action reachable, visible focus, shortcuts listed in Help.
28. Performance pass: Records with 200,000 rows scrolls smoothly; Analyse results under 2 seconds on the training case.

---

## 9. The night loop

Repeat this loop until morning. Never idle.

```
LOOP:
  1. Pick the next unticked item from section 8, or the top item in BUGS.md.
  2. Write down in PROGRESS.md what you are about to do (one line).
  3. Make the smallest change that moves it forward (aim for under 300 lines).
  4. Run the fast checks (9.1). Fix until green.
  5. Run the tests touched by the change plus the smoke e2e (9.2). Fix until green.
  6. Commit with a conventional message. Append the hash to PROGRESS.md.
  7. Every 5 commits: run the full suite (9.3) and the visual audit (9.5).
  8. Every 10 commits: run a bug hunt round (9.6) and file every problem in BUGS.md.
  9. Go to 1.
```

Time box: a single item gets at most 45 minutes. Past that, commit what works behind a feature flag, write the blocker in BUGS.md, and move on.

### 9.1 Fast checks (every commit)

```
pnpm -C frontend lint && pnpm -C frontend typecheck
ruff check backend && mypy backend/app
python scripts/copy_lint.py
```

### 9.2 Targeted tests (every commit)

```
pnpm -C frontend test -- --changed
pytest backend -q -k "<area>"
pnpm -C e2e playwright test smoke.spec.ts
```

### 9.3 Full suite (every 5 commits)

```
pnpm -C frontend test
pytest backend -q
pnpm -C e2e playwright test
pytest backend/tests/ai_eval -q        # skipped with a note when Ollama is not running
python scripts/no_egress_check.py       # asserts no outbound network calls from the backend
```

### 9.4 Copy lint (`scripts/copy_lint.py`)

Fails the build on:
* U+2013 or U+2014 in any file under `frontend/src`, `backend/app`, `docs`, or in the last commit message;
* UI strings in `copy/*.json` starting with "If " or containing the pattern `if .* then`;
* banned words in UI strings and prompt templates: culprit, guilty, criminal, accused (outside the status label "Charge sheet filed"), prime suspect, mastermind;
* page subtitles longer than 90 characters;
* any hex colour outside `tokens.css`.

### 9.5 Visual audit (every 5 commits)

* Playwright visits every route at 1440 by 900 and 1366 by 768, in English and Hindi, and saves screenshots to `artifacts/screens/<date>/`.
* Compare against the previous run with a pixel diff; review every diff above 2 percent and note it in PROGRESS.md as intended or as a bug.
* axe-core on every route; zero serious or critical violations.
* Check against the StoreEnv rules by eye: grey background, white rounded blocks, black pill active nav, orange full stop titles, no maroon left anywhere (grep for the old maroon hex values and remove them).

### 9.6 Bug hunt round (every 10 commits)

Walk through these journeys as each role and log anything broken, slow, confusing or ugly:

1. IO signs in, creates a case, adds legal authority, uploads the five synthetic files, fixes a mapping, resolves quality issues.
2. IO asks five questions in Ask (one in Hindi, one in Hinglish), pins two answers to the board, saves one as a finding.
3. AN runs every Analyse tool, exports Records to every format, replays the A and D convoy.
4. IO pastes the three bank lines into the CGNAT resolver.
5. SV verifies findings, approves a report, raises a case to S1.
6. IO generates the Section 63 pack and the storyboard; tamper with one original in the object store in the test environment and confirm the pack is blocked.
7. RV opens the issued report and cannot export raw rows.
8. AD issues and revokes a device certificate; the revoked device cannot connect.
9. Ollama is stopped; Ask falls back and says so.
10. Network drops; the offline bar appears; a note typed offline syncs on reconnect.

Also try: empty case, a 200,000 row file, a file with all invalid dates, a password protected ZIP, a duplicate upload, two officers editing the board at once, a browser zoom of 125 percent.

### 9.7 Commit message format

```
feat(analyse): add CGNAT resolver parse preview

Parses IP, port, date and zone from a pasted reply line and shows
each as an editable chip. Unknown zones ask the officer to choose.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

### 9.8 When something blocks you

* A missing dependency without internet: vendor it from the local cache or write a small replacement; note it in PROGRESS.md.
* An unclear requirement: choose the option that is simpler for a 45 year old officer on a station desktop, write the decision in `docs/decisions.md`, and continue.
* A flaky test: fix the cause (waits on network idle, deterministic seeds), never add retries to hide it.
* Never delete evidence files, migrations or audit data to make a test pass.

---

## 10. Definition of done for tonight

* Every screen in section 4 matches the StoreEnv language: grey background, white rounded rail, section panel and content blocks, black pill active states, orange accent, orange full stop titles, black pill primary buttons, grey rounded inputs.
* The case navigation has eight items in three groups. No page subtitle is longer than one line.
* CGNAT resolver, co-travel with replay, silent handover, dark calls, Lead Hunter, storyboard, export, preprocessing pipeline, location explainer, structured answers with "why this data", the new board, the Section 63 pack, severity, RBAC, mutual TLS and the local LLM registry all work on the training case and have tests.
* Full suite green, axe clean, copy lint clean, zero U+2013 and U+2014 in the repo.
* `PROGRESS.md` shows the night's commits; `BUGS.md` lists what is still open with steps to reproduce.
* A short `MORNING.md` summary at the root: what shipped, what is behind flags, the top five open bugs, and screenshots of Home, a case Overview, Analyse with the CGNAT result, the convoy replay, the board and the Section 63 pack.

Start with Phase 1, item 1. Go.
