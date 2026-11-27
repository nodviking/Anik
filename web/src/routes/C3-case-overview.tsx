// C3 Case overview: facts with sources, never conclusions.
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Pencil, RefreshCw, Upload } from 'lucide-react';
import { cases } from '../lib/api';
import { Banner, Button, LinkButton, Load, PageHead, Stats, Status, useApi, Empty } from '../components/ui';
import { Cites, citesOf, Num, Subj } from '../components/evidence';
import { fmtDate, fmtDateTime, fmtInt, fmtMsisdn, relTime } from '../lib/format';
import { useSession } from '../shells/session';

export default function CaseOverview() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'overview'], () => cases.overview(caseId));
  const qc = useQueryClient();
  const nav = useNavigate();
  const s = useSession();
  const canEdit = (m: string) => m === 'edit' && !s?.roles.some((r) => r === 'RV' || r === 'AU');
  return (
    <Load q={q}>{(d) => {
      const edit = canEdit(d.mode);
      const base = `/cases/${caseId}`;
      const sm = d.summary;
      return (
        <>
          <PageHead eyebrow="Case overview" title={d.c.title} sub={<>FIR {d.c.fir}, {d.c.ps} · {d.c.crimeHead} · opened {fmtDate(d.c.createdAt)}</>} actions={<>
            {d.mode === 'edit' && s?.roles.some((r) => r === 'IO' || r === 'SV') && <LinkButton to={`${base}/edit`} icon={<Pencil size={16} />}>Edit case details</LinkButton>}
            {edit && s?.roles.some((r) => r === 'IO' || r === 'AN') && <LinkButton kind="primary" to={`${base}/evidence/upload`} icon={<Upload size={16} />}>Add evidence files</LinkButton>}
          </>} />
          {d.cross.length > 0 && <Banner link={{ label: 'Review linked cases', to: `${base}/linked` }}>{fmtMsisdn(d.cross[0].identifier)} appears {d.cross[0].count} times in {d.cross[0].otherCase} ({d.cross[0].otherTitle}).</Banner>}
          <Stats items={[
            { v: d.counts.files, l: 'evidence files', to: `${base}/evidence` },
            { v: fmtInt(d.counts.records), l: 'usable records and sessions', to: `${base}/records`, tone: 'dark' },
            { v: d.counts.subjects, l: 'subjects', to: `${base}/subjects` },
            { v: d.counts.findings, l: `findings, ${d.counts.unverified} unverified`, to: `${base}/findings`, tone: d.counts.unverified ? 'accent' : undefined },
            { v: d.counts.reports, l: 'reports', to: `${base}/reports` },
          ]} />
          <div className="grid" style={{ marginTop: 24 }}>
            <section className="span-5 panel enter" aria-labelledby="ns">
              <div className="panel-head"><h2 id="ns">Next steps</h2><span className="small muted">Playbook and system checks</span></div>
              {d.counts.files === 0 ? <Empty text="No evidence yet." action={edit ? <LinkButton kind="primary" to={`${base}/evidence/upload`}>Add evidence files</LinkButton> : undefined} /> : (
                <ul className="list-ruled stagger">{d.steps.map((st) => (
                  <li key={st.id} className="item">
                    {edit && <input type="checkbox" aria-label={`Mark done: ${st.text}`} checked={!!('done' in st && st.done)} onChange={async () => { await cases.tickStep(caseId, st.id); qc.invalidateQueries({ queryKey: [caseId, 'overview'] }); }} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />}
                    <div className="grow"><Link to={st.href}>{st.text}</Link><div className="small muted">{st.source}{'done' in st && st.done ? ` · done ${fmtDate((st.done as { at: number }).at)}` : ''}</div></div>
                    {edit && <Button small kind="text" onClick={async () => { await cases.tickStep(caseId, st.id, true); qc.invalidateQueries({ queryKey: [caseId, 'overview'] }); }}>Dismiss</Button>}
                  </li>
                ))}{d.steps.length === 0 && <li className="item muted">No open steps.</li>}</ul>
              )}
            </section>
            <section className="span-7 panel enter" aria-labelledby="sum">
              <div className="panel-head"><h2 id="sum">Case summary</h2><span className="row"><Status s="Automatic summary, not a finding" quiet />{edit && <Button small icon={<RefreshCw size={14} />} onClick={async () => { await cases.refreshSummary(caseId); qc.invalidateQueries({ queryKey: [caseId] }); }}>Refresh summary</Button>}</span></div>
              {!sm ? <p className="muted">The summary appears once records are processed.</p> : (
                <ul className="stack-sm" style={{ paddingLeft: 18, margin: 0 }}>
                  <li>Records cover {fmtDate(sm.from)} to {fmtDate(sm.to)} for {sm.subs.length} subjects ({sm.subs.map((x) => x.letter).join(', ')}); {fmtInt(sm.recs.length)} usable records. <Cites cites={citesOf(sm.recs.slice(0, 1))} title="First record" max={1} /></li>
                  {sm.top.map((t) => <li key={t.number}><Num caseId={caseId} n={t.number} /> was contacted by {t.subjects.join(', ')} ({t.subjects.map((x) => `${x} ${t.per[x]}`).join(', ')}), {t.night} times at night. <Cites cites={citesOf(t.records)} title={`Records with ${fmtMsisdn(t.number)}`} /></li>)}
                  {sm.gaps.map((g) => <li key={g}>Data gap: {g}.</li>)}
                </ul>
              )}
              {d.c.summaryAt && <p className="small muted" style={{ marginTop: 8 }}>Recomputed {fmtDateTime(d.c.summaryAt)}</p>}
            </section>
            <section className="span-7 panel enter" aria-labelledby="subj">
              <div className="panel-head"><h2 id="subj">Subjects</h2><Link to={`${base}/subjects`} className="small">All subjects</Link></div>
              <table className="t"><thead><tr><th><button>Subject</button></th><th><button>Number</button></th><th><button>Label</button></th><th className="num"><button>Records</button></th></tr></thead><tbody>
                {d.sub.map(({ s: x, records }) => <tr key={x.letter} className="click" onClick={() => nav(`${base}/subjects/${x.letter}`)}><td><Subj caseId={caseId} l={x.letter} /></td><td><Num caseId={caseId} n={x.number} /></td><td>{x.label}</td><td className="num">{fmtInt(records)}</td></tr>)}
              </tbody></table>
            </section>
            <section className="span-5 panel enter" aria-labelledby="act">
              <div className="panel-head"><h2 id="act">Recent activity</h2>{s?.roles.some((r) => ['IO', 'SV', 'RV', 'AU'].includes(r)) && <Link to={`${base}/activity`} className="small">Full activity</Link>}</div>
              <ul className="list-ruled">{d.activity.map((e) => <li key={e.seq} style={{ padding: '8px 0' }}><div>{e.text}</div><div className="small muted">{e.who} · <span title={fmtDateTime(e.at)}>{relTime(e.at)}</span></div></li>)}</ul>
            </section>
          </div>
        </>
      );
    }}</Load>
  );
}
