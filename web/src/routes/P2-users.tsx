// P2 Users
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { admin, unitName } from '../lib/api';
import { Button, LinkButton, Load, PageHead, Status, Table, Tabs, useApi, useToast } from '../components/ui';
import { fmtDateTime } from '../lib/format';

export default function Users() {
  const [sp] = useSearchParams();
  const status = sp.get('status') || 'all';
  const q = useApi(['users', status], () => admin.users(status));
  const nav = useNavigate();
  const toast = useToast();
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Users" sub="Officer accounts of the unit. Accounts unused for 60 days are marked for review." actions={<><Button onClick={() => toast('No state directory is configured on this server. Accounts are local.')}>Import from directory</Button><LinkButton kind="primary" to="/admin/users/new" icon={<Plus size={18} />}>Add user</LinkButton></>} />
        <Tabs active={status} items={[['all', 'All'], ['active', 'Active'], ['disabled', 'Disabled'], ['review', 'Unused 60 days']].map(([k, l]) => ({ key: k, label: l, to: `?status=${k}` }))} />
        <Table rows={d.list} rowKey={(x) => x.o.id} onRow={(x) => nav(`/admin/users/${x.o.id}`)} defaultSort={{ key: 'name', dir: 'asc' }} cols={[
          { key: 'id', label: 'Officer ID', get: (x) => x.o.id, mono: true }, { key: 'name', label: 'Name', get: (x) => x.o.name, render: (x) => <>{x.o.name}<div className="small muted">{x.o.designation}</div></> },
          { key: 'roles', label: 'Roles', get: (x) => x.o.postings.map((p) => p.roles.join(',')).join(';'), render: (x) => <span className="small">{x.o.postings.map((p) => `${unitName(p.unitId)}: ${p.roles.join(', ')}`).join('; ')}</span> },
          { key: 'last', label: 'Last sign-in', get: (x) => x.o.lastSignIn || 0, render: (x) => x.o.lastSignIn ? <span className="nowrap small">{fmtDateTime(x.o.lastSignIn)}</span> : 'Never' },
          { key: 'status', label: 'Status', get: (x) => (x.o.disabled ? 'Disabled' : x.review ? 'Review' : 'Active'), render: (x) => <Status s={x.o.disabled ? 'Disabled' : x.review ? 'Review' : 'Active'} quiet /> },
        ]} />
      </>
    )}</Load>
  );
}
