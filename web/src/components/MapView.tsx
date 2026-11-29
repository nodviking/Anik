// Offline map: MapLibre GL on the Protomaps basemap served by the unit server (/maps/corridor.pmtiles). No external
// map service. With no archive installed the map says so and draws the case data on a plain background.
// Towers are drawn as sector wedges of approximate coverage, never as pins that imply an exact position.
import { t, t as tr } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Map as MLMap, Marker, GeoJSONSource } from 'maplibre-gl';
import { cssVar, useAccentVersion } from '../design/colors';
import { baseStyle, basemapStatus, registerPmtiles, type BasemapStatus } from '../design/basemap';
import { citeToCitation, serializeCitations } from '../lib/annotations';
import type { Cite } from '../lib/v5';

export interface MapTower { cell_id: string; area: string; lat: number; lon: number; azimuth?: number; beamwidth?: number; radius?: number; cite?: Cite | null }
export interface MapStop { n: number; lat: number; lon: number; label: string; cell: string; cite?: Cite | null }
export interface MapPath { id: string; pts: [number, number][]; style: 'solid' | 'dashed' | 'dotted'; tone?: 'ink' | 'accent' }
/** A place from the case, not a tower: a reported spot from the complaint, or a tower dump site. */
export interface MapPlace { id: string; lat: number; lon: number; label: string; kind: 'handover' | 'dump' }
export interface MapMover { id: string; lat: number; lon: number; label: string; tone: 'ink' | 'accent' }
export interface MapProps {
  towers: MapTower[]; stops?: MapStop[]; compare?: MapStop[]; rings?: { lat: number; lon: number }[]; current?: number | null;
  onStop?: (n: number) => void; onTower?: (cell: string) => void; center?: [number, number]; zoom?: number; height?: number | string; highlight?: string | null;
  paths?: MapPath[]; movers?: MapMover[]; labels?: boolean; fit?: boolean; stopLine?: 'solid' | 'dotted'; places?: MapPlace[];
  drawAreaMode?: boolean;
  onAreaPicked?: (area: { bounds: [number, number, number, number]; cells: string[] }) => void;
}
export const CAVEAT = 'Tower area, not exact position';
/** MapLibre sets a marker's aria-label to "Map marker" when it is added to the map; put ours back after addTo. */
function labelled<T extends { addTo(m: MLMap): T }>(mk: T, el: HTMLElement): T {
  const add = mk.addTo.bind(mk);
  mk.addTo = (m: MLMap) => { const r = add(m); if (el.dataset.label) el.setAttribute('aria-label', el.dataset.label); return r; };
  return mk;
}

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

export default function MapView({ towers, stops = [], compare = [], rings = [], current, onStop, onTower, center, zoom = 11.3, height = 520, highlight, paths = [], movers = [], labels = true, fit = true, stopLine = 'solid', places = [], drawAreaMode = false, onAreaPicked }: MapProps) {
  const el = useRef<HTMLDivElement>(null);
  const accentV = useAccentVersion();
  const map = useRef<MLMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const moverMk = useRef<Map<string, Marker>>(new Map());
  const [ready, setReady] = useState(false);
  const [base, setBase] = useState<BasemapStatus | null>(null);
  const libRef = useRef<typeof import('maplibre-gl') | null>(null);
  const [dragBox, setDragBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  useEffect(() => {
    let dead = false;
    Promise.all([import('maplibre-gl'), basemapStatus()]).then(([ml, st]) => {
      if (dead || !el.current) return;
      libRef.current = ml;
      setBase(st);
      registerPmtiles(ml);
      const m = new ml.Map({
        container: el.current, attributionControl: st.tiles ? { compact: true } : false, center: center ? [center[1], center[0]] : [75.8, 26.88], zoom, maxZoom: 16, minZoom: 6,
        style: baseStyle(st),
      });
      m.addControl(new ml.NavigationControl({ showCompass: false }), 'top-right');
      m.on('load', () => { map.current = m; setReady(true); if (import.meta.env.DEV) (window as unknown as { __anikMap?: MLMap }).__anikMap = m; });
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
    for (const id of ['wedges-fill', 'wedges-line']) if (m.getLayer(id)) { m.setPaintProperty(id, id === 'wedges-fill' ? 'fill-color' : 'line-color', ['case', ['==', ['get', 'hl'], 1], acc, ink]); }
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
      if (onTower) { d.setAttribute('role', 'button'); d.tabIndex = 0; } else d.setAttribute('role', 'img');
      d.setAttribute('aria-label', `Tower area ${t.area} ${t.cell_id}`); d.dataset.label = `Tower area ${t.area} ${t.cell_id}`;
      d.dataset.annotatable = 'tower';
      d.dataset.anikRef = `tower:${t.cell_id}`;
      d.dataset.anikLabel = `${t.area} (${t.cell_id})`;
      d.dataset.selectorKey = `map-tower:${t.cell_id}`;
      d.dataset.annotateLabel = `${t.area} (${t.cell_id})`;
      const tc = citeToCitation(t.cite);
      if (tc) d.dataset.annotateCites = serializeCitations([tc]);
      const nm = document.createElement('span');  // the area name comes from operator files: text only, never HTML
      nm.className = 'nm'; nm.textContent = t.area;
      if (highlight === t.cell_id) nm.style.fontWeight = '700';
      d.replaceChildren(nm);
      d.onclick = () => onTower?.(t.cell_id);
      d.onkeydown = (e) => { if (e.key === 'Enter') onTower?.(t.cell_id); };
      markers.current.push(labelled(new ml.Marker({ element: d, anchor: 'center' }), d).setLngLat([t.lon, t.lat]).addTo(m));
    }
    for (const r of rings) { const d = document.createElement('div'); d.className = 'ring-mk'; d.setAttribute('role', 'img'); d.setAttribute('aria-label', tr('map.meet')); d.dataset.label = tr('map.meet'); markers.current.push(labelled(new ml.Marker({ element: d }), d).setLngLat([r.lon, r.lat]).addTo(m)); }
    const renderStops = (arr: MapStop[], cmp: boolean) => {
      const byCell = new Map<string, MapStop[]>();
      for (const s of arr) {
        const list = byCell.get(s.cell);
        if (list) list.push(s); else byCell.set(s.cell, [s]);
      }
      const compact = arr.length > 30 || cmp;
      for (const list of byCell.values()) {
        const picked = compact
          ? [(!cmp && list.find((s) => s.n === current)) || list[0]]
          : list.filter((_, idx) => idx < 3 || list[idx].n === current);
        picked.forEach((s, idx) => {
          const isCur = !cmp && current === s.n;
          const d = document.createElement('button');
          d.className = `stop-mk ${cmp ? 'cmp' : ''} ${isCur ? 'cur' : ''}`;
          d.textContent = String(s.n);
          const allNums = list.length > 1 ? ` (${list.length} visits: #${list.slice(0, 6).map((x) => x.n).join(', #')}${list.length > 6 ? '...' : ''})` : '';
          d.title = `${s.label}${allNums}`;
          d.setAttribute('aria-label', `${cmp ? 'Comparison stop' : 'Stop'} ${s.n}, ${s.label}`);
          d.dataset.label = `${cmp ? 'Comparison stop' : 'Stop'} ${s.n}, ${s.label}`;
          d.dataset.annotatable = 'tower';
          d.dataset.anikRef = `tower:${s.cell}`;
          d.dataset.anikLabel = `#${s.n} ${s.label}`;
          d.dataset.selectorKey = `map-stop:${cmp ? 'cmp:' : ''}${s.cell}:${s.n}`;
          d.dataset.annotateLabel = `#${s.n} ${s.label} (${s.cell})`;
          const sc = citeToCitation(s.cite);
          if (sc) d.dataset.annotateCites = serializeCitations([sc]);
          if (isCur) d.style.zIndex = '4';
          d.onclick = () => !cmp && onStop?.(s.n);
          markers.current.push(labelled(new ml.Marker({ element: d, offset: [cmp ? -22 : idx * 18, -18 - idx * 6] }), d).setLngLat([s.lon, s.lat]).addTo(m));
        });
      }
    };
    for (const p of places) {
      const d = document.createElement('div');
      d.className = `place-mk ${p.kind}`; d.setAttribute('role', 'img'); d.setAttribute('aria-label', p.label); d.dataset.label = p.label; d.title = p.label;
      const pin = document.createElement('span'); pin.className = 'pin';
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = p.label;
      d.replaceChildren(pin, nm);
      markers.current.push(labelled(new ml.Marker({ element: d, anchor: 'bottom' }), d).setLngLat([p.lon, p.lat]).addTo(m));
    }
    renderStops(compare, true);
    renderStops(stops, false);
    const pts: [number, number][] = [
      ...towers.map((tw) => [tw.lat, tw.lon] as [number, number]),
      ...places.map((p) => [p.lat, p.lon] as [number, number]),
      ...stops.map((p) => [p.lat, p.lon] as [number, number]),
      ...compare.map((p) => [p.lat, p.lon] as [number, number]),
      ...paths.flatMap((p) => p.pts),
    ];
    if (fit && current == null) {
      if (pts.length > 1) {
        const b = new ml.LngLatBounds(); pts.forEach((p) => b.extend([p[1], p[0]]));
        m.fitBounds(b, { padding: { top: 56, bottom: 56, left: 56, right: 56 }, maxZoom: 14, duration: 0 });
      } else if (pts.length === 1) {
        m.jumpTo({ center: [pts[0][1], pts[0][0]], zoom: 13 });
      }
    }
  }, [ready, towers, stops, compare, rings, current, highlight, paths, labels, accentV, places]); // eslint-disable-line react-hooks/exhaustive-deps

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
        d.className = 'mover'; d.setAttribute('role', 'img'); d.style.background = v.tone === 'accent' ? 'var(--accent)' : 'var(--ink)';
        d.setAttribute('aria-label', v.label); d.dataset.label = v.label; d.title = v.label;
        mk = labelled(new ml.Marker({ element: d }), d).setLngLat([v.lon, v.lat]).addTo(m);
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

  const finishDrag = (box: { x0: number; y0: number; x1: number; y1: number }) => {
    setDragBox(null);
    const m = map.current;
    if (!m || !onAreaPicked) return;
    if (Math.abs(box.x1 - box.x0) < 8 || Math.abs(box.y1 - box.y0) < 8) return;
    const p1 = m.unproject([Math.min(box.x0, box.x1), Math.min(box.y0, box.y1)]);
    const p2 = m.unproject([Math.max(box.x0, box.x1), Math.max(box.y0, box.y1)]);
    const minLat = Math.min(p1.lat, p2.lat);
    const maxLat = Math.max(p1.lat, p2.lat);
    const minLon = Math.min(p1.lng, p2.lng);
    const maxLon = Math.max(p1.lng, p2.lng);
    const cells = towers.filter((tw) => tw.lat >= minLat && tw.lat <= maxLat && tw.lon >= minLon && tw.lon <= maxLon).map((tw) => tw.cell_id);
    onAreaPicked({ bounds: [minLat, minLon, maxLat, maxLon], cells });
  };

  return (
    <div className="mapbox" style={{ height }}>
      <div ref={el} style={{ position: 'absolute', inset: 0 }} aria-label={t('map.label')} />
      {drawAreaMode && (
        <div
          className="map-draw-layer"
          onPointerDown={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            setDragBox({ x0: x, y0: y, x1: x, y1: y });
          }}
          onPointerMove={(e) => {
            if (!dragBox) return;
            const rect = e.currentTarget.getBoundingClientRect();
            setDragBox({ ...dragBox, x1: e.clientX - rect.left, y1: e.clientY - rect.top });
          }}
          onPointerUp={(e) => {
            if (!dragBox) return;
            const rect = e.currentTarget.getBoundingClientRect();
            finishDrag({ ...dragBox, x1: e.clientX - rect.left, y1: e.clientY - rect.top });
          }}
        >
          {dragBox && (
            <div
              className="map-draw-rect"
              style={{
                left: Math.min(dragBox.x0, dragBox.x1),
                top: Math.min(dragBox.y0, dragBox.y1),
                width: Math.abs(dragBox.x1 - dragBox.x0),
                height: Math.abs(dragBox.y1 - dragBox.y0),
              }}
            />
          )}
        </div>
      )}
      <div className="map-caveat" title={t('map.wedge')}>{t('map.caveat')}</div>
      {base && !base.tiles && <div className="map-banner" role="status">{t('map.noTiles')}</div>}
      {base && base.tiles && !base.fonts && <div className="map-banner" role="status">{t('map.noFonts')}</div>}
    </div>
  );
}
