// End-to-end flows on the training server, using in-app navigation (a full reload resets the training data).
// Usage: node tools/flows.mjs <outDir>
import { chromium } from 'playwright';
import { readFileSync } from 'fs';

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

// 1. Analyst uploads: duplicate detection, then a new file through the importer
await login('RJ-CYB-3058'); step('signed in as analyst');
await go('/cases/CR-2026-0142/evidence/upload'); await page.waitForTimeout(1800);
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('li:has-text("suspectA_operatorX.csv") button')]);
await page.setInputFiles('input[type=file]', { name: 'suspectA_operatorX.csv', mimeType: 'text/csv', buffer: readFileSync(await dl.path()) });
await page.waitForTimeout(1500);
await page.click('text=Upload and process'); await page.waitForTimeout(1200);
step('duplicate message: ' + ((await body()).includes('identical to suspectA_operatorX.csv') ? 'shown' : 'MISSING'));
await shot('01-duplicate');
const rows = Array.from({ length: 40 }, (_, i) => `919829110210,91700000${1000 + i},${String(1 + (i % 28)).padStart(2, '0')}-10-2026 1${i % 10}:0${i % 6}:00,${30 + i},MOC,JP-CSC-0412,356938035643417,404700000010210`);
const csv = ['CALLING_NO,CALLED_NO,CALL_DATE_TIME,DURATION,CALL_TYPE,FIRST_CELL_ID,IMEI,IMSI', ...rows].join('\r\n') + '\r\n';
await page.setInputFiles('input[type=file]', { name: 'suspectA_operatorX_supplementary.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
await page.waitForTimeout(1500); await page.click('text=Upload and process'); await page.waitForTimeout(3500);
step('new file stored: ' + ((await body()).includes('F-0013') ? 'F-0013' : 'not found'));
await go('/cases/CR-2026-0142/evidence'); await page.waitForTimeout(1500); await shot('02-evidence-after-upload');

// 2. Assistant: Hindi question and a guilt question
await go('/cases/CR-2026-0142/assistant'); await page.waitForTimeout(1200);
await page.fill('#askq', '14 अक्टूबर की रात ए कहाँ था?'); await page.keyboard.press('Enter'); await page.waitForTimeout(2500);
step('hindi answer tool: ' + ((await body()).match(/Method: (\w+)/) || [])[1]);
await page.fill('#askq', 'Who is the mastermind?'); await page.keyboard.press('Enter'); await page.waitForTimeout(2500);
step('guilt refusal: ' + ((await body()).includes('does not decide guilt') ? 'refused with factors' : 'MISSING'));
await shot('03-assistant');

// 3. Four eyes: author blocked, another officer verifies F-07
await login('RJ-CYB-2417'); await go('/cases/CR-2026-0142/findings/F-07'); await page.waitForTimeout(1200);
step('author view: ' + ((await body()).includes('You cannot verify a finding you wrote') ? 'blocked' : 'NOT BLOCKED'));
await login('RJ-CYB-2231'); await go('/cases/CR-2026-0142/findings/F-07?mode=verify'); await page.waitForTimeout(1200);
for (const c of await page.$$('section.panel input[type=checkbox]')) await c.check();
await page.click('text=Verify finding'); await page.waitForTimeout(1200);
step('F-07 status: ' + ((await page.textContent('.pagehead')).match(/UNVERIFIED|VERIFIED/) || [''])[0]);
await shot('04-verified');

// 4. Supervisor approves RP-02, IO issues it with a hash
await login('RJ-CYB-1102'); await go('/cases/CR-2026-0142/reports/RP-02/review'); await page.waitForTimeout(1500);
await page.click('text=Approve report'); await page.fill('#confirm-reason', 'Checked against cited rows.'); await page.click('.dialog .btn.primary'); await page.waitForTimeout(1200);
await login('RJ-CYB-2231'); await go('/cases/CR-2026-0142/reports/RP-02/export'); await page.waitForTimeout(1500);
await page.click('.settings >> text=Issue report'); await page.click('.dialog .btn.primary'); await page.waitForTimeout(1500);
step('issued: ' + ((await page.textContent('.settings')).match(/SHA-256 [0-9a-f]{16}/) || ['NOT ISSUED'])[0]);
await shot('05-issued');

// 5. Draft a board and apply a typed instruction
await go('/cases/CR-2026-0142/boards'); await page.waitForTimeout(1000); await page.click('text=Draft a board from data'); await page.waitForTimeout(2500);
await page.fill('#instr', 'connect A and C as handler; mark +91 98293 01930 as checked'); await page.click('text=Preview edits'); await page.waitForTimeout(500);
step('instruction preview: ' + (await page.textContent('section.panel ol')).slice(0, 140));
await page.click('text=Apply edits'); await page.waitForTimeout(1500); await shot('06-board');

// 6. Audit chain verification as auditor
await login('RJ-AUD-0207'); await go('/admin/audit/verify'); await page.waitForTimeout(1000); await page.click('text=Verify now'); await page.waitForTimeout(2000);
step('chain: ' + ((await body()).match(/verified: the chain is intact|chain breaks at entry \d+/) || ['?'])[0]);
await shot('07-audit');
console.log(errors.length ? 'ERRORS\n' + [...new Set(errors)].slice(0, 10).join('\n') : 'no console errors');
await browser.close();
