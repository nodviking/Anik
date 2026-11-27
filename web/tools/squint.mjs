// Squint test: a 25 percent scale, blurred screenshot of every route. Review that exactly one area stands out per page.
// Usage: node tools/squint.mjs [outDir]
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'fs';
const out = process.argv[2] || '../artifacts/squint';
mkdirSync(out, { recursive: true });
const urls = readFileSync(new URL('./allroutes.txt', import.meta.url), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 0.25 });
await page.goto('http://localhost:5173/login');
await page.fill('#oid', 'RJ-CYB-2231'); await page.fill('#pw', 'Trinetra@2026'); await page.click('button[type=submit]');
await page.waitForURL('**/login/verify'); await page.waitForTimeout(700);
const code = ((await page.textContent('body')).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]);
await page.waitForTimeout(1200);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(600); }
for (const [i, u] of urls.entries()) {
  await page.goto('http://localhost:5173' + u); await page.waitForTimeout(500);
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 12000 }).catch(() => {});
  await page.addStyleTag({ content: 'body { filter: blur(6px); }' });
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${out}/${String(i).padStart(3, '0')}-${u.replace(/[^a-z0-9]+/gi, '_').slice(0, 60)}.png` });
}
console.log(`${urls.length} squint screenshots in ${out}`);
await browser.close();
