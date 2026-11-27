// Session, roles and case access. The same checks run on every API call (server side in deployment,
// and again by PostgreSQL row-level security).
import { db, getCase } from './store';
import type { Case, Officer, Role, SessionInfo } from './types';
import { nowIst } from '../lib/format';

export interface Ctx { officer: Officer; unitId: string; roles: Role[]; readOnlyUnit: boolean; session: SessionInfo; mfaOk: boolean; locked: boolean }

const KEY = 'trinetra.session';
interface Stored { sid: string; officerId: string; unitId?: string; mfa: boolean; createdAt: number; locked?: boolean; intended?: string }

let current: Stored | null = null;
try { const raw = sessionStorage.getItem(KEY); if (raw) current = JSON.parse(raw); } catch { current = null; }

export function saveStored(s: Stored | null) {
  current = s;
  try { if (s) sessionStorage.setItem(KEY, JSON.stringify(s)); else sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
}
export const stored = () => current;

export class ApiError extends Error {
  constructor(public status: number, message: string, public ref = 'ERR-' + Math.floor(100000 + Math.random() * 899999)) { super(message); }
}

export function ctx(opts: { allowLocked?: boolean; allowNoMfa?: boolean } = {}): Ctx {
  if (!current) throw new ApiError(401, 'Sign in to continue.');
  const officer = db.officers.find((o) => o.id === current!.officerId);
  if (!officer || officer.disabled) throw new ApiError(401, 'Your session has ended.');
  if (!current.mfa && !opts.allowNoMfa) throw new ApiError(401, 'Complete the second factor.');
  if (current.locked && !opts.allowLocked) throw new ApiError(423, 'Screen locked.');
  if (Date.now() + 5.5 * 3600000 - current.createdAt > 8 * 3600000) throw new ApiError(401, 'The session expired after 8 hours.');
  const unitId = current.unitId || officer.postings[0].unitId;
  const posting = officer.postings.find((p) => p.unitId === unitId) || officer.postings[0];
  let session = db.sessionsLog.find((s) => s.id === current!.sid);
  if (!session) {
    session = { id: current.sid, officerId: officer.id, computer: 'STN-JPR-DESK-04', network: 'Cyber PS Jaipur LAN', createdAt: current.createdAt, lastSeen: nowIst(), unitId };
    db.sessionsLog.push(session);
  }
  if (session.ended) throw new ApiError(401, session.endReason || 'Your session has ended.');
  session.lastSeen = nowIst();
  return { officer, unitId, roles: posting.roles, readOnlyUnit: !!posting.readOnly, session, mfaOk: current.mfa, locked: !!current.locked };
}

export const hasRole = (c: Ctx, ...r: Role[]) => r.some((x) => c.roles.includes(x));

export function memberOf(c: Case, officerId: string) { return c.members.find((m) => m.officerId === officerId && !m.removed); }

export type CaseMode = 'edit' | 'read';
/** Case access: membership, or supervisor and auditor of the unit in read mode. Administrators need membership. */
export function caseAccess(cx: Ctx, caseId: string): { c: Case; mode: CaseMode; caseRole?: string } {
  const c = getCase(caseId);
  if (!c || c.unitId !== cx.unitId) throw new ApiError(403, 'You do not have access to this case.');
  const m = memberOf(c, cx.officer.id);
  const closed = c.status === 'Closed' || c.status === 'Archived';
  if (m) {
    const readOnly = closed || cx.readOnlyUnit || hasRole(cx, 'RV', 'AU') || m.caseRole === 'Reviewer';
    return { c, mode: readOnly ? 'read' : 'edit', caseRole: m.caseRole };
  }
  if (hasRole(cx, 'SV', 'AU')) return { c, mode: 'read' };
  throw new ApiError(403, 'You do not have access to this case.');
}

export function requireEdit(cx: Ctx, caseId: string) {
  const a = caseAccess(cx, caseId);
  if (a.mode !== 'edit') throw new ApiError(403, a.c.status === 'Closed' ? 'This case is closed and read-only.' : 'Your role in this case is read-only.');
  return a;
}
