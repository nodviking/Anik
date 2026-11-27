// One assistant answer: lead sentence, short details, citations, method line, actions. Identical in G2 and G3.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FilePlus, BarChart3, Flag } from 'lucide-react';
import { assistant, findings, ApiError } from '../lib/api';
import { Button, Dialog, Field, Status, useToast } from './ui';
import { Cites, PinButton } from './evidence';
import { fmtDateTime } from '../lib/format';
import type { Answer } from '../server/types';

export function AnswerView({ caseId, threadId, a, canAct, onChoice, frozen }: { caseId: string; threadId: string; a: Answer; canAct: boolean; onChoice?: (c: string) => void; frozen?: boolean }) {
  const [more, setMore] = useState(false);
  const [flag, setFlag] = useState(false);
  const nav = useNavigate();
  const toast = useToast();
  const rows = a.details?.rows || [];
  return (
    <article className="answer enter" aria-label={`Answer ${a.n}`}>
      <div className="q" lang={a.lang === 'hi' ? 'hi' : 'en'}>{a.question}</div>
      <div className="row" style={{ marginBottom: 6 }}><Status s={a.kind === 'answer' ? 'Unverified' : a.kind === 'clarify' ? 'Question back' : a.kind === 'refuse' ? 'Facts only' : 'Cannot answer'} quiet={a.kind !== 'answer'} />{a.supervisor && <span className="tag">Supervisor query</span>}<span className="small muted">Answer {a.n} · {fmtDateTime(a.at)}</span></div>
      <p className="lead" lang={a.lang === 'hi' ? 'hi' : 'en'}>{a.lead}</p>
      {a.choices && <div className="row">{a.choices.map((c) => <button key={c} className="chip plain" disabled={!onChoice} onClick={() => onChoice?.(c)}>{c}</button>)}</div>}
      {a.helpRoute && <p><Link to={a.helpRoute.href}>{a.helpRoute.label}</Link></p>}
      {a.details && rows.length > 0 && <div className="tablewrap" style={{ marginBottom: 8 }}><table className="t"><thead><tr>{a.details.cols.map((c) => <th key={c}><button>{c}</button></th>)}</tr></thead><tbody>{rows.slice(0, more ? rows.length : 10).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={typeof v === 'number' ? 'num' : j === 0 && String(v).startsWith('+91') ? 'mono' : ''}>{v}</td>)}</tr>)}</tbody></table>{rows.length > 10 && <div className="pager"><Button small kind="text" onClick={() => setMore(!more)}>{more ? 'Show less' : `Show more (${rows.length - 10})`}</Button></div>}</div>}
      {a.citations.length > 0 && <div><Cites cites={a.citations} max={4} title={`Rows behind answer ${a.n}`} /></div>}
      {a.call && <div className="method">Method: {a.call.tool}({Object.entries(a.call.params).map(([k, v]) => `${k}=${v}`).join(', ')}) · {a.call.rows} rows · dataset version {a.datasetVersion} · {a.kind === 'answer' ? 'Unverified' : 'no figures'}</div>}
      {a.followUps && a.followUps.length > 0 && onChoice && <div className="row" style={{ marginTop: 8 }}><span className="small muted">Follow up:</span>{a.followUps.map((f) => <button key={f} className="chip plain" onClick={() => onChoice(f)}>{f}</button>)}</div>}
      <div className="row" style={{ marginTop: 10 }}>
        {canAct && a.kind === 'answer' && <Button small icon={<FilePlus size={14} />} onClick={async () => { try { const f = await findings.fromAnswer(caseId, threadId, a.n); nav(`/cases/${caseId}/findings/${f.id}`); } catch (e) { toast((e as ApiError).message); } }}>Add to findings</Button>}
        {canAct && a.kind !== 'clarify' && a.citations.length > 0 && <PinButton small caseId={caseId} card={{ kind: 'finding', title: `Answer ${threadId}/${a.n}`, lines: [a.lead.slice(0, 140)], citations: a.citations.slice(0, 300) }} />}
        {a.openAs && <Button small icon={<BarChart3 size={14} />} onClick={() => nav(a.openAs!)}>Open as analysis</Button>}
        {!frozen && <Link className="btn small text plain" style={{ color: 'var(--accent)' }} to={`/cases/${caseId}/assistant/${threadId}/answers/${a.n}`}>Permanent link</Link>}
        {!frozen && <Button small kind="text" icon={<Flag size={14} />} onClick={() => setFlag(true)}>{a.feedback ? 'Reported' : 'Report a wrong answer'}</Button>}
      </div>
      {flag && <FlagDialog onClose={() => setFlag(false)} onSend={async (t) => { await assistant.feedback(caseId, threadId, a.n, t); toast('Stored with the conversation for the AI quality review. No data leaves the server.'); }} />}
    </article>
  );
}
function FlagDialog({ onClose, onSend }: { onClose: () => void; onSend: (t: string) => Promise<void> }) {
  const [t, setT] = useState('');
  return <Dialog title="Report this answer as wrong?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!t.trim()} onClick={async () => { await onSend(t); onClose(); }}>Report answer</Button></>}><Field label="What is wrong" required id="fw"><textarea id="fw" className="input" value={t} onChange={(e) => setT(e.target.value)} /></Field></Dialog>;
}
