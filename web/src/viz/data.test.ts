// Chart data against the PS03 oracle: the visuals show exactly what the tools compute.
import { beforeAll, describe, expect, it } from 'vitest';
import { seedPs03, K } from '../server/ps03/seed';
import { ist } from '../lib/format';
import * as V from './data';

beforeAll(async () => { await seedPs03(); }, 120000);

describe('viz data on the PS03 case', () => {
  it('route chart: S1 and 8107354926 on 24 Sep, sites in road order from Jaipur towards Ajmer', () => {
    const d = V.routeChart(K, ['S1', '+918107354926'], ist(2026, 9, 24, 10), ist(2026, 9, 24, 17));
    expect(d.series.map((s) => s.points.length > 0)).toEqual([true, true]);
    const i = (re: RegExp) => d.sites.findIndex((s) => re.test(s));
    expect(i(/NH-48 Toll Plaza/)).toBeLessThan(i(/Gegal/));
    expect(i(/Gegal/)).toBeLessThan(i(/Vaishali Nagar, Ajmer/));
  });
  it('handset ribbon: S6 handset carries 7023849156; S3 handset carries 9785517093', () => {
    const lanes = V.handsetRibbon(K);
    const has = (imei: string, a: string, b: string) => lanes.some((l) => l.imei.startsWith(imei.slice(0, 14)) && l.spans.some((s) => s.code === a) && l.spans.some((s) => s.sim.endsWith(b)));
    expect(has('866179602982907', 'S6', '7023849156')).toBe(true);
    expect(has('013048126542806', 'S3', '9785517093')).toBe(true);
  });
  it('presence dots: 8107354926 is flagged, subjects are subjects, others are bystanders', () => {
    const p = V.presenceDots(K);
    expect(p.sites.length).toBe(3);
    expect(p.dots.some((d) => d.number === '+918107354926' && d.kind === 'flagged')).toBe(true);
    expect(p.dots.some((d) => d.code === 'S1' && d.kind === 'subject')).toBe(true);
    expect(p.dots.filter((d) => d.kind === 'bystander').length).toBeGreaterThan(20);
  });
  it('ranked contacts of S1 put the hub at 97 records', () => {
    const r = V.rankedContacts(K, 'S1', 10, '+919772650381');
    expect(r.find((x) => x.highlight)?.value).toBe(97);
  });
  it('file bars: the damaged copy shows 3,574 damaged rows', () => {
    expect(V.fileBars(K).find((b) => b.damaged > 0)?.damaged).toBe(3574);
  });
});
