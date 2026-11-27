// F5 Location and movement: ordered tower stops with playback. A tower is an area, not a position.
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Pause, Play, Printer, Download } from 'lucide-react';
import { analysis } from '../lib/api';
import { Button, Load, PageHead, Skeleton, useApi, Banner } from '../components/ui';
import { Cites, citesOf, TowerLink } from '../components/evidence';
import { fmtDateTime, fmtTime, ist, toInputDateTime, fromInputDateTime } from '../lib/format';
import { downloadText, toCsv } from '../lib/download';
const MapView = lazy(() => import('../components/MapView'));

export default function Location() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const subject = sp.get('subject') || 'A';
  const from = sp.get('from') ? (+sp.get('from')! || fromInputDateTime(sp.get('from')!)!) : ist(2026, 10, 14, 18);
  const to = sp.get('to') ? (+sp.get('to')! || fromInputDateTime(sp.get('to')!)!) : from + 12 * 3600000;
  const compare = sp.get('compare') || '';
  const q = useApi([caseId, 'location', subject, from, to, compare], () => analysis.location(caseId, { subject, from, to, compare: compare || undefined }));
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
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Location and movement" sub={`Towers that served subject ${subject} from ${fmtDateTime(from)} to ${fmtDateTime(to)}, in order. Night windows are the default.`} actions={<>
          <Button icon={<Download size={16} />} onClick={() => { analysis.locationExported(caseId, 'CSV'); downloadText(`${caseId}-location-${subject}.csv`, toCsv(['Stop', 'First', 'Last', 'Tower', 'Cell', 'Records'], stops.map((s) => [s.n, fmtDateTime(s.first), fmtDateTime(s.last), s.area, s.cell, s.count]), [`${caseId} subject ${subject}`, 'Tower shows approximate coverage area, not an exact position'])); }}>Export stops</Button>
          <Button kind="primary" icon={<Printer size={16} />} onClick={() => { analysis.locationExported(caseId, 'PDF'); window.print(); }}>Export map</Button>
        </>} />
        <div className="row" style={{ marginBottom: 12 }}>
          <label className="small">Subject <select className="input" style={{ width: 120 }} value={subject} onChange={(e) => set('subject', e.target.value)}>{d.subs.map((x) => <option key={x.letter}>{x.letter}</option>)}</select></label>
          <label className="small">Compare with <select className="input" style={{ width: 140 }} value={compare} onChange={(e) => set('compare', e.target.value || null)}><option value="">No comparison</option>{d.subs.filter((x) => x.letter !== subject).map((x) => <option key={x.letter}>{x.letter}</option>)}</select></label>
          <label className="small">From <input type="datetime-local" className="input" style={{ width: 220 }} value={toInputDateTime(from)} onChange={(e) => { const v = fromInputDateTime(e.target.value); if (v) set('from', String(v)); }} /></label>
          <label className="small">To <input type="datetime-local" className="input" style={{ width: 220 }} value={toInputDateTime(to)} onChange={(e) => { const v = fromInputDateTime(e.target.value); if (v) set('to', String(v)); }} /></label>
        </div>
        {d.main.unknown.length > 0 && <Banner link={{ label: 'Import the tower list', to: '/reference/towers/import' }}>{d.main.unknown.length} records at unknown towers are not on the map.</Banner>}
        <div className="grid">
          <div className="span-8">
            <Suspense fallback={<Skeleton />}><MapView towers={towers} stops={mapStops} compare={cmpStops} rings={rings} current={cur} onStop={setCur} highlight={stops.find((s) => s.n === cur)?.cell} /></Suspense>
            <div className="row" style={{ marginTop: 8 }}>
              <Button icon={playing ? <Pause size={16} /> : <Play size={16} />} onClick={() => { if (!playing && (cur == null || cur >= stops.length)) setCur(0); setPlaying(!playing); }} disabled={!stops.length}>{playing ? 'Pause' : 'Play'}</Button>
              <Button small onClick={() => setCur((c) => Math.max(1, (c ?? 2) - 1))}>Previous stop</Button><Button small onClick={() => setCur((c) => Math.min(stops.length, (c ?? 0) + 1))}>Next stop</Button>
              <span className="small muted">Left and Right keys step through stops. {compare && `Dashed: subject ${compare}. Rings: same tower within 45 minutes.`}</span>
            </div>
            {d.unknownAll > 0 && <p className="small muted">{d.unknownAll} records of {subject} in the whole period are at unknown towers.</p>}
          </div>
          <aside className="span-4 stack">
            <section className="panel flush"><div className="panel-head"><h2>Stops</h2><span className="small muted">{stops.length}</span></div>
              <ol className="list-ruled" style={{ padding: '0 16px' }}>{stops.map((s) => <li key={s.n} className="item" style={{ cursor: 'pointer', background: cur === s.n ? 'var(--accent-12)' : undefined }} onClick={() => setCur(s.n)}>
                <span className="stop-mk" style={{ width: 24, height: 24, flex: 'none' }}>{s.n}</span>
                <div className="grow"><div><span className="mono">{fmtTime(s.first)}{s.last !== s.first && ` to ${fmtTime(s.last)}`}</span> <TowerLink caseId={caseId} cell={s.cell} /></div><div className="small muted">{s.count} record{s.count > 1 ? 's' : ''} <Cites cites={citesOf(s.records)} max={1} /></div></div></li>)}
                {stops.length === 0 && <li className="item muted">No located records in this window.</li>}</ol>
            </section>
            {d.rings.length > 0 && <section className="panel"><h2 style={{ marginBottom: 6 }}>Same tower within 45 minutes</h2>{d.rings.map((o) => <p key={o.id} className="small">{o.area}: {o.a.subject} {fmtTime(o.a.start_ts)}, {o.b.subject} {fmtTime(o.b.start_ts)} <Cites cites={citesOf([o.a, o.b])} max={2} /></p>)}<Link to={`/cases/${caseId}/analysis/colocation?pair=${subject}${compare}`} className="small">Open co-location</Link></section>}
            <section className="panel"><h2 style={{ marginBottom: 6 }}>Usual towers of {subject}</h2><p className="small">Night: {d.usual.night.slice(0, 3).map((t) => `${t.area} (${t.count})`).join(', ') || 'none'}</p><p className="small">Day: {d.usual.day.slice(0, 3).map((t) => `${t.area} (${t.count})`).join(', ') || 'none'}</p></section>
          </aside>
        </div>
      </>
    )}</Load>
  );
}
