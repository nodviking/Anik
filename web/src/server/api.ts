// API surface, part 1 (PDF Chapter 41): auth, account, home, search, cases, legal, members, notes, tasks, settings.
import { db, DEFAULT_THRESHOLDS, getCase, nextId, officerName, touchData, UNIT } from './store';
import { audit, describe } from './audit';
import { ApiError, caseAccess, ctx, hasRole, memberOf, requireEdit, saveStored, stored } from './session';
import { addRecent, notify, now, rt } from './core';
import * as A from './analytics';
import type { Authority, Case, CaseRole, Note, Officer, Preferences, Role, Task, WidgetSlot } from './types';

export const homeDefault = (sv: boolean): WidgetSlot[] => [{ id: 'cases', size: 'W' }, { id: 'alerts', size: 'M' }, { id: 'continue', size: 'M' }, { id: 'security', size: 'M' }, { id: 'ai', size: 'M' }, ...(sv ? [{ id: 'pulse', size: 'M' } as WidgetSlot] : [])];
import { fmtDate, fmtMsisdn, toE164, digitsOnly } from '../lib/format';
import { sha256Text } from '../lib/sha256';
import { send } from './unit';
import { setBearer } from '../lib/desktop';
import { TRAINING } from '../lib/mode';
import { touchId } from '../lib/desktop';

// ---------- TOTP (RFC 6238), 30 second step, one step tolerance ----------
function secretFor(o: Officer) { return new TextEncoder().encode('ANIK-TRAINING-' + o.id); }
async function hotp(key: Uint8Array, counter: number): Promise<string> {
  const k = await crypto.subtle.importKey('raw', key as unknown as ArrayBuffer, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const msg = new ArrayBuffer(8);
  const dv = new DataView(msg);
  dv.setUint32(0, Math.floor(counter / 0x100000000));
  dv.setUint32(4, counter >>> 0);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, msg));
  const off = sig[19] & 0xf;
  const code = ((sig[off] & 0x7f) << 24) | (sig[off + 1] << 16) | (sig[off + 2] << 8) | sig[off + 3];
  return String(code % 1000000).padStart(6, '0');
}
const step = () => Math.floor(Date.now() / 30000);

export const auth = {
  async login(officerId: string, password: string) {
    // The unit server decides: password checked against its argon2 hash, a signed session cookie set (HttpOnly).
    const sr = await send<{ officer_id: string; methods: string[]; training: boolean; token?: string }>('/api/auth/login', { officer_id: officerId.trim().toUpperCase(), password });
    if (sr.ok) {
      if (sr.data.token) setBearer(sr.data.token);
      const o = db.officers.find((x) => x.id === sr.data.officer_id);
      if (!o) throw new ApiError(403, 'This account is not set up on this computer yet. Contact the unit administrator.');
      saveStored({ sid: nextId('S', 5), officerId: o.id, mfa: false, createdAt: now() });
      audit({ officer: o.id, route: 'A1', event: 'auth.login.server', object: o.id });
      return { officerId: o.id, methods: sr.data.methods, lastMethod: sr.data.methods[0], tempPassword: false, server: true };
    }
    if (!/not reachable/.test(sr.error)) throw new ApiError(/Too many/.test(sr.error) ? 423 : 401, sr.error);
    if (!TRAINING) throw new ApiError(503, 'The unit server is not reachable. Sign-in needs it; contact the unit administrator.');
    // Training builds only: offline sign-in on this computer, for practice without a unit server.
    const dev = db.devices.find((d) => d.id === 'STN-JPR-DESK-04');
    if (dev?.status === 'Revoked') { audit({ officer: officerId || 'unknown', route: 'A1', event: 'auth.device.refused', object: dev.id }); throw new ApiError(401, 'This computer\u2019s certificate was revoked. Use another registered station or contact the unit administrator.'); }
    return rt(() => {
      const id = officerId.trim().toUpperCase();
      const o = db.officers.find((x) => x.id === id);
      audit({ officer: id || 'unknown', route: 'A1', event: 'auth.login.attempt', object: id });
      const t = now();
      if (o?.lockedUntil && o.lockedUntil > t) throw new ApiError(423, 'Too many attempts. Try again after 15 minutes or contact your unit administrator.');
      if (o?.disabled) throw new ApiError(403, `This account is disabled (${o.disabled.reason}). Contact SI Amit Rathore, unit administrator, on +91 141 2600 690.`);
      if (!o || o.password !== password) {
        audit({ officer: id || 'unknown', route: 'A1', event: 'auth.login.failed', object: id, outcome: 'failed' });
        if (o) {
          o.failed = o.failed.filter((x) => t - x < 15 * 60000).concat(t);
          if (o.failed.length >= 5) {
            o.lockedUntil = t + 15 * 60000; o.failed = [];
            audit({ officer: id, route: 'A1', event: 'auth.account.locked', object: id });
            notify({ to: 'RJ-CYB-2690', category: 'System', text: `Account ${id} locked after 5 failed sign-in attempts.`, href: `/admin/users/${id}`, action: 'Open account', detail: 'Five wrong passwords in 15 minutes. The lock lifts after 15 minutes.' });
            throw new ApiError(423, 'Too many attempts. Try again after 15 minutes or contact your unit administrator.');
          }
        }
        throw new ApiError(401, 'Officer ID or password is not correct.');
      }
      o.failed = [];
      saveStored({ sid: nextId('S', 5), officerId: o.id, mfa: false, createdAt: now() });
      return { officerId: o.id, methods: o.mfa.map((d) => d.kind), lastMethod: o.mfa[0]?.kind, tempPassword: !!o.tempPassword };
    }, 300);
  },
  async verifyCode(code: string, trust: boolean) {
    const s = stored();
    if (!s) throw new ApiError(401, 'Sign in again.');
    const o = db.officers.find((x) => x.id === s.officerId)!;
    const sv = await send<{ token?: string }>('/api/auth/verify', { code: code.replace(/\s/g, '') });
    if (sv.ok) { if (sv.data.token) setBearer(sv.data.token); return rt(() => finishMfa(o, trust), 50); }
    if (!/not reachable/.test(sv.error)) {
      if (/Too many/.test(sv.error)) { saveStored(null); throw new ApiError(429, sv.error); }
      if (/Sign in again/.test(sv.error)) { saveStored(null); throw new ApiError(401, sv.error); }
      throw new ApiError(401, sv.error);
    }
    if (!TRAINING) throw new ApiError(503, 'The unit server is not reachable. Sign-in needs it.');
    const clean = code.replace(/\s/g, '');
    const key = secretFor(o);
    const okCodes = await Promise.all([step() - 1, step(), step() + 1].map((c) => hotp(key, c)));
    return rt(() => {
      if (!okCodes.includes(clean)) {
        o.mfaFails++;
        audit({ officer: o.id, route: 'A2', event: 'auth.mfa.failed', outcome: 'failed' });
        if (o.mfaFails >= 5) {
          o.mfaFails = 0; saveStored(null);
          notify({ to: 'RJ-CYB-2690', category: 'System', text: `Five wrong second-factor codes for ${o.id}.`, href: `/admin/users/${o.id}`, action: 'Open account', detail: 'Sign-in restarted at the first step.' });
          throw new ApiError(429, 'Too many wrong codes. Sign in again.');
        }
        throw new ApiError(401, 'This code has expired or is not correct. Enter the new code from your app.');
      }
      return finishMfa(o, trust);
    }, 200);
  },
  async verifyKey() {
    const s = stored();
    if (!s) throw new ApiError(401, 'Sign in again.');
    const o = db.officers.find((x) => x.id === s.officerId)!;
    return rt(() => finishMfa(o, false), 700);
  },
  /** Training mode only: the current code for the signed-in step, from the unit server (or this computer when offline). */
  async trainingCode() {
    if (!TRAINING) return '';
    const r = await send<{ code: string }>('/api/auth/training-code');
    if (r.ok) return r.data.code;
    const s = stored(); if (!s || !/not reachable/.test(r.error)) return '';
    const o = db.officers.find((x) => x.id === s.officerId)!; return hotp(secretFor(o), step());
  },
  async chooseUnit(unitId: string) {
    return rt(() => {
      const s = stored()!;
      saveStored({ ...s, unitId });
      const c = ctx();
      audit({ officer: c.officer.id, unit: unitId, route: 'A3', event: 'auth.unit.selected', object: unitId });
      return true;
    });
  },
  lock() {
    const s = stored();
    if (!s || s.locked) return;
    saveStored({ ...s, locked: true });
    audit({ officer: s.officerId, route: 'A4', event: 'auth.session.locked' });
  },
  /** Desktop app: unlock with Touch ID (or the macOS login password) through the shell's LocalAuthentication check. */
  async unlockWithDevice() {
    const ok = await touchId();
    return rt(() => {
      const s = stored();
      if (!s) throw new ApiError(401, 'Sign in again.');
      if (!ok) throw new ApiError(401, 'Touch ID did not confirm. Use your password.');
      saveStored({ ...s, locked: false });
      audit({ officer: s.officerId, route: 'A4', event: 'auth.session.unlocked', detail: 'Touch ID on this Mac' });
      return true;
    }, 50);
  },
  async unlock(password: string) {
    return rt(() => {
      const s = stored();
      if (!s) throw new ApiError(401, 'Sign in again.');
      const o = db.officers.find((x) => x.id === s.officerId)!;
      if (o.password !== password) throw new ApiError(401, 'The password is not correct.');
      saveStored({ ...s, locked: false });
      audit({ officer: o.id, route: 'A4', event: 'auth.session.unlocked' });
      return true;
    }, 200);
  },
  logout(reason = 'You signed out.') {
    void send('/api/auth/logout', {}); setBearer(null);
    const s = stored();
    if (s) {
      const sess = db.sessionsLog.find((x) => x.id === s.sid);
      if (sess) { sess.ended = now(); sess.endReason = reason; }
      audit({ officer: s.officerId, route: 'A6', event: 'auth.session.ended', detail: reason });
    }
    saveStored(null);
  },
  current() { try { return ctx({ allowLocked: true }); } catch { return null; } },
  pending() { return stored(); },
  setIntended(path: string) { const s = stored(); if (s) saveStored({ ...s, intended: path }); },
};

function finishMfa(o: Officer, trust: boolean) {
  const s = stored()!;
  o.mfaFails = 0;
  o.lastSignIn = now();
  if (o.mfa[0]) o.mfa[0].lastUsed = now();
  saveStored({ ...s, mfa: true, unitId: o.postings.length === 1 ? o.postings[0].unitId : undefined });
  audit({ officer: o.id, route: 'A2', event: 'auth.mfa.success' });
  audit({ officer: o.id, route: 'A2', event: 'auth.session.created', detail: trust ? 'computer trusted' : '' });
  db.sessionsLog.push({ id: s.sid, officerId: o.id, computer: 'STN-JPR-DESK-04', network: 'Cyber PS Jaipur LAN', createdAt: now(), lastSeen: now(), unitId: o.postings[0].unitId, mfaAt: now() });
  return { multiUnit: o.postings.length > 1, intended: s.intended, startPage: o.prefs.startPage };
}

// ---------- Account ----------
export const me = {
  profile: () => rt(() => {
    const c = ctx();
    const memberships = db.cases.filter((k) => memberOf(k, c.officer.id)).map((k) => ({ id: k.id, title: k.title, status: k.status, role: memberOf(k, c.officer.id)!.caseRole }));
    return { officer: c.officer, units: c.officer.postings.map((p) => ({ ...p, unit: db.units.find((u) => u.id === p.unitId)!, openCases: db.cases.filter((k) => k.unitId === p.unitId && k.status !== 'Closed' && (memberOf(k, c.officer.id) || p.roles.includes('SV'))).length })), memberships };
  }),
  requestChange: (text: string) => rt(() => {
    const c = ctx();
    notify({ to: 'RJ-CYB-2690', category: 'System', text: `${c.officer.name} requested a change to their profile.`, href: `/admin/users/${c.officer.id}`, action: 'Open account', detail: text });
    audit({ officer: c.officer.id, route: 'B5', event: 'account.change_requested', detail: text });
  }),
  sessions: () => rt(() => { const c = ctx(); return { current: c.session.id, list: db.sessionsLog.filter((s) => s.officerId === c.officer.id && !s.ended), devices: c.officer.mfa, needsReconfirm: now() - (c.session.mfaAt || c.session.createdAt) > 5 * 60000 }; }),
  changePassword: (current: string, next: string, signOutElsewhere: boolean) => rt(() => {
    const c = ctx();
    if (c.officer.password !== current) throw new ApiError(400, 'The current password is not correct.');
    if (next.length < 12) throw new ApiError(400, 'The new password needs at least 12 characters.');
    if (c.officer.passwordHistory.slice(-5).includes(next) || next === current) throw new ApiError(400, 'Choose a password you have not used in your last 5 changes.');
    c.officer.passwordHistory.push(c.officer.password); c.officer.password = next; c.officer.tempPassword = false;
    if (signOutElsewhere) db.sessionsLog.filter((s) => s.officerId === c.officer.id && s.id !== c.session.id && !s.ended).forEach((s) => { s.ended = now(); s.endReason = 'Signed out after a password change.'; });
    audit({ officer: c.officer.id, route: 'B6', event: 'account.password.changed' });
  }),
  addDevice: (kind: 'Authenticator app' | 'Security key', name: string) => rt(() => {
    const c = ctx();
    c.officer.mfa.push({ id: nextId('D', 4), kind, name: name || kind, addedAt: now() });
    audit({ officer: c.officer.id, route: 'B6', event: 'account.mfa.added', detail: kind });
  }),
  renameDevice: (id: string, name: string) => rt(() => { const c = ctx(); const d = c.officer.mfa.find((x) => x.id === id); if (d) d.name = name; }),
  removeDevice: (id: string) => rt(() => {
    const c = ctx();
    if (c.officer.mfa.length <= 1) throw new ApiError(400, 'At least one second-factor device must remain.');
    c.officer.mfa = c.officer.mfa.filter((d) => d.id !== id);
    audit({ officer: c.officer.id, route: 'B6', event: 'account.mfa.removed', object: id });
  }),
  endSession: (sid: string) => rt(() => {
    const c = ctx();
    const s = db.sessionsLog.find((x) => x.id === sid && x.officerId === c.officer.id);
    if (s) { s.ended = now(); s.endReason = 'You ended this session from Sign-in and security.'; }
    audit({ officer: c.officer.id, route: 'B6', event: 'auth.session.revoked', object: sid });
  }),
  endOthers: () => rt(() => {
    const c = ctx();
    db.sessionsLog.filter((s) => s.officerId === c.officer.id && s.id !== c.session.id && !s.ended).forEach((s) => { s.ended = now(); s.endReason = 'You ended this session from another computer.'; audit({ officer: c.officer.id, route: 'B6', event: 'auth.session.revoked', object: s.id }); });
  }),
  savePrefs: (p: Partial<Preferences>) => rt(() => {
    const c = ctx();
    if (p.notify && p.notify['Verification requested'] === 'Off') p.notify['Verification requested'] = 'Inbox';
    Object.assign(c.officer.prefs, p);
    audit({ officer: c.officer.id, route: 'B7', event: 'account.preferences.changed', detail: Object.keys(p).join(', ') });
    return c.officer.prefs;
  }, 20),
  messageAdmin: (subject: string, body: string, route: string) => rt(() => {
    const c = ctx();
    db.messages.push({ id: nextId('M', 4), from: c.officer.id, to: 'RJ-CYB-2690', at: now(), subject, body });
    notify({ to: 'RJ-CYB-2690', category: 'System', text: `${c.officer.name}: ${subject}`, href: '/admin', action: 'Open administration', detail: body });
    if (route === 'Q3') audit({ officer: c.officer.id, route: 'Q3', event: 'system.error', detail: subject });
  }),
};

// ---------- Home ----------
export const home = {
  dashboard: () => rt(() => {
    const c = ctx();
    const id = c.officer.id;
    audit({ officer: id, route: 'B1', event: 'ui.dashboard.view' });
    const myCases = db.cases.filter((k) => k.unitId === c.unitId && memberOf(k, id));
    const today = fmtDate(now());
    const attention = db.notifications.filter((n) => n.to === id && (n.category === 'Verification' || n.category === 'Review' || n.category === 'Data' || n.category === 'Requisition') && !n.read && n.dismissedOn !== today).slice(0, 6);
    const recents = db.recents.filter((r) => r.officerId === id).slice(0, 4);
    const openCases = myCases.filter((k) => k.status !== 'Closed' && k.status !== 'Archived').map((k) => ({ c: k, last: Math.max(k.members.reduce((a, m) => Math.max(a, m.lastOpened || 0), 0), ...db.audit.filter((e) => e.caseId === k.id).slice(-1).map((e) => e.at)), next: nextStepFor(k) })).sort((a, b) => b.last - a.last);
    const jobs = db.jobs.filter((j) => (!j.caseId || myCases.some((k) => k.id === j.caseId)) && j.status !== 'Done').slice(0, 5);
    const reqs = db.requisitions.filter((r) => myCases.some((k) => k.id === r.caseId) && r.status === 'Sent').map((r) => ({ r, days: Math.ceil(((r.due || 0) - now()) / 86400000) })).sort((a, b) => a.days - b.days);
    const drafts = db.cases.filter((k) => k.status === 'Draft' && k.createdBy === id);
    const alerts = db.alerts.filter((a) => a.status === 'Open' && myCases.some((k) => k.id === a.caseId)).sort((a, b) => b.at - a.at).slice(0, 5);
    const unit = db.cases.filter((k) => k.unitId === c.unitId);
    const pulse = hasRole(c, 'SV') ? { stages: [...['Draft', 'Active', 'Under review', 'Charge sheet filed', 'Closed'].map((st) => [st, unit.filter((k) => k.status === st).length] as [string, number])], severity: (['S1', 'S2', 'S3', 'S4'] as const).map((sv) => [sv, unit.filter((k) => k.severity === sv && k.status !== 'Closed' && k.status !== 'Archived').length] as [string, number]) } : null;
    const folders = [...openCases].sort((a, b) => b.last - a.last).map(({ c: k }) => folderOf(k));
    const layout = db.homeLayouts[id] || homeDefault(!!pulse);
    const unitName = db.units.find((u) => u.id === c.unitId)?.name || '';
    return { officer: c.officer, unitName, attention, recents, openCases, jobs, reqs, drafts, firstDay: !!c.officer.firstDay, alerts, pulse, folders, layout };
  }),
  saveLayout: (layout: WidgetSlot[]) => rt(() => { const c = ctx(); db.homeLayouts[c.officer.id] = layout; audit({ officer: c.officer.id, route: 'B1', event: 'ui.home.layout', detail: layout.filter((x) => !x.hidden).map((x) => `${x.id}:${x.size}`).join(' ') }); }, 10),
  resetLayout: () => rt(() => { const c = ctx(); delete db.homeLayouts[c.officer.id]; return homeDefault(hasRole(c, 'SV')); }, 10),
  dismissAttention: (nid: string) => rt(() => { const n = db.notifications.find((x) => x.id === nid); if (n) n.dismissedOn = fmtDate(now()); }),
};

export function nextStepFor(k: Case): string {
  const files = db.files.filter((f) => f.caseId === k.id);
  const unm = files.filter((f) => f.status === 'Needs mapping').length;
  if (!db.authorities.some((a) => a.caseId === k.id)) return 'Record the legal authority';
  if (!files.length) return 'Add evidence files';
  if (unm) return `${unm} file${unm > 1 ? 's' : ''} need${unm > 1 ? '' : 's'} column mapping`;
  const unv = db.findings.filter((f) => f.caseId === k.id && f.status === 'Unverified').length;
  if (unv) return `${unv} finding${unv > 1 ? 's' : ''} not verified`;
  const rep = db.reports.find((r) => r.caseId === k.id && (r.status === 'Draft' || r.status === 'Changes requested'));
  if (rep) return 'Report draft not reviewed';
  return 'Review analysis home';
}

// ---------- Inbox ----------
export const inbox = {
  list: (filter: string) => rt(() => {
    const c = ctx();
    const all = db.notifications.filter((n) => n.to === c.officer.id && n.at > now() - 180 * 86400000);
    const list = filter === 'unread' ? all.filter((n) => !n.read) : filter && filter !== 'all' ? all.filter((n) => n.category === filter) : all;
    const counts: Record<string, number> = { all: all.length, unread: all.filter((n) => !n.read).length };
    for (const n of all) counts[n.category] = (counts[n.category] || 0) + 1;
    return { list, counts };
  }, 30),
  unread: () => { try { const c = ctx(); return db.notifications.filter((n) => n.to === c.officer.id && !n.read).length; } catch { return 0; } },
  read: (id: string) => rt(() => { const c = ctx(); const n = db.notifications.find((x) => x.id === id && x.to === c.officer.id); if (n && !n.read) { n.read = true; audit({ officer: c.officer.id, route: 'B2', event: 'notify.read', object: id }); } return n; }, 20),
  act: (id: string) => rt(() => { const c = ctx(); audit({ officer: c.officer.id, route: 'B2', event: 'notify.action', object: id }); }, 10),
  markAll: (ids: string[]) => rt(() => { const c = ctx(); db.notifications.filter((n) => ids.includes(n.id) && n.to === c.officer.id).forEach((n) => (n.read = true)); audit({ officer: c.officer.id, route: 'B2', event: 'notify.read', detail: `${ids.length} marked read` }); }),
};

// ---------- Tasks ----------
export const tasks = {
  mine: (due: string, done: boolean) => rt(() => {
    const c = ctx();
    const t = now();
    let list = db.tasks.filter((x) => x.assignee === c.officer.id && !!x.done === done);
    if (due === 'overdue') list = list.filter((x) => x.due < t);
    if (due === 'today') list = list.filter((x) => fmtDate(x.due) === fmtDate(t));
    if (due === 'this-week') list = list.filter((x) => x.due < t + 7 * 86400000);
    list.sort((a, b) => a.due - b.due);
    const overdue = db.tasks.filter((x) => x.assignee === c.officer.id && !x.done && x.due < t).length;
    return { list, overdue, cases: db.cases.filter((k) => memberOf(k, c.officer.id) && k.status !== 'Closed') };
  }),
  forCase: (caseId: string) => rt(() => { const c = ctx(); caseAccess(c, caseId); return db.tasks.filter((x) => x.caseId === caseId); }),
  create: (t: Omit<Task, 'id' | 'createdBy' | 'createdAt' | 'source'> & { source?: string }, route = 'B3') => rt(() => {
    const c = ctx();
    const k = getCase(t.caseId);
    if (!k) throw new ApiError(400, 'Choose a case.');
    requireEdit(c, t.caseId);
    if (!memberOf(k, t.assignee)) throw new ApiError(400, 'A task can only be assigned to a member of the case.');
    const task: Task = { ...t, id: nextId('T', 3), createdBy: c.officer.id, createdAt: now(), source: t.source || (hasRole(c, 'SV') ? 'Supervisor' : 'Self') };
    db.tasks.push(task);
    if (t.assignee !== c.officer.id) notify({ to: t.assignee, category: 'Task', caseId: t.caseId, text: `Task: ${t.title}, due ${fmtDate(t.due)}.`, href: `/cases/${t.caseId}/tasks`, action: 'Open tasks', detail: `Assigned by ${c.officer.name}.` });
    audit({ officer: c.officer.id, caseId: t.caseId, route, event: 'task.created', object: task.id, detail: t.title });
    return task;
  }),
  complete: (id: string, outcome: string, route = 'B3') => rt(() => {
    const c = ctx();
    const t = db.tasks.find((x) => x.id === id)!;
    if (t.assignee !== c.officer.id && !hasRole(c, 'SV')) throw new ApiError(403, 'Only the assignee can complete this task.');
    t.done = { at: now(), by: c.officer.id, outcome };
    audit({ officer: c.officer.id, caseId: t.caseId, route, event: 'task.completed', object: id, detail: outcome });
  }),
  reassign: (id: string, to: string) => rt(() => {
    const c = ctx();
    const t = db.tasks.find((x) => x.id === id)!;
    if (!memberOf(getCase(t.caseId)!, to)) throw new ApiError(400, 'A task can only be assigned to a member of the case.');
    const from = t.assignee; t.assignee = to;
    for (const o of [from, to]) notify({ to: o, category: 'Task', caseId: t.caseId, text: `Task reassigned: ${t.title}, due ${fmtDate(t.due)}.`, href: `/cases/${t.caseId}/tasks`, action: 'Open tasks', detail: `Now with ${officerName(to)}.` });
    audit({ officer: c.officer.id, caseId: t.caseId, route: 'B3', event: 'task.reassigned', object: id, detail: `${from} to ${to}` });
  }),
  changeDue: (id: string, due: number) => rt(() => {
    const c = ctx();
    const t = db.tasks.find((x) => x.id === id)!;
    t.due = due;
    for (const o of new Set([t.assignee, t.createdBy])) if (o !== c.officer.id) notify({ to: o, category: 'Task', caseId: t.caseId, text: `Task: ${t.title}, due ${fmtDate(due)}.`, href: `/cases/${t.caseId}/tasks`, action: 'Open tasks', detail: `Due date changed by ${c.officer.name}.` });
  }),
};

// ---------- Global search (B4) ----------
export type SearchType = 'number' | 'imei' | 'ip' | 'case' | 'person' | 'tower';
export function recogniseType(q: string): SearchType {
  const t = q.trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(t) || /:/.test(t) && /^[0-9a-f:]+$/i.test(t)) return 'ip';
  if (/^(CR|RC)-?\d{4}-?\d{3,4}$/i.test(t) || /^\d{3,4}\/\d{4}$/.test(t)) return 'case';
  if (/^[A-Z]{2}-[A-Z]{3}-\d{4}$/i.test(t)) return 'tower';
  const d = digitsOnly(t);
  if (d.length === 15 && !t.startsWith('+')) return 'imei';
  if (d.length >= 6 && d.length <= 13 && /^[\d\s+()-]+$/.test(t)) return 'number';
  return 'person';
}
export const search = {
  run: (q: string, forced?: SearchType, unitWideReason?: string) => rt(() => {
    const c = ctx();
    const type = forced || recogniseType(q);
    audit({ officer: c.officer.id, route: 'B4', event: 'search.query', detail: `${type}: ${q}${unitWideReason ? ' (unit-wide: ' + unitWideReason + ')' : ''}` });
    const visible = (k: Case) => k.unitId === c.unitId && (memberOf(k, c.officer.id) || hasRole(c, 'SV'));
    const groups: { kind: string; items: { title: string; sub: string; href: string; why: string }[] }[] = [];
    let restricted = 0;
    let normalised = q.trim();
    if (type === 'number') {
      const d = digitsOnly(q);
      if (d.length < 6) return { type, normalised, groups, restricted, error: 'Partial numbers need at least 6 digits.' };
      const e = toE164(q);
      normalised = e ? fmtMsisdn(e) : d;
      const byCase = new Map<string, number>();
      for (const r of db.records) if (r.b_party.replace(/\D/g, '').includes(d.slice(-10)) || r.a_party.replace(/\D/g, '').includes(d.slice(-10))) byCase.set(r.case_id, (byCase.get(r.case_id) || 0) + 1);
      const items = [];
      for (const [cid, n] of byCase) {
        const k = getCase(cid)!;
        if (!k.crossCase && !memberOf(k, c.officer.id)) continue;
        if (visible(k)) {
          const subj = A.subjectsOf(cid).find((s) => digitsOnly(s.number).endsWith(d.slice(-10)));
          items.push({ title: `${k.id} ${k.title}`, sub: k.status, href: e ? `/cases/${cid}/numbers/${digitsOnly(e)}` : `/cases/${cid}`, why: subj ? `subject ${subj.letter} in this case` : `number appears ${n} times as B-party` });
        } else restricted++;
      }
      if (items.length) groups.push({ kind: 'Cases', items });
      if (e) groups.push({ kind: 'Lookup', items: [{ title: `Number lookup ${fmtMsisdn(e)}`, sub: 'Across cases you may see', href: `/lookup/number/${digitsOnly(e)}`, why: 'L1' }] });
      const people = db.persons.filter((p) => p.numbers.some((n) => n.endsWith(d.slice(-10))));
      void people;
    } else if (type === 'imei') {
      const d = digitsOnly(q);
      const byCase = new Map<string, number>();
      for (const r of db.records) if (r.imei === d) byCase.set(r.case_id, (byCase.get(r.case_id) || 0) + 1);
      const items = [];
      for (const [cid, n] of byCase) { const k = getCase(cid)!; if (visible(k)) items.push({ title: `${k.id} ${k.title}`, sub: k.status, href: `/cases/${cid}/devices/${d}`, why: `IMEI in ${n} records` }); else restricted++; }
      if (items.length) groups.push({ kind: 'Cases', items });
      groups.push({ kind: 'Lookup', items: [{ title: `IMEI lookup ${d}`, sub: 'Across cases you may see', href: `/lookup/imei/${d}`, why: 'L2' }] });
    } else if (type === 'ip') {
      const byCase = new Map<string, number>();
      for (const s of db.sessions) if (s.public_ip === q.trim()) { const f = db.files.find((x) => x.id === s.file_id)!; byCase.set(f.caseId, (byCase.get(f.caseId) || 0) + 1); }
      const items = [];
      for (const [cid, n] of byCase) { const k = getCase(cid)!; if (visible(k)) items.push({ title: `${k.id} ${k.title}`, sub: k.status, href: `/cases/${cid}/analysis/ipdr?ip=${q.trim()}`, why: `${n} IPDR sessions on this address` }); else restricted++; }
      if (items.length) groups.push({ kind: 'Cases', items });
      groups.push({ kind: 'Lookup', items: [{ title: `IP address lookup ${q.trim()}`, sub: 'Shared addresses need port and time', href: `/lookup/ip/${q.trim()}`, why: 'L3' }] });
    } else if (type === 'case') {
      const t = q.trim().toUpperCase();
      const items = [];
      for (const k of db.cases.filter((x) => x.id.includes(t) || x.fir.includes(q.trim()))) { if (visible(k)) items.push({ title: `${k.id} ${k.title}`, sub: `FIR ${k.fir}, ${k.status}`, href: `/cases/${k.id}`, why: k.id.includes(t) ? 'case number' : 'FIR number' }); else restricted++; }
      if (items.length) groups.push({ kind: 'Cases', items });
    } else if (type === 'tower') {
      const t = db.towers.find((x) => x.cell_id === q.trim().toUpperCase());
      if (t) groups.push({ kind: 'Towers', items: [{ title: `${t.cell_id} ${t.area}`, sub: t.operator, href: `/reference/towers?cell=${t.cell_id}`, why: 'cell ID' }] });
      const items = [];
      for (const k of db.cases.filter((x) => db.records.some((r) => r.case_id === x.id && r.cell_first === q.trim().toUpperCase()))) if (visible(k)) items.push({ title: `${k.id} ${k.title}`, sub: k.status, href: `/cases/${k.id}/analysis/towers/${q.trim().toUpperCase()}`, why: 'records at this tower' }); else restricted++;
      if (items.length) groups.push({ kind: 'Cases', items });
    } else {
      const w = q.trim().toLowerCase();
      const items = [];
      for (const k of db.cases.filter((x) => x.title.toLowerCase().includes(w) || officerName(x.members.find((m) => m.caseRole === 'Lead IO')?.officerId).toLowerCase().includes(w))) { if (visible(k)) items.push({ title: `${k.id} ${k.title}`, sub: k.status, href: `/cases/${k.id}`, why: k.title.toLowerCase().includes(w) ? 'title words' : 'IO name' }); else restricted++; }
      if (items.length) groups.push({ kind: 'Cases', items });
      const off = db.officers.filter((o) => o.name.toLowerCase().includes(w));
      if (off.length && hasRole(c, 'AD')) groups.push({ kind: 'People', items: off.map((o) => ({ title: o.name, sub: o.designation, href: `/admin/users/${o.id}`, why: 'officer name' })) });
      const subj = db.subjects.filter((s) => (s.personName || '').toLowerCase().includes(w) && visible(getCase(s.caseId)!));
      if (subj.length) groups.push({ kind: 'People', items: subj.map((s) => ({ title: s.personName!, sub: `Subject ${s.letter} in ${s.caseId}`, href: `/cases/${s.caseId}/subjects/${s.letter}`, why: 'subject name' })) });
    }
    return { type, normalised, groups, restricted };
  }),
  requestAccess: (caseHint: string, reason: string) => rt(() => {
    const c = ctx();
    const k = db.cases.find((x) => x.id === caseHint);
    audit({ officer: c.officer.id, route: 'B4', event: 'search.access_request', object: caseHint, detail: reason });
    if (k) { const lead = k.members.find((m) => m.caseRole === 'Lead IO')!.officerId; for (const to of [lead, 'RJ-CYB-1102']) notify({ to, category: 'Case', caseId: k.id, text: `${c.officer.name} requested access to ${k.id}: ${reason}`, href: `/cases/${k.id}/members`, action: 'Open members', detail: reason }); }
  }),
};

// ---------- Cases ----------
export const cases = {
  /** The Library panel: cases by crime head and by status, and the officer's collections. */
  library: () => rt(() => {
    const c = ctx();
    const list = db.cases.filter((k) => k.unitId === c.unitId && (memberOf(k, c.officer.id) || hasRole(c, 'SV', 'AU')));
    const count = (xs: string[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
    return {
      total: list.length, heads: count(list.map((k) => k.crimeHead)), statuses: count(list.map((k) => k.status)),
      collections: db.collections.filter((x) => x.by === c.officer.id).map((x) => ({ id: x.id, name: x.name, n: x.caseIds.filter((id) => list.some((k) => k.id === id)).length })),
    };
  }, 20),
  addCollection: (name: string) => rt(() => {
    const c = ctx(); const n = name.trim();
    if (!n) throw new ApiError(400, 'Give the collection a name.');
    const col = { id: nextId('COL', 2), name: n, by: c.officer.id, unitId: c.unitId, caseIds: [] as string[] };
    db.collections.push(col); audit({ officer: c.officer.id, route: 'C1', event: 'case.collection.created', object: col.id, detail: n });
    return col;
  }, 20),
  toCollection: (colId: string, caseId: string) => rt(() => {
    const c = ctx(); caseAccess(c, caseId);
    const col = db.collections.find((x) => x.id === colId && x.by === c.officer.id);
    if (!col) throw new ApiError(404, 'Collection not found.');
    if (!col.caseIds.includes(caseId)) col.caseIds.push(caseId);
    audit({ officer: c.officer.id, caseId, route: 'C1', event: 'case.collection.added', object: colId });
  }, 10),
  counts: () => rt(() => {
    const c = ctx();
    const list = db.cases.filter((k) => k.unitId === c.unitId && (memberOf(k, c.officer.id) || hasRole(c, 'SV', 'AU')));
    return { all: list.filter((k) => k.status !== 'Closed' && k.status !== 'Archived').length, mine: list.filter((k) => memberOf(k, c.officer.id) && k.status !== 'Closed' && k.status !== 'Archived').length, review: list.filter((k) => k.status === 'Under review' || k.status === 'Charge sheet filed').length, closed: list.filter((k) => k.status === 'Closed' || k.status === 'Archived').length };
  }, 5),
  list: (p: { status?: string; io?: string; head?: string; q?: string; f?: string; collection?: string; shared?: boolean; st?: string }) => rt(() => {
    const c = ctx();
    audit({ officer: c.officer.id, route: 'C1', event: 'case.list.view' });
    let list = db.cases.filter((k) => k.unitId === c.unitId && (memberOf(k, c.officer.id) || hasRole(c, 'SV', 'AU')));
    if (p.f === 'mine') list = list.filter((k) => memberOf(k, c.officer.id) && k.status !== 'Closed' && k.status !== 'Archived');
    else if (p.f === 'review') list = list.filter((k) => k.status === 'Under review' || k.status === 'Charge sheet filed');
    else if (p.f === 'closed') list = list.filter((k) => k.status === 'Closed' || k.status === 'Archived');
    else if (p.f === 'all') list = list.filter((k) => k.status !== 'Closed' && k.status !== 'Archived');
    if (p.status === 'active') list = list.filter((k) => k.status === 'Active' || k.status === 'Draft');
    else if (p.status === 'review') list = list.filter((k) => k.status === 'Under review' || k.status === 'Charge sheet filed');
    else if (p.status === 'closed') list = list.filter((k) => k.status === 'Closed');
    else if (p.status === 'archived') list = list.filter((k) => k.status === 'Archived');
    if (p.io) list = list.filter((k) => k.members.some((m) => m.caseRole === 'Lead IO' && m.officerId === p.io));
    if (p.head) list = list.filter((k) => k.crimeHead === p.head);
    if (p.q) { const w = p.q.toLowerCase(); list = list.filter((k) => k.id.toLowerCase().includes(w) || k.fir.includes(w) || k.title.toLowerCase().includes(w) || officerName(lead(k)).toLowerCase().includes(w)); }
    if (p.st) list = list.filter((k) => k.status === p.st);
    if (p.collection) { const col = db.collections.find((x) => x.id === p.collection); list = list.filter((k) => col?.caseIds.includes(k.id)); }
    if (p.shared) list = list.filter((k) => lead(k) !== c.officer.id);
    return list.map((k) => ({ c: k, io: officerName(lead(k)), lastActivity: Math.max(k.createdAt, ...db.audit.filter((e) => e.caseId === k.id).map((e) => e.at)), member: !!memberOf(k, c.officer.id), folder: folderOf(k) }));
  }),
  exportList: (n: number) => { const c = ctx(); audit({ officer: c.officer.id, route: 'C1', event: 'case.list.export', detail: `${n} rows` }); },
  saveDraft: (draft: Partial<Case> & { id?: string; authority?: Partial<Authority>; members?: Case['members']; step: number }) => rt(() => {
    const c = ctx();
    if (!hasRole(c, 'IO', 'SV')) throw new ApiError(403, 'Only investigating officers and supervisors can open cases.');
    let k = draft.id ? getCase(draft.id) : undefined;
    if (!k) {
      const n = Math.max(...db.cases.filter((x) => x.id.startsWith('CR-2026-')).map((x) => +x.id.slice(-4))) + 1;
      k = { id: `CR-2026-${String(n).padStart(4, '0')}`, unitId: c.unitId, title: '', fir: '', ps: (db.units.find((u) => u.id === c.unitId)?.name || 'Cyber PS').replace('Cyber Police Station', 'Cyber PS'), crimeHead: 'Online financial fraud', description: '', complainantRef: '', status: 'Draft', createdAt: now(), createdBy: c.officer.id, members: [{ officerId: c.officer.id, caseRole: 'Lead IO', addedAt: now(), addedBy: c.officer.id }], crossCase: true, instructions: '', thresholds: { ...DEFAULT_THRESHOLDS }, nextSteps: [], datasetVersion: 0, dismissedSuggestions: [] };
      db.cases.push(k);
    }
    const { authority, members, step, id: _id, ...rest } = draft;
    Object.assign(k, rest, { draftStep: step });
    if (members) k.members = members;
    if (authority && authority.ref) {
      let a = db.authorities.find((x) => x.caseId === k!.id);
      if (!a) { a = { id: nextId('LA', 2), caseId: k.id, kind: 'Requisition', ref: '', date: now(), authorisedBy: '', scope: { numbers: [], from: now(), to: now(), types: [] }, purpose: '', docName: '', addedBy: c.officer.id, addedAt: now(), history: [], comments: [] }; db.authorities.push(a); }
      Object.assign(a, authority);
    }
    audit({ officer: c.officer.id, caseId: k.id, route: 'C2', event: 'case.draft.saved', detail: `step ${step}` });
    return k;
  }, 120),
  firExists: (fir: string, exceptId?: string) => db.cases.find((k) => k.fir === fir.trim() && k.id !== exceptId),
  create: (id: string, purpose: boolean, dupReason?: string) => rt(() => {
    const c = ctx();
    const k = getCase(id)!;
    if (!purpose) throw new ApiError(400, 'Confirm the purpose before creating the case.');
    if (!db.authorities.some((a) => a.caseId === id)) throw new ApiError(400, 'Enter the requisition reference and date.');
    k.status = 'Active'; k.purposeConfirmed = { by: c.officer.id, at: now() }; k.draftStep = undefined;
    k.nextSteps = [{ id: 'add-files', text: 'Add evidence files', href: `/cases/${id}/evidence/upload`, source: 'System' }];
    audit({ officer: c.officer.id, caseId: id, route: 'C2', event: 'case.purpose.confirmed' });
    audit({ officer: c.officer.id, caseId: id, route: 'C2', event: 'case.created', detail: dupReason ? `FIR duplicate reason: ${dupReason}` : '' });
    for (const m of k.members.filter((x) => x.officerId !== c.officer.id)) notify({ to: m.officerId, category: 'Case', caseId: id, text: `You were added to ${id} as ${m.caseRole}.`, href: `/cases/${id}`, action: 'Open case', detail: k.title });
    if (k.playbookId) applyPlaybookTo(k, k.playbookId, c.officer.id);
    return k;
  }),
  get: (caseId: string) => rt(() => { const c = ctx(); const a = caseAccess(c, caseId); return { ...a, lead: lead(a.c) }; }, 20),
  overview: (caseId: string) => rt(() => {
    const c = ctx();
    const a = caseAccess(c, caseId);
    const m = memberOf(a.c, c.officer.id); if (m) m.lastOpened = now();
    audit({ officer: c.officer.id, caseId, route: 'C3', event: 'case.view' });
    addRecent(c.officer.id, `${caseId} overview`, `/cases/${caseId}`, caseId);
    const files = db.files.filter((f) => f.caseId === caseId);
    const recs = A.caseRecords(caseId);
    const counts = {
      files: files.length, records: recs.length + A.caseSessions(caseId).length, subjects: A.subjectsOf(caseId).length,
      findings: db.findings.filter((f) => f.caseId === caseId).length, unverified: db.findings.filter((f) => f.caseId === caseId && f.status === 'Unverified').length,
      reports: db.reports.filter((r) => r.caseId === caseId).length,
    };
    const system: { id: string; text: string; href: string; source: string }[] = [];
    const unm = files.filter((f) => f.status === 'Needs mapping');
    if (unm.length) system.push({ id: 'sys-map', text: `${unm.length} file${unm.length > 1 ? 's' : ''} need${unm.length > 1 ? '' : 's'} column mapping`, href: `/cases/${caseId}/evidence/${unm[0].id}/mapping`, source: 'System check' });
    if (counts.unverified) system.push({ id: 'sys-unv', text: `${counts.unverified} finding${counts.unverified > 1 ? 's' : ''} not yet verified`, href: `/cases/${caseId}/findings?status=unverified`, source: 'System check' });
    const oos = files.filter((f) => (f.issues.out_of_scope || 0) > 0 && db.records.some((r) => r.file_id === f.id && r.flags.includes('out_of_scope') && !r.decisions.some((d) => d.flag === 'out_of_scope')));
    if (oos.length) system.push({ id: 'sys-oos', text: `Data outside scope found in ${oos.length} file${oos.length > 1 ? 's' : ''}; decide in Legal`, href: `/cases/${caseId}/legal`, source: 'System check' });
    const steps = [...system, ...a.c.nextSteps.filter((s) => !s.dismissed)];
    const sub = A.subjectsOf(caseId).map((s) => ({ s, records: recs.filter((r) => r.subject === s.letter).length }));
    const summary = recs.length ? A.caseSummary(caseId) : null;
    const activity = db.audit.filter((e) => e.caseId === caseId && !e.event.startsWith('case.view')).slice(-8).reverse().map((e) => ({ ...e, text: describe(e), who: officerName(e.officer) }));
    const cross = A.crossCaseIdentifiers(caseId).filter((x) => !x.linked && !a.c.dismissedSuggestions.includes(x.identifier + x.otherCase));
    const alerts = (db.alerts || []).filter((x) => x.caseId === caseId && x.status === 'Open');
    return { ...a, counts, steps, sub, summary, activity, cross, alerts, lead: lead(a.c) };
  }),
  tickStep: (caseId: string, stepId: string, dismiss = false) => rt(() => {
    const c = ctx(); const { c: k } = requireEdit(c, caseId);
    let s = k.nextSteps.find((x) => x.id === stepId);
    if (!s) { s = { id: stepId, text: stepId, href: '', source: 'System check' }; k.nextSteps.push(s); }
    if (dismiss) s.dismissed = true; else s.done = { by: c.officer.id, at: now() };
  }),
  refreshSummary: (caseId: string) => rt(() => { const c = ctx(); const { c: k } = requireEdit(c, caseId); k.summaryAt = now(); return true; }, 400),
  update: (caseId: string, patch: Partial<Pick<Case, 'title' | 'crimeHead' | 'description' | 'complainantRef' | 'instructions'>>) => rt(() => {
    const c = ctx(); const { c: k } = requireEdit(c, caseId);
    if (!hasRole(c, 'IO', 'SV')) throw new ApiError(403, 'Only investigating officers and supervisors can edit case details.');
    const changes = Object.entries(patch).filter(([key, v]) => (k as unknown as Record<string, unknown>)[key] !== v).map(([key, v]) => `${key}: "${(k as unknown as Record<string, unknown>)[key]}" to "${v}"`);
    Object.assign(k, patch);
    audit({ officer: c.officer.id, caseId, route: 'C4', event: 'case.updated', detail: changes.join('; ') });
  }),
};

const PAPER: Record<string, string> = { CDR: 'CDR', 'Tower dump': 'Tower', IPDR: 'IPDR', 'Tower list': 'Towers', Image: 'Image' };
/** What a case folder shows: papers peeking out (one per file type, up to three), IO initials, severity, state. */
export function folderOf(k: Case) {
  const files = db.files.filter((f) => f.caseId === k.id);
  const types: string[] = [];
  for (const f of files) { const t = PAPER[f.type] || f.type; if (!types.includes(t)) types.push(t); }
  const io = officerName(lead(k));
  const initials = io.replace(/^(Insp|SI|HC|ACP|DSP|Sh|Dr)\.?\s+/, '').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const lastActivity = Math.max(k.createdAt, ...db.audit.filter((e) => e.caseId === k.id).slice(-1).map((e) => e.at));
  const rank = ['CDR', 'IPDR', 'Tower', 'Image', 'Towers'];
  types.sort((a, b) => (rank.indexOf(a) + 99) % 99 - (rank.indexOf(b) + 99) % 99);
  return {
    id: k.id, title: k.title, crimeHead: k.crimeHead, status: k.status, severity: k.severity, io, initials, papers: types.slice(0, 3), files: files.length, lastActivity,
    alert: db.alerts.some((a) => a.caseId === k.id && a.status === 'Open'), example: /^Example, no data/.test(k.description || ''),
  };
}

export const lead = (k: Case) => k.members.find((m) => m.caseRole === 'Lead IO' && !m.removed)?.officerId || k.createdBy;

export function applyPlaybookTo(k: Case, pbId: string, by: string) {
  const pb = db.playbooks.find((p) => p.id === pbId)!;
  k.playbookId = pb.id; k.playbookVersion = pb.version;
  Object.assign(k.thresholds, pb.thresholds);
  pb.tasks.forEach((t, i) => db.tasks.push({ id: nextId('T', 3), caseId: k.id, title: t.title, assignee: lead(k), due: now() + (i + 2) * 86400000, source: `Playbook: ${pb.title}`, createdBy: by, createdAt: now() }));
  audit({ officer: by, caseId: k.id, route: 'M2', event: 'playbook.applied', object: pb.id, detail: `version ${pb.version}` });
}

// ---------- Legal (C5) ----------
export const legal = {
  get: (caseId: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const auths = db.authorities.filter((x) => x.caseId === caseId).map((x) => ({ ...x, filesLinked: db.files.filter((f) => f.provenance.authorityId === x.id).length }));
    const oos = db.records.filter((r) => r.case_id === caseId && r.flags.includes('out_of_scope'));
    const byFile = new Map<string, { total: number; undecided: number; excluded: number; kept: number }>();
    for (const r of oos) { const x = byFile.get(r.file_id) || { total: 0, undecided: 0, excluded: 0, kept: 0 }; x.total++; const d = r.decisions.find((y) => y.flag === 'out_of_scope'); if (!d) x.undecided++; else if (d.choice === 'exclude') x.excluded++; else x.kept++; byFile.set(r.file_id, x); }
    return { ...a, auths, oos: [...byFile.entries()].map(([fileId, x]) => ({ fileId, name: db.files.find((f) => f.id === fileId)!.name, ...x })) };
  }),
  add: (caseId: string, x: Omit<Authority, 'id' | 'caseId' | 'addedBy' | 'addedAt' | 'history' | 'comments'>) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (!x.ref) throw new ApiError(400, 'Enter the requisition reference.');
    if (x.date > now()) throw new ApiError(400, 'Enter the requisition date. It cannot be in the future.');
    const a: Authority = { ...x, id: nextId('LA', 2), caseId, addedBy: c.officer.id, addedAt: now(), history: [], comments: [] };
    db.authorities.push(a);
    audit({ officer: c.officer.id, caseId, route: 'C5', event: 'legal.authority.added', object: a.id, detail: a.ref });
    return a;
  }),
  editScope: (caseId: string, id: string, scope: Authority['scope'], reason: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (!reason.trim()) throw new ApiError(400, 'Give a reason for changing the scope.');
    const a = db.authorities.find((x) => x.id === id)!;
    const before = `${fmtDate(a.scope.from)} to ${fmtDate(a.scope.to)}; ${a.scope.numbers.map(fmtMsisdn).join(', ')}; ${a.scope.types.join(', ')}`;
    a.scope = scope;
    a.history.push({ at: now(), by: c.officer.id, reason, before, after: `${fmtDate(scope.from)} to ${fmtDate(scope.to)}; ${scope.numbers.map(fmtMsisdn).join(', ')}; ${scope.types.join(', ')}` });
    audit({ officer: c.officer.id, caseId, route: 'C5', event: 'legal.scope.changed', object: id, detail: reason });
  }),
  excludeOutOfScope: (caseId: string, fileId: string, choice: 'exclude' | 'keep', reason: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (!hasRole(c, 'IO')) throw new ApiError(403, 'Only the investigating officer decides on out-of-scope rows.');
    if (!reason.trim()) throw new ApiError(400, 'Give a reason.');
    const rs = db.records.filter((r) => r.file_id === fileId && r.flags.includes('out_of_scope'));
    touchData();
    for (const r of rs) { r.decisions = r.decisions.filter((d) => d.flag !== 'out_of_scope'); r.decisions.push({ flag: 'out_of_scope', choice, by: c.officer.id, at: now(), reason }); }
    getCase(caseId)!.datasetVersion++;
    audit({ officer: c.officer.id, caseId, route: 'C5', event: 'legal.rows.excluded', object: fileId, detail: `${rs.length} rows ${choice === 'exclude' ? 'excluded from analysis' : 'kept with justification'}: ${reason}` });
  }),
  comment: (caseId: string, id: string, text: string) => rt(() => { const c = ctx(); caseAccess(c, caseId); db.authorities.find((x) => x.id === id)!.comments.push({ at: now(), by: c.officer.id, text }); }),
};

// ---------- Members (C6) ----------
const isLeadOrSv = (c: ReturnType<typeof ctx>, k: Case) => lead(k) === c.officer.id || hasRole(c, 'SV');
export const members = {
  list: (caseId: string) => rt(() => { const c = ctx(); const a = caseAccess(c, caseId); return { ...a, canManage: isLeadOrSv(c, a.c) && a.c.status !== 'Closed', members: a.c.members.filter((m) => !m.removed).map((m) => ({ ...m, officer: db.officers.find((o) => o.id === m.officerId)! })), directory: db.officers.filter((o) => !o.disabled && o.postings.some((p) => p.unitId === a.c.unitId) && !memberOf(a.c, o.id) && !o.postings.every((p) => p.roles.includes('AD') || p.roles.includes('AU'))) }; }),
  add: (caseId: string, officerId: string, caseRole: CaseRole, reason: string) => rt(() => {
    const c = ctx(); const k = getCase(caseId)!;
    if (!isLeadOrSv(c, k)) throw new ApiError(403, 'Only the lead IO or a supervisor can add members.');
    if (!reason.trim()) throw new ApiError(400, 'Give a reason for adding this officer.');
    k.members.push({ officerId, caseRole, addedAt: now(), addedBy: c.officer.id, reason });
    const o = db.officers.find((x) => x.id === officerId)!;
    if (o.postings.some((p) => p.roles.includes('AD'))) notify({ to: 'RJ-CYB-1102', category: 'Case', caseId, text: `Administrator ${o.name} was added to ${caseId}.`, href: `/cases/${caseId}/members`, action: 'Open members', detail: 'Administrator accounts do not see case data unless added to a case.' });
    notify({ to: officerId, category: 'Case', caseId, text: `You were added to ${caseId} as ${caseRole}.`, href: `/cases/${caseId}`, action: 'Open case', detail: reason });
    audit({ officer: c.officer.id, caseId, route: 'C6', event: 'case.member.added', object: officerId, detail: `${caseRole}: ${reason}` });
  }),
  changeRole: (caseId: string, officerId: string, caseRole: CaseRole) => rt(() => {
    const c = ctx(); const k = getCase(caseId)!;
    if (!isLeadOrSv(c, k)) throw new ApiError(403, 'Only the lead IO or a supervisor can change roles.');
    if (caseRole === 'Lead IO') throw new ApiError(400, 'Use Transfer lead IO. There is always exactly one lead IO.');
    const m = memberOf(k, officerId)!; const before = m.caseRole; m.caseRole = caseRole;
    audit({ officer: c.officer.id, caseId, route: 'C6', event: 'case.member.role_changed', object: officerId, detail: `${before} to ${caseRole}` });
  }),
  remove: (caseId: string, officerId: string) => rt(() => {
    const c = ctx(); const k = getCase(caseId)!;
    if (!isLeadOrSv(c, k)) throw new ApiError(403, 'Only the lead IO or a supervisor can remove members.');
    const m = memberOf(k, officerId)!;
    if (m.caseRole === 'Lead IO') throw new ApiError(400, 'The lead IO cannot be removed. Transfer the lead first.');
    m.removed = now();
    audit({ officer: c.officer.id, caseId, route: 'C6', event: 'case.member.removed', object: officerId });
  }),
  transferLead: (caseId: string, to: string) => rt(() => {
    const c = ctx(); const k = getCase(caseId)!;
    if (!hasRole(c, 'SV')) throw new ApiError(403, 'Transferring the lead IO needs supervisor approval.');
    const cur = k.members.find((m) => m.caseRole === 'Lead IO' && !m.removed)!; cur.caseRole = 'Co-investigator';
    let m = memberOf(k, to); if (!m) { m = { officerId: to, caseRole: 'Lead IO', addedAt: now(), addedBy: c.officer.id }; k.members.push(m); } else m.caseRole = 'Lead IO';
    audit({ officer: c.officer.id, caseId, route: 'C6', event: 'case.lead.transferred', object: to, detail: `from ${cur.officerId}` });
  }),
};

// ---------- Linked cases (C7) ----------
export const links = {
  get: (caseId: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const linked = db.links.filter((l) => (l.caseA === caseId || l.caseB === caseId) && l.status !== 'Removed').map((l) => ({ ...l, other: getCase(l.caseA === caseId ? l.caseB : l.caseA)!, incoming: l.caseB === caseId }));
    const suggestions = A.crossCaseIdentifiers(caseId).filter((x) => !x.linked && !a.c.dismissedSuggestions.includes(x.identifier + x.otherCase) && !linked.some((l) => l.other.id === x.otherCase));
    return { ...a, linked, suggestions };
  }),
  request: (caseId: string, other: string, reason: string, identifiers: string[]) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (!reason.trim()) throw new ApiError(400, 'Give a reason for linking the cases.');
    const l = { id: nextId('LK', 2), caseA: caseId, caseB: other, requestedBy: c.officer.id, at: now(), reason, status: 'Requested' as const, identifiers };
    db.links.push(l);
    const o = getCase(other)!;
    notify({ to: lead(o), category: 'Case', caseId: other, text: `${c.officer.name} asked to link ${caseId} with your case ${other}.`, href: `/cases/${other}/linked`, action: 'Review link request', detail: reason });
    audit({ officer: c.officer.id, caseId, route: 'C7', event: 'case.link.requested', object: other, detail: reason });
  }),
  accept: (linkId: string) => rt(() => {
    const c = ctx(); const l = db.links.find((x) => x.id === linkId)!;
    if (lead(getCase(l.caseB)!) !== c.officer.id && !hasRole(c, 'SV')) throw new ApiError(403, 'Only the IO of the other case can accept.');
    l.status = 'Accepted';
    notify({ to: l.requestedBy, category: 'Case', caseId: l.caseA, text: `Link between ${l.caseA} and ${l.caseB} was accepted.`, href: `/cases/${l.caseA}/linked`, action: 'Open linked cases', detail: '' });
    audit({ officer: c.officer.id, caseId: l.caseB, route: 'C7', event: 'case.link.accepted', object: l.caseA });
  }),
  dismiss: (caseId: string, key: string, reason: string) => rt(() => { const c = ctx(); const { c: k } = requireEdit(c, caseId); k.dismissedSuggestions.push(key); audit({ officer: c.officer.id, caseId, route: 'C7', event: 'case.link.removed', detail: `suggestion dismissed: ${reason}` }); }),
  unlink: (linkId: string) => rt(() => { const c = ctx(); const l = db.links.find((x) => x.id === linkId)!; l.status = 'Removed'; audit({ officer: c.officer.id, caseId: l.caseA, route: 'C7', event: 'case.link.removed', object: l.caseB }); }),
};

// ---------- Notes (C8) ----------
export const notes = {
  list: (caseId: string) => rt(() => { const c = ctx(); const a = caseAccess(c, caseId); return { ...a, notes: db.notes.filter((n) => n.caseId === caseId).sort((x, y) => y.createdAt - x.createdAt) }; }),
  save: (caseId: string, id: string | null, body: string, citations: Note['citations']) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (id) {
      const n = db.notes.find((x) => x.id === id)!;
      if (n.author !== c.officer.id) throw new ApiError(403, 'Only the author can edit this note.');
      if (n.body === body) return n;
      n.versions.push({ at: now(), body: n.body }); n.body = body; n.citations = citations;
      audit({ officer: c.officer.id, caseId, route: 'C8', event: 'note.edited', object: id });
      return n;
    }
    const n: Note = { id: nextId('NT', 3), caseId, author: c.officer.id, createdAt: now(), body, versions: [], citations };
    db.notes.push(n);
    audit({ officer: c.officer.id, caseId, route: 'C8', event: 'note.created', object: n.id });
    return n;
  }, 30),
  strike: (caseId: string, id: string, reason: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (!reason.trim()) throw new ApiError(400, 'Give a reason for striking out the note.');
    const n = db.notes.find((x) => x.id === id)!; n.struck = { by: c.officer.id, at: now(), reason };
    audit({ officer: c.officer.id, caseId, route: 'C8', event: 'note.struck', object: id, detail: reason });
  }),
};

// ---------- Activity (C10) ----------
export const activity = {
  list: (caseId: string, f: { type?: string; officer?: string; from?: number; to?: number }) => rt(() => {
    const c = ctx(); caseAccess(c, caseId);
    if (!hasRole(c, 'IO', 'SV', 'RV', 'AU')) throw new ApiError(403, 'Case activity is open to investigating officers, supervisors, legal reviewers and auditors.');
    audit({ officer: c.officer.id, caseId, route: 'C10', event: 'audit.case.viewed' });
    const all = db.audit.filter((e) => e.caseId === caseId);
    let list = all;
    if (f.type) list = list.filter((e) => e.event.includes(f.type!));
    if (f.officer) list = list.filter((e) => e.officer === f.officer);
    if (f.from) list = list.filter((e) => e.at >= f.from!);
    if (f.to) list = list.filter((e) => e.at <= f.to! + 86399999);
    return { list: list.slice().reverse().map((e) => ({ ...e, text: describe(e), who: officerName(e.officer), ok: e.prev === (db.audit[e.seq - 2]?.hash ?? '0'.repeat(64)) })), officers: [...new Set(all.map((e) => e.officer))].map((id) => ({ id, name: officerName(id) })) };
  }),
  exportLog: (caseId: string, n: number, first: string, last: string, fmt: string) => { const c = ctx(); audit({ officer: c.officer.id, caseId, route: 'C10', event: 'audit.case.exported', detail: `${n} entries, ${fmt}, first ${first.slice(0, 12)}, last ${last.slice(0, 12)}` }); return sha256Text(first + last + n); },
};

// ---------- Settings and closure (C11) ----------
export const settings = {
  get: (caseId: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const missing: string[] = [];
    const undecided = db.findings.filter((f) => f.caseId === caseId && f.status === 'Unverified').length;
    if (undecided) missing.push(`${undecided} finding${undecided > 1 ? 's are' : ' is'} not verified or rejected`);
    if (!db.reports.some((r) => r.caseId === caseId && r.status === 'Issued')) missing.push('no final report has been issued');
    return { ...a, missing, isSv: hasRole(c, 'SV'), isLead: lead(a.c) === c.officer.id };
  }),
  setStatus: (caseId: string, status: Case['status'], reason: string) => rt(() => {
    const c = ctx(); const k = getCase(caseId)!;
    if (!(lead(k) === c.officer.id || hasRole(c, 'SV'))) throw new ApiError(403, 'Only the lead IO or a supervisor can change the status.');
    const before = k.status; k.status = status;
    audit({ officer: c.officer.id, caseId, route: 'C11', event: 'case.status.changed', detail: `${before} to ${status}: ${reason}` });
  }),
  hold: (caseId: string, place: boolean, reason: string) => rt(() => {
    const c = ctx(); const k = getCase(caseId)!;
    if (!reason.trim()) throw new ApiError(400, 'Give a reason.');
    if (place) { if (!hasRole(c, 'IO', 'SV')) throw new ApiError(403, 'Only an IO or supervisor can place a legal hold.'); k.legalHold = { by: c.officer.id, at: now(), reason }; audit({ officer: c.officer.id, caseId, route: 'C11', event: 'case.hold.placed', detail: reason }); }
    else { if (!hasRole(c, 'SV')) throw new ApiError(403, 'Only a supervisor can release a legal hold.'); k.legalHold = undefined; audit({ officer: c.officer.id, caseId, route: 'C11', event: 'case.hold.released', detail: reason }); }
  }),
  crossCase: (caseId: string, on: boolean, reason: string) => rt(() => { const c = ctx(); const { c: k } = requireEdit(c, caseId); k.crossCase = on; audit({ officer: c.officer.id, caseId, route: 'C11', event: 'case.status.changed', detail: `cross-case matching ${on ? 'on' : 'off'}: ${reason}` }); }),
  close: (caseId: string, reason: string) => rt(() => {
    const c = ctx(); const k = getCase(caseId)!;
    if (!hasRole(c, 'SV')) throw new ApiError(403, 'Closing needs supervisor approval. Send the request to ACP Sunita Meena.');
    k.status = 'Closed'; k.closedAt = now(); k.closureReason = reason; k.retentionDate = now() + 365 * 86400000;
    audit({ officer: c.officer.id, caseId, route: 'C11', event: 'case.closed', detail: reason });
  }),
  requestClose: (caseId: string, reason: string) => rt(() => {
    const c = ctx();
    notify({ to: 'RJ-CYB-1102', category: 'Review', caseId, text: `${c.officer.name} asked to close ${caseId}.`, href: `/cases/${caseId}/settings`, action: 'Review closure', detail: reason });
  }),
};

export type { Role };
export { UNIT };
