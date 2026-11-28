// Part D6: switch to Hindi and walk every route (tools/allroutes.txt); count English interface words left on each
// page. Data is not counted: table bodies, monospace values, code, inputs, and words in the allow list (operator
// names, abbreviations kept in both languages). Usage: node tools/i18n-walk.mjs <outDir> [officer]
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const out = process.argv[2] || './.e2e-out/i18n';
mkdirSync(out, { recursive: true });
// V5CASE=<case id>: walk the v5 pages of that case instead (tools/v5routes.txt, {case} replaced)
// REACHABLE=1: every route the unit server lets this officer open (GET /api/me), with real parameters filled in
const list = process.env.V5CASE ? './v5routes.txt' : './allroutes.txt';
let urls = process.env.REACHABLE ? [] : readFileSync(new URL(list, import.meta.url), 'utf8').split('\n').map((x) => x.trim().replaceAll('{case}', process.env.V5CASE || '')).filter((x) => x.startsWith('/'));
const KEEP = new Set(['CDR', 'IPDR', 'IMEI', 'IMSI', 'SMS', 'SHA', 'ANIK', 'IST', 'BSA', 'CGNAT', 'APN', 'Airtel', 'Jio', 'BSNL', 'Vodafone', 'Idea', 'PDF', 'CSV', 'LRN', 'MSISDN', 'FIR', 'BNS', 'URL', 'API', 'Saathi', 'Namaste', 'Ctrl', 'Esc', 'Tab', 'Enter', 'Shift', 'Excel', 'DOT', 'AIRTEL', 'VIL', 'Qwen', 'Ollama', 'Groq', 'groq', 'api', 'com', 'openai', 'gpt', 'oss', 'https', 'http', 'localhost']);  // product names and the Groq address stay as they are
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.goto('http://localhost:5173/login');
await page.fill('#oid', process.argv[3] || 'RJ-CYB-2231'); await page.fill('#pw', 'Anik@2026'); await page.click('button[type=submit]');
await page.waitForURL('**/login/verify'); await page.waitForTimeout(700);
const code = ((await page.textContent('body')).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]);
await page.waitForURL((u) => !u.pathname.startsWith('/login/verify'), { timeout: 60000 }); await page.waitForTimeout(1500);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(800); }
if (process.env.REACHABLE) {
  const me = await page.evaluate(async () => (await fetch('/api/me')).json());
  const table = readFileSync(new URL('../src/routeTable.ts', import.meta.url), 'utf8');
  const paths = [...table.matchAll(/id: '([^']+)'.*?path: '([^']+)'/g)].filter((m) => me.routes.includes(m[1])).map((m) => m[2]);
  const caseId = process.env.CASE || 'CR-2026-0301';
  const files = me.routes.includes('D1') ? (await page.evaluate(async (c) => (await (await fetch(`/api/v5/cases/${c}/files`)).json()).files || [], caseId)) : [];
  const help = [...readFileSync(new URL('../src/content/help5.ts', import.meta.url), 'utf8').split('const HI')[0].matchAll(/\{ id: '([^']+)'/g)].map((m) => m[1]);
  for (const p of paths) {
    if (p.startsWith('/login') || p === '/logout' || p === '/session/locked') continue;
    const fill = (q) => q.replace(':caseId', caseId).replace(':fileId', files[0]?.id || 'none');
    if (p.includes(':tool')) for (const t of ['contacts', 'common', 'locations', 'devices', 'night', 'ipdr']) urls.push(fill(p.replace(':tool', t)) + (t === 'locations' ? '?subject=7000100001' : ''));
    else if (p.includes(':articleId')) for (const a of help) urls.push(p.replace(':articleId', a));
    else urls.push(fill(p));
  }
  if (me.routes.includes('E1')) urls.push(`/cases/${caseId}/records?operator=Airtel`, `/cases/${caseId}/records?files=${files[0]?.id}`);
}
await page.selectOption('.topbar-right select', 'hi'); await page.waitForTimeout(800);
const rows = [];
for (const u of urls) {
  await page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, u);
  await page.waitForTimeout(900);
  const words = await page.evaluate(() => {
    const skip = (el) => el.closest('tbody, .mono, code, pre, input, textarea, select, svg, .maplibregl-map, [data-data]');
    const out = [];
    const walk = document.createTreeWalker(document.querySelector('main') || document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) { const el = n.parentElement; if (!el || skip(el) || !el.offsetParent) continue; out.push(...(n.textContent.match(/[A-Za-z][a-z]{2,}/g) || [])); }
    return out;
  });
  const english = words.filter((w) => !KEEP.has(w));
  rows.push({ route: u, english: english.length, sample: [...new Set(english)].slice(0, 12) });
}
await page.screenshot({ path: `${out}/last.png` });
const bad = rows.filter((r) => r.english);
writeFileSync(`${out}/i18n-walk.json`, JSON.stringify(rows, null, 1));
console.log(`${urls.length} routes in Hindi: ${urls.length - bad.length} with no English interface words, ${bad.length} with some (${bad.reduce((a, r) => a + r.english, 0)} words).`);
for (const r of bad.sort((a, b) => b.english - a.english).slice(0, 15)) console.log(`  ${r.route}: ${r.english} (${r.sample.join(', ')})`);
await browser.close();
process.exit(bad.length ? 1 : 0);
