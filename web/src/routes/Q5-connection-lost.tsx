// Q5 Connection lost: reading continues, note drafts queue, reconnection is automatic.
import { useEffect, useState } from 'react';
import { Button, PageHead, Banner } from '../components/ui';
import { t } from '../i18n';

export default function ConnectionLost() {
  const [online, setOnline] = useState(navigator.onLine);
  const [tries, setTries] = useState(1);
  const [last, setLast] = useState(new Date());
  let queued = 0; try { queued = sessionStorage.getItem('trinetra.noteQueue') ? 1 : 0; } catch { /* storage blocked */ }
  useEffect(() => { const on = () => setOnline(true), off = () => setOnline(false); window.addEventListener('online', on); window.addEventListener('offline', off); const id = setInterval(() => { setTries((x) => x + 1); setLast(new Date()); setOnline(navigator.onLine); }, 10000); return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); clearInterval(id); }; }, []);
  return (
    <>
      <PageHead title="Connection to the unit server" sub="Station networks drop often. This page explains what happens when they do." actions={<Button kind="primary" onClick={() => { setTries(tries + 1); setLast(new Date()); setOnline(navigator.onLine); }}>Retry now</Button>} />
      {online ? <Banner>Connected. {queued ? 'One queued note draft is waiting to be sent.' : 'No queued note drafts.'}</Banner> : <Banner>{t('state.offline')} Attempt {tries} at {last.toLocaleTimeString('en-GB')}.</Banner>}
      <section className="panel"><ul>
        <li>What is on screen stays readable while the connection is down.</li>
        <li>Notes typed while offline are saved locally, encrypted, and sent when the connection returns, with a confirmation.</li>
        <li>Evidence files and record tables are never stored in browser storage.</li>
        <li>Reconnection is tried every 10 seconds without any action from you.</li>
      </ul></section>
    </>
  );
}
