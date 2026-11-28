// Failure drills on the installed app: Ollama stopped and back, the unit server killed, offline use, relaunch
// persistence, and a tampered original. Results go to <outDir>/drills.json. Usage: node desktop/test/drills.mjs <outDir>
import { signIn, TRAINING_ENV } from './session.mjs';
import { execSync, spawn } from 'child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync } from 'fs';
import { homedir, tmpdir } from 'os';
import { join } from 'path';

const out = process.argv[2] || 'docs/morning/v33';
const APP = '/Applications/ANIK.app/Contents/MacOS/anik';
const PORTFILE = join(homedir(), 'Library/Application Support/in.anik.app/port.json');
const results = [];
const rec = (name, ok, detail = '', ms) => { results.push({ name, ok, detail, ms }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ms != null ? ` (${ms} ms)` : ''}${detail ? `: ${detail}` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c) => { try { return execSync(c, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };

async function launch() {
  sh('pkill -f "ANIK.app/Contents/MacOS/anik"'); sh('pkill -f anik-unit'); await sleep(1500);
  if (existsSync(PORTFILE)) rmSync(PORTFILE);
  const p = spawn(APP, [], { env: { ...TRAINING_ENV, ...process.env, ANIK_TEST: '1' }, detached: true, stdio: 'ignore' }); p.unref();
  for (let i = 0; i < 240; i++) { await sleep(500); try { const j = JSON.parse(readFileSync(PORTFILE, 'utf8')); if (j.healthy) return j; } catch { /* not yet */ } }
  return null;
}
const mk = async (info, officer) => {
  const base = `http://127.0.0.1:${info.port}`, H = await signIn(base, info.token, officer);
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
let info = await launch(); let api = await mk(info);
const ollamaApp = sh('pgrep -x Ollama') !== '';
// the Ollama app restarts its server, so both are ended; health caches the model status for 5 seconds
sh('pkill -x Ollama'); sh('pkill -f "ollama serve"'); sh('pkill -f llama-server');
for (let i = 0; i < 20 && sh('curl -s -m 1 http://127.0.0.1:11434/api/version'); i++) await sleep(500);
await sleep(6000);
let h = (await api.get('/api/status')).body;
let r = await api.post('/api/v5/cases/CR-2026-0301/ask', { question: 'Did anyone change handset or SIM?' });
rec('Ollama stopped: Ask uses the built-in rules, and says so', h.ai === 'fallback' && r.body.intent === 'devices' && r.body.routed_by?.by === 'rules', `ai ${h.ai}, ${r.body.intent} by ${r.body.routed_by?.by}`);
if (ollamaApp) execSync('open -g -a Ollama'); else spawn('ollama', ['serve'], { detached: true, stdio: 'ignore' }).unref();
const tO = Date.now(); let back = false;
for (let i = 0; i < 60 && !back; i++) { await sleep(1000); back = (await api.get('/api/status')).body.ai === 'model'; }
r = await api.post('/api/v5/cases/CR-2026-0301/ask', { question: 'Did anyone change handset or SIM?' });
rec('Ollama back: Ask uses the local model again', back && r.body.routed_by?.by === 'model', `${r.body.intent} by ${r.body.routed_by?.by}`, Date.now() - tO);

// 2. Unit server killed: the app restarts it on the same port
sh('pkill -9 -f anik-unit');
const tK = Date.now(); let up = false;
for (let i = 0; i < 120 && !up; i++) { await sleep(500); up = (await api.get('/api/health')).status === 200; }
rec('unit server killed: the app restarts it', up, 'same port, same token', Date.now() - tK);

// 3. Offline: during a full tour (maps, Ask, board) every TCP connection of the app and its unit server is loopback
const restored1 = await tourDone(api);
const pids = [sh('pgrep -f "ANIK.app/Contents/MacOS/anik"'), sh('pgrep -f anik-unit')].join(',').split(/[\s,]+/).filter(Boolean).join(',');
const conns = sh(`lsof -nP -iTCP -a -p ${pids}`).split('\n').slice(1).filter(Boolean);
const remote = conns.filter((l) => !/127\.0\.0\.1|\[::1\]|localhost/.test(l));
const eg = (await api.get('/api/security/egress?run=true')).body;
rec('offline: no connection leaves the machine (Wi-Fi could not be switched off from this session; checked by sockets instead)', remote.length === 0 && eg.ok === true, `${conns.length} TCP sockets, ${remote.length} non loopback; ${eg.detail}`);

// 4. Relaunch: the work of the first session is restored
const info2 = await launch(); const api2 = await mk(info2);
const restored2 = await tourDone(api2);
rec('relaunch: work and layouts from the last session are restored', restored2 === true, `first launch restored ${restored1}, relaunch restored ${restored2}`);
sh(`osascript -e 'quit app "ANIK"'`); await sleep(2500);

// 5. Tampered original: one byte of a write-once original changed on disk; the backup test restore re-hashes every
// original and must flag it
const ad = await mk(info2, 'RJ-CYB-2690');
const b = (await ad.post('/api/admin/backups', {})).body;
const dataDir = sh(`ls -d "${join(homedir(), 'Library/Application Support/in.anik.app')}"/*/cases/CR-2026-0301/v5/originals 2>/dev/null | head -1`);
const victim = dataDir && join(dataDir, sh(`ls "${dataDir}" | head -1`));
if (victim) appendFileSync(victim, ' ');
const t5 = (await ad.post(`/api/admin/backups/${b.db}/test`, {})).body;
rec('tampered original: the restore test flags the changed file', !!victim && t5.originals_changed === 1 && t5.ok === false, `${t5.originals_changed} changed`);
writeFileSync(join(out, 'drills.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 1));
console.log(results.every((x) => x.ok) ? 'DRILLS PASSED' : `DRILLS: ${results.filter((x) => !x.ok).length} failed`);
