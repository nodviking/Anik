import { describe, expect, it } from 'vitest';
import { inside, pick, shapePath } from './geometry';
import { caseOf, routeOf } from './pageContext';

describe('Pratap page context', () => {
  it('names the route and the case of a page', () => {
    expect(routeOf('/cases/CR-2026-0301/records')?.id).toBe('E1');
    expect(routeOf('/cases/CR-2026-0301/pratap')?.id).toBe('G2');
    expect(routeOf('/cases/CR-2026-0301/assistant')?.id).toBe('G1');
    expect(routeOf('/cases/CR-2026-0301/analysis/location')?.id).toBe('F5');
    expect(caseOf('/cases/CR-2026-0301/records')).toBe('CR-2026-0301');
    expect(caseOf('/cases/new')).toBeUndefined();
    expect(caseOf('/home')).toBeUndefined();
  });
});

describe('Mark tool hit-testing', () => {
  const rows = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ ref: `row:F1:${i + 1}`, x: 100, y: 100 + 30 * i, w: 400, h: 28 }));
  it('a loop around five rows gives exactly those five records', () => {
    const loop: [number, number][] = [[80, 95], [520, 95], [520, 245], [80, 245]];
    expect(pick('circle', loop, rows)).toEqual(['row:F1:1', 'row:F1:2', 'row:F1:3', 'row:F1:4', 'row:F1:5']);
  });
  it('a row wider than the circle still counts when its middle passes through it', () => {
    const wide = rows.map((r) => ({ ...r, x: 0, w: 1600 }));
    expect(pick('circle', [[300, 95], [500, 95], [500, 185], [300, 185]], wide)).toEqual(['row:F1:1', 'row:F1:2', 'row:F1:3']);
  });
  it('a box picks by centre, an arrow picks what is under its head', () => {
    expect(pick('box', [[90, 160], [600, 220]], rows)).toEqual(['row:F1:3', 'row:F1:4']);
    expect(pick('arrow', [[10, 10], [300, 195]], rows)).toEqual(['row:F1:4']);
    expect(pick('arrow', [[10, 10], [5, 5]], rows)).toEqual([]);
  });
  it('point in polygon and paths', () => {
    expect(inside([5, 5], [[0, 0], [10, 0], [10, 10], [0, 10]])).toBe(true);
    expect(inside([15, 5], [[0, 0], [10, 0], [10, 10], [0, 10]])).toBe(false);
    expect(shapePath('box', [[0, 0], [5, 5]])).toBe('M0,0 H5 V5 H0 Z');
  });
});
