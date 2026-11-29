// Pure geometry for the Mark tool, so the hit-test can be checked without a browser.
export type Kind = 'circle' | 'box' | 'arrow';
export type Pt = [number, number];
export interface Box { ref: string; x: number; y: number; w: number; h: number }

export function inside(pt: Pt, poly: Pt[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** The refs whose centre is inside a circle (freehand loop) or box; for an arrow, the one under its head. */
export function pick(kind: Kind, pts: Pt[], boxes: Box[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (r: string) => { if (!seen.has(r)) { seen.add(r); out.push(r); } };
  if (!pts.length) return out;
  if (kind === 'arrow') {
    const [x, y] = pts[pts.length - 1];
    const hit = boxes.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (hit) add(hit.ref);
    return out;
  }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  for (const b of boxes) {
    // a wide element (a table row) counts when its middle line passes through the shape: clamp x into the element
    const cy = b.y + b.h / 2;
    const cx = Math.min(Math.max(b.x + b.w / 2, Math.max(b.x, x0)), Math.min(b.x + b.w, x1));
    if (b.x > x1 || b.x + b.w < x0) continue;
    const c: Pt = [cx, cy];
    if (kind === 'box' ? cy >= y0 && cy <= y1 : inside(c, pts) || inside([(Math.max(b.x, x0) + Math.min(b.x + b.w, x1)) / 2, cy], pts)) add(b.ref);
  }
  return out.slice(0, 200);
}

export function shapePath(kind: Kind, pts: Pt[]): string {
  if (!pts.length) return '';
  if (kind === 'box') { const [a, b] = [pts[0], pts[pts.length - 1]]; return `M${a[0]},${a[1]} H${b[0]} V${b[1]} H${a[0]} Z`; }
  if (kind === 'arrow') {
    const [a, b] = [pts[0], pts[pts.length - 1]];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const h = 12;
    return `M${a[0]},${a[1]} L${b[0]},${b[1]} M${b[0]},${b[1]} L${b[0] - h * Math.cos(ang - 0.4)},${b[1] - h * Math.sin(ang - 0.4)} M${b[0]},${b[1]} L${b[0] - h * Math.cos(ang + 0.4)},${b[1] - h * Math.sin(ang + 0.4)}`;
  }
  return 'M' + pts.map((p) => p.join(',')).join(' L') + ' Z';
}
