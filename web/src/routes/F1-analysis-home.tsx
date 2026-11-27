// F1 Analysis home: standard analyses as questions, each with a computed one-line answer.
import { Link, useParams } from 'react-router-dom';
import { analysis } from '../lib/api';
import { Load, PageHead, useApi } from '../components/ui';
import { PinButton, citesOf } from '../components/evidence';
import { fmtDateTime, fmtMsisdn, fmtTime, fmtInt } from '../lib/format';
import { useSession } from '../shells/session';
import type { Citation } from '../server/types';

export default function AnalysisHome() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'analysis-home'], () => analysis.home(caseId));
  const s = useSession();
  const canPin = s?.roles.some((r) => r === 'IO' || r === 'AN');
  return (
    <Load q={q}>{(d) => {
      const two = d.subs.length >= 2;
      const base = `/cases/${caseId}/analysis`;
      const cards: { q: string; tech: string; to: string; ans: string; cites: Citation[]; needsTwo?: boolean }[] = [
        { q: 'Who did each subject contact most?', tech: 'Contact frequency', to: `${base}/contacts?subject=${d.top?.subject || 'A'}`, ans: d.top ? `${d.top.subject} to ${fmtMsisdn(d.top.number)}: ${d.top.count} calls and messages` : 'No records yet', cites: d.top ? citesOf(d.top.records) : [] },
        { q: 'Which numbers did the subjects share?', tech: 'Common numbers', to: `${base}/common?subjects=${d.subs.map((x) => x.letter).join(',')}`, ans: d.com[0] ? `${d.com.length} shared numbers. Largest: ${fmtMsisdn(d.com[0].number)} (${d.com[0].subjects.map((x) => `${x} ${d.com[0].per[x]}`).join(', ')})` : 'No shared numbers', cites: d.com[0] ? citesOf(d.com[0].records) : [], needsTwo: true },
        { q: 'Did the subjects call each other?', tech: 'Direct links', to: `${base}/common`, ans: d.dl[0] ? `${d.dl[0].a} and ${d.dl[0].b}: ${d.dl[0].count} direct contacts` : 'No direct contact found', cites: d.dl[0] ? citesOf(d.dl[0].records) : [], needsTwo: true },
        { q: 'What happened on one evening, minute by minute?', tech: 'Activity timeline', to: `${base}/timeline?from=${Date.UTC(2026, 9, 14, 18)}&to=${Date.UTC(2026, 9, 15, 6)}`, ans: `${fmtInt(d.tl)} records on one time axis, all subjects`, cites: [] },
        { q: 'Where was a phone served from at night?', tech: 'Location and movement', to: `${base}/location?subject=${d.subs[0]?.letter || 'A'}&from=${Date.UTC(2026, 9, 14, 18)}&to=${Date.UTC(2026, 9, 15, 6)}`, ans: d.seq?.stops.length ? `${d.subs[0].letter}, night of 14-10: ${d.seq.stops.map((x) => `${x.area} ${fmtTime(x.first)}`).slice(0, 4).join(', ')}${d.seq.stops.length > 4 ? ' ...' : ''}` : 'No located records', cites: d.seq ? citesOf(d.seq.stops.flatMap((x) => x.records)) : [] },
        { q: 'Were two subjects at the same tower?', tech: 'Co-location', to: `${base}/colocation?gap=45`, ans: d.co[0] ? `${d.co.length} night occasions. ${d.co.find((o) => o.cell === 'JP-RJP-0117') ? `${d.co.find((o) => o.cell === 'JP-RJP-0117')!.pair.split('').join(' and ')} at Raja Park, ${fmtDateTime(d.co.find((o) => o.cell === 'JP-RJP-0117')!.a.start_ts)}` : `${d.co[0].area}, ${fmtDateTime(d.co[0].a.start_ts)}`}` : 'No co-location within 45 minutes', cites: d.co[0] ? citesOf([d.co[0].a, d.co[0].b]) : [], needsTwo: true },
        { q: 'Did anyone change handset or SIM?', tech: 'Handset and SIM changes', to: `${base}/devices`, ans: d.dc.length ? d.dc.map((x) => `${x.subject}: ${x.kind.toLowerCase()} ${fmtDateTime(x.at)}`).join('; ') : 'No changes found', cites: citesOf(d.dc.flatMap((x) => [x.before, x.after])) },
        { q: 'Which subscriber used an IP address and port?', tech: 'IPDR sessions and IP attribution', to: `${base}/ipdr`, ans: d.ip ? `${d.ip} IPDR sessions on ${d.ipShared} shared (CGNAT) addresses` : 'No IPDR file in this case', cites: [] },
        { q: 'Is there behaviour worth a closer look?', tech: 'Patterns to check', to: `${base}/patterns`, ans: d.pt.find((p) => p.kind === 'Burst then silence')?.sentence || d.pt[0]?.sentence || 'No patterns at current thresholds', cites: citesOf((d.pt.find((p) => p.kind === 'Burst then silence') || d.pt[0])?.records || []) },
        { q: 'Who is connected to whom?', tech: 'Contact network', to: `/cases/${caseId}/network?min=6`, ans: `${d.net} numbers link two or more subjects`, cites: [] },
      ];
      return (
        <>
          <PageHead eyebrow="Analysis" title="Analysis" sub="Questions an investigator asks, each answered in one line from the data. Figures are computed by named queries, not written by the assistant." />
          <div className="grid stagger">{cards.map((c) => {
            const na = c.needsTwo && !two;
            return (
              <section key={c.tech} className="span-6 panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="label">{c.tech}</div>
                <h2 style={{ fontSize: 20 }}><Link to={c.to} className="plain" style={{ color: 'var(--ink)' }}>{c.q}</Link></h2>
                <p className="mono" style={{ fontSize: 15, margin: 0 }}>{na ? 'Needs records of at least two subjects' : c.ans}</p>
                <div className="row-between" style={{ marginTop: 'auto' }}><Link to={c.to}>Open analysis</Link>{canPin && !na && c.cites.length > 0 && d.mode === 'edit' && <PinButton small caseId={caseId} card={{ kind: 'pattern', title: c.tech, lines: [c.ans.slice(0, 120)], citations: c.cites.slice(0, 300) }} />}</div>
              </section>
            );
          })}</div>
        </>
      );
    }}</Load>
  );
}
