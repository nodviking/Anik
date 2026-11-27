#!/bin/sh
# One time, on a setup machine with internet: extract the basemap for Rajasthan and Delhi from the Protomaps daily
# build, and fetch the fonts the style needs. The running unit server never fetches tiles or fonts from the internet.
# Needs: the pmtiles CLI (https://github.com/protomaps/go-pmtiles/releases) and git.
set -eu
BUILD="${PROTOMAPS_BUILD:-20261101}"   # a daily build date, YYYYMMDD; see https://maps.protomaps.com/builds
BBOX="69.4,23.0,78.3,30.2"             # Rajasthan, with the Jaipur to Ajmer corridor and New Delhi inside
OUT="$(cd "$(dirname "$0")" && pwd)"
WEB="$OUT/../../web/public/maps"
mkdir -p "$WEB/fonts"
command -v pmtiles >/dev/null || { echo "pmtiles CLI not found. Install it from https://github.com/protomaps/go-pmtiles/releases"; exit 1; }
pmtiles extract "https://build.protomaps.com/${BUILD}.pmtiles" "$OUT/corridor.pmtiles" --bbox="$BBOX" --maxzoom=15
pmtiles verify "$OUT/corridor.pmtiles"
TMP="$(mktemp -d)"
git clone --depth 1 --filter=blob:none --sparse https://github.com/protomaps/basemaps-assets "$TMP/assets"
(cd "$TMP/assets" && git sparse-checkout set "fonts/Noto Sans Regular" "fonts/Noto Sans Medium")
cp -R "$TMP/assets/fonts/." "$WEB/fonts/"
cp "$OUT/corridor.pmtiles" "$WEB/corridor.pmtiles"
shasum -a 256 "$OUT/corridor.pmtiles" > "$OUT/corridor.pmtiles.sha256"
rm -rf "$TMP"
echo "Basemap ready: $(du -h "$OUT/corridor.pmtiles" | cut -f1). Copy ops/maps and web/public/maps/fonts to the unit server's /srv/trinetra/maps."
