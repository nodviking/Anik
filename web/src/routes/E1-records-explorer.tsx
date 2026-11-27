// E1 Records explorer: contacts by frequency, highest first, by default.
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Download, MessageSquare, Save } from 'lucide-react';
import { records, officerName } from '../lib/api';
import { Button, Dialog, Field, Load, PageHead, SidePanel, Table, Tabs, useApi, Empty, sum } from '../components/ui';
import { Cites, citesOf, Num, Subj, TowerLink } from '../components/evidence';
import { FilterChips, FilterPanel, describeFilters, parseRecordParams } from '../components/recordFilters';
import { fmtDate, fmtDateTime, fmtDuration, fmtInt, fmtMsisdn } from '../lib/format';
import { downloadText, toCsv } from '../lib/download';
import { useSession } from '../shells/session';
import type { CallRecord } from '../server/types';

export function Explorer({ caseId, title, sub, extraActions }: { caseId: string; title: string; sub: React.ReactNode; extraActions?: React.ReactNode }) {
  const [sp, setSp] = useSearchParams();
  const rq = parseRecordParams(sp);
  const q = useApi([caseId, 'records', sp.toString()], () => records.explore(caseId, rq));
  const nav = useNavigate();
  const qc = useQueryClient();
  const s = useSession();
  const [panel, setPanel] = useState<string | null>(null);
  const [filters, setFilters] = useState(false);
  const [save, setSave] = useState(false);
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const apply = (p: Record<string, string | null>) => { const n = new URLSearchParams(sp); for (const [k, v] of Object.entries(p)) { if (v) n.set(k, v); else n.delete(k); } setSp(n); };
  const canExport = s?.roles.some((r) => r === 'IO' || r === 'AN' || r === 'SV');
  return (
    <Load q={q}>{(d) => {
      const desc = describeFilters(rq, d.night);
      const exportCsv = () => {
        const info = records.exportLog(caseId, desc, d.total);
        const pre = [`Case ${caseId}`, `Filters: ${desc}`, `Exported by ${info.officer} at ${fmtDateTime(Date.now() + 19800000)} IST`, ...info.hashes.map((h) => `Source ${h}`)];
        if (d.contacts) downloadText(`${caseId}-contacts.csv`, toCsv(['Subject', 'Number', 'Records', 'Talk time s', 'Out', 'In', 'Night', 'Days', 'First', 'Last'], d.contacts.map((r) => [r.subject, fmtMsisdn(r.number), r.count, r.duration, r.outCount, r.inCount, r.night, r.days, fmtDateTime(r.first), fmtDateTime(r.last)]), pre));
        else if (d.records) downloadText(`${caseId}-records.csv`, toCsv(['Record', 'Subject', 'Time IST', 'Type', 'Other number', 'Duration s', 'Cell', 'IMEI', 'File', 'Row'], d.records.map((r) => [r.record_id, r.subject, fmtDateTime(r.start_ts, true), r.call_type, fmtMsisdn(r.b_party), r.duration_s, r.cell_first, r.imei, r.file_id, r.row_no]), pre));
        else if (d.towers) downloadText(`${caseId}-towers.csv`, toCsv(['Cell', 'Area', 'Records', 'Subjects'], d.towers.map((r) => [r.cell, r.area, r.count, r.subjects]), pre));
        else if (d.days) downloadText(`${caseId}-days.csv`, toCsv(['Day', 'Records', 'Night', 'Talk time s'], d.days.map((r) => [fmtDate(r.day), r.count, r.night, r.duration]), pre));
      };
      const sel = d.contacts?.find((c) => `${c.subject}|${c.number}` === panel);
      return (
        <>
          <PageHead title={title} sub={sub} actions={<>
            {extraActions}
            {s?.roles.some((r) => r === 'IO' || r === 'AN') && <Button icon={<MessageSquare size={16} />} onClick={() => nav(`/cases/${caseId}/assistant?q=${encodeURIComponent(`About this view: ${desc}`)}&ctx=${encodeURIComponent(sp.toString())}`)}>Ask about this view</Button>}
            {!s?.roles.includes('AU') && <Button icon={<Save size={16} />} onClick={() => setSave(true)}>Save view</Button>}
            {canExport && <Button kind="primary" icon={<Download size={16} />} onClick={exportCsv}>Export CSV</Button>}
          </>} />
          <Tabs active={rq.view} items={[['contacts', 'Contacts by frequency'], ['records', 'All records'], ['towers', 'By tower'], ['days', 'By day']].map(([k, l]) => { const n = new URLSearchParams(sp); n.set('view', k); n.delete('sort'); return { key: k, label: l, to: `?${n}` }; })} />
          <FilterChips q={rq} night={d.night} set={set} clear={() => setSp({ view: rq.view })} onAdd={() => setFilters(true)} />
          <p className="small muted" style={{ marginBottom: 8 }}>{desc}. {fmtInt(d.total)} matching records; totals cover all matching rows. Counts include voice and SMS unless filtered.</p>
          {d.views.length > 0 && <p className="small" style={{ marginBottom: 12 }}>Saved views: {d.views.map((v) => <Link key={v.id} to={`/cases/${caseId}/records/views/${v.id}`} style={{ marginRight: 12 }}>{v.name}</Link>)}</p>}
          <div className={sel ? 'with-panel' : ''}>
            {d.total === 0 ? <Empty text="No records match these filters." action={<Button onClick={() => setSp({ view: rq.view })}>Clear all</Button>} /> : <>
              {d.contacts && <Table rows={d.contacts} rowKey={(r) => `${r.subject}|${r.number}`} selected={panel} onRow={(r) => setPanel(`${r.subject}|${r.number}`)} defaultSort={{ key: 'count', dir: 'desc' }} cols={[
                { key: 'subject', label: 'Subject', get: (r) => r.subject, render: (r) => <Subj caseId={caseId} l={r.subject} /> },
                { key: 'number', label: 'Other number', get: (r) => r.number, render: (r) => <><Num caseId={caseId} n={r.number} /> {r.label && <span className={`tag ${r.label === 'shared' ? 'acc' : ''}`}>{r.label}</span>}</>, total: () => `Total, all ${fmtInt(d.contacts!.length)} contacts` },
                { key: 'count', label: 'Records', num: true, bar: true, barAcc: (r) => r.label === 'shared', get: (r) => r.count, total: sum((r) => r.count) },
                { key: 'duration', label: 'Talk time', num: true, get: (r) => r.duration, render: (r) => fmtDuration(r.duration), total: (rows) => fmtDuration(rows.reduce((a, r) => a + r.duration, 0)) },
                { key: 'out', label: 'Out', num: true, get: (r) => r.outCount, total: sum((r) => r.outCount) }, { key: 'in', label: 'In', num: true, get: (r) => r.inCount, total: sum((r) => r.inCount) },
                { key: 'night', label: 'Night', num: true, get: (r) => r.night, total: sum((r) => r.night) }, { key: 'days', label: 'Days', num: true, get: (r) => r.days },
                { key: 'last', label: 'Last', get: (r) => r.last, render: (r) => <span className="mono small">{fmtDateTime(r.last)}</span> },
              ]} />}
              {d.records && <RecordTable caseId={caseId} rows={d.records} onRow={(r) => nav(`/cases/${caseId}/records/${r.record_id}`)} />}
              {d.towers && <Table rows={d.towers} rowKey={(r) => r.cell} onRow={(r) => set('cell', r.cell)} defaultSort={{ key: 'count', dir: 'desc' }} cols={[
                { key: 'cell', label: 'Tower', get: (r) => r.cell, render: (r) => <TowerLink caseId={caseId} cell={r.cell} /> }, { key: 'count', label: 'Records', num: true, bar: true, get: (r) => r.count, total: sum((r) => r.count) }, { key: 'subjects', label: 'Subjects', get: (r) => r.subjects },
              ]} />}
              {d.days && <Table rows={d.days} rowKey={(r) => String(r.day)} onRow={(r) => apply({ view: 'records', from: String(r.day), to: String(r.day + 86399000) })} defaultSort={{ key: 'count', dir: 'desc' }} cols={[
                { key: 'day', label: 'Day', get: (r) => r.day, render: (r) => <span className="mono">{fmtDate(r.day)}</span> }, { key: 'count', label: 'Records', num: true, bar: true, get: (r) => r.count, total: sum((r) => r.count) }, { key: 'night', label: 'Night', num: true, get: (r) => r.night, total: sum((r) => r.night) }, { key: 'duration', label: 'Talk time', num: true, get: (r) => r.duration, render: (r) => fmtDuration(r.duration) },
              ]} />}
            </>}
          </div>
          {sel && <SidePanel title={`${sel.subject} and ${fmtMsisdn(sel.number)}`} onClose={() => setPanel(null)} footer={<Link className="btn plain" to={`/cases/${caseId}/numbers/${sel.number.replace('+', '')}`}>Open number in case</Link>}>
            <p>{sel.count} records, {fmtDuration(sel.duration)} talk time, {sel.night} at night, {sel.days} distinct days. First {fmtDateTime(sel.first)}, last {fmtDateTime(sel.last)}.</p>
            <Cites cites={citesOf(sel.records)} title={`Records of ${sel.subject} with ${fmtMsisdn(sel.number)}`} max={6} />
            <ul className="list-ruled small" style={{ marginTop: 12 }}>{sel.records.slice(0, 30).map((r) => <li key={r.record_id} style={{ padding: '6px 0' }}><Link to={`/cases/${caseId}/records/${r.record_id}`} className="mono">{fmtDateTime(r.start_ts)}</Link> {r.call_type} {fmtDuration(r.duration_s)}</li>)}</ul>
          </SidePanel>}
          {filters && <FilterPanel q={rq} subjects={d.subjects.map((x) => x.letter)} night={d.night} apply={apply} onClose={() => setFilters(false)} />}
          {save && <SaveView desc={desc} onClose={() => setSave(false)} onSave={async (name) => { const v = await records.saveView(caseId, name, sp.toString()); qc.invalidateQueries({ queryKey: [caseId] }); nav(`/cases/${caseId}/records/views/${v.id}`); }} />}
        </>
      );
    }}</Load>
  );
}
export function RecordTable({ caseId, rows, onRow }: { caseId: string; rows: CallRecord[]; onRow?: (r: CallRecord) => void }) {
  return <Table rows={rows} rowKey={(r) => r.record_id} onRow={onRow} defaultSort={{ key: 'time', dir: 'asc' }} cols={[
    { key: 'time', label: 'Time (IST)', get: (r) => r.start_ts, render: (r) => <span className="mono">{fmtDateTime(r.start_ts, true)}</span> },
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

export default function RecordsExplorer() {
  const { caseId = '' } = useParams();
  void officerName;
  return <Explorer caseId={caseId} title="Records" sub="Every normalised record in the case. Grouped by contact and sorted by highest frequency by default." />;
}
