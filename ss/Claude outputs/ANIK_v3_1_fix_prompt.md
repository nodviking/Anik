# TRINETRA v3.1: hierarchy, folders, widgets, real map

You are continuing work on TRINETRA on `main`. The v3 build (StoreEnv layout, icon rail, section panel, Analyse tools, Ask structure, board, Section 63 pack) is in place and green. The product owner reviewed it and the result is a list of problems. This prompt fixes them. Every rule from `TRINETRA_overnight_build_prompt.md` still applies: synthetic data only, no em or en dashes, no "if X then Y" copy, no AI slop, small commits, main always green, the same night loop (section 9 of that file). Read `PROGRESS.md`, `BUGS.md` and `docs/decisions.md` first.

The single biggest complaint: **every element on every page looks equally important.** Section 1 fixes that globally. Do it first, because every later item depends on it.

---

## 1. Visual hierarchy (global, do first)

### 1.1 The problem, as seen in the screenshots

* Ask answer: the headline answer, five key findings, fifteen citation chips and the evidence table all use the same size, weight and colour. The eye has nowhere to land.
* Mono is used for almost everything (times, numbers, chips, labels, captions), so whole pages look like a terminal.
* Handset and SIM changes: card title, metadata lines, IMEIs, chips and the bar labels all compete.
* Black is everywhere: black rail item, black section item, black Analyse sub nav item, black primary buttons, black stat tiles. Three black pills on one screen fight each other and the UI reads as a mix of dark and light.

### 1.2 Rules

Write these into `docs/display-principles.md` (replace the old section 5 there) and enforce them.

1. **Three levels per page, never more.**
   * **Level 1, the answer:** one element per page. Largest type after the page title (28/34, weight 650) or a big number (56/60, weight 700). Gets the most whitespace around it.
   * **Level 2, the support:** cards, findings, charts. Card titles 17/24 weight 600, body 15/22 `--ink-2`.
   * **Level 3, the detail:** evidence tables, method, row lists, citations. Collapsed by default or placed lower, 13/18 in `--ink-3`.
2. **Mono only for identifiers inside tables and chips:** phone numbers, IMEI, IMSI, IP, cell ID, row refs. Never for dates in prose, labels, captions, legends or counts. Dates in prose use the regular font: "12 Oct 2026, 21:14".
3. **Citations are quiet.** In prose and lists, show one chip per statement with the count ("90 rows"), styled `--surface-2` with `--ink-3` text. The full list opens in the row drawer. Never three chips plus "+87 rows" on every line.
4. **One accent area per screen.** The accent colour marks the single most important thing: the active nav item's icon, the primary action, or the key figure. Not all three at full strength.
5. **Black is reserved for navigation selection only** (section 2).
6. **Rank, do not list.** Results are ordered by importance and the first one is visually larger. Example: in Key findings the top finding is a Level 1 sentence, the next four are a compact ranked list.
7. **Spacing carries structure.** 48 px between Level 1 and Level 2 blocks, 24 px between cards, 12 px inside groups. Use space before adding a border or a heading.
8. **Each page passes the squint test.** A Playwright step saves a 25 percent scale blurred screenshot of every route to `artifacts/squint/`; review them and confirm exactly one area stands out.

### 1.3 Ask answer, redesigned (apply the rules)

```
 • Answer 1 · 27 Nov 2026, 10:39 · Unverified                    [Verify] [⋯]

 B contacted +91 98293 01930 most often.                     <- Level 1, 28 px
 ┌──────────────┬──────────────┬──────────────┐
 │ 90           │ 2 h 39 min   │ 51 at night  │              <- one row of figures
 │ records      │ talk time    │ 22:00 to 06:00│
 └──────────────┴──────────────┴──────────────┘

 Next most frequent                                          <- Level 2
 2  +91 93786 72190   25 records   ▇▇▇▇▇▇▇▁▁▁
 3  +91 96981 13685   25 records   ▇▇▇▇▇▇▇▁▁▁
 4  +91 90015 52855   24 records   ▇▇▇▇▇▇▁▁▁▁
 5  +91 81122 90229   20 records   ▇▇▇▇▇▁▁▁▁▁                   (row click opens its rows)

 ▸ Evidence · 90 rows       ▸ Why this data       ▸ Method & limits    <- Level 3, collapsed

 [Pin to board]  [Save as finding draft]  [Ask a follow up]
```

* The question is shown once, as the page title area ("Ask." eyebrow with the thread name and the question as a 22 px line). Remove the second repetition of the question.
* "Why this data" stays mandatory but collapsed with a one line preview ("CDR of B, 1 Sep to 31 Oct 2026, all hours, service numbers excluded").
* Follow up input sticks to the bottom of the page.

### 1.4 Other pages to re-level in the same pass

Today (Home), case Overview, Evidence, Records, every Analyse tool page, Findings and reports, Section 63 pack, Map, Board side panel. For each, write in the commit message which element is Level 1.

---

## 2. Less dark, more light

The UI reads as a mix of dark and light. StoreEnv uses black only for the selected navigation item, and its primary action is an accent coloured pill. Match that.

| Element | Now | Change to |
|---|---|---|
| Rail selected icon | Black square, accent icon | `--surface-2` rounded square, accent icon, ink outline 1 px |
| Section panel selected item | Black pill | Keep black pill (the only black navigation element) |
| Analyse third column selected item | Black pill | Removed (section 4 replaces the column) |
| Primary button | Black pill | **Accent pill** with white label (`New case`, `Ask`, `Resolve`, `Verify`) |
| Secondary button | White pill | Unchanged |
| Stat tile highlight | Black tile | White tile; the key number in `--ink` at 56 px; optional accent dot |
| Severity chip | Black or ink outline | S1 accent fill, S2 accent outline, S3 ink outline, S4 grey outline |
| Segmented control active | Black pill | Keep black but small (32 px), as in StoreEnv Grid/List |
| Tooltips | Black | Keep black (small, temporary) |
| Toasts | Black | Keep black |

Contrast: white label on the accent must pass 4.5:1 at 15 px semibold. The accent picker (section 3) checks this and darkens the button shade automatically.

---

## 3. Temporary accent colour switcher

Add a way to try any accent colour across the whole product without code changes.

* **Where:** Settings > Account > Preferences > "Accent colour (testing)", plus a floating dev swatch button on the bottom left of the content area that opens the same control. Both are visible only with `VITE_ACCENT_LAB=1` or for the AD role on the training server. Shortcut: Ctrl Shift A.
* **Control:** eight preset swatches (StoreEnv orange `#F2622E`, `#2F6FEB` blue, `#0F9D76` green, `#7C4DFF` violet, `#E0245E` rose, `#C2410C` rust, `#0891B2` teal, `#1F3A68` navy) and a custom picker with hex input. A live preview strip shows a primary button, a selected nav icon, a chip, a chart bar, a board string and a page title full stop.
* **Derivation:** from one input colour, compute in OKLCH: `--accent` (as chosen), `--accent-ink` (darkened until it passes 4.5:1 on white), `--accent-btn` (darkened until a white label passes 4.5:1), `--accent-soft` (lightness 0.95, chroma 0.03), `--accent-line` (for board strings and chart marks). Put this in `src/design/accent.ts` with unit tests for all eight presets.
* **Scope:** every use of the accent in the app reads these variables. Charts, the map, the board and the PDF exports too. A lint step fails on any literal accent hex outside `tokens.css` and `accent.ts`.
* **Persistence:** stored per browser in localStorage (wrapped in try/catch), plus a URL parameter `?accent=2F6FEB` so screenshots can be taken in many colours. "Reset to default" button.
* **Screenshot sweep:** add a Playwright script `pnpm shots:accents` that captures Home, Cases, Overview, Ask, Analyse, Map and Board in all eight presets into `artifacts/accents/<preset>/`.

---

## 4. Analyse becomes a customisable widget board

The Analyse page currently has a third navigation column (Lead Hunter, Contact frequency, Common numbers and twelve more). Three navigation columns look bad and waste width. Replace it with a widget grid modelled on the reference "Overview" customise screen (drag handles, size pills, close X, Customise mode with Done and Reset).

### 4.1 Normal mode

* Page title "Analyse." with a one line subtitle and two buttons on the right: `Customise` (secondary) and a period selector.
* A responsive grid of widgets (12 column grid, row height 88 px). Each widget is a live mini result, not a menu item:

| Widget | Mini result shown |
|---|---|
| Lead Hunter | Top 3 leads with score bars |
| Contact frequency | Top 5 contacts per selected subject as bars |
| Common numbers | Count of shared numbers and the top one |
| Calls between subjects | Small matrix of subject pairs with counts |
| Activity timeline | Sparkline of events per day |
| Night activity | 24 hour radial or bar for all subjects |
| Handset and SIM changes | "2 changes" with subject letters and dates |
| Co-location | Count of meetings and the latest one |
| Co-travel and convoy | Latest alert: "A and D, 7 towers, 14 Oct" |
| Silent handover | Count and the strongest pattern |
| Dark calls | Count of possible internet calls |
| IPDR sessions | Sessions and distinct public IPs |
| CGNAT resolver | A paste box directly inside the widget |
| Contact network | The new link view thumbnail (section 9) |
| Patterns to check | Count with top pattern |

* Each widget: eyebrow with a dot and the tool name, one Level 1 figure or sentence, one small visual, "New" tag where it applies. The whole card is clickable.
* Click opens the full tool page at `/cases/:id/analyse/:tool`.

### 4.2 Customise mode

Matches the reference closely:

* `Customise` switches the page into edit mode. A dashed outline banner at the top: "Customise your Analyse board. Drag a card to move it, or focus its handle and use the arrow keys. Change a card's size, or hide it." Right side: `Reset`. Top right: accent `Done` pill.
* Each widget gets a dashed outline and three controls at its top right: a drag handle (⋮⋮), a size pill that cycles Small, Medium, Wide, Tall, and an X to hide it.
* Hidden widgets appear as dashed "+ Tool name" pills in the banner; clicking one adds it back.
* Keyboard: Tab to a handle, arrow keys move, Shift plus arrows resize, Delete hides, Escape cancels.
* Layout saved per officer per case on the server (`analyse_layouts` table), with a unit default from the playbook of the case type.
* Library: `@dnd-kit/core` or `react-grid-layout`. No layout jumps on load: skeletons in each widget's final size.

### 4.3 Tool pages and the back button

* Every tool page has a back control at the top left of the content area, above the eyebrow: `← All tools`. It returns to the Analyse board and restores its scroll position. Backspace and Alt Left do the same.
* The tool page uses the full content width. No third column.
* A compact tool switcher sits next to the title as a dropdown ("Handset and SIM changes ▾") for officers who want to jump directly.
* Breadcrumb in the eyebrow: `• Analyse / Handset and SIM changes`.

---

## 5. Hide panel works on everything

The rail button "Hide panel" hides the section panel but the Analyse sub navigation stays put. Fix:

* "Hide panel" collapses the section panel and any secondary navigation on the page (Settings sub nav, Ask thread list, Board item tray), and the content expands to fill the width with a 220 ms transition.
* With the panel hidden, hovering the rail shows a floating section panel for quick jumps; it closes when the pointer leaves.
* Shortcut `[` toggles it. State persists per officer.
* Test: at 1366 by 768, hiding the panel on every route increases the content width by the panel width.

---

## 6. Cases as folders

Model the Cases page on the StoreEnv Projects screen (Library panel plus folder grid).

```
 • Workspace
 Cases.                                                      [ + New case ]  (accent)
 Each case is a folder. Open one to see its evidence and work.

 ┌ Library ───────── + ┐   Folders                                  [Grid | List]
 │ ⌕ Search cases      │
 │ [All] Mine  Shared  │   ┌──CR-2026-0142──┐  ┌──CR-2026-0131──┐  ┌ ─ ─ ─ ─ ─ ┐
 │                     │   │▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔│  │▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔│
 │ ▣ All cases      8  │   │  ▭ ▭ ▭ papers  │  │  ▭ ▭ papers    │  │     +      │
 │ □ Online fraud   3  │   │ RS      S2 High│  │ KS     S1 Crit │    New case
 │ □ Sextortion     1  │   └────────────────┘  └────────────────┘  └ ─ ─ ─ ─ ─ ┘
 │ □ SIM swap       1  │   Online investment     Extortion calls,
 │ □ Under review   1  │   fraud, Jaipur         Kota
 │ □ Closed         2  │   5 files · 2 h ago     3 files · 42 days
 └─────────────────────┘
```

* **Folder card:** a real folder shape in CSS or SVG (back panel with a tab, front panel with a radius of 20, a 2 to 3 degree tilt on hover). The tab carries the case number in mono. Paper sheets peek out of the folder, one per evidence file up to three, labelled with the file type (CDR, IPDR, Tower). Front panel bottom: IO initials on the left, severity chip on the right. Under the folder: case title (17 px, 600) and meta (files, last activity).
* **Folder states:** draft cases show an empty folder; closed cases are greyed with a small lock; cases with an alert show an accent dot on the tab.
* **Library panel:** search, All / Mine / Shared segmented control, then folders by crime head and by status with counts. Clicking one filters the grid. "+" creates a custom collection (a named group of cases, for example "Kota gang").
* **Grid / List toggle:** List is the existing table, restyled.
* **New case** dashed card at the end of the grid opens the wizard.
* **Drag a file onto a folder** to start the evidence upload into that case.

---

## 7. A real Home page

The rail Home icon opens `/home`, a customisable widget board using the same widget system as Analyse (section 4.2, layout saved per officer).

* Title: "Good morning, Rajveer." with the date as the eyebrow.
* Default widgets:
  * **Needs you** (Level 1): the top three items with one action each, and a count of the rest.
  * **My cases:** a horizontal strip of the officer's folders (section 6), most recent first.
  * **Replies due:** requisitions due this week, overdue first.
  * **Alerts:** co-movement, silent handover and linked case alerts across the officer's cases.
  * **Continue:** the last four things opened (an answer, a board, a report).
  * **Unit pulse** (SV): cases by stage and severity.
* Empty states are one sentence and one button.

---

## 8. A real map

The map today is drawn on a generated background. Replace it with real geography, still offline.

* **Base map:** MapLibre GL with a Protomaps basemap. At setup time (one time, with internet, documented in `ops/maps/README.md`), extract Rajasthan from the Protomaps daily build with `pmtiles extract --bbox=69.4,23.0,78.3,30.2` into `ops/maps/rajasthan.pmtiles` and serve it from the unit server. Fonts and sprites for the style are also stored locally. The running server never fetches tiles from the internet.
* **Style:** Protomaps "light" flavour tinted to the theme: background `#EFEFED`, water a pale grey blue, roads white with grey casing, labels `--ink-2`. Accent colour only for the officer's data.
* **Dev fallback:** with no PMTiles file present, the app shows a clear banner "Map tiles not installed. Run `make maps`." It never falls back to random shapes.
* **Real places for synthetic towers:** move every synthetic cell site to a real Jaipur locality centre so the map makes sense. Use these approximate coordinates (lat, long) and keep them in `seed/towers.ts`, marked synthetic:

| Area | Lat | Long |
|---|---|---|
| Raja Park | 26.8950 | 75.8270 |
| C-Scheme | 26.9110 | 75.8000 |
| MI Road | 26.9160 | 75.8110 |
| Bani Park | 26.9290 | 75.7940 |
| Malviya Nagar | 26.8540 | 75.8070 |
| Mansarovar | 26.8530 | 75.7620 |
| Vaishali Nagar | 26.9110 | 75.7270 |
| Jagatpura | 26.8270 | 75.8580 |
| Durgapura | 26.8490 | 75.7900 |
| Sanganer | 26.8190 | 75.7920 |
| Pratap Nagar | 26.8020 | 75.8230 |
| Jhotwara | 26.9480 | 75.7400 |

  Verify each point lands inside the named locality on the rendered base map; adjust by eye where needed and note it in `docs/decisions.md`.
* **Sectors:** each tower drawn as a wedge from its azimuth and beamwidth with an approximate radius (urban 600 m by default). Selected tower: accent fill at 18 percent, accent outline.
* **Paths:** event points joined in time order; gaps longer than 60 minutes drawn dotted with the duration label. Replay (convoy) runs on this real map.
* **Controls:** zoom, fit to data, layer toggles (Towers, Paths, Co-locations, Alerts), a time range brush under the map, "How location works" link.
* **Tests:** a Playwright check that the map canvas contains road and label layers (query rendered features) and that the Raja Park sector centroid is within 500 m of its listed point.

---

## 9. Contact network, redrawn

The force graph is unreadable: 70 plus nodes, overlapping labels, grey spaghetti. Replace the default view with views that answer the actual questions. Keep the force graph only as a third tab named "Full graph".

### 9.1 Default view: "Who links the subjects" (layered link view)

```
     A            B            C            D            E           <- subjects in one row (Level 1)
     │╲          ╱│╲          ╱│            │            │
     │ ╲________╱ │ ╲________╱ │            │            │
  ┌───────────────────────────────────────────────────────────────┐
  │ +91 98293 01930   A B C      264 records   ▇▇▇▇▇▇▇▇▇▇          │ <- shared numbers
  │ +91 90015 52855   A B        48 records    ▇▇▇                 │    sorted by how many
  │ +91 81122 90229   B C        40 records    ▇▇▇                 │    subjects share them
  │ ...                                                             │
  └───────────────────────────────────────────────────────────────┘
     +31 other         +24 other    +19 other   +12 other  +9 other  <- non shared contacts
     contacts          contacts     contacts    contacts   contacts     collapsed per subject
```

* Top row: subjects as large letter circles in a fixed order.
* Below: only the numbers shared by two or more subjects, one row each, sorted by number of subjects then by records. Curved links from each subject to the rows it touches; link width by records; direct subject to subject contact drawn as an arc above the row with its count.
* Non shared contacts are collapsed into one "+31 other contacts" pill per subject; clicking opens that subject's contact list.
* Hover a subject: its links and rows highlight, everything else fades to 20 percent. Hover a row: its subjects highlight.
* Labels never overlap because numbers live in rows, not in free space.
* Filters at the top: minimum records, night only, period, include service numbers.

### 9.2 Second tab: "Matrix"

Subjects as columns, shared numbers as rows, cells shaded by records with the count printed. Sortable. Best for printing in a report.

### 9.3 On the board

"Open on board" places the same structure as cards: subject cards in a top row, shared number tags in a column under them, strings only between those, and one "+31 other contacts" card per subject that expands on click. Never drop 70 cards onto the board at once. A tidy layout button re-applies this layered arrangement.

---

## 10. Evidence board: images and a better experience

### 10.1 Images on the board

No generated or stock images. Images come from the case or from the system's own renders:

* **Uploaded evidence images:** officers can upload images as evidence (bank reply screenshots, ATM CCTV stills, handset photos, document scans, social media captures). They go through the normal evidence pipeline (hash, provenance, write once store) and appear on the board as polaroid cards with the image, a caption, and the evidence ID.
* **Subject photo slot:** subject cards show a photo only when one is attached as evidence; otherwise the large letter. A "Add photo from evidence" action links an existing evidence image.
* **System rendered thumbnails:** place cards show a real map tile of the sector (rendered from the local PMTiles), document cards show the first page of the PDF or the first rows of a CSV as an image, device cards show a simple line drawing of the handset type from the IMEI TAC (feature phone or smartphone, drawn as our own SVG, no brand imagery).
* **Synthetic training images:** generate a small set for CR-2026-0142 with code, not with AI image models: two rendered bank reply letters (HTML to PNG with Playwright, plainly marked "SYNTHETIC TRAINING DOCUMENT"), one rendered SMS screenshot mock, and one CCTV style still made from a blurred grey render of a generic ATM booth drawn in SVG with a timestamp overlay. No faces anywhere.
* Images open in a lightbox with zoom, the hash, and the provenance.

### 10.2 Board experience

* **Item tray:** a left tray (part of the section panel area, hidden with Hide panel) with tabs Subjects, Numbers, Places, Findings, Images, Answers. Drag items onto the board; already placed items show a pin mark.
* **Connecting:** drag from a card's pin to another card to create a string; a small popover asks the link type (Call, Co-location, Device, Money, Note) and fills the count from data where it exists.
* **Arranging:** `Tidy` offers three layouts: by subject (rows), by time (left to right lanes), by place (clusters on a background map). Every arrangement is one undo step.
* **Focus mode:** select a card and press F; everything not linked to it fades.
* **Card hierarchy:** subject cards are the largest, findings next, numbers and notes smallest. Strings to verified findings are solid; to unverified items dashed.
* **Readable at fit:** "Fit" never zooms below the level where card text is 12 px; it pans to the selection instead.
* **Comments and presence** stay as built.

---

## 11. Section 63 pack navigation bug

On the Section 63 pack page two section panel items are selected at once.

* Root cause to confirm: active state is computed by `startsWith` on several nav entries, so `/cases/:id/findings/section63` (or the evidence certificate route) matches two items.
* Fix: one route table `src/shell/navMap.ts` that maps every route pattern to exactly one nav item id; the active item is the longest matching pattern. Remove all ad hoc `isActive` logic.
* Regression test: Playwright visits every route and asserts exactly one element with `aria-current="page"` in the section panel and at most one in the rail.
* Then re-test the whole Section 63 flow end to end: pick files and report, fill Part A and Part B, download DOCX and PDF, tamper test blocks the pack. Fix anything broken and log it in `BUGS.md`. Apply section 1 hierarchy: the Level 1 element is the pack status ("Ready to download" or "Blocked: 1 file changed since receipt").

---

## 12. Overall experience pass

After sections 1 to 11, walk every journey from section 9.6 of the overnight prompt again and fix:

* **Every page has a way back:** a back control on detail pages (tool pages, finding detail, answer page, file detail, subject page) at the top left of the content.
* **Loading:** skeletons in final layout, no spinners in the middle of empty white cards.
* **Undo** for every destructive or board action via the toast.
* **Keyboard map** in Help, and `?` opens it anywhere.
* **Sensible defaults:** the period selector defaults to the full legal authority period; subject filters default to all subjects.
* **Fewer clicks:** count the clicks for the ten journeys before and after and record them in `PROGRESS.md`. Target: no journey longer than it was in v3.

---

## 13. Order of work

1. Hierarchy rules, type usage, citation chips (1.1 to 1.2). Squint screenshots baseline.
2. Dark to light changes and accent button tokens (2).
3. Accent switcher with OKLCH derivation and the screenshot sweep (3).
4. Nav map and the Section 63 double selection fix (11). This is a bug, so it goes early.
5. Hide panel behaviour (5).
6. Widget system shared component, then Analyse board, customise mode, tool page back button (4).
7. Home page on the same widget system (7).
8. Cases as folders with the Library panel (6).
9. Ask answer redesign (1.3) and the re-level pass over the listed pages (1.4).
10. Real map with PMTiles, real tower places, sectors, replay on the real map (8).
11. Contact network layered view, matrix, board layout (9).
12. Board images and board experience (10).
13. Overall experience pass (12), then the full bug hunt round.

## 14. Done means

* Squint screenshots show one dominant element per page.
* Black appears only on the selected section panel item, small segmented controls, tooltips and toasts.
* Changing the accent in the switcher recolours every accent use, including charts, map, board and exports, and all text stays at AA contrast.
* Analyse is a widget board with customise mode matching the reference; every tool page has `← All tools`.
* Cases look like folders; Home is a real page.
* The map shows real Jaipur streets and labels offline.
* Contact network default view has zero overlapping labels at 1440 by 900.
* The board shows images from evidence and system renders, with no generated faces.
* Exactly one nav item is active on every route; the Section 63 pack downloads and the tamper test blocks it.
* All checks green. `MORNING.md` updated with before and after screenshots of Ask, Analyse, Cases, Map, Contact network and Board, plus the accent sweep for Home.
