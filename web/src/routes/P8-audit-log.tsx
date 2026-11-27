// P8 Audit log: unit-wide, append-only. Auditors see event metadata, not record contents.
import { useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { admin } from '../lib/api';
import { Button, Chips, Load, PageHead, Table, useApi } from '../components/ui';
import { fmtDateTime, fmtHash, fromInputDateTime } from '../lib/format';
import { downloadText, toCsv } from '../lib/download';

export default function AuditLog() {
  const [sp, setSp] = useSearchParams();
  const f = { officer: sp.get('officer') || '', event: sp.get('event') || '', caseId: sp.get('case') || '', from: sp.get('from') || '', to: sp.get('to') || '' };
  const q = useApi(['audit', sp.toString()], () => admin.audit({ officer: f.officer || undefined, event: f.event || undefined, caseId: f.caseId || undefined, from: f.from ? fromInputDateTime(f.from)! : undefined, to: f.to ? fromInputDateTime(f.to)! : undefined }));
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Audit log" sub="Every action across all cases and system events, hash-chained. Nothing here can be edited or deleted." actions={<Button kind="primary" icon={<Download size={16} />} disabled={!d.list.length} onClick={() => { const first = d.list[d.list.length - 1].hash, last = d.list[0].hash; const sig = admin.exportAudit(d.list.length, first, last); downloadText('audit-export.csv', toCsv(['Seq', 'Time IST', 'Officer', 'Case', 'Route', 'Event', 'Object', 'Outcome', 'Prev hash', 'Hash'], d.list.map((e) => [e.seq, fmtDateTime(e.at, true), e.officer, e.caseId || '', e.route, e.event, e.object, e.outcome, e.prev, e.hash]), [`First entry hash ${first}`, `Last entry hash ${last}`, `Export signature ${sig}`])); }}>Export range</Button>} />
        <div className="row" style={{ marginBottom: 12 }} data-filters>
          <select className="input" style={{ maxWidth: 240 }} aria-label="Officer" value={f.officer} onChange={(e) => set('officer', e.target.value)}><option value="">All officers</option>{d.officers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
          <select className="input" style={{ maxWidth: 280 }} aria-label="Event" value={f.event} onChange={(e) => set('event', e.target.value)}><option value="">All events</option>{d.events.map((x) => <option key={x}>{x}</option>)}</select>
          <input className="input mono" style={{ maxWidth: 170 }} aria-label="Case" placeholder="Case number" value={f.caseId} onChange={(e) => set('case', e.target.value.toUpperCase())} />
          <input type="date" className="input" style={{ width: 170 }} aria-label="From" value={f.from} onChange={(e) => set('from', e.target.value)} />
          <input type="date" className="input" style={{ width: 170 }} aria-label="To" value={f.to} onChange={(e) => set('to', e.target.value)} />
        </div>
        <Chips items={Object.entries(f).filter(([, v]) => v).map(([k, v]) => ({ key: k === 'caseId' ? 'case' : k, label: `${k}: ${v}` }))} onRemove={(k) => set(k, '')} onClear={() => setSp({})} />
        <Table rows={d.list} rowKey={(e) => String(e.seq)} defaultSort={{ key: 'seq', dir: 'desc' }} cols={[
          { key: 'seq', label: 'Seq', num: true, get: (e) => e.seq }, { key: 'at', label: 'Time (IST)', get: (e) => e.at, render: (e) => <span className="mono small">{fmtDateTime(e.at, true)}</span> },
          { key: 'who', label: 'Officer', get: (e) => e.who }, { key: 'case', label: 'Case', get: (e) => e.caseId || '', mono: true },
          { key: 'event', label: 'Event', get: (e) => e.event, render: (e) => <><span className="mono small">{e.event}</span><div className="small">{e.text.slice(0, 120)}</div></> },
          { key: 'route', label: 'Route', get: (e) => e.route, mono: true }, { key: 'hash', label: 'Chain hash', get: (e) => e.hash, render: (e) => <span className="mono small" title={e.hash}>{fmtHash(e.hash)}</span> },
        ]} />
      </>
    )}</Load>
  );
}
