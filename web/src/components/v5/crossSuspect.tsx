// Cross-suspect forensic modules (F20-F23): Sequential relay, Collective silence, Circle overlap UpSet,
// and Asset & territory matrix. Built on v5 ScopeBar, Table, CiteLink, SidePanel, and shared SVG charts.
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FilePlus, MessageSquare, Pin } from 'lucide-react';
import { Button, Empty, ErrorState, SidePanel, Skeleton, Table, type Col } from '../ui';
import { v5, v5Outcome, type AnalysisResult, type AskFact, type Cite, type V5File } from '../../lib/v5';
import { CiteLink, UsedFiles, fmtTs, headline, useScope } from './v5ui';
import { SubjectLabel, resolveSubject, subjectOptionText } from '../SubjectLabel';
import { fmtInt } from '../../lib/format';
import { t, useLang, type Key } from '../../i18n';
import { annotatableProps } from '../MarginAnnotator';
import { citesToCitations } from '../../lib/annotations';
import {
  ChartFrame,
  RelayFlowChart,
  SilenceSwimlanes,
  TerritoryMatrix,
  UpSetMatrix,
  type RelayChain,
  type SilenceTrack,
  type SilenceWindow,
  type TerritoryCellData,
  type TerritoryMatrixItem,
  type UpSetCombo,
} from '../../viz/charts';

type SubjectOpt = { value: string; label: string; kind?: string };
type Ctx = { caseId: string; files: V5File[]; subjects: SubjectOpt[] };

const fileNames = (files: V5File[]) => Object.fromEntries(files.map((f) => [f.id, f.name]));

const shortFileNames = (files: V5File[]) =>
  Object.fromEntries(
    files.map((f) => [
      f.id,
      f.name.length > 15 ? `${f.name.slice(0, 6)}..${f.name.slice(-6)}` : f.name,
    ]),
  );

const tinyFileNames = (files: V5File[]) =>
  Object.fromEntries(
    files.map((f) => {
      const stem = f.name.replace(/\.(csv|tsv|txt|xlsx?|parquet)$/i, '');
      return [f.id, stem.length > 9 ? `${stem.slice(0, 5)}..${stem.slice(-3)}` : stem];
    }),
  );

const toSubjectList = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label, kind: 'number' as const }));

const shortRole = (num: string, labels: Record<string, string>) => {
  const res = resolveSubject(num, toSubjectList(labels));
  return res.isSubject ? res.shortText : res.grouped;
};

function PartyTag({ num, labels, subjects }: { num: string; labels: Record<string, string>; subjects?: SubjectOpt[] }) {
  const list = subjects?.length ? subjects : toSubjectList(labels);
  return <SubjectLabel value={num} subjects={list} />;
}

function useCrossBody(extra: Record<string, unknown> = {}) {
  const s = useScope();
  const body: Record<string, unknown> = { ...extra };
  if (s.files.length) body.files = s.files;
  for (const k of ['from', 'to', 'night_start', 'night_end']) {
    const v = s.sp.get(k);
    if (v) body[k] = v;
  }
  const picked = (s.sp.get('subjects') || '').split(',').filter(Boolean);
  if (picked.length) body.subjects = picked;
  return body;
}

function SubjectChips({ subjects }: { subjects: SubjectOpt[] }) {
  useLang();
  const [sp, setSp] = useSearchParams();
  const phoneSubs = useMemo(
    () => subjects.filter((x) => (x.kind ? x.kind === 'number' : !/^\d{14,16}$/.test(x.value))),
    [subjects],
  );
  const picked = useMemo(() => (sp.get('subjects') || '').split(',').filter(Boolean), [sp]);
  const toggle = (val: string) => {
    const base = picked.length ? picked : phoneSubs.map((s) => s.value);
    const next = base.includes(val) ? base.filter((x) => x !== val) : [...base, val];
    const n = new URLSearchParams(sp);
    if (next.length && next.length < phoneSubs.length) n.set('subjects', next.join(','));
    else n.delete('subjects');
    setSp(n, { replace: true });
  };
  const reset = () => {
    const n = new URLSearchParams(sp);
    n.delete('subjects');
    setSp(n, { replace: true });
  };
  if (phoneSubs.length < 2) return null;
  return (
    <fieldset className="row" style={{ flexWrap: 'wrap', gap: 10, marginTop: 8, marginBottom: 4, border: 0, padding: 0 }}>
      <legend className="small muted">{t('cm.pick')}</legend>
      {phoneSubs.map((x) => {
        const on = !picked.length || picked.includes(x.value);
        return (
          <label key={x.value} className="check small" title={subjectOptionText(x, subjects)}>
            <input type="checkbox" checked={on} onChange={() => toggle(x.value)} />
            <SubjectLabel value={x.value} subjects={subjects} variant="chip" copyable={false} />
          </label>
        );
      })}
      {picked.length > 0 && (
        <Button small kind="text" onClick={reset}>{t('ui.clearAll')}</Button>
      )}
    </fieldset>
  );
}

function CrossActions({
  caseId,
  summaryText,
  facts,
  askPrompt,
}: {
  caseId: string;
  summaryText: string;
  facts: AskFact[];
  askPrompt: string;
}) {
  useLang();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [savedId, setSavedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (goBoard = false) => {
    if (busy) return;
    if (!facts.length) {
      if (goBoard) nav(`/cases/${caseId}/boards`);
      return;
    }
    if (savedId) {
      if (goBoard) nav(`/cases/${caseId}/boards`);
      return;
    }
    setBusy(true);
    try {
      const f = await v5Outcome.save(caseId, summaryText, facts);
      setSavedId(f.id);
      qc.invalidateQueries({ queryKey: [caseId, 'v5findings'] });
      if (goBoard) nav(`/cases/${caseId}/boards`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="resactions">
      {facts.length > 0 && (
        savedId ? <span className="saved" role="status">{t('ask.saved', { id: savedId })}</span>
          : <Button small icon={<FilePlus size={14} />} disabled={busy} onClick={() => void save(false)}>{t('ask.keep')}</Button>
      )}
      <Button small icon={<Pin size={14} />} disabled={busy} onClick={() => void save(true)}>
        {t('cs.pinBoard')}
      </Button>
      <Button small icon={<MessageSquare size={14} />} onClick={() => nav(`/cases/${caseId}/pratap?q=${encodeURIComponent(askPrompt)}`)}>
        {t('cs.askAbout')}
      </Button>
    </div>
  );
}

// --------------------------------------------------------------------------------------------- F20: Sequential Relay

interface RelayEventSide {
  from: string;
  to: string;
  start: string;
  duration: number;
  service: string;
  direction: string;
  cell: string;
  place: string;
  cite: Cite | null;
}

interface RelaySample {
  lag_sec: number;
  tower_shift: boolean;
  e1: RelayEventSide;
  e2: RelayEventSide;
  cite_e1: Cite | null;
  cite_e2: Cite | null;
}

type RelayRow = RelayChain & {
  salience?: number;
  lift?: number;
  coupling?: number;
  samples: RelaySample[];
  cite_e1: Cite | null;
  cite_e2: Cite | null;
};

interface RelayRes extends AnalysisResult {
  relay_gap_min: number;
  total_chains: number;
  tower_shifts: number;
  chains: RelayRow[];
  subjects: string[];
  labels: Record<string, string>;
}

export function RelayView({ caseId, files, subjects }: Ctx) {
  useLang();
  const [sp, setSp] = useSearchParams();
  const gapMin = Number(sp.get('relayGapMin') || 5) || 5;
  const [thresholdChanged, setThresholdChanged] = useState(false);
  const [selected, setSelected] = useState<RelayRow | null>(null);
  const body = useCrossBody({ relay_gap_min: gapMin, ...(thresholdChanged ? { threshold_changed: true } : {}) });
  const q = useQuery({
    queryKey: [caseId, 'v5an', 'relay', body],
    queryFn: () => v5.analyse<RelayRes>(caseId, 'relay', body),
  });
  const nm = useMemo(() => fileNames(files), [files]);
  const setGap = (m: number) => {
    setThresholdChanged(true);
    const n = new URLSearchParams(sp);
    n.set('relayGapMin', String(m));
    setSp(n, { replace: true });
  };

  const tinyNm = useMemo(() => tinyFileNames(files), [files]);
  const labels = useMemo(() => q.data?.labels || {}, [q.data?.labels]);
  const cols: Col<RelayRow & { rank: number }>[] = useMemo(() => [
    { key: 'rank', label: '#', get: (r) => r.rank, num: true },
    { key: 'origin', label: t('rl.colOrigin'), get: (r) => r.origin, render: (r) => <PartyTag num={r.origin} labels={labels} subjects={subjects} /> },
    { key: 'bridge', label: t('rl.colBridge'), get: (r) => r.bridge, render: (r) => <PartyTag num={r.bridge} labels={labels} subjects={subjects} /> },
    { key: 'target', label: t('rl.colTarget'), get: (r) => r.target, render: (r) => <PartyTag num={r.target} labels={labels} subjects={subjects} /> },
    { key: 'chain_count', label: t('rl.chains'), get: (r) => r.chain_count, num: true, bar: true, barAcc: (r) => r.origin_is_subject && r.target_is_subject },
    { key: 'median_lag_sec', label: t('rl.medLag'), get: (r) => r.median_lag_sec, render: (r) => `${r.median_lag_sec}s`, num: true },
    { key: 'min_lag_sec', label: t('rl.minLag'), get: (r) => r.min_lag_sec, render: (r) => `${r.min_lag_sec}s`, num: true },
    {
      key: 'tower_shift_count',
      label: t('rl.shifts'),
      get: (r) => r.tower_shift_count,
      render: (r) => (r.tower_shift_count > 0 ? <span className="tag acc">{r.tower_shift_count}</span> : '0'),
      num: true,
    },
    {
      key: 'cite',
      label: t('an.source'),
      get: (r) => r.cite_e1?.line || 0,
      render: (r) => (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
        >
          <CiteLink c={r.cite_e1} names={tinyNm} caseId={caseId} />
          <CiteLink c={r.cite_e2} names={tinyNm} caseId={caseId} />
        </div>
      ),
    },
  ], [labels, subjects, tinyNm, caseId]);

  return (
    <>
      <div className="parambar">
        <span className="label">{t('rl.gapLabel')}</span>
        <div className="seg" role="group" aria-label={t('rl.gapLabel')}>
          {[2, 5, 10, 15].map((m) => (
            <button key={m} type="button" className={`btn small ${gapMin === m ? 'on' : ''}`} onClick={() => setGap(m)}>
              {t('rl.minOption', { m })}
            </button>
          ))}
        </div>
      </div>
      <SubjectChips subjects={subjects} />
      {q.isLoading ? <Skeleton /> : q.error || !q.data ? <ErrorState error={q.error} retry={() => q.refetch()} /> : q.data.rows === 0 ? (
        <Empty text={t('an.empty.relay')} />
      ) : (
        <section style={{ marginTop: 12 }}>
          <div className="ev-hero" data-level="1">
            <div className="grow">
              <p className="ev-hero-t">{headline(q.data.headline)}</p>
              <p className="small muted">{t('rl.subHero', { gap: q.data.relay_gap_min, shifts: fmtInt(q.data.tower_shifts) })}</p>
            </div>
            <div className="vz-big">
              <span className="n">{fmtInt(q.data.total_chains)}</span>
              <span className="l">{t('rl.totalChains')}</span>
            </div>
          </div>

          <ChartFrame
            title={t('rl.chartTitle')}
            summary={headline(q.data.headline)}
            legend={
              <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                <span><span className="dot" /> {t('rl.shiftLegend')}</span>
                {q.data.subjects.map((sub) => <SubjectLabel key={sub} value={sub} subjects={subjects} variant="full" />)}
              </div>
            }
            table={(
              <div className="tablewrap">
                <table className="t">
                  <thead>
                    <tr>
                      <th>{t('rl.colOrigin')}</th><th>{t('rl.colBridge')}</th><th>{t('rl.colTarget')}</th>
                      <th className="num">{t('rl.chains')}</th><th className="num">{t('rl.medLag')}</th>
                      <th className="num">{t('rl.shifts')}</th><th>{t('an.source')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {q.data.chains.slice(0, 12).map((c) => (
                      <tr
                        key={c.id}
                        className={`click ${selected?.id === c.id ? 'sel' : ''}`}
                        onClick={() => setSelected(c)}
                        {...annotatableProps({
                          kind: 'row',
                          selectorKey: `relay-tbl:${c.id}`,
                          label: `${c.origin} -> ${c.bridge} -> ${c.target} (${c.chain_count})`,
                          citations: citesToCitations([c.cite_e1, c.cite_e2]),
                        })}
                      >
                        <td className="mono">{c.origin}</td><td className="mono">{c.bridge}</td><td className="mono">{c.target}</td>
                        <td className="num">{c.chain_count}</td><td className="num">{c.median_lag_sec}s</td>
                        <td className="num">{c.tower_shift_count}</td>
                        <td><CiteLink c={c.cite_e1} names={nm} caseId={caseId} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          >
            <RelayFlowChart
              chains={q.data.chains}
              labels={labels}
              selectedId={selected?.id ?? null}
              onSelect={(c) => setSelected(q.data!.chains.find((x) => x.id === c.id) || null)}
            />
          </ChartFrame>

          <div className="tbl-compact" style={{ marginTop: 14 }}>
            <Table
              rows={q.data.chains.map((r, idx) => ({ ...r, rank: idx + 1 }))}
              cols={cols}
              rowKey={(r) => r.id}
              rowAnnotate={(r) => ({
                kind: 'row',
                selectorKey: `relay-row:${r.id}`,
                label: `${r.origin} -> ${r.bridge} -> ${r.target} (${r.chain_count})`,
                citations: citesToCitations([r.cite_e1, r.cite_e2]),
              })}
              selected={selected?.id ?? null}
              onRow={(r) => setSelected(r)}
              pageSize={25}
              defaultSort={{ key: 'rank', dir: 'asc' }}
            />
          </div>

          <CrossActions
            caseId={caseId}
            summaryText={headline(q.data.headline)}
            askPrompt={t('rl.askPrompt')}
            facts={q.data.chains.slice(0, 3).filter((c) => c.cite_e1).map((c) => ({
              text: t('rl.factLine', { a: c.origin, b: c.bridge, c: c.target, n: c.chain_count, lag: c.median_lag_sec }),
              cite: { file_id: c.cite_e1!.file_id, file: nm[c.cite_e1!.file_id] || c.cite_e1!.file_id, line: c.cite_e1!.line },
            }))}
          />
          <UsedFiles used={q.data.files_used} />
          {q.data.ms != null && <p className="small muted">{t('an.ms', { ms: q.data.ms })}</p>}
        </section>
      )}

      {selected && (
        <SidePanel title={t('rl.drawerTitle')} onClose={() => setSelected(null)}>
          <p className="mono wrap"><strong>{selected.origin} → {selected.bridge} → {selected.target}</strong></p>
          <p className="small muted">{t('rl.subHero', { gap: q.data?.relay_gap_min ?? gapMin, shifts: selected.tower_shift_count })}</p>
          <div className="stack" style={{ marginTop: 12 }}>
            {selected.samples.map((sm, idx) => (
              <div
                key={idx}
                className="panel grey"
                style={{ padding: 14 }}
                {...annotatableProps({
                  kind: 'row',
                  selectorKey: `relay-sample:${selected.id}:${idx}`,
                  label: `${sm.e1.from} -> ${sm.e1.to} / ${sm.e2.to} (${sm.lag_sec}s)`,
                  citations: citesToCitations([sm.cite_e1, sm.cite_e2]),
                })}
              >
                <div className="row-between" style={{ marginBottom: 8 }}>
                  <span className="tag">{t('rl.lagPill', { sec: sm.lag_sec })}</span>
                  {sm.tower_shift && <span className="tag acc">{t('rl.shiftBadge')}</span>}
                </div>
                <div className="grid2" style={{ gap: 12 }}>
                  <div>
                    <p className="small"><strong>{t('rl.step1')}</strong></p>
                    <p className="mono small">{sm.e1.from} → {sm.e1.to}</p>
                    <p className="small">{fmtTs(sm.e1.start)} ({sm.e1.service}, {sm.e1.duration}s)</p>
                    <p className="mono small muted">{sm.e1.cell || t('loc.posUnknown')}</p>
                    <CiteLink c={sm.cite_e1} names={nm} caseId={caseId} />
                  </div>
                  <div>
                    <p className="small"><strong>{t('rl.step2')}</strong></p>
                    <p className="mono small">{sm.e2.from} → {sm.e2.to}</p>
                    <p className="small">{fmtTs(sm.e2.start)} ({sm.e2.service}, {sm.e2.duration}s)</p>
                    <p className="mono small muted">{sm.e2.cell || t('loc.posUnknown')}</p>
                    <CiteLink c={sm.cite_e2} names={nm} caseId={caseId} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </SidePanel>
      )}
    </>
  );
}

// --------------------------------------------------------------------------------------------- F21: Collective Silence

interface SilenceBoundary {
  subject: string;
  label: string;
  last_before: string;
  first_after: string;
  last_before_cite: Cite | null;
  first_after_cite: Cite | null;
}

type SilenceRow = SilenceWindow & { boundaries: SilenceBoundary[]; cite: Cite | null };

interface SilenceRes extends AnalysisResult {
  min_silence_min: number;
  windows: SilenceRow[];
  tracks: SilenceTrack[];
  span: { start: string; end: string } | null;
  handover_frac: number | null;
  subjects: string[];
  labels: Record<string, string>;
}

export function SilenceView({ caseId, files, subjects }: Ctx) {
  useLang();
  const [sp, setSp] = useSearchParams();
  const minMin = Number(sp.get('minSilenceMin') || 120) || 120;
  const [thresholdChanged, setThresholdChanged] = useState(false);
  const [selected, setSelected] = useState<SilenceRow | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const body = useCrossBody({ min_silence_min: minMin, ...(thresholdChanged ? { threshold_changed: true } : {}) });
  const q = useQuery({
    queryKey: [caseId, 'v5an', 'silence', body],
    queryFn: () => v5.analyse<SilenceRes>(caseId, 'silence', body),
  });
  const nm = useMemo(() => fileNames(files), [files]);
  const setMin = (m: number) => {
    setThresholdChanged(true);
    const n = new URLSearchParams(sp);
    n.set('minSilenceMin', String(m));
    setSp(n, { replace: true });
  };

  const shortNm = useMemo(() => shortFileNames(files), [files]);
  const labels = useMemo(() => q.data?.labels || {}, [q.data?.labels]);
  const cols: Col<SilenceRow>[] = useMemo(() => [
    { key: 'start', label: t('ct.first'), get: (w) => w.start, render: (w) => <span className="small">{fmtTs(w.start)}</span> },
    { key: 'end', label: t('ct.last'), get: (w) => w.end, render: (w) => <span className="small">{fmtTs(w.end)}</span> },
    { key: 'duration_min', label: t('sl.duration'), get: (w) => w.duration_min, render: (w) => `${Math.round(w.duration_min)} min`, num: true },
    {
      key: 'subjects',
      label: t('sl.whoCol'),
      get: (w) => w.subject_count,
      render: (w) => (
        <div className="row" style={{ gap: 4, flexWrap: 'wrap', padding: '4px 0', minWidth: 165 }}>
          {w.subjects.map((sub) => (
            <span key={sub} className="tag">
              {shortRole(sub, labels) || sub}
            </span>
          ))}
        </div>
      ),
    },
    { key: 'anomaly_score', label: t('sl.score'), get: (w) => w.anomaly_score, render: (w) => w.anomaly_score.toFixed(1), num: true, bar: true },
    {
      key: 'cite',
      label: t('an.source'),
      get: (w) => w.cite?.line || 0,
      render: (w) => (
        <span onClick={(e) => e.stopPropagation()}>
          <CiteLink c={w.cite} names={shortNm} caseId={caseId} />
        </span>
      ),
    },
  ], [labels, subjects, shortNm, caseId]);

  const activeFocusId = focusedId || selected?.id || q.data?.windows[0]?.id || null;

  return (
    <>
      <div className="parambar">
        <span className="label">{t('sl.minLabel')}</span>
        <div className="seg" role="group" aria-label={t('sl.minLabel')}>
          {[60, 120, 240, 360].map((m) => (
            <button key={m} type="button" className={`btn small ${minMin === m ? 'on' : ''}`} onClick={() => setMin(m)}>
              {t('rl.minOption', { m })}
            </button>
          ))}
        </div>
      </div>
      <SubjectChips subjects={subjects} />
      {q.isLoading ? <Skeleton /> : q.error || !q.data ? <ErrorState error={q.error} retry={() => q.refetch()} /> : q.data.rows === 0 ? (
        <Empty text={t('an.empty.silence')} />
      ) : (
        <section style={{ marginTop: 12 }}>
          <div className="ev-hero" data-level="1">
            <div className="grow">
              <p className="ev-hero-t">{headline(q.data.headline)}</p>
              <p className="small muted">{t('sl.subHero', { min: q.data.min_silence_min })}</p>
            </div>
            <div className="vz-big">
              <span className="n">{fmtInt(q.data.rows)}</span>
              <span className="l">{t('sl.windowCount')}</span>
            </div>
          </div>

          <ChartFrame
            title={t('sl.chartTitle')}
            summary={headline(q.data.headline)}
            legend={
              <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                <span><span className="dot" /> {t('sl.legend')}</span>
                {q.data.subjects.map((sub) => <SubjectLabel key={sub} value={sub} subjects={subjects} variant="full" />)}
              </div>
            }
            table={(
              <div className="tablewrap">
                <table className="t">
                  <thead>
                    <tr>
                      <th>{t('ct.first')}</th><th>{t('ct.last')}</th>
                      <th className="num">{t('sl.duration')}</th><th className="num">{t('cm.subjects')}</th>
                      <th className="num">{t('sl.score')}</th><th>{t('an.source')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {q.data.windows.slice(0, 15).map((w) => (
                      <tr
                        key={w.id}
                        className={`click ${selected?.id === w.id ? 'sel' : ''}`}
                        onClick={() => setSelected(w)}
                        {...annotatableProps({
                          kind: 'range',
                          selectorKey: `silence-tbl:${w.id}`,
                          label: `${fmtTs(w.start)} -> ${fmtTs(w.end)} (${Math.round(w.duration_min)} min)`,
                          citations: citesToCitations([w.cite]),
                        })}
                      >
                        <td className="small">{fmtTs(w.start)}</td><td className="small">{fmtTs(w.end)}</td>
                        <td className="num">{Math.round(w.duration_min)}</td><td className="num">{w.subject_count}</td>
                        <td className="num">{w.anomaly_score.toFixed(1)}</td>
                        <td><CiteLink c={w.cite} names={nm} caseId={caseId} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          >
            <SilenceSwimlanes
              tracks={q.data.tracks}
              windows={q.data.windows}
              labels={labels}
              span={q.data.span}
              handoverFrac={q.data.handover_frac}
              selectedId={activeFocusId}
              onSelect={(w) => {
                const full = q.data!.windows.find((x) => x.id === w.id) || null;
                setFocusedId(w.id);
                setSelected(full);
              }}
            />
          </ChartFrame>

          <div style={{ marginTop: 14 }}>
            <Table
              rows={q.data.windows}
              cols={cols}
              rowKey={(w) => w.id}
              rowAnnotate={(w) => ({
                kind: 'range',
                selectorKey: `silence-row:${w.id}`,
                label: `${fmtTs(w.start)} -> ${fmtTs(w.end)} (${Math.round(w.duration_min)} min)`,
                citations: citesToCitations([w.cite]),
              })}
              selected={selected?.id ?? null}
              onRow={(w) => { setFocusedId(w.id); setSelected(w); }}
              pageSize={25}
              defaultSort={{ key: 'anomaly_score', dir: 'desc' }}
            />
          </div>

          <CrossActions
            caseId={caseId}
            summaryText={headline(q.data.headline)}
            askPrompt={t('sl.askPrompt')}
            facts={q.data.windows.slice(0, 3).filter((w) => w.cite).map((w) => ({
              text: t('sl.factLine', { n: w.subject_count, min: Math.round(w.duration_min), a: fmtTs(w.start), b: fmtTs(w.end) }),
              cite: { file_id: w.cite!.file_id, file: nm[w.cite!.file_id] || w.cite!.file_id, line: w.cite!.line },
            }))}
          />
          <UsedFiles used={q.data.files_used} />
          {q.data.ms != null && <p className="small muted">{t('an.ms', { ms: q.data.ms })}</p>}
        </section>
      )}

      {selected && (
        <SidePanel title={t('sl.drawerTitle')} onClose={() => setSelected(null)}>
          <p className="small"><strong>{fmtTs(selected.start)} → {fmtTs(selected.end)}</strong></p>
          <p className="small muted">{t('sl.drawerMeta', { min: Math.round(selected.duration_min), score: selected.anomaly_score.toFixed(1) })}</p>
          <div className="stack" style={{ marginTop: 12 }}>
            {selected.boundaries.map((b) => (
              <div
                key={b.subject}
                className="panel grey"
                style={{ padding: 12 }}
                {...annotatableProps({
                  kind: 'range',
                  selectorKey: `silence-bnd:${selected.id}:${b.subject}`,
                  label: `${b.subject} (${b.last_before} .. ${b.first_after})`,
                  citations: citesToCitations([b.last_before_cite, b.first_after_cite]),
                })}
              >
                <p className="mono"><strong>{b.subject}</strong> {b.label && <span className="small muted">({b.label})</span>}</p>
                <p className="small">{t('sl.lastBefore')}: {fmtTs(b.last_before)} <CiteLink c={b.last_before_cite} names={nm} caseId={caseId} /></p>
                <p className="small">{t('sl.firstAfter')}: {fmtTs(b.first_after)} <CiteLink c={b.first_after_cite} names={nm} caseId={caseId} /></p>
              </div>
            ))}
          </div>
        </SidePanel>
      )}
    </>
  );
}

// --------------------------------------------------------------------------------------------- F22: Circle Overlap UpSet

interface OverlapNumber {
  number: string;
  subjects: number;
  who: string[];
  combo_key: string;
  events: number;
  per_subject: Record<string, number>;
  sync_bursts: number;
  burst_samples: {
    a: string; b: string; at_a: string; at_b: string; minutes: number;
    cluster_subjects?: number; span_minutes?: number;
    cite_a: Cite | null; cite_b: Cite | null;
  }[];
  first: string;
  last: string;
  cite: Cite | null;
}

interface OverlapRes extends AnalysisResult {
  sync_window_min: number;
  exclude_service: boolean;
  combinations: UpSetCombo[];
  numbers: OverlapNumber[];
  jaccard: { a: string; b: string; shared: number; union: number; jaccard: number }[];
  total_sync_bursts: number;
  subjects: string[];
  labels: Record<string, string>;
}

export function OverlapView({ caseId, files, subjects }: Ctx) {
  useLang();
  const [sp, setSp] = useSearchParams();
  const syncMin = Number(sp.get('syncWindowMin') || 15) || 15;
  const excludeSvc = sp.get('excludeService') !== '0';
  const comboFilter = sp.get('combo') || null;
  const [thresholdChanged, setThresholdChanged] = useState(false);
  const [selected, setSelected] = useState<OverlapNumber | null>(null);
  const body = useCrossBody({ sync_window_min: syncMin, exclude_service: excludeSvc, ...(thresholdChanged ? { threshold_changed: true } : {}) });
  const q = useQuery({
    queryKey: [caseId, 'v5an', 'overlap', body],
    queryFn: () => v5.analyse<OverlapRes>(caseId, 'overlap', body),
  });
  const nm = useMemo(() => fileNames(files), [files]);

  const updateParam = (k: string, v: string | null, markThresh = false) => {
    if (markThresh) setThresholdChanged(true);
    const n = new URLSearchParams(sp);
    if (v) n.set(k, v);
    else n.delete(k);
    setSp(n, { replace: true });
  };

  const shortNm = useMemo(() => shortFileNames(files), [files]);
  const labels = useMemo(() => q.data?.labels || {}, [q.data?.labels]);
  const shownNumbers = useMemo(() => {
    const list = q.data?.numbers || [];
    return comboFilter ? list.filter((x) => x.combo_key === comboFilter) : list;
  }, [q.data?.numbers, comboFilter]);

  const cols: Col<OverlapNumber>[] = useMemo(() => [
    { key: 'number', label: t('ct.number'), get: (n) => n.number, render: (n) => <SubjectLabel value={n.number} subjects={subjects} /> },
    { key: 'subjects', label: t('cm.subjects'), get: (n) => n.subjects, num: true },
    {
      key: 'who',
      label: t('cm.who'),
      get: (n) => n.who.length,
      render: (n) => (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', padding: '4px 0' }}>
          {n.who.map((w) => (
            <span key={w} className="tag">
              <SubjectLabel value={w} subjects={subjects} variant="chip" copyable={false} /> ({n.per_subject[w] ?? 0})
            </span>
          ))}
        </div>
      ),
    },
    { key: 'events', label: t('ct.events'), get: (n) => n.events, num: true },
    {
      key: 'sync_bursts',
      label: t('ovl.syncBursts'),
      get: (n) => n.sync_bursts,
      render: (n) => (n.sync_bursts > 0 ? <span className="tag acc">{n.sync_bursts}</span> : '0'),
      num: true,
    },
    {
      key: 'cite',
      label: t('an.source'),
      get: (n) => n.cite?.line || 0,
      render: (n) => (
        <span onClick={(e) => e.stopPropagation()}>
          <CiteLink c={n.cite} names={shortNm} caseId={caseId} />
        </span>
      ),
    },
  ], [labels, subjects, shortNm, caseId]);

  return (
    <>
      <div className="parambar">
        <span className="label">{t('ovl.syncLabel')}</span>
        <div className="seg" role="group" aria-label={t('ovl.syncLabel')}>
          {[5, 15, 30].map((m) => (
            <button key={m} type="button" className={`btn small ${syncMin === m ? 'on' : ''}`} onClick={() => updateParam('syncWindowMin', String(m), true)}>
              {t('rl.minOption', { m })}
            </button>
          ))}
        </div>
        <label className="check small" style={{ marginLeft: 'auto' }}>
          <input type="checkbox" checked={excludeSvc} onChange={(e) => updateParam('excludeService', e.target.checked ? null : '0')} />
          <span>{t('ovl.excludeService')}</span>
        </label>
      </div>
      <SubjectChips subjects={subjects} />
      {q.isLoading ? <Skeleton /> : q.error || !q.data ? <ErrorState error={q.error} retry={() => q.refetch()} /> : q.data.rows === 0 ? (
        <Empty text={t('an.empty.overlap')} />
      ) : (
        <section style={{ marginTop: 12 }}>
          <div className="ev-hero" data-level="1">
            <div className="grow">
              <p className="ev-hero-t">{headline(q.data.headline)}</p>
              <p className="small muted">{t('ovl.subHero', { bursts: fmtInt(q.data.total_sync_bursts), min: q.data.sync_window_min })}</p>
            </div>
            <div className="vz-big">
              <span className="n">{fmtInt(q.data.rows)}</span>
              <span className="l">{t('ovl.sharedCount')}</span>
            </div>
          </div>

          <ChartFrame
            title={t('ovl.chartTitle')}
            summary={headline(q.data.headline)}
            legend={(
              <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                <span><span className="dot" /> {t('ovl.legend')}</span>
                {q.data.subjects.map((sub) => <SubjectLabel key={sub} value={sub} subjects={subjects} variant="full" />)}
                {q.data.combinations.length > 14 && (
                  <span className="muted">{t('ovl.topShown', { n: 14, total: q.data.combinations.length })}</span>
                )}
              </div>
            )}
            table={(
              <div className="tablewrap">
                <table className="t">
                  <thead>
                    <tr><th>{t('cm.who')}</th><th className="num">{t('cm.subjects')}</th><th className="num">{t('ovl.contacts')}</th><th className="num">{t('ovl.syncBursts')}</th></tr>
                  </thead>
                  <tbody>
                    {q.data.combinations.map((c) => {
                      const firstNum = q.data!.numbers.find((n) => n.combo_key === c.key);
                      return (
                        <tr
                          key={c.key}
                          className={`click ${comboFilter === c.key ? 'sel' : ''}`}
                          onClick={() => updateParam('combo', comboFilter === c.key ? null : c.key)}
                          {...annotatableProps({
                            kind: 'row',
                            selectorKey: `overlap-tbl:${c.key}`,
                            label: `${c.who.join(', ')} (${c.count})`,
                            citations: citesToCitations([firstNum?.cite]),
                          })}
                        >
                          <td className="mono small wrap">{c.who.join(', ')}</td><td className="num">{c.degree}</td>
                          <td className="num">{c.count}</td><td className="num">{c.sync_bursts}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          >
            <UpSetMatrix
              combinations={q.data.combinations.map((c) => ({
                ...c,
                cite: q.data!.numbers.find((n) => n.combo_key === c.key)?.cite || null,
              }))}
              subjects={q.data.subjects}
              labels={labels}
              selectedKey={comboFilter}
              onSelect={(k) => updateParam('combo', k)}
            />
          </ChartFrame>

          {comboFilter && (
            <div className="row" style={{ marginTop: 10 }}>
              <span className="chip acc">{t('ovl.filteredCombo', { who: comboFilter.split('|').map((w) => shortRole(w, labels) || w).join(', ') })}</span>
              <Button small kind="text" onClick={() => updateParam('combo', null)}>{t('ui.clearAll')}</Button>
            </div>
          )}

          <div style={{ marginTop: 14 }}>
            <Table
              rows={shownNumbers}
              cols={cols}
              rowKey={(n) => n.number}
              rowAnnotate={(n) => ({
                kind: 'row',
                selectorKey: `overlap-row:${n.number}`,
                label: `${n.number} (${n.events})`,
                citations: citesToCitations([n.cite]),
              })}
              selected={selected?.number ?? null}
              onRow={(n) => setSelected(n)}
              pageSize={25}
              defaultSort={{ key: 'subjects', dir: 'desc' }}
            />
          </div>

          <CrossActions
            caseId={caseId}
            summaryText={headline(q.data.headline)}
            askPrompt={t('ovl.askPrompt')}
            facts={q.data.numbers.slice(0, 3).filter((n) => n.cite).map((n) => ({
              text: t('ovl.factLine', { num: n.number, subs: n.subjects, ev: n.events, bursts: n.sync_bursts }),
              cite: { file_id: n.cite!.file_id, file: nm[n.cite!.file_id] || n.cite!.file_id, line: n.cite!.line },
            }))}
          />
          <UsedFiles used={q.data.files_used} />
          {q.data.ms != null && <p className="small muted">{t('an.ms', { ms: q.data.ms })}</p>}
        </section>
      )}

      {selected && (
        <SidePanel title={selected.number} onClose={() => setSelected(null)}>
          <p className="small muted">{t('ovl.drawerMeta', { subs: selected.subjects, ev: selected.events, bursts: selected.sync_bursts })}</p>
          <h3>{t('ovl.perSubject')}</h3>
          <ul className="list-ruled" style={{ marginBottom: 14 }}>
            {selected.who.map((w) => (
              <li key={w} className="item">
                <span className="grow"><PartyTag num={w} labels={labels} /></span>
                <span className="num mono">{selected.per_subject[w] ?? 0}</span>
              </li>
            ))}
          </ul>
          {selected.burst_samples.length > 0 && (
            <>
              <h3>{t('ovl.syncBursts')}</h3>
              <div className="stack" style={{ marginTop: 8 }}>
                {selected.burst_samples.map((b, i) => (
                  <div
                    key={i}
                    className="panel grey"
                    style={{ padding: 12 }}
                    {...annotatableProps({
                      kind: 'row',
                      selectorKey: `overlap-burst:${selected.number}:${i}`,
                      label: `${selected.number} · ${b.a} & ${b.b} (${b.minutes}m)`,
                      citations: citesToCitations([b.cite_a, b.cite_b]),
                    })}
                  >
                    <p className="small">
                      <strong>
                        {b.cluster_subjects && b.cluster_subjects > 2
                          ? t('ovl.clusterSpan', { subs: b.cluster_subjects, span: b.span_minutes ?? b.minutes, gap: b.minutes })
                          : `${b.a} & ${b.b} · ${t('rl.minOption', { m: b.minutes })}`}
                      </strong>
                    </p>
                    <p className="small">{fmtTs(b.at_a)} ({shortRole(b.a, labels) || b.a}) <CiteLink c={b.cite_a} names={nm} caseId={caseId} /></p>
                    <p className="small">{fmtTs(b.at_b)} ({shortRole(b.b, labels) || b.b}) <CiteLink c={b.cite_b} names={nm} caseId={caseId} /></p>
                  </div>
                ))}
              </div>
            </>
          )}
        </SidePanel>
      )}
    </>
  );
}

// --------------------------------------------------------------------------------------------- F23: Asset & Territory Matrix

interface TerritoryCell extends TerritoryCellData {
  cite: Cite | null;
}

interface TerritoryRow extends TerritoryMatrixItem {
  detail: string;
  cells: Record<string, TerritoryCell>;
}

interface TerritoryRes extends AnalysisResult {
  matrix: TerritoryRow[];
  tower_count: number;
  asset_count: number;
  top_k: number;
  subjects: string[];
  labels: Record<string, string>;
}

export function TerritoryView({ caseId, files, subjects }: Ctx) {
  useLang();
  const [sp, setSp] = useSearchParams();
  const topK = Number(sp.get('topK') || 3) || 3;
  const kindFilter = (sp.get('kind') || 'all') as 'all' | 'asset' | 'tower';
  const [thresholdChanged, setThresholdChanged] = useState(false);
  const [pickedCell, setPickedCell] = useState<{ row: TerritoryRow; subject: string; cell: TerritoryCell } | null>(null);
  const body = useCrossBody({ top_k: topK, ...(thresholdChanged ? { threshold_changed: true } : {}) });
  const q = useQuery({
    queryKey: [caseId, 'v5an', 'territory', body],
    queryFn: () => v5.analyse<TerritoryRes>(caseId, 'territory', body),
  });
  const nm = useMemo(() => fileNames(files), [files]);

  const setK = (k: number) => {
    setThresholdChanged(true);
    const n = new URLSearchParams(sp);
    n.set('topK', String(k));
    setSp(n, { replace: true });
  };
  const setKind = (k: 'all' | 'asset' | 'tower') => {
    const n = new URLSearchParams(sp);
    if (k === 'all') n.delete('kind');
    else n.set('kind', k);
    setSp(n, { replace: true });
  };

  const pillFor = (tags: string[]) => {
    if (tags.includes('imei_match') || tags.includes('ip_match')) return { cls: 'tag acc', text: t('ter.assetMatch') };
    if (tags.includes('night_usual')) return { cls: 'chip on', text: t('ter.nightUsual') };
    if (tags.includes('day_usual')) return { cls: 'tag', text: t('ter.dayUsual') };
    return { cls: 'tag', text: t('ter.hit') };
  };

  const labels = useMemo(() => q.data?.labels || {}, [q.data?.labels]);
  const filteredMatrix = useMemo(() => {
    const list = q.data?.matrix || [];
    if (kindFilter === 'asset') return list.filter((r) => r.kind === 'imei' || r.kind === 'ip_prefix');
    if (kindFilter === 'tower') return list.filter((r) => r.kind === 'tower');
    return list;
  }, [q.data?.matrix, kindFilter]);

  const cols: Col<TerritoryRow & { rank: number }>[] = useMemo(() => [
    { key: 'rank', label: '#', get: (r) => r.rank, num: true },
    {
      key: 'label',
      label: t('ter.assetCol'),
      get: (r) => r.label,
      render: (r) => (
        <div className="cell2">
          <span className={r.kind === 'tower' ? '' : 'mono'} data-data>{r.label}</span>
          <span className="s mono wrap">{r.detail}</span>
        </div>
      ),
    },
    {
      key: 'kind',
      label: t('ter.kindCol'),
      get: (r) => r.kind,
      render: (r) => <span className={`tag ${r.kind !== 'tower' ? 'acc' : ''}`}>{t(`ter.kind.${r.kind}` as Key)}</span>,
    },
    {
      key: 'subjects',
      label: t('ter.whoCol'),
      get: (r) => r.subject_count,
      render: (r) => (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', padding: '6px 0' }}>
          {Object.entries(r.cells).map(([sub, cell]) => {
            const p = pillFor(cell.tags);
            const role = shortRole(sub, labels) || sub;
            return (
              <button
                key={sub}
                type="button"
                className={p.cls}
                style={{ cursor: 'pointer' }}
                title={`${sub} · ${p.text} (${cell.count})`}
                onClick={() => setPickedCell({ row: r, subject: sub, cell })}
              >
                {role} · {p.text} ({fmtInt(cell.count)})
              </button>
            );
          })}
        </div>
      ),
    },
    { key: 'total_records', label: t('ter.recordsCol'), get: (r) => r.total_records, num: true },
  ], [labels]);

  return (
    <>
      <div className="parambar">
        <span className="label">{t('ter.topKLabel')}</span>
        <div className="seg" role="group" aria-label={t('ter.topKLabel')}>
          {[3, 5].map((k) => (
            <button key={k} type="button" className={`btn small ${topK === k ? 'on' : ''}`} onClick={() => setK(k)}>
              {t('ter.topKOpt', { k })}
            </button>
          ))}
        </div>
        <div className="seg" role="group" aria-label={t('ter.kindCol')} style={{ marginLeft: 'auto' }}>
          {(['all', 'asset', 'tower'] as const).map((k) => (
            <button key={k} type="button" className={`btn small ${kindFilter === k ? 'on' : ''}`} onClick={() => setKind(k)}>
              {t(k === 'all' ? 'ter.filterAll' : k === 'asset' ? 'ter.filterAsset' : 'ter.filterTower')}
            </button>
          ))}
        </div>
      </div>
      <SubjectChips subjects={subjects} />
      {q.isLoading ? <Skeleton /> : q.error || !q.data ? <ErrorState error={q.error} retry={() => q.refetch()} /> : q.data.rows === 0 ? (
        <Empty text={t('an.empty.territory')} />
      ) : (
        <section style={{ marginTop: 12 }}>
          <div className="ev-hero" data-level="1">
            <div className="grow">
              <p className="ev-hero-t">{headline(q.data.headline)}</p>
              <p className="small muted">{t('ter.subHero', { towers: q.data.tower_count, assets: q.data.asset_count })}</p>
            </div>
            <div className="vz-big">
              <span className="n">{fmtInt(filteredMatrix.length)}</span>
              <span className="l">{t('ter.overlapRows')}</span>
            </div>
          </div>

          <ChartFrame
            title={t('ter.chartTitle')}
            summary={headline(q.data.headline)}
            legend={
              <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                <span><span className="dot" /> {t('ter.legend')}</span>
                {q.data.subjects.map((sub) => <SubjectLabel key={sub} value={sub} subjects={subjects} variant="full" />)}
              </div>
            }
            table={(
              <div className="tablewrap">
                <table className="t">
                  <thead>
                    <tr>
                      <th>{t('ter.assetCol')}</th>
                      <th>{t('ter.kindCol')}</th>
                      {q.data.subjects.map((sub) => (
                        <th key={sub} className="mono">{shortRole(sub, labels) || sub}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMatrix.map((row) => (
                      <tr key={`${row.kind}-${row.key}`}>
                        <td>
                          <div className="cell2">
                            <span className={row.kind === 'tower' ? '' : 'mono'} data-data>{row.label}</span>
                            <span className="s mono wrap">{row.detail}</span>
                          </div>
                        </td>
                        <td><span className="tag">{t(`ter.kind.${row.kind}` as Key)}</span></td>
                        {q.data!.subjects.map((sub) => {
                          const c = row.cells[sub];
                          if (!c) return <td key={sub} className="muted">-</td>;
                          const p = pillFor(c.tags);
                          return (
                            <td key={sub}>
                              <button
                                type="button"
                                className={p.cls}
                                style={{ cursor: 'pointer' }}
                                onClick={() => setPickedCell({ row, subject: sub, cell: c })}
                                {...annotatableProps({
                                  kind: 'chart-mark',
                                  selectorKey: `territory-tbl:${row.kind}:${row.key}:${sub}`,
                                  label: `${row.label} · ${sub} (${c.count})`,
                                  citations: citesToCitations([c.cite]),
                                })}
                              >
                                {p.text} ({c.count})
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          >
            <TerritoryMatrix
              rows={filteredMatrix}
              subjects={q.data.subjects}
              labels={labels}
              onPick={(row, sub, cell) => {
                const fullRow = filteredMatrix.find((x) => x.kind === row.kind && x.key === row.key);
                const fullCell = fullRow?.cells[sub] || (cell as TerritoryCell);
                if (fullRow) setPickedCell({ row: fullRow, subject: sub, cell: fullCell });
              }}
            />
          </ChartFrame>

          <div style={{ marginTop: 14 }}>
            <Table
              rows={filteredMatrix.map((r, idx) => ({ ...r, rank: idx + 1 }))}
              cols={cols}
              rowKey={(r) => `${r.kind}-${r.key}`}
              rowAnnotate={(r) => ({
                kind: 'row',
                selectorKey: `territory-row:${r.kind}:${r.key}`,
                label: `${r.label} (${r.subject_count})`,
                citations: citesToCitations(Object.values(r.cells).map((c) => c.cite)),
              })}
              pageSize={25}
              defaultSort={{ key: 'rank', dir: 'asc' }}
            />
          </div>

          <CrossActions
            caseId={caseId}
            summaryText={headline(q.data.headline)}
            askPrompt={t('ter.askPrompt')}
            facts={filteredMatrix.slice(0, 3).flatMap((row): AskFact[] => {
              const firstCite = Object.values(row.cells).find((c) => c.cite)?.cite;
              return firstCite ? [{
                text: t('ter.factLine', { label: row.label, subs: row.subject_count, rows: row.total_records }),
                cite: { file_id: firstCite.file_id, file: nm[firstCite.file_id] || firstCite.file_id, line: firstCite.line },
              }] : [];
            })}
          />
          <UsedFiles used={q.data.files_used} />
          {q.data.ms != null && <p className="small muted">{t('an.ms', { ms: q.data.ms })}</p>}
        </section>
      )}

      {pickedCell && (
        <SidePanel title={pickedCell.row.label} onClose={() => setPickedCell(null)}>
          <p><PartyTag num={pickedCell.subject} labels={labels} /></p>
          <p className="small muted">{t(`ter.kind.${pickedCell.row.kind}` as Key)} · {pickedCell.row.detail}</p>
          <div className="panel grey" style={{ padding: 14, marginTop: 12 }}>
            <p className="small">{t('ter.cellCount', { n: pickedCell.cell.count })}</p>
            {pickedCell.cell.day_count != null && (
              <p className="small">{t('ter.dayNightSplit', { day: pickedCell.cell.day_count, night: pickedCell.cell.night_count ?? 0 })}</p>
            )}
            {pickedCell.cell.cell && <p className="mono small">{pickedCell.cell.cell}</p>}
            {pickedCell.cell.ips && <p className="mono small wrap">{pickedCell.cell.ips.join(', ')}</p>}
            {pickedCell.cell.cite && (
              <p style={{ marginTop: 8 }}>
                <CiteLink c={pickedCell.cell.cite} names={nm} caseId={caseId} />{' '}
                <Link className="btn small" to={`/cases/${caseId}/records?files=${encodeURIComponent(pickedCell.cell.cite.file_id)}&line=${pickedCell.cell.cite.line}`}>
                  {t('q.openRecords')}
                </Link>
              </p>
            )}
          </div>
        </SidePanel>
      )}
    </>
  );
}
