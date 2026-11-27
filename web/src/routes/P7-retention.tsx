// P7 Retention and deletion: two approvals, legal hold blocks, deletion certificate. Audit entries are never deleted.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { admin, officerName } from '../lib/api';
import { Button, Confirm, Dialog, Load, PageHead, Status, Table, useApi } from '../components/ui';
import { fmtDate, fmtDateTime } from '../lib/format';

export default function Retention() {
  const q = useApi(['retention'], () => admin.retention());
  const qc = useQueryClient();
  const [req, setReq] = useState<string | null>(null);
  const [appr, setAppr] = useState<string | null>(null);
  const [ext, setExt] = useState<string | null>(null);
  const [cert, setCert] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries();
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Retention and deletion" sub="Cases reaching the end of retention, legal holds first. Deletion runs only after an administrator request and a supervisor approval." />
        <section className="panel" style={{ marginBottom: 24 }}><h2 style={{ marginBottom: 6 }}>Policy</h2><p>Records are kept until case closure plus one year (state policy). A legal hold stops the clock. At closure, bystander numbers are pseudonymised. Audit log entries are never deleted. Each case has its own encryption key, destroyed after the deletion certificate is produced.</p></section>
        <Table rows={d.due} rowKey={(x) => x.k.id} defaultSort={{ key: 'ret', dir: 'asc' }} cols={[
          { key: 'id', label: 'Case', get: (x) => x.k.id, render: (x) => <><span className="mono">{x.k.id}</span> {x.k.title}</> }, { key: 'status', label: 'Status', get: (x) => x.k.status },
          { key: 'ret', label: 'Retention ends', get: (x) => x.k.retentionDate || 0, render: (x) => fmtDate(x.k.retentionDate) },
          { key: 'hold', label: 'Legal hold', get: (x) => (x.k.legalHold ? 1 : 0), render: (x) => x.k.legalHold ? <strong>Hold: deletion blocked</strong> : 'None' },
          { key: 'files', label: 'Files', num: true, get: (x) => x.files },
          { key: 'req', label: 'Deletion', get: (x) => x.req?.status || '', render: (x) => x.req ? <><Status s={x.req.status} quiet />{x.req.certificate && <Button small kind="text" onClick={() => setCert(x.req!.certificate!)}>Certificate</Button>}</> : '' },
          { key: 'act', label: 'Action', get: () => '', render: (x) => <span className="row">
            {d.isAd && !x.req && !x.k.legalHold && x.k.status === 'Closed' && <Button small onClick={() => setReq(x.k.id)}>Request deletion</Button>}
            {d.isSv && x.req?.status === 'Requested' && <Button small kind="primary" onClick={() => setAppr(x.req!.id)}>Approve deletion</Button>}
            {d.isSv && x.k.status === 'Closed' && <Button small kind="text" onClick={() => setExt(x.k.id)}>Extend retention</Button>}
          </span> },
        ]} />
        <section className="panel" style={{ marginTop: 24 }}><h2 style={{ marginBottom: 6 }}>Requests</h2>{d.requests.length === 0 ? <p className="muted">No deletion requests.</p> : <ul>{d.requests.map((r) => <li key={r.id}>{r.id} {r.caseId}: requested by {officerName(r.requestedBy)} {fmtDateTime(r.at)}{r.approvedBy && `, approved by ${officerName(r.approvedBy)}`} · {r.status}</li>)}</ul>}</section>
        {req && <Confirm title={`Request deletion of ${req}?`} body={<p>The unit supervisor is notified and must approve. Nothing is deleted until then.</p>} action="Request deletion" onClose={() => setReq(null)} onConfirm={async () => { await admin.requestDeletion(req); refresh(); }} />}
        {appr && <Confirm title="Approve this deletion?" body={<p>Files, records and derived data of the case are deleted. A certificate lists what was deleted with hashes, and what was kept (the audit log). This cannot be undone.</p>} action="Approve and delete" onClose={() => setAppr(null)} onConfirm={async () => { await admin.approveDeletion(appr); refresh(); }} />}
        {ext && <Confirm title={`Extend retention of ${ext} by one year?`} body={<p>The earliest deletion date moves one year later.</p>} action="Extend retention" reason onClose={() => setExt(null)} onConfirm={async (r) => { await admin.extend(ext, 365, r); refresh(); }} />}
        {cert && <Dialog wide title="Deletion certificate" onClose={() => setCert(null)} actions={<><Button onClick={() => window.print()}>Print</Button><Button kind="primary" onClick={() => setCert(null)}>Close</Button></>}><pre className="code noprompt">{cert}</pre></Dialog>}
      </>
    )}</Load>
  );
}
