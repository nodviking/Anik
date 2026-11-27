import { describe, expect, it } from 'vitest';
import { loadFiles } from './files';
import { detect, eventKey, parseOperatorFile } from './parse';
import { sha256Text } from '../../lib/sha256';
import oracle from './oracle.json';

describe('PS03 operator formats', async () => {
  const files = (await loadFiles()).filter((f) => !f.path.startsWith('04_reference'));
  it('reads all 29 data files', () => expect(files.length).toBe(29));
  it.each(files.map((f) => [f.path, f] as const))('%s: row count, request type, hash', (_p, f) => {
    const p = parseOperatorFile(f.text);
    expect(p.rows.length).toBe(f.manifest!.records);
    expect(sha256Text(f.text)).toBe(f.manifest!.sha256);
    const want = /tower_dump/.test(f.path) ? 'cell' : /IMEI/.test(f.manifest!.type) ? 'imei' : 'number';
    expect(p.req).toBe(want);
    expect(p.rows.every((r) => r.ts != null)).toBe(true);
    expect(p.damaged).toBe(/received copy/.test(f.path));
  });
  it('captures the Jio subscriber block and declared totals', () => {
    const p = parseOperatorFile(files.find((f) => /6377912045/.test(f.path))!.text);
    expect(p.subscriber?.Circle).toBe('RAJASTHAN');
    expect(p.totalDeclared).toBe(4097);
  });
  it('the damaged copy has every row marked as changed by a spreadsheet', () => {
    const p = parseOperatorFile(files.find((f) => /received copy/.test(f.path))!.text);
    expect(p.rows.filter((r) => r.damaged).length).toBe(oracle.damaged_copy.rows_with_e_plus);
    expect(p.meta['Report Index']).toBe('INC_609301142');
  });
  it('detects nothing in a non operator file', () => expect(detect('a,b,c\n1,2,3')).toBeNull());
  it('one call seen from both ends has one event key', () => {
    const a = { target: '+919001472836', other: '+919667204418', dir: 'OUT', ts: 1, dur: 30, service: 'VOICE' };
    const b = { target: '+919667204418', other: '+919001472836', dir: 'IN', ts: 1, dur: 30, service: 'VOICE' };
    expect(eventKey(a)).toBe(eventKey(b));
  });
  it('matches the oracle on exact duplicates in S6 and the S1 part overlap', () => {
    const s6 = parseOperatorFile(files.find((f) => /6377912045_4097/.test(f.path))!.text);
    const seen = new Set<string>(); let d = 0;
    for (const r of s6.rows) { const k = r.raw; if (seen.has(k)) d++; seen.add(k); }
    expect(d).toBe(oracle.exact_duplicates['LEA20260930112045318202_VVM_6377912045_4097.csv']);
    const [p1, p2] = ['9001472836_1', '9001472836_2'].map((n) => parseOperatorFile(files.find((f) => f.path.includes(n))!.text));
    const k = (r: (typeof p1.rows)[number]) => `${r.other}|${r.dir}|${r.ts}|${r.dur}|${r.cell}`;
    const s1 = new Set(p1.rows.map(k));
    expect(new Set(p2.rows.map(k).filter((x) => s1.has(x))).size).toBe(oracle.s1_part_overlap);
  });
});
