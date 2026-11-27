// Usage: node tools/shot.mjs <officerId> <outDir> <url> [url...]
// Times Analyse and every tool page: from in-app navigation until the page shows content (no skeleton). Usage: node tools/analyse-perf.mjs <officer> <outDir>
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
const K = '/cases/CR-2026-0214';
const pages = ['/analysis', '/analysis/dumps', '/analysis/leads', '/analysis/contacts', '/analysis/common', '/analysis/direct', '/analysis/timeline', '/analysis/night', '/analysis/devices', '/analysis/colocation', '/analysis/cotravel', '/analysis/handover', '/analysis/darkcalls', '/analysis/ipdr', '/analysis/cgnat', '/network', '/analysis/patterns', '/quality', '/analysis/location', '/analysis'];
const rows = [];
for (const p of pages) {
  const t0 = Date.now();
  await page.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')); }, K + p);
  await page.waitForFunction(() => document.querySelector('h1') && !document.querySelector('.skeleton, .skel, [aria-busy="true"]'), null, { timeout: 60000 }).catch(() => {});
  rows.push([p, Date.now() - t0]);
}
for (const [p, ms] of rows) console.log(String(ms).padStart(6), 'ms', p);
const slow = rows.filter(([, ms]) => ms > 1500);
console.log(slow.length ? `SLOW: ${slow.map(([p]) => p).join(', ')}` : 'all pages under 1.5 s');
console.log(errors.length ? 'ERRORS ' + errors.slice(0, 5).join('\n') : 'no console errors');
await browser.close();
