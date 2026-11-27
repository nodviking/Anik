# Display principles

These apply to every screen of TRINETRA.

1. **Answer first, then evidence.** Every analysis view starts with one plain sentence of the result. The table and chart sit under it.
2. **Every number is clickable.** A count opens the rows behind it, each shown as `F-0002 : 147`.
3. **IST everywhere.** The `+05:30` offset is shown once, in the column header. UTC appears only inside the CGNAT resolver, labelled.
4. **Numbers formatted for reading.** `+91 98293 01930` in mono, IMEI in groups, durations as `2 h 48 min`.
5. **One chart per card.** Each chart has a title that states the finding, axis labels and a Show as table option.
6. **Colour carries no meaning alone.** Status always has a label. Orange marks the selected item and shared numbers.
7. **Opinionated defaults.** Tables open sorted by the most useful column, top 15 rows, with Show all.
8. **Progressive disclosure.** Methods, thresholds and limits sit in a Method disclosure under each result.
9. **Location is approximate.** Towers are drawn as sector wedges, never pins. Label: Tower area, not exact position.

## Visual hierarchy (v3.1, replaces section 5 of the v3 prompt)

1. **Three levels per page, never more.**
   - **Level 1, the answer:** one element per page. 28/34 weight 650, or a big number at 56/60 weight 700. The most whitespace around it. Class `.l1` or `.bigfig`.
   - **Level 2, the support:** cards, findings, charts. Card titles 17/24 weight 600, body 15/22 in ink-2. Class `.l2`.
   - **Level 3, the detail:** evidence tables, method, row lists, citations. Collapsed by default or placed lower. 13/18 in ink-3. Class `.l3`, element `details.more`.
2. **Mono only for identifiers in tables and chips:** phone numbers, IMEI, IMSI, IP, cell ID and row refs. Never for dates in prose, labels, captions, legends or counts. Dates in prose read "12 Oct 2026, 21:14" (`fmtWhen`).
3. **Citations are quiet.** One chip per statement with the count ("90 rows"), surface-2 with ink-3 text, opening the row drawer. A single row shows its reference.
4. **One accent area per screen:** the active nav icon, the primary action or the key figure. Not all three at full strength.
5. **Black is reserved for the selected section panel item**, small segmented controls, tooltips and toasts.
6. **Rank, do not list.** The first result is a Level 1 sentence; the rest form a compact ranked list.
7. **Spacing carries structure:** 48 px between Level 1 and Level 2, 24 px between cards, 12 px inside groups.
8. **Squint test.** `node tools/squint.mjs` saves a 25 percent scale, blurred screenshot of every route to `artifacts/squint/`. Exactly one area should stand out.
