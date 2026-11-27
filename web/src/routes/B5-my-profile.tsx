// B5 My profile
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { me } from '../lib/api';
import { Button, Dialog, Field, KV, Load, PageHead, Status, useApi } from '../components/ui';
import { ROLE_NAMES } from '../server/types';

export default function MyProfile() {
  const q = useApi(['profile'], () => me.profile());
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="My profile" sub="What the system knows about you. Rank, postings and roles are managed by the unit administrator." actions={<Button kind="primary" onClick={() => setOpen(true)}>Request a change</Button>} />
        <div className="grid">
          <section className="span-6 panel"><h2 style={{ marginBottom: 12 }}>Identity</h2>
            <KV rows={[['Officer ID', <span className="mono">{d.officer.id}</span>], ['Name', d.officer.name], ['Rank', d.officer.rank], ['Designation', d.officer.designation], ['Official phone', <span className="mono">{d.officer.phone}</span>], ['Signature block', <span style={{ whiteSpace: 'pre-line' }}>{d.officer.signature}</span>]]} />
            <p className="small muted" style={{ marginTop: 8 }}>The signature block is printed on reports and certificate drafts.</p>
          </section>
          <section className="span-6 panel"><h2 style={{ marginBottom: 12 }}>Postings and roles</h2>
            <ul className="list-ruled">{d.units.map((u) => <li key={u.unitId} className="item"><div className="grow"><div className="t">{u.unit.name}</div><div className="small muted">{u.roles.map((r) => ROLE_NAMES[r]).join(', ')}{u.readOnly ? ' · read-only posting' : ''}</div></div></li>)}</ul>
          </section>
          <section className="span-12 panel"><h2 style={{ marginBottom: 12 }}>Case memberships</h2>
            <ul className="list-ruled">{d.memberships.map((m) => <li key={m.id} className="item"><span className="mono">{m.id}</span><Link to={`/cases/${m.id}`} className="grow">{m.title}</Link><span className="small">{m.role}</span><Status s={m.status} quiet={m.status !== 'Active'} /></li>)}</ul>
          </section>
        </div>
        {open && <Dialog title="Request a change to your profile?" onClose={() => setOpen(false)} actions={sent ? <Button kind="primary" onClick={() => setOpen(false)}>Close</Button> : <><Button onClick={() => setOpen(false)}>Cancel</Button><Button kind="primary" disabled={!text.trim()} onClick={async () => { await me.requestChange(text); setSent(true); }}>Send to administrator</Button></>}>
          {sent ? <p>Sent to SI Amit Rathore, unit administrator.</p> : <Field label="What should change" required id="rc" help="For example a new posting order number or a corrected designation."><textarea id="rc" className="input" value={text} onChange={(e) => setText(e.target.value)} /></Field>}
        </Dialog>}
      </>
    )}</Load>
  );
}
