// v5 Analyse: the analysis home asks one question per card in plain words and answers it in one sentence; each card
// opens the full tool. Files and Subject are chosen once at the top and every result says which files it used.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Download, Lightbulb, Pause, Play, Printer } from 'lucide-react';
import { Button, Empty, ErrorState, PageHead, SidePanel, Skeleton } from '../ui';
import { v5, type AnalysisResult, type Cite, type V5File } from '../../lib/v5';
import { CiteLink, ScopeBar, UsedFiles, fmtDur, fmtTs, headline, useScope } from './v5ui';
import { OverlapView, RelayView, SilenceView, TerritoryView } from './crossSuspect';
import { NetworkGraph } from '../NetworkGraph';
import { AnalyseFrame, MarginHeaderActions } from '../AnalyseFrame';
import { annotatableProps } from '../MarginAnnotator';
import { citesToCitations } from '../../lib/annotations';
import { downloadText, toCsv } from '../../lib/download';
import { fmtNum, getLang, t, useLang, type Key } from '../../i18n';

const MapView = lazy(() => import('../MapView'));

export const QUESTIONS: { tool: string; q: Key; card: string }[] = [
  { tool: 'contacts', q: 'aq.contacts', card: 'contacts' },
  { tool: 'common', q: 'aq.common', card: 'common' },
  { tool: 'locations', q: 'aq.locations', card: 'locations' },
  { tool: 'devices', q: 'aq.devices', card: 'devices' },
  { tool: 'night', q: 'aq.night', card: 'night' },
  { tool: 'colocation', q: 'aq.colocation', card: 'colocation' },
  { tool: 'patterns', q: 'aq.patterns', card: 'patterns' },
  { tool: 'ipdr', q: 'aq.ipdr', card: 'cgnat' },
  { tool: 'relay', q: 'aq.relay', card: 'relay' },
  { tool: 'silence', q: 'aq.silence', card: 'silence' },
  { tool: 'overlap', q: 'aq.overlap', card: 'overlap' },
  { tool: 'territory', q: 'aq.territory', card: 'territory' },
  { tool: 'compare', q: 'aq.compare', card: '' },
];
const DEDICATED = new Set(['compare', 'relay', 'silence', 'overlap', 'territory']);

type Ctx = { caseId: string; files: V5File[]; subjects: { value: string; label: string; kind?: string }[] };
const names = (files: V5File[]) => Object.fromEntries(files.map((f) => [f.id, f.name]));

function useBody(): Record<string, unknown> {
  const s = useScope();
  const b: Record<string, unknown> = {};
  if (s.files.length) b.files = s.files;
  if (s.subject) b.subject = s.subject;
  for (const k of ['from', 'to', 'night_start', 'night_end']) { const v = s.sp.get(k); if (v) b[k] = v; }
  return b;
}

type HomeCardMeta = { headline?: AnalysisResult['headline']; rows?: number; error?: string; spark?: number[] };
type HomePreview = {
  span?: { first: string | null; last: string | null; days: number };
  lead_hub?: { number: string; subjects: number; who: string[]; events: number; per_subject: Record<string, number> } | null;
  lead_sim?: { imei: string; mode: 'sim' | 'handset'; first_val: string; second_val: string; a1: string | null; a2: string | null; b1: string | null; b2: string | null; b_events: number } | null;
  lead_relay?: { origin: string; bridge: string; target: string; chain_count: number; median_lag_sec: number; min_lag_sec: number; tower_shift_count: number; lags?: number[] } | null;
  sim_bars?: { imei: string; mode: 'sim' | 'handset'; first_val: string; second_val: string; a1: string | null; a2: string | null; b1: string | null; b2: string | null; b_events: number }[];
  shared_bars?: { number: string; out: number; in: number; night: number; total: number; subjects: number }[];
  focus_day?: string | null;
  focus_at?: string | null;
  day_lanes?: { subject: string; ticks: number[]; spans: { m0: number; m1: number; area: string }[]; events: number }[];
  tower_dots?: { cell: string; area: string; total: number; dots: { min: number; kind: 'subject' | 'flagged' | 'bystander'; label?: string }[] }[];
  direct_pairs?: { a: string; b: string; events: number }[];
  top_contacts?: { number: string; events: number }[];
  night_hours?: { hour: number; events: number }[];
  daily?: number[];
  coloc_latest?: { a: string; b: string; cell: string; at_a: string; minutes: number } | null;
  coloc_pairs?: number;
  shared_count?: number;
  has_ipdr?: boolean;
};

type HomePayload = { cards: Record<string, HomeCardMeta>; previews?: HomePreview; files_used: AnalysisResult['files_used'] };

const parseMs = (iso: string | null | undefined) => (iso ? Date.parse(iso.replace(' ', 'T')) : NaN);
const fmtShortPhone = (v: string) => {
  const d = v.replace(/\D/g, '');
  return /^[6-9]\d{9}$/.test(d) && d.length === v.trim().length ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : v;
};
const fmtShortDay = (iso: string | null | undefined) => {
  const m = String(iso || '').match(/(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}` : '';
};

function makeSubTagMap(subjects: Ctx['subjects']) {
  const map = new Map<string, string>();
  subjects.forEach((s, idx) => {
    const lbl = (s.label || '').trim();
    const m = lbl.match(/^(?:Suspect|Subject)\s+([A-Za-z0-9]+)/i);
    if (m) map.set(s.value, /^\d+$/.test(m[1]) ? `S${m[1]}` : m[1].slice(0, 3).toUpperCase());
    else if (/^complainant|^victim/i.test(lbl)) map.set(s.value, 'V');
    else map.set(s.value, `S${idx + 1}`);
  });
  return (val: string) => map.get(val) || (val.length > 6 ? `..${val.slice(-4)}` : val);
}

export function V5AnalysisHome({ caseId, files, subjects }: Ctx) {
  useLang();
  const body = useBody();
  const q = useQuery({ queryKey: [caseId, 'v5home', body], queryFn: () => v5.analyse<HomePayload>(caseId, 'home', body) });
  const s = useScope();
  const qs = s.sp.toString();
  const tagOf = useMemo(() => makeSubTagMap(subjects), [subjects]);
  const urlFor = (tool: string) => (DEDICATED.has(tool) ? `/cases/${caseId}/analysis/${tool}?${qs}` : `/cases/${caseId}/analysis/q/${tool}?${qs}`);

  const p = q.data?.previews || {};
  const cards = q.data?.cards || {};
  const span0 = parseMs(p.span?.first);
  const span1 = parseMs(p.span?.last);
  const spanDur = Math.max(1, Number.isFinite(span0) && Number.isFinite(span1) ? span1 - span0 : 1);
  const pctInSpan = (iso: string | null | undefined) => {
    const ms = parseMs(iso);
    if (!Number.isFinite(ms) || !Number.isFinite(span0)) return 0;
    return Math.max(0, Math.min(100, ((ms - span0) / spanDur) * 100));
  };

  return (
    <AnalyseFrame>
      <PageHead title={t('an.title')} sub={t('an.sub')} actions={<MarginHeaderActions />} />
      <ScopeBar files={files} subjects={subjects} />
      {q.isLoading ? <Skeleton /> : q.error ? <ErrorState error={q.error} retry={() => q.refetch()} /> : (
        <>
          {/* Row 1: Top 3 Lead Cards */}
          <div className="an-leads">
            {/* Lead 1: Shared hub */}
            <Link
              to={urlFor('common')}
              className="an-card"
              data-anik-ref={p.lead_hub?.number ? `num:${p.lead_hub.number.replace(/\D/g, '')}` : 'tool:common'}
              data-anik-label={p.lead_hub ? `${p.lead_hub.number} (${p.lead_hub.events})` : t('an.leadHub')}
              {...annotatableProps({
                kind: 'chart-mark',
                selectorKey: `hub-lead:hub:${p.lead_hub?.number || 'summary'}`,
                label: p.lead_hub ? `${p.lead_hub.number} (${p.lead_hub.events})` : t('an.leadHub'),
              })}
            >
              <div className="an-card-k"><span><span className="dot" />{t('an.leadHub')}</span><ArrowUpRight size={14} aria-hidden="true" /></div>
              {p.lead_hub ? (
                <>
                  <p className="an-card-title">{p.lead_hub.number} links {p.lead_hub.subjects} subjects.</p>
                  <div className="an-card-fig acc"><strong>{fmtNum(p.lead_hub.events)}</strong><span>{t('rec.recordsWord')}</span></div>
                  <div className="an-hub-bars" role="img" aria-label={t('an.leadHub')}>
                    {p.lead_hub.who.slice(0, 6).map((w) => {
                      const cnt = p.lead_hub!.per_subject?.[w] || 0;
                      const mx = Math.max(1, ...Object.values(p.lead_hub!.per_subject || { a: 1 }));
                      return (
                        <div key={w} className="an-hub-col" title={`${tagOf(w)}: ${cnt}`}>
                          <div className="b" style={{ height: `${Math.max(14, Math.round((46 * cnt) / mx))}px` }} />
                          <span>{tagOf(w)}</span>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <>
                  <p className="an-card-title">{headline(cards.contacts?.headline) || t('aq.contacts')}</p>
                  <div className="an-card-fig"><strong>{fmtNum(cards.contacts?.rows || 0)}</strong><span>{t('rec.recordsWord')}</span></div>
                </>
              )}
            </Link>

            {/* Lead 2: SIM swap or Handset change */}
            <Link
              to={urlFor('devices')}
              className="an-card"
              data-anik-ref={p.lead_sim?.imei ? `imei:${p.lead_sim.imei}` : 'tool:devices'}
              data-anik-label={p.lead_sim ? `${p.lead_sim.first_val} -> ${p.lead_sim.second_val}` : t('an.leadSim')}
              {...annotatableProps({
                kind: 'chart-mark',
                selectorKey: `hub-lead:sim:${p.lead_sim?.imei || 'summary'}`,
                label: p.lead_sim ? `${p.lead_sim.first_val} -> ${p.lead_sim.second_val}` : t('an.leadSim'),
              })}
            >
              <div className="an-card-k"><span><span className="dot" />{p.lead_sim?.mode === 'handset' ? t('an.leadHandset') : t('an.leadSim')}</span><ArrowUpRight size={14} aria-hidden="true" /></div>
              {p.lead_sim ? (
                <>
                  <p className="an-card-title">
                    {p.lead_sim.mode === 'sim'
                      ? `${tagOf(p.lead_sim.first_val)} handset carries ${p.lead_sim.second_val} from ${fmtShortDay(p.lead_sim.b1)}.`
                      : `${tagOf(p.lead_sim.imei)} switched handset to ${p.lead_sim.second_val}.`}
                  </p>
                  <div className="an-card-fig">
                    <strong>{fmtNum(p.lead_sim.b_events)}</strong>
                    <span>{p.lead_sim.mode === 'sim' ? 'records with the new SIM' : 'records on latest handset'}</span>
                  </div>
                  <div style={{ display: 'grid', gap: 7, marginTop: 'auto', paddingTop: 10 }}>
                    {([[p.lead_sim.a1, p.lead_sim.a2, 'var(--ink)'], [p.lead_sim.b1, p.lead_sim.b2, 'var(--accent)']] as const).map(([t1, t2, fill], i) => {
                      const l = pctInSpan(t1);
                      const w = Math.max(6, pctInSpan(t2) - l);
                      return (
                        <div key={i} style={{ height: 10, borderRadius: 99, background: 'var(--surface-2)', position: 'relative', overflow: 'hidden' }}>
                          <div style={{ position: 'absolute', left: `${l}%`, width: `${Math.min(100 - l, w)}%`, top: 0, bottom: 0, borderRadius: 99, background: fill }} />
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <>
                  <p className="an-card-title">{headline(cards.devices?.headline) || t('aq.devices')}</p>
                  <div className="an-card-fig"><strong>{fmtNum(cards.devices?.rows || 0)}</strong><span>{t('rec.recordsWord')}</span></div>
                </>
              )}
            </Link>

            {/* Lead 3: Sequential relay or Co-location */}
            <Link
              to={p.lead_relay ? urlFor('relay') : urlFor('colocation')}
              className="an-card"
              data-anik-ref={p.lead_relay ? `num:${p.lead_relay.bridge.replace(/\D/g, '')}` : 'tool:colocation'}
              data-anik-label={p.lead_relay ? `${p.lead_relay.origin} -> ${p.lead_relay.bridge} -> ${p.lead_relay.target}` : t('an.leadColoc')}
              {...annotatableProps({
                kind: 'chart-mark',
                selectorKey: `hub-lead:relay:${p.lead_relay?.bridge || 'coloc'}`,
                label: p.lead_relay ? `${p.lead_relay.origin} -> ${p.lead_relay.bridge} -> ${p.lead_relay.target}` : t('an.leadColoc'),
              })}
            >
              <div className="an-card-k"><span><span className="dot" />{p.lead_relay ? t('an.leadRelay') : t('an.leadColoc')}</span><ArrowUpRight size={14} aria-hidden="true" /></div>
              {p.lead_relay ? (
                <>
                  <p className="an-card-title">{tagOf(p.lead_relay.origin)} to {tagOf(p.lead_relay.bridge)} to {tagOf(p.lead_relay.target)} within {p.lead_relay.min_lag_sec}s.</p>
                  <div className="an-card-fig"><strong>{fmtNum(p.lead_relay.chain_count)}</strong><span>chains · median {p.lead_relay.median_lag_sec}s</span></div>
                  <SparkStep values={p.lead_relay.lags?.length ? p.lead_relay.lags : (cards.relay?.spark || [4, 3, 2, 1])} />
                </>
              ) : (
                <>
                  <p className="an-card-title">{headline(cards.colocation?.headline) || t('aq.colocation')}</p>
                  <div className="an-card-fig"><strong>{fmtNum(cards.colocation?.rows || 0)}</strong><span>{t('an.unit.meetings')}</span></div>
                  <SparkStep values={cards.colocation?.spark || []} />
                </>
              )}
            </Link>
          </div>

          {/* Row 2: Start here 2x2 visual charts */}
          <h2 className="an-section-h">{t('an.startHere')}</h2>
          <div className="an-start">
            {/* Start 1: Tower activity dots */}
            <div
              className="an-card"
              {...annotatableProps({
                kind: 'chart-mark',
                selectorKey: 'hub-start:towers',
                label: t('an.towerActivity', { day: fmtTs(`${p.focus_day || ''} 00:00:00`).slice(0, 10) || 'case' }),
              })}
            >
              <div className="row-between" style={{ gap: 8 }}>
                <strong style={{ fontSize: 15 }}>{t('an.towerActivity', { day: fmtTs(`${p.focus_day || ''} 00:00:00`).slice(0, 10) || 'case' })}</strong>
                <Link className="small" to={`/cases/${caseId}/records?tab=towers${p.focus_day ? `&from=${p.focus_day}&to=${p.focus_day}` : ''}`}>{t('an.showTable')}</Link>
              </div>
              {p.tower_dots && p.tower_dots.length > 0 ? (
                <TowerDotsChart rows={p.tower_dots} focusAt={p.focus_at} tagOf={tagOf} />
              ) : (
                <p className="small muted" style={{ margin: '18px 0' }}>{t('an.empty.locations')}</p>
              )}
            </div>

            {/* Start 2: Handsets that carried a second SIM */}
            <div
              className="an-card"
              {...annotatableProps({
                kind: 'chart-mark',
                selectorKey: 'hub-start:sim',
                label: p.sim_bars?.[0]?.mode === 'handset' ? t('an.handsetSwapTitle') : t('an.secondSimTitle'),
              })}
            >
              <div className="row-between" style={{ gap: 8 }}>
                <strong style={{ fontSize: 15 }}>{p.sim_bars?.[0]?.mode === 'handset' ? t('an.handsetSwapTitle') : t('an.secondSimTitle')}</strong>
                <Link className="small" to={urlFor('devices')}>{t('an.showTable')}</Link>
              </div>
              {p.sim_bars && p.sim_bars.length > 0 ? (
                <SimBarsChart bars={p.sim_bars} span={p.span} pctInSpan={pctInSpan} tagOf={tagOf} />
              ) : (
                <p className="small muted" style={{ margin: '18px 0' }}>{t('dv.noneSim')}</p>
              )}
            </div>

            {/* Start 3: Activity on focus day, subject by subject */}
            <div
              className="an-card"
              {...annotatableProps({
                kind: 'chart-mark',
                selectorKey: 'hub-start:day',
                label: t('an.dayActivityTitle', { day: fmtTs(`${p.focus_day || ''} 00:00:00`).slice(0, 10) || 'busiest day' }),
              })}
            >
              <div className="row-between" style={{ gap: 8 }}>
                <strong style={{ fontSize: 15 }}>{t('an.dayActivityTitle', { day: fmtTs(`${p.focus_day || ''} 00:00:00`).slice(0, 10) || 'busiest day' })}</strong>
                <Link className="small" to={`/cases/${caseId}/records?${p.focus_day ? `from=${p.focus_day}&to=${p.focus_day}` : qs}`}>{t('an.showTable')}</Link>
              </div>
              {p.day_lanes && p.day_lanes.length > 0 ? (
                <DayLanesChart lanes={p.day_lanes} focusAt={p.focus_at} tagOf={tagOf} />
              ) : (
                <p className="small muted" style={{ margin: '18px 0' }}>{t('an.empty.contacts')}</p>
              )}
            </div>

            {/* Start 4: Numbers shared by two or more subjects */}
            <div
              className="an-card"
              {...annotatableProps({
                kind: 'chart-mark',
                selectorKey: 'hub-start:shared',
                label: t('an.sharedTitle'),
              })}
            >
              <div className="row-between" style={{ gap: 8 }}>
                <strong style={{ fontSize: 15 }}>{t('an.sharedTitle')}</strong>
                <Link className="small" to={urlFor('common')}>{t('an.showTable')}</Link>
              </div>
              {p.shared_bars && p.shared_bars.length > 0 ? (
                <SharedBarsChart bars={p.shared_bars} />
              ) : (
                <p className="small muted" style={{ margin: '18px 0' }}>{t('an.empty.common')}</p>
              )}
            </div>
          </div>

          {/* Row 3: More tools */}
          <h2 className="an-section-h">{t('an.moreTools')}</h2>
          <div className="an-more">
            <Link to={urlFor('territory')} className="an-card" data-anik-ref="tool:territory" data-anik-label={t('aq.territory')}>
              <div className="an-card-k"><span><span className="dot" />{t('aq.territory')}<span className="an-badge-new">{t('an.newTag')}</span></span></div>
              <p className="small" style={{ margin: 0, color: 'var(--ink-2)' }}>{headline(cards.territory?.headline) || t('sub.territory')}</p>
            </Link>

            <Link to={urlFor('contacts')} className="an-card" data-anik-ref="tool:contacts" data-anik-label={t('aq.contacts')}>
              <div className="an-card-k"><span><span className="dot" />{t('aq.contacts')}</span></div>
              {(p.top_contacts || []).length > 0 ? (
                <div style={{ display: 'grid', gap: 6 }}>
                  {p.top_contacts!.map((c) => (
                    <div key={c.number} className="an-mini-row">
                      <span className="mono muted" style={{ minWidth: 88 }}>{c.number.slice(0, 8)}..</span>
                      <div className="an-mini-bar"><span style={{ width: `${Math.max(12, Math.round((100 * c.events) / Math.max(1, p.top_contacts![0].events)))}%` }} /></div>
                      <span className="mono">{fmtNum(c.events)}</span>
                    </div>
                  ))}
                </div>
              ) : <p className="small muted" style={{ margin: 0 }}>{t('an.empty.contacts')}</p>}
            </Link>

            <Link to={`/cases/${caseId}/records?tab=contacts`} className="an-card">
              <div className="an-card-k"><span><span className="dot" />{t('an.callsBetween')}</span></div>
              {(p.direct_pairs || []).length > 0 ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, fontSize: 13 }}>
                  {p.direct_pairs!.map((dp) => (
                    <div key={`${dp.a}-${dp.b}`} className="row-between">
                      <span className="muted">{tagOf(dp.a)} & {tagOf(dp.b)}</span>
                      <strong className="mono">{fmtNum(dp.events)}</strong>
                    </div>
                  ))}
                </div>
              ) : <p className="small muted" style={{ margin: 0 }}>{t('an.common.needTwo')}</p>}
            </Link>

            <Link to={urlFor('overlap')} className="an-card" data-anik-ref="tool:overlap" data-anik-label={t('aq.overlap')}>
              <div className="an-card-k"><span><span className="dot" />{t('aq.overlap')}<span className="an-badge-new">{t('an.newTag')}</span></span></div>
              <div className="an-card-fig"><strong>{fmtNum(p.shared_count || 0)}</strong><span>{t('ovl.sharedCount').toLowerCase()}</span></div>
              <p className="small muted" style={{ margin: 0 }}>{headline(cards.overlap?.headline) || t('an.empty.overlap')}</p>
            </Link>

            <Link to={urlFor('night')} className="an-card" data-anik-ref="tool:night" data-anik-label={t('aq.night')}>
              <div className="an-card-k"><span><span className="dot" />{t('aq.night')}</span></div>
              {(p.night_hours || []).length > 0 && (
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 38 }} aria-hidden="true">
                  {p.night_hours!.map((h) => {
                    const mx = Math.max(1, ...p.night_hours!.map((x) => x.events));
                    const isN = h.hour >= 22 || h.hour < 6;
                    return <div key={h.hour} style={{ flex: 1, height: `${Math.max(8, Math.round((100 * h.events) / mx))}%`, background: isN ? 'var(--accent)' : 'var(--ink-2)', borderRadius: 2 }} />;
                  })}
                </div>
              )}
              <p className="small muted" style={{ margin: 0 }}>{headline(cards.night?.headline) || t('an.empty.night')}</p>
            </Link>

            <Link to={urlFor('colocation')} className="an-card" data-anik-ref="tool:colocation" data-anik-label={t('aq.colocation')}>
              <div className="an-card-k"><span><span className="dot" />{t('aq.colocation')}</span></div>
              <div className="an-card-fig"><strong>{fmtNum(cards.colocation?.rows || 0)}</strong><span>{t('an.unit.meetings')}</span></div>
              {p.coloc_latest && <p className="small muted" style={{ margin: 0 }}>Latest: {tagOf(p.coloc_latest.a)} & {tagOf(p.coloc_latest.b)} ({p.coloc_latest.cell})</p>}
            </Link>

            <Link to={urlFor('common')} className="an-card" data-anik-ref="tool:common" data-anik-label={t('an.contactNetwork')}>
              <div className="an-card-k"><span><span className="dot" />{t('an.contactNetwork')}</span></div>
              <div className="an-card-fig"><strong>{fmtNum(p.shared_count || 0)}</strong><span>{t('an.unit.shared')}</span></div>
              <p className="small muted" style={{ margin: 0 }}>{headline(cards.common?.headline)}</p>
            </Link>

            <Link to={urlFor('silence')} className="an-card" data-anik-ref="tool:silence" data-anik-label={t('aq.silence')}>
              <div className="an-card-k"><span><span className="dot" />{t('aq.silence')}<span className="an-badge-new">{t('an.newTag')}</span></span></div>
              <div className="an-card-fig"><strong>{fmtNum(cards.silence?.rows || 0)}</strong><span>{t('an.unit.windows')}</span></div>
              <p className="small muted" style={{ margin: 0 }}>{headline(cards.silence?.headline) || t('an.empty.silence')}</p>
            </Link>

            <Link to={`/cases/${caseId}/records?tab=days`} className="an-card" data-anik-ref={`text:${fmtNum((p.daily || []).length)} days activity timeline`} data-anik-label={t('an.activityTimeline')}>
              <div className="an-card-k"><span><span className="dot" />{t('an.activityTimeline')}</span></div>
              <SparkLine values={p.daily || []} />
              <p className="small muted" style={{ margin: 0 }}>{fmtNum((p.daily || []).length)} days with records</p>
            </Link>

            <Link to={urlFor('patterns')} className="an-card" data-anik-ref="tool:patterns" data-anik-label={t('aq.patterns')}>
              <div className="an-card-k"><span><span className="dot" />{t('aq.patterns')}</span></div>
              <div className="an-card-fig"><strong>{fmtNum(cards.patterns?.rows || 0)}</strong><span>{t('an.unit.patterns')}</span></div>
              <p className="small muted" style={{ margin: 0 }}>{headline(cards.patterns?.headline) || t('an.empty.patterns')}</p>
            </Link>

            {p.has_ipdr && (
              <Link to={urlFor('ipdr')} className="an-card" data-anik-ref="tool:cgnat" data-anik-label={t('aq.ipdr')}>
                <div className="an-card-k"><span><span className="dot" />{t('aq.ipdr')}</span></div>
                <div className="an-card-fig"><strong>{fmtNum(cards.cgnat?.rows || 0)}</strong><span>{t('an.unit.sessions')}</span></div>
                <p className="small muted" style={{ margin: 0 }}>{headline(cards.cgnat?.headline)}</p>
              </Link>
            )}

            <Link to={urlFor('compare')} className="an-card">
              <div className="an-card-k"><span><span className="dot" />{t('aq.compare')}</span></div>
              <p className="small muted" style={{ margin: 0 }}>{t('aq.compareLine')}</p>
            </Link>
          </div>

          {!p.has_ipdr && (
            <div className="an-needs">
              <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
                <strong>{t('an.needsData')}</strong>
                <span className="small muted">{t('aq.ipdr')}</span>
                <span className="small muted">{t('an.needsIpdr')}</span>
              </div>
              <Link className="btn small" to={`/cases/${caseId}/evidence/upload`}>{t('an.addIpdr')}</Link>
            </div>
          )}

          <UsedFiles used={q.data?.files_used || []} />
        </>
      )}
    </AnalyseFrame>
  );
}

function SparkStep({ values }: { values: number[] }) {
  const pts = values.length >= 2 ? values : [3, 5, 4, 2, 1];
  const mx = Math.max(1, ...pts);
  const mn = Math.min(0, ...pts);
  const w = 220, h = 54, pad = 6;
  const coords = pts.map((v, i) => [pad + (i * (w - pad * 2)) / (pts.length - 1), h - pad - ((v - mn) / Math.max(1, mx - mn)) * (h - pad * 2)] as const);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 54, marginTop: 'auto' }} aria-hidden="true">
      {[0.25, 0.5, 0.75].map((r) => <line key={r} x1={0} x2={w} y1={h * r} y2={h * r} stroke="var(--border)" strokeWidth={1} />)}
      <polyline fill="none" stroke="var(--ink)" strokeWidth={1.8} points={coords.map((c) => c.join(',')).join(' ')} />
      {coords.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={3} fill="var(--accent)" />)}
    </svg>
  );
}

function SparkLine({ values }: { values: number[] }) {
  const pts = values.length >= 2 ? values : [1, 1];
  const mx = Math.max(1, ...pts);
  const w = 200, h = 36, pad = 4;
  const coords = pts.map((v, i) => [pad + (i * (w - pad * 2)) / (pts.length - 1), h - pad - (v / mx) * (h - pad * 2)].join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 36 }} aria-hidden="true">
      <polyline fill="none" stroke="var(--accent)" strokeWidth={1.8} points={coords} />
    </svg>
  );
}

function TowerDotsChart({ rows, focusAt, tagOf }: { rows: NonNullable<HomePreview['tower_dots']>; focusAt?: string | null; tagOf: (v: string) => string }) {
  const w = 460, labelW = 148, rowH = 42, padR = 14;
  const h = rows.length * rowH + 28;
  const plotW = w - labelW - padR;
  const focusMin = focusAt ? (+focusAt.slice(11, 13) * 60 + +focusAt.slice(14, 16)) : null;
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label={t('an.activityTimeline')}>
        {[0, 360, 720, 1080, 1440].map((m) => {
          const x = labelW + (m / 1440) * plotW;
          const anchor = m === 0 ? 'start' : m === 1440 ? 'end' : 'middle';
          return (
            <g key={m}>
              <line x1={x} x2={x} y1={8} y2={h - 20} stroke="var(--border)" />
              <text x={x} y={h - 5} textAnchor={anchor} fontSize={10} fill="var(--ink-3)">{`${String(Math.floor(m / 60)).padStart(2, '0')}:00`}</text>
            </g>
          );
        })}
        {rows.map((r, ri) => {
          const cy = ri * rowH + 24;
          const hlDots = r.dots.filter((d) => d.kind !== 'bystander').sort((a, b) => a.min - b.min);
          let lastSubX = -999, lastFlagX = -999;
          return (
            <g key={r.cell}>
              <text x={labelW - 8} y={cy + 4} textAnchor="end" fontSize={11} fill="var(--ink-2)">{r.area.length > 22 ? `${r.area.slice(0, 20)}..` : r.area}</text>
              <rect x={labelW} y={cy - 6} width={plotW} height={12} rx={6} fill="var(--surface-2)" />
              {r.dots.filter((d) => d.kind === 'bystander').map((d, di) => (
                <circle key={di} cx={labelW + (d.min / 1440) * plotW} cy={cy + ((di % 3) - 1) * 2.5} r={1.8} fill="var(--ink-3)" opacity={0.55} />
              ))}
              {hlDots.map((d, di) => {
                const dx = labelW + (d.min / 1440) * plotW;
                const isSub = d.kind === 'subject';
                const col = isSub ? 'var(--ink)' : 'var(--accent)';
                const showTxt = d.label && (isSub ? dx - lastSubX > 28 : dx - lastFlagX > 46);
                if (showTxt) { if (isSub) lastSubX = dx; else lastFlagX = dx; }
                return (
                  <g key={`hl-${di}`}>
                    <circle cx={dx} cy={cy + (isSub ? -6 : 6)} r={3.5} fill={col} />
                    {showTxt && <text x={dx + 4} y={cy + (isSub ? -9 : 14)} fontSize={9.5} fontWeight={600} fill={col}>{isSub ? tagOf(d.label!) : d.label!.slice(-6)}</text>}
                  </g>
                );
              })}
            </g>
          );
        })}
        {focusMin != null && (
          <line x1={labelW + (focusMin / 1440) * plotW} x2={labelW + (focusMin / 1440) * plotW} y1={4} y2={h - 20} stroke="var(--accent)" strokeDasharray="3 3" strokeWidth={1.5} />
        )}
      </svg>
      <div className="row small muted" style={{ gap: 12, marginTop: 4, fontSize: 11 }}>
        <span>● subject</span><span style={{ color: 'var(--accent-ink)' }}>● flagged lead</span><span>• bystander</span>
      </div>
    </div>
  );
}

function SimBarsChart({ bars, span, pctInSpan, tagOf }: { bars: NonNullable<HomePreview['sim_bars']>; span?: HomePreview['span']; pctInSpan: (iso: string | null | undefined) => number; tagOf: (v: string) => string }) {
  return (
    <div style={{ display: 'grid', gap: 12, marginTop: 6 }}>
      {bars.map((b) => {
        const l1 = pctInSpan(b.a1);
        const w1 = Math.max(12, pctInSpan(b.a2) - l1);
        const l2 = pctInSpan(b.b1);
        const w2 = Math.max(14, pctInSpan(b.b2) - l2);
        return (
          <div key={`${b.imei}-${b.second_val}`} style={{ display: 'grid', gridTemplateColumns: '124px 1fr', gap: 10, alignItems: 'center' }}>
            <span className="mono small muted" title={b.imei}>{b.imei.length > 14 ? b.imei.slice(0, 14) : b.imei}</span>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                <span className="mono">{tagOf(b.first_val)} {b.first_val}</span>
                <span className="mono" style={{ color: 'var(--accent-ink)', fontWeight: 600 }}>{b.second_val}</span>
              </div>
              <div style={{ position: 'relative', height: 22, borderRadius: 8, background: 'var(--surface-2)', border: '1px solid var(--border)', overflow: 'hidden' }}>
                <div style={{ position: 'absolute', left: `${l1}%`, width: `${Math.min(100 - l1, w1)}%`, top: 3, bottom: 3, borderRadius: 5, background: 'var(--border-strong)' }} />
                <div style={{ position: 'absolute', left: `${l2}%`, width: `${Math.min(100 - l2, w2)}%`, top: 2, bottom: 2, borderRadius: 6, background: 'var(--accent)' }} />
              </div>
            </div>
          </div>
        );
      })}
      {span?.first && (
        <div className="row-between small muted" style={{ paddingLeft: 134, fontSize: 11 }}>
          <span>{fmtShortDay(span.first)}</span>
          <span>{fmtShortDay(span.last)}</span>
        </div>
      )}
    </div>
  );
}

function DayLanesChart({ lanes, focusAt, tagOf }: { lanes: NonNullable<HomePreview['day_lanes']>; focusAt?: string | null; tagOf: (v: string) => string }) {
  const focusPct = focusAt ? (((+focusAt.slice(11, 13) * 60 + +focusAt.slice(14, 16)) / 1440) * 100) : null;
  return (
    <div style={{ display: 'grid', gap: 10, marginTop: 4 }}>
      {lanes.map((ln) => (
        <div key={ln.subject} style={{ display: 'grid', gridTemplateColumns: '40px 1fr', gap: 8, alignItems: 'center' }}>
          <strong className="small">{tagOf(ln.subject)}</strong>
          <div style={{ position: 'relative', height: 26, borderRadius: 6, background: 'var(--surface-2)', overflow: 'hidden' }}>
            {ln.spans.map((sp, i) => (
              <div key={i} style={{ position: 'absolute', left: `${(sp.m0 / 1440) * 100}%`, width: `${Math.max(8, ((sp.m1 - sp.m0) / 1440) * 100)}%`, bottom: 2, height: 12, borderRadius: 3, background: 'var(--surface)', border: '1px solid var(--border)', fontSize: 9.5, padding: '0 4px', overflow: 'hidden', whiteSpace: 'nowrap', color: 'var(--ink-2)', lineHeight: '11px' }}>
                {sp.area}
              </div>
            ))}
            {ln.ticks.map((m, i) => (
              <div key={i} style={{ position: 'absolute', left: `${(m / 1440) * 100}%`, top: 2, height: 8, width: 1.5, background: 'var(--ink)' }} />
            ))}
            {focusPct != null && (
              <div style={{ position: 'absolute', left: `${focusPct}%`, top: 0, bottom: 0, width: 1.5, background: 'var(--accent)' }} />
            )}
          </div>
        </div>
      ))}
      <div className="row-between small muted" style={{ paddingLeft: 48, fontSize: 11 }}>
        <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>00:00</span>
      </div>
    </div>
  );
}

function SharedBarsChart({ bars }: { bars: NonNullable<HomePreview['shared_bars']> }) {
  const max = Math.max(1, ...bars.map((b) => b.total));
  return (
    <div style={{ display: 'grid', gap: 12, marginTop: 6 }}>
      {bars.map((b) => {
        const wTot = Math.max(8, (b.total / max) * 100);
        const wOut = (b.out / Math.max(1, b.total)) * wTot;
        const wIn = (b.in / Math.max(1, b.total)) * wTot;
        const wNight = (b.night / Math.max(1, b.total)) * wTot;
        return (
          <div key={b.number} style={{ display: 'grid', gridTemplateColumns: '132px 1fr 48px', gap: 10, alignItems: 'center' }}>
            <span className="mono small nowrap">{fmtShortPhone(b.number)}</span>
            <div style={{ height: 11, borderRadius: 99, background: 'var(--surface-2)', display: 'flex', overflow: 'hidden', position: 'relative' }}>
              <div style={{ width: `${wOut}%`, background: 'var(--ink)', height: '100%' }} title={`OUT: ${b.out}`} />
              <div style={{ width: `${wIn}%`, background: 'var(--ink-3)', height: '100%' }} title={`IN: ${b.in}`} />
              {wNight > 0 && <div style={{ position: 'absolute', left: `${Math.min(96, wNight)}%`, top: 0, bottom: 0, width: 2.5, background: 'var(--accent)' }} title={`Night: ${b.night}`} />}
            </div>
            <span className="num mono small" style={{ textAlign: 'right', fontWeight: 600 }}>{fmtNum(b.total)}</span>
          </div>
        );
      })}
      <div className="row small muted" style={{ gap: 12, fontSize: 11 }}>
        <span>■ out</span><span>■ in</span><span style={{ color: 'var(--accent-ink)' }}>| night records, on same scale</span>
      </div>
    </div>
  );
}

export function V5Question({ caseId, files, subjects, tool }: Ctx & { tool: string }) {
  useLang();
  const eff = tool === 'unusual' ? 'patterns' : tool === 'calls' ? 'contacts' : tool;
  const meta = QUESTIONS.find((x) => x.tool === eff);
  const [ex, setEx] = useState(false);
  const cross = eff === 'relay' || eff === 'silence' || eff === 'overlap' || eff === 'territory';
  if (eff === 'locations') return <V5Map caseId={caseId} files={files} subjects={subjects} />;
  return (
    <AnalyseFrame>
      <PageHead
        title={tool === 'calls' ? t('aq.calls') : tool === 'unusual' ? t('aq.unusual') : meta ? t(meta.q) : eff}
        sub={cross ? t(`sub.${eff}` as Key) : undefined}
        back={{ to: `/cases/${caseId}/analysis${location.search}`, label: t('an.title') }}
        actions={
          <MarginHeaderActions
            extra={
              <Button icon={<Lightbulb size={16} />} aria-expanded={ex} onClick={() => setEx(!ex)}>
                {t('ex.button')}
              </Button>
            }
          />
        }
      />
      <ScopeBar files={files} subjects={subjects} showSubject={!cross} />
      {ex && <ExplainPanel caseId={caseId} view={eff} onClose={() => setEx(false)} />}
      {eff === 'contacts' ? <Contacts caseId={caseId} files={files} />
        : eff === 'common' ? <Common caseId={caseId} files={files} subjects={subjects} />
          : eff === 'devices' ? <Devices caseId={caseId} files={files} />
            : eff === 'night' ? <Night caseId={caseId} files={files} />
              : eff === 'ipdr' ? <Ipdr caseId={caseId} files={files} />
                : eff === 'colocation' ? <Colocation caseId={caseId} files={files} />
                  : eff === 'patterns' ? <Patterns caseId={caseId} files={files} />
                    : eff === 'relay' ? <RelayView caseId={caseId} files={files} subjects={subjects} />
                      : eff === 'silence' ? <SilenceView caseId={caseId} files={files} subjects={subjects} />
                        : eff === 'overlap' ? <OverlapView caseId={caseId} files={files} subjects={subjects} />
                          : eff === 'territory' ? <TerritoryView caseId={caseId} files={files} subjects={subjects} />
                            : <Empty text={t('an.noTool')} />}
    </AnalyseFrame>
  );
}

type Expl = { how: string; answer: string; facts: { text: string; cite: { file_id: string; file: string; line: number | null } }[] };

/** Explain: how to read this view, then its main facts, each cited. Written from the result by templates. */
export function ExplainPanel({ caseId, view, onClose }: { caseId: string; view: string; onClose: () => void }) {
  useLang();
  const body = useBody();
  const q = useQuery({ queryKey: [caseId, 'explain', view, body, getLang()], queryFn: () => v5.explain<Expl>(caseId, view, body, getLang()) });
  return (
    <>
      {(
        <aside className="explain panel" role="region" aria-label={t('ex.title')} aria-live="polite">
          <div className="row" style={{ justifyContent: 'space-between' }}><h2>{t('ex.title')}</h2><Button small kind="text" onClick={onClose}>{t('ex.close')}</Button></div>
          {q.isLoading ? <Skeleton lines={3} /> : q.error || !q.data ? <ErrorState error={q.error} retry={() => q.refetch()} /> : (
            <>
              <p className="small muted">{q.data.how}</p>
              <p><strong>{q.data.answer}</strong></p>
              {q.data.facts.length > 0 && <ol className="facts">{q.data.facts.map((f, i) => <li key={i}>{f.text} <Link className="cite" to={`/cases/${caseId}/records?files=${encodeURIComponent(f.cite.file_id)}${f.cite.line ? `&line=${f.cite.line}` : ''}`}><span data-data>{f.cite.file}</span>{f.cite.line ? `, ${t('rec.line')} ${f.cite.line}` : ''}</Link></li>)}</ol>}
              <p className="small muted">{t('ex.note')}</p>
            </>
          )}
        </aside>
      )}
    </>
  );
}

type Moment = { a: string; b: string; cell: string; at_a: string; at_b: string; minutes: number; cite_a: Cite; cite_b: Cite };
function Colocation({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const q = useRun<AnalysisResult & { pairs: { a: string; b: string; moments: number }[]; moments: Moment[] }>(caseId, 'colocation');
  const nm = names(files);
  return (
    <Result q={q} empty="an.empty.colocation">{(d) => (
      <>
        <div className="tablewrap"><table><thead><tr><th>{t('co.a')}</th><th>{t('co.b')}</th><th>{t('loc.cell')}</th><th>{t('co.at')}</th><th className="num">{t('co.minutes')}</th><th>{t('an.source')}</th></tr></thead>
          <tbody>{d.moments.map((m, i) => (
            <tr
              key={i}
              data-anik-ref={`tower:${m.cell}`}
              data-anik-label={`${m.a} & ${m.b} @ ${m.cell}`}
              {...annotatableProps({
                kind: 'row',
                selectorKey: `coloc:${m.a}:${m.b}:${m.cell}:${m.at_a}`,
                label: `${m.a} & ${m.b} @ ${m.cell} (${fmtTs(m.at_a)})`,
                citations: citesToCitations([m.cite_a, m.cite_b]),
              })}
            >
              <td className="mono">{m.a}</td><td className="mono">{m.b}</td><td className="mono">{m.cell}</td><td className="small">{fmtTs(m.at_a)}</td><td className="num">{m.minutes}</td>
              <td><CiteLink c={m.cite_a} names={nm} caseId={caseId} /> <CiteLink c={m.cite_b} names={nm} caseId={caseId} /></td>
            </tr>
          ))}</tbody></table></div>
        <p className="small muted">{t('co.caveat')}</p>
      </>
    )}</Result>
  );
}

type Pat = { rule: string; number: string; other?: string; day?: string; to?: string; from?: string; hours?: number; events?: number; median?: number; cite?: Cite };
function Patterns({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const q = useRun<AnalysisResult & { patterns: Pat[] }>(caseId, 'patterns');
  const nm = names(files);
  const say = (p: Pat) => t(`pt.${p.rule}` as Key, { number: p.number, other: p.other ?? '', day: p.day ?? '', to: fmtTs(p.to ?? ''), from: fmtTs(p.from ?? ''), hours: p.hours ?? 0, events: p.events ?? 0, median: p.median ?? 0 });
  return (
    <Result q={q} empty="an.empty.patterns">{(d) => (
      <ul className="list-ruled">
        {d.patterns.slice(0, 100).map((p, i) => (
          <li
            key={i}
            className="item"
            {...annotatableProps({
              kind: 'row',
              selectorKey: `pattern:${p.rule}:${p.number}:${i}`,
              label: say(p),
              citations: citesToCitations([p.cite]),
            })}
          >
            <span className="grow">{say(p)}</span>
            {p.cite && <CiteLink c={p.cite} names={nm} caseId={caseId} />}
          </li>
        ))}
      </ul>
    )}</Result>
  );
}

function useRun<T = AnalysisResult>(caseId: string, name: string, extra: Record<string, unknown> = {}, enabled = true) {
  const body = { ...useBody(), ...extra };
  return useQuery({ queryKey: [caseId, 'v5an', name, body], queryFn: () => v5.analyse<T>(caseId, name, body), enabled });
}

function Result<T extends AnalysisResult>({ q, children, empty }: { q: ReturnType<typeof useRun<T>>; children: (d: T) => React.ReactNode; empty: Key }) {
  if (q.isLoading) return <Skeleton />;
  if (q.error || !q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const d = q.data;
  return (
    <section style={{ marginTop: 12 }}>
      <p><strong>{headline(d.headline) || ''}</strong></p>
      {d.rows === 0 ? <Empty text={t(empty)} /> : children(d)}
      <UsedFiles used={d.files_used} />
      {d.ms != null && <p className="small muted">{t('an.ms', { ms: d.ms })}</p>}
    </section>
  );
}

type Contact = { number: string; events: number; calls: number; sms: number; seconds: number; in: number; out: number; night: number; first: string; last: string; cite_first: Cite; cite_last: Cite; subjects: number };

function Contacts({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const s = useScope();
  const rawTab = s.sp.get('tab');
  const tab: 'list' | 'graph' | 'ratio' | 'patterns' =
    rawTab === 'graph' || rawTab === 'ratio' || rawTab === 'patterns' ? rawTab : 'list';
  const setTab = (k: 'list' | 'graph' | 'ratio' | 'patterns') => s.set('tab', k === 'list' ? null : k);
  const q = useRun<AnalysisResult & { contacts: Contact[] }>(caseId, 'contacts');
  const g = useRun<AnalysisResult & { nodes: { id: string; subject: boolean; degree: number }[]; edges: { from: string; to: string; events: number }[] }>(caseId, 'network', s.subject ? { subjects: [s.subject] } : {}, tab === 'graph');
  const r = useRun<AnalysisResult & { numbers: { number: string; in: number; out: number; total: number; out_share: number; cite?: Cite | null }[] }>(caseId, 'ratio', {}, tab === 'ratio');
  const p = useRun<AnalysisResult & { patterns: Record<string, unknown>[] }>(caseId, 'patterns', {}, tab === 'patterns');
  const nm = names(files);
  const citeByNum = useMemo(
    () => new Map((q.data?.contacts || []).map((c) => [c.number, [c.cite_first, c.cite_last]])),
    [q.data?.contacts],
  );
  return (
    <>
      <div className="seg" role="tablist" style={{ marginTop: 8 }}>
        {(['list', 'graph', 'ratio', 'patterns'] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t(`ct.${k}` as Key)}</button>)}
      </div>
      {tab === 'list' && <Result q={q} empty="an.empty.contacts">{(d) => (
        <div className="tablewrap"><table><thead><tr><th>{t('ct.number')}</th><th className="num">{t('ct.events')}</th><th className="num">{t('ct.calls')}</th><th className="num">{t('ct.sms')}</th><th className="num">{t('ct.time')}</th><th className="num">{t('ct.inout')}</th><th className="num">{t('ct.night')}</th><th>{t('ct.first')}</th><th>{t('ct.last')}</th></tr></thead>
          <tbody>{d.contacts.map((c) => (
            <tr
              key={c.number}
              {...annotatableProps({
                kind: 'row',
                selectorKey: `contact:${s.subject || 'all'}:${c.number}`,
                label: `${s.subject ? `${s.subject} -> ` : ''}${c.number} · ${c.events}`,
                citations: citesToCitations([c.cite_first, c.cite_last]),
              })}
            >
              <td className="mono">{c.number}</td><td className="num">{c.events}</td><td className="num">{c.calls}</td><td className="num">{c.sms}</td><td className="num">{fmtDur(c.seconds)}</td><td className="num">{c.in}:{c.out}</td><td className="num">{c.night}</td>
              <td><span className="small">{fmtTs(c.first)}</span><br /><CiteLink c={c.cite_first} names={nm} caseId={caseId} /></td><td><span className="small">{fmtTs(c.last)}</span><br /><CiteLink c={c.cite_last} names={nm} caseId={caseId} /></td>
            </tr>
          ))}</tbody></table></div>
      )}</Result>}
      {tab === 'graph' && <Result q={g} empty="an.empty.contacts">{(d) => (
        <NetworkGraph
          height={520}
          onSelect={() => undefined}
          nodes={d.nodes.map((n) => ({ id: n.id, label: n.id, kind: n.subject ? 'subject' : n.degree > 1 ? 'shared' : 'other', count: n.degree }))}
          edges={d.edges.map((e) => ({ from: e.from, to: e.to, count: e.events }))}
          annotatableNode={(n) => ({
            kind: 'chart-mark',
            selectorKey: `graph-node:${s.subject || 'all'}:${n.id}`,
            label: `${n.label} (${n.count})`,
            citations: citesToCitations(citeByNum.get(n.id) || []),
          })}
        />
      )}</Result>}
      {tab === 'ratio' && <Result q={r} empty="an.empty.contacts">{(d) => (
        <div className="tablewrap"><table><thead><tr><th>{t('ct.number')}</th><th className="num">{t('dir.IN')}</th><th className="num">{t('dir.OUT')}</th><th className="num">{t('ct.outShare')}</th></tr></thead>
          <tbody>{d.numbers.map((n) => (
            <tr
              key={n.number}
              data-anik-ref={`num:${n.number.replace(/\D/g, '')}`}
              data-anik-label={`${n.number} (${n.total})`}
              {...annotatableProps({
                kind: 'row',
                selectorKey: `contact-ratio:${s.subject || 'all'}:${n.number}`,
                label: `${n.number} · ${n.in}:${n.out} (${Math.round(100 * (n.out_share || 0))}%)`,
                citations: citesToCitations([n.cite]),
              })}
            >
              <td className="mono">{n.number}</td><td className="num">{n.in}</td><td className="num">{n.out}</td><td className="num">{Math.round(100 * (n.out_share || 0))}%</td>
            </tr>
          ))}</tbody></table></div>
      )}</Result>}
      {tab === 'patterns' && <Result q={p} empty="an.empty.patterns">{(d) => (
        <ul>{d.patterns.map((x, i) => (
          <li
            key={i}
            {...annotatableProps({
              kind: 'row',
              selectorKey: `contact-pat:${s.subject || 'all'}:${String(x.rule)}:${String(x.number ?? i)}`,
              label: t(`pt.${String(x.rule)}` as Key, Object.fromEntries(Object.entries(x).filter(([, v]) => typeof v !== 'object').map(([k, v]) => [k, k === 'from' || k === 'to' ? fmtTs(v) : String(v)]))),
              citations: citesToCitations([x.cite as Cite]),
            })}
          >
            {t(`pt.${String(x.rule)}` as Key, Object.fromEntries(Object.entries(x).filter(([, v]) => typeof v !== 'object').map(([k, v]) => [k, k === 'from' || k === 'to' ? fmtTs(v) : String(v)])))} <CiteLink c={x.cite as Cite} names={nm} caseId={caseId} />
          </li>
        ))}</ul>
      )}</Result>}
    </>
  );
}

function Common({ caseId, files, subjects }: Ctx) {
  useLang();
  const s = useScope();
  const rawPick = s.sp.get('subjects') || '';
  const pick = useMemo(() => (rawPick ? rawPick.split(',').filter(Boolean) : []), [rawPick]);
  const togglePick = (val: string) => {
    const next = pick.includes(val) ? pick.filter((y) => y !== val) : [...pick, val];
    s.set('subjects', next.length ? next.join(',') : null);
  };
  const q = useRun<AnalysisResult & { numbers: { number: string; subjects: number; who: string[]; events: number; per_subject: Record<string, number>; first: string; cite: Cite }[]; subjects: string[] }>(caseId, 'common', pick.length ? { subjects: pick } : {});
  const nm = names(files);
  return (
    <>
      <fieldset className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 8, border: 0, padding: 0 }}>
        <legend className="small">{t('cm.pick')}</legend>
        {subjects.map((x) => <label key={x.value} className="check small"><input type="checkbox" checked={pick.includes(x.value)} onChange={() => togglePick(x.value)} /> <span className="mono">{x.value}</span></label>)}
      </fieldset>
      <Result q={q} empty="an.empty.common">{(d) => (
        <div className="tablewrap"><table><thead><tr><th>{t('ct.number')}</th><th className="num">{t('cm.subjects')}</th><th>{t('cm.who')}</th><th className="num">{t('ct.events')}</th><th>{t('ct.first')}</th></tr></thead>
          <tbody>{d.numbers.map((n) => (
            <tr
              key={n.number}
              data-anik-ref={`num:${n.number.replace(/\D/g, '')}`}
              data-anik-label={`${n.number} (${n.events})`}
              {...annotatableProps({
                kind: 'row',
                selectorKey: `common:${n.number}`,
                label: `${n.number} (${n.subjects}, ${n.events})`,
                citations: citesToCitations([n.cite]),
              })}
            >
              <td className="mono">{n.number}</td><td className="num">{n.subjects}</td><td className="mono small">{n.who.map((w) => `${w} (${n.per_subject[w] ?? ''})`).join(', ')}</td><td className="num">{n.events}</td><td><span className="small">{fmtTs(n.first)}</span><br /><CiteLink c={n.cite} names={nm} caseId={caseId} /></td>
            </tr>
          ))}</tbody></table></div>
      )}</Result>
    </>
  );
}

type Point = { at: string; cell: string; lat: number | null; lon: number | null; place: string | null; number: string; cite: Cite; service: string; other: string | null; azimuth?: number | null };
type SeqStop = { cell: string; first: string; last: string; events: number; lat: number | null; lon: number | null; place: string | null; azimuth?: number | null; cite: Cite };
type TowerSum = { cell: string; place: string | null; lat: number | null; lon: number | null; azimuth?: number | null; events: number; night: number; day: number; first: string | null; last: string | null; cite?: Cite | null };
type CovItem = { value: string; label: string; days: number; total_days: number; pct_cell: number; events: number };
type LocData = AnalysisResult & {
  points: Point[]; sequence: SeqStop[]; seq_total?: number; placed: number; unknown_count?: number;
  towers_summary?: TowerSum[]; usual_night?: TowerSum[]; usual_day?: TowerSum[];
  notable_days?: { day: string; towers: number; events: number }[]; coverage?: CovItem[];
  span?: { first: string | null; last: string | null };
};

export function V5Map({ caseId, files, subjects }: { caseId: string; files: V5File[]; subjects: { value: string; label: string; kind?: string }[] }) {
  useLang();
  const s = useScope();
  const numSubjects = useMemo(() => subjects.filter((x) => !x.kind || x.kind === 'number'), [subjects]);
  const firstSub = useMemo(() => (numSubjects[0] || subjects[0])?.value || '', [numSubjects, subjects]);
  const subject = numSubjects.length ? (s.subject || firstSub) : s.subject;
  const compare = s.sp.get('compare') || '';
  const from = s.sp.get('from') || '';
  const to = s.sp.get('to') || '';
  const [cur, setCur] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [how, setHow] = useState(false);

  const scopeBody = useMemo(() => {
    const b: Record<string, unknown> = {};
    if (subject) b.subject = subject;
    if (s.files.length) b.files = s.files;
    if (from) b.from = from;
    if (to) b.to = to;
    return b;
  }, [subject, s.files, from, to]);

  const cmpBody = useMemo(() => ({ ...scopeBody, subject: compare }), [scopeBody, compare]);
  const q = useQuery({ queryKey: [caseId, 'v5', 'locations', scopeBody], queryFn: () => v5.analyse<LocData>(caseId, 'locations', scopeBody) });
  const cq = useQuery({ queryKey: [caseId, 'v5', 'locations-cmp', cmpBody], queryFn: () => v5.analyse<LocData>(caseId, 'locations', cmpBody), enabled: !!compare && compare !== subject });
  const col = useQuery({
    queryKey: [caseId, 'v5', 'loc-coloc', subject, compare, from, to],
    queryFn: () => v5.analyse<AnalysisResult & { moments: { cell: string; a: string; b: string; at_a: string; minutes: number }[] }>(caseId, 'colocation', { subjects: [subject, compare], ...(from ? { from } : {}), ...(to ? { to } : {}) }),
    enabled: !!subject && !!compare && compare !== subject,
  });

  const nm = names(files);
  const seq = q.data?.sequence || [];
  const placed = useMemo(() => seq.filter((x) => x.lat != null && x.lon != null), [seq]);
  const stops = useMemo(
    () => (subject ? placed.slice(0, 200).map((x, i) => ({ n: i + 1, lat: x.lat!, lon: x.lon!, label: `${fmtTs(x.first)} ${x.place || x.cell}`, cell: x.cell, cite: x.cite })) : []),
    [placed, subject],
  );

  const cmpSeq = cq.data?.sequence || [];
  const cmpPlaced = useMemo(() => cmpSeq.filter((x) => x.lat != null && x.lon != null), [cmpSeq]);
  const cmpStops = useMemo(() => cmpPlaced.slice(0, 200).map((x, i) => ({ n: i + 1, lat: x.lat!, lon: x.lon!, label: `${fmtTs(x.first)} ${x.place || x.cell}`, cell: x.cell, cite: x.cite })), [cmpPlaced]);

  const towers = useMemo(() => {
    const m = new Map<string, { cell_id: string; area: string; lat: number; lon: number; azimuth?: number; beamwidth?: number; radius?: number; cite?: Cite | null }>();
    for (const x of q.data?.towers_summary || []) {
      if (x.lat != null && x.lon != null && !m.has(x.cell)) {
        m.set(x.cell, { cell_id: x.cell, area: x.place || x.cell, lat: x.lat, lon: x.lon, azimuth: x.azimuth ?? undefined, beamwidth: x.azimuth != null ? 120 : 360, radius: x.azimuth != null ? 650 : 450, cite: x.cite });
      }
    }
    for (const x of [...placed, ...cmpPlaced]) {
      if (!m.has(x.cell)) m.set(x.cell, { cell_id: x.cell, area: x.place || x.cell, lat: x.lat!, lon: x.lon!, azimuth: x.azimuth ?? undefined, beamwidth: x.azimuth != null ? 120 : 360, radius: x.azimuth != null ? 650 : 450, cite: x.cite });
    }
    return [...m.values()];
  }, [q.data?.towers_summary, placed, cmpPlaced]);

  const rings = useMemo(() => {
    const byCell = new Map(towers.map((tw) => [tw.cell_id, tw]));
    return (col.data?.moments || []).map((m) => byCell.get(m.cell)).filter((x): x is NonNullable<typeof x> => !!x).map((x) => ({ lat: x.lat, lon: x.lon }));
  }, [col.data, towers]);

  const activeStop = cur != null ? placed[cur - 1] : undefined;
  const movers = useMemo(() => {
    const out: { id: string; lat: number; lon: number; label: string; tone: 'ink' | 'accent' }[] = [];
    if (activeStop && activeStop.lat != null && activeStop.lon != null) {
      out.push({ id: 'subj-a', lat: activeStop.lat, lon: activeStop.lon, label: `${subject} (${activeStop.place || activeStop.cell})`, tone: 'accent' });
      if (cmpPlaced.length) {
        const atMs = Date.parse(activeStop.first.replace(' ', 'T'));
        const near = cmpPlaced.reduce((best, x) => (Math.abs(Date.parse(x.first.replace(' ', 'T')) - atMs) < Math.abs(Date.parse(best.first.replace(' ', 'T')) - atMs) ? x : best), cmpPlaced[0]);
        if (near.lat != null && near.lon != null) out.push({ id: 'subj-b', lat: near.lat, lon: near.lon, label: `${compare} (${near.place || near.cell})`, tone: 'ink' });
      }
    }
    return out;
  }, [activeStop, cmpPlaced, subject, compare]);

  useEffect(() => {
    if (!playing || !stops.length) return;
    const id = setInterval(() => {
      setCur((c) => {
        const next = (c ?? 0) + 1;
        if (next > stops.length) { setPlaying(false); return c; }
        return next;
      });
    }, 950);
    return () => clearInterval(id);
  }, [playing, stops.length]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || !stops.length) return;
      if (e.key === 'ArrowRight') setCur((c) => Math.min(stops.length, (c ?? 0) + 1));
      if (e.key === 'ArrowLeft') setCur((c) => Math.max(1, (c ?? 2) - 1));
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [stops.length]);

  const seqTotal = q.data?.seq_total ?? seq.length;
  const pickRange = (dFrom: string | null, dTo: string | null) => {
    setPlaying(false);
    setCur(null);
    s.setMany({ from: dFrom, to: dTo });
  };

  return (
    <AnalyseFrame>
      <PageHead
        title={t('loc.mapTitle')}
        sub={subject ? t('loc.mapSub', { subject }) : t('loc.mapSubNone')}
        actions={
          <MarginHeaderActions
            extra={
              <>
                <Button kind="text" onClick={() => setHow(true)}>{t('loc.how')}</Button>
                <Button icon={<Download size={16} />} disabled={!seq.length} onClick={() => downloadText(`${caseId}-stops-${subject || 'all'}.csv`, toCsv(['Stop', 'Cell', 'Area', 'First', 'Last', 'Events'], seq.map((x, i) => [i + 1, x.cell, x.place || '', fmtTs(x.first), fmtTs(x.last), x.events])))}>{t('loc.exportStops')}</Button>
                <Button icon={<Printer size={16} />} onClick={() => window.print()}>{t('loc.exportMap')}</Button>
              </>
            }
          />
        }
      />

      <div className="filterbar row" style={{ gap: 10, marginBottom: 10 }}>
        {subjects.length > 0 && (
          <>
            <label className="row small" style={{ gap: 6 }}>{t('scope.subject')}
              <select className="input" style={{ width: 'auto', minWidth: 180 }} value={subject} onChange={(e) => { const nxt = e.target.value || null; setPlaying(false); setCur(null); s.setMany({ subject: nxt, ...(nxt && nxt === compare ? { compare: null } : {}) }); }}>
                {subjects.map((x) => <option key={x.value} value={x.value}>{x.value}{x.label ? ` (${x.label})` : ''}</option>)}
              </select>
            </label>
            <label className="row small" style={{ gap: 6 }}>{t('loc.compare')}
              <select className="input" style={{ width: 'auto', minWidth: 160 }} value={compare} onChange={(e) => { setPlaying(false); s.set('compare', e.target.value || null); }}>
                <option value="">{t('loc.noCompare')}</option>
                {subjects.filter((x) => x.value !== subject).map((x) => <option key={x.value} value={x.value}>{x.value}{x.label ? ` (${x.label})` : ''}</option>)}
              </select>
            </label>
          </>
        )}
        <label className="row small" style={{ gap: 6 }}>{t('loc.from')}
          <input className="input" type="date" value={from} onChange={(e) => { setPlaying(false); setCur(null); s.set('from', e.target.value || null); }} />
        </label>
        <label className="row small" style={{ gap: 6 }}>{t('loc.to')}
          <input className="input" type="date" value={to} onChange={(e) => { setPlaying(false); setCur(null); s.set('to', e.target.value || null); }} />
        </label>
        {(from || to) && <button type="button" className="chip" onClick={() => pickRange(null, null)}>{t('loc.fullRange')}</button>}
        {q.data?.notable_days?.slice(0, 2).map((nd) => (
          <button key={nd.day} type="button" className={`chip ${from === nd.day && to === nd.day ? 'on' : ''}`} onClick={() => pickRange(nd.day, nd.day)}>
            {t('loc.mostMovement', { day: fmtTs(`${nd.day} 00:00:00`).slice(0, 10) })} ({nd.towers})
          </button>
        ))}
      </div>

      {q.isLoading ? <Skeleton />
        : q.error ? <ErrorState error={q.error} retry={() => q.refetch()} />
          : !q.data ? null
            : (
              <>
                {q.data.span?.first && (
                  <div className="row" style={{ gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
                    <span className="tag">{fmtTs(q.data.span.first)} to {fmtTs(q.data.span.last)}</span>
                    <span className="tag">{fmtNum(q.data.rows)} records across {fmtNum((q.data.towers_summary || []).length)} towers</span>
                    {compare && compare !== subject && (
                      <span className="tag acc">{t('loc.colocations', { n: fmtNum((col.data?.moments || []).length) })}</span>
                    )}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 330px', gap: 16, alignItems: 'start' }}>
                  <div>
                    {towers.length > 0 ? (
                      <Suspense fallback={<Skeleton />}>
                        <MapView
                          height={480}
                          towers={towers}
                          stops={stops}
                          compare={cmpStops}
                          rings={rings}
                          movers={movers}
                          labels={towers.length <= 30}
                          current={cur ?? undefined}
                          highlight={activeStop?.cell}
                          onStop={(n) => { setPlaying(false); setCur(n); }}
                          onTower={(cellId) => { const idx = placed.findIndex((p) => p.cell === cellId); if (idx >= 0) { setPlaying(false); setCur(idx + 1); } }}
                        />
                      </Suspense>
                    ) : (
                      <div className="panel" style={{ padding: 28 }}>
                        <Empty text={t('loc.noStopsWindow')} />
                        {q.data.unknown_count ? <p className="small muted" style={{ marginTop: 8 }}>{t('loc.unknown', { n: q.data.unknown_count })} <Link to="/reference/towers">{t('loc.importTowers')}</Link></p> : null}
                      </div>
                    )}

                    {stops.length > 0 && (
                      <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                        <Button small icon={playing ? <Pause size={14} /> : <Play size={14} />} onClick={() => { if (!playing && (cur == null || cur >= stops.length)) setCur(1); setPlaying(!playing); }}>{playing ? t('loc.pause') : t('loc.play')}</Button>
                        <Button small disabled={(cur ?? 1) <= 1} onClick={() => { setPlaying(false); setCur((c) => Math.max(1, (c ?? 2) - 1)); }}>{t('loc.prevStop')}</Button>
                        <Button small disabled={(cur ?? 0) >= stops.length} onClick={() => { setPlaying(false); setCur((c) => Math.min(stops.length, (c ?? 0) + 1)); }}>{t('loc.nextStop')}</Button>
                        <span className="small muted">{cur != null ? `${t('loc.stopNum', { n: cur, total: stops.length })}${activeStop ? ` · ${activeStop.place || activeStop.cell}` : ''}` : t('loc.keysHint')}</span>
                      </div>
                    )}
                  </div>

                  <aside style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="panel" style={{ padding: 14 }}>
                      <div className="row-between" style={{ marginBottom: 8 }}>
                        <strong>{subject ? t('loc.stops') : t('loc.topTowers')}</strong>
                        <span className="small muted mono">{fmtNum(subject ? placed.length : towers.length)}</span>
                      </div>
                      {subject ? (
                        placed.length === 0 ? (
                          <p className="small muted">{t('loc.noStopsWindow')}</p>
                        ) : (
                          <>
                            {seqTotal > stops.length && (
                              <p className="small muted" style={{ margin: '0 0 8px' }}>{t('loc.truncatedHint', { shown: stops.length, total: fmtNum(seqTotal) })}</p>
                            )}
                            <div className="list-ruled" style={{ maxHeight: 270, overflow: 'auto' }}>
                              {placed.slice(0, 200).map((x, i) => {
                                const n = i + 1;
                                const active = cur === n;
                                return (
                                  <button key={`${x.cell}-${x.first}-${i}`} type="button" onClick={() => { setPlaying(false); setCur(n); }}
                                    data-anik-ref={`tower:${x.cell}`}
                                    data-anik-label={`#${n} ${x.place || x.cell}`}
                                    {...annotatableProps({
                                      kind: 'tower',
                                      selectorKey: `stop:${subject}:${x.cell}:${n}`,
                                      label: `#${n} ${x.place || x.cell} (${fmtTs(x.first)})`,
                                      citations: citesToCitations([x.cite]),
                                    })}
                                    style={{ display: 'flex', width: '100%', textAlign: 'left', gap: 10, padding: '8px 6px', border: 0, borderBottom: '1px solid var(--border)', background: active ? 'var(--surface-2)' : 'transparent', cursor: 'pointer', borderRadius: 6 }}>
                                    <span className="mono small" style={{ minWidth: 24, fontWeight: active ? 700 : 500, color: active ? 'var(--accent-ink)' : undefined }}>{n}</span>
                                    <span style={{ minWidth: 0, flex: 1 }}>
                                      <span className="small" style={{ display: 'block', fontWeight: active ? 600 : 500 }}>{x.place || x.cell}</span>
                                      <span className="small muted">{fmtTs(x.first)} · {fmtNum(x.events)}</span>
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        )
                      ) : (
                        <div className="list-ruled" style={{ maxHeight: 270, overflow: 'auto' }}>
                          {(q.data.towers_summary || []).slice(0, 40).map((tw) => (
                            <div
                              key={tw.cell}
                              style={{ padding: '8px 4px', borderBottom: '1px solid var(--border)' }}
                              data-anik-ref={`tower:${tw.cell}`}
                              data-anik-label={`${tw.place || tw.cell} (${tw.cell})`}
                              {...annotatableProps({
                                kind: 'tower',
                                selectorKey: `tower:${tw.cell}`,
                                label: `${tw.place || tw.cell} (${tw.cell}) · ${fmtNum(tw.events)}`,
                                citations: citesToCitations([tw.cite]),
                              })}
                            >
                              <div className="row-between"><span className="small"><strong>{tw.place || tw.cell}</strong></span><span className="mono small">{fmtNum(tw.events)}</span></div>
                              {tw.place && tw.place !== tw.cell && <div className="small mono muted">{tw.cell}</div>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {(q.data.coverage?.length || 0) > 0 && (
                      <div className="panel" style={{ padding: 14 }}>
                        <strong style={{ display: 'block', marginBottom: 8 }}>{t('loc.coverage')}</strong>
                        <div style={{ display: 'grid', gap: 8 }}>
                          {q.data.coverage!.map((c) => (
                            <div
                              key={c.value}
                              {...annotatableProps({
                                kind: 'chart-mark',
                                selectorKey: `coverage:${c.value}`,
                                label: `${c.label} (${c.days}/${c.total_days}d · ${c.pct_cell}%)`,
                              })}
                            >
                              <div className="row-between small">
                                <span style={{ fontWeight: c.value === subject ? 700 : 500 }}>{c.label}</span>
                                <span className="muted">{c.days}/{c.total_days} d · {c.pct_cell}%</span>
                              </div>
                              <div style={{ height: 5, borderRadius: 99, background: 'var(--surface-2)', overflow: 'hidden', marginTop: 3 }}>
                                <div style={{ height: '100%', width: `${Math.min(100, c.pct_cell)}%`, background: c.value === subject ? 'var(--accent)' : 'var(--ink)' }} />
                              </div>
                            </div>
                          ))}
                        </div>
                        {compare && col.data && <p className="small" style={{ margin: '10px 0 0' }}>{t('loc.colocations', { n: col.data.moments.length })}</p>}
                        {q.data.unknown_count ? <p className="small muted" style={{ margin: '8px 0 0' }}>{t('loc.unknown', { n: q.data.unknown_count })} <Link to="/reference/towers">{t('loc.importTowers')}</Link></p> : null}
                      </div>
                    )}

                    {((q.data.usual_night?.length || 0) > 0 || (q.data.usual_day?.length || 0) > 0) && (
                      <div className="panel" style={{ padding: 14 }}>
                        <strong style={{ display: 'block', marginBottom: 6 }}>{t('loc.usualTowers')}</strong>
                        <div className="small" style={{ display: 'grid', gap: 6 }}>
                          <div>
                            <span className="muted">{t('loc.usualNight')}: </span>
                            <span>{q.data.usual_night?.length ? q.data.usual_night.map((x) => `${x.place || x.cell} (${fmtNum(x.night)})`).join(', ') : 'none'}</span>
                          </div>
                          <div>
                            <span className="muted">{t('loc.usualDay')}: </span>
                            <span>{q.data.usual_day?.length ? q.data.usual_day.map((x) => `${x.place || x.cell} (${fmtNum(x.day)})`).join(', ') : 'none'}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </aside>
                </div>

                {seq.length > 0 && (
                  <>
                    <h3 style={{ marginTop: 20 }}>{t('loc.sequence')}</h3>
                    <div className="tablewrap">
                      <table>
                        <thead><tr><th>#</th><th>{t('loc.cell')}</th><th>{t('loc.place')}</th><th>{t('ct.first')}</th><th>{t('ct.last')}</th><th className="num">{t('ct.events')}</th><th>{t('an.source')}</th></tr></thead>
                        <tbody>{seq.slice(0, 300).map((x, i) => (
                          <tr
                            key={i}
                            onClick={() => { if (x.lat != null) { const idx = placed.indexOf(x); if (idx >= 0) { setPlaying(false); setCur(idx + 1); } } }}
                            style={{ cursor: x.lat != null ? 'pointer' : 'default' }}
                            {...annotatableProps({
                              kind: 'tower',
                              selectorKey: `loc-seq:${subject || 'all'}:${x.cell}:${x.first}`,
                              label: `#${i + 1} ${x.place || x.cell} (${fmtTs(x.first)})`,
                              citations: citesToCitations([x.cite]),
                            })}
                          >
                            <td>{i + 1}</td>
                            <td className="mono">{x.cell}</td>
                            <td className="small">{x.lat == null ? (x.place ? `${x.place} (${t('loc.posUnknown')})` : t('loc.posUnknown')) : x.place || ''}</td>
                            <td className="small nowrap">{fmtTs(x.first)}</td>
                            <td className="small nowrap">{fmtTs(x.last)}</td>
                            <td className="num">{fmtNum(x.events)}</td>
                            <td><CiteLink c={x.cite} names={nm} caseId={caseId} /></td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  </>
                )}
                <UsedFiles used={q.data.files_used} />
              </>
            )}

      {how && (
        <SidePanel title={t('loc.how')} onClose={() => setHow(false)}>
          <p>{t('loc.howBody1')}</p>
          <p>{t('loc.howBody2')}</p>
        </SidePanel>
      )}
    </AnalyseFrame>
  );
}

type DevRow = { number: string; imei: string; events: number; first: string; last: string; cite_first: Cite };
function Devices({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const q = useRun<AnalysisResult & { handset_changes: { number: string; imeis: DevRow[] }[]; sim_changes: { imei: string; numbers: DevRow[] }[] }>(caseId, 'devices');
  const nm = names(files);
  const list = (rows: DevRow[], key: 'imei' | 'number') => (
    <ol className="small">
      {rows.map((r) => (
        <li
          key={r[key]}
          data-anik-ref={key === 'imei' ? `imei:${r.imei}` : `num:${r.number.replace(/\D/g, '')}`}
          data-anik-label={r[key]}
          {...annotatableProps({
            kind: 'row',
            selectorKey: `dev:${key}:${r.number}:${r.imei}:${r.first}`,
            label: `${r[key]} · ${t('dv.events', { n: r.events })}`,
            citations: citesToCitations([r.cite_first]),
          })}
        >
          <span className="mono">{r[key]}</span> · {t('range', { a: fmtTs(r.first), b: fmtTs(r.last) })} · {t('dv.events', { n: r.events })} <CiteLink c={r.cite_first} names={nm} caseId={caseId} />
        </li>
      ))}
    </ol>
  );
  return (
    <Result q={q} empty="an.empty.devices">{(d) => (
      <div className="row" style={{ alignItems: 'flex-start', gap: 24, flexWrap: 'wrap' }}>
        <section style={{ flex: 1, minWidth: 300 }}><h3>{t('dv.handset')}</h3>{d.handset_changes.length ? d.handset_changes.map((h) => <div key={h.number}><p className="mono"><strong>{h.number}</strong></p>{list(h.imeis, 'imei')}</div>) : <p className="muted">{t('dv.noneHandset')}</p>}</section>
        <section style={{ flex: 1, minWidth: 300 }}><h3>{t('dv.sim')}</h3>{d.sim_changes.length ? d.sim_changes.map((h) => <div key={h.imei}><p className="mono"><strong>{h.imei}</strong></p>{list(h.numbers, 'number')}</div>) : <p className="muted">{t('dv.noneSim')}</p>}</section>
      </div>
    )}</Result>
  );
}

function Night({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const s = useScope();
  const ns = s.sp.get('night_start') || '22', ne = s.sp.get('night_end') || '6';
  const q = useRun<AnalysisResult & { by_hour: { hour: number; events: number }[]; pairs: { subject: string; number: string; events: number; cite: Cite }[]; total: number }>(caseId, 'night');
  const nm = names(files);
  return (
    <>
      <div className="row small" style={{ gap: 8, marginTop: 8 }}>
        <label>{t('nt.from')} <input className="input" type="number" min={0} max={23} defaultValue={ns} onBlur={(e) => s.set('night_start', e.target.value)} style={{ width: 70 }} /></label>
        <label>{t('nt.to')} <input className="input" type="number" min={0} max={23} defaultValue={ne} onBlur={(e) => s.set('night_end', e.target.value)} style={{ width: 70 }} /></label>
      </div>
      <Result q={q} empty="an.empty.night">{(d) => {
        const max = Math.max(1, ...d.by_hour.map((h) => h.events));
        const night = (h: number) => (+ns > +ne ? h >= +ns || h < +ne : h >= +ns && h < +ne);
        return (
          <>
            <div role="img" aria-label={t('nt.chart')} style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 120, marginTop: 8 }}>
              {d.by_hour.map((h) => (
                <div
                  key={h.hour}
                  title={`${String(h.hour).padStart(2, '0')}:00 · ${h.events}`}
                  style={{ flex: 1, height: `${(100 * h.events) / max}%`, background: night(h.hour) ? 'var(--accent)' : 'var(--border-strong)' }}
                  data-anik-ref={`hour:${h.hour}`}
                  data-anik-label={`${String(h.hour).padStart(2, '0')}:00 (${h.events})`}
                  {...annotatableProps({
                    kind: 'chart-mark',
                    selectorKey: `night-hour:${s.subject || 'all'}:${h.hour}`,
                    label: `${String(h.hour).padStart(2, '0')}:00 · ${h.events}`,
                  })}
                />
              ))}
            </div>
            <p className="small muted">{t('nt.axis')}</p>
            <div className="tablewrap"><table><thead><tr><th>{t('nt.subject')}</th><th>{t('ct.number')}</th><th className="num">{t('ct.events')}</th><th>{t('an.source')}</th></tr></thead>
              <tbody>{d.pairs.map((p, i) => (
                <tr
                  key={i}
                  data-anik-ref={`num:${p.number.replace(/\D/g, '')}`}
                  data-anik-label={`${p.subject} -> ${p.number} (${p.events})`}
                  {...annotatableProps({
                    kind: 'row',
                    selectorKey: `night-pair:${p.subject}:${p.number}`,
                    label: `${p.subject} -> ${p.number} (${p.events})`,
                    citations: citesToCitations([p.cite]),
                  })}
                >
                  <td className="mono">{p.subject}</td><td className="mono">{p.number}</td><td className="num">{p.events}</td><td><CiteLink c={p.cite} names={nm} caseId={caseId} /></td>
                </tr>
              ))}</tbody></table></div>
          </>
        );
      }}</Result>
    </>
  );
}

type Session = { subscriber: string; imei: string; private_ip: string; private_port: number; public_port: number; start: string; end: string; dest_ip: string; dest_port: number; cite: Cite; port_unknown: boolean };
function Ipdr({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const [form, setForm] = useState({ ip: '', port: '', at: '', tol: '60' });
  const [ask, setAsk] = useState<Record<string, unknown> | null>(null);
  const lk = useRun<AnalysisResult & { sessions: Session[]; subscribers: string[]; possible: string[] }>(caseId, 'ipdr_lookup', ask || {}, !!ask);
  const cg = useRun<AnalysisResult & { shared: { ip: string; subscribers: number; who: string[]; sessions: number; first: string; last: string; cite: Cite }[] }>(caseId, 'cgnat');
  const sv = useRun<AnalysisResult & { ports: { port: number; indicator: string; sessions: number; subscribers: number }[]; apns: { apn: string; sessions: number }[] }>(caseId, 'services');
  const nm = names(files);
  const hasIpdr = files.some((f) => f.family === 'ipdr' && f.status === 'imported');
  if (!hasIpdr) return <Empty text={t('ip.none')} />;
  return (
    <>
      <form className="row" style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); setAsk({ ip: form.ip.trim(), port: form.port.trim(), at: form.at.trim(), tolerance_s: +form.tol || 60 }); }}>
        <label className="small">{t('ip.ip')}<input className="input" required value={form.ip} onChange={(e) => setForm({ ...form, ip: e.target.value })} /></label>
        <label className="small">{t('ip.port')}<input className="input" value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })} style={{ width: 90 }} /></label>
        <label className="small">{t('ip.at')}<input className="input" required placeholder="DD-MM-YYYY HH:MM:SS" value={form.at} onChange={(e) => setForm({ ...form, at: e.target.value })} /></label>
        <label className="small">{t('ip.tol')}<input className="input" type="number" value={form.tol} onChange={(e) => setForm({ ...form, tol: e.target.value })} style={{ width: 80 }} /></label>
        <Button kind="primary" type="submit">{t('ip.find')}</Button>
      </form>
      {ask && <Result q={lk} empty="ip.noSession">{(d) => (
        <>
          {d.possible?.length > 0 && <p className="small">{t('ip.possible', { n: d.possible.length })}: <span className="mono">{d.possible.join(', ')}</span></p>}
          <div className="tablewrap"><table><thead><tr><th>{t('ip.subscriber')}</th><th>{t('col.imei')}</th><th>{t('col.private_ip')}</th><th className="num">{t('col.public_port')}</th><th>{t('ip.window')}</th><th>{t('an.source')}</th></tr></thead>
            <tbody>{d.sessions.map((x, i) => (
              <tr
                key={i}
                data-anik-ref={x.dest_ip ? `ip:${x.dest_ip}` : `ip:${x.private_ip}`}
                data-anik-label={`${x.subscriber} -> ${x.dest_ip || x.private_ip}`}
                {...annotatableProps({
                  kind: 'row',
                  selectorKey: `ipdr-sess:${x.subscriber}:${x.start}:${x.dest_ip}:${x.dest_port}`,
                  label: `${x.subscriber} · ${x.private_ip}:${x.public_port}`,
                  citations: citesToCitations([x.cite]),
                })}
              >
                <td className="mono">{x.subscriber}</td><td className="mono">{x.imei}</td><td className="mono">{x.private_ip}{x.private_port ? `:${x.private_port}` : ''}</td><td className="num">{x.port_unknown ? t('ip.noPort') : x.public_port}</td><td className="small">{t('range', { a: fmtTs(x.start), b: fmtTs(x.end) })}</td><td><CiteLink c={x.cite} names={nm} caseId={caseId} /></td>
              </tr>
            ))}</tbody></table></div>
        </>
      )}</Result>}
      <h3 style={{ marginTop: 20 }}>{t('ip.shared')}</h3>
      <Result q={cg} empty="an.empty.cgnat">{(d) => (
        <div className="tablewrap"><table><thead><tr><th>{t('col.public_ip')}</th><th className="num">{t('ip.subscribers')}</th><th className="num">{t('ip.sessions')}</th><th>{t('ip.who')}</th><th>{t('an.source')}</th></tr></thead>
          <tbody>{d.shared.map((x) => (
            <tr
              key={x.ip}
              data-anik-ref={`ip:${x.ip}`}
              data-anik-label={`${x.ip} (${x.subscribers} subscribers)`}
              {...annotatableProps({
                kind: 'row',
                selectorKey: `ipdr-cgnat:${x.ip}`,
                label: `${x.ip} (${x.subscribers}, ${x.sessions})`,
                citations: citesToCitations([x.cite]),
              })}
            >
              <td className="mono">{x.ip}</td><td className="num">{x.subscribers}</td><td className="num">{x.sessions}</td><td className="mono small">{x.who.slice(0, 8).join(', ')}</td><td><CiteLink c={x.cite} names={nm} caseId={caseId} /></td>
            </tr>
          ))}</tbody></table></div>
      )}</Result>
      <h3 style={{ marginTop: 20 }}>{t('ip.indicators')}</h3>
      <p className="small muted">{t('ip.indicatorNote')}</p>
      <Result q={sv} empty="ip.noIndicators">{(d) => (
        <div className="tablewrap"><table><thead><tr><th>{t('col.dest_port')}</th><th>{t('ip.indicator')}</th><th className="num">{t('ip.sessions')}</th><th className="num">{t('ip.subscribers')}</th></tr></thead>
          <tbody>{d.ports.map((x) => (
            <tr
              key={x.port}
              {...annotatableProps({
                kind: 'row',
                selectorKey: `ipdr-port:${x.port}`,
                label: `${x.port} · ${x.indicator} (${x.sessions})`,
              })}
            >
              <td className="mono">{x.port}</td><td>{x.indicator}</td><td className="num">{x.sessions}</td><td className="num">{x.subscribers}</td>
            </tr>
          ))}</tbody></table></div>
      )}</Result>
    </>
  );
}
