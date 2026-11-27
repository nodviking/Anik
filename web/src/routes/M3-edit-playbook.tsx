// M3 Edit playbook: versioned; a second supervisor approves before publishing.
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { playbooks } from '../lib/api';
import { Banner, Button, Field, PageHead, useApi, Load, Saved, useSaved, Status } from '../components/ui';
import { useSession } from '../shells/session';
import { nowIst } from '../lib/format';
import type { Playbook } from '../server/types';

export default function EditPlaybook() {
  const { playbookId = '' } = useParams();
  const isNew = playbookId === 'new-playbook';
  const q = useApi(['playbook', playbookId], () => isNew ? Promise.resolve(null) : playbooks.get(playbookId));
  return <Load q={q}>{(d) => <Editor init={d?.p || { id: `playbook-${Date.now().toString(36)}`, title: 'New playbook', caseType: 'Other', version: 0, approvedBy: '', approvedAt: nowIst(), status: 'Draft', tasks: [], questions: [], thresholds: {}, outline: [] }} />}</Load>;
}
function Editor({ init }: { init: Playbook }) {
  const [p, setP] = useState<Playbook>(structuredClone(init));
  const [sec, setSec] = useState<'tasks' | 'questions' | 'outline'>('tasks');
  const [saved, flash] = useSaved();
  const [err, setErr] = useState<string | null>(null);
  const s = useSession();
  const nav = useNavigate();
  const canPublish = p.status === 'Awaiting approval' && p.submittedBy !== s?.officer.id && p.editedBy !== s?.officer.id;
  return (
    <>
      <PageHead title={`Edit playbook: ${p.title}`} sub={<>Cases keep the version they started with unless the IO updates. <Status s={p.status} quiet={p.status !== 'Approved'} /><Saved show={saved} /></>} actions={<>
        <Button onClick={async () => { await playbooks.save(p, false); flash(); }}>Save draft</Button>
        <Button onClick={async () => { const x = await playbooks.save(p, true); setP({ ...x }); flash(); }}>Submit for approval</Button>
        <Button kind="primary" disabled={!canPublish} why="A second supervisor, not the editor, approves." onClick={async () => { try { await playbooks.publish(p.id); nav(`/playbooks/${p.id}`); } catch (e) { setErr((e as Error).message); } }}>Approve and publish</Button>
      </>} />
      {p.status === 'Awaiting approval' && !canPublish && <Banner>Waiting for a second supervisor to approve. You cannot approve your own changes.</Banner>}
      {err && <p><strong>{err}</strong></p>}
      <div className="grid">
        <nav className="span-3 panel"><div className="label" style={{ marginBottom: 8 }}>Sections</div>{(['tasks', 'questions', 'outline'] as const).map((k) => <button key={k} className={`btn text block ${sec === k ? '' : ''}`} style={{ justifyContent: 'flex-start', fontWeight: sec === k ? 600 : 400, color: 'var(--ink)' }} onClick={() => setSec(k)}>{k === 'tasks' ? `Tasks (${p.tasks.length})` : k === 'questions' ? `Questions (${p.questions.length})` : `Report outline (${p.outline.length})`}</button>)}</nav>
        <section className="span-9 panel">
          <div className="formgrid"><Field label="Title" id="pt"><input id="pt" className="input" value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} /></Field><Field label="Case type" id="pc"><input id="pc" className="input" value={p.caseType} onChange={(e) => setP({ ...p, caseType: e.target.value })} /></Field></div>
          {sec === 'tasks' && <>{p.tasks.map((t, i) => <div key={i} className="row" style={{ marginBottom: 6 }}><input className="input grow" aria-label="Task" value={t.title} onChange={(e) => setP({ ...p, tasks: p.tasks.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} /><input className="input" style={{ width: 280 }} aria-label="When" value={t.when} onChange={(e) => setP({ ...p, tasks: p.tasks.map((x, j) => (j === i ? { ...x, when: e.target.value } : x)) })} /><Button small kind="text" onClick={() => setP({ ...p, tasks: p.tasks.filter((_, j) => j !== i) })}>Remove</Button></div>)}<Button small icon={<Plus size={14} />} onClick={() => setP({ ...p, tasks: [...p.tasks, { title: '', when: 'after first CDR file is mapped' }] })}>Add task</Button></>}
          {sec === 'questions' && <>{p.questions.map((x, i) => <div key={i} className="row" style={{ marginBottom: 6 }}><input className="input" style={{ width: 160 }} aria-label="Group" value={x.group} onChange={(e) => setP({ ...p, questions: p.questions.map((y, j) => (j === i ? { ...y, group: e.target.value } : y)) })} /><input className="input grow" aria-label="Question" value={x.text} onChange={(e) => setP({ ...p, questions: p.questions.map((y, j) => (j === i ? { ...y, text: e.target.value } : y)) })} /><Button small kind="text" onClick={() => setP({ ...p, questions: p.questions.filter((_, j) => j !== i) })}>Remove</Button></div>)}<Button small icon={<Plus size={14} />} onClick={() => setP({ ...p, questions: [...p.questions, { group: 'Frequency', text: 'Who did {A} contact most often?' }] })}>Add question</Button><p className="small muted">Placeholders such as {'{A}'} and {'{B}'} are filled with subject letters from the data.</p></>}
          {sec === 'outline' && <>{p.outline.map((o, i) => <div key={i} className="row" style={{ marginBottom: 6 }}><input className="input grow" aria-label="Section" value={o} onChange={(e) => setP({ ...p, outline: p.outline.map((y, j) => (j === i ? e.target.value : y)) })} /><Button small kind="text" onClick={() => setP({ ...p, outline: p.outline.filter((_, j) => j !== i) })}>Remove</Button></div>)}<Button small icon={<Plus size={14} />} onClick={() => setP({ ...p, outline: [...p.outline, 'New section'] })}>Add section</Button></>}
        </section>
      </div>
    </>
  );
}
