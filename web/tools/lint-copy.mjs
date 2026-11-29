// Copy gate (build prompt Section 4). Fails while any banned character or phrasing remains.
// Usage: node tools/lint-copy.mjs   (run from web/; also scans ../docs)
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, extname } from 'path';

const roots = ['src', 'tools', 'public', 'index.html', '../docs', '../README.md', '../PROGRESS.md', '../BUGS.md', '../MORNING.md', '../backend/app', '../ops'];
const exts = new Set(['.ts', '.tsx', '.css', '.html', '.md', '.mjs', '.json', '.geojson', '.py', '.yml', '.yaml', '.sh']);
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
  // "Welcome back" is allowed once, as the sign-in heading the v6 brief names (signin.welcome); nowhere else.
  { name: 'marketing voice', re: /\b(unlock (your|the power|insights)|supercharge|seamless|revolutioni[sz]e|ai-powered|let's get started|welcome back)\b/i, skip: /lint-copy/, allow: /'signin\.welcome': 'Welcome back'/ },
  { name: 'hex colour outside tokens.css', re: /(?<![&\w])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\w-])/, only: /\.(tsx?|css)$/, skip: /tokens\.css$|lint-copy|\.test\.ts$|design\/accent\.ts$/, test: (l) => [...l.matchAll(/(?<![&\w])#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\w-])/g)].some((m) => /[a-fA-F]/.test(m[1]) || m[1].length !== 3 || m[1] === '000') },
  { name: 'raw rgb colour outside tokens.css', re: /rgba?\(\s*\d/, only: /\.(tsx?|css)$/, skip: /tokens\.css$|lint-copy/ },
  { name: 'old maroon accent', re: /7a1630|6b1426|5c0f23|maroon/i, skip: /lint-copy|visual-notes/ },
  { name: 'guilt language in UI', re: /['"`>][^'"`<]*\b(prime suspect|kingpin|mastermind|culprit|guilty|criminal)\b[^'"`<]*['"`<]/i, only: /routes\/|components\//, allow: /not|never|cannot|no ranking|calls a person|Who is the mastermind|culprit\|/i },
];
// Conditional "if ... then" within one sentence of a string literal.
// Page subtitles: one line, at most 90 characters (only plain string literals are measurable).
const subRe = /<PageHead[^>]*\bsub=(?:"([^"]*)"|\{'([^']*)'\}|\{`([^`$]*)`\})/;
const cond = /(['"`])(?:(?!\1).)*\bif\b[^.'"`]*\bthen\b(?:(?!\1).)*\1/i;

let fails = 0;
for (const f of files) {
  if (/docs\/prompts\//.test(f)) continue;  // the owner's prompts quote other products' copy; they are input, not ANIK's words
  const lines = readFileSync(f, 'utf8').split('\n');
  lines.forEach((l, i) => {
    for (const c of checks) {
      if (c.only && !c.only.test(f)) continue;
      if (c.skip && c.skip.test(f)) continue;
      if (c.re.test(l) && (!c.test || c.test(l)) && !(c.allow && c.allow.test(l))) { fails++; console.log(`${f}:${i + 1}  ${c.name}: ${l.trim().slice(0, 140)}`); }
    }
    const sm = /\.tsx$/.test(f) && l.match(subRe);
    if (sm) { const txt = sm[1] ?? sm[2] ?? sm[3] ?? ''; if (txt.length > 90) { fails++; console.log(`${f}:${i + 1}  page subtitle over 90 characters (${txt.length}): ${txt.slice(0, 100)}`); } }
    if (/^\s*['"][\w.]+['"]:\s*['"]If /.test(l) && /i18n|copy/.test(f)) { fails++; console.log(`${f}:${i + 1}  UI string starting with "If": ${l.trim().slice(0, 140)}`); }
    if (cond.test(l) && !/lint-copy/.test(f)) { fails++; console.log(`${f}:${i + 1}  conditional if...then: ${l.trim().slice(0, 140)}`); }
  });
}
console.log(fails ? `\n${fails} problem(s) in ${files.length} files.` : `Copy gate passed: ${files.length} files, no dashes, emoji, exclamations, marketing, guilt wording or if-then sentences.`);
process.exit(fails ? 1 : 0);
