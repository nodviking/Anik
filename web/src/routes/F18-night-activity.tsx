// F18 Night activity: contacts made in the case night hours, highest first.
import { useParams, useSearchParams } from 'react-router-dom';
import { analyse } from '../lib/api';
import { Empty, Load, PageHead, Table, useApi } from '../components/ui';
import { Cites, citesOf, Num, Subj } from '../components/evidence';
import { ResultActions } from '../components/AnalyseFrame';
import { fmtDuration, fmtMsisdn } from '../lib/format';

export default function NightActivity() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const subs = sp.get('s')?.split(',').filter(Boolean);
  const q = useApi([caseId, 'night', subs?.join(',')], () => analyse.night(caseId, subs));
  return (
    <Load q={q}>{(d) => {
      const top = d.rows[0];
      const toggle = (l: string) => { const cur = subs || []; const n = cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l]; const p = new URLSearchParams(sp); if (n.length) p.set('s', n.join(',')); else p.delete('s'); setSp(p, { replace: true }); };
      return (
        <>
          <PageHead eyebrow="Analyse" title="Night activity" sub={`Contacts made between ${d.hours} IST, set in case thresholds.`} />
          <div className="filterbar"><span className="seg">{d.subjects.map((x) => <button key={x.letter} className={subs?.includes(x.letter) ? 'on' : ''} onClick={() => toggle(x.letter)}>Subject {x.letter}</button>)}</span></div>
          <p className="answerline">{top ? `Most night contact: ${top.subject} with ${fmtMsisdn(top.number)}, ${top.count} records.` : 'No night records.'}</p>
          {d.rows.length === 0 ? <Empty text="No records in night hours." /> : <>
            <Table rows={d.rows} rowKey={(r) => r.subject + r.number} defaultSort={{ key: 'count', dir: 'desc' }} pageSize={15} cols={[
              { key: 'subject', label: 'Subject', get: (r) => r.subject, render: (r) => <Subj caseId={caseId} l={r.subject} /> },
              { key: 'number', label: 'Number', get: (r) => r.number, render: (r) => <><Num caseId={caseId} n={r.number} /> {r.label && <span className={`tag ${r.label === 'shared' ? 'acc' : ''}`}>{r.label}</span>}</> },
              { key: 'count', label: 'Night', num: true, bar: true, barAcc: (r) => r.label === 'shared', get: (r) => r.count },
              { key: 'duration', label: 'Talk time', num: true, get: (r) => r.duration, render: (r) => fmtDuration(r.duration) },
              { key: 'days', label: 'Days', num: true, get: (r) => r.days },
              { key: 'src', label: 'Sources', get: () => 0, render: (r) => <Cites cites={citesOf(r.records)} max={1} /> },
            ]} />
            <ResultActions caseId={caseId} title="Night contacts" lines={d.rows.slice(0, 3).map((r) => `${r.subject} with ${fmtMsisdn(r.number)}: ${r.count}`)} cites={citesOf(top.records)} ask={`Who did ${top.subject} call at night?`} statement={`${top.subject} contacted ${fmtMsisdn(top.number)} ${top.count} times between ${d.hours} IST.`} />
          </>}
        </>
      );
    }}</Load>
  );
}
