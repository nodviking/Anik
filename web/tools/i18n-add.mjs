// Adds message keys to every catalogue: node tools/i18n-add.mjs keys.json  ([[key, en, hi], ...]). Existing keys are replaced.
import fs from 'node:fs';
const rows = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const q = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
for (const [file, col] of [['src/i18n/en.ts', 1], ['src/i18n/hi.ts', 2]]) {
  let s = fs.readFileSync(file, 'utf8');
  for (const r of rows) s = s.replace(new RegExp(`\\n  ${q(r[0]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: .*,\\n`), '\n');
  const add = rows.map((r) => `  ${q(r[0])}: ${q(r[col])},`).join('\n');
  s = s.replace(/\n};\s*$/, `\n${add}\n};\n`);
  fs.writeFileSync(file, s);
}
console.log(`${rows.length} keys`);
