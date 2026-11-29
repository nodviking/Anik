// The page-context registry. Every page describes what it is showing as structured data: the route, the case, active
// filters, the rows on screen (by file and line) and anything the officer added or circled. A page can register extra
// context with usePageContext; the rest is read from the URL and from elements that carry data-anik-ref.
import { useEffect } from 'react';
import { ROUTES, type RouteDef } from '../routeTable';
import type { PContext, PItem } from './api';

export interface Chip { key: string; label: string }
type Extra = () => { label?: string; filters?: Record<string, string>; items?: PItem[] };
const reg = new Map<string, Extra>();

/** A page adds what the URL alone cannot say (for example the subject in view on the map). */
export function usePageContext(key: string, fn: Extra) {
  useEffect(() => { reg.set(key, fn); return () => { reg.delete(key); }; });
}

const FILTERS = ['number', 'from', 'to', 'night', 'tod', 'direction', 'service', 'tower', 'imei', 'subject', 'files', 'operator'] as const;

export function routeOf(path: string): RouteDef | undefined {
  let best: RouteDef | undefined;
  for (const r of ROUTES) {
    const rx = new RegExp('^' + r.path.replace(/:[A-Za-z]+/g, '[^/]+') + '$');
    if (rx.test(path) && (!best || r.path.length > best.path.length)) best = r;
  }
  return best;
}

export function caseOf(path: string): string | undefined {
  return path.match(/^\/cases\/(?!new(?:\/|$))([A-Za-z0-9_-]+)/)?.[1];
}

/** Rows whose element is at least partly on screen, as row:FILE:LINE refs (at most 50). */
export function visibleRows(): PItem[] {
  const out: PItem[] = [];
  document.querySelectorAll<HTMLElement>('main [data-anik-ref^="row:"]').forEach((el) => {
    if (out.length >= 50) return;
    const r = el.getBoundingClientRect();
    if (r.bottom > 0 && r.top < window.innerHeight && r.height > 0) out.push({ ref: el.dataset.anikRef!, label: el.dataset.anikLabel || '' });
  });
  return out;
}

export function collect(items: PItem[], hidden: string[]): { ctx: PContext & { visible?: PItem[] }; chips: Chip[] } {
  const path = location.pathname;
  const sp = new URLSearchParams(location.search);
  const route = routeOf(path);
  const filters: Record<string, string> = {};
  for (const k of FILTERS) { const v = sp.get(k); if (v) filters[k] = v; }
  let extraItems: PItem[] = [];
  for (const fn of reg.values()) {
    const x = fn();
    Object.assign(filters, x.filters || {});
    extraItems = extraItems.concat(x.items || []);
  }
  const chips: Chip[] = [];
  const useFilters = !hidden.includes('filters') && Object.keys(filters).length > 0;
  if (useFilters) chips.push({ key: 'filters', label: Object.entries(filters).map(([k, v]) => `${k} ${v}`).join(', ') });
  const vis = hidden.includes('visible') ? [] : visibleRows();
  if (vis.length) chips.push({ key: 'visible', label: String(vis.length) });
  return { ctx: { path, route: route?.id, filters: useFilters ? filters : {}, items: [...items, ...extraItems], visible: vis }, chips };
}

export function findRef(ref: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-anik-ref="${CSS.escape(ref)}"]`);
}

/** Scroll the page to an added item and flash it. */
export function flash(ref: string) {
  const el = findRef(ref);
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.remove('pr-flash');
  void el.offsetWidth;
  el.classList.add('pr-flash');
}
