// E1 Records explorer: contacts by frequency, highest first, by default.
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { records, officerName } from '../lib/api';
import { AddWatch } from '../components/AddWatch';
import { Button, Dialog, Field, KV, Load, MoreMenu, PageHead, SidePanel, Table, Tabs, useApi, Empty } from '../components/ui';
import { VirtualRecords } from '../components/VirtualRecords';
import { ExportDialog } from '../components/ExportDialog';
import { Cites, citesOf, Num, Subj, TowerLink } from '../components/evidence';
import { FilterBar, FilterChips, FilterPanel, describeFilters, parseRecordParams } from '../components/recordFilters';
import { fmtDate, fmtDateTime, fmtDuration, fmtInt, fmtMsisdn } from '../lib/format';
import { useSession } from '../shells/session';
import type { CallRecord } from '../server/types';
import { V5Records } from '../components/v5/records';
import { hasV5, useV5Files } from '../components/v5/v5ui';
import { Skeleton as V5Skeleton } from '../components/ui';
import { legacyOn } from '../routeAccess';

export function Explorer({ caseId, title, sub, extraActions }: { caseId: string; title: string; sub: React.ReactNode; extraActions?: React.ReactNode }) {
  const [sp, setSp] = useSearchParams();
  const rq = parseRecordParams(sp);
  const q = useApi([caseId, 'records', sp.toString()], () => records.explore(caseId, rq));
  const nav = useNavigate();
  const qc = useQueryClient();
  const s = useSession();
  const [panel, setPanel] = useState<string | null>(null);
  const [rec, setRec] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState(false);
  const [save, setSave] = useState(false);
  const [exp, setExp] = useState(false);
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const apply = (p: Record<string, string | null>) => { const n = new URLSearchParams(sp); for (const [k, v] of Object.entries(p)) { if (v) n.set(k, v); else n.delete(k); } setSp(n); };
  const canExport = s?.roles.some((r) => r === 'IO' || r === 'AN' || r === 'SV');
  return (
    <Load q={q}>{(d) => {
      const desc = describeFilters(rq, d.night);
      const viewRows = d.records || (d.contacts || d.towers || d.days || []).flatMap((g) => g.records);
      const selRows = viewRows.filter((r) => sel.has(r.record_id));
      const selC = d.contacts?.find((c) => `${c.subject}|${c.number}` === panel);
      const curRec = viewRows.find((r) => r.record_id === rec);
      return (
        <div className={selC || curRec ? 'with-panel' : ''}>
          <PageHead title={title} sub={sub} actions={<>
            {extraActions}
            {canExport && <Button kind="primary" className="main" icon={<Download size={16} />} onClick={() => setExp(true)}>Export</Button>}
            <MoreMenu label="More record actions" items={[
              ...(s?.roles.some((r) => r === 'IO' || r === 'AN') ? [{ label: 'Ask about this view', onClick: () => nav(`/cases/${caseId}/assistant?q=${encodeURIComponent(`About this view: ${desc}`)}&ctx=${encodeURIComponent(sp.toString())}`) }] : []),
              ...(!s?.roles.includes('AU') ? [{ label: 'Save view', onClick: () => setSave(true) }] : []),
            ]} />
          </>} />
          <div className="row" style={{ marginBottom: 4 }}>
            <Tabs active={rq.view} items={[['records', 'Rows'], ['contacts', 'By contact'], ['towers', 'By tower'], ['days', 'By day']].map(([k, l]) => { const n = new URLSearchParams(sp); n.set('view', k); n.delete('sort'); return { key: k, label: l, to: `?${n}` }; })} />
            {d.views.length > 0 && <div className="chips" style={{ marginBottom: 20 }}>{d.views.map((v) => <Link key={v.id} to={`/cases/${caseId}/records/views/${v.id}`} className="chip plain">{v.name}</Link>)}</div>}
          </div>
          {(() => {
            const ho = d.c.handover?.at; const day = ho != null ? Math.floor(ho / 86400000) * 86400000 : undefined;
            const presets: [string, Record<string, string>][] = [
              ['Night only', { tod: 'night' }],
              ...(day != null ? [['Reported day', { from: String(day), to: String(day + 86399000) }], ['Hand over window', { from: String(ho! - 2 * 3600000), to: String(ho! + 2 * 3600000) }]] as [string, Record<string, string>][] : []),
              ['Tower dump rows', { req: 'cell' }], ['IMEI wise CDRs', { req: 'imei' }], ['Service senders', { party: 'sender_id' }],
              ['Airtel', { op: 'Airtel' }], ['Jio', { op: 'Jio' }], ['Vodafone Idea', { op: 'Vodafone Idea' }],
            ];
            const on = (p: Record<string, string>) => Object.entries(p).every(([k, v]) => sp.get(k) === v);
            return <div className="presets" role="group" aria-label="Filter presets"><span className="lbl">Presets</span>{presets.map(([l, p]) => <button key={l} type="button" className={`chip ${on(p) ? 'on' : 'plain'}`} aria-pressed={on(p)} onClick={() => { const n = new URLSearchParams(); n.set('view', 'records'); if (!on(p)) for (const [k, v] of Object.entries(p)) n.set(k, v); setSp(n); }}>{l}</button>)}</div>;
          })()}
          <FilterBar key={sp.toString()} q={rq} subjects={d.subjects.map((x) => x.letter)} night={d.night} apply={apply} onMore={() => setFilters(true)} />
          <FilterChips q={rq} night={d.night} set={set} clear={() => setSp({ view: rq.view })} />
          <section className="rec-hero" data-level="1" aria-label="Rows in view"><span className="n">{fmtInt(d.total)}</span><span className="t">record{d.total === 1 ? '' : 's'}: {desc.charAt(0).toLowerCase() + desc.slice(1)}.</span></section>
          {d.total === 0 ? <Empty text="No records match these filters." action={<Button onClick={() => setSp({ view: rq.view })}>Clear all</Button>} /> : <>
            {d.records && <VirtualRecords caseId={caseId} rows={d.records} onRow={(r) => setRec(r.record_id)} active={rec} selected={sel} onSelect={setSel} />}
            {d.contacts && <Table rows={d.contacts} rowKey={(r) => `${r.subject}|${r.number}`} selected={panel} onRow={(r) => setPanel(`${r.subject}|${r.number}`)} defaultSort={{ key: 'count', dir: 'desc' }} pageSize={15} cols={[
              { key: 'subject', label: 'Subject', get: (r) => r.subject, render: (r) => <Subj caseId={caseId} l={r.subject} /> },
              { key: 'number', label: 'Number', get: (r) => r.number, render: (r) => <><Num caseId={caseId} n={r.number} /> {r.label && <span className={`tag ${r.label === 'shared' ? 'acc' : ''}`}>{r.label}</span>}</> },
              { key: 'count', label: 'Calls', num: true, bar: true, barAcc: (r) => r.label === 'shared', get: (r) => r.count },
              { key: 'duration', label: 'Talk time', num: true, get: (r) => r.duration, render: (r) => fmtDuration(r.duration) },
              { key: 'night', label: 'Night', num: true, get: (r) => r.night }, { key: 'days', label: 'Days', num: true, get: (r) => r.days },
              { key: 'first', label: 'First', get: (r) => r.first, render: (r) => <span className="nowrap small">{fmtDate(r.first)}</span> },
              { key: 'last', label: 'Last', get: (r) => r.last, render: (r) => <span className="nowrap small">{fmtDate(r.last)}</span> },
            ]} />}
            {d.towers && <Table rows={d.towers} rowKey={(r) => r.cell} onRow={(r) => apply({ view: 'records', cell: r.cell })} defaultSort={{ key: 'count', dir: 'desc' }} pageSize={15} cols={[
              { key: 'cell', label: 'Tower', get: (r) => r.cell, render: (r) => <TowerLink caseId={caseId} cell={r.cell} /> }, { key: 'area', label: 'Area', get: (r) => r.area }, { key: 'count', label: 'Records', num: true, bar: true, get: (r) => r.count }, { key: 'subjects', label: 'Subjects', get: (r) => r.subjects },
            ]} />}
            {d.days && <Table rows={d.days} rowKey={(r) => String(r.day)} onRow={(r) => apply({ view: 'records', from: String(r.day), to: String(r.day + 86399000) })} defaultSort={{ key: 'count', dir: 'desc' }} pageSize={15} cols={[
              { key: 'day', label: 'Day', get: (r) => r.day, render: (r) => <span className="nowrap">{fmtDate(r.day)}</span> }, { key: 'count', label: 'Records', num: true, bar: true, get: (r) => r.count }, { key: 'night', label: 'Night', num: true, get: (r) => r.night }, { key: 'duration', label: 'Talk time', num: true, get: (r) => r.duration, render: (r) => fmtDuration(r.duration) },
            ]} />}
          </>}
          {selC && <SidePanel title={`${selC.subject} and ${fmtMsisdn(selC.number)}`} onClose={() => setPanel(null)} footer={<><Link className="btn plain" to={`/cases/${caseId}/numbers/${selC.number.replace('+', '')}`}>Open number in case</Link><AddWatch caseId={caseId} kind="number" value={selC.number} small={false} /></>}>
            <p>{selC.count} records, {fmtDuration(selC.duration)} talk time, {selC.night} at night, {selC.days} distinct days. First {fmtDateTime(selC.first)}, last {fmtDateTime(selC.last)}.</p>
            <Cites cites={citesOf(selC.records)} title={`Records of ${selC.subject} with ${fmtMsisdn(selC.number)}`} />
            <ul className="list-ruled small" style={{ marginTop: 12 }}>{selC.records.slice(0, 30).map((r) => <li key={r.record_id} style={{ padding: '6px 0' }}><Link to={`/cases/${caseId}/records/${r.record_id}`} className="nowrap">{fmtDateTime(r.start_ts)}</Link> {r.call_type} {fmtDuration(r.duration_s)}</li>)}</ul>
          </SidePanel>}
          {curRec && <SidePanel title={`Record ${curRec.record_id}`} onClose={() => setRec(null)} footer={<><Link className="btn plain primary" style={{ color: 'var(--ink-inv)' }} to={`/cases/${caseId}/records/${curRec.record_id}`}>Open record</Link><Link className="btn plain" to={`/cases/${caseId}/evidence/${curRec.file_id}/preview?row=${curRec.row_no}`}>Row as received</Link><AddWatch caseId={caseId} kind="number" value={curRec.b_party} small={false} />{curRec.imei && <AddWatch caseId={caseId} kind="imei" value={curRec.imei} small={false} />}</>}>
            <KV rows={[['Time (IST)', <span className="nowrap">{fmtDateTime(curRec.start_ts, true)}</span>], ['Subject', <Subj caseId={caseId} l={curRec.subject} />], ['Type', curRec.call_type], ['Number', <Num caseId={caseId} n={curRec.b_party} />], ['Talk time', fmtDuration(curRec.duration_s)], ['Tower', <TowerLink caseId={caseId} cell={curRec.cell_first} />], ['IMEI', <span className="mono">{curRec.imei}</span>], ['Source', <Cites cites={citesOf([curRec])} max={1} />]]} />
            <div className="label" style={{ marginTop: 16 }}>Row as received</div>
            <div className="code noprompt" style={{ marginTop: 6 }}>{curRec.row_text}</div>
          </SidePanel>}
          {filters && <FilterPanel q={rq} subjects={d.subjects.map((x) => x.letter)} night={d.night} apply={apply} onClose={() => setFilters(false)} />}
          {save && <SaveView desc={desc} onClose={() => setSave(false)} onSave={async (name) => { const v = await records.saveView(caseId, name, sp.toString()); qc.invalidateQueries({ queryKey: [caseId] }); nav(`/cases/${caseId}/records/views/${v.id}`); }} />}
          {exp && <ExportDialog caseId={caseId} view={viewRows} selected={selRows} filters={desc} onClose={() => setExp(false)} />}
        </div>
      );
    }}</Load>
  );
}
export function RecordTable({ caseId, rows, onRow }: { caseId: string; rows: CallRecord[]; onRow?: (r: CallRecord) => void }) {
  return <Table rows={rows} rowKey={(r) => r.record_id} onRow={onRow} defaultSort={{ key: 'time', dir: 'asc' }} cols={[
    { key: 'time', label: 'Time (IST)', get: (r) => r.start_ts, render: (r) => <span className="nowrap">{fmtDateTime(r.start_ts, true)}</span> },
    { key: 'subject', label: 'Subject', get: (r) => r.subject, render: (r) => <Subj caseId={caseId} l={r.subject} /> },
    { key: 'type', label: 'Type', get: (r) => r.call_type },
    { key: 'other', label: 'Other number', get: (r) => r.b_party, render: (r) => <Num caseId={caseId} n={r.b_party} /> },
    { key: 'dur', label: 'Duration', num: true, get: (r) => r.duration_s, render: (r) => fmtDuration(r.duration_s), total: (rs) => fmtDuration(rs.reduce((a, r) => a + r.duration_s, 0)) },
    { key: 'cell', label: 'Tower', get: (r) => r.cell_first, render: (r) => <TowerLink caseId={caseId} cell={r.cell_first} /> },
    { key: 'src', label: 'Source', get: (r) => r.row_no, render: (r) => <Cites cites={citesOf([r])} max={1} /> },
  ]} />;
}
function SaveView({ desc, onClose, onSave }: { desc: string; onClose: () => void; onSave: (n: string) => void }) {
  const [n, setN] = useState('');
  return <Dialog title="Save this view?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!n.trim()} onClick={() => onSave(n)}>Save view</Button></>}><p className="small muted">{desc}</p><Field label="Name" required id="vn"><input id="vn" className="input" value={n} onChange={(e) => setN(e.target.value)} placeholder="B night calls October" /></Field></Dialog>;
}

function LegacyRecordsExplorer() {
  const { caseId = '' } = useParams();
  void officerName;
  return <Explorer caseId={caseId} title="Records" sub="Every normalised record in the case, each with its source row." />;
}

export default function RecordsExplorer() {
  const { caseId = '' } = useParams();
  const v = useV5Files(caseId);
  if (v.isLoading) return <V5Skeleton />;
  if (hasV5(v.data) || (!legacyOn() && v.data)) return <V5Records caseId={caseId} files={v.data!.files} />;
  return <LegacyRecordsExplorer />;
}
