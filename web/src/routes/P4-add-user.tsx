// P4 Add user: minimum roles; the officer sets password and second factor at first sign-in.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { admin, unitName } from '../lib/api';
import { Button, Field, PageHead, ReqNote } from '../components/ui';
import { ROLE_NAMES, type Role } from '../server/types';
import { UNIT, UNIT2 } from '../server/store';

export default function AddUser() {
  const nav = useNavigate();
  const [f, setF] = useState({ id: '', name: '', rank: 'Sub-Inspector', designation: '', unitId: UNIT, roles: ['IO'] as Role[], reason: '' });
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (done) return (
    <>
      <PageHead title="Account created" sub="Print these one-time sign-in instructions for handover." actions={<><Button onClick={() => window.print()}>Print instructions</Button><Button kind="primary" onClick={() => nav(`/admin/users/${f.id}`)}>Open account</Button></>} />
      <div className="panel" style={{ maxWidth: 640 }}><p><strong>{f.name}</strong>, Officer ID <span className="mono">{f.id}</span></p><p>Temporary password (valid 24 hours): <span className="mono" style={{ fontSize: 20 }}>{done}</span></p><ol><li>Open TRINETRA on a station computer.</li><li>Sign in with the Officer ID and temporary password.</li><li>Set a new password of at least 12 characters.</li><li>Register the issued authenticator app or security key.</li></ol></div>
    </>
  );
  return (
    <>
      <PageHead title="Add user" sub="Create an account with the minimum roles needed." actions={<Button kind="primary" onClick={async () => { try { setDone(await admin.createUser(f)); } catch (e) { setErr((e as Error).message); } }}>Create account</Button>} />
      <div className="panel" style={{ maxWidth: 820 }}>
        <ReqNote />
        {err && <p><strong>{err}</strong></p>}
        <div className="formgrid">
          <Field label="Officer ID" required id="oi" help="Unique across the state, for example RJ-CYB-3312."><input id="oi" className="input mono" value={f.id} onChange={(e) => setF({ ...f, id: e.target.value.toUpperCase() })} /></Field>
          <Field label="Name with rank" required id="on"><input id="on" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="SI R. Gurjar" /></Field>
          <Field label="Rank" required id="or"><select id="or" className="input" value={f.rank} onChange={(e) => setF({ ...f, rank: e.target.value })}>{['Constable', 'Head Constable', 'Assistant Sub-Inspector', 'Sub-Inspector', 'Inspector', 'DSP', 'ACP'].map((r) => <option key={r}>{r}</option>)}</select></Field>
          <Field label="Designation" id="od"><input id="od" className="input" value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} /></Field>
          <Field label="Unit" required id="ou"><select id="ou" className="input" value={f.unitId} onChange={(e) => setF({ ...f, unitId: e.target.value })}>{[UNIT, UNIT2].map((u) => <option key={u} value={u}>{unitName(u)}</option>)}</select></Field>
        </div>
        <fieldset style={{ border: 0, padding: 0, marginBottom: 16 }}><legend className="small" style={{ fontWeight: 500 }}>Roles *</legend><p className="small muted">Least privilege: give only what the posting needs.</p>{(Object.keys(ROLE_NAMES) as Role[]).map((k) => <label key={k} className="check"><input type="checkbox" checked={f.roles.includes(k)} onChange={(e) => setF({ ...f, roles: e.target.checked ? [...f.roles, k] : f.roles.filter((x) => x !== k) })} />{ROLE_NAMES[k]}</label>)}</fieldset>
        <Field label="Reason" required id="rs" help="Usually the posting order number."><input id="rs" className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      </div>
    </>
  );
}
