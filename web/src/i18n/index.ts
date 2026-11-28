// Interface message catalogues: one file per language (en.ts, hi.ts). Another language is one more file and one line
// in LANGS. Record data and identifiers (numbers, IMEIs, operator column names in the original view) are never translated.
import { useSyncExternalStore } from 'react';
import { en } from './en';
import { hi } from './hi';

export { en };
export type Key = keyof typeof en;
export type Lang = 'en' | 'hi';
export const LANGS: { code: Lang; name: string; cat: Record<Key, string> }[] = [
  { code: 'en', name: 'English', cat: en },
  { code: 'hi', name: 'हिन्दी', cat: hi },
];
const STORE = 'anik.lang';

let lang: Lang = (() => { try { const v = localStorage.getItem(STORE); return v === 'hi' || v === 'en' ? v : 'en'; } catch { return 'en'; } })();
const subs = new Set<() => void>();
export function setLang(l: Lang) {
  lang = l;
  try { localStorage.setItem(STORE, l); } catch { /* the choice still applies to this page */ }
  if (typeof document !== 'undefined') document.documentElement.lang = l;
  subs.forEach((f) => f());
}
export const getLang = () => lang;
/** The message for a key in the current language, with {name} placeholders filled from vars. */
export function t(k: Key, vars?: Record<string, string | number>): string {
  const cat = LANGS.find((x) => x.code === lang)?.cat || en;
  let s = cat[k] || en[k] || k;
  if (vars) for (const [n, v] of Object.entries(vars)) s = s.split(`{${n}}`).join(typeof v === 'number' ? fmtNum(v) : String(v));
  return s;
}
export function useLang() { return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => lang); }
/** Numbers with Indian digit grouping in both languages (data values keep their digits). */
export const fmtNum = (n: number) => new Intl.NumberFormat('en-IN').format(n);
/** A crime head or record status in the officer's language when the catalogue has it; otherwise as stored. */
export const crimeLabel = (h: string) => { const k = `crime.${h}` as Key; return en[k] ? t(k) : h; };
export const statusLabel = (s: string) => { const k = `status.${s}` as Key; return en[k] ? t(k) : s; };
