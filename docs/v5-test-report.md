# ANIK v5 test report (Part D)

Run on 28-11-2026 on an Apple M2 MacBook Air, 16 GB memory, macOS. Unit server and web dev server in training mode,
state kept in `~/Library/Caches/anik-e2e` (outside the iCloud-synced Desktop folder: File Provider re-reads every
new file there and took one CPU core during the first benchmark run). Only synthetic data was used in the browser,
in tests and in screenshots. The organisers' sample was read locally, and only counts are reported, never values;
files are named by their row in `SAMPLE_INDEX.csv`, because the file names themselves contain phone numbers and names.

## Summary

| Part D item | Result | Evidence |
|---|---|---|
| D1 Parser coverage, real sample | **Pass** | 110 of 110 data files recognised (111 with the index file), 0 sent to mapping, 0 silent zeros, 0 crashes, 100% of data rows read in every file; 109 of 110 row counts equal the index (row 29: see below). 1,608,697 rows in 26 s. |
| D2 Synthetic layouts | **Pass** | 18 files covering all 12 layouts in the registry (Jio and Vi DOT22 apart, Jio with and without the subscriber block, Vi `__Voice` and `_CH_1_1_H`, Airtel IPDR by number, by public IP and by private IPv6, the two "?" layouts). Committed test `backend/tests/test_v5_ingest.py`. |
| D3 End-to-end real-case flow | **Pass**, 31 of 31 steps | `web/tools/v5-flows.mjs` on a new case CR-2026-5243; again with a 1 GB IPDR upload: 31 of 31, 19 files imported in 30 s through the browser. Table below. |
| D4 Filters | **Pass** | Every filter is in the Records filter bar and in the analysis request; five filter combinations checked against direct DuckDB queries on the same Parquet (night + outgoing, SMS + date range, tower, IMEI, and the browser's Files selector). |
| D5 Benchmarks | **Pass, close to the limit on two** | 1 GB CDR 14.7 s (target 15), 5 GB 74.9 s (target 75), first preview 0.01 s, Records 0.8 s on 28.6 M rows, every analysis on 49.5 M rows 0.3 to 3.7 s. Table below. |
| D6 Language | **Fail for the older pages**; Pass for the v5 pages | v5 pages: 15 of 15 routes in Hindi with no English interface words. Older pages (`tools/allroutes.txt`, demo case): 95 of 96 routes still show English, about 17,400 words; the i18n gate counts 1,469 literal strings in 116 route files still outside the catalogue. |
| D7 Existing checks | **Pass** (one fix) | Backend 163 tests, web 224 tests, type check, ruff, mypy, copy gate, i18n gate, no egress, axe (no serious or critical), navigation, overflow sweep (no overflow; one render error fixed, see below), VAPT retest 46 of 46 as expected. |
| D8 Screenshots | **Pass** | `capture-all.mjs` clears `ss/` and retakes every route and dialog (demo case, synthetic PS03 data); the v5 pages of the synthetic case are in `ss/v5/` (23 shots from `v5-flows.mjs`). |

## D1 Parser coverage on the organisers' sample (counts only)

Command: `backend/.venv/bin/python scripts/v5_parser_coverage.py "data/cdr_ipdr_td_sample_data copy"`.
Before v5 the importer read 27 of 111 files. Now: every file has a layout, every data line is read, and no file is
a silent zero (a recognised file under 95% read is marked failed with the reason; none was).

Row 29 (Airtel private-IPv6 GPRS report, a "?" layout) has 47 records in the index and 45 rows read: the two extra
"records" in the index are footer lines padded with commas to full width ("This is System generated report" and the
report date). They are counted as banner or footer text in the quality report.

Declared totals ("Total Records" in the Jio banner) are present in 21 files and equal the rows read in all 21.

| Row | Operator | Record type | Index layout | Detected layout | Kind | Rows read / data lines | Index records | Skipped lines (reason: count) | Declared total | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Airtel | CDR | AIRTEL26 | AIRTEL26 | cdr | 2286 / 2286 | 2286 | blank line: 1, text line (banner or footer): 1 |  | imported |
| 2 | Airtel | CDR | AIRTEL26 | AIRTEL26 | cdr | 720 / 720 | 720 | blank line: 1, text line (banner or footer): 1 |  | imported |
| 3 | Airtel | CDR | AIRTEL26 | AIRTEL26 | cdr | 89479 / 89479 | 89479 | text line (banner or footer): 1, blank line: 1 |  | imported |
| 4 | Airtel | CDR | AIRTEL26 | AIRTEL26 | cdr | 2840 / 2840 | 2840 | text line (banner or footer): 1, blank line: 1 |  | imported |
| 5 | Airtel | CDR | AIRTEL26 | AIRTEL26 | cdr | 5152 / 5152 | 5152 | text line (banner or footer): 1, blank line: 1 |  | imported |
| 6 | Airtel | CDR | AIRTEL26 | AIRTEL26 | cdr | 23 / 23 | 23 | blank line: 1, text line (banner or footer): 1 |  | imported |
| 7 | Airtel | CDR | AIRTEL26 | AIRTEL26 | cdr | 12088 / 12088 | 12088 | blank line: 1, text line (banner or footer): 1 |  | imported |
| 8 | Airtel | CDR | AIRTEL26 | AIRTEL26 | cdr | 6593 / 6593 | 6593 | blank line: 1, text line (banner or footer): 1 |  | imported |
| 9 | Airtel | CDR | AIRTEL26 | AIRTEL26 | cdr | 3846 / 3846 | 3846 | blank line: 1, text line (banner or footer): 1 |  | imported |
| 10 | Airtel | CDR | AIRTEL26 | AIRTEL26 | cdr | 1607 / 1607 | 1607 | blank line: 1, text line (banner or footer): 1 |  | imported |
| 11 | Airtel | IPDR IPv4 | AIRTEL28 | AIRTEL28 | ipdr | 70553 / 70553 | 70553 | blank line: 2, text line (banner or footer): 2 |  | imported |
| 12 | Airtel | IPDR IPv4 | AIRTEL28 | AIRTEL28 | ipdr | 41975 / 41975 | 41975 | text line (banner or footer): 2, blank line: 2 |  | imported |
| 13 | Airtel | IPDR IPv4 | AIRTEL28 | AIRTEL28 | ipdr | 115481 / 115481 | 115481 | text line (banner or footer): 2, blank line: 2 |  | imported |
| 14 | Airtel | IPDR IPv4 | AIRTEL28 | AIRTEL28 | ipdr | 22525 / 22525 | 22525 | blank line: 2, text line (banner or footer): 2 |  | imported |
| 15 | Airtel | IPDR IPv4 | AIRTEL28 | AIRTEL28 | ipdr | 18618 / 18618 | 18618 | blank line: 2, text line (banner or footer): 2 |  | imported |
| 16 | Airtel | IPDR IPv4 | AIRTEL28 | AIRTEL28 | ipdr | 43 / 43 | 43 | blank line: 2, text line (banner or footer): 2 |  | imported |
| 17 | Airtel | IPDR IPv4 | AIRTEL28 | AIRTEL28 | ipdr | 53036 / 53036 | 53036 | text line (banner or footer): 2, blank line: 2 |  | imported |
| 18 | Airtel | IPDR IPv4 | AIRTEL28 | AIRTEL28 | ipdr | 150283 / 150283 | 150283 | blank line: 2, text line (banner or footer): 2 |  | imported |
| 19 | Airtel | IPDR IPv4 | AIRTEL28 | AIRTEL28 | ipdr | 90304 / 90304 | 90304 | blank line: 2, text line (banner or footer): 2 |  | imported |
| 20 | Airtel | IPDR IPv4 | AIRTEL28 | AIRTEL28 | ipdr | 136587 / 136587 | 136587 | blank line: 2, text line (banner or footer): 2 |  | imported |
| 21 | Airtel | IPDR IPv6 | AIRTEL28 | AIRTEL28 | ipdr | 125290 / 125290 | 125290 | blank line: 2, text line (banner or footer): 2 |  | imported |
| 22 | Airtel | IPDR IPv6 | AIRTEL28 | AIRTEL28 | ipdr | 57514 / 57514 | 57514 | blank line: 2, text line (banner or footer): 2 |  | imported |
| 23 | Airtel | IPDR IPv6 | ? | AIRTEL18 | ipdr | 14 / 14 | 14 | blank line: 2, text line (banner or footer): 2 |  | imported |
| 24 | Airtel | IPDR IPv6 | ? | AIRTEL18 | ipdr | 4 / 4 | 4 | text line (banner or footer): 2, blank line: 2 |  | imported |
| 25 | Airtel | IPDR IPv6 | ? | AIRTEL18 | ipdr | 2 / 2 | 2 | text line (banner or footer): 2, blank line: 2 |  | imported |
| 26 | Airtel | IPDR IPv6 | ? | AIRTEL18 | ipdr | 1 / 1 | 1 | blank line: 2, text line (banner or footer): 2 |  | imported |
| 27 | Airtel | IPDR IPv6 | ? | AIRTEL18 | ipdr | 1 / 1 | 1 | blank line: 2, text line (banner or footer): 2 |  | imported |
| 28 | Airtel | IPDR IPv6 | ? | AIRTEL18 | ipdr | 2 / 2 | 2 | blank line: 2, text line (banner or footer): 2 |  | imported |
| 29 | Airtel | IPDR IPv6 | ? | AIRTEL18 | ipdr | 45 / 45 | 47 | separator line: 2, text line (banner or footer): 2 |  | imported |
| 30 | Airtel | IPDR IPv6 | ? | AIRTEL18 | ipdr | 2 / 2 | 2 | text line (banner or footer): 2, blank line: 2 |  | imported |
| 31 | Airtel | Tower dump | AIRTEL26 | AIRTEL26 | tower | 7639 / 7639 | 7639 | text line (banner or footer): 1, blank line: 1 |  | imported |
| 32 | Airtel | Tower dump | AIRTEL26 | AIRTEL26 | tower | 11252 / 11252 | 11252 | blank line: 1, text line (banner or footer): 1 |  | imported |
| 33 | Airtel | Tower dump | AIRTEL26 | AIRTEL26 | tower | 13946 / 13946 | 13946 | text line (banner or footer): 1, blank line: 1 |  | imported |
| 34 | Airtel | Tower dump | AIRTEL26 | AIRTEL26 | tower | 13252 / 13252 | 13252 | blank line: 1, text line (banner or footer): 1 |  | imported |
| 35 | Airtel | Tower dump | AIRTEL26 | AIRTEL26 | tower | 9002 / 9002 | 9002 | blank line: 1, text line (banner or footer): 1 |  | imported |
| 36 | Airtel | Tower dump | AIRTEL26 | AIRTEL26 | tower | 1724 / 1724 | 1724 | blank line: 1, text line (banner or footer): 1 |  | imported |
| 37 | Airtel | Tower dump | AIRTEL26 | AIRTEL26 | tower | 7764 / 7764 | 7764 | text line (banner or footer): 1, blank line: 1 |  | imported |
| 38 | Airtel | Tower dump | AIRTEL26 | AIRTEL26 | tower | 591 / 591 | 591 | blank line: 1, text line (banner or footer): 1 |  | imported |
| 39 | Airtel | Tower dump | AIRTEL26 | AIRTEL26 | tower | 10182 / 10182 | 10182 | blank line: 1, text line (banner or footer): 1 |  | imported |
| 40 | Airtel | Tower dump | AIRTEL26 | AIRTEL26 | tower | 23725 / 23725 | 23725 | blank line: 1, text line (banner or footer): 1 |  | imported |
| 41 | BSNL | CDR | BSNL22_XLQ | BSNL22_XLQ | cdr | 917 / 917 | 917 | text line (banner or footer): 2 | 917 | imported |
| 42 | BSNL | Tower dump | BSNL22_XLQ | BSNL22_XLQ | tower | 24 / 24 | 24 | text line (banner or footer): 2 | 24 | imported |
| 43 | BSNL | Tower dump | BSNL22_XLQ | BSNL22_XLQ | tower | 169 / 169 | 169 | text line (banner or footer): 2 | 169 | imported |
| 44 | BSNL | Tower dump | BSNL22_XLQ | BSNL22_XLQ | tower | 165 / 165 | 165 | text line (banner or footer): 2 | 165 | imported |
| 45 | BSNL | Tower dump | BSNL22_XLQ | BSNL22_XLQ | tower | 341 / 341 | 341 | text line (banner or footer): 2 | 341 | imported |
| 46 | BSNL | Tower dump | BSNL22_XLQ | BSNL22_XLQ | tower | 5 / 5 | 5 | text line (banner or footer): 2 | 5 | imported |
| 47 | BSNL | Tower dump | BSNL22_XLQ | BSNL22_XLQ | tower | 51 / 51 | 51 | text line (banner or footer): 2 | 51 | imported |
| 48 | BSNL | Tower dump | BSNL22_XLQ | BSNL22_XLQ | tower | 429 / 429 | 429 | text line (banner or footer): 2 | 429 | imported |
| 49 | Jio | CDR | DOT22 | DOT22 | cdr | 4060 / 4060 | 4060 | blank line: 3, text line (banner or footer): 1 | 4060 | imported |
| 50 | Jio | CDR | DOT15 | DOT15 | cdr | 147373 / 147373 | 147373 | blank line: 3, text line (banner or footer): 1 | 147373 | imported |
| 51 | Jio | CDR | DOT22 | DOT22 | cdr | 120 / 120 | 120 | blank line: 3, text line (banner or footer): 1 | 120 | imported |
| 52 | Jio | CDR | DOT22 | DOT22 | cdr | 870 / 870 | 870 | blank line: 3, text line (banner or footer): 1 | 870 | imported |
| 53 | Jio | CDR | DOT22 | DOT22 | cdr | 1784 / 1784 | 1784 | blank line: 3, text line (banner or footer): 1 | 1784 | imported |
| 54 | Jio | CDR | DOT15 | DOT15 | cdr | 3566 / 3566 | 3566 | text line (banner or footer): 1, blank line: 3 | 3566 | imported |
| 55 | Jio | CDR | DOT15 | DOT15 | cdr | 1620 / 1620 | 1620 | text line (banner or footer): 1, blank line: 3 | 1620 | imported |
| 56 | Jio | CDR | DOT15 | DOT15 | cdr | 2357 / 2357 | 2357 | blank line: 3, text line (banner or footer): 1 | 2357 | imported |
| 57 | Jio | CDR | DOT15 | DOT15 | cdr | 81 / 81 | 81 | text line (banner or footer): 1, blank line: 3 | 81 | imported |
| 58 | Jio | CDR | DOT22 | DOT22 | cdr | 21132 / 21132 | 21132 | text line (banner or footer): 1, blank line: 3 | 21132 | imported |
| 59 | Jio | IPDR IPv4 | ? | JIO30 | ipdr | 5864 / 5864 | 5864 |  |  | imported |
| 60 | Jio | IPDR IPv4 | ? | JIO30 | ipdr | 7281 / 7281 | 7281 |  |  | imported |
| 61 | Jio | IPDR IPv4 | ? | JIO30 | ipdr | 4116 / 4116 | 4116 |  |  | imported |
| 62 | Jio | IPDR IPv4 | DOT35 | DOT35 | ipdr | 1 / 1 | 1 |  |  | imported |
| 63 | Jio | IPDR IPv4 | DOT35 | DOT35 | ipdr | 2539 / 2539 | 2539 |  |  | imported |
| 64 | Jio | IPDR IPv4 | DOT35 | DOT35 | ipdr | 61817 / 61817 | 61817 |  |  | imported |
| 65 | Jio | IPDR IPv4 | DOT31 | DOT31 | ipdr | 3539 / 3539 | 3539 |  |  | imported |
| 66 | Jio | IPDR IPv4 | DOT31 | DOT31 | ipdr | 1034 / 1034 | 1034 |  |  | imported |
| 67 | Jio | IPDR IPv4 | DOT31 | DOT31 | ipdr | 403 / 403 | 403 |  |  | imported |
| 68 | Jio | IPDR IPv4 | DOT35 | DOT35 | ipdr | 561 / 561 | 561 |  |  | imported |
| 69 | Jio | IPDR IPv6 | DOT35 | DOT35 | ipdr | 153 / 153 | 153 |  |  | imported |
| 70 | Jio | IPDR IPv6 | DOT35 | DOT35 | ipdr | 5599 / 5599 | 5599 |  |  | imported |
| 71 | Jio | IPDR IPv6 | DOT35 | DOT35 | ipdr | 509 / 509 | 509 |  |  | imported |
| 72 | Jio | IPDR IPv6 | DOT35 | DOT35 | ipdr | 26 / 26 | 26 |  |  | imported |
| 73 | Jio | IPDR IPv6 | DOT35 | DOT35 | ipdr | 1 / 1 | 1 |  |  | imported |
| 74 | Jio | IPDR IPv6 | DOT31 | DOT31 | ipdr | 46 / 46 | 46 |  |  | imported |
| 75 | Jio | IPDR IPv6 | DOT31 | DOT31 | ipdr | 2 / 2 | 2 |  |  | imported |
| 76 | Jio | IPDR IPv6 | DOT31 | DOT31 | ipdr | 2 / 2 | 2 |  |  | imported |
| 77 | Jio | IPDR IPv6 | DOT31 | DOT31 | ipdr | 4 / 4 | 4 |  |  | imported |
| 78 | Jio | IPDR IPv6 | DOT31 | DOT31 | ipdr | 169 / 169 | 169 |  |  | imported |
| 79 | Jio | Tower dump | DOT15 | DOT15 | tower | 349 / 349 | 349 | text line (banner or footer): 1, blank line: 1 | 349 | imported |
| 80 | Jio | Tower dump | DOT22 | DOT22 | tower | 3709 / 3709 | 3709 | blank line: 1, text line (banner or footer): 1 | 3709 | imported |
| 81 | Jio | Tower dump | DOT22 | DOT22 | tower | 4257 / 4257 | 4257 | blank line: 1, text line (banner or footer): 1 | 4257 | imported |
| 82 | Vodafone Idea | CDR | DOT22 | DOT22 | cdr | 95 / 95 | 95 | blank line: 2, separator line: 1, text line (banner or footer): 3 |  | imported |
| 83 | Vodafone Idea | CDR | DOT22 | DOT22 | cdr | 3079 / 3079 | 3079 | blank line: 2, separator line: 1, text line (banner or footer): 3 |  | imported |
| 84 | Vodafone Idea | CDR | DOT22 | DOT22 | cdr | 282 / 282 | 282 | blank line: 2, separator line: 1, text line (banner or footer): 3 |  | imported |
| 85 | Vodafone Idea | CDR | DOT22 | DOT22 | cdr | 582 / 582 | 582 | blank line: 2, separator line: 1, text line (banner or footer): 3 |  | imported |
| 86 | Vodafone Idea | CDR | DOT22 | DOT22 | cdr | 500 / 500 | 500 | blank line: 2, separator line: 1, text line (banner or footer): 3 |  | imported |
| 87 | Vodafone Idea | CDR | DOT22 | DOT22 | cdr | 176 / 176 | 176 | separator line: 1, text line (banner or footer): 3, blank line: 2 |  | imported |
| 88 | Vodafone Idea | CDR | DOT22 | DOT22 | cdr | 19 / 19 | 19 | separator line: 1, text line (banner or footer): 3, blank line: 2 |  | imported |
| 89 | Vodafone Idea | CDR | DOT22 | DOT22 | cdr | 6498 / 6498 | 6498 | separator line: 1, text line (banner or footer): 3, blank line: 2 |  | imported |
| 90 | Vodafone Idea | CDR | DOT22 | DOT22 | cdr | 102467 / 102467 | 102467 | blank line: 2, separator line: 1, text line (banner or footer): 3 |  | imported |
| 91 | Vodafone Idea | CDR | DOT22 | DOT22 | cdr | 1722 / 1722 | 1722 | blank line: 2, separator line: 1, text line (banner or footer): 3 |  | imported |
| 92 | Vodafone Idea | IPDR IPv4 | VIL27 | VIL27 | ipdr | 8125 / 8125 | 8125 | text line (banner or footer): 5, repeated header: 1, blank line: 4 |  | imported |
| 93 | Vodafone Idea | IPDR IPv4 | VIL27 | VIL27 | ipdr | 11352 / 11352 | 11352 | repeated header: 1, blank line: 4, text line (banner or footer): 5 |  | imported |
| 94 | Vodafone Idea | IPDR IPv4 | VIL18_GPRS | VIL18_GPRS | ipdr | 1486 / 1486 | 1486 | blank line: 2, separator line: 1, text line (banner or footer): 1 |  | imported |
| 95 | Vodafone Idea | IPDR IPv4 | VIL18_GPRS | VIL18_GPRS | ipdr | 1714 / 1714 | 1714 | blank line: 2, separator line: 1, text line (banner or footer): 1 |  | imported |
| 96 | Vodafone Idea | IPDR IPv4 | VIL18_GPRS | VIL18_GPRS | ipdr | 329 / 329 | 329 | separator line: 1, text line (banner or footer): 1, blank line: 2 |  | imported |
| 97 | Vodafone Idea | IPDR IPv4 | VIL18_GPRS | VIL18_GPRS | ipdr | 20 / 20 | 20 | blank line: 2, separator line: 1, text line (banner or footer): 1 |  | imported |
| 98 | Vodafone Idea | IPDR IPv4 | VIL27 | VIL27 | ipdr | 42139 / 42139 | 42139 | blank line: 4, text line (banner or footer): 5, repeated header: 1 |  | imported |
| 99 | Vodafone Idea | IPDR IPv6 | VIL18_GPRS | VIL18_GPRS | ipdr | 38 / 38 | 38 | blank line: 2, separator line: 1, text line (banner or footer): 1 |  | imported |
| 100 | Vodafone Idea | IPDR IPv6 | VIL18_GPRS | VIL18_GPRS | ipdr | 30 / 30 | 30 | blank line: 2, separator line: 1, text line (banner or footer): 1 |  | imported |
| 101 | Vodafone Idea | Tower dump | DOT22 | DOT22 | tower | 7444 / 7444 | 7444 | blank line: 2, separator line: 1, text line (banner or footer): 3 |  | imported |
| 102 | Vodafone Idea | Tower dump | DOT22 | DOT22 | tower | 8339 / 8339 | 8339 | separator line: 1, text line (banner or footer): 3, blank line: 2 |  | imported |
| 103 | Vodafone Idea | Tower dump | DOT22 | DOT22 | tower | 1260 / 1260 | 1260 | separator line: 1, text line (banner or footer): 3, blank line: 2 |  | imported |
| 104 | Vodafone Idea | Tower dump | DOT22 | DOT22 | tower | 993 / 993 | 993 | separator line: 1, text line (banner or footer): 3, blank line: 2 |  | imported |
| 105 | Vodafone Idea | Tower dump | DOT22 | DOT22 | tower | 3791 / 3791 | 3791 | blank line: 2, separator line: 1, text line (banner or footer): 3 |  | imported |
| 106 | Vodafone Idea | Tower dump | DOT22 | DOT22 | tower | 1967 / 1967 | 1967 | blank line: 2, separator line: 1, text line (banner or footer): 3 |  | imported |
| 107 | Vodafone Idea | Tower dump | DOT22 | DOT22 | tower | 3800 / 3800 | 3800 | separator line: 1, text line (banner or footer): 3, blank line: 2 |  | imported |
| 108 | Vodafone Idea | Tower dump | DOT22 | DOT22 | tower | 194 / 194 | 194 | separator line: 1, text line (banner or footer): 3, blank line: 2 |  | imported |
| 109 | Vodafone Idea | Tower dump | DOT22 | DOT22 | tower | 1919 / 1919 | 1919 | blank line: 2, separator line: 1, text line (banner or footer): 3 |  | imported |
| 110 | Vodafone Idea | Tower dump | DOT22 | DOT22 | tower | 5301 / 5301 | 5301 | blank line: 2, separator line: 1, text line (banner or footer): 3 |  | imported |

## D3 End-to-end flow (browser, synthetic data, new case)

`node web/tools/v5-flows.mjs <out> [1 GB file]`. Sign in as an IO with no cases, new case through the wizard,
upload of one synthetic file of every layout, then every step below.

| Step | Result | Evidence |
|---|---|---|
| sign in | Pass | http://localhost:5173/home |
| new case | Pass | CR-2026-5243: created in the page and on the unit server, empty |
| upload | Pass | 18 of 18 imported in 2 s |
| data quality | Pass | LEA00000000000000000001_VVM_7000200002_100.csv: rows read, declared total matched, skipped reasons listed |
| records: all files | Pass | normalised columns; Rows 1 to 100 of 3,648 (synthetic rows 3648) |
| records: Airtel as received | Pass | 26 columns; first Target No / Call Type / TOC / B Party No; same names and order as line 7 of 7000100001_1.csv |
| records: Jio as received | Pass | 22 columns; first Target / A Party Number / Call Type (In/Out) / Type of Connection / B Party Number; same names and order as line 17 of LEA00000000000000000001_VVM_7000200002_100.csv |
| records: Vodafone Idea as received | Pass | 22 columns; first Target /A PARTY NUMBER / CALL_TYPE / Type of Connection / B PARTY NUMBER; same names and order as line 11 of 356900000030016_100000003_INC202608011002__Voice.csv |
| records: BSNL as received | Pass | 22 columns; first Target/A-Party Number / Call_Type / Type_Of_Conn / B_Party Number; same names and order as line 6 of 7000400004_cdr.csv |
| records: one file, values as received, row detail | Pass | line 7 equals the source line byte for byte; detail shows both views |
| records export (CSV and Excel) | Pass | CSV header "File,Line,Target No,Call Type,TOC,B Party No,LRN No,LRN TSP-…"; Excel 54752 bytes |
| analysis: contacts | Pass | Files = All used 18 files; Files = one file used 1 |
| analysis: common | Pass | Files = All used 18 files; Files = one file used 1 |
| analysis: devices | Pass | Files = All used 18 files; Files = one file used 1 |
| analysis: night | Pass | Files = All used 18 files; Files = one file used 1 |
| analysis: ipdr | Pass | Files = All used 18 files; Files = one file used 1 |
| analysis home (one sentence per card) | Pass | cards answered; most contacted 7000900001 named |
| compare two files | Pass | differences first; 7000900001 among the numbers in common |
| map: tower timeline | Pass | map drawn, 634 of 634 records have a tower position |
| IPDR lookup (IP + port + time) | Pass | 106.0.0.10:40001 at 20-07-2026 10:15:30 gives 7000100001 |
| ask 1 (en) | Pass | "Who did 7000100001 talk to most?" gave 5 cited facts; citation opened at its row (files=CR-2026-5243-F008-3dee&line=14) |
| ask 2 (en) | Pass | "Which numbers are common to the suspects?" gave 5 cited facts; citation opened at its row (files=CR-2026-5243-F013-3a38&line=9) |
| ask 3 (en) | Pass | "Who used 106.0.0.10 port 40001 at 20-07-2026 10:15:30?" gave 2 cited facts; citation opened at its row (files=CR-2026-5243-F014-eca6&line=123) |
| ask 4 (en) | Pass | "What was the weather in Jaipur?" gave 0 cited facts, said the data does not show this; no citation |
| ask 5 (hi) | Pass | "7000200002 ने फ़ोन कब बदला? IMEI" gave 2 cited facts; citation opened at its row (files=CR-2026-5243-F001-1ad7&line=2) |
| ask 6 (hi) | Pass | "7000100001 रात में किससे बात करता है?" gave 1 cited facts; citation opened at its row (files=CR-2026-5243-F008-3dee&line=22) |
| ask 7 (hinglish) | Pass | "raat mein 7000100001 kisse baat karta hai" gave 1 cited facts; citation opened at its row (files=CR-2026-5243-F008-3dee&line=22) |
| ask 8 (hinglish) | Pass | "7000300003 kahan tha tower" gave 5 cited facts; citation opened at its row (files=CR-2026-5243-F004-cbb0&line=383) |
| verify a finding (human check of every cited row) | Pass | observation became a finding after every cited row was ticked |
| draft report: PDF and Excel open with the cited rows | Pass | PDF 13556 bytes with the cited rows section; Excel cited rows: 1 |
| audit log shows every step | Pass | 13 kinds of event on CR-2026-5243 |

With the 1 GB IPDR file added (`bench_airtel28_1gb.csv`): 31 of 31 pass; 19 of 19 files imported in 30 s from
pressing Upload (8 MB slices, SHA-256 in the browser and on the unit server), 3,850,000 rows read in 14.1 s;
Records shows 38,53,648 rows.

The 8 questions: 4 English (top contacts, common numbers, IP + port + time, and an unanswerable weather question,
which answers "The uploaded data does not show this."), 2 Hindi (handset change, night contacts), 2 Hinglish
(night contacts, where was a phone). Every cited fact opened its row in Records with the original and normalised
values side by side.

## D4 Filters

Records and every analysis take: date range (DD-MM-YYYY), night only (22:00 to 06:00, the hours configurable on the
Night activity page), direction, service, subject, number, operator, file, tower, IMEI and free text. Checked
against DuckDB on the same Parquet in `backend/tests/test_v5_ingest.py`: night + outgoing over all files; SMS
within 10-07-2026 to 20-07-2026 in one file; tower (first or last cell); IMEI (first 14 digits). The browser flow
checks the Files selector (All against one file) on five analyses.

## D5 Benchmarks

`scripts/make_big_sample.py` writes a 5.01 GB Airtel CDR (24.75 M rows) and a 1.01 GB Airtel IPDR (3.85 M rows);
`scripts/v5_bench.py` measures. Results in `artifacts/bench/v5.json`.

| Target | Measured | Target met |
|---|---|---|
| First preview (layout, header, first 50 rows) from the end of upload | 0.01 s (plus the server's SHA-256 check when the page sent the file out of order: 0.7 s per GB) | Yes |
| 1 GB CDR fully normalised | 14.7 s (13.3 s on a quieter run) | Yes, with little margin |
| 5 GB CDR | 74.9 s (74.5 s on the earlier run) | Yes, with little margin |
| Records opens on a 5 GB case | 0.81 s (28.6 M rows; original view 1.24 s; filtered and sorted page 0.42 s) | Yes |
| Any analysis on 50 M rows | contacts 3.65, common numbers 1.05, network 2.59, night 2.34, in/out 0.29, handset/SIM 1.62, locations 1.16, patterns 1.57, summary 0.59 s (49.5 M rows) | Yes |
| IPDR lookup / shared addresses on 3.85 M sessions | 0.03 s / 0.21 s | Yes |

Limits, honestly: (1) the "50 M rows" are the 5 GB file's 24.75 M rows read twice: the disk had 13 GB free, not
enough for 10 GB of input plus its Parquet. (2) Handset and SIM changes took 12.6 s on a first generator that gave
every number about 10,000 IMEIs (10 M number and IMEI pairs, `artifacts/bench/v5-stress-imei.json`); with one
handset per number and a change for 5% of numbers, as in real records, it takes 1.6 s. (3) The two import targets
are met with under a second to spare; the cost is CSV splitting and cleaning in DuckDB, single machine, 8 threads.
(4) The upload measured is local (same machine): network speed is not part of these numbers.

## D6 Language

- `tools/i18n-check.mjs` (in `make check`): the Hindi catalogue is typed as a complete record of the English keys,
  so a missing key fails the type check, and the gate fails on interface text written into the JSX of a translated
  page. 349 keys, Hindi complete. Another language is one more file in `web/src/i18n/` and one line in `LANGS`.
- Language picker on the sign-in page and in the top bar (saved to the officer's preferences).
- `tools/i18n-walk.mjs` in Hindi: the v5 pages (`tools/v5routes.txt`, 15 routes) have no English interface words.
  The older pages listed in `tools/allroutes.txt` (the demo case) still have English on 95 of 96 routes,
  about 17,400 words in total; the largest are Patterns, the data-quality page of the demo case, the old assistant
  and map pages. **B6 is not complete for those pages.**
- Dates are DD-MM-YYYY in both languages; numbers use Indian digit grouping; data values, IMEIs and the operator's
  column names in the original view are never translated.

## D7 Existing checks

| Check | Result |
|---|---|
| Backend tests (`pytest`) | 163 passed |
| Web tests (`vitest`) | 224 passed |
| Type check, ruff, mypy, copy gate, i18n gate (`make check`) | Pass |
| No egress (`scripts/no_egress_check.py`) | Pass: static scan clean, no outbound connection while serving every endpoint |
| Accessibility (`tools/axe.mjs`) | No serious or critical violations |
| Navigation (`tools/navcheck.mjs`) | Pass |
| Overflow sweep (`tools/sweep.mjs`) | No overflow. One render error on the demo case's Contacts page (thresholds read before the case finished loading); fixed: the unit defaults apply while it loads |
| Screenshot run (`tools/capture-all.mjs`) | 147 shots; one page error on `/admin/system` (the assistant check ran on a case the administrator is not a member of); fixed: it now answers 404 instead of throwing. WebGL warnings are the headless browser having no GPU |
| VAPT retest (`scripts/vapt_retest.py`, with the running server's state folder) | 46 of 46 checks as expected. The v5 routes check role and case membership (a non-member analyst gets 403 in the test) and bind every filter value as a parameter |

## Not done, or partly done

- **B6 Hindi on the older pages**: see D6. The v5 pages, Home, sign-in, the shell navigation and the UI kit are
  translated; the older pages (most of the demo-case screens, Help, Preferences, admin) are not.
- **A2**: the new path (v5) has no demo-specific code, and subjects come from the case. The older demo path still
  names the demo case or its numbers in 12 non-seed files (`backend/app/ai/registry.py`, `analytics/ps03.py`,
  `analytics/ps03_tools.py`, `auth_api.py`, `auth/officers.py`, `automation/intake.py`, `cases_meta.py`,
  `security.py`, `web/src/content/help.ts`, `dev/Components.tsx`, `server/api3.ts`, `server/boot.ts`); they serve
  the training demo only and were not removed.
- **B7 simplification**: Home now has one greeting, Continue and four counts; the analysis home has one plain
  question per card with one sentence of result and no charts; hashes are on the file detail only; "Court
  certificate (Sec. 63 BSA)" replaces "Section 63 pack"; the training sample list is gone. Not done: removing
  internal IDs (T-, RP-, BD-, F-, L1) from every older screen, deleting dead routes and fixtures, and a tooltip
  for every abbreviation on first use.
- **Report PDF in Hindi**: the draft report's headings are English (reportlab cannot shape Devanagari without
  extra work); the Excel report and the screens are fine in both languages.
- **The assistant** routes questions by rules (keywords in three languages plus the numbers, IMEIs, IPs and times in
  the question); it does not use the local model for v5 cases. This keeps every fact cited, but a question
  phrased outside the rules gets "The uploaded data does not show this."
- **Provenance on upload** (who sent the file, received on, medium) is not asked on the new upload page; the
  file's SHA-256, size, uploader and time are kept.
- **xlsx operator files** are not read by the v5 engine (every file in the sample is CSV).


## Follow-up (29-11-2026): model routing, the v5 demo, field check, smaller gaps

### Ask: the model routes, the rules are the fallback

The model chosen in Preferences (local Ollama `qwen3:8b`, or Groq `gpt-oss-120b` when the officer opted in) only
picks one v5 analysis and its parameters, as JSON constrained to a schema. Every fact and citation still comes from
that analysis; numbers, IPs and IMEIs the model returns are kept only when they appear in the question. The guilt and
identity guards run first; the rules route when the model is off, slow or unusable. Relative dates count back from
the case's last record. `scripts/v5_route_eval.py` asks 15 questions (English, Hindi, Hinglish, unusual wording,
typos, relative dates, one unanswerable). A question passes when the analysis and its parameters are right and the
answer has cited facts (or says the data does not show it, where that is expected).

| Router | Correct | Fell back to the rules | Time for all 15 |
|---|---|---|---|
| Rules only (model off) | **12 of 15** | n/a | 0.3 s |
| Local model (Ollama, qwen3:8b) | **15 of 15** | 0 | 51.1 s |
| Groq (gpt-oss-120b) | **15 of 15** | 0 | 12.6 s |

The rules miss "how many times did A and B speak" (two numbers without the word between), "a number all our
suspects keep calling" (no keyword for common) and "ने फ़ोन कब बदला" (a word between फ़ोन and बदला). Groq rate-limited
the first run (HTTP 429): calls now retry once after the time Groq asks for, at most 5 s.

| # | Question | Expected | Rules | Ollama | Groq |
|---|---|---|---|---|---|
| 1 | Who did 7000100001 talk to the most? | contacts | Pass | Pass | Pass |
| 2 | How many times did 7000100001 and 7000900002 speak, and when was the first call? | between | Fail (contacts) | Pass | Pass |
| 3 | Is there any number that all our suspects keep calling? | common | Fail (contacts) | Pass | Pass |
| 4 | Which number did 7000100001 ring late at night? | night | Pass | Pass | Pass |
| 5 | Trace the movement of 7000100001 across towers on 20-07-2026 | locations | Pass | Pass | Pass |
| 6 | 7000200002 ने फ़ोन कब बदला? | devices | Fail (nodata) | Pass | Pass |
| 7 | 7000100001 रात में किससे बात करता है? | night | Pass | Pass | Pass |
| 8 | संदिग्धों के साझा नंबर कौन से हैं? | common | Pass | Pass | Pass |
| 9 | 7000300003 pichle hafte kahan kahan gaya tha | locations | Pass | Pass | Pass |
| 10 | bhai 7000100001 ka sabse zyada baat kisse hoti hai | contacts | Pass | Pass | Pass |
| 11 | who usd ip 106.0.0.10 port 40001 on 20-07-2026 10:15:30 | ipdr_lookup | Pass | Pass | Pass |
| 12 | which apps or services do the internet sessions show | services | Pass | Pass | Pass |
| 13 | any phone swaps or imie changes for 7000200002 last week? | devices | Pass | Pass | Pass |
| 14 | Anything odd in the records, like the phone going quiet for days? | patterns | Pass | Pass | Pass |
| 15 | What was the weather in Jaipur on the day of the hand over? | nodata | Pass | Pass | Pass |

### The demo starts on the v5 path

- `CR-2026-0301`, "Sextortion calls and money mules, Jaipur": synthetic, seeded once through the v5 importer when the
  unit server starts (`ANIK_DEMO_SEED=0` turns it off). 31 files, 250,616 rows: one file of every layout plus six months
  of a story at believable volumes (`_generators/ps03/synth_story.py`): about 90 calls a day for the caller, a long tail
  of everyday contacts, busy tower dumps of the hand-over afternoon, a month of IPDR behind a shared CGNAT address.
- Without `ANIK_LEGACY_DEMO=1` the unit server lists only cases opened on it, refuses the old demo cases in every
  case-scoped permission, offers only the v5 pages (`backend/app/legacy.py`) and does not seed the old training case;
  the page hides every other route and menu item.
- Hindi walk over every route each role can reach (`REACHABLE=1 node tools/i18n-walk.mjs`), with the demo case:

| Role (officer) | Reachable routes | With English interface words |
|---|---|---|
| Lead IO (RJ-CYB-2231) | 44 | 0 |
| Analyst (RJ-CYB-3058) | 43 | 0 |
| Supervisor (RJ-CYB-1102) | 42 | 0 |
| Reviewer (RJ-LGL-0412) | 40 | 0 |
| Auditor (RJ-AUD-0207) | 28 | 0 |
| Administrator (RJ-CYB-2690) | 27 | 0 |

  Words not counted as English: data (numbers, names, file names, case titles, the officer's own questions), product
  names (Ollama, Groq, Qwen, the Groq address) and abbreviations kept in both languages (CDR, IPDR, IMEI, SMS, FIR).
  The older pages still in English (about 1,185 literal strings) are reachable only with `ANIK_LEGACY_DEMO=1`.
- The browser flow (`web/tools/v5-flows.mjs`) passes 31 of 31 with legacy off.

### Field check on the organisers' sample (counts only)

`scripts/v5_field_check.py` first flagged 29 of 110 files. Causes and fixes:

| Flag | Files | Cause | Fix |
|---|---|---|---|
| public IP missing, 12 to 75% | Airtel IPDR (8 files) | A field with two source columns (`Source_Public_IPv4`, `Source_Public_IPv6`) read only the first column in the header | Parser fix: the first column with a value wins, row by row (also destination IP) |
| public IP missing, 100% | Airtel private-IPv6 report (2 files) | Rows carry only the IPv6 address | Layout fix: public IP is the IPv4 address, else the IPv6 one (IPv6 is not shared behind NAT) |
| duration missing | Jio CDR (11 files) | Every empty duration was on an SMS row | Report fix: a duration is missing only on a call |
| public port missing | Jio DOT31 IPDR (8 files) | IPv6 address allocations with no port in the source | Report fix: a port is needed only behind NAT (IPv4); the IP lookup treats an IPv6 match without a port as exact |
| outside period, 2 to 4 rows | Airtel IPDR by public IP (3 files) | Sessions starting seconds into the last minute of a window given to the minute | A period given to the minute covers the whole minute |

After the fixes: **0 of 110 files flagged**, row counts unchanged (100% of data lines read in every file), and 0 of
18 synthetic files flagged. `scripts/v5_parser_coverage.py` now passes only when the field check flags nothing and
every recognised file reads at least 98% of its data lines.

### Smaller gaps

- Add evidence asks who sent the files, when they were received and how; it goes into the audit event, the file's
  custody on the quality page and the report's file list.
- `.xlsx` and `.xls` operator files are read sheet by sheet through the same layout registry (the workbook stays the
  write-once original); tests compare them with the CSV row for row.
- The draft report PDF follows the officer's language, made with fpdf2 and HarfBuzz shaping and Noto Sans Devanagari
  (SIL Open Font License). Hindi renders correctly and stays text. Known limit: copying Hindi out of the PDF can insert
  control characters at conjuncts and give a pre-base vowel sign in display order.
