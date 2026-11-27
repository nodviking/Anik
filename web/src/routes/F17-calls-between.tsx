// F17 Calls between subjects: direct contact between each pair, direction and timing.
import { useParams } from 'react-router-dom';
import { analyse } from '../lib/api';
import { Empty, Load, PageHead, Table, useApi } from '../components/ui';
import { Cites, citesOf } from '../components/evidence';
import { ResultActions } from '../components/AnalyseFrame';
import { fmtDate } from '../lib/format';

export default function CallsBetween() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'direct'], () => analyse.direct(caseId));
  return (
    <Load q={q}>{(d) => {
      const top = d.rows[0];
      const pairs = d.subjects.length * (d.subjects.length - 1) / 2;
      return (
        <>
          <PageHead eyebrow="Analyse" title="Calls between subjects" sub="Direct calls and SMS between subject numbers." />
          <p className="answerline">{top ? `${top.a} and ${top.b} were in direct contact ${top.count} times; ${d.rows.length} of ${pairs} pairs had any direct contact.` : 'No subject contacted another subject directly.'}</p>
          {d.rows.length === 0 ? <Empty text="No direct contact between subjects." /> : <>
            <Table rows={d.rows} rowKey={(r) => r.a + r.b} defaultSort={{ key: 'count', dir: 'desc' }} pageSize={15} cols={[
              { key: 'pair', label: 'Pair', get: (r) => r.a + r.b, render: (r) => <strong>{r.a} and {r.b}</strong> },
              { key: 'count', label: 'Contacts', num: true, bar: true, get: (r) => r.count },
              { key: 'ab', label: 'First to second', num: true, get: (r) => r.aToB }, { key: 'ba', label: 'Second to first', num: true, get: (r) => r.bToA },
              { key: 'first', label: 'First', get: (r) => r.records[0]?.start_ts || 0, render: (r) => <span className="nowrap small">{fmtDate(r.records[0]?.start_ts)}</span> },
              { key: 'last', label: 'Last', get: (r) => r.records[r.records.length - 1]?.start_ts || 0, render: (r) => <span className="nowrap small">{fmtDate(r.records[r.records.length - 1]?.start_ts)}</span> },
              { key: 'src', label: 'Sources', get: () => 0, render: (r) => <Cites cites={citesOf(r.records)} title={`${r.a} and ${r.b}`} max={2} /> },
            ]} />
            <ResultActions caseId={caseId} title={`${top.a} and ${top.b} direct contact`} lines={[`${top.count} direct contacts`]} cites={citesOf(top.records)} ask={`How often did ${top.a} and ${top.b} call each other?`} statement={`${top.a} and ${top.b} were in direct contact ${top.count} times.`} />
          </>}
        </>
      );
    }}</Load>
  );
}
