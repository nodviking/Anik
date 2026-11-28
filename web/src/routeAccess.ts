// Which pages the signed-in officer may open: route IDs from the unit server (GET /api/me), kept in memory only.
// The route-to-role table itself stays on the unit server (backend/app/auth/routes.py). The list is strict: a page
// not listed is not offered, even one open to every role.
import { useSyncExternalStore } from 'react';
import { matchPath } from 'react-router-dom';
import { ROUTES, type RouteDef } from './routeTable';

let allowed: Set<string> | null = null;
const listeners = new Set<() => void>();
export function setAllowedRoutes(ids: string[] | null) { allowed = ids ? new Set(ids) : null; listeners.forEach((f) => f()); }
export const onRoutesChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
/** Public routes always; the rest only when the unit server listed them. */
export const routeOk = (r: RouteDef) => r.roles === 'public' || !!allowed?.has(r.id);
export const routesKnown = () => allowed !== null;
/** Whether a link target (path, with or without a query) is a page this officer may open. A path that is not a page
 * of the route table (a removed page) is never offered. */
export function pathOk(to: string) {
  const p = to.split('?')[0];
  const r = ROUTES.find((x) => matchPath({ path: x.path, end: true }, p));
  return !!r && routeOk(r);
}
let version = 0;
onRoutesChange(() => { version++; });
/** Re-render when the route list changes (after sign-in or a reload). */
export function useRoutesVersion() { return useSyncExternalStore(onRoutesChange, () => version); }
