// Which pages the signed-in officer may open: route IDs from the unit server (GET /api/me), kept in memory only.
// The route-to-role table itself stays on the unit server (backend/app/auth/routes.py). Without the old demo
// (ANIK_LEGACY_DEMO off on the unit server) the list is strict: a page not listed is not offered, even one open to
// every role.
import { useSyncExternalStore } from 'react';
import { matchPath } from 'react-router-dom';
import { ROUTES, type RouteDef } from './routeTable';

let allowed: Set<string> | null = null;
let strict = false;
const listeners = new Set<() => void>();
export function setAllowedRoutes(ids: string[] | null, legacy = true) { allowed = ids ? new Set(ids) : null; strict = !!ids && !legacy; listeners.forEach((f) => f()); }
export const onRoutesChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
/** Public routes always; all-officer routes unless the list is strict; the rest only when the unit server listed them. */
export const routeOk = (r: RouteDef) => r.roles === 'public' || (!strict && r.roles === 'all') || !!allowed?.has(r.id);
export const routesKnown = () => allowed !== null;
export const legacyOn = () => !strict;
/** Whether a link target (path, with or without a query) is a page this officer may open. */
export function pathOk(to: string) {
  const p = to.split('?')[0];
  const r = ROUTES.find((x) => matchPath({ path: x.path, end: true }, p));
  return !r || routeOk(r);
}
let version = 0;
onRoutesChange(() => { version++; });
/** Re-render when the route list changes (after sign-in or a reload). */
export function useRoutesVersion() { return useSyncExternalStore(onRoutesChange, () => version); }
