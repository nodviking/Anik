// Usage: node tools/shot.mjs <officerId> <outDir> <url> [url...]
// Map check: basemap layers when tiles are installed, the banner when not, and sector placement from cell_master. Usage: node tools/mapcheck.mjs <officer> <outDir>
import { chromium } from 'playwright';
const [officer, out, ...urls] = process.argv.slice(2);
const base = 'http://localhost:5173';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: +(process.env.W || 1440), height: +(process.env.H || 900) } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${page.url()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`[${page.url()}] PAGEERROR ${e.message}`));
await page.goto(base + '/login');
await page.fill('#oid', officer);
await page.fill('#pw', 'Trinetra@2026');
await page.click('button[type=submit]');
await page.waitForURL('**/login/verify');
await page.waitForTimeout(800);
const txt = await page.textContent('body');
const code = (txt.match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
if (code) { for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]); }
else await page.click('text=Use security key').catch(() => {});
await page.waitForTimeout(1500);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(800); }
const go = async (p) => { await page.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')); }, p); await page.waitForTimeout(3500); };
await go('/cases/CR-2026-0214/analysis/location');
const r = await page.evaluate(() => {
  return { banner: document.querySelector('.map-banner')?.textContent || '', canvas: !!document.querySelector('canvas.maplibregl-canvas'), places: [...document.querySelectorAll('.place-mk')].map((x) => x.getAttribute('aria-label')) };
});
const layers = await page.evaluate(() => window.__trinetraMap?.getStyle().layers.map((l) => l.id) || []);
const feats = await page.evaluate(() => { const m = window.__trinetraMap; if (!m) return {}; const n = (id) => (m.getLayer(id) ? m.queryRenderedFeatures({ layers: [id] }).length : -1); return { roads: n('roads-major') + n('roads-highway'), labels: n('localities'), wedges: n('wedges-fill') }; });
const sector = await page.evaluate(() => { const m = window.__trinetraMap; const src = m?.getSource('wedges'); const fc = src?._data; const f = fc?.features?.[0]; if (!f) return null; const ring = f.geometry.coordinates[0]; let A = 0, cx = 0, cy = 0; for (let i = 0; i < ring.length - 1; i++) { const [x0, y0] = ring[i], [x1, y1] = ring[i + 1]; const k = x0 * y1 - x1 * y0; A += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k; } const c = [cx / (3 * A), cy / (3 * A)]; return { cell: f.properties.cell, centroid: c, apex: ring[0] }; });
let ok = r.canvas;
if (r.banner) { console.log('basemap: not installed; banner shown:', r.banner.trim()); if (layers.some((l) => /roads|water|area|boundary/.test(l))) { console.log('FAIL generated base layers present', layers); ok = false; } }
else { console.log('basemap layers', layers.length, 'rendered roads', feats.roads, 'labels', feats.labels); if (!(feats.roads > 0)) { console.log('FAIL no rendered roads'); ok = false; } }
if (sector) {
  const toM = (a, b) => { const dy = (a[1] - b[1]) * 111320, dx = (a[0] - b[0]) * 111320 * Math.cos((a[1] * Math.PI) / 180); return Math.hypot(dx, dy); };
  const d = toM(sector.centroid, sector.apex);
  console.log(`sector ${sector.cell}: area centroid ${Math.round(d)} m from the listed point`); if (d > 500) { console.log('FAIL sector too far'); ok = false; }
} else { console.log('FAIL no sectors'); ok = false; }
console.log('places:', r.places.join(' | '));
if (!r.places.some((p) => p === 'Reported hand over spot (from complaint)')) { console.log('FAIL hand over marker missing'); ok = false; }
await page.screenshot({ path: `${out}/map.png` });
console.log(ok ? 'map check passed' : 'map check FAILED');
console.log(errors.length ? 'ERRORS ' + errors.join('\n') : 'no console errors');
await browser.close();
process.exit(ok ? 0 : 1);
