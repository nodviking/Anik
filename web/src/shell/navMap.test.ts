// Exactly one panel item per route, and the most specific one.
import { describe, expect, it } from 'vitest';
import { activeNav } from './navMap';

const K = '/cases/CR-2026-0214';
describe('navMap', () => {
  it.each([
    ['/home', 'home', '/home'],
    ['/dashboard', 'home', '/home'],
    [`${K}/analysis`, 'cases', `${K}/analysis`],
    [`${K}/analysis/devices`, 'cases', `${K}/analysis`],
    [`${K}/analysis/location`, 'cases', `${K}/analysis/location`],
    [`${K}/analysis/towers`, 'cases', `${K}/analysis/location`],
    [`${K}/network`, 'cases', `${K}/analysis`],
    [`${K}/quality`, 'cases', `${K}/evidence`],
    [`${K}/evidence/F-0002/certificate`, 'cases', `${K}/findings`],
    [`${K}/evidence/F-0002`, 'cases', `${K}/evidence`],
    [`${K}/section63`, 'cases', `${K}/findings`],
    [`${K}/boards/BD-01`, 'boards', `${K}/boards`],
  ])('%s', (path, rail, panel) => {
    expect(activeNav(path)).toEqual({ rail, panel });
  });
});
