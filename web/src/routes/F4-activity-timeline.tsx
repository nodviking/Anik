// F4 Activity timeline: one lane per subject; shared-number events in the accent colour, joined across lanes.
import { useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { analysis } from '../lib/api';
import { Button, Load, PageHead, SidePanel, Table, useApi, KV } from '../components/ui';
import { Cites, PinButton, citesOf, Num, TowerLink } from '../components/evidence';
import { fmtDateTime, fmtDuration, fmtShortDM, fmtTime, ist, toInputDateTime, fromInputDateTime } from '../lib/format';
import { useSession } from '../shells/session';

const PRESETS: [string, number, number][] = [
  ['Two months', ist(2026, 9, 1), ist(2026, 10, 31, 23, 59)], ['October', ist(2026, 10, 1), ist(2026, 10, 31, 23, 59)], ['Week of 12-10', ist(2026, 10, 12), ist(2026, 10, 18, 23, 59)],
  ['Night of 14-10', ist(2026, 10, 14, 18), ist(2026, 10, 15, 6)], ['22:00 to 23:59 on 14-10', ist(2026, 10, 14, 22), ist(2026, 10, 14, 23, 59)],
];
export default function Timeline() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const from = sp.get('from') ? +sp.get('from')! || fromInputDateTime(sp.get('from')!)! : PRESETS[3][1];
  const to = sp.get('to') ? +sp.get('to')! || fromInputDateTime(sp.get('to')!)! : PRESETS[3][2];
  const subjects = sp.get('subjects')?.split(',');
  const q = useApi([caseId, 'timeline', from, to, subjects?.join()], () => analysis.timeline(caseId, { from, to, subjects }));
  const [sel, setSel] = useState<string | null>(null);
  const s = useSession();
  const svgRef = useRef<SVGSVGElement>(null);
  const setRange = (f: number, t: number) => { const n = new URLSearchParams(sp); n.set('from', String(f)); n.set('to', String(t)); setSp(n, { replace: true }); };
  const [ef, setEf] = useState(toInputDateTime(from)), [et, setEt] = useState(toInputDateTime(to));
  return (
    <Load q={q}>{(d) => {
      const lanes = (subjects || d.subs.map((x) => x.letter));
      const W = 1100, L = 60, laneH = 56, span = Math.max(1, to - from);
      const x = (t: number) => L + ((t - from) / span) * (W - L - 20);
      const ticks = 8;
      const events = d.events;
      const sharedBy = new Map<string, typeof events>();
      events.filter((e) => e.shared).forEach((e) => { const k = e.r.b_party; if (!sharedBy.has(k)) sharedBy.set(k, []); sharedBy.get(k)!.push(e); });
      const cur = events.find((e) => e.r.record_id === sel);
      return (
        <>
          <PageHead title="Activity timeline" sub={`All subjects on one time axis, IST. ${events.length} events from ${fmtDateTime(from)} to ${fmtDateTime(to)}.`} actions={s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' && <PinButton caseId={caseId} card={{ kind: 'timeline', title: `Timeline ${fmtDateTime(from)} to ${fmtDateTime(to)}`, lines: [`${events.length} events, ${lanes.join(', ')}`], citations: citesOf(events.map((e) => e.r)).slice(0, 300) }} label="Pin range to board" />} />
          <div className="row" style={{ marginBottom: 8 }}>{PRESETS.map(([l, f, t]) => <button key={l} className={`chip ${f === from && t === to ? 'on' : 'plain'}`} onClick={() => { setRange(f, t); setEf(toInputDateTime(f)); setEt(toInputDateTime(t)); }}>{l}</button>)}</div>
          <form className="row" style={{ marginBottom: 16 }} onSubmit={(e) => { e.preventDefault(); const f = fromInputDateTime(ef), t = fromInputDateTime(et); if (f && t && f < t) setRange(f, t); }}>
            <label className="small">From <input type="datetime-local" className="input" style={{ width: 230 }} value={ef} onChange={(e) => setEf(e.target.value)} /></label>
            <label className="small">To <input type="datetime-local" className="input" style={{ width: 230 }} value={et} onChange={(e) => setEt(e.target.value)} /></label>
            <Button type="submit" onClick={() => { const f = fromInputDateTime(ef), t = fromInputDateTime(et); if (f && t && f < t) setRange(f, t); }}>Set range</Button>
            <span className="small muted">Scroll the mouse wheel over the axis to zoom in place.</span>
          </form>
          <div className={cur ? 'with-panel' : ''}>
            <section className="panel lanes" style={{ overflowX: 'auto' }}>
              <svg ref={svgRef} viewBox={`0 0 ${W} ${lanes.length * laneH + 40}`} width="100%" role="img" aria-label="Timeline lanes"
                onWheel={(e) => { const rect = svgRef.current!.getBoundingClientRect(); const px = ((e.clientX - rect.left) / rect.width) * W; const t = from + ((px - L) / (W - L - 20)) * span; const k = e.deltaY > 0 ? 1.4 : 0.7; const nf = Math.round(t - (t - from) * k), nt = Math.round(t + (to - t) * k); if (nt - nf > 600000) setRange(nf, nt); }}>
                {Array.from({ length: ticks + 1 }, (_, i) => { const t = from + (span * i) / ticks; return <g key={i}><line x1={x(t)} x2={x(t)} y1={0} y2={lanes.length * laneH} stroke="var(--surface-3)" /><text x={x(t)} y={lanes.length * laneH + 16} textAnchor="middle">{span > 3 * 86400000 ? fmtShortDM(t) : `${fmtShortDM(t)} ${fmtTime(t)}`}</text></g>; })}
                <text x={W - 20} y={lanes.length * laneH + 34} textAnchor="end">Time, IST</text>
                {lanes.map((l, i) => <g key={l}><line x1={L} x2={W - 20} y1={i * laneH + laneH / 2} y2={i * laneH + laneH / 2} stroke="var(--border-strong)" /><text x={0} y={i * laneH + laneH / 2 + 4} fontSize="14" fontFamily="Inter" fontWeight="600">{l}</text></g>)}
                {[...sharedBy.values()].map((evs, k) => evs.length > 1 && evs.slice(1).map((e, j) => { const p = evs[j]; if (p.r.subject === e.r.subject || Math.abs(e.r.start_ts - p.r.start_ts) > span / 6) return null; return <line key={`${k}-${j}`} x1={x(p.r.start_ts)} y1={lanes.indexOf(p.r.subject) * laneH + laneH / 2} x2={x(e.r.start_ts)} y2={lanes.indexOf(e.r.subject) * laneH + laneH / 2} stroke="var(--accent)" strokeWidth={1} />; }))}
                {events.map((e) => { const li = lanes.indexOf(e.r.subject); if (li < 0) return null; const y = li * laneH + laneH / 2; const sms = e.r.call_type.startsWith('SMS'); return <g key={e.r.record_id} onClick={() => setSel(e.r.record_id)} style={{ cursor: 'pointer' }}><title>{fmtDateTime(e.r.start_ts)} {e.r.call_type} {e.r.b_party}</title>{sms ? <rect x={x(e.r.start_ts) - 4} y={y - 4} width={8} height={8} fill={e.shared ? 'var(--accent)' : 'var(--ink-3)'} /> : <circle cx={x(e.r.start_ts)} cy={y} r={sel === e.r.record_id ? 7 : 5} fill={e.shared ? 'var(--accent)' : 'var(--ink-3)'} stroke="var(--surface)" />}</g>; })}
              </svg>
              <p className="small muted">Circles are calls, squares are messages. Accent marks involve a number shared by two or more subjects; thin lines join them across lanes.</p>
            </section>
            <div style={{ marginTop: 16 }}><Table rows={events} rowKey={(e) => e.r.record_id} selected={sel} onRow={(e) => setSel(e.r.record_id)} defaultSort={{ key: 'time', dir: 'asc' }} cols={[
              { key: 'time', label: 'Time (IST)', get: (e) => e.r.start_ts, render: (e) => <span className="mono">{fmtDateTime(e.r.start_ts, true)}</span> },
              { key: 'subject', label: 'Subject', get: (e) => e.r.subject }, { key: 'type', label: 'Type', get: (e) => e.r.call_type },
              { key: 'other', label: 'Other number', get: (e) => e.r.b_party, render: (e) => <><Num caseId={caseId} n={e.r.b_party} />{e.shared && <span className="tag acc" style={{ marginLeft: 6 }}>shared</span>}</> },
              { key: 'dur', label: 'Duration', num: true, get: (e) => e.r.duration_s, render: (e) => fmtDuration(e.r.duration_s) },
              { key: 'cell', label: 'Tower', get: (e) => e.r.cell_first, render: (e) => <TowerLink caseId={caseId} cell={e.r.cell_first} /> },
            ]} /></div>
          </div>
          {cur && <SidePanel title={`${cur.r.subject} ${cur.r.call_type} ${fmtTime(cur.r.start_ts)}`} onClose={() => setSel(null)}>
            <KV rows={[['Time', fmtDateTime(cur.r.start_ts, true)], ['Other number', <Num caseId={caseId} n={cur.r.b_party} />], ['Duration', fmtDuration(cur.r.duration_s)], ['Tower', <TowerLink caseId={caseId} cell={cur.r.cell_first} />], ['Source', <Cites cites={citesOf([cur.r])} />]]} />
          </SidePanel>}
        </>
      );
    }}</Load>
  );
}
