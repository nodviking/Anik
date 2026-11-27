// The product's analyses on the PS03 case, compared with the independent oracle (tools/ps03_oracle.py).
import { beforeAll, describe, expect, it } from 'vitest';
import { seedPs03, K } from './seed';
import { db } from '../store';
import * as A from '../analytics';
import oracle from './oracle.json';

beforeAll(async () => { await seedPs03(); }, 120000);
const S = (code: string) => db.subjects.find((s) => s.caseId === K && s.letter === code)!.number;
const voice = () => A.caseRecords(K).filter((r) => r.service !== 'SMS');

describe('PS03 import', () => {
  it('imports 30 data files through the pipeline with manifest row counts, plus 3 images', () => {
    const files = db.files.filter((f) => f.caseId === K && f.type !== 'Image');
    expect(files.length).toBe(30);
    const imgs = db.files.filter((f) => f.caseId === K && f.type === 'Image');
    expect(imgs.map((f) => f.name).sort()).toEqual(['cctv-panchsheel.svg', 'complaint-scan.svg', 'threat-messages.svg']);
    expect(imgs.every((f) => f.sha256 && f.custody.length >= 3 && /Synthetic training image/.test(f.provenance.medium))).toBe(true);
    for (const f of files.filter((x) => x.type !== 'Tower list')) {
      const o = (oracle.row_counts as Record<string, { manifest: number }>)[f.name];
      expect(f.rowsTotal, f.name).toBe(o.manifest);
    }
    expect(files.filter((f) => f.status === 'Damaged').map((f) => f.name)).toEqual(['9784031562_404127731_INC202609301142 - received copy.csv']);
  });
  it('flags 12 exact duplicates in S6 and the missing cell 11 times', () => {
    const s6 = db.files.find((f) => /6377912045_4097/.test(f.name))!;
    expect(s6.issues.duplicate).toBe(12);
    expect(db.records.filter((r) => r.case_id === K && r.cell_first === '404-70-1305-150418939' && r.flags.includes('unknown_tower') && r.req === 'number' && !r.flags.includes('same_event')).length).toBe(oracle.missing_cells['404-70-1305-150418939']);
  });
});

describe('Q1 contacts', () => {
  it('9772650381 links all six subjects with the oracle counts', () => {
    for (const [code, n] of Object.entries(oracle.hub_voice_records)) expect(voice().filter((r) => r.subject === code && r.b_party === '+919772650381').length, code).toBe(n);
  });
  it('direct subject pairs, each call counted once', () => {
    for (const [pair, n] of Object.entries(oracle.direct_pairs)) {
      const [a, b] = pair.split('-').map(S);
      const keys = new Set(voice().filter((r) => (r.a_party === a && r.b_party === b) || (r.a_party === b && r.b_party === a)).map((r) => r.event_key));
      expect(keys.size, pair).toBe(n);
    }
  });
});

describe('Q3 and Q5', () => {
  it('handset changes of S1 and S6', () => {
    const ch = A.deviceChanges(K).changes.filter((c) => c.kind === 'Handset change').map((c) => [c.subject, c.from, c.to]);
    for (const o of oracle.handset_changes) expect(ch).toContainEqual([o.who, o.from, o.to]);
  });
  it('S1 parts overlap is counted once', () => {
    const p2 = db.files.find((f) => f.name === '9001472836_2.csv')!;
    expect(p2.issues.same_event).toBe(oracle.s1_part_overlap);
  });
});

describe('tower dumps, SIMs and quality', async () => {
  const X3 = await import('../analytics3');
  it('three dump sites with all three operators', () => {
    const s = X3.dumpSites(K);
    expect(s.map((x) => x.label).sort()).toEqual(['Gegal, Ajmer', 'NH-48 Toll Plaza, Kishangarh', 'Vaishali Nagar, Ajmer'].sort());
    expect(s.every((x) => x.operators.length === 3)).toBe(true);
  });
  it('exactly S1 and 8107354926 at all three sites', () => {
    const all3 = X3.dumpCommon(K, 3).map((x) => x.code || x.number.slice(3)).sort();
    expect(all3).toEqual([...oracle.dump_numbers_at_all_three_sites].sort());
  });
  it('known numbers at Vaishali Nagar, Ajmer between 13:00 and 18:00', () => {
    const site = X3.dumpSites(K).find((s) => s.label === 'Vaishali Nagar, Ajmer')!.key;
    const known = X3.dumpPresence(K, { site }).filter((x) => x.code || ['+917023849156', '+918107354926', '+919772650381'].includes(x.number)).map((x) => x.code === 'N1' ? '9772650381' : x.code || x.number.slice(3)).sort();
    expect(known).toEqual([...oracle.dump_known_at_vaishali_nagar_ajmer].sort());
  });
  it('SIM changes on the two IMEI wise CDR handsets', () => {
    const ch = X3.simChanges(K).map((c) => [c.from.sim.slice(3), c.to.sim.slice(3)]);
    expect(ch).toContainEqual(['6377912045', '7023849156']);
    expect(ch).toContainEqual(['9784031562', '9785517093']);
  });
  it('8107354926 travelled the same route as S1', () => {
    expect(X3.dumpRoute(K, '+919001472836')[0].number).toBe('+918107354926');
  });
  it('S6 and 9772650381 on 24-09 resolve to Vaishali Nagar, Jaipur, not Ajmer', () => {
    const d = (n: string) => A.caseRecords(K).filter((r) => r.a_party === n && r.start_ts >= Date.UTC(2026, 8, 24) && r.start_ts < Date.UTC(2026, 8, 25)).map((r) => X3.placeLabel(r.cell_first));
    expect(d('+916377912045')).toContain('Vaishali Nagar, Jaipur');
    expect(d('+916377912045')).not.toContain('Vaishali Nagar, Ajmer');
    expect(d('+919772650381')).not.toContain('Vaishali Nagar, Ajmer');
  });
  it('quality list ranks the damaged copy first and names the missing cell', () => {
    const q = X3.qualityList(K);
    expect(q[0].title).toBe('Spreadsheet damaged copy');
    expect(q.some((x) => x.key === 'cell-404-70-1305-150418939' && x.count === 11)).toBe(true);
    expect(q.find((x) => x.key === 'dup')!.count).toBe(12);
  });
});
