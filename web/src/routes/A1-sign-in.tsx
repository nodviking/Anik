// A1 Sign in
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { HelpCircle } from 'lucide-react';
import { AccessLayout } from '../shells/Shells';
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
  return (
    <AccessLayout>
      <div className="label">Cyber Police Station, Jaipur · Server TRN-JPR-01</div>
      <h1 style={{ marginTop: 12 }}>Sign in<span className="acc">to TRINETRA</span></h1>
      <p className="muted" style={{ marginBottom: 28 }}>Step 1 of 2. Officer ID and password, then the second factor.</p>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
        <Field label="Officer ID" id="oid" help="The service ID issued by your unit, for example RJ-CYB-2231. Not your email address.">
          <input ref={idRef} id="oid" className="input big mono" autoComplete="username" value={id} onChange={(e) => setId(e.target.value.toUpperCase())} spellCheck={false} />
        </Field>
        <Field label="Password" id="pw">
          <input id="pw" className="input big" type={show ? 'text' : 'password'} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyUp={(e) => setCaps(e.getModifierState('CapsLock'))} onKeyDown={(e) => setCaps(e.getModifierState('CapsLock'))} />
        </Field>
        {caps && <p className="small" role="status"><strong>Caps Lock is on.</strong></p>}
        <label className="check" style={{ marginBottom: 16 }}><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show password</label>
        {err && <p role="alert" style={{ marginBottom: 12 }}><strong>{err}</strong></p>}
        <Button kind="primary" className="block" disabled={busy} onClick={submit} type="submit" style={{ minHeight: 48, fontSize: 17 }}>{busy ? 'Checking' : 'Continue'}</Button>
      </form>
      <div className="row-between" style={{ marginTop: 20 }}>
        <Link to="/access-help"><HelpCircle size={16} style={{ verticalAlign: -3 }} /> Help with access</Link>
        <span className="small muted">No internet connection needed.</span>
      </div>
      <details style={{ marginTop: 28, borderTop: '1px solid var(--ink-15)', paddingTop: 12 }}>
        <summary className="small muted" style={{ cursor: 'pointer' }}>Training server accounts (synthetic data)</summary>
        <p className="small muted" style={{ marginTop: 8 }}>Password for all training accounts: <span className="mono">Trinetra@2026</span>. The second step shows the current training code.</p>
        <ul className="list-ruled small">{TRAINING.map(([a, b]) => <li key={a} className="row-between" style={{ padding: '4px 0' }}><button type="button" className="btn text small mono" onClick={() => { setId(a); setPw('Trinetra@2026'); }}>{a}</button><span className="muted">{b}</span></li>)}</ul>
      </details>
    </AccessLayout>
  );
}
