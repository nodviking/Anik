// Start of the page's data. Nothing about officers, roles or cases is built into the page: after sign-in (and on a
// reload of a signed-in page) the store is filled from the unit server with only what this officer may see. An
// officer whose role cannot read records gets case details but no subjects. Case data itself is read per page from
// the unit server's case store (lib/v5.ts).
import { db, defaultPrefs, resetDb, UNIT } from './store';
import { markReady } from './core';
import { send } from './unit';
import { apiBase, apiHeaders } from '../lib/desktop';
import { saveStored, stored } from './session';
import { setAllowedRoutes } from '../routeAccess';
import { ist } from '../lib/format';
import type { Officer, Role } from './types';

export interface Me { officer: { id: string; name: string; rank: string; designation: string }; roles: Role[]; cases: string[]; routes: string[]; training: boolean }
export interface ServerCase {
  id: string; title: string; fir: string; ps: string; crime_head: string; status: string; severity?: string; created: string; description: string; complainant_ref?: string;
  instructions?: string; handover?: { at: string; label: string; site: string }; members: [string, string][]; subjects: [string, string, string, string][]; records: boolean; lead?: string;
  authority?: { id: string; kind: string; ref: string; date: string; authorised_by: string; from: string; to: string; types: string[]; purpose: string };
}

/** '2026-09-26T12:00' (IST) as the page's time value. */
export const at = (s: string) => { const m = s.match(/(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/); return m ? ist(+m[1], +m[2], +m[3], +m[4], +m[5]) : 0; };

const toOfficer = (d: { id: string; name: string; rank: string; designation: string; roles: Role[] }): Officer => ({
  id: d.id, name: d.name, rank: d.rank, designation: d.designation, phone: '', email: '', postings: [{ unitId: UNIT, roles: d.roles }],
  mfa: [{ id: 'D-' + d.id.slice(-4), kind: 'Authenticator app', name: 'Authenticator', addedAt: 0 }], prefs: defaultPrefs(), failed: [], mfaFails: 0, history: [],
  signature: `${d.rank} ${d.name.replace(/^\S+ /, '')}\n${d.designation}`,
});

export async function hydrate(): Promise<Me | null> {
  const me = await send<Me>('/api/me');
  if (!me.ok) { if (!/not reachable/.test(me.error)) saveStored(null); setAllowedRoutes(null); return null; }
  const dir = await send<{ id: string; name: string; rank: string; designation: string; roles: Role[] }[]>('/api/directory');
  resetDb();
  db.officers = dir.ok ? dir.data.map(toOfficer) : [toOfficer({ ...me.data.officer, roles: me.data.roles })];
  setAllowedRoutes(me.data.routes);
  const cases = await send<ServerCase[]>('/api/cases');
  const list = cases.ok ? cases.data : [];
  const { loadServerCases } = await import('./serverCases');
  loadServerCases(me.data.officer.id, list);
  return me.data;
}

let booted = false;
/** Called once when the page loads: fills the store for a signed-in session, then the page renders. */
export function startBoot() {
  if (booted) return;
  booted = true;
  const s = stored();
  (s?.mfa ? hydrate().then(() => undefined) : s ? resume() : Promise.resolve()).catch((e) => console.error('Loading from the unit server failed', e)).finally(markReady);
}

/** A reload between the accepted code and the end of loading: the unit server already holds a full session while the
 * page still says "password only". Finish the sign-in from the server's word; a password-stage session stays as it is. */
async function resume() {
  const me = await fetch(apiBase() + '/api/me', { headers: apiHeaders() }).then((r) => r.ok).catch(() => false);
  if (!me) return;
  if (!(await hydrate())) return;
  const cur = stored();
  if (cur) saveStored({ ...cur, mfa: true, unitId: UNIT });
}
