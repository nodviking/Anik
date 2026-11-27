// C4 Edit case details
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useBlocker } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { cases } from '../lib/api';
import { Button, Confirm, Dialog, Field, Load, PageHead, ReqNote, useApi } from '../components/ui';
import { fmtDate } from '../lib/format';
import type { Case } from '../server/types';

const HEADS = ['Online financial fraud', 'Extortion', 'Sextortion', 'Identity theft', 'Other'];
type F = Pick<Case, 'title' | 'crimeHead' | 'description' | 'complainantRef' | 'instructions'>;
export default function EditCase() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'get'], () => cases.get(caseId));
  return <Load q={q}>{(d) => <Form c={d.c} />}</Load>;
}
function Form({ c }: { c: Case }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const init: F = { title: c.title, crimeHead: c.crimeHead, description: c.description, complainantRef: c.complainantRef, instructions: c.instructions };
  const [f, setF] = useState<F>(init);
  const [review, setReview] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const changes = (Object.keys(f) as (keyof F)[]).filter((k) => f[k] !== init[k]);
  const [done, setDone] = useState(false);
  const blocker = useBlocker(changes.length > 0 && !done);
  useEffect(() => { document.title = 'Edit case details · TRINETRA'; }, []);
  const labels: Record<keyof F, string> = { title: 'Title', crimeHead: 'Crime head', description: 'Description', complainantRef: 'Complainant reference', instructions: 'Case instructions for the assistant' };
  return (
    <>
      <PageHead title="Edit case details" sub={<>Case number {c.id} and creation date {fmtDate(c.createdAt)} cannot be changed. Legal authority is edited in Legal.</>} actions={<><Button onClick={() => nav(`/cases/${c.id}`)}>Cancel</Button><Button kind="primary" disabled={!changes.length} onClick={() => setReview(true)}>Save changes</Button></>} />
      <div className="panel" style={{ maxWidth: 880 }}>
        <ReqNote />
        <Field label="Title" required id="t" help="Appears on every page header and export."><input id="t" className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Crime head" required id="h"><select id="h" className="input" value={f.crimeHead} onChange={(e) => setF({ ...f, crimeHead: e.target.value })}>{HEADS.map((h) => <option key={h}>{h}</option>)}</select></Field>
        <Field label="Description" id="d" help={`${f.description.length} of 2,000 characters. No victim bank details.`}><textarea id="d" className="input" maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        {/\d{9,18}/.test(f.description) && <p className="small"><strong>Digits that look like an account number were typed. Remove victim bank details.</strong></p>}
        <Field label="Complainant reference" id="cr"><input id="cr" className="input" value={f.complainantRef} onChange={(e) => setF({ ...f, complainantRef: e.target.value })} /></Field>
        <Field label="Case instructions for the assistant" id="ins" help='Given to the assistant with every question in this case and shown under "Context used" on every answer.'><textarea id="ins" className="input" value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></Field>
      </div>
      {review && <Dialog title={`Save ${changes.length} change${changes.length === 1 ? '' : 's'} to ${c.id}?`} onClose={() => setReview(false)} actions={<><Button onClick={() => setReview(false)}>Keep editing</Button><Button kind="primary" onClick={async () => { try { await cases.update(c.id, f); setDone(true); qc.invalidateQueries({ queryKey: [c.id] }); setTimeout(() => nav(`/cases/${c.id}`), 0); } catch (e) { setErr((e as Error).message); } }}>Save changes</Button></>}>
        <p>Old and new values are recorded in case activity.</p>
        <ul>{changes.map((k) => <li key={k}><strong>{labels[k]}</strong>: "{String(init[k]).slice(0, 80)}" to "{String(f[k]).slice(0, 80)}"</li>)}</ul>
        {err && <p><strong>{err}</strong></p>}
      </Dialog>}
      {blocker.state === 'blocked' && <Confirm title="Leave without saving your changes?" body={<p>{changes.length} unsaved change{changes.length === 1 ? '' : 's'} will be lost.</p>} action="Leave page" onClose={() => { if (blocker.state === 'blocked') blocker.reset(); }} onConfirm={() => blocker.proceed?.()} />}
    </>
  );
}
