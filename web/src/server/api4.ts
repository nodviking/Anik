// Chapter 41 style endpoints for the v3 analyses. Each call checks role and case membership and writes an audit event.
import { db } from './store';
import { audit } from './audit';
import { ApiError, caseAccess, ctx, hasRole } from './session';
import { now, rt } from './core';
import * as A from './analytics';
import * as X from './analytics2';
import { LOGINS } from './cgnatSamples';
import * as X3 from './analytics3';
import * as V from '../viz/data';
import { fmtDateTime } from '../lib/format';
import { findings } from './api2';
import { suggestSeverity, SEVERITY_NAMES } from './severity';
import { notify } from './core';
import type { Severity, SeverityInputs, WidgetSlot } from './types';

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

export const ps03 = {
  dumps: (caseId: string, p: { site?: string; from?: number; to?: number; known?: boolean } = {}) => rt(() => {
    const { a } = reader(caseId, 'F19', 'analysis.dumps.run', JSON.stringify(p));
    const sites = X3.dumpSites(caseId);
    const presence = X3.dumpPresence(caseId, p);
    return { ...a, sites, common: X3.dumpCommon(caseId, 2), presence: p.known ? presence.filter((x) => !x.bystander || ['+917023849156', '+918107354926', '+919785517093'].includes(x.number)) : presence, route: X3.dumpRoute(caseId, db.subjects.find((x) => x.caseId === caseId && x.letter === 'S1')?.number || '') };
  }, 60),
  sims: (caseId: string) => rt(() => { const { a } = reader(caseId, 'F7', 'analysis.sims.run'); return { ...a, handsets: X3.handsets(caseId).filter((h) => h.sims.some((s) => s.code)), changes: X3.simChanges(caseId) }; }, 40),
  quality: (caseId: string) => rt(() => { const { a } = reader(caseId, 'D5', 'quality.case.view'); return { ...a, items: X3.qualityList(caseId) }; }, 40),
  hasIpdr: (caseId: string) => A.caseSessions(caseId).length > 0,
};

const EXTORTION_ORDER = ['dumps', 'devices', 'common', 'cotravel', 'day', 'contacts', 'direct', 'leads', 'quality', 'night', 'colocation', 'network', 'handover', 'timeline', 'patterns', 'ipdr', 'darkcalls', 'cgnat'];
const FRAUD_ORDER = ['leads', 'contacts', 'common', 'direct', 'timeline', 'night', 'devices', 'colocation', 'cotravel', 'handover', 'darkcalls', 'ipdr', 'cgnat', 'network', 'patterns', 'dumps', 'day', 'quality'];
const HALF = new Set(['dumps', 'devices', 'leads', 'contacts', 'cotravel']);
export function defaultLayout(crimeHead: string) { return (/extortion/i.test(crimeHead) ? EXTORTION_ORDER : FRAUD_ORDER).map((id) => ({ id, size: (HALF.has(id) ? 'M' : 'S') as 'M' | 'S' })); }

export type KeyLead = { kind: 'hub' | 'sim' | 'route'; sentence: string; figure: string; figLabel: string; href: string; status: 'Verified' | 'Pending verification' | 'Lead, not yet a finding'; number: string; mini: number[] | { from: number; to: number; spans: { from: number; to: number; isNew: boolean }[] } | { sites: string[]; a: { t: number; site: number }[]; b: { t: number; site: number }[] } };
/** The strongest patterns in the case, computed by the oracle-checked tools; each says whether a finding covers it. */
export function keyLeads(caseId: string): KeyLead[] {
  const susp = A.suspects(caseId);
  const ho = db.cases.find((k) => k.id === caseId)?.handover?.at;
  const day = ho != null ? V.dayOf(ho) : V.dayOf(A.caseRecords(caseId)[0]?.start_ts ?? 0);
  const status = (num: string): KeyLead['status'] => { const f = db.findings.find((x) => x.caseId === caseId && x.statement.includes(num.slice(-10))); return f ? (f.status === 'Verified' ? 'Verified' : 'Pending verification') : 'Lead, not yet a finding'; };
  const leads: KeyLead[] = [];
  const hub = A.common(caseId, {}).find((r) => r.subjects.length === susp.length && susp.length >= 2);
  if (hub) leads.push({ kind: 'hub', number: hub.number, status: status(hub.number), sentence: `${hub.number.slice(3)} links all ${susp.length === 6 ? 'six' : susp.length} subjects`, figure: String(hub.total), figLabel: 'records', href: `/cases/${caseId}/network`, mini: susp.map((s) => hub.per[s.letter] || 0) });
  const sim = X3.simChanges(caseId).find((x) => x.kind === 'new SIM in a known handset');
  if (sim) leads.push({ kind: 'sim', number: sim.to.sim, status: status(sim.to.sim), sentence: `${sim.from.code || sim.from.sim.slice(3)}'s old handset carries a new SIM, ${sim.to.sim.slice(3)}, from ${fmtDateTime(sim.to.first).slice(0, 5).replace('-', ' ').replace(/^(\d+) 09/, '$1 Sep').replace(/^(\d+) 10/, '$1 Oct')}`, figure: String(sim.to.rows), figLabel: 'records with the new SIM', href: `/cases/${caseId}/analysis/devices`,
    mini: { from: sim.from.first, to: Math.max(sim.from.last, sim.to.last), spans: [{ from: sim.from.first, to: sim.from.last, isNew: false }, { from: sim.to.first, to: sim.to.last, isNew: true }] } });
  const s1 = susp[0];
  const route = s1 ? X3.dumpRoute(caseId, s1.number).find((r) => !r.code) : undefined;
  if (s1 && route) {
    const rc = V.routeChart(caseId, [s1.letter, route.number], day + 10 * 3600000, day + 17 * 3600000);
    leads.push({ kind: 'route', number: route.number, status: status(route.number), sentence: `${route.number.slice(3)} followed ${s1.letter}'s route on ${fmtDateTime(day).slice(0, 2)} Sep`, figure: String(route.pairs.length), figLabel: 'dump sites in step', href: `/cases/${caseId}/analysis/cotravel`,
      mini: { sites: rc.sites, a: rc.series[0].points.map((p) => ({ t: p.t, site: p.site })), b: rc.series[1].points.map((p) => ({ t: p.t, site: p.site })) } });
  }
  return leads;
}

/** Bystander numbers in tower dumps are masked. When a check surfaces one as a lead (seen on a subject's route), it is
 * shown unmasked, and that is recorded once per case and number in the audit log with the reason. */
export function recordUnmasking(caseId: string, text: string, by: string) {
  const subj = new Set(db.subjects.filter((s) => s.caseId === caseId).map((s) => s.number));
  const dumpOnly = new Set(db.records.filter((r) => r.case_id === caseId && r.req === 'cell' && r.bystander).map((r) => r.a_party));
  for (const n of dumpOnly) {
    if (subj.has(n) || !text.includes(n.slice(3)) && !text.includes(n.slice(3, 8) + ' ' + n.slice(8))) continue;
    if (db.audit.some((e) => e.caseId === caseId && e.event === 'privacy.number.unmasked' && e.object === n)) continue;
    audit({ officer: 'System', caseId, route: 'F16', event: 'privacy.number.unmasked', object: n, detail: `${by}: seen on a subject's route in the tower dumps; shown unmasked as a lead to check` });
  }
}

export const board = {
  /** Live mini results for every Analyse widget, and this officer's layout. */
  widgets: (caseId: string) => rt(() => {
    const { c, a } = reader(caseId, 'F1', 'analysis.board.view');
    const key = `${c.officer.id}|${caseId}`;
    const layout = db.analyseLayouts[key] || defaultLayout(a.c.crimeHead);
    const susp = A.suspects(caseId);
    const recs = A.caseRecords(caseId);
    const sims = X3.simChanges(caseId), dev = A.deviceChanges(caseId).changes;
    const com = A.common(caseId, {});
    const sites = X3.dumpSites(caseId);
    const ct = X.coTravel(caseId);
    const leads = X.leadHunter(caseId, /extortion/i.test(a.c.crimeHead) ? ['shared-all', 'new-sim', 'route', 'sim-swap', 'handover-calls', 'caller-after'] : undefined).slice(0, 3);
    const q = X3.qualityList(caseId).filter((x) => x.count > 0);
    const night = A.nightOf(caseId);
    const hours = new Array(24).fill(0); for (const r of recs) hours[new Date(r.start_ts).getUTCHours()]++;
    const days = new Map<number, number>(); for (const r of recs) { const d = Math.floor(r.start_ts / 86400000); days.set(d, (days.get(d) || 0) + 1); }
    const dayKeys = [...days.keys()].sort((x, y) => x - y);
    const ho = a.c.handover?.at;
    const hd = ho ? Math.floor(ho / 86400000) * 86400000 : undefined;
    const dayHours = new Array(24).fill(0); if (hd != null) for (const r of recs) if (r.start_ts >= hd && r.start_ts < hd + 86400000 && susp.some((s) => s.letter === r.subject)) dayHours[new Date(r.start_ts).getUTCHours()]++;
    const firstS = susp[0]?.letter;
    const top5 = firstS ? A.contacts(caseId, { subjects: [firstS] }).filter((x) => /^\+91\d{10}$/.test(x.number)).sort((x, y) => y.count - x.count).slice(0, 5).map((x) => ({ n: x.number, v: x.count })) : [];
    const dl = A.directLinks(caseId).filter((d) => susp.some((s) => s.letter === d.a) && susp.some((s) => s.letter === d.b)).map((d) => ({ a: d.a, b: d.b, n: new Set(d.records.map((r) => r.event_key || r.record_id)).size }));
    const coloc = susp.length >= 2 ? A.colocation(caseId, {}) : [];
    const ho2 = X.silentHandover(caseId);
    const ipdr = A.caseSessions(caseId);
    const pt = A.patterns(caseId);
    return {
      ...a, layout, subjectCount: susp.length, firstSubject: firstS,
      data: {
        dumps: { sites: sites.length, all: X3.dumpCommon(caseId, Math.max(2, sites.length)).map((x) => x.code || x.number.slice(3)), rows: sites.reduce((t, x) => t + x.rows, 0) },
        devices: { n: dev.length + sims.length, items: [...dev.map((d) => `${d.subject} handset ${new Date(d.at).toISOString().slice(5, 10).split('-').reverse().join('-')}`), ...sims.map((x) => `${x.to.sim.slice(3)} in ${x.from.code || 'a'} handset`)] },
        common: { n: com.filter((x) => x.subjects.length >= 2).length, top: com[0] ? { n: com[0].number, subjects: com[0].subjects.length, total: com[0].total } : null },
        cotravel: { n: ct.length, top: ct[0]?.sentence },
        day: { hours: dayHours, at: ho },
        contacts: { subject: firstS, top: top5 },
        direct: { pairs: dl.slice(0, 8) },
        leads: leads.map((l) => ({ title: l.title, score: l.score })),
        quality: { n: q.length, top: q[0] ? { title: q[0].title, count: q[0].count } : null },
        night: { hours, night: hours.map((_, h) => night(Date.UTC(2026, 0, 1, h))) },
        colocation: { n: coloc.length, latest: coloc[coloc.length - 1] ? `${coloc[coloc.length - 1].pair.split('').join(' and ')}, ${coloc[coloc.length - 1].area}` : null },
        network: { shared: com.filter((x) => x.subjects.length >= 2).length, subjects: susp.length },
        handover: { n: ho2.length + sims.filter((x) => x.kind !== 'new SIM in a known handset').length, top: sims.find((x) => x.kind !== 'new SIM in a known handset')?.sentence || ho2[0]?.reasons[0] },
        timeline: { days: dayKeys.map((d) => days.get(d) || 0) },
        patterns: { n: pt.length, top: pt[0]?.sentence },
        ipdr: { n: ipdr.length, ips: new Set(ipdr.map((x) => x.public_ip)).size },
        darkcalls: { n: ipdr.length ? X.darkCalls(caseId).length : null },
        cgnat: { ready: ipdr.length > 0 },
      },
    };
  }, 80),
  /** What the data shows: the key leads with whether a finding covers each (case overview hero). */
  shows: (caseId: string) => rt(() => { const { a } = reader(caseId, 'C3', 'case.overview.shows'); return { ...a, leads: keyLeads(caseId) }; }, 30),
  /** The Analyse hero (key leads) and the four Start here charts, computed from the records. */
  tiers: (caseId: string) => rt(() => {
    const { a } = reader(caseId, 'F1', 'analysis.board.tiers');
    const susp = A.suspects(caseId);
    const ho = a.c.handover?.at;
    const day = ho != null ? V.dayOf(ho) : V.dayOf(A.caseRecords(caseId)[0]?.start_ts ?? 0);
    const leads = keyLeads(caseId);
    const hub = A.common(caseId, {}).find((r) => r.subjects.length === susp.length && susp.length >= 2);
    const hubNum = hub?.number;
    const common = A.common(caseId, {}).filter((r) => r.subjects.length >= 2).slice(0, 6).map((r) => ({ key: r.number, label: r.number, value: r.total, out: r.records.filter((x) => x.call_type === 'MO' || x.call_type === 'SMS-O').length, inn: r.records.filter((x) => x.call_type === 'MT' || x.call_type === 'SMS-T').length, night: r.night, highlight: r.number === hubNum, cites: r.records.slice(0, 300).map((x) => ({ fileId: x.file_id, row: x.row_no, recordId: x.record_id })) }));
    const ribbon = V.handsetRibbon(caseId);
    const rf = ribbon.length ? Math.min(...ribbon.flatMap((l) => l.spans.map((s) => s.from))) : 0, rt2 = ribbon.length ? Math.max(...ribbon.flatMap((l) => l.spans.map((s) => s.to))) : 1;
    const pres = V.presenceDots(caseId, ho != null ? ho - 3 * 3600000 : undefined, ho != null ? ho + 2 * 3600000 : undefined);
    return { ...a, leads, day, handover: ho, common, ribbon: { lanes: ribbon, from: rf, to: rt2 }, lanes: V.dayLanes(caseId, day), presence: pres, ipdr: A.caseSessions(caseId).length };
  }, 60),
  save: (caseId: string, layout: WidgetSlot[]) => rt(() => { const c = ctx(); caseAccess(c, caseId); db.analyseLayouts[`${c.officer.id}|${caseId}`] = layout; audit({ officer: c.officer.id, caseId, route: 'F1', event: 'analysis.board.layout', detail: layout.filter((x) => !x.hidden).map((x) => `${x.id}:${x.size}`).join(' ') }); }, 10),
  reset: (caseId: string) => rt(() => { const c = ctx(); const a = caseAccess(c, caseId); delete db.analyseLayouts[`${c.officer.id}|${caseId}`]; return defaultLayout(a.c.crimeHead); }, 10),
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
    const order = /extortion/i.test(a.c.crimeHead) ? ['shared-all', 'new-sim', 'route', 'sim-swap', 'handover-calls', 'caller-after', 'convoy', 'handover'] : /fraud|financial/i.test(pb?.caseType || a.c.crimeHead) ? ['convoy', 'handover', 'swap', 'window-only', 'night-shared', 'cross-case', 'many-sims'] : undefined;
    const leads = X.leadHunter(caseId, order);
    recordUnmasking(caseId, leads.map((l) => l.title + ' ' + l.reason).join(' '), 'Lead Hunter');
    return { ...a, leads, formula: X.LEAD_FORMULA, checks: X.LEAD_CHECKS, playbook: pb?.title };
  }, 60),
  dismissLead: (caseId: string, id: string, reason: string) => rt(() => {
    const c = ctx(); caseAccess(c, caseId);
    if (!reason.trim()) throw new ApiError(400, 'Give a reason. It is kept with the case.');
    db.leadsDismissed.push({ caseId, id, by: c.officer.id, at: now(), reason });
    audit({ officer: c.officer.id, caseId, route: 'F16', event: 'lead.dismissed', object: id, detail: reason });
  }),
  saveDraft: (caseId: string, statement: string, cites: { fileId: string; row: number; recordId?: string }[], label: string, ref: string) => findings.create(caseId, { statement, citations: cites.slice(0, 300), origin: { kind: 'analysis', ref, label } }),
};
