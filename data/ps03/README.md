# PS03 demo dataset: CDR / tower dump analysis

Synthetic test data for **PS03 (CDR / IPDR Analysis Tool with AI Investigation Assistant)**, Cyber Security
Hackathon 2026, Rajasthan Police. Start with `01_case_brief/case_brief.md`.

## Folders

| Folder | Contents | Who gets it |
|---|---|---|
| `01_case_brief/` | the case story and the numbers under investigation | teams |
| `02_cdr/airtel/`, `02_cdr/jio/`, `02_cdr/vi/` | call detail records in each operator's own format (incl. two IMEI-wise CDRs) | teams |
| `05_tower_dump/airtel/`, `jio/`, `vi/` | tower dumps of 24-09-2026 (all records on one cell in a time window) | teams |
| `04_reference/` | `cell_master.csv` (tower list) and `lrn_operator_codes.csv` | teams |
| `MANIFEST.csv` | every file with its row count and SHA-256 | teams |
| `99_answer_key/` | planted patterns, expected answers, AI-assistant test questions | **judges only: remove before giving the data to teams** |

## The formats are the operators' own

Each file copies the exact layout of real operator exports (header text, banner and footer lines, quoting, date and
number formats, line endings). Your importer has to deal with all of them:

| | Airtel | Jio | Vodafone Idea |
|---|---|---|---|
| file | `.csv`, 6 banner lines + header | `.csv`, key/value banner (17 lines; 9 for IMEI / cell requests) | `.csv`, dashed banner (10 lines), header, dashed line |
| numbers | 10 digits (`'...'` in tower dumps) | `'91XXXXXXXXXX'` with apostrophes | `91XXXXXXXXXX`, some rows 10 digits |
| date / time | `'DD/MM/YYYY'` (with apostrophes), `HH:MM:SS` | `DD/MM/YYYY`, `HH:MM:SS` | `DD-MM-YYYY`, `HH:MM:SS` |
| call type | `IN`, `OUT`, `SMT`, `SMO`, `FOW`, `VDO-IN/OUT`, `IN-CC/OUT-CC` | `in`, `out` (some `IN`, `OUT`), `frw`; service `Voice`, `Video`, `A2P`, `P2P` | `Incoming`, `Outgoing`; service `Voice` / `VOICE`, `SMS` |
| cell | CGI `404-70-LAC-CI` + lat/long | cell id like `405868NNXNXNN` + address | 15-digit CGI + address |
| line ending | LF | LF | LF (the "received copy" is CRLF) |

All times are IST. The tower list maps every cell id to its site, city, latitude, longitude and azimuth
(one cell used in the records is missing from it, as happens in real cases).

## Not included yet

- **BSNL** records and **IPDR** (any operator): no reference sample was available, so they are not generated rather
  than guessed. They will be added in the operators' real formats.

## Safety

Everything here is **synthetic**. The numbers, IMEIs, IMSIs, names and addresses are made up; cell ids and locations
are invented (place names are real, positions approximate). **Do not call or message any number in this dataset.**
