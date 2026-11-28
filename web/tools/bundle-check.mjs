// Security items 2 and 3 (bundle): a production build (ANIK_TRAINING_MODE off) contains no training password, no
// password field, no officer or route role table and no call records. Usage: node tools/bundle-check.mjs [distDir]
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.argv[2] || 'dist';
// --item 2: credentials, role tables, records; --item 3: training password and code on the sign-in pages; default both
const only = process.argv.includes('--item') ? process.argv[process.argv.indexOf('--item') + 1] : '';
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(dir).filter((p) => /\.(js|html|css|json|map)$/.test(p));
const NEEDLES = [
  ['training password', /Anik@2026/, '3'],
  ['password field', /password:\s*[A-Za-z_$][\w$]*\s*,\s*passwordHistory/],
  ['officer role table', /officer\(\s*['"]RJ-[A-Z]+-\d+['"]|postings:\s*\[\s*\{\s*unitId:[^}]{0,40}roles:\s*\[\s*["'][A-Z]{2}["']/],
  ['route role table', /roles:\s*\[\s*["']IO["']\s*,\s*["']AN["']\s*,\s*["']SV["']\s*,\s*["']RV["']\s*,\s*["']AU["']\s*\]/],
  ['call records', /9001472836,SMT,Pre|'01\/09\/2026',06:09:48|9784031562,.{0,40}\d{2}-\d{2}-\d{4}/],
  ['training code display', /Training server: current code|Training mode/, '3'],
];
const hits = [];
for (const f of files) { const t = readFileSync(f, 'utf8'); for (const [what, re, item = '2'] of NEEDLES) if ((!only || only === item) && re.test(t)) hits.push(`${what} in ${f}`); }
console.log(hits.length ? `FAIL\n${[...new Set(hits)].join('\n')}` : `PASS: ${files.length} files, no training password, password field, role table, call record or training code`);
process.exit(hits.length ? 1 : 0);
