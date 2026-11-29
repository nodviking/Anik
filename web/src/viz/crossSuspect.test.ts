import { describe, expect, it } from 'vitest';
import { ROUTES } from '../routeTable';
import { activeNav } from '../shell/navMap';

describe('cross-suspect routes F22-F25', () => {
  it('registers F22-F25 under restricted case layout', () => {
    const ids = ['F22', 'F23', 'F24', 'F25'];
    for (const id of ids) {
      const r = ROUTES.find((x) => x.id === id);
      expect(r).toBeDefined();
      expect(r?.roles).toBe('restricted');
      expect(r?.layout).toBe('case');
      expect(r?.nav).toBe('analysis');
    }
  });

  it('maps F22-F25 paths to the case analysis nav item', () => {
    const base = '/cases/CR-2026-0301';
    for (const seg of ['relay', 'silence', 'overlap', 'territory']) {
      expect(activeNav(`${base}/analysis/${seg}`)).toEqual({
        rail: 'cases',
        panel: `${base}/analysis`,
      });
    }
  });
});
