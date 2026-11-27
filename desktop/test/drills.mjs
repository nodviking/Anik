// Failure drills on the installed app: Ollama stopped and back, the unit server killed, offline use, relaunch
// persistence, and a tampered original. Results go to <outDir>/drills.json. Usage: node desktop/test/drills.mjs <outDir>
import { execSync, spawn } from 'child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync } from 'fs';
import { homedir, tmpdir } from 'os';
import { join } from 'path';

const out = process.argv[2] || 'docs/morning/v33';
const APP = '/Applications/TRINETRA.app/Contents/MacOS/trinetra';
const PORTFILE = join(homedir(), 'Library/Application Support/in.trinetra.app/port.json');
const results = [];
const rec = (name, ok, detail = '', ms) => { results.push({ name, ok, detail, ms }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ms != null ? ` (${ms} ms)` : ''}${detail ? `: ${detail}` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c) => { try { return execSync(c, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };

async function launch() {
  sh('pkill -f "TRINETRA.app/Contents/MacOS/trinetra"'); sh('pkill -f trinetra-unit'); await sleep(1500);
  if (existsSync(PORTFILE)) rmSync(PORTFILE);
  const p = spawn(APP, [], { env: { ...process.env, TRINETRA_TEST: '1' }, detached: true, stdio: 'ignore' }); p.unref();
  for (let i = 0; i < 240; i++) { await sleep(500); try { const j = JSON.parse(readFileSync(PORTFILE, 'utf8')); if (j.healthy) return j; } catch { /* not yet */ } }
  return null;
}
const mk = (info) => {
  const base = `http://127.0.0.1:${info.port}`, H = { 'X-Trinetra-Token': info.token, 'X-Officer-Id': 'RJ-CYB-2231', 'content-type': 'application/json' };
  return {
    get: async (p) => { try { const r = await fetch(base + p, { headers: H, signal: AbortSignal.timeout(5000) }); return { status: r.status, body: await r.json() }; } catch { return { status: 0, body: {} }; } },
    post: async (p, b) => { const r = await fetch(base + p, { method: 'POST', headers: H, body: JSON.stringify(b) }); return { status: r.status, body: await r.json() }; },
  };
};
async function tourDone(api, ack = true) {
  let restored = null;
  for (let k = 0; k < 400; k++) { const t = (await api.get('/api/test/tour')).body; if (t.restored != null) restored = t.restored; if (t.route === 'done') break; if (ack && t.i != null && t.ack !== t.i) await api.post('/api/test/tour', { ack: t.i }); await sleep(500); }
  return restored;
}

// 1. Ollama stopped: Ask falls back to the labelled rule router, then recovers when Ollama returns
let info = await launch(); let api = mk(info);
const ollamaApp = sh('pgrep -x Ollama') !== '';
// the Ollama app restarts its server, so both are ended; health caches the model status for 5 seconds
sh('pkill -x Ollama'); sh('pkill -f "ollama serve"'); sh('pkill -f llama-server');
for (let i = 0; i < 20 && sh('curl -s -m 1 http://127.0.0.1:11434/api/version'); i++) await sleep(500);
await sleep(6000);
let h = (await api.get('/api/health')).body;
let r = await api.post('/api/cases/CR-2026-0214/route', { question: 'Did anyone change handset or SIM?' });
rec('Ollama stopped: Ask uses the labelled rule router', h.ai === 'fallback' && r.body.choice === 'device_changes' && r.body.mode === 'fallback', `ai ${h.ai}, ${r.body.choice} by ${r.body.by}`);
if (ollamaApp) execSync('open -g -a Ollama'); else spawn('ollama', ['serve'], { detached: true, stdio: 'ignore' }).unref();
const tO = Date.now(); let back = false;
for (let i = 0; i < 60 && !back; i++) { await sleep(1000); back = (await api.get('/api/health')).body.ai === 'model'; }
r = await api.post('/api/cases/CR-2026-0214/route', { question: 'Did anyone change handset or SIM?' });
rec('Ollama back: Ask uses the local model again', back && r.body.by === 'model', `${r.body.choice} by ${r.body.by}`, Date.now() - tO);

// 2. Unit server killed: the app restarts it on the same port
sh('pkill -9 -f trinetra-unit');
const tK = Date.now(); let up = false;
for (let i = 0; i < 120 && !up; i++) { await sleep(500); up = (await api.get('/api/health')).status === 200; }
rec('unit server killed: the app restarts it', up, 'same port, same token', Date.now() - tK);

// 3. Offline: during a full tour (maps, Ask, board) every TCP connection of the app and its unit server is loopback
const restored1 = await tourDone(api);
const pids = [sh('pgrep -f "TRINETRA.app/Contents/MacOS/trinetra"'), sh('pgrep -f trinetra-unit')].join(',').split(/[\s,]+/).filter(Boolean).join(',');
const conns = sh(`lsof -nP -iTCP -a -p ${pids}`).split('\n').slice(1).filter(Boolean);
const remote = conns.filter((l) => !/127\.0\.0\.1|\[::1\]|localhost/.test(l));
const eg = (await api.get('/api/security/egress?run=true')).body;
rec('offline: no connection leaves the machine (Wi-Fi could not be switched off from this session; checked by sockets instead)', remote.length === 0 && eg.ok === true, `${conns.length} TCP sockets, ${remote.length} non loopback; ${eg.detail}`);

// 4. Relaunch: the work of the first session is restored
const info2 = await launch(); const api2 = mk(info2);
const restored2 = await tourDone(api2);
rec('relaunch: work and layouts from the last session are restored', restored2 === true, `first launch restored ${restored1}, relaunch restored ${restored2}`);
sh(`osascript -e 'quit app "TRINETRA"'`); await sleep(2500);

// 5. Tampered original: the frozen unit server from the app, on a copy of the dataset with one CSV changed by one byte
const tmp = mkdtempSync(join(tmpdir(), 'trinetra-tamper-'));
const src = '/Applications/TRINETRA.app/Contents/Resources/sidecar/_internal/data/ps03';
cpSync(src, join(tmp, 'ps03'), { recursive: true });
const victim = join(tmp, 'ps03', sh(`cd "${join(tmp, 'ps03')}" && ls 02_cdr/*/*.csv | head -1`));
appendFileSync(victim, ' ');
const port = 48899;
const p = spawn('/Applications/TRINETRA.app/Contents/Resources/sidecar/trinetra-unit', [], { env: { ...process.env, TRINETRA_PORT: String(port), TRINETRA_SESSION_TOKEN: 't', TRINETRA_PS03_DIR: join(tmp, 'ps03') }, stdio: 'ignore' });
let files = null;
for (let i = 0; i < 120 && !files; i++) { await sleep(500); try { const res = await fetch(`http://127.0.0.1:${port}/api/cases/CR-2026-0214/files`, { headers: { 'X-Trinetra-Token': 't', 'X-Officer-Id': 'RJ-CYB-2231' } }); if (res.ok) files = await res.json(); } catch { /* starting */ } }
p.kill();
const fl = Array.isArray(files) ? files : files?.files || [];
const bad = fl.filter((f) => f.hash_match === false).map((f) => f.path || f.name);
rec('tampered original: the manifest check flags exactly the changed file', bad.length === 1, bad.join(', '));
rmSync(tmp, { recursive: true, force: true });

writeFileSync(join(out, 'drills.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 1));
console.log(results.every((x) => x.ok) ? 'DRILLS PASSED' : `DRILLS: ${results.filter((x) => !x.ok).length} failed`);
