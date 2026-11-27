// L1 Number lookup: where a number appears across cases, without breaking need-to-know.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { lookup } from '../lib/api';
import { Button, Dialog, Field, Load, PageHead, Stats, Table, useApi } from '../components/ui';
import { fmtMsisdn } from '../lib/format';

export default function NumberLookup() {
  const { msisdn = '' } = useParams();
  const q = useApi(['lookup-number', msisdn], () => lookup.number(msisdn));
  const [req, setReq] = useState(false);
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title={`Number lookup ${fmtMsisdn(d.n)}`} sub="Across cases you may see. Restricted cases are counted, never shown. Cases with cross-case matching switched off are not counted." actions={d.restrictedCases > 0 && <Button kind="primary" onClick={() => setReq(true)}>Request contact with the IO</Button>} />
        <Stats items={[{ v: d.open.length, l: 'cases you can open' }, { v: d.restrictedCases, l: 'restricted cases' }, { v: d.total, l: 'records in all counted cases' }]} />
        <div style={{ marginTop: 24 }}><Table rows={d.open} rowKey={(x) => x.k!.id} defaultSort={{ key: 'count', dir: 'desc' }} cols={[
          { key: 'case', label: 'Case', get: (x) => x.k!.id, render: (x) => <Link to={`/cases/${x.k!.id}/numbers/${d.n.replace('+', '')}`}><span className="mono">{x.k!.id}</span> {x.k!.title}</Link> },
          { key: 'role', label: 'Role of the number', get: (x) => x.role }, { key: 'count', label: 'Records', num: true, get: (x) => x.count }, { key: 'status', label: 'Case status', get: (x) => x.k!.status },
        ]} /></div>
        {d.restrictedCases > 0 && <p style={{ marginTop: 16 }}>{d.restrictedCases} restricted case{d.restrictedCases > 1 ? 's' : ''} in your unit hold this number {d.restrictedCount} times. A request reaches that case IO with your reason; the IO decides what to share.</p>}
        {req && <ReqDialog onClose={() => setReq(false)} onSend={(r) => lookup.requestContact('', r, d.n)} />}
      </>
    )}</Load>
  );
}
export function ReqDialog({ onClose, onSend }: { onClose: () => void; onSend: (r: string) => Promise<void> }) {
  const [r, setR] = useState(''); const [sent, setSent] = useState(false);
  return <Dialog title="Request contact with the IO of the restricted case?" onClose={onClose} actions={sent ? <Button kind="primary" onClick={onClose}>Close</Button> : <><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!r.trim()} onClick={async () => { await onSend(r); setSent(true); }}>Send request</Button></>}>{sent ? <p>Sent to the IO and the supervisor.</p> : <Field label="Reason" required id="lr"><textarea id="lr" className="input" value={r} onChange={(e) => setR(e.target.value)} /></Field>}</Dialog>;
}
