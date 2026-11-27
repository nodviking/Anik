// Q1 Not permitted: the same message whether the item exists or not.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { system } from '../lib/api';
import { Button, Field } from '../components/ui';
import { useSession } from '../shells/session';

export default function NotPermitted() {
  const [sp] = useSearchParams();
  const from = sp.get('from') || '';
  const s = useSession();
  const [r, setR] = useState('');
  const [sent, setSent] = useState(false);
  return (
    <>
      <div className="label">Not permitted</div>
      <h1 style={{ fontSize: 34, margin: '8px 0 12px' }}>You do not have access to this page</h1>
      <p>{from && <span className="mono">{from}</span>} needs a role or case membership you do not have. Case access is granted by the lead IO of the case; roles are granted by the unit administrator.</p>
      {s && (sent ? <p><strong>Your request was recorded.</strong> You will be told in the inbox when access is granted.</p> : <div style={{ marginTop: 16 }}>
        <Field label="Reason for access" required id="rr"><textarea id="rr" className="input" value={r} onChange={(e) => setR(e.target.value)} /></Field>
        <Button kind="primary" disabled={!r.trim()} onClick={async () => { await system.requestAccess(from, r); setSent(true); }}>Request access</Button>
      </div>)}
      <p style={{ marginTop: 24 }}><Link to="/dashboard">Back to dashboard</Link></p>
    </>
  );
}
