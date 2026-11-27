# Location data

The same text is shown in the How location works drawer on every map and in Help (`web/src/content/help.ts`, `LOCATION_STEPS`).

- **Source:** the serving cell ID in CDR rows (first, sometimes last), the cell at session start in some IPDR, and the operator tower list (latitude, longitude, azimuth, beamwidth, approximate radius).
- **Shown as:** the sector wedge of the tower, or a circle of the radius. Urban sectors cover hundreds of metres, rural ones several kilometres.
- **Known only at events.** Between events the map draws a dotted line and the stops list states the unknown time.
- **Period:** fixed by the legal authority, shown as a range on the map. Operators retain CDR and IPDR for two years under the DoT licence amendment of December 2021.
- **Accuracy notes:** reused cell IDs across circles, roaming, outdated tower lists, operator switch clock in IST.
- **Coverage panel:** per subject, days with location events, longest gaps, share of events with a cell ID.
