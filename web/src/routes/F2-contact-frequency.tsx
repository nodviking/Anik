// F2 Contact frequency: one ranked table with inline bars. Subject chips, Night only, top 15 with Show all.
import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { analysis } from '../lib/api';
import { Empty, Load, PageHead, Table, useApi } from '../components/ui';
import { Cites, citesOf, Num, Subj } from '../components/evidence';
import { ResultActions } from '../components/AnalyseFrame';
import { fmtDate, fmtDuration, fmtMsisdn } from '../lib/format';
import { nightOf } from '../server/analytics';

export default function ContactFrequency() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const subject = sp.get('subject') || 'all';
  const night = sp.get('tod') === 'night';
  const q = useApi([caseId, 'contacts', subject], () => analysis.contacts(caseId, { subject }));
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const isNight = useMemo(() => nightOf(caseId), [caseId]);
  return (
    <Load q={q}>{(d) => {
      const rows = night ? d.rows.map((r) => { const recs = r.records.filter((x) => isNight(x.start_ts)); return { ...r, records: recs, count: recs.length, duration: recs.reduce((a, x) => a + x.duration_s, 0) }; }).filter((r) => r.count > 0) : d.rows;
      const top = [...rows].sort((a, b) => b.count - a.count)[0];
      const max = Math.max(1, ...rows.map((r) => r.count));
      return (
        <>
          <PageHead eyebrow="Analyse" title="Contact frequency" sub={`Numbers ranked by calls and messages${night ? `, night only (${d.night})` : ''}. Query contacts v${d.version}.`} />
          <div className="filterbar">
            <span className="seg" role="group" aria-label="Subject">{[{ letter: 'all' }, ...d.subs].map((x) => <button key={x.letter} className={subject === x.letter ? 'on' : ''} onClick={() => set('subject', x.letter === 'all' ? null : x.letter)}>{x.letter === 'all' ? 'All subjects' : `Subject ${x.letter}`}</button>)}</span>
            <label className="switch"><input type="checkbox" checked={night} onChange={(e) => set('tod', e.target.checked ? 'night' : null)} />Night only</label>
          </div>
          {!top ? <Empty text="No contacts match." /> : <>
            <p className="answerline">{top.subject} contacted {fmtMsisdn(top.number)} most: {top.count} records{night ? ' at night' : ''}.</p>
            <Table rows={rows} rowKey={(r) => r.subject + r.number} defaultSort={{ key: 'count', dir: 'desc' }} pageSize={15} cols={[
              { key: 'number', label: 'Number', get: (r) => r.number, render: (r) => <span className="row" style={{ flexWrap: 'nowrap' }}><Num caseId={caseId} n={r.number} />{r.label && <span className={`tag ${r.label === 'shared' ? 'acc' : ''}`}>{r.label}</span>}</span> },
              ...(subject === 'all' ? [{ key: 'subject', label: 'Subject', get: (r: typeof rows[number]) => r.subject, render: (r: typeof rows[number]) => <Subj caseId={caseId} l={r.subject} />, width: 90 }] : []),
              { key: 'count', label: 'Calls', num: true, get: (r) => r.count, render: (r) => <span className="row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}><span className={`inlinebar ${r.label === 'shared' ? '' : 'soft'}`} style={{ width: Math.max(3, (r.count / max) * 120), background: r.label === 'shared' ? 'var(--accent)' : undefined }} />{r.count}</span>, width: 190 },
              { key: 'duration', label: 'Talk time', num: true, get: (r) => r.duration, render: (r) => fmtDuration(r.duration) },
              { key: 'night', label: 'Night', num: true, get: (r) => r.night },
              { key: 'days', label: 'Days', num: true, get: (r) => r.days },
              { key: 'first', label: 'First', get: (r) => r.first, render: (r) => <span className="nowrap small">{fmtDate(r.first)}</span> },
              { key: 'last', label: 'Last', get: (r) => r.last, render: (r) => <span className="nowrap small">{fmtDate(r.last)}</span> },
              { key: 'src', label: 'Sources', get: () => 0, render: (r) => <Cites cites={citesOf(r.records)} title={`${r.subject} and ${fmtMsisdn(r.number)}`} collapsed /> },
            ]} />
            <ResultActions caseId={caseId} title={`Top contact of ${top.subject}`} lines={[`${fmtMsisdn(top.number)}: ${top.count} records`]} cites={citesOf(top.records)} ask={`Who did ${top.subject} contact most${night ? ' at night' : ''}?`} statement={`${top.subject} contacted ${fmtMsisdn(top.number)} ${top.count} times${night ? ' at night' : ''}.`} />
          </>}
        </>
      );
    }}</Load>
  );
}
