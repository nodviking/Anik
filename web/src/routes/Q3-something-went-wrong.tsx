// Q3 Something went wrong: plain words, reference number, work kept.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../components/ui';
import { me } from '../lib/api';
import { t, useLang } from '../i18n';

export default function SomethingWentWrong() {
  useLang();
  const [sp] = useSearchParams();
  const ref = useMemo(() => sp.get('ref') || 'ERR-' + Math.floor(100000 + Math.random() * 899999), [sp]);
  const from = sp.get('from') || '';
  const [sent, setSent] = useState(false);
  return (
    <>
      <div className="label">{t('pg.q3.1')}</div>
      <h1 style={{ fontSize: 34, margin: '8px 0 12px' }}>{t('pg.q3.2')}</h1>
      <p>{t('q3.kept')}</p>
      <p>{t('pg.q3.3')}<span className="mono" style={{ fontSize: 20 }}>{ref}</span>{t('pg.q3.4')}</p>
      <div className="row" style={{ marginTop: 16 }}><Button kind="primary" onClick={() => (from ? (location.href = from) : history.back())}>{t('pg.q3.5')}</Button><Button disabled={sent} onClick={async () => { await me.messageAdmin(`Error ${ref}`, `Page ${from || 'unknown'}. No case data included.`, 'Q3'); setSent(true); }}>{sent ? t('q3.reported') : t('common.report')}</Button></div>
      <p className="small muted" style={{ marginTop: 12 }}>{t('pg.q3.6')}</p>
    </>
  );
}
