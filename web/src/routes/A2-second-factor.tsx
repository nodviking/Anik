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
  // The unit server verifies authenticator codes (RFC 6238); security keys need WebAuthn on the station (BUGS.md).
  const methods = ['Authenticator app'];
  const [method, setMethod] = useState<string>(methods[0] || 'Authenticator app');
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [trust, setTrust] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [training, setTraining] = useState('');
  const sent = useRef(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const trusted = db.deviceRegistrations.includes('STN-JPR-DESK-04');
  const isAdmin = officer?.postings.some((x) => x.roles.includes('AD'));
  useEffect(() => { document.title = 'Second factor · ANIK'; if (!p) nav('/login'); refs.current[0]?.focus(); }, [p, nav]);
  // the current code on screen: training builds only, and only while the unit server runs in training mode
  useEffect(() => { if (!__ANIK_TRAINING__) return; const tick = () => { const p = auth.pending(); if (p && !p.mfa && !sent.current) void auth.trainingCode().then(setTraining); }; tick(); const id = setInterval(tick, 5000); return () => clearInterval(id); }, []);
  const done = (r: { multiUnit: boolean; intended?: string; startPage: string }) => { bumpSession(); nav(r.multiUnit ? '/login/unit' : r.intended || (r.startPage === '/dashboard' ? '/home' : r.startPage) || '/home'); };
  const submit = async (code: string) => {
    if (busy) return;
    setBusy(true); setErr(null);
    // once the code is sent the server session is full: the training code is no longer asked for
    sent.current = true;
    try { done(await auth.verifyCode(code, trust)); }
    catch (e) {
      sent.current = false;  // a wrong code leaves the password step open: keep showing the training code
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
      <div className="eyebrow">Step 2 of 2 · {officer?.name}</div>
      <h1>Verify<span className="stop">.</span></h1>
      <p className="body2" style={{ marginBottom: 24 }}>Enter the six digit code from your authenticator app.</p>
      {method === 'Authenticator app' ? (
        <>
          <div className="code-boxes" role="group" aria-label="Six digit code">
            {digits.map((d, i) => <input key={i} ref={(el) => { refs.current[i] = el; }} inputMode="numeric" autoComplete="one-time-code" aria-label={`Digit ${i + 1}`} value={d} onChange={(e) => setAt(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Backspace' && !digits[i] && i > 0) refs.current[i - 1]?.focus(); }} maxLength={6} />)}
          </div>
          <p className="small muted" style={{ marginTop: 8 }}>Paste works. Verify turns on at the sixth digit.</p>
          {__ANIK_TRAINING__ && training && <p className="small" style={{ marginTop: 4 }}>Training server: current code <span className="mono">{training.slice(0, 3)} {training.slice(3)}</span></p>}
        </>
      ) : (
        <p className="body2">Insert the key and touch it when the browser asks.</p>
      )}
      {err && <p role="alert" style={{ marginTop: 12, color: 'var(--danger)' }}><strong>{err}</strong></p>}
      {trusted && !isAdmin && <label className="check" style={{ marginTop: 16 }}><input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} /> Trust this computer for 8 hours</label>}
      <div className="stack-sm" style={{ marginTop: 24 }}>
        {method === 'Authenticator app'
          ? <Button kind="primary" className="block main" disabled={busy || digits.some((d) => !d)} onClick={() => submit(digits.join(''))}>{busy ? 'Checking' : 'Verify'}</Button>
          : <Button kind="primary" className="block main" disabled={busy} onClick={async () => { setBusy(true); try { done(await auth.verifyKey()); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } }}>{busy ? 'Waiting for the key' : 'Use security key'}</Button>}
        {method === 'Authenticator app'
          ? <Button className="block" onClick={() => setMethod('Security key')}>Use security key instead</Button>
          : <Button className="block" onClick={() => setMethod('Authenticator app')}>Use a code instead</Button>}
        <Button kind="text" onClick={() => { nav('/login'); }}>Back to sign in</Button>
      </div>
    </AccessLayout>
  );
}
