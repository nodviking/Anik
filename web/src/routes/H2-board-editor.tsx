// H2 Board editor: grid canvas, labelled tools, inspector, typed instructions previewed before applying.
// Live collaboration: the board state lives in a Yjs document synchronised between open windows.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import * as Y from 'yjs';
import { MousePointer2, Spline, StickyNote, Database, LayoutDashboard, Undo2, Redo2, Maximize, History, Printer, Send, ZoomIn, ZoomOut } from 'lucide-react';
import { boards, officerName } from '../lib/api';
import { Banner, Button, Dialog, Field, Load, PageHead, Saved, Status, useApi, useSaved, Confirm } from '../components/ui';
import { Cites } from '../components/evidence';
import { BoardScene, bounds } from '../components/BoardCanvas';
import { parseInstruction, applyEdits, autoArrange, type Edit } from '../server/boards';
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
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<[number, number]>(() => { const bb = bounds(b.state); return [bb.x, bb.y]; });
  const [instr, setInstr] = useState('');
  const [preview, setPreview] = useState<Edit[] | null>(null);
  const [instrErr, setInstrErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [share, setShare] = useState(false);
  const [others, setOthers] = useState<Record<string, number>>({});
  const [saved, flash] = useSaved();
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
  const redo = () => { if (!future.length) return; const n = future[0]; setFuture(future.slice(1)); setPast([...past, st]); commit(n, 'Redo', false); };
  const fit = () => { const bb = bounds(st); const el = svgRef.current!.getBoundingClientRect(); const z = Math.min(el.width / bb.w, el.height / bb.h, 1.4); setZoom(z); setPan([bb.x, bb.y]); };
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
      if (!canEdit) return;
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
      if (pending !== id) commit({ ...st, lines: [...st.lines, { id: `l-${Date.now()}`, from: pending, to: id, citations: [] }] }, 'Connected cards');
      setPending(null); return;
    }
    setSel(id);
  };
  const cur = st.cards.find((c) => c.id === sel);
  const curLine = st.lines.find((l) => l.id === sel);
  const live = Object.entries(others).filter(([n, t]) => Date.now() - t < 8000 && n !== me).map(([n]) => n);
  const runInstr = () => { const r = parseInstruction(st, instr); if ('error' in r) { setInstrErr(r.error); setPreview(null); } else { setInstrErr(null); setPreview(r); } };
  const updateCard = (patch: Partial<BoardCard>, reason: string) => commit({ ...st, cards: st.cards.map((c) => (c.id === sel ? { ...c, ...patch } : c)) }, reason);

  return (
    <>
      <PageHead title={`${b.id} ${b.title}`} sub={<><Status s={b.status === 'Frozen' ? `Frozen in report ${b.frozenBy}` : b.status} quiet /> · {st.cards.length} cards, {st.lines.length} lines <Saved show={saved} />{live.length > 0 && <span className="presence"> · <span className="dot" /> Also editing: {live.join(', ')}</span>}</>} actions={<>
        <Link className="btn plain" to={`/cases/${caseId}/boards/${b.id}/versions`}><History size={16} />Versions</Link>
        <Link className="btn plain" to={`/cases/${caseId}/boards/${b.id}/print?size=A3`}><Printer size={16} />Print</Link>
        {canEdit && b.status !== 'Shared for review' && <Button kind="primary" icon={<Send size={16} />} onClick={() => setShare(true)}>Share for review</Button>}
        {b.status === 'Frozen' && <Button kind="primary" onClick={async () => { const n = await boards.duplicate(caseId, b.id); nav(`/cases/${caseId}/boards/${n.id}`); }}>Duplicate to keep working</Button>}
      </>} />
      {b.status === 'Frozen' && <Banner>This board is attached to report {b.frozenBy} and is read-only.</Banner>}
      <div className={(cur || curLine) ? 'with-panel' : ''}>
        <div className="board-toolbar" role="toolbar" aria-label="Board tools">
          <Button small className={mode === 'select' ? 'on' : ''} icon={<MousePointer2 size={16} />} onClick={() => setMode('select')} aria-pressed={mode === 'select'}>Select (V)</Button>
          <Button small className={mode === 'connect' ? 'on' : ''} icon={<Spline size={16} />} onClick={() => setMode('connect')} aria-pressed={mode === 'connect'} disabled={!canEdit}>Connect (C)</Button>
          <Button small icon={<Database size={16} />} onClick={() => setAdding(true)} disabled={!canEdit}>Add data card</Button>
          <Button small icon={<StickyNote size={16} />} onClick={addNote} disabled={!canEdit}>Add note (N)</Button>
          <Button small icon={<LayoutDashboard size={16} />} onClick={() => commit(autoArrange(st), 'Auto arrange')} disabled={!canEdit}>Auto arrange</Button>
          <Button small icon={<Undo2 size={16} />} onClick={undo} disabled={!past.length}>Undo</Button>
          <Button small icon={<Redo2 size={16} />} onClick={redo} disabled={!future.length}>Redo</Button>
          <span style={{ flex: 1 }} />
          <Button small icon={<ZoomOut size={16} />} onClick={() => setZoom((z) => Math.max(0.3, z - 0.15))}>Zoom out</Button>
          <span className="mono small">{Math.round(zoom * 100)}%</span>
          <Button small icon={<ZoomIn size={16} />} onClick={() => setZoom((z) => Math.min(2, z + 0.15))}>Zoom in</Button>
          <Button small icon={<Maximize size={16} />} onClick={fit}>Fit (Ctrl+0)</Button>
        </div>
        <div className="boardcanvas" style={{ height: 560, borderRadius: '0 0 3px 3px', backgroundPosition: `${-pan[0] * zoom}px ${-pan[1] * zoom}px`, backgroundSize: `${24 * zoom}px ${24 * zoom}px` }}>
          <svg ref={svgRef} width="100%" height="100%" viewBox={`${pan[0]} ${pan[1]} ${(svgRef.current?.clientWidth || 1100) / zoom} ${560 / zoom}`}
            onPointerDown={(e) => { if (e.target === svgRef.current || space.current) { dragRef.current = { sx: e.clientX, sy: e.clientY, ox: pan[0], oy: pan[1], pan: true }; } }}
            onPointerMove={onMove} onPointerUp={onUp} onClick={(e) => { if (e.target === svgRef.current) { setSel(null); setPending(null); } }}
            onWheel={(e) => { if (e.ctrlKey) return; setPan(([x, y]) => [x + e.deltaX / zoom, y + e.deltaY / zoom]); }}
            aria-label="Board canvas" role="application">
            <BoardScene st={st} sel={sel} pending={pending} onCard={clickCard} onLine={(id) => setSel(id)} onCardDown={onCardDown} draw={b.drafted && past.length === 0} />
          </svg>
        </div>
        {mode === 'connect' && <p className="small" style={{ marginTop: 6 }}>Connect mode: click the first card, then the second. {pending && <strong>First card chosen.</strong>}</p>}
        {canEdit && <section className="panel" style={{ marginTop: 12 }}>
          <form className="row" onSubmit={(e) => { e.preventDefault(); runInstr(); }}>
            <label htmlFor="instr" className="small" style={{ fontWeight: 500 }}>Type an instruction</label>
            <input id="instr" className="input grow" value={instr} onChange={(e) => setInstr(e.target.value)} placeholder='connect A and C as handler; mark +91 98293 01930 as checked; group the place cards' />
            <Button type="submit" onClick={runInstr}>Preview edits</Button>
          </form>
          {instrErr && <p className="small" style={{ marginTop: 8 }}><strong>{instrErr}</strong></p>}
          {preview && <div style={{ marginTop: 8 }}><div className="label">Edits to apply</div><ol>{preview.map((p, i) => <li key={i}>{p.text}</li>)}</ol><div className="row"><Button kind="primary" onClick={() => { commit(applyEdits(st, preview), `Instruction: ${instr}`); setPreview(null); setInstr(''); }}>Apply edits</Button><Button onClick={() => setPreview(null)}>Cancel</Button></div></div>}
        </section>}
      </div>
      {cur && <Inspector card={cur} canEdit={canEdit} canComment={canComment} onClose={() => setSel(null)} onPatch={updateCard} onRemove={() => { commit({ cards: st.cards.filter((c) => c.id !== cur.id), lines: st.lines.filter((l) => l.from !== cur.id && l.to !== cur.id) }, `Removed card ${cur.title}`); setSel(null); }}
        onComment={async (t) => { await boards.comment(caseId, b.id, cur.id, t); const fresh = (await boards.get(caseId, b.id)).b.state.cards.find((c) => c.id === cur.id); if (fresh) setSt((s) => ({ ...s, cards: s.cards.map((c) => (c.id === cur.id ? { ...c, comments: fresh.comments } : c)) })); }} />}
      {curLine && <aside className="sidepanel"><div className="sp-head"><h2>Line</h2><Button small kind="text" onClick={() => setSel(null)}>Close</Button></div><div className="sp-body stack-sm">
        <p>{st.cards.find((c) => c.id === curLine.from)?.title} to {st.cards.find((c) => c.id === curLine.to)?.title}</p>
        <Field label="Label" id="ll"><input id="ll" className="input" disabled={!canEdit} defaultValue={curLine.label || ''} onBlur={(e) => commit({ ...st, lines: st.lines.map((l) => (l.id === curLine.id ? { ...l, label: e.target.value || undefined } : l)) }, 'Edited line label')} /></Field>
        <Cites cites={curLine.citations} />
        {canEdit && <Button onClick={() => { commit({ ...st, lines: st.lines.filter((l) => l.id !== curLine.id) }, 'Removed line'); setSel(null); }}>Remove line from board</Button>}
      </div></aside>}
      {adding && <AddDataCard caseId={caseId} onClose={() => setAdding(false)} onAdd={(c) => { const bb = bounds(st); commit({ ...st, cards: [...st.cards, { ...c, id: `d-${Date.now()}`, x: snap(bb.x + bb.w - 48), y: snap(bb.y + 48), w: 220, h: 96 }] }, `Added data card ${c.title}`); setAdding(false); }} />}
      {share && <Confirm title={`Share board ${b.id} for review?`} body={<p>A copy is frozen as a version and ACP Sunita Meena is notified. You can keep editing the working board.</p>} action="Share for review" onClose={() => setShare(false)} onConfirm={async () => { await boards.share(caseId, b.id); qc.invalidateQueries({ queryKey: [caseId] }); }} />}
    </>
  );
}

function Inspector({ card, canEdit, canComment, onClose, onPatch, onRemove, onComment }: { card: BoardCard; canEdit: boolean; canComment: boolean; onClose: () => void; onPatch: (p: Partial<BoardCard>, r: string) => void; onRemove: () => void; onComment: (t: string) => Promise<void> }) {
  const [title, setTitle] = useState(card.title), [lines, setLines] = useState(card.lines.join('\n')), [c, setC] = useState('');
  useEffect(() => { setTitle(card.title); setLines(card.lines.join('\n')); }, [card.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <aside className="sidepanel" aria-label="Inspector">
      <div className="sp-head"><h2>{card.title}</h2><Button small kind="text" onClick={onClose}>Close</Button></div>
      <div className="sp-body stack-sm">
        <div className="label">{card.kind === 'note' ? 'Officer note' : card.kind === 'person' ? 'Records check, context only' : 'Data card'}</div>
        {card.lines.map((l, i) => <p key={i} style={{ margin: 0 }}>{l}</p>)}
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
