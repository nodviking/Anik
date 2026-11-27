// C1 Cases: one cell per case (number over title), severity, status, IO and last activity. Filters live in the section panel.
import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { cases } from '../lib/api';
import { Chips, Empty, LinkButton, Load, MoreMenu, PageHead, Status, Table, useApi } from '../components/ui';
import { fmtDate, relTime } from '../lib/format';
import { useSession } from '../shells/session';
import { SevChip } from '../shells/Shells';
import { initials } from '../shell/util';
import { downloadText, toCsv } from '../lib/download';

const HEADS = ['Online financial fraud', 'Extortion', 'Sextortion', 'Identity theft', 'Other'];
const TITLES: Record<string, string> = { all: 'Open cases of your unit', mine: 'Cases you are a member of', review: 'Cases under review', closed: 'Closed and archived cases' };
const SEV: Record<string, number> = { S1: 1, S2: 2, S3: 3, S4: 4 };
export default function CaseList() {
  const [sp, setSp] = useSearchParams();
  const s = useSession();
  const nav = useNavigate();
  const f = sp.get('f') || 'all';
  const head = sp.get('head') || '';
  const qtext = sp.get('q') || '';
  const pick = sp.get('pick');
  const q = useApi(['cases', f, head, qtext], () => cases.list({ f, head, q: qtext }));
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const canCreate = s?.roles.some((r) => r === 'IO' || r === 'SV');
  type Row = NonNullable<typeof q.data>[number];
  const cols = useMemo(() => [
    { key: 'case', label: 'Case', get: (r: Row) => r.c.id, render: (r: Row) => <div className="cell2"><span className="mono">{r.c.id}</span><span className="trunc" style={{ maxWidth: 520 }} title={r.c.title}>{r.c.title}</span></div> },
    { key: 'sev', label: 'Severity', get: (r: Row) => SEV[r.c.severity || 'S4'] || 4, render: (r: Row) => <SevChip s={r.c.severity} />, width: 130 },
    { key: 'status', label: 'Status', get: (r: Row) => r.c.status, render: (r: Row) => <Status s={r.c.status} />, width: 170 },
    { key: 'io', label: 'IO', get: (r: Row) => r.io, render: (r: Row) => <span className="row" style={{ flexWrap: 'nowrap' }}><span className="avatar sm">{initials(r.io)}</span><span className="trunc">{r.io}</span></span> },
    { key: 'last', label: 'Last activity', get: (r: Row) => r.lastActivity, render: (r: Row) => <span title={fmtDate(r.lastActivity)}>{relTime(r.lastActivity)}</span>, width: 150 },
  ], []);
  const target = pick === 'upload' ? '/evidence/upload' : pick === 'ask' ? '/assistant' : '';
  return (
    <>
      <PageHead eyebrow={TITLES[f] || 'Unit cases'} title="Cases" sub={pick ? 'Choose the case to continue in.' : 'Most severe first, then most recent activity.'} actions={<>
        {canCreate && <LinkButton kind="primary" to="/cases/new" icon={<Plus size={18} />}>New case</LinkButton>}
        <MoreMenu label="More case list actions" items={[{ label: 'Export list as CSV', onClick: () => { const rows = q.data || []; if (!rows.length || !s?.roles.some((r) => r === 'IO' || r === 'SV')) return; cases.exportList(rows.length); downloadText('case-list.csv', toCsv(['Case number', 'FIR', 'Title', 'Severity', 'Crime head', 'IO', 'Status', 'Last activity'], rows.map((r) => [r.c.id, r.c.fir, r.c.title, r.c.severity || '', r.c.crimeHead, r.io, r.c.status, fmtDate(r.lastActivity)]))); } }]} />
      </>} />
      <div className="row" style={{ marginBottom: 12 }}>
        <input className="input" style={{ maxWidth: 360 }} data-filters placeholder="Filter by case number, FIR, title or IO" aria-label="Quick filter" value={qtext} onChange={(e) => set('q', e.target.value)} />
        <select className="input" style={{ maxWidth: 240 }} aria-label="Crime head" value={head} onChange={(e) => set('head', e.target.value)}><option value="">Any crime head</option>{HEADS.map((h) => <option key={h}>{h}</option>)}</select>
      </div>
      <Chips items={[...(head ? [{ key: 'head', label: `Crime head: ${head}` }] : []), ...(qtext ? [{ key: 'q', label: `Contains "${qtext}"` }] : [])]} onRemove={(k) => set(k, '')} onClear={() => setSp(f === 'all' ? {} : { f })} />
      <Load q={q}>{(rows) => rows.length === 0 && !qtext && !head ? <Empty text="No cases in this list." /> : (
        <Table rows={[...rows].sort((a, b) => (SEV[a.c.severity || 'S4'] - SEV[b.c.severity || 'S4']) || b.lastActivity - a.lastActivity)} cols={cols} rowKey={(r) => r.c.id} onRow={(r) => nav(`/cases/${r.c.id}${target}`)} defaultSort={{ key: 'sev', dir: 'asc' }} caption="Cases" />
      )}</Load>
    </>
  );
}
