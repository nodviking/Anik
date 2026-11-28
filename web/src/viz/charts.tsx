// Shared visuals (docs/data-display.md). Grey for context, accent for the one thing that matters, direct labels,
// tabular numerals, the reported hand over time in a clear top annotation band, a Show as table toggle,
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

/** Fits a label into a column of width px at 12 px text without awkward mid-word truncation. */
const fit = (s: string, px: number) => { const n = Math.max(8, Math.floor((px - 16) / 6.4)); return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; };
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

/** Reusable top-band annotation marker for the reported handover timestamp so it never collides with plot marks. */
function HandoverBand({ xPos, W, top, bottom, time }: { xPos: number; W: number; top: number; bottom: number; time: number }) {
  const right = xPos > W - 180;
  const label = `${fmtTime(time)} reported hand over`;
  const pillW = 152;
  const px = right ? xPos - pillW - 6 : xPos + 6;
  return (
    <g>
      <line x1={xPos} x2={xPos} y1={top - 4} y2={bottom} className="vz-hand" />
      <rect x={px} y={2} width={pillW} height={18} rx={9} fill="var(--accent-soft)" />
      <text x={px + pillW / 2} y={14} textAnchor="middle" className="vz-note">{label}</text>
    </g>
  );
}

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
  const [wref, W] = useWidth(760); const H = 248, L = 34, T = 10, cw = (W - L) / Math.max(1, d.days.length), ch = (H - T - 24) / 24;
  const hd = handover != null ? Math.floor(handover / 86400000) * 86400000 : undefined;
  return (
    <ChartFrame title={<>When {d.subject} is active, by day and hour</>} summary={`${d.subject}: ${d.cells.reduce((a, c) => a + c.n, 0)} records over ${d.days.length} days; busiest hour cell ${d.max} records.`}
      table={{ cols: ['Day', 'Hour', 'Records'], rows: d.cells.sort((a, b) => a.day - b.day || a.hour - b.hour).map((c) => [fmtDate(c.day), `${String(c.hour).padStart(2, '0')}:00`, c.n]) }}>
      <div ref={wref}><svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="vz-svg">
        {[0, 6, 12, 18].map((h) => <text key={h} x={L - 8} y={T + h * ch + ch * 0.8} textAnchor="end" className="vz-axis">{String(h).padStart(2, '0')}</text>)}
        {d.cells.map((c) => { const i = d.days.indexOf(c.day); const a = 0.14 + 0.86 * (c.n / d.max); return <rect key={`${c.day}|${c.hour}`} x={L + i * cw + 1} y={T + c.hour * ch + 1} width={Math.max(2, cw - 2)} height={Math.max(2, ch - 2)} rx={2} fill={c.day === hd ? 'var(--accent-line)' : 'var(--ink)'} opacity={a} onClick={() => open(`${d.subject} on ${fmtDate(c.day)} at ${c.hour}:00`, c.cites)} className="vz-mark" />; })}
        {hd != null && d.days.includes(hd) && <text x={L + d.days.indexOf(hd) * cw + cw / 2} y={H - 5} textAnchor="middle" className="vz-note">{fmtDate(hd).slice(0, 5)}, hand over</text>}
        {d.days.filter((_, i) => i % 7 === 0).map((day) => <text key={day} x={L + d.days.indexOf(day) * cw} y={H - 5} className="vz-axis">{fmtDate(day).slice(0, 5)}</text>)}
      </svg></div>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- swimlane timeline for one day
export function Swimlanes({ lanes, day, handover, title }: { lanes: Lane[]; day: number; handover?: number; title: ReactNode }) {
  const open = useOpen();
  const [wref, W] = useWidth(); const L = 44, R = 16, T = 26, laneH = 40, H = T + lanes.length * laneH + 24;
  const x = (t: number) => L + ((t - day) / 86400000) * (W - L - R);
  return (
    <ChartFrame title={title} summary={lanes.map((l) => `${l.key}: ${l.ticks.length} records; places ${l.segments.map((s) => s.label).join(', ')}`).join('. ')}
      table={{ cols: ['Subject', 'Place', 'From', 'To', 'Records'], rows: lanes.flatMap((l) => l.segments.map((s) => [l.key, s.label, fmtTime(s.from), fmtTime(s.to), s.cites.length])) }}>
      <div ref={wref}><svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="vz-svg">
        {[0, 6, 12, 18, 24].map((h) => <g key={h}><line x1={x(day + h * 3600000)} x2={x(day + h * 3600000)} y1={T} y2={H - 22} className="vz-grid" /><text x={x(day + h * 3600000)} y={H - 6} textAnchor="middle" className="vz-axis">{String(h % 24).padStart(2, '0')}:00</text></g>)}
        {lanes.map((l, i) => (
          <g key={l.key} transform={`translate(0 ${T + i * laneH})`}>
            <rect x={L} y={laneH / 2 - 12} width={Math.max(10, W - L - R)} height={24} rx={6} fill="var(--surface-2)" opacity={0.55} />
            <text x={L - 10} y={laneH / 2 + 4} textAnchor="end" className="vz-lane">{l.key}</text>
            {l.segments.map((s, k) => <g key={k} onClick={() => open(`${l.key} at ${s.label}`, s.cites)} className="vz-mark"><rect x={x(s.from)} y={laneH / 2 - 8} width={Math.max(4, x(s.to) - x(s.from))} height={16} rx={4} fill="var(--surface)" stroke="var(--border-strong)" />{x(s.to) - x(s.from) > 74 && <text x={x(s.from) + 6} y={laneH / 2 + 4} className="vz-seg">{s.label}</text>}</g>)}
            {l.ticks.map((t, k) => <line key={k} x1={x(t.t)} x2={x(t.t)} y1={laneH / 2 - 14} y2={laneH / 2 - 8} className="vz-tick" />)}
          </g>
        ))}
        {handover != null && <HandoverBand xPos={x(handover)} W={W} top={T} bottom={H - 22} time={handover} />}
      </svg></div>
      <p className="vz-legend"><span><span className="sw" style={{ background: 'var(--ink-2)', width: 2, height: 10 }} /> call or SMS</span><span><span className="sw" style={{ background: 'var(--surface)', border: '1px solid var(--border-strong)' }} /> tower area</span></p>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- route chart (Marey)
export function RouteChart({ d, title, highlight, handover }: { d: RouteData; title: ReactNode; highlight?: string; handover?: number }) {
  const open = useOpen();
  const [wref, W] = useWidth(); const L = Math.min(220, Math.max(140, W * 0.26)), R = 36, T = 28, rowH = 36, H = T + d.sites.length * rowH + 24;
  const x = (t: number) => L + ((t - d.from) / Math.max(1, d.to - d.from)) * (W - L - R);
  const y = (i: number) => T + i * rowH + rowH / 2;
  const hours: number[] = []; for (let t = Math.ceil(d.from / 3600000) * 3600000; t <= d.to; t += 3600000) hours.push(t);
  return (
    <ChartFrame title={title} summary={d.series.map((s) => `${short(s.key)}: ${s.points.map((p) => `${d.sites[p.site]} ${fmtTime(p.t)}`).join(', ')}`).join('. ')}
      table={{ cols: ['Number', 'Site', 'Time'], rows: d.series.flatMap((s) => s.points.map((p) => [short(s.key), d.sites[p.site], fmtTime(p.t)])) }}>
      <div ref={wref}><svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="vz-svg">
        {d.sites.map((s, i) => <g key={s}><line x1={L} x2={W - R} y1={y(i)} y2={y(i)} className="vz-grid" /><text x={L - 10} y={y(i) + 4} textAnchor="end" className={`vz-axis ${/not in tower/.test(s) ? 'muted' : ''}`}><title>{s}</title>{fit(s, L)}</text></g>)}
        {hours.map((t) => <g key={t}><line x1={x(t)} x2={x(t)} y1={T} y2={H - 22} stroke="var(--border)" strokeOpacity={0.5} /><text x={x(t)} y={H - 6} textAnchor="middle" className="vz-axis">{fmtTime(t)}</text></g>)}
        {handover != null && handover >= d.from && handover <= d.to && <HandoverBand xPos={x(handover)} W={W} top={T} bottom={H - 22} time={handover} />}
        {d.series.map((s, k) => {
          const hl = s.key === highlight; const tone = hl ? 'var(--accent-line)' : k === 0 ? 'var(--ink)' : 'var(--ink-3)';
          const last = s.points[s.points.length - 1];
          return (
            <g key={s.key}>
              <polyline points={s.points.map((p) => `${x(p.t)},${y(p.site)}`).join(' ')} fill="none" stroke={tone} strokeWidth={hl || k === 0 ? 2.5 : 1.75} strokeDasharray={k > 0 && !hl ? '5 4' : undefined} strokeLinecap="round" strokeLinejoin="round" />
              {s.points.map((p, i) => <circle key={i} cx={x(p.t)} cy={y(p.site)} r={4.5} fill={tone} stroke="var(--surface)" strokeWidth={1.5} className="vz-mark" onClick={() => open(`${short(s.key)} at ${d.sites[p.site]}`, [p.cite])} />)}
              {last && <text x={Math.min(W - R + 2, x(last.t) + 8)} y={y(last.site) + (k % 2 ? 12 : -8)} className="vz-direct vz-halo" fill={tone}>{short(s.key)}</text>}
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
  const [wref, W] = useWidth(); const L = Math.min(176, Math.max(132, W * 0.24)), R = 24, T = 20, laneH = 52, H = T + lanes.length * laneH + 24;
  const x = (t: number) => L + ((t - from) / Math.max(1, to - from)) * (W - L - R);
  return (
    <ChartFrame title={title} summary={lanes.map((l) => `Handset ${l.imei}: ${l.spans.map((s) => `${s.code || short(s.sim)} ${fmtDate(s.from)} to ${fmtDate(s.to)}`).join(', ')}`).join('. ')}
      table={{ cols: ['Handset IMEI', 'SIM', 'From', 'To', 'Records'], rows: lanes.flatMap((l) => l.spans.map((s) => [l.imei, s.code ? `${s.code} ${short(s.sim)}` : short(s.sim), fmtDate(s.from), fmtDate(s.to), s.rows])) }}>
      <div ref={wref}><svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="vz-svg">
        {[0, 0.25, 0.5, 0.75, 1].map((f) => { const px = x(from + f * (to - from)); return <g key={f}><line x1={px} x2={px} y1={T} y2={H - 22} className="vz-grid" /><text x={px} y={H - 6} textAnchor="middle" className="vz-axis">{fmtDate(from + f * (to - from)).slice(0, 5)}</text></g>; })}
        {lanes.map((l, i) => (
          <g key={l.imei} transform={`translate(0 ${T + i * laneH})`}>
            <rect x={L} y={laneH / 2 - 12} width={Math.max(10, W - L - R)} height={24} rx={8} fill="var(--surface-2)" />
            <text x={L - 10} y={laneH / 2 + 4} textAnchor="end" className="vz-axis mono">{l.imei}</text>
            {l.spans.map((s, k) => {
              const isNew = !s.code || !/^S\d|^V$/.test(s.code);
              const sx = x(s.from), sw = Math.max(10, x(s.to) - x(s.from));
              const lbl = s.code ? `${s.code} ${short(s.sim)}` : short(s.sim);
              const fits = sw > lbl.length * 7 + 16;
              const lx = fits ? sx + 8 : Math.min(sx + sw + 6, W - R - lbl.length * 6.5);
              return (
                <g key={k} className="vz-mark" onClick={() => open(`${s.code || short(s.sim)} in handset ${l.imei}`, s.cites)}>
                  <rect x={sx} y={laneH / 2 - 10} width={sw} height={20} rx={6} fill={isNew ? 'var(--accent-line)' : 'var(--surface)'} stroke={isNew ? 'none' : 'var(--border-strong)'} />
                  <text x={lx} y={fits ? laneH / 2 + 4 : laneH / 2 - 15} className={isNew && fits ? 'vz-seg inv' : 'vz-seg vz-halo'} fontWeight={isNew ? 600 : 500}>{lbl}</text>
                </g>
              );
            })}
            {l.change != null && <g><line x1={x(l.change)} x2={x(l.change)} y1={2} y2={laneH - 2} className="vz-hand" /><text x={Math.min(W - R - 70, x(l.change) + 5)} y={11} className="vz-note vz-halo">{fmtDate(l.change).slice(0, 5)} {fmtTime(l.change)}</text></g>}
          </g>
        ))}
      </svg></div>
      <p className="vz-legend"><span><span className="sw" style={{ background: 'var(--surface)', border: '1px solid var(--border-strong)' }} /> first SIM</span><span><span className="sw" style={{ background: 'var(--accent-line)' }} /> second SIM in same handset</span></p>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- presence dot plot at tower dump sites
export function PresencePlot({ sites, dots, from, to, title, handover }: { sites: string[]; dots: PresenceDot[]; from: number; to: number; title: ReactNode; handover?: number }) {
  const open = useOpen();
  const [wref, W] = useWidth(); const L = Math.min(220, Math.max(145, W * 0.28)), R = 28, T = 28, rowH = 62, H = T + sites.length * rowH + 24;
  const x = (t: number) => L + ((t - from) / Math.max(1, to - from)) * (W - L - R);
  const hours: number[] = []; for (let t = Math.ceil(from / 3600000) * 3600000; t <= to; t += 3600000) hours.push(t);
  const named = dots.filter((d) => d.kind !== 'bystander');
  return (
    <ChartFrame title={title} summary={`${dots.length} numbers seen; ${named.map((d) => `${d.code || short(d.number)} at ${sites[d.site]} ${fmtTime(d.t)}`).join(', ')}. Bystanders shown faint.`}
      table={{ cols: ['Number', 'Site', 'First seen', 'Kind'], rows: named.map((d) => [d.code || short(d.number), sites[d.site], fmtTime(d.t), d.kind]) }}>
      <div ref={wref}><svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="vz-svg">
        {hours.map((t) => <g key={t}><line x1={x(t)} x2={x(t)} y1={T} y2={H - 22} stroke="var(--border)" strokeOpacity={0.5} /><text x={x(t)} y={H - 6} textAnchor="middle" className="vz-axis">{fmtTime(t)}</text></g>)}
        {sites.map((s, i) => (
          <g key={s}>
            <rect x={L} y={T + i * rowH + 6} width={Math.max(10, W - L - R)} height={rowH - 12} rx={8} fill="var(--surface-2)" opacity={0.65} />
            <line x1={L} x2={W - R} y1={T + i * rowH + rowH / 2} y2={T + i * rowH + rowH / 2} className="vz-grid" />
            <text x={L - 10} y={T + i * rowH + rowH / 2 + 4} textAnchor="end" className="vz-axis"><title>{s}</title>{fit(s, L)}</text>
          </g>
        ))}
        {handover != null && handover >= from && handover <= to && <HandoverBand xPos={x(handover)} W={W} top={T} bottom={H - 22} time={handover} />}
        {dots.filter((d) => d.kind === 'bystander').map((d, i) => (
          <circle key={`b${i}`} cx={x(d.t)} cy={T + d.site * rowH + rowH / 2 + ((i % 5) - 2) * 2.5} r={1.8} fill="var(--ink-3)" opacity={0.22} className="vz-mark" onClick={() => open(`Bystander at ${sites[d.site]}`, d.cites)} />
        ))}
        {named.map((d, i) => {
          const isSubj = d.kind === 'subject';
          const tone = isSubj ? 'var(--ink)' : 'var(--accent-line)';
          const baseY = T + d.site * rowH + rowH / 2;
          const cy = isSubj ? baseY - 12 + ((i % 2) * 4) : baseY + 13 - ((i % 2) * 4);
          const lbl = d.code && /^S\d|^V$/.test(d.code) ? d.code : short(d.number);
          const px = x(d.t);
          const flipLeft = px > W - R - 76;
          return (
            <g key={`n${i}`} className="vz-mark" onClick={() => open(`${d.code || short(d.number)} at ${sites[d.site]}`, d.cites)}>
              <circle cx={px} cy={cy} r={5.5} fill={tone} stroke="var(--surface)" strokeWidth={1.75} />
              <text x={flipLeft ? px - 8 : px + 8} y={cy + 4} textAnchor={flipLeft ? 'end' : 'start'} className="vz-direct vz-halo" fill={tone}>{lbl}</text>
            </g>
          );
        })}
      </svg></div>
      <p className="vz-legend"><span><span className="sw" style={{ background: 'var(--ink)', borderRadius: '50%' }} /> subject</span><span><span className="sw" style={{ background: 'var(--accent-line)', borderRadius: '50%' }} /> flagged lead</span><span><span className="sw" style={{ background: 'var(--ink-30)', borderRadius: '50%', width: 6, height: 6 }} /> bystander</span></p>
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
