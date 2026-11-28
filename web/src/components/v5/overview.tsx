// v5 case overview: what the case holds and what to do next, from the unit server.
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { ErrorState, KV, LinkButton, PageHead, Skeleton } from '../ui';
import { v5Case } from '../../lib/v5';
import { fmtTs } from './v5ui';
import { t, useLang, fmtNum } from '../../i18n';

export function V5Overview({ caseId }: { caseId: string }) {
  useLang();
  const q = useQuery({ queryKey: [caseId, 'v5overview'], queryFn: () => v5Case.overview(caseId) });
  if (q.isLoading) return <Skeleton />;
  if (q.error || !q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const d = q.data;
  const next = !d.files ? 'ov.next.add' : d.waiting ? 'ov.next.waiting' : d.observations ? 'ov.next.verify' : 'ov.next.analyse';
  const nextTo = !d.files ? `/cases/${caseId}/evidence/upload` : d.waiting ? `/cases/${caseId}/evidence` : d.observations ? `/cases/${caseId}/findings` : `/cases/${caseId}/analysis`;
  return (
    <div>
      <PageHead title={<span data-data>{d.title}</span>} sub={d.body.description ? <span data-data>{d.body.description}</span> : undefined}
        actions={<LinkButton kind="primary" to={`/cases/${caseId}/evidence/upload`} icon={<Upload size={16} />}>{t('ev.add')}</LinkButton>} />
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
      <section className="section" style={{ marginTop: 16 }}>
        <h2>{t('ov.subjects')}</h2>
        {d.subjects.length ? <ul>{d.subjects.map((s) => <li key={s.value}><span className="mono">{s.value}</span> <span data-data>{s.label}</span></li>)}</ul> : <p className="muted">{t('ov.noSubjects')}</p>}
      </section>
      <section className="section">
        <h2>{t('ov.members')}</h2>
        <ul>{d.members.map(([o, r]) => <li key={o}><span className="mono">{o}</span> · {t(`role.${r.replace(/ /g, '')}` as 'role.LeadIO')}</li>)}</ul>
      </section>
    </div>
  );
}
