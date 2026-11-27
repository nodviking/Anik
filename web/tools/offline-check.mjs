// Offline check: every request made while using the app must go to the app's own origin.
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:5173';
const browser = await chromium.launch();
const page = await browser.newPage();
const external = new Set();
let total = 0;
page.on('request', (r) => { total++; const u = new URL(r.url()); if (!['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol !== 'data:' && u.protocol !== 'blob:') external.add(r.url()); });
await page.goto(base + '/login');
await page.fill('#oid', 'RJ-CYB-2231'); await page.fill('#pw', 'Trinetra@2026'); await page.click('button[type=submit]');
await page.waitForURL('**/login/verify'); await page.waitForTimeout(700);
const code = ((await page.textContent('body')).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]);
await page.waitForTimeout(1500);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(700); }
for (const p of ['/cases/CR-2026-0142/analysis/location?subject=A&compare=B', '/cases/CR-2026-0142/boards/BD-03', '/cases/CR-2026-0142/assistant/T-0021', '/reference/towers', '/account/preferences']) {
  await page.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')); }, p);
  await page.waitForTimeout(2500);
}
console.log(`${total} requests; external: ${external.size ? [...external].join('\n') : 'none'}`);
await browser.close();
process.exit(external.size ? 1 : 0);
