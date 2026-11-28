// One assistant answer, identical in G2 and G3. Three levels: the answer, the ranked support, and collapsed detail.
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FilePlus, MessageSquare } from 'lucide-react';
import { assistant, findings, resolveCitations, towerArea, ApiError } from '../lib/api';
import { Button, Dialog, Field, MoreMenu, useToast } from './ui';
import { Cites, PinButton } from './evidence';
import { fmtDateTime, fmtInt, fmtMsisdn, fmtWhen } from '../lib/format';
import type { Answer } from '../server/types';
import { AskChart } from '../viz/AskChart';

/** Figures for the one row under the answer: the first result row's counts and durations. */
function figuresOf(a: Answer): { v: string; l: string }[] {
  const d = a.details; if (!d || !d.rows.length || a.kind !== 'answer') return [];
  const r = d.rows[0];
  return d.cols.map((c, i) => ({ c, v: r[i] })).slice(1).filter(({ c, v }) => !/label|number|subject|tower|area|first|last|time \(ist\)/i.test(c) && v !== '' && v != null && (typeof v === 'number' ? v < 1e8 : /^(\d+ h)?( ?\d+ min)?( ?\d+ s)?$/.test(String(v)) && /\d/.test(String(v))))
    // per-subject counts show every subject (UI review, bug 8); other figures up to three. Codes keep their capitals.
    .slice(0, d.cols.filter((c) => /^(S\d|N\d|V)$/.test(c)).length >= 3 ? 8 : 3)
    .map(({ c, v }) => ({ v: typeof v === 'number' ? fmtInt(v) : String(v), l: ({ out: 'outgoing', in: 'incoming' } as Record<string, string>)[c.toLowerCase()] || (/^(S\d|N\d|V|[A-E])$/.test(c) ? `subject ${c}` : c.toLowerCase()) }));
}
/** The ranked list under the answer: rows 2 to 5 of the result, with a bar on the first count column. */
function rankOf(a: Answer): { label: string; value: number; text: string }[] {
  const d = a.details; if (!d || d.rows.length < 2 || a.kind !== 'answer') return [];
  const k = d.cols.findIndex((c, i) => i > 0 && typeof d.rows[0][i] === 'number');
  if (k < 0) return [];
  return d.rows.slice(1, 5).map((r) => ({ label: String(r[0]), value: Number(r[k]) || 0, text: `${fmtInt(Number(r[k]) || 0)} ${d.cols[k].toLowerCase()}` }));
}
/** Who picked the tool, in the answer header. */
const chooserNote = (a: Answer) => a.chosenBy === 'model' ? ` · Tool chosen by the local model${a.routeMs ? ` in ${(a.routeMs / 1000).toFixed(1)} s` : ''}` : a.chosenBy === 'parser' ? ' · Tool chosen by the rule-based parser' : a.chosenBy === 'guard' ? ' · Safety guard' : '';
const isId = (s: string) => /^\+?\d[\d ]{6,}$|^\d{1,3}(\.\d{1,3}){3}/.test(s);

/** Fixed answer structure (v3.1 section 1.3). Level 1: the answer sentence and one row of figures. Level 2: the ranked
 * list or key findings. Level 3, collapsed: Evidence, Why this data, Method and limits. */
export function AnswerView({ caseId, threadId, a, canAct, onChoice, frozen, showQuestion }: { caseId: string; threadId: string; a: Answer; canAct: boolean; onChoice?: (c: string) => void; frozen?: boolean; showQuestion?: boolean }) {
  const [more, setMore] = useState(false);
  const [evOpen, setEvOpen] = useState(false);
  const [flag, setFlag] = useState(false);
  const nav = useNavigate();
  const toast = useToast();
  const rows = a.details?.rows || [];
  const ev = useMemo(() => (a.kind === 'answer' && evOpen ? resolveCitations(a.citations.slice(0, more ? 2000 : 10)) : []), [a, more, evOpen]);
  const lang = a.lang === 'hi' ? 'hi' : 'en';
  const figs = figuresOf(a);
  const rank = rankOf(a);
  const max = Math.max(1, ...rank.map((r) => r.value));
  const kf = a.keyFindings || [];
  // A long sentence that only lists what the key findings already show is cut to its first clause.
  const first = a.lead.match(/^.*?\.(?=\s|$)/)?.[0] || a.lead;
  const detailed = kf.length >= 2 || (a.details?.rows.length ?? 0) >= 2;
  const lead = a.lead.length <= 140 || !detailed ? a.lead : first.length < a.lead.length - 1 && first.length > 12 ? first : / :|: /.test(a.lead) ? a.lead.split(/: /)[0] + '.' : a.lead;
  const status = a.kind === 'answer' ? 'Unverified' : a.kind === 'clarify' ? 'Question back' : a.kind === 'refuse' ? 'Facts only' : 'Cannot answer';
  const saveDraft = async () => { try { const f = await findings.fromAnswer(caseId, threadId, a.n); nav(`/cases/${caseId}/findings/${f.id}`); } catch (e) { toast((e as ApiError).message); } };
  const whyPreview = a.why ? [`${a.why.datasets.filter((x) => !/^Case dataset/.test(x)).length} files`, a.why.filters.join('; ')].filter(Boolean).join(', ') : '';
  return (
    <article className="answer enter" aria-label={`Answer ${a.n}`}>
      <div className="ahead">
        <span className="row" style={{ gap: 8 }}>
          <span className={`tag ${a.kind === 'answer' ? 'acc' : ''}`}>{status}</span>
          <span className="eyebrow" style={{ margin: 0 }}>Answer {a.n} · {fmtWhen(a.at)}{a.supervisor ? ' · Supervisor' : ''}{a.fallback ? ' · Template' : ''}{chooserNote(a)}</span>
        </span>
        <span className="row" style={{ gap: 8 }}>
          {canAct && a.kind === 'answer' && <Button small onClick={saveDraft}>Verify</Button>}
          <MoreMenu label={`More actions for answer ${a.n}`} items={[
            ...(a.openAs ? [{ label: 'Open as analysis', onClick: () => nav(a.openAs!) }] : []),
            ...(!frozen ? [{ label: 'Permanent link', onClick: () => nav(`/cases/${caseId}/assistant/${threadId}/answers/${a.n}`) }, { label: a.feedback ? 'Reported as wrong' : 'Report a wrong answer', onClick: () => setFlag(true) }] : []),
          ]} />
        </span>
      </div>
      {showQuestion && <p className="aq" lang={lang}>{a.question}</p>}
      <p className="alead" lang={lang} title={lead !== a.lead ? a.lead : undefined}>{lead}</p>
      {figs.length > 0 && <div className="afigs">{figs.map((f) => <div key={f.l}><span className="n">{f.v}</span><span className="l">{f.l}</span></div>)}</div>}
      {a.chart && a.kind === 'answer' && <AskChart c={a.chart} caseId={caseId} canAct={canAct && !frozen} />}
      {a.choices && <div className="row">{a.choices.map((c) => <button key={c} className="chip plain" disabled={!onChoice} onClick={() => onChoice?.(c)}>{c}</button>)}</div>}
      {a.helpRoute && <p><Link to={a.helpRoute.href}>{a.helpRoute.label}</Link></p>}
      {rank.length > 0 ? (
        <section className="arank" aria-label="Next in the result">
          <h3 className="l2">Next in the result</h3>
          <ol>{rank.map((r, i) => <li key={i}><span className="rk">{i + 2}</span><span className={isId(r.label) ? 'mono' : ''}>{r.label}</span><span className="tx">{r.text}</span><span className="bar"><span style={{ width: `${(r.value / max) * 100}%` }} /></span></li>)}</ol>
        </section>
      ) : kf.length > 0 && (
        <section className="arank" aria-label="Key findings">
          <h3 className="l2">Key findings</h3>
          <ol className="kf">{kf.map((k, i) => <li key={k.text}><span className="rk">{i + 1}</span><span className="grow">{k.text}</span> <Cites cites={k.cites} title={k.text} /></li>)}</ol>
        </section>
      )}
      {a.kind === 'refuse' && a.details && rows.length > 0 && <ResultTable cols={a.details.cols} rows={rows} />}
      <div className="alevel3">
        {a.kind === 'answer' && a.citations.length > 0 && <details className="more" onToggle={(e) => setEvOpen((e.target as HTMLDetailsElement).open)}><summary>Evidence · {fmtInt(a.citations.length)} rows</summary>
          {evOpen && <div className="tablewrap"><table className="t"><thead><tr><th>Time (IST)</th><th>Subject</th><th>Type</th><th>Number or address</th><th>Tower</th><th>Source</th></tr></thead><tbody>
            {ev.map(({ c, r, s }, i) => <tr key={i}><td className="nowrap">{fmtDateTime((r || s)?.start_ts, true)}</td><td>{(r || s)?.subject || ''}</td><td>{r ? r.call_type : s ? `IPDR ${s.proto || ''}` : ''}</td><td className="mono">{r ? fmtMsisdn(r.b_party) : s ? `${s.public_ip}:${s.public_port}` : ''}</td><td>{r ? (towerArea(r.cell_first) || r.cell_first) : s?.cell}</td><td><Link className="cite plain" to={`/cases/${caseId}/evidence/${c.fileId}/preview?row=${c.row}`} title="Open the row as received">{c.fileId} : {c.row}</Link></td></tr>)}
          </tbody></table>{a.citations.length > 10 && <div className="pager"><span>{more ? `${a.citations.length} rows` : `10 of ${a.citations.length} rows`}</span><Button small kind="text" onClick={() => setMore(!more)}>{more ? 'Show 10' : `Show all ${a.citations.length} rows`}</Button></div>}</div>}
        </details>}
        {a.why && a.kind === 'answer' && <details className="more"><summary>Why this data<span className="preview"> · {whyPreview}</span></summary>
          <div className="kv small" style={{ maxWidth: 900 }}>
            <div>Datasets</div><div>{a.why.datasets.join('; ')}</div>
            <div>Filters</div><div>{a.why.filters.join('; ')}</div>
            <div>Why these</div><div>{a.why.fit}</div>
            <div>Left out</div><div>{a.why.excluded.join('; ')}</div>
          </div>
        </details>}
        {(a.call || a.limits) && <details className="more"><summary>Method and limits</summary>
          {a.call && <div className="methodline">{a.call.tool}({Object.entries(a.call.params).map(([k, v]) => `${k}=${v}`).join(', ')}) · {a.call.rows} rows used{a.scanned != null ? ` of ${a.scanned} scanned` : ''}{a.runMs != null ? ` · ${a.runMs} ms` : ''} · dataset version {a.datasetVersion} · model {a.model}</div>}
          {a.limits && <p className="small muted">Limits: {a.limits}</p>}
          {a.kind !== 'refuse' && a.details && rows.length > 0 && <div style={{ marginTop: 8 }}><ResultTable cols={a.details.cols} rows={rows} /></div>}
        </details>}
      </div>
      {a.followUps && a.followUps.length > 0 && onChoice && <div className="row" style={{ marginTop: 12 }}><span className="small muted">Follow up:</span>{a.followUps.map((f) => <button key={f} className="chip plain" onClick={() => onChoice(f)}>{f}</button>)}</div>}
      <div className="row" style={{ marginTop: 16 }}>
        {canAct && a.kind !== 'clarify' && a.citations.length > 0 && <PinButton small caseId={caseId} card={{ kind: 'finding', title: `Answer ${threadId}/${a.n}`, lines: [a.lead.slice(0, 140)], citations: a.citations.slice(0, 300) }} />}
        {canAct && a.kind === 'answer' && <Button small icon={<FilePlus size={14} />} onClick={saveDraft}>Save as finding draft</Button>}
        {!frozen && onChoice && <Button small kind="text" icon={<MessageSquare size={14} />} onClick={() => document.getElementById('askq')?.focus()}>Ask a follow up</Button>}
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
