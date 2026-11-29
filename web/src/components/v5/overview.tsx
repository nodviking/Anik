// v5 case overview: what the case holds and what to do next, from the unit server.
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { FileText, Printer, Upload } from 'lucide-react';
import { Button, ErrorState, KV, LinkButton, PageHead, Skeleton } from '../ui';
import { v5Case } from '../../lib/v5';
import { fmtTs } from './v5ui';
import { SubjectLabel, SubjectRichText } from '../SubjectLabel';
import { getLang, t, useLang, fmtNum } from '../../i18n';

export function V5Overview({ caseId }: { caseId: string }) {
  useLang();
  const q = useQuery({ queryKey: [caseId, 'v5overview'], queryFn: () => v5Case.overview(caseId) });
  const [sum, setSum] = useState(false);
  if (q.isLoading) return <Skeleton />;
  if (q.error || !q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const d = q.data;
  const next = !d.files ? 'ov.next.add' : d.waiting ? 'ov.next.waiting' : d.observations ? 'ov.next.verify' : 'ov.next.analyse';
  const nextTo = !d.files ? `/cases/${caseId}/evidence/upload` : d.waiting ? `/cases/${caseId}/evidence` : d.observations ? `/cases/${caseId}/findings` : `/cases/${caseId}/analysis`;
  return (
    <div>
      <PageHead title={<span data-data>{d.title}</span>} sub={d.body.description ? <span data-data>{d.body.description}</span> : undefined}
        actions={<><Button icon={<FileText size={16} />} aria-expanded={sum} onClick={() => setSum(!sum)}>{t('sum.button')}</Button>
          <LinkButton kind="primary" to={`/cases/${caseId}/evidence/upload`} icon={<Upload size={16} />}>{t('ev.add')}</LinkButton></>} />
      {sum && <CaseSummaryPanel caseId={caseId} onClose={() => setSum(false)} />}
      <section className="panel row-between" style={{ marginBottom: 16, padding: 16 }}>
        <p style={{ margin: 0 }}><strong>{t(next as 'ov.next.add')}</strong></p>
        <LinkButton kind="primary" to={nextTo}>{t((next + 'Go') as 'ov.next.addGo')}</LinkButton>
      </section>
      <div className="hm-tiles">
        <Link to={`/cases/${caseId}/evidence`} className="hm-tile plain"><span className="hm-tile-n">{d.files}</span><span className="hm-tile-l">{t('ov.files')}</span></Link>
        <Link to={`/cases/${caseId}/records`} className="hm-tile plain"><span className="hm-tile-n">{fmtNum(d.rows)}</span><span className="hm-tile-l">{t('ov.rows')}</span></Link>
        <Link to={`/cases/${caseId}/findings`} className="hm-tile plain"><span className="hm-tile-n">{d.observations}</span><span className="hm-tile-l">{t('ov.toVerify')}</span></Link>
        <Link to={`/cases/${caseId}/findings`} className="hm-tile plain"><span className="hm-tile-n">{d.findings}</span><span className="hm-tile-l">{t('ov.findings')}</span></Link>
      </div>
      <KV rows={[
        [t('ov.period'), d.first ? t('range', { a: fmtTs(d.first), b: fmtTs(d.last) }) : t('ov.noRecords')],
        [t('ov.operators'), d.operators.length ? d.operators.map((o) => (o === 'Vodafone Idea' ? t('op.vi') : o)).join(', ') : t('ov.noRecords')],
        [t('ov.fir'), <span key="f" data-data>{[d.body.fir, d.body.ps].filter(Boolean).join(', ')}</span>],
      ]} />
      <div className="grid" style={{ marginTop: 16 }}>
        <section className="span-6 panel">
          <h2 style={{ marginBottom: 10 }}>{t('ov.subjects')}</h2>
          {d.subjects.length ? <ul className="list-ruled">{d.subjects.map((s) => <li key={s.value} className="item"><SubjectLabel value={s.value} subjects={d.subjects} /></li>)}</ul> : <p className="muted">{t('ov.noSubjects')}</p>}
        </section>
        <section className="span-6 panel">
          <h2 style={{ marginBottom: 10 }}>{t('ov.members')}</h2>
          <ul className="list-ruled">{d.members.map(([o, r]) => <li key={o} className="item"><span className="mono">{o}</span><span className="small muted">{t(`role.${r.replace(/ /g, '')}` as 'role.LeadIO')}</span></li>)}</ul>
        </section>
      </div>
    </div>
  );
}

type F = { text: string; cite: { file_id: string; file: string; line: number | null } };
function Facts({ caseId, facts, subjects }: { caseId: string; facts: F[]; subjects: { value: string; label: string }[] }) {
  return <ol className="facts">{facts.map((f, i) => <li key={i}><SubjectRichText text={f.text} subjects={subjects} /> <Link className="cite" to={`/cases/${caseId}/records?files=${encodeURIComponent(f.cite.file_id)}${f.cite.line ? `&line=${f.cite.line}` : ''}`}><span data-data>{f.cite.file}</span>{f.cite.line ? `, ${t('rec.line')} ${f.cite.line}` : ''}</Link></li>)}</ol>;
}

/** One-click case summary: checked findings first; anything not yet checked by an officer is labelled so. */
function CaseSummaryPanel({ caseId, onClose }: { caseId: string; onClose: () => void }) {
  useLang();
  const q = useQuery({ queryKey: [caseId, 'summary', getLang()], queryFn: () => v5Case.summary(caseId, getLang()) });
  return (
    <section className="panel case-summary" aria-live="polite" style={{ marginBottom: 16, padding: 20 }}>
      <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
        <h2>{q.data?.title || t('sum.button')}</h2>
        <span className="row no-print" style={{ gap: 8 }}><Button small icon={<Printer size={14} />} onClick={() => window.print()}>{t('sum.print')}</Button><Button small kind="text" onClick={onClose}>{t('ex.close')}</Button></span>
      </div>
      {q.isLoading ? <Skeleton lines={4} /> : !q.data ? <ErrorState error={q.error} retry={() => q.refetch()} /> : (
        <>
          <p>{q.data.data}</p>
          <h3>{q.data.verified.heading}</h3>
          {q.data.verified.items.length ? q.data.verified.items.map((x) => <div key={x.id}><p><strong data-data><SubjectRichText text={x.text} subjects={q.data.subjects} /></strong> <span className="small muted">{x.checked}</span></p><Facts caseId={caseId} facts={x.facts} subjects={q.data.subjects} /></div>)
            : <p className="muted">{q.data.verified.empty}</p>}
          {q.data.unverified.items.length > 0 && <><h3><span className="badge-pill warn">{q.data.unverified.heading}</span></h3>
            {q.data.unverified.items.map((x) => <div key={x.id}><p data-data><SubjectRichText text={x.text} subjects={q.data.subjects} /></p><Facts caseId={caseId} facts={x.facts} subjects={q.data.subjects} /></div>)}</>}
          <h3><span className="badge-pill warn">{q.data.leads.heading}</span></h3>
          {q.data.leads.items.map((x) => <div key={x.analysis}><p><strong><SubjectRichText text={x.answer} subjects={q.data.subjects} /></strong></p><Facts caseId={caseId} facts={x.facts} subjects={q.data.subjects} /></div>)}
        </>
      )}
    </section>
  );
}
