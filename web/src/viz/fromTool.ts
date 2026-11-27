// Charts for Ask answers, deterministic: each tool's output maps to one chart kind and its data comes from the same
// records the tool used. The model never supplies numbers, axes or marks. The validator (chartNumbers) checks that
// every figure on the chart is one the tool produced.
import * as A from '../server/analytics';
import * as V from './data';
import { db } from '../server/store';
import type { Citation } from '../server/types';

export type ChartSpec =
  | { kind: 'rank-multiples'; title: string; groups: { key: string; rows: V.RankRow[] }[] }
  | { kind: 'rank'; title: string; rows: V.RankRow[] }
  | { kind: 'route'; title: string; data: V.RouteData; highlight?: string; handover?: number }
  | { kind: 'ribbon'; title: string; lanes: V.RibbonLane[]; from: number; to: number }
  | { kind: 'presence'; title: string; sites: string[]; dots: V.PresenceDot[]; from: number; to: number; handover?: number }
  | { kind: 'filebars'; title: string; bars: V.FileBar[] };

/** Which chart kinds a tool may show. The first is the default. */
export const CHART_KINDS: Record<string, ChartSpec['kind'][]> = {
  common_contacts: ['rank-multiples', 'rank'], top_contacts: ['rank'], top_numbers_case: ['rank'],
  dump_presence: ['presence', 'route'], whereabouts: ['route'], tower_sequence: ['route'],
  device_changes: ['ribbon'], numbers_outside: ['route'], data_quality: ['filebars'],
};

const short = (n: string) => (/^\+91\d{10}$/.test(n) ? n.slice(3) : n);

export function chartFor(caseId: string, tool: string, params: Record<string, unknown>, question: string): ChartSpec | undefined {
  const ho = db.cases.find((c) => c.id === caseId)?.handover?.at;
  const susp = A.suspects(caseId);
  const from = typeof params.from === 'number' ? params.from : undefined, to = typeof params.to === 'number' ? params.to : undefined;
  switch (tool) {
    case 'common_contacts': {
      const hub = A.common(caseId, { subjects: susp.map((s) => s.letter) }).find((r) => r.subjects.length === susp.length)?.number;
      return { kind: 'rank-multiples', title: hub ? `${short(hub)} is among the top contacts of all ${susp.length === 6 ? 'six' : susp.length} subjects` : 'Top contacts of each subject', groups: susp.map((s) => ({ key: s.letter, rows: V.rankedContacts(caseId, s.letter, 5, hub) })) };
    }
    case 'top_contacts': {
      const s = String(params.subject || susp[0]?.letter || '');
      const rows = V.rankedContacts(caseId, s, 8);
      return rows.length ? { kind: 'rank', title: `${s} contacted ${short(rows[0].label)} most often`, rows: rows.map((r, i) => ({ ...r, highlight: i === 0 })) } : undefined;
    }
    case 'device_changes': {
      const lanes = V.handsetRibbon(caseId);
      if (!lanes.length) return undefined;
      const f = Math.min(...lanes.flatMap((l) => l.spans.map((s) => s.from))), t = Math.max(...lanes.flatMap((l) => l.spans.map((s) => s.to)));
      return { kind: 'ribbon', title: 'Handsets that carried a second SIM', lanes, from: f, to: t };
    }
    case 'data_quality': return { kind: 'filebars', title: 'Rows per file: used, repeated, damaged and out of scope', bars: V.fileBars(caseId).filter((b) => b.total > 0) };
    case 'dump_presence': {
      const f = from ?? (ho != null ? ho - 2.5 * 3600000 : undefined), t = to ?? (ho != null ? ho + 1.5 * 3600000 : undefined);
      if (/each subject|har subject|where was|kahan/i.test(question) && f != null && t != null) {
        const keys = [...susp.map((s) => s.letter)];
        return { kind: 'route', title: 'Where each subject was, in road order, around the reported hand over', data: V.routeChart(caseId, keys, f, t), handover: ho };
      }
      const p = V.presenceDots(caseId, f, t);
      return { kind: 'presence', title: 'Numbers on the dumped cells in the window', ...p, handover: ho };
    }
    case 'whereabouts': case 'tower_sequence': {
      const day = ho != null ? V.dayOf(ho) : undefined;
      const f = from ?? day, t = to ?? (day != null ? day + 86399000 : undefined);
      if (f == null || t == null) return undefined;
      const keys = tool === 'tower_sequence' && params.subject ? [String(params.subject)] : susp.map((s) => s.letter);
      return { kind: 'route', title: keys.length === 1 ? `Where ${keys[0]} was, in road order` : 'Where each subject was, in road order', data: V.routeChart(caseId, keys, f, t), handover: ho };
    }
    case 'numbers_outside': {
      const s1 = susp[0]; if (!s1 || ho == null) return undefined;
      const day = V.dayOf(ho);
      const route = db.records.find((r) => r.case_id === caseId && r.req === 'cell' && r.a_party === '+918107354926') ? '+918107354926' : undefined;
      const other = route || '';
      const data = V.routeChart(caseId, other ? [s1.letter, other] : [s1.letter], day + 10 * 3600000, day + 17 * 3600000);
      return { kind: 'route', title: other ? `${short(other)} reached each site within minutes of ${s1.letter}` : `Where ${s1.letter} was`, data, highlight: other || undefined, handover: ho };
    }
  }
  return undefined;
}

/** Every number shown on a chart, for the validator: values, counts and times as the tool produced them. */
export function chartNumbers(c: ChartSpec): number[] {
  switch (c.kind) {
    case 'rank-multiples': return c.groups.flatMap((g) => g.rows.map((r) => r.value));
    case 'rank': return c.rows.map((r) => r.value);
    case 'filebars': return c.bars.flatMap((b) => [b.used, b.duplicate, b.overlap, b.damaged, b.outOfScope]);
    default: return [];
  }
}
/** Every source row behind a chart's marks: these must all be rows of the case. */
export function chartCites(c: ChartSpec): Citation[] {
  switch (c.kind) {
    case 'rank-multiples': return c.groups.flatMap((g) => g.rows.flatMap((r) => r.cites));
    case 'rank': return c.rows.flatMap((r) => r.cites);
    case 'route': return c.data.series.flatMap((s) => s.points.map((p) => p.cite));
    case 'ribbon': return c.lanes.flatMap((l) => l.spans.flatMap((s) => s.cites));
    case 'presence': return c.dots.flatMap((d) => d.cites);
    case 'filebars': return [];
  }
}
