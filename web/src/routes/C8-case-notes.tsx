// C8 Case notes: a shared, dated notebook. Notes are struck out, never deleted.
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { notes, officerName } from '../lib/api';
import { Button, Confirm, Load, PageHead, Saved, useApi, useSaved } from '../components/ui';
import { Cites, PinButton } from '../components/evidence';
import { fmtDateTime } from '../lib/format';
import { useSession } from '../shells/session';
import { db } from '../server/store';
import type { Citation, Note } from '../server/types';

const QKEY = 'trinetra.noteQueue';
function md(s: string) { return s.split('\n').map((l, i) => { const li = /^\s*[-*] /.test(l); const html = l.replace(/^\s*[-*] /, '').split(/(\*\*[^*]+\*\*)/).map((p, j) => p.startsWith('**') ? <strong key={j}>{p.slice(2, -2)}</strong> : <span key={j}>{p}</span>); return li ? <li key={i}>{html}</li> : <p key={i} style={{ margin: '2px 0' }}>{html}</p>; }); }

export default function CaseNotes() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'notes'], () => notes.list(caseId));
  const qc = useQueryClient();
  const s = useSession();
  const [editing, setEditing] = useState<{ id: string | null; body: string; cites: Citation[] } | null>(null);
  const [strike, setStrike] = useState<Note | null>(null);
  const [saved, flash] = useSaved();
  const [queued, setQueued] = useState(0);
  const idRef = useRef<string | null>(null);
  const canWrite = !s?.roles.includes('AU');
  // Autosave every few seconds. During an outage only the short draft is queued in browser storage.
  useEffect(() => {
    if (!editing) return;
    const t = setTimeout(async () => {
      if (!editing.body.trim()) return;
      if (!navigator.onLine) { try { sessionStorage.setItem(QKEY, JSON.stringify({ caseId, ...editing })); setQueued(1); } catch { /* storage blocked */ } return; }
      const n = await notes.save(caseId, idRef.current, editing.body, editing.cites);
      idRef.current = n.id; flash(); qc.invalidateQueries({ queryKey: [caseId, 'notes'] });
    }, 3000);
    return () => clearTimeout(t);
  }, [editing, caseId, qc, flash]);
  useEffect(() => { const on = async () => { try { const raw = sessionStorage.getItem(QKEY); if (raw) { const x = JSON.parse(raw); await notes.save(x.caseId, x.id, x.body, x.cites); sessionStorage.removeItem(QKEY); setQueued(0); flash(); qc.invalidateQueries({ queryKey: [caseId, 'notes'] }); } } catch { /* nothing queued */ } }; window.addEventListener('online', on); return () => window.removeEventListener('online', on); }, [caseId, qc, flash]);
  const onType = (body: string) => {
    const cites = [...(editing?.cites || [])];
    const m = body.match(/@(op[A-Z]_[A-Z]|ipdr_[A-Z]|towers)\s*#?(\d+)/g);
    if (m) for (const x of m) { const [, nm, row] = x.match(/@(\S+?)\s*#?(\d+)/)!; const f = db.files.find((ff) => ff.caseId === caseId && citeLabel(ff.id) === nm); if (f && !cites.some((c) => c.fileId === f.id && c.row === +row)) { const r = db.records.find((rr) => rr.file_id === f.id && rr.row_no === +row); cites.push({ fileId: f.id, row: +row, recordId: r?.record_id }); } }
    setEditing({ id: editing?.id || null, body, cites });
  };
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Case notes" sub="Observations, calls with operators and instructions from seniors. Type @ and a citation such as @opX_A #214 to cite a row." actions={canWrite && d.mode === 'edit' && <Button kind="primary" icon={<Plus size={18} />} onClick={() => { idRef.current = null; setEditing({ id: null, body: '', cites: [] }); }}>New note</Button>} />
        {editing && (
          <section className="panel enter" style={{ marginBottom: 24 }}>
            <div className="row-between"><strong>{editing.id ? 'Edit note' : 'New note'}</strong><span>{queued ? <span className="small"><strong>Offline: draft queued, sent when the connection returns.</strong></span> : <Saved show={saved} />}</span></div>
            <textarea className="input" style={{ minHeight: 140, marginTop: 8 }} aria-label="Note" autoFocus value={editing.body} onChange={(e) => onType(e.target.value)} placeholder="**Bold** with two asterisks. Lists start with a dash." />
            <div className="row-between" style={{ marginTop: 8 }}><span>Citations: <Cites cites={editing.cites} /></span><span className="row"><span className="small muted">Autosaves every few seconds.</span><Button onClick={async () => { if (editing.body.trim()) { const n = await notes.save(caseId, idRef.current, editing.body, editing.cites); idRef.current = n.id; } setEditing(null); qc.invalidateQueries({ queryKey: [caseId, 'notes'] }); }}>Done</Button></span></div>
          </section>
        )}
        <ul className="list-ruled panel stagger" style={{ padding: '0 16px' }}>
          {d.notes.map((n) => (
            <li key={n.id} style={{ padding: '14px 0' }}>
              <div className="row-between"><span className="small muted"><span className="mono">{n.id}</span> · {officerName(n.author)} · {fmtDateTime(n.createdAt)}{n.versions.length ? ` · edited, ${n.versions.length} earlier version${n.versions.length > 1 ? 's' : ''}` : ''}</span>
                <span className="row">{!n.struck && n.author === s?.officer.id && d.mode === 'edit' && <Button small kind="text" onClick={() => { idRef.current = n.id; setEditing({ id: n.id, body: n.body, cites: n.citations }); }}>Edit</Button>}{!n.struck && d.mode === 'edit' && canWrite && <Button small kind="text" onClick={() => setStrike(n)}>Strike out</Button>}{!n.struck && s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' && <PinButton small caseId={caseId} card={{ kind: 'note', title: 'Note ' + n.id, lines: [n.body.replace(/\*\*/g, '').slice(0, 120)], citations: n.citations, officerNote: true }} />}</span></div>
              <div style={{ marginTop: 6, textDecoration: n.struck ? 'line-through' : undefined, opacity: n.struck ? 0.6 : 1 }}>{md(n.body)}</div>
              {n.struck && <p className="small"><strong>Struck out</strong> by {officerName(n.struck.by)}, {fmtDateTime(n.struck.at)}: {n.struck.reason}</p>}
              {n.citations.length > 0 && <div style={{ marginTop: 6 }}><Cites cites={n.citations} /></div>}
              {n.versions.length > 0 && <details className="small"><summary>Earlier versions</summary>{n.versions.map((v, i) => <p key={i} className="muted">{fmtDateTime(v.at)}: {v.body}</p>)}</details>}
            </li>
          ))}
          {d.notes.length === 0 && <li className="item muted">No notes yet.</li>}
        </ul>
        {strike && <Confirm title={`Strike out note ${strike.id}?`} body={<p>Notes may form part of the case diary, so they are never deleted. The note stays visible with a line through it and your reason.</p>} action="Strike out note" reason onClose={() => setStrike(null)} onConfirm={async (r) => { await notes.strike(caseId, strike.id, r); qc.invalidateQueries({ queryKey: [caseId, 'notes'] }); }} />}
      </>
    )}</Load>
  );
}
import { citeName as citeLabel } from '../lib/api';
