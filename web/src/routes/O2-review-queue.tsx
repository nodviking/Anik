// O2 Review queue: everything waiting for supervisory approval, oldest first.
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supervision } from '../lib/api';
import { Load, PageHead, Table, Tabs, useApi, Empty } from '../components/ui';
import { fmtDateTime, nowIst } from '../lib/format';

export default function ReviewQueue() {
  const [sp] = useSearchParams();
  const type = sp.get('type') || 'all';
  const q = useApi(['reviews', type], () => supervision.reviews(type));
  const nav = useNavigate();
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Review queue" sub="Reports, finding verifications, format and playbook approvals, legal hold releases, member requests and deletions waiting for you. Oldest first." />
        <Tabs active={type} items={Object.entries(d.counts).map(([k, v]) => ({ key: k === 'all' ? 'all' : k.split(' ')[0].toLowerCase(), label: k === 'all' ? 'All' : k, count: v, to: `?type=${k === 'all' ? 'all' : k.split(' ')[0].toLowerCase()}` }))} />
        {d.items.length === 0 ? <Empty text="Nothing is waiting for your review." /> : <Table rows={d.items} rowKey={(i) => i.href + i.title} onRow={(i) => nav(i.href)} defaultSort={{ key: 'since', dir: 'asc' }} cols={[
          { key: 'type', label: 'Type', get: (i) => i.type }, { key: 'title', label: 'Item', get: (i) => i.title }, { key: 'case', label: 'Case', get: (i) => i.caseId || '', mono: true },
          { key: 'since', label: 'Waiting since', get: (i) => i.since, render: (i) => <span className="mono small">{fmtDateTime(i.since)}</span> },
          { key: 'due', label: 'Due', get: (i) => i.due, render: (i) => i.due < nowIst() ? <strong>Past due</strong> : <span className="mono small">{fmtDateTime(i.due)}</span> },
        ]} />}
      </>
    )}</Load>
  );
}
