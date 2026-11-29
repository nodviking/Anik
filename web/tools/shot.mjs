// Usage: node tools/shot.mjs <officerId> <outDir> <url> [url...]
// A url ending in #ask=<question> asks that question on the Ask page and waits for the answer; #click=<text> clicks
// the element with that text first.
// Signs in on the training server, visits each URL, saves a screenshot and reports console errors.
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
await page.waitForTimeout(1500);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(800); }
for (const [i, u] of urls.entries()) {
  const [p0, click] = u.split('#click=');
  const [path, ask] = p0.split('#ask=');
  await page.goto(base + path);
  await page.waitForTimeout(600);
  if (click) { await page.waitForTimeout(1200); await page.click(`text=${decodeURIComponent(click)}`).catch(() => {}); await page.waitForTimeout(2500); }
  if (ask) {
    await page.fill('#v5q', decodeURIComponent(ask)); await page.click('form.askbox button[type=submit]');
    await page.waitForFunction(() => { const a = [...document.querySelectorAll('section.answer')].pop(); return a && a.querySelector('.answer-line, .banner'); }, null, { timeout: 60000 }).catch(() => {});
    await page.locator('details.details').last().evaluate((d) => { d.open = true; }).catch(() => {});
  }
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(u.includes('location') || u.includes('board') || u.includes('map') ? 2200 : 700);
  const name = `${String(i).padStart(2, '0')}-${u.replace(/[^a-z0-9]+/gi, '_').slice(0, 60)}.png`;
  await page.screenshot({ path: `${out}/${name}`, fullPage: process.env.FULL === '1' });
  console.log('shot', name, '|', (await page.title()));
}
console.log(errors.length ? 'ERRORS:\n' + [...new Set(errors)].join('\n') : 'no console errors');
await browser.close();
