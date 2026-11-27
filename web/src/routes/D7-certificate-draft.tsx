// D7 Certificate details draft (Section 63, Bharatiya Sakshya Adhiniyam, 2023). The page drafts; it never certifies.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Download, Send } from 'lucide-react';
import { evidence, officerName } from '../lib/api';
import { Banner, Button, Field, KV, Load, PageHead, Saved, useApi, useSaved, useToast } from '../components/ui';
import { fmtDate, fmtDateTime, fmtBytes } from '../lib/format';
import { downloadText } from '../lib/download';
import { useSession } from '../shells/session';

export default function CertificateDraft() {
  const { caseId = '', fileId = '' } = useParams();
  const q = useApi([caseId, 'cert', fileId], () => evidence.certificate(caseId, fileId));
  return <Load q={q}>{(d) => <Form d={d} caseId={caseId} fileId={fileId} />}</Load>;
}
function Form({ d, caseId, fileId }: { d: Awaited<ReturnType<typeof evidence.certificate>>; caseId: string; fileId: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const s = useSession();
  const [f, setF] = useState<Record<string, string>>(d.draft?.fields || { device: '', process: '', responsible: '', operatorCert: '' });
  const [saved, flash] = useSaved();
  const file = d.f;
  const known: [string, string][] = [['File name', file.name], ['Size', `${fmtBytes(file.size)} (${file.size} bytes)`], ['Hash algorithm', 'SHA-256'], ['Hash value', file.sha256], ['Received from', `${file.provenance.sender}, ${fmtDate(file.provenance.receivedOn)}, ${file.provenance.medium}`], ['Uploaded', `${officerName(file.uploadedBy)}, ${fmtDateTime(file.uploadedAt)}`], ['Legal authority', d.auth?.ref || ''], ['Case', `${caseId}`]];
  const text = () => ['DRAFT. NOT A CERTIFICATE. Prepared with TRINETRA; signature and attestation are done outside the system.', '', 'Details for a certificate under Section 63 of the Bharatiya Sakshya Adhiniyam, 2023', '', ...known.map(([k, v]) => `${k}: ${v}`), '', `Device and process: ${f.device}`, `Process description: ${f.process}`, `Person responsible for the device: ${f.responsible}`, `Operator certificate reference: ${f.operatorCert}`, '', `Hash re-verified at download: ${new Date(Date.now() + 19800000).toISOString().slice(0, 19).replace('T', ' ')} IST`].join('\r\n');
  const canEdit = d.mode === 'edit' && s?.roles.includes('IO');
  return (
    <>
      <PageHead title="Certificate details draft" sub={<>{file.id} {file.name}{d.draft ? ` · version ${d.draft.version}, saved ${fmtDateTime(d.draft.savedAt)}` : ''}<Saved show={saved} /></>} actions={<>
        {canEdit && <Button icon={<Send size={16} />} onClick={async () => { try { await evidence.sendCertificate(caseId, fileId); toast('Sent to the legal reviewer.'); } catch (e) { toast((e as Error).message); } }}>Send for review</Button>}
        <Button icon={<Download size={16} />} onClick={() => { const r = evidence.downloadCertificate(caseId, fileId, 'DOCX'); downloadText(`${fileId}-certificate-DRAFT.doc`, text(), 'application/msword'); toast(r.ok ? 'Hash re-verified at download: matches.' : 'Hash does not match.'); qc.invalidateQueries({ queryKey: [caseId] }); }}>Download DOCX draft</Button>
        <Button icon={<Download size={16} />} onClick={() => { evidence.downloadCertificate(caseId, fileId, 'PDF'); window.print(); }}>Download PDF draft</Button>
        {canEdit && <Button kind="primary" onClick={async () => { await evidence.saveCertificate(caseId, fileId, f); flash(); qc.invalidateQueries({ queryKey: [caseId, 'cert', fileId] }); }}>Save draft</Button>}
      </>} />
      <Banner>This page prepares details only. It does not certify and does not decide admissibility. Signatures are done on paper or through the state e-sign process.</Banner>
      <div style={{ position: 'relative' }}>
        <div className="grid">
          <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}><span className="secno">01</span>Values the system knows exactly</h2><KV rows={known.map(([k, v]) => [k, <span className={k.startsWith('Hash') ? 'mono' : ''} style={{ wordBreak: 'break-all' }}>{v}</span>])} />
            <p className="small muted" style={{ marginTop: 8 }}>Source: file record {file.id} and its chain of custody. The hash is re-verified at the moment the draft is downloaded and the time is printed.</p></section>
          <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}><span className="secno">02</span>Only the responsible persons can provide</h2>
            <Field label="Device and system used" id="dv"><textarea id="dv" className="input" disabled={!canEdit} value={f.device} onChange={(e) => setF({ ...f, device: e.target.value })} /></Field>
            <Field label="Process: how the file was received and stored" id="pr"><textarea id="pr" className="input" disabled={!canEdit} value={f.process} onChange={(e) => setF({ ...f, process: e.target.value })} /></Field>
            <Field label="Person responsible for the device" id="rs"><input id="rs" className="input" disabled={!canEdit} value={f.responsible} onChange={(e) => setF({ ...f, responsible: e.target.value })} /></Field>
            <Field label="Operator certificate reference" id="oc"><input id="oc" className="input" disabled={!canEdit} value={f.operatorCert} onChange={(e) => setF({ ...f, operatorCert: e.target.value })} /></Field>
            <p className="small muted">Template wording is controlled by the unit administrator to match current state guidance.</p>
          </section>
        </div>
        <div className="watermark print-only" aria-hidden>DRAFT</div>
      </div>
    </>
  );
}
