# TRINETRA v3.3: StoreEnv polish, data storytelling, Ask charts, desktop app

Continue on `main`. v3.1 and v3.2 are in. The product owner reviewed the running app and said: the UI is good but still reads as **plain white**, there is **no visual hierarchy** (Analyse worst of all), the **board zoom and panning are broken**, there is still **no real Home**, the **map has no streets**, and the two selling points are not yet obvious. Those two selling points decide every trade off in this pass:

1. **Security** is USP number one.
2. **How we show data** is USP number two.

All earlier rules still apply: synthetic data only (the PS03 case CR-2026-0214), no em or en dashes, no "if X then Y" copy, no AI slop, small commits, main always green, the night loop, `make dev` to run, the PS03 oracle as ground truth.

---

## 1. Look like StoreEnv for real, not "inspired by"

### 1.1 Why it reads plain white now

The content area is one huge white block. In StoreEnv the **content area is the grey page itself**, and white appears only as floating rounded cards on that grey (the Library card, the folder cards, the bell button, the Grid/List pill). White on grey with generous gaps is what gives StoreEnv its depth. TRINETRA has white on white.

### 1.2 Get the real reference

* StoreEnv is Tushar's own product (storeenv.app). Open it in a browser on this machine and capture reference screenshots of at least: Projects (grid and list), a project with environments, Invitations, Organizations, Settings > Profile, the search or jump to palette, an empty state, a dialog, a toast, and the collapsed sidebar. Save them in `docs/reference/storeenv/`. Ask Tushar for read access to the StoreEnv source for exact tokens, and copy values from it rather than guessing.
* Write `docs/reference/storeenv/mapping.md`: one row per StoreEnv pattern and the TRINETRA screen that uses it.

### 1.3 Patterns to copy exactly

| StoreEnv pattern | TRINETRA use |
|---|---|
| Content area transparent on `--bg` grey; white cards float with 16 to 24 px gaps | Every page. Remove the big white content block |
| Sidebar header: logo plus product name, collapse icon on the right | Section panel header shows the TRINETRA eye logo plus "Trinetra" on non case pages |
| Search field in the sidebar with a `⌘K` key hint inside it | Replaces the rail search icon as the primary search entry; the rail icon stays as a shortcut |
| Active item: black pill, white label, accent icon | Unchanged |
| Primary action: **filled accent pill** ("New project") at the top right of the page header, aligned with the title block | "New case", "Ask", "Add files", "Resolve", "Build pack" |
| Secondary: the same accent pill inside the sidebar footer ("+ New project") | "+ New case" in the Home and Cases sidebar footer |
| Count badges: small rounded square with a 1 px border and the number | All counts in nav, library, tabs |
| Bell: white circle floating at the top right with an accent dot | Unchanged, make it a white circle on grey |
| Library card: white card with title, "+", search, All/Owned/Shared segmented pill, list rows with folder icons and count badges | Cases page and Boards page |
| Folder visual: rounded folder with a mono label sheet peeking out, owner initial and role at the bottom, name and meta under the folder | Case folders (already built; align to StoreEnv proportions and typography) |
| Dashed outline "+ New" card at the end of a grid | Cases, Boards, Home case strip |
| Grid/List segmented pill at the right of a section heading | Cases, Boards, Evidence |
| User block in the sidebar footer: avatar circle, name, status line with a lock icon ("Locked") | Officer block: initials, name, "Device verified" with a shield icon |
| Section heading inside content: 34 px bold, tight tracking ("Folders") | Second level headings on every page |
| Settings layout: eyebrow, huge title with accent full stop, grey subtitle, grouped fields, Save pill disabled until a change | Settings, Case settings, Section 63 forms |

### 1.4 Surface and depth rules

* Three surface levels only: `--bg` (page), `--surface` white (cards), `--surface-2` (inputs and inset areas inside cards). No white card directly on a white card; nested content uses `--surface-2`.
* Cards get no shadow at rest. A hovered interactive card gets `0 1px 2px rgba(14,14,14,.04), 0 8px 24px rgba(14,14,14,.06)` and moves up 1 px.
* Large radius on outer cards (24), smaller inside (14 to 16), pills fully round.
* Accent appears at most three times per screen: the primary button, the active nav icon, and one data highlight.

### 1.5 Cases page: remove the section panel

The Cases section panel (All cases, Mine, Under review, Closed, Start > New case) duplicates the Library card and the New case button on the page. On `/cases` the section panel is not rendered; the layout is rail plus content. The content holds the page header with the "New case" accent pill, the Library card on the left and the folder grid on the right, exactly like StoreEnv Projects. Apply the same rule to any page whose section panel only repeats filters already on the page (Boards list, Inbox).

### 1.6 Small fixes seen in the Ask screenshot

* Earlier Ask threads currently appear inside the section nav under Board ("Who are the main contact..."). Move threads out of the nav into a "Recent questions" list on the Ask page itself, below the suggestions.
* The keyboard hint row (`esc clear · enter ask`) is in mono and as loud as the input. Make it 12 px `--ink-3` regular, and show it only while the input has focus.
* The Ask button is grey even with text in the field. Grey while empty, accent pill once there is text.
* Show all five IO questions plus one Hinglish example as chips, in two rows, the first chip slightly larger.

---

## 2. Visual hierarchy on every page (still the top UX problem)

v3.1 added rules, but the squint test shows Analyse with no dominant area and other pages close to it. Fix this with structure, not only type sizes.

### 2.1 Every page gets a hero zone

Directly under the page header, one hero element answers "what matters here right now". It is bigger, has more space around it, and is the only place with an accent data highlight.

| Page | Hero |
|---|---|
| Home | "Needs you" with the single most urgent item as a large card and two smaller ones beside it |
| Case overview | "What the data shows": the three strongest verified or pending findings as large statements with their figure |
| Evidence | Pipeline health: "29 files ready, 1 damaged copy excluded, 1 missing tower" with one action |
| Records | The active filter as a sentence plus the row count in large type |
| Analyse | "Key leads" strip (2.2) |
| Map | The hand over window replay control and the subject list for that window |
| Board | The canvas itself, all chrome reduced to a floating toolbar |
| Findings and reports | Count of findings awaiting verification, with the first one ready to verify |
| Section 63 | Pack status: Ready, or Blocked with the reason |
| Security | Overall status: "All controls passing" with the time of the last chain verification |

### 2.2 Analyse, rebuilt in tiers

1. **Key leads strip (hero):** three wide cards across the top, generated by Lead Hunter and the oracle checked tools, each with one sentence, one big figure and a tiny visual:
   * "9772650381 links all six subjects" with a six dot mini chart (97, 88, 69, 77, 58, 71).
   * "S6's old handset carries a new SIM, 7023849156, from 23 Sep" with a mini handset ribbon.
   * "8107354926 followed S1's route on 24 Sep" with a mini three site route chart.
2. **Start here (tier 1 widgets, large):** Tower dumps, Handset and SIM changes, Activity on 24 Sep, Common numbers. Two per row, 320 px tall, each with a real chart.
3. **More tools (tier 2, compact):** the remaining tools as a tidy grid of small cards with one figure each.
4. **Needs data (tier 3, muted):** CGNAT resolver and Dark calls in a single slim row, "Needs IPDR. None received.", with the requisition action.

Customise mode still works across tiers; tier is a property of the widget and only the officer can move a widget between tiers.

### 2.3 Hierarchy test

Keep the squint screenshots. Add an automated check: on each route, compute the area of elements tagged `data-level="1"`; exactly one level 1 region per route, and its bounding box is at least 1.6 times the area of the largest level 2 card. Fail the build otherwise.

---

## 3. Showing data: USP number two

Write `docs/data-display.md` and build these as shared components in `src/viz/`. Every chart follows the same rules: grey for context, accent for the one thing that matters, direct labels instead of legends, tabular numerals, an annotation line at the reported hand over time (24-09-2026 15:30) wherever time is on an axis, a "Show as table" toggle, and every mark clickable to open its source rows.

| Data question | Visual | Notes |
|---|---|---|
| Who talks to whom most | **Ranked bar list** with the number, an inline bar, IN and OUT split as two tones of grey, night share as a small accent tick | Default for contact frequency and common numbers |
| How subjects connect | **Layered link view** (built) and **Matrix** (built) | Keep; align styling with these rules |
| When a number is active | **Activity calendar**: days as columns, hours as rows, cell shade by records | Per subject; reveals sleep pattern, the 24 Sep spike and S6's Delhi days |
| What happened on one day | **Swimlane timeline**: one lane per subject, calls as ticks, place changes as labelled segments, hand over line at 15:30 | The default for "Activity on 24 Sep" |
| Where people moved | **Route chart** (Marey style): sites in road order on the y axis (Jaipur, Bagru, unknown cell, NH-48 Toll Plaza, Gegal, Ana Sagar, Vaishali Nagar Ajmer), time on the x axis, one line per number | The single best picture for S1 and 8107354926; also used in replay |
| Handset and SIM history | **Handset ribbon**: one lane per IMEI, coloured segments per SIM, change points marked with time | Shows 866179602982907 moving from S6 to 7023849156, and 013048126542806 moving from S3 to 9785517093 |
| Who was at a tower dump site | **Presence dot plot**: sites as rows, time as x, dots for each number, subjects and flagged numbers highlighted, bystanders as faint dots | Tower dumps page hero |
| Data quality | **File bars**: one bar per file split into used, duplicate, overlap, damaged, out of scope | Evidence hero and Data quality page |
| Single key figure | **Big number with context**: the figure, a short label, and a comparison ("3.4 times the median contact") | Never a lonely number |
| Map | Sectors as wedges, path lines in time order, time labels at stops, dotted gaps with durations | With real streets (section 5) |

Typography inside charts: labels 12 px `--ink-2`, values 12 px tabular, titles state the finding ("S1 and 8107354926 reached each site within 15 minutes of each other"), never just "Chart".

---

## 4. Charts inside Ask answers

Ask answers get a visual whenever the data has a shape.

* **Deterministic, not drawn by the model.** Each tool's output schema maps to a chart spec through `src/viz/fromTool.ts` (and the same mapping in Python for exports). The model may choose among the chart kinds allowed for that tool, by name, and may write the title sentence; it never supplies numbers, axes or marks. The validator rejects a chart whose values do not equal the tool output.
* **Placement:** headline, then the figure row, then the **chart**, then the ranked list, then collapsed Evidence, Why this data, Method.
* **Mapping for the IO questions:**

| Question | Chart |
|---|---|
| Main contacts and the common number | Ranked bar list per subject in small multiples, the common number highlighted in accent across all six |
| Where each subject was on 24 Sep, who was at the spot | Route chart for 13:00 to 17:00 with the hand over line, plus a small map |
| Handset or SIM changes | Handset ribbon |
| Numbers outside the list that matter | Ranked lead list with reason chips and a mini route chart for 8107354926 |
| Unreliable records | File bars |
| Hinglish time window question | Presence dot plot for the window |

* **Actions on every chart:** Show as table, Pin to board (pins the chart as a card, live linked to the data), Copy as image, Add to report.
* **Accessibility:** every chart has a text summary for screen readers generated from the same tool output.
* **Tests:** for each of the seven suggested questions the answer contains the expected chart kind and its values match the oracle.

---

## 5. Real streets on the map

`make maps` needs internet once. This machine is online: run it now, commit nothing large to git (keep the `.pmtiles` file in `ops/maps/` and ignored by git, with its SHA-256 recorded in `ops/maps/MANIFEST`). The extract covers the Jaipur to Ajmer corridor and Delhi (bbox 74.4, 26.2, 77.5, 28.9). The desktop app bundles the file (section 7). Board place cards switch from the sector sketch to a real map tile rendered from the same file. Remove the "Map tiles not installed" banner once the file is present and its hash matches.

---

## 6. Home, for real

The owner still sees no Home. Make it unmissable:

* After sign in the app opens on `/home`. The rail Home icon, the logo and `G H` all go there.
* Header: eyebrow with the date, "Good evening, Rajveer." with the accent full stop, subtitle "Cyber Police Station, Ajmer".
* Hero: Needs you (2.1).
* Row 2: **My cases** as StoreEnv folders with the dashed "+ New case" card.
* Row 3: **Alerts** (co movement, handset changes, linked numbers) and **Continue** (last opened answer, board, report).
* Row 4: **Security status** card (section 8) and **AI status** card ("Local model Qwen3 8B, ready, median answer 2.3 s").
* Customise mode like Analyse. No About page.

---

## 7. Desktop app with Tauri

Wrap TRINETRA as an installable desktop app and install it on this Mac.

### 7.1 Architecture

* **Tauri v2** shell with the existing React build as the frontend.
* **Python backend as a sidecar:** freeze the FastAPI backend with PyInstaller (one folder build for start up speed) and register it as a Tauri sidecar. The app starts it on launch, waits for its health endpoint, and stops it on quit. Logs go to the app log directory.
* **Local only by default:** the sidecar binds to `127.0.0.1` on a random free port chosen at launch. The shell generates a random 256 bit session token per launch and passes it to both sides; the backend rejects any request without it. No other process on the machine can drive the API.
* **Unit server mode:** a setting to connect to a unit server instead of the local sidecar, using mutual TLS with the device client certificate stored in the macOS Keychain. The existing mTLS config and tests apply.
* **Ollama:** not bundled. On launch the app checks `127.0.0.1:11434` for `qwen3:8b` and `nomic-embed-text`. Missing or stopped shows a calm setup card with the exact command and a "Check again" button; Ask runs in the labelled rule fallback meanwhile. Warm the model on launch.
* **Data:** case data, Parquet, the database and originals live in the app data directory (`~/Library/Application Support/in.trinetra.app/`). The PS03 dataset is imported on first run through the real pipeline. Originals remain write once: files are set read only and their hashes recorded.
* **Map tiles** bundled as a resource.

### 7.2 Desktop security (feeds USP one)

* Tauri capabilities: deny everything by default; allow only the sidecar, the app data directory, the dialog for file import, and the shell open for the help folder. No remote URLs in the webview, CSP with `default-src 'self'` plus the loopback API origin.
* Devtools disabled in release builds.
* App lock after 15 minutes idle and on screen lock; unlock with the officer password (Argon2id) or Touch ID through the macOS LocalAuthentication API.
* Exports go only through the save dialog, each one audited.
* Network check on launch: the backend's no egress test runs and its result shows on the Security page.

### 7.3 Build and install

* `make app` builds an Apple Silicon (`aarch64-apple-darwin`) `.app` and `.dmg`, signed ad hoc for local use. Document Developer ID signing and notarisation in `docs/desktop.md` for later.
* Install it: copy `TRINETRA.app` into `/Applications`, clear the quarantine attribute for the local build, launch it, and confirm the sidecar, the model check and the first run import succeed.
* App icon: the TRINETRA eye mark drawn as a clean vector on a black rounded square, matching the rail logo. No gradients.

### 7.4 Testing the installed app

`tauri-driver` WebDriver does not support macOS, so test in three layers:

1. **Frontend and backend together:** the full Playwright suite runs against the release frontend build talking to the **frozen sidecar binary** (the exact backend that ships), not the dev server.
2. **Installed app smoke test:** a script launches `/Applications/TRINETRA.app`, waits for the sidecar health endpoint (found through the port file the app writes), runs the API level journey (import, the seven questions through the model, exports, Section 63 pack, audit verification), takes window screenshots with `screencapture -l` of Home, Analyse, Ask with a chart, Map, Board and Security, and quits the app cleanly.
3. **Failure drills:** Ollama stopped (Ask shows fallback and recovers when it returns), sidecar killed (the app restarts it and shows a short notice), Wi-Fi off (everything works, map included), app relaunch (data and layouts persist), tampered original (Section 63 blocks, Security shows the alert).

Record results in `docs/morning/v33/TEST_REPORT.md` with pass or fail per item and timings.

---

## 8. Security, visible (USP one)

Security is strong but invisible. Add a **Security** page (rail bottom, shield icon, between Settings and Help) and the Home card:

* **Status hero:** "All controls passing" or the failing control in danger colour.
* Rows, each with a status dot, the evidence and the time last checked:
  * Device identity: certificate subject, expiry, Keychain storage (or "Local only mode").
  * Session: local token or mTLS, TLS version.
  * Network: no egress test result.
  * AI: local model, no external calls, model hash from Ollama.
  * Evidence integrity: originals rehashed, count verified, last run.
  * Audit chain: length, last verified, the head hash in mono.
  * Access: role, case memberships, any break glass grants active.
  * Data protection: bystander masking on, numbers unmasked by Lead Hunter listed with who and when.
* Actions: Verify now (runs hash and chain checks with a progress bar), Export security report (PDF, audited).
* A small shield chip next to every verified figure links to its integrity proof.

---

## 9. Board: zoom and panning bugs

* **Zoom stops at 93 percent:** the zoom clamp is computed from the fit level. Set absolute limits: minimum 10 percent, maximum 400 percent. "Fit" may be anywhere inside that range. Zoom with Ctrl or Cmd plus wheel, trackpad pinch, `+` and `-`, and `0` for 100 percent.
* **Dragging moves the whole page:** the board route must not scroll the document. The canvas container is `position: fixed` within the content area, `overflow: hidden`, `overscroll-behavior: none`, `touch-action: none`; wheel and gesture listeners are registered with `passive: false` and call `preventDefault`. Pan with space plus drag, middle mouse drag, two finger trackpad scroll, or dragging empty canvas.
* Pinch on macOS trackpads arrives as `wheel` with `ctrlKey`; handle it as zoom around the pointer.
* Tests: Playwright zooms out to 10 percent and in to 400 percent; panning 500 px leaves `document.scrollingElement.scrollTop` at 0; the page header does not move.

---

## 10. Remaining items from v3.2

* Python IPDR, co travel, handover and dark call tools read PS03 data through the shared parser; IPDR tools return the "Needs IPDR" result shape.
* The seven edge case checks from the earlier review (dump intersection exactly three numbers at two or more sites, no LRN prefix, exact cell ID matching, exact first then tolerant call pairing with duration check and the 28-09 10:56 pair kept separate, coverage showing requested versus actual ranges, automatic unmasking of 8107354926 with an audit event) are all tests.

---

## 11. Order of work

1. Board zoom and pan fixes (small, visible, quick win).
2. Remove the Cases section panel; Ask page fixes (1.5, 1.6).
3. Surface model change: grey content, floating white cards (1.4) across all pages. Before and after screenshots.
4. StoreEnv reference capture and pattern mapping, then apply patterns (1.2, 1.3).
5. Hero zones and the Analyse tiers; hierarchy test (2).
6. Viz components and their use on pages (3).
7. Ask charts with validator and tests (4).
8. Run `make maps`; real tiles everywhere (5).
9. Home (6) and Security page (8).
10. Python tools on PS03 and edge case tests (10).
11. Tauri wrap, sidecar, desktop security, build, install (7.1 to 7.3).
12. Installed app testing and failure drills (7.4), full suite, the 67 question evaluation through the installed app, bug hunt rounds until clean.
13. `MORNING.md`: before and after screenshots per page, the test report, eval numbers, answer times, and anything still open.

## 12. Done means

* No page shows white content on white: grey page, floating white cards, StoreEnv patterns mapped and applied.
* Every route has exactly one level 1 hero and passes the hierarchy check; Analyse opens on the Key leads strip.
* Ask answers for the seven suggested questions each show the right chart, matching the oracle.
* The map shows real streets offline.
* Home opens after sign in; Security page shows all controls passing.
* Board zooms from 10 to 400 percent and panning never scrolls the page.
* `TRINETRA.app` is installed in `/Applications`, launches its own backend, uses the local model, works with Wi-Fi off, and passes the installed app smoke test and failure drills.
