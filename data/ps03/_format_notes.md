# PS03 demo data: operator format notes

Taken from the organisers' reference files (real case data, read for **structure only**: no number, IMEI, IMSI, name,
address, cell id or ticket number was copied). Values below are placeholders: `9` = digit, `A`/`a` = letter.

Reference folders: `D:\Cyber Case Data\Airtel\Tower Dump`, `D:\SOG\SCRB API\08-2025`, `D:\Projects\CDR\srhsdrpro\backend\uploads`.

| Format | Operator (identified by) | Reference files | Generated here |
|---|---|---|---|
| A. CDR by mobile number | **Airtel** (`BHARTI AIRTEL LIMITED`) | 8 | 4 CDRs |
| B. Cell dump (CDR by cell id) | **Airtel** | 26 (+107 zipped) | 7 tower dumps |
| C. "LEA…_VVM_…" export | **Jio** (IMSI and cell ids start 405-8xx, LRN names `..RJIL`) | 11 by MSISDN, 2 by IMEI | 2 CDRs, 1 IMEI CDR, 5 tower dumps |
| D. "…_INC…" export | **Vodafone Idea** (`Vodafone Idea Call Data Records`) | 61 (58 re-saved in a spreadsheet, 3 unedited) | 3 CDRs, 1 IMEI CDR, 1 spreadsheet copy, 5 tower dumps |
| BSNL, any record type | - | **none** | not generated |
| IPDR, any operator | - | **none** | not generated |
| Tabular SDR / tower list | - | none (CAF PDFs only; Jio banner has a subscriber block) | `04_reference/cell_master.csv` (our own layout) |

`_generators/ps03/compare_with_references.py` re-checks every generated file against the references (header text,
banner shape, line ending, BOM, final newline, column count, the shape of every value in every column): **0 differences**.
All headers are character-for-character identical to the references (Airtel 34/34, Jio 13/13, Vi 61/61).

## A. Airtel CDR (`<MSISDN10>_<part>.csv`)

- UTF-8, no BOM, **LF**, ends with a newline. 6 banner lines, header on line 7, 26 columns.

```
BHARTI AIRTEL LIMITED
""
PAN India
""
Call Details of Mobile No '9999999999' from '99-Aaa-9999' to '99-Aaa-9999'
""
Target No,Call Type,TOC,B Party No,LRN No,LRN TSP-LSA,Date,Time,Dur(s),First CGI Lat/Long,First CGI,Last CGI Lat/Long,Last CGI,SMSC No,Service Type,IMEI,IMSI,Call Fow No,Roam Nw,SW & MSC ID,IN TG,OUT TG,Vowifi First UE IP,Port1,Vowifi Last UE IP,Port2
...rows...
""
This is System generated report and needs no signature. Report generated on: 99-Aaa-9999 99:99 AA
```

- Target / B party: 10 digits, not quoted; SMS headers `AA-AAAAAA-A`, 5-digit short codes. LRN `9999.0`, LRN TSP `RJIL-RJ`, `AIR-RJ`, `VODA-RJ`, `BSNL-RJ` or `-`.
- Date `'99/99/9999'` (apostrophes), time `99:99:99`, duration in seconds (`0` for SMS).
- Call type `IN`, `OUT`, `SMT`, `SMO`, `FOW`, `VDO-IN`, `VDO-OUT`, `IN-CC`, `OUT-CC`; service `Voice` / `SMS`.
- Lat/long `99.99999/99.99999`; CGI `404-70-LAC-CI`; missing first CGI `404-70--`, missing last CGI `---`.
- SMSC `'-'` for voice, `'919999999999'` for SMS; IMEI / IMSI in apostrophes; roaming `AIR RJ`; SW & MSC `'9999999999'`;
  trunks `ims.mnc070.mcc404.3gppnetwork.org` or empty.

## B. Airtel cell dump (`404_70_<LAC>_<CI>_<NN>.csv`)

- Same 26 columns and codes as A. Differences: banner line 1 and 3 have a trailing space, blank lines are truly empty,
  line 5 is `Call Details of CELL ID '<CGI>' from '99-Aaa-9999 99:99:99' to '99-Aaa-9999 99:99:99' ` (trailing space),
  Target and B party in apostrophes, LRN without `.0`, lat/long with 6 decimals, TOC `Pre` / `Post`,
  footer without AM/PM and **no final newline**.

## C. Jio (`LEA<20 digits>_VVM_<input>_<rows>.csv`)

- UTF-8, no BOM, LF, values with commas in double quotes, 22 columns.
- By MSISDN: 6 key/value lines, a 7-line subscriber block, 4 empty lines, header on **line 18**.
  By IMEI (14 digits, as in the references) or cell id: 6 key/value lines, 3 empty lines, header on **line 10**.

```
Ticket Number :,LEA99999999999999999999
Input Value (MSISDN/B PARTY/IMEI/IMSI/CELL ID) :,'9999999999'
Date Range :,9999-99-99 99:99:99 to 9999-99-99 99:99:99
Total Records :,9999
Report Generated At :,'9999-99-99 99:99:99'
,
MSISDN/IMSI:,'999999999999999'
Subscriber Name:,'Aa Aa'
Father/Husband Name:,'Aa Aa'
Local Address:,' Aa Aa Aa AAAAAAAAA 999999'
Circle:,'AAAAAAAAA'
SIM Activation Date:,'99-99-9999'
Port in/out:,'-'
(4 empty lines)
Target / A Party Number,Call Type (In/Out),Type of Connection,B Party Number,LRN Called No,LRN Operator Name with LSA,Call Date,Call Time,Call Duration,First BTS Location-Address,First Cell ID,Last BTS Location-Address,Last Cell ID,SMS Center Number,Service Type (Voice/SMS),IMEI,IMSI,Call Forwarding Number,Roaming Circle Name,Switch ID / MSC ID,In TG,Out TG
...rows...
(2 empty lines)
Disclaimer : This is system generated data. Signature is not required.
```

- Numbers `'919999999999'`; headers `'AA-AAAAAA-A'` / `'AA-AAAAAA'`. Call type mostly **lower case** `in` / `out`,
  some `IN` / `OUT`, forwarding `frw`. Service `Voice`, `Video`, `A2P`, `P2P`. Duration empty for SMS.
- LRN `'9999'`, LRN operator `RJAIRT`, `RJRJIL`, `RJVODA`, `RJCEL1` (BSNL) or empty. Date `99/99/9999`.
- Cell id `'40586899A9A99'` (MCC-MNC + digits/letters); BTS address free text (double-quoted when it has commas).
- SMSC empty for voice; Switch id: IMS host name for voice, 12 digits for SMS; TG `JRJMOIG9999` / `JRJMOOG9999`.

## D. Vodafone Idea (`<MSISDN10 or IMEI15>_<9 digits>_INC<12 digits>.csv`)

- Operator original (the 3 unedited references): UTF-8, no BOM, **LF**, no padding, 24 columns.

```
<357 dashes>
<158 spaces>Vodafone Idea Call Data Records
<357 dashes>
MSISDN : - 9999999999          (IMEI : - ... for an IMEI request)
Report Type :- ALLINDIA Report
From Date :- 99/99/9999 99:99:99
Till Date :- 99/99/9999 99:99:99
Report Index :- INC_999999999
Report Date :- 99-Aaa-9999 99:99:99 AA
<357 dashes>
Target /A PARTY NUMBER,CALL_TYPE,Type of Connection,B PARTY NUMBER,LRN- B Party Number,Translation of LRN,Call date,Call Initiation Time,Call Duration,First BTS Location,First Cell Global Id,Last BTS Location,Last Cell Global Id,SMS Centre Number,Service Type,IMEI,IMSI,Call Forwarding Number,Roaming Network/Circle,MSC ID,In TG ,Out TG ,IP Address ,Port No
<357 dashes>
...rows...
(2 empty lines)
CALL_FORWARD :- Call Forward
LRN :-Local Routing Number
Note :- This is a System generated Report.
```

- Target 12 digits (`91…`), some rows 10 digits; B party 12 or 10 digits or header `AA-AAAAAA-A`; call type
  `Incoming` / `Outgoing`; connection `PREPAID` / `POSTPAID`; LRN `9999` or `-`, translation
  `<Operator> - Mobile-<Circle>` (e.g. `Reliance Jio - Mobile-Rajasthan`) or `-`; date `99-99-9999`.
- CGI 15 digits; BTS address free text without commas, `-` when unknown; last CGI empty for SMS.
- Service `VOICE` in some files, `Voice` in others, `SMS`. MSC id 12 digits; TG codes like `AA9A99A`.
- **58 of the 61 references were opened and saved in a spreadsheet**: CRLF, every line padded to 24 cells, dash lines cut
  to 255 characters and long numbers in E+ notation (`9.19876E+11`, last digits lost). The generated CDRs follow the
  operator original; one file (`… - received copy.csv`) imitates the damaged form on purpose.

## Assumptions where no reference exists

- **Jio and Vodafone Idea cell dumps**: no reference for a CELL ID request. We used the IMEI-request banner (Jio) and
  `CELL ID : - <CGI>` in the Vodafone Idea banner. Everything else is the operator's normal layout.
- **Tower list** (`cell_master.csv`) and **LRN codes** (`lrn_operator_codes.csv`): our own simple layout.
- **BSNL** and **IPDR**: not generated. Please supply samples; they will be generated in the real format.

## Import check with `srhsdrpro`

Its importer (`analysis_engine.CDREngine.load_data`) reads the generated files exactly as it reads the real ones:
Vodafone Idea files import with timestamps; Jio files import without timestamps (it does not map `Call Time`);
Airtel files fail with `KeyError: a_number, b_number` (it looks for "A PARTY NUMBER"). The same happens with all
34 real Airtel and 13 real Jio references, so these are limits of that importer, not of the data.
