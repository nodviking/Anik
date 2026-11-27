import { describe, expect, it } from 'vitest';
import { PRESETS, contrast, deriveAccent, fromOklch, toOklch } from './accent';

describe('accent derivation', () => {
  it.each(PRESETS.map((p) => [p.name, p.hex] as [string, string]))('%s passes AA everywhere', (_n, hex) => {
    const t = deriveAccent(hex);
    expect(contrast(t.ink, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#ffffff', t.btn)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.deep, t.soft)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.soft, '#ffffff')).toBeLessThan(1.2);
  });
  it('round trips through OKLCH', () => {
    for (const p of PRESETS) { const [L, C, H] = toOklch(p.hex); expect(fromOklch(L, C, H)).toBe(p.hex.toLowerCase()); }
  });
});
