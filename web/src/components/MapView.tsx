// Offline map: MapLibre GL with a base layer served by the unit server (public/tiles). No external map service.
// Towers are drawn as sector wedges of approximate coverage, never as pins that imply an exact position.
import { useEffect, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Map as MLMap, Marker, GeoJSONSource } from 'maplibre-gl';
import { cssVar } from '../design/colors';

export interface MapTower { cell_id: string; area: string; lat: number; lon: number; azimuth?: number; beamwidth?: number; radius?: number }
export interface MapStop { n: number; lat: number; lon: number; label: string; cell: string }
export interface MapPath { id: string; pts: [number, number][]; style: 'solid' | 'dashed' | 'dotted'; tone?: 'ink' | 'accent' }
export interface MapMover { id: string; lat: number; lon: number; label: string; tone: 'ink' | 'accent' }
export interface MapProps {
  towers: MapTower[]; stops?: MapStop[]; compare?: MapStop[]; rings?: { lat: number; lon: number }[]; current?: number | null;
  onStop?: (n: number) => void; onTower?: (cell: string) => void; center?: [number, number]; zoom?: number; height?: number | string; highlight?: string | null;
  paths?: MapPath[]; movers?: MapMover[]; labels?: boolean; fit?: boolean; stopLine?: 'solid' | 'dotted';
}
export const CAVEAT = 'Tower area, not exact position';

/** Sector polygon: centre, azimuth and beamwidth in degrees, radius in metres. 360 degrees or more draws a circle. */
export function sector(lat: number, lon: number, az = 0, bw = 360, r = 600): [number, number][] {
  const pts: [number, number][] = [];
  const full = bw >= 360;
  const a0 = full ? 0 : az - bw / 2, a1 = full ? 360 : az + bw / 2;
  if (!full) pts.push([lon, lat]);
  for (let a = a0; a <= a1 + 0.01; a += (a1 - a0) / 24) {
    const t = (a * Math.PI) / 180;
    pts.push([lon + (r * Math.sin(t)) / (111320 * Math.cos((lat * Math.PI) / 180)), lat + (r * Math.cos(t)) / 111320]);
  }
  pts.push(pts[0]);
  return pts;
}

export default function MapView({ towers, stops = [], compare = [], rings = [], current, onStop, onTower, center, zoom = 11.3, height = 520, highlight, paths = [], movers = [], labels = true, fit = true, stopLine = 'solid' }: MapProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const moverMk = useRef<Map<string, Marker>>(new Map());
  const [ready, setReady] = useState(false);
  const libRef = useRef<typeof import('maplibre-gl') | null>(null);
  useEffect(() => {
    let dead = false;
    import('maplibre-gl').then((ml) => {
      if (dead || !el.current) return;
      libRef.current = ml;
      const ink = cssVar('--ink'), border = cssVar('--border-strong'), s2 = cssVar('--surface-2'), s3 = cssVar('--surface-3'), surf = cssVar('--surface');
      const m = new ml.Map({
        container: el.current, attributionControl: false, center: center ? [center[1], center[0]] : [75.8, 26.88], zoom, maxZoom: 15.5, minZoom: 9,
        style: { version: 8, sources: { base: { type: 'geojson', data: '/tiles/jaipur-base.geojson' } }, layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': s2 } },
          { id: 'boundary', type: 'line', source: 'base', filter: ['==', ['get', 'kind'], 'boundary'], paint: { 'line-color': border, 'line-width': 1, 'line-dasharray': [4, 3] } },
          { id: 'water', type: 'fill', source: 'base', filter: ['==', ['get', 'kind'], 'water'], paint: { 'fill-color': s3 } },
          { id: 'area', type: 'fill', source: 'base', filter: ['==', ['get', 'kind'], 'area'], paint: { 'fill-color': surf, 'fill-outline-color': border } },
          { id: 'roads-case', type: 'line', source: 'base', filter: ['==', ['get', 'kind'], 'road'], paint: { 'line-color': surf, 'line-width': 5 } },
          { id: 'roads', type: 'line', source: 'base', filter: ['==', ['get', 'kind'], 'road'], paint: { 'line-color': border, 'line-width': 1.5 } },
          { id: 'sectors', type: 'fill', source: 'base', filter: ['==', ['get', 'kind'], '__none'], paint: { 'fill-color': ink, 'fill-opacity': 0.06 } },
        ] },
      });
      m.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
      m.on('load', () => { map.current = m; setReady(true); });
    });
    return () => { dead = true; map.current?.remove(); map.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current, ml = libRef.current;
    if (!ready || !m || !ml) return;
    const ink = cssVar('--ink'), acc = cssVar('--accent');
    markers.current.forEach((x) => x.remove());
    markers.current = [];
    const upsert = (id: string, data: GeoJSON.FeatureCollection, add: () => void) => { const src = m.getSource(id) as GeoJSONSource | undefined; if (src) src.setData(data); else { m.addSource(id, { type: 'geojson', data }); add(); } };
    // sectors
    const sec: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: towers.map((t) => ({ type: 'Feature', properties: { cell: t.cell_id, hl: t.cell_id === highlight ? 1 : 0 }, geometry: { type: 'Polygon', coordinates: [sector(t.lat, t.lon, t.azimuth, t.beamwidth, t.radius)] } })) };
    upsert('wedges', sec, () => {
      m.addLayer({ id: 'wedges-fill', type: 'fill', source: 'wedges', paint: { 'fill-color': ['case', ['==', ['get', 'hl'], 1], acc, ink], 'fill-opacity': ['case', ['==', ['get', 'hl'], 1], 0.22, 0.07] } });
      m.addLayer({ id: 'wedges-line', type: 'line', source: 'wedges', paint: { 'line-color': ['case', ['==', ['get', 'hl'], 1], acc, ink], 'line-opacity': 0.35, 'line-width': 1 } });
      m.on('click', 'wedges-fill', (e) => { const c = e.features?.[0]?.properties?.cell; if (c) onTowerRef.current?.(String(c)); });
    });
    const line = (id: string, pts: [number, number][], style: MapPath['style'], tone: 'ink' | 'accent') => {
      const data: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: pts.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts.map((p) => [p[1], p[0]]) } }] : [] };
      upsert(id, data, () => m.addLayer({ id, type: 'line', source: id, paint: { 'line-color': tone === 'accent' ? acc : ink, 'line-width': style === 'solid' ? 3 : 2.5, ...(style === 'dashed' ? { 'line-dasharray': [2, 1.5] } : style === 'dotted' ? { 'line-dasharray': [0.5, 1.5] } : {}) } }));
    };
    line('seq', stops.map((p) => [p.lat, p.lon]), stopLine, 'accent');
    line('cmp', compare.map((p) => [p.lat, p.lon]), 'dashed', 'ink');
    for (const p of paths) line('path-' + p.id, p.pts, p.style, p.tone || (p.style === 'solid' ? 'ink' : 'accent'));
    if (labels) for (const t of towers) {
      const d = document.createElement('div');
      d.className = 'tower-mk';
      d.setAttribute('role', 'button'); d.setAttribute('aria-label', `Tower area ${t.area} ${t.cell_id}`); d.tabIndex = 0;
      d.innerHTML = `<span class="nm"${highlight === t.cell_id ? ' style="font-weight:700"' : ''}>${t.area}</span>`;
      d.onclick = () => onTower?.(t.cell_id);
      d.onkeydown = (e) => { if (e.key === 'Enter') onTower?.(t.cell_id); };
      markers.current.push(new ml.Marker({ element: d, anchor: 'center' }).setLngLat([t.lon, t.lat]).addTo(m));
    }
    for (const r of rings) { const d = document.createElement('div'); d.className = 'ring-mk'; markers.current.push(new ml.Marker({ element: d }).setLngLat([r.lon, r.lat]).addTo(m)); }
    const place = (s: MapStop, cmp: boolean, idx: number, arr: MapStop[]) => {
      const same = arr.slice(0, idx).filter((p) => p.cell === s.cell).length;
      const d = document.createElement('button');
      d.className = `stop-mk ${cmp ? 'cmp' : ''} ${!cmp && current === s.n ? 'cur' : ''}`;
      d.textContent = String(s.n); d.setAttribute('aria-label', `${cmp ? 'Comparison stop' : 'Stop'} ${s.n}, ${s.label}`);
      d.onclick = () => !cmp && onStop?.(s.n);
      markers.current.push(new ml.Marker({ element: d, offset: [same * 14 + (cmp ? -16 : 0), -18 - same * 4] }).setLngLat([s.lon, s.lat]).addTo(m));
    };
    compare.forEach((s, i, a) => place(s, true, i, a));
    stops.forEach((s, i, a) => place(s, false, i, a));
    const pts: [number, number][] = [...stops.map((p) => [p.lat, p.lon] as [number, number]), ...compare.map((p) => [p.lat, p.lon] as [number, number]), ...paths.flatMap((p) => p.pts)];
    if (fit && pts.length > 1 && current == null) {
      const b = new ml.LngLatBounds(); pts.forEach((p) => b.extend([p[1], p[0]]));
      m.fitBounds(b, { padding: 70, maxZoom: 14, duration: 0 });
    }
  }, [ready, towers, stops, compare, rings, current, highlight, paths, labels]); // eslint-disable-line react-hooks/exhaustive-deps

  const onTowerRef = useRef(onTower);
  onTowerRef.current = onTower;

  // movers update without rebuilding the rest of the map
  useEffect(() => {
    const m = map.current, ml = libRef.current;
    if (!ready || !m || !ml) return;
    const seen = new Set<string>();
    for (const v of movers) {
      seen.add(v.id);
      let mk = moverMk.current.get(v.id);
      if (!mk) {
        const d = document.createElement('div');
        d.className = 'mover'; d.style.background = v.tone === 'accent' ? 'var(--accent)' : 'var(--ink)';
        d.setAttribute('aria-label', v.label); d.title = v.label;
        mk = new ml.Marker({ element: d }).setLngLat([v.lon, v.lat]).addTo(m);
        moverMk.current.set(v.id, mk);
      } else mk.setLngLat([v.lon, v.lat]);
    }
    for (const [id, mk] of moverMk.current) if (!seen.has(id)) { mk.remove(); moverMk.current.delete(id); }
  }, [ready, movers]);

  useEffect(() => {
    if (!ready || current == null) return;
    const s = stops.find((x) => x.n === current);
    if (s) map.current?.easeTo({ center: [s.lon, s.lat], duration: 400 });
  }, [current, ready, stops]);
  useEffect(() => { if (ready && center) map.current?.jumpTo({ center: [center[1], center[0]], zoom }); }, [ready, center?.[0], center?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mapbox" style={{ height }}>
      <div ref={el} style={{ position: 'absolute', inset: 0 }} aria-label="Map of tower areas" />
      <div className="map-caveat" title="The shaded wedge is the sector's approximate coverage.">{CAVEAT}.</div>
    </div>
  );
}
