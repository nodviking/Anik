// The IO's five questions and two Hinglish questions on the PS03 case: tool choice and the expected facts.
import { beforeAll, describe, expect, it } from 'vitest';
import { seedPs03, K } from './seed';
import * as AS from '../assistant';
import oracle from './oracle.json';

beforeAll(async () => { await seedPs03(); }, 120000);
const run = (q: string) => AS.run(K, q).answer;

describe('IO questions', () => {
  it('Q1 common number: 9772650381 with all six', () => {
    const a = run('Who are the main contacts of each suspect, and is there a common number?');
    expect(a.call?.tool).toBe('common_contacts');
    expect(a.lead).toMatch(/97726 50381|9772650381/);
  });
  it('Q2 hand over spot', () => {
    const a = run('Where was each subject on 24-09-2026 between 13:00 and 17:00? Who was at the hand over spot?');
    expect(a.call?.tool).toBe('dump_presence');
    for (const x of ['S1', 'S3', 'S4', 'V', '7023849156']) expect(a.lead).toContain(x);
  });
  it('Q3 handset and SIM', () => {
    const a = run('Did anyone change handset or SIM?');
    expect(a.call?.tool).toBe('device_changes');
    expect(a.lead).toMatch(/70238 49156|7023849156/);
    expect(a.lead).toMatch(/97855 17093|9785517093/);
  });
  it('Q4 numbers outside the list', () => {
    const a = run('Which numbers outside the list matter to the case?');
    expect(a.call?.tool).toBe('numbers_outside');
    for (const n of ['9772650381', '7023849156', '9785517093', '8107354926']) expect(a.lead).toContain(n);
  });
  it('Q5 unreliable records', () => {
    const a = run('Which records are unreliable, duplicated or incomplete?');
    expect(a.call?.tool).toBe('data_quality');
    expect(a.lead).toMatch(/Spreadsheet damaged copy/);
  });
  it('Hinglish hand over window', () => {
    const a = run('24 tarikh ko 3 se 4 baje Vaishali Nagar Ajmer mein kaun kaun tha?');
    expect(a.call?.tool).toBe('dump_presence');
    expect(a.lead).toMatch(/15:00 and 16:00/);
  });
  it('Hinglish hub', () => {
    const a = run('9772650381 se sabse zyada baat kisne ki?');
    expect(['calls_with_number', 'top_contacts', 'top_numbers_case']).toContain(a.call?.tool);
    expect(a.citations.length).toBeGreaterThan(0);
  });
  it('answers pass the validator', () => {
    for (const q of ['Did anyone change handset or SIM?', 'Which records are unreliable, duplicated or incomplete?']) {
      const r = AS.run(K, q);
      expect(AS.validate(r.answer as never, r.allowed)).toEqual([]);
    }
  });
});

describe('Lead Hunter on the extortion case', async () => {
  const X = await import('../analytics2');
  it('top leads are 9772650381, 7023849156, 8107354926 and 9785517093, and never the complainant', () => {
    const order = ['shared-all', 'new-sim', 'route', 'sim-swap', 'handover-calls', 'caller-after', 'convoy', 'handover'];
    const l = X.leadHunter(K, order);
    const top = l.slice(0, 4).map((x) => x.title.match(/\+91 (\d{5}) (\d{5})/)?.slice(1).join('')).filter(Boolean).sort();
    expect(top).toEqual(['7023849156', '8107354926', '9772650381', '9785517093']);
    expect(JSON.stringify(l.map((x) => x.title))).not.toMatch(/98295 63104/);
  });
});

describe('co-travel from tower dumps', async () => {
  const X = await import('../analytics2');
  it('S1 and 8107354926 on 24-09 is a co-travel result', () => {
    const p = X.coTravel(K).find((x) => x.a === 'S1' && x.b === '+918107354926');
    expect(p).toBeTruthy();
    expect(p!.run.length).toBeGreaterThanOrEqual(2);
    expect(p!.direct).toBe(0);
  });
});

describe('answers when the local model chose the tool', () => {
  it('whereabouts with a time window passes the validator (window times are allowed)', async () => {
    const { validate } = await import('../assistant');
    const r = AS.run(K, 'Where was each subject on 24-09-2026 between 13:00 and 17:00?', { tool: 'whereabouts' });
    expect(r.answer.kind).toBe('answer');
    expect(validate(r.answer as never, r.allowed)).toEqual([]);
  });
  it('one named subject goes to that subject\'s tower sequence', () => {
    const r = AS.run(K, 'Where was S1 on 24-09-2026?', { tool: 'whereabouts' });
    expect(r.answer.call?.tool).toBe('tower_sequence');
    expect(r.answer.lead).toMatch(/^S1 /);
  });
});

describe('charts in answers to the seven suggested questions', () => {
  const chart = (q: string) => run(q).chart;
  it('Q1 main contacts: ranked bars per subject with 9772650381 highlighted at the oracle counts', () => {
    const c = chart('Who are the main contacts of each suspect, and is there a common number?')!;
    expect(c.kind).toBe('rank-multiples');
    if (c.kind !== 'rank-multiples') return;
    const hub = Object.fromEntries(c.groups.map((g) => [g.key, g.rows.find((r) => r.highlight)?.value]));
    expect(hub).toEqual(oracle.hub_voice_records);
  });
  it('Q2 where each subject was and who was at the spot: route chart in the window with the hand over line', () => {
    const c = chart('Where was each subject on 24-09-2026 between 13:00 and 17:00? Who was at the hand over spot?')!;
    expect(c.kind).toBe('route');
    if (c.kind !== 'route') return;
    expect(c.handover).toBeTruthy();
    expect(c.data.sites.some((s) => /Vaishali Nagar, Ajmer/.test(s))).toBe(true);
  });
  it('Q3 handset or SIM: handset ribbon with both new SIMs', () => {
    const c = chart('Did anyone change handset or SIM?')!;
    expect(c.kind).toBe('ribbon');
    if (c.kind !== 'ribbon') return;
    const sims = c.lanes.flatMap((l) => l.spans.map((s) => s.sim));
    expect(sims).toEqual(expect.arrayContaining(['+917023849156', '+919785517093']));
  });
  it('Q4 numbers outside the list: route chart for 8107354926 beside S1', () => {
    const c = chart('Which numbers outside the list matter to the case?')!;
    expect(c.kind).toBe('route');
    if (c.kind !== 'route') return;
    expect(c.highlight).toBe('+918107354926');
    expect(c.data.series.map((s) => s.points.length > 0)).toEqual([true, true]);
  });
  it('Q5 unreliable records: file bars with the damaged copy at 3,574 rows', () => {
    const c = chart('Which records are unreliable, duplicated or incomplete?')!;
    expect(c.kind).toBe('filebars');
    if (c.kind !== 'filebars') return;
    expect(c.bars.some((b) => b.damaged === oracle.damaged_copy.rows)).toBe(true);
  });
  it('Hinglish window question: presence dot plot with 8107354926 flagged', () => {
    const c = chart('24 tarikh ko 3 se 4 baje Vaishali Nagar Ajmer mein kaun kaun tha?')!;
    expect(c.kind).toBe('presence');
    if (c.kind !== 'presence') return;
    expect(c.dots.some((d) => d.number === '+918107354926' && d.kind === 'flagged')).toBe(true);
  });
  it('Hinglish top contacts: ranked bars led by the top contact', () => {
    const r = run('S1 ne sabse zyada kisko call kiya?');
    expect(r.chart?.kind).toBe('rank');
    if (r.chart?.kind !== 'rank') return;
    expect(r.lead).toContain(r.chart.rows[0].label.slice(3, 8));
  });
  it('every chart cites only rows of the case', async () => {
    const { validateChart } = await import('../assistant');
    for (const q of ['Did anyone change handset or SIM?', 'Which numbers outside the list matter to the case?']) expect(validateChart(K, run(q) as never)).toEqual([]);
  });
});
