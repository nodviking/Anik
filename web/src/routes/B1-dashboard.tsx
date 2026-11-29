// B1 Home: a greeting, Continue on the case worked last, four counts that each open their list, and a short Today
// list of what happened in the officer's cases. Nothing else.
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { nowIst, fmtDateTime, fromUnix } from '../lib/format';
import { officerName } from '../lib/api';
import { fmtNum, t, useLang, type Key } from '../i18n';
import { useSession } from '../shells/session';
import { v5Case } from '../lib/v5';
import { Skeleton } from '../components/ui';

const firstName = (n: string) => n.replace(/^(Insp|SI|HC|ACP|DSP|Sh|Dr|Const)\.?\s+/, '').split(/\s+/)[0].replace(/\.$/, '');
function greeting() { const h = new Date(nowIst()).getUTCHours(); return t(h < 12 ? 'home.morning' : h < 17 ? 'home.afternoon' : 'home.evening'); }
const TODAY: Record<string, Key> = { 'case.created': 'act.e.created', 'evidence.uploaded': 'act.e.uploaded', 'evidence.imported': 'act.e.imported', 'evidence.import.failed': 'act.e.failed',
  'assistant.question': 'act.e.ask', 'finding.observation.saved': 'act.e.observation', 'finding.verified': 'act.e.verified', 'finding.rejected': 'act.e.rejected',
  'report.exported': 'act.e.report', 'records.exported': 'act.e.exported', 'evidence.certificate.drafted': 'act.e.cert', 'subject.added': 'act.e.subject' };

function V5Dashboard() {
  useLang();
  const s = useSession();
  const q = useQuery({ queryKey: ['v5home'], queryFn: () => v5Case.home(), refetchInterval: 10000 });
  useEffect(() => { document.title = `${t('nav.home')} · ANIK`; }, []);
  if (!q.data) return <Skeleton lines={6} />;
  const d = q.data;
  const last = d.last;
  const tiles = [
    { n: d.need_action, l: t('home.needAction'), to: last ? `/cases/${last.id}/evidence` : '/cases' },
    { n: d.to_verify, l: t('home.toVerify'), to: last ? `/cases/${last.id}/findings` : '/cases' },
    { n: d.processing, l: t('home.processing'), to: last ? `/cases/${last.id}/evidence` : '/cases' },
    { n: d.cases, l: t('home.openCases'), to: '/cases' },
  ];
  const today = (d.today || []).filter((x) => TODAY[x.event]);
  return (
    <div className="v6home">
      <h1 className="v6greet">{greeting()}, <span data-data>{s ? firstName(s.officer.name) : ''}</span></h1>
      {last ? (
        <section className="v6continue panel">
          <div className="grow">
            <div className="tiny muted">{t('home.continueLabel')}</div>
            <div className="v6continue-title" data-data>{last.title}</div>
            <div className="small muted"><span className="mono">{last.id}</span> · {t('home.continueStats', { files: last.files, rows: fmtNum(last.rows) })} · {t('home.lastWork', { at: fmtDateTime(fromUnix(last.at)) })}</div>
          </div>
          <Link to={`/cases/${last.id}`} className="btn primary">{t('home.continueGo')}<ArrowRight size={18} aria-hidden="true" /></Link>
        </section>
      ) : (
        <section className="v6continue panel"><div className="grow">{t('home.noCase')}</div><Link to="/cases/new" className="btn primary">{t('dash.newCase')}<ArrowRight size={18} aria-hidden="true" /></Link></section>
      )}
      <section className="v6tiles" aria-label={t('home.counts')}>
        {tiles.map((x) => (
          <Link key={x.l} to={x.to} className="v6tile plain"><span className="v6tile-n">{x.n}</span><span className="v6tile-l">{x.l}<ArrowRight size={16} aria-hidden="true" /></span></Link>
        ))}
      </section>
      <section className="panel v6today" aria-labelledby="today-h">
        <h2 id="today-h">{t('home.today')}</h2>
        {!today.length ? <p className="muted small">{t('home.todayNone')}</p> : (
          <ul className="v6act-list">
            {today.map((x, i) => (
              <li key={i}><span className="dot" aria-hidden="true" />
                <div><div className="small">{t(TODAY[x.event], { format: '', analysis: '', line: '' })} <Link to={`/cases/${x.case}`} className="mono tiny">{x.case}</Link></div>
                  <div className="tiny muted"><span data-data>{officerName(x.officer)}</span> · {fmtDateTime(fromUnix(x.at))}</div></div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function Dashboard() { return <V5Dashboard />; }
