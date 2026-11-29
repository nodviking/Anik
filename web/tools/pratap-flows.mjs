// AI Inspector Pratap end-to-end on the demo case, synthetic data only. Needs the unit server and the web dev server in
// training mode (make dev-training). Usage: node tools/pratap-flows.mjs <outDir> [width height]
// Writes <outDir>/pratap-flows.json with Pass or Fail per step and a screenshot per step.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const out = resolve(process.argv[2] || './.e2e-out/pratap');
const W = +(process.argv[3] || 1440), H = +(process.argv[4] || 900);
mkdirSync(out, { recursive: true });
const base = 'http://localhost:5173';
const CASE = 'CR-2026-0301';
const results = [];
const rec = (step, pass, evidence) => { results.push({ step, pass, evidence }); console.log(`${pass ? 'PASS' : 'FAIL'} ${step}: ${evidence}`); };
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
const shot = (n) => page.screenshot({ path: `${out}/${W}-${n}.png` });
const wait = (ms) => page.waitForTimeout(ms);
const step = async (name, fn) => { try { await fn(); } catch (e) { rec(name, false, `error: ${String(e.message || e).slice(0, 200)}`); await shot(`fail-${name.replace(/\W+/g, '-')}`).catch(() => {}); } };
const lastAnswer = () => page.locator('.pr-turn').last().locator('.pr-answer');
const ask = async (q) => {
  const n = await page.locator('.pr-turn').count();
  await page.fill('#pr-q', q); await page.keyboard.press('Enter');
  await page.waitForFunction((k) => document.querySelectorAll('.pr-turn').length > k && document.querySelectorAll('.pr-turn')[k].querySelector('.pr-answer, .banner'), n, { timeout: 30000 });
  return (await lastAnswer().textContent()) || '';
};

await page.goto(`${base}/login`);
await page.fill('#oid', 'RJ-CYB-2231'); await page.fill('#pw', 'Anik@2026'); await page.click('button[type=submit]');
await page.waitForURL('**/login/verify'); await wait(700);
const code = ((await page.textContent('body')).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]);
await page.waitForURL((u) => !u.pathname.startsWith('/login/verify'), { timeout: 60000 });
await wait(1200);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await wait(800); }

await step('button on every page', async () => {
  const pages = ['/home', '/cases', `/cases/${CASE}`, `/cases/${CASE}/evidence`, `/cases/${CASE}/records`, `/cases/${CASE}/analysis`, `/cases/${CASE}/analysis/location`, `/cases/${CASE}/findings`];
  const miss = [];
  for (const p of pages) { await page.goto(base + p); await wait(1200); if (!(await page.locator('.pr-fab').count())) miss.push(p); }
  rec('button on every page', miss.length === 0, miss.length ? `missing on ${miss.join(', ')}` : `${pages.length} pages`);
});

await step('records: open with P, page in header, ask with page filter', async () => {
  await page.goto(`${base}/cases/${CASE}/records?number=7001100001&night=1`); await wait(2500);
  await page.keyboard.press('p'); await wait(500);
  const head = await page.textContent('.pr-head');
  const a = await ask('How many records are on this page?');
  rec('records: open with P, page in header, ask with page filter', /Records/.test(head) && /CR-2026-0301/.test(head) && /records match/.test(a), `${head.slice(0, 90)} | ${a.slice(0, 100)}`);
  await shot('01-records-ask');
});

await step('circle five rows and ask', async () => {
  await page.click('button[aria-label="Circle"]'); await wait(300);
  const rows = page.locator('main [data-anik-ref^="row:"]');
  const a = await rows.nth(0).boundingBox(), b = await rows.nth(4).boundingBox();
  const x0 = a.x + 40, x1 = a.x + 400, y0 = a.y + 2, y1 = b.y + b.height - 2;
  await page.mouse.move(x0, y0); await page.mouse.down();
  for (const [x, y] of [[x1, y0], [x1, y1], [x0, y1], [x0, y0 + 1]]) await page.mouse.move(x, y, { steps: 6 });
  await page.mouse.up(); await wait(400);
  const chips = await page.locator('.pr-chip.item').count();
  const chipText = (await page.locator('.pr-chip.item').first().textContent()) || '';
  await shot('02-circled');
  await page.click('.pr-mark-hint button'); await wait(200);
  const ans = await ask('What is this?');
  rec('circle five rows and ask', chips === 1 && /Mark 1: 5 records/.test(chipText) && /5 records/.test(ans), `${chipText}; ${ans.slice(0, 120)}`);
  await shot('03-circled-answer');
});

await step('hard filter and two follow-ups', async () => {
  await page.click('button[aria-label="New chat"]'); await wait(200);
  const a1 = await ask('How many calls did S2 make between 8 PM and 12 midnight?');
  const a2 = await ask('and at night?');
  const a3 = await ask('what about S1?');
  const carried = await page.locator('.pr-chip.carried').count();
  rec('hard filter and two follow-ups', /records match/.test(a1) && /Night/.test(a2) && /Suspect 1/.test(a3), `${a1.slice(0, 60)} | ${a2.slice(0, 60)} | ${a3.slice(0, 60)} | carried ${carried}`);
  await shot('04-followups');
});

await step('who stands out', async () => {
  const a = await ask('Who is most suspicious?');
  rec('who stands out', /stands out most/.test(a) && /It does not show who did it\. The IO decides\./.test(a) && !/guilty|culprit/i.test(a), a.slice(0, 140));
  await shot('05-standout');
});

await step('IMEI and CGI hover cards', async () => {
  await page.click('button[aria-label="Close"]'); await wait(200);
  await page.goto(`${base}/cases/${CASE}/records`); await wait(2500);
  const th = page.locator('main thead .pr-term', { hasText: 'IMEI' }).first();
  await th.hover(); await wait(600);
  const card = await page.locator('.pr-termcard').first().textContent();
  await shot('06-imei-card');
  await page.goto(`${base}/cases/${CASE}/records?operator=Airtel&layout=${encodeURIComponent("Airtel|AIRTEL26")}`); await wait(2500);
  const cgi = page.locator('main thead .pr-term', { hasText: /^First CGI$/ }).first();
  await cgi.focus(); await wait(600);
  const card2 = await page.locator('.pr-termcard').first().textContent();
  await shot('07-cgi-card');
  rec('IMEI and CGI hover cards', /International Mobile Equipment Identity/.test(card) && /handset/.test(card) && /Cell Global Identity|tower/i.test(card2) && /First CGI/.test(card2), `${card.slice(0, 70)} | ${card2.slice(0, 90)}`);
});

await step('what is this page on the map', async () => {
  await page.goto(`${base}/cases/${CASE}/analysis/location`); await wait(3000);
  await page.click('.pr-fab'); await wait(400);
  await page.click('button:has-text("Explain this page")');
  await page.waitForSelector('.pr-explain', { timeout: 20000 });
  const a = await lastAnswer().textContent();
  rec('what is this page on the map', /towers that served/i.test(a) && /Page guide/.test(a), a.slice(0, 120));
  await shot('08-map-explain');
});

await step('full page and Hindi', async () => {
  await page.click('button[aria-label="Open as a full page"]'); await wait(1500);
  const full = page.url().endsWith('/pratap') && (await page.locator('.pr-chat.full').count()) === 1;
  await page.selectOption('select[aria-label*="anguage"], .lang select', 'hi').catch(() => {});
  await wait(500);
  const a = await ask('S2 ने 12-08-2026 को कितने SMS भेजे?');
  rec('full page and Hindi', full && /रिकॉर्ड/.test(a), `full ${full}; ${a.slice(0, 100)}`);
  await shot('09-full-hindi');
});

await step('axe with Pratap open', async () => {
  await page.goto(`${base}/cases/${CASE}/records`); await wait(2500);
  if (!(await page.locator('.pr-panel').count())) await page.click('.pr-fab');
  await wait(300);
  await ask('Who is most suspicious?');
  const r = await new AxeBuilder({ page }).include('.pr-panel').withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  const bad = r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical');
  rec('axe with Pratap open', bad.length === 0, bad.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`).join(' | ') || 'clean');
});

rec('no console errors', errors.length === 0, errors.slice(0, 5).join(' | ') || 'none');
writeFileSync(`${out}/pratap-flows.json`, JSON.stringify({ width: W, height: H, results }, null, 1));
console.log(`${results.filter((r) => r.pass).length} of ${results.length} passed`);
await browser.close();
