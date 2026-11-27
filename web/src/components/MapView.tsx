// Offline map: MapLibre GL with a base layer served by the unit server (public/tiles). No external map service.
import { useEffect, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Map as MLMap, Marker } from 'maplibre-gl';

export interface MapTower { cell_id: string; area: string; lat: number; lon: number }
export interface MapStop { n: number; lat: number; lon: number; label: string; cell: string }
export interface MapProps {
  towers: MapTower[]; stops?: MapStop[]; compare?: MapStop[]; rings?: { lat: number; lon: number }[]; current?: number | null;
  onStop?: (n: number) => void; onTower?: (cell: string) => void; center?: [number, number]; zoom?: number; height?: number; highlight?: string | null;
}
export const CAVEAT = 'Tower shows approximate coverage area, not an exact position';

export default function MapView({ towers, stops = [], compare = [], rings = [], current, onStop, onTower, center, zoom = 11.3, height = 520, highlight }: MapProps) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  const libRef = useRef<typeof import('maplibre-gl') | null>(null);
  useEffect(() => {
    let dead = false;
    import('maplibre-gl').then((ml) => {
      if (dead || !el.current) return;
      libRef.current = ml;
      const m = new ml.Map({
        container: el.current, attributionControl: false, center: center ? [center[1], center[0]] : [75.8, 26.88], zoom, maxZoom: 15, minZoom: 9,
        style: { version: 8, sources: { base: { type: 'geojson', data: '/tiles/jaipur-base.geojson' } }, layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': '#f1ebdf' } },
          { id: 'boundary', type: 'line', source: 'base', filter: ['==', ['get', 'kind'], 'boundary'], paint: { 'line-color': 'rgba(22,22,22,.35)', 'line-width': 1, 'line-dasharray': [4, 3] } },
          { id: 'water', type: 'fill', source: 'base', filter: ['==', ['get', 'kind'], 'water'], paint: { 'fill-color': 'rgba(22,22,22,.10)' } },
          { id: 'area', type: 'fill', source: 'base', filter: ['==', ['get', 'kind'], 'area'], paint: { 'fill-color': 'rgba(22,22,22,.05)', 'fill-outline-color': 'rgba(22,22,22,.3)' } },
          { id: 'roads-case', type: 'line', source: 'base', filter: ['==', ['get', 'kind'], 'road'], paint: { 'line-color': '#ffffff', 'line-width': 5 } },
          { id: 'roads', type: 'line', source: 'base', filter: ['==', ['get', 'kind'], 'road'], paint: { 'line-color': 'rgba(22,22,22,.28)', 'line-width': 1.5 } },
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
    markers.current.forEach((x) => x.remove());
    markers.current = [];
    const line = (id: string, pts: MapStop[], dashed: boolean) => {
      const data = { type: 'FeatureCollection' as const, features: pts.length > 1 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: pts.map((p) => [p.lon, p.lat]) } }] : [] };
      const src = m.getSource(id) as import('maplibre-gl').GeoJSONSource | undefined;
      if (src) src.setData(data); else {
        m.addSource(id, { type: 'geojson', data });
        m.addLayer({ id, type: 'line', source: id, paint: { 'line-color': dashed ? '#161616' : '#7a1630', 'line-width': dashed ? 2 : 3, ...(dashed ? { 'line-dasharray': [2, 2] } : {}) } });
      }
    };
    line('seq', stops, false);
    line('cmp', compare, true);
    for (const t of towers) {
      const d = document.createElement('div');
      d.className = 'tower-mk';
      d.setAttribute('role', 'button'); d.setAttribute('aria-label', `Tower ${t.area} ${t.cell_id}`); d.tabIndex = 0;
      d.innerHTML = `<span class="tri" style="${highlight === t.cell_id ? 'border-bottom-color:#7a1630;transform:scale(1.4)' : ''}"></span><span class="nm">${t.area}</span>`;
      d.onclick = () => onTower?.(t.cell_id);
      markers.current.push(new ml.Marker({ element: d, anchor: 'top' }).setLngLat([t.lon, t.lat]).addTo(m));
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
    const pts = [...stops, ...compare];
    if (pts.length > 1 && current == null) {
      const b = new ml.LngLatBounds(); pts.forEach((p) => b.extend([p.lon, p.lat]));
      m.fitBounds(b, { padding: 70, maxZoom: 13, duration: 0 });
    }
  }, [ready, towers, stops, compare, rings, current, highlight]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ready || current == null) return;
    const s = stops.find((x) => x.n === current);
    if (s) map.current?.easeTo({ center: [s.lon, s.lat], duration: 400 });
  }, [current, ready, stops]);
  useEffect(() => { if (ready && center) map.current?.jumpTo({ center: [center[1], center[0]], zoom }); }, [ready, center?.[0], center?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mapbox" style={{ height }}>
      <div ref={el} style={{ position: 'absolute', inset: 0 }} aria-label="Map of tower areas" />
      <div className="map-caveat">{CAVEAT}. Map data: unit server, simplified.</div>
    </div>
  );
}
