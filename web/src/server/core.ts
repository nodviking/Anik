// Shared helpers for API modules: readiness, latency, notifications, recents.
import { db, nextId } from './store';
import type { Notification } from './types';
import { nowIst } from '../lib/format';

let readyResolve: () => void;
export const ready = new Promise<void>((r) => (readyResolve = r));
export const markReady = () => readyResolve();
let isReady = false;
ready.then(() => (isReady = true));
export const seeded = () => isReady;

export const now = () => nowIst();

/** Simulated network round trip on the station network. */
export async function rt<T>(fn: () => T, ms = 60): Promise<T> {
  await ready;
  await new Promise((r) => setTimeout(r, ms + Math.random() * 60));
  return fn();
}

export function notify(n: Omit<Notification, 'id' | 'at'> & { at?: number }) {
  const o = db.officers.find((x) => x.id === n.to);
  if (!o) return;
  db.notifications.unshift({ id: nextId('N', 4), at: n.at ?? now(), ...n });
}

export function addRecent(officerId: string, label: string, href: string, caseId?: string) {
  db.recents = db.recents.filter((r) => !(r.officerId === officerId && r.href === href));
  db.recents.unshift({ officerId, label, href, caseId, at: now() });
  const mine = db.recents.filter((r) => r.officerId === officerId);
  if (mine.length > 12) db.recents = db.recents.filter((r) => r !== mine[mine.length - 1]);
}
