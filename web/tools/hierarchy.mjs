// Hierarchy check: every hero route has exactly one data-level="1" region, at least 1.6 times the area of the largest data-level="2" card; no route has more than one. Fails the build otherwise. Usage: node tools/hierarchy.mjs <officer>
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
await page.fill('#pw', 'Anik@2026');
await page.click('button[type=submit]');
await page.waitForURL('**/login/verify');
await page.waitForTimeout(800);
const txt = await page.textContent('body');
const code = (txt.match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
if (code) { for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]); }
else await page.click('text=Use security key').catch(() => {});
// wait until sign-in has finished (the page loads the officer's data first); a check that never got past it proves nothing
await page.waitForURL((u) => !u.pathname.startsWith('/login/verify'), { timeout: 60000 }).catch(() => { console.error('FAIL: sign-in did not finish'); process.exit(1); });
await page.waitForTimeout(1500);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(800); }
void out; void urls;
import { readFileSync } from 'fs';
const K = '/cases/CR-2026-0214';
// Pages that must carry a hero (v3.3 section 2.1). Every other route may have at most one.
const HERO = ['/home', K, `${K}/evidence`, `${K}/records`, `${K}/analysis`, `${K}/analysis/location`, `${K}/boards/BD-01`, `${K}/findings`, `${K}/section63`, `${K}/quality`, '/security'];
const all = readFileSync(new URL('./allroutes.txt', import.meta.url), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const routes = [...new Set([...HERO, ...all])];
let bad = 0;
for (const u of routes) {
  await page.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')); }, u);
  await page.waitForTimeout(u.includes('/analysis') || u.includes('/boards/') ? 2500 : 1300);
  const r = await page.evaluate(() => {
    const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 ? b.width * b.height : 0; };
    const l1 = [...document.querySelectorAll('[data-level="1"]')].map(vis).filter((a) => a > 0);
    const l2 = [...document.querySelectorAll('[data-level="2"]')].map(vis).filter((a) => a > 0);
    return { l1, l2max: l2.length ? Math.max(...l2) : 0 };
  });
  const hero = HERO.includes(u);
  let msg = '';
  if (r.l1.length > 1) msg = `${r.l1.length} level 1 regions`;
  else if (hero && r.l1.length === 0) msg = 'no level 1 hero';
  else if (r.l1.length === 1 && r.l2max > 0 && r.l1[0] < 1.6 * r.l2max) msg = `hero area ${Math.round(r.l1[0])} is under 1.6 times the largest level 2 card (${Math.round(r.l2max)})`;
  if (msg) { bad++; console.log('FAIL', u, msg); }
}
console.log(bad ? `${bad} routes fail the hierarchy check.` : `Hierarchy check passed on ${routes.length} routes (${HERO.length} with a required hero).`);
await browser.close();
process.exit(bad ? 1 : 0);
