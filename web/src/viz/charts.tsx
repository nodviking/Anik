// Shared visuals (docs/data-display.md). Grey for context, accent for the one thing that matters, direct labels,
// tabular numerals, the reported hand over time as an annotation wherever time is an axis, a Show as table toggle,
// and every mark opens its source rows. Colours come from tokens only.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useEvidence } from '../components/evidence';
import { fmtDate, fmtInt, fmtMsisdn, fmtTime } from '../lib/format';
import type { Citation } from '../server/types';
import type { CalendarData, FileBar, Lane, PresenceDot, RankRow, RibbonLane, RouteData } from './data';

/** Measures the container so a chart draws at its real width: text stays at 12 px, never scaled down. */
function useWidth(fallback = 900): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => { const x = Math.round(el.getBoundingClientRect().width); if (x > 0) setW(x); });
    ro.observe(el); setW(Math.round(el.getBoundingClientRect().width) || fallback);
    return () => ro.disconnect();
  }, [fallback]);
  return [ref, w];
}

/** Fits a label into a column of width px at 12 px text. */
const fit = (s: string, px: number) => { const n = Math.floor((px - 14) / 6.6); return s.length > n ? s.slice(0, Math.max(4, n - 1)) + '.' : s; };
const short = (n: string) => (/^\+91\d{10}$/.test(n) ? n.slice(3) : n);

/** Frame for every chart: a title that states the finding, the chart or its table, and a text summary. */
export function ChartFrame({ title, summary, table, children, actions, level }: { title: ReactNode; summary: string; table: { cols: string[]; rows: (string | number)[][] }; children: ReactNode; actions?: ReactNode; level?: 1 | 2 }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <figure className="vz" data-level={level}>
      <figcaption className="vz-head"><span className="vz-title">{title}</span>
        <span className="vz-actions">{actions}<button type="button" className="vz-toggle" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>{asTable ? 'Show as chart' : 'Show as table'}</button></span>
      </figcaption>
      <p className="sr-only">{summary}</p>
      {asTable ? (
        <div className="tablewrap vz-table" tabIndex={0}><table className="t"><thead><tr>{table.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{table.rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={typeof v === 'number' ? 'num' : ''}>{typeof v === 'number' ? fmtInt(v) : v}</td>)}</tr>)}</tbody></table></div>
      ) : <div aria-hidden="true">{children}</div>}
    </figure>
  );
}

function useOpen() { const open = useEvidence(); return (title: string, cites: Citation[]) => open({ title, cites }); }

// ---------------------------------------------------------------- ranked bar list
export function RankedBars({ rows, title, label = (r: RankRow) => <span className="mono">{fmtMsisdn(r.label)}</span> }: { rows: RankRow[]; title: ReactNode; label?: (r: RankRow) => ReactNode }) {
  const open = useOpen();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ChartFrame title={title} summary={rows.map((r) => `${short(r.label)} ${r.value} records, ${r.out} out, ${r.inn} in, ${r.night} at night`).join('; ')}
      table={{ cols: ['Number', 'Records', 'Out', 'In', 'Night'], rows: rows.map((r) => [short(r.label), r.value, r.out, r.inn, r.night]) }}>
      <ol className="vz-rank">{rows.map((r) => (
        <li key={r.key} className={r.highlight ? 'hl' : ''} onClick={() => open(`Records with ${fmtMsisdn(r.label)}`, r.cites)}>
          <span className="lbl">{label(r)}</span>
          <span className="bar" title={`${r.out} out, ${r.inn} in, ${r.night} at night`}>
            <span className="out" style={{ width: `${(r.out / max) * 100}%` }} /><span className="in" style={{ width: `${(r.inn / max) * 100}%` }} />
            {r.night > 0 && <span className="night" style={{ left: `${Math.min(99, (r.night / max) * 100)}%` }} />}
          </span>
          <span className="v">{fmtInt(r.value)}</span>
        </li>
      ))}</ol>
      <p className="vz-legend"><span className="sw out" /> out <span className="sw in" /> in <span className="sw night" /> night records, on the same scale</p>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- activity calendar
export function ActivityCalendar({ d, handover }: { d: CalendarData; handover?: number }) {
  const open = useOpen();
  const [wref, W] = useWidth(760); const H = 240, L = 30, T = 8, cw = (W - L) / Math.max(1, d.days.length), ch = (H - T - 20) / 24;
  const hd = handover != null ? Math.floor(handover / 86400000) * 86400000 : undefined;
  return (
    <ChartFrame title={<>When {d.subject} is active, by day and hour</>} summary={`${d.subject}: ${d.cells.reduce((a, c) => a + c.n, 0)} records over ${d.days.length} days; busiest hour cell ${d.max} records.`}
      table={{ cols: ['Day', 'Hour', 'Records'], rows: d.cells.sort((a, b) => a.day - b.day || a.hour - b.hour).map((c) => [fmtDate(c.day), `${String(c.hour).padStart(2, '0')}:00`, c.n]) }}>
      <div ref={wref}><svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="vz-svg">
        {[0, 6, 12, 18].map((h) => <text key={h} x={L - 6} y={T + h * ch + ch * 0.8} textAnchor="end" className="vz-axis">{String(h).padStart(2, '0')}</text>)}
        {d.cells.map((c) => { const i = d.days.indexOf(c.day); const a = 0.12 + 0.88 * (c.n / d.max); return <rect key={`${c.day}|${c.hour}`} x={L + i * cw + 0.5} y={T + c.hour * ch + 0.5} width={Math.max(1, cw - 1)} height={Math.max(1, ch - 1)} fill={c.day === hd ? 'var(--accent-line)' : 'var(--ink)'} opacity={a} onClick={() => open(`${d.subject} on ${fmtDate(c.day)} at ${c.hour}:00`, c.cites)} className="vz-mark" />; })}
        {hd != null && d.days.includes(hd) && <text x={L + d.days.indexOf(hd) * cw + cw / 2} y={H - 4} textAnchor="middle" className="vz-note">{fmtDate(hd).slice(0, 5)}, reported hand over</text>}
        {d.days.filter((_, i) => i % 7 === 0).map((day) => <text key={day} x={L + d.days.indexOf(day) * cw} y={H - 4} className="vz-axis">{fmtDate(day).slice(0, 5)}</text>)}
      </svg></div>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- swimlane timeline for one day
export function Swimlanes({ lanes, day, handover, title }: { lanes: Lane[]; day: number; handover?: number; title: ReactNode }) {
  const open = useOpen();
  const [wref, W] = useWidth(); const L = 44, R = 16, laneH = 40, H = lanes.length * laneH + 28;
  const x = (t: number) => L + ((t - day) / 86400000) * (W - L - R);
  return (
    <ChartFrame title={title} summary={lanes.map((l) => `${l.key}: ${l.ticks.length} records; places ${l.segments.map((s) => s.label).join(', ')}`).join('. ')}
      table={{ cols: ['Subject', 'Place', 'From', 'To', 'Records'], rows: lanes.flatMap((l) => l.segments.map((s) => [l.key, s.label, fmtTime(s.from), fmtTime(s.to), s.cites.length])) }}>
      <div ref={wref}><svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="vz-svg">
        {[0, 6, 12, 18, 24].map((h) => <g key={h}><line x1={x(day + h * 3600000)} x2={x(day + h * 3600000)} y1={0} y2={H - 20} className="vz-grid" /><text x={x(day + h * 3600000)} y={H - 6} textAnchor="middle" className="vz-axis">{String(h % 24).padStart(2, '0')}:00</text></g>)}
        {lanes.map((l, i) => (
          <g key={l.key} transform={`translate(0 ${i * laneH})`}>
            <text x={L - 8} y={laneH / 2 + 4} textAnchor="end" className="vz-lane">{l.key}</text>
            {l.segments.map((s, k) => <g key={k} onClick={() => open(`${l.key} at ${s.label}`, s.cites)} className="vz-mark"><rect x={x(s.from)} y={laneH / 2 - 8} width={Math.max(3, x(s.to) - x(s.from))} height={16} rx={3} fill="var(--surface-3)" stroke="var(--border-strong)" />{x(s.to) - x(s.from) > 70 && <text x={x(s.from) + 4} y={laneH / 2 + 4} className="vz-seg">{s.label}</text>}</g>)}
            {l.ticks.map((t, k) => <line key={k} x1={x(t.t)} x2={x(t.t)} y1={laneH / 2 - 12} y2={laneH / 2 - 8} className="vz-tick" />)}
          </g>
        ))}
        {handover != null && <g><line x1={x(handover)} x2={x(handover)} y1={0} y2={H - 20} className="vz-hand" /><text x={x(handover) > W - 170 ? x(handover) - 4 : x(handover) + 4} textAnchor={x(handover) > W - 170 ? 'end' : 'start'} y={10} className="vz-note">{fmtTime(handover)} reported hand over</text></g>}
      </svg></div>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- route chart (Marey)
export function RouteChart({ d, title, highlight, handover }: { d: RouteData; title: ReactNode; highlight?: string; handover?: number }) {
  const open = useOpen();
  const [wref, W] = useWidth(); const L = Math.min(200, Math.max(120, W * 0.24)), R = 20, T = 12, rowH = 34, H = T + d.sites.length * rowH + 24;
  const x = (t: number) => L + ((t - d.from) / Math.max(1, d.to - d.from)) * (W - L - R);
  const y = (i: number) => T + i * rowH + rowH / 2;
  const hours: number[] = []; for (let t = Math.ceil(d.from / 3600000) * 3600000; t <= d.to; t += 3600000) hours.push(t);
  return (
    <ChartFrame title={title} summary={d.series.map((s) => `${short(s.key)}: ${s.points.map((p) => `${d.sites[p.site]} ${fmtTime(p.t)}`).join(', ')}`).join('. ')}
      table={{ cols: ['Number', 'Site', 'Time'], rows: d.series.flatMap((s) => s.points.map((p) => [short(s.key), d.sites[p.site], fmtTime(p.t)])) }}>
      <div ref={wref}><svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="vz-svg">
        {d.sites.map((s, i) => <g key={s}><line x1={L} x2={W - R} y1={y(i)} y2={y(i)} className="vz-grid" /><text x={L - 10} y={y(i) + 4} textAnchor="end" className={`vz-axis ${/not in tower/.test(s) ? 'muted' : ''}`}>{fit(s, L)}</text></g>)}
        {hours.map((t) => <text key={t} x={x(t)} y={H - 6} textAnchor="middle" className="vz-axis">{fmtTime(t)}</text>)}
        {handover != null && handover >= d.from && handover <= d.to && <g><line x1={x(handover)} x2={x(handover)} y1={T} y2={H - 20} className="vz-hand" /><text x={x(handover) > W - 170 ? x(handover) - 4 : x(handover) + 4} textAnchor={x(handover) > W - 170 ? 'end' : 'start'} y={T + 10} className="vz-note">{fmtTime(handover)} reported hand over</text></g>}
        {d.series.map((s, k) => {
          const hl = s.key === highlight; const tone = hl ? 'var(--accent-line)' : k === 0 ? 'var(--ink)' : 'var(--ink-3)';
          return (
            <g key={s.key}>
              <polyline points={s.points.map((p) => `${x(p.t)},${y(p.site)}`).join(' ')} fill="none" stroke={tone} strokeWidth={hl || k === 0 ? 2.5 : 1.5} strokeDasharray={k > 0 && !hl ? '5 4' : undefined} />
              {s.points.map((p, i) => <circle key={i} cx={x(p.t)} cy={y(p.site)} r={4} fill={tone} className="vz-mark" onClick={() => open(`${short(s.key)} at ${d.sites[p.site]}`, [p.cite])} />)}
              {s.points.length > 0 && <text x={Math.min(W - R - 4, x(s.points[s.points.length - 1].t) + 8)} y={y(s.points[s.points.length - 1].site) - 8} className="vz-direct" fill={tone}>{short(s.key)}</text>}
            </g>
          );
        })}
      </svg></div>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- handset ribbon
export function HandsetRibbon({ lanes, from, to, title }: { lanes: RibbonLane[]; from: number; to: number; title: ReactNode }) {
  const open = useOpen();
  const [wref, W] = useWidth(); const L = Math.min(170, Math.max(120, W * 0.22)), R = 20, laneH = 46, H = lanes.length * laneH + 24;
  const x = (t: number) => L + ((t - from) / Math.max(1, to - from)) * (W - L - R);
  return (
    <ChartFrame title={title} summary={lanes.map((l) => `Handset ${l.imei}: ${l.spans.map((s) => `${s.code || short(s.sim)} ${fmtDate(s.from)} to ${fmtDate(s.to)}`).join(', ')}`).join('. ')}
      table={{ cols: ['Handset IMEI', 'SIM', 'From', 'To', 'Records'], rows: lanes.flatMap((l) => l.spans.map((s) => [l.imei, s.code ? `${s.code} ${short(s.sim)}` : short(s.sim), fmtDate(s.from), fmtDate(s.to), s.rows])) }}>
      <div ref={wref}><svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="vz-svg">
        {lanes.map((l, i) => (
          <g key={l.imei} transform={`translate(0 ${i * laneH})`}>
            <text x={L - 10} y={laneH / 2 + 4} textAnchor="end" className="vz-axis mono">{l.imei}</text>
            {l.spans.map((s, k) => { const isNew = !s.code || !/^S\d|^V$/.test(s.code); return (
              <g key={k} className="vz-mark" onClick={() => open(`${s.code || short(s.sim)} in handset ${l.imei}`, s.cites)}>
                <rect x={x(s.from)} y={laneH / 2 - 9} width={Math.max(4, x(s.to) - x(s.from))} height={18} rx={4} fill={isNew ? 'var(--accent-line)' : 'var(--surface-3)'} stroke={isNew ? 'none' : 'var(--border-strong)'} />
                {(() => { const lbl = s.code ? `${s.code} ${short(s.sim)}` : short(s.sim); const fits = x(s.to) - x(s.from) > lbl.length * 7 + 12; const lx = fits ? x(s.from) + 6 : Math.min(x(s.to) + 6, W - R - lbl.length * 7); return <text x={lx} y={fits ? laneH / 2 + 4 : laneH / 2 - 13} className={isNew && fits ? 'vz-seg inv' : 'vz-seg'} fontWeight={isNew ? 600 : undefined}>{lbl}</text>; })()}
              </g>); })}
            {l.change != null && <g><line x1={x(l.change)} x2={x(l.change)} y1={4} y2={laneH - 4} className="vz-hand" /><text x={x(l.change) + 4} y={10} className="vz-note">{fmtDate(l.change).slice(0, 5)} {fmtTime(l.change)}</text></g>}
          </g>
        ))}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => <text key={f} x={x(from + f * (to - from))} y={H - 6} textAnchor="middle" className="vz-axis">{fmtDate(from + f * (to - from)).slice(0, 5)}</text>)}
      </svg></div>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- presence dot plot
export function PresencePlot({ sites, dots, from, to, title, handover }: { sites: string[]; dots: PresenceDot[]; from: number; to: number; title: ReactNode; handover?: number }) {
  const open = useOpen();
  const [wref, W] = useWidth(); const L = Math.min(200, Math.max(120, W * 0.24)), R = 20, T = 10, rowH = 54, H = T + sites.length * rowH + 24;
  const x = (t: number) => L + ((t - from) / Math.max(1, to - from)) * (W - L - R);
  const hours: number[] = []; for (let t = Math.ceil(from / 3600000) * 3600000; t <= to; t += 3600000) hours.push(t);
  const named = dots.filter((d) => d.kind !== 'bystander');
  return (
    <ChartFrame title={title} summary={`${dots.length} numbers seen; ${named.map((d) => `${d.code || short(d.number)} at ${sites[d.site]} ${fmtTime(d.t)}`).join(', ')}. Bystanders shown faint.`}
      table={{ cols: ['Number', 'Site', 'First seen', 'Kind'], rows: named.map((d) => [d.code || short(d.number), sites[d.site], fmtTime(d.t), d.kind]) }}>
      <div ref={wref}><svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="vz-svg">
        {sites.map((s, i) => <g key={s}><line x1={L} x2={W - R} y1={T + i * rowH + rowH / 2} y2={T + i * rowH + rowH / 2} className="vz-grid" /><text x={L - 10} y={T + i * rowH + rowH / 2 + 4} textAnchor="end" className="vz-axis"><title>{s}</title>{fit(s, L)}</text></g>)}
        {hours.map((t) => <text key={t} x={x(t)} y={H - 6} textAnchor="middle" className="vz-axis">{fmtTime(t)}</text>)}
        {handover != null && handover >= from && handover <= to && <g><line x1={x(handover)} x2={x(handover)} y1={T} y2={H - 20} className="vz-hand" /><text x={x(handover) > W - 170 ? x(handover) - 4 : x(handover) + 4} textAnchor={x(handover) > W - 170 ? 'end' : 'start'} y={T + 10} className="vz-note">{fmtTime(handover)} reported hand over</text></g>}
        {dots.filter((d) => d.kind === 'bystander').map((d, i) => <circle key={`b${i}`} cx={x(d.t)} cy={T + d.site * rowH + rowH / 2 + ((i % 7) - 3) * 3} r={2} fill="var(--ink-30)" opacity={0.4} className="vz-mark" onClick={() => open(`Bystander at ${sites[d.site]}`, d.cites)} />)}
        {named.map((d, i) => { const tone = d.kind === 'subject' ? 'var(--ink)' : 'var(--accent-line)'; const cy = T + d.site * rowH + rowH / 2 + ((i % 3) - 1) * 12; return (
          <g key={`n${i}`} className="vz-mark" onClick={() => open(`${d.code || short(d.number)} at ${sites[d.site]}`, d.cites)}>
            <circle cx={x(d.t)} cy={cy} r={5.5} fill={tone} />
            <text x={x(d.t) + 8} y={cy + 4} className="vz-direct" fill={tone}>{d.code && /^S\d|^V$/.test(d.code) ? d.code : short(d.number)}</text>
          </g>); })}
      </svg></div>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- data quality file bars
export function FileBars({ bars, title }: { bars: FileBar[]; title: ReactNode }) {
  const open = useEvidence();
  const max = Math.max(1, ...bars.map((b) => b.total));
  const parts: [keyof FileBar, string, string][] = [['used', 'used', 'var(--ink-30)'], ['duplicate', 'duplicate', 'var(--ink-2)'], ['overlap', 'same event in another file', 'var(--ink-3)'], ['damaged', 'damaged copy', 'var(--accent-line)'], ['outOfScope', 'out of scope', 'var(--warn)']];
  return (
    <ChartFrame title={title} summary={bars.map((b) => `${b.id}: ${b.used} used, ${b.duplicate} duplicate, ${b.overlap} same event, ${b.damaged} damaged, ${b.outOfScope} out of scope`).join('; ')}
      table={{ cols: ['File', 'Used', 'Duplicate', 'Same event', 'Damaged', 'Out of scope'], rows: bars.map((b) => [`${b.id} ${b.name}`, b.used, b.duplicate, b.overlap, b.damaged, b.outOfScope]) }}>
      <ol className="vz-files">{bars.map((b) => (
        <li key={b.id}><span className="lbl" title={b.name}><span className="mono">{b.id}</span> {b.name}</span>
          <span className="bar" style={{ width: `${(b.total / max) * 100}%` }}>{parts.map(([k, l, c]) => (b[k] as number) > 0 && <span key={k} title={`${b[k]} ${l}`} style={{ flex: b[k] as number, background: c }} onClick={() => open({ title: `${b.id}: ${l}`, cites: [] })} />)}</span>
          <span className="v">{fmtInt(b.total)}</span></li>
      ))}</ol>
      <p className="vz-legend">{parts.map(([k, l, c]) => <span key={k}><span className="sw" style={{ background: c }} /> {l} </span>)}</p>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- big number with context
export function BigNumber({ value, label, context }: { value: number | string; label: string; context?: string }) {
  return <div className="vz-big"><span className="n">{typeof value === 'number' ? fmtInt(value) : value}</span><span className="l">{label}</span>{context && <span className="c">{context}</span>}</div>;
}
