// A customisable board of widgets, shared by Analyse and Home. Normal mode: each widget is a live mini result and
// the whole card opens its page. Customise mode: drag a card (or focus its handle and use the arrow keys) to move
// it, change its size, or hide it; hidden widgets come back from the banner. The caller saves the layout.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { GripVertical, Plus, X } from 'lucide-react';
import { Button } from './ui';

export type WidgetSize = 'S' | 'M' | 'W' | 'T';
export interface Slot { id: string; size: WidgetSize; hidden?: boolean }
export interface WidgetDef { id: string; label: string; isNew?: boolean; to?: string; render: (size: WidgetSize) => ReactNode }

const SIZES: WidgetSize[] = ['S', 'M', 'W', 'T'];
const SIZE_LABEL: Record<WidgetSize, string> = { S: 'Small', M: 'Medium', W: 'Wide', T: 'Tall' };

export function WidgetBoard({ name, heading, defs, layout, onSave, onReset }: { name: string; heading?: ReactNode; defs: WidgetDef[]; layout: Slot[]; onSave: (l: Slot[]) => void; onReset: () => Promise<Slot[]> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Slot[]>(layout);
  const [dragId, setDragId] = useState<string | null>(null);
  const [live, setLive] = useState('');
  const snapshot = useRef<Slot[]>(layout);
  const nav = useNavigate();
  const byId = new Map(defs.map((d) => [d.id, d]));
  // Widgets the layout does not mention yet (a new tool) go at the end, small.
  const full: Slot[] = [...draft.filter((s) => byId.has(s.id)), ...defs.filter((d) => !draft.some((s) => s.id === d.id)).map((d) => ({ id: d.id, size: 'S' as WidgetSize }))];
  const shown = full.filter((s) => !s.hidden);
  const hidden = full.filter((s) => s.hidden);

  useEffect(() => { if (!editing) setDraft(layout); }, [layout, editing]);

  const start = () => { snapshot.current = full; setDraft(full); setEditing(true); };
  const done = () => { setEditing(false); onSave(draft); };
  const cancel = () => { setDraft(snapshot.current); setEditing(false); };
  const set = (next: Slot[], msg?: string) => { setDraft(next); if (msg) setLive(msg); };
  const move = (id: string, by: number) => {
    const vis = shown.map((s) => s.id); const i = vis.indexOf(id); const j = Math.max(0, Math.min(vis.length - 1, i + by));
    if (i === j) return;
    vis.splice(j, 0, vis.splice(i, 1)[0]);
    set([...vis.map((v) => full.find((s) => s.id === v)!), ...hidden], `${byId.get(id)?.label} moved to position ${j + 1} of ${vis.length}`);
  };
  const resize = (id: string, dir = 1) => set(full.map((s) => (s.id === id ? { ...s, size: SIZES[(SIZES.indexOf(s.size) + dir + SIZES.length) % SIZES.length] } : s)), `${byId.get(id)?.label}: ${SIZE_LABEL[SIZES[(SIZES.indexOf(full.find((s) => s.id === id)!.size) + dir + SIZES.length) % SIZES.length]]}`);
  const hide = (id: string, h: boolean) => set(full.map((s) => (s.id === id ? { ...s, hidden: h } : s)), `${byId.get(id)?.label} ${h ? 'hidden' : 'added back'}`);
  const onKey = (id: string) => (e: KeyboardEvent) => {
    const cols = 3;
    if (e.key === 'Escape') { e.preventDefault(); cancel(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); hide(id, true); return; }
    const k = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
    if (k == null) return;
    e.preventDefault();
    if (e.shiftKey) resize(id, k > 0 ? 1 : -1); else move(id, k);
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-handle="${id}"]`)?.focus());
  };

  return (
    <div className={`wboard ${editing ? 'editing' : ''}`}>
      <div className="wboard-head">
        {heading ? <h2 className="sechead tierhead" style={{ margin: 0 }}>{heading}</h2> : <span />}
        <div className="wboard-bar">
          {editing ? <Button kind="primary" small onClick={done}>Done</Button> : <Button small onClick={start}>Customise</Button>}
        </div>
      </div>
      {editing && (
        <div className="wbanner" role="region" aria-label={`Customise ${name}`}>
          <div>
            <p className="l2body" style={{ margin: 0 }}>Customise your {name}. Drag a card to move it, or focus its handle and use the arrow keys. Change a card's size, or hide it.</p>
            {hidden.length > 0 && <div className="wadd">{hidden.map((s) => <button key={s.id} type="button" className="waddpill" onClick={() => hide(s.id, false)}><Plus size={14} />{byId.get(s.id)?.label}</button>)}</div>}
          </div>
          <Button kind="text" onClick={async () => { const d = await onReset(); setDraft(d); setLive('Layout reset to the unit default'); }}>Reset</Button>
        </div>
      )}
      <p className="sr-only" aria-live="polite">{live}</p>
      <ul className="wgrid" aria-label={name}>
        {shown.map((s) => {
          const d = byId.get(s.id)!;
          const open = () => { if (!editing && d.to) { try { sessionStorage.setItem(`wb-scroll-${name}`, String(window.scrollY)); } catch { /* storage unavailable */ } nav(d.to); } };
          return (
            <li key={s.id} className={`widget w-${s.size} ${dragId === s.id ? 'dragging' : ''}`} draggable={editing}
              onDragStart={(e) => { setDragId(s.id); e.dataTransfer.effectAllowed = 'move'; }}
              onDragEnd={() => setDragId(null)}
              onDragOver={(e) => { if (editing && dragId && dragId !== s.id) e.preventDefault(); }}
              onDrop={(e) => { e.preventDefault(); if (!dragId) return; const from = shown.findIndex((x) => x.id === dragId), to = shown.findIndex((x) => x.id === s.id); move(dragId, to - from); setDragId(null); }}>
              <div className="wcard" role={editing || !d.to ? undefined : 'link'} tabIndex={editing || !d.to ? undefined : 0} aria-label={editing ? undefined : `Open ${d.label}`}
                onClick={open} onKeyDown={(e) => { if (!editing && (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); open(); } }}>
                <div className="whead">
                  <span className="eyebrow" style={{ margin: 0 }}>{d.label}{d.isNew && <span className="newtag">New</span>}</span>
                  {editing && (
                    <span className="wctl">
                      <button type="button" className="whandle" data-handle={s.id} aria-label={`Move ${d.label}. Arrow keys move, Shift and arrows resize, Delete hides.`} onKeyDown={onKey(s.id)}><GripVertical size={16} /></button>
                      <button type="button" className="wsize" aria-label={`Size of ${d.label}: ${SIZE_LABEL[s.size]}. Change size.`} onClick={() => resize(s.id)}>{SIZE_LABEL[s.size]}</button>
                      <button type="button" className="wclose" aria-label={`Hide ${d.label}`} onClick={() => hide(s.id, true)}><X size={16} /></button>
                    </span>
                  )}
                </div>
                <div className="wbody">{d.render(s.size)}</div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Restores the board's scroll position after returning from a tool page. */
export function useRestoreScroll(name: string, ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    try { const y = sessionStorage.getItem(`wb-scroll-${name}`); if (y) { requestAnimationFrame(() => window.scrollTo(0, +y)); sessionStorage.removeItem(`wb-scroll-${name}`); } } catch { /* storage unavailable */ }
  }, [name, ready]);
}

/** Small inline visuals for widgets. Colours come from tokens only. */
export function Spark({ values, h = 40 }: { values: number[]; h?: number }) {
  if (!values.length) return null;
  const max = Math.max(1, ...values), w = 240, step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`).join(' ');
  return <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true"><polyline points={pts} fill="none" stroke="var(--accent-line)" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>;
}
export function MiniBars({ values, marks, h = 48 }: { values: number[]; marks?: boolean[]; h?: number }) {
  const max = Math.max(1, ...values), bw = 100 / Math.max(1, values.length);
  return (
    <svg className="minibars" viewBox={`0 0 100 ${h}`} preserveAspectRatio="none" aria-hidden="true">
      {values.map((v, i) => <rect key={i} x={i * bw + bw * 0.15} width={bw * 0.7} y={h - (v / max) * h} height={(v / max) * h} fill={marks && !marks[i] ? 'var(--ink-30)' : 'var(--accent-line)'} />)}
    </svg>
  );
}
export function RankBars({ rows }: { rows: { label: ReactNode; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ol className="rankbars">
      {rows.map((r, i) => <li key={i}><span className="lbl">{r.label}</span><span className="bar"><span style={{ width: `${(r.value / max) * 100}%` }} /></span><span className="v">{r.value}</span></li>)}
    </ol>
  );
}
