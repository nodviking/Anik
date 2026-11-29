import { describe, expect, it } from 'vitest';
import { buildFilterChips, countFilterGroups, isDedupOn, scopeToApiParams, scopeToBody, toDmyDate, toIsoDate } from './filters';

describe('filters URL state and helpers', () => {
  it('defaults cross-file dedup ON unless dedup=0', () => {
    expect(isDedupOn(new URLSearchParams(''))).toBe(true);
    expect(scopeToApiParams(new URLSearchParams('')).dedup).toBe('1');
    expect(scopeToBody(new URLSearchParams('')).dedup).toBe(true);

    const off = new URLSearchParams('dedup=0');
    expect(isDedupOn(off)).toBe(false);
    expect(scopeToApiParams(off).dedup).toBe('0');
    expect(scopeToBody(off).dedup).toBe(false);
  });

  it('converts dates cleanly between ISO and DD-MM-YYYY', () => {
    expect(toDmyDate('2026-09-24')).toBe('24-09-2026');
    expect(toIsoDate('24-09-2026')).toBe('2026-09-24');
  });

  it('marks midnight crossing hours and builds readable chips', () => {
    const sp = new URLSearchParams('subjects=7001100001,7001200002&time_from=22:00&time_to=02:00&services=VOICE,SMS&patterns=burst');
    const counts = countFilterGroups(sp);
    expect(counts.who).toBe(1);
    expect(counts.when).toBe(1);
    expect(counts.what).toBe(1);
    expect(counts.patterns).toBe(1);
    const chips = buildFilterChips(sp, undefined, [{ value: '7001100001', label: 'Suspect 1' }], []);
    expect(chips.some((c) => c.label.includes('22:00 to 02:00') && c.label.includes('crosses midnight'))).toBe(true);
    expect(chips.some((c) => c.label.includes('S1'))).toBe(true);
  });
});
