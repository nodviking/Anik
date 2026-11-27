// Evidence wall: warm cork surface, pinned prints for subjects, tags for numbers, sector tiles for places,
// ruled slips for findings, sticky notes, a newsprint summary, and yarn strings with a gentle sag.
// People are letters in a circle; a photo shows only when one is attached from case evidence. Images are polaroids of
// evidence files (scans, screenshots, stills), drawn from the stored bytes. Prints in ink plus greys.
import type { BoardCard, BoardLine, BoardState } from '../server/types';
import { evidenceImage } from '../lib/evidenceImage';
import { usePlaceThumb } from '../design/placeThumb';
import { db } from '../server/store';

const pin = (c: BoardCard) => [c.x + c.w / 2, c.y + 6] as const;
/** Deterministic tilt between -2 and +2 degrees from the card id. */
export const tilt = (id: string) => { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0; return ((Math.abs(h) % 41) - 20) / 10; };
export function bounds(st: BoardState) {
  if (!st.cards.length) return { x: 0, y: 0, w: 1200, h: 700 };
  const x0 = Math.min(...st.cards.map((c) => c.x)) - 48, y0 = Math.min(...st.cards.map((c) => c.y)) - 48;
  const x1 = Math.max(...st.cards.map((c) => c.x + c.w)) + 48, y1 = Math.max(...st.cards.map((c) => c.y + c.h)) + 48;
  return { x: x0, y: y0, w: Math.max(400, x1 - x0), h: Math.max(300, y1 - y0) };
}
export const lineStyle = (l: BoardLine): 'call' | 'coloc' | 'device' => l.style || (/tower|co-?loc|same/i.test(l.label || '') ? 'coloc' : /imei|device|handset|sim/i.test(l.label || '') ? 'device' : l.dashed ? 'coloc' : 'call');
const trunc = (s: string, n: number) => (s.length > n ? s.slice(0, Math.max(3, Math.floor(n) - 1)) + '.' : s);

function Pushpin({ x, y }: { x: number; y: number }) {
  return <g aria-hidden><circle cx={x + 1.5} cy={y + 2} r={7} fill="var(--ink-a20)" /><circle cx={x} cy={y} r={7} fill="var(--accent)" /><circle cx={x - 2.2} cy={y - 2.2} r={2.2} fill="var(--inv-a70)" /></g>;
}
function Clip({ x, y }: { x: number; y: number }) {
  return <path aria-hidden d={`M${x} ${y + 18} V${y - 6} a5 5 0 0 1 10 0 V${y + 14} a3 3 0 0 1 -6 0 V${y - 2}`} fill="none" stroke="var(--ink-2)" strokeWidth={1.6} />;
}

/** Place card: a map tile of the tower area from the offline basemap, or the sector sketch when no basemap is installed. */
function PlaceCard({ c, ring, sources }: { c: BoardCard; ring: React.ReactNode; sources: string }) {
  const t = db.towers.find((x) => x.area === c.ref || x.site_id === c.ref || x.area === c.title || (c.ref && x.area.startsWith(c.ref)));
  const url = usePlaceThumb(t ? { lat: t.lat, lon: t.lon, azimuth: t.azimuth, beamwidth: t.beamwidth, radius: t.radius } : undefined);
  const s = Math.min(76, c.h - 16);
  return (
    <g>
      {ring}
      <rect x={2} y={3} width={c.w} height={c.h} fill="var(--ink-a10)" rx={4} />
      <rect width={c.w} height={c.h} fill="var(--surface)" rx={4} />
      <clipPath id={`pc-${c.id}`}><rect x={8} y={8} width={s} height={s} rx={3} /></clipPath>
      {url ? <image href={url} x={8} y={8} width={s} height={s} preserveAspectRatio="xMidYMid slice" clipPath={`url(#pc-${c.id})`} />
        : <><rect x={8} y={8} width={s} height={s} fill="var(--surface-2)" stroke="var(--border)" /><path d={`M${8 + s / 2} ${8 + s / 2} L${8 + s / 2 - s * 0.32} ${8 + s * 0.1} A${s * 0.42} ${s * 0.42} 0 0 1 ${8 + s / 2 + s * 0.32} ${8 + s * 0.1} Z`} fill="var(--accent)" opacity={0.35} /></>}
      <rect x={8} y={8} width={s} height={s} rx={3} fill="none" stroke="var(--border)" />
      <text x={s + 18} y={28} fontSize="14" fontWeight="600" fontFamily="Inter" fill="var(--ink)">{trunc(c.title, (c.w - s - 26) / 7.6)}</text>
      {c.lines.slice(0, 2).map((ln, i) => <text key={i} x={s + 18} y={48 + i * 17} fontSize="12" fontFamily="Inter" fill="var(--ink-2)">{trunc(ln, (c.w - s - 26) / 6.4)}</text>)}
      <text x={c.w - 10} y={c.h - 10} textAnchor="end" fontSize="12" fontFamily="JetBrains Mono" fill="var(--ink-2)">{sources}</text>
      <Pushpin x={c.w / 2} y={4} />
    </g>
  );
}

function Card({ c, on }: { c: BoardCard; on: boolean }) {
  const sources = c.officerNote ? 'officer note' : c.citations.length ? `${c.citations.length} source${c.citations.length > 1 ? 's' : ''}` : c.kind === 'person' ? 'context only' : '';
  const ring = on && <rect x={-7} y={-7} width={c.w + 14} height={c.h + 14} rx={6} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeDasharray="5 4" />;
  if (c.kind === 'image') {
    const src = evidenceImage(c.image);
    const ih = c.h - 62;
    return (
      <g>
        {ring}
        <rect x={3} y={5} width={c.w} height={c.h} fill="var(--ink-a20)" />
        <rect width={c.w} height={c.h} fill="var(--white)" stroke="var(--border)" />
        <clipPath id={`clip-${c.id}`}><rect x={10} y={10} width={c.w - 20} height={ih} /></clipPath>
        <rect x={10} y={10} width={c.w - 20} height={ih} fill="var(--surface-2)" />
        {src ? <image href={src} x={10} y={10} width={c.w - 20} height={ih} preserveAspectRatio="xMidYMin slice" clipPath={`url(#clip-${c.id})`} /> : <text x={c.w / 2} y={10 + ih / 2} textAnchor="middle" fontSize="12" fontFamily="Inter" fill="var(--ink-3)">Image not available</text>}
        <text x={12} y={c.h - 32} fontSize="14" fontWeight="600" fontFamily="Inter" fill="var(--ink)">{trunc(c.title, (c.w - 24) / 7.4)}</text>
        <text x={12} y={c.h - 13} fontSize="12" fontFamily="JetBrains Mono" fill="var(--ink-2)">{trunc(c.lines[0] || c.image || '', (c.w - 24) / 7.2)}</text>
        <Pushpin x={c.w / 2} y={4} />
      </g>
    );
  }
  if (c.kind === 'subject') {
    const letter = c.title.replace(/^Subject\s+/, '').slice(0, 2);
    const photo = evidenceImage(c.image);
    return (
      <g>
        {ring}
        <rect x={2} y={4} width={c.w} height={c.h} fill="var(--ink-a10)" rx={2} />
        <rect width={c.w} height={c.h} fill="var(--surface)" rx={2} />
        <rect x={6} y={6} width={c.w - 12} height={c.h - 12} fill="var(--surface)" stroke="var(--border)" />
        {photo ? <><clipPath id={`ph-${c.id}`}><circle cx={40} cy={50} r={24} /></clipPath><image href={photo} x={16} y={26} width={48} height={48} preserveAspectRatio="xMidYMid slice" clipPath={`url(#ph-${c.id})`} /></> : <><circle cx={40} cy={50} r={24} fill="var(--ink)" /><text x={40} y={58} textAnchor="middle" fontSize="24" fontWeight="700" fontFamily="Inter" fill="var(--ink-inv)">{letter}</text></>}
        <text x={74} y={44} fontSize="15" fontFamily="JetBrains Mono" fontWeight="600" fill="var(--ink)">{c.lines[0]}</text>
        <text x={74} y={62} fontSize="12" fontFamily="Inter" fill="var(--ink-2)">{trunc(`Subject ${letter}`, 30)}</text>
        <text x={16} y={96} fontSize="12" fontFamily="Inter" fill="var(--ink-2)">{trunc(c.lines[1] || '', (c.w - 24) / 6.2)}</text>
        {c.lines.slice(2, 5).map((ln, i) => <text key={i} x={16} y={118 + i * 17} fontSize="13" fontFamily="Inter" fill="var(--ink)">{trunc(ln, (c.w - 24) / 6.8)}</text>)}
        <text x={c.w - 14} y={c.h - 14} textAnchor="end" fontSize="12" fontFamily="JetBrains Mono" fill="var(--ink-2)">{sources}</text>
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
        <text x={34} y={28} fontSize="14" fontFamily="JetBrains Mono" fontWeight="600" fill="var(--ink)">{trunc(c.title, (c.w - 40) / 8.4)}</text>
        {c.lines.slice(0, 2).map((ln, i) => <text key={i} x={14} y={52 + i * 17} fontSize="13" fontFamily="Inter" fill="var(--ink)">{trunc(ln, (c.w - 24) / 6.8)}</text>)}
        <text x={c.w - 10} y={c.h - 10} textAnchor="end" fontSize="12" fontFamily="JetBrains Mono" fill="var(--ink-2)">{sources}</text>
        <Pushpin x={c.w / 2} y={4} />
      </g>
    );
  }
  if (c.kind === 'place') return <PlaceCard c={c} ring={ring} sources={sources} />;
  if (c.kind === 'note') {
    return (
      <g>
        {ring}
        <rect x={2} y={4} width={c.w} height={c.h} fill="var(--ink-a10)" />
        <rect width={c.w} height={c.h} fill="var(--sticky)" />
        <text x={14} y={26} fontSize="14" fontWeight="600" fontFamily="Inter" fill="var(--ink)">{trunc(c.title, (c.w - 24) / 7.6)}</text>
        {c.lines.slice(0, 4).map((ln, i) => <text key={i} x={14} y={48 + i * 20} fontSize="14" fontFamily="Inter" fill="var(--ink)">{trunc(ln, (c.w - 24) / 7.2)}</text>)}
      </g>
    );
  }
  if (c.kind === 'summary') {
    return (
      <g>
        {ring}
        <rect x={2} y={4} width={c.w} height={c.h} fill="var(--ink-a10)" />
        <rect width={c.w} height={c.h} fill="var(--newsprint)" />
        <text x={14} y={22} fontSize="11" fontFamily="Inter" letterSpacing="1.5" fill="var(--ink-2)">CASE DESK</text>
        <line x1={14} x2={c.w - 14} y1={30} y2={30} stroke="var(--ink)" />
        <text x={14} y={54} fontSize="20" fontFamily="'Source Serif 4', Georgia, serif" fontWeight="700" fill="var(--ink)">{trunc(c.title, (c.w - 28) / 10)}</text>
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
        <rect width={c.w} height={c.h} fill="var(--surface)" />
        {Array.from({ length: Math.floor((c.h - 30) / 18) }, (_, i) => <line key={i} x1={8} x2={c.w - 8} y1={44 + i * 18} y2={44 + i * 18} stroke="var(--border)" />)}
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

export function BoardScene({ st, sel, onCard, onLine, onCardDown, numbered, draw, pending, ghost, hypo, focus }: { focus?: Set<string> | null; st: BoardState; sel?: string | null; onCard?: (id: string) => void; onLine?: (id: string) => void; onCardDown?: (id: string, e: React.PointerEvent) => void; numbered?: Map<string, number>; draw?: boolean; pending?: string | null; ghost?: BoardState | null; hypo?: boolean }) {
  const cards = hypo ? st.cards.filter((c) => c.hypo) : st.cards;
  const ids = new Set(cards.map((c) => c.id));
  const lines = st.lines.filter((l) => ids.has(l.from) && ids.has(l.to));
  const byId = new Map(cards.map((c) => [c.id, c]));
  const gCards = ghost ? ghost.cards.filter((c) => !st.cards.some((x) => x.id === c.id)) : [];
  const gLines = ghost ? ghost.lines.filter((l) => !st.lines.some((x) => x.id === l.id)) : [];
  const allById = new Map([...st.cards, ...gCards].map((c) => [c.id, c]));
  const yarn = (l: BoardLine, a: BoardCard, b: BoardCard, ghostLine?: boolean) => {
    const [ax, ay] = pin(a), [bx, by] = pin(b);
    const len = Math.hypot(bx - ax, by - ay), sag = Math.min(70, len * 0.12);
    const mx = (ax + bx) / 2, my = (ay + by) / 2 + sag;
    const d = `M${ax} ${ay} Q${mx} ${my} ${bx} ${by}`;
    const kind = lineStyle(l);
    // A string to an unverified finding is dashed; to a verified one, solid.
    const unverified = [a, b].some((c) => c.kind === 'finding' && !c.lines.includes('Verified'));
    const faded = focus && !(focus.has(a.id) && focus.has(b.id));
    const on = sel === l.id;
    const tx = (ax + 2 * mx + bx) / 4, ty = (ay + 2 * my + by) / 4;
    return (
      <g key={(ghostLine ? 'g-' : '') + l.id} opacity={faded ? 0.12 : 1} onClick={(e) => { e.stopPropagation(); if (!ghostLine) onLine?.(l.id); }} style={{ cursor: onLine && !ghostLine ? 'pointer' : undefined }} role="img" aria-label={`String ${a.title} to ${b.title}${l.label ? `, ${l.label}` : ''}`}>
        <path d={d} stroke="transparent" strokeWidth={16} fill="none" />
        <path d={d} className={`line ${draw && !ghostLine ? 'draw' : ''}`} stroke={ghostLine ? 'var(--ok)' : 'var(--yarn)'} strokeWidth={on ? 3.5 : 2} fill="none" strokeDasharray={ghostLine ? '6 4' : unverified ? '5 5' : kind === 'coloc' ? '9 6' : kind === 'device' ? '1.5 5' : undefined} strokeLinecap="round" opacity={ghostLine ? 0.9 : 1} />
        {l.label && <g><rect x={tx - l.label.length * 3.8 - 7} y={ty - 11} width={l.label.length * 7.6 + 14} height={22} rx={11} fill="var(--surface)" stroke="var(--yarn)" /><text x={tx} y={ty + 4} textAnchor="middle" fontSize="13" fontFamily="JetBrains Mono" fill="var(--ink)">{l.label}</text></g>}
      </g>
    );
  };
  return (
    <g>
      {lines.map((l) => { const a = byId.get(l.from), b = byId.get(l.to); return a && b ? yarn(l, a, b) : null; })}
      {cards.map((c) => (
        <g key={c.id} opacity={focus && !focus.has(c.id) ? 0.15 : 1} transform={`translate(${c.x} ${c.y}) rotate(${tilt(c.id)} ${c.w / 2} ${c.h / 2})`} onPointerDown={(e) => onCardDown?.(c.id, e)} onClick={(e) => { e.stopPropagation(); onCard?.(c.id); }} style={{ cursor: onCard ? 'pointer' : undefined }} role="button" aria-label={`${c.title}. ${c.lines.join('. ')}`}>
          <Card c={c} on={sel === c.id || pending === c.id} />
          {numbered?.get(c.id) && <text x={c.w - 8} y={-8} textAnchor="end" fontSize="12" fontFamily="JetBrains Mono" fill="var(--ink)">[{numbered.get(c.id)}]</text>}
          {c.marker && <g><rect x={8} y={c.h - 4} width={c.marker.length * 7.4 + 14} height={22} rx={11} fill="var(--ink)" /><text x={15} y={c.h + 11} fontSize="12" fontWeight="600" fontFamily="Inter" fill="var(--ink-inv)">{c.marker}</text></g>}
          {c.comments && c.comments.length > 0 && <text x={12} y={c.h + 34} fontSize="12" fontFamily="Inter" fill="var(--ink)">{c.comments.length} comment{c.comments.length > 1 ? 's' : ''}</text>}
        </g>
      ))}
      {gCards.map((c) => <g key={'g-' + c.id} transform={`translate(${c.x} ${c.y})`} opacity={0.85}><rect width={c.w} height={c.h} rx={6} fill="var(--ok-soft)" stroke="var(--ok)" strokeDasharray="6 4" strokeWidth={2} /><text x={12} y={24} fontSize="14" fontWeight="600" fontFamily="Inter" fill="var(--ink)">{trunc(c.title, c.w / 7.6)}</text><text x={12} y={44} fontSize="12" fontFamily="Inter" fill="var(--ok)">Will be added</text></g>)}
      {gLines.map((l) => { const a = allById.get(l.from), b = allById.get(l.to); return a && b ? yarn(l, a, b, true) : null; })}
    </g>
  );
}

export function Legend() {
  return (
    <svg viewBox="0 0 760 36" width="100%" role="img" aria-label="Legend">
      <path d="M0 18 H40" stroke="var(--yarn)" strokeWidth={2} /><text x={48} y={22} fontSize="12" fontFamily="Inter">Direct calls, with count</text>
      <path d="M210 18 H250" stroke="var(--yarn)" strokeWidth={2} strokeDasharray="9 6" /><text x={258} y={22} fontSize="12" fontFamily="Inter">Same tower area</text>
      <path d="M390 18 H430" stroke="var(--yarn)" strokeWidth={2} strokeDasharray="1.5 5" strokeLinecap="round" /><text x={438} y={22} fontSize="12" fontFamily="Inter">Shared device</text>
      <rect x={560} y={8} width={24} height={18} fill="var(--sticky)" /><text x={590} y={22} fontSize="12" fontFamily="Inter">Officer note</text>
    </svg>
  );
}

/** Minimap: the whole board in miniature with the visible area outlined. Click to move there. */
export function Minimap({ st, view, onGo }: { st: BoardState; view: { x: number; y: number; w: number; h: number }; onGo: (x: number, y: number) => void }) {
  const bb = bounds(st);
  return (
    <svg className="minimap" viewBox={`${bb.x} ${bb.y} ${bb.w} ${bb.h}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Board overview"
      onClick={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); const s = Math.max(bb.w / r.width, bb.h / r.height); const ox = (r.width * s - bb.w) / 2, oy = (r.height * s - bb.h) / 2; onGo(bb.x - ox + (e.clientX - r.left) * s - view.w / 2, bb.y - oy + (e.clientY - r.top) * s - view.h / 2); }}>
      <rect x={bb.x} y={bb.y} width={bb.w} height={bb.h} fill="var(--cork)" />
      {st.cards.map((c) => <rect key={c.id} x={c.x} y={c.y} width={c.w} height={c.h} fill={c.kind === 'subject' ? 'var(--ink)' : c.kind === 'note' ? 'var(--sticky)' : 'var(--surface)'} />)}
      <rect x={view.x} y={view.y} width={view.w} height={view.h} fill="none" stroke="var(--accent)" strokeWidth={Math.max(4, bb.w / 120)} />
    </svg>
  );
}
