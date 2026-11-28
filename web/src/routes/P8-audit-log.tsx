// P8 Audit log: unit-wide, append-only. Auditors see event metadata, not record contents.
import { useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { admin } from '../lib/api';
import { Button, Chips, Load, PageHead, Table, useApi } from '../components/ui';
import { fmtDateTime, fmtHash, fromInputDateTime } from '../lib/format';
import { downloadText, toCsv } from '../lib/download';
import { t, useLang } from '../i18n';

export default function AuditLog() {
  useLang();
  const [sp, setSp] = useSearchParams();
  const f = { officer: sp.get('officer') || '', event: sp.get('event') || '', caseId: sp.get('case') || '', from: sp.get('from') || '', to: sp.get('to') || '' };
  const q = useApi(['audit', sp.toString()], () => admin.audit({ officer: f.officer || undefined, event: f.event || undefined, caseId: f.caseId || undefined, from: f.from ? fromInputDateTime(f.from)! : undefined, to: f.to ? fromInputDateTime(f.to)! : undefined }));
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title={t('pg.p8.1')} sub={t('pg.p8.2')} actions={<Button kind="primary" icon={<Download size={16} />} disabled={!d.list.length} onClick={() => { const first = d.list[d.list.length - 1].hash, last = d.list[0].hash; const sig = admin.exportAudit(d.list.length, first, last); downloadText('audit-export.csv', toCsv(['Seq', 'Time IST', 'Officer', 'Case', 'Route', 'Event', 'Object', 'Outcome', 'Prev hash', 'Hash'], d.list.map((e) => [e.seq, fmtDateTime(e.at, true), e.officer, e.caseId || '', e.route, e.event, e.object, e.outcome, e.prev, e.hash]), [`First entry hash ${first}`, `Last entry hash ${last}`, `Export signature ${sig}`])); }}>{t('pg.p8.9')}</Button>} />
        <div className="row" style={{ marginBottom: 12 }} data-filters>
          <select className="input" style={{ maxWidth: 240 }} aria-label={t('pg.p8.3')} value={f.officer} onChange={(e) => set('officer', e.target.value)}><option value="">{t('pg.p8.10')}</option>{d.officers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
          <select className="input" style={{ maxWidth: 280 }} aria-label={t('pg.p8.4')} value={f.event} onChange={(e) => set('event', e.target.value)}><option value="">{t('pg.p8.11')}</option>{d.events.map((x) => <option key={x}>{x}</option>)}</select>
          <input className="input mono" style={{ maxWidth: 170 }} aria-label={t('pg.p8.5')} placeholder={t('pg.p8.6')} value={f.caseId} onChange={(e) => set('case', e.target.value.toUpperCase())} />
          <input type="date" className="input" style={{ width: 170 }} aria-label={t('pg.p8.7')} value={f.from} onChange={(e) => set('from', e.target.value)} />
          <input type="date" className="input" style={{ width: 170 }} aria-label={t('pg.p8.8')} value={f.to} onChange={(e) => set('to', e.target.value)} />
        </div>
        <Chips items={Object.entries(f).filter(([, v]) => v).map(([k, v]) => ({ key: k === 'caseId' ? 'case' : k, label: `${k}: ${v}` }))} onRemove={(k) => set(k, '')} onClear={() => setSp({})} />
        <Table rows={d.list} rowKey={(e) => String(e.seq)} defaultSort={{ key: 'seq', dir: 'desc' }} cols={[
          { key: 'seq', label: t('adm8.1'), num: true, get: (e) => e.seq }, { key: 'at', label: t('adm8.2'), get: (e) => e.at, render: (e) => <span className="nowrap small">{fmtDateTime(e.at, true)}</span> },
          { key: 'who', label: t('adm8.3'), get: (e) => e.who }, { key: 'case', label: t('adm8.4'), get: (e) => e.caseId || '', mono: true },
          { key: 'event', label: t('adm8.5'), get: (e) => e.event, render: (e) => <><span className="mono small">{e.event}</span><div className="small">{e.text.slice(0, 120)}</div></> },
          { key: 'route', label: t('adm8.6'), get: (e) => e.route, mono: true }, { key: 'hash', label: t('adm8.7'), get: (e) => e.hash, render: (e) => <span className="mono small" title={e.hash}>{fmtHash(e.hash)}</span> },
        ]} />
      </>
    )}</Load>
  );
}
