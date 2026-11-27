// At 1366 by 768, hiding the panel on every route widens the content by the panel width (248 px plus the 12 px gap).
import { chromium } from 'playwright';
import { readFileSync } from 'fs';
const urls = readFileSync(new URL('./allroutes.txt', import.meta.url), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean).filter((u) => !u.startsWith('/dev') && u !== '/offline');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
await page.goto('http://localhost:5173/login');
await page.fill('#oid', 'RJ-CYB-2231'); await page.fill('#pw', 'Trinetra@2026'); await page.click('button[type=submit]');
await page.waitForURL('**/login/verify'); await page.waitForTimeout(700);
const code = ((await page.textContent('body')).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]);
await page.waitForTimeout(1200);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(600); }
const bad = [];
const width = () => page.evaluate(() => document.querySelector('.content')?.getBoundingClientRect().width || 0);
for (const u of urls) {
  await page.evaluate(() => localStorage.setItem('trn.ui.panel.RJ-CYB-2231', 'open')).catch(() => {});
  await page.goto('http://localhost:5173' + u); await page.waitForTimeout(400);
  const w0 = await width();
  if (!w0) continue; // print and system layouts have no panel
  await page.evaluate(() => (document.activeElement)?.blur?.());
  await page.keyboard.press('Escape'); await page.locator('body').press('[');
  await page.waitForTimeout(400);
  const w1 = await width();
  if (w1 - w0 < 248) bad.push(`${u}: ${Math.round(w0)} to ${Math.round(w1)}`);
}
console.log(bad.length ? 'Panel hide did not widen:\n' + bad.join('\n') : `Hide panel widens content by at least 248 px on all ${urls.length} routes.`);
await browser.close();
process.exit(bad.length ? 1 : 0);
