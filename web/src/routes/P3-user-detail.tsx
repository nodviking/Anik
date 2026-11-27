// P3 User detail
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { admin, officerName } from '../lib/api';
import { Button, Confirm, Dialog, Field, KV, Load, PageHead, Status, useApi } from '../components/ui';
import { fmtDateTime } from '../lib/format';
import { ROLE_NAMES, type Role } from '../server/types';

export default function UserDetail() {
  const { userId = '' } = useParams();
  const q = useApi(['user', userId], () => admin.user(userId));
  const qc = useQueryClient();
  const [roles, setRoles] = useState<{ unitId: string; roles: Role[] } | null>(null);
  const [act, setAct] = useState<'mfa' | 'disable' | 'enable' | null>(null);
  const [pw, setPw] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['user', userId] });
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title={d.o.name} sub={<><span className="mono">{d.o.id}</span> · {d.o.designation} · <Status s={d.o.disabled ? 'Disabled' : 'Active'} quiet /></>} actions={d.canEdit && <>
          <Button onClick={async () => setPw(await admin.tempPassword(d.o.id))}>Issue temporary password</Button>
          <Button onClick={() => setAct('mfa')}>Reset second factor</Button>
          <Button kind="primary" onClick={() => setAct(d.o.disabled ? 'enable' : 'disable')}>{d.o.disabled ? 'Enable account' : 'Disable account'}</Button>
        </>} />
        <div className="grid">
          <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>Roles per unit</h2>{d.o.postings.map((p) => <div key={p.unitId} className="row-between" style={{ padding: '8px 0', borderBottom: '1px solid var(--ink-15)' }}><span>{d.units.find((u) => u.id === p.unitId)?.name}<div className="small muted">{p.roles.map((r) => ROLE_NAMES[r]).join(', ')}{p.readOnly ? ', read-only posting' : ''}</div></span>{d.canEdit && !d.isSelf && <Button small onClick={() => setRoles({ unitId: p.unitId, roles: [...p.roles] })}>Change roles</Button>}</div>)}
            {d.isSelf && <p className="why">Administrators cannot change their own roles.</p>}
            <p className="small muted" style={{ marginTop: 8 }}>Administrator accounts see no case data unless separately added to a case, which is flagged to the supervisor.</p></section>
          <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>Security</h2><KV rows={[['Second-factor devices', d.o.mfa.map((m) => `${m.name} (${m.kind})`).join(', ') || 'None; must register at next sign-in'], ['Last sign-in', d.o.lastSignIn ? fmtDateTime(d.o.lastSignIn) : 'Never'], ['Active sessions', d.sessions.length], ['Temporary password', d.o.tempPassword ? 'Issued, must change at sign-in' : 'No'], ['Case memberships', d.memberships.map((m) => `${m.id} (${m.role})`).join(', ') || 'None']]} /></section>
          <section className="span-12 panel"><h2 style={{ marginBottom: 8 }}>Changes to this account</h2><ul className="list-ruled">{d.o.history.slice().reverse().map((h, i) => <li key={i} className="item"><span className="nowrap small">{fmtDateTime(h.at)}</span><span className="grow">{h.what}<div className="small muted">By {officerName(h.by)}. Reason: {h.reason}</div></span></li>)}{!d.o.history.length && <li className="item muted">No changes recorded.</li>}</ul><p className="small"><Link to={`/admin/audit?officer=${d.o.id}`}>Audit events of this officer</Link></p></section>
        </div>
        {roles && <RolesDialog id={d.o.id} {...roles} onClose={() => setRoles(null)} onDone={refresh} />}
        {act && <Confirm title={act === 'mfa' ? `Reset the second factor of ${d.o.name}?` : act === 'disable' ? `Disable the account of ${d.o.name}?` : `Enable the account of ${d.o.name}?`} body={<p>{act === 'mfa' ? 'All devices are removed. The officer registers a new device at the next sign-in.' : act === 'disable' ? 'All sessions end at once. Case memberships stay so work remains attributed.' : 'The officer can sign in again.'}</p>} action={act === 'mfa' ? 'Reset second factor' : act === 'disable' ? 'Disable account' : 'Enable account'} reason onClose={() => setAct(null)} onConfirm={async (r) => { if (act === 'mfa') await admin.resetMfa(d.o.id, r); else await admin.setDisabled(d.o.id, act === 'disable', r); refresh(); }} />}
        {pw && <Dialog title="Temporary password issued" onClose={() => setPw(null)} actions={<Button kind="primary" onClick={() => setPw(null)}>Close</Button>}><p>Shown once. Valid for 24 hours. Hand it over in person.</p><p className="mono" style={{ fontSize: 22 }}>{pw}</p></Dialog>}
      </>
    )}</Load>
  );
}
function RolesDialog({ id, unitId, roles, onClose, onDone }: { id: string; unitId: string; roles: Role[]; onClose: () => void; onDone: () => void }) {
  const [r, setR] = useState<Role[]>(roles), [reason, setReason] = useState(''), [err, setErr] = useState<string | null>(null);
  return <Dialog title="Change the roles of this officer?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { try { await admin.setRoles(id, unitId, r, reason); onDone(); onClose(); } catch (e) { setErr((e as Error).message); } }}>Save roles</Button></>}>
    <p>Give the minimum roles needed. The officer is notified.</p>
    {(Object.keys(ROLE_NAMES) as Role[]).map((k) => <label key={k} className="check"><input type="checkbox" checked={r.includes(k)} onChange={(e) => setR(e.target.checked ? [...r, k] : r.filter((x) => x !== k))} />{ROLE_NAMES[k]}</label>)}
    <Field label="Reason" required id="rr" error={err} help="Usually the posting order number."><input id="rr" className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
  </Dialog>;
}
