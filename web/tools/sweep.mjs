// Visual audit: visits every route at a viewport, saves screenshots and lists console errors and horizontal overflow.
// Usage: node tools/sweep.mjs <officerId> <outDir> [width] [height] [lang]
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'fs';
const [officer = 'RJ-CYB-2231', out = '../artifacts/screens/sweep', W = '1440', H = '900', lang = 'en'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const urls = readFileSync(new URL('./allroutes.txt', import.meta.url), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: +W, height: +H } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${page.url().replace('http://localhost:5173', '')}] ${m.text().slice(0, 200)}`); });
page.on('pageerror', (e) => errors.push(`[${page.url().replace('http://localhost:5173', '')}] PAGEERROR ${e.message.slice(0, 200)}`));
await page.goto('http://localhost:5173/login');
await page.fill('#oid', officer); await page.fill('#pw', 'Anik@2026'); await page.click('button[type=submit]');
await page.waitForURL('**/login/verify'); await page.waitForTimeout(700);
const code = ((await page.textContent('body')).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
if (code) for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]); else await page.click('text=Use security key').catch(() => {});
// wait until sign-in has finished (the page loads the officer's data first); a check that never got past it proves nothing
await page.waitForURL((u) => !u.pathname.startsWith('/login/verify'), { timeout: 60000 }).catch(() => { console.error('FAIL: sign-in did not finish'); process.exit(1); });
await page.waitForTimeout(1200);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(600); }
if (lang === 'hi') { await page.goto('http://localhost:5173/account/preferences'); await page.waitForTimeout(800); await page.selectOption('select:near(:text("Language"))', { index: 1 }).catch(() => {}); await page.click('text=Save').catch(() => {}); await page.waitForTimeout(500); }
const overflow = [];
for (const [i, u] of urls.entries()) {
  await page.goto('http://localhost:5173' + u, { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.waitForTimeout(400);
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(/location|board|map|cotravel|cgnat/.test(u) ? 1500 : 350);
  const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (ov > 4) overflow.push(`${u} overflows by ${ov}px`);
  await page.screenshot({ path: `${out}/${String(i).padStart(3, '0')}-${u.replace(/[^a-z0-9]+/gi, '_').slice(0, 70)}.png` });
}
console.log(`${urls.length} routes. ${overflow.length ? 'Overflow:\n' + overflow.join('\n') : 'No horizontal overflow.'}`);
console.log(errors.length ? 'ERRORS:\n' + [...new Set(errors)].join('\n') : 'No console errors.');
await browser.close();
