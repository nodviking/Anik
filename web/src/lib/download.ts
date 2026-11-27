// File downloads generated on the page (CSV, text, PNG). No data is written to browser storage.
import { isDesktop, saveThroughDialog } from './desktop';

export function downloadBlob(name: string, blob: Blob) {
  // the desktop app saves only through the save dialog
  if (isDesktop()) { void saveThroughDialog(name, blob); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
export const downloadText = (name: string, text: string, mime = 'text/csv') => downloadBlob(name, new Blob([text], { type: `${mime};charset=utf-8` }));
const esc = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function toCsv(header: string[], rows: unknown[][], preamble: string[] = []) {
  return [...preamble.map((p) => `# ${p}`), header.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n') + '\r\n';
}
export async function svgToPng(svg: SVGSVGElement, name: string) {
  const xml = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  const w = svg.viewBox.baseVal?.width || svg.clientWidth, h = svg.viewBox.baseVal?.height || svg.clientHeight;
  await new Promise((res) => { img.onload = res; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml); });
  const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2;
  const ctx = c.getContext('2d')!; ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim(); ctx.fillRect(0, 0, c.width, c.height); ctx.scale(2, 2); ctx.drawImage(img, 0, 0, w, h);
  c.toBlob((b) => b && downloadBlob(name, b), 'image/png');
}
