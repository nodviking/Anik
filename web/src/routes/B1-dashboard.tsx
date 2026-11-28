// B1 Home: one greeting, Continue on the last case, and four counts that each open their list. Nothing else.
import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { home } from '../lib/api';
import { Load, useApi } from '../components/ui';
import { nowIst } from '../lib/format';
import { t, useLang } from '../i18n';
import { useSession } from '../shells/session';
import { useQuery } from '@tanstack/react-query';
import { v5Case } from '../lib/v5';
import { legacyOn } from '../routeAccess';
import { Skeleton } from '../components/ui';

const firstName = (n: string) => n.replace(/^(Insp|SI|HC|ACP|DSP|Sh|Dr|Const)\.?\s+/, '').split(/\s+/)[0].replace(/\.$/, '');
function greeting() { const h = new Date(nowIst()).getUTCHours(); return t(h < 12 ? 'home.morning' : h < 17 ? 'home.afternoon' : 'home.evening'); }

function LegacyDashboard() {
  useLang();
  const s = useSession();
  const nav = useNavigate();
  const q = useApi(['dashboard'], () => home.dashboard());
  useEffect(() => { document.title = `${t('nav.home')} · ANIK`; }, []);
  return (
    <Load q={q} lines={6}>{(d) => {
      const last = d.openCases[0]?.c;
      const tiles = [
        { n: d.needAction, l: t('home.needAction'), to: '/inbox?filter=unread', tone: 'accent' },
        { n: d.toVerify, l: t('home.toVerify'), to: last ? `/cases/${last.id}/findings` : '/cases', tone: '' },
        { n: d.jobs.length, l: t('home.processing'), to: last ? `/cases/${last.id}/evidence` : '/cases', tone: 'grey' },
        { n: d.reqs.length, l: t('home.requests'), to: '/requisitions', tone: '' },
      ];
      return (
        <>
          <section className="hm-hero" data-level="1" aria-labelledby="hm-name">
            <div className="hm-hero-l">
              <span className="hm-hero-eb" data-data>{d.unitName}</span>
              <div><p className="hm-hero-g">{greeting()},</p><h1 id="hm-name" className="hm-hero-n"><span data-data>{s ? firstName(s.officer.name) : ''}</span><span className="stop">.</span></h1></div>
            </div>
            <div className="hm-hero-r">
              <p className="hm-hero-status" data-data={last ? '' : undefined}>{last ? t('home.lastCase', { title: last.title || last.id }) : t('home.noCase')}</p>
              <div className="hm-act">
                {last ? <button type="button" className="btn primary hm-act-cta" onClick={() => nav(`/cases/${last.id}`)}>{t('home.continueLabel')} <span data-data>{last.title || last.id}</span><ArrowRight size={18} aria-hidden="true" /></button>
                  : <button type="button" className="btn primary hm-act-cta" onClick={() => nav('/cases/new')}>{t('dash.newCase')}<ArrowRight size={18} aria-hidden="true" /></button>}
              </div>
            </div>
          </section>
          <section className="hm-block" aria-label={t('home.counts')}>
            <div className="hm-tiles">{tiles.map((x) => (
              <Link key={x.l} to={x.to} className={`hm-tile plain ${x.tone}`}><span className="hm-tile-n">{x.n}</span><span className="hm-tile-l">{x.l}<ArrowRight size={18} aria-hidden="true" /></span></Link>
            ))}</div>
          </section>
        </>
      );
    }}</Load>
  );
}

/** Home on the v5 path: the counts come from the unit server's cases. */
function V5Dashboard() {
  useLang();
  const s = useSession();
  const nav = useNavigate();
  const q = useQuery({ queryKey: ['v5home'], queryFn: () => v5Case.home(), refetchInterval: 5000 });
  useEffect(() => { document.title = `${t('nav.home')} · ANIK`; }, []);
  if (!q.data) return <Skeleton lines={6} />;
  const d = q.data;
  const last = d.last;
  const tiles = [
    { n: d.need_action, l: t('home.needAction'), to: last ? `/cases/${last.id}/evidence` : '/cases', tone: 'accent' },
    { n: d.to_verify, l: t('home.toVerify'), to: last ? `/cases/${last.id}/findings` : '/cases', tone: '' },
    { n: d.processing, l: t('home.processing'), to: last ? `/cases/${last.id}/evidence` : '/cases', tone: 'grey' },
    { n: d.cases, l: t('home.openCases'), to: '/cases', tone: '' },
  ];
  return (
    <>
      <section className="hm-hero" data-level="1" aria-labelledby="hm-name">
        <div className="hm-hero-l">
          <div><p className="hm-hero-g">{greeting()},</p><h1 id="hm-name" className="hm-hero-n"><span data-data>{s ? firstName(s.officer.name) : ''}</span><span className="stop">.</span></h1></div>
        </div>
        <div className="hm-hero-r">
          <p className="hm-hero-status">{last ? t('home.lastCaseOnly') : t('home.noCase')}</p>
          <div className="hm-act">
            {last ? <button type="button" className="btn primary hm-act-cta" onClick={() => nav(`/cases/${last.id}`)}>{t('home.continueLabel')} <span data-data>{last.title}</span><ArrowRight size={18} aria-hidden="true" /></button>
              : <button type="button" className="btn primary hm-act-cta" onClick={() => nav('/cases/new')}>{t('dash.newCase')}<ArrowRight size={18} aria-hidden="true" /></button>}
          </div>
        </div>
      </section>
      <section className="hm-block" aria-label={t('home.counts')}>
        <div className="hm-tiles">{tiles.map((x) => (
          <Link key={x.l} to={x.to} className={`hm-tile plain ${x.tone}`}><span className="hm-tile-n">{x.n}</span><span className="hm-tile-l">{x.l}<ArrowRight size={18} aria-hidden="true" /></span></Link>
        ))}</div>
      </section>
    </>
  );
}

export default function Dashboard() { return legacyOn() ? <LegacyDashboard /> : <V5Dashboard />; }
