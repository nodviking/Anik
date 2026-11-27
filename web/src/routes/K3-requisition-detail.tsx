// K3 Requisition detail: from draft to data received.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { requisitions } from '../lib/api';
import { Button, Confirm, Dialog, KV, Load, PageHead, Status, useApi, useToast } from '../components/ui';
import { fmtDate, fmtDateTime } from '../lib/format';

const STEPS = ['Draft', 'Sent', 'Reply due', 'Data received'];
export default function RequisitionDetail() {
  const { requisitionId = '' } = useParams();
  const q = useApi(['requisition', requisitionId], () => requisitions.get(requisitionId));
  const qc = useQueryClient();
  const toast = useToast();
  const [reply, setReply] = useState(false);
  const [close, setClose] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['requisition'] });
  return (
    <Load q={q}>{(d) => {
      const r = d.r;
      const step = r.status === 'Draft' ? 0 : r.status === 'Data received' ? 3 : r.status === 'Sent' ? 2 : 1;
      const open = r.status === 'Sent';
      return (
        <>
          <PageHead title={`Requisition ${r.id}`} sub={<>{r.kind} to {r.recipient} · <Status s={r.status} quiet={r.status !== 'Data received'} /></>} actions={<>
            {open && d.isIo && <Button onClick={async () => { await requisitions.reminder(r.id); refresh(); toast('Reminder letter drafted.'); }}>Send reminder</Button>}
            {open && (d.isIo || d.isSv) && <Button onClick={() => setClose(true)}>Close without data</Button>}
            {open && d.isIo && <Button kind="primary" onClick={() => setReply(true)}>Record reply received</Button>}
          </>} />
          <ol className="stepper" aria-label="Progress">{STEPS.map((s, i) => <li key={s} style={{ listStyle: 'none', flex: 1 }}><span className={i === step ? 'on' : i < step ? 'done' : ''} style={{ display: 'flex', gap: 10, padding: '10px 0' }}><span className="n mono">{String(i + 1).padStart(2, '0')}</span>{s}</span></li>)}</ol>
          <div className="grid">
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>Request</h2><KV rows={[['Case', <Link to={`/cases/${r.caseId}`}>{r.caseId}</Link>], ['Authority', <span className="mono">{r.authorityRef}</span>], ['Identifiers', <span className="mono">{r.identifiers.map((i) => `${i.type} ${i.value}`).join(', ')}</span>], ['Period', `${fmtDate(r.from)} to ${fmtDate(r.to)}`], ['Records', r.records.join('; ')], ['Drafted by', `${d.officer}, ${fmtDateTime(r.createdAt)}`], ['Sent', r.sentAt ? `${fmtDateTime(r.sentAt)} by ${r.channel}` : 'Not yet'], ['Reply due', r.due ? `${fmtDate(r.due)} (SOP target ${d.target} days)` : ''], ['Answered by files', r.fileIds.length ? r.fileIds.map((f) => <Link key={f} to={`/cases/${r.caseId}/evidence/${f}`} style={{ marginRight: 8 }}>{f}</Link>) : 'None yet']]} /></section>
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>Events</h2><ul className="list-ruled">{r.events.map((e, i) => <li key={i} className="item"><span className="nowrap small">{fmtDateTime(e.at)}</span><span className="grow">{e.text}</span></li>)}</ul><p className="small muted">Reminders are drafted automatically at half and full SOP time.</p></section>
          </div>
          {reply && <ReplyDialog files={d.files} onClose={() => setReply(false)} onSave={async (ids) => { await requisitions.reply(r.id, ids); refresh(); }} />}
          {close && <Confirm title={`Close ${r.id} without data?`} body={<p>The requisition stops counting as awaiting reply. Your reason is recorded.</p>} action="Close requisition" reason onClose={() => setClose(false)} onConfirm={async (x) => { await requisitions.close(r.id, x); refresh(); }} />}
        </>
      );
    }}</Load>
  );
}
function ReplyDialog({ files, onClose, onSave }: { files: { id: string; name: string; uploadedAt: number }[]; onClose: () => void; onSave: (ids: string[]) => Promise<void> }) {
  const [sel, setSel] = useState<string[]>([]);
  const [err, setErr] = useState<string | null>(null);
  return <Dialog title="Which evidence files answered this requisition?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { try { await onSave(sel); onClose(); } catch (e) { setErr((e as Error).message); } }}>Record reply</Button></>}>
    {files.map((f) => <label key={f.id} className="check"><input type="checkbox" checked={sel.includes(f.id)} onChange={(e) => setSel(e.target.checked ? [...sel, f.id] : sel.filter((x) => x !== f.id))} /><span className="mono">{f.id}</span> {f.name} <span className="small muted">{fmtDate(f.uploadedAt)}</span></label>)}
    {err && <p><strong>{err}</strong></p>}<p className="small muted">Add files first in the case evidence page if they are not listed.</p>
  </Dialog>;
}
