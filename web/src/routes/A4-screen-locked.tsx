// A4 Screen locked
import { isDesktop } from '../lib/desktop';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { AccessLayout } from '../shells/Shells';
import { auth, ApiError } from '../lib/api';
import { Button, Field } from '../components/ui';
import { bumpSession } from '../shells/session';
import { db } from '../server/store';
import { queryClient } from '../App';
import { t, useLang } from '../i18n';

export default function ScreenLocked() {
  useLang();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const p = auth.pending();
  const o = p ? db.officers.find((x) => x.id === p.officerId) : undefined;
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { document.title = 'Screen locked · ANIK'; ref.current?.focus(); if (p && !p.locked) auth.lock(); }, [p]);
  // Content of the workspace is removed from the page while locked; it reloads from the server on unlock.
  useEffect(() => { queryClient.removeQueries(); }, []);
  const unlock = async () => {
    try { await auth.unlock(pw); bumpSession(); nav(sp.get('next') || '/home', { replace: true }); }
    catch (e) { setErr(e instanceof ApiError ? e.message : 'Try again.'); setPw(''); }
  };
  return (
    <AccessLayout>
      <div className="label"><Lock size={14} style={{ verticalAlign: -2 }} />{t('pg.a4.2')}</div>
      <h1 style={{ marginTop: 12 }}>{o?.name}</h1>
      <p className="muted" style={{ marginBottom: 20 }}>{t('pg.a4.3')}</p>
      <form onSubmit={(e) => { e.preventDefault(); unlock(); }}>
        <Field label={t('pg.a4.1')} id="lpw" error={err}><input ref={ref} id="lpw" type="password" className="input big" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></Field>
        <div className="row"><Button kind="primary" type="submit" onClick={unlock}>{t('pg.a4.4')}</Button>{isDesktop() && <Button onClick={async () => { try { await auth.unlockWithDevice(); bumpSession(); nav(sp.get('next') || '/home', { replace: true }); } catch (e) { setErr((e as Error).message); } }}>{t('pg.a4.5')}</Button>}<Button onClick={() => { auth.logout('You signed out from the locked screen.'); bumpSession(); nav('/logout?reason=you'); }}>{t('pg.a4.6')}</Button></div>
      </form>
      <p className="small muted" style={{ marginTop: 24 }}>{t('pg.a4.7')}</p>
    </AccessLayout>
  );
}
