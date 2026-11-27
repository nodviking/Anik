// F10 Tower in case
import { lazy, Suspense } from 'react';
import { Link, useParams } from 'react-router-dom';
import { analysis } from '../lib/api';
import { KV, Load, PageHead, Skeleton, Table, useApi, Empty } from '../components/ui';
import { Cites, PinButton, citesOf, Subj } from '../components/evidence';
import { fmtDate, fmtDateTime } from '../lib/format';
import { useSession } from '../shells/session';
const MapView = lazy(() => import('../components/MapView'));

export default function TowerInCase() {
  const { caseId = '', cellId = '' } = useParams();
  const q = useApi([caseId, 'tower', cellId], () => analysis.tower(caseId, cellId));
  const s = useSession();
  return (
    <Load q={q}>{(d) => !d.t ? <><PageHead title={cellId} /><Empty text="This cell ID is not in the tower list. Import the operator tower list." action={<Link to="/reference/towers/import">Import tower list</Link>} /></> : (
      <>
        <PageHead title={`${d.t.area} (${d.t.cell_id})`} sub={`${d.recs.length} records of this case were served by this tower.`} actions={<>
          <Link className="btn plain" to={`/cases/${caseId}/records?view=records&cell=${cellId}`}>Open records at this tower</Link>
          {s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' && <PinButton caseId={caseId} card={{ kind: 'place', title: `${d.t.area} (${d.t.cell_id})`, lines: d.per.map((p) => `${p.subject}: ${p.count} records`), citations: citesOf(d.recs).slice(0, 300), ref: cellId }} />}
        </>} />
        <div className="grid">
          <div className="span-7"><Suspense fallback={<Skeleton />}><MapView towers={d.towers} center={[d.t.lat, d.t.lon]} zoom={13} highlight={cellId} height={420} /></Suspense></div>
          <section className="span-5 panel"><h2 style={{ marginBottom: 8 }}>Reference data</h2><KV rows={[['Cell ID', <span className="mono">{d.t.cell_id}</span>], ['Operator', d.t.operator], ['Location', <span className="mono">{d.t.lat.toFixed(4)}, {d.t.lon.toFixed(4)}</span>], ['Azimuth', `${d.t.azimuth} degrees, beamwidth ${d.t.beamwidth}`], ['Area name', d.t.area], ['Source', d.t.source_import], ['Valid from', fmtDate(d.t.valid_from)]]} /></section>
          <section className="span-12"><Table rows={d.per} rowKey={(p) => p.subject} defaultSort={{ key: 'count', dir: 'desc' }} cols={[
            { key: 'subject', label: 'Subject', get: (p) => p.subject, render: (p) => <Subj caseId={caseId} l={p.subject} /> }, { key: 'count', label: 'Records', num: true, bar: true, get: (p) => p.count },
            { key: 'first', label: 'First', get: (p) => p.first, render: (p) => <span className="nowrap small">{fmtDateTime(p.first)}</span> }, { key: 'last', label: 'Last', get: (p) => p.last, render: (p) => <span className="nowrap small">{fmtDateTime(p.last)}</span> },
            { key: 'src', label: 'Source', get: () => 0, render: (p) => <Cites cites={citesOf(p.records)} max={1} /> },
          ]} /></section>
        </div>
      </>
    )}</Load>
  );
}
