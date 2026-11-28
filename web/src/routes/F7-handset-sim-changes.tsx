// F7 Handset and SIM changes, with the records before and after.
import { Link, useParams } from 'react-router-dom';
import { ps03, analysis } from '../lib/api';
import { Load, PageHead, useApi, Empty } from '../components/ui';
import { UnitCheck } from '../components/UnitCheck';
import { Cites, Imei, Num, PinButton, citesOf, Subj } from '../components/evidence';
import { fmtDate, fmtDateTime, fmtDuration } from '../lib/format';
import { useSession } from '../shells/session';
import { EnrichLine, useEnrichment } from '../components/Enrich';

export default function DeviceChanges() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'devices'], () => analysis.devices(caseId));
  const s = useSession();
  const enr = useEnrichment(caseId);
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Handset and SIM changes" sub="Handsets matched on 14 digit IMEI across CDRs by number and by IMEI." />
        <SimChanges caseId={caseId} />
        <h2 className="gap24" style={{ marginBottom: 12 }}>Handset changes on one SIM</h2>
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
                <div className="span-6"><div className="label">Last record before</div><p className="nowrap small">{fmtDateTime(c.before.start_ts, true)} · {c.kind === 'Handset change' ? <Imei caseId={caseId} imei={c.from} /> : c.from} · {c.before.call_type} <Num caseId={caseId} n={c.before.b_party} /></p><Cites cites={citesOf([c.before])} /></div>
                <div className="span-6"><div className="label">First record after</div><p className="nowrap small">{fmtDateTime(c.after.start_ts, true)} · {c.kind === 'Handset change' ? <Imei caseId={caseId} imei={c.to} /> : c.to} · {c.after.call_type} <Num caseId={caseId} n={c.after.b_party} /></p><Cites cites={citesOf([c.after])} /></div>
              </div>
              <svg viewBox="0 0 900 50" width="100%" role="img" aria-label="Usage of old and new" style={{ marginTop: 14 }}>
                <rect x="0" y="8" width="900" height="16" rx="8" fill="var(--surface-2)" />
                <rect x="0" y="8" width={(c.beforeCount / total) * 900} height="16" rx="8" fill="var(--border-strong)" />
                <rect x={(c.beforeCount / total) * 900} y="8" width={(c.afterCount / total) * 900} height="16" rx="8" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2" />
                <text x="4" y="42" fontSize="12" fontFamily="var(--mono)" fill="var(--ink-2)">old {c.from}: {c.beforeCount} records</text>
                <text x="896" y="42" fontSize="12" fontFamily="var(--mono)" fill="var(--accent-ink)" fontWeight="600" textAnchor="end">new {c.to}: {c.afterCount} records</text>
              </svg>
              {c.kind === 'Handset change' && <EnrichLine e={enr} imeis={[c.from, c.to]} />}
              <details style={{ marginTop: 8 }}><summary>Records around the change</summary><table className="t"><tbody>{d.around[i].map((r) => <tr key={r.record_id} className={r.record_id === c.after.record_id ? 'hl' : ''}><td className="nowrap small">{fmtDateTime(r.start_ts)}</td><td>{r.call_type}</td><td><Num caseId={caseId} n={r.b_party} /></td><td className="small">{fmtDuration(r.duration_s)}</td><td className="mono small">{c.kind === 'Handset change' ? r.imei : r.imsi}</td></tr>)}</tbody></table></details>
            </section>
          );
        })}</div>}
        <section className="panel" style={{ marginTop: 24 }}><h2 style={{ marginBottom: 8 }}>Possible data errors</h2>{d.possibleErrors.length === 0 ? <p className="muted">No single malformed IMEI values.</p> : <ul>{d.possibleErrors.map((r) => <li key={r.record_id} className="small mono">{fmtDate(r.start_ts)} {r.imei} <Cites cites={citesOf([r])} /></li>)}</ul>}</section>
      </>
    )}</Load>
  );
}

function SimChanges({ caseId }: { caseId: string }) {
  const q = useApi([caseId, 'sims'], () => ps03.sims(caseId));
  if (!q.data || q.data.changes.length === 0) return null;
  const d = q.data;
  return (
    <>
      <p className="l1">{d.changes[0].sentence}</p>
      <ol className="rank" style={{ listStyle: 'none', marginBottom: 24 }}>{d.changes.map((c, i) => (
        <li key={i} style={{ gridTemplateColumns: '28px minmax(0,1fr) 200px', cursor: 'default', padding: '10px 0' }}>
          <span className="n">{i + 1}</span>
          <span><span className="l2" style={{ display: 'block' }}>{c.kind[0].toUpperCase() + c.kind.slice(1)}</span><span className="l2body">{c.sentence} Handset <span className="mono">{c.handset}</span>. {c.to.rows} records with the new SIM.</span></span>
          <Cites cites={c.cites} title={c.sentence} />
        </li>
      ))}</ol>
      <UnitCheck caseId={caseId} kind="sims" />
    </>
  );
}
