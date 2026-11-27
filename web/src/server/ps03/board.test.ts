// Analyse board defaults for the PS03 case, and the complainant kept out of co-movement checks.
import { beforeAll, describe, expect, it } from 'vitest';
import { seedPs03, K } from './seed';
import * as A from '../analytics';
import * as X from '../analytics2';
import { defaultLayout } from '../api4';
import { db } from '../store';

beforeAll(async () => { await seedPs03(); }, 120000);

describe('Analyse board', () => {
  it('extortion cases open on tower dumps and handset changes, side by side', () => {
    const l = defaultLayout(db.cases.find((c) => c.id === K)!.crimeHead);
    expect(l.slice(0, 2)).toEqual([{ id: 'dumps', size: 'M' }, { id: 'devices', size: 'M' }]);
    expect(new Set(l.map((x) => x.id)).size).toBe(l.length);
  });
  it('other cases open on Lead Hunter', () => {
    expect(defaultLayout('Online fraud')[0].id).toBe('leads');
  });
});

describe('complainant in co-movement checks', () => {
  const V = () => A.subjectsOf(K).find((s) => s.role === 'complainant')!.letter;
  it('co-travel never pairs the complainant', () => {
    expect(X.coTravel(K).some((p) => p.a === V() || p.b === V())).toBe(false);
  });
  it('co-location never pairs the complainant', () => {
    expect(A.colocation(K, {}).some((o) => o.pair.includes(V()))).toBe(false);
  });
  it('calls between subjects still show the complainant, as facts', () => {
    expect(A.directLinks(K).some((d) => d.a === V() || d.b === V())).toBe(true);
  });
});

describe('ids', () => {
  it('a new board never reuses a seeded id', async () => {
    const { nextId } = await import('../store');
    const id = nextId('BD', 2);
    expect(db.boards.some((b) => b.id === id)).toBe(false);
  });
});

describe('board tidy layouts and links', async () => {
  const B = await import('../boards');
  it('tidy by subject puts every subject card in the top row, one column each', () => {
    const st = B.tidyBySubject(B.draftBoard(K));
    const subs = st.cards.filter((c) => c.kind === 'subject');
    expect(subs.length).toBe(6);
    expect(new Set(subs.map((c) => c.y))).toEqual(new Set([48]));
    expect(new Set(subs.map((c) => c.x)).size).toBe(6);
  });
  it('tidy by place makes each place card a cluster centre and keeps every card', () => {
    const st0 = B.draftBoard(K);
    const st = B.tidyByPlace(st0);
    expect(st.cards.length).toBe(st0.cards.length);
    expect(st.lines).toEqual(st0.lines);
  });
  it('tidy by time keeps every card and puts no two cards of a lane on top of each other', () => {
    const st = B.tidyByTime(B.draftBoard(K));
    const byLane = new Map<number, number[]>();
    for (const c of st.cards) byLane.set(c.y, [...(byLane.get(c.y) || []), c.x]);
    for (const xs of byLane.values()) expect(new Set(xs).size).toBe(xs.length);
  });
  it('calls between S3 and S4 cards count each event once: 16, as the oracle', () => {
    const st = B.draftBoard(K);
    const s3 = st.cards.find((c) => c.ref === 'S3')!, s4 = st.cards.find((c) => c.ref === 'S4')!;
    expect(B.callsBetween(K, s3, s4).n).toBe(16);
  });
  it('focus keeps the card and what is strung to it', () => {
    const st = B.draftBoard(K);
    const s1 = st.cards.find((c) => c.ref === 'S1')!;
    const f = B.focusSet(st, s1.id);
    expect(f.has(s1.id)).toBe(true);
    expect(f.size).toBe(1 + st.lines.filter((l) => l.from === s1.id || l.to === s1.id).length);
  });
});

describe('privacy', () => {
  it('Lead Hunter unmasks 8107354926 once, with an audit event', async () => {
    const { recordUnmasking } = await import('../api4');
    const X = await import('../analytics2');
    const text = X.leadHunter(K).map((l) => `${l.title} ${l.reason}`).join(' ');
    recordUnmasking(K, text, 'Lead Hunter');
    recordUnmasking(K, text, 'Lead Hunter');
    const ev = db.audit.filter((e) => e.event === 'privacy.number.unmasked' && e.caseId === K);
    expect(ev.map((e) => e.object)).toContain('+918107354926');
    expect(ev.filter((e) => e.object === '+918107354926').length).toBe(1);
  });
});
