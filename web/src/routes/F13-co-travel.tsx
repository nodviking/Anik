// F13 Co-travel and convoy: daily tower sequences matched with a time-aware LCS, alerts, and a movement replay.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { analyse } from '../lib/api';
import { Banner, Button, Confirm, Empty, Field, Load, PageHead, Skeleton, Table, useApi, useToast } from '../components/ui';
import { Cites } from '../components/evidence';
import { ResultActions } from '../components/AnalyseFrame';
import { fmtDate, fmtDateTime, fmtTime } from '../lib/format';
import type { MapMover, MapPath } from '../components/MapView';

const MapView = lazy(() => import('../components/MapView'));

export default function CoTravel() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const win = +(sp.get('win') || 10), minRun = +(sp.get('run') || 4), near = +(sp.get('near') || 1.5);
  const set = (p: Record<string, string | null>) => { const n = new URLSearchParams(sp); for (const [k, v] of Object.entries(p)) { if (v) n.set(k, v); else n.delete(k); } setSp(n, { replace: true }); };
  const q = useApi([caseId, 'cotravel', win, minRun, near], () => analyse.coTravel(caseId, { windowMin: win, minRun, nearKm: near }));
  const qc = useQueryClient();
  const toast = useToast();
  const [dis, setDis] = useState<string | null>(null);
  return (
    <>
      <PageHead eyebrow="Analyse" title="Co-travel and convoy" sub="Numbers whose tower areas change together through the day, with or without direct calls." />
      <div className="parambar">
        <Field label="Time window, minutes" id="ct-w"><input id="ct-w" className="input" style={{ width: 100 }} value={win} onChange={(e) => set({ win: e.target.value.replace(/\D/g, '') || '10' })} /></Field>
        <Field label="Minimum run" id="ct-r"><input id="ct-r" className="input" style={{ width: 100 }} value={minRun} onChange={(e) => set({ run: e.target.value.replace(/\D/g, '') || '4' })} /></Field>
        <Field label="Near sites within, km" id="ct-n"><input id="ct-n" className="input" style={{ width: 100 }} value={near} onChange={(e) => set({ near: e.target.value.replace(/[^\d.]/g, '') || '1.5' })} /></Field>
      </div>
      <Load q={q}>{(d) => {
        const sel = d.pairs.find((p) => `${p.a}${p.b}${p.day}` === sp.get('sel')) || d.pairs.find((p) => p.a === sp.get('a') && p.b === sp.get('b') && String(p.day) === sp.get('day')) || d.pairs.find((p) => p.b.startsWith('+')) || d.pairs[0];
        return (
          <>
            {d.alerts.filter((a) => a.status === 'Open').map((a) => (
              <Banner key={a.id}>{a.text} <span className="row" style={{ marginLeft: 8, display: 'inline-flex' }}>
                <Button small kind="primary" onClick={async () => { const p = d.pairs.find((x) => [x.a, x.b].join('') === a.pair.join('')); if (p) { const f = await analyse.saveDraft(caseId, p.sentence, p.run.flatMap((r) => [r.a.src, r.b.src]), 'Co-movement alert', `/cases/${caseId}/analysis/cotravel`); toast(`Saved as finding ${f.id}, unverified.`); } await analyse.alert(caseId, a.id, 'confirm'); qc.invalidateQueries({ queryKey: [caseId] }); }}>Confirm</Button>
                <Button small onClick={() => setDis(a.id)}>Dismiss</Button></span>
              </Banner>
            ))}
            {d.pairs.length === 0 ? <Empty text="No pair moved together at these settings." /> : <>
              <p className="answerline">{sel.sentence}</p>
              <Table rows={d.pairs} rowKey={(p) => `${p.a}${p.b}${p.day}`} selected={`${sel.a}${sel.b}${sel.day}`} onRow={(p) => set({ sel: `${p.a}${p.b}${p.day}`, a: null, b: null, day: null })} defaultSort={{ key: 'score', dir: 'desc' }} pageSize={15} cols={[
                { key: 'pair', label: 'Pair', get: (p) => p.a + p.b, render: (p) => <strong>{p.a} and {p.b.startsWith('+') ? p.b.slice(3) : p.b}</strong> },
                { key: 'day', label: 'Day', get: (p) => p.day, render: (p) => <span className="nowrap">{fmtDate(p.day)}</span> },
                { key: 'run', label: 'Run', num: true, get: (p) => p.run.length },
                { key: 'total', label: 'Matches', num: true, get: (p) => p.total },
                { key: 'sites', label: 'Sites', num: true, get: (p) => p.sites },
                { key: 'direct', label: 'Direct calls', num: true, get: (p) => p.direct },
                { key: 'score', label: 'Score', num: true, get: (p) => p.score },
              ]} />
              <Replay key={`${sel.a}${sel.b}${sel.day}`} caseId={caseId} pair={sel} />
              <ResultActions caseId={caseId} title={`${sel.a} and ${sel.b} moved together`} lines={[sel.sentence]} cites={sel.run.flatMap((r) => [r.a.src, r.b.src])} ask={`Did ${sel.a} and ${sel.b} travel together on ${fmtDate(sel.day)}?`} statement={sel.sentence} />
              <details className="method"><summary>Method</summary><p className="small body2">Each number's daily tower sequence comes from CDR and IPDR events, with repeats collapsed. Two events match when they are at the same site or at sites within {near} km, and within {win} minutes. A time-aware longest common subsequence finds the longest run of consecutive matches. Score: 10 per run step, 2 per match, 3 per distinct site, times 1.5 when there is no direct contact. Tower areas are approximate.</p></details>
            </>}
            {dis && <Confirm title="Dismiss this alert?" body={<p>The alert stays in case activity with your reason.</p>} action="Dismiss alert" reason onClose={() => setDis(null)} onConfirm={async (r) => { await analyse.alert(caseId, dis, 'dismiss', r); qc.invalidateQueries({ queryKey: [caseId] }); }} />}
          </>
        );
      }}</Load>
    </>
  );
}

type Pair = Awaited<ReturnType<typeof analyse.coTravel>>['pairs'][number];
const SPEEDS = [1, 4, 16];
function Replay({ caseId, pair }: { caseId: string; pair: Pair }) {
  const q = useApi([caseId, 'replay', pair.a, pair.b, pair.day], () => analyse.replay(caseId, pair.a, pair.b, pair.day));
  return <Load q={q}>{(d) => <ReplayInner pair={pair} a={d.a} b={d.b} />}</Load>;
}
type SeqE = Awaited<ReturnType<typeof analyse.replay>>['a'][number];
function at(seq: SeqE[], t: number) {
  if (!seq.length) return null;
  if (t <= seq[0].t) return seq[0].pos!;
  for (let i = 1; i < seq.length; i++) if (t <= seq[i].t) { const p = seq[i - 1], n = seq[i], f = (t - p.t) / (n.t - p.t || 1); return { lat: p.pos!.lat + (n.pos!.lat - p.pos!.lat) * f, lon: p.pos!.lon + (n.pos!.lon - p.pos!.lon) * f }; }
  return seq[seq.length - 1].pos!;
}
function ReplayInner({ pair, a, b }: { pair: Pair; a: SeqE[]; b: SeqE[] }) {
  const from = Math.min(a[0]?.t ?? pair.day, b[0]?.t ?? pair.day), to = Math.max(a[a.length - 1]?.t ?? pair.day, b[b.length - 1]?.t ?? pair.day);
  const [t, setT] = useState(from);
  const [play, setPlay] = useState(false);
  const [speed, setSpeed] = useState(4);
  const raf = useRef(0);
  useEffect(() => {
    if (!play) return;
    let last = performance.now();
    const tick = (now: number) => { const dt = now - last; last = now; setT((x) => { const n = x + dt * speed * 60; if (n >= to) { setPlay(false); return to; } return n; }); raf.current = requestAnimationFrame(tick); };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [play, speed, to]);
  const events = useMemo(() => [...a, ...b].map((e) => e.t).sort((x, y) => x - y), [a, b]);
  const step = (dir: 1 | -1) => { setPlay(false); const n = dir === 1 ? events.find((e) => e > t + 1000) : [...events].reverse().find((e) => e < t - 1000); if (n != null) setT(n); };
  const passed = new Set(pair.run.filter((r) => Math.max(r.a.t, r.b.t) <= t).map((r) => r.a.cell));
  const paths: MapPath[] = [{ id: 'a', pts: a.map((e) => [e.pos!.lat, e.pos!.lon]), style: 'solid', tone: 'ink' }, { id: 'b', pts: b.map((e) => [e.pos!.lat, e.pos!.lon]), style: 'dashed', tone: 'accent' }];
  const pa = at(a, t), pb = at(b, t);
  const movers: MapMover[] = [...(pa ? [{ id: 'A', lat: pa.lat, lon: pa.lon, label: `${pair.a} at ${fmtTime(t)}`, tone: 'ink' as const }] : []), ...(pb ? [{ id: 'B', lat: pb.lat, lon: pb.lon, label: `${pair.b} at ${fmtTime(t)}`, tone: 'accent' as const }] : [])];
  const towers = useMemo(() => { const m = new Map<string, { cell_id: string; area: string; lat: number; lon: number }>(); for (const e of [...a, ...b]) m.set(e.cell, { cell_id: e.cell, area: e.pos!.area, lat: e.pos!.lat, lon: e.pos!.lon }); return [...m.values()]; }, [a, b]);
  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <div className="panel-head"><h2>Replay movement, {fmtDate(pair.day)}</h2><span className="small muted">Solid ink: {pair.a}. Dashed orange: {pair.b}.</span></div>
      <Suspense fallback={<Skeleton />}><MapView towers={towers} paths={paths} movers={movers} highlight={[...passed].pop() || null} height={420} /></Suspense>
      <div className="row" style={{ marginTop: 12 }} role="group" aria-label="Replay controls">
        <Button small icon={<SkipBack size={14} />} onClick={() => step(-1)}>Step back</Button>
        <Button small kind="primary" icon={play ? <Pause size={14} /> : <Play size={14} />} onClick={() => { if (t >= to) setT(from); setPlay(!play); }}>{play ? 'Pause' : 'Play'}</Button>
        <Button small icon={<SkipForward size={14} />} onClick={() => step(1)}>Step</Button>
        <span className="filterbar" style={{ margin: 0 }}><span className="seg">{SPEEDS.map((x) => <button key={x} className={speed === x ? 'on' : ''} onClick={() => setSpeed(x)}>{x}x</button>)}</span></span>
        <span className="mono" style={{ marginLeft: 'auto' }} data-replay-time>{fmtDateTime(t, true)}</span>
      </div>
      <input type="range" aria-label="Replay time" min={from} max={to} step={1000} value={t} onChange={(e) => { setPlay(false); setT(+e.target.value); }} style={{ width: '100%', marginTop: 8 }} />
      <div className="grid" style={{ marginTop: 12 }}>
        {[[pair.a, 'a'], [pair.b, 'b']].map(([l, k]) => (
          <div key={k} className="span-6">
            <div className="label" style={{ marginBottom: 6 }}>Matched events of {l}</div>
            <ul className="list-ruled small">{pair.run.map((r, i) => { const e = k === 'a' ? r.a : r.b; return <li key={i} className="row" style={{ padding: '6px 0', color: Math.max(r.a.t, r.b.t) <= t ? 'var(--ink)' : 'var(--ink-3)' }}><span className="nowrap">{fmtTime(e.t)}</span><span className="grow">{towers.find((x) => x.cell_id === e.cell)?.area} <span className="mono muted">{e.cell}</span>{r.rel === 'near' && <span className="tag">near site</span>}</span><Cites cites={[e.src]} max={1} /></li>; })}</ul>
          </div>
        ))}
      </div>
    </section>
  );
}
