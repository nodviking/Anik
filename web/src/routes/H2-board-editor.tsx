// H2 Interactive Board editor: grid corkboard, drag-and-drop cards, connect lines, notes, zoom, minimap, inspector.
import { useCallback, useEffect, useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Focus, Maximize, MousePointer2, Printer, Redo2, Save, Spline, StickyNote, Trash2, Undo2, Wand2, ZoomIn, ZoomOut } from 'lucide-react';
import { v5Boards, type V5Board, type V5BoardCard, type V5BoardState } from '../lib/v5';
import { Button, ErrorState, Field, PageHead, Saved, Skeleton, Status, useSaved, useToast } from '../components/ui';
import { BoardScene, Minimap, bounds } from '../components/BoardCanvas';
import { BoardTray, DRAG_TYPE, sizeOf, type TrayCard } from '../components/BoardTray';
import { t, useLang } from '../i18n';

const GRID = 24;
const MINZ = 0.25;
const MAXZ = 2.5;
const snap = (v: number) => Math.round(v / GRID) * GRID;
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;

export default function BoardEditor() {
  useLang();
  const { caseId = '', boardId = '' } = useParams();
  const q = useQuery({ queryKey: [caseId, 'v5board', boardId], queryFn: () => v5Boards.get(caseId, boardId) });
  if (q.isLoading) return <Skeleton />;
  if (q.error || !q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  return <Editor key={boardId} caseId={caseId} b={q.data.b} canEdit={q.data.canEdit} />;
}

function Editor({ caseId, b, canEdit }: { caseId: string; b: V5Board; canEdit: boolean }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const [saved, flash] = useSaved();
  const [st, setSt] = useState<V5BoardState>(b.state);
  const stRef = useRef(st);
  stRef.current = st;

  const [title, setTitle] = useState(b.title);
  const [status, setStatus] = useState<V5Board['status']>(b.status);
  const [mode, setMode] = useState<'select' | 'connect'>('select');
  const [sel, setSel] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [past, setPast] = useState<V5BoardState[]>([]);
  const [future, setFuture] = useState<V5BoardState[]>([]);
  const [zoom, setZoomRaw] = useState(1);
  const [vw, setVw] = useState({ w: 1000, h: 620 });
  const [pan, setPan] = useState<[number, number]>(() => {
    const bb = bounds(b.state);
    return [bb.x, bb.y];
  });
  const [focusId, setFocusId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ id?: string; sx: number; sy: number; ox: number; oy: number; pan?: boolean; moved?: boolean; snapshot?: V5BoardState; pointerId?: number } | null>(null);
  const editSnapRef = useRef<V5BoardState | null>(null);

  const setZoom = (v: number | ((z: number) => number)) => setZoomRaw((z) => Math.min(MAXZ, Math.max(MINZ, typeof v === 'function' ? v(z) : v)));

  const persist = useCallback(async (next: V5BoardState, reason: string, nextTitle = title, nextStatus = status) => {
    if (!canEdit) return;
    await v5Boards.update(caseId, b.id, { state: next, title: nextTitle, status: nextStatus, reason });
    qc.invalidateQueries({ queryKey: [caseId, 'v5boards'] });
    qc.invalidateQueries({ queryKey: [caseId, 'v5board', b.id] });
    flash();
  }, [canEdit, caseId, b.id, title, status, qc, flash]);

  const commit = useCallback((next: V5BoardState, reason: string, saveNow = true) => {
    setPast((p) => [...p.slice(-24), stRef.current]);
    setFuture([]);
    setSt(next);
    if (saveNow) void persist(next, reason);
  }, [persist]);

  const undo = useCallback(() => {
    const prev = past[past.length - 1];
    if (!prev) return;
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [stRef.current, ...f]);
    setSt(prev);
    void persist(prev, 'Undo');
  }, [past, persist]);

  const redo = useCallback(() => {
    const nxt = future[0];
    if (!nxt) return;
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, stRef.current]);
    setSt(nxt);
    void persist(nxt, 'Redo');
  }, [future, persist]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.tagName === 'SELECT' || el?.isContentEditable;
      if (typing) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (!canEdit) return;
        e.preventDefault();
        if (e.shiftKey) redo(); else undo();
        return;
      }
      if (e.key === 'Escape') {
        setPending(null);
        setMode('select');
        setSel(null);
        setFocusId(null);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel && canEdit) {
        e.preventDefault();
        const s = stRef.current;
        if (s.cards.some((c) => c.id === sel)) {
          commit({ cards: s.cards.filter((c) => c.id !== sel), lines: s.lines.filter((l) => l.from !== sel && l.to !== sel) }, 'Removed card');
          setSel(null);
        } else if (s.lines.some((l) => l.id === sel)) {
          commit({ ...s, lines: s.lines.filter((l) => l.id !== sel) }, 'Removed connection');
          setSel(null);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canEdit, sel, undo, redo, commit]);

  const fitState = useCallback((target: V5BoardState, w = vw.w, h = vw.h) => {
    const bb = bounds(target);
    const z = Math.max(MINZ, Math.min(1.1, Math.min((w - 32) / bb.w, (h - 32) / bb.h)));
    setZoomRaw(z);
    setPan([bb.x - (w / z - bb.w) / 2, bb.y - (h / z - bb.h) / 2]);
  }, [vw.w, vw.h]);

  const fit = useCallback(() => fitState(stRef.current), [fitState]);

  const didFit = useRef(false);
  useEffect(() => {
    const ro = new ResizeObserver(() => {
      const r = svgRef.current?.getBoundingClientRect();
      if (r && r.width > 0 && r.height > 0) {
        setVw({ w: r.width, h: r.height });
        if (!didFit.current) { didFit.current = true; fitState(stRef.current, r.width, r.height); }
      }
    });
    if (svgRef.current) ro.observe(svgRef.current);
    return () => ro.disconnect();
  }, [fitState]);

  const toWorld = (cx: number, cy: number): [number, number] => {
    const r = svgRef.current!.getBoundingClientRect();
    return [pan[0] + (cx - r.left) / zoom, pan[1] + (cy - r.top) / zoom];
  };

  const place = (c: TrayCard, at?: [number, number]) => {
    const [w, h] = sizeOf(c.kind);
    const bump = (stRef.current.cards.length % 5) * GRID;
    const [cx, cy] = at
      ? [at[0] - w / 2, at[1] - h / 2]
      : [pan[0] + vw.w / zoom / 2 - w / 2 + bump, pan[1] + vw.h / zoom / 2 - h / 2 + bump];
    const id = uid('c');
    const card: V5BoardCard = { ...c, id, x: snap(cx), y: snap(cy), w, h };
    commit({ ...stRef.current, cards: [...stRef.current.cards, card] }, `Added ${c.title}`);
    setSel(id);
  };

  const addNote = () => {
    const nIdx = stRef.current.cards.filter((x) => x.officerNote).length % 5;
    const cx = pan[0] + vw.w / zoom / 2 - 114 + nIdx * GRID;
    const cy = pan[1] + vw.h / zoom / 2 - 60 + nIdx * GRID;
    const id = uid('note');
    const card: V5BoardCard = { id, kind: 'note', x: snap(cx), y: snap(cy), w: 228, h: 120, title: 'Officer note', lines: ['Double check source records'], citations: [], officerNote: true };
    commit({ ...stRef.current, cards: [...stRef.current.cards, card] }, 'Added note');
    setSel(id);
  };

  const doRedraft = async () => {
    if (!canEdit || busy) return;
    setBusy(true);
    try {
      const updated = await v5Boards.redraft(caseId, b.id);
      setPast((p) => [...p.slice(-24), stRef.current]);
      setFuture([]);
      setSt(updated.state);
      setTitle(updated.title);
      setStatus(updated.status);
      setSel(null);
      fitState(updated.state);
      qc.invalidateQueries({ queryKey: [caseId, 'v5boards'] });
      qc.invalidateQueries({ queryKey: [caseId, 'v5board', b.id] });
      toast('Re-drafted from case data');
    } finally {
      setBusy(false);
    }
  };

  const onCardClick = (id: string) => {
    if (mode === 'connect' && canEdit) {
      if (!pending) { setPending(id); return; }
      if (pending === id) { setPending(null); return; }
      const lid = uid('l');
      commit({ ...stRef.current, lines: [...stRef.current.lines, { id: lid, from: pending, to: id, label: 'linked', citations: [], style: 'call' }] }, 'Connected cards');
      setPending(null);
      setMode('select');
      setSel(lid);
      return;
    }
    setSel(id);
  };

  const onCardDown = (id: string, e: PointerEvent) => {
    if (!canEdit || mode !== 'select' || e.button !== 0) return;
    e.stopPropagation();
    const c = stRef.current.cards.find((x) => x.id === id);
    if (!c) return;
    dragRef.current = { id, sx: e.clientX, sy: e.clientY, ox: c.x, oy: c.y, moved: false, snapshot: stRef.current, pointerId: e.pointerId };
  };

  const onPointerMove = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = (e.clientX - d.sx) / zoom;
    const dy = (e.clientY - d.sy) / zoom;
    const pastThresh = Math.abs(e.clientX - d.sx) > 4 || Math.abs(e.clientY - d.sy) > 4;
    if (d.pan) {
      if (!d.moved && pastThresh) {
        d.moved = true;
        if (d.pointerId != null) svgRef.current?.setPointerCapture?.(d.pointerId);
      }
      if (d.moved) setPan([d.ox - dx, d.oy - dy]);
      return;
    }
    if (d.id && (d.moved || pastThresh)) {
      if (!d.moved) {
        d.moved = true;
        if (d.pointerId != null) svgRef.current?.setPointerCapture?.(d.pointerId);
      }
      const nx = snap(d.ox + dx);
      const ny = snap(d.oy + dy);
      setSt((prev) => ({
        ...prev,
        cards: prev.cards.map((c) => (c.id === d.id ? { ...c, x: nx, y: ny } : c)),
      }));
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (svgRef.current?.hasPointerCapture?.(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId);
    if (d?.id && d.moved && d.snapshot) {
      setPast((p) => [...p.slice(-24), d.snapshot!]);
      setFuture([]);
      void persist(stRef.current, 'Moved card');
    } else if (d?.id && !d.moved) {
      setSel(d.id);
    }
  };

  const captureSnap = () => {
    editSnapRef.current = stRef.current;
  };

  const commitInspectorEdit = (reason: string) => {
    const prev = editSnapRef.current;
    editSnapRef.current = null;
    if (prev && prev !== stRef.current) {
      setPast((p) => [...p.slice(-24), prev]);
      setFuture([]);
    }
    void persist(stRef.current, reason);
  };

  const onWheel = (e: WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    setZoom((z) => z * factor);
  };

  const selCard = st.cards.find((c) => c.id === sel);
  const selLine = st.lines.find((l) => l.id === sel);
  const focus = focusId ? new Set([focusId, ...st.lines.filter((l) => l.from === focusId || l.to === focusId).flatMap((l) => [l.from, l.to])]) : null;

  return (
    <div>
      <PageHead
        title={title}
        back={{ to: `/cases/${caseId}/boards`, label: t('brd.back') }}
        actions={
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Status s={status} />
            <Saved show={saved} />
            {canEdit && (
              <Button small icon={<Wand2 size={15} />} disabled={busy} onClick={doRedraft}>{t('brd.redraft')}</Button>
            )}
            <Button small onClick={() => nav(`/cases/${caseId}/boards/${b.id}/versions`)}>Versions ({b.versions.length})</Button>
            <Button small icon={<Printer size={15} />} onClick={() => nav(`/cases/${caseId}/boards/${b.id}/print`)}>Print</Button>
            {canEdit && <Button kind="primary" small icon={<Save size={15} />} onClick={async () => { await persist(stRef.current, 'Saved manually'); toast(t('brd.saved')); }}>{t('brd.save')}</Button>}
          </div>
        }
      />

      <div className="boardlayout">
        <BoardTray caseId={caseId} st={st} canEdit={canEdit} onPlace={(c) => place(c)} />

        <div className="boardwrap">
          <div className="board-toolbar float-bottom" role="toolbar" aria-label="Board tools">
            {canEdit && (
              <>
                <Button small className={mode === 'select' ? 'on' : ''} icon={<MousePointer2 size={15} />} onClick={() => { setMode('select'); setPending(null); }}><span className="lbl">{t('brd.select')}</span></Button>
                <Button small className={mode === 'connect' ? 'on' : ''} icon={<Spline size={15} />} onClick={() => { setMode('connect'); setPending(null); }}><span className="lbl">{t('brd.connect')}</span></Button>
                <Button small icon={<StickyNote size={15} />} onClick={addNote}><span className="lbl">{t('brd.addNote')}</span></Button>
                <span className="sep" />
                <Button small disabled={!past.length} icon={<Undo2 size={15} />} onClick={undo} aria-label={t('brd.undo')} />
                <Button small disabled={!future.length} icon={<Redo2 size={15} />} onClick={redo} aria-label={t('brd.redo')} />
                <span className="sep" />
              </>
            )}
            <Button small icon={<ZoomOut size={15} />} onClick={() => setZoom((z) => z / 1.2)} aria-label={t('brd.zoomOut')} />
            <span className="small mono" style={{ padding: '0 4px' }}>{Math.round(zoom * 100)}%</span>
            <Button small icon={<ZoomIn size={15} />} onClick={() => setZoom((z) => z * 1.2)} aria-label={t('brd.zoomIn')} />
            <Button small icon={<Maximize size={15} />} onClick={fit} aria-label={t('brd.fit')} />
            {selCard && <Button small className={focusId === selCard.id ? 'on' : ''} icon={<Focus size={15} />} onClick={() => setFocusId((f) => (f === selCard.id ? null : selCard.id))} aria-label="Focus neighbours" />}
          </div>

          <div
            className="boardcanvas grid24 cork"
            style={{ height: 'calc(100vh - 240px)', minHeight: 520 }}
            onWheel={onWheel}
            onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) e.preventDefault(); }}
            onDrop={(e) => {
              const raw = e.dataTransfer.getData(DRAG_TYPE);
              if (!raw || !canEdit) return;
              e.preventDefault();
              place(JSON.parse(raw) as TrayCard, toWorld(e.clientX, e.clientY));
            }}
          >
            <svg
              ref={svgRef}
              width="100%"
              height="100%"
              viewBox={`${pan[0]} ${pan[1]} ${vw.w / zoom} ${vw.h / zoom}`}
              onPointerDown={(e) => {
                if (e.target === svgRef.current && e.button === 0) {
                  setSel(null);
                  setPending(null);
                  dragRef.current = { sx: e.clientX, sy: e.clientY, ox: pan[0], oy: pan[1], pan: true, moved: false, pointerId: e.pointerId };
                }
              }}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
            >
              <BoardScene st={st} sel={sel} pending={pending} focus={focus} onCard={onCardClick} onLine={setSel} onCardDown={onCardDown} />
            </svg>
            {focusId && (
              <div className="focus-label row" style={{ gap: 8 }}>
                <span>Showing direct connections</span>
                <Button small kind="text" onClick={() => setFocusId(null)}>Show all</Button>
              </div>
            )}
            <Minimap st={st} pan={pan} vw={vw} zoom={zoom} onPan={setPan} />
          </div>

          <div className="panel" style={{ marginTop: 12, padding: 14 }}>
            <div className="row" style={{ gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <Field label="Board title" id="bt-inp"><input id="bt-inp" className="input" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => void persist(stRef.current, 'Renamed board', title)} disabled={!canEdit} /></Field>
              <Field label="Status" id="bs-inp">
                <select id="bs-inp" className="input" value={status} disabled={!canEdit} onChange={(e) => { const nxt = e.target.value as V5Board['status']; setStatus(nxt); void persist(stRef.current, `Marked ${nxt}`, title, nxt); }}>
                  <option value="Working">Working</option>
                  <option value="Shared for review">Shared for review</option>
                </select>
              </Field>
              {selCard && (
                <>
                  <Field label="Card heading" id="ct-inp"><input id="ct-inp" className="input" value={selCard.title} onFocus={captureSnap} onChange={(e) => setSt({ ...st, cards: st.cards.map((c) => (c.id === selCard.id ? { ...c, title: e.target.value } : c)) })} onBlur={() => commitInspectorEdit('Edited card')} disabled={!canEdit} /></Field>
                  <Field label="Line 1" id="cl-inp"><input id="cl-inp" className="input" value={selCard.lines[0] || ''} onFocus={captureSnap} onChange={(e) => setSt({ ...st, cards: st.cards.map((c) => (c.id === selCard.id ? { ...c, lines: [e.target.value, ...c.lines.slice(1)] } : c)) })} onBlur={() => commitInspectorEdit('Edited card')} disabled={!canEdit} /></Field>
                  <Field label={t('brd.line2')} id="cl2-inp"><input id="cl2-inp" className="input" value={selCard.lines[1] || ''} onFocus={captureSnap} onChange={(e) => setSt({ ...st, cards: st.cards.map((c) => (c.id === selCard.id ? { ...c, lines: [c.lines[0] || '', e.target.value, ...c.lines.slice(2)] } : c)) })} onBlur={() => commitInspectorEdit('Edited card')} disabled={!canEdit} /></Field>
                  {(selCard.citations?.length || 0) > 0 && (
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                      <span className="small muted">Sources:</span>
                      {selCard.citations.map((c, idx) => (
                        <Link
                          key={`${c.fileId}:${c.row}:${idx}`}
                          className="cite"
                          to={`/cases/${caseId}/records?files=${encodeURIComponent(c.fileId)}&line=${c.row}`}
                        >
                          {c.fileId} : {c.row}
                        </Link>
                      ))}
                    </div>
                  )}
                  {canEdit && (
                    <Button small icon={<Trash2 size={14} />} onClick={() => { commit({ cards: st.cards.filter((c) => c.id !== selCard.id), lines: st.lines.filter((l) => l.from !== selCard.id && l.to !== selCard.id) }, 'Removed card'); setSel(null); }}>Remove card</Button>
                  )}
                </>
              )}
              {selLine && (
                <>
                  <Field label="Connection label" id="ll-inp"><input id="ll-inp" className="input" value={selLine.label || ''} onFocus={captureSnap} onChange={(e) => setSt({ ...st, lines: st.lines.map((l) => (l.id === selLine.id ? { ...l, label: e.target.value } : l)) })} onBlur={() => commitInspectorEdit('Edited link')} disabled={!canEdit} /></Field>
                  <Field label={t('brd.linkStyle')} id="ls-inp">
                    <select
                      id="ls-inp"
                      className="input"
                      value={selLine.style || 'call'}
                      disabled={!canEdit}
                      onChange={(e) => {
                        const nxtStyle = e.target.value as 'call' | 'coloc' | 'device';
                        commit({ ...st, lines: st.lines.map((l) => (l.id === selLine.id ? { ...l, style: nxtStyle, dashed: nxtStyle === 'coloc' } : l)) }, 'Changed link style');
                      }}
                    >
                      <option value="call">{t('brd.styleCall')}</option>
                      <option value="coloc">{t('brd.styleColoc')}</option>
                      <option value="device">{t('brd.styleDevice')}</option>
                    </select>
                  </Field>
                  {canEdit && (
                    <Button small icon={<Trash2 size={14} />} onClick={() => { commit({ ...st, lines: st.lines.filter((l) => l.id !== selLine.id) }, 'Removed connection'); setSel(null); }}>Remove link</Button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
