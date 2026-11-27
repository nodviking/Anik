// Asks questions through the Ask page and prints the answer and its Method line, to confirm the local model chose the tool. Usage: node tools/ask-model.mjs <officer> <outDir>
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
void out; void urls;
await page.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')); }, '/cases/CR-2026-0214/assistant');
await page.waitForTimeout(2000);
let ok = true;
for (const q of process.env.QS ? process.env.QS.split('|') : ['Kya kisi ne phone badla?', 'Which numbers outside the list matter to the case?']) {
  const t0 = Date.now();
  const before = (await page.$$('.answer')).length;
  await page.fill('#askq', q);
  await page.keyboard.press('Enter');
  await page.waitForFunction((n) => document.querySelectorAll('.answer').length > n, before, { timeout: 120000 });
  const last = (await page.$$('.answer')).pop();
  const lead = await last.$eval('.alead', (e) => e.textContent);
  await last.$$eval('details.more summary', (els) => els.forEach((e) => e.click()));
  const method = await last.$eval('.methodline', (e) => e.textContent).catch(() => 'no method line');
  if (!/Ollama|qwen/i.test(method)) ok = false;
  console.log(`${Date.now() - t0} ms | ${q}\n  ${lead}\n  ${method}`);
}
if (process.env.ASK_SHOT) { await page.evaluate(() => document.querySelectorAll('.answer')[document.querySelectorAll('.answer').length - 1].scrollIntoView()); await page.screenshot({ path: process.env.ASK_SHOT }); console.log('alead html', await page.$$eval('.answer .alead', (els) => els.map((e) => e.outerHTML.slice(0, 160)).join(' || '))); }
console.log(ok ? 'answers chosen by the local model' : 'FAIL: an answer did not come from the local model');
console.log(errors.length ? 'ERRORS ' + errors.join('\n') : 'no console errors');
await browser.close();
process.exit(ok ? 0 : 1);
