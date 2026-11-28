// End-to-end flows on the training server, using in-app navigation (a full reload resets the training data).
// Usage: node tools/flows.mjs <outDir>
import { chromium } from 'playwright';
import { copyFileSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';


const out = process.argv[2];
const base = 'http://localhost:5173';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
// a repeat run re-watches the same number: the unit server answers 422 already on the watchlist, which is expected
page.on('response', (r) => { if (r.status() === 422 && r.url().endsWith('/api/watchlist')) errors.push('__expected_422__'); });
const go = async (path) => { await page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path); await page.waitForTimeout(900); };
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const body = () => page.textContent('body');
const login = async (id) => {
  await go('/logout?reason=you');
  await go('/login');
  await page.fill('#oid', id); await page.fill('#pw', 'Anik@2026'); await page.click('button[type=submit]');
  await page.waitForURL('**/login/verify'); await page.waitForTimeout(700);
  const code = ((await body()).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
  if (code) for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]);
  else await page.click('text=Use security key');
  // wait until sign-in has finished; a check that never got past it proves nothing
  await page.waitForURL((u) => !u.pathname.startsWith('/login/verify'), { timeout: 60000 }).catch(() => { console.error('FAIL: sign-in did not finish'); process.exit(1); });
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

// v4 automation: intake, refresh to Inbox, watchlist hit, drafted requisition, pause (needs the unit server)
const unitUp = await fetch('http://127.0.0.1:8000/api/health').then((r) => r.ok).catch(() => false);
if (!unitUp) step('automation flows skipped: the unit server is not running');
else {
  await go(K + '/subjects/S1'); await page.waitForTimeout(1200);
  await page.click('button:has-text("Watch")'); await page.fill('#wr', 'E2E: subject S1, watch for new data'); await page.click('button:has-text("Add to watchlist")'); await page.waitForTimeout(800);
  step('watchlist: ' + (((await body()).match(/On the watchlist as W-\d+|already on the watchlist/) || ['MISSING'])[0]));
  await page.keyboard.press('Escape');
  // a fresh export of a known operator layout, new hash every run (one marker line the parser skips)
  const src = resolve('..', 'data/ps03/02_cdr/airtel/9001472836_2.csv');
  const dir = resolve('..', 'backend/data/intake/CR-2026-0214'); mkdirSync(dir, { recursive: true });
  const name = `e2e_9001472836_${Date.now()}.csv`;
  writeFileSync(resolve(dir, name), readFileSync(src, 'utf8') + `\nE2E marker ${Date.now()}\n`);
  const old = new Date(Date.now() - 5000); utimesSync(resolve(dir, name), old, old);
  let imported = false;
  for (let i = 0; i < 30 && !imported; i++) {
    await go(K + '/evidence?tab=intake'); await page.waitForTimeout(1500);
    imported = (await body()).includes(name) && (await page.locator(`tr:has-text("${name}") >> text=Imported automatically`).count()) > 0;
  }
  step('intake: ' + (imported ? `${name} imported automatically` : 'NOT IMPORTED'));
  await shot('08-intake');
  let changed = '', hit = '';
  for (let i = 0; i < 30 && !(changed && hit); i++) {
    await go('/inbox?filter=Automation'); await page.waitForTimeout(1500);
    const t = await body();
    changed = (t.match(/What changed in dataset version \d+[^.]*|Dataset version \d+ analysed[^.]*/) || [''])[0];
    hit = (t.match(/Watchlist hit: Number 9001472836[^.]*/) || [''])[0];
  }
  step('refresh to inbox: ' + (changed || 'MISSING'));
  step('watchlist hit: ' + (hit || 'MISSING'));
  await shot('09-inbox-automation');
  await go('/requisitions'); await page.waitForTimeout(1500);
  step('drafted requisitions: ' + (((await body()).match(/(\d+) waiting for you/) || ['', 'MISSING'])[1]));
  await go(K + '/settings#automation'); await page.waitForTimeout(800);
  await page.click('a:has-text("Automation")').catch(() => {}); await page.waitForTimeout(1200);
  await page.click('button:has-text("Pause all automation for this case")'); await page.waitForTimeout(1500);
  step('pause: ' + (((await body()).match(/Paused\s*by RJ-CYB-2231/) || ['MISSING'])[0]));
  await shot('10-automation-paused');
  await page.click('button:has-text("Resume automation")'); await page.waitForTimeout(1200);
  step('resume: ' + ((await body()).includes('Pause all automation for this case') ? 'automation on again' : 'MISSING'));
}

// Four eyes on the seeded finding, and the audit chain
await go(K + '/findings/F-02?mode=verify'); await page.waitForTimeout(1200);
for (const c of await page.$$('section.panel input[type=checkbox]')) await c.check();
await page.click('text=Verify finding').catch(() => {}); await page.waitForTimeout(1200);
step('F-02: ' + ((await body()).match(/verified by|Unverified/i) || [''])[0]);
await login('RJ-AUD-0207'); await go('/admin/audit/verify'); await page.waitForTimeout(1000); await page.click('text=Verify now'); await page.waitForTimeout(2000);
step('chain: ' + ((await body()).match(/verified: the chain is intact|chain breaks at entry \d+/) || ['?'])[0]);
const realErrors = errors.filter((e, i) => e !== '__expected_422__' && !(e.includes('status of 422') && errors.includes('__expected_422__')));
console.log(realErrors.length ? 'ERRORS\n' + [...new Set(realErrors)].slice(0, 10).join('\n') : 'no console errors');
await browser.close();
