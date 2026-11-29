// A1 Sign in: StoreEnv split sheet (dark showcase left, clean form right), zero repeated elements.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, HelpCircle } from 'lucide-react';
import { AccessLayout, DeviceLine } from '../shells/Shells';
import { Logo } from '../shell/Rail';
import { auth, ApiError } from '../lib/api';
import { Button, Field } from '../components/ui';
import { bumpSession } from '../shells/session';
import { LangPicker } from '../components/v5/v5ui';
import { t, useLang } from '../i18n';

// training accounts and password: training builds only, loaded from the unit server (src/training)
const TrainingAccounts = __ANIK_TRAINING__ ? lazy(() => import('../training/TrainingAids')) : null;

export default function SignIn() {
  useLang();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  let remembered = '';
  try { remembered = localStorage.getItem('anik.officerId') || ''; } catch { /* storage blocked */ }
  const [id, setId] = useState(remembered);
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const idRef = useRef<HTMLInputElement>(null);
  useEffect(() => { document.title = `${t('signin.go')} · ANIK`; (remembered ? document.getElementById('pw') : idRef.current)?.focus(); }, [remembered]);
  const submit = async () => {
    if (busy) return;
    setErr(null);
    if (!id.trim() || !pw) { setErr(t('signin.need')); return; }
    setBusy(true);
    try {
      await auth.login(id, pw);
      const next = sp.get('next');
      if (next) auth.setIntended(next);
      bumpSession();
      nav('/login/verify');
    } catch (e) { setErr(e instanceof ApiError ? e.message : t('signin.noAnswer')); setPw(''); }
    finally { setBusy(false); }
  };

  const split = <SignInArt />;

  const under = (
    <div className="access-under">
      <div className="row" style={{ justifyContent: 'center', gap: 16 }}>
        <p className="under" style={{ margin: 0 }}>{t('pg.a1.7')}</p>
        <DeviceLine />
      </div>
      {TrainingAccounts && <Suspense fallback={null}><TrainingAccounts onPick={(a, p) => { setId(a); setPw(p); }} /></Suspense>}
    </div>
  );

  return (
    <AccessLayout split={split} under={under}>
      <div className="row-between access-top"><span className="access-logo"><Logo size={30} /><span>ANIK</span></span><LangPicker compact /></div>
      <h1>{t('signin.welcome')}</h1>
      <p className="body2" style={{ marginBottom: 24 }}>{t('signin.sub')}</p>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        <Field label={t('signin.id')} id="oid" help={t('signin.idHelp')}>
          <input ref={idRef} id="oid" className="input mono" autoComplete="username" value={id} onChange={(e) => setId(e.target.value.toUpperCase())} spellCheck={false} />
        </Field>
        <Field label={t('pg.a1.1')} id="pw">
          <div className="pw-wrap">
            <input id="pw" className="input" type={show ? 'text' : 'password'} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyUp={(e) => setCaps(e.getModifierState('CapsLock'))} onKeyDown={(e) => setCaps(e.getModifierState('CapsLock'))} />
            <button type="button" className="pw-eye" aria-label={show ? t('signin.hidePw') : t('signin.showPw')} title={show ? t('signin.hidePw') : t('signin.showPw')} onClick={() => setShow(!show)}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          </div>
        </Field>
        {caps && <p className="small" role="status"><strong>{t('pg.a1.8')}</strong></p>}
        {err && <p role="alert" style={{ marginBottom: 12, color: 'var(--danger)' }}><strong>{err}</strong></p>}
        <Button kind="primary" className="block main" disabled={busy} onClick={submit} type="submit">{busy ? t('signin.checking') : t('signin.go')}</Button>
      </form>
      <div className="row-between" style={{ marginTop: 20 }}>
        <Link to="/access-help" className="small"><HelpCircle size={15} style={{ verticalAlign: -3 }} />{t('pg.a1.9')}</Link>
        <span className="small muted">{t('pg.a1.10')}</span>
      </div>
    </AccessLayout>
  );
}

/** The right half of the sign-in card: an abstract forest and lime field, no words. */
export function SignInArt() {
  return (
    <svg className="access-art" viewBox="0 0 400 520" preserveAspectRatio="xMidYMid slice" role="presentation" aria-hidden="true">
      <defs>
        <radialGradient id="ga" cx="72%" cy="18%" r="70%"><stop offset="0" stopColor="var(--lime)" stopOpacity="0.95" /><stop offset="0.45" stopColor="var(--accent)" stopOpacity="0.55" /><stop offset="1" stopColor="var(--forest)" stopOpacity="0" /></radialGradient>
        <radialGradient id="gb" cx="10%" cy="95%" r="75%"><stop offset="0" stopColor="var(--accent)" stopOpacity="0.7" /><stop offset="1" stopColor="var(--forest)" stopOpacity="0" /></radialGradient>
        <linearGradient id="gc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--forest)" /><stop offset="1" stopColor="var(--forest-2)" /></linearGradient>
      </defs>
      <rect width="400" height="520" fill="url(#gc)" />
      <rect width="400" height="520" fill="url(#gb)" />
      <path d="M-20 360 C 80 300, 150 420, 260 350 S 420 260, 440 300 L 440 540 L -20 540 Z" fill="var(--forest-2)" opacity="0.55" />
      <path d="M-20 430 C 100 380, 200 470, 300 420 S 420 380, 440 400 L 440 540 L -20 540 Z" fill="var(--forest)" opacity="0.6" />
      <rect width="400" height="520" fill="url(#ga)" />
      <circle cx="300" cy="120" r="46" fill="var(--lime)" opacity="0.9" />
    </svg>
  );
}
