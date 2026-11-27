// End-to-end flows on the training server, using in-app navigation (a full reload resets the training data).
// Usage: node tools/flows.mjs <outDir>
import { chromium } from 'playwright';


const out = process.argv[2];
const base = 'http://localhost:5173';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const go = async (path) => { await page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(900); };
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const body = () => page.textContent('body');
const login = async (id) => {
  await go('/logout?reason=you');
  await go('/login');
  await page.fill('#oid', id); await page.fill('#pw', 'Trinetra@2026'); await page.click('button[type=submit]');
  await page.waitForURL('**/login/verify'); await page.waitForTimeout(700);
  const code = ((await body()).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
  if (code) for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]);
  else await page.click('text=Use security key');
  await page.waitForTimeout(1400);
  if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(700); }
};
const step = (s) => console.log('STEP', s);
await page.goto(base + '/login');
await page.waitForTimeout(2500);
const K = '/cases/CR-2026-0214';
const ask = async (q) => { const n = (await page.$$('.answer')).length; await page.fill('#askq', q); await page.keyboard.press('Enter'); await page.waitForFunction((k) => document.querySelectorAll('.answer').length > k, n, { timeout: 120000 }); const all = await page.$$('.answer .alead'); return ((await all[all.length - 1].textContent()) || '').trim(); };

// PS03 demo journey: the dataset is imported by the seed through the real pipeline
await login('RJ-CYB-2231'); step('signed in as IO');
await go(K + '/evidence'); await page.waitForTimeout(1500);
step('files received: ' + ((await body()).match(/Files\s*(\d+)/) || [])[1]);
await shot('01-evidence');
await go(K + '/quality'); await page.waitForTimeout(1200);
step('data quality top item: ' + ((await page.textContent('.l1')) || '').trim());
await shot('02-data-quality');

// The IO's five questions
await go(K + '/assistant'); await page.waitForTimeout(1200);
const qs = ['Who are the main contacts of each suspect, and is there a common number?', 'Where was each subject on 24-09-2026 between 13:00 and 17:00? Who was at the hand over spot?', 'Did anyone change handset or SIM?', 'Which numbers outside the list matter to the case?', 'Which records are unreliable, duplicated or incomplete?'];
for (const [i, q] of qs.entries()) { const lead = await ask(q); step(`Q${i + 1}: ${lead.slice(0, 150)}`); }
await shot('03-ask');

// Tower dumps, co-travel replay, board, Section 63 pack
await go(K + '/analysis/dumps'); await page.waitForTimeout(1500);
step('tower dumps: ' + ((await page.textContent('.l1')) || '').trim());
await shot('04-tower-dumps');
await go(K + '/analysis/cotravel'); await page.waitForTimeout(2500);
step('co-travel: ' + ((await page.textContent('.answerline')) || 'MISSING').trim());
await shot('05-cotravel-replay');
await go(K + '/boards/BD-01'); await page.waitForTimeout(2500);
step('board cards: ' + ((await body()).match(/(\d+) cards/) || [])[1]);
await shot('06-board');
await go(K + '/section63'); await page.waitForTimeout(1800);
step('section 63 status: ' + ((await body()).match(/Ready to download|Blocked: \d+ files? changed since receipt/) || ['MISSING'])[0]);
const [cert] = await Promise.all([page.waitForEvent('download'), page.click('text=Certificate, DOCX')]);
step('section 63 download: ' + cert.suggestedFilename());
await shot('07-section63');

// Four eyes on the seeded finding, and the audit chain
await go(K + '/findings/F-02?mode=verify'); await page.waitForTimeout(1200);
for (const c of await page.$$('section.panel input[type=checkbox]')) await c.check();
await page.click('text=Verify finding').catch(() => {}); await page.waitForTimeout(1200);
step('F-02: ' + ((await body()).match(/verified by|Unverified/i) || [''])[0]);
await login('RJ-AUD-0207'); await go('/admin/audit/verify'); await page.waitForTimeout(1000); await page.click('text=Verify now'); await page.waitForTimeout(2000);
step('chain: ' + ((await body()).match(/verified: the chain is intact|chain breaks at entry \d+/) || ['?'])[0]);
console.log(errors.length ? 'ERRORS\n' + [...new Set(errors)].slice(0, 10).join('\n') : 'no console errors');
await browser.close();
