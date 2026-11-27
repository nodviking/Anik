#!/bin/sh
# One time, on a setup machine with internet: extract the basemap for Rajasthan and Delhi from the Protomaps daily
# build, and fetch the fonts the style needs. The running unit server never fetches tiles or fonts from the internet.
# Needs: the pmtiles CLI (https://github.com/protomaps/go-pmtiles/releases) and git.
set -eu
BUILD="${PROTOMAPS_BUILD:-$(curl -s https://build-metadata.protomaps.dev/builds.json | python3 -c 'import sys,json; print(json.load(sys.stdin)[-1]["key"].split(".")[0])')}"   # latest daily build unless set
BBOX="74.4,26.2,77.5,28.9"             # the Jaipur to Ajmer corridor and New Delhi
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
( cd "$OUT" && shasum -a 256 corridor.pmtiles > MANIFEST && echo "build $BUILD bbox $BBOX" >> MANIFEST )
rm -rf "$TMP"
echo "Basemap ready: $(du -h "$OUT/corridor.pmtiles" | cut -f1). Copy ops/maps and web/public/maps/fonts to the unit server's /srv/trinetra/maps."
