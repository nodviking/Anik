// Board scene as SVG: grid paper, rectangles, straight labelled lines. Prints in one colour plus greys.
import type { BoardCard, BoardLine, BoardState } from '../server/types';

export const cardStyle = (c: BoardCard) => {
  switch (c.kind) {
    case 'subject': return { fill: '#ffffff', stroke: '#161616', sw: 2.5, head: '#161616', headText: '#ffffff' };
    case 'shared': return { fill: '#ffffff', stroke: '#7a1630', sw: 2.5, head: 'rgba(122,22,48,.1)', headText: '#161616' };
    case 'place': case 'device': case 'timeline': return { fill: '#ececec', stroke: 'rgba(22,22,22,.45)', sw: 1, head: 'transparent', headText: '#161616' };
    case 'note': return { fill: '#ffffff', stroke: 'rgba(22,22,22,.6)', sw: 1, head: 'transparent', headText: '#161616', dash: '4 3' };
    case 'person': case 'linked': return { fill: '#ffffff', stroke: 'rgba(22,22,22,.6)', sw: 1, head: 'transparent', headText: '#161616', dash: '2 2' };
    default: return { fill: '#ffffff', stroke: 'rgba(22,22,22,.55)', sw: 1.2, head: 'transparent', headText: '#161616' };
  }
};
const center = (c: BoardCard) => [c.x + c.w / 2, c.y + c.h / 2] as const;
function edgePoint(c: BoardCard, tx: number, ty: number) {
  const [cx, cy] = center(c); const dx = tx - cx, dy = ty - cy;
  const s = Math.min(Math.abs((c.w / 2) / (dx || 1e-9)), Math.abs((c.h / 2) / (dy || 1e-9)));
  return [cx + dx * s, cy + dy * s] as const;
}
export function bounds(st: BoardState) {
  if (!st.cards.length) return { x: 0, y: 0, w: 1200, h: 700 };
  const x0 = Math.min(...st.cards.map((c) => c.x)) - 48, y0 = Math.min(...st.cards.map((c) => c.y)) - 48;
  const x1 = Math.max(...st.cards.map((c) => c.x + c.w)) + 48, y1 = Math.max(...st.cards.map((c) => c.y + c.h)) + 48;
  return { x: x0, y: y0, w: Math.max(400, x1 - x0), h: Math.max(300, y1 - y0) };
}

export function BoardScene({ st, sel, onCard, onLine, onCardDown, numbered, draw, pending }: { st: BoardState; sel?: string | null; onCard?: (id: string) => void; onLine?: (id: string) => void; onCardDown?: (id: string, e: React.PointerEvent) => void; numbered?: Map<string, number>; draw?: boolean; pending?: string | null }) {
  const byId = new Map(st.cards.map((c) => [c.id, c]));
  return (
    <g>
      {st.lines.map((l: BoardLine) => {
        const a = byId.get(l.from), b = byId.get(l.to);
        if (!a || !b) return null;
        const [ax, ay] = edgePoint(a, ...center(b)), [bx, by] = edgePoint(b, ...center(a));
        const on = sel === l.id;
        return <g key={l.id} onClick={(e) => { e.stopPropagation(); onLine?.(l.id); }} style={{ cursor: onLine ? 'pointer' : undefined }}>
          <line x1={ax} y1={ay} x2={bx} y2={by} stroke="transparent" strokeWidth={14} />
          <line className={`line ${draw ? 'draw' : ''}`} x1={ax} y1={ay} x2={bx} y2={by} stroke={on ? '#7a1630' : '#161616'} strokeWidth={on ? 2.5 : 1.4} strokeDasharray={l.dashed ? '6 4' : undefined} />
          {l.label && <g><rect x={(ax + bx) / 2 - l.label.length * 3.8 - 6} y={(ay + by) / 2 - 10} width={l.label.length * 7.6 + 12} height={20} fill="#fff" stroke="rgba(22,22,22,.3)" /><text x={(ax + bx) / 2} y={(ay + by) / 2 + 4} textAnchor="middle" fontSize="13" fontFamily="JetBrains Mono">{l.label}</text></g>}
        </g>;
      })}
      {st.cards.map((c) => {
        const s = cardStyle(c);
        const on = sel === c.id || pending === c.id;
        return (
          <g key={c.id} transform={`translate(${c.x} ${c.y})`} onPointerDown={(e) => onCardDown?.(c.id, e)} onClick={(e) => { e.stopPropagation(); onCard?.(c.id); }} style={{ cursor: onCard ? 'pointer' : undefined }} role="button" aria-label={`${c.title}. ${c.lines.join('. ')}`}>
            {on && <rect x={-5} y={-5} width={c.w + 10} height={c.h + 10} fill="none" stroke="#7a1630" strokeWidth={2} strokeDasharray="3 3" />}
            <rect width={c.w} height={c.h} fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} strokeDasharray={(s as { dash?: string }).dash} rx={2} />
            <rect width={c.w} height={26} fill={s.head} />
            <text x={10} y={18} fontSize="14" fontWeight="600" fontFamily="Inter" fill={s.headText}>{trunc(c.title, c.w / 8)}</text>
            {c.lines.slice(0, 3).map((ln, i) => <text key={i} x={10} y={44 + i * 17} fontSize="13" fontFamily={/^\+91|\d{6}/.test(ln) ? 'JetBrains Mono' : 'Inter'} fill="#161616">{trunc(ln, c.w / 7.2)}</text>)}
            <text x={c.w - 8} y={c.h - 8} textAnchor="end" fontSize="13" fontFamily="JetBrains Mono" fill="rgba(22,22,22,.65)">{c.officerNote ? 'officer note' : c.citations.length ? `${c.citations.length} source${c.citations.length > 1 ? 's' : ''}` : c.kind === 'person' ? 'context only' : ''}{numbered?.get(c.id) ? ` [${numbered.get(c.id)}]` : ''}</text>
            {c.marker && <g><rect x={c.w - c.marker.length * 7.2 - 14} y={-11} width={c.marker.length * 7.2 + 10} height={20} fill="#fff" stroke="#161616" /><text x={c.w - 9} y={3} textAnchor="end" fontSize="12" fontWeight="600" fontFamily="Inter">{c.marker.toUpperCase()}</text></g>}
            {c.comments && c.comments.length > 0 && <text x={10} y={c.h - 8} fontSize="12" fontFamily="Inter" fill="#7a1630">{c.comments.length} comment{c.comments.length > 1 ? 's' : ''}</text>}
          </g>
        );
      })}
    </g>
  );
}
const trunc = (s: string, n: number) => (s.length > n ? s.slice(0, Math.max(3, Math.floor(n) - 1)) + '.' : s);
export function Legend() {
  const items: [string, BoardCard['kind']][] = [['Subject', 'subject'], ['Shared number', 'shared'], ['Place or device', 'place'], ['Officer note', 'note'], ['Context only', 'person'], ['Other data card', 'record']];
  return <svg viewBox="0 0 760 40" width="100%" role="img" aria-label="Legend">{items.map(([l, k], i) => { const s = cardStyle({ kind: k } as BoardCard); return <g key={l} transform={`translate(${i * 126} 6)`}><rect width={26} height={18} fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} strokeDasharray={(s as { dash?: string }).dash} /><text x={32} y={14} fontSize="12" fontFamily="Inter">{l}</text></g>; })}</svg>;
}
