// N2 Import tower list: preview the effect before applying.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { reference } from '../lib/api';
import { Banner, Button, PageHead, Stepper, Table, Stats } from '../components/ui';

type Prev = Awaited<ReturnType<typeof reference.previewTowers>>;
export default function ImportTowers() {
  const [step, setStep] = useState(1);
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [prev, setPrev] = useState<Prev | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const nav = useNavigate();
  const qc = useQueryClient();
  return (
    <>
      <PageHead title="Import tower list" sub="Import an operator tower list, check its columns and see how it changes reference data before applying." />
      <Stepper steps={['Choose file', 'Check columns', 'Review changes', 'Apply']} current={step} maxReached={step} onGo={setStep} />
      {err && <p><strong>{err}</strong></p>}
      {step === 1 && <div className="empty" style={{ padding: 40 }}><p>Choose the tower list received from the operator (CSV or XLSX).</p><input type="file" accept=".csv,.txt,.xlsx" aria-label="Tower list file" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const bytes = new Uint8Array(await f.arrayBuffer()); setFile({ name: f.name, bytes }); try { setPrev(await reference.previewTowers(bytes, f.name)); setStep(2); } catch (x) { setErr((x as Error).message); } }} /><p className="small muted" style={{ marginTop: 8 }}>Sample: cell_tower_list.csv from the training case (Evidence, Data tab).</p></div>}
      {step === 2 && prev && <section className="panel"><h2 style={{ marginBottom: 8 }}>Columns in {file?.name}</h2><table className="t"><thead><tr><th><button>File column</button></th><th><button>Standard field</button></th></tr></thead><tbody>{prev.header.map((h) => <tr key={h}><td>{h}</td><td>{prev.mapping[h]}</td></tr>)}</tbody></table><div className="row" style={{ marginTop: 12 }}><Button onClick={() => setStep(1)}>Back</Button><Button kind="primary" onClick={() => setStep(3)}>Review changes</Button></div></section>}
      {step === 3 && prev && <>
        <Stats items={[{ v: prev.changes.filter((c) => c.kind === 'New').length, l: 'new cells' }, { v: prev.changes.filter((c) => c.kind === 'Changed').length, l: 'changed cells' }, { v: prev.changes.filter((c) => c.kind === 'Same').length, l: 'unchanged' }, { v: prev.affected, l: 'case records that will now appear on maps' }]} />
        {prev.changes.some((c) => c.km > 2) && <Banner>{prev.changes.filter((c) => c.km > 2).length} cells move more than 2 km. Check them before applying.</Banner>}
        <div style={{ marginTop: 16 }}><Table rows={prev.changes} rowKey={(c) => c.x.cell_id} defaultSort={{ key: 'km', dir: 'desc' }} cols={[{ key: 'cell', label: 'Cell ID', get: (c) => c.x.cell_id, mono: true }, { key: 'area', label: 'Area', get: (c) => c.x.area }, { key: 'kind', label: 'Change', get: (c) => c.kind }, { key: 'km', label: 'Moved', num: true, get: (c) => c.km, render: (c) => c.km > 2 ? <strong>{c.km.toFixed(1)} km</strong> : `${c.km.toFixed(2)} km` }]} /></div>
        <div className="row" style={{ marginTop: 12 }}><Button onClick={() => setStep(2)}>Back</Button><Button kind="primary" onClick={() => setStep(4)}>Continue to apply</Button></div>
      </>}
      {step === 4 && prev && <section className="panel">{done == null ? <><p>Applying updates reference data, keeps the previous values as a version, updates analyses and adds a note to the activity of {prev.affectedCases.length} affected case{prev.affectedCases.length === 1 ? '' : 's'}.</p><Button kind="primary" onClick={async () => { const n = await reference.applyTowers(prev.changes.filter((c) => c.kind !== 'Same').map((c) => c.x), file!.name); setDone(n); qc.invalidateQueries(); }}>Apply import</Button></> : <><p>Imported. {done} case{done === 1 ? '' : 's'} updated.</p><Button onClick={() => nav('/reference/towers')}>Back to cell towers</Button></>}</section>}
    </>
  );
}
