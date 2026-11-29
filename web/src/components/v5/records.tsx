// v5 Records: investigator-grade normalised rows, as-received view, expandable group-by tables, clickable summary bar, and column prefs.
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Columns3,
  Copy,
  Download,
  Forward,
} from 'lucide-react';
import { Button, Chips, Empty, ErrorState, Field, LinkButton, MoreMenu, PageHead, SidePanel, Skeleton } from '../ui';
import {
  v5,
  type ContactGroup,
  type DayGroup,
  type HandsetGroup,
  type RecordsColPref,
  type RecordsPage,
  type RecordsRow,
  type RecordsSummary,
  type SingleFileCard as SingleFileMeta,
  type Subject,
  type TowerGroup,
  type V5File,
} from '../../lib/v5';
import { fmtBytes, fmtDur, fmtTs, kindLabel, layoutLabel } from './v5ui';
import { SubjectLabel, resolveSubject, subjectOptionText } from '../SubjectLabel';
import { AnalyseFrame, MarginHeaderActions } from '../AnalyseFrame';
import { annotatableProps } from '../MarginAnnotator';
import { citesToCitations } from '../../lib/annotations';
import { Term } from '../../pratap/TermCard';
import { t, useLang, fmtNum, type Key } from '../../i18n';

const OPS = ['Airtel', 'Jio', 'Vodafone Idea', 'BSNL'];
const FILTERS = ['from', 'to', 'night', 'tod', 'alpha', 'has_imei', 'direction', 'service', 'types', 'subject', 'number', 'tower', 'imei', 'text', 'kind', 'operator', 'files'] as const;
const PAGE = 100;
const TIME_COLS = new Set(['start', 'end']);

type SchemaKind = 'cdr' | 'ipdr' | 'tower' | 'mixed';
type TabKind = 'rows' | 'days' | 'contacts' | 'towers' | 'handsets';

interface ColDef {
  id: string;
  labelKey: Key;
  sortKey?: string;
  align?: 'num';
  minWidth?: number;
}

const CDR_COLS: ColDef[] = [
  { id: 'date', labelKey: 'col.date', sortKey: 'date', minWidth: 104 },
  { id: 'time', labelKey: 'rec.col.time', sortKey: 'time', minWidth: 128 },
  { id: 'day', labelKey: 'rec.col.dayName', sortKey: 'day', minWidth: 64 },
  { id: 'target', labelKey: 'rec.col.subject', sortKey: 'target', minWidth: 170 },
  { id: 'direction', labelKey: 'rec.col.direction', sortKey: 'direction', minWidth: 112 },
  { id: 'other', labelKey: 'rec.col.other', sortKey: 'other', minWidth: 185 },
  { id: 'service', labelKey: 'rec.col.type', sortKey: 'service', minWidth: 88 },
  { id: 'duration', labelKey: 'rec.col.duration', sortKey: 'duration', align: 'num', minWidth: 110 },
  { id: 'cell_first', labelKey: 'rec.col.firstTower', sortKey: 'cell_first', minWidth: 180 },
  { id: 'cell_last', labelKey: 'rec.col.lastTower', sortKey: 'cell_last', minWidth: 170 },
  { id: 'imei', labelKey: 'rec.col.handset', sortKey: 'imei', minWidth: 175 },
  { id: 'imsi', labelKey: 'rec.col.sim', sortKey: 'imsi', minWidth: 175 },
  { id: 'roaming', labelKey: 'rec.col.roaming', sortKey: 'roaming', minWidth: 100 },
  { id: 'operator', labelKey: 'rec.col.operator', sortKey: 'operator', minWidth: 106 },
];

const IPDR_COLS: ColDef[] = [
  { id: 'date', labelKey: 'col.date', sortKey: 'date', minWidth: 104 },
  { id: 'time', labelKey: 'rec.col.time', sortKey: 'time', minWidth: 128 },
  { id: 'target', labelKey: 'rec.col.subject', sortKey: 'target', minWidth: 170 },
  { id: 'public_ep', labelKey: 'rec.col.pubIpPort', sortKey: 'public_ip', minWidth: 155 },
  { id: 'private_ep', labelKey: 'rec.col.privIpPort', sortKey: 'private_ip', minWidth: 155 },
  { id: 'dest_ep', labelKey: 'rec.col.destIpPort', sortKey: 'dest_ip', minWidth: 160 },
  { id: 'bytes_up', labelKey: 'rec.col.dataUp', sortKey: 'bytes_up', align: 'num', minWidth: 96 },
  { id: 'bytes_down', labelKey: 'rec.col.dataDown', sortKey: 'bytes_down', align: 'num', minWidth: 104 },
  { id: 'session_len', labelKey: 'rec.col.sessionLen', sortKey: 'session_len', align: 'num', minWidth: 112 },
  { id: 'cell_first', labelKey: 'rec.col.tower', sortKey: 'cell_first', minWidth: 180 },
  { id: 'imei', labelKey: 'col.imei', sortKey: 'imei', minWidth: 170 },
];

const TOWER_COLS: ColDef[] = [
  { id: 'date', labelKey: 'col.date', sortKey: 'date', minWidth: 104 },
  { id: 'time', labelKey: 'rec.col.time', sortKey: 'time', minWidth: 128 },
  { id: 'target', labelKey: 'rec.col.numberSeen', sortKey: 'target', minWidth: 170 },
  { id: 'other', labelKey: 'rec.col.other', sortKey: 'other', minWidth: 180 },
  { id: 'service', labelKey: 'rec.col.type', sortKey: 'service', minWidth: 88 },
  { id: 'duration', labelKey: 'rec.col.duration', sortKey: 'duration', align: 'num', minWidth: 110 },
  { id: 'cell_first', labelKey: 'rec.col.tower', sortKey: 'cell_first', minWidth: 180 },
  { id: 'imei', labelKey: 'col.imei', sortKey: 'imei', minWidth: 170 },
];

function schemaCols(kind: SchemaKind): ColDef[] {
  if (kind === 'ipdr') return IPDR_COLS;
  if (kind === 'tower') return TOWER_COLS;
  return CDR_COLS;
}

function fmtDay(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso;
}

function parseTsParts(v: unknown): { isoDate: string; date: string; time12: string; dow: number } | null {
  const m = String(v ?? '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const [, yy, mm, dd, hhS, mi, ssS = '00'] = m;
  const hh = Number(hhS);
  const h12 = hh % 12 || 12;
  const ampm = hh >= 12 ? 'PM' : 'AM';
  const utcDay = new Date(Date.UTC(Number(yy), Number(mm) - 1, Number(dd), hh, Number(mi), Number(ssS))).getUTCDay();
  const dow = utcDay === 0 ? 7 : utcDay;
  return {
    isoDate: `${yy}-${mm}-${dd}`,
    date: `${dd}-${mm}-${yy}`,
    time12: `${h12}:${mi}:${ssS} ${ampm}`,
    dow,
  };
}

function groupDigits(raw: unknown, mode: 'imei' | 'imsi'): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const d = s.replace(/\s+/g, '');
  if (mode === 'imsi' && /^\d{15}$/.test(d)) {
    return `${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 10)} ${d.slice(10)}`;
  }
  if (/^\d{14,16}$/.test(d)) {
    return d.replace(/(\d{4})(?=\d)/g, '$1 ');
  }
  return s;
}

function fmtEndpoint(ip: unknown, port: unknown): string {
  const s = String(ip ?? '').trim();
  if (!s) return '-';
  const p = port != null && String(port).trim() !== '' ? `:${String(port).trim()}` : '';
  return `${s}${p}`;
}

function fmtCellDur(dur: unknown, svc: unknown): string {
  const service = String(svc ?? '').toUpperCase();
  if (dur == null || dur === '') return '-';
  const n = Number(dur);
  if (service === 'SMS' && n === 0) return '-';
  if (!Number.isFinite(n)) return '-';
  return fmtDur(n);
}

const fmtTsCompact = (v: unknown) => fmtTs(v).replace(/(\d{2}:\d{2}):\d{2}$/, '$1');
const cell = (k: string, v: unknown) =>
  v == null || v === '' ? '' : TIME_COLS.has(k) ? fmtTs(v) : k === 'direction' ? t(`dir.${v}` as Key) : k === 'service' ? t(`svc.${v}` as Key) : String(v);

export function V5Records({ caseId, files, subjects = [] }: { caseId: string; files: V5File[]; subjects?: Subject[] }) {
  useLang();
  const [sp, setSp] = useSearchParams();
  const qc = useQueryClient();
  const [moreOpen, setMoreOpen] = useState(false);

  const set = (p: Record<string, string | null>) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(p)) { if (v) n.set(k, v); else n.delete(k); }
    if (!('page' in p)) n.delete('page');
    setSp(n, { replace: true });
  };
  const clearAll = () => set(Object.fromEntries([...FILTERS, 'layout', 'view'].map((k) => [k, null])));

  const imported = files.filter((f) => f.status === 'imported');
  const rawTab = sp.get('tab');
  const tab: TabKind = rawTab === 'contacts' || rawTab === 'towers' || rawTab === 'days' || rawTab === 'handsets' ? rawTab : 'rows';
  const op = sp.get('operator') || '';
  const pick = sp.get('files') || '';
  const kind = sp.get('kind') || '';
  const subj = sp.get('subject') || '';
  const sort = sp.get('sort') || 'file';
  const page = +(sp.get('page') || 0);
  const ops = OPS.filter((o) => imported.some((f) => f.operator === o));
  const hasTower = imported.some((f) => f.kind === 'tower');
  const hasIpdr = imported.some((f) => f.family === 'ipdr' || f.kind === 'ipdr');
  const scope = imported.filter((f) => (!op || f.operator === op) && (!pick || pick.split(',').includes(f.id)));
  const layouts = [...new Set(scope.map((f) => `${f.operator}|${f.layout}`))];
  const layout = sp.get('layout') || (layouts.length === 1 ? layouts[0] : '');
  const canOriginal = tab === 'rows' && !!(op || pick);
  const rowView = canOriginal && sp.get('view') === 'original' ? 'original' : 'normalised';
  const backendView = tab === 'rows' ? rowView : tab;

  const params = useMemo(() => {
    const p: Record<string, string | number> = { view: backendView, offset: page * PAGE, limit: PAGE, sort };
    if (op) p.operator = op;
    if (pick) p.files = pick;
    if (backendView === 'original' && layout) p.layout = layout;
    for (const k of ['from', 'to', 'night', 'tod', 'alpha', 'has_imei', 'direction', 'service', 'types', 'subject', 'number', 'tower', 'imei', 'text', 'kind'] as const) {
      const v = sp.get(k);
      if (v) p[k] = k === 'night' || k === 'alpha' || k === 'has_imei' ? '1' : v;
    }
    return p;
  }, [sp, backendView, op, pick, layout, page, sort]);

  const q = useQuery({ queryKey: [caseId, 'v5records', params], queryFn: () => v5.records(caseId, params), placeholderData: (x) => x });
  const d = q.data;
  const schemaKind: SchemaKind = (d?.scope_kind as SchemaKind) || (kind === 'ipdr' ? 'ipdr' : kind === 'tower' ? 'tower' : 'cdr');

  const colPrefQ = useQuery({
    queryKey: ['recordsColsPref', schemaKind],
    queryFn: () => v5.recordsColumns(schemaKind),
    staleTime: 60000,
  });
  const savePrefMut = useMutation({
    mutationFn: (pref: RecordsColPref) => v5.saveRecordsColumns(pref),
    onSuccess: (saved) => { qc.setQueryData(['recordsColsPref', saved.kind], saved); },
  });
  const colPref = colPrefQ.data || { kind: schemaKind, hidden: [], widths: {}, order: [] };

  const lineParam = sp.get('line');
  const [detail, setDetail] = useState<{ fid: string; line: number; mode: 'normalised' | 'original' } | null>(
    pick && lineParam ? { fid: pick.split(',')[0], line: +lineParam, mode: rowView === 'original' ? 'original' : 'normalised' } : null,
  );
  const [seen, setSeen] = useState(lineParam);
  if (lineParam !== seen) {
    setSeen(lineParam);
    if (pick && lineParam) setDetail({ fid: pick.split(',')[0], line: +lineParam, mode: rowView === 'original' ? 'original' : 'normalised' });
  }
  const [busy, setBusy] = useState('');
  const doExport = async (format: 'csv' | 'xlsx') => {
    setBusy(format);
    const expView = rowView === 'original' ? 'original' : 'normalised';
    try { await v5.export(caseId, { ...params, view: expView, format, offset: undefined, limit: undefined }, `${caseId}-${expView}.${format}`); } finally { setBusy(''); }
  };

  const viewReady = !!d && (tab === 'rows' ? d.view === rowView : d.view === tab);
  const activeTod = sp.get('tod') || (sp.get('night') ? 'night' : '');
  const hasFilters = FILTERS.some((k) => !!sp.get(k));

  const spNum = sp.get('number') || '';
  const spTower = sp.get('tower') || '';
  const [numIn, setNumIn] = useState(spNum);
  const [cellIn, setCellIn] = useState(spTower);
  useEffect(() => { setNumIn(spNum); }, [spNum]);
  useEffect(() => { setCellIn(spTower); }, [spTower]);

  const chipItems = useMemo(() => {
    const out: { key: string; label: string }[] = [];
    if (op) out.push({ key: 'operator', label: op === 'Vodafone Idea' ? t('op.vi') : op });
    if (kind) out.push({ key: 'kind', label: kindLabel(kind) });
    if (subj) out.push({ key: 'subject', label: resolveSubject(subj, subjects).shortText });
    if (activeTod) out.push({ key: sp.get('tod') ? 'tod' : 'night', label: activeTod === 'night' ? t('rec.preset.night') : t('rec.tod.day') });
    if (sp.get('alpha')) out.push({ key: 'alpha', label: t('rec.preset.alpha') });
    if (sp.get('has_imei')) out.push({ key: 'has_imei', label: t('rec.preset.imei') });
    if (sp.get('types')) out.push({ key: 'types', label: sp.get('types')! });
    if (sp.get('direction')) out.push({ key: 'direction', label: t(`dir.${sp.get('direction')}` as Key) });
    if (sp.get('service')) out.push({ key: 'service', label: t(`svc.${sp.get('service')}` as Key) });
    if (sp.get('from')) out.push({ key: 'from', label: `${t('flt.from')}: ${sp.get('from')}` });
    if (sp.get('to')) out.push({ key: 'to', label: `${t('flt.to')}: ${sp.get('to')}` });
    if (spNum) out.push({ key: 'number', label: `${t('flt.number')}: ${spNum}` });
    if (spTower) out.push({ key: 'tower', label: `${t('flt.tower')}: ${spTower}` });
    if (sp.get('imei')) out.push({ key: 'imei', label: `${t('flt.imei')}: ${sp.get('imei')}` });
    if (sp.get('text')) out.push({ key: 'text', label: `${t('flt.text')}: ${sp.get('text')}` });
    return out;
  }, [sp, op, kind, subj, activeTod, subjects, spNum, spTower]);

  const allCols = useMemo(() => schemaCols(schemaKind), [schemaKind]);
  const hiddenSet = useMemo(() => new Set(colPref.hidden || []), [colPref.hidden]);
  const visibleCols = useMemo(() => {
    const list = allCols.filter((c) => !hiddenSet.has(c.id));
    return list.length > 0 ? list : [allCols[0]];
  }, [allCols, hiddenSet]);

  const toggleCol = (colId: string) => {
    const nextHidden = hiddenSet.has(colId)
      ? (colPref.hidden || []).filter((x) => x !== colId)
      : [...(colPref.hidden || []), colId];
    if (allCols.every((c) => nextHidden.includes(c.id))) return;
    savePrefMut.mutate({ kind: schemaKind, hidden: nextHidden, widths: colPref.widths || {}, order: [] });
  };
  const resetCols = () => savePrefMut.mutate({ kind: schemaKind, hidden: [], widths: {}, order: [] });
  const saveWidth = (colId: string, px: number) => {
    const w = Math.max(64, Math.min(600, Math.round(px)));
    savePrefMut.mutate({ kind: schemaKind, hidden: colPref.hidden || [], widths: { ...(colPref.widths || {}), [colId]: w }, order: [] });
  };

  const toggleSort = (key: string) => {
    const next = sort === key ? `-${key}` : sort === `-${key}` ? 'file' : key;
    set({ sort: next === 'file' ? null : next });
  };

  return (
    <AnalyseFrame>
      <div className={detail || moreOpen ? 'with-panel' : ''}>
        <PageHead
          title={t('rec.title')}
          sub={rowView === 'original' ? t('rec.subOriginal') : t('rec.subAll')}
          actions={
            <MarginHeaderActions
              extra={
                <>
                  <Button kind="primary" className="main" icon={<Download size={16} />} disabled={!!busy || !d?.total} onClick={() => doExport('csv')}>{t('rec.csv')}</Button>
                  <MoreMenu label={t('rec.view')} items={[
                    { label: t('rec.exportXlsx'), onClick: () => doExport('xlsx') },
                    ...(canOriginal ? [
                      { label: t('rec.normalised'), onClick: () => set({ view: 'normalised' }) },
                      { label: t('rec.asReceived'), onClick: () => set({ view: 'original' }) },
                    ] : []),
                  ]} />
                </>
              }
            />
          }
        />

        {/* File selector + As-received switch */}
        <div className="row" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 10, justifyContent: 'space-between' }}>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <select className="input" aria-label={t('rec.oneFile')} style={{ width: 'auto', minWidth: 220, maxWidth: 360 }} value={pick.includes(',') ? '' : pick} onChange={(e) => set({ files: e.target.value || null, operator: null, layout: null })}>
              <option value="">{t('rec.anyFile')}</option>
              {imported.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
            {canOriginal && (
              <div className="tabs" style={{ marginBottom: 0 }}>
                <button type="button" className={rowView === 'normalised' ? 'on' : ''} aria-pressed={rowView === 'normalised'} onClick={() => set({ view: null })}>{t('rec.normalised')}</button>
                <button type="button" className={rowView === 'original' ? 'on' : ''} aria-pressed={rowView === 'original'} onClick={() => set({ view: 'original' })}>{t('rec.asReceived')}</button>
              </div>
            )}
          </div>
          <span className="small muted" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {tab !== 'rows' && d?.group_total != null ? `${t('rec.groupsCount', { n: fmtNum((d.groups || []).length), total: fmtNum(d.group_total) })} · ` : ''}
            {d?.ms != null ? t('rec.ms', { ms: d.ms }) : ''}
          </span>
        </div>

        {/* Presets bar */}
        <div className="presets" role="group" aria-label={t('rec.presets')}>
          <span className="lbl">{t('rec.presets')}</span>
          <button type="button" className={`chip ${activeTod === 'night' ? 'on' : ''}`} onClick={() => set({ tod: activeTod === 'night' ? null : 'night', night: null })}>{t('rec.preset.night')}</button>
          {hasTower && <button type="button" className={`chip ${kind === 'tower' ? 'on' : ''}`} onClick={() => set({ kind: kind === 'tower' ? null : 'tower' })}>{t('rec.preset.towers')}</button>}
          {hasIpdr && <button type="button" className={`chip ${kind === 'ipdr' ? 'on' : ''}`} onClick={() => set({ kind: kind === 'ipdr' ? null : 'ipdr' })}>{t('rec.preset.ipdr')}</button>}
          <button type="button" className={`chip ${sp.get('types') === 'MO,MT' ? 'on' : ''}`} onClick={() => set({ types: sp.get('types') === 'MO,MT' ? null : 'MO,MT' })}>{t('rec.preset.calls')}</button>
          <button type="button" className={`chip ${sp.get('types') === 'SMS-O,SMS-T' ? 'on' : ''}`} onClick={() => set({ types: sp.get('types') === 'SMS-O,SMS-T' ? null : 'SMS-O,SMS-T' })}>{t('rec.preset.sms')}</button>
          <button type="button" className={`chip ${sp.get('has_imei') === '1' ? 'on' : ''}`} onClick={() => set({ has_imei: sp.get('has_imei') === '1' ? null : '1' })}>{t('rec.preset.imei')}</button>
          <button type="button" className={`chip ${sp.get('alpha') === '1' ? 'on' : ''}`} onClick={() => set({ alpha: sp.get('alpha') === '1' ? null : '1' })}>{t('rec.preset.alpha')}</button>
          {ops.map((o) => (
            <button key={o} type="button" className={`chip ${op === o ? 'on' : ''}`} onClick={() => set({ operator: op === o ? null : o, files: null, layout: null })}>
              {o === 'Vodafone Idea' ? t('op.vi') : o}
            </button>
          ))}
        </div>

        {/* Inline FilterBar (unified further in Step 3) */}
        <div className="filterbar" data-filters tabIndex={-1} aria-label={t('flt.show')} style={{ gap: 8, marginBottom: 10 }}>
          {subjects.length > 0 && (
            <span className="seg" role="group" aria-label={t('rec.col.subjects')}>
              <button type="button" className={!subj ? 'on' : ''} onClick={() => set({ subject: null })}>{t('rec.allSubjects')}</button>
              {subjects.slice(0, 7).map((s) => (
                <button
                  key={s.value}
                  type="button"
                  className={subj === s.value ? 'on' : ''}
                  title={subjectOptionText(s, subjects)}
                  onClick={() => set({ subject: subj === s.value ? null : s.value })}
                >
                  <SubjectLabel value={s.value} subjects={subjects} variant="chip" copyable={false} />
                </button>
              ))}
            </span>
          )}
          <form onSubmit={(e) => { e.preventDefault(); set({ number: numIn.trim() || null }); }}>
            <input className="input mono" style={{ width: 156 }} aria-label={t('flt.number')} placeholder={t('flt.number')} value={numIn}
              onChange={(e) => setNumIn(e.target.value)} onBlur={() => { if ((spNum || '') !== numIn.trim()) set({ number: numIn.trim() || null }); }} />
          </form>
          <select className="input" aria-label={t('rec.anyType')} value={sp.get('types') || ''} onChange={(e) => set({ types: e.target.value || null })}>
            <option value="">{t('rec.anyType')}</option>
            <option value="MO,MT">{t('rec.type.calls')}</option>
            <option value="SMS-O,SMS-T">{t('rec.type.sms')}</option>
            <option value="MO">{t('rec.type.out')}</option>
            <option value="MT">{t('rec.type.in')}</option>
          </select>
          <input className="input" type="date" aria-label={t('flt.from')} value={sp.get('from') || ''} onChange={(e) => set({ from: e.target.value || null })} />
          <input className="input" type="date" aria-label={t('flt.to')} value={sp.get('to') || ''} onChange={(e) => set({ to: e.target.value || null })} />
          <select className="input" aria-label={t('rec.tod.any')} value={activeTod} onChange={(e) => set({ tod: e.target.value || null, night: null })}>
            <option value="">{t('rec.tod.any')}</option>
            <option value="night">{t('rec.tod.night')}</option>
            <option value="day">{t('rec.tod.day')}</option>
          </select>
          <form onSubmit={(e) => { e.preventDefault(); set({ tower: cellIn.trim() || null }); }}>
            <input className="input mono" style={{ width: 150 }} aria-label={t('flt.tower')} placeholder={t('flt.tower')} value={cellIn}
              onChange={(e) => setCellIn(e.target.value.toUpperCase())} onBlur={() => { if ((spTower || '') !== cellIn.trim()) set({ tower: cellIn.trim() || null }); }} />
          </form>
          <Button small kind="text" onClick={() => setMoreOpen(true)}>{t('rec.moreFilters')}</Button>
          {hasFilters && <Button small kind="text" onClick={() => { setNumIn(''); setCellIn(''); clearAll(); }}>{t('flt.clear')}</Button>}
        </div>

        {chipItems.length > 0 && <Chips items={chipItems} onRemove={(k) => { if (k === 'number') setNumIn(''); if (k === 'tower') setCellIn(''); set({ [k]: null }); }} />}

        {rowView === 'original' && layouts.length > 1 && (
          <div className="row" style={{ gap: 8, marginTop: 8, marginBottom: 8, flexWrap: 'wrap' }} role="group" aria-label={t('rec.layoutChoose')}>
            <span className="small">{t('rec.layoutChoose')}:</span>
            {layouts.map((k) => { const f = scope.find((x) => `${x.operator}|${x.layout}` === k)!; return <button key={k} type="button" className={`chip ${layout === k ? 'on' : ''}`} aria-pressed={layout === k} onClick={() => set({ layout: k })}>{layoutLabel(f)}</button>; })}
          </div>
        )}

        {/* Single-file Header Card when one file is selected */}
        {viewReady && d.single_file && <SingleFileCardView caseId={caseId} f={d.single_file} />}

        {/* Clickable Summary Bar */}
        {viewReady && d.summary && (
          <SummaryBar
            s={d.summary}
            sp={sp}
            tab={tab}
            sort={sort}
            activeTod={activeTod}
            subjects={subjects}
            set={set}
          />
        )}

        {/* Group-by Switch + Columns Menu */}
        <div className="rec-toolbar">
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="small muted">{t('rec.groupBy')}</span>
            <div className="seg" role="group" aria-label={t('rec.groupBy')}>
              {([
                ['rows', t('rec.group.none')],
                ['days', t('rec.group.date')],
                ['contacts', t('rec.group.other')],
                ['towers', t('rec.group.tower')],
                ['handsets', t('rec.group.handset')],
              ] as const).map(([k, lbl]) => (
                <button key={k} type="button" className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => set({ tab: k === 'rows' ? null : k })}>{lbl}</button>
              ))}
            </div>
          </div>

          {tab === 'rows' && rowView === 'normalised' && (
            <details className="combo">
              <summary className="btn small">
                <Columns3 size={14} style={{ marginRight: 5 }} />
                {t('rec.colsMenu')} ({t('rec.colsVisible', { n: visibleCols.length })})
              </summary>
              <div className="menu" style={{ right: 0, left: 'auto', minWidth: 230, maxHeight: 340, overflowY: 'auto' }}>
                {allCols.map((c) => {
                  const shown = !hiddenSet.has(c.id);
                  return (
                    <label key={c.id} className="check">
                      <input type="checkbox" checked={shown} onChange={() => toggleCol(c.id)} />
                      <span>{t(c.labelKey)}</span>
                    </label>
                  );
                })}
                <div style={{ borderTop: '1px solid var(--border)', marginTop: 6, paddingTop: 6 }}>
                  <button type="button" className="linkbtn small" onClick={resetCols}>{t('rec.colsReset')}</button>
                </div>
              </div>
            </details>
          )}
        </div>

        {!viewReady ? <Skeleton /> : q.error ? <ErrorState error={q.error} retry={() => q.refetch()} />
          : d.needs_layout ? <Empty text={t('rec.pickLayout')} />
            : !d.total ? <Empty text={hasFilters ? t('rec.noneFiltered') : t('rec.noneYet')} action={!imported.length ? <LinkButton to={`/cases/${caseId}/evidence/upload`}>{t('ev.add')}</LinkButton> : undefined} />
              : tab !== 'rows' && (d.groups || []).length === 0 ? <Empty text={t('rec.noGroups')} action={<Button small onClick={() => set({ tab: null })}>{t('rec.view.rows')}</Button>} />
                : (
                  <div style={{ opacity: q.isFetching ? 0.65 : 1, transition: 'opacity 140ms ease' }}>
                    {tab === 'contacts' ? (
                      <ContactsGrid caseId={caseId} baseParams={params} groups={(d.groups || []) as ContactGroup[]} maxEvents={d.max_events} subjects={subjects}
                        onPick={(num) => { setNumIn(num); set({ tab: null, number: num }); }}
                        onRow={(fid, line, mode = 'normalised') => setDetail({ fid, line, mode })} />
                    ) : tab === 'towers' ? (
                      <TowersGrid caseId={caseId} baseParams={params} groups={(d.groups || []) as TowerGroup[]} maxEvents={d.max_events} subjects={subjects}
                        onPick={(cellId) => { setCellIn(cellId); set({ tab: null, tower: cellId }); }}
                        onRow={(fid, line, mode = 'normalised') => setDetail({ fid, line, mode })} />
                    ) : tab === 'days' ? (
                      <DaysGrid caseId={caseId} baseParams={params} groups={(d.groups || []) as DayGroup[]} maxEvents={d.max_events} subjects={subjects}
                        onPick={(day) => set({ tab: null, from: day, to: day })}
                        onRow={(fid, line, mode = 'normalised') => setDetail({ fid, line, mode })} />
                    ) : tab === 'handsets' ? (
                      <HandsetsGrid caseId={caseId} baseParams={params} groups={(d.groups || []) as HandsetGroup[]} maxEvents={d.max_events} subjects={subjects}
                        onPick={(im) => set({ tab: null, imei: im })}
                        onRow={(fid, line, mode = 'normalised') => setDetail({ fid, line, mode })} />
                    ) : (
                      <Grid
                        d={d}
                        cols={visibleCols}
                        colWidths={colPref.widths || {}}
                        sort={sort}
                        onSort={toggleSort}
                        onResize={saveWidth}
                        subjects={subjects}
                        onRow={(fid, line, mode = 'normalised') => setDetail({ fid, line, mode })}
                      />
                    )}
                    {tab === 'rows' && (
                      <div className="pager row-between">
                        <span className="small">{t('rec.showing', { from: fmtNum(d.offset + 1), to: fmtNum(Math.min(d.total, d.offset + PAGE)), total: fmtNum(d.total) })}</span>
                        <span className="row"><Button small disabled={page === 0} onClick={() => set({ page: String(page - 1) })}>{t('rec.prev')}</Button>
                          <Button small disabled={(page + 1) * PAGE >= d.total} onClick={() => set({ page: String(page + 1) })}>{t('rec.next')}</Button></span>
                      </div>
                    )}
                  </div>
                )}

        {detail && <RowPanel caseId={caseId} fid={detail.fid} line={detail.line} initialMode={detail.mode} subjects={subjects} onClose={() => { setDetail(null); set({ line: null }); }} />}
        {moreOpen && <MoreFiltersPanel sp={sp} subjects={subjects} onApply={(p) => { set(p); setMoreOpen(false); }} onClear={() => { setNumIn(''); setCellIn(''); clearAll(); setMoreOpen(false); }} onClose={() => setMoreOpen(false)} />}
      </div>
    </AnalyseFrame>
  );
}

function SingleFileCardView({ caseId, f }: { caseId: string; f: SingleFileMeta }) {
  useLang();
  const [copied, setCopied] = useState(false);
  const q = f.quality;
  const dmg = q?.damaged || 0;
  const dups = q?.duplicates || 0;
  const opLbl = f.operator ? (f.operator === 'Vodafone Idea' ? t('op.vi') : f.operator) : t('op.other');
  const hash = f.sha256 || '';
  const copyHash = () => {
    if (!hash) return;
    void navigator.clipboard?.writeText(hash).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); });
  };
  return (
    <div className="panel rec-file-card" role="region" aria-label={f.name}>
      <div className="rec-file-meta">
        <strong className="mono" data-data>{f.name}</strong>
        <span className="rec-file-item"><span className="k">{t('rec.fileCard.operator')}</span><span className="rec-op-pill">{opLbl}</span></span>
        <span className="rec-file-item"><span className="k">{t('rec.fileCard.kind')}</span><span className="rec-op-pill">{kindLabel(f.family === 'ipdr' ? 'ipdr' : f.kind || 'cdr')}</span></span>
        {(f.from || f.to) && (
          <span className="rec-file-item"><span className="k">{t('rec.fileCard.period')}</span><span className="mono">{f.from ? fmtDay(f.from) : '-'} to {f.to ? fmtDay(f.to) : '-'}</span></span>
        )}
        <span className="rec-file-item"><span className="k">{t('rec.fileCard.rows')}</span><strong className="mono">{fmtNum(f.rows)}</strong></span>
        <span className="rec-file-item">
          <span className="k">{t('rec.fileCard.quality')}</span>
          <span className="small">
            {q?.coverage != null ? `${Math.round(q.coverage * 100)}%` : '100%'} · {dmg ? `${fmtNum(dmg)} ${t('rec.tag.damaged')}` : '0'} · {dups ? `${fmtNum(dups)} dup` : '0 dup'}
          </span>
        </span>
        {hash && (
          <span className="rec-file-item">
            <span className="k">{t('rec.fileCard.hash')}</span>
            <button type="button" className="btn small" onClick={copyHash} title={hash} style={{ padding: '2px 8px' }}>
              <Copy size={12} style={{ marginRight: 4 }} />
              <span className="mono">{hash.slice(0, 12)}...</span>
              {copied ? ` · ${t('sub.copied')}` : ''}
            </button>
          </span>
        )}
      </div>
      <Link className="linkbtn small" to={`/cases/${caseId}/evidence/${encodeURIComponent(f.id)}`}>{t('rec.fileCard.viewFile')}</Link>
    </div>
  );
}

function SummaryBar({
  s,
  sp,
  tab,
  sort,
  activeTod,
  subjects,
  set,
}: {
  s: RecordsSummary;
  sp: URLSearchParams;
  tab: TabKind;
  sort: string;
  activeTod: string;
  subjects: Subject[];
  set: (p: Record<string, string | null>) => void;
}) {
  useLang();
  const callsOn = sp.get('types') === 'MO,MT' || sp.get('service') === 'VOICE';
  const nightOn = activeTod === 'night';
  const periodLabel = s.first || s.last ? `${s.first ? fmtDay(s.first) : '-'} to ${s.last ? fmtDay(s.last) : '-'}` : '-';
  const cycleSubject = () => {
    const cur = sp.get('subject') || '';
    if (cur) { set({ subject: null }); return; }
    const known = subjects.map((x) => x.value).filter((v) => s.subject_values.includes(v));
    const pick = known[0] || s.subject_values[0];
    if (pick) set({ subject: pick });
  };
  return (
    <div className="rec-summary-bar" role="region" aria-label={t('rec.sum.records')}>
      <button type="button" className={`rec-stat-btn ${tab === 'rows' ? 'on' : ''}`} onClick={() => set({ tab: null })}>
        <span className="rec-stat-k">{t('rec.sum.records')}</span>
        <span className="rec-stat-v">{fmtNum(s.records)}</span>
      </button>
      <button type="button" className={`rec-stat-btn ${sp.get('subject') ? 'on' : ''}`} onClick={cycleSubject}>
        <span className="rec-stat-k">{t('rec.sum.subjects')}</span>
        <span className="rec-stat-v">{fmtNum(s.subjects)}</span>
      </button>
      <button type="button" className={`rec-stat-btn ${tab === 'contacts' ? 'on' : ''}`} onClick={() => set({ tab: tab === 'contacts' ? null : 'contacts' })}>
        <span className="rec-stat-k">{t('rec.sum.others')}</span>
        <span className="rec-stat-v">{fmtNum(s.distinct_others)}</span>
      </button>
      <button type="button" className={`rec-stat-btn ${sort === 'start' || sort === '-start' ? 'on' : ''}`} onClick={() => set({ sort: sort === 'start' ? '-start' : 'start' })}>
        <span className="rec-stat-k">{t('rec.sum.period')}</span>
        <span className="rec-stat-v" style={{ fontSize: 13.5 }}>{periodLabel}</span>
      </button>
      <button type="button" className={`rec-stat-btn ${callsOn ? 'on' : ''}`} onClick={() => set({ types: callsOn ? null : 'MO,MT', service: null })}>
        <span className="rec-stat-k">{t('rec.sum.talkTime')}</span>
        <span className="rec-stat-v">{s.talk_seconds ? fmtDur(s.talk_seconds) : t('rec.sum.noTalk')}</span>
      </button>
      <button type="button" className={`rec-stat-btn ${nightOn ? 'on' : ''}`} onClick={() => set({ tod: nightOn ? null : 'night', night: null })}>
        <span className="rec-stat-k">{t('rec.sum.nightShare')}</span>
        <span className="rec-stat-v">{s.night_share}% <span className="rec-stat-sub">({fmtNum(s.night_count)})</span></span>
      </button>
    </div>
  );
}

function MoreFiltersPanel({ sp, subjects, onApply, onClear, onClose }: { sp: URLSearchParams; subjects: Subject[]; onApply: (p: Record<string, string | null>) => void; onClear: () => void; onClose: () => void }) {
  useLang();
  const [subject, setSubject] = useState(sp.get('subject') || '');
  const [tod, setTod] = useState(sp.get('tod') || (sp.get('night') ? 'night' : ''));
  const [from, setFrom] = useState(sp.get('from') || '');
  const [to, setTo] = useState(sp.get('to') || '');
  const [number, setNumber] = useState(sp.get('number') || '');
  const [direction, setDirection] = useState(sp.get('direction') || '');
  const [service, setService] = useState(sp.get('service') || '');
  const [tower, setTower] = useState(sp.get('tower') || '');
  const [imei, setImei] = useState(sp.get('imei') || '');
  const [text, setText] = useState(sp.get('text') || '');
  return (
    <SidePanel title={t('rec.moreFilters')} onClose={onClose} footer={
      <>
        <Button kind="primary" onClick={() => onApply({ subject: subject || null, tod: tod || null, night: null, from: from || null, to: to || null, number: number.trim() || null, direction: direction || null, service: service || null, tower: tower.trim() || null, imei: imei.trim() || null, text: text.trim() || null })}>{t('rec.applyFilters')}</Button>
        <Button onClick={onClear}>{t('flt.clear')}</Button>
      </>
    }>
      {subjects.length > 0 && (
        <Field label={t('scope.subject')} id="mf-subj">
          <select id="mf-subj" className="input" value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">{t('rec.anySubject')}</option>
            {subjects.map((s) => <option key={s.value} value={s.value}>{subjectOptionText(s, subjects)}</option>)}
          </select>
        </Field>
      )}
      <Field label={t('rec.tod.any')} id="mf-tod">
        <select id="mf-tod" className="input" value={tod} onChange={(e) => setTod(e.target.value)}>
          <option value="">{t('rec.tod.any')}</option>
          <option value="night">{t('rec.tod.night')}</option>
          <option value="day">{t('rec.tod.day')}</option>
        </select>
      </Field>
      <div className="formgrid">
        <Field label={t('flt.from')} id="mf-from"><input id="mf-from" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={t('flt.to')} id="mf-to"><input id="mf-to" type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      <Field label={t('flt.number')} id="mf-num"><input id="mf-num" className="input mono" value={number} onChange={(e) => setNumber(e.target.value)} /></Field>
      <div className="formgrid">
        <Field label={t('flt.direction')} id="mf-dir">
          <select id="mf-dir" className="input" value={direction} onChange={(e) => setDirection(e.target.value)}>
            <option value="">{t('flt.any')}</option>
            <option value="IN">{t('dir.IN')}</option>
            <option value="OUT">{t('dir.OUT')}</option>
            <option value="FWD">{t('dir.FWD')}</option>
          </select>
        </Field>
        <Field label={t('flt.service')} id="mf-svc">
          <select id="mf-svc" className="input" value={service} onChange={(e) => setService(e.target.value)}>
            <option value="">{t('flt.any')}</option>
            {['VOICE', 'SMS', 'VIDEO', 'DATA'].map((x) => <option key={x} value={x}>{t(`svc.${x}` as Key)}</option>)}
          </select>
        </Field>
      </div>
      <Field label={t('flt.tower')} id="mf-tw"><input id="mf-tw" className="input mono" value={tower} onChange={(e) => setTower(e.target.value.toUpperCase())} /></Field>
      <Field label={t('flt.imei')} id="mf-im"><input id="mf-im" className="input mono" value={imei} onChange={(e) => setImei(e.target.value)} /></Field>
      <Field label={t('flt.text')} id="mf-tx"><input id="mf-tx" className="input" value={text} onChange={(e) => setText(e.target.value)} /></Field>
    </SidePanel>
  );
}

function contactEntityRef(raw: string): string {
  const s = String(raw || '').trim();
  if (s.includes(':') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(s)) return `ip:${s}`;
  const d = s.replace(/\D/g, '');
  if (/^\d{14,16}$/.test(d)) return `imei:${d}`;
  return d.length >= 6 ? `num:${d}` : `text:${s}`;
}

function ExpandedGroupRows({
  caseId,
  baseParams,
  extraFilter,
  subjects,
  colSpan,
  onPickAll,
  onRow,
}: {
  caseId: string;
  baseParams: Record<string, string | number>;
  extraFilter: Record<string, string>;
  subjects: Subject[];
  colSpan: number;
  onPickAll: () => void;
  onRow: (fid: string, line: number, mode?: 'normalised' | 'original') => void;
}) {
  useLang();
  const q = useQuery({
    queryKey: [caseId, 'v5records-expand', baseParams, extraFilter],
    queryFn: () => v5.records(caseId, { ...baseParams, ...extraFilter, view: 'normalised', offset: 0, limit: 25 }),
  });
  const rows = q.data?.rows || [];
  return (
    <tr className="rec-grp-expand">
      <td colSpan={colSpan}>
        <div className="rec-grp-inner">
          {q.isLoading ? <div style={{ padding: 12 }}><Skeleton /></div> : rows.length === 0 ? <p className="small muted" style={{ padding: 10 }}>{t('rec.noneFiltered')}</p> : (
            <>
              <table>
                <thead>
                  <tr>
                    <th>{t('col.date')}</th>
                    <th>{t('rec.col.time')}</th>
                    <th>{t('rec.col.subject')}</th>
                    <th>{t('rec.col.direction')}</th>
                    <th>{t('rec.col.other')}</th>
                    <th>{t('rec.col.type')}</th>
                    <th className="num">{t('rec.col.duration')}</th>
                    <th>{t('rec.col.firstTower')}</th>
                    <th>{t('rec.col.fileLine')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const ts = parseTsParts(r.values?.start);
                    const dir = String(r.values?.direction || '');
                    const svc = String(r.values?.service || '');
                    return (
                      <tr key={`${r.file_id}:${r.line}`} className="clickable" onClick={() => onRow(r.file_id, r.line, 'normalised')}>
                        <td className="mono">{ts?.date || '-'}</td>
                        <td className="mono">{ts ? t('rec.timeIst', { t: ts.time12 }) : '-'}</td>
                        <td>{r.values?.target ? <SubjectLabel value={String(r.values.target)} subjects={subjects} variant="chip" /> : '-'}</td>
                        <td>{dir ? <DirectionCell dir={dir} /> : '-'}</td>
                        <td>{r.values?.other ? <SubjectLabel value={String(r.values.other)} subjects={subjects} variant="chip" /> : '-'}</td>
                        <td>{svc ? <span className={`rec-svc-pill ${svc}`}>{t(`svc.short.${svc}` as Key)}</span> : '-'}</td>
                        <td className="num mono">{fmtCellDur(r.values?.duration, svc)}</td>
                        <td>{r.values?.cell_first ? (r.first_tower_known ? r.first_tower_name || String(r.values.cell_first) : t('rec.posUnknown')) : '-'}</td>
                        <td>
                          <button type="button" className="rec-file-btn" onClick={(e) => { e.stopPropagation(); onRow(r.file_id, r.line, 'original'); }}>
                            <span className="fname" data-data>{r.file}</span>
                            <span className="mono">:{r.line}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div style={{ padding: '6px 10px', borderTop: '1px solid var(--surface-3)', display: 'flex', justifyContent: 'flex-end' }}>
                <Button small kind="text" onClick={onPickAll}>{t('rec.group.showAllN', { n: fmtNum(q.data?.total ?? rows.length) })}</Button>
              </div>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

function SubjectList({ list, unique, subjects }: { list: string[]; unique?: number; subjects: Subject[] }) {
  useLang();
  const rest = (unique || 0) - list.length;
  return (
    <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
      {list.map((n) => <SubjectLabel key={n} value={n} subjects={subjects} variant="chip" />)}
      {rest > 0 && <span className="small muted">{t('rec.moreOthers', { n: fmtNum(rest) })}</span>}
    </span>
  );
}

function ContactsGrid({
  caseId, baseParams, groups, maxEvents, subjects, onPick, onRow,
}: {
  caseId: string; baseParams: Record<string, string | number>; groups: ContactGroup[]; maxEvents?: number;
  subjects: Subject[]; onPick: (num: string) => void; onRow: (fid: string, line: number, mode?: 'normalised' | 'original') => void;
}) {
  useLang();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const top = Math.max(1, maxEvents || Math.max(...groups.map((g) => g.events), 1));
  return (
    <div className="tablewrap rec-table">
      <table>
        <thead>
          <tr>
            <th style={{ width: 32 }} />
            <th>{t('rec.col.subject')}</th>
            <th>{t('rec.col.number')}</th>
            <th className="num">{t('rec.col.events')}</th>
            <th className="num">{t('rec.col.calls')}</th>
            <th className="num">{t('rec.col.sms')}</th>
            <th className="num">{t('rec.col.talk')}</th>
            <th className="num">{t('rec.col.night')}</th>
            <th className="num">{t('rec.col.days')}</th>
            <th>{t('ct.first')}</th>
            <th>{t('ct.last')}</th>
            <th />
          </tr>
        </thead>
        <tbody>{groups.map((g, i) => {
          const key = `${g.subject}:${g.number}:${i}`;
          const expanded = openKey === key;
          const otherIsSub = resolveSubject(g.number, subjects).isSubject;
          const pct = Math.max(4, Math.round((76 * g.events) / top));
          return (
            <Fragment key={key}>
              <tr
                className="clickable"
                onClick={() => setOpenKey(expanded ? null : key)}
                data-anik-ref={contactEntityRef(g.number)}
                data-anik-label={`${g.subject} · ${g.number} (${fmtNum(g.events)})`}
                {...annotatableProps({
                  kind: 'row',
                  selectorKey: `rec-contact:${g.subject}:${g.number}`,
                  label: `${resolveSubject(g.subject, subjects).shortText} -> ${resolveSubject(g.number, subjects).shortText} (${fmtNum(g.events)})`,
                  citations: citesToCitations([{ file_id: g.file_id, line: g.line }]),
                })}
              >
                <td>
                  <button type="button" className="iconbtn" aria-expanded={expanded} aria-label={expanded ? t('rec.group.collapse') : t('rec.group.expand')}
                    onClick={(e) => { e.stopPropagation(); setOpenKey(expanded ? null : key); }}>
                    {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  </button>
                </td>
                <td className="nowrap"><SubjectLabel value={g.subject} subjects={subjects} variant="full" /></td>
                <td className="nowrap">
                  <SubjectLabel value={g.number} subjects={subjects} variant="full" />
                  {g.shared && !otherIsSub && <span className="rec-tag rec-tag-common" style={{ marginLeft: 8 }}>{t('rec.tag.common')}</span>}
                </td>
                <td className="num nowrap">
                  <span>{fmtNum(g.events)}</span>
                  <span className={`bar ${g.shared ? 'acc' : ''}`} style={{ width: pct }} aria-hidden="true" />
                </td>
                <td className="num muted">{fmtNum(g.calls)}</td>
                <td className="num muted">{fmtNum(g.sms)}</td>
                <td className="num nowrap">{fmtDur(g.seconds)}</td>
                <td className="num">{fmtNum(g.night)}</td>
                <td className="num">{fmtNum(g.days)}</td>
                <td className="small nowrap muted" title={fmtTs(g.first)}>{fmtTsCompact(g.first)}</td>
                <td className="small nowrap muted" title={fmtTs(g.last)}>{fmtTsCompact(g.last)}</td>
                <td><Button small kind="text" onClick={(e) => { e.stopPropagation(); onPick(g.number); }}>{t('rec.group.filterRows')}</Button></td>
              </tr>
              {expanded && (
                <ExpandedGroupRows
                  key={`${key}:exp`}
                  caseId={caseId}
                  baseParams={baseParams}
                  extraFilter={{ subject: g.subject, number: g.number }}
                  subjects={subjects}
                  colSpan={12}
                  onPickAll={() => onPick(g.number)}
                  onRow={onRow}
                />
              )}
            </Fragment>
          );
        })}</tbody>
      </table>
    </div>
  );
}

function TowersGrid({
  caseId, baseParams, groups, maxEvents, subjects, onPick, onRow,
}: {
  caseId: string; baseParams: Record<string, string | number>; groups: TowerGroup[]; maxEvents?: number;
  subjects: Subject[]; onPick: (cell: string) => void; onRow: (fid: string, line: number, mode?: 'normalised' | 'original') => void;
}) {
  useLang();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const top = Math.max(1, maxEvents || Math.max(...groups.map((g) => g.events), 1));
  return (
    <div className="tablewrap rec-table">
      <table>
        <thead>
          <tr>
            <th style={{ width: 32 }} />
            <th>{t('rec.col.tower')}</th>
            <th>{t('rec.col.area')}</th>
            <th className="num">{t('rec.col.events')}</th>
            <th className="num">{t('rec.col.talk')}</th>
            <th className="num">{t('rec.col.night')}</th>
            <th>{t('rec.col.subjects')}</th>
            <th>{t('ct.first')}</th>
            <th>{t('ct.last')}</th>
            <th />
          </tr>
        </thead>
        <tbody>{groups.map((g) => {
          const expanded = openKey === g.cell;
          const pct = Math.max(4, Math.round((76 * g.events) / top));
          return (
            <Fragment key={g.cell}>
              <tr
                className="clickable"
                onClick={() => setOpenKey(expanded ? null : g.cell)}
                data-anik-ref={`tower:${g.cell}`}
                data-anik-label={g.area ? `${g.area} (${g.cell})` : g.cell}
                {...annotatableProps({
                  kind: 'row',
                  selectorKey: `rec-tower:${g.cell}`,
                  label: g.area ? `${g.area} · ${g.cell}` : g.cell,
                })}
              >
                <td>
                  <button type="button" className="iconbtn" aria-expanded={expanded} aria-label={expanded ? t('rec.group.collapse') : t('rec.group.expand')}
                    onClick={(e) => { e.stopPropagation(); setOpenKey(expanded ? null : g.cell); }}>
                    {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  </button>
                </td>
                <td className="mono nowrap" data-data>{g.cell}</td>
                <td>{g.area || <span className="muted">{t('rec.posUnknown')}</span>}</td>
                <td className="num nowrap">
                  <span>{fmtNum(g.events)}</span>
                  <span className="bar" style={{ width: pct }} aria-hidden="true" />
                </td>
                <td className="num nowrap">{g.seconds ? fmtDur(g.seconds) : '-'}</td>
                <td className="num">{g.night != null ? fmtNum(g.night) : '-'}</td>
                <td><SubjectList list={g.subjects} unique={g.unique_numbers} subjects={subjects} /></td>
                <td className="small nowrap muted" title={fmtTs(g.first)}>{fmtTsCompact(g.first)}</td>
                <td className="small nowrap muted" title={fmtTs(g.last)}>{fmtTsCompact(g.last)}</td>
                <td><Button small kind="text" onClick={(e) => { e.stopPropagation(); onPick(g.cell); }}>{t('rec.group.filterRows')}</Button></td>
              </tr>
              {expanded && (
                <ExpandedGroupRows
                  key={`${g.cell}:exp`}
                  caseId={caseId}
                  baseParams={baseParams}
                  extraFilter={{ tower: g.cell }}
                  subjects={subjects}
                  colSpan={10}
                  onPickAll={() => onPick(g.cell)}
                  onRow={onRow}
                />
              )}
            </Fragment>
          );
        })}</tbody>
      </table>
    </div>
  );
}

function DaysGrid({
  caseId, baseParams, groups, maxEvents, subjects, onPick, onRow,
}: {
  caseId: string; baseParams: Record<string, string | number>; groups: DayGroup[]; maxEvents?: number;
  subjects: Subject[]; onPick: (day: string) => void; onRow: (fid: string, line: number, mode?: 'normalised' | 'original') => void;
}) {
  useLang();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const top = Math.max(1, maxEvents || Math.max(...groups.map((g) => g.events), 1));
  return (
    <div className="tablewrap rec-table">
      <table>
        <thead>
          <tr>
            <th style={{ width: 32 }} />
            <th>{t('rec.col.day')}</th>
            <th className="num">{t('rec.col.events')}</th>
            <th className="num">{t('rec.col.calls')}</th>
            <th className="num">{t('rec.col.sms')}</th>
            <th className="num">{t('rec.col.talk')}</th>
            <th className="num">{t('rec.col.night')}</th>
            <th>{t('rec.col.subjects')}</th>
            <th />
          </tr>
        </thead>
        <tbody>{groups.map((g) => {
          const expanded = openKey === g.day;
          const pct = Math.max(4, Math.round((76 * g.events) / top));
          return (
            <Fragment key={g.day}>
              <tr
                className="clickable"
                onClick={() => setOpenKey(expanded ? null : g.day)}
                data-anik-ref={`day:${fmtDay(g.day)}`}
                data-anik-label={`${fmtDay(g.day)} (${fmtNum(g.events)})`}
                {...annotatableProps({
                  kind: 'range',
                  selectorKey: `rec-day:${g.day}`,
                  label: `${fmtDay(g.day)} · ${fmtNum(g.events)}`,
                })}
              >
                <td>
                  <button type="button" className="iconbtn" aria-expanded={expanded} aria-label={expanded ? t('rec.group.collapse') : t('rec.group.expand')}
                    onClick={(e) => { e.stopPropagation(); setOpenKey(expanded ? null : g.day); }}>
                    {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  </button>
                </td>
                <td className="mono nowrap">{fmtDay(g.day)}</td>
                <td className="num nowrap">
                  <span>{fmtNum(g.events)}</span>
                  <span className="bar" style={{ width: pct }} aria-hidden="true" />
                </td>
                <td className="num muted">{fmtNum(g.calls)}</td>
                <td className="num muted">{fmtNum(g.sms)}</td>
                <td className="num nowrap">{g.seconds ? fmtDur(g.seconds) : '-'}</td>
                <td className="num">{fmtNum(g.night)}</td>
                <td><SubjectList list={g.subjects} unique={g.unique_numbers} subjects={subjects} /></td>
                <td><Button small kind="text" onClick={(e) => { e.stopPropagation(); onPick(g.day); }}>{t('rec.group.filterRows')}</Button></td>
              </tr>
              {expanded && (
                <ExpandedGroupRows
                  key={`${g.day}:exp`}
                  caseId={caseId}
                  baseParams={baseParams}
                  extraFilter={{ from: g.day, to: g.day }}
                  subjects={subjects}
                  colSpan={9}
                  onPickAll={() => onPick(g.day)}
                  onRow={onRow}
                />
              )}
            </Fragment>
          );
        })}</tbody>
      </table>
    </div>
  );
}

function HandsetsGrid({
  caseId, baseParams, groups, maxEvents, subjects, onPick, onRow,
}: {
  caseId: string; baseParams: Record<string, string | number>; groups: HandsetGroup[]; maxEvents?: number;
  subjects: Subject[]; onPick: (imei: string) => void; onRow: (fid: string, line: number, mode?: 'normalised' | 'original') => void;
}) {
  useLang();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const top = Math.max(1, maxEvents || Math.max(...groups.map((g) => g.events), 1));
  return (
    <div className="tablewrap rec-table">
      <table>
        <thead>
          <tr>
            <th style={{ width: 32 }} />
            <th>{t('rec.col.handset')}</th>
            <th className="num">{t('rec.col.events')}</th>
            <th className="num">{t('rec.col.calls')}</th>
            <th className="num">{t('rec.col.sms')}</th>
            <th className="num">{t('rec.col.talk')}</th>
            <th className="num">{t('rec.col.night')}</th>
            <th>{t('rec.col.subjects')}</th>
            <th>{t('ct.first')}</th>
            <th>{t('ct.last')}</th>
            <th />
          </tr>
        </thead>
        <tbody>{groups.map((g) => {
          const expanded = openKey === g.imei;
          const pct = Math.max(4, Math.round((76 * g.events) / top));
          return (
            <Fragment key={g.imei}>
              <tr
                className="clickable"
                onClick={() => setOpenKey(expanded ? null : g.imei)}
                data-anik-ref={`imei:${g.imei}`}
                data-anik-label={groupDigits(g.imei, 'imei')}
                {...annotatableProps({ kind: 'row', selectorKey: `rec-imei:${g.imei}`, label: groupDigits(g.imei, 'imei') })}
              >
                <td>
                  <button type="button" className="iconbtn" aria-expanded={expanded} aria-label={expanded ? t('rec.group.collapse') : t('rec.group.expand')}
                    onClick={(e) => { e.stopPropagation(); setOpenKey(expanded ? null : g.imei); }}>
                    {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  </button>
                </td>
                <td className="mono nowrap" data-data>{groupDigits(g.imei, 'imei')}</td>
                <td className="num nowrap">
                  <span>{fmtNum(g.events)}</span>
                  <span className="bar" style={{ width: pct }} aria-hidden="true" />
                </td>
                <td className="num muted">{fmtNum(g.calls)}</td>
                <td className="num muted">{fmtNum(g.sms)}</td>
                <td className="num nowrap">{fmtDur(g.seconds)}</td>
                <td className="num">{fmtNum(g.night)}</td>
                <td><SubjectList list={g.subjects} unique={g.unique_numbers} subjects={subjects} /></td>
                <td className="small nowrap muted" title={fmtTs(g.first)}>{fmtTsCompact(g.first)}</td>
                <td className="small nowrap muted" title={fmtTs(g.last)}>{fmtTsCompact(g.last)}</td>
                <td><Button small kind="text" onClick={(e) => { e.stopPropagation(); onPick(g.imei); }}>{t('rec.group.filterRows')}</Button></td>
              </tr>
              {expanded && (
                <ExpandedGroupRows
                  key={`${g.imei}:exp`}
                  caseId={caseId}
                  baseParams={baseParams}
                  extraFilter={{ imei: g.imei }}
                  subjects={subjects}
                  colSpan={11}
                  onPickAll={() => onPick(g.imei)}
                  onRow={onRow}
                />
              )}
            </Fragment>
          );
        })}</tbody>
      </table>
    </div>
  );
}

function DirectionCell({ dir }: { dir: string }) {
  useLang();
  const d = dir.toUpperCase();
  const Icon = d === 'OUT' ? ArrowUpRight : d === 'IN' ? ArrowDownLeft : Forward;
  const cls = d === 'OUT' ? 'out' : d === 'IN' ? 'in' : '';
  return (
    <span className={`rec-dir ${cls}`}>
      <Icon size={14} aria-hidden="true" />
      <span>{t(`dir.${d}` as Key)}</span>
    </span>
  );
}

function TowerCell({ name, known, cellId, coloc }: { name?: string; known?: boolean; cellId?: string; coloc?: boolean }) {
  useLang();
  const c = String(cellId || '').trim();
  if (!c) return <span className="muted">-</span>;
  return (
    <div className="rec-cell-stack">
      <span className="nowrap">
        {known ? (name || c) : <span className="muted">{t('rec.posUnknown')}</span>}
        {coloc && (
          <span className="rec-inline-tags">
            <span className="rec-tag rec-tag-coloc">{t('rec.tag.coloc')}</span>
          </span>
        )}
      </span>
      <span className="rec-cell-sub mono" data-data>{c}</span>
    </div>
  );
}

function Grid({
  d,
  cols,
  colWidths,
  sort,
  onSort,
  onResize,
  subjects,
  onRow,
}: {
  d: RecordsPage;
  cols: ColDef[];
  colWidths: Record<string, number>;
  sort: string;
  onSort: (k: string) => void;
  onResize: (colId: string, px: number) => void;
  subjects: Subject[];
  onRow: (fid: string, line: number, mode?: 'normalised' | 'original') => void;
}) {
  useLang();
  const orig = d.view === 'original';
  const origCols = d.columns || [];
  const rows = d.rows || [];
  const [dragW, setDragW] = useState<Record<string, number>>({});
  const dragRef = useRef<{ colId: string; startX: number; baseW: number } | null>(null);

  const startResize = (e: React.MouseEvent, colId: string, defaultW: number) => {
    e.preventDefault();
    e.stopPropagation();
    const th = (e.currentTarget as HTMLElement).parentElement;
    const baseW = dragW[colId] ?? colWidths[colId] ?? th?.getBoundingClientRect().width ?? defaultW;
    dragRef.current = { colId, startX: e.clientX, baseW };
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const w = Math.max(64, Math.min(600, Math.round(dragRef.current.baseW + (ev.clientX - dragRef.current.startX))));
      setDragW((prev) => ({ ...prev, [colId]: w }));
    };
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (dragRef.current) {
        const w = Math.max(64, Math.min(600, Math.round(dragRef.current.baseW + (ev.clientX - dragRef.current.startX))));
        onResize(dragRef.current.colId, w);
      }
      dragRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  if (orig) {
    return (
      <div className="tablewrap rec-table rec-main-table" style={{ marginTop: 4 }}>
        <table className="mono small">
          <thead>
            <tr>
              {origCols.map((c, i) => <th key={i} title={c}>{c}</th>)}
              <th className="rec-sticky-right">{t('rec.col.fileLine')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.file_id}:${r.line}`} tabIndex={0} className="clickable" onClick={() => onRow(r.file_id, r.line, 'original')}
                onKeyDown={(e) => { if (e.key === 'Enter') onRow(r.file_id, r.line, 'original'); }}>
                {origCols.map((_, i) => <td key={i} className="nowrap">{r.cells?.[i] ?? ''}</td>)}
                <td className="rec-sticky-right">
                  <button type="button" className="rec-file-btn" title={r.file} onClick={(e) => { e.stopPropagation(); onRow(r.file_id, r.line, 'original'); }}>
                    <span className="fname" data-data>{r.file}</span>
                    <span className="mono">:{r.line}</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const renderCell = (c: ColDef, r: RecordsRow): ReactNode => {
    const v = r.values || {};
    const ts = parseTsParts(v.start);
    const flags = r.flags || [];
    const svc = String(v.service || '').toUpperCase();
    switch (c.id) {
      case 'date':
        return (
          <span className="mono nowrap">
            {ts?.date || '-'}
            {r.damaged && <span className="rec-inline-tags"><span className="rec-tag rec-tag-damaged">{t('rec.tag.damaged')}</span></span>}
          </span>
        );
      case 'time':
        return (
          <span className="mono nowrap">
            {ts ? t('rec.timeIst', { t: ts.time12 }) : '-'}
            {flags.includes('night') && (
              <span className="rec-inline-tags">
                <span className="rec-tag rec-tag-night">{t('rec.tag.night')}</span>
              </span>
            )}
          </span>
        );
      case 'day':
        return ts ? t(`dow.short.${ts.dow}` as Key) : '-';
      case 'target':
        return v.target ? <SubjectLabel value={String(v.target)} subjects={subjects} variant="full" /> : <span className="muted">-</span>;
      case 'direction':
        return v.direction ? <DirectionCell dir={String(v.direction)} /> : <span className="muted">-</span>;
      case 'other': {
        const other = String(v.other || '').trim();
        if (!other) return <span className="muted">-</span>;
        return (
          <span className="nowrap">
            <SubjectLabel value={other} subjects={subjects} variant="full" />
            {r.other_tag === 'common' && <span className="rec-inline-tags"><span className="rec-tag rec-tag-common">{t('rec.tag.common')}</span></span>}
            {r.other_tag === 'outside' && <span className="rec-inline-tags"><span className="rec-tag rec-tag-outside">{t('rec.tag.outside')}</span></span>}
          </span>
        );
      }
      case 'service':
        return (
          <span className="nowrap">
            {svc ? <span className={`rec-svc-pill ${svc}`}>{t(`svc.short.${svc}` as Key)}</span> : '-'}
            {flags.includes('burst') && <span className="rec-inline-tags"><span className="rec-tag rec-tag-burst">{t('rec.tag.burst')}</span></span>}
          </span>
        );
      case 'duration':
        return <span className="mono">{fmtCellDur(v.duration, v.service)}</span>;
      case 'cell_first':
        return <TowerCell name={r.first_tower_name} known={r.first_tower_known} cellId={String(v.cell_first || '')} coloc={flags.includes('coloc')} />;
      case 'cell_last': {
        const c1 = String(v.cell_first || '').trim();
        const c2 = String(v.cell_last || '').trim();
        if (!c2 || c2 === c1) return <span className="muted">-</span>;
        return <TowerCell name={r.last_tower_name} known={r.last_tower_known} cellId={c2} />;
      }
      case 'imei': {
        const im = String(v.imei || '').trim();
        if (!im) return <span className="muted">-</span>;
        return (
          <span className="mono nowrap" title={im} data-data>
            {groupDigits(im, 'imei')}
            {flags.includes('new_handset') && <span className="rec-inline-tags"><span className="rec-tag rec-tag-newHandset">{t('rec.tag.newHandset')}</span></span>}
          </span>
        );
      }
      case 'imsi': {
        const im = String(v.imsi || '').trim();
        if (!im) return <span className="muted">-</span>;
        return (
          <span className="mono nowrap" title={im} data-data>
            {groupDigits(im, 'imsi')}
            {flags.includes('new_sim') && <span className="rec-inline-tags"><span className="rec-tag rec-tag-newSim">{t('rec.tag.newSim')}</span></span>}
          </span>
        );
      }
      case 'roaming':
        return v.roaming ? <span>{String(v.roaming)}</span> : <span className="muted">-</span>;
      case 'operator': {
        const opName = r.operator === 'Vodafone Idea' ? t('op.vi') : r.operator || '';
        return opName ? <span className="rec-op-pill">{opName}</span> : <span className="muted">-</span>;
      }
      case 'public_ep':
        return <span className="mono">{fmtEndpoint(v.public_ip, v.public_port)}</span>;
      case 'private_ep':
        return <span className="mono">{fmtEndpoint(v.private_ip, v.private_port)}</span>;
      case 'dest_ep':
        return <span className="mono">{fmtEndpoint(v.dest_ip, v.dest_port)}</span>;
      case 'bytes_up':
        return <span className="mono">{v.bytes_up != null ? fmtBytes(Number(v.bytes_up)) : '-'}</span>;
      case 'bytes_down':
        return <span className="mono">{v.bytes_down != null ? fmtBytes(Number(v.bytes_down)) : '-'}</span>;
      case 'session_len':
        return <span className="mono">{r.session_seconds != null ? fmtDur(Number(r.session_seconds)) : fmtCellDur(v.duration, 'DATA')}</span>;
      default:
        return cell(c.id, v[c.id]) || <span className="muted">-</span>;
    }
  };

  return (
    <div className="tablewrap rec-table rec-main-table" style={{ marginTop: 4 }}>
      <table>
        <thead>
          <tr>
            {cols.map((c) => {
              const sk = c.sortKey || c.id;
              const isAsc = sort === sk;
              const isDesc = sort === `-${sk}`;
              const active = isAsc || isDesc;
              const w = dragW[c.id] ?? colWidths[c.id];
              const colStyle = w ? { width: w, minWidth: w, maxWidth: w } : c.minWidth ? { minWidth: c.minWidth } : undefined;
              const lbl = t(c.labelKey);
              return (
                <th
                  key={c.id}
                  className={`rec-th-wrap${c.align === 'num' ? ' num' : ''}`}
                  style={colStyle}
                  aria-sort={isAsc ? 'ascending' : isDesc ? 'descending' : 'none'}
                >
                  <button
                    type="button"
                    className={`rec-th-btn${active ? ' active' : ''}`}
                    title={isAsc ? t('rec.sortAsc') : isDesc ? t('rec.sortDesc') : t('rec.sortBy', { name: lbl })}
                    onClick={() => onSort(sk)}
                  >
                    <span>{lbl}</span>
                    {isAsc ? <ArrowUp size={13} aria-hidden="true" /> : isDesc ? <ArrowDown size={13} aria-hidden="true" /> : <ArrowUpDown size={12} style={{ opacity: 0.4 }} aria-hidden="true" />}
                  </button>
                  <span
                    className="rec-col-resizer"
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={t('rec.resizeCol', { name: lbl })}
                    onMouseDown={(e) => startResize(e, c.id, c.minWidth || 120)}
                  />
                </th>
              );
            })}
            <th className="rec-sticky-right">
              <button
                type="button"
                className={`rec-th-btn${sort === 'file' || sort === '-file' ? ' active' : ''}`}
                onClick={() => onSort('file')}
              >
                <span>{t('rec.col.fileLine')}</span>
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={`${r.file_id}:${r.line}`}
              tabIndex={0}
              className="clickable"
              onClick={() => onRow(r.file_id, r.line, 'normalised')}
              onKeyDown={(e) => { if (e.key === 'Enter') onRow(r.file_id, r.line, 'normalised'); }}
              {...annotatableProps({
                kind: 'row',
                selectorKey: `rec-row:${r.file_id}:${r.line}`,
                label: `${r.file}:${r.line}${r.values?.other ? ` · ${resolveSubject(String(r.values.other), subjects).shortText}` : ''}`,
                citations: citesToCitations([{ file_id: r.file_id, line: r.line }]),
              })}
            >
              {cols.map((c) => {
                const w = dragW[c.id] ?? colWidths[c.id];
                const tdStyle = w ? { maxWidth: w, overflow: 'hidden', textOverflow: 'ellipsis' } : undefined;
                return (
                  <td key={c.id} className={c.align === 'num' ? 'num nowrap' : 'nowrap'} style={tdStyle}>
                    {renderCell(c, r)}
                  </td>
                );
              })}
              <td className="rec-sticky-right">
                <button
                  type="button"
                  className="rec-file-btn"
                  title={`${t('rec.openOriginalRow')} (${r.file}:${r.line})`}
                  onClick={(e) => { e.stopPropagation(); onRow(r.file_id, r.line, 'original'); }}
                >
                  <span className="fname" data-data>{r.file}</span>
                  <span className="mono">:{r.line}</span>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RowPanel({
  caseId,
  fid,
  line,
  initialMode = 'normalised',
  subjects,
  onClose,
}: {
  caseId: string;
  fid: string;
  line: number;
  initialMode?: 'normalised' | 'original';
  subjects: Subject[];
  onClose: () => void;
}) {
  useLang();
  const [focus, setFocus] = useState<'normalised' | 'original'>(initialMode);
  useEffect(() => { setFocus(initialMode); }, [initialMode, fid, line]);
  const q = useQuery({ queryKey: [caseId, 'v5row', fid, line], queryFn: () => v5.row(caseId, fid, line) });
  const d = q.data;
  const norm = d ? Object.entries(d.normalised).filter(([k, v]) => v != null && v !== '' && k !== 'damaged') : [];
  const origByTermHint = useMemo(() => {
    const out: Record<string, string> = {};
    if (!d) return out;
    for (const c of d.original) {
      const h = c.column.toLowerCase();
      if (h.includes('a party') || h.includes('target')) out.target ||= c.column;
      if (h.includes('b party') || h.includes('called')) out.other ||= c.column;
      if (h.includes('imei')) out.imei ||= c.column;
      if (h.includes('imsi')) out.imsi ||= c.column;
      if (h.includes('first cell') || h.includes('first cgi')) out.cell_first ||= c.column;
      if (h.includes('last cell') || h.includes('last cgi')) out.cell_last ||= c.column;
      if (h.includes('duration')) out.duration ||= c.column;
    }
    return out;
  }, [d]);

  const formatPlainNormVal = (k: string, v: unknown): ReactNode => {
    if ((k === 'target' || k === 'other') && v) return <SubjectLabel value={String(v)} subjects={subjects} variant="full" />;
    if (k === 'start' || k === 'end') {
      const ts = parseTsParts(v);
      return ts ? `${ts.date} · ${t('rec.timeIst', { t: ts.time12 })} (${t(`dow.short.${ts.dow}` as Key)})` : cell(k, v);
    }
    if (k === 'duration') return fmtCellDur(v, d?.normalised.service);
    if (k === 'bytes_up' || k === 'bytes_down') return fmtBytes(Number(v));
    if (k === 'imei') return groupDigits(v, 'imei');
    if (k === 'imsi') return groupDigits(v, 'imsi');
    if (k === 'cell_first') {
      const nm = d?.towers?.first_known ? d.towers.first_name : t('rec.posUnknown');
      return `${String(v)} · ${nm}`;
    }
    if (k === 'cell_last') {
      const nm = d?.towers?.last_known ? d.towers.last_name : t('rec.posUnknown');
      return `${String(v)} · ${nm}`;
    }
    return cell(k, v);
  };

  const normSection = d && (
    <section style={{ flex: 1, minWidth: 260 }}>
      <h3>{t('rec.normalised')}</h3>
      <table className="small">
        <tbody>
          {norm.map(([k, v]) => (
            <tr key={k}>
              <th>
                <Term column={k} original={origByTermHint[k]}>
                  {t(`col.${k}` as Key)}
                </Term>
              </th>
              <td className="mono">{formatPlainNormVal(k, v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );

  const origSection = d && (
    <section style={{ flex: 1, minWidth: 260 }}>
      <h3>{t('rec.asReceived')}</h3>
      <table className="small">
        <tbody>
          {d.original.map((c, i) => (
            <tr key={i}>
              <th className="mono">
                <Term original={c.column}>{c.column}</Term>
              </th>
              <td className="mono">{c.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );

  return (
    <SidePanel title={t('rec.detail')} onClose={onClose}>
      {q.isLoading ? <Skeleton /> : !d ? <ErrorState error={q.error} /> : (
        <>
          <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            <p className="small" style={{ margin: 0 }}><span data-data>{d.file.name}</span>, {t('rec.line')} {d.line}</p>
            <div className="seg">
              <button type="button" className={focus === 'normalised' ? 'on' : ''} onClick={() => setFocus('normalised')}>{t('rec.normalised')}</button>
              <button type="button" className={focus === 'original' ? 'on' : ''} onClick={() => setFocus('original')}>{t('rec.asReceived')}</button>
            </div>
          </div>
          <div className="row" style={{ alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
            {focus === 'original' ? <>{origSection}{normSection}</> : <>{normSection}{origSection}</>}
          </div>
        </>
      )}
    </SidePanel>
  );
}

export const recordsCount = (files: V5File[]) => fmtNum(files.reduce((a, f) => a + (f.quality?.rows || 0), 0));
export { kindLabel };
