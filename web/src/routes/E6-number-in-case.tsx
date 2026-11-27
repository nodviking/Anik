// E6 Number in case
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { MessageSquare, Search, Flag } from 'lucide-react';
import { subjects } from '../lib/api';
import { Button, Confirm, Load, PageHead, Stats, Table, useApi } from '../components/ui';
import { Cites, citesOf, Subj } from '../components/evidence';
import { fmtDateTime, fmtDuration, fmtInt, fmtMsisdn } from '../lib/format';
import { useSession } from '../shells/session';

export default function NumberInCase() {
  const { caseId = '', msisdn = '' } = useParams();
  const q = useApi([caseId, 'number', msisdn], () => subjects.number(caseId, msisdn));
  const nav = useNavigate();
  const qc = useQueryClient();
  const s = useSession();
  const [mark, setMark] = useState(false);
  return (
    <Load q={q}>{(d) => {
      const subs = d.per.map((p) => p.s.letter);
      const maxW = Math.max(1, ...d.weekly.flatMap(([, v]) => Object.values(v)));
      return (
        <>
          <PageHead title={fmtMsisdn(d.n)} sub={d.roles.join(' · ') || 'Not found in usable records of this case.'} actions={<>
            <Link className="btn plain" to={`/lookup/number/${d.n.replace('+', '')}`}><Search size={16} />Open lookup across cases</Link>
            {s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' && !d.interest && !d.subj && <Button icon={<Flag size={16} />} onClick={() => setMark(true)}>Mark as number of interest</Button>}
            {s?.roles.some((r) => r === 'IO' || r === 'AN') && <Button kind="primary" icon={<MessageSquare size={16} />} onClick={() => nav(`/cases/${caseId}/assistant?q=${encodeURIComponent(`When did the subjects contact ${fmtMsisdn(d.n)}?`)}`)}>Ask about this number</Button>}
          </>} />
          <Stats items={[{ v: fmtInt(d.recs), l: 'records in this case' }, { v: d.per.length, l: 'subjects in contact' }, { v: fmtInt(d.per.reduce((a, p) => a + p.night, 0)), l: 'at night' }, ...(d.cross.length ? [{ v: d.cross[0].count, l: `times in ${d.cross[0].otherCase}`, to: `/cases/${caseId}/linked` }] : [])]} />
          {d.interest && <p style={{ marginTop: 12 }}><strong>Number of interest:</strong> {d.interest.reason}</p>}
          <div className="grid" style={{ marginTop: 24 }}>
            <section className="span-12 panel flush"><div className="panel-head"><h2>By subject</h2></div>
              <Table rows={d.per} rowKey={(p) => p.s.letter} onRow={(p) => nav(`/cases/${caseId}/records?view=records&s=${p.s.letter}&number=${encodeURIComponent(d.n)}`)} defaultSort={{ key: 'count', dir: 'desc' }} cols={[
                { key: 's', label: 'Subject', get: (p) => p.s.letter, render: (p) => <Subj caseId={caseId} l={p.s.letter} /> }, { key: 'count', label: 'Records', num: true, bar: true, get: (p) => p.count },
                { key: 'out', label: 'Outgoing', num: true, get: (p) => p.out }, { key: 'night', label: 'Night', num: true, get: (p) => p.night }, { key: 'dur', label: 'Talk time', num: true, get: (p) => p.duration, render: (p) => fmtDuration(p.duration) },
                { key: 'first', label: 'First', get: (p) => p.first || 0, render: (p) => <span className="nowrap small">{fmtDateTime(p.first)}</span> }, { key: 'last', label: 'Last', get: (p) => p.last || 0, render: (p) => <span className="nowrap small">{fmtDateTime(p.last)}</span> },
                { key: 'src', label: 'Source', get: () => 0, render: (p) => <Cites cites={citesOf(p.records)} max={1} /> },
              ]} />
            </section>
            <section className="span-12 panel"><h2 style={{ marginBottom: 8 }}>Weekly contact pattern</h2>
              <svg viewBox={`0 0 ${Math.max(1, d.weekly.length) * 70 + 40} 170`} width="100%" role="img" aria-label="Weekly contacts per subject">
                {d.weekly.map(([wk, v], i) => <g key={wk} transform={`translate(${30 + i * 70} 0)`}>
                  {subs.map((l, j) => { const h = ((v[l] || 0) / maxW) * 110; return <g key={l}><rect x={j * 16} y={130 - h} width={14} height={h} fill={j === 0 ? 'var(--accent)' : j === 1 ? 'var(--ink-3)' : 'var(--border-strong)'} /><text x={j * 16 + 7} y={126 - h} fontSize="10" textAnchor="middle" fontFamily="JetBrains Mono">{v[l] || ''}</text></g>; })}
                  <text x={20} y={148} fontSize="11" textAnchor="middle" fontFamily="JetBrains Mono">{wk}</text></g>)}
                {subs.map((l, j) => <text key={l} x={30 + j * 90} y={166} fontSize="12" fontFamily="Inter">{j === 0 ? 'Accent' : j === 1 ? 'Dark grey' : 'Light grey'}: subject {l}</text>)}
              </svg>
            </section>
          </div>
          {mark && <Confirm title={`Mark ${fmtMsisdn(d.n)} as a number of interest?`} body={<p>It is listed under Subjects with your reason. One click there starts a requisition draft.</p>} action="Mark number" reason onClose={() => setMark(false)} onConfirm={async (r) => { await subjects.markInterest(caseId, d.n, r); qc.invalidateQueries({ queryKey: [caseId] }); }} />}
        </>
      );
    }}</Load>
  );
}
