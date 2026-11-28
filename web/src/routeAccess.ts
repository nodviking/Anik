// Which pages the signed-in officer may open: route IDs from the unit server (GET /api/me), kept in memory only.
// The route-to-role table itself stays on the unit server (backend/app/auth/routes.py).
import type { RouteDef } from './routeTable';

let allowed: Set<string> | null = null;
const listeners = new Set<() => void>();
export function setAllowedRoutes(ids: string[] | null) { allowed = ids ? new Set(ids) : null; listeners.forEach((f) => f()); }
export const onRoutesChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
/** Public and all-officer routes always; the rest only when the unit server listed them for this officer. */
export const routeOk = (r: RouteDef) => r.roles === 'public' || r.roles === 'all' || !!allowed?.has(r.id);
export const routesKnown = () => allowed !== null;
