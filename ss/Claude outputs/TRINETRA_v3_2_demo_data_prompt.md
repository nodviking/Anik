# TRINETRA v3.2: switch to the official PS03 demo dataset

You are continuing work on TRINETRA on `main`. Until now the product ran on our own invented training case (CR-2026-0142, "Online investment fraud, Jaipur", with an invented IPDR). The organisers have now given the official demo dataset. **That dataset becomes the only demo case.** Every importer, analysis, widget, suggested question, board default and test must work on it, in its real operator formats.

All earlier rules still apply: synthetic data only, no em or en dashes, no "if X then Y" copy, no AI slop, small commits, main always green, the night loop. Run this after (or interleaved with) `TRINETRA_v3_1_fix_prompt.md`; where they touch the same screen, this file decides the data and v3.1 decides the look.

The dataset lives at `PS03_demo_data/` (copy it into the repo at `data/ps03/`, read only, and never edit it). A reference parser and the facts below were produced by an independent script, `tools/ps03_oracle.py` (provided with this prompt). Use it as a test oracle: TRINETRA's results must match it.

---

## 1. What the dataset is

### 1.1 The case

| Field | Value |
|---|---|
| Station | Cyber Police Station, Ajmer |
| FIR | 214/2026, u/s 308(2), 308(5), 61(2) BNS and 66D IT Act |
| Reported | 26-09-2026 |
| Type | Extortion with threats of morphed photos, cash hand over |
| Hand over | 24-09-2026 about 15:30, Rs 6.5 lakh, near Panchsheel Circle, Vaishali Nagar, **Ajmer**, two men on a motorcycle |
| Record period | 01-09-2026 to 10-10-2026, all times IST |

Create it as case `CR-2026-0214` titled "Extortion with morphed photos, Ajmer", severity S2 (suggested reasons: cash loss, threats, ongoing contact, interstate spread later). Remove CR-2026-0142 and its invented files from the seed. Keep two or three small closed cases only as folder examples on the Cases page, clearly marked "Example, no data".

### 1.2 Numbers under investigation

| Label | Number | Operator | Note from the brief |
|---|---|---|---|
| S1 | 9001472836 | Airtel | Jaipur (Malviya Nagar), CDR in two parts |
| S2 | 7340512998 | Jio | the number that called the complainant |
| S3 | 9784031562 | Vodafone Idea | Ajmer |
| S4 | 9667204418 | Airtel | Ajmer |
| S5 | 9799163240 | Vodafone Idea | Kishangarh |
| S6 | 6377912045 | Jio | Jaipur (Jhotwara) |
| V | 9829563104 | Airtel | the complainant, records given with consent |

Subject labels in the UI use these exact codes (S1 to S6, V) instead of the old A, B, C letters. The complainant is never shown as a subject of suspicion: label "Complainant", grey styling, excluded from Lead Hunter and from "Who links the subjects".

### 1.3 Files (29 data files, row counts verified against `MANIFEST.csv`)

| Folder | Files | What |
|---|---|---|
| `02_cdr/airtel` | 4 | S1 part 1 (01 to 20 Sep), S1 part 2 (15 Sep to 10 Oct), S4, V |
| `02_cdr/jio` | 3 | S2, S6 (contains 12 exact duplicate rows), and an **IMEI wise CDR** for handset `86617960298290` |
| `02_cdr/vi` | 5 | S3, S5, 9772650381 (the "one more number"), an **IMEI wise CDR** for handset `013048126542806`, and `... - received copy.csv` (S3's CDR damaged by Excel) |
| `05_tower_dump/*` | 17 | Tower dumps of 24-09-2026: Vaishali Nagar Ajmer 13:00 to 18:00, NH-48 Toll Plaza Kishangarh 11:00 to 14:00, Gegal Ajmer 12:30 to 20:30, across Airtel (7), Jio (5), Vi (5) |
| `04_reference` | 2 | `cell_master.csv` (149 cells with lat, long, azimuth; one used cell missing on purpose), `lrn_operator_codes.csv` |
| `01_case_brief` | 1 | the story and the IO's five questions |

**There is no IPDR and no BSNL data.** See section 6.

---

## 2. Importer: the three real operator formats

Replace the old header fingerprint importer with format parsers that match `_format_notes.md` exactly. Each parser is a pure function with unit tests on the real files.

### 2.1 Detection

| Format | Fingerprint | Header line |
|---|---|---|
| Airtel CDR | line 1 `BHARTI AIRTEL LIMITED`, line 5 `Call Details of Mobile No` | line 7, 26 columns |
| Airtel cell dump | same banner, line 5 `Call Details of CELL ID '<CGI>' from ... to ...` | line 7 |
| Jio by MSISDN | line 1 `Ticket Number :`, a subscriber block | line 18, 22 columns |
| Jio by IMEI or cell | line 1 `Ticket Number :`, no subscriber block | line 10 |
| Vi CDR / IMEI / cell | dashed banner, `Vodafone Idea Call Data Records`, `MSISDN : -`, `IMEI : -` or `CELL ID : -` | after the dash line, 24 columns |
| Vi spreadsheet damaged | as Vi, plus trailing comma padding, CRLF, dash lines cut to 255, `E+` numbers | as Vi |

Detect the **request type** (by number, by IMEI, by cell) from the banner and store it on the file. It drives what the file means: an IMEI wise CDR contains several SIMs; a cell dump contains thousands of unrelated people.

### 2.2 Value normalisation

| Field | Airtel | Jio | Vi | Normalised |
|---|---|---|---|---|
| Numbers | 10 digits (quoted in dumps) | `'91XXXXXXXXXX'` | `91XXXXXXXXXX`, some 10 digits | E.164 `+91XXXXXXXXXX`; strip apostrophes |
| Sender IDs | `AX-CINEMA-P` | `'AD-549876-S'` | `VM-KYCUPD-P` | kept as text, `party_kind = sender_id` |
| Short codes | 5 digits | 5 digits | 5 digits | `party_kind = short_code` |
| Date | `'DD/MM/YYYY'` | `DD/MM/YYYY` | `DD-MM-YYYY` | IST timestamp |
| Call type | `IN OUT SMT SMO FOW VDO-IN VDO-OUT IN-CC OUT-CC` | `in out IN OUT frw` | `Incoming Outgoing` | direction IN, OUT, FWD |
| Service | `Voice SMS` | `Voice Video A2P P2P` | `Voice VOICE SMS` | VOICE, VIDEO, SMS (A2P and P2P are SMS; keep the subtype) |
| Duration | seconds, 0 for SMS | empty for SMS | seconds | integer seconds, null for SMS |
| Cell | CGI `404-70-LAC-CI`, missing `404-70--` or `---` | `'40586845C9F96'` | 15 digit CGI | `cell_id` text exactly as the operator writes it, null for missing markers |
| Location | lat/long column | free text address | free text address | from `cell_master.csv`; the operator text is kept as `bts_text` |
| IMEI | quoted 15 digits | quoted 15 digits | 15 digits | 15 digits; store `imei14` (first 14, the TAC plus serial) for matching |
| LRN | `3091.0` + `RJIL-RJ` | `'3091'` + `RJRJIL` | `3091` + `Reliance Jio - Mobile-Rajasthan` | `lrn` plus `called_operator` from `lrn_operator_codes.csv` |

Rules learned from the data:

* **IMEI matching uses 14 digits.** The Jio IMEI request is for `86617960298290` (14 digits) while rows carry `866179602982907` (15, with check digit). Match on the first 14 digits everywhere (search, handset analysis, command palette) and show the 15 digit value.
* **Banner metadata becomes file metadata:** ticket number, date range, total records (check it against the row count and flag a mismatch), report time, and the Jio subscriber block (name, father or husband name, address, circle, SIM activation date). The subscriber block is shown on the subject page as "Subscriber details supplied by Jio" and never mixed into other numbers.
* **Footers and blank lines** are not rows. Row numbers in citations count data rows from 1 and also store the physical line number in the file, so `[F-0005 : 147]` can open the exact line as received.

### 2.3 The damaged spreadsheet copy

`9784031562_404127731_INC202609301142 - received copy.csv` has the same 3,574 rows as the original, but Excel turned long numbers into `9.19784E+11`, `4.04602E+14`, `1.30481E+13`, destroying digits.

* Detect it: CRLF, trailing comma padding, 255 character dash lines, any `E+` value in number, IMEI, IMSI or cell columns.
* Mark the file **Damaged, not usable for analysis**. Rows with `E+` values are kept as received but excluded, each with the reason "Number changed by a spreadsheet, digits lost".
* Pair it with its original by the report index `INC_609301142` and show: "Same report as F-00xx. Use the original. 3,574 rows, of which N damaged." Offer one action: "Exclude this copy".
* This is a headline example for the "Which records are unreliable?" question.

### 2.4 Duplicates and overlaps (three different kinds, reported separately)

| Kind | Where | Count from the oracle | Handling |
|---|---|---|---|
| Exact duplicate rows inside a file | S6 Jio CDR | 12 extra rows (24 rows in 12 pairs) | Flag, keep one, explain |
| Overlapping parts of one subject | S1 part 1 and part 2 overlap 15 to 20 Sep | 949 identical rows | Merge parts into one subject dataset; count each event once |
| Same record from two requests | S3's CDR and the Vi IMEI CDR contain the same 3,574 rows; S6's CDR and the Jio IMEI CDR overlap the same way | all S3 rows | Deduplicate by event key when computing; keep both sources as citations |
| Same call seen from both ends | A call between two subjects appears in both CDRs (for example S1 to 9772650381) | every subject to subject call | Count once in pair statistics; cite both rows |

Event key: `(A, B, direction normalised to caller and callee, start time, duration)`. Show "1 call, 2 sources" in the row drawer.

### 2.5 Tower list issues

* **Missing cell:** `404-70-1305-150418939` is used 11 times by S1 on 24-09-2026 between 11:45 and 12:13 and is not in `cell_master.csv`. Show these rows as "Location unknown, cell not in tower list" and add a Data quality item with a "Request tower details" action (drafts a requisition to Airtel).
* **Same site name in two cities:** "Vaishali Nagar" exists in **Jaipur** and in **Ajmer**. Every place label in the product shows site plus city ("Vaishali Nagar, Ajmer"). Grouping and co-location use `site_id` and coordinates, never the bare site name. Add a unit test that S6 and 9772650381 on 24-09 resolve to Vaishali Nagar, Jaipur, not Ajmer.
* Cities in the list: Jaipur, Ajmer, Kishangarh, Bagru, Dudu, New Delhi.

---

## 3. Facts the product must find (acceptance tests)

These were computed by the oracle on the received data after deduplication. Each becomes a Playwright or Pytest assertion. Wording in the UI stays neutral: patterns to check, never conclusions about guilt.

### 3.1 Q1: main contacts and the common number

* **9772650381 links all six subjects.** Voice records with it: S1 97, S2 88, S3 69, S4 77, S5 58, S6 71. It is the top shared number and the only one shared by all six. Its own CDR was received later (Vi).
* Direct subject to subject contact (deduplicated voice records): S1 and S4 22, S1 and S3 6, S2 and S4 14, S2 and S6 18, S3 and S4 16, S5 and S6 12. S2 and V 87.
* Other shared numbers between pairs: 8955203147 (S1, S2), 9351780264 (S3, S4), 9460127783 (S5, S6). Short codes and sender IDs shared by several subjects (for example 51987, 59091, 59088) are service numbers and are hidden by default.
* Top contacts not in the list: S1 9887021453 (152), S2 9461785302 (131), S3 9928643017 (118), S4 8302971564 (104), S5 9636170248 (99), S6 7976520381 (112).

### 3.2 Q2: where everyone was on 24-09-2026, and who was at the hand over spot

From CDR cells plus the tower list:

| Who | 13:00 to 17:00 on 24-09-2026 |
|---|---|
| S1 | Moving Jaipur to Ajmer: Bagru 11:11, unknown cell 11:45 to 12:13, NH-48 Toll Plaza Kishangarh 12:16, Gegal 13:06, Ana Sagar 13:20 to 14:43, **Vaishali Nagar Ajmer 15:04 to 19:13**, back via Gegal, Toll Plaza and Dudu by 20:56 |
| S2 | Jaipur all day (Mansarovar, Jhotwara, Sanganer); calls with V at 15:28, 15:35, 16:46, 16:48, 17:10 |
| S3 | Ana Sagar, **Vaishali Nagar Ajmer 15:12 to 15:52**, then Ana Sagar |
| S4 | **Vaishali Nagar Ajmer** most of the day |
| S5 | Kishangarh (Madanganj, Toll Plaza 13:13 to 13:57) |
| S6 | **Vaishali Nagar, Jaipur** (not Ajmer), then Jhotwara |
| 9772650381 | Jaipur (Vaishali Nagar Jaipur, Jhotwara), receiving calls from S3 15:31, 7023849156 15:35, S4 15:39, S1 16:02 to 16:12 |
| V | Vaishali Nagar Ajmer |

Calls around the hand over (15:00 to 17:00): S1 to S4 15:19, S3 to 9772650381 15:31, 7023849156 to 9772650381 15:35, S4 to 9772650381 15:39, S3 to S4 15:47, 9772650381 with S1 16:02, 16:05, 16:12, S1 to S4 16:12. The caller S2 rang V again at 16:46 and 17:10, matching the brief.

From the tower dumps: present at the Vaishali Nagar Ajmer cells between 13:00 and 18:00 include S1, S3, S4, V and **7023849156**.

### 3.3 Q3: handset and SIM changes

| Pattern | Evidence |
|---|---|
| S1 handset change | IMEI 354198651676284 to 355856973513357 on 15-09-2026 09:12, same SIM |
| S6 handset change | IMEI 866179602982907 to 014512765492572 on 21-09-2026 20:47, same SIM |
| S6's old handset used with a new SIM | Jio IMEI CDR: from 23-09-2026 08:00 the handset 866179602982907 carries SIM **7023849156** (IMSI 405868062573890). It calls only 9772650381 (16 calls, 23 to 25 Sep), and is at the NH-48 Toll Plaza at 12:20 and Vaishali Nagar Ajmer at 15:35 and 16:40 on 24-09 |
| S3 SIM change on the same handset | Vi IMEI CDR: handset 013048126542806 carries 9784031562 until 28-09-2026 21:07, then SIM **9785517093** from 29-09-2026 10:29. S3's CDR ends on 28-09. 9785517093 is contacted by S4 and 9772650381 |
| S6 travel | S6 is on New Delhi cells from 02-10-2026 07:33 to 04-10-2026 20:53 (275 records) |

This is the real dataset's version of the **silent handover** feature: rebuild that feature so it detects "a handset leaves one SIM and appears with another" and "a number stops and a new number starts on the same handset", using IMEI wise CDRs and the IMEI column of every CDR.

### 3.4 Q4: numbers outside the list that matter

* **9772650381**: the hub (above). Its CDR arrived later.
* **7023849156**: new SIM in S6's old handset; only contact is 9772650381; at the toll plaza and the hand over area on 24-09.
* **9785517093**: new SIM in S3's handset from 29-09.
* **8107354926**: appears in tower dumps at all three sites on 24-09 (Toll Plaza 12:03 and 12:25, Gegal 13:10, Vaishali Nagar Ajmer 13:52 to 17:15) on the same route and at nearly the same times as S1 (Toll Plaza 12:16, Gegal 13:06, Vaishali Nagar Ajmer from 15:04). It has no calls with any subject in the received data. Present it as "travelled the same route as S1 on 24-09, request its CDR", nothing stronger.
* The top individual contacts per subject (3.1).

### 3.5 Q5: unreliable, duplicated or incomplete records

* The Excel damaged copy of S3's CDR (2.3).
* S6 Jio CDR: 12 exact duplicate rows.
* S1 parts 1 and 2: 949 overlapping rows.
* S3's CDR repeated inside the Vi IMEI CDR; S6's inside the Jio IMEI CDR.
* Cell `404-70-1305-150418939` missing from the tower list.
* Vi target numbers written in 10 digits in some rows (131 rows in S3's CDR); Jio call type in mixed case (`in` and `IN`).
* No IPDR, no BSNL records, no subscriber details except the Jio banners.

The Data quality page shows these as a ranked list with counts, example rows and one action each.

---

## 4. Feature changes driven by this data

### 4.1 Tower dump analysis (new, high priority)

The dataset has 17 tower dumps, 11,049 rows. Add a Tower dumps tool (widget on Analyse plus a page):

* **Sites view:** group dump files by site and window (three sites), with operator coverage chips (Airtel, Jio, Vi) and row counts.
* **Common across sites:** numbers present at two or all three sites, with first and last time at each site, ordered by the time sequence. The oracle finds exactly two numbers at all three sites: S1 and 8107354926.
* **Known numbers in dumps:** every subject, the complainant and the extra numbers found, with time at each site.
* **Window filter:** "present between 15:00 and 16:00 at Vaishali Nagar, Ajmer" answers the hand over question directly.
* **Match against case numbers and IMEIs:** a number in a dump that matches a subject's IMEI (14 digit) with a different SIM is flagged.
* Dumps contain thousands of unrelated people. Their numbers are bystanders: masked by default in exports and never shown on the board unless an officer pins one.

### 4.2 Co-travel and convoy

Feed it from CDR cells **and** tower dump presence. Default demo result: S1 and 8107354926 on 24-09 (same order of sites, gaps under 15 minutes at the toll plaza and Gegal). Replay movement on the real map from Malviya Nagar, Jaipur through Bagru, the NH-48 Toll Plaza Kishangarh and Gegal to Vaishali Nagar, Ajmer and back via Dudu.

### 4.3 Map

* Use `cell_master.csv` coordinates and azimuths as the tower layer. Drop the invented Jaipur coordinate table from v3.1 section 8; that section's map engine stays (Protomaps, offline), but the extract must cover Jaipur, Ajmer, Kishangarh, Bagru, Dudu and New Delhi. Extend the bbox to include Delhi or add a second small Delhi extract.
* Default view on the case: the Jaipur to Ajmer corridor along NH-48, with the three dump sites highlighted.
* The hand over spot (Panchsheel Circle, Vaishali Nagar, Ajmer) is a case marker entered from the brief, labelled "Reported hand over spot (from complaint)".

### 4.4 Analyse widgets: defaults for this case

Order: Tower dumps, Handset and SIM changes, Common numbers, Co-travel, Activity on 24-09, Contact frequency, Calls between subjects, Lead Hunter, Data quality, Night activity, Co-location, Contact network. Each widget's mini result must show a real figure from this case (for example "9772650381 links all 6 subjects").

### 4.5 Ask: suggested questions

Replace the old suggestions with the IO's five questions from the brief, plus Hinglish versions:

1. Who are the main contacts of each suspect, and is there a common number?
2. Where was each subject on 24-09-2026 between 13:00 and 17:00? Who was at the hand over spot?
3. Did anyone change handset or SIM?
4. Which numbers outside the list matter to the case?
5. Which records are unreliable, duplicated or incomplete?
6. "24 tarikh ko 3 se 4 baje Vaishali Nagar Ajmer mein kaun kaun tha?"
7. "9772650381 se sabse zyada baat kisne ki?"

Add all seven to the AI evaluation set with expected tool choices and the expected facts from section 3. Answers must cite both sources for calls seen from both ends.

### 4.6 Lead Hunter checks tuned to this MO

Extortion with a cash hand over: (1) number shared by all subjects, (2) handset moved to a new SIM, (3) number stops and a new number starts on the same handset, (4) number on the route to the hand over spot in tower dumps, (5) calls among subjects within 30 minutes of the reported hand over, (6) caller to complainant contact stops after the hand over. Expected top leads: 9772650381, 7023849156, 8107354926, 9785517093.

### 4.7 Board defaults

"Draft a board from data" for this case places: S1 to S6 in a top row, the complainant card on the left, 9772650381 in the centre, 7023849156 and 9785517093 next to their handsets, 8107354926 next to S1 with a dashed "same route" string, the three dump sites as place cards with real map thumbnails, and a newsprint summary built only from verified findings. Nothing about guilt.

### 4.8 Section 63 pack and hashes

Use the SHA-256 values in `MANIFEST.csv` as the "hash at receipt" for each file. On upload the computed hash must match the manifest; the damaged copy has its own hash and is listed as a separate received file.

### 4.9 Records and export

* Records table shows operator, request type (by number, by IMEI, by cell) and `party_kind` columns, plus a "Bystander" flag for dump rows.
* Filter presets: "24-09 hand over window", "Subject to subject calls", "Handset changes", "Service senders hidden".

---

## 5. Seed, fixtures and tests

* `data/ps03/` holds the dataset untouched. `seed/ps03.ts` (or Python) creates the case, uploads every file through the real pipeline (no shortcut inserts), records authority `REQ/CYB-AJM/2026/214` and provenance "Organisers' demo dataset, 27-11-2026".
* `tools/ps03_oracle.py` (provided) parses the data independently with pandas and prints the facts. Add `pytest tests/test_ps03_facts.py` that runs TRINETRA's analysis API and compares every number in section 3 with the oracle.
* Importer tests: one per file, asserting row count equals `MANIFEST.csv`, no parse errors, request type detected, banner metadata captured.
* Playwright demo journey: import all files, open Data quality, ask the five IO questions, open Tower dumps, replay S1 and 8107354926, open the board, build the Section 63 pack. Screenshots to `docs/morning/ps03/`.

---

## 6. IPDR dependent features without IPDR

The CGNAT resolver and Dark calls need IPDR, which this dataset does not have. Do not invent IPDR for the demo case.

* Keep both tools in the product. On this case their widgets show an honest empty state: "Needs IPDR. None received for this case." with one action "Draft IPDR requisition".
* Keep the old invented IPDR fixture only inside unit tests for those tools, under `tests/fixtures/ipdr_synthetic/`, never in the demo seed.
* Airtel CDR columns `Vowifi First UE IP`, `Port1`, `Vowifi Last UE IP`, `Port2` and Vi `IP Address`, `Port No` are parsed and kept. Where they have values, the CGNAT resolver can use them as a partial source and says so.
* BSNL: importer stub with a clear "BSNL format not supported yet, sample needed" message on upload.

---

## 7. Copy and naming updates

* Station and unit everywhere: "Cyber Police Station, Ajmer". IO: "Inspector (Cyber), Ajmer" (use a synthetic officer name for the training account).
* Replace every reference to CR-2026-0142, Raja Park, Operator X and Operator Y, F-0001 to F-0005 fixtures, and the A, B, C subject letters in copy, tests, screenshots and docs.
* Operator names as the operators write them: Airtel, Jio, Vodafone Idea (Vi).

## 8. Order of work

1. Copy the dataset, add the oracle and its facts test (failing).
2. Parsers for Airtel, Jio and Vi in all request types; damaged copy detection.
3. Normalisation, event key, deduplication kinds, part merging.
4. Tower list join with site plus city; missing cell handling.
5. Seed the new case through the pipeline; remove the old case.
6. Data quality page on real issues.
7. Tower dumps tool; co-travel from dumps; handset and SIM change rebuild.
8. Map on the real corridor with cell_master coordinates.
9. Ask suggestions, evaluation set, Lead Hunter checks, board defaults.
10. IPDR empty states, BSNL stub, copy sweep.
11. Facts test green, demo journey green, screenshots, `MORNING.md` updated.
