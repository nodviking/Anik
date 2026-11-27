// Chart data for TRINETRA's shared visuals, computed from the case records only (never by a model). Each mark
// carries its source rows, so a click opens exactly the rows behind it. See docs/data-display.md.
import { db } from '../server/store';
import * as A from '../server/analytics';
import * as X3 from '../server/analytics3';
import type { CallRecord, Citation } from '../server/types';

const cite = (r: CallRecord): Citation => ({ fileId: r.file_id, row: r.row_no, recordId: r.record_id });
const DAY = 86400000;
export const dayOf = (t: number) => Math.floor(t / DAY) * DAY;
/** The reported hand over time of the case (from the complaint), drawn as an annotation wherever time is an axis. */
export const handoverOf = (caseId: string) => db.cases.find((c) => c.id === caseId)?.handover;

// ---------------------------------------------------------------- ranked bar list
export interface RankRow { key: string; label: string; value: number; out: number; inn: number; night: number; highlight?: boolean; cites: Citation[] }
export function rankedContacts(caseId: string, subject: string, n = 8, highlight?: string): RankRow[] {
  return A.contacts(caseId, { subjects: [subject] }).filter((c) => /^\+\d{10,}$/.test(c.number)).sort((a, b) => b.count - a.count).slice(0, n)
    .map((c) => ({ key: c.number, label: c.number, value: c.count, out: c.outCount, inn: c.inCount, night: c.night, highlight: c.number === highlight, cites: c.records.map(cite) }));
}

// ---------------------------------------------------------------- activity calendar (days by hours)
export interface CalendarData { subject: string; days: number[]; cells: { day: number; hour: number; n: number; cites: Citation[] }[]; max: number }
export function activityCalendar(caseId: string, subject: string): CalendarData {
  const m = new Map<string, { day: number; hour: number; n: number; cites: Citation[] }>();
  const days = new Set<number>();
  for (const r of A.caseRecords(caseId)) {
    if (r.subject !== subject) continue;
    const d = dayOf(r.start_ts), h = new Date(r.start_ts).getUTCHours(); days.add(d);
    const k = `${d}|${h}`; const e = m.get(k) || { day: d, hour: h, n: 0, cites: [] }; e.n++; if (e.cites.length < 200) e.cites.push(cite(r)); m.set(k, e);
  }
  const cells = [...m.values()];
  return { subject, days: [...days].sort((a, b) => a - b), cells, max: Math.max(1, ...cells.map((c) => c.n)) };
}

// ---------------------------------------------------------------- swimlane for one day
export interface Lane { key: string; ticks: { t: number; cite: Citation }[]; segments: { label: string; from: number; to: number; cites: Citation[] }[] }
export function dayLanes(caseId: string, day: number, keys?: string[]): Lane[] {
  const lanes = keys || A.suspects(caseId).map((s) => s.letter);
  const recs = A.caseRecords(caseId).filter((r) => r.start_ts >= day && r.start_ts < day + DAY).sort((a, b) => a.start_ts - b.start_ts);
  return lanes.map((key) => {
    const rs = recs.filter((r) => r.subject === key || r.a_party === key);
    const segments: Lane['segments'] = [];
    for (const r of rs) {
      if (!r.cell_first) continue;
      const label = X3.placeLabel(r.cell_first).split(',')[0];
      const last = segments[segments.length - 1];
      if (last && last.label === label) { last.to = r.start_ts; last.cites.push(cite(r)); } else segments.push({ label, from: r.start_ts, to: r.start_ts, cites: [cite(r)] });
    }
    return { key, ticks: rs.map((r) => ({ t: r.start_ts, cite: cite(r) })), segments };
  });
}

// ---------------------------------------------------------------- route chart (Marey): sites in road order, time on x
export interface RouteData { sites: string[]; series: { key: string; points: { t: number; site: number; cite: Citation }[] }[]; from: number; to: number }
export function routeChart(caseId: string, keys: string[], from: number, to: number): RouteData {
  const all = [...A.caseRecords(caseId), ...A.dumpRecords(caseId)].filter((r) => r.start_ts >= from && r.start_ts <= to && (keys.includes(r.subject) || keys.includes(r.a_party)));
  // Road order along the Jaipur to Ajmer corridor: east to west by tower longitude. Cells missing from the tower
  // list sit between the towers seen just before and just after them, labelled as unknown.
  const lon = new Map<string, number[]>();
  for (const r of all) { const t = r.cell_first && A.towerOf(r.cell_first); if (!t) continue; const l = X3.placeLabel(r.cell_first); lon.set(l, [...(lon.get(l) || []), t.lon]); }
  const known = [...lon.entries()].map(([l, xs]) => ({ l, x: xs.reduce((a, b) => a + b, 0) / xs.length })).sort((a, b) => b.x - a.x).map((s) => s.l);
  const UNKNOWN = 'Cell not in tower list';
  const sites = [...known];
  const hasUnknown = all.some((r) => r.cell_first && !A.towerOf(r.cell_first));
  if (hasUnknown) {
    // place the unknown row next to the site most often seen right before an unknown cell
    const before = new Map<string, number>();
    const sorted = [...all].sort((a, b) => a.start_ts - b.start_ts);
    sorted.forEach((r, i) => { if (r.cell_first && !A.towerOf(r.cell_first)) { const p = sorted.slice(0, i).reverse().find((x) => x.cell_first && A.towerOf(x.cell_first)); if (p) { const l = X3.placeLabel(p.cell_first); before.set(l, (before.get(l) || 0) + 1); } } });
    const anchor = [...before.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    sites.splice(anchor ? sites.indexOf(anchor) + 1 : sites.length, 0, UNKNOWN);
  }
  const series = keys.map((key) => ({
    key,
    points: all.filter((r) => (r.subject === key || r.a_party === key) && r.cell_first).sort((a, b) => a.start_ts - b.start_ts)
      .map((r) => ({ t: r.start_ts, site: sites.indexOf(A.towerOf(r.cell_first) ? X3.placeLabel(r.cell_first) : UNKNOWN), cite: cite(r) })).filter((p) => p.site >= 0),
  }));
  return { sites, series, from, to };
}

// ---------------------------------------------------------------- handset ribbon
export interface RibbonLane { imei: string; spans: { sim: string; code?: string; from: number; to: number; rows: number; cites: Citation[] }[]; change?: number }
export function handsetRibbon(caseId: string): RibbonLane[] {
  const sims = X3.simChanges(caseId);
  const want = new Set(sims.map((x) => x.handset));
  return X3.handsets(caseId).filter((h) => want.has(h.imei14) || h.sims.length > 1).map((h) => ({
    imei: h.imei, spans: h.sims.map((s) => ({ sim: s.sim, code: s.code, from: s.first, to: s.last, rows: s.rows, cites: s.cites })),
    change: sims.find((x) => x.handset === h.imei14)?.to.first,
  }));
}

// ---------------------------------------------------------------- presence dot plot at tower dump sites
export interface PresenceDot { number: string; code?: string; site: number; t: number; kind: 'subject' | 'flagged' | 'bystander'; cites: Citation[] }
export function presenceDots(caseId: string, from?: number, to?: number): { sites: string[]; dots: PresenceDot[]; from: number; to: number } {
  const sites = X3.dumpSites(caseId);
  const flagged = new Set([...X3.simChanges(caseId).map((x) => x.to.sim), ...A.suspects(caseId).flatMap((s) => X3.dumpRoute(caseId, s.number).filter((r) => !r.code).map((r) => r.number))]);
  const dots: PresenceDot[] = [];
  for (const p of X3.dumpPresence(caseId, { from, to })) for (const s of p.sites) {
    const i = sites.findIndex((x) => x.key === s.key);
    if (i < 0) continue;
    const kind: PresenceDot['kind'] = p.code && /^S\d$/.test(p.code) ? 'subject' : flagged.has(p.number) || p.code ? 'flagged' : 'bystander';
    dots.push({ number: p.number, code: p.code, site: i, t: s.first, kind, cites: s.rows });
  }
  const ts = dots.map((d) => d.t);
  return { sites: sites.map((s) => s.label), dots, from: from ?? Math.min(...ts), to: to ?? Math.max(...ts) };
}

// ---------------------------------------------------------------- data quality file bars
export interface FileBar { id: string; name: string; used: number; duplicate: number; overlap: number; damaged: number; outOfScope: number; total: number }
export function fileBars(caseId: string): FileBar[] {
  return db.files.filter((f) => f.caseId === caseId && f.type !== 'Image' && f.type !== 'Tower list').map((f) => {
    const rs = db.records.filter((r) => r.file_id === f.id);
    const has = (fl: string) => rs.filter((r) => r.flags.includes(fl as never)).length;
    const damaged = has('damaged'), duplicate = has('duplicate'), overlap = has('same_event'), outOfScope = has('out_of_scope');
    return { id: f.id, name: f.name, damaged, duplicate, overlap, outOfScope, used: Math.max(0, rs.length - damaged - duplicate - overlap - outOfScope), total: rs.length };
  });
}

/** A single figure with context: the value against the median of its peers. */
export function withContext(value: number, peers: number[]): string {
  const s = [...peers].sort((a, b) => a - b); const med = s.length ? s[Math.floor(s.length / 2)] : 0;
  return med > 0 ? `${(value / med).toFixed(1)} times the median` : '';
}
