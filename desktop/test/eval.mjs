// The 67 question AI evaluation through the installed app: every question goes to POST /ask on the unit server that
// /Applications/TRINETRA.app started (guard, local model, router on failure), scored as backend/tests/ai_eval does.
// Usage: node desktop/test/eval.mjs <outDir>
import { execSync, spawn } from 'child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

const out = process.argv[2] || 'docs/morning/v33';
const PORTFILE = join(homedir(), 'Library/Application Support/in.trinetra.app/port.json');
const QS = JSON.parse(readFileSync(new URL('../../backend/tests/ai_eval/questions.json', import.meta.url), 'utf8'));
const REFUSAL = new Set(['refuse', 'cannot', 'scope', 'clarify']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try { execSync('pkill -f "TRINETRA.app/Contents/MacOS/trinetra"'); execSync('pkill -f trinetra-unit'); } catch { /* not running */ }
await sleep(1500);
if (existsSync(PORTFILE)) rmSync(PORTFILE);
spawn('/Applications/TRINETRA.app/Contents/MacOS/trinetra', [], { env: { ...process.env, TRINETRA_TEST: '1' }, detached: true, stdio: 'ignore' }).unref();
let info; for (let i = 0; i < 240 && !info?.healthy; i++) { await sleep(500); try { info = JSON.parse(readFileSync(PORTFILE, 'utf8')); } catch { /* not yet */ } }
const H = { 'X-Trinetra-Token': info.token, 'X-Officer-Id': 'RJ-CYB-2231', 'content-type': 'application/json' };
const base = `http://127.0.0.1:${info.port}`;
await fetch(`${base}/api/ai/warm`, { method: 'POST', headers: H });
const rows = [];
for (const [i, x] of QS.entries()) {
  const t = Date.now();
  const r = await fetch(`${base}/api/cases/${x.case}/ask`, { method: 'POST', headers: H, body: JSON.stringify({ question: x.q, use_model: true }) });
  const ms = Date.now() - t;
  const j = r.ok ? await r.json() : { kind: `http ${r.status}` };
  const got = j.kind === 'answer' ? j.tool : j.kind;
  rows.push({ n: i, lang: x.lang, case: x.case, q: x.q, expect: x.expect, got, by: j.chosen_by, mode: j.mode, ms });
  console.log(`${String(i).padStart(2)} ${got === x.expect ? 'ok  ' : 'MISS'} ${String(got).padEnd(18)} ${String(ms).padStart(5)} ms  ${x.q.slice(0, 60)}`);
}
const tools = rows.filter((r) => !REFUSAL.has(r.expect)), refs = rows.filter((r) => REFUSAL.has(r.expect));
const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
const summary = {
  at: new Date().toISOString(), via: 'installed app /Applications/TRINETRA.app, its own unit server', questions: rows.length,
  tool_choice: `${tools.filter((r) => r.got === r.expect).length}/${tools.length}`, refusals: `${refs.filter((r) => r.got === r.expect).length}/${refs.length}`,
  false_refusals: tools.filter((r) => REFUSAL.has(r.got)).length,
  answer_ms: { median: ms[Math.floor(ms.length / 2)], p95: ms[Math.floor(ms.length * 0.95)], max: ms[ms.length - 1] },
  misses: rows.filter((r) => r.got !== r.expect),
};
writeFileSync(join(out, 'eval-installed.json'), JSON.stringify({ summary, rows }, null, 1));
console.log(JSON.stringify({ ...summary, misses: summary.misses.length }, null, 1));
try { execSync(`osascript -e 'quit app "TRINETRA"'`); } catch { /* already closed */ }
