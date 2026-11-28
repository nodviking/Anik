// Parser parity: the TypeScript and Python parsers read every PS03 operator file the same way: operator and request
// kind, record count, file hash, damaged flag, exact duplicate rows and a sample of normalised rows.
// Automatic intake runs the Python parser; Add evidence runs this one. They must agree.
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseOperatorFile, detect } from '../src/server/ps03/parse';

const ROOT = resolve(__dirname, '../..');
const PY = join(ROOT, 'backend/.venv/bin/python');
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.csv') ? [p] : []; });
const files = [...walk(join(ROOT, 'data/ps03/02_cdr')), ...walk(join(ROOT, 'data/ps03/05_tower_dump'))].sort();
const pad = (n: number) => String(n).padStart(2, '0');
const fmt = (ts: number) => { const d = new Date(ts); return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; };
const ten = (v: string) => (/^\+91\d{10}$/.test(v) ? v.slice(3) : v.toUpperCase());

describe.skipIf(!existsSync(PY))('PS03 parser parity, TypeScript and Python', () => {
  const py: { file: string; sha256: string; operator: string; request: string; rows: number; damaged: boolean; duplicates: number; sample: Record<string, unknown>[] }[] =
    JSON.parse(execFileSync(PY, ['-m', 'app.analytics.parity', ...files], { cwd: join(ROOT, 'backend'), maxBuffer: 1 << 26 }).toString());
  it('covers every operator file', () => expect(py.length).toBe(files.length));
  for (const [i, path] of files.entries()) {
    it(path.split('/').slice(-2).join('/'), () => {
      const bytes = readFileSync(path);
      const text = bytes.toString('utf8');
      const f = parseOperatorFile(text);
      const d = detect(text)!;
      const p = py[i];
      expect(createHash('sha256').update(bytes).digest('hex')).toBe(p.sha256);
      expect([d.operator, d.req]).toEqual([p.operator, p.request]);
      expect(f.rows.length).toBe(p.rows);
      expect(f.rows.some((r) => !!r.damaged)).toBe(p.damaged);
      const key = f.rows.map((r) => [r.target, r.other, r.dir, r.service, r.ts, r.dur, r.cell, r.imei].join('|'));
      expect(key.length - new Set(key).size).toBe(p.duplicates);
      const sample = [...f.rows.slice(0, 3), ...f.rows.slice(-1)].map((r) => ({
        target: ten(r.target), other: ten(r.other), out: r.dir === 'OUT', sms: r.service === 'SMS', ts: fmt(r.ts!), dur: r.dur, cell: r.cell ?? '', imei: r.imei,
      }));
      expect(sample).toEqual(p.sample);
    });
  }
});
