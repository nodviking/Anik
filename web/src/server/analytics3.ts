// Analyses that operator exports make possible: tower dumps, handsets across SIMs, and a ranked data quality list.
// Every result keeps its source rows. Wording: patterns to check, never conclusions.
import { db } from './store';
import * as A from './analytics';
import type { CallRecord, Citation } from './types';
import { fmtDateTime, fmtMsisdn, fmtTime } from '../lib/format';

const cite = (r: CallRecord): Citation => ({ fileId: r.file_id, row: r.row_no, recordId: r.record_id });
const siteOf = (cell: string) => { const t = A.towerOf(cell); return t ? { key: t.site_id ? `${t.site_id}` : t.cell_id, label: t.area } : null; };
const caseNumbers = (caseId: string) => new Map(db.subjects.filter((s) => s.caseId === caseId).map((s) => [s.number, s.letter]));
export const codeOf = (caseId: string, n: string) => caseNumbers(caseId).get(n);

// ---------------------------------------------------------------- tower dumps
export interface DumpSite { key: string; label: string; files: { id: string; name: string; operator: string; rows: number; from: number; to: number }[]; rows: number; operators: string[]; from: number; to: number }
export function dumpSites(caseId: string): DumpSite[] {
  const files = db.files.filter((f) => f.caseId === caseId && f.req === 'cell' && f.status !== 'Excluded');
  const recs = A.dumpRecords(caseId);
  const m = new Map<string, DumpSite>();
  for (const f of files) {
    const rs = recs.filter((r) => r.file_id === f.id);
    const cellId = f.meta?.['CELL ID'] || f.meta?.['Input Value (MSISDN/B PARTY/IMEI/IMSI/CELL ID)'] || rs[0]?.cell_first || '';
    const s = siteOf(rs.find((r) => r.cell_first)?.cell_first || cellId);
    const key = s?.key || cellId, label = s?.label || cellId;
    const e = m.get(key) || { key, label, files: [], rows: 0, operators: [], from: Infinity, to: 0 };
    const ts = rs.map((r) => r.start_ts);
    e.files.push({ id: f.id, name: f.name, operator: f.operator, rows: rs.length, from: Math.min(...ts), to: Math.max(...ts) });
    e.rows += rs.length; if (!e.operators.includes(f.operator)) e.operators.push(f.operator);
    e.from = Math.min(e.from, ...ts); e.to = Math.max(e.to, ...ts);
    m.set(key, e);
  }
  return [...m.values()].sort((a, b) => a.from - b.from);
}
export interface Presence { number: string; code?: string; sites: { key: string; label: string; first: number; last: number; rows: Citation[] }[]; bystander: boolean }
/** Who appears at which dump site, with first and last time. Sites ordered by the time sequence of each number. */
export function dumpPresence(caseId: string, p: { site?: string; from?: number; to?: number } = {}): Presence[] {
  const recs = A.dumpRecords(caseId);
  const by = new Map<string, Map<string, { label: string; first: number; last: number; rows: Citation[] }>>();
  for (const r of recs) {
    const s = siteOf(r.cell_first); if (!s) continue;
    if (p.site && s.key !== p.site) continue;
    if (p.from != null && r.start_ts < p.from) continue;
    if (p.to != null && r.start_ts > p.to) continue;
    if (!/^\+91\d{10}$/.test(r.a_party)) continue;
    const m = by.get(r.a_party) || new Map(); by.set(r.a_party, m);
    const e = m.get(s.key) || { label: s.label, first: Infinity, last: 0, rows: [] };
    e.first = Math.min(e.first, r.start_ts); e.last = Math.max(e.last, r.start_ts); e.rows.push(cite(r));
    m.set(s.key, e);
  }
  return [...by.entries()].map(([number, m]) => ({ number, code: codeOf(caseId, number), bystander: !codeOf(caseId, number), sites: [...m.entries()].map(([key, v]) => ({ key, ...v })).sort((a, b) => a.first - b.first) }));
}
export function dumpCommon(caseId: string, min = 2) { return dumpPresence(caseId).filter((x) => x.sites.length >= min).sort((a, b) => b.sites.length - a.sites.length || a.sites[0].first - b.sites[0].first); }

// ---------------------------------------------------------------- handsets and SIMs
export interface SimSpan { sim: string; code?: string; first: number; last: number; rows: number; cites: Citation[] }
export interface Handset { imei14: string; imei: string; sims: SimSpan[] }
/** Every handset (14 digit IMEI) with the SIMs seen in it over time, from CDRs by number and by IMEI, and tower dumps. */
export function handsets(caseId: string): Handset[] {
  const recs = db.records.filter((r) => r.case_id === caseId && r.imei14 && !r.flags.includes('damaged') && !r.flags.includes('duplicate'));
  const m = new Map<string, Map<string, SimSpan & { imei: string }>>();
  for (const r of recs) {
    const h = m.get(r.imei14!) || new Map(); m.set(r.imei14!, h);
    const e = h.get(r.a_party) || { sim: r.a_party, code: codeOf(caseId, r.a_party), first: Infinity, last: 0, rows: 0, cites: [], imei: r.imei };
    e.first = Math.min(e.first, r.start_ts); e.last = Math.max(e.last, r.start_ts); e.rows++; if (e.cites.length < 200) e.cites.push(cite(r));
    h.set(r.a_party, e);
  }
  return [...m.entries()].map(([imei14, h]) => ({ imei14, imei: [...h.values()][0].imei, sims: [...h.values()].sort((a, b) => a.first - b.first) }));
}
export interface SimPattern { kind: 'new SIM in a known handset' | 'number stops, new number starts on the same handset'; handset: string; from: SimSpan; to: SimSpan; gapH: number; sentence: string; cites: Citation[] }
/** A handset leaves one SIM and appears with another. Rebuilds the silent handover check on IMEI evidence. */
export function simChanges(caseId: string): SimPattern[] {
  const out: SimPattern[] = [];
  const known = caseNumbers(caseId);
  for (const h of handsets(caseId)) {
    for (let i = 1; i < h.sims.length; i++) {
      const a = h.sims[i - 1], b = h.sims[i];
      if (!known.has(a.sim) && !known.has(b.sim)) continue;
      const lastOfA = Math.max(...db.records.filter((r) => r.case_id === caseId && r.a_party === a.sim && r.req !== 'cell').map((r) => r.start_ts), a.last);
      const stops = lastOfA <= b.first + 3600000;
      const gapH = Math.round((b.first - a.last) / 3600000);
      const kind = stops ? 'number stops, new number starts on the same handset' : 'new SIM in a known handset';
      out.push({ kind, handset: h.imei, from: a, to: b, gapH,
        sentence: stops ? `${a.code || fmtMsisdn(a.sim)} stops ${fmtDateTime(a.last)}; ${b.code || fmtMsisdn(b.sim)} starts on the same handset ${fmtDateTime(b.first)}.` : `Handset of ${a.code || fmtMsisdn(a.sim)} carries ${b.code || fmtMsisdn(b.sim)} from ${fmtDateTime(b.first)}, while ${a.code || fmtMsisdn(a.sim)} continues on another handset.`,
        cites: [...a.cites.slice(-2), ...b.cites.slice(0, 3)] });
    }
  }
  return out.sort((x, y) => x.to.first - y.to.first);
}

// ---------------------------------------------------------------- co-travel from tower dumps
/** Numbers whose dump presence follows the same site order as a case number, within a time gap. */
export function dumpRoute(caseId: string, number: string, maxGapMin = 15) {
  const all = dumpPresence(caseId);
  const ref = all.find((x) => x.number === number);
  if (!ref) return [];
  const cdrSites = new Map<string, number>();
  for (const r of A.caseRecords(caseId).filter((x) => x.a_party === number)) { const s = siteOf(r.cell_first); if (s && !cdrSites.has(s.key)) cdrSites.set(s.key, r.start_ts); }
  return all.filter((x) => x.number !== number && x.sites.length >= 2).map((x) => {
    const pairs = x.sites.map((s) => { const own = ref.sites.find((y) => y.key === s.key); const t = own?.first ?? cdrSites.get(s.key); return t != null ? { site: s.label, them: s.first, ref: t, gapMin: Math.round(Math.abs(s.first - t) / 60000) } : null; }).filter(Boolean) as { site: string; them: number; ref: number; gapMin: number }[];
    const sameOrder = pairs.every((p, i) => i === 0 || p.ref >= pairs[i - 1].ref);
    return { number: x.number, code: x.code, pairs, close: pairs.filter((p) => p.gapMin <= maxGapMin).length, sameOrder, cites: x.sites.flatMap((s) => s.rows.slice(0, 2)) };
  }).filter((x) => x.pairs.length >= 2 && x.sameOrder && x.close >= 1).sort((a, b) => b.close - a.close || b.pairs.length - a.pairs.length);
}

// ---------------------------------------------------------------- data quality, ranked
export interface QualityItem { key: string; title: string; detail: string; count: number; files: string[]; examples: Citation[]; action: { label: string; href: string } }
export function qualityList(caseId: string): QualityItem[] {
  const files = db.files.filter((f) => f.caseId === caseId);
  const recs = db.records.filter((r) => r.case_id === caseId);
  const base = `/cases/${caseId}`;
  const items: QualityItem[] = [];
  const ex = (rs: CallRecord[]) => rs.slice(0, 3).map(cite);
  for (const f of files.filter((x) => x.status === 'Damaged')) {
    const rs = recs.filter((r) => r.file_id === f.id && r.flags.includes('damaged'));
    items.push({ key: `damaged-${f.id}`, title: 'Spreadsheet damaged copy', detail: `${f.name}: same report as ${f.pairedWith || 'the original'}. ${rs.length} of ${f.rowsTotal} rows had long numbers changed by a spreadsheet; digits lost. Use the original.`, count: rs.length, files: [f.id], examples: ex(rs), action: { label: 'Exclude this copy', href: `${base}/evidence?tab=files&exclude=${f.id}` } });
  }
  const dups = recs.filter((r) => r.flags.includes('duplicate'));
  if (dups.length) items.push({ key: 'dup', title: 'Exact duplicate rows', detail: `${dups.length} rows repeat another row of the same file exactly. One copy is kept.`, count: dups.length, files: [...new Set(dups.map((r) => r.file_id))], examples: ex(dups), action: { label: 'Open the rows', href: `${base}/evidence/${dups[0].file_id}/quality` } });
  const same = recs.filter((r) => r.flags.includes('same_event'));
  const byFile = new Map<string, number>(); for (const r of same) byFile.set(r.file_id, (byFile.get(r.file_id) || 0) + 1);
  for (const [fid, n] of byFile) {
    const f = files.find((x) => x.id === fid)!;
    items.push({ key: `same-${fid}`, title: f.req === 'imei' ? 'CDR repeated inside an IMEI wise CDR' : 'Overlapping parts of one subject', detail: `${f.name}: ${n} rows are the same events as rows already received in another file. Counted once; both stay as sources.`, count: n, files: [fid], examples: ex(same.filter((r) => r.file_id === fid)), action: { label: 'See both sources', href: `${base}/evidence/${fid}` } });
  }
  const unknown = recs.filter((r) => r.flags.includes('unknown_tower') && r.req !== 'cell' && !r.flags.includes('same_event') && !r.flags.includes('damaged'));
  const cells = [...new Set(unknown.map((r) => r.cell_first))];
  for (const c of cells) { const rs = unknown.filter((r) => r.cell_first === c); items.push({ key: `cell-${c}`, title: 'Cell missing from the tower list', detail: `${c} is used ${rs.length} times and is not in cell_master.csv. Location unknown for these rows.`, count: rs.length, files: [...new Set(rs.map((r) => r.file_id))], examples: ex(rs), action: { label: 'Request tower details', href: `/requisitions/new?case=${caseId}&kind=Tower%20details&cell=${encodeURIComponent(c)}` } }); }
  const ten = recs.filter((r) => r.operator === 'Vodafone Idea' && /^\d{10},/.test(r.row_text) && !r.flags.includes('damaged'));
  if (ten.length) items.push({ key: 'vi10', title: 'Target number written in 10 digits', detail: `${ten.length} Vodafone Idea rows give the target number without 91. Normalised to +91.`, count: ten.length, files: [...new Set(ten.map((r) => r.file_id))], examples: ex(ten), action: { label: 'Open the rows', href: `${base}/evidence/${ten[0].file_id}/preview` } });
  const mixed = recs.filter((r) => r.operator === 'Jio' && /,(in|out),/.test(r.row_text));
  const upper = recs.filter((r) => r.operator === 'Jio' && /,(IN|OUT),/.test(r.row_text));
  if (mixed.length && upper.length) items.push({ key: 'jiocase', title: 'Call type in mixed case', detail: `Jio rows write the call type as in and out (${mixed.length}) and as IN and OUT (${upper.length}). Read the same way.`, count: upper.length, files: [...new Set(upper.map((r) => r.file_id))], examples: ex(upper), action: { label: 'Open the rows', href: `${base}/evidence/${upper[0].file_id}/preview` } });
  const mism = files.filter((f) => f.issues?.declared_total_mismatch);
  for (const f of mism) items.push({ key: `total-${f.id}`, title: 'Declared total differs from rows', detail: `${f.name}: the banner total does not match the rows received.`, count: 1, files: [f.id], examples: [], action: { label: 'Open file', href: `${base}/evidence/${f.id}` } });
  items.push({ key: 'missing-sources', title: 'Records not received', detail: 'No IPDR, no BSNL records, and no subscriber details except the Jio banners.', count: 0, files: [], examples: [], action: { label: 'Draft IPDR requisition', href: `/requisitions/new?case=${caseId}&kind=IPDR` } });
  return items.sort((a, b) => b.count - a.count);
}

export const placeLabel = (cell: string) => A.towerOf(cell)?.area || (cell ? 'Location unknown, cell not in tower list' : 'No cell');
export const timeAt = (ts: number) => fmtTime(ts);
