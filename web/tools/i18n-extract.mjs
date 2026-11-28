// Moves the interface text of one page into the catalogue: JSX text and the string props people read become
// {t('prefix.n')}. Writes the English strings to <out.json> as [[key, en, ""], ...] for the translator; the Hindi is
// added with tools/i18n-add.mjs. Usage: node tools/i18n-extract.mjs <file.tsx> <prefix> <out.json>
import fs from 'node:fs';
import path from 'node:path';

const [file, prefix, out] = process.argv.slice(2);
let s = fs.readFileSync(file, 'utf8');
const keys = [];
const seen = new Map();
const key = (en) => {
  if (seen.has(en)) return seen.get(en);
  const k = `${prefix}.${keys.length + 1}`;
  keys.push([k, en, '']);
  seen.set(en, k);
  return k;
};
// string props people read
s = s.replace(/\b(label|title|placeholder|aria-label|help|sub|alt|eyebrow|why|text)="([^"{}]*[A-Za-z]{2}[^"{}]*)"/g, (_m, a, v) => `${a}={t('${key(v)}')}`);
// JSX text between tags (not arrow functions or comparisons)
const CODE = /[[\]=;]|&&|\|\||=>|\w\.\w|\s\?\s|:\s*\(|^\s*:/;
s = s.replace(/(?<![=\-\s])>([^<>{}\n]*[A-Za-z]{2}[^<>{}\n]*)</g, (m, txt) => {
  const norm = txt.replace(/\s+/g, ' ');
  if (CODE.test(norm)) return m;
  if (!norm.trim() || /^\s*[\w.]+\s*$/.test(norm) && !/[a-z]{3}/.test(norm)) return m;
  return `>{t('${key(norm)}')}<`;
});
if (keys.length) {
  const rel = path.relative(path.dirname(file), path.resolve('src/i18n')).replace(/\\/g, '/') || '.';
  if (!/import \{[^}]*\bt\b[^}]*\} from '[^']*i18n'/.test(s)) {
    if (/import \{([^}]*)\} from '([^']*i18n)';/.test(s)) s = s.replace(/import \{([^}]*)\} from '([^']*i18n)';/, (_m, a, b) => `import { ${a.trim()}, t } from '${b}';`);
    else s = s.replace(/^(import [^\n]+\n)(?!import )/m, `$1import { t, useLang } from '${rel}';\n`);
  }
  if (!/useLang/.test(s)) s = s.replace(/import \{([^}]*)\bt\b([^}]*)\} from '([^']*i18n)';/, (_m, a, b, c) => `import {${a}t, useLang${b}} from '${c}';`);
  s = s.replace(/export default function (\w+)\(([^)]*)\)[^{]*\{\n(?!\s*useLang\(\);)/, (m) => `${m}  useLang();\n`);
}
fs.writeFileSync(file, s);
const prev = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : [];
fs.writeFileSync(out, JSON.stringify([...prev, ...keys], null, 1));
console.log(`${file}: ${keys.length} strings`);
