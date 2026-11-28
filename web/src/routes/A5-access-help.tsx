// A5 Access help
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { AccessLayout } from '../shells/Shells';
import { Button } from '../components/ui';
import { db } from '../server/store';
import { t, useLang } from '../i18n';

export default function AccessHelp() {
  useLang();
  useEffect(() => { document.title = 'Access help · ANIK'; }, []);
  const u = db.units[0];
  return (
    <AccessLayout>
      <div className="label">{t('pg.a5.1')}</div>
      <h1 style={{ marginTop: 12, marginBottom: 16 }}>{t('pg.a5.2')}</h1>
      <h2 style={{ fontSize: 18 }}><span className="secno">01</span>{t('pg.a5.3')}</h2>
      <ol style={{ paddingLeft: 20, marginTop: 6 }}>
        <li>{t('pg.a5.4')}</li>
        <li>{t('pg.a5.5')}</li>
        <li>{t('pg.a5.6')}</li>
        <li>{t('pg.a5.7')}</li>
      </ol>
      <h2 style={{ fontSize: 18, marginTop: 12 }}><span className="secno">02</span>{t('pg.a5.8')}</h2>
      <ol style={{ paddingLeft: 20, marginTop: 6 }}>
        <li>{t('pg.a5.9')}</li>
        <li>{t('pg.a5.10')}</li>
      </ol>
      <div className="panel" style={{ marginTop: 12 }}>
        <div className="label">{t('pg.a5.11')}</div>
        <div style={{ fontSize: 18, fontWeight: 600 }}>{t('pg.a5.12')}</div>
        <div data-data>{u.name}</div>
        <div className="mono">{u.adminPhone}</div>
        <div className="small muted" data-data>{u.hours}</div>
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>{t('pg.a5.13')}</p>
      <div className="row" style={{ marginTop: 16 }}><Link to="/login" className="btn primary plain" style={{ color: 'var(--ink-inv)' }}>{t('pg.a5.14')}</Link><Button icon={<Printer size={16} />} onClick={() => window.print()}>{t('pg.a5.15')}</Button></div>
    </AccessLayout>
  );
}
