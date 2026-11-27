// L2 IMEI lookup: a handset across cases; restricted cases appear as grey bars without details.
import { Link, useParams } from 'react-router-dom';
import { lookup } from '../lib/api';
import { Load, PageHead, Table, useApi, Banner } from '../components/ui';
import { fmtDate, fmtImei, fmtMsisdn, luhnOk } from '../lib/format';

export default function ImeiLookup() {
  const { imei = '' } = useParams();
  const q = useApi(['lookup-imei', imei], () => lookup.imei(imei));
  return (
    <Load q={q}>{(d) => {
      const from = Math.min(...d.rows.map((r) => r.first), Date.UTC(2026, 6, 1)), to = Math.max(...d.rows.map((r) => r.last), Date.UTC(2026, 10, 30));
      const W = 900, x = (t: number) => 200 + ((t - from) / (to - from)) * (W - 220);
      return (
        <>
          <PageHead title={`IMEI lookup ${fmtImei(imei)}`} sub="Which numbers used this handset in which cases, and when. Handsets move between people more often than numbers." />
          {!luhnOk(imei) && <Banner>The check digit of this IMEI does not validate. It is shown as the operator printed it.</Banner>}
          <section className="panel" style={{ marginBottom: 16 }}><svg viewBox={`0 0 ${W} ${d.rows.length * 34 + 30}`} width="100%" role="img" aria-label="Combined timeline">{d.rows.map((r, i) => <g key={i} transform={`translate(0 ${i * 34})`}><text x={0} y={20} fontSize="12" fontFamily="JetBrains Mono">{r.visible ? `${r.caseId} ${fmtMsisdn(r.number)}` : 'Restricted case'}</text><rect x={x(r.first)} y={6} width={Math.max(3, x(r.last) - x(r.first))} height={18} fill={r.visible ? '#7a1630' : 'rgba(22,22,22,.25)'} /></g>)}<text x={200} y={d.rows.length * 34 + 22} fontSize="11" fontFamily="JetBrains Mono">{fmtDate(from)}</text><text x={W - 20} y={d.rows.length * 34 + 22} fontSize="11" fontFamily="JetBrains Mono" textAnchor="end">{fmtDate(to)}</text></svg></section>
          <Table rows={d.rows.filter((r) => r.visible)} rowKey={(r) => r.caseId + r.number} defaultSort={{ key: 'first', dir: 'asc' }} cols={[
            { key: 'case', label: 'Case', get: (r) => r.caseId, render: (r) => <Link to={`/cases/${r.caseId}/devices/${imei}`}><span className="mono">{r.caseId}</span> {r.title}</Link> },
            { key: 'number', label: 'Number', get: (r) => r.number, render: (r) => <span className="mono">{fmtMsisdn(r.number)}</span> }, { key: 'count', label: 'Records', num: true, get: (r) => r.count },
            { key: 'first', label: 'First', get: (r) => r.first, render: (r) => <span className="mono small">{fmtDate(r.first)}</span> }, { key: 'last', label: 'Last', get: (r) => r.last, render: (r) => <span className="mono small">{fmtDate(r.last)}</span> },
          ]} />
        </>
      );
    }}</Load>
  );
}
