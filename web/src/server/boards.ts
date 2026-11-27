// Board drafting rules (PDF Chapter 16.2) and typed instructions (16.3).
import { db } from './store';
import * as A from './analytics';
import * as X3 from './analytics3';
import type { BoardCard, BoardLine, BoardState, Citation } from './types';
import { fmtMsisdn, fmtDateTime, fmtShortDM, fmtInt } from '../lib/format';

const W = 200, H = 96, GRID = 24;
const snap = (v: number) => Math.round(v / GRID) * GRID;
const cites = (rs: { file_id: string; row_no: number; record_id?: string }[]): Citation[] => rs.map((r) => ({ fileId: r.file_id, row: r.row_no, recordId: r.record_id }));

export function draftBoard(caseId: string): BoardState {
  const cards: BoardCard[] = [];
  const lines: BoardLine[] = [];
  const all = A.subjectsOf(caseId);
  const subs = A.suspects(caseId);
  const complainant = all.find((x) => x.role === 'complainant');
  const recs = A.caseRecords(caseId);
  const colW = 312;
  const x0 = complainant ? 360 : 48;
  // 1. subjects in a row at the top
  subs.forEach((s, i) => {
    const rs = recs.filter((r) => r.subject === s.letter);
    const from = rs.length ? Math.min(...rs.map((r) => r.start_ts)) : 0, to = rs.length ? Math.max(...rs.map((r) => r.start_ts)) : 0;
    cards.push({ id: `subj-${s.letter}`, kind: 'subject', x: snap(x0 + i * colW + 48), y: 24, w: 240, h: 168, title: `Subject ${s.letter}`, lines: [fmtMsisdn(s.number), s.label, `${fmtInt(rs.length)} records, ${fmtShortDM(from)} to ${fmtShortDM(to)}`, `${rs.filter((r) => A.nightOf(caseId)(r.start_ts)).length} at night`], citations: cites(rs.slice(0, 3)), ref: s.letter });
  });
  // 2. shared numbers below, connected to each subject
  const com = A.common(caseId, { hideService: true });
  com.slice(0, 6).forEach((c, i) => {
    const id = `shared-${c.number}`;
    cards.push({ id, kind: 'shared', x: snap(x0 + i * 232), y: 264, w: W, h: H, title: fmtMsisdn(c.number), lines: [`Shared by ${c.subjects.join(', ')}`, `${c.total} records, ${c.night} at night`], citations: cites(c.records), ref: c.number });
    for (const s of c.subjects) lines.push({ id: `l-${s}-${c.number}`, from: `subj-${s}`, to: id, label: String(c.per[s]), citations: cites(c.records.filter((r) => r.subject === s)) });
  });
  // 3. direct links between subjects
  if (complainant) {
    const rs = recs.filter((r) => r.subject === complainant.letter);
    cards.push({ id: `subj-${complainant.letter}`, kind: 'person', x: 48, y: 24, w: 240, h: 168, title: 'Complainant', lines: [fmtMsisdn(complainant.number), 'Witness, records given with consent', `${fmtInt(rs.length)} records`], citations: cites(rs.slice(0, 3)), ref: complainant.letter });
  }
  // operator exports: new SIMs by their handsets, numbers on a subject's route, dump sites
  const sims = X3.simChanges(caseId);
  sims.forEach((sc, i) => {
    const id = `sim-${sc.to.sim}`; const owner = sc.from.code && cards.find((c) => c.id === `subj-${sc.from.code}`);
    if (cards.some((c) => c.id === id)) return;
    cards.push({ id, kind: 'number', x: snap((owner ? owner.x : x0 + i * 240) + 12), y: 504 + (i % 2) * 120, w: W, h: H, title: fmtMsisdn(sc.to.sim), lines: [sc.kind, `from ${fmtDateTime(sc.to.first)}`], citations: sc.cites, ref: sc.to.sim });
    if (owner) lines.push({ id: `l-sim-${sc.to.sim}`, from: owner.id, to: id, label: 'same handset', citations: sc.cites, style: 'device' });
  });
  const s1 = subs.find((x) => x.letter === 'S1');
  const simNums = new Set(sims.map((x) => x.to.sim));
  if (s1) X3.dumpRoute(caseId, s1.number).filter((r) => !r.code && !simNums.has(r.number)).slice(0, 1).forEach((r) => {
    const owner = cards.find((c) => c.id === 'subj-S1')!;
    cards.push({ id: `route-${r.number}`, kind: 'number', x: snap(owner.x - 24), y: 744, w: W + 24, h: H, title: fmtMsisdn(r.number), lines: ['Same route as S1 on 24 Sep', 'No calls with any subject'], citations: r.cites, ref: r.number });
    lines.push({ id: `l-route-${r.number}`, from: owner.id, to: `route-${r.number}`, label: 'same route', citations: r.cites, style: 'coloc' });
  });
  X3.dumpSites(caseId).forEach((site, i) => cards.push({ id: `dump-${site.key}`, kind: 'place', x: snap(x0 + 3 * 240 + i * 264), y: 744, w: 240, h: H, title: site.label, lines: [`Tower dump, ${site.rows} rows`, site.operators.join(', ')], citations: [], ref: site.key }));
  for (const d of A.directLinks(caseId)) lines.push({ id: `l-direct-${d.a}${d.b}`, from: `subj-${d.a}`, to: `subj-${d.b}`, label: `${d.count} direct`, citations: cites(d.records) });
  // 4. co-location, usual night towers, device changes, patterns near the subject
  let yRow = 480;
  const placeY: Record<string, number> = {};
  const nextY = (s: string) => { placeY[s] = (placeY[s] ?? yRow) + 120; return placeY[s] - 120; };
  const colOf = (s: string) => x0 + subs.findIndex((x) => x.letter === s) * colW;
  for (const s of subs) {
    const u = A.usualTowers(caseId, s.letter).night[0];
    if (u) { const id = `place-${s.letter}-${u.cell}`; cards.push({ id, kind: 'place', x: snap(colOf(s.letter)), y: snap(nextY(s.letter)), w: W, h: H, title: u.area, lines: [`Usual night tower of ${s.letter}`, `${u.cell}, ${u.count} records`], citations: cites(u.records), ref: u.cell }); lines.push({ id: `l-${id}`, from: `subj-${s.letter}`, to: id, label: 'night', citations: [] }); }
  }
  const occ = A.colocation(caseId, { gap: 45, tod: 'night' }).slice(0, 2);
  occ.forEach((o, i) => {
    const id = `coloc-${o.id}`;
    cards.push({ id, kind: 'place', x: snap(x0 + subs.length * colW + 24), y: snap(264 + i * 120), w: W + 24, h: H, title: `${o.area} (${o.cell})`, lines: [`Co-location ${o.a.subject} and ${o.b.subject}`, `${fmtDateTime(o.a.start_ts)}, gap ${o.gapMin} min`], citations: cites([o.a, o.b]), ref: o.cell });
    lines.push({ id: `l-${id}-a`, from: `subj-${o.a.subject}`, to: id, citations: cites([o.a]) });
    lines.push({ id: `l-${id}-b`, from: `subj-${o.b.subject}`, to: id, citations: cites([o.b]) });
  });
  A.deviceChanges(caseId).changes.forEach((d, di) => {
    const id = `dev-${d.subject}-${d.to}-${di}`;
    cards.push({ id, kind: 'device', x: snap(colOf(d.subject)), y: snap(nextY(d.subject)), w: W, h: H, title: d.kind, lines: [`${d.subject}: ${d.from.slice(-6)} to ${d.to}`, fmtDateTime(d.at)], citations: cites([d.before, d.after]), ref: d.to });
    lines.push({ id: `l-${id}`, from: `subj-${d.subject}`, to: id, citations: [] });
  });
  for (const p of A.patterns(caseId).filter((x) => x.kind === 'Burst then silence').slice(0, 3)) {
    const id = `pat-${p.id}`;
    cards.push({ id, kind: 'pattern', x: snap(colOf(p.subject)), y: snap(nextY(p.subject)), w: W + 24, h: H, title: 'Pattern to check', lines: [p.sentence], citations: cites(p.records), ref: p.id });
    lines.push({ id: `l-${id}`, from: `subj-${p.subject}`, to: id, citations: [] });
  }
  yRow = Math.max(...Object.values(placeY), 480) + 24;
  // 5. identifiers shared with linked cases
  A.crossCaseIdentifiers(caseId).slice(0, 2).forEach((x, i) => {
    const id = `linked-${x.otherCase}`;
    cards.push({ id, kind: 'linked', x: snap(x0 + subs.length * colW + 24), y: snap(528 + i * 120), w: W + 24, h: H, title: `Also in ${x.otherCase}`, lines: [`${fmtMsisdn(x.identifier)}: ${x.count} times there`, x.linked ? 'Linked case' : 'Suggestion, not linked'], citations: [], ref: x.otherCase });
    const target = cards.find((c) => c.ref === x.identifier);
    if (target) lines.push({ id: `l-${id}`, from: target.id, to: id, dashed: true, citations: [] });
  });
  // 6. persons of interest from records checks, context only
  for (const k of db.checks.filter((c) => c.caseId === caseId && c.outcome === 'Attached')) for (const d of k.decisions.filter((x) => x.choice === 'attached')) {
    const p = db.persons.find((x) => x.id === d.personId)!;
    const id = `person-${p.id}`;
    cards.push({ id, kind: 'person', x: snap(x0 + 6 * 232), y: 264, w: W, h: H, title: p.name, lines: ['Records check: context only', p.records.map((r) => r.status).join(', ')], citations: [], ref: p.id });
    const t = cards.find((c) => p.numbers.includes(c.ref || ''));
    if (t) lines.push({ id: `l-${id}`, from: t.id, to: id, dashed: true, label: 'context only', citations: [] });
  }
  // 7. summary card and draft note
  const s = A.caseSummary(caseId);
  cards.push({ id: 'summary', kind: 'summary', x: snap(x0), y: snap(yRow + 24), w: 432, h: 120, title: 'Automatic case summary', lines: [`${s.subs.length} subjects, ${fmtInt(s.recs.length)} usable records`, s.top[0] ? `Strongest shared contact ${fmtMsisdn(s.top[0].number)}` : 'No shared contact', s.gaps[0] ? `Gap: ${s.gaps[0]}` : ''].filter(Boolean), citations: s.top[0] ? cites(s.top[0].records.slice(0, 20)) : [] });
  cards.push({ id: 'draft-note', kind: 'note', x: snap(x0 + 480), y: snap(yRow + 24), w: 312, h: 120, title: 'Draft board', lines: ['Drafted by the system from current data.', 'Officers decide what stays. No ranking is shown.'], citations: [], officerNote: false });
  return { cards, lines };
}

export interface Edit { op: 'add_line' | 'remove_card' | 'mark' | 'move_group' | 'add_note' | 'label_line'; text: string; from?: string; to?: string; label?: string; cardId?: string; marker?: BoardCard['marker']; ids?: string[]; dx?: number; dy?: number }

/** Converts a typed instruction into a list of edits shown for confirmation before applying. */
export function parseInstruction(state: BoardState, input: string): Edit[] | { error: string } {
  const q = input.trim();
  const find = (tok: string) => {
    const t = tok.trim().replace(/^subject\s+/i, '');
    if (/^[A-Z]$/i.test(t)) return state.cards.find((c) => c.id === `subj-${t.toUpperCase()}`);
    const d = t.replace(/\D/g, '');
    if (d.length >= 6) return state.cards.find((c) => (c.ref || '').replace(/\D/g, '').endsWith(d.slice(-10)));
    return state.cards.find((c) => c.title.toLowerCase().includes(t.toLowerCase()));
  };
  const edits: Edit[] = [];
  for (const part of q.split(/;|\band then\b/i)) {
    const p = part.trim();
    if (!p) continue;
    let m = p.match(/^(?:connect|link|jodo)\s+(.+?)\s+(?:and|to|with|aur)\s+(.+?)(?:\s+as\s+(.+))?$/i);
    if (m) { const a = find(m[1]), b = find(m[2]); if (!a || !b) return { error: `Card not found for "${!a ? m[1] : m[2]}".` }; edits.push({ op: 'add_line', from: a.id, to: b.id, label: m[3], text: `Add line ${a.title} to ${b.title}${m[3] ? ` labelled "${m[3]}"` : ''}` }); continue; }
    m = p.match(/^(?:remove|hatao|delete)\s+(.+)$/i);
    if (m) { const a = find(m[1]); if (!a) return { error: `Card not found for "${m[1]}".` }; edits.push({ op: 'remove_card', cardId: a.id, text: `Remove card ${a.title} from this board (data is not deleted)` }); continue; }
    m = p.match(/^mark\s+(.+?)\s+(?:as\s+)?(to check|checked|ruled out|needs requisition)$/i);
    if (m) { const a = find(m[1]); if (!a) return { error: `Card not found for "${m[1]}".` }; const mk = (m[2][0].toUpperCase() + m[2].slice(1).toLowerCase()) as BoardCard['marker']; edits.push({ op: 'mark', cardId: a.id, marker: mk, text: `Mark ${a.title} as ${mk}` }); continue; }
    m = p.match(/^group\s+(?:the\s+)?(place|device|shared|pattern)\s*cards?$/i);
    if (m) { const kind = m[1].toLowerCase(); const ids = state.cards.filter((c) => c.kind === kind).map((c) => c.id); edits.push({ op: 'move_group', ids, text: `Move ${ids.length} ${kind} cards into one column on the right` }); continue; }
    m = p.match(/^(?:add\s+)?note\s*:?\s+(.+)$/i);
    if (m) { edits.push({ op: 'add_note', label: m[1], text: `Add officer note "${m[1]}"` }); continue; }
    return { error: `Instruction not understood: "${p}". Try "connect A and C as handler", "mark +91 98293 01930 as to check", "group the place cards", "remove pattern", "note: check ATM footage".` };
  }
  return edits;
}

export function applyEdits(state: BoardState, edits: Edit[]): BoardState {
  const s: BoardState = { cards: state.cards.map((c) => ({ ...c })), lines: state.lines.map((l) => ({ ...l })) };
  for (const e of edits) {
    if (e.op === 'add_line') s.lines.push({ id: `l-${Date.now()}-${s.lines.length}`, from: e.from!, to: e.to!, label: e.label, citations: [] });
    if (e.op === 'remove_card') { s.cards = s.cards.filter((c) => c.id !== e.cardId); s.lines = s.lines.filter((l) => l.from !== e.cardId && l.to !== e.cardId); }
    if (e.op === 'mark') { const c = s.cards.find((x) => x.id === e.cardId); if (c) c.marker = e.marker; }
    if (e.op === 'move_group') { const maxX = Math.max(...s.cards.map((c) => c.x + c.w)) + 48; e.ids!.forEach((id, i) => { const c = s.cards.find((x) => x.id === id); if (c) { c.x = snap(maxX); c.y = snap(48 + i * 120); } }); }
    if (e.op === 'add_note') { const maxY = Math.max(...s.cards.map((c) => c.y + c.h)) + 24; s.cards.push({ id: `note-${Date.now()}`, kind: 'note', x: 48, y: snap(maxY), w: 240, h: 96, title: 'Officer note', lines: [e.label!], citations: [], officerNote: true }); }
  }
  return s;
}

export function autoArrange(state: BoardState): BoardState {
  const order: Record<string, number> = { subject: 0, shared: 1, number: 1, linked: 1, person: 1, place: 2, device: 2, pattern: 2, record: 2, finding: 3, most_connected: 3, timeline: 3, note: 3, summary: 3 };
  const rows: BoardCard[][] = [[], [], [], []];
  for (const c of state.cards) rows[order[c.kind] ?? 3].push({ ...c });
  rows.forEach((r, i) => r.forEach((c, j) => { c.x = snap(48 + j * 240); c.y = snap(48 + i * 192); }));
  return { cards: rows.flat(), lines: state.lines };
}

// ---------------------------------------------------------------- tidy layouts (each one undo step)
const neighbours = (st: BoardState, id: string) => st.lines.flatMap((l) => (l.from === id ? [l.to] : l.to === id ? [l.from] : []));
const firstTime = (c: BoardCard): number | null => {
  const ts = c.citations.map((x) => (x.recordId ? db.records.find((r) => r.record_id === x.recordId)?.start_ts : undefined)).filter((t): t is number => t != null);
  return ts.length ? Math.min(...ts) : null;
};

/** By subject: subjects in a top row; each card goes in the column of the subject it is most strongly tied to;
 * cards tied to no subject go in a last column. */
export function tidyBySubject(st: BoardState): BoardState {
  const subs = st.cards.filter((c) => c.kind === 'subject');
  const colW = 288, x0 = 48;
  const col = new Map<string, number>();
  subs.forEach((s, i) => col.set(s.id, i));
  const placed = new Map<string, BoardCard>();
  subs.forEach((s, i) => placed.set(s.id, { ...s, x: snap(x0 + i * colW), y: 48 }));
  const heights = subs.map(() => 48 + 168 + 48);
  const rest = st.cards.filter((c) => c.kind !== 'subject').sort((a, b) => (a.kind === 'shared' ? -1 : 0) - (b.kind === 'shared' ? -1 : 0));
  const extra = subs.length;
  heights[extra] = 48 + 168 + 48;
  for (const c of rest) {
    const ties = neighbours(st, c.id).filter((n) => col.has(n));
    const i = ties.length ? Math.round(ties.reduce((t, n) => t + col.get(n)!, 0) / ties.length) : extra;
    placed.set(c.id, { ...c, x: snap(x0 + i * colW), y: snap(heights[i]) });
    heights[i] += c.h + 48;
  }
  return { cards: st.cards.map((c) => placed.get(c.id)!), lines: st.lines };
}

/** By time: left to right by the earliest cited record; one lane per kind of card. Cards with no dated source sit
 * at the left in their lane. */
export function tidyByTime(st: BoardState): BoardState {
  const lanes = ['subject', 'shared', 'number', 'place', 'device', 'image', 'finding', 'note'];
  const laneOf = (c: BoardCard) => { const i = lanes.indexOf(c.kind); return i < 0 ? lanes.length : i; };
  const timed = st.cards.map((c) => ({ c, t: firstTime(c) }));
  const ts = timed.map((x) => x.t).filter((t): t is number => t != null);
  const t0 = ts.length ? Math.min(...ts) : 0, t1 = ts.length ? Math.max(...ts) : 1;
  const span = Math.max(1, t1 - t0), width = Math.max(1200, st.cards.length * 120);
  const used = new Map<string, number[]>();
  const cards = timed.map(({ c, t }) => {
    const lane = laneOf(c);
    let x = snap(288 + (t == null ? -240 : ((t - t0) / span) * width));
    const taken = used.get(String(lane)) || [];
    while (taken.some((v) => Math.abs(v - x) < c.w + 24)) x += GRID;
    taken.push(x); used.set(String(lane), taken);
    return { ...c, x, y: snap(48 + lane * 216) };
  });
  return { cards, lines: st.lines };
}

/** By place: each place card is the centre of a cluster; cards strung to it sit around it. Others go in a row below. */
export function tidyByPlace(st: BoardState): BoardState {
  const places = st.cards.filter((c) => c.kind === 'place');
  const placed = new Map<string, BoardCard>();
  const R = 300, cx0 = 480, gap = 2 * R + 288;
  places.forEach((p, i) => placed.set(p.id, { ...p, x: snap(cx0 + i * gap - p.w / 2), y: snap(R + 48 - p.h / 2) }));
  for (const p of places) {
    const around = neighbours(st, p.id).filter((n) => !placed.has(n));
    const centre = placed.get(p.id)!;
    around.forEach((n, k) => {
      const c = st.cards.find((x) => x.id === n); if (!c) return;
      const a = (k / Math.max(1, around.length)) * Math.PI * 2 - Math.PI / 2;
      placed.set(n, { ...c, x: snap(centre.x + centre.w / 2 + Math.cos(a) * R - c.w / 2), y: snap(centre.y + centre.h / 2 + Math.sin(a) * (R * 0.75) - c.h / 2) });
    });
  }
  const left = st.cards.filter((c) => !placed.has(c.id));
  const y = (places.length ? 2 * R + 216 : 48);
  left.forEach((c, i) => placed.set(c.id, { ...c, x: snap(48 + (i % 6) * 264), y: snap(y + Math.floor(i / 6) * 216) }));
  return { cards: st.cards.map((c) => placed.get(c.id)!), lines: st.lines };
}

/** The cards strung to a card, and the card itself: what focus mode keeps at full strength. */
export function focusSet(st: BoardState, id: string): Set<string> {
  return new Set([id, ...neighbours(st, id)]);
}

/** Calls between the numbers behind two cards (subject letter or number in `ref`), counted once per event. */
export function callsBetween(caseId: string, a: BoardCard, b: BoardCard): { n: number; cites: Citation[] } {
  const num = (c: BoardCard) => { const r = c.ref || ''; if (/^\+?\d{10,}$/.test(r)) return r.startsWith('+') ? r : `+91${r.slice(-10)}`; return A.subjectsOf(caseId).find((s) => s.letter === r)?.number; };
  const na = num(a), nb = num(b);
  if (!na || !nb) return { n: 0, cites: [] };
  const rs = db.records.filter((r) => r.case_id === caseId && r.req !== 'cell' && !r.flags.includes('damaged') && ((r.a_party === na && r.b_party === nb) || (r.a_party === nb && r.b_party === na)));
  const seen = new Set<string>();
  const uniq = rs.filter((r) => { const k = r.event_key || r.record_id; if (seen.has(k)) return false; seen.add(k); return true; });
  return { n: uniq.length, cites: uniq.map((r) => ({ fileId: r.file_id, row: r.row_no, recordId: r.record_id })) };
}
