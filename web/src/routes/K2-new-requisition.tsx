// K2 New requisition: letter drafted from a template, prefilled from the case.
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Printer, Download, Plus } from 'lucide-react';
import { requisitions } from '../lib/api';
import { Banner, Button, Dialog, Field, Load, PageHead, ReqNote, useApi, Saved, useSaved } from '../components/ui';
import { fmtDate, fmtMsisdn, fromInputDateTime, nowIst, toInputDate, ist } from '../lib/format';
import { downloadText } from '../lib/download';
import type { Requisition } from '../server/types';

export default function NewRequisition() {
  const [sp] = useSearchParams();
  const [caseId, setCaseId] = useState(sp.get('case') || '');
  const q = useApi(['req-form', caseId], () => requisitions.form(caseId || undefined));
  return <Load q={q}>{(d) => <Form d={d} caseId={caseId} setCaseId={setCaseId} sp={sp} />}</Load>;
}
function Form({ d, caseId, setCaseId, sp }: { d: Awaited<ReturnType<typeof requisitions.form>>; caseId: string; setCaseId: (c: string) => void; sp: URLSearchParams }) {
  const nav = useNavigate();
  const init: { type: string; value: string }[] = [];
  if (sp.get('number')) init.push({ type: 'Number', value: fmtMsisdn(sp.get('number')!) });
  if (sp.get('imei')) init.push({ type: 'IMEI', value: sp.get('imei')! });
  if (sp.get('ip')) init.push({ type: 'IP', value: sp.get('ip')! });
  const [ids, setIds] = useState(init.length ? init : [{ type: 'Number', value: '' }]);
  const [recipient, setRecipient] = useState(d.recipients[0]?.name || '');
  const [kind, setKind] = useState(sp.get('imei') ? 'CDR' : sp.get('ip') ? 'IPDR' : 'CDR');
  const [from, setFrom] = useState(toInputDate(ist(2026, 9, 1))), [to, setTo] = useState(toInputDate(ist(2026, 10, 31)));
  const [id, setId] = useState<string | undefined>();
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, flash] = useSaved();
  useEffect(() => { if (!caseId && d.cases[0]) setCaseId(d.cases[0].id); }, [caseId, d.cases, setCaseId]);
  const auth = d.auth[0];
  const warnings = caseId ? requisitions.scopeWarnings(caseId, ids.filter((i) => i.value), fromInputDateTime(from)!, fromInputDateTime(to)!) : [];
  const payload = (): Partial<Requisition> & { caseId: string } => ({ id, caseId, recipient, kind, identifiers: ids.filter((i) => i.value), from: fromInputDateTime(from)!, to: fromInputDateTime(to)!, records: kind === 'IPDR' ? ['IPDR with public IP, port and session times'] : kind === 'Subscriber details' ? ['Subscriber application form and KYC'] : ['CDR with first and last cell ID', 'IMEI and IMSI'], authorityRef: auth?.ref || '' });
  const letter = () => [d.unit.letterhead, `No. ${auth?.ref || ''}/${id || 'draft'}    Date: ${fmtDate(nowIst())}`, '', `To: ${recipient}`, d.recipients.find((r) => r.name === recipient)?.address || '', '', `Subject: Request for ${kind} in FIR ${d.cases.find((c) => c.id === caseId)?.fir} (case ${caseId})`, '', `Under authority ${auth?.ref} dated ${fmtDate(auth?.date)} of ${auth?.authorisedBy}, you are requested to provide ${payload().records!.join('; ')} for the following identifiers for the period ${fmtDate(fromInputDateTime(from))} to ${fmtDate(fromInputDateTime(to))}:`, ...ids.filter((i) => i.value).map((i) => `  ${i.type}: ${i.value}`), '', 'Please send the data in electronic form to the official email of this office.', '', d.officer.signature].join('\r\n');
  return (
    <>
      <PageHead title="New requisition" sub={<>A records request letter drafted from the unit template. Check it, print it or send it through the official channel.<Saved show={saved} /></>} actions={<>
        <Button onClick={async () => { try { const r = await requisitions.save(payload()); setId(r.id); flash(); } catch (e) { setErr((e as Error).message); } }}>Save draft</Button>
        <Button icon={<Download size={16} />} onClick={() => downloadText(`${id || 'requisition-draft'}.doc`, letter(), 'application/msword')}>Download DOCX</Button>
        <Button icon={<Printer size={16} />} onClick={() => window.print()}>Print letter</Button>
        <Button kind="primary" onClick={() => setSent(true)}>Mark as sent</Button>
      </>} />
      {sp.get('draft') && <Banner>Started from automatic draft {sp.get('draft')}. Check every field before submitting, and add the legal authority, the date range with its justification and your signature.</Banner>}
      {warnings.length > 0 && <Banner link={{ label: 'Legal authority', to: `/cases/${caseId}/legal` }}>{warnings[0]}</Banner>}
      {err && <p><strong>{err}</strong></p>}
      <div className="grid">
        <section className="span-5 panel no-print">
          <ReqNote />
          <Field label="Case" required id="kc"><select id="kc" className="input" value={caseId} onChange={(e) => setCaseId(e.target.value)}>{d.cases.map((c) => <option key={c.id} value={c.id}>{c.id} {c.title}</option>)}</select></Field>
          <Field label="Recipient" required id="kr" help={`SOP reply target: ${d.recipients.find((r) => r.name === recipient)?.targetDays} days. The list is kept by the administrator.`}><select id="kr" className="input" value={recipient} onChange={(e) => setRecipient(e.target.value)}>{d.recipients.map((r) => <option key={r.name}>{r.name}</option>)}</select></Field>
          <Field label="Records requested" required id="kk"><select id="kk" className="input" value={kind} onChange={(e) => setKind(e.target.value)}><option>CDR</option><option>IPDR</option><option>Subscriber details</option><option>Tower list</option></select></Field>
          <div className="flabel small" style={{ fontWeight: 500, marginBottom: 4 }}>Identifiers *</div>
          {ids.map((i, n) => <div key={n} className="row" style={{ marginBottom: 6 }}><select className="input" style={{ width: 110 }} aria-label="Type" value={i.type} onChange={(e) => setIds(ids.map((x, j) => (j === n ? { ...x, type: e.target.value } : x)))}><option>Number</option><option>IMEI</option><option>IP</option></select><input className="input mono grow" aria-label="Value" value={i.value} onChange={(e) => setIds(ids.map((x, j) => (j === n ? { ...x, value: e.target.value } : x)))} /></div>)}
          <Button small kind="text" icon={<Plus size={14} />} onClick={() => setIds([...ids, { type: 'Number', value: '' }])}>Add identifier</Button>
          <div className="formgrid" style={{ marginTop: 12 }}><Field label="Period from" required id="kf"><input id="kf" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="Period to" required id="kt"><input id="kt" type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field></div>
        </section>
        <section className="span-7"><div className="doc" style={{ minHeight: 0, padding: '48px 56px', whiteSpace: 'pre-wrap', fontSize: 15 }} aria-label="Letter preview">{letter()}</div></section>
      </div>
      {sent && <SentDialog onClose={() => setSent(false)} onSend={async (channel) => { const r = await requisitions.save(payload(), { channel }); nav(`/requisitions/${r.id}`); }} />}
    </>
  );
}
function SentDialog({ onClose, onSend }: { onClose: () => void; onSend: (c: string) => Promise<void> }) {
  const [c, setC] = useState('Official email to nodal officer');
  return <Dialog title="Mark this requisition as sent?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { await onSend(c); onClose(); }}>Mark as sent</Button></>}><p>The date and channel are recorded, the due date is set from the SOP target and the letter is stored in the case legal folder.</p><Field label="Channel" id="ch"><select id="ch" className="input" value={c} onChange={(e) => setC(e.target.value)}><option>Official email to nodal officer</option><option>Operator law enforcement portal</option><option>By hand, with receipt</option></select></Field></Dialog>;
}
