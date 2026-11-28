// Accent colour derivation in OKLCH. One input colour gives every accent token, each checked for WCAG contrast.
// Presets for the temporary accent switcher; the default is the ANIK green from styles/tokens.css.
export const PRESETS: { name: string; hex: string }[] = [
  { name: 'ANIK green', hex: '#22B85F' }, { name: 'StoreEnv orange', hex: '#FF5A1F' }, { name: 'Blue', hex: '#2F6FEB' }, { name: 'Violet', hex: '#7C4DFF' },
  { name: 'Rose', hex: '#E0245E' }, { name: 'Rust', hex: '#C2410C' }, { name: 'Teal', hex: '#0891B2' }, { name: 'Navy', hex: '#1F3A68' },
];
export const DEFAULT_ACCENT = PRESETS[0].hex;

type RGB = [number, number, number];
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLin = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
export function hexToRgb(hex: string): RGB { const h = hex.replace('#', ''); const v = h.length === 3 ? h.split('').map((x) => x + x).join('') : h; return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255) as RGB; }
export function rgbToHex(c: RGB): string { return '#' + c.map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0')).join(''); }
export function luminance(hex: string) { const [r, g, b] = hexToRgb(hex).map(toLin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
export function contrast(a: string, b: string) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
export const isHex = (s: string) => /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s.trim());

export function toOklch(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map(toLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}
export function fromOklch(L: number, C: number, H: number): string {
  const A = C * Math.cos(H), B = C * Math.sin(H);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return rgbToHex([4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(fromLin) as RGB);
}
/** Lowers OKLCH lightness until the colour reaches the contrast target against the given background. */
function darkenUntil(hex: string, bg: string, target: number) {
  const [L, C, H] = toOklch(hex);
  for (let l = L; l > 0.05; l -= 0.01) { const x = fromOklch(l, C, H); if (contrast(x, bg) >= target) return x; }
  return '#000000';
}
export interface AccentTokens { accent: string; ink: string; btn: string; soft: string; deep: string; line: string }
export function deriveAccent(input: string): AccentTokens {
  const accent = ('#' + input.replace('#', '')).toLowerCase();
  const [L, C, H] = toOklch(accent);
  const soft = fromOklch(0.95, Math.min(0.03, C), H);
  return {
    accent,
    ink: darkenUntil(accent, '#ffffff', 4.5),
    btn: darkenUntil(accent, '#ffffff', 4.6),
    soft,
    deep: darkenUntil(accent, soft, 4.6),
    line: fromOklch(Math.min(L, 0.68), Math.max(C, 0.12), H),
  };
}

const KEY = 'trn.ui.accent';
export function storedAccent(): string | null {
  try { const u = new URLSearchParams(location.search).get('accent'); if (u && isHex(u)) return '#' + u.replace('#', ''); } catch { /* no location */ }
  try { const v = localStorage.getItem(KEY); return v && isHex(v) ? v : null; } catch { return null; }
}
export function applyAccent(hex: string | null, persist = false) {
  const r = document.documentElement.style;
  if (!hex) {  // back to the theme in tokens.css
    for (const k of ['--accent', '--accent-ink', '--accent-btn', '--accent-soft', '--accent-deep', '--accent-line']) r.removeProperty(k);
    if (persist) { try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } }
    window.dispatchEvent(new CustomEvent('trn-accent', { detail: deriveAccent(DEFAULT_ACCENT) }));
    return;
  }
  const t = deriveAccent(hex);
  r.setProperty('--accent', t.accent); r.setProperty('--accent-ink', t.ink); r.setProperty('--accent-btn', t.btn);
  r.setProperty('--accent-soft', t.soft); r.setProperty('--accent-deep', t.deep); r.setProperty('--accent-line', t.line);
  if (persist) { try { if (hex) localStorage.setItem(KEY, hex); else localStorage.removeItem(KEY); } catch { /* storage blocked */ } }
  window.dispatchEvent(new CustomEvent('trn-accent', { detail: t }));
}
