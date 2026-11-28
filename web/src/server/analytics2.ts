// New named analyses: CGNAT resolver, co-travel matcher, silent handover, dark calls and Lead Hunter.
// Pure functions over the case data. Every result keeps its source rows. Python computes in the unit server build;
// these mirror the same rules so the training server answers identically.
import { cached, db } from './store';
import * as A from './analytics';
import { LOGINS } from './cgnatSamples';
import * as X3 from './analytics3';
import type { CallRecord, IpdrSession, Citation } from './types';
import { fmtDateTime, fmtMsisdn, fmtTime } from '../lib/format';

const H = 3600000, MIN = 60000;
const IST_OFFSET = 5.5 * H;
export const cite = (r: { file_id: string; row_no: number; record_id?: string; session_id?: string }): Citation => ({ fileId: r.file_id, row: r.row_no, recordId: r.record_id || r.session_id });

// ---------------------------------------------------------------- CGNAT line parser
export type Zone = 'UTC' | 'IST' | string; // or an explicit offset such as +05:30
export interface Span { start: number; end: number; kind: 'ip' | 'port' | 'date' | 'time' | 'zone' }
export interface ParsedLine {
  raw: string; ip?: string; port?: number; y?: number; mo?: number; d?: number; h?: number; mi?: number; s?: number; secondsMissing?: boolean;
  zone?: Zone | null; zoneText?: string; spans: Span[]; problems: string[]; dateOrderNote?: string;
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const mon = (t: string) => MONTHS.indexOf(t.slice(0, 3).toLowerCase()) + 1;

/** Parses a reply line with fixed rules. It never guesses a time zone: a missing zone is reported as a problem. */
export function parseLoginLine(raw: string): ParsedLine {
  const out: ParsedLine = { raw, spans: [], problems: [] };
  let masked = raw;
  const mask = (start: number, end: number) => { masked = masked.slice(0, start) + ' '.repeat(end - start) + masked.slice(end); };
  // IPv6 in brackets with port, then IPv4 with optional :port
  const v6 = /\[([0-9a-f:]{3,39})\](?::(\d{1,5}))?/i.exec(raw) || /(?<![\w:])((?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4})?)(?![\w:])/i.exec(raw);
  const v4 = /(?<![\d.])(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?(?![\d.])/.exec(raw);
  const ipm = v4 || v6;
  if (ipm) {
    out.ip = ipm[1].toLowerCase();
    const ipStart = ipm.index + ipm[0].indexOf(ipm[1]);
    out.spans.push({ start: ipStart, end: ipStart + ipm[1].length, kind: 'ip' });
    if (ipm[2]) { const ps = ipm.index + ipm[0].lastIndexOf(ipm[2]); out.port = +ipm[2]; out.spans.push({ start: ps, end: ps + ipm[2].length, kind: 'port' }); }
    mask(ipm.index, ipm.index + ipm[0].length);
  } else out.problems.push('No IP address found.');
  if (out.port == null) {
    const pm = /\bport\s*(?:no\.?|number)?\s*[:#]?\s*(\d{1,5})\b/i.exec(masked);
    if (pm) { const ps = pm.index + pm[0].lastIndexOf(pm[1]); out.port = +pm[1]; out.spans.push({ start: ps, end: ps + pm[1].length, kind: 'port' }); mask(pm.index, pm.index + pm[0].length); }
  }
  if (out.port == null) out.problems.push('No port found. Behind a shared address the port is needed to find one subscriber.');
  if (out.port != null && (out.port < 1 || out.port > 65535)) out.problems.push('The port must be between 1 and 65535.');
  // date
  const dateRes: [RegExp, (m: RegExpExecArray) => [number, number, number]][] = [
    [/\b(\d{4})-(\d{1,2})-(\d{1,2})(?=[T\s,]|$)/, (m) => [+m[1], +m[2], +m[3]]],
    [/\b(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-,]*(\d{4})\b/, (m) => [+m[3], mon(m[2]), +m[1]]],
    [/\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/, (m) => [+m[3], mon(m[1]), +m[2]]],
    [/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/, (m) => [+m[3], +m[2], +m[1]]],
    [/\b(\d{4})\/(\d{1,2})\/(\d{1,2})\b/, (m) => [+m[1], +m[2], +m[3]]],
  ];
  for (const [re, f] of dateRes) {
    const m = re.exec(masked);
    if (!m) continue;
    const [y, mo, d] = f(m);
    if (!mo || mo > 12 || d < 1 || d > 31) continue;
    Object.assign(out, { y, mo, d });
    out.spans.push({ start: m.index, end: m.index + m[0].length, kind: 'date' });
    if (re.source.startsWith('\\b(\\d{1,2})[/.]') && +m[1] <= 12 && +m[2] <= 12) out.dateOrderNote = 'Day and month are both 12 or less; read as day first. Check the reply.';
    mask(m.index, m.index + m[0].length);
    break;
  }
  if (out.y == null) out.problems.push('No date found.');
  const tm = /(?<![\d:])(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(am|pm)?/i.exec(masked);
  if (tm) {
    let h = +tm[1];
    if (tm[4]) { const pm = tm[4].toLowerCase() === 'pm'; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
    Object.assign(out, { h, mi: +tm[2], s: tm[3] ? +tm[3] : 0, secondsMissing: !tm[3] });
    out.spans.push({ start: tm.index, end: tm.index + tm[0].length, kind: 'time' });
    if (h > 23 || +tm[2] > 59) out.problems.push('The time is not valid.');
    mask(tm.index, tm.index + tm[0].length);
    // zone right after the time first, then anywhere
    const after = masked.slice(tm.index + tm[0].length);
    const zm = /^\s*(?:(Z)\b|\(?\b(UTC|GMT|IST)\b\)?|([+-]\d{2}:?\d{2})\b)/i.exec(after) || /\b(?:(Z)(?=\s|$)|(UTC|GMT|IST)|([+-]\d{2}:\d{2}))\b/i.exec(masked);
    if (zm) {
      const z = zm[1] || zm[2] || zm[3];
      const base = zm === null ? 0 : (after.startsWith(zm[0]) && zm.index === 0 ? tm.index + tm[0].length : 0);
      const pos = base ? base + zm[0].indexOf(z) : masked.indexOf(z);
      out.zoneText = z;
      out.zone = /^z$|^utc$|^gmt$/i.test(z) ? 'UTC' : /^ist$/i.test(z) ? 'IST' : z.length === 5 ? `${z.slice(0, 3)}:${z.slice(3)}` : z;
      if (pos >= 0) out.spans.push({ start: pos, end: pos + z.length, kind: 'zone' });
    } else { out.zone = null; out.problems.push('No time zone found. Choose the zone the platform used; the system does not guess it.'); }
  } else out.problems.push('No time found.');
  out.spans.sort((a, b) => a.start - b.start);
  return out;
}

/** The instant as an IST wall-clock epoch (the convention used across the case data). */
export function toIst(p: Pick<ParsedLine, 'y' | 'mo' | 'd' | 'h' | 'mi' | 's'>, zone: Zone): number | null {
  if (p.y == null || p.mo == null || p.d == null || p.h == null || p.mi == null) return null;
  const wall = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s || 0);
  if (zone === 'IST' || zone === '+05:30') return wall;
  if (zone === 'UTC' || zone === '+00:00' || zone === '-00:00') return wall + IST_OFFSET;
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(zone);
  if (!m) return null;
  const off = (m[1] === '-' ? -1 : 1) * (+m[2] * H + +m[3] * MIN);
  return wall - off + IST_OFFSET;
}
export const istToUtcText = (t: number) => fmtDateTime(t - IST_OFFSET, true);

export interface CgnatMatch { s: IpdrSession; reason: string; exact: boolean }
export interface CgnatResult {
  parsed: ParsedLine; zone: Zone | null; t: number | null; utcText?: string; istText?: string;
  matches: CgnatMatch[]; nearest: { s: IpdrSession; minutes: number }[]; status: 'needs-input' | 'one' | 'several' | 'none';
  cdr?: { before?: CallRecord; after?: CallRecord; window: CallRecord[]; towerBefore?: string; towerAfter?: string };
  subject?: string; tolerance: number; windowMin: number;
}

const inBlock = (s: IpdrSession, port: number) => (s.port_start && s.port_end ? port >= s.port_start && port <= s.port_end : s.public_port === port);

/** resolve_cgnat: line to subscriber, tower area at that second, and calls before and after. */
export function resolveCgnat(caseId: string, raw: string, o: { zone?: Zone; tolerance?: number; windowMin?: number; override?: Partial<ParsedLine>; pick?: string } = {}): CgnatResult {
  const tolerance = o.tolerance ?? 60, windowMin = o.windowMin ?? 15;
  const parsed = { ...parseLoginLine(raw), ...(o.override || {}) };
  const zone = o.zone || parsed.zone || null;
  const base: CgnatResult = { parsed, zone, t: null, matches: [], nearest: [], status: 'needs-input', tolerance, windowMin };
  if (!parsed.ip || parsed.port == null || !zone) return base;
  const t = toIst(parsed, zone);
  if (t == null) return base;
  const sessions = A.caseSessions(caseId).filter((s) => s.public_ip === parsed.ip);
  const tol = tolerance * 1000;
  const matches: CgnatMatch[] = [];
  for (const s of sessions) {
    if (!inBlock(s, parsed.port)) continue;
    const exact = t >= s.start_ts && t <= s.end_ts;
    if (!exact && !(t >= s.start_ts - tol && t <= s.end_ts + tol)) continue;
    const reason = `${s.port_start ? `Port ${parsed.port} is in block ${s.port_start} to ${s.port_end}` : `Port ${parsed.port} matches`}; ${exact ? 'login time is inside the session' : `login time is within ${tolerance} s of the session edge (clock tolerance)`}.`;
    matches.push({ s, reason, exact });
  }
  matches.sort((a, b) => Number(b.exact) - Number(a.exact) || a.s.start_ts - b.s.start_ts);
  if (o.pick) { const k = matches.filter((m) => m.s.session_id === o.pick); if (k.length) matches.splice(0, matches.length, ...k); }
  const res: CgnatResult = { ...base, t, utcText: istToUtcText(t), istText: fmtDateTime(t, true), matches, status: matches.length === 0 ? 'none' : matches.length === 1 ? 'one' : 'several' };
  if (res.status === 'none') {
    const same = sessions.filter((s) => inBlock(s, parsed.port!)).length ? sessions.filter((s) => inBlock(s, parsed.port!)) : sessions;
    res.nearest = same.map((s) => ({ s, minutes: Math.round(Math.min(Math.abs(t - s.start_ts), Math.abs(t - s.end_ts)) / MIN) })).sort((a, b) => a.minutes - b.minutes).slice(0, 3);
  }
  if (res.status === 'one') {
    const msisdn = matches[0].s.msisdn;
    const subj = db.subjects.find((x) => x.caseId === caseId && x.number === msisdn);
    res.subject = subj?.letter;
    const recs = A.caseRecords(caseId).filter((r) => r.a_party === msisdn || (subj && r.subject === subj.letter)).sort((a, b) => a.start_ts - b.start_ts);
    const w = windowMin * MIN;
    const window = recs.filter((r) => r.start_ts >= t - w && r.start_ts <= t + w);
    const before = [...recs].reverse().find((r) => r.start_ts <= t && r.cell_first);
    const after = recs.find((r) => r.start_ts > t && r.cell_first);
    res.cdr = { before, after, window, towerBefore: before?.cell_first, towerAfter: after?.cell_first };
  }
  return res;
}

// ---------------------------------------------------------------- co-travel
const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const R = 6371, dLat = ((b.lat - a.lat) * Math.PI) / 180, dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};
export const towerDistanceKm = (c1: string, c2: string) => { const a = A.towerOf(c1), b = A.towerOf(c2); return a && b ? km(a, b) : Infinity; };
/** Same site when cell IDs share the site prefix (sectors of one site), near when sites are within nearKm. */
export function placeRel(c1: string, c2: string, nearKm: number): 'same' | 'near' | 'far' {
  if (!c1 || !c2) return 'far';
  if (c1 === c2 || c1.slice(0, 7) === c2.slice(0, 7) && c1.slice(-4, -1) === c2.slice(-4, -1)) return 'same';
  return towerDistanceKm(c1, c2) <= nearKm ? 'near' : 'far';
}
export interface SeqEv { t: number; cell: string; src: Citation; kind: 'CDR' | 'IPDR' }
/** Every located event of the case by subject letter and by number, bucketed by day: built once per data epoch. */
function seqIndex(caseId: string): Map<string, Map<number, SeqEv[]>> {
  return cached(caseId, 'seqIndex', () => {
    const idx = new Map<string, Map<number, SeqEv[]>>();
    const put = (key: string, e: SeqEv) => { if (!key) return; const d = Math.floor(e.t / 86400000) * 86400000; let m = idx.get(key); if (!m) idx.set(key, (m = new Map())); let a = m.get(d); if (!a) m.set(d, (a = [])); a.push(e); };
    for (const list of [A.caseRecords(caseId), A.dumpRecords(caseId)]) for (const r of list) if (r.cell_first) { const e: SeqEv = { t: r.start_ts, cell: r.cell_first, src: cite(r), kind: 'CDR' }; put(r.subject, e); if (r.a_party !== r.subject) put(r.a_party, e); }
    for (const x of A.caseSessions(caseId)) if (x.cell && !x.port_start) put(x.subject || '', { t: x.start_ts, cell: x.cell, src: cite(x), kind: 'IPDR' });
    for (const m of idx.values()) for (const [d, a] of m) { a.sort((x, y) => x.t - y.t); m.set(d, a.filter((e, i) => i === 0 || e.cell !== a[i - 1].cell)); }
    return idx;
  });
}
/** Daily tower sequence of a subject (by letter) or a number (with +), from CDR, tower dump and IPDR events, consecutive repeats collapsed. */
export function dailySequence(caseId: string, letter: string, day: number): SeqEv[] {
  return seqIndex(caseId).get(letter)?.get(Math.floor(day / 86400000) * 86400000) || [];
}
export interface Run { a: SeqEv; b: SeqEv; rel: 'same' | 'near' }
/** Time-aware longest common subsequence; returns the longest run of consecutive matches and the total matches. */
export function lcsRun(x: SeqEv[], y: SeqEv[], windowMin: number, nearKm: number): { run: Run[]; total: number } {
  const n = x.length, m = y.length, w = windowMin * MIN;
  const ok = (i: number, j: number) => { const rel = placeRel(x[i].cell, y[j].cell, nearKm); return rel !== 'far' && Math.abs(x[i].t - y[j].t) <= w ? rel : null; };
  const L = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const R = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  let best = 0, bi = 0, bj = 0;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    if (ok(i - 1, j - 1)) { L[i][j] = L[i - 1][j - 1] + 1; R[i][j] = R[i - 1][j - 1] + 1; if (R[i][j] > best) { best = R[i][j]; bi = i; bj = j; } }
    else L[i][j] = Math.max(L[i - 1][j], L[i][j - 1]);
  }
  const run: Run[] = [];
  for (let k = 0; k < best; k++) { const i = bi - best + k, j = bj - best + k; run.push({ a: x[i], b: y[j], rel: ok(i, j)! as 'same' | 'near' }); }
  return { run, total: L[n][m] };
}
export interface CoTravelPair { a: string; b: string; day: number; run: Run[]; total: number; sites: number; direct: number; score: number; sentence: string }
/** co_travel: pairs of numbers whose daily tower sequences move together. */
export function coTravel(caseId: string, p: { subjects?: string[]; from?: number; to?: number; windowMin?: number; minRun?: number; nearKm?: number } = {}): CoTravelPair[] {
  return cached(caseId, `coTravel:${JSON.stringify(p)}`, () => coTravelRun(caseId, p));
}
function coTravelRun(caseId: string, p: { subjects?: string[]; from?: number; to?: number; windowMin?: number; minRun?: number; nearKm?: number }): CoTravelPair[] {
  const windowMin = p.windowMin ?? 10, minRun = p.minRun ?? 4, nearKm = p.nearKm ?? 1.5;
  const letters = (p.subjects?.length ? p.subjects : A.suspects(caseId).map((s) => s.letter)).sort();
  const recs = A.caseRecords(caseId);
  const days = new Set<number>();
  for (const r of recs) if ((!p.from || r.start_ts >= p.from) && (!p.to || r.start_ts <= p.to)) days.add(Math.floor(r.start_ts / 86400000) * 86400000);
  const out: CoTravelPair[] = [];
  const subs = A.subjectsOf(caseId);
  const num = (l: string) => subs.find((s) => s.letter === l)?.number || '';
  for (let i = 0; i < letters.length; i++) for (let j = i + 1; j < letters.length; j++) {
    const a = letters[i], b = letters[j];
    const direct = recs.filter((r) => (r.subject === a && r.b_party === num(b)) || (r.subject === b && r.b_party === num(a))).length;
    for (const day of days) {
      const x = dailySequence(caseId, a, day), y = dailySequence(caseId, b, day);
      if (x.length < minRun || y.length < minRun) continue;
      const { run, total } = lcsRun(x, y, windowMin, nearKm);
      if (run.length < minRun) continue;
      const sites = new Set(run.map((r) => r.a.cell.slice(0, 7))).size;
      const score = Math.round((run.length * 10 + total * 2 + sites * 3) * (direct === 0 ? 1.5 : 1));
      const f = run[0].a.t, l = run[run.length - 1].a.t;
      out.push({ a, b, day, run, total, sites, direct, score, sentence: `${a} and ${b} moved together through ${run.length} tower areas on ${fmtDateTime(day).slice(0, 10)}, ${fmtTime(f)} to ${fmtTime(l)}, with ${direct === 0 ? 'no direct calls' : `${direct} direct calls`}.` });
    }
  }
  // Numbers seen only in tower dumps, on a subject's route (no CDR of their own)
  for (const sub of A.suspects(caseId)) for (const r of X3.dumpRoute(caseId, sub.number).filter((x) => !x.code && x.close >= 2)) {
    const day = Math.floor(r.pairs[0].them / 86400000) * 86400000;
    const x = dailySequence(caseId, sub.letter, day), y = dailySequence(caseId, r.number, day);
    const { run, total } = lcsRun(x, y, Math.max(windowMin, 15), nearKm);
    if (run.length < 2 || out.some((o) => o.b === r.number)) continue;
    const f = run[0].a.t, l = run[run.length - 1].a.t;
    out.push({ a: sub.letter, b: r.number, day, run, total, sites: new Set(run.map((q) => q.a.cell.slice(0, 7))).size, direct: 0, score: Math.round((run.length * 10 + total * 2) * 1.5) + 5,
      sentence: `${sub.letter} and ${r.number.slice(3)} followed the same route through ${run.length} tower areas on ${fmtDateTime(day).slice(0, 10)}, ${fmtTime(f)} to ${fmtTime(l)}, with no calls between them in the received data.` });
  }
  return out.sort((x, y) => y.score - x.score);
}

/** Raises an open alert for each strong co-travel or handover result that has none yet. Runs after each dataset version. */
export function refreshAlerts(caseId: string, at: number) {
  const ids = new Set(db.alerts.filter((a) => a.caseId === caseId).map((a) => a.id));
  for (const p of coTravel(caseId)) {
    if (p.run.length < 6 || p.direct > 0) continue;
    const id = `AL-${caseId.slice(-4)}-${p.a}${p.b}-${fmtDateTime(p.day).slice(0, 5).replace('-', '')}`;
    if (ids.has(id)) continue;
    db.alerts.push({ id, caseId, kind: 'co-travel', text: p.sentence, at, status: 'Open', pair: [p.a, p.b], day: fmtDateTime(p.day).slice(0, 10) });
    const k = db.cases.find((x) => x.id === caseId);
    if (k?.severity === 'S1') for (const sv of db.officers.filter((o) => o.postings.some((q) => q.unitId === k.unitId && q.roles.includes('SV')))) db.notifications.push({ id: `N-${id}-${sv.id}`, to: sv.id, category: 'Case', caseId, text: `S1 case ${caseId}: ${p.sentence}`, at, href: `/cases/${caseId}/analysis/cotravel`, action: 'Check the alert', detail: 'Co-movement alert on a critical case.' });
  }
  for (const h of silentHandover(caseId).slice(0, 2)) {
    const id = `AL-${caseId.slice(-4)}-HO-${h.from}${h.to}`;
    if (ids.has(id) || h.score < 40) continue;
    db.alerts.push({ id, caseId, kind: 'handover', text: `Handover pattern to check: ${h.from} went silent ${fmtTime(h.silentAt)} at ${h.areaFrom}; ${h.to} first active ${fmtTime(h.firstAt)} at ${h.areaTo}.`, at, status: 'Open', pair: [h.from, h.to] });
  }
}

// ---------------------------------------------------------------- silent handover
export interface Handover { from: string; to: string; silentAt: number; firstAt: number; cellFrom: string; cellTo: string; areaFrom: string; areaTo: string; km: number; gapMin: number; silenceH: number; shared: string[]; profile: number; score: number; reasons: string[]; cites: Citation[] }
const hourProfile = (rs: CallRecord[]) => { const h = new Array(24).fill(0); for (const r of rs) h[new Date(r.start_ts).getUTCHours()]++; const t = rs.length || 1; return h.map((x) => x / t); };
const cosine = (a: number[], b: number[]) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] ** 2; y += b[i] ** 2; } return x && y ? d / Math.sqrt(x * y) : 0; };
/** silent_handover: a number goes quiet at a tower and another becomes active nearby soon after, sharing contacts. A pattern to check, never "same person". */
export function silentHandover(caseId: string, p: { gapMin?: number; radiusKm?: number; silenceH?: number } = {}): Handover[] {
  return cached(caseId, `handover:${JSON.stringify(p)}`, () => silentHandoverRun(caseId, p));
}
function silentHandoverRun(caseId: string, p: { gapMin?: number; radiusKm?: number; silenceH?: number }): Handover[] {
  const gapMin = p.gapMin ?? 15, radiusKm = p.radiusKm ?? 2, silenceH = p.silenceH ?? 6;
  const recs = A.caseRecords(caseId);
  const subs = A.suspects(caseId);
  const by = new Map(subs.map((s) => [s.letter, recs.filter((r) => r.subject === s.letter).sort((a, b) => a.start_ts - b.start_ts)]));
  const out: Handover[] = [];
  for (const s of subs) {
    const rs = by.get(s.letter)!;
    const top5 = A.contacts(caseId, { subjects: [s.letter] }).sort((a, b) => b.count - a.count).slice(0, 5).map((c) => c.number);
    for (let i = 0; i < rs.length; i++) {
      const r = rs[i], next = rs[i + 1];
      const silence = (next ? next.start_ts : Infinity) - r.start_ts;
      if (silence < silenceH * H || !r.cell_first) continue;
      for (const o of subs) {
        if (o.letter === s.letter) continue;
        const ors = by.get(o.letter)!;
        const first = ors[0];
        if (!first || !first.cell_first || first.start_ts < r.start_ts || first.start_ts - r.start_ts > gapMin * MIN) continue;
        const d = towerDistanceKm(r.cell_first, first.cell_first);
        if (d > radiusKm) continue;
        const day = ors.filter((x) => x.start_ts - first.start_ts <= 24 * H);
        const shared = [...new Set(day.map((x) => x.b_party).filter((n) => top5.includes(n)))];
        const profile = cosine(hourProfile(rs), hourProfile(ors));
        if (!shared.length && profile < 0.6) continue;
        const gap = Math.round((first.start_ts - r.start_ts) / MIN);
        const score = Math.round(40 * shared.length + 30 * profile + 20 * (1 - d / radiusKm) + 10 * (1 - gap / gapMin));
        const areaFrom = A.towerOf(r.cell_first)?.area || r.cell_first, areaTo = A.towerOf(first.cell_first)?.area || first.cell_first;
        out.push({
          from: s.letter, to: o.letter, silentAt: r.start_ts, firstAt: first.start_ts, cellFrom: r.cell_first, cellTo: first.cell_first, areaFrom, areaTo, km: Math.round(d * 10) / 10, gapMin: gap,
          silenceH: Number.isFinite(silence) ? Math.round(silence / H) : 0, shared, profile: Math.round(profile * 100) / 100, score,
          reasons: [`${s.letter} went silent ${fmtTime(r.start_ts)} on ${fmtDateTime(r.start_ts).slice(0, 10)} at ${areaFrom}${Number.isFinite(silence) ? ` for ${Math.round(silence / H)} h` : ', no later records'}.`, `${o.letter} (${fmtMsisdn(o.number)}) first active ${fmtTime(first.start_ts)} at ${areaTo}, ${Math.round(d * 10) / 10} km away, ${gap} min later.`, shared.length ? `${o.letter} called ${shared.length} of ${s.letter}'s top 5 contacts within 24 h.` : 'No shared top contacts.', `Time of day profile similarity ${Math.round(profile * 100)} percent.`],
          cites: [cite(r), cite(first), ...day.filter((x) => shared.includes(x.b_party)).map(cite)],
        });
      }
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------- dark calls
export interface DarkCall { subject: string; start: number; end: number; bytes: number; dest: string; port: number; gapFrom?: number; gapTo?: number; partner?: { subject: string; start: number; end: number; session: IpdrSession }; cites: Citation[] }
/** dark_calls: internet call candidates. UDP bursts to a VoIP port inside a gap in the voice CDR, cross matched with other subjects. */
export function darkCalls(caseId: string, p: { port?: number; minBytes?: number; tolS?: number } = {}): DarkCall[] {
  const port = p.port ?? 3478, minBytes = p.minBytes ?? 20000, tol = (p.tolS ?? 5) * 1000;
  const sess = A.caseSessions(caseId).filter((s) => s.dest_port === port && (!s.proto || /udp/i.test(s.proto)) && s.bytes_up + s.bytes_down >= minBytes && s.subject).sort((a, b) => a.subject!.localeCompare(b.subject!) || a.start_ts - b.start_ts);
  const recs = A.caseRecords(caseId).filter((r) => r.call_type === 'MO' || r.call_type === 'MT');
  const out: DarkCall[] = [];
  const seen = new Set<string>();
  for (const s of sess) {
    if (seen.has(s.session_id)) continue;
    const voice = recs.filter((r) => r.subject === s.subject).sort((a, b) => a.start_ts - b.start_ts);
    const overlaps = voice.some((r) => r.start_ts < s.end_ts && r.start_ts + r.duration_s * 1000 > s.start_ts);
    if (overlaps) continue;
    const prev = [...voice].reverse().find((r) => r.start_ts + r.duration_s * 1000 <= s.start_ts);
    const next = voice.find((r) => r.start_ts >= s.end_ts);
    const partner = sess.find((o) => o.subject !== s.subject && Math.abs(o.start_ts - s.start_ts) <= tol && Math.abs(o.end_ts - s.end_ts) <= tol);
    if (partner) seen.add(partner.session_id);
    out.push({ subject: s.subject!, start: s.start_ts, end: s.end_ts, bytes: s.bytes_up + s.bytes_down, dest: s.dest_ip, port, gapFrom: prev ? prev.start_ts + prev.duration_s * 1000 : undefined, gapTo: next?.start_ts, partner: partner ? { subject: partner.subject!, start: partner.start_ts, end: partner.end_ts, session: partner } : undefined, cites: [cite(s), ...(partner ? [cite(partner)] : []), ...(prev ? [cite(prev)] : []), ...(next ? [cite(next)] : [])] });
  }
  return out.sort((a, b) => a.start - b.start);
}

// ---------------------------------------------------------------- Lead Hunter
export interface Lead { id: string; check: string; title: string; reason: string; weight: number; rows: number; score: number; cites: Citation[]; href: string; ask: string }
export const LEAD_FORMULA = 'score = check weight x (1 + log2(1 + source rows)). Weights: shared by all 10, new SIM 9, SIM switch 9, convoy 9, handover 9, route to hand over 8, night shared 7, calls near hand over 7, in other cases 6, swap near login 6, offence window only 5, caller after hand over 5, many SIMs 4.';
export const LEAD_CHECKS: { key: string; label: string; weight: number }[] = [
  { key: 'shared-all', label: 'Number shared by all subjects', weight: 10 }, { key: 'new-sim', label: 'Handset moved to a new SIM', weight: 9 },
  { key: 'sim-swap', label: 'Number stops, new number starts on the same handset', weight: 9 }, { key: 'route', label: 'On the route to the hand over spot in tower dumps', weight: 8 },
  { key: 'handover-calls', label: 'Calls among subjects within 30 minutes of the hand over', weight: 7 }, { key: 'caller-after', label: 'Caller to complainant contact after the hand over', weight: 5 },
  { key: 'convoy', label: 'Convoy movement', weight: 9 }, { key: 'handover', label: 'Silent handover', weight: 9 }, { key: 'night-shared', label: 'Night only contact with a shared number', weight: 7 },
  { key: 'cross-case', label: 'Also in other unit cases', weight: 6 }, { key: 'swap', label: 'Handset swap within 48 hours of a login or complaint', weight: 6 },
  { key: 'window-only', label: 'Active only in the offence window', weight: 5 }, { key: 'many-sims', label: 'Many SIMs on one handset', weight: 4 },
];
export function leadHunter(caseId: string, order?: string[]): Lead[] {
  const base = `/cases/${caseId}/analysis`;
  const w = (k: string) => LEAD_CHECKS.find((c) => c.key === k)!.weight;
  const score = (k: string, rows: number) => Math.round(w(k) * (1 + Math.log2(1 + rows)) * 10) / 10;
  const leads: Lead[] = [];
  const add = (l: Omit<Lead, 'score' | 'weight'>) => leads.some((x) => x.id === l.id) ? 0 : leads.push({ ...l, weight: w(l.check), score: score(l.check, l.rows) });
  // Checks for extortion with a cash hand over, on operator exports and tower dumps
  const susp = A.suspects(caseId);
  if (susp.length >= 3) {
    for (const c of A.common(caseId, { subjects: susp.map((s) => s.letter) }).filter((x) => x.subjects.length === susp.length)) add({ id: `all-${c.number}`, check: 'shared-all', title: `${fmtMsisdn(c.number)} is in contact with all ${susp.length} subjects`, reason: `Records: ${c.subjects.map((x) => `${x} ${c.per[x]}`).join(', ')}.`, rows: c.total, cites: c.records.map(cite), href: `${base}/common`, ask: `Who talked most with ${c.number.slice(3)}?` });
    for (const sc of X3.simChanges(caseId)) add({ id: `sim-${sc.to.sim}`, check: sc.kind === 'new SIM in a known handset' ? 'new-sim' : 'sim-swap', title: `${fmtMsisdn(sc.to.sim)}: ${sc.kind}`, reason: sc.sentence, rows: sc.to.rows, cites: sc.cites, href: `${base}/devices`, ask: `What did ${sc.to.sim.slice(3)} do after ${fmtDateTime(sc.to.first).slice(0, 10)}?` });
    const s1 = susp.find((x) => x.letter === 'S1');
    const simNums = new Set(X3.simChanges(caseId).map((x) => x.to.sim));
    if (s1) for (const r of X3.dumpRoute(caseId, s1.number).filter((x) => !x.code && !simNums.has(x.number)).slice(0, 2)) add({ id: `route-${r.number}`, check: 'route', title: `${fmtMsisdn(r.number)} travelled the same route as S1`, reason: `${r.pairs.map((p) => `${p.site} ${fmtTime(p.them)} (S1 ${fmtTime(p.ref)})`).join(', ')}. No calls with any subject in the received data. Request its CDR.`, rows: r.cites.length, cites: r.cites, href: `${base}/dumps`, ask: 'Which numbers travelled the same route as S1 on 24 Sep?' });
    const k = db.cases.find((x) => x.id === caseId);
    if (k?.handover) {
      const nums = new Set(susp.map((s) => s.number));
      const near = A.caseRecords(caseId).filter((r) => nums.has(r.a_party) && nums.has(r.b_party) && Math.abs(r.start_ts - k.handover!.at) <= 30 * 60000);
      const keys = new Set(near.map((r) => r.event_key));
      if (near.length) add({ id: 'handover-calls', check: 'handover-calls', title: `${keys.size} calls among subjects within 30 minutes of the hand over`, reason: near.slice(0, 6).map((r) => `${r.subject} ${r.dir === 'OUT' ? 'to' : 'from'} ${db.subjects.find((x) => x.caseId === caseId && x.number === r.b_party)?.letter} ${fmtTime(r.start_ts)}`).join(', ') + '.', rows: near.length, cites: near.map(cite), href: `/cases/${caseId}/records?view=records&from=${k.handover.at - 1800000}&to=${k.handover.at + 1800000}`, ask: 'Who called whom around the hand over on 24 Sep?' });
      const v = db.subjects.find((x) => x.caseId === caseId && x.role === 'complainant');
      if (v) { const after = A.caseRecords(caseId).filter((r) => r.b_party === v.number && nums.has(r.a_party) && r.start_ts > k.handover!.at && r.start_ts < k.handover!.at + 86400000); if (after.length) add({ id: 'caller-after', check: 'caller-after', title: `Caller rang the complainant ${new Set(after.map((r) => r.event_key)).size} times after the hand over`, reason: after.slice(0, 5).map((r) => `${r.subject} ${fmtTime(r.start_ts)}`).join(', ') + '. Matches the complaint.', rows: after.length, cites: after.map(cite), href: `/cases/${caseId}/records?view=records&number=${encodeURIComponent(v.number)}`, ask: 'Did the caller contact the complainant after the hand over?' }); }
    }
  }
  for (const p of coTravel(caseId).filter((x) => x.run.length >= 5)) add({ id: `convoy-${p.a}${p.b}-${p.day}`, check: 'convoy', title: `${p.a} and ${p.b} moved together`, reason: p.sentence, rows: p.run.length * 2, cites: p.run.flatMap((r) => [r.a.src, r.b.src]), href: `${base}/cotravel?a=${p.a}&b=${p.b}&day=${p.day}`, ask: `Did ${p.a} and ${p.b} travel together on ${fmtDateTime(p.day).slice(0, 10)}?` });
  for (const h of silentHandover(caseId).slice(0, 3)) add({ id: `handover-${h.from}${h.to}-${h.silentAt}`, check: 'handover', title: `Handover pattern ${h.from} to ${h.to}`, reason: h.reasons.slice(0, 3).join(' '), rows: h.cites.length, cites: h.cites, href: `${base}/handover`, ask: `What did ${h.to} do after ${h.from} went silent on ${fmtDateTime(h.silentAt).slice(0, 10)}?` });
  const night = A.nightOf(caseId);
  for (const c of A.common(caseId, {})) {
    const rows = c.records;
    const n = rows.filter((r) => night(r.start_ts)).length;
    if (rows.length >= 10 && n / rows.length >= 0.5) add({ id: `night-${c.number}`, check: 'night-shared', title: `${fmtMsisdn(c.number)} is contacted mostly at night`, reason: `Shared by ${c.subjects.join(', ')}; ${n} of ${rows.length} records at night.`, rows: n, cites: rows.filter((r) => night(r.start_ts)).map(cite), href: `${base}/common`, ask: `Who called ${fmtMsisdn(c.number)} at night?` });
  }
  for (const x of A.crossCaseIdentifiers(caseId)) add({ id: `cross-${x.identifier}-${x.otherCase}`, check: 'cross-case', title: `${x.kind === 'number' || /^\+/.test(x.identifier) ? fmtMsisdn(x.identifier) : x.identifier} also appears in ${x.otherCase}`, reason: `${x.count} records in ${x.otherCase}. Cross-case matching settings apply; restricted cases show as counts.`, rows: x.count, cites: [], href: `/cases/${caseId}/linked`, ask: `What links this case with ${x.otherCase}?` });
  const swaps = A.deviceChanges(caseId).changes;
  const logins = LOGINS.map((l) => l.ist).filter(() => caseId === 'CR-2026-0142');
  for (const h of swaps.filter((x) => x.kind === 'Handset change')) {
    const near = logins.find((t) => Math.abs(t - h.at) <= 48 * H);
    if (near) add({ id: `swap-${h.subject}-${h.at}`, check: 'swap', title: `${h.subject} changed handset ${Math.round(Math.abs(h.at - near) / H)} h from a reported login`, reason: `IMEI changed at ${fmtDateTime(h.at)}; a platform reply reports a login at ${fmtDateTime(near)}.`, rows: 2, cites: [cite(h.before), cite(h.after)], href: `${base}/devices`, ask: `When did ${h.subject} change handset?` });
  }
  for (const s of swaps.filter((x) => x.kind === 'SIM change')) add({ id: `sims-${s.subject}-${s.at}`, check: 'many-sims', title: `Two SIMs on one handset of ${s.subject}`, reason: `IMSI changed from ${s.from} to ${s.to} at ${fmtDateTime(s.at)} on the same IMEI.`, rows: 2, cites: [cite(s.before), cite(s.after)], href: `${base}/devices`, ask: `When did the SIM of ${s.subject} change?` });
  if (logins.length) {
    const from = Math.min(...logins) - 72 * H, to = Math.max(...logins) + 72 * H;
    const byNum = new Map<string, CallRecord[]>();
    for (const r of A.caseRecords(caseId)) { const k = r.b_party; if (!byNum.has(k)) byNum.set(k, []); byNum.get(k)!.push(r); }
    for (const [n, rs] of byNum) if (rs.length >= 8 && rs.every((r) => r.start_ts >= from && r.start_ts <= to) && !A.serviceLabel(n)) add({ id: `window-${n}`, check: 'window-only', title: `${fmtMsisdn(n)} is active only around the reported logins`, reason: `All ${rs.length} records fall between ${fmtDateTime(from).slice(0, 10)} and ${fmtDateTime(to).slice(0, 10)}.`, rows: rs.length, cites: rs.map(cite), href: `/cases/${caseId}/records?view=records&number=${encodeURIComponent(n)}`, ask: `Who contacted ${fmtMsisdn(n)} and when?` });
  }
  const rank = (k: string) => (order ? (order.indexOf(k) + 1 || 99) : 0);
  const dismissed = new Set(db.leadsDismissed.filter((d) => d.caseId === caseId).map((d) => d.id));
  return leads.filter((l) => !dismissed.has(l.id)).sort((a, b) => rank(a.check) - rank(b.check) || b.score - a.score);
}
