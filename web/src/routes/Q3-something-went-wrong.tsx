// Q3 Something went wrong: plain words, reference number, work kept.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../components/ui';
import { me } from '../lib/api';

export default function SomethingWentWrong() {
  const [sp] = useSearchParams();
  const ref = useMemo(() => sp.get('ref') || 'ERR-' + Math.floor(100000 + Math.random() * 899999), [sp]);
  const from = sp.get('from') || '';
  const [sent, setSent] = useState(false);
  return (
    <>
      <div className="label">Something went wrong</div>
      <h1 style={{ fontSize: 34, margin: '8px 0 12px' }}>The unit server could not complete this page</h1>
      <p>Anything you typed is kept. Try again; the problem is often temporary on the station network.</p>
      <p>Reference number <span className="mono" style={{ fontSize: 20 }}>{ref}</span>. It matches the entry in the server log.</p>
      <div className="row" style={{ marginTop: 16 }}><Button kind="primary" onClick={() => (from ? (location.href = from) : history.back())}>Try again</Button><Button disabled={sent} onClick={async () => { await me.messageAdmin(`Error ${ref}`, `Page ${from || 'unknown'}. No case data included.`, 'Q3'); setSent(true); }}>{sent ? 'Reported to administrator' : 'Report to administrator'}</Button></div>
      <p className="small muted" style={{ marginTop: 12 }}>The report sends only the reference number and page address. No case data is included.</p>
    </>
  );
}
