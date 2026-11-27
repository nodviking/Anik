// L3 IP address lookup: shared addresses need port and time to attribute.
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { lookup } from '../lib/api';
import { Banner, Button, Field, Load, PageHead, Table, useApi } from '../components/ui';
import { fmtDateTime, fmtMsisdn, fromInputDateTime, toInputDateTime, ist } from '../lib/format';

export default function IpLookup() {
  const { ip = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const port = sp.get('port') ? +sp.get('port')! : undefined, t = sp.get('t') ? +sp.get('t')! : undefined;
  const q = useApi(['lookup-ip', ip, port, t], () => lookup.ip(ip, port, t));
  const [fp, setFp] = useState(port ? String(port) : ''), [ft, setFt] = useState(t ? toInputDateTime(t) : toInputDateTime(ist(2026, 10, 23, 21, 14)));
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title={`IP address lookup ${ip}`} sub="IPDR sessions across cases you may see." />
        <Banner>Public addresses are shared by many subscribers (CGNAT). An IP alone never identifies one person; port and time are needed.</Banner>
        <section className="panel" style={{ marginBottom: 16 }}><div className="row"><Field label="Port" id="lp"><input id="lp" className="input mono" style={{ width: 120 }} value={fp} onChange={(e) => setFp(e.target.value.replace(/\D/g, ''))} /></Field><Field label="Time (IST)" id="lt"><input id="lt" type="datetime-local" step="1" className="input" value={ft} onChange={(e) => setFt(e.target.value)} /></Field><Button kind="primary" onClick={() => { const n: Record<string, string> = {}; if (fp) n.port = fp; const tt = fromInputDateTime(ft); if (tt) n.t = String(tt); setSp(n); }}>Narrow down</Button></div></section>
        <p>{d.total} matching session{d.total === 1 ? '' : 's'}{port || t ? ' with the port and time given (60 second tolerance)' : ''}.</p>
        <div className="stack">{d.groups.map((g) => <section key={g.caseId} className="panel">{g.visible ? <><div className="panel-head"><h2 className="mono">{g.caseId}</h2><Link to={`/cases/${g.caseId}/analysis/ipdr?ip=${ip}${port ? '&port=' + port : ''}${t ? '&t=' + t : ''}`}>Open in case</Link></div><ul>{g.subs.map(([m, n]) => <li key={m}><span className="mono">{fmtMsisdn(m)}</span>: {n} sessions</li>)}</ul></> : <p className="muted">A restricted case holds sessions on this address. Only the count is shown.</p>}</section>)}</div>
        {d.sample.length > 0 && <div style={{ marginTop: 16 }}><Table rows={d.sample} rowKey={(s) => s.session_id} defaultSort={{ key: 's', dir: 'asc' }} cols={[{ key: 's', label: 'Start (IST)', get: (s) => s.start_ts, render: (s) => <span className="nowrap small">{fmtDateTime(s.start_ts, true)}</span> }, { key: 'p', label: 'Port', num: true, get: (s) => s.public_port }, { key: 'm', label: 'Subscriber', get: (s) => s.msisdn, render: (s) => <span className="mono">{fmtMsisdn(s.msisdn)}</span> }, { key: 'd', label: 'Destination', get: (s) => s.service_hint || s.dest_ip }]} /></div>}
      </>
    )}</Load>
  );
}
