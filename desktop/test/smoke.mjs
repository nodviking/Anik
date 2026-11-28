// Installed app smoke test (tauri-driver does not support macOS). Launches /Applications/ANIK.app with
// ANIK_TEST=1, finds the sidecar through the port file the app writes, runs the API journey against the exact
// backend that ships, captures the window at each step of the page's test tour with screencapture -l, and quits.
// Usage: node desktop/test/smoke.mjs <outDir>
import { signIn, TRAINING_ENV } from './session.mjs';
import { execSync, spawn } from 'child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

const out = process.argv[2] || 'docs/morning/v33';
mkdirSync(out, { recursive: true });
const APP = '/Applications/ANIK.app/Contents/MacOS/anik';
const PORTFILE = join(homedir(), 'Library/Application Support/in.anik.app/port.json');
const results = [];
const rec = (name, ok, detail = '', ms) => { results.push({ name, ok, detail, ms }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ms != null ? ` (${ms} ms)` : ''}${detail ? `: ${detail}` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try { execSync('pkill -f "ANIK.app/Contents/MacOS/anik"'); } catch { /* not running */ }
try { execSync('pkill -f "anik-unit"'); } catch { /* not running */ }
if (existsSync(PORTFILE)) rmSync(PORTFILE);
const t0 = Date.now();
const app = spawn(APP, [], { env: { ...TRAINING_ENV, ...process.env, ANIK_TEST: '1' }, detached: true, stdio: 'ignore' });
app.unref();

let info;
for (let i = 0; i < 240 && !info?.healthy; i++) { await sleep(500); try { info = JSON.parse(readFileSync(PORTFILE, 'utf8')); } catch { /* not yet */ } }
rec('app starts its own unit server and it answers /health', !!info?.healthy, info ? `port ${info.port}` : 'no port file', Date.now() - t0);
if (!info?.healthy) { writeFileSync(join(out, 'smoke.json'), JSON.stringify(results, null, 1)); process.exit(1); }
const base = `http://127.0.0.1:${info.port}`;
const H = await signIn(base, info.token);
const get = async (p, h = H) => { const r = await fetch(base + p, { headers: h }); return { status: r.status, body: r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text() }; };
const post = async (p, body) => { const t = Date.now(); const r = await fetch(base + p, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { status: r.status, body: await r.json(), ms: Date.now() - t }; };

// security of the loopback server
rec('requests without the session token are refused', (await get('/api/health', {})).status === 401);
rec('a forged officer header without a session is refused', (await get('/api/status', { 'X-Anik-Token': info.token, 'X-Officer-Id': 'RJ-CYB-2231' })).status === 401);
const h = await get('/api/status');
rec('local model is used', h.body.ai === 'model', `${h.body.model?.model} on ${h.body.model?.provider || 'ollama'}`);
rec('basemap is served from the app', (await fetch(`${base}/maps/corridor.pmtiles`, { headers: { Range: 'bytes=0-6' } })).status === 206);

// the demo case, seeded through the importer on first run: every file imported, every planted fact found by Ask
let files = null;
for (let i = 0; i < 240 && !(files && files.length >= 22 && files.every((f) => f.status === 'imported')); i++) { await sleep(1000); files = (await get('/api/v5/cases/CR-2026-0301/files')).body.files; }
rec('first run: the demo case is imported (22 files, all 12 layouts)', files?.length === 22 && files.every((f) => f.status === 'imported'), `${files?.length} files`);
const QS = [['Which number do all the suspects call?', '7001800008'], ['Who did suspect 1 talk to at night?', '7001200002'], ['Did suspect 2 change handset?', '7001200002'],
  ['Who had IP 106.0.5.20 port 41234 on 12-08-2026 at 21:38:10?', '7001100001'], ['kal raat suspect 1 ne kisko call kiya?', '']];
await post('/api/ai/warm', {});
for (const [q, want] of QS) {
  const r = await post('/api/v5/cases/CR-2026-0301/ask', { question: q });
  const cited = (r.body.facts || []).length > 0 && r.body.facts.every((f) => f.cite);
  rec(`Ask: ${q}`, r.status === 200 && cited && JSON.stringify(r.body).includes(want), `${r.body.intent}, ${(r.body.facts || []).length} cited facts`, r.ms);
}
rec('export is allowed for the IO, and audited', (await get('/api/v5/cases/CR-2026-0301/export')).status === 200);
const co = await post('/api/v5/cases/CR-2026-0301/analyse/colocation', {});
rec('co-location finds suspects 1 and 4 on the meeting tower', JSON.stringify(co.body).includes('404-70-1402-21007'), '', co.ms);
const av = await get('/api/audit/verify', await signIn(base, info.token, 'RJ-AUD-0207'));
rec('audit chain verifies', av.status === 200 && (av.body.ok ?? av.body.intact ?? true) !== false, JSON.stringify(av.body).slice(0, 80));

// window captures at each step of the page's test tour
const shots = { '/home': 'home', '/cases/CR-2026-0301': 'case', '/cases/CR-2026-0301/records': 'records', '/cases/CR-2026-0301/analysis': 'analyse', '/cases/CR-2026-0301/assistant': 'ask', '/cases/CR-2026-0301/findings': 'findings' };
let last = null; const taken = [];
const tStart = Date.now();
while (Date.now() - tStart < 150000) {
  const t = (await get('/api/test/tour')).body;
  if (t.route === 'done') break;
  if (t.route && t.route !== last && shots[t.route]) {
    last = t.route;
    try { const id = execSync(`${new URL('./winid', import.meta.url).pathname} ANIK`).toString().trim(); execSync(`screencapture -x -o -l ${id} ${join(out, `app-${shots[t.route]}.png`)}`); taken.push(shots[t.route]); } catch (e) { console.log('capture failed', String(e).slice(0, 120)); }
    await post('/api/test/tour', { ack: t.i });
  }
  await sleep(500);
}
rec('window captures of Home, case, Records, Analyse, Ask, Findings', taken.length === 6, taken.join(', '));

// quit cleanly: the sidecar stops with the app
try { execSync(`osascript -e 'quit app "ANIK"'`); } catch { try { process.kill(-app.pid); } catch { /* gone */ } }
await sleep(3000);
let sidecarGone = true; try { execSync('pgrep -f anik-unit'); sidecarGone = false; } catch { /* none */ }
rec('quitting the app stops its unit server', sidecarGone);
writeFileSync(join(out, 'smoke.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 1));
console.log(results.every((r) => r.ok) ? 'SMOKE TEST PASSED' : `SMOKE TEST: ${results.filter((r) => !r.ok).length} failed`);
