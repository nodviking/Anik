// Chapter 41 style endpoints for the v3 analyses. Each call checks role and case membership and writes an audit event.
import { db } from './store';
import { audit } from './audit';
import { ApiError, caseAccess, ctx, hasRole } from './session';
import { now, rt } from './core';
import * as A from './analytics';
import * as X from './analytics2';
import { LOGINS } from './seedFiles';
import { findings } from './api2';
import { suggestSeverity, SEVERITY_NAMES } from './severity';
import { notify } from './core';
import type { Severity, SeverityInputs } from './types';

const READERS = ['IO', 'AN', 'SV', 'RV'] as const;
function reader(caseId: string, route: string, event: string, detail?: string) {
  const c = ctx(); const a = caseAccess(c, caseId);
  if (!hasRole(c, ...READERS)) throw new ApiError(403, 'Analyses are open to case members with IO, AN, SV or RV roles.');
  audit({ officer: c.officer.id, caseId, route, event, detail });
  return { c, a };
}

export const severity = {
  get: (caseId: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    return { ...a, level: a.c.severity, pending: a.c.severityPending, inputs: a.c.severityInputs || {}, suggested: suggestSeverity(a.c), history: a.c.severityHistory || [], canSet: hasRole(c, 'IO', 'SV') && a.mode === 'edit', isSv: hasRole(c, 'SV') };
  }, 20),
  suggest: (caseId: string, inputs: SeverityInputs) => { const k = db.cases.find((x) => x.id === caseId)!; return suggestSeverity(k, inputs); },
  /** IO sets the level with a reason. A change to S1 by an IO waits for a supervisor. Every change is audited. */
  set: (caseId: string, to: Severity, reason: string, inputs?: SeverityInputs) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    if (!hasRole(c, 'IO', 'SV')) throw new ApiError(403, 'The IO or a supervisor sets severity.');
    if (!reason.trim()) throw new ApiError(400, 'Give a reason for the severity. It is kept in case activity.');
    if (inputs) a.c.severityInputs = inputs;
    if (to === 'S1' && a.c.severity !== 'S1' && !hasRole(c, 'SV')) {
      a.c.severityPending = { to, by: c.officer.id, at: now(), reason };
      audit({ officer: c.officer.id, caseId, route: 'C11', event: 'severity.requested', detail: `${a.c.severity || 'none'} to S1: ${reason}` });
      for (const sv of db.officers.filter((o) => o.postings.some((p) => p.unitId === c.unitId && p.roles.includes('SV')))) notify({ to: sv.id, category: 'Review', caseId, text: `${c.officer.name} asks to raise ${caseId} to S1 Critical.`, href: `/cases/${caseId}/settings#severity`, action: 'Review severity', detail: reason, pinnedUntilResolved: true });
      return { pending: true };
    }
    (a.c.severityHistory ||= []).push({ at: now(), by: c.officer.id, from: a.c.severity, to, reason, approvedBy: hasRole(c, 'SV') && to === 'S1' ? c.officer.id : undefined });
    audit({ officer: c.officer.id, caseId, route: 'C11', event: 'severity.changed', detail: `${a.c.severity || 'none'} to ${to}: ${reason}` });
    a.c.severity = to; a.c.severityPending = undefined;
    return { pending: false };
  }),
  decide: (caseId: string, approve: boolean, note: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    if (!hasRole(c, 'SV')) throw new ApiError(403, 'Only a supervisor approves a change to S1.');
    const p = a.c.severityPending; if (!p) throw new ApiError(404, 'No change is waiting.');
    if (approve) { (a.c.severityHistory ||= []).push({ at: now(), by: p.by, from: a.c.severity, to: p.to, reason: p.reason, approvedBy: c.officer.id }); a.c.severity = p.to; }
    a.c.severityPending = undefined;
    audit({ officer: c.officer.id, caseId, route: 'C11', event: approve ? 'severity.approved' : 'severity.declined', detail: note || p.reason });
  }),
  names: SEVERITY_NAMES,
};

export const analyse = {
  cgnat: (caseId: string, line: string, o: { zone?: string; tolerance?: number; windowMin?: number; pick?: string; override?: Partial<X.ParsedLine> } = {}) => rt(() => {
    const { a } = reader(caseId, 'F12', 'analysis.cgnat.run', line.slice(0, 160));
    const r = X.resolveCgnat(caseId, line, o);
    const towers = [r.cdr?.towerBefore, r.cdr?.towerAfter].filter(Boolean).map((t) => A.towerOf(t!)).filter(Boolean);
    return { ...a, r, towers, samples: caseId === 'CR-2026-0142' ? LOGINS.map((l) => ({ line: l.line, source: l.source })) : [], docs: db.documents.filter((d) => d.caseId === caseId && d.kind === 'Reply') };
  }, 40),
  parse: (line: string) => X.parseLoginLine(line),
  coTravel: (caseId: string, p: { subjects?: string[]; from?: number; to?: number; windowMin?: number; minRun?: number; nearKm?: number }) => rt(() => {
    const { a } = reader(caseId, 'F13', 'analysis.cotravel.run', JSON.stringify(p));
    const pairs = X.coTravel(caseId, p);
    return { ...a, pairs, subjects: A.subjectsOf(caseId), alerts: db.alerts.filter((x) => x.caseId === caseId && x.kind === 'co-travel'), towers: db.towers };
  }, 60),
  replay: (caseId: string, a: string, b: string, day: number) => rt(() => {
    reader(caseId, 'F13', 'analysis.cotravel.replay', `${a} ${b} ${day}`);
    const pos = (cell: string) => { const t = A.towerOf(cell); return t ? { lat: t.lat, lon: t.lon, area: t.area } : null; };
    const seq = (l: string) => X.dailySequence(caseId, l, day).map((e) => ({ ...e, pos: pos(e.cell) })).filter((e) => e.pos);
    return { a: seq(a), b: seq(b) };
  }, 30),
  alert: (caseId: string, id: string, action: 'confirm' | 'dismiss', reason?: string) => rt(() => {
    const c = ctx(); caseAccess(c, caseId);
    if (!hasRole(c, 'IO', 'AN', 'SV')) throw new ApiError(403, 'Only IO, AN and SV can act on alerts.');
    const al = db.alerts.find((x) => x.id === id && x.caseId === caseId);
    if (!al) throw new ApiError(404, 'Alert not found.');
    if (action === 'dismiss' && !reason?.trim()) throw new ApiError(400, 'Give a reason for dismissing the alert.');
    al.status = action === 'confirm' ? 'Confirmed' : 'Dismissed'; al.by = c.officer.id; al.reason = reason;
    audit({ officer: c.officer.id, caseId, route: 'F13', event: action === 'confirm' ? 'alert.confirmed' : 'alert.dismissed', object: id, detail: reason });
    return al;
  }),
  handover: (caseId: string, p: { gapMin?: number; radiusKm?: number; silenceH?: number }) => rt(() => {
    const { a } = reader(caseId, 'F14', 'analysis.handover.run', JSON.stringify(p));
    return { ...a, rows: X.silentHandover(caseId, p) };
  }, 50),
  darkCalls: (caseId: string, p: { port?: number; minBytes?: number }) => rt(() => {
    const { a } = reader(caseId, 'F15', 'analysis.darkcalls.run', JSON.stringify(p));
    const rows = X.darkCalls(caseId, p);
    const voice = A.caseRecords(caseId).filter((r) => r.call_type === 'MO' || r.call_type === 'MT');
    return { ...a, rows, voice };
  }, 50),
  coverage: (caseId: string) => rt(() => {
    const { a } = reader(caseId, 'F5', 'analysis.coverage.view');
    const auth = db.authorities.filter((x) => x.caseId === caseId);
    const from = Math.min(...auth.map((x) => x.scope.from)), to = Math.max(...auth.map((x) => x.scope.to));
    const total = Math.round((to - from) / 86400000);
    const recs = A.caseRecords(caseId), sess = A.caseSessions(caseId);
    const rows = A.subjectsOf(caseId).map((s) => {
      const ev = [...recs.filter((r) => r.subject === s.letter).map((r) => ({ t: r.start_ts, cell: r.cell_first })), ...sess.filter((x) => x.subject === s.letter).map((x) => ({ t: x.start_ts, cell: x.cell }))].sort((p, q) => p.t - q.t);
      const located = ev.filter((e) => e.cell);
      const days = new Set(located.map((e) => Math.floor(e.t / 86400000))).size;
      const gaps: { from: number; to: number; hours: number }[] = [];
      for (let i = 1; i < located.length; i++) { const g = located[i].t - located[i - 1].t; if (g > 12 * 3600000) gaps.push({ from: located[i - 1].t, to: located[i].t, hours: Math.round(g / 3600000) }); }
      gaps.sort((p, q) => q.hours - p.hours);
      return { letter: s.letter, events: ev.length, located: located.length, share: ev.length ? Math.round((located.length / ev.length) * 100) : 0, days, gaps: gaps.slice(0, 3) };
    });
    return { ...a, rows, total, from, to, refs: auth.map((x) => x.ref) };
  }, 30),
  direct: (caseId: string) => rt(() => {
    const { a } = reader(caseId, 'F17', 'analysis.direct.run');
    return { ...a, rows: A.directLinks(caseId), subjects: A.subjectsOf(caseId) };
  }, 30),
  night: (caseId: string, subjects?: string[]) => rt(() => {
    const { a } = reader(caseId, 'F18', 'analysis.night.run', subjects?.join(','));
    const th = db.cases.find((k) => k.id === caseId)!.thresholds;
    return { ...a, rows: A.contacts(caseId, { subjects, tod: 'night' }), subjects: A.subjectsOf(caseId), hours: `${String(th.nightStart).padStart(2, '0')}:00 to ${String(th.nightEnd).padStart(2, '0')}:00` };
  }, 30),
  leads: (caseId: string) => rt(() => {
    const { a } = reader(caseId, 'F16', 'analysis.leads.run');
    const pb = db.playbooks.find((p) => p.id === a.c.playbookId);
    const order = /fraud|financial/i.test(pb?.caseType || a.c.crimeHead) ? ['convoy', 'handover', 'swap', 'window-only', 'night-shared', 'cross-case', 'many-sims'] : undefined;
    return { ...a, leads: X.leadHunter(caseId, order), formula: X.LEAD_FORMULA, checks: X.LEAD_CHECKS, playbook: pb?.title };
  }, 60),
  dismissLead: (caseId: string, id: string, reason: string) => rt(() => {
    const c = ctx(); caseAccess(c, caseId);
    if (!reason.trim()) throw new ApiError(400, 'Give a reason. It is kept with the case.');
    db.leadsDismissed.push({ caseId, id, by: c.officer.id, at: now(), reason });
    audit({ officer: c.officer.id, caseId, route: 'F16', event: 'lead.dismissed', object: id, detail: reason });
  }),
  saveDraft: (caseId: string, statement: string, cites: { fileId: string; row: number; recordId?: string }[], label: string, ref: string) => findings.create(caseId, { statement, citations: cites.slice(0, 300), origin: { kind: 'analysis', ref, label } }),
};
