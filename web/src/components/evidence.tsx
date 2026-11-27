// Citation chips, the evidence panel, identifier links and pin-to-board, identical everywhere.
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Pin, MessageSquare } from 'lucide-react';
import { resolveCitations, citeName, boards, caseBoards, towerArea, type Citation, type BoardCard } from '../lib/api';
import { fmtDateTime, fmtDuration, fmtImei, fmtMsisdn, fmtHash, fmtInt } from '../lib/format';
import { Button, Dialog, Field, SidePanel, useToast } from './ui';

interface PanelState { title: string; cites: Citation[] }
const Ctx = createContext<(p: PanelState) => void>(() => {});
export const useEvidence = () => useContext(Ctx);

export function EvidenceProvider({ children }: { children: ReactNode }) {
  const [p, setP] = useState<PanelState | null>(null);
  return <Ctx.Provider value={setP}>{children}{p && <EvidencePanel {...p} onClose={() => setP(null)} />}</Ctx.Provider>;
}

function EvidencePanel({ title, cites, onClose }: PanelState & { onClose: () => void }) {
  const rows = resolveCitations(cites.slice(0, 300));
  return (
    <SidePanel title={title} onClose={onClose}>
      <p className="small muted">{fmtInt(cites.length)} cited row{cites.length === 1 ? '' : 's'}{cites.length > 300 ? ', first 300 shown' : ''}. Each row opens the original as received.</p>
      <ul className="list-ruled">
        {rows.map(({ c, r, s, caseId, fileName, hash }, i) => (
          <li key={i} style={{ padding: '10px 0' }}>
            <div className="row-between"><Link className="cite plain" to={`/cases/${caseId}/evidence/${c.fileId}/preview?row=${c.row}`} title={citeName(c.fileId)}>{c.fileId} : {c.row}</Link>{c.recordId && <Link className="small" to={`/cases/${caseId}/records/${c.recordId}`}>Record {c.recordId}</Link>}</div>
            {r && <div className="small" style={{ marginTop: 4 }}><span className="nowrap">{fmtDateTime(r.start_ts, true)}</span> · {r.subject} {r.call_type} {fmtMsisdn(r.b_party)} · {fmtDuration(r.duration_s)} · {towerArea(r.cell_first) || r.cell_first || 'no cell'}</div>}
            {s && <div className="small" style={{ marginTop: 4 }}><span className="nowrap">{fmtDateTime(s.start_ts, true)}</span> · {s.public_ip}:{s.public_port} to {s.dest_ip} {s.service_hint && `(${s.service_hint})`}</div>}
            <div className="small muted mono" style={{ marginTop: 2, wordBreak: 'break-all' }}>{(r || s)?.row_text}</div>
            <div className="small muted">{fileName}, SHA-256 <span className="mono">{fmtHash(hash || '')}</span></div>
          </li>
        ))}
      </ul>
    </SidePanel>
  );
}

/** Quiet citations: one chip per statement. A single row shows its reference; several show the count and open the row drawer. */
export function Cites({ cites, title = 'Cited rows', expanded, max = 3 }: { cites: Citation[]; title?: string; max?: number; collapsed?: boolean; expanded?: boolean }) {
  const open = useEvidence();
  if (!cites.length) return <span className="small muted">No sources</span>;
  if (cites.length === 1) { const c = cites[0]; return <button className="cite" onClick={() => open({ title, cites: [c] })} aria-label={`Source ${c.fileId} row ${c.row}`}>{c.fileId} : {c.row}</button>; }
  if (!expanded) return <button className="cite" onClick={() => open({ title, cites })} aria-label={`${cites.length} source rows for ${title}`}>{fmtInt(cites.length)} rows</button>;
  return (
    <span className="row" style={{ gap: 6, display: 'inline-flex' }}>
      {cites.slice(0, max).map((c, i) => <button key={i} className="cite" onClick={() => open({ title, cites: [c] })}>{c.fileId} : {c.row}</button>)}
      {cites.length > max && <button className="cite more" onClick={() => open({ title, cites })}>+{fmtInt(cites.length - max)} rows</button>}
    </span>
  );
}
export const citesOf = (rs: { file_id: string; row_no: number; record_id?: string; session_id?: string }[]): Citation[] => rs.map((r) => ({ fileId: r.file_id, row: r.row_no, recordId: r.record_id || r.session_id }));

export function Num({ caseId, n }: { caseId?: string; n: string }) {
  if (!n) return null;
  const d = n.replace(/\D/g, '');
  return caseId ? <Link className="mono" to={`/cases/${caseId}/numbers/${d}`}>{fmtMsisdn(n)}</Link> : <Link className="mono" to={`/lookup/number/${d}`}>{fmtMsisdn(n)}</Link>;
}
export function Imei({ caseId, imei }: { caseId?: string; imei: string }) {
  if (!imei) return null;
  return <Link className="mono" to={caseId ? `/cases/${caseId}/devices/${imei}` : `/lookup/imei/${imei}`}>{fmtImei(imei)}</Link>;
}
export function Subj({ caseId, l }: { caseId: string; l: string }) { if (!l) return <span className="muted small">none</span>; return <Link className="subj plain" to={`/cases/${caseId}/subjects/${l}`} aria-label={`Subject ${l}`}>{l}</Link>; }
export function TowerLink({ caseId, cell }: { caseId: string; cell: string }) {
  if (!cell) return <span className="muted">missing</span>;
  const a = towerArea(cell);
  return <Link to={`/cases/${caseId}/analysis/towers/${cell}`}>{a || 'Unknown'} <span className="mono small muted">{cell}</span></Link>;
}

/** Pin to board: choose board, card keeps its citations. */
export function PinButton({ caseId, card, label = 'Pin to board', small }: { caseId: string; card: Omit<BoardCard, 'id' | 'x' | 'y' | 'w' | 'h'>; label?: string; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const [b, setB] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  const qc = useQueryClient();
  const list = open ? caseBoards(caseId) : [];
  return (
    <>
      <Button small={small} icon={<Pin size={16} />} onClick={() => { setOpen(true); setB(caseBoards(caseId)[0]?.id || 'new'); }}>{label}</Button>
      {open && (
        <Dialog title={`Pin "${card.title}" to which board?`} onClose={() => setOpen(false)} actions={<><Button onClick={() => setOpen(false)}>Cancel</Button><Button kind="primary" onClick={async () => { try { const id = await boards.pin(caseId, b || 'new', card); qc.invalidateQueries({ queryKey: [caseId] }); setOpen(false); toast(<>Pinned to board {id}. <Link to={`/cases/${caseId}/boards/${id}`}>Open board</Link></>); } catch (e) { setErr((e as Error).message); } }}>Pin card</Button></>}>
          <p className="muted">The card keeps its {card.citations.length} source row{card.citations.length === 1 ? '' : 's'}.</p>
          <Field label="Board" id="pinb" error={err}><select id="pinb" className="input" value={b} onChange={(e) => setB(e.target.value)}>{list.map((x) => <option key={x.id} value={x.id}>{x.id} {x.title}</option>)}<option value="new">New board "Pinned items"</option></select></Field>
        </Dialog>
      )}
    </>
  );
}

export function AskButton({ caseId, q, label = 'Ask about this' }: { caseId: string; q: string; label?: string }) {
  const nav = useNavigate();
  return <Button icon={<MessageSquare size={16} />} onClick={() => nav(`/cases/${caseId}/assistant?q=${encodeURIComponent(q)}`)}>{label}</Button>;
}
