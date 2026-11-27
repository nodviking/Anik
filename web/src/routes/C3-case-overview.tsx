// C3 Case overview: four tiles, next steps, subjects and at most six key facts with their sources. Never conclusions.
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { cases } from '../lib/api';
import { Banner, Button, LinkButton, Load, MoreMenu, PageHead, Stats, useApi, Empty } from '../components/ui';
import { Cites, citesOf, Num } from '../components/evidence';
import { fmtDate, fmtInt, fmtMsisdn } from '../lib/format';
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
      const facts: { k: string; text: React.ReactNode; cites?: ReturnType<typeof citesOf>; title?: string }[] = [];
      if (sm) {
        facts.push({ k: 'cover', text: <>Records cover {fmtDate(sm.from)} to {fmtDate(sm.to)} for subjects {sm.subs.map((x) => x.letter).join(', ')}: {fmtInt(sm.recs.length)} usable records.</>, cites: citesOf(sm.recs), title: 'All usable records' });
        for (const t of sm.top.slice(0, 3)) facts.push({ k: t.number, text: <><Num caseId={caseId} n={t.number} /> was contacted by {t.subjects.join(', ')} ({t.subjects.map((x) => `${x} ${t.per[x]}`).join(', ')}), {t.night} times at night.</>, cites: citesOf(t.records), title: `Records with ${fmtMsisdn(t.number)}` });
        for (const g of sm.gaps.slice(0, 6 - facts.length)) facts.push({ k: g, text: <>Data gap: {g}.</> });
      }
      return (
        <>
          <PageHead eyebrow={<><span className="mono">{caseId}</span>&nbsp;· FIR {d.c.fir}, {d.c.ps}</>} title={d.c.title} sub={`${d.c.crimeHead}, opened ${fmtDate(d.c.createdAt)}.`} actions={<>
            {edit && s?.roles.some((r) => r === 'IO' || r === 'AN') && <LinkButton kind="primary" to={`${base}/evidence/upload`} icon={<Upload size={16} />}>Add evidence</LinkButton>}
            {d.mode === 'edit' && s?.roles.some((r) => r === 'IO' || r === 'SV') && <MoreMenu label="More case actions" items={[{ label: 'Edit case details', onClick: () => nav(`${base}/edit`) }, { label: 'Activity', onClick: () => nav(`${base}/activity`) }, { label: 'Legal authority', onClick: () => nav(`${base}/legal`) }]} />}
          </>} />
          {d.cross.length > 0 && <Banner link={{ label: 'Review', to: `${base}/linked` }}>{fmtMsisdn(d.cross[0].identifier)} also appears {d.cross[0].count} times in {d.cross[0].otherCase}.</Banner>}
          {d.alerts.map((a) => <Banner key={a.id} link={{ label: 'Check', to: `${base}/analysis/cotravel?alert=${a.id}` }}>{a.text}</Banner>)}
          <Stats items={[
            { v: d.counts.files, l: 'Evidence files', to: `${base}/evidence` },
            { v: fmtInt(d.counts.records), l: 'Usable records', to: `${base}/records`, tone: 'dark' },
            { v: d.counts.subjects, l: 'Subjects', to: `${base}/subjects` },
            { v: d.counts.unverified, l: 'Unverified findings', to: `${base}/findings?status=unverified` },
          ]} />
          <div className="grid" style={{ marginTop: 16 }}>
            <section className="span-6 panel" aria-labelledby="ns">
              <div className="panel-head"><h2 id="ns">Next steps</h2></div>
              {d.counts.files === 0 ? <Empty text="No evidence yet." action={edit ? <LinkButton kind="primary" to={`${base}/evidence/upload`}>Add evidence</LinkButton> : undefined} /> : (
                <ul className="list-ruled">{d.steps.slice(0, 5).map((st) => (
                  <li key={st.id} className="item">
                    {edit && <input type="checkbox" className="check" aria-label={`Mark done: ${st.text}`} checked={!!('done' in st && st.done)} onChange={async () => { await cases.tickStep(caseId, st.id); qc.invalidateQueries({ queryKey: [caseId, 'overview'] }); }} style={{ width: 18, height: 18, accentColor: 'var(--ink)' }} />}
                    <div className="grow"><Link to={st.href} className="plain" style={{ fontWeight: 500 }}>{st.text}</Link><div className="small muted">{st.source}</div></div>
                    {edit && <MoreMenu items={[{ label: 'Dismiss', onClick: async () => { await cases.tickStep(caseId, st.id, true); qc.invalidateQueries({ queryKey: [caseId, 'overview'] }); } }]} />}
                  </li>
                ))}{d.steps.length === 0 && <li className="item muted">No open steps.</li>}</ul>
              )}
            </section>
            <section className="span-6 panel" aria-labelledby="subj">
              <div className="panel-head"><h2 id="subj">Subjects</h2><Link to={`${base}/subjects`} className="small">All subjects</Link></div>
              <ul className="list-ruled">{d.sub.map(({ s: x, records }) => (
                <li key={x.letter} className="item click" onClick={() => nav(`${base}/subjects/${x.letter}`)}>
                  <span className="avatar ink">{x.letter}</span>
                  <div className="grow"><Num caseId={caseId} n={x.number} /><div className="small muted trunc">{x.label}</div></div>
                  <span className="small muted nowrap">{fmtInt(records)} records</span>
                </li>
              ))}</ul>
            </section>
            <section className="span-12 panel" aria-labelledby="sum">
              <div className="panel-head"><h2 id="sum">Key facts</h2><span className="row"><span className="status quiet">Computed from records, not a finding</span>{edit && <Button small kind="text" onClick={async () => { await cases.refreshSummary(caseId); qc.invalidateQueries({ queryKey: [caseId] }); }}>Recompute</Button>}</span></div>
              {!sm ? <p className="muted">Key facts appear once records are processed.</p> : (
                <ul className="list-ruled">{facts.slice(0, 6).map((f) => <li key={f.k} className="item"><span className="grow">{f.text}</span>{f.cites && <Cites cites={f.cites} title={f.title} collapsed />}</li>)}</ul>
              )}
            </section>
          </div>
        </>
      );
    }}</Load>
  );
}
