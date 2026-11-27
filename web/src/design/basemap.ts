// The offline basemap: a Protomaps vector archive served by the unit server at /maps/corridor.pmtiles, read through
// the pmtiles:// protocol, with a light style whose colours all come from tokens.css. The accent is kept for case data.
import type { StyleSpecification, LayerSpecification } from 'maplibre-gl';
import { PMTiles, httpSource } from '../lib/pmtiles';
import { cssVar } from './colors';
import { apiBase } from '../lib/desktop';

// In the desktop app the basemap is served by the bundled unit server; in the browser by this origin.
export const TILES_URL = () => `${apiBase()}/maps/corridor.pmtiles`;
const FONT_PROBE = () => `${apiBase()}/maps/fonts/Noto Sans Regular/0-255.pbf`;

export interface BasemapStatus { tiles: boolean; fonts: boolean; maxZoom: number; bounds?: [number, number, number, number] }
let status: Promise<BasemapStatus> | null = null;
let archive: PMTiles | null = null;

async function exists(url: string): Promise<boolean> {
  try {
    const r = await fetch(url, { headers: { Range: 'bytes=0-15' } });
    if (!r.ok) return false;
    // The dev server answers unknown paths with index.html; a real file is never HTML.
    return !(r.headers.get('content-type') || '').includes('text/html');
  } catch { return false; }
}

/** Whether the archive and fonts are installed. Checked once per page load. */
export function basemapStatus(): Promise<BasemapStatus> {
  if (!status) status = (async () => {
    const [tiles, fonts] = await Promise.all([exists(TILES_URL()), exists(FONT_PROBE())]);
    if (!tiles) return { tiles, fonts, maxZoom: 15 };
    archive = new PMTiles(httpSource(TILES_URL()));
    try { const h = await archive.getHeader(); return { tiles, fonts, maxZoom: h.maxZoom, bounds: h.bounds }; }
    catch { return { tiles: false, fonts, maxZoom: 15 }; }
  })();
  return status;
}

let registered = false;
/** Hands tiles from the archive to MapLibre. Safe to call more than once. */
export function registerPmtiles(ml: typeof import('maplibre-gl')) {
  if (registered) return;
  registered = true;
  ml.addProtocol('pmtiles', async (params) => {
    const m = params.url.match(/^pmtiles:\/\/[^/]+\/(\d+)\/(\d+)\/(\d+)/);
    if (!m || !archive) return { data: new Uint8Array() };
    const t = await archive.getTile(+m[1], +m[2], +m[3]);
    return { data: t ?? new Uint8Array() };
  });
}

/** Base style. With no archive: a plain background only, never generated shapes. */
export function baseStyle(s: BasemapStatus): StyleSpecification {
  const c = (n: string) => cssVar(n);
  const bg: LayerSpecification = { id: 'bg', type: 'background', paint: { 'background-color': c('--map-bg') } };
  if (!s.tiles) return { version: 8, sources: {}, layers: [bg] };
  const src = 'pm';
  const L = (id: string, layer: string, type: 'fill' | 'line', filter: unknown, paint: Record<string, unknown>, minzoom = 0): LayerSpecification =>
    ({ id, type, source: src, 'source-layer': layer, minzoom, ...(filter ? { filter } : {}), paint } as LayerSpecification);
  const kind = (...k: string[]) => ['in', ['get', 'kind'], ['literal', k]];
  const w = (a: number, b: number) => ['interpolate', ['exponential', 1.6], ['zoom'], 8, a, 16, b];
  const layers: LayerSpecification[] = [
    bg,
    L('earth', 'earth', 'fill', null, { 'fill-color': c('--map-earth') }),
    L('park', 'landuse', 'fill', kind('park', 'forest', 'wood', 'nature_reserve', 'grass', 'garden', 'golf_course'), { 'fill-color': c('--map-park') }),
    L('water', 'water', 'fill', null, { 'fill-color': c('--map-water') }),
    L('buildings', 'buildings', 'fill', null, { 'fill-color': c('--map-building'), 'fill-opacity': 0.8 }, 14),
    L('boundaries', 'boundaries', 'line', null, { 'line-color': c('--map-boundary'), 'line-width': 1, 'line-dasharray': [3, 2] }),
    L('roads-minor-case', 'roads', 'line', kind('minor_road', 'other'), { 'line-color': c('--map-road-case'), 'line-width': w(0.5, 9) }, 12),
    L('roads-major-case', 'roads', 'line', kind('major_road', 'medium_road'), { 'line-color': c('--map-road-case'), 'line-width': w(1, 13) }, 9),
    L('roads-highway-case', 'roads', 'line', kind('highway'), { 'line-color': c('--map-road-case'), 'line-width': w(1.6, 16) }),
    L('roads-minor', 'roads', 'line', kind('minor_road', 'other'), { 'line-color': c('--map-road'), 'line-width': w(0.3, 7) }, 12),
    L('roads-major', 'roads', 'line', kind('major_road', 'medium_road'), { 'line-color': c('--map-road'), 'line-width': w(0.6, 10.5) }, 9),
    L('roads-highway', 'roads', 'line', kind('highway'), { 'line-color': c('--map-highway'), 'line-width': w(1, 13) }),
  ];
  if (s.fonts) {
    const label = (id: string, layer: string, filter: unknown, size: number, minzoom: number, font = 'Noto Sans Regular'): LayerSpecification => ({
      id, type: 'symbol', source: src, 'source-layer': layer, minzoom, filter: filter as never,
      layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': [font], 'text-size': size, 'text-max-width': 8, ...(layer === 'roads' ? { 'symbol-placement': 'line' } : {}) },
      paint: { 'text-color': c('--ink-2'), 'text-halo-color': c('--map-earth'), 'text-halo-width': 1.5 },
    } as LayerSpecification);
    layers.push(
      label('road-labels', 'roads', kind('highway', 'major_road', 'medium_road'), 12, 13),
      label('neighbourhoods', 'places', kind('neighbourhood', 'macrohood'), 12, 12),
      label('localities', 'places', kind('locality'), 14, 7, 'Noto Sans Medium'),
    );
  }
  return {
    version: 8, ...(s.fonts ? { glyphs: `${apiBase()}/maps/fonts/{fontstack}/{range}.pbf` } : {}),
    sources: { [src]: { type: 'vector', tiles: ['pmtiles://corridor/{z}/{x}/{y}'], maxzoom: s.maxZoom, attribution: '© OpenStreetMap contributors' } },
    layers,
  };
}
