// D6 Rows as received: the operator columns and spelling unchanged, next to normalised values. Read-only.
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { evidence } from '../lib/api';
import { Button, CopyBtn, Load, PageHead, Tabs, useApi, KV } from '../components/ui';
import { fmtDateTime, fmtDuration, fmtMsisdn } from '../lib/format';
import { officerName } from '../lib/api';
import type { CallRecord, IpdrSession } from '../server/types';

export default function RowsAsReceived() {
  const { caseId = '', fileId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const row = sp.get('row') ? +sp.get('row')! : undefined;
  const [page, setPage] = useState(0);
  const [view, setView] = useState('side');
  const [go, setGo] = useState(String(row || ''));
  const [sel, setSel] = useState<number | null>(row || null);
  const q = useApi([caseId, 'rows', fileId, row, page], () => evidence.rows(caseId, fileId, page, row));
  useEffect(() => { if (row) { setSel(row); setTimeout(() => document.getElementById(`row-${row}`)?.scrollIntoView({ block: 'center' }), 200); } }, [row, q.data]);
  return (
    <Load q={q}>{(d) => {
      const cur = d.lines.find((l) => l.n === sel);
      const rec = cur?.rec as (CallRecord | IpdrSession | undefined);
      return (
        <>
          <PageHead title="Rows as received" sub={<>{d.f.id} {d.f.name} · cited as <span className="mono">{d.cite}</span> · SHA-256 <span className="mono">{d.f.sha256.slice(0, 10)}</span> · read-only</>} />
          <div className="row" style={{ marginBottom: 12 }}>
            <form className="row" onSubmit={(e) => { e.preventDefault(); if (+go >= 2) setSp({ row: go }); }}><label className="small" htmlFor="go">Go to row</label><input id="go" className="input mono" style={{ width: 110 }} value={go} onChange={(e) => setGo(e.target.value.replace(/\D/g, ''))} /><Button type="submit" onClick={() => +go >= 2 && setSp({ row: go })}>Go to row</Button></form>
            <span className="small muted">Header is row 1.</span>
          </div>
          <Tabs active={view} onChange={setView} items={[{ key: 'original', label: 'Original' }, { key: 'normalised', label: 'Normalised' }, { key: 'side', label: 'Side by side' }]} />
          <div className={sel ? 'with-panel' : ''}>
            <div className="tablewrap"><table className="t"><thead><tr><th><button>Row</button></th>{view !== 'normalised' && d.header.map((h) => <th key={h}><button>{h}</button></th>)}{view !== 'original' && ['Time IST', 'Other number', 'Type', 'Duration', 'Flags'].map((h) => <th key={h} style={{ background: 'var(--accent-7)' }}><button>{h}</button></th>)}</tr></thead><tbody>
              {d.lines.map((l) => { const r = l.rec as CallRecord | undefined; const s = l.rec as IpdrSession | undefined; return (
                <tr key={l.n} id={`row-${l.n}`} className={`click ${sel === l.n ? 'hl' : ''}`} onClick={() => setSel(l.n)}>
                  <td className="mono">{l.n}</td>
                  {view !== 'normalised' && l.cells.map((c, i) => <td key={i} className="mono small" style={{ whiteSpace: 'nowrap' }}>{c}</td>)}
                  {view !== 'original' && <>{r && 'call_type' in r ? <><td className="mono small">{r.start_ts ? fmtDateTime(r.start_ts, true) : 'invalid'}</td><td className="mono small">{fmtMsisdn(r.b_party)}</td><td className="small">{r.call_type}</td><td className="small">{fmtDuration(r.duration_s)}</td><td className="small">{r.flags.join(', ')}</td></> : s && 'public_ip' in s ? <><td className="nowrap small">{fmtDateTime(s.start_ts, true)}</td><td className="mono small">{s.public_ip}:{s.public_port}</td><td className="small">DATA</td><td className="small">{fmtDuration(Math.round((s.end_ts - s.start_ts) / 1000))}</td><td className="small">{s.flags.join(', ')}</td></> : <td colSpan={5} className="small muted">Reference row</td>}</>}
                </tr>); })}
            </tbody></table>
              <div className="pager"><span>Page {d.page + 1} of {d.pages}, 50 rows per page</span><span className="row"><Button small disabled={d.page === 0} onClick={() => { setSp({}); setPage(d.page - 1); }}>Previous page</Button><Button small disabled={d.page >= d.pages - 1} onClick={() => { setSp({}); setPage(d.page + 1); }}>Next page</Button></span></div>
            </div>
          </div>
          {cur && <aside className="sidepanel" aria-label="Selected row">
            <div className="sp-head"><h2>Row {cur.n}</h2><Button kind="text" small onClick={() => setSel(null)}>Close</Button></div>
            <div className="sp-body stack-sm">
              <div className="code noprompt">{cur.text}</div>
              <CopyBtn text={cur.text} label="Copy row" />
              {rec && 'flags' in rec && <><div className="label">Flags</div>{rec.flags.length ? rec.flags.map((f) => <div key={f} className="tag" style={{ marginRight: 4, display: 'inline-block' }}>{f}</div>) : <p className="small">None</p>}</>}
              {rec && 'decisions' in rec && rec.decisions.length > 0 && <><div className="label">Decisions</div>{rec.decisions.map((x, i) => <p key={i} className="small">{x.flag}: {x.choice}{x.corrected ? ` to ${x.corrected}` : ''}, {officerName(x.by)}, {fmtDateTime(x.at)}. {x.reason}</p>)}</>}
              {rec && 'record_id' in rec && <KV rows={[['Record', rec.record_id], ['Subject', rec.subject], ['Start (IST)', rec.start_ts ? fmtDateTime(rec.start_ts, true) : 'invalid'], ['Original date text', rec.raw_date || '']]} />}
            </div>
            {rec && 'record_id' in rec && <div className="sp-foot"><Link className="btn plain" to={`/cases/${caseId}/records/${rec.record_id}`}>Open in records explorer</Link></div>}
          </aside>}
        </>
      );
    }}</Load>
  );
}
