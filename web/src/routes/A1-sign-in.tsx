// A1 Sign in
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { HelpCircle } from 'lucide-react';
import { AccessLayout, DeviceLine } from '../shells/Shells';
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
  try { remembered = localStorage.getItem('trinetra.officerId') || ''; } catch { /* storage blocked */ }
  const [id, setId] = useState(remembered);
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const idRef = useRef<HTMLInputElement>(null);
  useEffect(() => { document.title = 'Sign in · TRINETRA'; (remembered ? document.getElementById('pw') : idRef.current)?.focus(); }, [remembered]);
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
  const under = (
    <>
      <p className="under">Authorised use only. Every action is recorded.</p>
      <DeviceLine />
      <div className="chips" style={{ justifyContent: 'center', maxWidth: 720, margin: 0 }} aria-label="Training server accounts">
        <span className="small muted" style={{ width: '100%', textAlign: 'center' }}>Training server, synthetic data. Password <span className="mono">Trinetra@2026</span> for every account.</span>
        {TRAINING.map(([a, b]) => <button key={a} type="button" className="chip" title={b} onClick={() => { setId(a); setPw('Trinetra@2026'); }}><span className="mono">{a}</span><span className="muted">{b.split(', ')[1]}</span></button>)}
      </div>
    </>
  );
  return (
    <AccessLayout under={under}>
      <h1>Sign in<span className="stop">.</span></h1>
      <p className="body2" style={{ marginBottom: 24 }}>Officer ID and password, then a second factor.</p>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        <Field label="Officer ID" id="oid" help="For example RJ-CYB-2231. Not your email address.">
          <input ref={idRef} id="oid" className="input mono" autoComplete="username" value={id} onChange={(e) => setId(e.target.value.toUpperCase())} spellCheck={false} />
        </Field>
        <Field label="Password" id="pw">
          <input id="pw" className="input" type={show ? 'text' : 'password'} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyUp={(e) => setCaps(e.getModifierState('CapsLock'))} onKeyDown={(e) => setCaps(e.getModifierState('CapsLock'))} />
        </Field>
        {caps && <p className="small" role="status"><strong>Caps Lock is on.</strong></p>}
        <label className="check" style={{ marginBottom: 16 }}><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show password</label>
        {err && <p role="alert" style={{ marginBottom: 12, color: 'var(--danger)' }}><strong>{err}</strong></p>}
        <Button kind="primary" className="block main" disabled={busy} onClick={submit} type="submit">{busy ? 'Checking' : 'Continue'}</Button>
      </form>
      <div className="row-between" style={{ marginTop: 20 }}>
        <Link to="/access-help"><HelpCircle size={16} style={{ verticalAlign: -3 }} /> Help with access</Link>
        <span className="small muted">Works without internet.</span>
      </div>
    </AccessLayout>
  );
}
