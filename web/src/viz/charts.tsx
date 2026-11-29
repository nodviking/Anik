// Shared SVG chart primitives for cross-suspect forensic views (F20-F23):
// ResizeObserver-measured responsive SVGs using tokens.css variables only.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t, type Key } from '../i18n';
import { annotatableProps } from '../components/MarginAnnotator';
import { citesToCitations } from '../lib/annotations';
import { groupPhoneDigits, resolveSubject, type SubjectLike } from '../lib/subjects';
import type { Cite } from '../lib/v5';

function useWidth(fallback = 820) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const cw = Math.round(entries[0]?.contentRect.width || 0);
      if (cw > 120) setW(cw);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function ChartFrame({
  title,
  summary,
  table,
  legend,
  children,
}: {
  title: string;
  summary: string;
  table: ReactNode;
  legend?: ReactNode;
  children: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <figure className="vz panel" style={{ marginTop: 12 }}>
      <div className="vz-head">
        <figcaption className="vz-title">{title}</figcaption>
        <div className="vz-actions">
          <button type="button" className="vz-toggle" onClick={() => setAsTable(!asTable)}>
            {asTable ? t('vz.showChart') : t('vz.showTable')}
          </button>
        </div>
      </div>
      <p className="sr-only">{summary}</p>
      {asTable ? table : children}
      {legend && <div className="vz-legend">{legend}</div>}
    </figure>
  );
}

function labelSubjects(labels?: Record<string, string>): SubjectLike[] {
  if (!labels) return [];
  return Object.entries(labels).map(([value, label]) => ({ value, label, kind: 'number' }));
}

function resolveChartSub(num: string, labels?: Record<string, string>) {
  return resolveSubject(num, labelSubjects(labels));
}

function clipText(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1)}...` : s;
}

function fmtCompact(n: number): string {
  if (n >= 10000) return `${(n / 1000).toFixed(0)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

// ---------- F20: 3-Column Sequential Relay Flow Diagram ----------

export interface RelayChain {
  id: string;
  origin: string;
  bridge: string;
  target: string;
  origin_is_subject: boolean;
  target_is_subject: boolean;
  chain_count: number;
  median_lag_sec: number;
  min_lag_sec: number;
  tower_shift_count: number;
  tower_shift: boolean;
  cite_e1?: Cite | null;
  cite_e2?: Cite | null;
}

export function RelayFlowChart({
  chains,
  labels,
  selectedId,
  onSelect,
}: {
  chains: RelayChain[];
  labels: Record<string, string>;
  selectedId: string | null;
  onSelect: (c: RelayChain) => void;
}) {
  const [ref, w] = useWidth(840);
  const shown = chains.slice(0, 8);
  const origins = [...new Set(shown.map((c) => c.origin))];
  const bridges = [...new Set(shown.map((c) => c.bridge))];
  const targets = [...new Set(shown.map((c) => c.target))];
  const maxRows = Math.max(origins.length, bridges.length, targets.length, 1);
  const h = Math.max(260, maxRows * 56 + 64);
  const colW = Math.min(196, Math.max(138, Math.floor(w * 0.23)));
  const xA = 14;
  const xB = Math.round((w - colW) / 2);
  const xC = Math.max(xB + colW + 48, w - colW - 14);
  const maxN = Math.max(1, ...shown.map((c) => c.chain_count));

  const yPos = (idx: number, total: number) => {
    const usable = h - 68;
    const span = total * 54;
    const startY = 48 + Math.max(0, (usable - span) / 2);
    return Math.round(startY + idx * 54 + 22);
  };
  const nodeY = (list: string[], id: string) => yPos(list.indexOf(id), list.length);

  const cubicAt = (p0: number, p1: number, p2: number, p3: number, tVal: number) => {
    const u = 1 - tVal;
    return u * u * u * p0 + 3 * u * u * tVal * p1 + 3 * u * tVal * tVal * p2 + tVal * tVal * tVal * p3;
  };

  return (
    <div ref={ref} style={{ width: '100%' }}>
      <svg className="vz-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t('rl.chartLabel')}>
        <text x={xA} y={24} className="vz-axis" style={{ fontWeight: 600 }}>{t('rl.colOrigin')}</text>
        <text x={xB + colW / 2} y={24} textAnchor="middle" className="vz-axis" style={{ fontWeight: 600 }}>{t('rl.colBridge')}</text>
        <text x={xC + colW} y={24} textAnchor="end" className="vz-axis" style={{ fontWeight: 600 }}>{t('rl.colTarget')}</text>

        {shown.map((c, cIdx) => {
          const y1 = nodeY(origins, c.origin);
          const y2 = nodeY(bridges, c.bridge);
          const y3 = nodeY(targets, c.target);
          const sel = selectedId === c.id;
          const sw = 2 + (c.chain_count / maxN) * 5.5;
          const ax1 = xA + colW;
          const bx1 = xB;
          const bx2 = xB + colW;
          const cx2 = xC;
          const mid1 = Math.round((ax1 + bx1) / 2);
          const mid2 = Math.round((bx2 + cx2) / 2);
          const stroke = sel ? 'var(--ink)' : c.tower_shift ? 'var(--accent-ink)' : 'var(--border-strong)';
          const op = sel ? 0.95 : selectedId ? 0.22 : 0.72;
          // Alternate pill positions along leg 2 so adjacent relay curves keep readable spacing
          const tPill = [0.32, 0.68, 0.50, 0.40][cIdx % 4];
          const px = Math.round(cubicAt(bx2, mid2, mid2, cx2, tPill));
          const py = Math.round(cubicAt(y2, y2, y3, y3, tPill));
          const pillW = 76;
          return (
            <g
              key={c.id}
              className="vz-mark"
              tabIndex={0}
              role="button"
              aria-label={`${c.origin} -> ${c.bridge} -> ${c.target}, ${c.chain_count} chains, ${c.median_lag_sec}s`}
              onClick={() => onSelect(c)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(c); } }}
              {...annotatableProps({
                kind: 'chart-mark',
                selectorKey: `relay-mark:${c.id}`,
                label: `${c.origin} -> ${c.bridge} -> ${c.target} (${c.chain_count})`,
                citations: citesToCitations([c.cite_e1, c.cite_e2]),
              })}
            >
              <path d={`M ${ax1} ${y1} C ${mid1} ${y1}, ${mid1} ${y2}, ${bx1} ${y2}`} fill="none" stroke={stroke} strokeWidth={sw} strokeOpacity={op} />
              <path d={`M ${bx2} ${y2} C ${mid2} ${y2}, ${mid2} ${y3}, ${cx2} ${y3}`} fill="none" stroke={stroke} strokeWidth={sw} strokeOpacity={op} />
              <rect
                x={px - pillW / 2}
                y={py - 10}
                width={pillW}
                height={20}
                rx={10}
                fill={sel ? 'var(--ink)' : 'var(--surface)'}
                stroke={sel ? 'var(--ink)' : c.tower_shift ? 'var(--accent)' : 'var(--border-strong)'}
                strokeWidth={sel || c.tower_shift ? 1.5 : 1}
              />
              <text
                x={px}
                y={py + 4}
                textAnchor="middle"
                className="vz-axis mono"
                style={{ fontSize: 11, fontWeight: 600, fill: sel ? 'var(--ink-inv)' : 'var(--ink)' }}
              >
                {`${c.chain_count}x · ${c.median_lag_sec}s`}
              </text>
              {c.tower_shift && <circle cx={px + pillW / 2 - 4} cy={py - 8} r={4} fill="var(--accent)" />}
            </g>
          );
        })}

        {[
          { items: origins, x: xA, kind: 'a' },
          { items: bridges, x: xB, kind: 'b' },
          { items: targets, x: xC, kind: 'c' },
        ].map((col) =>
          col.items.map((id, idx) => {
            const y = yPos(idx, col.items.length);
            const res = resolveChartSub(id, labels);
            const isSub = res.isSubject || col.kind === 'b' || shown.some((c) => (col.kind === 'a' ? c.origin === id && c.origin_is_subject : c.target === id && c.target_is_subject));
            const hasShift = col.kind === 'b' && shown.some((c) => c.bridge === id && c.tower_shift);
            const active = shown.some((c) => c.id === selectedId && ((col.kind === 'a' && c.origin === id) || (col.kind === 'b' && c.bridge === id) || (col.kind === 'c' && c.target === id)));
            const primary = res.isSubject ? res.shortText : clipText(groupPhoneDigits(id), 18);
            const secondary = res.isSubject && res.role ? clipText(res.role, 24) : t('rl.external');
            const isDark = col.kind === 'b';
            return (
              <g key={`${col.kind}-${id}`}>
                <rect
                  x={col.x}
                  y={y - 22}
                  width={colW}
                  height={44}
                  rx={12}
                  fill={isDark ? 'var(--ink)' : isSub ? 'var(--surface-2)' : 'var(--surface)'}
                  stroke={active ? 'var(--accent)' : 'var(--border-strong)'}
                  strokeWidth={active ? 2 : 1}
                />
                <text
                  x={col.x + 12}
                  y={y - 4}
                  className={isDark ? 'vz-seg inv' : 'vz-seg'}
                  style={{ fontSize: 12, fontWeight: 600 }}
                >
                  {primary}
                </text>
                <text
                  x={col.x + 12}
                  y={y + 12}
                  className="mono"
                  style={{ fontSize: 11, fill: isDark ? 'var(--inv-a70)' : 'var(--ink-3)', pointerEvents: 'none' }}
                >
                  {secondary}
                </text>
                {hasShift && <circle cx={col.x + colW - 12} cy={y} r={4.5} fill="var(--accent)" />}
              </g>
            );
          }),
        )}
      </svg>
    </div>
  );
}

// ---------- F21: Collective Silence Negative-Space Swimlanes ----------

export interface SilenceTrack {
  subject: string;
  label: string;
  events: number;
  ticks: number[];
  bins?: number[];
}

export interface SilenceContext {
  start: string;
  end: string;
  win_start_frac: number;
  win_end_frac: number;
  lanes: Record<string, number[]>;
}

export interface SilenceWindow {
  id: string;
  start: string;
  end: string;
  start_frac: number;
  end_frac: number;
  duration_min: number;
  subject_count: number;
  subjects: string[];
  anomaly_score: number;
  contains_handover: boolean;
  context?: SilenceContext;
  cite?: Cite | null;
}

export function SilenceSwimlanes({
  tracks,
  windows,
  labels,
  span,
  handoverFrac,
  selectedId,
  onSelect,
}: {
  tracks: SilenceTrack[];
  windows: SilenceWindow[];
  labels?: Record<string, string>;
  span: { start: string; end: string } | null;
  handoverFrac: number | null;
  selectedId: string | null;
  onSelect: (w: SilenceWindow) => void;
}) {
  const [ref, w] = useWidth(840);
  const shownTracks = tracks.some((tr) => tr.events > 0) ? tracks.filter((tr) => tr.events > 0) : tracks;
  const focusWin = windows.find((x) => x.id === selectedId) || windows[0] || null;
  const ctx = focusWin?.context;

  const leftPad = 178;
  const rightPad = 24;
  const topPad = 48;
  const laneH = 44;
  const overviewTop = topPad + shownTracks.length * laneH + 26;
  const overviewH = 38;
  const h = Math.max(200, overviewTop + overviewH + 14);
  const plotW = Math.max(220, w - leftPad - rightPad);

  const axisStart = ctx ? ctx.start.slice(5, 16) : span?.start.slice(0, 16) || '';
  const axisEnd = ctx ? ctx.end.slice(5, 16) : span?.end.slice(0, 16) || '';
  const wsFrac = ctx ? ctx.win_start_frac : focusWin?.start_frac ?? 0;
  const weFrac = ctx ? ctx.win_end_frac : focusWin?.end_frac ?? 0;
  const gapX = leftPad + wsFrac * plotW;
  const gapW = Math.max(10, (weFrac - wsFrac) * plotW);

  return (
    <div ref={ref} style={{ width: '100%' }}>
      <svg className="vz-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t('sl.chartLabel')}>
        {focusWin && (
          <>
            <text x={leftPad} y={20} className="vz-axis mono" style={{ fontSize: 11 }}>{axisStart}</text>
            <text x={leftPad + plotW} y={20} textAnchor="end" className="vz-axis mono" style={{ fontSize: 11 }}>{axisEnd}</text>
            <rect
              x={Math.max(leftPad, Math.min(leftPad + plotW - 180, gapX + gapW / 2 - 90))}
              y={4}
              width={180}
              height={24}
              rx={12}
              fill="var(--accent-soft)"
              stroke="var(--accent)"
              strokeWidth={1}
            />
            <text
              x={Math.max(leftPad + 90, Math.min(leftPad + plotW - 90, gapX + gapW / 2))}
              y={20}
              textAnchor="middle"
              className="mono"
              style={{ fontSize: 11, fontWeight: 700, fill: 'var(--accent-deep)' }}
            >
              {`${Math.round(focusWin.duration_min)}m · ${focusWin.subject_count} ${t('cm.subjects').toLowerCase()}`}
            </text>
          </>
        )}

        {[0.25, 0.5, 0.75].map((f) => (
          <line
            key={f}
            x1={leftPad + f * plotW}
            y1={topPad}
            x2={leftPad + f * plotW}
            y2={topPad + shownTracks.length * laneH - 4}
            stroke="var(--border)"
            strokeDasharray="3 3"
          />
        ))}

        {shownTracks.map((tr, i) => {
          const y = topPad + i * laneH;
          const cy = y + laneH / 2;
          const isIn = focusWin ? focusWin.subjects.includes(tr.subject) : false;
          const res = resolveChartSub(tr.subject, labels);
          const laneTicks = ctx ? (ctx.lanes[tr.subject] || []) : tr.ticks;
          return (
            <g key={tr.subject} style={{ opacity: focusWin && !isIn ? 0.52 : 1 }}>
              <title>{res.fullText}</title>
              <rect
                x={leftPad}
                y={y + 4}
                width={plotW}
                height={laneH - 10}
                rx={8}
                fill={isIn ? 'var(--surface-2)' : 'var(--surface)'}
                stroke={isIn ? 'var(--border)' : 'var(--border)'}
              />
              <line x1={leftPad} y1={cy - 1} x2={leftPad + plotW} y2={cy - 1} className="vz-grid" />
              <text x={8} y={cy - 3} className="vz-lane mono" style={{ fontSize: 11.5 }}>
                {res.shortText}
              </text>
              {res.role && (
                <text x={8} y={cy + 11} style={{ fontSize: 10.5, fill: 'var(--ink-3)' }}>
                  {clipText(res.role, 24)}
                </text>
              )}
              {laneTicks.map((f, idx) => {
                const tx = leftPad + f * plotW;
                return <rect key={idx} x={tx} y={cy - 9} width={2} height={16} rx={1} fill="var(--ink-2)" fillOpacity={0.55} />;
              })}
              {focusWin && isIn && (
                <g
                  className="vz-mark"
                  tabIndex={0}
                  role="button"
                  aria-label={`${tr.subject} silent ${Math.round(focusWin.duration_min)} min`}
                  onClick={() => onSelect(focusWin)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(focusWin); } }}
                  {...annotatableProps({
                    kind: 'range',
                    selectorKey: `silence-lane:${focusWin.id}:${tr.subject}`,
                    label: `${tr.subject} (${Math.round(focusWin.duration_min)} min)`,
                    citations: citesToCitations([focusWin.cite]),
                  })}
                >
                  <rect
                    x={gapX}
                    y={y + 4}
                    width={gapW}
                    height={laneH - 10}
                    rx={6}
                    fill="var(--accent-soft)"
                    fillOpacity={0.88}
                    stroke="var(--accent)"
                    strokeWidth={1.5}
                  />
                  <circle cx={gapX} cy={cy - 1} r={3.5} fill="var(--ink)" />
                  <circle cx={gapX + gapW} cy={cy - 1} r={3.5} fill="var(--ink)" />
                </g>
              )}
            </g>
          );
        })}

        {/* Full-case timeline scrubber strip at bottom for navigating all windows */}
        <g>
          <text x={8} y={overviewTop + 18} className="vz-axis" style={{ fontSize: 11, fontWeight: 600 }}>
            {t('sl.caseSpan')}
          </text>
          {span && (
            <text x={8} y={overviewTop + 32} className="mono" style={{ fontSize: 10, fill: 'var(--ink-3)' }}>
              {`${span.start.slice(5, 10)} .. ${span.end.slice(5, 10)}`}
            </text>
          )}
          <rect x={leftPad} y={overviewTop + 8} width={plotW} height={18} rx={9} fill="var(--surface-2)" stroke="var(--border)" />
          {windows.slice(0, 14).map((win) => {
            const x = leftPad + win.start_frac * plotW;
            const bw = Math.max(6, (win.end_frac - win.start_frac) * plotW);
            const isSel = focusWin?.id === win.id;
            return (
              <g
                key={win.id}
                className="vz-mark"
                tabIndex={0}
                role="button"
                aria-label={`${win.subject_count} subjects, ${Math.round(win.duration_min)} min, ${win.start}`}
                onClick={() => onSelect(win)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(win); } }}
                {...annotatableProps({
                  kind: 'range',
                  selectorKey: `silence-win:${win.id}`,
                  label: `${win.start} (${Math.round(win.duration_min)} min)`,
                  citations: citesToCitations([win.cite]),
                })}
              >
                <rect
                  x={x}
                  y={isSel ? overviewTop + 4 : overviewTop + 8}
                  width={bw}
                  height={isSel ? 26 : 18}
                  rx={4}
                  fill={isSel ? 'var(--ink)' : 'var(--accent)'}
                  fillOpacity={isSel ? 1 : 0.6}
                />
              </g>
            );
          })}
          {handoverFrac != null && (
            <g>
              <line
                x1={leftPad + handoverFrac * plotW}
                y1={overviewTop + 2}
                x2={leftPad + handoverFrac * plotW}
                y2={overviewTop + 34}
                stroke="var(--ink)"
                strokeWidth={1.75}
                strokeDasharray="4 2"
              />
              <text x={Math.min(leftPad + plotW - 90, leftPad + handoverFrac * plotW + 5)} y={overviewTop + 38} className="vz-axis" style={{ fontSize: 10 }}>
                {t('sl.handoverMarker')}
              </text>
            </g>
          )}
        </g>
      </svg>
    </div>
  );
}

// ---------- F22: Circle Overlap UpSet Plot ----------

export interface UpSetCombo {
  key: string;
  who: string[];
  degree: number;
  count: number;
  is_all: boolean;
  sync_bursts: number;
  cite?: Cite | null;
}

export function UpSetMatrix({
  combinations,
  subjects,
  labels,
  selectedKey,
  onSelect,
}: {
  combinations: UpSetCombo[];
  subjects: string[];
  labels?: Record<string, string>;
  selectedKey: string | null;
  onSelect: (key: string | null) => void;
}) {
  const [ref, w] = useWidth(840);
  const cols = combinations.slice(0, 14);
  const leftPad = 178;
  const rightPad = 24;
  const barTop = 30;
  const barH = 112;
  const gridTop = barTop + barH + 22;
  const rowH = 30;
  const h = gridTop + subjects.length * rowH + 18;
  const plotW = Math.max(220, w - leftPad - rightPad);
  const colStep = plotW / Math.max(1, cols.length);
  const barW = Math.min(36, Math.max(16, colStep * 0.56));
  const maxC = Math.max(1, ...cols.map((c) => c.count));

  return (
    <div ref={ref} style={{ width: '100%' }}>
      <svg className="vz-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t('ovl.chartLabel')}>
        {subjects.map((sub, rIdx) => {
          const cy = gridTop + rIdx * rowH + rowH / 2;
          const res = resolveChartSub(sub, labels);
          return (
            <g key={sub}>
              <title>{res.fullText}</title>
              <rect x={leftPad} y={gridTop + rIdx * rowH} width={plotW} height={rowH} fill={rIdx % 2 === 0 ? 'var(--surface-2)' : 'transparent'} rx={6} />
              <text x={8} y={cy + 4} className="vz-lane mono" style={{ fontSize: 11.5 }}>
                {res.shortText}
              </text>
            </g>
          );
        })}

        {cols.map((c, cIdx) => {
          const cx = leftPad + (cIdx + 0.5) * colStep;
          const bh = Math.max(16, Math.round((Math.sqrt(c.count) / Math.sqrt(maxC)) * (barH - 18)));
          const by = barTop + barH - bh;
          const sel = selectedKey === c.key;
          const highSignal = c.is_all || c.sync_bursts >= 5;
          const fill = sel ? 'var(--ink)' : highSignal ? 'var(--accent-soft)' : 'var(--surface-3)';
          const stroke = sel ? 'var(--ink)' : highSignal ? 'var(--accent)' : 'var(--border-strong)';
          const idxs = subjects.map((s, ri) => (c.who.includes(s) ? ri : -1)).filter((ri) => ri >= 0);
          const minR = idxs.length ? Math.min(...idxs) : 0;
          const maxR = idxs.length ? Math.max(...idxs) : 0;
          return (
            <g
              key={c.key}
              className="vz-mark"
              tabIndex={0}
              role="button"
              aria-label={`${c.who.join(', ')}: ${c.count} contacts, ${c.sync_bursts} sync bursts`}
              onClick={() => onSelect(sel ? null : c.key)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(sel ? null : c.key); } }}
              {...annotatableProps({
                kind: 'chart-mark',
                selectorKey: `overlap-combo:${c.key}`,
                label: `${c.who.join(', ')} (${c.count})`,
                citations: citesToCitations([c.cite]),
              })}
            >
              <rect x={cx - barW / 2} y={by} width={barW} height={bh} rx={6} fill={fill} stroke={stroke} strokeWidth={1.5} />
              <text
                x={cx}
                y={by - 7}
                textAnchor="middle"
                className="vz-axis mono"
                style={{ fontWeight: sel || highSignal ? 700 : 500, fill: sel ? 'var(--ink)' : highSignal ? 'var(--accent-deep)' : 'var(--ink-2)' }}
              >
                {c.count}
              </text>
              {c.sync_bursts > 0 && (
                <text x={cx} y={by + Math.min(bh - 4, 14)} textAnchor="middle" className="mono" style={{ fontSize: 10, fontWeight: 700, fill: sel ? 'var(--ink-inv)' : highSignal ? 'var(--accent-deep)' : 'var(--ink-2)' }}>
                  {`${c.sync_bursts}s`}
                </text>
              )}
              {idxs.length >= 2 && (
                <line
                  x1={cx}
                  y1={gridTop + minR * rowH + rowH / 2}
                  x2={cx}
                  y2={gridTop + maxR * rowH + rowH / 2}
                  stroke={sel || highSignal ? 'var(--ink)' : 'var(--ink-2)'}
                  strokeWidth={2.5}
                />
              )}
              {subjects.map((sub, rIdx) => {
                const cy = gridTop + rIdx * rowH + rowH / 2;
                const inc = c.who.includes(sub);
                return (
                  <circle
                    key={sub}
                    cx={cx}
                    cy={cy}
                    r={inc ? 6.5 : 4}
                    fill={inc ? (sel ? 'var(--ink)' : highSignal ? 'var(--accent)' : 'var(--ink)') : 'var(--surface-3)'}
                  />
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ---------- F23: Shared Asset & Territory Matrix Heatmap ----------

export interface TerritoryCellData {
  tags: string[];
  count: number;
  day_count?: number;
  night_count?: number;
  cell?: string;
  ips?: string[];
  cite?: Cite | null;
}

export interface TerritoryMatrixItem {
  kind: 'tower' | 'imei' | 'ip_prefix';
  key: string;
  label: string;
  subject_count: number;
  total_records: number;
  cells: Record<string, TerritoryCellData>;
}

export function TerritoryMatrix({
  rows,
  subjects,
  labels,
  onPick,
}: {
  rows: TerritoryMatrixItem[];
  subjects: string[];
  labels: Record<string, string>;
  onPick: (row: TerritoryMatrixItem, subject: string, cell: TerritoryCellData) => void;
}) {
  const [ref, w] = useWidth(840);
  const shownRows = rows.slice(0, 14);
  const leftPad = Math.min(268, Math.max(190, Math.floor(w * 0.31)));
  const rightPad = 14;
  const topPad = 48;
  const rowH = 40;
  const h = topPad + shownRows.length * rowH + 14;
  const gridW = Math.max(240, w - leftPad - rightPad);
  const colW = gridW / Math.max(1, subjects.length);

  const badgeStyle = (tags: string[]) => {
    if (tags.includes('imei_match') || tags.includes('ip_match')) {
      return { fill: 'var(--accent-soft)', stroke: 'var(--accent)', fg: 'var(--accent-deep)', tag: 'Match' };
    }
    if (tags.includes('night_usual')) {
      return { fill: 'var(--ink)', stroke: 'var(--ink)', fg: 'var(--ink-inv)', tag: 'N' };
    }
    if (tags.includes('day_usual')) {
      return { fill: 'var(--surface-3)', stroke: 'var(--border-strong)', fg: 'var(--ink)', tag: 'D' };
    }
    return { fill: 'var(--surface)', stroke: 'var(--border)', fg: 'var(--ink-2)', tag: '' };
  };

  return (
    <div ref={ref} style={{ width: '100%' }}>
      <svg className="vz-svg" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={t('ter.chartLabel')}>
        {subjects.map((sub, cIdx) => {
          const cx = leftPad + (cIdx + 0.5) * colW;
          const res = resolveChartSub(sub, labels);
          return (
            <g key={sub}>
              <title>{res.fullText}</title>
              <text x={cx} y={18} textAnchor="middle" className="vz-lane" style={{ fontSize: 12 }}>
                {res.isSubject ? res.code : `Sub ${cIdx + 1}`}
              </text>
              <text x={cx} y={33} textAnchor="middle" className="mono" style={{ fontSize: 10, fill: 'var(--ink-3)' }}>
                {res.grouped}
              </text>
            </g>
          );
        })}

        {shownRows.map((row, rIdx) => {
          const y = topPad + rIdx * rowH;
          const cy = y + rowH / 2;
          const kindLabel = t(`ter.kind.${row.kind}` as Key);
          const isHw = row.kind === 'imei' || row.kind === 'ip_prefix';
          return (
            <g key={`${row.kind}-${row.key}`}>
              <rect
                x={4}
                y={y + 2}
                width={w - 8}
                height={rowH - 4}
                rx={10}
                fill={rIdx % 2 === 0 ? 'var(--surface-2)' : 'transparent'}
              />
              <rect
                x={10}
                y={cy - 10}
                width={62}
                height={20}
                rx={10}
                fill={isHw ? 'var(--accent-soft)' : 'var(--surface)'}
                stroke={isHw ? 'var(--accent)' : 'var(--border-strong)'}
              />
              <text
                x={41}
                y={cy + 4}
                textAnchor="middle"
                style={{ fontSize: 10, fontWeight: 600, fill: isHw ? 'var(--accent-deep)' : 'var(--ink-2)' }}
              >
                {clipText(kindLabel, 10)}
              </text>
              <text
                x={80}
                y={cy + 4}
                className={isHw ? 'mono' : ''}
                style={{ fontSize: 12, fontWeight: 500, fill: 'var(--ink)' }}
              >
                {clipText(row.label, Math.max(14, Math.floor((leftPad - 88) / 7)))}
              </text>

              {subjects.map((sub, cIdx) => {
                const cx = leftPad + (cIdx + 0.5) * colW;
                const cell = row.cells[sub];
                if (!cell) {
                  return (
                    <text key={sub} x={cx} y={cy + 4} textAnchor="middle" style={{ fontSize: 12, fill: 'var(--ink-3)' }}>
                      -
                    </text>
                  );
                }
                const st = badgeStyle(cell.tags);
                const bw = Math.min(colW - 8, 74);
                const txt = st.tag ? `${st.tag} · ${fmtCompact(cell.count)}` : fmtCompact(cell.count);
                return (
                  <g
                    key={sub}
                    className="vz-mark"
                    tabIndex={0}
                    role="button"
                    aria-label={`${row.label}, ${sub}: ${cell.count}`}
                    onClick={() => onPick(row, sub, cell)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(row, sub, cell); } }}
                    {...annotatableProps({
                      kind: 'chart-mark',
                      selectorKey: `territory-cell:${row.kind}:${row.key}:${sub}`,
                      label: `${row.label} · ${sub} (${cell.count})`,
                      citations: citesToCitations([cell.cite]),
                    })}
                  >
                    <rect
                      x={cx - bw / 2}
                      y={cy - 12}
                      width={bw}
                      height={24}
                      rx={8}
                      fill={st.fill}
                      stroke={st.stroke}
                      strokeWidth={1.25}
                    />
                    <text
                      x={cx}
                      y={cy + 4}
                      textAnchor="middle"
                      className="mono"
                      style={{ fontSize: 11, fontWeight: 600, fill: st.fg }}
                    >
                      {clipText(txt, 11)}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
