// A1 Sign in: StoreEnv split sheet (dark showcase left, clean form right), zero repeated elements.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, HelpCircle, ShieldCheck, Lock, Server } from 'lucide-react';
import { AccessLayout, DeviceLine } from '../shells/Shells';
import { Logo } from '../shell/Rail';
import { auth, ApiError } from '../lib/api';
import { Button, Field } from '../components/ui';
import { bumpSession } from '../shells/session';

const TRAINING = [
  ['RJ-CYB-2231', 'Insp. Rajveer Shekhawat, IO'], ['RJ-CYB-2417', 'SI M. Choudhary, IO'], ['RJ-CYB-3058', 'HC Pooja Meena, Analyst'], ['RJ-CYB-1102', 'ACP Sunita Meena, Supervisor'],
  ['RJ-CYB-2690', 'SI Amit Rathore, Administrator'], ['RJ-LGL-0412', 'Sh. R. K. Bhatia, Legal reviewer'], ['RJ-AUD-0207', 'Insp. Vikram Joshi, Auditor'], ['RJ-CYB-1187', 'DSP Arvind Singh, Supervisor'],
];

export default function SignIn() {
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
  useEffect(() => { document.title = 'Sign in · ANIK'; (remembered ? document.getElementById('pw') : idRef.current)?.focus(); }, [remembered]);
  const submit = async () => {
    if (busy) return;
    setErr(null);
    if (!id.trim() || !pw) { setErr('Enter your Officer ID and password.'); return; }
    setBusy(true);
    try {
      await auth.login(id, pw);
      const next = sp.get('next');
      if (next) auth.setIntended(next);
      bumpSession();
      nav('/login/verify');
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'The unit server did not answer. Try again.'); setPw(''); }
    finally { setBusy(false); }
  };

  const split = (
    <>
      <div className="access-hero-top" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Logo size={28} />
        <span className="access-badge"><span className="dot" aria-hidden="true" />Unit Server · Offline Ready</span>
      </div>
      <div className="access-hero-body">
        <p className="access-kicker">CDR, IPDR and tower dump investigation workspace.</p>
        <div className="access-wordmark">Anik<span className="stop">.</span></div>
        <ul className="access-pillars">
          <li><ShieldCheck size={16} aria-hidden="true" /><span>Write-once operator originals verified with SHA-256.</span></li>
          <li><Server size={16} aria-hidden="true" /><span>Local AI and analytics; zero data leaves the unit server.</span></li>
          <li><Lock size={16} aria-hidden="true" /><span>Row-level provenance and four-eyes finding verification.</span></li>
        </ul>
      </div>
    </>
  );

  const under = (
    <div className="access-under">
      <div className="row" style={{ justifyContent: 'center', gap: 16 }}>
        <p className="under" style={{ margin: 0 }}>Authorised use only. Every action is recorded.</p>
        <DeviceLine />
      </div>
      <details className="access-training">
        <summary>Training server accounts (synthetic data · password <span className="mono">Anik@2026</span>)</summary>
        <div className="chips" style={{ justifyContent: 'center', marginTop: 10, marginBottom: 0 }}>
          {TRAINING.map(([a, b]) => <button key={a} type="button" className="chip" title={b} onClick={() => { setId(a); setPw('Anik@2026'); }}><span className="mono">{a}</span><span className="muted">{b.split(', ')[1]}</span></button>)}
        </div>
      </details>
    </div>
  );

  return (
    <AccessLayout split={split} under={under}>
      <h1>Sign in<span className="stop">.</span></h1>
      <p className="body2" style={{ marginBottom: 24 }}>Officer ID and password, then a second factor.</p>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        <Field label="Officer ID" id="oid" help="For example RJ-CYB-2231. Not your email address.">
          <input ref={idRef} id="oid" className="input mono" autoComplete="username" value={id} onChange={(e) => setId(e.target.value.toUpperCase())} spellCheck={false} />
        </Field>
        <Field label="Password" id="pw">
          <div className="pw-wrap">
            <input id="pw" className="input" type={show ? 'text' : 'password'} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyUp={(e) => setCaps(e.getModifierState('CapsLock'))} onKeyDown={(e) => setCaps(e.getModifierState('CapsLock'))} />
            <button type="button" className="pw-eye" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
          </div>
        </Field>
        {caps && <p className="small" role="status"><strong>Caps Lock is on.</strong></p>}
        {err && <p role="alert" style={{ marginBottom: 12, color: 'var(--danger)' }}><strong>{err}</strong></p>}
        <Button kind="primary" className="block main" disabled={busy} onClick={submit} type="submit">{busy ? 'Checking' : 'Sign in'}</Button>
      </form>
      <div className="row-between" style={{ marginTop: 20 }}>
        <Link to="/access-help" className="small"><HelpCircle size={15} style={{ verticalAlign: -3 }} /> Help with access</Link>
        <span className="small muted">Works without internet</span>
      </div>
    </AccessLayout>
  );
}
