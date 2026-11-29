// Evidence board canvas: cork surface, subject prints, number tags, place sector sketches, sticky notes,
// newsprint summary, and curved yarn strings connecting cited cards.
import type { PointerEvent } from 'react';
import type { V5BoardCard, V5BoardLine, V5BoardState } from '../lib/v5';

const pin = (c: V5BoardCard) => [c.x + c.w / 2, c.y + 6] as const;

export const tilt = (id: string) => {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 41) - 20) / 10;
};

export function bounds(st: V5BoardState) {
  if (!st.cards.length) return { x: 0, y: 0, w: 1200, h: 700 };
  const x0 = Math.min(...st.cards.map((c) => c.x)) - 56;
  const y0 = Math.min(...st.cards.map((c) => c.y)) - 72;
  const x1 = Math.max(...st.cards.map((c) => c.x + c.w)) + 56;
  const y1 = Math.max(...st.cards.map((c) => c.y + c.h)) + 56;
  return { x: x0, y: y0, w: Math.max(520, x1 - x0), h: Math.max(360, y1 - y0) };
}

export const lineStyle = (l: V5BoardLine): 'call' | 'coloc' | 'device' =>
  l.style || (/tower|co-?loc|same/i.test(l.label || '') ? 'coloc' : /imei|device|handset|sim/i.test(l.label || '') ? 'device' : l.dashed ? 'coloc' : 'call');

const trunc = (s: string, n: number) => {
  const max = Math.max(4, Math.floor(n));
  return s.length > max ? `${s.slice(0, max - 2)}..` : s;
};

function Pushpin({ x, y }: { x: number; y: number }) {
  return (
    <g aria-hidden>
      <circle cx={x + 1.5} cy={y + 2} r={7} fill="var(--ink-a20)" />
      <circle cx={x} cy={y} r={7} fill="var(--accent)" />
      <circle cx={x - 2.2} cy={y - 2.2} r={2.2} fill="var(--inv-a70)" />
    </g>
  );
}

function Clip({ x, y }: { x: number; y: number }) {
  return <path aria-hidden d={`M${x} ${y + 18} V${y - 6} a5 5 0 0 1 10 0 V${y + 14} a3 3 0 0 1 -6 0 V${y - 2}`} fill="none" stroke="var(--ink-2)" strokeWidth={1.6} />;
}

const cardAnikRef = (c: V5BoardCard): string => {
  if (c.kind === 'subject' || c.kind === 'shared' || c.kind === 'number') {
    const m = `${c.title} ${c.lines.join(' ')}`.match(/\b(?:\+?91[\s-]?)?([6-9]\d{9})\b/);
    if (m) return `num:${m[1]}`;
  }
  const cgi = `${c.title} ${c.lines.join(' ')}`.match(/\b\d{3}-\d{2,3}-\d{1,6}-\d{1,6}\b/);
  if (c.kind === 'place' && cgi) return `tower:${cgi[0]}`;
  const imei = `${c.title} ${c.lines.join(' ')}`.match(/\b\d{14,16}\b/);
  if (imei) return `imei:${imei[0]}`;
  return `text:${`${c.title}: ${c.lines.join(' ')}`.slice(0, 240)}`;
};

function Card({ c, on }: { c: V5BoardCard; on: boolean }) {
  const sources = c.officerNote ? 'officer note' : c.citations.length ? `${c.citations.length} source${c.citations.length > 1 ? 's' : ''}` : c.kind === 'person' ? 'context only' : '';
  const ring = on && <rect x={-7} y={-7} width={c.w + 14} height={c.h + 14} rx={6} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeDasharray="5 4" />;

  if (c.kind === 'place') {
    const s = Math.min(72, c.h - 16);
    return (
      <g>
        {ring}
        <rect x={2} y={3} width={c.w} height={c.h} fill="var(--ink-a10)" rx={4} />
        <rect width={c.w} height={c.h} fill="var(--surface)" stroke="var(--border)" rx={4} />
        <rect x={8} y={8} width={s} height={s} rx={3} fill="var(--surface-2)" stroke="var(--border)" />
        <path d={`M${8 + s / 2} ${8 + s / 2} L${8 + s / 2 - s * 0.32} ${8 + s * 0.1} A${s * 0.42} ${s * 0.42} 0 0 1 ${8 + s / 2 + s * 0.32} ${8 + s * 0.1} Z`} fill="var(--accent)" opacity={0.35} />
        <circle cx={8 + s / 2} cy={8 + s / 2} r={3} fill="var(--ink)" />
        <text x={s + 18} y={28} fontSize="14" fontWeight="600" fontFamily="Inter" fill="var(--ink)">{trunc(c.title, (c.w - s - 26) / 7.6)}</text>
        {c.lines.slice(0, 2).map((ln, i) => <text key={i} x={s + 18} y={48 + i * 17} fontSize="12" fontFamily="Inter" fill="var(--ink-2)">{trunc(ln, (c.w - s - 26) / 6.4)}</text>)}
        <text x={c.w - 10} y={c.h - 10} textAnchor="end" fontSize="12" fontFamily="JetBrains Mono" fill="var(--ink-2)">{sources}</text>
        <Pushpin x={c.w / 2} y={4} />
      </g>
    );
  }

  if (c.kind === 'subject') {
    const m = c.title.match(/^(?:Subject|Suspect)\s+(\w+)/i);
    const badge = m
      ? (/^\d+$/.test(m[1]) ? `S${m[1]}` : m[1]).slice(0, 2).toUpperCase()
      : /^complainant|^victim/i.test(c.title)
        ? 'V'
        : (c.lines[0] || c.title).slice(-2).toUpperCase() || 'S';
    return (
      <g>
        {ring}
        <rect x={2} y={4} width={c.w} height={c.h} fill="var(--ink-a10)" rx={4} />
        <rect width={c.w} height={c.h} fill="var(--surface)" rx={4} />
        <rect x={6} y={6} width={c.w - 12} height={c.h - 12} fill="var(--surface)" stroke="var(--border)" rx={3} />
        <circle cx={38} cy={46} r={20} fill="var(--ink)" />
        <text x={38} y={53} textAnchor="middle" fontSize="17" fontWeight="700" fontFamily="Inter" fill="var(--ink-inv)">{badge}</text>
        <text x={68} y={41} fontSize="15" fontFamily="JetBrains Mono" fontWeight="600" fill="var(--ink)">{trunc(c.lines[0] || c.title, 17)}</text>
        <text x={68} y={59} fontSize="12" fontFamily="Inter" fill="var(--ink-2)">{trunc(c.title, 23)}</text>
        {c.lines.slice(1, 4).filter(Boolean).map((ln, i) => (
          <text key={i} x={16} y={90 + i * 20} fontSize="12.5" fontFamily="Inter" fill={i === 0 ? 'var(--ink)' : 'var(--ink-2)'} fontWeight={i === 0 ? '500' : '400'}>
            {trunc(ln, (c.w - 30) / 6.7)}
          </text>
        ))}
        <text x={c.w - 14} y={c.h - 12} textAnchor="end" fontSize="11.5" fontFamily="JetBrains Mono" fill="var(--ink-2)">{sources}</text>
        <Pushpin x={c.w / 2} y={6} />
      </g>
    );
  }

  if (c.kind === 'shared' || c.kind === 'number') {
    return (
      <g>
        {ring}
        <rect x={2} y={3} width={c.w} height={c.h} fill="var(--ink-a10)" rx={8} />
        <rect width={c.w} height={c.h} fill="var(--surface)" rx={8} stroke={c.kind === 'shared' ? 'var(--accent)' : 'var(--border-strong)'} strokeWidth={c.kind === 'shared' ? 2 : 1} />
        <Clip x={16} y={-2} />
        <text x={34} y={28} fontSize="14" fontFamily="JetBrains Mono" fontWeight="600" fill="var(--ink)">{trunc(c.title, (c.w - 40) / 8.2)}</text>
        {c.lines.slice(0, 2).map((ln, i) => <text key={i} x={14} y={52 + i * 17} fontSize="13" fontFamily="Inter" fill="var(--ink)">{trunc(ln, (c.w - 24) / 6.8)}</text>)}
        <text x={c.w - 10} y={c.h - 10} textAnchor="end" fontSize="12" fontFamily="JetBrains Mono" fill="var(--ink-2)">{sources}</text>
        <Pushpin x={c.w / 2} y={4} />
      </g>
    );
  }

  if (c.kind === 'note') {
    return (
      <g>
        {ring}
        <rect x={2} y={4} width={c.w} height={c.h} fill="var(--ink-a10)" rx={3} />
        <rect width={c.w} height={c.h} fill="var(--sticky)" rx={3} />
        <text x={14} y={26} fontSize="14" fontWeight="600" fontFamily="Inter" fill="var(--ink)">{trunc(c.title, (c.w - 24) / 7.4)}</text>
        {c.lines.slice(0, 4).map((ln, i) => <text key={i} x={14} y={48 + i * 19} fontSize="13" fontFamily="Inter" fill="var(--ink)">{trunc(ln, (c.w - 24) / 7)}</text>)}
        {(c.citations?.length || 0) > 0 && (
          <text x={c.w - 10} y={c.h - 10} textAnchor="end" fontSize="11" fontFamily="JetBrains Mono" fill="var(--accent-ink)">
            {`${c.citations.length} source${c.citations.length === 1 ? '' : 's'}`}
          </text>
        )}
        <Pushpin x={c.w / 2} y={4} />
      </g>
    );
  }

  if (c.kind === 'summary') {
    return (
      <g>
        {ring}
        <rect x={2} y={4} width={c.w} height={c.h} fill="var(--ink-a10)" rx={3} />
        <rect width={c.w} height={c.h} fill="var(--newsprint)" stroke="var(--border)" rx={3} />
        <text x={14} y={22} fontSize="11" fontFamily="Inter" letterSpacing="1.5" fill="var(--ink-2)">CASE DESK</text>
        <line x1={14} x2={c.w - 14} y1={30} y2={30} stroke="var(--ink)" />
        <text x={14} y={54} fontSize="17" fontFamily="'Source Serif 4', Georgia, serif" fontWeight="700" fill="var(--ink)">{trunc(c.title, (c.w - 28) / 9)}</text>
        {c.lines.slice(0, 4).map((ln, i) => <text key={i} x={14} y={76 + i * 17} fontSize="13" fontFamily="'Source Serif 4', Georgia, serif" fill="var(--ink)">{trunc(ln, (c.w - 28) / 6.6)}</text>)}
        <Pushpin x={c.w / 2} y={6} />
      </g>
    );
  }

  if (c.kind === 'finding') {
    return (
      <g>
        {ring}
        <rect x={2} y={4} width={c.w} height={c.h} fill="var(--ink-a10)" />
        <rect width={c.w} height={c.h} fill="var(--surface)" stroke="var(--border)" />
        {Array.from({ length: Math.max(1, Math.floor((c.h - 30) / 18)) }, (_, i) => <line key={i} x1={8} x2={c.w - 8} y1={44 + i * 18} y2={44 + i * 18} stroke="var(--border)" />)}
        <line x1={28} x2={28} y1={0} y2={c.h} stroke="var(--accent)" opacity={0.4} />
        <text x={36} y={24} fontSize="13" fontWeight="600" fontFamily="JetBrains Mono" fill="var(--ink)">{trunc(c.title, (c.w - 44) / 7.6)}</text>
        {c.lines.slice(0, 3).map((ln, i) => <text key={i} x={36} y={41 + i * 18} fontSize="13" fontFamily="Inter" fill="var(--ink)">{trunc(ln, (c.w - 44) / 6.8)}</text>)}
        <text x={c.w - 10} y={c.h - 8} textAnchor="end" fontSize="12" fontFamily="JetBrains Mono" fill="var(--ink-2)">{sources}</text>
        <Pushpin x={c.w / 2} y={4} />
      </g>
    );
  }

  const dash = c.kind === 'person' || c.kind === 'linked' ? '4 3' : undefined;
  return (
    <g>
      {ring}
      <rect x={2} y={3} width={c.w} height={c.h} fill="var(--ink-a10)" rx={4} />
      <rect width={c.w} height={c.h} fill="var(--surface)" stroke={dash ? 'var(--ink-3)' : 'var(--border)'} strokeDasharray={dash} rx={4} />
      <text x={12} y={24} fontSize="14" fontWeight="600" fontFamily="Inter" fill="var(--ink)">{trunc(c.title, (c.w - 24) / 7.6)}</text>
      {c.lines.slice(0, 3).map((ln, i) => <text key={i} x={12} y={44 + i * 17} fontSize="13" fontFamily={/^\+91|\d{6}/.test(ln) ? 'JetBrains Mono' : 'Inter'} fill="var(--ink)">{trunc(ln, (c.w - 24) / 6.8)}</text>)}
      <text x={c.w - 10} y={c.h - 8} textAnchor="end" fontSize="12" fontFamily="JetBrains Mono" fill="var(--ink-2)">{sources}</text>
      <Pushpin x={c.w / 2} y={4} />
    </g>
  );
}

export function BoardScene({
  st,
  sel,
  onCard,
  onLine,
  onCardDown,
  pending,
  focus,
}: {
  st: V5BoardState;
  sel?: string | null;
  onCard?: (id: string) => void;
  onLine?: (id: string) => void;
  onCardDown?: (id: string, e: PointerEvent) => void;
  pending?: string | null;
  focus?: Set<string> | null;
}) {
  const byId = new Map(st.cards.map((c) => [c.id, c]));
  return (
    <g>
      {st.lines.map((l, idx) => {
        const a = byId.get(l.from);
        const b = byId.get(l.to);
        if (!a || !b) return null;
        const [ax, ay] = pin(a);
        const [bx, by] = pin(b);
        const len = Math.hypot(bx - ax, by - ay);
        const sameRow = Math.abs(ay - by) < 40;
        const spanX = Math.round(Math.abs(bx - ax) / 260);
        const sag = sameRow ? -(38 + Math.min(4, spanX) * 20 + (idx % 2) * 14) : Math.min(64, len * 0.12);
        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2 + sag;
        const d = `M${ax} ${ay} Q${mx} ${my} ${bx} ${by}`;
        const kind = lineStyle(l);
        const faded = focus && !(focus.has(a.id) && focus.has(b.id));
        const on = sel === l.id;
        const tx = (ax + 2 * mx + bx) / 4;
        const ty = (ay + 2 * my + by) / 4;
        const lbl = l.label ? trunc(l.label, 16) : '';
        const pw = Math.max(54, lbl.length * 6.4 + 16);
        return (
          <g key={l.id} opacity={faded ? 0.12 : 1} style={{ cursor: onLine ? 'pointer' : undefined }} onClick={(e) => { e.stopPropagation(); onLine?.(l.id); }}>
            <path d={d} stroke="transparent" strokeWidth={14} fill="none" />
            <path d={d} stroke={on ? 'var(--accent)' : kind === 'coloc' ? 'var(--ink-2)' : 'var(--yarn)'} strokeWidth={on ? 3 : 2} strokeDasharray={l.dashed || kind === 'coloc' ? '6 5' : undefined} fill="none" />
            {lbl && (
              <g transform={`translate(${tx}, ${ty})`}>
                <rect x={-pw / 2} y={-10} width={pw} height={20} rx={10} fill="var(--surface)" stroke="var(--border)" />
                <text x={0} y={4} textAnchor="middle" fontSize="11" fontFamily="Inter" fill="var(--ink)">{lbl}</text>
              </g>
            )}
          </g>
        );
      })}
      {st.cards.map((c) => {
        const faded = focus && !focus.has(c.id);
        const ang = tilt(c.id);
        return (
          <g
            key={c.id}
            data-anik-ref={cardAnikRef(c)}
            data-anik-label={`${c.title}${c.lines[0] ? ` · ${c.lines[0]}` : ''}`}
            transform={`translate(${c.x}, ${c.y}) rotate(${ang}, ${c.w / 2}, ${c.h / 2})`}
            opacity={faded ? 0.18 : 1}
            style={{ cursor: onCard ? 'grab' : undefined }}
            onPointerDown={(e) => onCardDown?.(c.id, e)}
            onClick={(e) => { e.stopPropagation(); onCard?.(c.id); }}
          >
            <Card c={c} on={sel === c.id || pending === c.id} />
          </g>
        );
      })}
    </g>
  );
}

export function Minimap({ st, pan, vw, zoom, onPan }: { st: V5BoardState; pan: [number, number]; vw: { w: number; h: number }; zoom: number; onPan: (p: [number, number]) => void }) {
  const bb = bounds(st);
  const w = 180;
  const h = 120;
  const sc = Math.min(w / bb.w, h / bb.h);
  const vpW = (vw.w / zoom) * sc;
  const vpH = (vw.h / zoom) * sc;
  const vpX = (pan[0] - bb.x) * sc;
  const vpY = (pan[1] - bb.y) * sc;
  return (
    <div className="minimap" aria-label="Board overview">
      <svg width={w} height={h} onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const wx = bb.x + (e.clientX - r.left) / sc - vw.w / zoom / 2;
        const wy = bb.y + (e.clientY - r.top) / sc - vw.h / zoom / 2;
        onPan([wx, wy]);
      }}>
        {st.cards.map((c) => <rect key={c.id} x={(c.x - bb.x) * sc} y={(c.y - bb.y) * sc} width={Math.max(4, c.w * sc)} height={Math.max(4, c.h * sc)} fill="var(--ink-2)" opacity={0.5} />)}
        <rect x={vpX} y={vpY} width={Math.max(12, vpW)} height={Math.max(12, vpH)} fill="none" stroke="var(--accent)" strokeWidth={1.5} />
      </svg>
    </div>
  );
}
