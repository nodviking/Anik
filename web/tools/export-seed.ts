// Writes the synthetic operator files and tower list to backend/data so the Python services read the same evidence.
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { buildSampleFiles, LOGINS, N } from '../src/server/seedFiles';

const out = join(process.cwd(), '..', 'backend', 'data');
mkdirSync(out, { recursive: true });
const files = await buildSampleFiles();
for (const f of files) writeFileSync(join(out, f.name), f.bytes);
writeFileSync(join(out, 'manifest.json'), JSON.stringify({ case: 'CR-2026-0142', subjects: { A: N.A, B: N.B, C: N.C, D: N.D, E: N.E }, shared: N.SHARED, logins: LOGINS.map((l) => ({ line: l.line, ip: l.ip, port: l.port, ist: l.ist })), files: files.map((f) => ({ name: f.name, caseId: f.caseId, note: f.note })) }, null, 2));
console.log(`wrote ${files.length} files to ${out}`);
