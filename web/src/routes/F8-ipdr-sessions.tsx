// F8 IPDR sessions and IP attribution. Shared (CGNAT) addresses are never treated as one person.
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { analysis } from '../lib/api';
import { Banner, Bars, Button, Field, Load, PageHead, Table, useApi, Empty } from '../components/ui';
import { Cites, Num, PinButton, citesOf } from '../components/evidence';
import { fmtBytes, fmtDateTime, fmtMsisdn, ist, fmtDuration } from '../lib/format';
import { useSession } from '../shells/session';

function parseTime(s: string, zone: string): number | null {
  const m = s.trim().match(/(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?\s*(Z|[+-]\d{2}:?\d{2})?/);
  if (!m) return null;
  let t = ist(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0));
  const z = m[7] || (zone === 'UTC' ? 'Z' : zone === 'IST' ? '+05:30' : '');
  if (!z) return null;
  if (z === 'Z') t += 5.5 * 3600000; else { const sign = z[0] === '-' ? -1 : 1; const [hh, mm] = z.slice(1).replace(':', '').match(/(\d{2})(\d{2})/)!.slice(1).map(Number); t += (5.5 * 3600000) - sign * (hh * 3600000 + mm * 60000); }
  return t;
}
export default function Ipdr() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const ip = sp.get('ip') || '', port = sp.get('port') ? +sp.get('port')! : undefined, t = sp.get('t') ? +sp.get('t')! : undefined;
  const q = useApi([caseId, 'ipdr', ip, port, t], () => analysis.ipdr(caseId, { ip: ip || undefined, port, t }));
  const [fIp, setFIp] = useState(ip || '49.36.112.12'), [fPort, setFPort] = useState(port ? String(port) : '40112'), [fT, setFT] = useState(sp.get('traw') || '2026-10-23T15:44:05Z'), [zone, setZone] = useState('auto');
  const [err, setErr] = useState<string | null>(null);
  const nav = useNavigate();
  const s = useSession();
  const find = () => {
    let tt: number | null | undefined = undefined;
    if (fT.trim()) { tt = parseTime(fT, zone); if (tt == null) { setErr('The time zone of this time cannot be detected. Choose UTC or IST.'); return; } }
    setErr(null);
    const n = new URLSearchParams(); if (fIp) n.set('ip', fIp); if (fPort) n.set('port', fPort); if (tt != null) { n.set('t', String(tt)); n.set('traw', fT); }
    setSp(n);
  };
  return (
    <Load q={q}>{(d) => {
      const subs = [...new Set(d.match.map((x) => x.msisdn))];
      return (
        <>
          <PageHead title="IPDR sessions and IP attribution" sub="Which subscriber used a public IP and port at a time. All three are recommended; a shared address alone does not identify one person." />
          {d.all.length === 0 ? <Empty text="This case has no IPDR file." /> : <>
            <section className="panel" style={{ marginBottom: 16 }}>
              <div className="formgrid" style={{ gridTemplateColumns: '1fr 140px 1fr 160px' }}>
                <Field label="Public IP" id="ip"><input id="ip" className="input mono" value={fIp} onChange={(e) => setFIp(e.target.value)} /></Field>
                <Field label="Port" id="pt"><input id="pt" className="input mono" value={fPort} onChange={(e) => setFPort(e.target.value.replace(/\D/g, ''))} /></Field>
                <Field label="Time from the platform reply" id="tm" help="Formats such as 2026-10-23T15:44:05Z are converted to IST." error={err}><input id="tm" className="input mono" value={fT} onChange={(e) => setFT(e.target.value)} /></Field>
                <Field label="Time zone" id="tz"><select id="tz" className="input" value={zone} onChange={(e) => setZone(e.target.value)}><option value="auto">Detect from text</option><option value="UTC">UTC</option><option value="IST">IST</option></select></Field>
              </div>
              <Button kind="primary" onClick={find}>Find session</Button> <span className="small muted">A 60 second tolerance is applied.</span>
            </section>
            {(ip || t) && <section className="panel enter" style={{ marginBottom: 16 }}>
              {d.match.length === 0 ? <p><strong>No session matches.</strong> Check the time zone and port.</p> : d.match.length === 1 || (port && t) ? (
                <><p style={{ fontSize: 18 }}>{fmtMsisdn(d.match[0].msisdn)} used {d.match[0].public_ip} port {d.match[0].public_port} from {fmtDateTime(d.match[0].start_ts, true)} to {fmtDateTime(d.match[0].end_ts, true)} IST{t ? `, which covers ${fmtDateTime(t, true)} IST` : ''}. <Cites cites={citesOf(d.match)} /></p>
                  <div className="row">{s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' && <PinButton caseId={caseId} card={{ kind: 'device', title: `IP ${d.match[0].public_ip}:${d.match[0].public_port}`, lines: [`${fmtMsisdn(d.match[0].msisdn)}`, fmtDateTime(d.match[0].start_ts, true)], citations: citesOf(d.match) }} label="Pin attribution to board" />}<Button onClick={() => nav(`/cases/${caseId}/records/${d.match[0].session_id}`)}>Open session record</Button></div></>
              ) : <Banner>{d.match.length} sessions match {ip}{port ? ` port ${port}` : ''}. This is a shared (CGNAT) address; {subs.length} subscriber{subs.length === 1 ? '' : 's'} in the case data: {subs.map(fmtMsisdn).join(', ')}. Add port and time to narrow to one session.</Banner>}
            </section>}
            <div className="grid">
              <section className="span-4 panel"><h2 style={{ marginBottom: 8 }}>Destinations (indicative)</h2><Bars rows={d.dest.map((x) => ({ key: x.label, label: x.label, value: x.sessions.length }))} /><p className="small muted" style={{ marginTop: 8 }}>Labels come from the reference list of IP ranges and are indicative only.</p></section>
              <section className="span-8"><Table rows={d.match.length && (ip || t) ? d.match : d.all} rowKey={(x) => x.session_id} onRow={(x) => nav(`/cases/${caseId}/records/${x.session_id}`)} defaultSort={{ key: 'start', dir: 'asc' }} cols={[
                { key: 'start', label: 'Start (IST)', get: (x) => x.start_ts, render: (x) => <span className="mono small">{fmtDateTime(x.start_ts, true)}</span> },
                { key: 'dur', label: 'Length', num: true, get: (x) => x.end_ts - x.start_ts, render: (x) => fmtDuration(Math.round((x.end_ts - x.start_ts) / 1000)) },
                { key: 'msisdn', label: 'Subscriber', get: (x) => x.msisdn, render: (x) => <Num caseId={caseId} n={x.msisdn} /> },
                { key: 'pub', label: 'Public IP:port', get: (x) => x.public_ip + x.public_port, render: (x) => <span className="mono small">{x.public_ip}:{x.public_port}</span> },
                { key: 'dest', label: 'Destination', get: (x) => x.service_hint || x.dest_ip, render: (x) => <span className="small">{x.service_hint || x.dest_ip}</span> },
                { key: 'bytes', label: 'Down', num: true, get: (x) => x.bytes_down, render: (x) => fmtBytes(x.bytes_down) },
              ]} /></section>
            </div>
          </>}
        </>
      );
    }}</Load>
  );
}
