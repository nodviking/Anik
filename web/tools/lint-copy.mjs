// Copy gate (build prompt Section 4). Fails while any banned character or phrasing remains.
// Usage: node tools/lint-copy.mjs   (run from web/; also scans ../docs)
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, extname } from 'path';

const roots = ['src', 'tools', 'public', 'index.html', '../docs/visual-notes.md', '../README.md'];
const exts = new Set(['.ts', '.tsx', '.css', '.html', '.md', '.mjs', '.json', '.geojson']);
const files = [];
const walk = (p) => {
  let st; try { st = statSync(p); } catch { return; }
  if (st.isDirectory()) { for (const f of readdirSync(p)) walk(join(p, f)); return; }
  if (exts.has(extname(p))) files.push(p);
};
roots.forEach(walk);

const checks = [
  { name: 'en or em dash (U+2013, U+2014)', re: new RegExp('[' + String.fromCharCode(0x2013) + String.fromCharCode(0x2014) + ']') },
  { name: 'emoji', re: /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u },
  { name: 'exclamation mark in interface text', re: /[A-Za-z]!(?=\s+[A-Z]|['"`<]|$)/, only: /\.tsx$/ },
  { name: 'marketing voice', re: /\b(unlock (your|the power|insights)|supercharge|seamless|revolutioni[sz]e|ai-powered|let's get started|welcome back)\b/i, skip: /lint-copy/ },
  { name: 'guilt language in UI', re: /['"`>][^'"`<]*\b(prime suspect|kingpin|mastermind|culprit)\b[^'"`<]*['"`<]/i, only: /routes\/|components\//, allow: /not|never|cannot|no ranking|calls a person|Who is the mastermind|culprit\|/i },
];
// Conditional "if ... then" within one sentence of a string literal.
const cond = /(['"`])(?:(?!\1).)*\bif\b[^.'"`]*\bthen\b(?:(?!\1).)*\1/i;

let fails = 0;
for (const f of files) {
  const lines = readFileSync(f, 'utf8').split('\n');
  lines.forEach((l, i) => {
    for (const c of checks) {
      if (c.only && !c.only.test(f)) continue;
      if (c.skip && c.skip.test(f)) continue;
      if (c.re.test(l) && !(c.allow && c.allow.test(l))) { fails++; console.log(`${f}:${i + 1}  ${c.name}: ${l.trim().slice(0, 140)}`); }
    }
    if (cond.test(l) && !/lint-copy/.test(f)) { fails++; console.log(`${f}:${i + 1}  conditional if...then: ${l.trim().slice(0, 140)}`); }
  });
}
console.log(fails ? `\n${fails} problem(s) in ${files.length} files.` : `Copy gate passed: ${files.length} files, no dashes, emoji, exclamations, marketing, guilt wording or if-then sentences.`);
process.exit(fails ? 1 : 0);
