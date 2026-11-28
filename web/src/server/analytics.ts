// Analytics engine, PDF Chapter 37. Each query is named and versioned; the same functions serve
// analysis pages (F2 to F11), assistant tools (G), board drafting (H) and report inserts (I5).
import { db, DEFAULT_THRESHOLDS, getCase } from './store';
import { usable } from './ingest';
import type { CallRecord, Citation, IpdrSession, Thresholds } from './types';
import { fmtMsisdn, fmtDateTime, fmtShortDM, fmtTime, fmtInt } from '../lib/format';

export const QUERY_VERSIONS: Record<string, string> = {
  contacts: 'contacts v1.3', common: 'common v1.2', direct_links: 'direct_links v1.0', timeline: 'timeline v1.1', tower_sequence: 'tower_sequence v1.2',
  usual_towers: 'usual_towers v1.0', colocation: 'colocation v1.1', device_changes: 'device_changes v1.1', ipdr_match: 'ipdr_match v1.0',
  ipdr_destinations: 'ipdr_destinations v1.0', patterns: 'patterns v1.2', most_connected: 'most_connected v1.0', case_summary: 'case_summary v1.0',
};

export const cite = (r: CallRecord): Citation => ({ fileId: r.file_id, row: r.row_no, recordId: r.record_id });
export const citeS = (s: IpdrSession): Citation => ({ fileId: s.file_id, row: s.row_no, recordId: s.session_id });

export function activeFiles(caseId: string) {
  return new Set(db.files.filter((f) => f.caseId === caseId && f.status !== 'Excluded' && f.status !== 'Superseded' && f.status !== 'Needs mapping' && f.status !== 'Damaged').map((f) => f.id));
}

export function caseRecords(caseId: string): CallRecord[] {
  const files = activeFiles(caseId);
  return db.records.filter((r) => r.case_id === caseId && files.has(r.file_id) && r.req !== 'cell' && usable(r));
}
/** Tower dump rows: everyone on a cell in a window. Bystanders unless a case number. */
export function dumpRecords(caseId: string): CallRecord[] {
  const files = activeFiles(caseId);
  return db.records.filter((r) => r.case_id === caseId && files.has(r.file_id) && r.req === 'cell');
}
export function caseSessions(caseId: string): IpdrSession[] {
  const files = activeFiles(caseId);
  return db.sessions.filter((s) => files.has(s.file_id) && !s.flags.includes('invalid_date'));
}

export const thresholdsOf = (caseId: string): Thresholds => getCase(caseId)?.thresholds || DEFAULT_THRESHOLDS;  // a case still loading reads the unit defaults
export function nightOf(caseId: string) { const t = thresholdsOf(caseId); return (ts: number) => { const h = new Date(ts).getUTCHours(); return t.nightStart > t.nightEnd ? h >= t.nightStart || h < t.nightEnd : h >= t.nightStart && h < t.nightEnd; }; }
export const nightLabel = (caseId: string) => { const t = thresholdsOf(caseId); return `${String(t.nightStart).padStart(2, '0')}:00 to ${String(t.nightEnd).padStart(2, '0')}:00`; };

const ROLE_ORDER: Record<string, number> = { subject: 0, complainant: 1, related: 2 };
/** Subjects of the case: suspects first (S1, S2 ...), then the complainant, then related numbers. */
export const subjectsOf = (caseId: string) => db.subjects.filter((s) => s.caseId === caseId).sort((a, b) => (ROLE_ORDER[a.role || 'subject'] - ROLE_ORDER[b.role || 'subject']) || a.letter.localeCompare(b.letter, 'en', { numeric: true }));
export function subjectByNumber(caseId: string, n: string) { return db.subjects.find((s) => s.caseId === caseId && s.number === n); }
export function serviceLabel(n: string) { return db.serviceNumbers.find((s) => s.number === n)?.label; }

export interface Filter { subjects?: string[]; from?: number; to?: number; tod?: 'night' | 'day' | 'all'; number?: string; cell?: string; imei?: string; types?: string[] }

export function filterRecords(caseId: string, f: Filter): CallRecord[] {
  const night = nightOf(caseId);
  return caseRecords(caseId).filter((r) => {
    if (f.subjects?.length && !f.subjects.includes(r.subject)) return false;
    if (f.from != null && r.start_ts < f.from) return false;
    if (f.to != null && r.start_ts > f.to) return false;
    if (f.tod === 'night' && !night(r.start_ts)) return false;
    if (f.tod === 'day' && night(r.start_ts)) return false;
    if (f.number && r.b_party !== f.number && r.a_party !== f.number) return false;
    if (f.cell && r.cell_first !== f.cell) return false;
    if (f.imei && r.imei !== f.imei) return false;
    if (f.types?.length && !f.types.includes(r.call_type)) return false;
    return true;
  });
}

export interface ContactRow { subject: string; number: string; count: number; duration: number; inCount: number; outCount: number; night: number; first: number; last: number; days: number; records: CallRecord[]; label?: string }

export function contacts(caseId: string, f: Filter = {}): ContactRow[] {
  const night = nightOf(caseId);
  const map = new Map<string, ContactRow>();
  for (const r of filterRecords(caseId, f)) {
    const k = r.subject + '|' + r.b_party;
    let row = map.get(k);
    if (!row) { row = { subject: r.subject, number: r.b_party, count: 0, duration: 0, inCount: 0, outCount: 0, night: 0, first: r.start_ts, last: r.start_ts, days: 0, records: [] }; map.set(k, row); }
    row.count++; row.duration += r.duration_s;
    if (r.call_type === 'MO' || r.call_type === 'SMS-O') row.outCount++; else row.inCount++;
    if (night(r.start_ts)) row.night++;
    row.first = Math.min(row.first, r.start_ts); row.last = Math.max(row.last, r.start_ts);
    row.records.push(r);
  }
  const shared = sharedSet(caseId);
  for (const row of map.values()) {
    row.days = new Set(row.records.map((r) => Math.floor(r.start_ts / 86400000))).size;
    const subj = subjectByNumber(caseId, row.number);
    row.label = subj ? `Subject ${subj.letter}` : serviceLabel(row.number) ? 'service' : shared.has(row.number) ? 'shared' : undefined;
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.number.localeCompare(b.number));
}

/** Contacts grouped by number across all subjects (top_numbers_case). */
export function topNumbersCase(caseId: string, f: Filter = {}) {
  const rows = contacts(caseId, f);
  const m = new Map<string, { number: string; count: number; subjects: Record<string, number>; records: CallRecord[] }>();
  for (const r of rows) {
    let x = m.get(r.number);
    if (!x) { x = { number: r.number, count: 0, subjects: {}, records: [] }; m.set(r.number, x); }
    x.count += r.count; x.subjects[r.subject] = r.count; x.records.push(...r.records);
  }
  return [...m.values()].sort((a, b) => b.count - a.count);
}

function sharedSet(caseId: string): Set<string> {
  const per = new Map<string, Set<string>>();
  const subjNums = new Set(subjectsOf(caseId).map((s) => s.number));
  for (const r of caseRecords(caseId)) {
    if (subjNums.has(r.b_party)) continue;
    if (!per.has(r.b_party)) per.set(r.b_party, new Set());
    per.get(r.b_party)!.add(r.subject);
  }
  return new Set([...per.entries()].filter(([, s]) => s.size >= 2).map(([n]) => n));
}

export interface CommonRow { number: string; per: Record<string, number>; total: number; night: number; records: CallRecord[]; service?: string; subjects: string[] }

/** Subjects of suspicion only: the complainant and related numbers are left out. */
export const suspects = (caseId: string) => subjectsOf(caseId).filter((s) => !s.role || s.role === 'subject');
export function common(caseId: string, p: { subjects?: string[]; tod?: 'night' | 'day' | 'all'; min?: number; hideService?: boolean; from?: number; to?: number } = {}): CommonRow[] {
  const subjects = p.subjects?.length ? p.subjects : suspects(caseId).map((s) => s.letter);
  const subjNums = new Set(subjectsOf(caseId).filter((s) => s.role !== 'related').map((s) => s.number));
  const night = nightOf(caseId);
  const m = new Map<string, CommonRow>();
  for (const r of filterRecords(caseId, { subjects, tod: p.tod, from: p.from, to: p.to })) {
    if (subjNums.has(r.b_party)) continue;
    if (p.hideService !== false && r.party_kind && r.party_kind !== 'number') continue;
    let x = m.get(r.b_party);
    if (!x) { x = { number: r.b_party, per: {}, total: 0, night: 0, records: [], subjects: [] }; m.set(r.b_party, x); }
    x.per[r.subject] = (x.per[r.subject] || 0) + 1; x.total++; x.records.push(r);
    if (night(r.start_ts)) x.night++;
  }
  const min = p.min || 1;
  return [...m.values()]
    .map((x) => ({ ...x, subjects: Object.keys(x.per).sort(), service: serviceLabel(x.number) }))
    .filter((x) => x.subjects.length >= 2 && x.subjects.every((s) => x.per[s] >= min))
    .filter((x) => !(p.hideService && x.service))
    .sort((a, b) => b.subjects.length - a.subjects.length || b.total - a.total);
}

export interface DirectRow { a: string; b: string; count: number; aToB: number; bToA: number; records: CallRecord[] }
export function directLinks(caseId: string, f: Filter = {}): DirectRow[] {
  const subs = subjectsOf(caseId);
  const byNum = new Map(subs.map((s) => [s.number, s.letter]));
  const m = new Map<string, DirectRow>();
  const seen = new Set<string>();
  for (const r of filterRecords(caseId, f)) {
    const other = byNum.get(r.b_party);
    if (!other) continue;
    const [a, b] = [r.subject, other].sort();
    const k = a + b;
    const dedupe = `${a}${b}${r.start_ts}`;
    let x = m.get(k);
    if (!x) { x = { a, b, count: 0, aToB: 0, bToA: 0, records: [] }; m.set(k, x); }
    x.records.push(r);
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    x.count++;
    const out = r.call_type === 'MO' || r.call_type === 'SMS-O';
    if ((r.subject === a) === out) x.aToB++; else x.bToA++;
  }
  return [...m.values()];
}

export function timeline(caseId: string, p: { from?: number; to?: number; subjects?: string[] }) {
  const shared = sharedSet(caseId);
  return filterRecords(caseId, p).sort((a, b) => a.start_ts - b.start_ts).map((r) => ({ r, shared: shared.has(r.b_party) }));
}

export const towerOf = (cell: string) => db.towers.find((t) => t.cell_id === cell);

export interface Stop { n: number; cell: string; area: string; lat?: number; lon?: number; first: number; last: number; count: number; records: CallRecord[] }
export function towerSequence(caseId: string, p: { subject: string; from?: number; to?: number }) {
  const recs = filterRecords(caseId, { subjects: [p.subject], from: p.from, to: p.to }).sort((a, b) => a.start_ts - b.start_ts);
  const stops: Stop[] = [];
  const unknown: CallRecord[] = [];
  for (const r of recs) {
    const t = towerOf(r.cell_first);
    if (!t) { unknown.push(r); continue; }
    const last = stops[stops.length - 1];
    if (last && last.cell === r.cell_first) { last.last = r.start_ts; last.count++; last.records.push(r); }
    else stops.push({ n: stops.length + 1, cell: t.cell_id, area: t.area, lat: t.lat, lon: t.lon, first: r.start_ts, last: r.start_ts, count: 1, records: [r] });
  }
  return { stops, unknown };
}

export function usualTowers(caseId: string, subject: string) {
  const night = nightOf(caseId);
  const n = new Map<string, CallRecord[]>(), d = new Map<string, CallRecord[]>();
  for (const r of filterRecords(caseId, { subjects: [subject] })) {
    if (!towerOf(r.cell_first)) continue;
    const m = night(r.start_ts) ? n : d;
    if (!m.has(r.cell_first)) m.set(r.cell_first, []);
    m.get(r.cell_first)!.push(r);
  }
  const fmt = (m: Map<string, CallRecord[]>) => [...m.entries()].map(([cell, records]) => ({ cell, area: towerOf(cell)!.area, count: records.length, records })).sort((a, b) => b.count - a.count);
  return { night: fmt(n), day: fmt(d) };
}

export interface Occasion { id: string; cell: string; area: string; a: CallRecord; b: CallRecord; gapMin: number; pair: string }
export function colocation(caseId: string, p: { pair?: string[]; gap?: number; tod?: 'night' | 'day' | 'all' } = {}): Occasion[] {
  const gap = (p.gap ?? thresholdsOf(caseId).colocGap) * 60000;
  const subs = suspects(caseId).map((s) => s.letter);
  const pairs: [string, string][] = [];
  if (p.pair?.length === 2) pairs.push([p.pair[0], p.pair[1]].sort() as [string, string]);
  else for (let i = 0; i < subs.length; i++) for (let j = i + 1; j < subs.length; j++) pairs.push([subs[i], subs[j]]);
  const night = nightOf(caseId);
  const out: Occasion[] = [];
  for (const [x, y] of pairs) {
    const ra = filterRecords(caseId, { subjects: [x] }).filter((r) => towerOf(r.cell_first));
    const rb = filterRecords(caseId, { subjects: [y] }).filter((r) => towerOf(r.cell_first));
    const byCell = new Map<string, CallRecord[]>();
    for (const r of rb) { if (!byCell.has(r.cell_first)) byCell.set(r.cell_first, []); byCell.get(r.cell_first)!.push(r); }
    const used = new Set<string>();
    for (const a of ra) {
      const cands = byCell.get(a.cell_first) || [];
      let best: CallRecord | undefined, bd = Infinity;
      for (const b of cands) { const d = Math.abs(b.start_ts - a.start_ts); if (d <= gap && d < bd) { bd = d; best = b; } }
      if (!best || used.has(best.record_id)) continue;
      if (p.tod === 'night' && !night(a.start_ts)) continue;
      if (p.tod === 'day' && night(a.start_ts)) continue;
      used.add(best.record_id);
      out.push({ id: `${a.record_id}-${best.record_id}`, cell: a.cell_first, area: towerOf(a.cell_first)!.area, a, b: best, gapMin: Math.round(bd / 60000), pair: x + y });
    }
  }
  return out.sort((a, b) => a.a.start_ts - b.a.start_ts);
}

export interface DeviceChange { subject: string; kind: 'Handset change' | 'SIM change'; from: string; to: string; at: number; before: CallRecord; after: CallRecord; beforeCount: number; afterCount: number }
export function deviceChanges(caseId: string) {
  const changes: DeviceChange[] = [];
  const possibleErrors: CallRecord[] = [];
  for (const s of subjectsOf(caseId)) {
    const recs = filterRecords(caseId, { subjects: [s.letter] }).sort((a, b) => a.start_ts - b.start_ts);
    const imeiCount = new Map<string, number>(), imsiCount = new Map<string, number>();
    for (const r of recs) { imeiCount.set(r.imei, (imeiCount.get(r.imei) || 0) + 1); imsiCount.set(r.imsi, (imsiCount.get(r.imsi) || 0) + 1); }
    for (const r of recs) if (r.imei && imeiCount.get(r.imei) === 1 && imeiCount.size > 1) possibleErrors.push(r);
    let prev: CallRecord | undefined;
    for (const r of recs) {
      if (!r.imei || imeiCount.get(r.imei) === 1) continue;
      if (prev && prev.imei !== r.imei) changes.push({ subject: s.letter, kind: 'Handset change', from: prev.imei, to: r.imei, at: r.start_ts, before: prev, after: r, beforeCount: imeiCount.get(prev.imei)!, afterCount: imeiCount.get(r.imei)! });
      prev = r;
    }
    let pv: CallRecord | undefined;
    for (const r of recs) {
      if (!r.imsi || imsiCount.get(r.imsi) === 1) continue;
      if (pv && pv.imsi !== r.imsi) changes.push({ subject: s.letter, kind: 'SIM change', from: pv.imsi, to: r.imsi, at: r.start_ts, before: pv, after: r, beforeCount: imsiCount.get(pv.imsi)!, afterCount: imsiCount.get(r.imsi)! });
      pv = r;
    }
  }
  return { changes: changes.sort((a, b) => a.at - b.at), possibleErrors };
}

export function deviceUsage(caseId: string, imei: string) {
  const recs = filterRecords(caseId, { imei }).sort((a, b) => a.start_ts - b.start_ts);
  const m = new Map<string, { number: string; imsi: string; subject: string; first: CallRecord; last: CallRecord; count: number }>();
  for (const r of recs) {
    const k = r.a_party + '|' + r.imsi;
    const x = m.get(k);
    if (!x) m.set(k, { number: r.a_party, imsi: r.imsi, subject: r.subject, first: r, last: r, count: 1 });
    else { x.last = r; x.count++; }
  }
  return { combos: [...m.values()], records: recs };
}

export const TOLERANCE_S = 60;
export function ipdrMatch(caseId: string, p: { ip?: string; port?: number; t?: number }) {
  return caseSessions(caseId).filter((s) => {
    if (p.ip && s.public_ip !== p.ip) return false;
    if (p.port && s.public_port !== p.port) return false;
    if (p.t != null && (p.t < s.start_ts - TOLERANCE_S * 1000 || p.t > s.end_ts + TOLERANCE_S * 1000)) return false;
    return true;
  }).sort((a, b) => a.start_ts - b.start_ts);
}

export function ipdrDestinations(caseId: string) {
  const m = new Map<string, { label: string; sessions: IpdrSession[]; bytes: number }>();
  for (const s of caseSessions(caseId)) {
    const label = s.service_hint || 'No reference label';
    if (!m.has(label)) m.set(label, { label, sessions: [], bytes: 0 });
    const x = m.get(label)!; x.sessions.push(s); x.bytes += s.bytes_down + s.bytes_up;
  }
  return [...m.values()].sort((a, b) => b.sessions.length - a.sessions.length);
}

export interface Pattern { id: string; kind: 'Night activity' | 'Burst then silence' | 'New contact' | 'Long silence' | 'One-way contact'; subject: string; sentence: string; records: CallRecord[]; number?: string }

export function patterns(caseId: string): Pattern[] {
  const t = thresholdsOf(caseId);
  const night = nightOf(caseId);
  const out: Pattern[] = [];
  const caseRecs = caseRecords(caseId);
  const periodStart = Math.min(...caseRecs.map((r) => r.start_ts));
  const periodEnd = Math.max(...caseRecs.map((r) => r.start_ts));
  for (const s of suspects(caseId)) {
    const recs = filterRecords(caseId, { subjects: [s.letter] }).sort((a, b) => a.start_ts - b.start_ts);
    if (!recs.length) continue;
    const nightRecs = recs.filter((r) => night(r.start_ts));
    const share = Math.round((nightRecs.length / recs.length) * 100);
    if (share >= t.nightShare) out.push({ id: `night-${s.letter}`, kind: 'Night activity', subject: s.letter, sentence: `${s.letter}: ${share} percent of records (${fmtInt(nightRecs.length)} of ${fmtInt(recs.length)}) fall between ${nightLabel(caseId)}.`, records: nightRecs });
    const byNum = new Map<string, CallRecord[]>();
    for (const r of recs) { if (!byNum.has(r.b_party)) byNum.set(r.b_party, []); byNum.get(r.b_party)!.push(r); }
    for (const [num, rs] of byNum) {
      if (subjectByNumber(caseId, num)) continue;
      const first = rs[0].start_ts, last = rs[rs.length - 1].start_ts;
      const span = (last - first) / 3600000;
      if (rs.length >= t.burstMin && span <= t.burstHours && (periodEnd - last) / 86400000 >= t.silenceDays) {
        out.push({ id: `burst-${s.letter}-${num}`, kind: 'Burst then silence', subject: s.letter, number: num, sentence: `${s.letter}: ${rs.length} calls to ${fmtMsisdn(num)} between ${fmtShortDM(first)} and ${fmtShortDM(last)}, then none.`, records: rs });
      } else if (rs.length >= t.newContactMin && (first - periodStart) / 86400000 >= 20 && span <= 72) {
        out.push({ id: `new-${s.letter}-${num}`, kind: 'New contact', subject: s.letter, number: num, sentence: `${s.letter}: first contact with ${fmtMsisdn(num)} on ${fmtShortDM(first)}, ${rs.length} records since.`, records: rs });
      }
      const outs = rs.filter((r) => r.call_type === 'MO' || r.call_type === 'SMS-O').length;
      if (rs.length >= t.oneWayMin && (outs === rs.length || outs === 0) && !(rs.length >= t.burstMin && span <= t.burstHours)) {
        out.push({ id: `oneway-${s.letter}-${num}`, kind: 'One-way contact', subject: s.letter, number: num, sentence: `${s.letter}: all ${rs.length} records with ${fmtMsisdn(num)} are ${outs ? 'outgoing' : 'incoming'}.`, records: rs });
      }
    }
    for (let i = 1; i < recs.length; i++) {
      const g = (recs[i].start_ts - recs[i - 1].start_ts) / 86400000;
      if (g >= t.silenceDays) out.push({ id: `silence-${s.letter}-${recs[i].record_id}`, kind: 'Long silence', subject: s.letter, sentence: `${s.letter}: no records for ${Math.floor(g)} days, from ${fmtShortDM(recs[i - 1].start_ts)} to ${fmtShortDM(recs[i].start_ts)}.`, records: [recs[i - 1], recs[i]] });
    }
  }
  const dismissed = new Set(db.patternDismissed.filter((d) => d.caseId === caseId).map((d) => d.id));
  return out.map((p) => ({ ...p, dismissed: dismissed.has(p.id) })) as (Pattern & { dismissed: boolean })[];
}

export interface Factor { subject: string; shared: number; direct: number; nightShare: number; devices: number; coloc: number; patterns: number; priorRecord: string; records: CallRecord[] }
export function mostConnected(caseId: string): Factor[] {
  const com = common(caseId, { hideService: true });
  const dl = directLinks(caseId);
  const dc = deviceChanges(caseId).changes;
  const co = colocation(caseId, {});
  const pt = patterns(caseId);
  const night = nightOf(caseId);
  return subjectsOf(caseId).map((s) => {
    const recs = filterRecords(caseId, { subjects: [s.letter] });
    const sharedRows = com.filter((c) => c.per[s.letter]);
    const poi = db.checks.filter((c) => c.caseId === caseId && c.outcome === 'Attached').flatMap((c) => c.decisions.filter((d) => d.choice === 'attached').map((d) => db.persons.find((p) => p.id === d.personId)!));
    const prior = poi.filter((p) => p && p.numbers.some((n) => sharedRows.some((r) => r.number === n)));
    return {
      subject: s.letter, shared: sharedRows.length, direct: dl.filter((d) => d.a === s.letter || d.b === s.letter).reduce((a, d) => a + d.count, 0),
      nightShare: recs.length ? Math.round((recs.filter((r) => night(r.start_ts)).length / recs.length) * 100) : 0,
      devices: dc.filter((d) => d.subject === s.letter).length, coloc: co.filter((o) => o.pair.includes(s.letter)).length,
      patterns: pt.filter((p) => p.subject === s.letter && p.kind !== 'Long silence').length,
      priorRecord: prior.length ? `Context only: a contact of ${s.letter} matches ${prior.length} person in records check (capped at 5 percent weight, shown separately)` : 'None attached',
      records: sharedRows.flatMap((r) => r.records.filter((x) => x.subject === s.letter)).slice(0, 200),
    };
  });
}

export function caseSummary(caseId: string) {
  const recs = caseRecords(caseId);
  const subs = subjectsOf(caseId);
  const com = common(caseId, { hideService: true });
  const gaps: string[] = [];
  const unknown = recs.filter((r) => !towerOf(r.cell_first) && r.cell_first);
  if (unknown.length) gaps.push(`${unknown.length} records at towers missing from the tower list`);
  if (!db.files.some((f) => f.caseId === caseId && f.type === 'Subscriber details')) gaps.push('no subscriber details received');
  const flagged = db.records.filter((r) => r.case_id === caseId && !usable(r));
  if (flagged.length) gaps.push(`${flagged.length} rows set aside by quality checks (duplicates, invalid dates, out of scope)`);
  const from = recs.length ? Math.min(...recs.map((r) => r.start_ts)) : 0, to = recs.length ? Math.max(...recs.map((r) => r.start_ts)) : 0;
  return { recs, subs, top: com.slice(0, 3), gaps, from, to };
}

export function crossCaseIdentifiers(caseId: string) {
  const c = getCase(caseId)!;
  if (!c.crossCase) return [];
  const mine = new Map<string, number>();
  for (const r of caseRecords(caseId)) mine.set(r.b_party, (mine.get(r.b_party) || 0) + 1);
  const out: { identifier: string; kind: 'number'; otherCase: string; otherTitle: string; count: number; mine: number; linked: boolean }[] = [];
  for (const other of db.cases) {
    if (other.id === caseId || !other.crossCase || other.unitId !== c.unitId) continue;
    const counts = new Map<string, number>();
    for (const r of db.records.filter((x) => x.case_id === other.id && usable(x))) { counts.set(r.b_party, (counts.get(r.b_party) || 0) + 1); counts.set(r.a_party, (counts.get(r.a_party) || 0) + 0); }
    for (const [n, cnt] of counts) {
      if (!cnt || !mine.has(n) || serviceLabel(n)) continue;
      const linked = db.links.some((l) => l.status === 'Accepted' && ((l.caseA === caseId && l.caseB === other.id) || (l.caseB === caseId && l.caseA === other.id)));
      out.push({ identifier: n, kind: 'number', otherCase: other.id, otherTitle: other.title, count: cnt, mine: mine.get(n)!, linked });
    }
  }
  return out.sort((a, b) => b.count - a.count);
}

export function activityByHour(caseId: string, subject: string) {
  const hours = Array.from({ length: 24 }, () => 0);
  for (const r of filterRecords(caseId, { subjects: [subject] })) hours[new Date(r.start_ts).getUTCHours()]++;
  return hours;
}

export function weeklyPattern(caseId: string, number: string) {
  const recs = filterRecords(caseId, { number });
  const weeks = new Map<string, Record<string, number>>();
  for (const r of recs) {
    const d = new Date(r.start_ts);
    const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)));
    const k = fmtShortDM(monday.getTime());
    if (!weeks.has(k)) weeks.set(k, {});
    weeks.get(k)![r.subject] = (weeks.get(k)![r.subject] || 0) + 1;
  }
  return [...weeks.entries()];
}

export function towerUse(caseId: string, cell: string) {
  const recs = filterRecords(caseId, { cell }).sort((a, b) => a.start_ts - b.start_ts);
  const per = new Map<string, CallRecord[]>();
  for (const r of recs) { if (!per.has(r.subject)) per.set(r.subject, []); per.get(r.subject)!.push(r); }
  return { recs, per: [...per.entries()].map(([subject, rs]) => ({ subject, count: rs.length, first: rs[0].start_ts, last: rs[rs.length - 1].start_ts, records: rs })) };
}

export const describeRecord = (r: CallRecord) => `${r.subject} ${r.call_type} ${fmtMsisdn(r.b_party)} ${fmtDateTime(r.start_ts)}`;
export { fmtTime };
