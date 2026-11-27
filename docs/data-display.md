# How TRINETRA shows data

How we show data is TRINETRA's second selling point. Every chart lives in `web/src/viz/` and follows the same rules.

## Rules

1. **Grey for context, accent for the one thing that matters.** On each chart only one series, bar or dot carries the accent: the hub number, the new SIM, the number on S1's route.
2. **Direct labels instead of legends.** Lines and dots are labelled at their end. A legend appears only for the in, out and night encoding of ranked bars.
3. **Tabular numerals.** Labels and values are 12 px; values use tabular figures.
4. **The reported hand over time** (24-09-2026 15:30) is a dashed accent line wherever time is an axis.
5. **Titles state the finding.** "8107354926 reached each site within minutes of S1", never just "Chart".
6. **Show as table** on every chart. A text summary for screen readers comes from the same data.
7. **Every mark opens its source rows** in the row drawer.
8. **Charts draw at their real width,** so text never scales below 12 px.
9. **Data comes from the records, never from a model.** `src/viz/data.ts` computes it; `src/viz/data.test.ts` checks it against the oracle.

## Which visual answers which question

| Question | Visual | Component |
|---|---|---|
| Who talks to whom most | Ranked bar list: out and in in two greys, night records as an accent tick | `RankedBars` |
| How subjects connect | Layered link view and matrix | `LinkView`, `LinkMatrix` |
| When a number is active | Activity calendar, days by hours | `ActivityCalendar` |
| What happened on one day | Swimlanes per subject: calls as ticks, places as labelled segments | `Swimlanes` |
| Where people moved | Route chart (Marey): sites in road order, time on x, one line per number | `RouteChart` |
| Handset and SIM history | Handset ribbon: one lane per IMEI, a segment per SIM, the change marked | `HandsetRibbon` |
| Who was at a tower dump site | Presence dot plot: subjects and flagged numbers highlighted, bystanders faint | `PresencePlot` |
| Data quality | File bars: used, duplicate, same event, damaged, out of scope | `FileBars` |
| One key figure | Big number with context ("3.4 times the median") | `BigNumber` |
| Where, on a map | Sector wedges, path in time order, gaps dotted with their duration | `MapView` |

## Charts in Ask answers

`src/viz/fromTool.ts` maps each tool to the chart kinds it may show and builds the chart from the same records the tool used. The model never supplies numbers, axes or marks. The validator rejects a chart citing rows outside the case.

The chart sits under the headline and figures, above the ranked list. Its actions are Show as table, Pin to board, Copy as image and Add to report.
