// B3 My tasks
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { tasks, officerName } from '../lib/api';
import { Button, Dialog, Empty, Field, Load, PageHead, Tabs, useApi
, ReqNote } from '../components/ui';
import { fmtDate, nowIst, ist } from '../lib/format';
import { useSession } from '../shells/session';
import { db } from '../server/store';
import type { Task } from '../server/types';

export default function MyTasks() {
  const [sp] = useSearchParams();
  const due = sp.get('due') || 'all';
  const done = sp.get('done') === '1';
  const q = useApi(['tasks', due, done], () => tasks.mine(due, done));
  const qc = useQueryClient();
  const nav = useNavigate();
  const [completing, setCompleting] = useState<Task | null>(null);
  const [reassign, setReassign] = useState<Task | null>(null);
  const [creating, setCreating] = useState(false);
  return (
    <>
      <Load q={q}>{(d) => (
        <>
          <PageHead title={`My tasks${d.overdue ? ` (${d.overdue} overdue)` : ''}`} sub="Concrete pieces of investigative work assigned to you across cases." actions={<Button kind="primary" icon={<Plus size={18} />} onClick={() => setCreating(true)}>New task</Button>} />
          <Tabs active={done ? 'done' : due} items={[{ key: 'all', label: 'All open', to: '/tasks' }, { key: 'overdue', label: 'Overdue', to: '/tasks?due=overdue' }, { key: 'today', label: 'Due today', to: '/tasks?due=today' }, { key: 'this-week', label: 'This week', to: '/tasks?due=this-week' }, { key: 'done', label: 'Completed', to: '/tasks?done=1' }]} />
          {d.list.length === 0 ? <Empty text="No open tasks." action={<Link to="/tasks?done=1">Show completed tasks</Link>} /> : (
            <ul className="list-ruled panel stagger" style={{ padding: '0 16px' }}>
              {d.list.sort((a, b) => a.due - b.due).map((t) => (
                <li key={t.id} className="item">
                  {!done && <input type="checkbox" aria-label={`Complete ${t.title}`} style={{ width: 20, height: 20, accentColor: 'var(--accent)' }} onChange={() => setCompleting(t)} />}
                  <div className="grow" style={{ cursor: t.href ? 'pointer' : undefined }} onClick={() => t.href && nav(t.href)}>
                    <div className="t">{t.title}</div>
                    <div className="small muted"><span className="mono">{t.caseId}</span> · {t.source} · {t.done ? `done ${fmtDate(t.done.at)}${t.done.outcome ? ': ' + t.done.outcome : ''}` : <>due {fmtDate(t.due)}{t.due < nowIst() && <strong> (overdue)</strong>}</>}</div>
                  </div>
                  {!done && <Button small kind="text" onClick={() => setReassign(t)}>Reassign</Button>}
                  {t.href && <Button small onClick={() => nav(t.href!)}>Open</Button>}
                </li>
              ))}
            </ul>
          )}
          {completing && <CompleteDialog t={completing} onClose={() => setCompleting(null)} onDone={() => qc.invalidateQueries({ queryKey: ['tasks'] })} />}
          {reassign && <ReassignDialog t={reassign} onClose={() => setReassign(null)} onDone={() => qc.invalidateQueries({ queryKey: ['tasks'] })} />}
          {creating && <NewTaskDialog cases={d.cases.map((c) => ({ id: c.id, title: c.title }))} onClose={() => setCreating(false)} onDone={() => qc.invalidateQueries({ queryKey: ['tasks'] })} />}
        </>
      )}</Load>
    </>
  );
}

export function CompleteDialog({ t, onClose, onDone, route = 'B3' }: { t: Task; onClose: () => void; onDone: () => void; route?: string }) {
  const [o, setO] = useState('');
  return <Dialog title={`Complete "${t.title}"?`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { await tasks.complete(t.id, o, route); onDone(); onClose(); }}>Complete task</Button></>}>
    <p>The task is marked complete with your name and the time. The outcome line is stored in the case activity.</p>
    <Field label="Outcome (optional, one line)" id="oc"><input id="oc" className="input" value={o} onChange={(e) => setO(e.target.value)} /></Field>
  </Dialog>;
}
function ReassignDialog({ t, onClose, onDone }: { t: Task; onClose: () => void; onDone: () => void }) {
  const k = db.cases.find((c) => c.id === t.caseId)!;
  const [to, setTo] = useState(k.members.find((m) => m.officerId !== t.assignee && !m.removed)?.officerId || '');
  const [err, setErr] = useState<string | null>(null);
  return <Dialog title={`Reassign "${t.title}"?`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { try { await tasks.reassign(t.id, to); onDone(); onClose(); } catch (e) { setErr((e as Error).message); } }}>Reassign task</Button></>}>
    <p>Both officers are notified. Only members of {t.caseId} can be chosen.</p>
    <Field label="Case member" id="ra" error={err}><select id="ra" className="input" value={to} onChange={(e) => setTo(e.target.value)}>{k.members.filter((m) => !m.removed && m.officerId !== t.assignee).map((m) => <option key={m.officerId} value={m.officerId}>{officerName(m.officerId)} ({m.caseRole})</option>)}</select></Field>
  </Dialog>;
}
export function NewTaskDialog({ cases, fixedCase, onClose, onDone, route = 'B3' }: { cases: { id: string; title: string }[]; fixedCase?: string; onClose: () => void; onDone: () => void; route?: string }) {
  const s = useSession();
  const [title, setTitle] = useState('');
  const [caseId, setCaseId] = useState(fixedCase || cases[0]?.id || '');
  const [assignee, setAssignee] = useState(s?.officer.id || '');
  const d = new Date(nowIst() + 3 * 86400000);
  const [due, setDue] = useState(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`);
  const [err, setErr] = useState<string | null>(null);
  const k = db.cases.find((c) => c.id === caseId);
  return <Dialog title="Create a new task?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { if (!title.trim()) { setErr('Enter what needs to be done.'); return; } try { const [y, m, dd] = due.split('-').map(Number); await tasks.create({ title, caseId, assignee, due: ist(y, m, dd, 18) }, route); onDone(); onClose(); } catch (e) { setErr((e as Error).message); } }}>Create task</Button></>}>
    <ReqNote />
    <Field label="Task" required id="tt" error={err}><input id="tt" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Send requisition to operator for IMEI 8647..." /></Field>
    {!fixedCase && <Field label="Case" required id="tc"><select id="tc" className="input" value={caseId} onChange={(e) => setCaseId(e.target.value)}>{cases.map((c) => <option key={c.id} value={c.id}>{c.id} {c.title}</option>)}</select></Field>}
    <div className="formgrid">
      <Field label="Assignee" required id="ta"><select id="ta" className="input" value={assignee} onChange={(e) => setAssignee(e.target.value)}>{k?.members.filter((m) => !m.removed).map((m) => <option key={m.officerId} value={m.officerId}>{officerName(m.officerId)}{m.officerId === s?.officer.id ? ' (you)' : ''}</option>)}</select></Field>
      <Field label="Due date" required id="td"><input id="td" type="date" className="input" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
    </div>
  </Dialog>;
}
