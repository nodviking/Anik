// C9 Case tasks
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { tasks, officerName } from '../lib/api';
import { Button, Dialog, Field, Load, PageHead, Table, Tabs, useApi } from '../components/ui';
import { fmtDate, nowIst, ist, toInputDate } from '../lib/format';
import { CompleteDialog, NewTaskDialog } from './B3-my-tasks';
import { useSession } from '../shells/session';
import { caseTitle } from '../lib/api';
import type { Task } from '../server/types';

export default function CaseTasks() {
  const { caseId = '' } = useParams();
  const [sp] = useSearchParams();
  const tab = sp.get('tab') || 'open';
  const q = useApi([caseId, 'tasks'], () => tasks.forCase(caseId));
  const qc = useQueryClient();
  const s = useSession();
  const nav = useNavigate();
  const [creating, setCreating] = useState(false);
  const [done, setDone] = useState<Task | null>(null);
  const [due, setDue] = useState<Task | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: [caseId, 'tasks'] });
  const canCreate = !s?.roles.some((r) => r === 'RV' || r === 'AU');
  return (
    <Load q={q}>{(list) => {
      const open = list.filter((t) => !t.done), closed = list.filter((t) => t.done);
      const rows = tab === 'done' ? closed : open;
      return (
        <>
          <PageHead title="Case tasks" sub="Who does what by when. Playbooks add standard tasks; officers add their own." actions={canCreate && <Button kind="primary" icon={<Plus size={18} />} onClick={() => setCreating(true)}>New task</Button>} />
          <Tabs active={tab} items={[{ key: 'open', label: 'Open', count: open.length, to: '?tab=open' }, { key: 'done', label: 'Done', count: closed.length, to: '?tab=done' }]} />
          <Table rows={rows} rowKey={(t) => t.id} defaultSort={{ key: 'due', dir: 'asc' }} onRow={(t) => t.href && nav(t.href)} cols={[
            { key: 'tick', label: 'Done', get: (t) => (t.done ? 1 : 0), render: (t) => <input type="checkbox" checked={!!t.done} disabled={!!t.done || t.assignee !== s?.officer.id} aria-label={`Complete ${t.title}`} onClick={(e) => e.stopPropagation()} onChange={() => setDone(t)} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />, width: 60 },
            { key: 'title', label: 'Task', get: (t) => t.title, render: (t) => <><div>{t.title}</div>{t.done?.outcome && <div className="small muted">Outcome: {t.done.outcome}</div>}</> },
            { key: 'assignee', label: 'Assignee', get: (t) => officerName(t.assignee) },
            { key: 'due', label: 'Due', get: (t) => t.due, render: (t) => <span className="nowrap">{fmtDate(t.due)}{!t.done && t.due < nowIst() && <strong> overdue</strong>}</span> },
            { key: 'source', label: 'Source', get: (t) => t.source },
            { key: 'act', label: 'Action', get: () => '', render: (t) => !t.done && (t.assignee === s?.officer.id || t.createdBy === s?.officer.id || s?.roles.includes('SV')) ? <Button small kind="text" onClick={(e) => { e.stopPropagation(); setDue(t); }}>Change due date</Button> : null },
          ]} />
          {creating && <NewTaskDialog route="C9" fixedCase={caseId} cases={[{ id: caseId, title: caseTitle(caseId) || '' }]} onClose={() => setCreating(false)} onDone={refresh} />}
          {done && <CompleteDialog route="C9" t={done} onClose={() => setDone(null)} onDone={refresh} />}
          {due && <DueDialog t={due} onClose={() => setDue(null)} onDone={refresh} />}
        </>
      );
    }}</Load>
  );
}
function DueDialog({ t, onClose, onDone }: { t: Task; onClose: () => void; onDone: () => void }) {
  const [d, setD] = useState(toInputDate(t.due));
  return <Dialog title={`Change the due date of "${t.title}"?`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { const [y, m, dd] = d.split('-').map(Number); await tasks.changeDue(t.id, ist(y, m, dd, 18)); onDone(); onClose(); }}>Change due date</Button></>}>
    <p>The assignee and the creator are notified.</p><Field label="New due date" id="nd"><input id="nd" type="date" className="input" value={d} onChange={(e) => setD(e.target.value)} /></Field>
  </Dialog>;
}
