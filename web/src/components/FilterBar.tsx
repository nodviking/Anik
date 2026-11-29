// Unified investigator FilterBar across Records, Analyse, Map, Network, and Ask pages.
// Stores every active filter in URLSearchParams so filtered views are copyable and shareable.
import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  ChevronDown,
  Clock,
  Cpu,
  FileCheck2,
  Globe,
  ListFilter,
  Map as MapIcon,
  MapPin,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Button, Chips } from './ui';
import { FilterBuilder, emptyGroup } from './FilterBuilder';
import { SubjectLabel, subjectOptionText, type SubjectLike } from './SubjectLabel';
import { v5, type FilterGroupNode, type SavedFilter, type V5File } from '../lib/v5';
import {
  FILTER_URL_KEYS,
  buildFilterChips,
  countFilterGroups,
  isDedupOn,
  toDmyDate,
  toIsoDate,
} from '../lib/filters';
import { fmtNum, t, useLang, type Key } from '../i18n';

const MapView = lazy(() => import('./MapView'));

type CatKey = 'who' | 'when' | 'where' | 'what' | 'device' | 'ipdr' | 'files' | 'patterns' | 'builder' | 'saved' | null;

function shiftIsoDate(iso: string, deltaDays: number): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}

export function FilterBar({
  caseId,
  files,
  subjects = [],
  hideSubject = false,
  extraControls,
  extraSlot,
}: {
  caseId: string;
  files: V5File[];
  subjects?: readonly SubjectLike[];
  hideSubject?: boolean;
  extraControls?: ReactNode;
  extraSlot?: ReactNode;
}) {
  useLang();
  const [sp, setSp] = useSearchParams();
  const qc = useQueryClient();
  const [openCat, setOpenCat] = useState<CatKey>(null);
  const [drawOpen, setDrawOpen] = useState(false);

  const dedupOn = isDedupOn(sp);
  const pickedFiles = sp.get('files') || '';
  const facetsQ = useQuery({
    queryKey: [caseId, 'filter-facets', pickedFiles, dedupOn],
    queryFn: () => v5.filterFacets(caseId, { files: pickedFiles || undefined, dedup: dedupOn }),
    enabled: !!caseId && files.some((f) => f.status === 'imported'),
    staleTime: 30000,
  });
  const facets = facetsQ.data;
  const savedQ = useQuery({
    queryKey: [caseId, 'savedFilters'],
    queryFn: () => v5.savedFilters(caseId),
    enabled: !!caseId,
    staleTime: 30000,
    retry: false,
  });
  const savedList = savedQ.data || [];
  const delSavedMut = useMutation({
    mutationFn: (fid: string) => v5.deleteSavedFilter(caseId, fid),
    onSuccess: (_res, fid) => {
      qc.invalidateQueries({ queryKey: [caseId, 'savedFilters'] });
      qc.invalidateQueries({ queryKey: ['allSavedFilters'] });
      if (sp.get('saved_id') === fid) set({ saved_id: null });
    },
  });

  const applySaved = (f: SavedFilter) => {
    const n = new URLSearchParams();
    for (const [k, v] of Object.entries(f.params || {})) {
      if (v) n.set(k, v);
    }
    if (f.ast && f.ast.children && f.ast.children.length) {
      n.set('ast', JSON.stringify(f.ast));
    }
    n.set('saved_id', f.id);
    setSp(n, { replace: true });
    setOpenCat(null);
  };

  const parsedAst = useMemo<FilterGroupNode>(() => {
    const raw = sp.get('ast');
    if (!raw) return emptyGroup();
    try {
      const x = JSON.parse(raw) as FilterGroupNode;
      if (x && x.kind === 'group' && Array.isArray(x.children)) return x;
    } catch { /* ignore invalid draft */ }
    return emptyGroup();
  }, [sp]);

  const currentUrlParams = useMemo(() => {
    const out: Record<string, string> = {};
    for (const k of FILTER_URL_KEYS) {
      if (k === 'saved_id' || k === 'ast') continue;
      const v = sp.get(k);
      if (v) out[k] = v;
    }
    return out;
  }, [sp]);

  const set = (patch: Record<string, string | null>) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) {
      if (v) n.set(k, v);
      else n.delete(k);
    }
    if (!('page' in patch)) n.delete('page');
    setSp(n, { replace: true });
  };

  const toggleCsv = (key: string, val: string) => {
    const cur = (sp.get(key) || '').split(',').filter(Boolean);
    const next = cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val];
    set({ [key]: next.length ? next.join(',') : null });
  };

  const clearAll = () => {
    const n = new URLSearchParams(sp);
    for (const k of FILTER_URL_KEYS) n.delete(k);
    n.delete('page');
    setSp(n, { replace: true });
    setOpenCat(null);
  };

  const counts = useMemo(() => countFilterGroups(sp), [sp]);
  const chips = useMemo(() => buildFilterChips(sp, facets, subjects, files), [sp, facets, subjects, files]);

  // Quick search box (number / cell / raw text)
  const spNum = sp.get('number') || '';
  const [quickQ, setQuickQ] = useState(spNum);
  const curSubject = sp.get('subject') || '';
  const selSubjects = useMemo(() => (sp.get('subjects') || '').split(',').filter(Boolean), [sp]);

  // Sub-popover filter states
  const [pairA, setPairA] = useState(() => (sp.get('pair') || '').split(',')[0] || '');
  const [pairB, setPairB] = useState(() => (sp.get('pair') || '').split(',')[1] || '');
  const [numSearch, setNumSearch] = useState('');
  const [towerSearch, setTowerSearch] = useState('');
  const [imeiSearch, setImeiSearch] = useState('');
  const [imsiSearch, setImsiSearch] = useState('');
  const [nearTower, setNearTower] = useState(sp.get('near_tower') || '');
  const [nearKm, setNearKm] = useState(sp.get('near_km') || '2');
  const [aroundDate, setAroundDate] = useState(() => (sp.get('around_at') || '').slice(0, 10));
  const [aroundTime, setAroundTime] = useState(() => (sp.get('around_at') || '').slice(11, 16) || '18:00');
  const [aroundMin, setAroundMin] = useState(sp.get('around_min') || '30');

  const dmyFrom = toDmyDate(sp.get('from'));
  const dmyTo = toDmyDate(sp.get('to'));
  const [fromDraft, setFromDraft] = useState(dmyFrom);
  const [toDraft, setToDraft] = useState(dmyTo);

  const toggleCat = (k: Exclude<CatKey, null>) => {
    if (k === 'when') {
      setFromDraft(toDmyDate(sp.get('from')));
      setToDraft(toDmyDate(sp.get('to')));
    }
    setOpenCat((cur) => (cur === k ? null : k));
  };

  const bounds = facets?.date_bounds;
  const importedFiles = useMemo(() => files.filter((f) => f.status === 'imported'), [files]);
  const hasIpdr = importedFiles.some((f) => f.family === 'ipdr' || f.kind === 'ipdr');

  const cats: { key: Exclude<CatKey, null>; label: string; badge: number; icon: ReactNode }[] = [
    { key: 'who', label: t('flt3.who'), badge: counts.who, icon: <Users size={14} aria-hidden="true" /> },
    { key: 'when', label: t('flt3.when'), badge: counts.when, icon: <Clock size={14} aria-hidden="true" /> },
    { key: 'where', label: t('flt3.where'), badge: counts.where, icon: <MapPin size={14} aria-hidden="true" /> },
    { key: 'what', label: t('flt3.what'), badge: counts.what, icon: <SlidersHorizontal size={14} aria-hidden="true" /> },
    { key: 'device', label: t('flt3.device'), badge: counts.device, icon: <Cpu size={14} aria-hidden="true" /> },
    ...(hasIpdr ? [{ key: 'ipdr' as const, label: t('flt3.ipdr'), badge: counts.ipdr, icon: <Globe size={14} aria-hidden="true" /> }] : []),
    { key: 'files', label: t('flt3.filesQuality'), badge: counts.files, icon: <FileCheck2 size={14} aria-hidden="true" /> },
    { key: 'patterns', label: t('flt3.patterns'), badge: counts.patterns, icon: <Sparkles size={14} aria-hidden="true" /> },
    { key: 'builder', label: t('flt4.builderBtn'), badge: sp.get('ast') ? 1 : 0, icon: <ListFilter size={14} aria-hidden="true" /> },
    { key: 'saved', label: t('flt4.savedBtn'), badge: savedList.length, icon: <Bookmark size={14} aria-hidden="true" /> },
  ];

  const t1 = sp.get('time_from') || '';
  const t2 = sp.get('time_to') || '';
  const crossesMidnight = !!(t1 && t2 && t1 > t2);

  return (
    <div className="flt3-bar" data-filters tabIndex={-1} role="region" aria-label={t('flt.show')}>
      {/* Quick strip line 1: subject pills */}
      {!hideSubject && subjects.length > 0 && (
        <div className="flt3-row">
          <span className="seg flt3-sub-seg" role="group" aria-label={t('rec.col.subjects')}>
            <button type="button" className={!curSubject && selSubjects.length === 0 ? 'on' : ''} onClick={() => set({ subject: null, subjects: null })}>
              {t('rec.allSubjects')}
            </button>
            {subjects.slice(0, 7).map((s) => {
              const on = curSubject === s.value || selSubjects.includes(s.value);
              return (
                <button
                  key={s.value}
                  type="button"
                  className={on ? 'on' : ''}
                  title={subjectOptionText(s, subjects)}
                  onClick={() => {
                    if (selSubjects.length) {
                      toggleCsv('subjects', s.value);
                    } else {
                      set({ subject: curSubject === s.value ? null : s.value });
                    }
                  }}
                >
                  <SubjectLabel value={s.value} subjects={subjects} variant="chip" copyable={false} />
                </button>
              );
            })}
          </span>
        </div>
      )}

      {/* Quick strip line 2: search + category pickers */}
      <div className="flt3-row">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const q = quickQ.trim();
            set({ number: q || null });
          }}
          style={{ position: 'relative' }}
        >
          <input
            className="input mono"
            style={{ width: 175, paddingLeft: 28 }}
            list={`flt3-nums-${caseId}`}
            aria-label={t('flt.number')}
            placeholder={t('flt3.searchNum')}
            value={quickQ}
            onChange={(e) => setQuickQ(e.target.value)}
            onBlur={() => { if ((spNum || '') !== quickQ.trim()) set({ number: quickQ.trim() || null }); }}
          />
          <Search size={13} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-3)', pointerEvents: 'none' }} aria-hidden="true" />
          <datalist id={`flt3-nums-${caseId}`}>
            {(facets?.numbers || []).slice(0, 40).map((n) => (
              <option key={n.value} value={n.value}>{`${n.value} (${fmtNum(n.count)})`}</option>
            ))}
          </datalist>
        </form>

        {cats.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-expanded={openCat === c.key}
            className={`flt3-cat-btn${c.badge > 0 ? ' has' : ''}${openCat === c.key ? ' open' : ''}`}
            onClick={() => toggleCat(c.key)}
          >
            {c.icon}
            <span>{c.label}</span>
            {c.badge > 0 && <span className="flt3-badge">{c.badge}</span>}
            <ChevronDown size={13} aria-hidden="true" />
          </button>
        ))}

        {extraSlot}
        {extraControls}

        {counts.total > 0 && (
          <Button small kind="text" onClick={() => { setQuickQ(''); clearAll(); }}>
            <X size={13} style={{ marginRight: 3 }} />
            {t('flt3.clearAll')}
          </Button>
        )}
      </div>

      {/* Category Popover Panel */}
      {openCat && (
        <div className="flt3-popover" role="dialog" aria-label={cats.find((x) => x.key === openCat)?.label}>
          {openCat === 'who' && (
            <div className="flt3-sec-grid">
              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('flt3.subjectsMulti')}</span>
                <div className="flt3-list">
                  {(facets?.subjects || subjects.map((s) => ({ ...s, count: 0 }))).map((s) => {
                    const checked = selSubjects.includes(s.value) || curSubject === s.value;
                    return (
                      <label key={s.value} className={`flt3-opt${checked ? ' on' : ''}`}>
                        <span className="row" style={{ gap: 6 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              if (curSubject) {
                                const merged = curSubject === s.value ? [] : [curSubject, s.value];
                                set({ subject: null, subjects: merged.length ? merged.join(',') : null });
                              } else {
                                toggleCsv('subjects', s.value);
                              }
                            }}
                          />
                          <SubjectLabel value={s.value} subjects={subjects} variant="full" copyable={false} />
                        </span>
                        <span className="flt3-cnt">{fmtNum(s.count)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('flt3.numbersInCase')}</span>
                <input className="input small mono" placeholder={t('flt.number')} value={numSearch} onChange={(e) => setNumSearch(e.target.value)} />
                <div className="flt3-list" style={{ maxHeight: 165 }}>
                  {(facets?.numbers || [])
                    .filter((n) => !numSearch.trim() || n.value.toLowerCase().includes(numSearch.trim().toLowerCase()))
                    .slice(0, 60)
                    .map((n) => {
                      const on = sp.get('number') === n.value;
                      return (
                        <button
                          key={n.value}
                          type="button"
                          className={`flt3-opt${on ? ' on' : ''}`}
                          style={{ border: 0, textAlign: 'left', background: on ? undefined : 'transparent' }}
                          onClick={() => { setQuickQ(on ? '' : n.value); set({ number: on ? null : n.value }); }}
                        >
                          <span className="row" style={{ gap: 6 }}>
                            <SubjectLabel value={n.value} subjects={subjects} variant="chip" copyable={false} />
                            {n.shared && !n.is_subject && <span className="rec-tag rec-tag-common">{t('rec.tag.common')}</span>}
                          </span>
                          <span className="flt3-cnt">{fmtNum(n.count)}</span>
                        </button>
                      );
                    })}
                </div>
              </div>

              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('flt3.betweenTwo')}</span>
                <div className="row" style={{ gap: 6 }}>
                  <input className="input small mono" placeholder={t('flt3.firstNum')} value={pairA} onChange={(e) => setPairA(e.target.value)} list={`flt3-nums-${caseId}`} />
                  <input className="input small mono" placeholder={t('flt3.secondNum')} value={pairB} onChange={(e) => setPairB(e.target.value)} list={`flt3-nums-${caseId}`} />
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <Button small onClick={() => set({ pair: pairA.trim() && pairB.trim() ? `${pairA.trim()},${pairB.trim()}` : null })}>
                    {t('flt3.applyPair')}
                  </Button>
                  {sp.get('pair') && <Button small kind="text" onClick={() => { setPairA(''); setPairB(''); set({ pair: null }); }}>{t('flt.clear')}</Button>}
                </div>
                <label className="check" style={{ marginTop: 6 }}>
                  <input type="checkbox" checked={!!sp.get('talked_to_subject')} onChange={(e) => set({ talked_to_subject: e.target.checked ? '1' : null })} />
                  <span>{t('flt3.talkedToSub')}</span>
                </label>
                <label className="check">
                  <input type="checkbox" checked={!!sp.get('outside_only')} onChange={(e) => set({ outside_only: e.target.checked ? '1' : null })} />
                  <span>{t('flt3.outsideOnly')}</span>
                </label>
                <label className="check">
                  <input type="checkbox" checked={!!sp.get('common_only')} onChange={(e) => set({ common_only: e.target.checked ? '1' : null })} />
                  <span>{t('flt3.commonOnly')}</span>
                </label>
              </div>
            </div>
          )}

          {openCat === 'when' && (
            <div className="flt3-sec-grid">
              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('flt3.datePresets')}</span>
                <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  {bounds?.today_in_case && (
                    <button
                      type="button"
                      className={`chip${sp.get('from') === bounds.today_in_case && sp.get('to') === bounds.today_in_case ? ' on' : ''}`}
                      onClick={() => {
                        set({ from: bounds.today_in_case, to: bounds.today_in_case });
                        setFromDraft(toDmyDate(bounds.today_in_case));
                        setToDraft(toDmyDate(bounds.today_in_case));
                      }}
                    >
                      {t('flt3.todayInCase')}
                    </button>
                  )}
                  {bounds?.focus_day && (
                    <button
                      type="button"
                      className={`chip${sp.get('from') === bounds.focus_day && sp.get('to') === bounds.focus_day ? ' on' : ''}`}
                      onClick={() => {
                        set({ from: bounds.focus_day, to: bounds.focus_day });
                        setFromDraft(toDmyDate(bounds.focus_day));
                        setToDraft(toDmyDate(bounds.focus_day));
                      }}
                    >
                      {t('flt3.incidentDay')}
                    </button>
                  )}
                  {bounds?.last && (
                    <button
                      type="button"
                      className="chip"
                      onClick={() => {
                        const f = shiftIsoDate(bounds.last!, -6);
                        const clamped = bounds.first && f < bounds.first ? bounds.first : f;
                        set({ from: clamped, to: bounds.last });
                        setFromDraft(toDmyDate(clamped));
                        setToDraft(toDmyDate(bounds.last));
                      }}
                    >
                      {t('flt3.last7Days')}
                    </button>
                  )}
                </div>

                <span className="flt3-sec-title" style={{ marginTop: 6 }}>{t('flt3.customDates')}</span>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <input
                    className="input small mono"
                    style={{ width: 120 }}
                    placeholder={t('flt3.dmyPlaceholder')}
                    aria-label={t('flt.from')}
                    value={fromDraft}
                    onChange={(e) => {
                      setFromDraft(e.target.value);
                      if (/^\d{2}-\d{2}-\d{4}$/.test(e.target.value.trim())) {
                        set({ from: toIsoDate(e.target.value.trim()) });
                      } else if (!e.target.value.trim()) {
                        set({ from: null });
                      }
                    }}
                  />
                  <input
                    className="input small"
                    type="date"
                    style={{ width: 38, padding: '2px 4px' }}
                    aria-label={t('flt.from')}
                    value={toIsoDate(sp.get('from') || '')}
                    onChange={(e) => {
                      setFromDraft(toDmyDate(e.target.value));
                      set({ from: e.target.value || null });
                    }}
                  />
                  <span className="small muted">-</span>
                  <input
                    className="input small mono"
                    style={{ width: 120 }}
                    placeholder={t('flt3.dmyPlaceholder')}
                    aria-label={t('flt.to')}
                    value={toDraft}
                    onChange={(e) => {
                      setToDraft(e.target.value);
                      if (/^\d{2}-\d{2}-\d{4}$/.test(e.target.value.trim())) {
                        set({ to: toIsoDate(e.target.value.trim()) });
                      } else if (!e.target.value.trim()) {
                        set({ to: null });
                      }
                    }}
                  />
                  <input
                    className="input small"
                    type="date"
                    style={{ width: 38, padding: '2px 4px' }}
                    aria-label={t('flt.to')}
                    value={toIsoDate(sp.get('to') || '')}
                    onChange={(e) => {
                      setToDraft(toDmyDate(e.target.value));
                      set({ to: e.target.value || null });
                    }}
                  />
                </div>
              </div>

              <div className="flt3-sec">
                <span className="flt3-sec-title">
                  {t('flt3.hours')}
                  {crossesMidnight && <span className="rec-tag rec-tag-night" style={{ marginLeft: 8 }}>{t('flt3.midnight')}</span>}
                </span>
                <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                  <input
                    type="time"
                    className="input small mono"
                    aria-label={t('flt.from')}
                    value={t1 || '00:00'}
                    onChange={(e) => set({ time_from: e.target.value || null, tod: null, night: null, day: null })}
                  />
                  <span className="small muted">to</span>
                  <input
                    type="time"
                    className="input small mono"
                    aria-label={t('flt.to')}
                    value={t2 || '23:59'}
                    onChange={(e) => set({ time_to: e.target.value || null, tod: null, night: null, day: null })}
                  />
                </div>
                <span className="flt3-sec-title" style={{ marginTop: 4 }}>{t('flt3.hourPresets')}</span>
                <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  {([
                    ['22:00', '06:00', t('rec.preset.night')],
                    ['06:00', '12:00', t('flt3.morning')],
                    ['12:00', '17:00', t('flt3.afternoon')],
                    ['17:00', '22:00', t('flt3.evening')],
                  ] as const).map(([a, b, lbl]) => (
                    <button
                      key={lbl}
                      type="button"
                      className={`chip${t1 === a && t2 === b ? ' on' : ''}`}
                      onClick={() => set({ time_from: a, time_to: b, tod: null, night: null, day: null })}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('flt3.weekdays')}</span>
                <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
                  {[1, 2, 3, 4, 5, 6, 7].map((d) => {
                    const active = (sp.get('weekdays') || '').split(',').includes(String(d));
                    return (
                      <button key={d} type="button" className={`chip${active ? ' on' : ''}`} onClick={() => toggleCsv('weekdays', String(d))}>
                        {t(`dow.short.${d}` as Key)}
                      </button>
                    );
                  })}
                </div>

                <span className="flt3-sec-title" style={{ marginTop: 6 }}>{t('flt3.aroundEvent')}</span>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <input className="input small" type="date" value={aroundDate} onChange={(e) => setAroundDate(e.target.value)} />
                  <input className="input small mono" type="time" value={aroundTime} onChange={(e) => setAroundTime(e.target.value)} />
                  <input className="input small mono" type="number" min={1} max={1440} style={{ width: 72 }} placeholder="+/- min" value={aroundMin} onChange={(e) => setAroundMin(e.target.value)} />
                  <Button small onClick={() => set({ around_at: aroundDate ? `${aroundDate} ${aroundTime || '00:00'}:00` : null, around_min: aroundMin || '30' })}>
                    {t('flt3.applyWindow')}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {openCat === 'where' && (
            <div className="flt3-sec-grid">
              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('rec.col.tower')}</span>
                <input className="input small" placeholder={t('flt3.searchTowers')} value={towerSearch} onChange={(e) => setTowerSearch(e.target.value)} />
                <div className="flt3-list">
                  {(facets?.towers || [])
                    .filter((tw) => !towerSearch.trim() || `${tw.place} ${tw.cell}`.toLowerCase().includes(towerSearch.trim().toLowerCase()))
                    .map((tw) => {
                      const sel = (sp.get('towers') || '').split(',').filter(Boolean).includes(tw.cell);
                      return (
                        <label key={tw.cell} className={`flt3-opt${sel ? ' on' : ''}`}>
                          <span className="row" style={{ gap: 6 }}>
                            <input type="checkbox" checked={sel} onChange={() => toggleCsv('towers', tw.cell)} />
                            <span className="rec-cell-stack">
                              <span>{tw.place || t('rec.posUnknown')}</span>
                              <span className="rec-cell-sub mono" data-data>{tw.cell}</span>
                            </span>
                          </span>
                          <span className="flt3-cnt">{fmtNum(tw.count)}</span>
                        </label>
                      );
                    })}
                </div>
                <Button small icon={<MapIcon size={14} />} onClick={() => setDrawOpen(true)}>{t('flt3.drawOnMap')}</Button>
              </div>

              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('flt3.withinKm')}</span>
                <select className="input small" value={nearTower} onChange={(e) => setNearTower(e.target.value)}>
                  <option value="">{t('flt3.chooseTower')}</option>
                  {(facets?.towers || []).filter((tw) => tw.lat != null).map((tw) => (
                    <option key={tw.cell} value={tw.cell}>{tw.place ? `${tw.place} (${tw.cell})` : tw.cell}</option>
                  ))}
                </select>
                <div className="row" style={{ gap: 6 }}>
                  <select className="input small" value={nearKm} onChange={(e) => setNearKm(e.target.value)} style={{ width: 96 }}>
                    {['1', '2', '5', '10', '25'].map((k) => <option key={k} value={k}>{k} km</option>)}
                  </select>
                  <Button small onClick={() => set({ near_tower: nearTower || null, near_km: nearTower ? nearKm : null })}>{t('flt3.apply')}</Button>
                  {sp.get('near_tower') && <Button small kind="text" onClick={() => { setNearTower(''); set({ near_tower: null, near_km: null }); }}>{t('flt.clear')}</Button>}
                </div>

                <span className="flt3-sec-title" style={{ marginTop: 8 }}>{t('flt3.circle')}</span>
                <select className="input small" value={sp.get('roaming') || ''} onChange={(e) => set({ roaming: e.target.value || null })}>
                  <option value="">{t('flt.any')}</option>
                  {(facets?.roaming || []).map((r) => <option key={r.value} value={r.value}>{`${r.value} (${fmtNum(r.count)})`}</option>)}
                </select>
                <label className="check" style={{ marginTop: 4 }}>
                  <input type="checkbox" checked={!!sp.get('roaming_only')} onChange={(e) => set({ roaming_only: e.target.checked ? '1' : null })} />
                  <span>{t('flt3.roamingOnly')}</span>
                </label>
                <label className="check">
                  <input type="checkbox" checked={!!sp.get('pos_unknown')} onChange={(e) => set({ pos_unknown: e.target.checked ? '1' : null })} />
                  <span>{t('flt3.posUnknownOnly')}</span>
                </label>
              </div>
            </div>
          )}

          {openCat === 'what' && (
            <div className="flt3-sec-grid">
              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('flt3.recordTypes')}</span>
                <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  {(['VOICE', 'SMS', 'DATA', 'VIDEO'] as const).map((sv) => {
                    const cnt = facets?.services.find((x) => x.value === sv)?.count ?? 0;
                    const on = (sp.get('services') || '').split(',').includes(sv) || sp.get('service') === sv;
                    return (
                      <button key={sv} type="button" className={`chip${on ? ' on' : ''}`} onClick={() => { if (sp.get('service')) set({ service: null, services: sv }); else toggleCsv('services', sv); }}>
                        {t(`svc.short.${sv}` as Key)} ({fmtNum(cnt)})
                      </button>
                    );
                  })}
                </div>

                <span className="flt3-sec-title" style={{ marginTop: 8 }}>{t('flt3.directions')}</span>
                <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  {(['OUT', 'IN', 'FWD'] as const).map((dir) => {
                    const cnt = facets?.directions.find((x) => x.value === dir)?.count ?? 0;
                    const on = sp.get('direction') === dir;
                    return (
                      <button key={dir} type="button" className={`chip${on ? ' on' : ''}`} onClick={() => set({ direction: on ? null : dir })}>
                        {t(`dir.${dir}` as Key)} ({fmtNum(cnt)})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('flt3.durationRange')}</span>
                <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  <button type="button" className={`chip${sp.get('dur_max') === '9' && !sp.get('dur_min') ? ' on' : ''}`} onClick={() => set({ dur_min: null, dur_max: '9', missed_only: null })}>{t('flt3.under10s')}</button>
                  <button type="button" className={`chip${sp.get('dur_min') === '10' && sp.get('dur_max') === '60' ? ' on' : ''}`} onClick={() => set({ dur_min: '10', dur_max: '60', missed_only: null })}>{t('flt3.10sTo1m')}</button>
                  <button type="button" className={`chip${sp.get('dur_min') === '300' && !sp.get('dur_max') ? ' on' : ''}`} onClick={() => set({ dur_min: '300', dur_max: null, missed_only: null })}>{t('flt3.over5m')}</button>
                </div>
                <div className="row" style={{ gap: 6, marginTop: 4 }}>
                  <input className="input small mono" type="number" min={0} placeholder="Min s" style={{ width: 88 }} value={sp.get('dur_min') || ''} onChange={(e) => set({ dur_min: e.target.value || null })} />
                  <span className="small muted">-</span>
                  <input className="input small mono" type="number" min={0} placeholder="Max s" style={{ width: 88 }} value={sp.get('dur_max') || ''} onChange={(e) => set({ dur_max: e.target.value || null })} />
                </div>
                <label className="check" style={{ marginTop: 6 }}>
                  <input type="checkbox" checked={!!sp.get('missed_only')} onChange={(e) => set({ missed_only: e.target.checked ? '1' : null })} />
                  <span>{t('flt3.missedOnly')}</span>
                </label>
              </div>
            </div>
          )}

          {openCat === 'device' && (
            <div className="flt3-sec-grid">
              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('rec.col.handset')}</span>
                <input className="input small mono" placeholder={t('flt3.searchImei')} value={imeiSearch} onChange={(e) => setImeiSearch(e.target.value)} />
                <div className="flt3-list">
                  {(facets?.imeis || [])
                    .filter((x) => !imeiSearch.trim() || x.value.includes(imeiSearch.trim()))
                    .map((im) => {
                      const sel = (sp.get('imeis') || '').split(',').includes(im.imei14) || sp.get('imei') === im.imei14;
                      return (
                        <label key={im.imei14} className={`flt3-opt${sel ? ' on' : ''}`}>
                          <span className="row" style={{ gap: 6 }}>
                            <input type="checkbox" checked={sel} onChange={() => toggleCsv('imeis', im.imei14)} />
                            <span className="mono" data-data>{im.value}</span>
                            {im.shared && <span className="rec-tag rec-tag-common">{t('rec.tag.common')}</span>}
                          </span>
                          <span className="flt3-cnt">{fmtNum(im.count)}</span>
                        </label>
                      );
                    })}
                </div>
              </div>

              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('rec.col.sim')}</span>
                <input className="input small mono" placeholder={t('flt3.searchImsi')} value={imsiSearch} onChange={(e) => setImsiSearch(e.target.value)} />
                <div className="flt3-list" style={{ maxHeight: 150 }}>
                  {(facets?.imsis || [])
                    .filter((x) => !imsiSearch.trim() || x.value.includes(imsiSearch.trim()))
                    .map((im) => {
                      const sel = (sp.get('imsis') || '').split(',').includes(im.value);
                      return (
                        <label key={im.value} className={`flt3-opt${sel ? ' on' : ''}`}>
                          <span className="row" style={{ gap: 6 }}>
                            <input type="checkbox" checked={sel} onChange={() => toggleCsv('imsis', im.value)} />
                            <span className="mono" data-data>{im.value}</span>
                          </span>
                          <span className="flt3-cnt">{fmtNum(im.count)}</span>
                        </label>
                      );
                    })}
                </div>
                <label className="check" style={{ marginTop: 6 }}>
                  <input type="checkbox" checked={!!sp.get('after_handset_change')} onChange={(e) => set({ after_handset_change: e.target.checked ? '1' : null })} />
                  <span>{t('flt3.afterHandset')}</span>
                </label>
                <label className="check">
                  <input type="checkbox" checked={!!sp.get('shared_handset')} onChange={(e) => set({ shared_handset: e.target.checked ? '1' : null })} />
                  <span>{t('flt3.sharedHandset')}</span>
                </label>
              </div>
            </div>
          )}

          {openCat === 'ipdr' && (
            <div className="flt3-sec-grid">
              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('flt3.publicIp')}</span>
                <input className="input small mono" list={`flt3-pubip-${caseId}`} placeholder="106.0.5.20" value={sp.get('public_ip') || ''} onChange={(e) => set({ public_ip: e.target.value.trim() || null })} />
                <datalist id={`flt3-pubip-${caseId}`}>{(facets?.public_ips || []).map((x) => <option key={x.value} value={x.value}>{`${x.value} (${fmtNum(x.count)})`}</option>)}</datalist>

                <span className="flt3-sec-title" style={{ marginTop: 6 }}>{t('flt3.destIp')}</span>
                <input className="input small mono" list={`flt3-dstip-${caseId}`} placeholder="172.16.0.1" value={sp.get('dest_ip') || ''} onChange={(e) => set({ dest_ip: e.target.value.trim() || null })} />
                <datalist id={`flt3-dstip-${caseId}`}>{(facets?.dest_ips || []).map((x) => <option key={x.value} value={x.value}>{`${x.value} (${fmtNum(x.count)})`}</option>)}</datalist>

                <span className="flt3-sec-title" style={{ marginTop: 6 }}>{t('flt3.port')}</span>
                <input className="input small mono" type="number" min={0} max={65535} list={`flt3-port-${caseId}`} value={sp.get('ip_port') || ''} onChange={(e) => set({ ip_port: e.target.value || null })} />
                <datalist id={`flt3-port-${caseId}`}>{(facets?.ports || []).map((x) => <option key={x.value} value={String(x.value)} />)}</datalist>
              </div>

              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('flt3.bytesMinKb')} / {t('flt3.bytesMaxKb')}</span>
                <div className="row" style={{ gap: 6 }}>
                  <input className="input small mono" type="number" min={0} placeholder="Min KB" value={sp.get('bytes_min') ? String(Math.round(Number(sp.get('bytes_min')) / 1024)) : ''}
                    onChange={(e) => set({ bytes_min: e.target.value ? String(Number(e.target.value) * 1024) : null })} />
                  <input className="input small mono" type="number" min={0} placeholder="Max KB" value={sp.get('bytes_max') ? String(Math.round(Number(sp.get('bytes_max')) / 1024)) : ''}
                    onChange={(e) => set({ bytes_max: e.target.value ? String(Number(e.target.value) * 1024) : null })} />
                </div>
                <span className="flt3-sec-title" style={{ marginTop: 6 }}>{t('flt3.sessMinSec')} / {t('flt3.sessMaxSec')}</span>
                <div className="row" style={{ gap: 6 }}>
                  <input className="input small mono" type="number" min={0} placeholder="Min s" value={sp.get('sess_min') || ''} onChange={(e) => set({ sess_min: e.target.value || null })} />
                  <input className="input small mono" type="number" min={0} placeholder="Max s" value={sp.get('sess_max') || ''} onChange={(e) => set({ sess_max: e.target.value || null })} />
                </div>
              </div>
            </div>
          )}

          {openCat === 'files' && (
            <div className="flt3-sec-grid">
              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('rec.col.operator')}</span>
                <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  {(facets?.operators || []).map((o) => {
                    const on = sp.get('operator') === o.value;
                    return (
                      <button key={o.value} type="button" className={`chip${on ? ' on' : ''}`} onClick={() => set({ operator: on ? null : o.value, files: null })}>
                        {o.value === 'Vodafone Idea' ? t('op.vi') : o.value} ({fmtNum(o.count)})
                      </button>
                    );
                  })}
                </div>
                <span className="flt3-sec-title" style={{ marginTop: 8 }}>{t('rec.col.type')}</span>
                <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  {(['cdr', 'tower', 'ipdr'] as const).map((k) => {
                    const on = sp.get('kind') === k;
                    return (
                      <button key={k} type="button" className={`chip${on ? ' on' : ''}`} onClick={() => set({ kind: on ? null : k })}>
                        {t(`kind.${k}` as Key)}
                      </button>
                    );
                  })}
                </div>
                <label className="check" style={{ marginTop: 8 }}>
                  <input type="checkbox" checked={dedupOn} onChange={(e) => set({ dedup: e.target.checked ? null : '0' })} />
                  <span>{t('flt3.hideDups')}</span>
                </label>
                <label className="check">
                  <input type="checkbox" checked={!!sp.get('damaged_only')} onChange={(e) => set({ damaged_only: e.target.checked ? '1' : null })} />
                  <span>{t('flt3.qualityProblems')}</span>
                </label>
              </div>

              <div className="flt3-sec">
                <span className="flt3-sec-title">{t('scope.files')}</span>
                <div className="flt3-list">
                  {importedFiles.map((f) => {
                    const checked = (sp.get('files') || '').split(',').filter(Boolean).includes(f.id);
                    return (
                      <label key={f.id} className={`flt3-opt${checked ? ' on' : ''}`} title={f.name}>
                        <span className="row" style={{ gap: 6 }}>
                          <input type="checkbox" checked={checked} onChange={() => toggleCsv('files', f.id)} />
                          <span className="trunc" data-data>{f.name}</span>
                        </span>
                        <span className="flt3-cnt">{fmtNum(f.quality?.rows || 0)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {openCat === 'patterns' && (
            <div className="flt3-sec">
              <span className="flt3-sec-title">{t('flt3.patterns')}</span>
              <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
                {(['night', 'burst', 'first_last', 'seen_once', 'silent_gap'] as const).map((p) => {
                  const active = (sp.get('patterns') || '').split(',').includes(p);
                  return (
                    <button key={p} type="button" className={`chip${active ? ' on' : ''}`} onClick={() => toggleCsv('patterns', p)}>
                      {t(`flt3.pat.${p}` as Key)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {openCat === 'builder' && (
            <FilterBuilder
              caseId={caseId}
              initialAst={parsedAst}
              subjects={subjects}
              files={files}
              facets={facets}
              currentParams={currentUrlParams}
              onApplyAst={(ast) => {
                const hasRules = ast.children.length > 0;
                set({ ast: hasRules ? JSON.stringify(ast) : null, saved_id: null });
                setOpenCat(null);
              }}
              onClearAst={() => set({ ast: null, saved_id: null })}
              onSaved={(saved) => {
                qc.invalidateQueries({ queryKey: [caseId, 'savedFilters'] });
                qc.invalidateQueries({ queryKey: ['allSavedFilters'] });
                set({ saved_id: saved.id });
              }}
            />
          )}

          {openCat === 'saved' && (
            <div className="flt3-sec-grid">
              {savedList.length === 0 ? (
                <p className="small muted">{t('flt4.noneSaved')}</p>
              ) : (
                <>
                  {(['private', 'team'] as const).map((vis) => {
                    const group = savedList.filter((f) => f.visibility === vis);
                    if (!group.length) return null;
                    return (
                      <div key={vis} className="flt3-sec">
                        <span className="flt3-sec-title">{vis === 'private' ? t('flt4.myFilters') : t('flt4.teamFilters')}</span>
                        <div className="flt3-list">
                          {group.map((f) => (
                            <div key={f.id} className={`flt3-opt${sp.get('saved_id') === f.id ? ' on' : ''}`}>
                              <button
                                type="button"
                                style={{ border: 0, background: 'none', textAlign: 'left', flex: 1, cursor: 'pointer', padding: 0, font: 'inherit' }}
                                onClick={() => applySaved(f)}
                              >
                                <div className="rec-cell-stack">
                                  <strong>{f.name}</strong>
                                  {f.description && <span className="rec-cell-sub">{f.description}</span>}
                                </div>
                              </button>
                              <button type="button" className="iconbtn" aria-label={t('flt4.delete')} onClick={() => delSavedMut.mutate(f.id)}>
                                <Trash2 size={13} aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}

          <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <Button small kind="primary" onClick={() => setOpenCat(null)}>{t('flt3.close')}</Button>
          </div>
        </div>
      )}

      {/* One-click Saved Filters chips strip on every FilterBar page */}
      {savedList.length > 0 && (
        <div className="flt4-saved-strip">
          {savedList.some((f) => f.visibility === 'private') && (
            <>
              <span className="small muted">{t('flt4.myFilters')}:</span>
              {savedList.filter((f) => f.visibility === 'private').map((f) => (
                <button key={f.id} type="button" className={`chip${sp.get('saved_id') === f.id ? ' on' : ''}`} title={f.description || f.name} onClick={() => applySaved(f)}>
                  {f.name}
                </button>
              ))}
            </>
          )}
          {savedList.some((f) => f.visibility === 'team') && (
            <>
              <span className="small muted" style={{ marginLeft: 4 }}>{t('flt4.teamFilters')}:</span>
              {savedList.filter((f) => f.visibility === 'team').map((f) => (
                <button key={f.id} type="button" className={`chip${sp.get('saved_id') === f.id ? ' on' : ''}`} title={f.description || f.name} onClick={() => applySaved(f)}>
                  {f.name}
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {/* Active filter chips */}
      {chips.length > 0 && (
        <Chips
          items={chips.map((c) => ({ key: c.key, label: c.label }))}
          onRemove={(k) => {
            const ch = chips.find((c) => c.key === k);
            const patch: Record<string, string | null> = {};
            for (const ck of ch?.clearKeys || [k]) patch[ck] = null;
            if (k === 'number') setQuickQ('');
            set(patch);
          }}
        />
      )}

      {/* Interactive Draw on Map modal */}
      {drawOpen && (
        <div className="flt3-modal-backdrop" role="dialog" aria-modal="true" aria-label={t('flt3.drawOnMap')}>
          <div className="flt3-modal-card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div>
                <strong>{t('flt3.drawOnMap')}</strong>
                <p className="small muted" style={{ margin: '2px 0 0' }}>{t('flt3.drawHint')}</p>
              </div>
              <Button small onClick={() => setDrawOpen(false)}>{t('flt3.close')}</Button>
            </div>
            <Suspense fallback={<div style={{ height: 420 }} />}>
              <MapView
                height={420}
                drawAreaMode
                towers={(facets?.towers || [])
                  .filter((tw) => tw.lat != null && tw.lon != null)
                  .map((tw) => ({
                    cell_id: tw.cell,
                    area: tw.place || tw.cell,
                    lat: tw.lat!,
                    lon: tw.lon!,
                    radius: 450,
                  }))}
                onAreaPicked={({ bounds: b, cells }) => {
                  const patch: Record<string, string | null> = {
                    map_bounds: b.map((n) => n.toFixed(5)).join(','),
                    towers: cells.length ? cells.join(',') : null,
                  };
                  set(patch);
                  setDrawOpen(false);
                }}
              />
            </Suspense>
          </div>
        </div>
      )}
    </div>
  );
}
