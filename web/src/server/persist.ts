// Keeps the officer's work across restarts of the page and of the desktop app: the work collections of the in-page
// unit server are saved to IndexedDB every few seconds and restored after the seed. Records are not saved; they are
// rebuilt from the dataset on every start, the same way each time.
import { db } from './store';

// Training practice work only (persistence runs in training builds). Officers and roles are never saved.
const KEYS = ['cases', 'findings', 'boards', 'threads', 'reports', 'notes', 'tasks', 'views', 'notifications', 'requisitions', 'checks', 'audit', 'links',
  'recents', 'versions', 'certificates', 'counters', 'patternDismissed', 'flaggedAnswers', 'collections', 'analyseLayouts', 'homeLayouts', 'documents', 'alerts', 'leadsDismissed', 'subjects'] as const;
const STORE = 'state', KEY = 'snapshot';
let last = '';
/** True when this start restored work saved by an earlier session. */
export let restoredFromSnapshot = false;

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined' || typeof window === 'undefined') return Promise.resolve(null);
  return new Promise((res) => {
    const r = indexedDB.open('anik', 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => res(null);
  });
}

/** A key for the seed the snapshot belongs to: when the dataset changes, an old snapshot is not applied. */
const seedKey = () => `${db.files.length}:${db.files.map((f) => f.sha256.slice(0, 8)).join('')}`;

export async function restore(): Promise<boolean> {
  const idb = await open(); if (!idb) return false;
  const snap: Record<string, unknown> | undefined = await new Promise((res) => { const t = idb.transaction(STORE).objectStore(STORE).get(KEY); t.onsuccess = () => res(t.result); t.onerror = () => res(undefined); });
  if (!snap || snap.seedKey !== seedKey()) return false;
  for (const k of KEYS) if (k in snap) (db as unknown as Record<string, unknown>)[k] = snap[k];
  last = JSON.stringify(KEYS.map((k) => snap[k]));
  restoredFromSnapshot = true;
  return true;
}

async function save() {
  const body: Record<string, unknown> = { seedKey: seedKey(), at: Date.now() };
  for (const k of KEYS) body[k] = (db as unknown as Record<string, unknown>)[k];
  const s = JSON.stringify(KEYS.map((k) => body[k]));
  if (s === last) return;
  const idb = await open(); if (!idb) return;
  await new Promise<void>((res) => { const t = idb.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(JSON.parse(JSON.stringify(body)), KEY); t.oncomplete = () => res(); t.onerror = () => res(); });
  last = s;
}

/** Saves every five seconds when something changed, and when the window is hidden or closed. */
export function startSaving() {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') return;
  setInterval(() => { void save(); }, 5000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void save(); });
  window.addEventListener('pagehide', () => { void save(); });
}
