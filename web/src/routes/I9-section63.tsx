// I9 Section 63 BSA certificate pack: system fields are filled and locked with their source; people fill the rest. Drafts only.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { outcome } from '../lib/api';
import { Banner, Button, Field, Load, PageHead, useApi, useToast } from '../components/ui';
import { AutoTag } from '../components/automation';
import { s63Auto } from '../server/autoApply';
import { OutcomeTabs } from '../components/OutcomeTabs';
import { fmtBytes, fmtDate, fmtDateTime, nowIst } from '../lib/format';
import { buildDocx, DOCX_MIME, type Block } from '../lib/docx';
import { downloadBlob } from '../lib/download';

const PERSON_A: [string, string, string][] = [
  ['deviceWords', 'Description of the device or system, in your words', 'For example: the unit server TRN-JPR-01 and station computer used to receive and store the files'],
  ['responsible', 'Person in charge of the device during the period', 'Name and designation'],
  ['regularUse', 'How the device was in regular use for this purpose', 'One or two sentences'],
  ['place', 'Place', 'Station where signed'],
];
const PERSON_B: [string, string, string][] = [
  ['expertName', 'Expert name and designation', 'Filled by the expert'],
  ['expertOrg', 'Organisation', 'Lab or office'],
  ['expertMethod', 'Method of examination', 'How the expert checked the records and hashes'],
];

export default function Section63() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 's63'], () => outcome.s63(caseId));
  return <Load q={q}>{(d) => <Pack caseId={caseId} d={d} />}</Load>;
}
type D = Awaited<ReturnType<typeof outcome.s63>>;
function Pack({ caseId, d }: { caseId: string; d: D }) {
  const toast = useToast();
  const [sel, setSel] = useState<string[]>(d.files.map((f) => f.id));
  const [report, setReport] = useState(d.reports.find((r) => r.status === 'Issued' || r.status === 'Approved')?.id || '');
  const [f, setF] = useState<Record<string, string>>(d.fields);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const chosen = d.files.filter((x) => sel.includes(x.id));
  const st = useApi([caseId, 's63-check', sel.join(',')], () => outcome.s63Check(caseId, sel));
  const locked = (label: string, value: React.ReactNode, source: string) => <div className="field"><div className="flabel row" style={{ gap: 6 }}><Lock size={12} aria-label="Locked" />{label}</div><div className="input" style={{ background: 'var(--surface-3)', minHeight: 0 }}>{value}</div><div className="help">Source: {source}</div></div>;
  const build = async (what: 'cert' | 'hashes' | 'rows') => {
    setBusy(true); setErr(null);
    try {
      await outcome.s63Save(caseId, f);
      const r = await outcome.s63Build(caseId, sel, report || undefined);
      const stamp = new Date(nowIst()).toISOString().slice(0, 10);
      let blocks: Block[] = [];
      if (what === 'cert') blocks = [
        { kind: 'title', text: 'Certificate under Section 63(4), Bharatiya Sakshya Adhiniyam, 2023 (draft)' }, { kind: 'small', text: d.draftLine },
        { kind: 'h1', text: 'Part A, to be filled by the party producing the record' },
        { kind: 'table', header: true, rows: [['Item', 'Value', 'Source'], ['Case', caseId, 'Case record'], ['Device or system', f.deviceWords || '', 'Officer'], ['System used', `${d.system.server}; ${d.system.software}; ${d.system.device}`, 'Unit server'], ['Person in charge', f.responsible || '', 'Officer'], ['Regular use', f.regularUse || '', 'Officer'], ['Hash algorithm', d.system.algorithm, 'Unit server']] },
        { kind: 'table', header: true, rows: [['File', 'Size', 'SHA-256', 'Received', 'From', 'Authority'], ...chosen.map((x) => [`${x.id} ${x.name}`, `${x.size} bytes`, x.sha256, fmtDate(x.receivedOn), x.sender, x.authority])] },
        { kind: 'p', text: `Rehashed at ${fmtDateTime(r.at, true)} IST: ${r.checks.length} of ${r.checks.length} originals match the value recorded at receipt.` },
        { kind: 'p', text: `Place: ${f.place || ''}    Date: ${fmtDate(nowIst())}    Signature: ____________________` },
        { kind: 'h1', text: 'Part B, to be filled by the expert' },
        { kind: 'table', rows: [['Expert', f.expertName || ''], ['Organisation', f.expertOrg || ''], ['Method', f.expertMethod || '']] },
        { kind: 'p', text: 'Signature: ____________________' },
      ];
      if (what === 'hashes') blocks = [{ kind: 'title', text: `${caseId}: annexure of hashes` }, { kind: 'table', header: true, rows: [['File', 'SHA-256 at receipt', 'SHA-256 now', 'Match'], ...r.checks.map((x) => [`${x.id} ${x.name}`, x.stored, x.now, x.ok ? 'Yes' : 'No'])] }, ...chosen.flatMap((x) => [{ kind: 'h2' as const, text: `Chain of custody, ${x.id}` }, { kind: 'table' as const, rows: x.custody.map((c) => [fmtDateTime(c.at), c.by, c.what]) }])];
      if (what === 'rows') blocks = [{ kind: 'title', text: `${caseId}: annexure of cited rows as received` }, { kind: 'small', text: 'Each row is copied from the original file exactly as received, with its file and row number.' }, { kind: 'table', header: true, rows: [['File : row', 'Finding', 'Row as received'], ...r.rows.map((x) => [`${x.file} : ${x.row}`, x.finding, x.text])] }];
      downloadBlob(`${caseId}_${what === 'cert' ? 'section63_certificate' : what === 'hashes' ? 'annexure_hashes' : 'annexure_rows'}_${stamp}.docx`, new Blob([buildDocx(blocks) as BlobPart], { type: DOCX_MIME }));
      toast('Draft prepared. Every original matched its recorded hash.');
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const inp = ([k, l, h]: [string, string, string]) => <Field key={k} label={l} id={`s63-${k}`} help={h}><input id={`s63-${k}`} className="input" value={f[k] || ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>;
  return (
    <>
      <PageHead title="Findings and reports" sub={d.draftLine} />
      {s63Auto[caseId] && <Banner><AutoTag job={s63Auto[caseId].job} /> Hash recheck attached automatically on {fmtDateTime(s63Auto[caseId].at)} after finding {s63Auto[caseId].finding} was verified: {s63Auto[caseId].files.filter((f) => f.ok).length} of {s63Auto[caseId].files.length} originals match{s63Auto[caseId].allOk ? '' : '; a mismatch was found and the supervisor alerted'}. The certifying officer and signature stay yours.</Banner>}
      <OutcomeTabs />
      <div className="row" style={{ alignItems: 'center', gap: 16, margin: '8px 0 40px' }} aria-live="polite">
        <span className="l1" data-level="1" style={{ margin: 0 }}>{!st.data ? 'Checking the originals' : !sel.length ? 'Choose the files for the pack' : st.data.ok ? 'Ready to download' : `Blocked: ${st.data.changed.length} file${st.data.changed.length === 1 ? '' : 's'} changed since receipt`}</span>
        {st.data && sel.length > 0 && <span className={`status ${st.data.ok ? 'ok' : 'bad'}`}>{st.data.ok ? `${sel.length} originals match their recorded SHA-256` : st.data.changed.join(', ')}</span>}
      </div>
      <div className="grid">
        <section className="panel span-12">
          <h2 style={{ marginBottom: 12 }}>Pack builder</h2>
          <div className="row" style={{ alignItems: 'flex-start', gap: 24 }}>
            <div className="grow"><div className="label" style={{ marginBottom: 6 }}>Evidence files</div>{d.files.map((x) => <label key={x.id} className="check"><input type="checkbox" checked={sel.includes(x.id)} onChange={(e) => setSel(e.target.checked ? [...sel, x.id] : sel.filter((y) => y !== x.id))} /><span><span className="mono">{x.id}</span> {x.name} <span className="small muted">{fmtBytes(x.size)}</span></span></label>)}</div>
            <Field label="Report" id="s63-rep"><select id="s63-rep" className="input" value={report} onChange={(e) => setReport(e.target.value)}><option value="">No report</option>{d.reports.map((r) => <option key={r.id} value={r.id}>{r.id} {r.title} ({r.status})</option>)}</select></Field>
          </div>
        </section>
        <section className="panel span-6">
          <h2 style={{ marginBottom: 12 }}>Part A</h2>
          {locked('Hash algorithm', d.system.algorithm, 'unit server')}
          {locked('System used', `${d.system.server}; ${d.system.software}`, 'unit server')}
          {locked('Station computer', d.system.device, 'device certificate')}
          {locked('Files and hashes', <ul className="small mono" style={{ margin: 0, paddingLeft: 16 }}>{chosen.map((x) => <li key={x.id} style={{ wordBreak: 'break-all' }}>{x.id} {x.sha256}</li>)}</ul>, 'recorded at receipt, rechecked at download')}
          {locked('Dates received and senders', <ul className="small" style={{ margin: 0, paddingLeft: 16 }}>{chosen.map((x) => <li key={x.id}>{x.id}: {fmtDate(x.receivedOn)}, {x.sender}, {x.authority}</li>)}</ul>, 'provenance recorded at upload')}
          {locked('Dataset versions', d.versions.map((v) => `v${v.n} ${fmtDate(v.at)}`).join(', '), 'dataset history')}
          {PERSON_A.map(inp)}
        </section>
        <section className="panel span-6">
          <h2 style={{ marginBottom: 12 }}>Part B</h2>
          {PERSON_B.map(inp)}
          <h2 style={{ margin: '20px 0 12px' }}>Outputs</h2>
          <div className="stack-sm">
            <Button kind="primary" className="main block" disabled={busy || !sel.length} onClick={() => build('cert')}>Certificate, DOCX</Button>
            <Button className="block" disabled={busy || !sel.length} onClick={() => build('hashes')}>Annexure of hashes and custody, DOCX</Button>
            <Button className="block" disabled={busy || !sel.length} onClick={() => build('rows')}>Annexure of cited rows as received, DOCX</Button>
            <Button className="block" onClick={() => window.print()}>Certificate, PDF</Button>
          </div>
          <p className="small muted" style={{ marginTop: 8 }}>Every original is rehashed when you download. A mismatch blocks the pack and alerts the supervisor.</p>
          {err && <p role="alert" style={{ color: 'var(--danger)' }}><strong>{err}</strong></p>}
        </section>
      </div>
    </>
  );
}
