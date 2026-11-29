// P1 Administration overview: plain status lines, anything needing action at the top.
import { Link } from 'react-router-dom';
import { admin, officerName } from '../lib/api';
import { Banner, Load, PageHead, Stats, useApi } from '../components/ui';
import { fmtBytes, fmtDate, fmtDateTime } from '../lib/format';
import { t, useLang } from '../i18n';
import { MissingTerms } from '../pratap/MissingTerms';

export default function AdminOverview() {
  useLang();
  const q = useApi(['admin'], () => admin.overview());
  return (
    <Load q={q}>{(d) => {
      const lines = [
        d.lastVerify ? `Audit chain ${d.lastVerify.ok ? 'intact' : 'broken'} at last check, ${fmtDateTime(d.lastVerify.at)}.` : t('adm1.1'),
        d.lastBackup ? `Last backup ${fmtDateTime(d.lastBackup.at)}, verified.` : t('adm1.2'),
        d.failed ? `${d.failed} background job failed and can be retried.` : t('adm1.3'),
        t('adm1.4'),
      ];
      return (
        <>
          <PageHead title={t('pg.p1.1')} sub={t('pg.p1.2')} />
          {d.adminLocked && <Banner link={{ label: t('adm1.5'), to: '/admin/audit/verify' }}>{t('pg.p1.3')}</Banner>}
          <section className="panel" style={{ marginBottom: 24 }}><ul className="list-ruled">{lines.map((l) => <li key={l} className="item">{l}</li>)}</ul></section>
          <Stats items={[{ v: d.active, l: t('adm1.s1'), to: '/admin/users?status=active' }, { v: d.disabled, l: t('adm1.s2'), to: '/admin/users?status=disabled' }, { v: d.failed, l: t('adm1.s3'), to: '/admin/system' }, { v: fmtBytes(d.storage), l: t('adm1.s4'), to: '/admin/system' }]} />
          <div className="grid" style={{ marginTop: 24 }}>
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>{t('pg.p1.4')}</h2><ul className="list-ruled">
              {d.locked.map((o) => <li key={o.id} className="item"><Link to={`/admin/users/${o.id}`}>{o.name}</Link><span className="grow small">sign-in locked until {fmtDateTime(o.lockedUntil)}</span></li>)}
              {d.requests.map((m) => <li key={m.id} className="item"><span className="grow">{officerName(m.from)}: {m.subject}<div className="small muted">{m.body}</div></span><span className="small mono">{fmtDateTime(m.at)}</span></li>)}
              {d.retention.map((k) => <li key={k.id} className="item"><Link to="/admin/retention">{k.id}</Link><span className="grow small">retention ends {fmtDate(k.retentionDate)}</span></li>)}
              {!d.locked.length && !d.requests.length && !d.retention.length && <li className="item muted">{t('pg.p1.5')}</li>}
            </ul></section>
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>{t('pg.p1.6')}</h2><ul className="list-ruled">{[['/admin/units', t('adm1.6')], ['/admin/units', t('adm1.7')], ['/admin/roles', t('adm1.8')], ['/admin/retention', t('adm1.9')], ['/admin/backups', t('adm1.10')], ['/admin/system', t('adm1.11')]].map(([to, l]) => <li key={l} className="item"><Link to={to}>{l}</Link></li>)}</ul></section>
          </div>
          <MissingTerms />
        </>
      );
    }}</Load>
  );
}
