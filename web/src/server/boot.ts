// Start of the page's data. Nothing about officers, roles or cases is built into the page: after sign-in (and on a
// reload of a signed-in page) the store is filled from the unit server with only what this officer may see. An
// officer whose role cannot read records gets case details but no operator files, so no call records.
// Training builds (ANIK_TRAINING_MODE) add the synthetic work of the demo case on top (ps03/seed, loaded on demand).
import { db, defaultPrefs, resetDb, UNIT } from './store';
import { markReady } from './core';
import { send, sendText } from './unit';
import { apiBase, apiHeaders } from '../lib/desktop';
import { saveStored, stored } from './session';
import { setAllowedRoutes } from '../routeAccess';
import { ist } from '../lib/format';
import type { Officer, Role } from './types';

export interface Me { officer: { id: string; name: string; rank: string; designation: string }; roles: Role[]; cases: string[]; routes: string[]; training: boolean; legacy?: boolean }
export interface ServerCase {
  id: string; title: string; fir: string; ps: string; crime_head: string; status: string; severity?: string; created: string; description: string; complainant_ref?: string;
  instructions?: string; handover?: { at: string; label: string; site: string }; members: [string, string][]; subjects: [string, string, string, string][]; records: boolean; lead?: string;
  authority?: { id: string; kind: string; ref: string; date: string; authorised_by: string; from: string; to: string; types: string[]; purpose: string };
}
export interface ServerFile { name: string; path: string; text: string; sha256: string }

/** '2026-09-26T12:00' (IST) as the page's time value. */
export const at = (s: string) => { const m = s.match(/(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/); return m ? ist(+m[1], +m[2], +m[3], +m[4], +m[5]) : 0; };

const toOfficer = (d: { id: string; name: string; rank: string; designation: string; roles: Role[] }): Officer => ({
  id: d.id, name: d.name, rank: d.rank, designation: d.designation, phone: '', email: '', postings: [{ unitId: UNIT, roles: d.roles }],
  mfa: [{ id: 'D-' + d.id.slice(-4), kind: 'Authenticator app', name: 'Authenticator', addedAt: 0 }], prefs: defaultPrefs(), failed: [], mfaFails: 0, history: [],
  signature: `${d.rank} ${d.name.replace(/^\S+ /, '')}\n${d.designation}`,
});

const folder = (req: string, op: string) => `${req === 'cell' ? '05_tower_dump' : '02_cdr'}/${/airtel/i.test(op) ? 'airtel' : /jio/i.test(op) ? 'jio' : 'vi'}`;

/** The operator files of a case the officer may read records of, through the unit server. */
async function filesOf(caseId: string): Promise<ServerFile[]> {
  const l = await send<{ name: string; sha256: string; operator: string; req: string }[]>(`/api/cases/${encodeURIComponent(caseId)}/originals`);
  if (!l.ok) return [];
  const out = await Promise.all(l.data.map(async (f) => {
    const text = await sendText(`/api/cases/${encodeURIComponent(caseId)}/originals/${f.sha256}/text`);
    if (text == null) return null;
    let op = f.operator, req = f.req;
    if (!op) { const { detect } = await import('./ps03/parse'); const d = detect(text); op = d?.operator || ''; req = d?.req || ''; }
    return { name: f.name, path: `${folder(req, op)}/${f.name}`, text, sha256: f.sha256 };
  }));
  return out.filter((x): x is ServerFile => !!x);
}

export async function hydrate(): Promise<Me | null> {
  const me = await send<Me>('/api/me');
  if (!me.ok) { if (!/not reachable/.test(me.error)) saveStored(null); setAllowedRoutes(null); return null; }
  const dir = await send<{ id: string; name: string; rank: string; designation: string; roles: Role[] }[]>('/api/directory');
  resetDb();
  db.officers = dir.ok ? dir.data.map(toOfficer) : [toOfficer({ ...me.data.officer, roles: me.data.roles })];
  setAllowedRoutes(me.data.routes, me.data.legacy !== false);
  const cases = await send<ServerCase[]>('/api/cases');
  const list = cases.ok ? cases.data : [];
  const cell = await sendText('/api/reference-files/cell_master.csv');
  const lrn = await sendText('/api/reference-files/lrn_operator_codes.csv');
  const demo = list.find((c) => c.id === 'CR-2026-0214');
  if (__ANIK_TRAINING__ && demo?.records && cell && lrn) {
    const files = await filesOf(demo.id);
    const { seedPs03 } = await import('./ps03/seed');
    await seedPs03({ files: [{ path: '04_reference/cell_master.csv', name: 'cell_master.csv', text: cell }, { path: '04_reference/lrn_operator_codes.csv', name: 'lrn_operator_codes.csv', text: lrn },
      ...files.map((f) => ({ path: f.path, name: f.name, text: f.text, manifest: { records: 0, sha256: f.sha256, type: '', description: '' } }))] });
  } else {
    const { loadServerCases } = await import('./serverCases');
    await loadServerCases(me.data.officer.id, list, filesOf, cell, lrn);
  }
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
