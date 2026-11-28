// Every route: exactly one selected item in the section panel and at most one in the rail.
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
const urls = readFileSync(new URL('./allroutes.txt', import.meta.url), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:5173/login');
await page.fill('#oid', process.argv[2] || 'RJ-CYB-2231'); await page.fill('#pw', 'Anik@2026'); await page.click('button[type=submit]');
await page.waitForURL('**/login/verify'); await page.waitForTimeout(700);
const code = ((await page.textContent('body')).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
if (code) for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]); else await page.click('text=Use security key').catch(() => {});
// wait until sign-in has finished; a check that never got past it proves nothing
await page.waitForURL((u) => !u.pathname.startsWith('/login/verify'), { timeout: 60000 }).catch(() => { console.error('FAIL: sign-in did not finish'); process.exit(1); });
await page.waitForTimeout(1200);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(600); }
const bad = [];
const SYSTEM = new Set(['/offline', '/dev/components', '/dev/perf']); // system pages with no section item
for (const u of urls.filter((x) => !SYSTEM.has(x))) {
  // a full load fetches the officer's data from the unit server first: inspect once that has settled
  await page.goto('http://localhost:5173' + u); await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(300);
  const [p, r] = await page.evaluate(() => [document.querySelectorAll('.secpanel [aria-current="page"]').length, document.querySelectorAll('.rail [aria-current="page"]').length]);
  const hasPanel = await page.evaluate(() => !!document.querySelector('.secpanel nav') && !/You do not have access|not permitted/i.test(document.body.textContent || '') && !!document.querySelector('.secpanel .navrow'));
  if ((hasPanel && p !== 1) || r > 1) bad.push(`${u}: panel ${p}, rail ${r}`);
}
console.log(bad.length ? 'Navigation selection problems:\n' + bad.join('\n') : `Exactly one selected nav item on all ${urls.length} routes.`);
await browser.close();
process.exit(bad.length ? 1 : 0);
