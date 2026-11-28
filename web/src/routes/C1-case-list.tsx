// C1 Cases: each case is a folder. A Library panel filters by crime head, status and the officer's collections;
// Grid shows folders (drop files on one to start an upload into that case), List shows the table.
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, FolderOpen, User, FolderCheck, Archive } from 'lucide-react';
import { cases } from '../lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { CaseFolder } from '../components/CaseFolder';
import { handOffFiles } from '../lib/handoff';
import { Chips, Empty, LinkButton, Load, MoreMenu, PageHead, Status, Table, useApi } from '../components/ui';
import { fmtDate, relTime } from '../lib/format';
import { useSession } from '../shells/session';
import { SevChip } from '../shells/Shells';
import { initials } from '../shell/util';
import { downloadText, toCsv } from '../lib/download';

const SEV: Record<string, number> = { S1: 1, S2: 2, S3: 3, S4: 4 };
export default function CaseList() {
  const [sp, setSp] = useSearchParams();
  const s = useSession();
  const nav = useNavigate();
  const f = sp.get('f') || 'any';
  const st = sp.get('st') || '';
  const col = sp.get('col') || '';
  const shared = sp.get('shared') === '1';
  const view = sp.get('view') || (sp.get('pick') ? 'list' : 'grid');
  const qc = useQueryClient();
  const [naming, setNaming] = useState<string | null>(null);
  const lib = useApi(['case-library'], () => cases.library());
  const counts = useApi(['case-counts', s?.officer.id], () => cases.counts());
  const head = sp.get('head') || '';
  const qtext = sp.get('q') || '';
  const pick = sp.get('pick');
  const q = useApi(['cases', f, head, qtext, st, col, shared], () => cases.list({ f, head, q: qtext, st, collection: col, shared }));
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
      <PageHead title="Cases." sub={pick ? 'Choose the case to continue in.' : 'Each case is a folder. Open one to see its evidence and work.'} actions={<>
        <MoreMenu label="More case list actions" items={[{ label: 'Export list as CSV', onClick: () => { const rows = q.data || []; if (!rows.length || !s?.roles.some((r) => r === 'IO' || r === 'SV')) return; cases.exportList(rows.length); downloadText('case-list.csv', toCsv(['Case number', 'FIR', 'Title', 'Severity', 'Crime head', 'IO', 'Status', 'Last activity'], rows.map((r) => [r.c.id, r.c.fir, r.c.title, r.c.severity || '', r.c.crimeHead, r.io, r.c.status, fmtDate(r.lastActivity)]))); } }]} />
      </>} />
      <nav className="statcards" aria-label="Which cases">
        {([['any', 'All cases', 'Every open case of your unit', FolderOpen, counts.data?.all], ['mine', 'Mine', 'Cases you are a member of', User, counts.data?.mine], ['review', 'Under review', 'Waiting for a supervisor', FolderCheck, counts.data?.review], ['closed', 'Closed', 'Closed and archived, read only', Archive, counts.data?.closed]] as const).map(([k, l, d, Ic, n]) => (
          <button key={k} type="button" className={`statcard ${f === k ? 'on' : ''}`} aria-pressed={f === k} onClick={() => setSp(k === 'any' ? {} : { f: k }, { replace: true })}>
            <Ic size={20} strokeWidth={1.75} aria-hidden="true" /><span className="grow"><span className="statcard-t">{l}</span><span className="statcard-s">{d}</span></span><span className="statcard-n">{n ?? ''}</span>
          </button>
        ))}
      </nav>
      <div className="caselib">
        <aside className="library" aria-label="Library">
          <div className="libhead"><h2>Library</h2><button type="button" className="iconbtn" aria-label="New collection" onClick={() => setNaming('')}><Plus size={18} /></button></div>
          <input className="input" data-filters placeholder="Filter by title or FIR" aria-label="Filter cases by title or FIR" value={qtext} onChange={(e) => set('q', e.target.value)} />
          <label className="check small" style={{ padding: '4px 2px' }}>
            <input type="checkbox" checked={shared} onChange={(e) => { const n = new URLSearchParams(sp); if (e.target.checked) n.set('shared', '1'); else n.delete('shared'); setSp(n, { replace: true }); }} />
            Shared across units
          </label>
          <Load q={lib} lines={6}>{(L) => (
            <nav className="libnav">
              <button type="button" className={!head && !st && !col ? 'on' : ''} onClick={() => setSp(view === 'list' ? { view } : {}, { replace: true })}><span>Everything</span><span className="n">{L.total}</span></button>
              <p className="libgroup">By crime head</p>
              {L.heads.map(([h, n]) => <button key={h} type="button" className={head === h ? 'on' : ''} onClick={() => setSp({ head: h, ...(view === 'list' ? { view } : {}) }, { replace: true })}><span className="trunc">{h}</span><span className="n">{n}</span></button>)}
              {(L.collections.length > 0 || naming != null) && <p className="libgroup">Collections</p>}
              {L.collections.map((c) => <button key={c.id} type="button" className={col === c.id ? 'on' : ''} onClick={() => setSp({ col: c.id }, { replace: true })}><span className="trunc">{c.name}</span><span className="n">{c.n}</span></button>)}
              {naming != null && <form onSubmit={async (e) => { e.preventDefault(); if (!naming.trim()) return; await cases.addCollection(naming); setNaming(null); qc.invalidateQueries({ queryKey: ['case-library'] }); }}><input autoFocus className="input" aria-label="Collection name" placeholder="Name, for example Kota gang" value={naming} onChange={(e) => setNaming(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setNaming(null); }} /></form>}
            </nav>
          )}</Load>
        </aside>
        <section className="grow" aria-labelledby="fh">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 16 }}>
            <h2 id="fh" className="sechead">{col ? 'Collection' : head || st || 'Folders'}</h2>
            <div className="seg small" role="group" aria-label="View">{[['grid', 'Grid'], ['list', 'List']].map(([k, l]) => <button key={k} type="button" aria-pressed={view === k} className={view === k ? 'on' : ''} onClick={() => set('view', k === 'grid' ? '' : k)}>{l}</button>)}</div>
          </div>
          <Chips items={[...(qtext ? [{ key: 'q', label: `Contains "${qtext}"` }] : [])]} onRemove={(k) => set(k, '')} />
          <Load q={q}>{(rows) => {
            const sorted = [...rows].sort((a, b) => (+(a.c.status === 'Closed') - +(b.c.status === 'Closed')) || (SEV[a.c.severity || 'S4'] - SEV[b.c.severity || 'S4']) || b.lastActivity - a.lastActivity);
            if (view === 'list') return rows.length === 0 ? <Empty text="No cases in this list." /> : <Table rows={sorted} cols={cols} rowKey={(r) => r.c.id} onRow={(r) => nav(`/cases/${r.c.id}${target}`)} defaultSort={{ key: 'sev', dir: 'asc' }} caption="Cases" />;
            return sorted.length === 0 ? <Empty text="No cases in this list." action={canCreate ? <LinkButton kind="primary" to="/cases/new">New case</LinkButton> : undefined} /> : (
              <ul className="foldergrid">
                {sorted.map((r) => <li key={r.c.id}><CaseFolder f={r.folder} onDropFiles={r.member ? (id, fl) => { handOffFiles(id, fl); nav(`/cases/${id}/evidence/upload`); } : undefined} /></li>)}
              </ul>
            );
          }}</Load>
        </section>
      </div>
    </>
  );
}
