// Session, profile and administration calls. Sign-in, the officer's profile, cases and case data come from the unit
// server; case data is read through lib/v5.ts. The modules under server/ keep only the session and page state.
export * as server from '../server/api';
export { auth, me, home, inbox, search, cases, legal, members, notes, activity, settings, recogniseType, nextStepFor, lead, annotationsLocal } from '../server/api';
export { annotationsApi as annotations } from './annotations';
export { admin, system, devices, PERMISSIONS } from '../server/api3';
export { ApiError } from '../server/session';
export { security } from '../server/securityApi';
export { ready, seeded } from '../server/core';
export { officerName } from '../server/store';
import { db } from '../server/store';
import { startBoot } from '../server/boot';
export type * from '../server/types';

// The page's data comes from the unit server after sign-in (server/boot.ts), never from the bundle.
if (typeof window !== 'undefined') {
  const go = () => setTimeout(startBoot, 0);
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
}

export const unitName = (id: string) => db.units.find((u) => u.id === id)?.name || id;
