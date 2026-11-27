// A2 Second factor
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AccessLayout } from '../shells/Shells';
import { auth, ApiError } from '../lib/api';
import { Button } from '../components/ui';
import { bumpSession } from '../shells/session';
import { db } from '../server/store';

export default function SecondFactor() {
  const nav = useNavigate();
  const p = auth.pending();
  const officer = p ? db.officers.find((o) => o.id === p.officerId) : undefined;
  const methods = officer?.mfa.map((d) => d.kind) || ['Authenticator app'];
  const [method, setMethod] = useState<string>(methods[0] || 'Authenticator app');
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [trust, setTrust] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [training, setTraining] = useState('');
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const trusted = db.deviceRegistrations.includes('STN-JPR-DESK-04');
  const isAdmin = officer?.postings.some((x) => x.roles.includes('AD'));
  useEffect(() => { document.title = 'Second factor · TRINETRA'; if (!p) nav('/login'); refs.current[0]?.focus(); }, [p, nav]);
  useEffect(() => { const tick = () => auth.trainingCode().then(setTraining); tick(); const id = setInterval(tick, 5000); return () => clearInterval(id); }, []);
  const done = (r: { multiUnit: boolean; intended?: string; startPage: string }) => { bumpSession(); nav(r.multiUnit ? '/login/unit' : r.intended || r.startPage || '/dashboard'); };
  const submit = async (code: string) => {
    if (busy) return;
    setBusy(true); setErr(null);
    try { done(await auth.verifyCode(code, trust)); }
    catch (e) {
      const m = e instanceof ApiError ? e.message : 'Try again.';
      if (e instanceof ApiError && e.status === 429) { bumpSession(); nav('/login'); return; }
      setErr(m); setDigits(['', '', '', '', '', '']); refs.current[0]?.focus();
    } finally { setBusy(false); }
  };
  const setAt = (i: number, v: string) => {
    const clean = v.replace(/\D/g, '');
    if (clean.length > 1) { const arr = clean.slice(0, 6).split(''); const next = [...arr, '', '', '', '', '', ''].slice(0, 6); setDigits(next); if (arr.length === 6) submit(arr.join('')); else refs.current[arr.length]?.focus(); return; }
    const next = [...digits]; next[i] = clean; setDigits(next);
    if (clean && i < 5) refs.current[i + 1]?.focus();
    if (next.every((d) => d)) submit(next.join(''));
  };
  return (
    <AccessLayout>
      <div className="label">Step 2 of 2 · {officer?.name}</div>
      <h1 style={{ marginTop: 12 }}>Second factor</h1>
      <p className="muted" style={{ marginBottom: 20 }}>Required on every new session.</p>
      <div className="radio-cards" role="radiogroup" aria-label="Method" style={{ marginBottom: 20 }}>
        {['Authenticator app', 'Security key'].map((m) => (
          <label key={m} className={method === m ? 'on' : ''}><input type="radio" name="m" checked={method === m} onChange={() => setMethod(m)} /><span><strong>{m === 'Authenticator app' ? 'Code from the authenticator app' : 'Hardware security key'}</strong><br /><span className="small muted">{m === 'Authenticator app' ? 'Six digits, changes every 30 seconds.' : 'Insert the key and touch it when the browser asks.'}{methods[0] === m ? ' Last used.' : ''}</span></span></label>
        ))}
      </div>
      {method === 'Authenticator app' ? (
        <>
          <div className="flabel small" style={{ fontWeight: 500, marginBottom: 6 }} id="codelbl">Six digit code</div>
          <div className="code-boxes" role="group" aria-labelledby="codelbl">
            {digits.map((d, i) => <input key={i} ref={(el) => { refs.current[i] = el; }} inputMode="numeric" aria-label={`Digit ${i + 1}`} value={d} onChange={(e) => setAt(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Backspace' && !digits[i] && i > 0) refs.current[i - 1]?.focus(); }} maxLength={6} />)}
          </div>
          <p className="small muted" style={{ marginTop: 8 }}>Spaces are ignored. Paste works. The code is checked on the sixth digit.</p>
          <p className="small" style={{ marginTop: 4 }}>Training server: current code <span className="mono">{training.slice(0, 3)} {training.slice(3)}</span></p>
        </>
      ) : (
        <Button kind="primary" disabled={busy} onClick={async () => { setBusy(true); try { done(await auth.verifyKey()); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } }}>{busy ? 'Waiting for the key' : 'Use security key'}</Button>
      )}
      {err && <p role="alert" style={{ marginTop: 12 }}><strong>{err}</strong></p>}
      {trusted && !isAdmin && <label className="check" style={{ marginTop: 16 }}><input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} /> Trust this computer for 8 hours (registered unit computer STN-JPR-DESK-04)</label>}
      <div className="row" style={{ marginTop: 24 }}>
        {method === 'Authenticator app' && <Button kind="primary" disabled={busy || digits.some((d) => !d)} onClick={() => submit(digits.join(''))}>{busy ? 'Checking' : 'Verify'}</Button>}
        <Button onClick={() => { nav('/login'); }}>Back</Button>
      </div>
    </AccessLayout>
  );
}
