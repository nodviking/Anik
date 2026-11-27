// H2 Board editor: grid canvas, labelled tools, inspector, typed instructions previewed before applying.
// Live collaboration: the board state lives in a Yjs document synchronised between open windows.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import * as Y from 'yjs';
import { MousePointer2, Spline, StickyNote, Database, LayoutDashboard, Undo2, Redo2, Maximize, Send, ZoomIn, ZoomOut, Focus } from 'lucide-react';
import { boards, officerName } from '../lib/api';
import { Banner, Button, Dialog, Field, Load, MoreMenu, PageHead, Saved, Status, useApi, useSaved, useToast, Confirm } from '../components/ui';
import { svgToPng } from '../lib/download';
import { initials } from '../shell/util';
import { Cites } from '../components/evidence';
import { BoardScene, Minimap, bounds } from '../components/BoardCanvas';
import { parseInstruction, applyEdits, tidyBySubject, tidyByTime, tidyByPlace, focusSet, callsBetween, type Edit } from '../server/boards';
import { BoardTray, DRAG_TYPE, sizeOf, type TrayCard } from '../components/BoardTray';
import { evidenceImage, imageFiles } from '../lib/evidenceImage';
import * as AN from '../server/analytics';
import { db } from '../server/store';
import { fmtDateTime, fmtMsisdn, fmtTime } from '../lib/format';
import type { Board, BoardCard, BoardState } from '../server/types';

export default function BoardEditor() {
  const { caseId = '', boardId = '' } = useParams();
  const q = useApi([caseId, 'board', boardId], () => boards.get(caseId, boardId));
  return <Load q={q}>{(d) => <Editor key={boardId} caseId={caseId} b={d.b} canEdit={d.canEdit} canComment={d.canComment} me={d.me.name} />}</Load>;
}

const GRID = 24;
/** Absolute zoom limits: 10 to 400 percent. Fit may land anywhere inside them. */
const MINZ = 0.1, MAXZ = 4;
const snap = (v: number) => Math.round(v / GRID) * GRID;

function Editor({ caseId, b, canEdit, canComment, me }: { caseId: string; b: Board; canEdit: boolean; canComment: boolean; me: string }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [st, setSt] = useState<BoardState>(b.state);
  const [mode, setMode] = useState<'select' | 'connect'>('select');
  const [sel, setSel] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [past, setPast] = useState<BoardState[]>([]);
  const [future, setFuture] = useState<BoardState[]>([]);
  const [zoom, setZoomRaw] = useState(1);
  const setZoom = (v: number | ((z: number) => number)) => setZoomRaw((z) => Math.min(MAXZ, Math.max(MINZ, typeof v === 'function' ? v(z) : v)));
  const [hypo, setHypo] = useState(false);
  const [vw, setVw] = useState({ w: 1100, h: 600 });
  const [pan, setPan] = useState<[number, number]>(() => { const bb = bounds(b.state); return [bb.x, bb.y]; });
  const [instr, setInstr] = useState('');
  const [preview, setPreview] = useState<Edit[] | null>(null);
  const [instrErr, setInstrErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [share, setShare] = useState(false);
  const [others, setOthers] = useState<Record<string, number>>({});
  const [focus, setFocus] = useState<string | null>(null);
  const [linkAsk, setLinkAsk] = useState<{ from: string; to: string } | null>(null);
  const [tidyOpen, setTidyOpen] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [saved, flash] = useSaved();
  const toast = useToast();
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ id?: string; sx: number; sy: number; ox: number; oy: number; pan?: boolean; moved?: boolean } | null>(null);
  const space = useRef(false);
  const ydoc = useMemo(() => new Y.Doc(), []);
  const remote = useRef(false);

  // Yjs: local changes become updates broadcast to other windows; remote updates merge into this one.
  useEffect(() => {
    const chan = new BroadcastChannel(`trinetra-board-${caseId}-${b.id}`);
    const ymap = ydoc.getMap<string>('board');
    if (!ymap.get('state')) ymap.set('state', JSON.stringify(b.state));
    const onUpdate = (u: Uint8Array, origin: unknown) => { if (origin !== 'remote') chan.postMessage({ t: 'u', u }); };
    ydoc.on('update', onUpdate);
    ymap.observe(() => { const s = ymap.get('state'); if (s && remote.current) { setSt(JSON.parse(s)); remote.current = false; } });
    chan.onmessage = (e) => {
      if (e.data.t === 'u') { remote.current = true; Y.applyUpdate(ydoc, e.data.u, 'remote'); }
      if (e.data.t === 'p') setOthers((o) => ({ ...o, [e.data.name]: Date.now() }));
      if (e.data.t === 'hello') chan.postMessage({ t: 'u', u: Y.encodeStateAsUpdate(ydoc) });
    };
    chan.postMessage({ t: 'hello' });
    const id = setInterval(() => chan.postMessage({ t: 'p', name: me }), 3000);
    return () => { clearInterval(id); ydoc.off('update', onUpdate); chan.close(); };
  }, [ydoc, caseId, b.id, b.state, me]);

  const saveTimer = useRef(0);
  const commit = useCallback((next: BoardState, reason: string, record = true) => {
    if (!canEdit) return;
    if (record) { setPast((p) => [...p.slice(-99), st]); setFuture([]); }
    setSt(next);
    ydoc.getMap<string>('board').set('state', JSON.stringify(next));
    clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(async () => { await boards.save(caseId, b.id, next, reason); flash(); qc.invalidateQueries({ queryKey: [caseId, 'boards'] }); }, 600);
  }, [canEdit, st, ydoc, caseId, b.id, flash, qc]);

  const undo = () => { if (!past.length) return; const prev = past[past.length - 1]; setPast(past.slice(0, -1)); setFuture([st, ...future]); commit(prev, 'Undo', false); };
  /** Applies a change and offers Undo in the toast (removals, tidy, placing). */
  const undoable = (next: BoardState, reason: string, msg: string) => { const before = st; commit(next, reason); toast(msg, () => { setPast((p) => p.slice(0, -1)); commit(before, `Undo: ${reason}`, false); }); };
  const redo = () => { if (!future.length) return; const n = future[0]; setFuture(future.slice(1)); setPast([...past, st]); commit(n, 'Redo', false); };
  // Fit shows the whole board, within the absolute limits.
  const fit = () => {
    const bb = bounds(st); const el = svgRef.current!.getBoundingClientRect(); setVw({ w: el.width, h: el.height });
    const z = Math.min(MAXZ, Math.max(MINZ, Math.min(el.width / bb.w, el.height / bb.h, 1)));
    setZoom(z); setPan([bb.x + bb.w / 2 - el.width / z / 2, bb.y + bb.h / 2 - el.height / z / 2]);
  };
  // Wheel and trackpad: Ctrl or Cmd plus wheel, and macOS pinch (a wheel event with ctrlKey), zoom around the pointer;
  // a plain wheel or two finger scroll pans. Registered as non passive so the page itself never scrolls.
  const zoomRef = useRef(zoom); zoomRef.current = zoom;
  const panRef = useRef(pan); panRef.current = pan;
  const zoomAt = (nz: number, cx?: number, cy?: number) => {
    const el = svgRef.current; if (!el) return;
    const r = el.getBoundingClientRect(); const z0 = zoomRef.current; const z1 = Math.min(MAXZ, Math.max(MINZ, nz));
    const px = cx ?? r.left + r.width / 2, py = cy ?? r.top + r.height / 2;
    const wx = panRef.current[0] + (px - r.left) / z0, wy = panRef.current[1] + (py - r.top) / z0;
    setZoom(z1); setPan([wx - (px - r.left) / z1, wy - (py - r.top) / z1]);
  };
  const canvasRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = canvasRef.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) { zoomAt(zoomRef.current * Math.exp(-e.deltaY * (e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) < 50 ? 0.01 : 0.002)), e.clientX, e.clientY); return; }
      setPan(([x, y]) => [x + e.deltaX / zoomRef.current, y + e.deltaY / zoomRef.current]);
    };
    const stop = (e: Event) => e.preventDefault();
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', stop as EventListener, { passive: false });
    el.addEventListener('gesturechange', stop as EventListener, { passive: false });
    return () => { el.removeEventListener('wheel', onWheel); el.removeEventListener('gesturestart', stop as EventListener); el.removeEventListener('gesturechange', stop as EventListener); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const place = (c: TrayCard, at?: [number, number]) => {
    const bb = bounds(st); const [w, h] = sizeOf(c.kind);
    const [x, y] = at ? [at[0] - w / 2, at[1] - h / 2] : [pan[0] + vw.w / zoom / 2 - w / 2, pan[1] + vw.h / zoom / 2 - h / 2];
    void bb;
    undoable({ ...st, cards: [...st.cards, { ...c, id: `t-${Date.now()}`, x: snap(x), y: snap(y), w, h }] }, `Placed ${c.title}`, `${c.title} placed on the board.`);
  };
  const LINK_TYPES: [string, 'call' | 'coloc' | 'device' | undefined, boolean][] = [['Call', 'call', false], ['Co-location', 'coloc', false], ['Device', 'device', false], ['Money', 'call', true], ['Note', undefined, true]];
  const addLink = (type: string) => {
    if (!linkAsk) return;
    const a = st.cards.find((c) => c.id === linkAsk.from)!, bb2 = st.cards.find((c) => c.id === linkAsk.to)!;
    const t = LINK_TYPES.find((x) => x[0] === type)!;
    const calls = type === 'Call' ? callsBetween(caseId, a, bb2) : { n: 0, cites: [] };
    const label = type === 'Call' ? (calls.n ? `${calls.n} calls` : 'Call') : type === 'Money' ? 'Money, officer note' : type === 'Note' ? 'Note' : type;
    commit({ ...st, lines: [...st.lines, { id: `l-${Date.now()}`, from: linkAsk.from, to: linkAsk.to, label, citations: calls.cites.slice(0, 300), style: t[1], dashed: t[2] }] }, `Connected cards: ${type}`);
    setLinkAsk(null);
  };
  useEffect(() => { const ro = new ResizeObserver(() => { const el = svgRef.current?.getBoundingClientRect(); if (el) setVw({ w: el.width, h: el.height }); }); if (svgRef.current) ro.observe(svgRef.current); return () => ro.disconnect(); }, []);
  useEffect(() => { const id = setTimeout(() => { if (svgRef.current) fit(); }, 50); return () => clearTimeout(id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const addNote = () => { const bb = bounds(st); commit({ ...st, cards: [...st.cards, { id: `note-${Date.now()}`, kind: 'note', x: snap(bb.x + 48), y: snap(bb.y + bb.h), w: 240, h: 96, title: 'Officer note', lines: ['Double-click to edit'], citations: [], officerNote: true }] }, 'Added note'); };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === ' ') { space.current = true; }
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); undo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === 'y') { e.preventDefault(); redo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); fit(); return; }
      if (!e.ctrlKey && !e.metaKey && (e.key === '+' || e.key === '=')) { e.preventDefault(); zoomAt(zoomRef.current * 1.25); return; }
      if (!e.ctrlKey && !e.metaKey && (e.key === '-' || e.key === '_')) { e.preventDefault(); zoomAt(zoomRef.current / 1.25); return; }
      if (!e.ctrlKey && !e.metaKey && e.key === '0') { e.preventDefault(); zoomAt(1); return; }
      if (!canEdit) return;
      if (e.key === 'Escape') { setFocus(null); setLinkAsk(null); setTidyOpen(false); }
      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey) { setFocus((f) => (f ? null : sel)); return; }
      if (e.key === 'v') setMode('select');
      if (e.key === 'c') setMode('connect');
      if (e.key === 'n') addNote();
      if (sel && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const dx = e.key === 'ArrowLeft' ? -GRID : e.key === 'ArrowRight' ? GRID : 0, dy = e.key === 'ArrowUp' ? -GRID : e.key === 'ArrowDown' ? GRID : 0;
        commit({ ...st, cards: st.cards.map((c) => (c.id === sel ? { ...c, x: c.x + dx, y: c.y + dy } : c)) }, 'Moved card with keyboard');
      }
    };
    const up = (e: KeyboardEvent) => { if (e.key === ' ') space.current = false; };
    window.addEventListener('keydown', h); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', h); window.removeEventListener('keyup', up); };
  });

  const toWorld = (cx: number, cy: number) => { const r = svgRef.current!.getBoundingClientRect(); return [pan[0] + (cx - r.left) / zoom, pan[1] + (cy - r.top) / zoom]; };
  const onCardDown = (id: string, e: React.PointerEvent) => {
    if (!canEdit || mode !== 'select' || space.current) return;
    e.stopPropagation();
    const c = st.cards.find((x) => x.id === id)!;
    dragRef.current = { id, sx: e.clientX, sy: e.clientY, ox: c.x, oy: c.y };
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current; if (!d) return;
    const dx = (e.clientX - d.sx) / zoom, dy = (e.clientY - d.sy) / zoom;
    if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    if (d.pan) setPan([d.ox - dx, d.oy - dy]);
    else if (d.id) setSt((s) => ({ ...s, cards: s.cards.map((c) => (c.id === d.id ? { ...c, x: d.ox + dx, y: d.oy + dy } : c)) }));
  };
  const onUp = () => {
    const d = dragRef.current; dragRef.current = null;
    if (d?.id && d.moved) { const moved = { ...st, cards: st.cards.map((c) => (c.id === d.id ? { ...c, x: snap(c.x), y: snap(c.y) } : c)) }; setPast((p) => [...p.slice(-99), { ...st, cards: st.cards.map((c) => (c.id === d.id ? { ...c, x: d.ox, y: d.oy } : c)) }]); commit(moved, 'Moved card', false); }
  };
  const clickCard = (id: string) => {
    if (dragRef.current?.moved) return;
    if (mode === 'connect' && canEdit) {
      if (!pending) { setPending(id); return; }
      if (pending !== id) setLinkAsk({ from: pending, to: id });
      setPending(null); return;
    }
    setSel(id);
  };
  const cur = st.cards.find((c) => c.id === sel);
  const curLine = st.lines.find((l) => l.id === sel);
  const live = Object.entries(others).filter(([n, t]) => Date.now() - t < 8000 && n !== me).map(([n]) => n);
  const runInstr = () => { const r = parseInstruction(st, instr); if ('error' in r) { setInstrErr(r.error); setPreview(null); } else { setInstrErr(null); setPreview(r); } };
  const updateCard = (patch: Partial<BoardCard>, reason: string) => commit({ ...st, cards: st.cards.map((c) => (c.id === sel ? { ...c, ...patch } : c)) }, reason);

  const ghost = preview ? applyEdits(st, preview) : null;
  const tool = (on: boolean, label: string, icon: React.ReactNode, onClick: () => void, disabled?: boolean, key?: string) => <Button small className={on ? 'on' : ''} icon={icon} onClick={onClick} disabled={disabled} aria-pressed={on} aria-label={label} title={key ? `${label} (${key})` : label}><span className="lbl">{label}</span></Button>;
  return (
    <>
      <PageHead compact back={{ to: `/cases/${caseId}/boards`, label: 'Boards' }} eyebrow={<><span className="mono">{b.id}</span>&nbsp;· {st.cards.length} cards, {st.lines.length} strings</>} title={b.title} sub={<><Status s={b.status === 'Frozen' ? `Frozen in report ${b.frozenBy}` : b.status} quiet /> <Saved show={saved} /></>} actions={<>
        {canEdit && b.status !== 'Shared for review' && <Button kind="primary" icon={<Send size={16} />} onClick={() => setShare(true)}>Share for review</Button>}
        {b.status === 'Frozen' && <Button kind="primary" onClick={async () => { const n = await boards.duplicate(caseId, b.id); nav(`/cases/${caseId}/boards/${n.id}`); }}>Duplicate to keep working</Button>}
        <MoreMenu label="More board actions" items={[
          { label: 'Versions', onClick: () => nav(`/cases/${caseId}/boards/${b.id}/versions`) },
          { label: 'Print or PDF, A3', onClick: () => nav(`/cases/${caseId}/boards/${b.id}/print?size=A3`) },
          { label: 'Print or PDF, A4', onClick: () => nav(`/cases/${caseId}/boards/${b.id}/print?size=A4`) },
          { label: 'Export PNG', onClick: () => { if (svgRef.current) { boards.exported(caseId, b.id, 'PNG'); svgToPng(svgRef.current, `${caseId}_${b.id}.png`); } } },
        ]} />
      </>} />
      {b.status === 'Frozen' && <Banner>This board is attached to report {b.frozenBy} and is read-only.</Banner>}
      <div className={(cur || curLine) ? 'with-panel' : ''}>
        <div className="boardlayout">
        <BoardTray caseId={caseId} st={st} canEdit={canEdit} onPlace={(c) => place(c)} />
        <div className="boardwrap">
          <div ref={canvasRef} data-level="1" className="boardcanvas cork" style={{ height: 'calc(100vh - 300px)', minHeight: 520 }}
            onDragOver={(e) => { if (canEdit && e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }}
            onDrop={(e) => { const raw = e.dataTransfer.getData(DRAG_TYPE); if (!raw || !canEdit) return; e.preventDefault(); place(JSON.parse(raw) as TrayCard, toWorld(e.clientX, e.clientY) as [number, number]); }}>
            {focus && <div className="focus-label">Focus: {st.cards.find((c) => c.id === focus)?.title} and what is strung to it. Press F or Escape to leave.</div>}
            {hypo && <div className="hypo-label">Working hypothesis, not a finding</div>}
            <div className="float-top">
              {live.length > 0 && <span className="avstack" title={`Also editing: ${live.join(', ')}`}>{live.map((n) => <span key={n} className="avatar sm ink">{initials(n)}</span>)}</span>}
              <span className="filterbar" style={{ margin: 0 }}><span className="seg" role="group" aria-label="View"><button className={!hypo ? 'on' : ''} onClick={() => setHypo(false)}>Working view</button><button className={hypo ? 'on' : ''} onClick={() => setHypo(true)}>Hypothesis view</button></span></span>
            </div>
            <svg ref={svgRef} width="100%" height="100%" viewBox={`${pan[0]} ${pan[1]} ${vw.w / zoom} ${vw.h / zoom}`}
              onPointerDown={(e) => { if (e.target === svgRef.current || space.current || e.button === 1) { if (e.button === 1) e.preventDefault(); dragRef.current = { sx: e.clientX, sy: e.clientY, ox: pan[0], oy: pan[1], pan: true }; } }}
              onPointerMove={onMove} onPointerUp={onUp} onClick={(e) => { if (e.target === svgRef.current) { setSel(null); setPending(null); } }}
              aria-label="Board canvas" role="application">
              <BoardScene focus={focus ? focusSet(st, focus) : null} st={st} sel={sel} pending={pending} onCard={clickCard} onLine={(id) => setSel(id)} onCardDown={onCardDown} draw={b.drafted && past.length === 0} ghost={ghost} hypo={hypo} />
            </svg>
            <div className="float-bottom">
              {tidyOpen && <span className="tidymenu" role="menu">
                    {([['By subject, in rows', tidyBySubject], ['By time, left to right', tidyByTime], ['By place, in clusters', tidyByPlace]] as const).map(([l, f]) => <button key={l} role="menuitem" onClick={() => { undoable(f(st), `Tidy: ${l}`, `Board tidied ${l.split(',')[0].toLowerCase()}.`); setTidyOpen(false); setTimeout(fit, 30); }}>{l}</button>)}
                  </span>}
              <div className="board-toolbar" role="toolbar" aria-label="Board tools">
                {tool(mode === 'select', 'Select', <MousePointer2 size={16} />, () => setMode('select'), false, 'V')}
                {tool(mode === 'connect', 'Connect', <Spline size={16} />, () => setMode('connect'), !canEdit, 'C')}
                {tool(false, 'Card', <Database size={16} />, () => setAdding(true), !canEdit)}
                {tool(false, 'Note', <StickyNote size={16} />, addNote, !canEdit, 'N')}
                <span>
                  {tool(tidyOpen, 'Tidy', <LayoutDashboard size={16} />, () => setTidyOpen((o) => !o), !canEdit)}
                </span>
                {tool(!!focus, 'Focus', <Focus size={16} />, () => setFocus((f) => (f ? null : sel)), !sel && !focus, 'F')}
                <span className="sep" />
                {tool(false, 'Undo', <Undo2 size={16} />, undo, !past.length, 'Ctrl Z')}
                {tool(false, 'Redo', <Redo2 size={16} />, redo, !future.length, 'Ctrl Y')}
                <span className="sep" />
                <Button small icon={<ZoomOut size={16} />} onClick={() => zoomAt(zoom / 1.25)} aria-label="Zoom out" disabled={zoom <= MINZ + 0.001}>{''}</Button>
                <span className="mono small" style={{ minWidth: 44, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
                <Button small icon={<ZoomIn size={16} />} onClick={() => zoomAt(zoom * 1.25)} aria-label="Zoom in" disabled={zoom >= MAXZ - 0.001}>{''}</Button>
                <Button small icon={<Maximize size={16} />} onClick={fit} title="Fit (Ctrl 0)" aria-label="Fit"><span className="lbl">Fit</span></Button>
              </div>
            </div>
            <Minimap st={st} view={{ x: pan[0], y: pan[1], w: vw.w / zoom, h: vw.h / zoom }} onGo={(x, y) => setPan([x, y])} />
          </div>
        </div>
        </div>
        {mode === 'connect' && <p className="small" style={{ marginTop: 6 }}>Connect: click the first card, then the second. {pending && <strong>First card chosen.</strong>}</p>}
        {canEdit && <section className="panel" style={{ marginTop: 12 }}>
          <form className="row" onSubmit={(e) => { e.preventDefault(); runInstr(); }}>
            <label htmlFor="instr" className="label">Instruction</label>
            <input id="instr" className="input grow" value={instr} onChange={(e) => setInstr(e.target.value)} placeholder='connect A and C as handler; mark +91 98293 01930 as checked; group the place cards' />
            <Button type="submit" onClick={runInstr}>Preview</Button>
          </form>
          {instrErr && <p className="small" style={{ marginTop: 8 }}><strong>{instrErr}</strong></p>}
          {preview && <div style={{ marginTop: 8 }}><div className="label">Preview on the board: green dashed cards and strings will be added</div><ol>{preview.map((p, i) => <li key={i}>{p.text}</li>)}</ol><div className="row"><Button kind="primary" onClick={() => { commit(applyEdits(st, preview), `Instruction: ${instr}`); boards.instructionApplied(caseId, b.id, instr, preview.length); setPreview(null); setInstr(''); }}>Apply as one step</Button><Button onClick={() => setPreview(null)}>Cancel</Button></div></div>}
        </section>}
      </div>
      {cur && <Inspector caseId={caseId} onOpenImage={setLightbox} card={cur} canEdit={canEdit} canComment={canComment} onClose={() => setSel(null)} onPatch={updateCard} onRemove={() => { undoable({ cards: st.cards.filter((c) => c.id !== cur.id), lines: st.lines.filter((l) => l.from !== cur.id && l.to !== cur.id) }, `Removed card ${cur.title}`, `${cur.title} removed from the board.`); setSel(null); }}
        onComment={async (t) => { await boards.comment(caseId, b.id, cur.id, t); const fresh = (await boards.get(caseId, b.id)).b.state.cards.find((c) => c.id === cur.id); if (fresh) setSt((s) => ({ ...s, cards: s.cards.map((c) => (c.id === cur.id ? { ...c, comments: fresh.comments } : c)) })); }} />}
      {curLine && <aside className="sidepanel"><div className="sp-head"><h2>Line</h2><Button small kind="text" onClick={() => setSel(null)}>Close</Button></div><div className="sp-body stack-sm">
        <p>{st.cards.find((c) => c.id === curLine.from)?.title} to {st.cards.find((c) => c.id === curLine.to)?.title}</p>
        <Field label="Label" id="ll"><input id="ll" className="input" disabled={!canEdit} defaultValue={curLine.label || ''} onBlur={(e) => commit({ ...st, lines: st.lines.map((l) => (l.id === curLine.id ? { ...l, label: e.target.value || undefined } : l)) }, 'Edited line label')} /></Field>
        <Cites cites={curLine.citations} />
        {canEdit && <Button onClick={() => { undoable({ ...st, lines: st.lines.filter((l) => l.id !== curLine.id) }, 'Removed line', 'String removed from the board.'); setSel(null); }}>Remove line from board</Button>}
      </div></aside>}
      {adding && <AddDataCard caseId={caseId} onClose={() => setAdding(false)} onAdd={(c) => { const bb = bounds(st); commit({ ...st, cards: [...st.cards, { ...c, id: `d-${Date.now()}`, x: snap(bb.x + bb.w - 48), y: snap(bb.y + 48), w: 220, h: 96 }] }, `Added data card ${c.title}`); setAdding(false); }} />}
      {linkAsk && <Dialog title="What kind of link?" onClose={() => setLinkAsk(null)} actions={<Button onClick={() => setLinkAsk(null)}>Cancel</Button>}>
        <p className="small">{st.cards.find((c) => c.id === linkAsk.from)?.title} to {st.cards.find((c) => c.id === linkAsk.to)?.title}. Call fills the count from the records.</p>
        <div className="row">{LINK_TYPES.map(([t]) => <Button key={t} onClick={() => addLink(t)}>{t === 'Call' ? (() => { const a = st.cards.find((c) => c.id === linkAsk.from)!, bc = st.cards.find((c) => c.id === linkAsk.to)!; const n = callsBetween(caseId, a, bc).n; return n ? `Call, ${n} in the records` : 'Call'; })() : t}</Button>)}</div>
      </Dialog>}
      {lightbox && <Lightbox fileId={lightbox} onClose={() => setLightbox(null)} />}
      {share && <Confirm title={`Share board ${b.id} for review?`} body={<p>A copy is frozen as a version and ACP Sunita Meena is notified. You can keep editing the working board.</p>} action="Share for review" onClose={() => setShare(false)} onConfirm={async () => { await boards.share(caseId, b.id); qc.invalidateQueries({ queryKey: [caseId] }); }} />}
    </>
  );
}

function Inspector({ caseId, onOpenImage, card, canEdit, canComment, onClose, onPatch, onRemove, onComment }: { caseId: string; onOpenImage: (id: string) => void; card: BoardCard; canEdit: boolean; canComment: boolean; onClose: () => void; onPatch: (p: Partial<BoardCard>, r: string) => void; onRemove: () => void; onComment: (t: string) => Promise<void> }) {
  const [title, setTitle] = useState(card.title), [lines, setLines] = useState(card.lines.join('\n')), [c, setC] = useState('');
  useEffect(() => { setTitle(card.title); setLines(card.lines.join('\n')); }, [card.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <aside className="sidepanel" aria-label="Inspector">
      <div className="sp-head"><h2>{card.title}</h2><Button small kind="text" onClick={onClose}>Close</Button></div>
      <div className="sp-body stack-sm">
        <div className="label">{card.kind === 'note' ? 'Officer note' : card.kind === 'person' ? 'Records check, context only' : 'Data card'}</div>
        {canEdit && <div><label className="switch"><input type="checkbox" checked={!!card.hypo} onChange={(e) => onPatch({ hypo: e.target.checked }, e.target.checked ? 'Added to line of inquiry' : 'Removed from line of inquiry')} />Part of a line of inquiry</label></div>}
        {card.image && evidenceImage(card.image) && <button type="button" className="insp-img" onClick={() => onOpenImage(card.image!)} aria-label="Open the image full size"><img src={evidenceImage(card.image)} alt={`Evidence ${card.image}`} /></button>}
        {card.lines.map((l, i) => <p key={i} style={{ margin: 0 }}>{l}</p>)}
        {canEdit && card.kind === 'subject' && imageFiles(caseId).length > 0 && <Field label="Photo from evidence" id="ph" help="Shown in place of the letter. Only images received as evidence can be used."><select id="ph" className="input" value={card.image || ''} onChange={(e) => onPatch({ image: e.target.value || undefined }, e.target.value ? 'Attached photo from evidence' : 'Removed photo')}><option value="">No photo, show the letter</option>{imageFiles(caseId).map((f) => <option key={f.id} value={f.id}>{f.id} {f.name}</option>)}</select></Field>}
        <div><div className="label">Sources</div>{card.citations.length ? <Cites cites={card.citations} max={4} title={card.title} /> : <span className="small muted">{card.officerNote ? 'Officer note, no data source.' : 'No source rows.'}</span>}</div>
        {canEdit && <>
          <Field label="Status marker" id="mk"><select id="mk" className="input" value={card.marker || ''} onChange={(e) => onPatch({ marker: (e.target.value || undefined) as BoardCard['marker'] }, 'Marked card')}><option value="">None</option><option>To check</option><option>Checked</option><option>Ruled out</option><option>Needs requisition</option></select></Field>
          <Field label="Title" id="ct"><input id="ct" className="input" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title !== card.title && onPatch({ title }, 'Edited card title')} /></Field>
          <Field label="Text lines" id="cl" help="Edit the label only; data facts keep their sources."><textarea id="cl" className="input" value={lines} onChange={(e) => setLines(e.target.value)} onBlur={() => onPatch({ lines: lines.split('\n').filter(Boolean) }, 'Edited card text')} /></Field>
          <Button onClick={onRemove}>Remove card from this board</Button>
          <p className="small muted">Removing a data card does not delete data; it only removes the card from this board.</p>
        </>}
        <div><div className="label">Comments</div>{(card.comments || []).map((x, i) => <p key={i} className="small">{officerName(x.by)}, {fmtDateTime(x.at)}: {x.text}</p>)}
          {canComment && <div className="row"><input className="input grow" aria-label="Comment" value={c} onChange={(e) => setC(e.target.value)} /><Button small onClick={async () => { if (c.trim()) { await onComment(c); setC(''); } }}>Comment</Button></div>}</div>
      </div>
    </aside>
  );
}

function AddDataCard({ caseId, onClose, onAdd }: { caseId: string; onClose: () => void; onAdd: (c: Omit<BoardCard, 'id' | 'x' | 'y' | 'w' | 'h'>) => void }) {
  const [q, setQ] = useState('');
  const items = useMemo(() => {
    const cites = (rs: { file_id: string; row_no: number; record_id: string }[]) => rs.map((r) => ({ fileId: r.file_id, row: r.row_no, recordId: r.record_id }));
    const out: { label: string; card: Omit<BoardCard, 'id' | 'x' | 'y' | 'w' | 'h'> }[] = [];
    for (const s of AN.subjectsOf(caseId)) { const rs = AN.filterRecords(caseId, { subjects: [s.letter] }); out.push({ label: `Subject ${s.letter} ${fmtMsisdn(s.number)}`, card: { kind: 'subject', title: `Subject ${s.letter}`, lines: [fmtMsisdn(s.number), `${rs.length} records`], citations: cites(rs.slice(0, 3)), ref: s.letter } }); }
    for (const r of AN.topNumbersCase(caseId).slice(0, 40)) out.push({ label: `Number ${fmtMsisdn(r.number)} (${r.count})`, card: { kind: Object.keys(r.subjects).length > 1 ? 'shared' : 'number', title: fmtMsisdn(r.number), lines: [Object.entries(r.subjects).map(([k, v]) => `${k} ${v}`).join(', ')], citations: cites(r.records), ref: r.number } });
    for (const t of db.towers) { const rs = AN.filterRecords(caseId, { cell: t.cell_id }); if (rs.length) out.push({ label: `Tower ${t.area} ${t.cell_id}`, card: { kind: 'place', title: `${t.area} (${t.cell_id})`, lines: [`${rs.length} records`], citations: cites(rs.slice(0, 50)), ref: t.cell_id } }); }
    for (const c of AN.deviceChanges(caseId).changes) out.push({ label: `Device ${c.to}`, card: { kind: 'device', title: c.kind, lines: [`${c.subject}: ${c.to}`, fmtDateTime(c.at)], citations: cites([c.before, c.after]), ref: c.to } });
    for (const f of db.findings.filter((x) => x.caseId === caseId)) out.push({ label: `Finding ${f.id} ${f.statement.slice(0, 60)}`, card: { kind: 'finding', title: `Finding ${f.id}`, lines: [f.statement.slice(0, 80), f.status], citations: f.citations, ref: f.id } });
    out.push({ label: 'Most connected (factors, observation from the data)', card: { kind: 'most_connected', title: 'Most connected: factors', lines: AN.mostConnected(caseId).map((x) => `${x.subject}: shared ${x.shared}, direct ${x.direct}, night ${x.nightShare}%`), citations: AN.mostConnected(caseId).flatMap((x) => cites(x.records)).slice(0, 100) } });
    return out;
  }, [caseId]);
  const rec = /^R-\d+$/i.test(q.trim()) ? db.records.find((r) => r.record_id === q.trim().toUpperCase()) : undefined;
  const list = items.filter((i) => !q || i.label.toLowerCase().includes(q.toLowerCase()) || i.label.replace(/\s/g, '').includes(q.replace(/\s/g, ''))).slice(0, 30);
  return (
    <Dialog wide title="Add which data card?" onClose={onClose} actions={<Button onClick={onClose}>Cancel</Button>}>
      <input className="input" autoFocus aria-label="Search" placeholder="Search a subject, number, tower, device, record ID (R-21203) or finding" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="list-ruled" style={{ marginTop: 8, maxHeight: 380, overflowY: 'auto' }}>
        {rec && <li className="item"><span className="grow">Record {rec.record_id}: {rec.subject} {rec.call_type} {fmtMsisdn(rec.b_party)} {fmtTime(rec.start_ts)}</span><Button small onClick={() => onAdd({ kind: 'record', title: `Record ${rec.record_id}`, lines: [`${rec.subject} ${rec.call_type} ${fmtMsisdn(rec.b_party)}`, fmtDateTime(rec.start_ts)], citations: [{ fileId: rec.file_id, row: rec.row_no, recordId: rec.record_id }] })}>Add card</Button></li>}
        {list.map((i) => <li key={i.label} className="item"><span className="grow">{i.label}</span><span className="small muted">{i.card.citations.length} sources</span><Button small onClick={() => onAdd(i.card)}>Add card</Button></li>)}
      </ul>
      <p className="small muted">"Most connected" lists its factors and is labelled as an observation from the data. It never ranks guilt.</p>
    </Dialog>
  );
}

/** Image evidence full size, with zoom, its hash and where it came from. */
function Lightbox({ fileId, onClose }: { fileId: string; onClose: () => void }) {
  const [z, setZ] = useState(1);
  const f = db.files.find((x) => x.id === fileId);
  const src = evidenceImage(fileId);
  if (!f || !src) return null;
  return (
    <Dialog wide title={`${f.id} ${f.name}`} onClose={onClose} actions={<><Button onClick={() => setZ((v) => Math.max(0.5, v - 0.25))}>Zoom out</Button><Button onClick={() => setZ(1)}>{Math.round(z * 100)}%</Button><Button onClick={() => setZ((v) => Math.min(4, v + 0.25))}>Zoom in</Button><Button kind="primary" onClick={onClose}>Close</Button></>}>
      <div className="lightbox" onWheel={(e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZ((v) => Math.min(4, Math.max(0.5, v * (e.deltaY < 0 ? 1.1 : 0.9)))); } }}>
        <img src={src} alt={`Evidence ${f.id}, ${f.name}`} style={{ transform: `scale(${z})` }} />
      </div>
      <dl className="kv small" style={{ marginTop: 12 }}>
        <dt>SHA-256</dt><dd className="mono" style={{ wordBreak: 'break-all' }}>{f.sha256}</dd>
        <dt>Received from</dt><dd>{f.provenance.sender}, {fmtDateTime(f.provenance.receivedOn)}</dd>
        <dt>How</dt><dd>{f.provenance.medium}</dd>
      </dl>
    </Dialog>
  );
}
