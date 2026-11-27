import { beforeAll, describe, expect, it } from 'vitest';
import { seed } from './seed';
import { ist } from '../lib/format';
import { N, LOGINS, HANDOVER } from './seedFiles';
import * as X from './analytics2';
import type { SeqEv } from './analytics2';

const K = 'CR-2026-0142';
beforeAll(async () => { await seed(); }, 60000);

describe('CGNAT line parser', () => {
  const cases: [string, Partial<X.ParsedLine> & { t?: number; zone?: string | null }][] = [
    ['Login from 49.36.112.12:40112 on 12-Oct-2026 at 02:45:09 UTC, device Android', { ip: '49.36.112.12', port: 40112, zone: 'UTC', t: ist(2026, 10, 12, 8, 15, 9) }],
    ['Account accessed from IP 49.36.112.12 port 40877, 2026-10-18 14:02:51 GMT', { ip: '49.36.112.12', port: 40877, zone: 'UTC', t: ist(2026, 10, 18, 19, 32, 51) }],
    ['New device login: 49.36.112.12:40455 at 21/10/2026 19:30:00 +05:30', { ip: '49.36.112.12', port: 40455, zone: '+05:30', t: ist(2026, 10, 21, 19, 30) }],
    ['49.36.112.12:40112 2026-10-12T02:45:09Z', { port: 40112, zone: 'UTC', t: ist(2026, 10, 12, 8, 15, 9) }],
    ['IP 49.36.112.12 Port: 40112 Date 12.10.2026 Time 08:15:09 IST', { port: 40112, zone: 'IST', t: ist(2026, 10, 12, 8, 15, 9) }],
    ['Oct 12, 2026 2:45 AM UTC from 49.36.112.12:40112', { zone: 'UTC', t: ist(2026, 10, 12, 8, 15), secondsMissing: true }],
    ['12 October 2026 02:45:09 (UTC) 49.36.112.12:40112', { zone: 'UTC', t: ist(2026, 10, 12, 8, 15, 9) }],
    ['login 49.36.112.12:40112 at 2026/10/12 03:45:09 +0100', { zone: '+01:00', t: ist(2026, 10, 12, 8, 15, 9) }],
    ['login 49.36.112.12:40112 at 2026-10-11 22:45:09 -04:00', { zone: '-04:00', t: ist(2026, 10, 12, 8, 15, 9) }],
    ['From [2401:4900:1c20:8a::1f]:51234 on 2026-10-12 02:45:09 UTC', { ip: '2401:4900:1c20:8a::1f', port: 51234, zone: 'UTC' }],
    ['From 2401:4900:1c20:8a::1f port 51234 on 2026-10-12 02:45:09 UTC', { ip: '2401:4900:1c20:8a::1f', port: 51234 }],
    ['Login 49.36.112.12:40112 12-10-2026 08:15:09', { zone: null }],
    ['49.36.112.12 12-10-2026 08:15:09 IST', { port: undefined }],
    ['Login 49.36.112.12:40112 on 3/4/2026 10:00:00 UTC', { d: 3, mo: 4, y: 2026 }],
    ['Login 49.36.112.12:40112 on 12-Oct-2026 at 2:45 PM GMT', { h: 14, mi: 45, zone: 'UTC' }],
    ['Login 49.36.112.12:40112 on 12-Oct-2026 at 12:05 AM UTC', { h: 0, mi: 5 }],
    ['Session from 10.0.0.1:443 on 2026-10-12 02:45:09 Z', { ip: '10.0.0.1', port: 443, zone: 'UTC' }],
    ['access at 2026-10-12 02:45:09 UTC by 49.36.112.12 (port 40112)', { port: 40112, ip: '49.36.112.12' }],
    ['Login from 49.36.112.12:40112 on 12-Oct-2026 02:45:09 UTC+00:00', { zone: 'UTC' }],
    ['Login from 49.36.112.12:40112 on 12 Oct 2026, 02:45:09 IST', { zone: 'IST', t: ist(2026, 10, 12, 2, 45, 9) }],
  ];
  it.each(cases)('%s', (line, exp) => {
    const p = X.parseLoginLine(line);
    for (const [k, v] of Object.entries(exp)) {
      if (k === 't') { expect(X.toIst(p, p.zone!)).toBe(v); continue; }
      expect((p as unknown as Record<string, unknown>)[k]).toEqual(v);
    }
  });
  it('round trips UTC and IST for any instant', () => {
    for (let i = 0; i < 200; i++) {
      const t = ist(2026, 1, 1) + Math.floor(((i * 7919) % 1000) / 1000 * 365 * 86400000 / 1000) * 1000;
      const u = new Date(t - 5.5 * 3600000);
      const p = { y: u.getUTCFullYear(), mo: u.getUTCMonth() + 1, d: u.getUTCDate(), h: u.getUTCHours(), mi: u.getUTCMinutes(), s: u.getUTCSeconds() };
      expect(X.toIst(p, 'UTC')).toBe(t);
    }
  });
});

describe('CGNAT resolver', () => {
  it.each(LOGINS.map((l) => [l.line] as [string]))('resolves %s to subject B with its source row', (line) => {
    const r = X.resolveCgnat(K, line);
    expect(r.status).toBe('one');
    expect(r.subject).toBe('B');
    expect(r.matches[0].s.msisdn).toBe(N.B);
    expect(r.matches[0].s.file_id).toBe('F-0009');
    expect(r.cdr?.before?.b_party).toBe(N.SHARED);
    expect(r.cdr?.after?.b_party).toBe(N.SHARED);
  });
  it('asks for a zone instead of guessing', () => {
    expect(X.resolveCgnat(K, 'Login 49.36.112.12:40112 12-10-2026 08:15:09').status).toBe('needs-input');
  });
  it('reports no match with the nearest sessions', () => {
    const r = X.resolveCgnat(K, 'Login from 49.36.112.12:40112 on 30-Oct-2026 at 23:59:00 UTC');
    expect(r.status).toBe('none');
    expect(r.nearest.length).toBeGreaterThan(0);
  });
  it('lists several sessions when tolerance makes them overlap', () => {
    const r = X.resolveCgnat(K, LOGINS[0].line, { tolerance: 40 * 86400 });
    expect(r.status).toBe('several');
  });
});

describe('co-travel', () => {
  const ev = (t: number, cell: string): SeqEv => ({ t, cell, src: { fileId: 'X', row: 1 }, kind: 'CDR' });
  it('finds the longest consecutive run with time tolerance', () => {
    const a = [ev(0, 'JP-CSC-0412'), ev(600000, 'JP-MIR-0388'), ev(1200000, 'JP-BNP-0291'), ev(1800000, 'JP-JTW-0233')];
    const b = [ev(60000, 'JP-CSC-0412'), ev(660000, 'JP-MIR-0388'), ev(1260000, 'JP-BNP-0291'), ev(5000000, 'JP-JTW-0233')];
    expect(X.lcsRun(a, b, 10, 1.5).run.length).toBe(3);
  });
  it('treats exactly 10 minutes as a match and 10 minutes 1 second as not', () => {
    expect(X.lcsRun([ev(0, 'JP-CSC-0412')], [ev(600000, 'JP-CSC-0412')], 10, 1.5).run.length).toBe(1);
    expect(X.lcsRun([ev(0, 'JP-CSC-0412')], [ev(601000, 'JP-CSC-0412')], 10, 1.5).run.length).toBe(0);
  });
  it('A and D travel through 7 tower areas on 14-10 with no direct calls', () => {
    const p = X.coTravel(K).find((x) => x.a === 'A' && x.b === 'D' && x.day === ist(2026, 10, 14))!;
    expect(p.run.length).toBe(7);
    expect(p.direct).toBe(0);
  });
  it('raises one co-movement alert for A and D', () => {
    expect(X.coTravel(K)[0].a + X.coTravel(K)[0].b).toBe('AD');
  });
});

describe('silent handover, dark calls and leads', () => {
  it('C to E: silent at Raja Park 23:41, E active 8 minutes later 1.2 km away, two shared top contacts', () => {
    const h = X.silentHandover(K).find((x) => x.from === 'C' && x.to === 'E')!;
    expect(h.silentAt).toBe(HANDOVER.silentAt);
    expect(h.firstAt).toBe(HANDOVER.firstE);
    expect(h.km).toBe(1.2);
    expect(h.shared.length).toBeGreaterThanOrEqual(2);
    expect(h.reasons.join(' ')).not.toMatch(/same person/i);
  });
  it('four internet call candidates for A, each matched in B within 5 seconds', () => {
    const d = X.darkCalls(K).filter((x) => x.subject === 'A');
    expect(d.length).toBe(4);
    expect(d.every((x) => x.partner?.subject === 'B')).toBe(true);
  });
  it('Lead Hunter lists convoy and handover leads with a visible score', () => {
    const l = X.leadHunter(K);
    expect(l.some((x) => x.check === 'convoy')).toBe(true);
    expect(l.some((x) => x.check === 'handover')).toBe(true);
    expect(l.every((x) => x.score > 0)).toBe(true);
    expect(JSON.stringify(l).toLowerCase()).not.toMatch(/culprit|guilty|criminal|accused|prime suspect/);
  });
});
