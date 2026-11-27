// B6 Sign-in and security
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { me, auth } from '../lib/api';
import { Button, Confirm, Dialog, Field, Load, PageHead, Saved, useApi, useSaved } from '../components/ui';
import { fmtDateTime } from '../lib/format';

export default function Security() {
  const q = useApi(['security'], () => me.sessions());
  const qc = useQueryClient();
  const [cur, setCur] = useState(''), [n1, setN1] = useState(''), [n2, setN2] = useState(''), [elsewhere, setElsewhere] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, flash] = useSaved();
  const [add, setAdd] = useState(false);
  const [rm, setRm] = useState<string | null>(null);
  const [endAll, setEndAll] = useState(false);
  const [reconfirm, setReconfirm] = useState(false);
  const checks = [[n1.length >= 12, 'At least 12 characters.'], [n1 === n2 && !!n1, 'Both entries match.'], [!!n1 && n1 !== cur, 'Different from the current password.']] as const;
  const refresh = () => qc.invalidateQueries({ queryKey: ['security'] });
  const guard = (fn: () => void) => () => { if (q.data?.needsReconfirm && !reconfirm) { setReconfirm(true); return; } fn(); };
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Sign-in and security" sub="Change your password, manage second-factor devices and see where you are signed in." />
        <div className="grid">
          <section className="span-6 panel">
            <h2 style={{ marginBottom: 12 }}>Change password <Saved show={saved} /></h2>
            <Field label="Current password" id="cp"><input id="cp" type="password" className="input" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
            <Field label="New password" id="np"><input id="np" type="password" className="input" value={n1} onChange={(e) => setN1(e.target.value)} /></Field>
            <Field label="New password again" id="np2" error={err}><input id="np2" type="password" className="input" value={n2} onChange={(e) => setN2(e.target.value)} /></Field>
            <ul className="small" style={{ paddingLeft: 18 }}>{checks.map(([ok, l]) => <li key={l} style={{ fontWeight: ok ? 600 : 400 }}>{ok ? 'Met: ' : 'Not yet: '}{l}</li>)}<li>Not one of your last 5 passwords (checked on saving).</li></ul>
            <label className="check"><input type="checkbox" checked={elsewhere} onChange={(e) => setElsewhere(e.target.checked)} /> Sign out on other computers</label>
            <Button kind="primary" disabled={!checks.every((c) => c[0])} onClick={async () => { try { await me.changePassword(cur, n1, elsewhere); setCur(''); setN1(''); setN2(''); setErr(null); flash(); refresh(); } catch (e) { setErr((e as Error).message); } }}>Change password</Button>
          </section>
          <section className="span-6 panel">
            <div className="panel-head"><h2>Second-factor devices</h2><Button onClick={guard(() => setAdd(true))}>Add device</Button></div>
            <ul className="list-ruled">{d.devices.map((x) => <li key={x.id} className="item"><div className="grow"><div className="t">{x.name}</div><div className="small muted">{x.kind} · added {fmtDateTime(x.addedAt)}{x.lastUsed ? ` · last used ${fmtDateTime(x.lastUsed)}` : ''}</div></div><Button small kind="text" onClick={async () => { const nm = prompt('New name for this device', x.name); if (nm) { await me.renameDevice(x.id, nm); refresh(); } }}>Rename</Button><Button small disabled={d.devices.length <= 1} why="At least one device must remain." onClick={guard(() => setRm(x.id))}>Remove</Button></li>)}</ul>
            {d.devices.length <= 1 && <p className="why">The last device cannot be removed.</p>}
          </section>
          <section className="span-12 panel">
            <div className="panel-head"><h2>Active sessions</h2><Button onClick={() => setEndAll(true)} disabled={d.list.length <= 1}>End all other sessions</Button></div>
            <ul className="list-ruled">{d.list.map((s) => <li key={s.id} className="item"><div className="grow"><div className="t">{s.computer}{s.id === d.current && ' (this computer)'}</div><div className="small muted">{s.network} · since {fmtDateTime(s.createdAt)} · last activity {fmtDateTime(s.lastSeen)}</div></div>{s.id !== d.current && <Button small onClick={async () => { await me.endSession(s.id); refresh(); }}>End session</Button>}</li>)}</ul>
          </section>
        </div>
        {add && <AddDevice onClose={() => setAdd(false)} onDone={refresh} />}
        {rm && <Confirm title="Remove this second-factor device?" body={<p>Codes from this device stop working at once.</p>} action="Remove device" onClose={() => setRm(null)} onConfirm={async () => { await me.removeDevice(rm); refresh(); }} />}
        {endAll && <Confirm title="End all other sessions?" body={<p>Every other computer signed in as you shows the signed-out page at once. This computer stays signed in.</p>} action="End other sessions" onClose={() => setEndAll(false)} onConfirm={async () => { await me.endOthers(); refresh(); }} />}
        {reconfirm && <Reconfirm onClose={() => setReconfirm(false)} />}
      </>
    )}</Load>
  );
}
function AddDevice({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<'Authenticator app' | 'Security key'>('Authenticator app');
  const [name, setName] = useState('');
  return <Dialog title="Add a second-factor device?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { await me.addDevice(kind, name); onDone(); onClose(); }}>Add device</Button></>}>
    <div className="radio-cards">{(['Authenticator app', 'Security key'] as const).map((k) => <label key={k} className={kind === k ? 'on' : ''}><input type="radio" checked={kind === k} onChange={() => setKind(k)} />{k}</label>)}</div>
    {kind === 'Authenticator app' ? <div style={{ margin: '16px 0' }}><QrBlock /><p className="small muted">Scan with the issued authenticator app, then enter a name below.</p></div> : <p style={{ margin: '16px 0' }}>Insert the key and touch it when the browser asks.</p>}
    <Field label="Device name" id="dn" help='For example "Personal phone".'><input id="dn" className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
  </Dialog>;
}
function QrBlock() {
  const cells = Array.from({ length: 21 * 21 }, (_, i) => ((i * 7919) % 13) < 6 || (i % 21 < 7 && Math.floor(i / 21) < 7));
  return <svg width="168" height="168" viewBox="0 0 21 21" role="img" aria-label="Setup code for the authenticator app" style={{ border: '8px solid var(--surface)', background: 'var(--surface)' }}>{cells.map((on, i) => on ? <rect key={i} x={i % 21} y={Math.floor(i / 21)} width="1" height="1" fill="var(--ink)" /> : null)}</svg>;
}
function Reconfirm({ onClose }: { onClose: () => void }) {
  const [pw, setPw] = useState(''); const [err, setErr] = useState<string | null>(null);
  return <Dialog title="Confirm your password to change security settings?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { try { await auth.unlock(pw); onClose(); } catch (e) { setErr((e as Error).message); } }}>Confirm password</Button></>}>
    <p>More than 5 minutes have passed since you last confirmed.</p>
    <Field label="Password" id="rp" error={err}><input id="rp" type="password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
  </Dialog>;
}
