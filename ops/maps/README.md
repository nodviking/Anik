# Offline basemap

TRINETRA's maps use a Protomaps basemap in one PMTiles file, served by the unit server. The running server never fetches tiles, fonts or sprites from the internet.

## One-time setup (on a machine with internet)

```sh
make maps                         # or: PROTOMAPS_BUILD=20261101 make maps
```

`ops/maps/fetch.sh` does four things:

1. Extracts the bounding box `69.4,23.0,78.3,30.2` from the Protomaps daily build into `ops/maps/corridor.pmtiles`. The box covers Rajasthan, so the Jaipur to Ajmer corridor and New Delhi are inside. Zoom levels go up to 15, and the file is about 300 to 400 MB.
2. Verifies the archive and writes its SHA-256 to `corridor.pmtiles.sha256`.
3. Fetches the Noto Sans glyphs used for labels from `protomaps/basemaps-assets`.
4. Copies the archive and the fonts to `web/public/maps/` for development. That folder is git-ignored.

On the unit server, place the same files in `/srv/trinetra/maps/`. The Caddy proxy serves them at `/maps/` and supports range requests.

## What the app does

- `web/src/lib/pmtiles.ts` reads the archive with HTTP range requests and hands tiles to MapLibre through the `pmtiles://` protocol.
- `web/src/design/basemap.ts` holds the style: a light flavour tinted to the theme, with every colour taken from `tokens.css`. The accent colour is used only for the officer's data.
- When `/maps/corridor.pmtiles` is missing, every map shows "Map tiles not installed. Run `make maps`." and draws the case data on a plain background. It never falls back to generated shapes.
- When the fonts are missing, the map draws without place labels and says so.

## Licence

Protomaps basemaps are built from OpenStreetMap data (ODbL). The map shows the attribution "© OpenStreetMap contributors".
