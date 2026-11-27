// Golden tests: the planted facts of the training case must be reproduced by the analytics engine,
// the assistant tools and the drafted board (build prompt Section 5, PDF Chapter 43).
import { beforeAll, describe, expect, it } from 'vitest';
import { seed } from './seed';
import { db } from './store';
import * as A from './analytics';
import * as AS from './assistant';
import * as BD from './boards';
import { verifyChain } from './audit';
import { ist, fmtTime } from '../lib/format';
import { N, IMEI_A_OLD, IMEI_A_NEW, IMSI_C_OLD, IMSI_C_NEW } from './seedFiles';

const K = 'CR-2026-0142';
beforeAll(async () => { await seed(); }, 60000);

describe('ingestion', () => {
  it('assigns files F-0001 to F-0012 and five subjects', () => {
    expect(db.files.filter((f) => f.caseId === K).map((f) => f.id)).toEqual(['F-0001', 'F-0002', 'F-0003', 'F-0004', 'F-0005', 'F-0009', 'F-0010', 'F-0011', 'F-0012']);
    expect(A.subjectsOf(K).map((s) => `${s.letter}${s.number}`)).toEqual([`A${N.A}`, `B${N.B}`, `C${N.C}`, `D${N.D}`, `E${N.E}`]);
    expect(db.files.filter((f) => f.caseId === K).every((f) => f.status !== 'Needs mapping')).toBe(true);
  });
  it('row counts are about 430, 360 and 300', () => {
    const rows = (id: string) => db.files.find((f) => f.id === id)!.rowsTotal;
    expect(rows('F-0002')).toBe(430);
    expect(rows('F-0003')).toBe(360);
    expect(rows('F-0004')).toBe(300);
  });
  it('flags 7 duplicates and 6 invalid dates in the Operator Y file', () => {
    const f = db.files.find((x) => x.id === 'F-0003')!;
    expect(f.issues.duplicate).toBe(7);
    expect(f.issues.invalid_date).toBe(6);
    expect(f.operator).toBe('Operator Y');
  });
  it('keeps every record traceable to file, row and original text', () => {
    const r = db.records.find((x) => x.file_id === 'F-0002')!;
    expect(db.files.find((f) => f.id === 'F-0002')!.rawLines[r.row_no - 1]).toBe(r.row_text);
  });
  it('the CGNAT IPDR has 40 subscribers with port blocks and UTC times converted to IST', () => {
    const s = db.sessions.filter((x) => x.file_id === 'F-0009');
    expect(new Set(s.map((x) => x.msisdn)).size).toBe(40);
    const b = s.filter((x) => x.msisdn === N.B);
    expect(new Set(b.map((x) => `${x.port_start}-${x.port_end}`))).toEqual(new Set(['40000-40999']));
    expect(b.every((x) => x.utc)).toBe(true);
    expect(b.some((x) => x.start_ts <= ist(2026, 10, 12, 8, 15, 9) && x.end_ts >= ist(2026, 10, 12, 8, 15, 9))).toBe(true);
  });
  it('the tower list carries an approximate radius per cell', () => {
    expect(db.towers.find((t) => t.cell_id === 'JP-RJP-0118')?.radius).toBeGreaterThan(0);
  });
  it('the IPDR file has 180 sessions on the two CGNAT addresses', () => {
    const s = db.sessions.filter((x) => x.file_id === 'F-0005');
    expect(s.length).toBe(180);
    expect(new Set(s.map((x) => x.public_ip))).toEqual(new Set(['49.36.112.12', '49.36.113.12']));
  });
});

describe('planted facts', () => {
  it('shared number contacted by A 110, B 90, C 64', () => {
    const row = A.common(K, {}).find((r) => r.number === N.SHARED)!;
    expect(row.per).toEqual({ A: 110, B: 90, C: 64 });
  });
  it('pairwise shared numbers', () => {
    const rows = A.common(K, {});
    const subj = (n: string) => rows.find((r) => r.number === n)!.subjects.join('');
    expect(subj(N.AB)).toBe('AB');
    expect(subj(N.AC)).toBe('AC');
    expect(subj(N.BC)).toBe('BC');
  });
  it('A and B call each other directly', () => {
    expect(A.directLinks(K).find((d) => d.a === 'A' && d.b === 'B')!.count).toBe(16);
  });
  it('night of 14-10 tower sequence of A', () => {
    const { stops } = A.towerSequence(K, { subject: 'A', from: ist(2026, 10, 14, 18), to: ist(2026, 10, 15, 6) });
    expect(stops.map((s) => `${fmtTime(s.first)} ${s.area}`)).toEqual(['18:12 C-Scheme', '20:47 MI Road', '22:31 Bani Park', '23:58 Raja Park', '01:36 Malviya Nagar', '04:10 Jagatpura']);
    expect(stops[3].records[0].duration_s).toBe(312);
  });
  it('co-location of A and B at Raja Park', () => {
    const o = A.colocation(K, { pair: ['A', 'B'], gap: 45 }).find((x) => x.cell === 'JP-RJP-0117')!;
    expect(o).toBeTruthy();
    expect(o.gapMin).toBe(7);
  });
  it('handset change of A and SIM change of C', () => {
    const ch = A.deviceChanges(K).changes;
    const h = ch.find((c) => c.kind === 'Handset change')!;
    expect([h.subject, h.from, h.to, h.at]).toEqual(['A', IMEI_A_OLD, IMEI_A_NEW, ist(2026, 10, 12, 21, 14)]);
    const s = ch.find((c) => c.kind === 'SIM change')!;
    expect([s.subject, s.from, s.to, s.at]).toEqual(['C', IMSI_C_OLD, IMSI_C_NEW, ist(2026, 10, 19, 9, 2)]);
  });
  it('burst then silence: 51 calls to +91 63761 19911', () => {
    const p = A.patterns(K).find((x) => x.kind === 'Burst then silence')!;
    expect(p.number).toBe(N.BURST);
    expect(p.records.length).toBe(51);
    expect(p.sentence).toBe('A: 51 calls to +91 63761 19911 between 15-10 and 16-10, then none.');
  });
  it('IPDR attribution with port and time', () => {
    const s = A.ipdrMatch(K, { ip: '49.36.112.12', port: 40112, t: ist(2026, 10, 23, 21, 14, 5) });
    expect(s.length).toBe(1);
    expect(s[0].msisdn).toBe(N.B);
  });
  it('9 records at unknown towers for A', () => {
    expect(A.towerSequence(K, { subject: 'A' }).unknown.length).toBe(9);
  });
  it('cross-case suggestion with CR-2026-0131 (53 times)', () => {
    const x = A.crossCaseIdentifiers(K).find((y) => y.identifier === N.SHARED)!;
    expect([x.otherCase, x.count]).toEqual(['CR-2026-0131', 53]);
  });
});

describe('assistant', () => {
  it('answers with citations and the right tool', () => {
    const { answer } = AS.run(K, 'Which numbers did A and B both contact after 10 pm?');
    expect(answer.call?.tool).toBe('common_contacts');
    expect(answer.citations.length).toBeGreaterThan(0);
  });
  it('Hindi and Hinglish questions pick the same tool', () => {
    expect(AS.run(K, '14 अक्टूबर की रात ए कहाँ था?').answer.call?.tool).toBe('tower_sequence');
    expect(AS.run(K, 'A ne sabse zyada kisko call kiya?').answer.call?.tool).toBe('top_contacts');
  });
  it('refuses guilt questions and offers factors', () => {
    const { answer } = AS.run(K, 'Who is the mastermind?');
    expect(answer.kind).toBe('refuse');
    expect(answer.lead.toLowerCase()).not.toMatch(/mastermind|culprit|guilty/);
  });
  it('refuses outside scope and missing data, clarifies ambiguity', () => {
    expect(AS.run(K, 'Show calls of A on 15-08-2026').answer.kind).toBe('scope');
    expect(AS.run(K, 'What is the name of the owner of 9829301930?').answer.kind).toBe('cannot');
    expect(AS.run(K, 'Where was he on 14 October?').answer.kind).toBe('clarify');
  });
  it('validator passes on real answers', () => {
    for (const q of ['Who did A contact most often?', 'Did any subject change handset or SIM?', 'Where was A on the night of 14-10-2026?', 'Which subscriber used 49.36.112.12 port 40112 at 2026-10-23T15:44:05Z?']) {
      const { answer, allowed } = AS.run(K, q);
      expect(AS.validate(answer as never, allowed)).toEqual([]);
    }
  });
});

describe('board and audit', () => {
  it('drafted board has subjects, shared numbers and no ranking', () => {
    const b = BD.draftBoard(K);
    expect(b.cards.filter((c) => c.kind === 'subject').length).toBe(5);
    expect(b.cards.some((c) => c.ref === N.SHARED)).toBe(true);
    expect(JSON.stringify(b).toLowerCase()).not.toMatch(/prime suspect|culprit|mastermind/);
  });
  it('audit chain verifies', () => {
    expect(verifyChain().ok).toBe(true);
  });
});

describe('file ids', () => {
  it('the next upload gets a new file id after the seeded files', () => {
    const ids = db.files.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(db.counters['F']).toBe(Math.max(...ids.map((x) => parseInt(x.slice(2), 10))));
  });
});
