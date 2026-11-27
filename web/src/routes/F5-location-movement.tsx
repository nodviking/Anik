// F5 Location and movement: ordered tower stops with playback. A tower is an area, not a position.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Pause, Play, Printer, Download } from 'lucide-react';
import { analyse, analysis } from '../lib/api';
import { HowLocationWorks } from '../components/LocationExplainer';
const gapText = (ms: number) => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
import { Button, Load, PageHead, Skeleton, useApi, Banner } from '../components/ui';
import { Cites, citesOf, TowerLink } from '../components/evidence';
import { fmtDateTime, fmtTime, toInputDateTime, fromInputDateTime } from '../lib/format';
import { downloadText, toCsv } from '../lib/download';
const MapView = lazy(() => import('../components/MapView'));

export default function Location() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  // Subject, from and to default on the server from the case: first suspect, reported day or authority period.
  const subject0 = sp.get('subject') || undefined;
  const from0 = sp.get('from') ? (+sp.get('from')! || fromInputDateTime(sp.get('from')!)!) : undefined;
  const to0 = sp.get('to') ? (+sp.get('to')! || fromInputDateTime(sp.get('to')!)!) : undefined;
  const compare = sp.get('compare') || '';
  const q = useApi([caseId, 'location', subject0, from0, to0, compare], () => analysis.location(caseId, { subject: subject0, from: from0, to: to0, compare: compare || undefined }));
  const [cur, setCur] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); setCur(null); };
  const stops = q.data?.main.stops || [];
  useEffect(() => { if (!playing) return; const id = setInterval(() => setCur((c) => { const n = (c ?? 0) + 1; if (n > stops.length) { setPlaying(false); return c; } return n; }), 1000); return () => clearInterval(id); }, [playing, stops.length]);
  useEffect(() => { const h = (e: KeyboardEvent) => { if ((e.target as HTMLElement).tagName === 'INPUT') return; if (e.key === 'ArrowRight') setCur((c) => Math.min(stops.length, (c ?? 0) + 1)); if (e.key === 'ArrowLeft') setCur((c) => Math.max(1, (c ?? 2) - 1)); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [stops.length]);
  const mapStops = useMemo(() => stops.map((s) => ({ n: s.n, lat: s.lat!, lon: s.lon!, label: `${s.area} ${fmtTime(s.first)}`, cell: s.cell })), [stops]);
  const cmpStops = useMemo(() => (q.data?.cmp?.stops || []).map((s) => ({ n: s.n, lat: s.lat!, lon: s.lon!, label: `${s.area} ${fmtTime(s.first)}`, cell: s.cell })), [q.data]);
  const rings = useMemo(() => (q.data?.rings || []).map((o) => { const t = q.data!.towers.find((x) => x.cell_id === o.cell)!; return { lat: t.lat, lon: t.lon }; }), [q.data]);
  const towers = useMemo(() => q.data?.towers || [], [q.data]);
  const cov = useApi([caseId, 'coverage'], () => analyse.coverage(caseId));
  return (
    <Load q={q}>{(d) => { const subject = d.subject, from = d.from ?? 0, to = d.to ?? 0; return (
      <>
        <PageHead eyebrow={<span className="mono">{caseId}</span>} title="Map" sub={`Tower areas that served subject ${subject}, in order. Tower area, not exact position.`} actions={<>
          <HowLocationWorks />
          <Button icon={<Download size={16} />} onClick={() => { analysis.locationExported(caseId, 'CSV'); downloadText(`${caseId}-location-${subject}.csv`, toCsv(['Stop', 'First', 'Last', 'Tower', 'Cell', 'Records'], stops.map((s) => [s.n, fmtDateTime(s.first), fmtDateTime(s.last), s.area, s.cell, s.count]), [`${caseId} subject ${subject}`, 'Tower shows approximate coverage area, not an exact position'])); }}>Export stops</Button>
          <Button icon={<Printer size={16} />} onClick={() => { analysis.locationExported(caseId, 'PDF'); window.print(); }}>Export map</Button>
        </>} />
        <div className="row" style={{ marginBottom: 12 }}>
          <label className="small">Subject <select className="input" style={{ width: 120 }} value={subject} onChange={(e) => set('subject', e.target.value)}>{d.subs.map((x) => <option key={x.letter}>{x.letter}</option>)}</select></label>
          <label className="small">Compare with <select className="input" style={{ width: 140 }} value={compare} onChange={(e) => set('compare', e.target.value || null)}><option value="">No comparison</option>{d.subs.filter((x) => x.letter !== subject).map((x) => <option key={x.letter}>{x.letter}</option>)}</select></label>
          <label className="small">From <input type="datetime-local" className="input" style={{ width: 220 }} value={toInputDateTime(from)} onChange={(e) => { const v = fromInputDateTime(e.target.value); if (v) set('from', String(v)); }} /></label>
          <label className="small">To <input type="datetime-local" className="input" style={{ width: 220 }} value={toInputDateTime(to)} onChange={(e) => { const v = fromInputDateTime(e.target.value); if (v) set('to', String(v)); }} /></label>
        </div>
        {d.window && <section className="map-hero" data-level="1" aria-label="Hand over window">
          <div className="grow"><span className="eyebrow" style={{ margin: 0 }}>Hand over window</span>
            <p className="map-hero-t">{fmtDateTime(d.window.from).slice(0, 10)}, {fmtTime(d.window.from)} to {fmtTime(d.window.to)}. Reported hand over at {fmtTime(d.handover!.at)}.</p>
            <div className="map-hero-subs">{d.present.map((p) => <button key={p.letter} type="button" className={`chip ${subject === p.letter && from === d.window!.from ? 'on' : ''}`} onClick={() => { const n = new URLSearchParams(sp); n.set('subject', p.letter); n.set('from', String(d.window!.from)); n.set('to', String(d.window!.to)); setSp(n, { replace: true }); setCur(null); }}><strong>{p.letter}</strong>&nbsp;{p.area.split(',')[0]} {fmtTime(p.at)}</button>)}</div>
          </div>
          <Button kind="primary" icon={<Play size={16} />} onClick={() => { const n = new URLSearchParams(sp); n.set('from', String(d.window!.from)); n.set('to', String(d.window!.to)); setSp(n, { replace: true }); setCur(0); setPlaying(true); }}>Replay the window</Button>
        </section>}
        {d.main.unknown.length > 0 && <Banner link={{ label: 'Import the tower list', to: '/reference/towers/import' }}>{d.main.unknown.length} records at unknown towers are not on the map.</Banner>}
        <div className="grid">
          <div className="span-8">
            <div className="row" style={{ marginBottom: 8 }}><span className="chip plain">Range {fmtDateTime(from)} to {fmtDateTime(to)}</span>{cov.data && <span className="chip plain" title="Legal authority">Authority {cov.data.refs.join(', ')}: {fmtDateTime(cov.data.from).slice(0, 10)} to {fmtDateTime(cov.data.to).slice(0, 10)}</span>}</div>
            <Suspense fallback={<Skeleton />}><MapView towers={towers} places={d.places} labels={false} stops={mapStops} compare={cmpStops} rings={rings} current={cur} onStop={setCur} highlight={stops.find((s) => s.n === cur)?.cell} stopLine="dotted" height="calc(100vh - 380px)" /></Suspense>
            <div className="row" style={{ marginTop: 8 }}>
              <Button icon={playing ? <Pause size={16} /> : <Play size={16} />} onClick={() => { if (!playing && (cur == null || cur >= stops.length)) setCur(0); setPlaying(!playing); }} disabled={!stops.length}>{playing ? 'Pause' : 'Play'}</Button>
              <Button small onClick={() => setCur((c) => Math.max(1, (c ?? 2) - 1))}>Previous stop</Button><Button small onClick={() => setCur((c) => Math.min(stops.length, (c ?? 0) + 1))}>Next stop</Button>
              <span className="small muted">Left and Right keys step through stops. {compare && `Dashed: subject ${compare}. Rings: same tower within 45 minutes.`}</span>
            </div>
            {d.unknownAll > 0 && <p className="small muted">{d.unknownAll} records of {subject} in the whole period are at unknown towers.</p>}
          </div>
          <aside className="span-4 stack">
            <section className="panel flush"><div className="panel-head"><h2>Stops</h2><span className="small muted">{stops.length}</span></div>
              <ol className="list-ruled" style={{ padding: '0 16px' }}>{stops.map((s, i) => <li key={s.n} className="item" style={{ cursor: 'pointer', background: cur === s.n ? 'var(--surface-2)' : undefined, flexWrap: 'wrap' }} onClick={() => setCur(s.n)}>
                {i > 0 && <div className="small muted" style={{ width: '100%', marginTop: -6 }}>Unknown for {gapText(s.first - stops[i - 1].last)}</div>}
                <span className="stop-mk" style={{ width: 24, height: 24, flex: 'none' }}>{s.n}</span>
                <div className="grow"><div><span className="nowrap">{fmtTime(s.first)}{s.last !== s.first && ` to ${fmtTime(s.last)}`}</span> <TowerLink caseId={caseId} cell={s.cell} /></div><div className="small muted">{s.count} record{s.count > 1 ? 's' : ''} <Cites cites={citesOf(s.records)} max={1} /></div></div></li>)}
                {stops.length === 0 && <li className="item muted">No located records in this window.</li>}</ol>
            </section>
            {d.rings.length > 0 && <section className="panel"><h2 style={{ marginBottom: 6 }}>Same tower within 45 minutes</h2>{d.rings.map((o) => <p key={o.id} className="small">{o.area}: {o.a.subject} {fmtTime(o.a.start_ts)}, {o.b.subject} {fmtTime(o.b.start_ts)} <Cites cites={citesOf([o.a, o.b])} max={2} /></p>)}<Link to={`/cases/${caseId}/analysis/colocation?pair=${subject}${compare}`} className="small">Open co-location</Link></section>}
            {cov.data && <section className="panel"><h2 style={{ marginBottom: 8 }}>Coverage</h2>{cov.data.rows.map((c) => <div key={c.letter} style={{ marginBottom: 10 }}>
              <div className="row-between small"><strong>Subject {c.letter}</strong><span className="muted">{c.days} of {cov.data!.total} days, {c.share} percent with cell ID</span></div>
              <div style={{ height: 8, background: 'var(--surface-3)', borderRadius: 4, marginTop: 4 }}><div style={{ width: `${Math.min(100, (c.days / cov.data!.total) * 100)}%`, height: 8, background: 'var(--ink)', borderRadius: 4 }} /></div>
              {c.gaps[0] && <div className="small muted" style={{ marginTop: 2 }}>Longest gap {c.gaps[0].hours} h from {fmtDateTime(c.gaps[0].from)}</div>}
            </div>)}</section>}
            <section className="panel"><h2 style={{ marginBottom: 6 }}>Usual towers of {subject}</h2><p className="small">Night: {d.usual.night.slice(0, 3).map((t) => `${t.area} (${t.count})`).join(', ') || 'none'}</p><p className="small">Day: {d.usual.day.slice(0, 3).map((t) => `${t.area} (${t.count})`).join(', ') || 'none'}</p></section>
          </aside>
        </div>
      </>
    ); }}</Load>
  );
}
