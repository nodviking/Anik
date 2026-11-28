// Q4 Maintenance
import { ist, fmtDateTime } from '../lib/format';
import { t, useLang } from '../i18n';

export default function Maintenance() {
  useLang();
  const start = ist(2026, 11, 29, 22, 0), end = ist(2026, 11, 30, 1, 0);
  return (
    <>
      <div className="label">{t('pg.q4.1')}</div>
      <h1 style={{ fontSize: 34, margin: '8px 0 12px' }}>{t('pg.q4.2')}</h1>
      <p>{t('pg.q4.3')}<strong>{fmtDateTime(start)}</strong> {t('q4.to')} <strong>{fmtDateTime(end)}</strong>{t('pg.q4.4')}</p>
      <p>{t('q4.kept', { at: fmtDateTime(end) })}</p>
      <p className="small muted">{t('q4.release')}</p>
    </>
  );
}
