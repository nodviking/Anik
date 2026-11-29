// Adds message keys to every catalogue: node tools/i18n-add.mjs keys.json  ([[key, en, hi], ...]). A key that exists
// already is refused (so a new string never overwrites one a page uses); pass --replace to change existing keys on purpose.
import fs from 'node:fs';
const rows = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const en0 = fs.readFileSync('src/i18n/en.ts', 'utf8');
const taken = rows.filter((r) => en0.includes(`\n  '${r[0]}': `));
if (taken.length && !process.argv.includes('--replace')) {
  console.error(`These keys exist already (use another name, or --replace to change them): ${taken.map((r) => r[0]).join(', ')}`);
  process.exit(1);
}
const q = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
for (const [file, col] of [['src/i18n/en.ts', 1], ['src/i18n/hi.ts', 2]]) {
  let s = fs.readFileSync(file, 'utf8');
  for (const r of rows) s = s.replace(new RegExp(`\\n  ${q(r[0]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: .*,\\n`), '\n');
  const add = rows.map((r) => `  ${q(r[0])}: ${q(r[col])},`).join('\n');
  s = s.replace(/\n};\s*$/, `\n${add}\n};\n`);
  fs.writeFileSync(file, s);
}
console.log(`${rows.length} keys`);
