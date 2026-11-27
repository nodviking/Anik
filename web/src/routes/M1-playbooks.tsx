// M1 Playbooks
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { playbooks, officerName } from '../lib/api';
import { LinkButton, Load, PageHead, Status, Table, useApi } from '../components/ui';
import { fmtDate } from '../lib/format';

export default function Playbooks() {
  const q = useApi(['playbooks'], () => playbooks.list());
  const nav = useNavigate();
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Playbooks" sub="Approved methods for common case types. A playbook adds tasks, prepared questions, thresholds and a report outline to a case." actions={d.isSv && <LinkButton kind="primary" to="/playbooks/new-playbook/edit" icon={<Plus size={18} />}>New playbook</LinkButton>} />
        <Table rows={d.list} rowKey={(p) => p.id} onRow={(p) => nav(`/playbooks/${p.id}`)} defaultSort={{ key: 'title', dir: 'asc' }} cols={[
          { key: 'title', label: 'Playbook', get: (p) => p.title }, { key: 'type', label: 'Case type', get: (p) => p.caseType }, { key: 'version', label: 'Version', num: true, get: (p) => p.version },
          { key: 'tasks', label: 'Tasks', num: true, get: (p) => p.tasks.length }, { key: 'qs', label: 'Questions', num: true, get: (p) => p.questions.length },
          { key: 'by', label: 'Approved by', get: (p) => officerName(p.approvedBy), render: (p) => <>{officerName(p.approvedBy)}<div className="small muted">{fmtDate(p.approvedAt)}</div></> },
          { key: 'status', label: 'Status', get: (p) => p.status, render: (p) => <Status s={p.status} quiet={p.status !== 'Approved'} /> },
        ]} />
      </>
    )}</Load>
  );
}
