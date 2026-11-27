// F2 Contact frequency
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { analysis } from '../lib/api';
import { Bars, Button, Load, PageHead, SidePanel, Table, Tabs, useApi, sum } from '../components/ui';
import { Cites, PinButton, citesOf, AskButton } from '../components/evidence';
import { fmtDateTime, fmtDuration, fmtMsisdn } from '../lib/format';
import { downloadText, svgToPng, toCsv } from '../lib/download';
import { useSession } from '../shells/session';

export default function ContactFrequency() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const subject = sp.get('subject') || 'A';
  const measure = (sp.get('measure') || 'count') as 'count' | 'duration' | 'days';
  const q = useApi([caseId, 'contacts', subject], () => analysis.contacts(caseId, { subject }));
  const nav = useNavigate();
  const s = useSession();
  const [sel, setSel] = useState<string | null>(null);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); n.set(k, v); setSp(n, { replace: true }); };
  return (
    <Load q={q}>{(d) => {
      const val = (r: (typeof d.rows)[number]) => (measure === 'duration' ? r.duration : measure === 'days' ? r.days : r.count);
      const merged = subject === 'all' ? d.rows : d.rows;
      const rows = [...merged].sort((a, b) => val(b) - val(a));
      const top = rows.slice(0, 15);
      const selRow = rows.find((r) => `${r.subject}|${r.number}` === sel);
      const mLabel = measure === 'duration' ? 'talk time' : measure === 'days' ? 'distinct days in contact' : 'calls and messages';
      return (
        <>
          <PageHead title="Contact frequency" sub={`Contacts of ${subject === 'all' ? 'all subjects' : `subject ${subject}`} ranked by ${mLabel}. ${d.version}.`} actions={<>
            <Button icon={<Download size={16} />} onClick={() => downloadText(`${caseId}-contacts-${subject}.csv`, toCsv(['Subject', 'Number', 'Records', 'Talk time s', 'Days', 'Night', 'Out', 'In'], rows.map((r) => [r.subject, fmtMsisdn(r.number), r.count, r.duration, r.days, r.night, r.outCount, r.inCount]), [`${caseId} contact frequency, ${subject}, by ${measure}`]))}>Export CSV</Button>
            <Button icon={<Download size={16} />} onClick={() => { const svg = document.querySelector<SVGSVGElement>('#contacts-chart'); if (svg) svgToPng(svg, `${caseId}-contacts-${subject}.png`); }}>Export PNG</Button>
            {s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' && <PinButton caseId={caseId} card={{ kind: 'pattern', title: `Top contacts of ${subject}`, lines: top.slice(0, 3).map((r) => `${fmtMsisdn(r.number)}: ${r.count}`), citations: citesOf(top.slice(0, 3).flatMap((r) => r.records)) }} />}
          </>} />
          <Tabs active={subject} items={[...d.subs.map((x) => ({ key: x.letter, label: `Subject ${x.letter}` })), { key: 'all', label: 'All subjects' }]} onChange={(k) => set('subject', k)} />
          <div className="row" style={{ marginBottom: 16 }}><span className="small">Measure:</span>{([['count', 'Number of records'], ['duration', 'Talk time'], ['days', 'Distinct days']] as const).map(([k, l]) => <button key={k} className={`chip ${measure === k ? 'on' : 'plain'}`} onClick={() => set('measure', k)}>{l}</button>)}</div>
          <div className={selRow ? 'with-panel' : ''}>
            <div className="grid">
              <section className="span-6 panel"><h2 style={{ marginBottom: 12 }}>Top 15 by {mLabel}</h2>
                <Bars rows={top.map((r) => ({ key: `${r.subject}|${r.number}`, label: <>{subject === 'all' && `${r.subject} `}{fmtMsisdn(r.number)}{r.label && ` (${r.label})`}</>, value: val(r), display: measure === 'duration' ? fmtDuration(r.duration) : undefined }))} selected={sel} onPick={setSel} asked={(k) => rows.find((r) => `${r.subject}|${r.number}` === k)?.label === 'shared'} />
                <svg id="contacts-chart" width="700" height={top.length * 26 + 30} viewBox={`0 0 700 ${top.length * 26 + 30}`} style={{ position: 'absolute', left: -9999 }} aria-hidden>
                  <text x="0" y="16" fontSize="14" fontFamily="Inter">{caseId} contacts of {subject} by {mLabel}</text>
                  {top.map((r, i) => { const w = (val(r) / Math.max(1, val(top[0]))) * 380; return <g key={i} transform={`translate(0 ${30 + i * 26})`}><text x="0" y="14" fontSize="12" fontFamily="JetBrains Mono">{fmtMsisdn(r.number)}</text><rect x="190" y="2" width={w} height="16" fill={r.label === 'shared' ? 'var(--accent)' : 'var(--border-strong)'} /><text x={196 + w} y="14" fontSize="12" fontFamily="JetBrains Mono">{measure === 'duration' ? fmtDuration(r.duration) : val(r)}</text></g>; })}
                </svg>
                <p className="small muted" style={{ marginTop: 8 }}>Accent bars are numbers shared with other subjects. Subject-to-subject contacts are labelled with the subject letter.</p>
              </section>
              <section className="span-6"><Table rows={rows} rowKey={(r) => `${r.subject}|${r.number}`} selected={sel} onRow={(r) => setSel(`${r.subject}|${r.number}`)} defaultSort={{ key: measure === 'duration' ? 'duration' : measure === 'days' ? 'days' : 'count', dir: 'desc' }} cols={[
                ...(subject === 'all' ? [{ key: 'subject', label: 'Subject', get: (r: (typeof rows)[number]) => r.subject }] : []),
                { key: 'number', label: 'Number', get: (r) => r.number, render: (r) => <><span className="mono">{fmtMsisdn(r.number)}</span> {r.label && <span className={`tag ${r.label === 'shared' ? 'acc' : ''}`}>{r.label}</span>}</> },
                { key: 'count', label: 'Records', num: true, get: (r) => r.count, total: sum((r) => r.count) },
                { key: 'duration', label: 'Talk time', num: true, get: (r) => r.duration, render: (r) => fmtDuration(r.duration) },
                { key: 'days', label: 'Days', num: true, get: (r) => r.days }, { key: 'night', label: 'Night', num: true, get: (r) => r.night, total: sum((r) => r.night) },
                { key: 'dir', label: 'Out / In', get: (r) => r.outCount, render: (r) => `${r.outCount} / ${r.inCount}` },
              ]} /></section>
            </div>
          </div>
          {selRow && <SidePanel title={`${selRow.subject} and ${fmtMsisdn(selRow.number)}`} onClose={() => setSel(null)} footer={<><Button onClick={() => nav(`/cases/${caseId}/numbers/${selRow.number.replace('+', '')}`)}>Open number in case</Button><AskButton caseId={caseId} q={`When did ${selRow.subject} contact ${fmtMsisdn(selRow.number)}?`} /></>}>
            <p>{selRow.count} records, {fmtDuration(selRow.duration)}, {selRow.night} at night ({d.night}), first {fmtDateTime(selRow.first)}, last {fmtDateTime(selRow.last)}.</p>
            <Cites cites={citesOf(selRow.records)} max={8} title={`Records of ${selRow.subject} with ${fmtMsisdn(selRow.number)}`} />
          </SidePanel>}
        </>
      );
    }}</Load>
  );
}
