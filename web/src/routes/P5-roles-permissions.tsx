// P5 Roles and permissions, in plain language.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { admin } from '../lib/api';
import { Button, Dialog, Field, Load, PageHead, useApi } from '../components/ui';
import { ROLE_NAMES, type Role } from '../server/types';

const ROLES = Object.keys(ROLE_NAMES) as Role[];
export default function RolesPermissions() {
  const q = useApi(['roles'], () => admin.roles());
  const qc = useQueryClient();
  const [adj, setAdj] = useState<{ permKey: string; label: string; role: Role; on: boolean } | null>(null);
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Roles and permissions" sub="What each role can do. Adjustments are allowed only where the state baseline permits, with a reason and a second administrator." />
        <div className="tablewrap"><table className="t"><thead><tr><th><button>Permission</button></th>{ROLES.map((r) => <th key={r}><button>{ROLE_NAMES[r]}</button></th>)}</tr></thead><tbody>
          {d.perms.map((p) => <tr key={p.key}><td>{p.label}{p.fixed && <div className="small"><strong>Fixed:</strong> {p.fixed}</div>}</td>{ROLES.map((r) => <td key={r}>{d.canAdjust && !p.fixed ? <button className={`chip ${p.roles.includes(r) ? 'on' : 'plain'}`} onClick={() => setAdj({ permKey: p.key, label: p.label, role: r, on: !p.roles.includes(r) })} aria-label={`${p.label} for ${ROLE_NAMES[r]}`}>{p.roles.includes(r) ? 'Yes' : 'No'}</button> : p.roles.includes(r) ? 'Yes' : 'No'}</td>)}</tr>)}
        </tbody></table></div>
        {adj && <AdjustDialog {...adj} onClose={() => setAdj(null)} onDone={() => qc.invalidateQueries({ queryKey: ['roles'] })} />}
      </>
    )}</Load>
  );
}
function AdjustDialog({ permKey: k, label, role, on, onClose, onDone }: { permKey: string; label: string; role: Role; on: boolean; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState(''), [second, setSecond] = useState(''), [err, setErr] = useState<string | null>(null);
  return <Dialog title={`${on ? 'Allow' : 'Remove'} "${label}" for ${ROLE_NAMES[role]}?`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { try { await admin.adjust(k, role, on, reason, second); onDone(); onClose(); } catch (e) { setErr((e as Error).message); } }}>Save adjustment</Button></>}>
    <p>The adjustment is marked and dated in the matrix and written to the audit log.</p>
    <Field label="Reason" required id="ar"><textarea id="ar" className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    <Field label="Second administrator approving" required id="as" error={err}><input id="as" className="input" value={second} onChange={(e) => setSecond(e.target.value)} placeholder="Officer ID" /></Field>
  </Dialog>;
}
