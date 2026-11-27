// E2 Record detail
import { Link, useNavigate, useParams } from 'react-router-dom';
import { NotebookPen } from 'lucide-react';
import { records, notes } from '../lib/api';
import { Button, KV, Load, PageHead, useApi } from '../components/ui';
import { Cites, citesOf, Imei, Num, PinButton, Subj, TowerLink } from '../components/evidence';
import { fmtDateTime, fmtDuration, fmtMsisdn, fmtBytes } from '../lib/format';
import { useSession } from '../shells/session';

export default function RecordDetail() {
  const { caseId = '', recordId = '' } = useParams();
  const q = useApi([caseId, 'record', recordId], () => records.get(caseId, recordId));
  const nav = useNavigate();
  const s = useSession();
  return (
    <Load q={q}>{(d) => {
      const r = d.r, ss = d.s;
      return (
        <>
          <PageHead back={{ to: `/cases/${caseId}/records`, label: 'Records' }} title={`Record ${recordId}`} sub={r ? `${r.call_type} between ${fmtMsisdn(r.a_party)} and ${fmtMsisdn(r.b_party)}` : `Data session of ${fmtMsisdn(ss!.msisdn)}`} actions={<>
            <Link className="btn plain" to={`/cases/${caseId}/evidence/${d.f.id}/preview?row=${(r || ss)!.row_no}`}>Open original row</Link>
            {!s?.roles.includes('AU') && d.mode === 'edit' && <Button icon={<NotebookPen size={16} />} onClick={async () => { const n = await notes.save(caseId, null, `Cited record ${recordId}: @${d.cite} #${(r || ss)!.row_no}`, citesOf([(r || ss)!] as never)); nav(`/cases/${caseId}/notes#${n.id}`); }}>Cite in note</Button>}
            {s?.roles.some((x) => x === 'IO' || x === 'AN') && d.mode === 'edit' && <PinButton caseId={caseId} card={{ kind: 'record', title: `Record ${recordId}`, lines: r ? [`${r.subject} ${r.call_type} ${fmtMsisdn(r.b_party)}`, fmtDateTime(r.start_ts)] : [`${ss!.public_ip}:${ss!.public_port}`, fmtDateTime(ss!.start_ts)], citations: citesOf([(r || ss)!] as never) }} />}
          </>} />
          <div className="grid">
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>Fields</h2>
              {r && <KV rows={[['Subject', <Subj caseId={caseId} l={r.subject} />], ['Target (A-party)', <Num caseId={caseId} n={r.a_party} />], ['Other number (B-party)', <Num caseId={caseId} n={r.b_party} />], ['Type', r.call_type], ['Start (IST)', <span className="nowrap">{fmtDateTime(r.start_ts, true)}</span>], ['Duration', fmtDuration(r.duration_s)], ['First cell', <TowerLink caseId={caseId} cell={r.cell_first} />], ['IMEI', <Imei caseId={caseId} imei={r.imei} />], ['IMSI', <span className="mono">{r.imsi}</span>], ['Roaming circle', r.roaming_circle || ''], ['Dataset version', r.dataset_version], ['Flags', r.flags.join(', ') || 'None'], ['Source zone', r.source_zone]]} />}
              {ss && <KV rows={[['Subscriber', <Num caseId={caseId} n={ss.msisdn} />], ['Public IP and port', <span className="mono">{ss.public_ip}:{ss.public_port}</span>], ['Private IP', <span className="mono">{ss.private_ip}</span>], ['Destination', <span className="mono">{ss.dest_ip}:{ss.dest_port}</span>], ['Destination label', ss.service_hint || 'None (indicative only)'], ['Start', fmtDateTime(ss.start_ts, true)], ['End', fmtDateTime(ss.end_ts, true)], ['Volume', `${fmtBytes(ss.bytes_up)} up, ${fmtBytes(ss.bytes_down)} down`], ['Cell', ss.cell]]} />}
            </section>
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>Source row</h2>
              <div className="code noprompt">{(r || ss)!.row_text}</div>
              <KV rows={[['File', <Link to={`/cases/${caseId}/evidence/${d.f.id}`}>{d.f.id} {d.f.name}</Link>], ['Row number', (r || ss)!.row_no], ['Citation', <Cites cites={citesOf([(r || ss)!] as never)} />], ['File SHA-256', <span className="mono small" style={{ wordBreak: 'break-all' }}>{d.f.sha256}</span>]]} />
            </section>
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>Where this record is used</h2>
              <ul className="small">{d.usedIn.findings.map((f) => <li key={f.id}>Finding <Link to={`/cases/${caseId}/findings/${f.id}`}>{f.id}</Link></li>)}{d.usedIn.answers.map((a) => <li key={a.thread + a.n}>Answer <Link to={`/cases/${caseId}/assistant/${a.thread}/answers/${a.n}`}>{a.thread}/{a.n}</Link>: {a.q}</li>)}{d.usedIn.boards.map((b) => <li key={b.id}>Board <Link to={`/cases/${caseId}/boards/${b.id}`}>{b.id}</Link></li>)}{d.usedIn.reports.map((x) => <li key={x.id}>Report <Link to={`/cases/${caseId}/reports/${x.id}`}>{x.id}</Link></li>)}</ul>
              {!d.usedIn.findings.length && !d.usedIn.answers.length && !d.usedIn.boards.length && !d.usedIn.reports.length && <p className="muted">Not cited anywhere yet.</p>}
            </section>
            {d.context.length > 0 && <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>Records just before and after</h2>
              <table className="t"><tbody>{d.context.map((c) => <tr key={c.record_id} className={`click ${c.record_id === recordId ? 'hl' : ''}`} onClick={() => nav(`/cases/${caseId}/records/${c.record_id}`)}><td className="nowrap small">{fmtDateTime(c.start_ts)}</td><td>{c.call_type}</td><td className="mono small">{fmtMsisdn(c.b_party)}</td><td className="small">{fmtDuration(c.duration_s)}</td></tr>)}</tbody></table>
            </section>}
          </div>
        </>
      );
    }}</Load>
  );
}
