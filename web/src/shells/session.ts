import { useSyncExternalStore } from 'react';
import { auth } from '../lib/api';
import { setLang } from '../i18n';
import type { Preferences } from '../server/types';

let version = 0;
const subs = new Set<() => void>();
export function bumpSession() { version++; subs.forEach((f) => f()); }
export function useSessionVersion() { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => version); }
export function useSession() { useSessionVersion(); return auth.current(); }

export function applyPrefs(p: Preferences) {
  const h = document.documentElement;
  h.dataset.text = String(p.textSize);
  h.dataset.density = p.density;
  if (p.reduceMotion) h.dataset.motion = 'reduce'; else delete h.dataset.motion;
  setLang(p.language);
}
