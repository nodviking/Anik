// Screenshots of every route and the main features, saved to ../ss.
// Usage (dev server running): node tools/capture-all.mjs
import { chromium } from 'playwright';
import { mkdirSync, readdirSync, unlinkSync } from 'fs';

const OUT = new URL('../../ss/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (f.endsWith('.png')) unlinkSync(OUT + f);
const BASE = 'http://localhost:5173';
const K = '/cases/CR-2026-0214';
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
page.setDefaultTimeout(8000);
const errors = [];
page.on('pageerror', (e) => errors.push(`${page.url()} ${e.message}`));
let n = 0;
const failed = [];

const wait = (ms) => page.waitForTimeout(ms);
const go = async (path, ms = 1300) => { await page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path); await wait(ms); };
const shot = async (name, full = true) => { n++; const file = `${String(n).padStart(3, '0')}-${name}.png`; await page.screenshot({ path: OUT + file, fullPage: full }); console.log('saved', file); };
const esc = async () => { await page.keyboard.press('Escape'); await wait(300); };
const login = async (id) => {
  await go('/logout?reason=you', 500); await go('/login', 600);
  await page.fill('#oid', id); await page.fill('#pw', 'Anik@2026'); await page.click('button[type=submit]');
  await page.waitForURL('**/login/verify'); await wait(700);
  const code = ((await page.textContent('body')).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
  if (code) for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]); else await page.click('text=Use security key');
  // wait until sign-in has finished; a check that never got past it proves nothing
  await page.waitForURL((u) => !u.pathname.startsWith('/login/verify'), { timeout: 60000 }).catch(() => { console.error('FAIL: sign-in did not finish'); process.exit(1); });
  await wait(1500);
  if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await wait(800); }
};
let who = 'RJ-CYB-2231';
const recover = async () => {
  const len = (await page.textContent('body').catch(() => '')).length;
  if (len > 60) return;
  console.log('RECOVER: blank page, reloading and signing in again');
  await page.goto(BASE + '/login'); await wait(1200); await login(who);
};
const step = async (name, fn) => { try { await fn(); } catch (e) { failed.push(`${name}: ${e.message.split('\n')[0]}`); console.log('FAILED', name, e.message.split('\n')[0]); await page.keyboard.press('Escape').catch(() => {}); } await recover(); };
const as = async (id) => { who = id; await step(`login ${id}`, () => login(id)); };
const page1 = async (name, path, ms) => step(name, async () => { await go(path, ms); await shot(name); });

await page.goto(BASE + '/login'); await wait(1500);

// ---------- A: access and session ----------
await step('A1-sign-in', async () => { await shot('A1-sign-in', false); });
await step('A1-wrong-password', async () => { await page.fill('#oid', 'RJ-CYB-2231'); await page.fill('#pw', 'wrong-password'); await page.click('button[type=submit]'); await wait(800); await shot('A1-feature-wrong-password', false); });
await step('A1-training-accounts', async () => { await page.click('summary'); await wait(300); await shot('A1-feature-training-accounts', false); });
await step('A2-second-factor', async () => { await page.fill('#oid', 'RJ-CYB-2231'); await page.fill('#pw', 'Anik@2026'); await page.click('button[type=submit]'); await page.waitForURL('**/login/verify'); await wait(900); await shot('A2-second-factor', false); });
await step('A3-choose-unit', async () => {
  const code = ((await page.textContent('body')).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
  for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]);
  await page.waitForURL('**/login/unit'); await wait(900); await shot('A3-choose-unit', false);
  await page.click('text=Continue'); await wait(1200);
});
await step('A4-screen-locked', async () => { await page.keyboard.press('Control+l'); await wait(1000); await shot('A4-screen-locked', false); await page.fill('#lpw', 'Anik@2026'); await page.click('button[type=submit]'); await wait(1000); });
await page1('A5-access-help', '/access-help');

// ---------- B: home and personal (IO) ----------
await page1('B1-dashboard', '/dashboard');
await step('B1-user-menu', async () => { await page.click('text=Device verified'); await wait(400); await shot('B1-feature-user-menu', false); await esc(); await page.mouse.click(700, 500); });
await page1('B2-inbox', '/inbox');
await step('B2-reading-pane', async () => { await page.click('.inboxrow >> nth=0'); await wait(600); await shot('B2-feature-reading-pane', false); });
await page1('B3-my-tasks', '/tasks');
await step('B3-new-task', async () => { await page.click('text=New task'); await wait(500); await shot('B3-feature-new-task-dialog', false); await esc(); });
await page1('B4-global-search-number', '/search?q=9829301930');
await page1('B4-global-search-imei', '/search?q=864712090388903');
await page1('B4-global-search-ip', '/search?q=49.36.112.12');
await page1('B5-my-profile', '/account/profile');
await page1('B6-sign-in-security', '/account/security');
await page1('B7-preferences', '/account/preferences');
await page1('B8-help-centre', '/help');
await page1('B9-help-article', '/help/map-operator-columns');
await page1('B10-keyboard-shortcuts', '/help/shortcuts');

// ---------- C: cases ----------
await page1('C1-case-list', '/cases');
await page1('C1-case-list-closed', '/cases?status=closed');
await page1('C2-new-case-step1', '/cases/new?step=1');
await step('C2-new-case-steps', async () => {
  await page.fill('#title', 'Fake job offer fraud, Mansarovar'); await page.fill('#fir', '0171/2026');
  await page.click('button:has-text("Save and continue")'); await wait(1000); await shot('C2-new-case-step2-legal');
  await page.click('button:has-text("Save and continue")'); await wait(700); await shot('C2-feature-validation-errors');
  await page.fill('#ref', 'REQ/CYB/2026/131'); await page.fill('#rd', '2026-11-25'); await page.fill('#ab', 'DCP Cyber, Jaipur'); await page.fill('#nums', '+91 99280 11223'); await page.fill('#pf', '2026-10-01'); await page.fill('#pt', '2026-11-20');
  await page.click('label.check:has-text("I confirm")'); await page.click('button:has-text("Save and continue")'); await wait(1000); await shot('C2-new-case-step3-team');
  await page.click('button:has-text("Save and continue")'); await wait(1000); await shot('C2-new-case-step4-playbook');
});
await page1('C3-case-overview', K, 1600);
await step('C3-citation-panel', async () => { await page.click('.cite >> nth=1'); await wait(700); await shot('C3-feature-citation-evidence-panel', false); await esc(); });
await page1('C4-edit-case', `${K}/edit`);
await page1('C5-legal-authority', `${K}/legal`);
await step('C5-document', async () => { await page.click('text=Open document >> nth=0'); await wait(500); await shot('C5-feature-authority-document', false); await esc(); });
await page1('C6-case-members', `${K}/members`);
await step('C6-add-member', async () => { await page.click('text=Add member'); await wait(500); await shot('C6-feature-add-member-dialog', false); await esc(); });
await page1('C7-linked-cases', `${K}/linked`);
await page1('C8-case-notes', `${K}/notes`);
await step('C8-new-note', async () => { await page.click('text=New note'); await wait(400); await page.fill('textarea[aria-label=Note]', '**Call with Operator X:** reply for RQ-0601 expected by Friday. See @opX_A #265'); await wait(3800); await shot('C8-feature-note-autosave-and-citation'); });
await page1('C9-case-tasks', `${K}/tasks`);
await page1('C10-case-activity', `${K}/activity`);
await page1('C11-case-settings', `${K}/settings`);
await step('C11-close-dialog', async () => { await page.click('text=Request closure from supervisor'); await wait(500); await shot('C11-feature-close-case-checklist', false); await esc(); });

// ---------- D: evidence ----------
await page1('D1-evidence-files', `${K}/evidence`);
await step('D1-coverage', async () => { await page.click('.tabs >> text=Coverage'); await wait(700); await shot('D1-feature-coverage-chart'); await page.click('.tabs >> text=Data (sample files)'); await wait(1200); await shot('D1-feature-sample-files'); });
await page1('D2-add-evidence', `${K}/evidence/upload`, 2000);
await step('D2-upload', async () => {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('li:has-text("suspectB_operatorY.xlsx") button')]);
  const fs = await import('fs');
  await page.setInputFiles('input[type=file]', { name: 'suspectB_operatorY.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: fs.readFileSync(await dl.path()) });
  await wait(1800); await shot('D2-feature-browser-hash-and-detection');
  await page.click('text=Upload and process'); await wait(1500); await shot('D2-feature-duplicate-detected');
});
await page1('D3-file-detail', `${K}/evidence/F-0003`);
await step('D3-custody', async () => { await page.click('.tabs >> text=Chain of custody'); await wait(500); await shot('D3-feature-chain-of-custody'); });
await page1('D4-column-mapping-saved-format', `${K}/evidence/F-0003/mapping`);
await page1('D4-column-mapping-unknown-format-ambiguous-dates', '/cases/CR-2026-0098/evidence/F-0008/mapping');
await page1('D5-data-quality', `${K}/evidence/F-0003/quality`);
await step('D5-decision', async () => { await page.click('text=Record correction'); await wait(500); await shot('D5-feature-quality-decision-dialog', false); await esc(); });
await page1('D6-rows-as-received', `${K}/evidence/F-0003/preview?row=35`, 1800);
await page1('D7-certificate-draft', `${K}/evidence/F-0003/certificate`);

// ---------- E: records ----------
await page1('E1-records-explorer', `${K}/records?view=contacts&sort=count`);
await step('E1-contact-panel', async () => { await page.click('table.t tbody tr >> nth=0'); await wait(700); await shot('E1-feature-contact-side-panel', false); await esc(); });
await step('E1-filters', async () => { await page.click('text=+ Add filter'); await wait(500); await shot('E1-feature-filter-panel', false); await esc(); });
await page1('E1-records-night-filter-chips', `${K}/records?view=records&s=A,B&tod=night`);
await page1('E1-records-by-tower', `${K}/records?view=towers`);
await page1('E2-record-detail', `${K}/records/R-21203`);
await page1('E3-saved-view', `${K}/records/views/V-12`);
await page1('E4-subjects', `${K}/subjects`);
await page1('E5-subject-profile', `${K}/subjects/A`);
await page1('E6-number-in-case', `${K}/numbers/919829301930`);
await page1('E7-device-in-case', `${K}/devices/864712090388903`);

// ---------- F: analysis ----------
await page1('F1-analysis-home', `${K}/analysis`);
await step('F1-pin', async () => { await page.click('text=Pin to board >> nth=0'); await wait(500); await shot('F1-feature-pin-to-board-dialog', false); await esc(); });
await page1('F2-contact-frequency', `${K}/analysis/contacts?subject=A`);
await page1('F2-contact-frequency-talk-time', `${K}/analysis/contacts?subject=B&measure=duration`);
await page1('F3-common-numbers', `${K}/analysis/common?subjects=S1,S2,S3`);
await page1('F3-common-numbers-night', `${K}/analysis/common?subjects=S1,S2,S3&tod=night&hide=1`);
await page1('F4-activity-timeline-night-14-10', `${K}/analysis/timeline`);
await page1('F4-activity-timeline-october', `${K}/analysis/timeline?from=${Date.UTC(2026, 9, 1)}&to=${Date.UTC(2026, 9, 31, 23, 59)}`);
await page1('F5-location-movement', `${K}/analysis/location?subject=A`, 3000);
await step('F5-compare-playback', async () => { await go(`${K}/analysis/location?subject=A&compare=B`, 3000); await page.click('text=Next stop'); await page.click('text=Next stop'); await page.click('text=Next stop'); await page.click('text=Next stop'); await wait(900); await shot('F5-feature-compare-with-B-and-playback'); });
await page1('F6-colocation', `${K}/analysis/colocation?gap=45`, 2500);
await step('F6-occasion', async () => { await page.click('table.t tbody tr:has-text("Raja Park")'); await wait(900); await shot('F6-feature-occasion-side-panel', false); await esc(); });
await page1('F7-handset-sim-changes', `${K}/analysis/devices`);
await page1('F8-ipdr', `${K}/analysis/ipdr`);
await step('F8-attribution', async () => { await page.click('text=Find session'); await wait(1200); await shot('F8-feature-ip-port-time-attribution'); });
await page1('F8-ipdr-shared-address', `${K}/analysis/ipdr?ip=49.36.112.12`);
await page1('F9-patterns', `${K}/analysis/patterns`);
await page1('F10-tower-in-case', `${K}/analysis/towers/JP-RJP-0117`, 2500);
await page1('F11-contact-network', `${K}/network?min=6`, 1800);
await step('F11-node', async () => { await page.click('svg[aria-label="Contact network"] [role=button] >> nth=3'); await wait(600); await shot('F11-feature-node-side-panel', false); await esc(); });

// ---------- G: assistant ----------
await page1('G1-assistant-new', `${K}/assistant`);
await page1('G2-assistant-conversation', `${K}/assistant/T-0001`);
await step('G2-questions', async () => {
  const ask = async (q) => { await page.fill('#askq', q); await page.keyboard.press('Enter'); await wait(2200); };
  await ask('14 अक्टूबर की रात ए कहाँ था?'); await shot('G2-feature-hindi-question', false);
  await ask('A ne sabse zyada kisko call kiya?'); await shot('G2-feature-hinglish-question', false);
  await ask('Who is the mastermind?'); await shot('G2-feature-refuses-guilt-shows-factors', false);
  await ask('What is the name of the owner of +91 98293 01930?'); await shot('G2-feature-data-does-not-support', false);
  await ask('Show calls of A on 15-08-2026'); await shot('G2-feature-outside-legal-scope', false);
  await ask('Where was he?'); await shot('G2-feature-clarifying-question', false);
  await ask('Which subscriber used 49.36.112.12 port 40112 at 2026-10-23T15:44:05Z?'); await shot('G2-feature-ipdr-question', false);
});
await page1('G3-answer-evidence', `${K}/assistant/T-0001/answers/1`);

// ---------- H: boards ----------
await page1('H1-boards', `${K}/boards`);
await page1('H2-board-editor', `${K}/boards/BD-01`, 2000);
await step('H2-features', async () => {
  await page.click('svg[aria-label="Board canvas"] [role=button] >> nth=3'); await wait(600); await shot('H2-feature-card-inspector', false); await esc();
  await page.fill('#instr', 'connect A and C as handler; mark +91 98293 01930 as checked; note: check ATM footage at Raja Park'); await page.click('text=Preview edits'); await wait(500);
  await page.locator('#instr').scrollIntoViewIfNeeded(); await shot('H2-feature-typed-instruction-preview', false);
  await page.click('text=Apply edits'); await wait(1500); await page.click('text=Fit (Ctrl+0)'); await wait(600); await shot('H2-feature-instruction-applied', false);
  await page.click('text=Add data card'); await wait(600); await shot('H2-feature-add-data-card', false); await esc();
});
await page1('H3-board-versions', `${K}/boards/BD-01/versions`);
await page1('H4-board-print-layout', `${K}/boards/BD-01/print?size=A3`, 1800);

// ---------- I: findings and reports ----------
await page1('I1-findings', `${K}/findings`);
await page1('I2-finding-detail-verification', `${K}/findings/F-02?mode=verify`);
await step('I2-verified', async () => { for (const c of await page.$$('section.panel input[type=checkbox]')) await c.check(); await wait(300); await shot('I2-feature-checklist-ticked'); await page.click('text=Verify finding'); await wait(1200); await shot('I2-feature-verified'); });
await page1('I2-finding-rejected', `${K}/findings/F-01`);
await page1('I3-reports', `${K}/reports`);
await page1('I4-new-report', `${K}/reports/new`);
await page1('I5-report-editor', `${K}/reports/RP-01`);
await page1('I7-report-preview', `${K}/reports/RP-01/export`, 1500);

// ---------- J, K, L, M, N: tools ----------
await page1('J1-records-check', '/records-check');
await page1('J2-records-check-result', '/records-check/RC-1182');
await page1('J3-records-check-history', '/records-check/history');
await page1('K1-requisitions', '/requisitions');
await page1('K2-new-requisition', `/requisitions/new?case=CR-2026-0214&imei=864712090388903`);
await page1('K3-requisition-detail', '/requisitions/RQ-0601');
await page1('L1-number-lookup', '/lookup/number/919829301930');
await page1('L2-imei-lookup', '/lookup/imei/864712090388903');
await page1('L3-ip-lookup', '/lookup/ip/49.36.112.12');
await page1('M1-playbooks', '/playbooks');
await page1('M2-playbook-detail', '/playbooks/online-financial-fraud');
await page1('N1-cell-towers', '/reference/towers', 2500);
await page1('N2-import-towers', '/reference/towers/import');
await page1('N3-operator-formats', '/reference/operator-formats');
await page1('N4-operator-format-detail', '/reference/operator-formats/operator-y-v2');
await page1('N5-ip-ranges', '/reference/ip-ranges');

// ---------- Hindi interface ----------
await step('Hindi', async () => { await go('/account/preferences'); await page.selectOption('#language', 'hi'); await wait(800); await go(K, 1500); await shot('feature-hindi-interface'); await go('/account/preferences'); await page.selectOption('#language', 'en'); await wait(600); });

// ---------- O, I6, M3: supervisor ----------
await as('RJ-CYB-1102');
await page1('O1-unit-supervision', '/supervision');
await page1('O2-review-queue', '/supervision/reviews');
await page1('I6-report-review', `${K}/reports/RP-01/review`, 1500);
await step('I6-approve', async () => { await page.click('text=Approve report'); await wait(500); await shot('I6-feature-approve-dialog', false); await page.fill('#confirm-reason', 'Checked against cited rows.'); await page.click('.dialog .btn.primary'); await wait(1000); });
await page1('M3-edit-playbook', '/playbooks/online-financial-fraud/edit');
await page1('C1-case-list-supervisor', '/cases');

// IO issues the approved report
await as('RJ-CYB-2231');
await step('I7-issue', async () => { await go(`${K}/reports/RP-01/export`, 1500); await page.click('.settings >> text=Issue report'); await wait(400); await shot('I7-feature-issue-dialog', false); await page.click('.dialog .btn.primary'); await wait(1500); await shot('I7-feature-issued-locked-hashed'); });

// ---------- P: administration ----------
await as('RJ-CYB-2690');
await page1('P1-admin-overview', '/admin');
await page1('P2-users', '/admin/users');
await page1('P3-user-detail', '/admin/users/RJ-CYB-2231');
await page1('P4-add-user', '/admin/users/new');
await page1('P5-roles-permissions', '/admin/roles');
await page1('P6-units', '/admin/units');
await page1('P7-retention', '/admin/retention');
await page1('P8-audit-log', '/admin/audit');
await page1('P9-audit-verify', '/admin/audit/verify');
await step('P9-verify', async () => { await page.click('text=Verify now'); await wait(1800); await shot('P9-feature-chain-verified'); });
await page1('P10-system-health', '/admin/system');
await step('P10-eval', async () => { await page.click('text=Run AI evaluation'); await wait(2500); await shot('P10-feature-ai-evaluation'); });
await page1('P11-backups', '/admin/backups');
await page1('feature-admin-has-no-case-access', K);

// ---------- Auditor and analyst views ----------
await as('RJ-AUD-0207');
await page1('feature-auditor-case-view-metadata-only', K);
await page1('feature-auditor-denied-records', `${K}/records`);
await as('RJ-CYB-3058');
await page1('feature-analyst-cannot-run-records-check', '/records-check');

// ---------- Q: system pages, A6 ----------
await page1('Q1-not-permitted', '/403?from=/cases/CR-2026-0131');
await page1('Q2-page-not-found', `${K}/reprots`);
await page1('Q3-something-went-wrong', '/500');
await page1('Q4-maintenance', '/maintenance');
await page1('Q5-connection-lost', '/offline');
await page1('dev-components-catalogue', '/dev/components');
await page1('A6-signed-out', '/logout?reason=you');

console.log(`\n${n} screenshots in ${OUT}`);
if (failed.length) console.log('Failed steps:\n' + failed.join('\n'));
if (errors.length) console.log('Page errors:\n' + [...new Set(errors)].join('\n'));
await browser.close();
