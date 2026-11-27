// Map thumbnails for board place cards, rendered from the same offline basemap (/maps/corridor.pmtiles) by one hidden
// MapLibre map, one place at a time, cached by position. Nothing is fetched from the internet. With no basemap
// installed, cards keep the sector sketch.
import { useEffect, useState } from 'react';
import { baseStyle, basemapStatus, registerPmtiles } from './basemap';
import { cssVar } from './colors';

/** Sector polygon (same as MapView's), kept here so thumbnails do not load the map page code. */
function sector(lat: number, lon: number, az = 0, bw = 360, r = 600): [number, number][] {
  const pts: [number, number][] = []; const full = bw >= 360; const a0 = full ? 0 : az - bw / 2, a1 = full ? 360 : az + bw / 2;
  if (!full) pts.push([lon, lat]);
  for (let a = a0; a <= a1 + 0.01; a += (a1 - a0) / 24) { const t = (a * Math.PI) / 180; pts.push([lon + (r * Math.sin(t)) / (111320 * Math.cos((lat * Math.PI) / 180)), lat + (r * Math.cos(t)) / 111320]); }
  pts.push(pts[0]); return pts;
}

const cache = new Map<string, string>();
let queue: Promise<unknown> = Promise.resolve();
let mapP: Promise<{ m: import('maplibre-gl').Map; ml: typeof import('maplibre-gl') } | null> | null = null;

function getMap() {
  if (!mapP) mapP = (async () => {
    const st = await basemapStatus();
    if (!st.tiles) return null;
    const ml = await import('maplibre-gl');
    registerPmtiles(ml);
    const el = document.createElement('div');
    Object.assign(el.style, { position: 'fixed', left: '-10000px', top: '0', width: '240px', height: '240px' });
    document.body.appendChild(el);
    const m = new ml.Map({ container: el, style: baseStyle(st), center: [75.8, 26.9], zoom: 14, interactive: false, attributionControl: false, canvasContextAttributes: { preserveDrawingBuffer: true } } as never);
    await new Promise<void>((r) => m.once('load', () => r()));
    return { m, ml };
  })();
  return mapP;
}

/** A data URL of the map around a tower, with its sector drawn in the accent. */
export function placeThumb(lat: number, lon: number, az = 0, bw = 65, radius = 600): Promise<string | null> {
  const key = `${lat.toFixed(5)},${lon.toFixed(5)},${az}`;
  if (cache.has(key)) return Promise.resolve(cache.get(key)!);
  const job = queue.then(async () => {
    const g = await getMap(); if (!g) return null;
    const { m } = g;
    const data: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [sector(lat, lon, az, bw, radius)] } }] };
    const src = m.getSource('thumb') as import('maplibre-gl').GeoJSONSource | undefined;
    if (src) src.setData(data); else { m.addSource('thumb', { type: 'geojson', data }); m.addLayer({ id: 'thumb-fill', type: 'fill', source: 'thumb', paint: { 'fill-color': cssVar('--accent'), 'fill-opacity': 0.3 } }); m.addLayer({ id: 'thumb-line', type: 'line', source: 'thumb', paint: { 'line-color': cssVar('--accent'), 'line-width': 1.5 } }); }
    m.jumpTo({ center: [lon, lat], zoom: 14 });
    await new Promise<void>((r) => { m.once('idle', () => r()); setTimeout(r, 4000); });
    const url = m.getCanvas().toDataURL('image/png');
    cache.set(key, url);
    return url;
  });
  queue = job.catch(() => null);
  return job;
}

export function usePlaceThumb(pos?: { lat: number; lon: number; azimuth?: number; beamwidth?: number; radius?: number }) {
  const [url, setUrl] = useState<string | null>(pos ? cache.get(`${pos.lat.toFixed(5)},${pos.lon.toFixed(5)},${pos.azimuth || 0}`) || null : null);
  useEffect(() => { let dead = false; if (pos) placeThumb(pos.lat, pos.lon, pos.azimuth, pos.beamwidth, pos.radius).then((u) => { if (!dead && u) setUrl(u); }); return () => { dead = true; }; }, [pos?.lat, pos?.lon, pos?.azimuth]); // eslint-disable-line react-hooks/exhaustive-deps
  return url;
}
