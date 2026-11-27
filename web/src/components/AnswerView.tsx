// One assistant answer: lead sentence, short details, citations, method line, actions. Identical in G2 and G3.
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FilePlus, BarChart3, Flag } from 'lucide-react';
import { assistant, findings, resolveCitations, towerArea, ApiError } from '../lib/api';
import { Button, Dialog, Field, Status, useToast } from './ui';
import { Cites, PinButton } from './evidence';
import { fmtDateTime, fmtMsisdn } from '../lib/format';
import type { Answer } from '../server/types';

/** Fixed answer structure: Answer, Key findings, Evidence, Why this data, Method, Limits, Status and actions. */
export function AnswerView({ caseId, threadId, a, canAct, onChoice, frozen }: { caseId: string; threadId: string; a: Answer; canAct: boolean; onChoice?: (c: string) => void; frozen?: boolean }) {
  const [more, setMore] = useState(false);
  const [flag, setFlag] = useState(false);
  const nav = useNavigate();
  const toast = useToast();
  const rows = a.details?.rows || [];
  const ev = useMemo(() => (a.kind === 'answer' ? resolveCitations(a.citations.slice(0, more ? 2000 : 10)) : []), [a, more]);
  const lang = a.lang === 'hi' ? 'hi' : 'en';
  return (
    <article className="answer enter" aria-label={`Answer ${a.n}`}>
      <div className="q" lang={lang}>{a.question}</div>
      <div className="row" style={{ marginBottom: 6 }}><Status s={a.kind === 'answer' ? 'Unverified' : a.kind === 'clarify' ? 'Question back' : a.kind === 'refuse' ? 'Facts only' : 'Cannot answer'} quiet={a.kind !== 'answer'} />{a.supervisor && <span className="tag">Supervisor query</span>}{a.fallback && <span className="tag">Template answer</span>}<span className="small muted">Answer {a.n} · {fmtDateTime(a.at)}</span></div>
      <p className="lead" lang={lang}>{a.lead}</p>
      {a.choices && <div className="row">{a.choices.map((c) => <button key={c} className="chip plain" disabled={!onChoice} onClick={() => onChoice?.(c)}>{c}</button>)}</div>}
      {a.helpRoute && <p><Link to={a.helpRoute.href}>{a.helpRoute.label}</Link></p>}
      {a.keyFindings && a.keyFindings.length > 0 && <><h4>Key findings</h4><ul className="kf">{a.keyFindings.map((k) => <li key={k.text}><span>{k.text}</span> <Cites cites={k.cites} title={k.text} /></li>)}</ul></>}
      {a.kind === 'refuse' && a.details && rows.length > 0 && <ResultTable cols={a.details.cols} rows={rows} />}
      {a.kind === 'answer' && a.citations.length > 0 && <>
        <h4>Evidence</h4>
        <div className="tablewrap"><table className="t"><thead><tr><th><button>Time (IST)</button></th><th><button>Subject</button></th><th><button>Type</button></th><th><button>Number or address</button></th><th><button>Tower</button></th><th><button>Source</button></th></tr></thead><tbody>
          {ev.map(({ c, r, s }, i) => <tr key={i}><td className="mono">{fmtDateTime((r || s)?.start_ts, true)}</td><td>{(r || s)?.subject || ''}</td><td>{r ? r.call_type : s ? `IPDR ${s.proto || ''}` : ''}</td><td className="mono">{r ? fmtMsisdn(r.b_party) : s ? `${s.public_ip}:${s.public_port}` : ''}</td><td>{r ? (towerArea(r.cell_first) || r.cell_first) : s?.cell}</td><td><Link className="cite plain" to={`/cases/${caseId}/evidence/${c.fileId}/preview?row=${c.row}`} title="Open the row as received">{c.fileId} : {c.row}</Link></td></tr>)}
        </tbody></table>{a.citations.length > 10 && <div className="pager"><span>{more ? `${a.citations.length} rows` : `10 of ${a.citations.length} rows`}</span><Button small kind="text" onClick={() => setMore(!more)}>{more ? 'Show 10' : `Show all ${a.citations.length} rows`}</Button></div>}</div>
      </>}
      {a.why && a.kind === 'answer' && <>
        <h4>Why this data</h4>
        <div className="kv small" style={{ maxWidth: 900 }}>
          <div>Datasets</div><div>{a.why.datasets.join('; ')}</div>
          <div>Filters</div><div>{a.why.filters.join('; ')}</div>
          <div>Why these</div><div>{a.why.fit}</div>
          <div>Left out</div><div>{a.why.excluded.join('; ')}</div>
        </div>
      </>}
      {a.call && <details className="method"><summary>Method</summary>
        <div className="methodline">{a.call.tool}({Object.entries(a.call.params).map(([k, v]) => `${k}=${v}`).join(', ')}) · {a.call.rows} rows used{a.scanned != null ? ` of ${a.scanned} scanned` : ''}{a.runMs != null ? ` · ${a.runMs} ms` : ''} · dataset version {a.datasetVersion} · model {a.model}</div>
        {a.kind !== 'refuse' && a.details && rows.length > 0 && <div style={{ marginTop: 8 }}><ResultTable cols={a.details.cols} rows={rows} /></div>}
      </details>}
      {a.limits && <p className="small muted" style={{ marginTop: 8 }}>Limits: {a.limits}</p>}
      {a.followUps && a.followUps.length > 0 && onChoice && <div className="row" style={{ marginTop: 8 }}><span className="small muted">Follow up:</span>{a.followUps.map((f) => <button key={f} className="chip plain" onClick={() => onChoice(f)}>{f}</button>)}</div>}
      <div className="row" style={{ marginTop: 12 }}>
        {canAct && a.kind !== 'clarify' && a.citations.length > 0 && <PinButton small caseId={caseId} card={{ kind: 'finding', title: `Answer ${threadId}/${a.n}`, lines: [a.lead.slice(0, 140)], citations: a.citations.slice(0, 300) }} />}
        {canAct && a.kind === 'answer' && <Button small icon={<FilePlus size={14} />} onClick={async () => { try { const f = await findings.fromAnswer(caseId, threadId, a.n); nav(`/cases/${caseId}/findings/${f.id}`); } catch (e) { toast((e as ApiError).message); } }}>Save finding draft</Button>}
        {a.openAs && <Button small icon={<BarChart3 size={14} />} onClick={() => nav(a.openAs!)}>Open as analysis</Button>}
        {!frozen && <Link className="btn small text plain" to={`/cases/${caseId}/assistant/${threadId}/answers/${a.n}`}>Permanent link</Link>}
        {!frozen && <Button small kind="text" icon={<Flag size={14} />} onClick={() => setFlag(true)}>{a.feedback ? 'Reported' : 'Report a wrong answer'}</Button>}
      </div>
      {flag && <FlagDialog onClose={() => setFlag(false)} onSend={async (t) => { await assistant.feedback(caseId, threadId, a.n, t); toast('Stored with the conversation for the AI quality review. No data leaves the server.'); }} />}
    </article>
  );
}
function ResultTable({ cols, rows }: { cols: string[]; rows: (string | number)[][] }) {
  const [all, setAll] = useState(false);
  return <div className="tablewrap"><table className="t"><thead><tr>{cols.map((c) => <th key={c}><button>{c}</button></th>)}</tr></thead><tbody>{rows.slice(0, all ? rows.length : 10).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={typeof v === 'number' ? 'num' : j === 0 && String(v).startsWith('+91') ? 'mono' : ''}>{v}</td>)}</tr>)}</tbody></table>{rows.length > 10 && <div className="pager"><Button small kind="text" onClick={() => setAll(!all)}>{all ? 'Show 10' : `Show all ${rows.length}`}</Button></div>}</div>;
}
function FlagDialog({ onClose, onSend }: { onClose: () => void; onSend: (t: string) => Promise<void> }) {
  const [t, setT] = useState('');
  return <Dialog title="Report this answer as wrong?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!t.trim()} onClick={async () => { await onSend(t); onClose(); }}>Report answer</Button></>}><Field label="What is wrong" required id="fw"><textarea id="fw" className="input" value={t} onChange={(e) => setT(e.target.value)} /></Field></Dialog>;
}
