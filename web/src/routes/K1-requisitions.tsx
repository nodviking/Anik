// K1 Requisitions: tracking requests to operators and platforms. The system drafts and tracks; it never fetches data.
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { requisitions } from '../lib/api';
import { LinkButton, Load, PageHead, Status, Table, Tabs, useApi } from '../components/ui';
import { fmtDate } from '../lib/format';
import { DraftedRequisitions } from '../components/DraftedRequisitions';

export default function Requisitions() {
  const [sp] = useSearchParams();
  const status = sp.get('status') || 'all';
  const q = useApi(['requisitions', status], () => requisitions.list(status));
  const nav = useNavigate();
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Requisitions" sub="Requests sent to operators and platforms, under which authority, and their replies." actions={d.isIo && <LinkButton kind="primary" to="/requisitions/new" icon={<Plus size={18} />}>New requisition</LinkButton>} />
        <DraftedRequisitions isIo={d.isIo} />
        <Tabs active={status} items={[['all', 'All'], ['overdue', 'Overdue'], ['awaiting', 'Awaiting reply'], ['draft', 'Drafts'], ['closed', 'Closed']].map(([k, l]) => ({ key: k, label: l, count: d.counts[k] || 0, to: `?status=${k}` }))} />
        <Table rows={d.list} rowKey={(x) => x.r.id} onRow={(x) => nav(`/requisitions/${x.r.id}`)} defaultSort={{ key: 'due', dir: 'asc' }} cols={[
          { key: 'id', label: 'Requisition', get: (x) => x.r.id, mono: true }, { key: 'case', label: 'Case', get: (x) => x.r.caseId, mono: true },
          { key: 'kind', label: 'Records', get: (x) => x.r.kind }, { key: 'to', label: 'Recipient', get: (x) => x.r.recipient },
          { key: 'ids', label: 'Identifiers', get: (x) => x.r.identifiers.map((i) => i.value).join(', '), render: (x) => <span className="mono small">{x.r.identifiers.map((i) => i.value).join(', ')}</span> },
          { key: 'status', label: 'Status', get: (x) => x.r.status, render: (x) => <Status s={x.tag === 'overdue' ? 'Overdue' : x.r.status} quiet={x.tag !== 'overdue'} /> },
          { key: 'due', label: 'Due, against SOP target', get: (x) => x.r.due || 9e15, render: (x) => x.r.due ? <span className="small"><span className="nowrap">{fmtDate(x.r.due)}</span>{x.r.status === 'Sent' && <><br /><strong>{x.days! < 0 ? `overdue by ${-x.days!} day${x.days === -1 ? '' : 's'}` : x.days === 0 ? 'due today' : `${x.days} day${x.days === 1 ? '' : 's'} left`}</strong></>}</span> : '' },
        ]} />
      </>
    )}</Load>
  );
}
