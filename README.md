# TRINETRA

CDR and IPDR investigation workspace for cyber police officers. Built from `docs/TRINETRA_Product_IA_UX_Architecture_Spec.pdf`. All data is synthetic.

## Run it

```
cd web
npm install
npm run dev          # http://localhost:5173
```

Or as a container on a unit server (no internet needed at runtime):

```
docker compose up --build    # http://localhost:8080
```

### Training accounts

Password for every account: `Trinetra@2026`. The second-factor step shows the current training code.

| Officer ID | Person | Role |
|---|---|---|
| RJ-CYB-2231 | Insp. Rajveer Shekhawat | Investigating Officer, lead IO of CR-2026-0142 (two postings, so the unit choice page appears) |
| RJ-CYB-2417 | SI M. Choudhary | Investigating Officer, co-investigator |
| RJ-CYB-3058 | HC Pooja Meena | Analyst |
| RJ-CYB-1102 | ACP Sunita Meena | Supervisor (security key) |
| RJ-CYB-1187 | DSP Arvind Singh | Second supervisor, for four-eyes approvals |
| RJ-CYB-2690 | SI Amit Rathore | Administrator (no case data) |
| RJ-LGL-0412 | Sh. R. K. Bhatia | Legal reviewer |
| RJ-AUD-0207 | Insp. Vikram Joshi | Auditor (metadata only) |

## What is built

- **All 101 routes** at the exact paths of the route inventory, one module per route named by ID (`web/src/routes/C3-case-overview.tsx`), with the access list of each route enforced in the router and again in every API call. `web/src/routeTable.ts` is the inventory.
- **Shells**: top bar, global navigation, case strip and case navigation, account and admin shells, access layout, print layouts.
- **Component library** with a catalogue at `/dev/components` (development builds only).
- **Unit server module** (`web/src/server`), implementing the Chapter 41 API as functions:
  - Ingestion pipeline: SHA-256 in the browser (WebCrypto) and again on the "server" (independent implementation), both must match; write-once originals; header fingerprint matching against saved operator formats; column mapping with date-order ambiguity detection; E.164, IST, durations, call types, direction; quality checks (duplicates, invalid dates, missing and unknown cells, out of scope, IMEI check digit, impossible durations); versioned datasets; every record keeps file, row number and the original row text.
  - Named, versioned analytics queries (contacts, common, direct links, timeline, tower sequence, usual towers, co-location, device changes, IPDR match and destinations, patterns, most connected with prior record capped and shown separately, case summary, cross-case identifiers). The same functions feed analysis pages, the assistant, board drafting and reports.
  - Assistant orchestrator with the 17-tool catalogue, English, Hindi and Hinglish parsing, template answers whose figures come only from tool output, validators (citations required, numbers must appear in the tool result, conclusive words rejected), and the four refusal forms.
  - Board drafting per Chapter 16, typed instructions previewed before applying, versions, print with numbered sources; live merge between open windows through a Yjs document.
  - Hash-chained audit log `h_n = SHA-256(h_(n-1) || event_n)` with verification (P9), written by every action named in the route specifications.
- **Training seed**: the operator files of Section 5 are generated deterministically as real CSV and XLSX bytes and pass through the importer. Download them from any case: Evidence, tab "Data (sample files)", then drag them back into Add evidence files.

## Checks

```
npm run verify          # typecheck, golden tests, copy gate
npm run check:flows     # end-to-end flows (dev server running)
npm run check:offline   # fails when any request leaves the app origin
```

- `src/server/golden.test.ts`: 22 tests reproducing every planted fact (shared number 110 / 90 / 64, pairwise shares, 16 direct contacts, the 14-10 tower sequence, Raja Park co-location 7 minutes apart, the IMEI change at 12-10 21:14, the IMSI change at 19-10 09:02, the 51-call burst, CGNAT attribution with port and time, 9 unknown-tower records, the CR-2026-0131 suggestion at 53), plus assistant tool choice, refusals and validators, board drafting and the audit chain.
- `tools/lint-copy.mjs`: no U+2013 or U+2014, no emoji, no exclamation marks in interface text, no marketing voice, no guilt wording, no "if ... then" sentences.
- First load: 205 KB of gzipped script. MapLibre, the spreadsheet reader and Yjs load only on the pages that need them.

## Design decisions

- **Colour**: the build prompt names navy; the product owner asked for maroon and cream. The two-family rule is kept with Ink `#161616` and maroon `#6B1426` on cream `#F4EEE2`. See `docs/visual-notes.md` for what was taken from each reference and what was left out.
- **Layout language**: follows storeenv.app (rounded sheets, floating nav, Inter Tight display type, pill controls, blur-and-rise reveals). Details in `docs/visual-notes.md`, revision 2.
- **Motion**: quiet entrance fades, staggered list rows, side panel slide, line draw on drafted boards. Nothing loops or pulses. "Reduce motion" in Preferences, or the operating system setting, turns it all off.

## What this build does not include yet

Be clear about these before a pilot:

1. **The backend services of PDF Part V are not built.** There is no FastAPI, PostgreSQL with row-level security, DuckDB and Parquet, MinIO object lock, job queue or Nginx gateway. The unit server runs as a module inside the page, behind function signatures that mirror the Chapter 41 endpoints, so it can be replaced by HTTP calls.
2. **State is in memory and resets on a full page reload** to the training seed (the session survives). Navigation inside the app keeps all changes. This also satisfies "no record data in browser storage", but it is not persistence.
3. **No language model is installed.** The assistant uses the rule-based intent parser that Chapter 38 specifies as the fallback. The orchestrator, tools, templates and validators are real; a local 7B to 8B model would slot in at intent extraction. P10 runs a 20-question evaluation, not the 100-per-language set.
4. **Authentication is simulated** on the training server: TOTP codes are real RFC 6238 codes from a derived secret, the security key step is a stand-in for WebAuthn, and there is no directory, TLS or key vault.
5. **Collaboration** on boards merges between windows of the same browser; there is no board sync service.
6. **Map** uses a simplified Jaipur base layer served by the app instead of vector tiles; labels are drawn as markers.
7. **Hindi**: navigation, shell and common labels are translated; page bodies are English. The assistant accepts Hindi and Hinglish and answers Hindi questions in Hindi.
8. **WCAG 2.2 AA** has not been formally audited. Keyboard paths exist for tables, inbox, board and map; contrast follows the tokens.
9. **Exports**: CSV, text and print-to-PDF are generated in the page; DOCX downloads are plain-text Word documents, not templated DOCX.
