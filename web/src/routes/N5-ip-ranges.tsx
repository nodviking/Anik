// N5 IP ranges and service numbers. Labels derived from these lists are always marked indicative.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { reference } from '../lib/api';
import { Button, Dialog, Field, Load, PageHead, Table, Tabs, useApi } from '../components/ui';
import { fmtDate, fmtMsisdn } from '../lib/format';

export default function IpRanges() {
  const q = useApi(['ranges'], () => reference.ranges());
  const qc = useQueryClient();
  const [tab, setTab] = useState('ranges');
  const [add, setAdd] = useState(false);
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="IP ranges and service numbers" sub="Two lookup lists that make results easier to read. Labels from these lists are always marked indicative in analyses." actions={d.canEdit && <Button kind="primary" icon={<Plus size={18} />} onClick={() => setAdd(true)}>{tab === 'ranges' ? 'Add IP range' : 'Add service number'}</Button>} />
        <Tabs active={tab} onChange={setTab} items={[{ key: 'ranges', label: 'IP ranges', count: d.ranges.length }, { key: 'numbers', label: 'Service numbers', count: d.numbers.length }]} />
        {tab === 'ranges' ? <Table rows={d.ranges} rowKey={(r) => r.id} defaultSort={{ key: 'p', dir: 'asc' }} cols={[{ key: 'p', label: 'Range', get: (r) => r.prefix, render: (r) => <span className="mono">{r.prefix}0/24</span> }, { key: 'l', label: 'Label', get: (r) => r.label }, { key: 's', label: 'Source of label', get: (r) => r.source }, { key: 'c', label: 'Last checked', get: (r) => r.checked, render: (r) => fmtDate(r.checked) }]} />
          : <Table rows={d.numbers} rowKey={(r) => r.id} defaultSort={{ key: 'n', dir: 'asc' }} cols={[{ key: 'n', label: 'Number', get: (r) => r.number, render: (r) => <span className="mono">{fmtMsisdn(r.number)}</span> }, { key: 'l', label: 'Label', get: (r) => r.label }, { key: 's', label: 'Source of label', get: (r) => r.source }, { key: 'c', label: 'Last checked', get: (r) => r.checked, render: (r) => fmtDate(r.checked) }]} />}
        {add && <AddDialog kind={tab} onClose={() => setAdd(false)} onDone={() => qc.invalidateQueries({ queryKey: ['ranges'] })} />}
      </>
    )}</Load>
  );
}
function AddDialog({ kind, onClose, onDone }: { kind: string; onClose: () => void; onDone: () => void }) {
  const [a, setA] = useState(''), [l, setL] = useState(''), [s, setS] = useState('Unit list'), [err, setErr] = useState<string | null>(null);
  return <Dialog title={kind === 'ranges' ? 'Add an IP range?' : 'Add a service number?'} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { try { if (kind === 'ranges') await reference.addRange(a.replace(/0\/24$/, ''), l, s); else await reference.addNumber(a, l, s); onDone(); onClose(); } catch (e) { setErr((e as Error).message); } }}>Add entry</Button></>}>
    <Field label={kind === 'ranges' ? 'Range prefix, for example 157.240.17.' : 'Number'} id="ra" error={err}><input id="ra" className="input mono" value={a} onChange={(e) => setA(e.target.value)} /></Field>
    <Field label="Label" id="rl" help={kind === 'ranges' ? '"(indicative)" is added automatically.' : undefined}><input id="rl" className="input" value={l} onChange={(e) => setL(e.target.value)} /></Field>
    <Field label="Source of the label" id="rs"><input id="rs" className="input" value={s} onChange={(e) => setS(e.target.value)} /></Field>
  </Dialog>;
}
