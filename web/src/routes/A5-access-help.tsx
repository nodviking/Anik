// A5 Access help
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { AccessLayout } from '../shells/Shells';
import { Button } from '../components/ui';
import { db } from '../server/store';

export default function AccessHelp() {
  useEffect(() => { document.title = 'Access help · TRINETRA'; }, []);
  const u = db.units[0];
  return (
    <AccessLayout>
      <div className="label">Access help</div>
      <h1 style={{ marginTop: 12, marginBottom: 16 }}>How to get back in</h1>
      <h2 style={{ fontSize: 18 }}><span className="secno">01</span>Forgotten password or locked account</h2>
      <ol style={{ paddingLeft: 20, marginTop: 6 }}>
        <li>Contact the unit administrator below.</li>
        <li>Your identity is checked in person or on the official phone.</li>
        <li>You receive a temporary password valid for 24 hours.</li>
        <li>You set a new password at the first sign-in.</li>
      </ol>
      <h2 style={{ fontSize: 18, marginTop: 12 }}><span className="secno">02</span>Lost phone or security key</h2>
      <ol style={{ paddingLeft: 20, marginTop: 6 }}>
        <li>Report the loss to the administrator at once. The device is disabled immediately on report.</li>
        <li>Register a new device with the administrator present.</li>
      </ol>
      <div className="panel" style={{ marginTop: 12 }}>
        <div className="label">Unit administrator</div>
        <div style={{ fontSize: 18, fontWeight: 600 }}>SI Amit Rathore</div>
        <div>{u.name}</div>
        <div className="mono">{u.adminPhone}</div>
        <div className="small muted">{u.hours}</div>
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>There is no self-service reset by email. Shared station computers and email are not trusted for account recovery.</p>
      <div className="row" style={{ marginTop: 16 }}><Link to="/login" className="btn primary plain" style={{ color: 'var(--ink-inv)' }}>Back to sign in</Link><Button icon={<Printer size={16} />} onClick={() => window.print()}>Print this page</Button></div>
    </AccessLayout>
  );
}
