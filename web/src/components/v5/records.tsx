// v5 Records: All files in the normalised columns, or one operator / one file exactly as the operator sent it
// (original header names, original order, values as received). Every row shows its file and line and opens the
// row detail with both views side by side. Export keeps the columns as shown.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { Button, Empty, ErrorState, PageHead, SidePanel, Skeleton, LinkButton } from '../ui';
import { v5, type RecordsPage, type V5File } from '../../lib/v5';
import { fmtTs, kindLabel } from './v5ui';
import { t, useLang, fmtNum, type Key } from '../../i18n';

const OPS = ['Airtel', 'Jio', 'Vodafone Idea', 'BSNL'];
const FILTERS = ['from', 'to', 'night', 'direction', 'service', 'number', 'tower', 'imei', 'text'] as const;
const PAGE = 100;
const TIME_COLS = new Set(['start', 'end']);

export function V5Records({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const [sp, setSp] = useSearchParams();
  const set = (p: Record<string, string | null>) => { const n = new URLSearchParams(sp); for (const [k, v] of Object.entries(p)) { if (v) n.set(k, v); else n.delete(k); } if (!('page' in p)) n.delete('page'); setSp(n, { replace: true }); };
  const imported = files.filter((f) => f.status === 'imported');
  const op = sp.get('operator') || '';
  const pick = sp.get('files') || '';
  const page = +(sp.get('page') || 0);
  const ops = OPS.filter((o) => imported.some((f) => f.operator === o));
  const scope = imported.filter((f) => (!op || f.operator === op) && (!pick || pick.split(',').includes(f.id)));
  const layouts = [...new Set(scope.map((f) => `${f.operator}|${f.layout}`))];
  const layout = sp.get('layout') || (layouts.length === 1 ? layouts[0] : '');
  const canOriginal = !!(op || pick);
  const view = canOriginal && sp.get('view') !== 'normalised' ? 'original' : 'normalised';
  const params = useMemo(() => {
    const p: Record<string, string | number> = { view, offset: page * PAGE, limit: PAGE, sort: sp.get('sort') || 'file' };
    if (op) p.operator = op;
    if (pick) p.files = pick;
    if (view === 'original' && layout) p.layout = layout;
    for (const k of FILTERS) { const v = sp.get(k); if (v) p[k] = k === 'night' ? '1' : v; }
    return p;
  }, [sp, view, op, pick, layout, page]);
  const q = useQuery({ queryKey: [caseId, 'v5records', params], queryFn: () => v5.records(caseId, params), placeholderData: (x) => x });
  const lineParam = sp.get('line');
  const [detail, setDetail] = useState<{ fid: string; line: number } | null>(pick && lineParam ? { fid: pick.split(',')[0], line: +lineParam } : null);
  const [seen, setSeen] = useState(lineParam);
  if (lineParam !== seen) { setSeen(lineParam); if (pick && lineParam) setDetail({ fid: pick.split(',')[0], line: +lineParam }); }
  const [busy, setBusy] = useState('');
  const doExport = async (format: 'csv' | 'xlsx') => {
    setBusy(format);
    try { await v5.export(caseId, { ...params, format, offset: undefined, limit: undefined }, `${caseId}-${view}.${format}`); } finally { setBusy(''); }
  };
  const d = q.data;
  return (
    <div className={detail ? 'with-panel' : ''}>
      <PageHead title={t('rec.title')} sub={view === 'original' ? t('rec.subOriginal') : t('rec.subAll')}
        actions={<><Button icon={<Download size={16} />} disabled={!!busy || !d?.total} onClick={() => doExport('csv')}>{t('rec.csv')}</Button>
          <Button kind="primary" className="main" icon={<Download size={16} />} disabled={!!busy || !d?.total} onClick={() => doExport('xlsx')}>{t('rec.xlsx')}</Button></>} />
      <div className="row" role="group" aria-label={t('rec.which')} style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="seg">
          <button className={!op && !pick ? 'on' : ''} aria-pressed={!op && !pick} onClick={() => set({ operator: null, files: null, layout: null, view: null })}>{t('rec.allFiles')}</button>
          {ops.map((o) => <button key={o} className={op === o ? 'on' : ''} aria-pressed={op === o} onClick={() => set({ operator: o, files: null, layout: null, view: null })}>{o === 'Vodafone Idea' ? t('op.vi') : o}</button>)}
        </div>
        <label className="row small">{t('rec.oneFile')}
          <select className="input" value={pick.includes(',') ? '' : pick} onChange={(e) => set({ files: e.target.value || null, operator: null, layout: null, view: null })}>
            <option value="">{t('rec.anyFile')}</option>
            {imported.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </label>
        {canOriginal && (
          <div className="seg" aria-label={t('rec.view')}>
            <button className={view === 'original' ? 'on' : ''} aria-pressed={view === 'original'} onClick={() => set({ view: null })}>{t('rec.asReceived')}</button>
            <button className={view === 'normalised' ? 'on' : ''} aria-pressed={view === 'normalised'} onClick={() => set({ view: 'normalised' })}>{t('rec.normalised')}</button>
          </div>
        )}
      </div>
      {view === 'original' && layouts.length > 1 && (
        <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }} role="group" aria-label={t('rec.layoutChoose')}>
          <span className="small">{t('rec.layoutChoose')}:</span>
          {layouts.map((k) => { const f = scope.find((x) => `${x.operator}|${x.layout}` === k)!; return <button key={k} className={`chip ${layout === k ? 'on' : ''}`} aria-pressed={layout === k} onClick={() => set({ layout: k })}>{t('rec.layoutName', { label: f.label || k, n: (f.header || []).length })}</button>; })}
        </div>
      )}
      <Filters sp={sp} set={set} />
      {q.isLoading ? <Skeleton /> : q.error ? <ErrorState error={q.error} retry={() => q.refetch()} /> : !d ? null
        : d.needs_layout ? <Empty text={t('rec.pickLayout')} />
        : !d.total ? <Empty text={FILTERS.some((k) => sp.get(k)) ? t('rec.noneFiltered') : t('rec.noneYet')} action={!imported.length ? <LinkButton to={`/cases/${caseId}/evidence/upload`}>{t('ev.add')}</LinkButton> : undefined} />
        : <Grid d={d} onRow={(fid, line) => setDetail({ fid, line })} />}
      {d && d.total > 0 && (
        <div className="pager row-between">
          <span className="small">{t('rec.showing', { from: d.offset + 1, to: Math.min(d.total, d.offset + PAGE), total: d.total })}{d.ms != null ? ` · ${t('rec.ms', { ms: d.ms })}` : ''}</span>
          <span className="row"><Button small disabled={page === 0} onClick={() => set({ page: String(page - 1) })}>{t('rec.prev')}</Button>
            <Button small disabled={(page + 1) * PAGE >= d.total} onClick={() => set({ page: String(page + 1) })}>{t('rec.next')}</Button></span>
        </div>
      )}
      {detail && <RowPanel caseId={caseId} fid={detail.fid} line={detail.line} onClose={() => { setDetail(null); set({ line: null }); }} />}
    </div>
  );
}

function Filters({ sp, set }: { sp: URLSearchParams; set: (p: Record<string, string | null>) => void }) {
  useLang();
  const [open, setOpen] = useState(FILTERS.some((k) => sp.get(k)));
  const inp = (k: string, ph: string, type = 'text') => (
    <label className="small">{t(`flt.${k}` as Key)}<input className="input" type={type} placeholder={ph} defaultValue={sp.get(k) || ''} onBlur={(e) => set({ [k]: e.target.value.trim() || null })} onKeyDown={(e) => { if (e.key === 'Enter') set({ [k]: (e.target as HTMLInputElement).value.trim() || null }); }} /></label>
  );
  return (
    <div className="filterbar" style={{ marginTop: 8 }}>
      <Button small kind="text" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? t('flt.hide') : t('flt.show')}</Button>
      {open && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          {inp('from', 'DD-MM-YYYY')}{inp('to', 'DD-MM-YYYY')}
          <label className="check small"><input type="checkbox" checked={!!sp.get('night')} onChange={(e) => set({ night: e.target.checked ? '1' : null })} /> {t('flt.night')}</label>
          <label className="small">{t('flt.direction')}<select className="input" value={sp.get('direction') || ''} onChange={(e) => set({ direction: e.target.value || null })}>
            <option value="">{t('flt.any')}</option><option value="IN">{t('dir.IN')}</option><option value="OUT">{t('dir.OUT')}</option><option value="FWD">{t('dir.FWD')}</option></select></label>
          <label className="small">{t('flt.service')}<select className="input" value={sp.get('service') || ''} onChange={(e) => set({ service: e.target.value || null })}>
            <option value="">{t('flt.any')}</option>{['VOICE', 'SMS', 'VIDEO', 'DATA'].map((x) => <option key={x} value={x}>{t(`svc.${x}` as Key)}</option>)}</select></label>
          {inp('number', '98xxxxxxxx')}{inp('tower', '404-…')}{inp('imei', '35…')}{inp('text', '')}
          <Button small onClick={() => set(Object.fromEntries(FILTERS.map((k) => [k, null])))}>{t('flt.clear')}</Button>
        </div>
      )}
    </div>
  );
}

const cell = (k: string, v: unknown) => (v == null || v === '' ? '' : TIME_COLS.has(k) ? fmtTs(v) : k === 'direction' ? t(`dir.${v}` as Key) : k === 'service' ? t(`svc.${v}` as Key) : String(v));

function Grid({ d, onRow }: { d: RecordsPage; onRow: (fid: string, line: number) => void }) {
  useLang();
  const orig = d.view === 'original';
  return (
    <div className="tablewrap" style={{ marginTop: 8 }}>
      <table className={orig ? 'mono small' : ''}>
        <thead><tr><th>{t('rec.file')}</th><th className="num">{t('rec.line')}</th>{d.columns.map((c, i) => <th key={i} title={orig ? c : t(`col.${c}` as Key)}>{orig ? c : t(`col.${c}` as Key)}</th>)}</tr></thead>
        <tbody>{d.rows.map((r) => (
          <tr key={`${r.file_id}:${r.line}`} tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => onRow(r.file_id, r.line)} onKeyDown={(e) => { if (e.key === 'Enter') onRow(r.file_id, r.line); }}>
            <td className="trunc" title={r.file} style={{ maxWidth: 180 }}>{r.file}</td>
            <td className="num">{r.line}</td>
            {orig ? d.columns.map((_, i) => <td key={i} className="nowrap">{r.cells?.[i] ?? ''}</td>)
              : d.columns.map((c) => <td key={c} className={c === 'target' || c === 'other' || c === 'imei' ? 'mono nowrap' : 'nowrap'}>{cell(c, r.values?.[c])}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function RowPanel({ caseId, fid, line, onClose }: { caseId: string; fid: string; line: number; onClose: () => void }) {
  useLang();
  const q = useQuery({ queryKey: [caseId, 'v5row', fid, line], queryFn: () => v5.row(caseId, fid, line) });
  const d = q.data;
  const norm = d ? Object.entries(d.normalised).filter(([k, v]) => v != null && v !== '' && k !== 'damaged') : [];
  return (
    <SidePanel title={t('rec.detail')} onClose={onClose}>
      {q.isLoading ? <Skeleton /> : !d ? <ErrorState error={q.error} /> : (
        <>
          <p className="small">{d.file.name}, {t('rec.line')} {d.line} · {d.file.label}</p>
          <div className="row" style={{ alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
            <section style={{ flex: 1, minWidth: 220 }}><h3>{t('rec.asReceived')}</h3>
              <table className="small"><tbody>{d.original.map((c, i) => <tr key={i}><th className="mono">{c.column}</th><td className="mono">{c.value}</td></tr>)}</tbody></table></section>
            <section style={{ flex: 1, minWidth: 220 }}><h3>{t('rec.normalised')}</h3>
              <table className="small"><tbody>{norm.map(([k, v]) => <tr key={k}><th>{t(`col.${k}` as Key)}</th><td className="mono">{cell(k, v)}</td></tr>)}</tbody></table></section>
          </div>
        </>
      )}
    </SidePanel>
  );
}

export const recordsCount = (files: V5File[]) => fmtNum(files.reduce((a, f) => a + (f.quality?.rows || 0), 0));
export { kindLabel };
