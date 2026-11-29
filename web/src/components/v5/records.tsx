// v5 Records: normalised rows, as-received layout, grouped views (By contact, By tower, By day), presets, and inline filters.
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { Button, Chips, Empty, ErrorState, Field, LinkButton, MoreMenu, PageHead, SidePanel, Skeleton } from '../ui';
import { v5, type ContactGroup, type DayGroup, type RecordsPage, type Subject, type TowerGroup, type V5File } from '../../lib/v5';
import { fmtDur, fmtTs, kindLabel, layoutLabel } from './v5ui';
import { Term } from '../../pratap/TermCard';
import { AnalyseFrame, MarginHeaderActions } from '../AnalyseFrame';
import { annotatableProps } from '../MarginAnnotator';
import { citesToCitations } from '../../lib/annotations';
import { t, useLang, fmtNum, type Key } from '../../i18n';

const OPS = ['Airtel', 'Jio', 'Vodafone Idea', 'BSNL'];
const FILTERS = ['from', 'to', 'night', 'tod', 'alpha', 'has_imei', 'direction', 'service', 'types', 'subject', 'number', 'tower', 'imei', 'text', 'kind', 'operator', 'files'] as const;
const PAGE = 100;
const TIME_COLS = new Set(['start', 'end']);

function subjectTag(s: Subject): string {
  const lbl = (s.label || '').trim();
  const m = lbl.match(/^(?:Suspect|Subject)\s+([A-Za-z0-9]+)/i);
  if (m) return /^\d+$/.test(m[1]) ? `S${m[1]}` : m[1].slice(0, 3).toUpperCase();
  if (/^complainant/i.test(lbl) || /^victim/i.test(lbl)) return 'V';
  if (s.kind === 'imei') return `IMEI ${s.value.slice(-4)}`;
  return s.value.length > 6 ? s.value.slice(-4) : s.value;
}

function fmtPhone(v: string): string {
  const d = v.replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(d) && d.length === v.trim().length) return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
  return v;
}

function fmtDay(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso;
}

const fmtTsCompact = (v: unknown) => fmtTs(v).replace(/(\d{2}:\d{2}):\d{2}$/, '$1');

function SubjectBadge({ code, title, dark = true }: { code: string; title?: string; dark?: boolean }) {
  return (
    <span
      title={title}
      style={{
        display: 'inline-grid',
        placeItems: 'center',
        minWidth: 26,
        height: 24,
        padding: '0 6px',
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 700,
        fontFamily: 'var(--mono)',
        background: dark ? 'var(--ink)' : 'var(--surface-2)',
        color: dark ? 'var(--ink-inv)' : 'var(--ink)',
        border: dark ? 'none' : '1px solid var(--border)',
      }}
    >
      {code}
    </span>
  );
}

export function V5Records({ caseId, files, subjects = [] }: { caseId: string; files: V5File[]; subjects?: Subject[] }) {
  useLang();
  const [sp, setSp] = useSearchParams();
  const [moreOpen, setMoreOpen] = useState(false);

  const set = (p: Record<string, string | null>) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(p)) { if (v) n.set(k, v); else n.delete(k); }
    if (!('page' in p)) n.delete('page');
    setSp(n, { replace: true });
  };
  const clearAll = () => set(Object.fromEntries([...FILTERS, 'layout', 'view'].map((k) => [k, null])));

  const imported = files.filter((f) => f.status === 'imported');
  const tab = (sp.get('tab') as 'rows' | 'contacts' | 'towers' | 'days') || 'rows';
  const op = sp.get('operator') || '';
  const pick = sp.get('files') || '';
  const kind = sp.get('kind') || '';
  const subj = sp.get('subject') || '';
  const page = +(sp.get('page') || 0);
  const ops = OPS.filter((o) => imported.some((f) => f.operator === o));
  const hasTower = imported.some((f) => f.kind === 'tower');
  const hasIpdr = imported.some((f) => f.family === 'ipdr' || f.kind === 'ipdr');
  const scope = imported.filter((f) => (!op || f.operator === op) && (!pick || pick.split(',').includes(f.id)));
  const layouts = [...new Set(scope.map((f) => `${f.operator}|${f.layout}`))];
  const layout = sp.get('layout') || (layouts.length === 1 ? layouts[0] : '');
  const canOriginal = tab === 'rows' && !!(op || pick);
  const rowView = canOriginal && sp.get('view') !== 'normalised' ? 'original' : 'normalised';
  const backendView = tab === 'rows' ? rowView : tab;

  const subInfo = useMemo(() => {
    const m = new Map<string, { tag: string; label: string }>();
    for (const s of subjects) m.set(s.value, { tag: subjectTag(s), label: s.label || s.value });
    return m;
  }, [subjects]);

  const params = useMemo(() => {
    const p: Record<string, string | number> = { view: backendView, offset: page * PAGE, limit: PAGE, sort: sp.get('sort') || 'file' };
    if (op) p.operator = op;
    if (pick) p.files = pick;
    if (backendView === 'original' && layout) p.layout = layout;
    for (const k of ['from', 'to', 'night', 'tod', 'alpha', 'has_imei', 'direction', 'service', 'types', 'subject', 'number', 'tower', 'imei', 'text', 'kind'] as const) {
      const v = sp.get(k);
      if (v) p[k] = k === 'night' || k === 'alpha' || k === 'has_imei' ? '1' : v;
    }
    return p;
  }, [sp, backendView, op, pick, layout, page]);

  const q = useQuery({ queryKey: [caseId, 'v5records', params], queryFn: () => v5.records(caseId, params), placeholderData: (x) => x });
  const lineParam = sp.get('line');
  const [detail, setDetail] = useState<{ fid: string; line: number } | null>(pick && lineParam ? { fid: pick.split(',')[0], line: +lineParam } : null);
  const [seen, setSeen] = useState(lineParam);
  if (lineParam !== seen) { setSeen(lineParam); if (pick && lineParam) setDetail({ fid: pick.split(',')[0], line: +lineParam }); }
  const [busy, setBusy] = useState('');
  const doExport = async (format: 'csv' | 'xlsx') => {
    setBusy(format);
    const expView = rowView === 'original' ? 'original' : 'normalised';
    try { await v5.export(caseId, { ...params, view: expView, format, offset: undefined, limit: undefined }, `${caseId}-${expView}.${format}`); } finally { setBusy(''); }
  };

  const d = q.data;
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
    if (subj) { const info = subInfo.get(subj); out.push({ key: 'subject', label: info ? `${info.tag} (${subj})` : subj }); }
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
  }, [sp, op, kind, subj, activeTod, subInfo, spNum, spTower]);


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
                  <MoreMenu items={[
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

        {/* Primary view switcher + file picker */}
        <div className="row" style={{ flexWrap: 'wrap', gap: 10, marginBottom: 10, justifyContent: 'space-between' }}>
          <div className="tabs" role="tablist" aria-label={t('rec.view')} style={{ marginBottom: 0 }}>
            {([
              ['rows', t('rec.view.rows')],
              ['contacts', t('rec.view.contacts')],
              ['towers', t('rec.view.towers')],
              ['days', t('rec.view.days')],
            ] as const).map(([k, lbl]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => set({ tab: k === 'rows' ? null : k })}>{lbl}</button>
            ))}
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <select className="input" aria-label={t('rec.oneFile')} style={{ width: 'auto', minWidth: 200, maxWidth: 320 }} value={pick.includes(',') ? '' : pick} onChange={(e) => set({ files: e.target.value || null, operator: null, layout: null })}>
              <option value="">{t('rec.anyFile')}</option>
              {imported.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
            {canOriginal && (
              <div className="tabs" style={{ marginBottom: 0 }}>
                <button type="button" className={rowView === 'normalised' ? 'on' : ''} aria-pressed={rowView === 'normalised'} onClick={() => set({ view: 'normalised' })}>{t('rec.normalised')}</button>
                <button type="button" className={rowView === 'original' ? 'on' : ''} aria-pressed={rowView === 'original'} onClick={() => set({ view: 'original' })}>{t('rec.asReceived')}</button>
              </div>
            )}
          </div>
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

        {/* Inline FilterBar */}
        <div className="filterbar" data-filters tabIndex={-1} aria-label={t('flt.show')} style={{ gap: 8, marginBottom: 10 }}>
          {subjects.length > 0 && (
            <span className="seg" role="group" aria-label={t('rec.col.subjects')}>
              <button type="button" className={!subj ? 'on' : ''} onClick={() => set({ subject: null })}>{t('rec.allSubjects')}</button>
              {subjects.slice(0, 7).map((s) => (
                <button key={s.value} type="button" className={subj === s.value ? 'on' : ''} title={s.label ? `${s.value} (${s.label})` : s.value} onClick={() => set({ subject: subj === s.value ? null : s.value })}>
                  <span>{subjectTag(s)}</span>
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

        {/* Hero summary bar */}
        {viewReady && (
          <div className="panel" style={{ padding: '14px 20px', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <div className="vital" style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
              <span className="v">{fmtNum(d.total)}</span>
              <span className="muted" style={{ fontSize: 15 }}>
                {t('rec.recordsWord')}{tab !== 'rows' ? ` · ${t(`rec.view.${tab}` as Key)}` : ''}
              </span>
            </div>
            <span className="small muted" style={{ marginLeft: 'auto', fontVariantNumeric: 'tabular-nums' }}>
              {tab !== 'rows' && d.group_total != null ? `${t('rec.groupsCount', { n: fmtNum((d.groups || []).length), total: fmtNum(d.group_total) })} · ` : ''}
              {d.ms != null ? t('rec.ms', { ms: d.ms }) : ''}
            </span>
          </div>
        )}

      {!viewReady ? <Skeleton /> : q.error ? <ErrorState error={q.error} retry={() => q.refetch()} />
        : d.needs_layout ? <Empty text={t('rec.pickLayout')} />
        : !d.total ? <Empty text={hasFilters ? t('rec.noneFiltered') : t('rec.noneYet')} action={!imported.length ? <LinkButton to={`/cases/${caseId}/evidence/upload`}>{t('ev.add')}</LinkButton> : undefined} />
        : tab !== 'rows' && (d.groups || []).length === 0 ? <Empty text={t('rec.noGroups')} action={<Button small onClick={() => set({ tab: null })}>{t('rec.view.rows')}</Button>} />
        : (
          <div style={{ opacity: q.isFetching ? 0.65 : 1, transition: 'opacity 140ms ease' }}>
            {tab === 'contacts' ? <ContactsGrid groups={(d.groups || []) as ContactGroup[]} maxEvents={d.max_events} subInfo={subInfo} onPick={(num) => { setNumIn(num); set({ tab: null, number: num }); }} />
              : tab === 'towers' ? <TowersGrid groups={(d.groups || []) as TowerGroup[]} maxEvents={d.max_events} subInfo={subInfo} onPick={(cellId) => { setCellIn(cellId); set({ tab: null, tower: cellId }); }} />
              : tab === 'days' ? <DaysGrid groups={(d.groups || []) as DayGroup[]} maxEvents={d.max_events} subInfo={subInfo} onPick={(day) => set({ tab: null, from: day, to: day })} />
              : <Grid d={d} onRow={(fid, line) => setDetail({ fid, line })} />}
            {tab === 'rows' && (
              <div className="pager row-between">
                <span className="small">{t('rec.showing', { from: fmtNum(d.offset + 1), to: fmtNum(Math.min(d.total, d.offset + PAGE)), total: fmtNum(d.total) })}</span>
                <span className="row"><Button small disabled={page === 0} onClick={() => set({ page: String(page - 1) })}>{t('rec.prev')}</Button>
                  <Button small disabled={(page + 1) * PAGE >= d.total} onClick={() => set({ page: String(page + 1) })}>{t('rec.next')}</Button></span>
              </div>
            )}
          </div>
        )}

        {detail && <RowPanel caseId={caseId} fid={detail.fid} line={detail.line} onClose={() => { setDetail(null); set({ line: null }); }} />}
        {moreOpen && <MoreFiltersPanel sp={sp} subjects={subjects} onApply={(p) => { set(p); setMoreOpen(false); }} onClear={() => { setNumIn(''); setCellIn(''); clearAll(); setMoreOpen(false); }} onClose={() => setMoreOpen(false)} />}
      </div>
    </AnalyseFrame>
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
            {subjects.map((s) => <option key={s.value} value={s.value}>{subjectTag(s)} · {s.value}{s.label ? ` (${s.label})` : ''}</option>)}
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

type SubInfoMap = Map<string, { tag: string; label: string }>;

function ContactsGrid({ groups, maxEvents, subInfo, onPick }: { groups: ContactGroup[]; maxEvents?: number; subInfo: SubInfoMap; onPick: (num: string) => void }) {
  useLang();
  const top = Math.max(1, maxEvents || Math.max(...groups.map((g) => g.events), 1));
  return (
    <div className="tablewrap rec-table">
      <table>
        <thead>
          <tr>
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
          </tr>
        </thead>
        <tbody>{groups.map((g, i) => {
          const sInfo = subInfo.get(g.subject);
          const otherInfo = subInfo.get(g.number);
          const pct = Math.max(4, Math.round((76 * g.events) / top));
          return (
            <tr
              key={`${g.subject}:${g.number}:${i}`}
              className="clickable"
              onClick={() => onPick(g.number)}
              {...annotatableProps({
                kind: 'row',
                selectorKey: `rec-contact:${g.subject}:${g.number}`,
                label: `${g.subject} -> ${g.number} (${fmtNum(g.events)})`,
                citations: citesToCitations([{ file_id: g.file_id, line: g.line }]),
              })}
            >
              <td className="nowrap">
                {sInfo ? <SubjectBadge code={sInfo.tag} title={`${g.subject} (${sInfo.label})`} /> : <span className="mono small">{g.subject}</span>}
              </td>
              <td className="nowrap">
                <span className="mono">{fmtPhone(g.number)}</span>
                {otherInfo && <span className="tag" style={{ marginLeft: 8 }}>{otherInfo.tag}</span>}
                {g.shared && !otherInfo && <span className="chip acc" style={{ marginLeft: 8, minHeight: 22, padding: '0 8px', fontSize: 11 }}>{t('rec.sharedBadge')}</span>}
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
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

function SubjectList({ subjects, unique, subInfo }: { subjects: string[]; unique?: number; subInfo: SubInfoMap }) {
  const known = subjects.filter((v) => subInfo.has(v));
  const shown = known.length ? known.slice(0, 6) : subjects.slice(0, 2);
  const extra = Math.max(0, (unique ?? subjects.length) - shown.length);
  return (
    <span className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
      {shown.map((v) => {
        const info = subInfo.get(v);
        return info
          ? <SubjectBadge key={v} code={info.tag} title={`${v} (${info.label})`} dark={false} />
          : <span key={v} className="tag mono">{v}</span>;
      })}
      {extra > 0 && <span className="small muted">{t('rec.moreOthers', { n: fmtNum(extra) })}</span>}
    </span>
  );
}

function TowersGrid({ groups, maxEvents, subInfo, onPick }: { groups: TowerGroup[]; maxEvents?: number; subInfo: SubInfoMap; onPick: (cell: string) => void }) {
  useLang();
  const top = Math.max(1, maxEvents || Math.max(...groups.map((g) => g.events), 1));
  return (
    <div className="tablewrap rec-table">
      <table>
        <thead>
          <tr>
            <th>{t('rec.col.area')}</th>
            <th>{t('rec.col.tower')}</th>
            <th className="num">{t('rec.col.events')}</th>
            <th>{t('rec.col.subjects')}</th>
            <th>{t('ct.first')}</th>
            <th>{t('ct.last')}</th>
          </tr>
        </thead>
        <tbody>{groups.map((g) => {
          const pct = Math.max(4, Math.round((76 * g.events) / top));
          return (
            <tr
              key={g.cell}
              className="clickable"
              onClick={() => onPick(g.cell)}
              {...annotatableProps({
                kind: 'tower',
                selectorKey: `rec-tower:${g.cell}`,
                label: `${g.area || g.cell} (${g.cell}) · ${fmtNum(g.events)}`,
              })}
            >
              <td>{g.area ? <span>{g.area}</span> : <span className="muted small">{t('loc.posUnknown')}</span>}</td>
              <td className="mono small nowrap muted">{g.cell}</td>
              <td className="num nowrap">
                <span>{fmtNum(g.events)}</span>
                <span className="bar" style={{ width: pct }} aria-hidden="true" />
              </td>
              <td><SubjectList subjects={g.subjects} unique={g.unique_numbers} subInfo={subInfo} /></td>
              <td className="small nowrap muted" title={fmtTs(g.first)}>{fmtTsCompact(g.first)}</td>
              <td className="small nowrap muted" title={fmtTs(g.last)}>{fmtTsCompact(g.last)}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

function DaysGrid({ groups, maxEvents, subInfo, onPick }: { groups: DayGroup[]; maxEvents?: number; subInfo: SubInfoMap; onPick: (day: string) => void }) {
  useLang();
  const top = Math.max(1, maxEvents || Math.max(...groups.map((g) => g.events), 1));
  return (
    <div className="tablewrap rec-table">
      <table>
        <thead>
          <tr>
            <th>{t('rec.col.day')}</th>
            <th className="num">{t('rec.col.events')}</th>
            <th className="num">{t('rec.col.calls')}</th>
            <th className="num">{t('rec.col.sms')}</th>
            <th className="num">{t('rec.col.night')}</th>
            <th>{t('rec.col.subjects')}</th>
          </tr>
        </thead>
        <tbody>{groups.map((g) => {
          const pct = Math.max(4, Math.round((76 * g.events) / top));
          return (
            <tr
              key={g.day}
              className="clickable"
              onClick={() => onPick(g.day)}
              {...annotatableProps({
                kind: 'range',
                selectorKey: `rec-day:${g.day}`,
                label: `${fmtDay(g.day)} · ${fmtNum(g.events)}`,
              })}
            >
              <td className="mono nowrap">{fmtDay(g.day)}</td>
              <td className="num nowrap">
                <span>{fmtNum(g.events)}</span>
                <span className="bar" style={{ width: pct }} aria-hidden="true" />
              </td>
              <td className="num muted">{fmtNum(g.calls)}</td>
              <td className="num muted">{fmtNum(g.sms)}</td>
              <td className="num">{fmtNum(g.night)}</td>
              <td><SubjectList subjects={g.subjects} unique={g.unique_numbers} subInfo={subInfo} /></td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

const cell = (k: string, v: unknown) => (v == null || v === '' ? '' : TIME_COLS.has(k) ? fmtTs(v) : k === 'direction' ? t(`dir.${v}` as Key) : k === 'service' ? t(`svc.${v}` as Key) : String(v));

function Grid({ d, onRow }: { d: RecordsPage; onRow: (fid: string, line: number) => void }) {
  useLang();
  const orig = d.view === 'original';
  const cols = d.columns || [];
  const rows = d.rows || [];
  return (
    <div className="tablewrap rec-table" style={{ marginTop: 8 }}>
      <table className={orig ? 'mono small' : ''}>
        <thead><tr><th>{t('rec.file')}</th><th className="num">{t('rec.line')}</th>{cols.map((c, i) => <th key={i}><Term column={orig ? undefined : c} original={orig ? c : undefined}>{orig ? c : t(`col.${c}` as Key)}</Term></th>)}</tr></thead>
        <tbody>{rows.map((r) => (
          <tr
            key={`${r.file_id}:${r.line}`}
            tabIndex={0}
            className="clickable"
            onClick={() => onRow(r.file_id, r.line)}
            onKeyDown={(e) => { if (e.key === 'Enter') onRow(r.file_id, r.line); }}
            data-anik-ref={`row:${r.file_id}:${r.line}`}
            data-anik-label={`${t('rec.line')} ${r.line}, ${r.file}`}
            {...annotatableProps({
              kind: 'row',
              selectorKey: `rec-row:${r.file_id}:${r.line}`,
              label: `${r.file}:${r.line}${r.values?.other ? ` · ${String(r.values.other)}` : ''}`,
              citations: citesToCitations([{ file_id: r.file_id, line: r.line }]),
            })}
          >
            <td className="trunc" title={r.file} style={{ maxWidth: 180 }} data-data>{r.file}</td>
            <td className="num">{r.line}</td>
            {orig ? cols.map((_, i) => <td key={i} className="nowrap">{r.cells?.[i] ?? ''}</td>)
              : cols.map((c) => <td key={c} className={c === 'target' || c === 'other' || c === 'imei' ? 'mono nowrap' : 'nowrap'}>{cell(c, r.values?.[c])}</td>)}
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
          <p className="small"><span data-data>{d.file.name}</span>, {t('rec.line')} {d.line}</p>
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
