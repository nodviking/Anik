// F7 Handset and SIM changes, with the records before and after.
import { Link, useParams } from 'react-router-dom';
import { analysis } from '../lib/api';
import { Load, PageHead, useApi, Empty } from '../components/ui';
import { Cites, Imei, Num, PinButton, citesOf, Subj } from '../components/evidence';
import { fmtDate, fmtDateTime, fmtDuration } from '../lib/format';
import { useSession } from '../shells/session';

export default function DeviceChanges() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'devices'], () => analysis.devices(caseId));
  const s = useSession();
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Handset and SIM changes" sub="A change is reported only when at least one record supports each side. Single malformed values are listed separately." />
        {d.changes.length === 0 ? <Empty text="No handset or SIM changes in the records." /> : <div className="stack">{d.changes.map((c, i) => {
          const total = c.beforeCount + c.afterCount;
          return (
            <section key={i} className="panel enter">
              <div className="panel-head"><h2><Subj caseId={caseId} l={c.subject} /> {c.kind} at {fmtDateTime(c.at)}</h2><span className="row">
                {c.kind === 'Handset change' && <Link to={`/cases/${caseId}/devices/${c.to}`}>Open device</Link>}
                {c.kind === 'Handset change' && s?.roles.includes('IO') && <Link className="btn small plain" to={`/requisitions/new?case=${caseId}&imei=${c.to}`}>Draft requisition for new IMEI</Link>}
                {s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' && <PinButton small caseId={caseId} card={{ kind: 'device', title: c.kind, lines: [`${c.subject}: ${c.from} to ${c.to}`, fmtDateTime(c.at)], citations: citesOf([c.before, c.after]), ref: c.to }} />}
              </span></div>
              <div className="grid">
                <div className="span-6"><div className="label">Last record before</div><p className="mono small">{fmtDateTime(c.before.start_ts, true)} · {c.kind === 'Handset change' ? <Imei caseId={caseId} imei={c.from} /> : c.from} · {c.before.call_type} <Num caseId={caseId} n={c.before.b_party} /></p><Cites cites={citesOf([c.before])} /></div>
                <div className="span-6"><div className="label">First record after</div><p className="mono small">{fmtDateTime(c.after.start_ts, true)} · {c.kind === 'Handset change' ? <Imei caseId={caseId} imei={c.to} /> : c.to} · {c.after.call_type} <Num caseId={caseId} n={c.after.b_party} /></p><Cites cites={citesOf([c.after])} /></div>
              </div>
              <svg viewBox="0 0 900 50" width="100%" role="img" aria-label="Usage of old and new" style={{ marginTop: 12 }}>
                <rect x="0" y="8" width={(c.beforeCount / total) * 900} height="16" fill="rgba(22,22,22,.35)" /><rect x={(c.beforeCount / total) * 900} y="8" width={(c.afterCount / total) * 900} height="16" fill="#7a1630" />
                <text x="4" y="42" fontSize="12" fontFamily="JetBrains Mono">old {c.from}: {c.beforeCount} records</text><text x="896" y="42" fontSize="12" fontFamily="JetBrains Mono" textAnchor="end">new {c.to}: {c.afterCount} records</text>
              </svg>
              <details style={{ marginTop: 8 }}><summary>Records around the change</summary><table className="t"><tbody>{d.around[i].map((r) => <tr key={r.record_id} className={r.record_id === c.after.record_id ? 'hl' : ''}><td className="mono small">{fmtDateTime(r.start_ts)}</td><td>{r.call_type}</td><td><Num caseId={caseId} n={r.b_party} /></td><td className="small">{fmtDuration(r.duration_s)}</td><td className="mono small">{c.kind === 'Handset change' ? r.imei : r.imsi}</td></tr>)}</tbody></table></details>
            </section>
          );
        })}</div>}
        <section className="panel" style={{ marginTop: 24 }}><h2 style={{ marginBottom: 8 }}>Possible data errors</h2>{d.possibleErrors.length === 0 ? <p className="muted">No single malformed IMEI values.</p> : <ul>{d.possibleErrors.map((r) => <li key={r.record_id} className="small mono">{fmtDate(r.start_ts)} {r.imei} <Cites cites={citesOf([r])} /></li>)}</ul>}</section>
      </>
    )}</Load>
  );
}
