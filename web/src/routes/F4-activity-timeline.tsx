// F4 Activity timeline: one lane per subject; shared-number events in the accent colour, joined across lanes.
import { useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { analysis } from '../lib/api';
import { Button, Load, PageHead, SidePanel, Table, useApi, KV } from '../components/ui';
import { Cites, PinButton, citesOf, Num, TowerLink } from '../components/evidence';
import { fmtDateTime, fmtDuration, fmtShortDM, fmtTime, toInputDateTime, fromInputDateTime } from '../lib/format';
import { useSession } from '../shells/session';

export default function Timeline() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const from0 = sp.get('from') ? +sp.get('from')! || fromInputDateTime(sp.get('from')!)! : undefined;
  const to0 = sp.get('to') ? +sp.get('to')! || fromInputDateTime(sp.get('to')!)! : undefined;
  const subjects = sp.get('subjects')?.split(',');
  const q = useApi([caseId, 'timeline', from0, to0, subjects?.join()], () => analysis.timeline(caseId, { from: from0, to: to0, subjects }));
  const [sel, setSel] = useState<string | null>(null);
  const s = useSession();
  const svgRef = useRef<SVGSVGElement>(null);
  const setRange = (f: number, t: number) => { const n = new URLSearchParams(sp); n.set('from', String(f)); n.set('to', String(t)); setSp(n, { replace: true }); };
  const [ef, setEf] = useState(from0 ? toInputDateTime(from0) : ''), [et, setEt] = useState(to0 ? toInputDateTime(to0) : '');
  return (
    <Load q={q}>{(d) => {
      const from = d.from, to = d.to, PRESETS = d.presets;
      const lanes = (subjects || d.subs.map((x) => x.letter));
      const W = 1100, L = 92, laneH = 56, span = Math.max(1, to - from);
      const x = (t: number) => L + ((t - from) / span) * (W - L - 20);
      const ticks = 8;
      const events = d.events;
      const sharedBy = new Map<string, typeof events>();
      events.filter((e) => e.shared).forEach((e) => { const k = e.r.b_party; if (!sharedBy.has(k)) sharedBy.set(k, []); sharedBy.get(k)!.push(e); });
      const cur = events.find((e) => e.r.record_id === sel);
      return (
        <>
          <PageHead title="Activity timeline" sub={`All subjects on one time axis, IST. ${events.length} events from ${fmtDateTime(from)} to ${fmtDateTime(to)}.`} actions={s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' && <PinButton caseId={caseId} card={{ kind: 'timeline', title: `Timeline ${fmtDateTime(from)} to ${fmtDateTime(to)}`, lines: [`${events.length} events, ${lanes.join(', ')}`], citations: citesOf(events.map((e) => e.r)).slice(0, 300) }} label="Pin range to board" />} />
          <div className="parambar" style={{ justifyContent: 'space-between' }}>
            <div className="row">{PRESETS.map(([l, f, t]) => <button key={l} className={`chip ${f === from && t === to ? 'on' : 'plain'}`} onClick={() => { setRange(f, t); setEf(toInputDateTime(f)); setEt(toInputDateTime(t)); }}>{l}</button>)}</div>
            <form className="row" onSubmit={(e) => { e.preventDefault(); const f = fromInputDateTime(ef), t = fromInputDateTime(et); if (f && t && f < t) setRange(f, t); }}>
              <label className="small">From <input type="datetime-local" className="input" style={{ width: 210 }} value={ef} onChange={(e) => setEf(e.target.value)} /></label>
              <label className="small">To <input type="datetime-local" className="input" style={{ width: 210 }} value={et} onChange={(e) => setEt(e.target.value)} /></label>
              <Button type="submit" onClick={() => { const f = fromInputDateTime(ef), t = fromInputDateTime(et); if (f && t && f < t) setRange(f, t); }}>Set range</Button>
            </form>
          </div>
          <div className={cur ? 'with-panel' : ''}>
            <section className="panel lanes" style={{ overflowX: 'auto' }}>
              <svg ref={svgRef} viewBox={`0 0 ${W} ${lanes.length * laneH + 44}`} width="100%" role="img" aria-label="Timeline lanes"
                onWheel={(e) => { const rect = svgRef.current!.getBoundingClientRect(); const px = ((e.clientX - rect.left) / rect.width) * W; const t = from + ((px - L) / (W - L - 20)) * span; const k = e.deltaY > 0 ? 1.4 : 0.7; const nf = Math.round(t - (t - from) * k), nt = Math.round(t + (to - t) * k); if (nt - nf > 600000) setRange(nf, nt); }}>
                {Array.from({ length: ticks + 1 }, (_, i) => { const t = from + (span * i) / ticks; return <g key={i}><line x1={x(t)} x2={x(t)} y1={4} y2={lanes.length * laneH - 4} stroke="var(--border)" strokeDasharray={i > 0 && i < ticks ? '2 3' : undefined} /><text x={x(t)} y={lanes.length * laneH + 18} textAnchor="middle">{span > 3 * 86400000 ? fmtShortDM(t) : `${fmtShortDM(t)} ${fmtTime(t)}`}</text></g>; })}
                <text x={W - 20} y={lanes.length * laneH + 36} textAnchor="end" fill="var(--ink-3)">Time, IST · scroll wheel over axis to zoom</text>
                {lanes.map((l, i) => <g key={l}><rect x={L} y={i * laneH + laneH / 2 - 8} width={W - L - 20} height={16} rx={8} fill="var(--surface-2)" /><line x1={L} x2={W - 20} y1={i * laneH + laneH / 2} y2={i * laneH + laneH / 2} stroke="var(--border-strong)" /><text x={0} y={i * laneH + laneH / 2 + 5} fontSize="13" fontWeight="600" fill="var(--ink)">Subject {l}</text></g>)}
                {(cur && sharedBy.has(cur.r.b_party) ? [sharedBy.get(cur.r.b_party)!] : []).map((evs, k) => evs.length > 1 && evs.slice(1).map((e, j) => { const p = evs[j]; if (p.r.subject === e.r.subject) return null; return <line key={`${k}-${j}`} x1={x(p.r.start_ts)} y1={lanes.indexOf(p.r.subject) * laneH + laneH / 2} x2={x(e.r.start_ts)} y2={lanes.indexOf(e.r.subject) * laneH + laneH / 2} stroke="var(--accent-line)" strokeWidth={1.75} strokeOpacity={0.9} />; }))}
                {events.map((e) => { const li = lanes.indexOf(e.r.subject); if (li < 0) return null; const y = li * laneH + laneH / 2; const sms = e.r.call_type.startsWith('SMS'); const isSel = sel === e.r.record_id; return <g key={e.r.record_id} onClick={() => setSel(e.r.record_id)} style={{ cursor: 'pointer' }}><title>{fmtDateTime(e.r.start_ts)} {e.r.call_type} {e.r.b_party}</title>{sms ? <rect x={x(e.r.start_ts) - (isSel ? 5.5 : 4)} y={y - (isSel ? 5.5 : 4)} width={isSel ? 11 : 8} height={isSel ? 11 : 8} rx={2} fill={e.shared ? 'var(--accent)' : 'var(--ink-2)'} stroke="var(--surface)" strokeWidth={1.5} /> : <circle cx={x(e.r.start_ts)} cy={y} r={isSel ? 7 : e.shared ? 5.5 : 4.5} fill={e.shared ? 'var(--accent)' : 'var(--ink-2)'} stroke="var(--surface)" strokeWidth={1.5} />}</g>; })}
              </svg>
              <p className="vz-legend" style={{ marginTop: 10 }}>
                <span><span className="sw" style={{ borderRadius: '50%', background: 'var(--ink-2)' }} />Call</span>
                <span><span className="sw" style={{ background: 'var(--ink-2)' }} />Message</span>
                <span><span className="sw" style={{ borderRadius: '50%', background: 'var(--accent)' }} />Number shared by subjects; select one to trace it across lanes</span>
              </p>
            </section>
            <div style={{ marginTop: 16 }}><Table rows={events} rowKey={(e) => e.r.record_id} selected={sel} onRow={(e) => setSel(e.r.record_id)} defaultSort={{ key: 'time', dir: 'asc' }} cols={[
              { key: 'time', label: 'Time (IST)', get: (e) => e.r.start_ts, render: (e) => <span className="nowrap">{fmtDateTime(e.r.start_ts, true)}</span> },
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
