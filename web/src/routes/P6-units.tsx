// P6 Units
import { useState } from 'react';
import { admin } from '../lib/api';
import { Button, Field, Load, PageHead, Saved, useApi, useSaved } from '../components/ui';
import type { Unit } from '../server/types';

export default function Units() {
  const q = useApi(['units'], () => admin.units());
  return <Load q={q}>{(d) => <Inner units={d.units} />}</Load>;
}
function Inner({ units }: { units: Unit[] }) {
  const [sel, setSel] = useState(units[0].id);
  const [u, setU] = useState<Unit>(structuredClone(units[0]));
  const [saved, flash] = useSaved();
  const pick = (id: string) => { setSel(id); setU(structuredClone(units.find((x) => x.id === id)!)); };
  return (
    <>
      <PageHead title="Units" sub="Unit details used across the product: names, case number format, letterhead, contacts, working hours and requisition targets." actions={<Button kind="primary" onClick={async () => { await admin.saveUnit(u); flash(); }}>Save unit settings</Button>} />
      <div className="grid">
        <nav className="span-3 panel">{units.map((x) => <button key={x.id} className="btn text block" style={{ justifyContent: 'flex-start', fontWeight: sel === x.id ? 600 : 400, color: 'var(--ink)', whiteSpace: 'normal', textAlign: 'left', height: 'auto', padding: '8px 0' }} onClick={() => pick(x.id)}>{x.name}</button>)}</nav>
        <section className="span-9 panel">
          <Saved show={saved} />
          <div className="formgrid">
            <Field label="Name" id="un"><input id="un" className="input" value={u.name} onChange={(e) => setU({ ...u, name: e.target.value })} /></Field>
            <Field label="Code" id="uc"><input id="uc" className="input mono" value={u.code} onChange={(e) => setU({ ...u, code: e.target.value })} /></Field>
            <Field label="Case number format" id="uf" help="Applied to new cases only."><input id="uf" className="input mono" value={u.caseFormat} onChange={(e) => setU({ ...u, caseFormat: e.target.value })} /></Field>
            <Field label="Working hours" id="uh"><input id="uh" className="input" value={u.hours} onChange={(e) => setU({ ...u, hours: e.target.value })} /></Field>
            <Field label="Administrator phone" id="up"><input id="up" className="input mono" value={u.adminPhone} onChange={(e) => setU({ ...u, adminPhone: e.target.value })} /></Field>
            <Field label="Idle lock after (minutes, 5 to 30)" id="ui"><input id="ui" className="input" inputMode="numeric" value={u.idleMinutes} onChange={(e) => setU({ ...u, idleMinutes: Math.min(30, Math.max(5, +e.target.value || 15)) })} /></Field>
          </div>
          <Field label="Letterhead" id="ul"><input id="ul" className="input" value={u.letterhead} onChange={(e) => setU({ ...u, letterhead: e.target.value })} /></Field>
          <h2 style={{ fontSize: 18, margin: '12px 0 8px' }}>Requisition recipients and reply targets</h2>
          <table className="t"><thead><tr><th><button>Recipient</button></th><th><button>Kind</button></th><th className="num"><button>Target days</button></th></tr></thead><tbody>{u.recipients.map((r, i) => <tr key={i}><td>{r.name}</td><td>{r.kind}</td><td className="num"><input className="input" style={{ width: 80 }} aria-label={`Target days for ${r.name}`} value={r.targetDays} onChange={(e) => setU({ ...u, recipients: u.recipients.map((x, j) => (j === i ? { ...x, targetDays: +e.target.value || 0 } : x)) })} /></td></tr>)}</tbody></table>
        </section>
      </div>
    </>
  );
}
