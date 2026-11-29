// axe-core on every route as an IO. Fails on serious or critical violations.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'fs';
const urls = readFileSync(new URL('./allroutes.txt', import.meta.url), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.goto('http://localhost:5173/login');
await page.fill('#oid', process.argv[2] || 'RJ-CYB-2231'); await page.fill('#pw', 'Anik@2026'); await page.click('button[type=submit]');
await page.waitForURL('**/login/verify'); await page.waitForFunction(() => /current code \d{3} \d{3}/.test(document.body.innerText), null, { timeout: 10000 });
const code = ((await page.textContent('body')).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]);
// wait until sign-in has finished; a check that never got past it proves nothing
await page.waitForURL((u) => !u.pathname.startsWith('/login/verify'), { timeout: 60000 }).catch(() => { console.error('FAIL: sign-in did not finish'); process.exit(1); });
await page.waitForTimeout(1200);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(600); }
const byRule = new Map();
let bad = 0;
for (const u of ['/login', ...urls]) {
  await page.goto('http://localhost:5173' + u); await page.waitForTimeout(400);
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(300);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) {
    bad++;
    const e = byRule.get(v.id) || { impact: v.impact, help: v.help, pages: new Set(), sample: v.nodes[0]?.target.join(' ') };
    e.pages.add(u); byRule.set(v.id, e);
    if (process.env.AXE_DETAIL) for (const n of v.nodes.slice(0, 4)) console.log(`  ${v.id} ${u} ${n.target.join(' ')} ${(n.any[0]?.message || '').slice(0, 140)}`);
  }
}
for (const [id, e] of byRule) console.log(`${e.impact} ${id}: ${e.help} (${e.pages.size} pages) e.g. ${[...e.pages][0]} ${e.sample}`);
console.log(bad ? `${bad} serious or critical violations.` : 'axe: no serious or critical violations.');
await browser.close();
process.exit(bad ? 1 : 0);
