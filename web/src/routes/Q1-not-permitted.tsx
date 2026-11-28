// Q1 Not permitted: the same message whether the item exists or not.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { system } from '../lib/api';
import { Button, Field } from '../components/ui';
import { useSession } from '../shells/session';
import { t, useLang } from '../i18n';

export default function NotPermitted() {
  useLang();
  const [sp] = useSearchParams();
  const from = sp.get('from') || '';
  const s = useSession();
  const [r, setR] = useState('');
  const [sent, setSent] = useState(false);
  return (
    <>
      <div className="label">{t('pg.q1.2')}</div>
      <h1 style={{ fontSize: 34, margin: '8px 0 12px' }}>{t('pg.q1.3')}</h1>
      <p>{from && <span className="mono">{from}</span>} {t('q1.why')}</p>
      {s && (sent ? <p><strong>{t('pg.q1.4')}</strong>{t('pg.q1.5')}</p> : <div style={{ marginTop: 16 }}>
        <Field label={t('pg.q1.1')} required id="rr"><textarea id="rr" className="input" value={r} onChange={(e) => setR(e.target.value)} /></Field>
        <Button kind="primary" disabled={!r.trim()} onClick={async () => { await system.requestAccess(from, r); setSent(true); }}>{t('pg.q1.6')}</Button>
      </div>)}
      <p style={{ marginTop: 24 }}><Link to="/dashboard">{t('pg.q1.7')}</Link></p>
    </>
  );
}
