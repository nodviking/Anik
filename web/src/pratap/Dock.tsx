// Pratap on every signed-in page: the round button at the bottom right, the side panel (resizable, can be pinned or
// opened as the full page), the Mark layer, "Add to Pratap" on hover and right-click, and "Ask Pratap" on selected text.
import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { Maximize2, Pin, PinOff, X, Plus } from 'lucide-react';
import { t, useLang } from '../i18n';
import { Chat } from './Chat';
import { PratapAvatar } from './Avatar';
import { caseOf } from './pageContext';
import { pratap, usePratap, type Shape } from './store';
import { pick, shapePath } from './geometry';

const onPratapPage = (p: string) => /^\/cases\/[^/]+\/(pratap|assistant)(\/|$)/.test(p);

export function PratapDock() {
  useLang();
  const st = usePratap();
  const loc = useLocation();
  const nav = useNavigate();
  const caseId = caseOf(loc.pathname);
  const drag = useRef<number | null>(null);
  useEffect(() => {
    document.documentElement.style.setProperty('--pr-w', `${st.width}px`);
    document.body.classList.toggle('pr-pinned', st.open && st.pinned && !onPratapPage(loc.pathname));
  }, [st.open, st.pinned, st.width, loc.pathname]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'p' || e.key === 'P') { e.preventDefault(); pratap.set({ open: !pratap.get().open }); }
      if (e.key === 'Escape' && pratap.get().markMode) pratap.set({ markMode: false });
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  if (onPratapPage(loc.pathname)) return <><MarkLayer /><AddToPratap /></>;
  const startResize = (e: RPE) => { drag.current = e.clientX; (e.target as HTMLElement).setPointerCapture(e.pointerId); };
  const onResize = (e: RPE) => { if (drag.current == null) return; const w = Math.max(340, Math.min(760, window.innerWidth - e.clientX)); pratap.set({ width: w }); };
  return (
    <>
      <MarkLayer />
      <AddToPratap />
      {!st.open && (
        <button type="button" className="pr-fab" onClick={() => pratap.set({ open: true })} aria-label={`${t('pr.open')} (P)`} title={`${t('pr.open')} (P)`}>
          <PratapAvatar size={52} />
          {st.items.length > 0 && <span className="pr-fab-n" aria-hidden="true">{st.items.length}</span>}
        </button>
      )}
      {st.open && (
        <aside className={`pr-panel ${st.pinned ? 'pinned' : ''}`} style={{ width: st.width }} aria-label={t('pr.name')}>
          <div className="pr-resize" role="separator" aria-orientation="vertical" aria-label={t('pr.resize')} tabIndex={0} aria-valuenow={st.width} aria-valuemin={340} aria-valuemax={760}
               onPointerDown={startResize} onPointerMove={onResize} onPointerUp={() => { drag.current = null; }}
               onKeyDown={(e) => { if (e.key === 'ArrowLeft') pratap.set({ width: Math.min(760, st.width + 20) }); if (e.key === 'ArrowRight') pratap.set({ width: Math.max(340, st.width - 20) }); }} />
          <div className="pr-panel-bar">
            <button type="button" className="iconbtn" aria-pressed={st.pinned} aria-label={st.pinned ? t('pr.unpin') : t('pr.pin')} title={st.pinned ? t('pr.unpin') : t('pr.pin')}
                    onClick={() => pratap.set({ pinned: !st.pinned })}>{st.pinned ? <PinOff size={16} /> : <Pin size={16} />}</button>
            {caseId && <button type="button" className="iconbtn" aria-label={t('pr.expand')} title={t('pr.expand')} onClick={() => { pratap.set({ open: false }); nav(`/cases/${caseId}/pratap`); }}><Maximize2 size={16} /></button>}
            <button type="button" className="iconbtn" aria-label={t('pr.close')} title={t('pr.close')} onClick={() => pratap.set({ open: false, markMode: false })}><X size={16} /></button>
          </div>
          <Chat />
        </aside>
      )}
    </>
  );
}

// ---------------------------------------------------------------- marks

export interface MarkedHit { ref: string; label: string; el: Element }

/** Every element with data-anik-ref (including SVG groups) inside the shape, with smart DOM-text fallback if none match. */
export function hitTestItems(shape: Pick<Shape, 'kind' | 'pts'>): MarkedHit[] {
  const sx = window.scrollX, sy = window.scrollY;
  const els = Array.from(document.querySelectorAll('[data-anik-ref]')).filter((el) => !el.closest('.pr-panel'));
  const boxes = els.map((el) => {
    const r = el.getBoundingClientRect();
    return {
      ref: el.getAttribute('data-anik-ref')!,
      label: el.getAttribute('data-anik-label') || el.getAttribute('data-anik-ref')!,
      x: r.left + sx, y: r.top + sy, w: r.width, h: r.height, el,
    };
  }).filter((b) => b.w > 0 && b.h > 0);
  const refs = pick(shape.kind, shape.pts, boxes);
  if (refs.length > 0) {
    return refs.map((r) => { const b = boxes.find((x) => x.ref === r)!; return { ref: b.ref, label: b.label, el: b.el }; });
  }
  // Fallback: extract compact visible text blocks from main workspace when circling unmarked elements
  const root = document.querySelector('main, .main, [role="main"]') || document.body;
  const cand = Array.from(root.querySelectorAll('tr, li, .an-card, .vital, .card, .panel > *, [data-data], h1, h2, h3'))
    .filter((el) => !el.closest('.pr-panel, .pr-marks, nav'));
  const fBoxes = cand.map((el, i) => {
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (txt.length < 3 || txt.length > 260) return null;
    // Skip container elements that contain nested smaller matching blocks
    if (cand.some((other) => other !== el && el.contains(other) && (other.textContent || '').trim().length >= 3)) return null;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { ref: `text:${txt.slice(0, 260)}#${i}`, txt, label: txt.slice(0, 72), x: r.left + sx, y: r.top + sy, w: r.width, h: r.height, el };
  }).filter((b): b is NonNullable<typeof b> => b !== null);
  const fRefs = pick(shape.kind, shape.pts, fBoxes);
  const seenTxt = new Set<string>();
  const out: MarkedHit[] = [];
  for (const r of fRefs) {
    const b = fBoxes.find((x) => x.ref === r);
    if (!b || seenTxt.has(b.txt)) continue;
    seenTxt.add(b.txt);
    out.push({ ref: `text:${b.txt.slice(0, 260)}`, label: b.label, el: b.el });
    if (out.length >= 12) break;
  }
  return out;
}

/** Compatibility helper returning matched elements. */
export function hitTest(shape: Pick<Shape, 'kind' | 'pts'>): Element[] {
  return hitTestItems(shape).map((h) => h.el);
}

function MarkLayer() {
  const st = usePratap();
  const loc = useLocation();
  const [cur, setCur] = useState<[number, number][]>([]);
  const [note, setNote] = useState('');
  useEffect(() => { pratap.set({ shapes: [], markMode: false }); }, [loc.pathname]);
  const H = Math.max(document.documentElement.scrollHeight, window.innerHeight);
  const W = document.documentElement.scrollWidth;
  const at = (e: RPE): [number, number] => [e.clientX + window.scrollX, e.clientY + window.scrollY];
  const finish = () => {
    if (!st.markMode || cur.length < 2) { setCur([]); return; }
    const n = (st.shapes.reduce((m, s) => Math.max(m, s.n), 0) || 0) + 1;
    const shape: Shape = { n, kind: st.markMode, pts: cur, path: shapePath(st.markMode, cur) };
    const hits = hitTestItems(shape);
    pratap.set({ shapes: [...st.shapes, shape] });
    hits.forEach((h) => pratap.addItem({ ref: h.ref, label: h.label, mark: n }));
    const rows = hits.filter((h) => h.ref.startsWith('row:')).length;
    setNote(hits.length ? (rows ? t('pr.markedRows', { n: rows, m: n }) : t('pr.markedItems', { n: hits.length, m: n })) : t('pr.markedNone'));
    setCur([]);
  };
  if (!st.markMode && !st.shapes.length) return null;
  return createPortal(
    <>
      <svg className={`pr-marks ${st.markMode ? 'drawing' : ''}`} width={W} height={H} style={{ height: H }} aria-hidden={!st.markMode}
           onPointerDown={(e) => { if (!st.markMode) return; (e.target as Element).setPointerCapture(e.pointerId); setCur([at(e)]); }}
           onPointerMove={(e) => { if (st.markMode && cur.length) setCur((c) => [...c, at(e)]); }} onPointerUp={finish}>
        {st.shapes.map((s) => (
          <g key={s.n}><path d={s.path} className="pr-shape" /><text x={s.pts[0][0] - 8} y={s.pts[0][1] - 8} className="pr-shape-n">{s.n}</text></g>
        ))}
        {cur.length > 1 && st.markMode && <path d={shapePath(st.markMode, cur)} className="pr-shape cur" />}
      </svg>
      {st.markMode && <div className="pr-mark-hint" role="status">{note || t('pr.markHint')} <button type="button" className="btn small" onClick={() => pratap.set({ markMode: false })}>{t('pr.done')}</button></div>}
    </>,
    document.body,
  );
}

// ---------------------------------------------------------------- add to Pratap

function AddToPratap() {
  useLang();
  const [hover, setHover] = useState<{ el: Element; x: number; y: number } | null>(null);
  const [menu, setMenu] = useState<{ el: Element; x: number; y: number } | null>(null);
  const [sel, setSel] = useState<{ text: string; x: number; y: number; where: string } | null>(null);
  const hideT = useRef<number>(0);
  useEffect(() => {
    const over = (e: MouseEvent) => {
      const el = (e.target as Element).closest?.('[data-anik-ref]');
      if (!el || el.closest('.pr-panel')) return;
      window.clearTimeout(hideT.current);
      const r = el.getBoundingClientRect();
      setHover({ el, x: Math.min(window.innerWidth - 140, r.right - 8), y: Math.max(4, r.top + 2) });
    };
    const out = (e: MouseEvent) => {
      if ((e.relatedTarget as Element | null)?.closest?.('.pr-addbtn')) return;
      hideT.current = window.setTimeout(() => setHover(null), 250);
    };
    const ctx = (e: MouseEvent) => {
      const el = (e.target as Element).closest?.('[data-anik-ref]');
      if (!el || el.closest('.pr-panel')) return;
      e.preventDefault();
      setMenu({ el, x: e.clientX, y: e.clientY });
    };
    const up = (e: MouseEvent) => {
      if ((e.target as Element).closest?.('.pr-panel, .pr-selbtn, input, textarea')) return;
      const s = window.getSelection();
      const text = s ? s.toString().trim() : '';
      if (text.length >= 2 && text.length <= 300 && s && s.rangeCount) {
        const r = s.getRangeAt(0).getBoundingClientRect();
        const where = (s.anchorNode?.parentElement?.closest('section, table, h1, h2, .card') as HTMLElement | null)?.getAttribute('aria-label') || document.title;
        setSel({ text, x: Math.min(window.innerWidth - 150, r.right), y: Math.max(4, r.top - 34), where });
      } else setSel(null);
    };
    const close = () => setMenu(null);
    document.addEventListener('mouseover', over);
    document.addEventListener('mouseout', out);
    document.addEventListener('contextmenu', ctx);
    document.addEventListener('mouseup', up);
    document.addEventListener('click', close);
    return () => { document.removeEventListener('mouseover', over); document.removeEventListener('mouseout', out); document.removeEventListener('contextmenu', ctx); document.removeEventListener('mouseup', up); document.removeEventListener('click', close); };
  }, []);
  const add = (el: Element) => {
    const ref = el.getAttribute('data-anik-ref');
    if (!ref) return;
    pratap.addItem({ ref, label: el.getAttribute('data-anik-label') || ref });
    setHover(null); setMenu(null);
  };
  return (
    <>
      {hover && !menu && (
        <button type="button" className="pr-addbtn" style={{ left: hover.x - 112, top: hover.y }} onMouseLeave={() => setHover(null)} onClick={() => add(hover.el)}>
          <Plus size={12} aria-hidden="true" />{t('pr.add')}
        </button>
      )}
      {menu && (
        <div className="menu pr-menu" role="menu" style={{ left: menu.x, top: menu.y, position: 'fixed' }}>
          <button type="button" role="menuitem" onClick={() => add(menu.el)}>{t('pr.add')}</button>
          <button type="button" role="menuitem" onClick={() => { add(menu.el); pratap.ask(t('pr.s.whatIsThis')); }}>{t('pr.askAbout')}</button>
        </div>
      )}
      {sel && (
        <button type="button" className="pr-selbtn" style={{ left: sel.x - 120, top: sel.y }}
                onClick={() => { pratap.addItem({ ref: `text:${sel.text}`, label: `"${sel.text.slice(0, 40)}"${sel.where ? `, ${sel.where.slice(0, 30)}` : ''}` }); setSel(null); window.getSelection()?.removeAllRanges(); }}>
          {t('pr.askSel')}
        </button>
      )}
    </>
  );
}
