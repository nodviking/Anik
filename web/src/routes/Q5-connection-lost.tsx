// Q5 Connection lost: reading continues, note drafts queue, reconnection is automatic.
import { useEffect, useState } from 'react';
import { Button, PageHead, Banner } from '../components/ui';
import { t, useLang } from '../i18n';

export default function ConnectionLost() {
  useLang();
  const [online, setOnline] = useState(navigator.onLine);
  const [tries, setTries] = useState(1);
  const [last, setLast] = useState(new Date());
  let queued = 0; try { queued = sessionStorage.getItem('anik.noteQueue') ? 1 : 0; } catch { /* storage blocked */ }
  useEffect(() => { const on = () => setOnline(true), off = () => setOnline(false); window.addEventListener('online', on); window.addEventListener('offline', off); const id = setInterval(() => { setTries((x) => x + 1); setLast(new Date()); setOnline(navigator.onLine); }, 10000); return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); clearInterval(id); }; }, []);
  return (
    <>
      <PageHead title={t('pg.q5.1')} sub={t('pg.q5.2')} actions={<Button kind="primary" onClick={() => { setTries(tries + 1); setLast(new Date()); setOnline(navigator.onLine); }}>{t('pg.q5.3')}</Button>} />
      {online ? <Banner>{t('q5.connected')} {queued ? t('q5.one') : t('q5.none')}</Banner> : <Banner>{t('state.offline')} {t('q5.attempt', { n: tries, at: last.toLocaleTimeString('en-GB') })}</Banner>}
      <section className="panel"><ul>
        <li>{t('pg.q5.4')}</li>
        <li>{t('pg.q5.5')}</li>
        <li>{t('pg.q5.6')}</li>
        <li>{t('pg.q5.7')}</li>
      </ul></section>
    </>
  );
}
