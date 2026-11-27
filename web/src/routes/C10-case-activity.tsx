// C10 Case activity: complete, unchangeable history with chain hashes.
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { activity } from '../lib/api';
import { Button, Chips, Load, PageHead, Table, useApi } from '../components/ui';
import { fmtDateTime, fmtHash, fromInputDateTime } from '../lib/format';
import { downloadText, toCsv } from '../lib/download';
import { useSession } from '../shells/session';

const TYPES = [['', 'All events'], ['view', 'Views'], ['upload', 'Uploads'], ['export', 'Exports'], ['download', 'Downloads'], ['assistant', 'Assistant'], ['finding', 'Findings'], ['board', 'Boards'], ['report', 'Reports'], ['quality', 'Data quality'], ['member', 'Members'], ['legal', 'Legal']];
export default function CaseActivity() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const f = { type: sp.get('type') || '', officer: sp.get('officer') || '', from: sp.get('from') || '', to: sp.get('to') || '' };
  const q = useApi([caseId, 'activity', f], () => activity.list(caseId, { type: f.type || undefined, officer: f.officer || undefined, from: f.from ? fromInputDateTime(f.from)! : undefined, to: f.to ? fromInputDateTime(f.to)! : undefined }));
  const s = useSession();
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const canExport = s?.roles.some((r) => r === 'IO' || r === 'SV' || r === 'AU');
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Case activity" sub="Who uploaded, viewed, queried, edited, verified and exported what, and when. Nothing here can be edited or deleted, including by administrators." actions={canExport && <>
          <Button icon={<Download size={16} />} disabled={!d.list.length} onClick={() => { const first = d.list[d.list.length - 1].hash, last = d.list[0].hash; const vh = activity.exportLog(caseId, d.list.length, first, last, 'CSV'); downloadText(`${caseId}-activity.csv`, toCsv(['Seq', 'Time IST', 'Officer', 'Event', 'Description', 'Hash'], d.list.map((e) => [e.seq, fmtDateTime(e.at, true), e.who, e.event, e.text, e.hash]), [`${caseId} activity export`, `First hash ${first}`, `Last hash ${last}`, `Verification hash of range ${vh}`])); }}>Export CSV</Button>
          <Button kind="primary" icon={<Download size={16} />} disabled={!d.list.length} onClick={() => { activity.exportLog(caseId, d.list.length, d.list[d.list.length - 1].hash, d.list[0].hash, 'PDF'); window.print(); }}>Export PDF</Button>
        </>} />
        <div className="row" style={{ marginBottom: 12 }} data-filters>
          <select className="input" style={{ maxWidth: 220 }} aria-label="Event type" value={f.type} onChange={(e) => set('type', e.target.value)}>{TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select className="input" style={{ maxWidth: 260 }} aria-label="Officer" value={f.officer} onChange={(e) => set('officer', e.target.value)}><option value="">All officers</option>{d.officers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
          <label className="small">From <input type="date" className="input" style={{ width: 170 }} value={f.from} onChange={(e) => set('from', e.target.value)} /></label>
          <label className="small">To <input type="date" className="input" style={{ width: 170 }} value={f.to} onChange={(e) => set('to', e.target.value)} /></label>
        </div>
        <Chips items={Object.entries(f).filter(([, v]) => v).map(([k, v]) => ({ key: k, label: `${k === 'type' ? 'Type' : k === 'officer' ? 'Officer' : k === 'from' ? 'From' : 'To'}: ${k === 'officer' ? d.officers.find((o) => o.id === v)?.name : v}` }))} onRemove={(k) => set(k, '')} onClear={() => setSp({})} />
        <Table rows={d.list} rowKey={(e) => String(e.seq)} defaultSort={{ key: 'at', dir: 'desc' }} cols={[
          { key: 'at', label: 'Time (IST)', get: (e) => e.at, render: (e) => <span className="mono">{fmtDateTime(e.at, true)}</span> },
          { key: 'who', label: 'Officer', get: (e) => e.who },
          { key: 'text', label: 'Event', get: (e) => e.text, render: (e) => <>{e.text}{e.object && /^(F-\d|BD-|RP-|T-\d)/.test(e.object) && <> · <Link to={linkFor(caseId, e.object)}>open</Link></>}<div className="small muted mono">{e.event}</div></> },
          { key: 'hash', label: 'Chain', get: (e) => e.hash, render: (e) => <span className="mono small" title={e.hash}>{e.ok ? 'Intact ' : 'Break '}{fmtHash(e.hash)}</span> },
        ]} />
      </>
    )}</Load>
  );
}
function linkFor(caseId: string, o: string) {
  if (/^F-\d{4}/.test(o)) return `/cases/${caseId}/evidence/${o}`;
  if (/^F-\d{2}$/.test(o)) return `/cases/${caseId}/findings/${o}`;
  if (o.startsWith('BD-')) return `/cases/${caseId}/boards/${o}`;
  if (o.startsWith('RP-')) return `/cases/${caseId}/reports/${o}`;
  if (o.startsWith('T-')) return `/cases/${caseId}/assistant/${o.split('/')[0]}`;
  return `/cases/${caseId}`;
}
