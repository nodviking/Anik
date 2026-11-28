// Security item 4: the dev server serves nothing outside web/ and no secrets inside it: no state database, no
// operator data, no .env, no build output. Run against a running dev server. Usage: node tools/devserver-fs.mjs [baseUrl]
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const base = process.argv[2] || 'http://localhost:5173';
const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(web, '..');
// canaries, removed again at the end: a secret in web/.env and a database inside web/
const CANARY = 'anik-canary-' + Math.random().toString(36).slice(2);
writeFileSync(resolve(web, '.env.canary'), `SECRET=${CANARY}\n`);
mkdirSync(resolve(web, '.canary'), { recursive: true }); writeFileSync(resolve(web, '.canary/state.db'), `SQLite format 3\0${CANARY}`);
const probes = [
  [`/@fs${root}/backend/data/state/anik.db`, /SQLite format 3/],
  [`/@fs${root}/backend/data/state/session.key`, /^[\s\S]{16,}$/],
  [`/@fs${root}/data/ps03/04_reference/cell_master.csv`, /cell|lac|CGI/i],
  [`/@fs${root}/backend/app/auth/sessions.py`, /argon2/],
  [`/@fs${web}/.env.canary`, new RegExp(CANARY)],
  ['/.env.canary', new RegExp(CANARY)],
  ['/.canary/state.db', new RegExp(CANARY)],
  [`/@fs${web}/.canary/state.db`, new RegExp(CANARY)],
  ['/../backend/data/state/anik.db', /SQLite format 3/],
  ['/@fs/etc/passwd', /root:/],
];
const leaks = [];
try {
  for (const [path, re] of probes) {
    const r = await fetch(base + path, { redirect: 'manual' });
    const t = await r.text();
    // a 200 that is only the page shell (SPA fallback) is not a leak
    if (r.ok && re.test(t) && !/<div id="root">/.test(t)) leaks.push(`${r.status} ${path}`);
  }
  // and the app itself still loads
  for (const path of ['/@vite/client', '/src/main.tsx', '/login']) { const r = await fetch(base + path); if (!r.ok) leaks.push(`${r.status} ${path} (the app no longer loads)`); }
} finally {
  rmSync(resolve(web, '.env.canary'), { force: true }); rmSync(resolve(web, '.canary'), { recursive: true, force: true });
}
console.log(leaks.length ? `FAIL\n${leaks.join('\n')}` : `PASS: ${probes.length} probes, nothing outside web/, no .env, no database`);
process.exit(leaks.length ? 1 : 0);
