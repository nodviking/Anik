// v5 end-to-end flow on a real, new case (Part D3), synthetic data only. Needs the unit server and the web dev server
// (make dev-training, or the two started by hand). Usage:
//   node tools/v5-flows.mjs <outDir> [bigFile]
// bigFile: a 1 GB synthetic file to upload too (scripts/make_big_sample.py). Writes <outDir>/v5-flows.json with a
// Pass or Fail and evidence for every step, and a screenshot per step.
import { chromium } from 'playwright';
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const out = resolve(process.argv[2] || './.e2e-out/v5');
const big = process.argv[3];
mkdirSync(out, { recursive: true });
const ROOT = resolve(new URL('../..', import.meta.url).pathname);
const SYN = `${ROOT}/data/synthetic_v5`;
const man = JSON.parse(readFileSync(`${SYN}/manifest.json`, 'utf8'));
const ex = man.expect;
const base = 'http://localhost:5173';
const results = [];
const rec = (step, pass, evidence) => { results.push({ step, pass, evidence }); console.log(`${pass ? 'PASS' : 'FAIL'} ${step}: ${evidence}`); };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const text = async (sel = 'main') => (await page.textContent(sel).catch(() => '')) || '';
const wait = (ms) => page.waitForTimeout(ms);
const step = async (name, fn) => { try { await fn(); } catch (e) { rec(name, false, `error: ${String(e.message || e).slice(0, 200)}`); await shot(`fail-${name.replace(/\W+/g, '-')}`).catch(() => {}); } };
const api = (path, init) => page.evaluate(async ([p, i]) => { const r = await fetch(p, i); return { status: r.status, body: await r.json().catch(() => null) }; }, [path, init]);

// 1. Sign in
await page.goto(`${base}/login`);
await page.fill('#oid', 'RJ-CYB-2290'); await page.fill('#pw', 'Anik@2026'); await page.click('button[type=submit]');
await page.waitForURL('**/login/verify'); await wait(700);
const code = ((await text('body')).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]);
await page.waitForURL((u) => !u.pathname.startsWith('/login/verify'), { timeout: 60000 });
await wait(1500);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await wait(800); }
rec('sign in', !page.url().includes('/login'), page.url());
await shot('01-home');

// 2. New case through the wizard
let caseId = '';
await step('new case', async () => {
  await page.goto(`${base}/cases/new`); await wait(1500);
  await page.fill('#nc-title', 'Synthetic v5 case'); await page.fill('#nc-fir', `${String(Date.now()).slice(-4)}/2026`);
  await page.fill('#nc-ref', `REQ/V5/${String(Date.now()).slice(-5)}`); await page.fill('#nc-date', '2026-08-01'); await page.fill('#nc-by', 'DCP Cyber, Jaipur');
  await page.click('text=Create case'); await page.waitForURL(/\/cases\/CR-\d{4}-\d{4}\/evidence\/upload$/, { timeout: 20000 });
  caseId = page.url().split('/')[4];
  const f = await api(`/api/v5/cases/${caseId}/files`);
  rec('new case', f.status === 200 && f.body.files.length === 0, `${caseId}: created in the page and on the unit server, empty`);
  await shot('02-new-case');
});
if (!caseId) { writeFileSync(`${out}/v5-flows.json`, JSON.stringify({ results, errors }, null, 1)); await browser.close(); process.exit(1); }

// 3. Upload one synthetic file of every layout, and the 1 GB file
const files = readdirSync(SYN).filter((f) => f.endsWith('.csv')).map((f) => `${SYN}/${f}`);
if (big) files.push(big);
await step('upload', async () => {
  await page.goto(`${base}/cases/${caseId}/evidence/upload`); await wait(1500);
  await page.fill('fieldset input >> nth=0', 'Nodal officer, operator (synthetic)'); await page.fill('input[type=datetime-local]', '2026-08-02T11:00');
  await page.setInputFiles('input[type=file]', files);
  await shot('03-upload-chosen');
  const t0 = Date.now();
  await page.click('text=Upload and import');
  let fs = [];
  for (let i = 0; i < 600; i++) {
    await wait(1000);
    const r = await api(`/api/v5/cases/${caseId}/files`);
    fs = r.body?.files || [];
    if (i === 5) await shot('03-upload-progress');
    if (fs.length === files.length && fs.every((f) => !['queued', 'reading', 'detecting'].includes(f.status))) break;
  }
  await shot('03-upload-done');
  const ok = fs.filter((f) => f.status === 'imported').length;
  const bigF = big ? fs.find((f) => f.name === big.split('/').pop()) : null;
  rec('upload', ok === files.length, `${ok} of ${files.length} imported in ${Math.round((Date.now() - t0) / 1000)} s${bigF ? `; 1 GB file ${bigF.quality?.rows} rows, import ${bigF.quality?.seconds} s` : ''}`);
});
const fl = (await api(`/api/v5/cases/${caseId}/files`)).body;
const byLayout = (code, op, kind) => fl.files.find((f) => f.layout === code && (!op || f.operator === op) && (!kind || f.kind === kind));

// 4. Data quality
await step('data quality', async () => {
  const f = byLayout('DOT22', 'Jio', 'cdr');
  await page.goto(`${base}/cases/${caseId}/evidence/${f.id}`); await wait(1500);
  const tx = await text();
  rec('data quality', /Rows read/.test(tx) && /Total stated in the file/.test(tx) && /the same as the rows read/.test(tx) && tx.includes('Nodal officer, operator (synthetic)'), `${f.name}: rows read, declared total matched, skipped reasons listed, received from and on in the custody`);
  await shot('04-quality');
});

// 5. Records: All, each operator, one file; original columns and order against the source header
await step('records all', async () => {
  await page.goto(`${base}/cases/${caseId}/records`); await wait(2500);
  const tx = await text();
  const total = man.files.reduce((a, f) => a + f.rows, 0);
  rec('records: all files', tx.includes('Target number') && /Rows 1 to 100 of/.test(tx), `normalised columns; ${tx.match(/Rows 1 to 100 of [\d,]+/)?.[0]} (synthetic rows ${total}${big ? ' plus the 1 GB file' : ''})`);
  await shot('05-records-all');
});
const srcHeader = (name) => { const lines = readFileSync(`${SYN}/${name}`, 'utf8').split(/\r?\n/); const f = fl.files.find((x) => x.name === name); return lines[f.header_line - 1].split(',').map((x) => x.trim()).filter((x, i, a) => x || i < a.length - 1); };
for (const [op, code] of [['Airtel', 'AIRTEL26'], ['Jio', 'DOT22'], ['Vodafone Idea', 'DOT22'], ['BSNL', 'BSNL22_XLQ']]) {
  await step(`records ${op}`, async () => {
    await page.goto(`${base}/cases/${caseId}/records?operator=${encodeURIComponent(op)}`); await wait(2000);
    const chooser = page.locator('button.chip', { hasText: /columns\)/ });
    const f = fl.files.find((x) => x.operator === op && x.layout === code && x.kind === 'cdr');
    if (await chooser.count()) { await chooser.filter({ hasText: `(${f.header.length} columns)` }).first().click(); await wait(1500); }
    const head = await page.$$eval('main table thead th', (ths) => ths.map((t) => t.textContent.trim()));
    const want = srcHeader(f.name);
    const got = head.slice(2, 2 + want.length);
    rec(`records: ${op} as received`, JSON.stringify(got.map((x) => x.trim())) === JSON.stringify(want.map((x) => x.trim())), `${head.length - 2} columns; first ${got.slice(0, 4).join(' | ')}; same names and order as line ${f.header_line} of ${f.name}`);
    await shot(`05-records-${op.replace(/ /g, '')}`);
  });
}
await step('records one file + row detail', async () => {
  const f = byLayout('BSNL22_XLQ', 'BSNL', 'tower');
  await page.goto(`${base}/cases/${caseId}/records?files=${f.id}`); await wait(2000);
  const first = await page.$$eval('main table tbody tr:first-child td', (td) => td.map((x) => x.textContent));
  const src = readFileSync(`${SYN}/${f.name}`, 'utf8').split(/\r?\n/)[+first[1] - 1];
  const same = first.slice(2).join(',') === src;
  await page.click('main table tbody tr:first-child'); await wait(1500);
  const panel = await text('aside.sidepanel');
  rec('records: one file, values as received, row detail', same && /As received/.test(panel) && /Normalised/.test(panel), `line ${first[1]} equals the source line byte for byte; detail shows both views`);
  await shot('05-records-row-detail');
});
await step('records export', async () => {
  const f = byLayout('AIRTEL26', 'Airtel', 'cdr');
  await page.goto(`${base}/cases/${caseId}/records?files=${f.id}`); await wait(1500);
  const [d1] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("CSV")')]);
  const p1 = `${out}/export.csv`; await d1.saveAs(p1);
  const [d2] = await Promise.all([page.waitForEvent('download'), page.click('main button[aria-label="More actions"]').then(() => page.click('role=menuitem[name="Export Excel"]'))]);
  const p2 = `${out}/export.xlsx`; await d2.saveAs(p2);
  const head = readFileSync(p1, 'utf8').split('\n')[0];
  rec('records export (CSV and Excel)', head.startsWith('File,Line,Target No,Call Type') && statSync(p2).size > 5000, `CSV header "${head.slice(0, 60)}…"; Excel ${statSync(p2).size} bytes`);
});

// 6. Each analysis with Files = All and Files = one file
const sa = byLayout('AIRTEL26', 'Airtel', 'cdr');
for (const tool of ['contacts', 'common', 'devices', 'night', 'ipdr']) {
  await step(`analysis ${tool}`, async () => {
    await page.goto(`${base}/cases/${caseId}/analysis/q/${tool}`); await wait(2500);
    const all = await text();
    const nAll = +(all.match(/Based on (\d+) files/) || [])[1] || 0;
    await page.goto(`${base}/cases/${caseId}/analysis/q/${tool}?files=${tool === 'ipdr' ? byLayout('AIRTEL28', 'Airtel').id : sa.id}`); await wait(2500);
    const one = await text();
    const nOne = +(one.match(/Based on (\d+) files/) || [])[1] || 0;
    rec(`analysis: ${tool}`, nAll > 1 && nOne === 1, `Files = All used ${nAll} files; Files = one file used ${nOne}`);
    await shot(`06-analysis-${tool}`);
  });
}
await step('analysis home', async () => {
  await page.goto(`${base}/cases/${caseId}/analysis`); await wait(3000);
  const tx = await text();
  rec('analysis home (one sentence per card)', /Who talks to whom/.test(tx) && tx.includes(ex.common_all), `cards answered; most contacted ${ex.common_all} named`);
  await shot('06-analysis-home');
});

// 7. Compare two files
await step('compare', async () => {
  await page.goto(`${base}/cases/${caseId}/analysis/compare`); await wait(1500);
  const sides = page.locator('fieldset.section');
  await sides.nth(0).locator('label', { hasText: sa.name }).locator('input').check();
  await sides.nth(1).locator('label', { hasText: byLayout('DOT22', 'Jio', 'cdr').name }).locator('input').check();
  await page.click('button:has-text("Compare")'); await wait(2500);
  const tx = await text();
  rec('compare two files', /Differences/.test(tx) && tx.includes(ex.common_all), `differences first; ${ex.common_all} among the numbers in common`);
  await shot('07-compare');
});

// 8. Map timeline
await step('map timeline', async () => {
  await page.goto(`${base}/cases/${caseId}/analysis/q/locations?subject=${ex.subjects.SA}`); await wait(4000);
  const has = await page.locator('.maplibregl-canvas, canvas').count();
  const tx = await text();
  rec('map: tower timeline', has > 0 && /Tower usage in time order/.test(tx), `map drawn, ${tx.match(/(\d+) of (\d+) records have a tower position/)?.[0] || ''}`);
  await shot('08-map');
});

// 9. IPDR lookup by IP, port and time
await step('ipdr lookup', async () => {
  await page.goto(`${base}/cases/${caseId}/analysis/q/ipdr`); await wait(2000);
  await page.fill('form input >> nth=0', ex.lookup.ip); await page.fill('form input >> nth=1', String(ex.lookup.port)); await page.fill('form input >> nth=2', '20-07-2026 10:15:30');
  await page.click('button:has-text("Find the subscriber")'); await wait(2500);
  const tx = await text();
  rec('IPDR lookup (IP + port + time)', tx.includes(ex.lookup.subscriber), `${ex.lookup.ip}:${ex.lookup.port} at 20-07-2026 10:15:30 gives ${ex.lookup.subscriber}`);
  await shot('09-ipdr');
});

// 10. Ask: 4 English, 2 Hindi, 2 Hinglish; open each citation
const QS = [
  ['en', `Who did ${ex.subjects.SA} talk to most?`], ['en', 'Which numbers are common to the suspects?'], ['en', `Who used ${ex.lookup.ip} port ${ex.lookup.port} at 20-07-2026 10:15:30?`], ['en', 'What was the weather in Jaipur?'],
  ['hi', `${ex.subjects.SJ} ने फ़ोन कब बदला? IMEI`], ['hi', `${ex.subjects.SA} रात में किससे बात करता है?`],
  ['hinglish', `raat mein ${ex.subjects.SA} kisse baat karta hai`], ['hinglish', `${ex.subjects.SV} kahan tha tower`],
];
await step('ask', async () => {
  await page.goto(`${base}/cases/${caseId}/assistant`); await wait(2000);
  let k = 0;
  const answers = [];
  for (const [lang, q] of QS) {
    await page.click('button[aria-label="New chat"]'); await wait(100);  // each question on its own, as before
    await page.fill('#pr-q', q); await page.keyboard.press('Enter');
    await page.waitForFunction(() => !!document.querySelector('.pr-turn .pr-answer, .pr-turn .banner'), null, { timeout: 90000 }); await wait(300);
    const sec = page.locator('.pr-turn').last();
    if (lang !== 'hi' || k !== 4) await page.locator('.pr-turn .pr-proof').last().evaluate((d) => { d.open = true; }).catch(() => {});
    const tx = (await sec.textContent()) || '';
    await sec.locator('details').evaluateAll((ds) => ds.forEach((d) => { d.open = true; }));
    const cites = await sec.locator('a.cite').count();
    const nodata = /does not show this|नहीं दिखता/.test(tx);
    const hrefs = cites ? [await sec.locator('a.cite').first().getAttribute('href')] : [];
    answers.push({ k, lang, q, cites, nodata, hrefs });
    if (k === 6) { await sec.locator('button:has-text("Keep as an observation")').click(); await wait(1200); }
    k++;
  }
  await shot('10-ask');
  for (const a of answers) {  // open each answer's citation in this tab (the session is per tab)
    let opened = 'no citation';
    if (a.hrefs.length) {
      await page.goto(base + a.hrefs[0]); await wait(3000);
      const panel = (await page.textContent('aside.sidepanel').catch(() => '')) || '';
      opened = /As received/.test(panel) ? `citation opened at its row (${a.hrefs[0].split('?')[1]})` : 'citation did not open the row';
      if (a.k === 0) await shot('10-ask-citation');
    }
    const ok = (a.cites > 0 && opened.startsWith('citation opened')) || (a.k === 3 && a.nodata);
    rec(`ask ${a.k + 1} (${a.lang})`, ok, `"${a.q}" gave ${a.cites} cited facts${a.nodata ? ', said the data does not show this' : ''}; ${opened}`);
  }
});

// 11. Verify a finding; 12. draft report as PDF and Excel
await step('verify finding', async () => {
  await page.goto(`${base}/cases/${caseId}/findings`); await wait(2000);
  await page.click('button:has-text("Check the cited rows")'); await wait(2000);
  const boxes = page.locator('.panel input[type=checkbox]');
  for (let i = 0; i < await boxes.count(); i++) await boxes.nth(i).check();
  await shot('11-verify');
  await page.click('button:has-text("Verify as a finding")'); await wait(1500);
  const tx = await text();
  rec('verify a finding (human check of every cited row)', /Finding, verified/.test(tx), 'observation became a finding after every cited row was ticked');
});
await step('draft report', async () => {
  const [d1] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Draft report (PDF)")')]);
  const pdf = `${out}/report.pdf`; await d1.saveAs(pdf);
  const [d2] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Draft report (Excel)")')]);
  const xl = `${out}/report.xlsx`; await d2.saveAs(xl);
  const head = readFileSync(pdf).subarray(0, 5).toString();
  const py = execFileSync(`${ROOT}/backend/.venv/bin/python`, ['-c', `import sys,openpyxl;wb=openpyxl.load_workbook(sys.argv[1],read_only=True);r=list(wb['Cited rows'].iter_rows(values_only=True));print(len(r)-1, bool(r[1][5]) if len(r)>1 else False)`, xl]).toString().trim();
  const pdfText = execFileSync(`${ROOT}/backend/.venv/bin/python`, ['-c', 'import sys;from pypdf import PdfReader;print("Cited rows as received" in "".join(p.extract_text() for p in PdfReader(sys.argv[1]).pages))', pdf]).toString().trim();
  rec('draft report: PDF and Excel open with the cited rows', head === '%PDF-' && py.split(' ')[1] === 'True' && pdfText === 'True', `PDF ${statSync(pdf).size} bytes with the cited rows section; Excel cited rows: ${py.split(' ')[0]}`);
});

// 13. Audit log has every step
await step('audit', async () => {
  const st = process.env.ANIK_STATE_DIR || `${process.env.HOME}/Library/Caches/anik-e2e/state`; // the unit server's state folder
  const py = execFileSync(`${ROOT}/backend/.venv/bin/python`, ['-c', `import sqlite3,json,sys;c=sqlite3.connect(sys.argv[1]);ev=[json.loads(b) for (b,) in c.execute('select body from audit')];print(json.dumps(sorted({e['event'] for e in ev if e.get('case')==sys.argv[2]})))`, `${st}/anik.db`, caseId]).toString();
  const evs = JSON.parse(py);
  const need = ['case.created', 'evidence.upload.started', 'evidence.uploaded', 'evidence.imported', 'records.viewed', 'record.viewed', 'records.exported', 'analysis.run', 'analysis.compare', 'pratap.question', 'finding.observation.saved', 'finding.verified', 'report.exported'];
  const miss = need.filter((x) => !evs.includes(x));
  rec('audit log shows every step', miss.length === 0, miss.length ? `missing ${miss.join(', ')}` : `${need.length} kinds of event on ${caseId}`);
});

writeFileSync(`${out}/v5-flows.json`, JSON.stringify({ caseId, results, errors: errors.slice(0, 20) }, null, 1));
console.log(`\n${results.filter((r) => r.pass).length} of ${results.length} passed; page errors: ${errors.length}`);
await browser.close();
process.exit(results.every((r) => r.pass) ? 0 : 1);
