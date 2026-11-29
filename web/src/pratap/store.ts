// One conversation per case, the same in the side panel and on the full page. Marks and added items stay until the
// officer removes them or starts a new chat. Only layout preferences (width, pinned) are kept in browser storage.
import { useSyncExternalStore } from 'react';
import type { PAnswer, PItem } from './api';

export interface Turn { q: string; a?: PAnswer; err?: string; at: number }
export interface Shape { n: number; kind: 'circle' | 'box' | 'arrow'; pts: [number, number][]; path: string }
interface State {
  open: boolean; pinned: boolean; width: number; markMode: false | 'circle' | 'box' | 'arrow';
  convs: Record<string, { id: string | null; turns: Turn[] }>; items: PItem[]; shapes: Shape[]; drop: string[]; hiddenCtx: string[]; draft: string;
}
const load = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
let s: State = { open: false, pinned: load('anik.pratap.pinned', false), width: load('anik.pratap.width', 420), markMode: false, convs: {}, items: [], shapes: [], drop: [], hiddenCtx: [], draft: '' };
const subs = new Set<() => void>();
export const pratap = {
  get: () => s,
  set(p: Partial<State>) {
    s = { ...s, ...p };
    try { localStorage.setItem('anik.pratap.pinned', JSON.stringify(s.pinned)); localStorage.setItem('anik.pratap.width', JSON.stringify(s.width)); } catch { /* storage blocked */ }
    subs.forEach((f) => f());
  },
  conv(caseId: string) { return s.convs[caseId] || { id: null, turns: [] }; },
  setConv(caseId: string, c: { id: string | null; turns: Turn[] }) { pratap.set({ convs: { ...s.convs, [caseId]: c } }); },
  addItem(it: PItem) {
    if (s.items.some((x) => x.ref === it.ref && x.mark === it.mark)) return;
    pratap.set({ items: [...s.items, it].slice(-200), open: true });
  },
  removeItem(ref: string) { pratap.set({ items: s.items.filter((x) => x.ref !== ref) }); },
  removeMark(n: number) { pratap.set({ items: s.items.filter((x) => x.mark !== n), shapes: s.shapes.filter((x) => x.n !== n) }); },
  newChat(caseId: string | undefined) { pratap.set({ items: [], shapes: [], drop: [], hiddenCtx: [], ...(caseId ? { convs: { ...s.convs, [caseId]: { id: null, turns: [] } } } : {}) }); },
  ask(q: string) { pratap.set({ open: true, draft: q }); window.dispatchEvent(new CustomEvent('anik:pratap-ask', { detail: q })); },
  subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
};
export function usePratap(): State { return useSyncExternalStore(pratap.subscribe, pratap.get, pratap.get); }
