// i18n gate (npm run check:i18n, make check). Fails when
//  1. a key of the English catalogue is missing from another language file, or is empty there;
//  2. a translated surface (TRANSLATED below) has interface text written into the JSX instead of t('key').
// It also prints how many literal strings remain on the pages not yet moved into the catalogue, so the gap is visible.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const keysOf = (file) => new Map([...fs.readFileSync(file, 'utf8').matchAll(/^\s+'([^']+)': '((?:[^'\\]|\\.)*)',$/gm)].map((m) => [m[1], m[2]]));
const en = keysOf(`${root}/src/i18n/en.ts`);
let fail = 0;
for (const f of fs.readdirSync(`${root}/src/i18n`).filter((x) => /^[a-z]{2}\.ts$/.test(x) && x !== 'en.ts')) {
  const cat = keysOf(`${root}/src/i18n/${f}`);
  const missing = [...en.keys()].filter((k) => !cat.get(k));
  if (missing.length) { fail++; console.log(`${f}: ${missing.length} keys missing or empty: ${missing.slice(0, 12).join(', ')}`); }
}
// every page the unit server offers (backend/app/auth/routes.py), plus the v5 components
const TRANSLATED = ['src/components/v5', 'src/viz', ...['A1-sign-in', 'A2-second-factor', 'A3-choose-unit', 'A4-screen-locked', 'A5-access-help', 'A6-signed-out', 'B1-dashboard', 'B5-my-profile',
  'B6-sign-in-security', 'B7-preferences', 'B8-help-centre', 'B9-help-article', 'B10-keyboard-shortcuts', 'C1-case-list', 'C2-new-case', 'D2-add-evidence', 'F20-analysis-question',
  'F21-compare-files', 'F22-relay', 'F23-silence', 'F24-overlap', 'F25-territory', 'P1-admin-overview', 'P8-audit-log', 'P10-system-health', 'Q1-not-permitted', 'Q2-page-not-found', 'Q3-something-went-wrong', 'Q4-maintenance', 'Q5-connection-lost'].map((f) => `src/routes/${f}.tsx`)];
const files = (p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p).flatMap((x) => files(path.join(p, x))) : p.endsWith('.tsx') ? [p] : []);
// JSX text between tags that holds a word, and string props people read (title, placeholder, aria-label, label)
const LITERAL = /((?<![=\-])>[ \t]*[A-Za-z][^<>{}=;&|\n]*[a-z][^<>{}=;&|\n]*<)|((?:title|placeholder|aria-label|label|sub)="[A-Za-z][^"]*[a-z][^"]*")/g;
const ALLOW = /^(>\s*(CSV|SMS|IMEI|IPDR|SHA-256|ANIK)\s*<)$/;
const literalsIn = (f) => (fs.readFileSync(f, 'utf8').match(LITERAL) || []).filter((m) => !ALLOW.test(m.trim()));
for (const f of TRANSLATED.flatMap((p) => files(path.join(root, p)))) {
  const l = literalsIn(f);
  if (l.length) { fail++; console.log(`${path.relative(root, f)}: interface text outside the catalogue: ${l.slice(0, 5).join(' | ')}`); }
}
const rest = files(path.join(root, 'src/routes')).filter((f) => !TRANSLATED.some((p) => f.startsWith(path.join(root, p))));
const left = rest.map((f) => [path.relative(root, f), literalsIn(f).length]).filter(([, n]) => n);
console.log(`Catalogue: ${en.size} keys in English, every other language complete${fail ? ' except as listed' : ''}.`);
console.log(`Pages not yet in the catalogue: ${left.length} of ${rest.length} route files, ${left.reduce((a, [, n]) => a + n, 0)} literal strings.`);
process.exit(fail ? 1 : 0);
