// C1 Case list: a plain sortable register, like the station case diary.
import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Download } from 'lucide-react';
import { cases } from '../lib/api';
import { Button, Chips, Empty, LinkButton, Load, PageHead, Status, Table, Tabs, useApi } from '../components/ui';
import { fmtDate } from '../lib/format';
import { useSession } from '../shells/session';
import { downloadText, toCsv } from '../lib/download';

const HEADS = ['Online financial fraud', 'Extortion', 'Sextortion', 'Identity theft', 'Other'];
export default function CaseList() {
  const [sp, setSp] = useSearchParams();
  const s = useSession();
  const nav = useNavigate();
  const status = sp.get('status') || 'all';
  const io = sp.get('io') || '';
  const head = sp.get('head') || '';
  const qtext = sp.get('q') || '';
  const q = useApi(['cases', status, io, head, qtext], () => cases.list({ status, io, head, q: qtext }));
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const canCreate = s?.roles.some((r) => r === 'IO' || r === 'SV');
  const cols = useMemo(() => [
    { key: 'id', label: 'Case number', get: (r: Row) => r.c.id, mono: true },
    { key: 'fir', label: 'FIR', get: (r: Row) => r.c.fir, mono: true },
    { key: 'title', label: 'Title', get: (r: Row) => r.c.title },
    { key: 'head', label: 'Crime head', get: (r: Row) => r.c.crimeHead },
    { key: 'io', label: 'IO', get: (r: Row) => r.io },
    { key: 'status', label: 'Status', get: (r: Row) => r.c.status, render: (r: Row) => <Status s={r.c.status} quiet={r.c.status !== 'Active'} /> },
    { key: 'last-activity', label: 'Last activity', get: (r: Row) => r.lastActivity, render: (r: Row) => <span className="mono">{fmtDate(r.lastActivity)}</span> },
    { key: 'closed', label: 'Closed, retention end', get: (r: Row) => r.c.closedAt || 0, render: (r: Row) => r.c.closedAt ? <span className="mono small">{fmtDate(r.c.closedAt)}, {fmtDate(r.c.retentionDate)}</span> : '' },
  ], []);
  type Row = NonNullable<typeof q.data>[number];
  return (
    <>
      <PageHead eyebrow="Register" title="Cases" sub={s?.roles.includes('SV') ? 'All cases of your unit. Read-only unless you are also a member.' : 'Cases you are a member of.'} actions={<>
        <Button icon={<Download size={16} />} disabled={!q.data?.length || !s?.roles.some((r) => r === 'IO' || r === 'SV')} onClick={() => { const rows = q.data!; cases.exportList(rows.length); downloadText('case-list.csv', toCsv(['Case number', 'FIR', 'Title', 'Crime head', 'IO', 'Status', 'Last activity'], rows.map((r) => [r.c.id, r.c.fir, r.c.title, r.c.crimeHead, r.io, r.c.status, fmtDate(r.lastActivity)]))); }}>Export list</Button>
        {canCreate && <LinkButton kind="primary" to="/cases/new" icon={<Plus size={18} />}>New case</LinkButton>}
      </>} />
      <Tabs active={status} items={[['all', 'All'], ['active', 'Active'], ['review', 'Under review'], ['closed', 'Closed'], ['archived', 'Archived']].map(([k, l]) => ({ key: k, label: l, to: `/cases?${new URLSearchParams({ ...Object.fromEntries(sp), status: k }).toString()}` }))} />
      <div className="row" style={{ marginBottom: 12 }}>
        <input className="input" style={{ maxWidth: 360 }} data-filters placeholder="Quick filter: case number, FIR, title words, IO name" aria-label="Quick filter" value={qtext} onChange={(e) => set('q', e.target.value)} />
        <select className="input" style={{ maxWidth: 240 }} aria-label="Crime head" value={head} onChange={(e) => set('head', e.target.value)}><option value="">Any crime head</option>{HEADS.map((h) => <option key={h}>{h}</option>)}</select>
      </div>
      <Chips items={[...(head ? [{ key: 'head', label: `Crime head: ${head}` }] : []), ...(io ? [{ key: 'io', label: `IO: ${io}` }] : []), ...(qtext ? [{ key: 'q', label: `Contains "${qtext}"` }] : [])]} onRemove={(k) => set(k, '')} onClear={() => setSp({ status })} />
      <Load q={q}>{(rows) => rows.length === 0 && status === 'all' && !qtext ? <Empty text="You are not a member of any case yet. Cases appear here when an IO adds you, or when you create one." /> : (
        <Table rows={rows} cols={cols} rowKey={(r) => r.c.id} onRow={(r) => nav(`/cases/${r.c.id}`)} defaultSort={{ key: 'last-activity', dir: 'desc' }} caption="Cases" />
      )}</Load>
    </>
  );
}
