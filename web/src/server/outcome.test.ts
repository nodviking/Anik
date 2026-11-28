import { beforeAll, describe, expect, it } from 'vitest';
import { seed } from './seed';
import { db } from './store';
import { saveStored } from './session';
import { outcome } from './api5';
import { records } from './api2';
import { buildDocx } from '../lib/docx';
import { buildExport, RECORD_COLS, maskNumber } from '../lib/exporter';
import * as A from './analytics';

const K = 'CR-2026-0142';
const as = (officerId: string) => saveStored({ sid: 'test-' + officerId, officerId, mfa: true, createdAt: Date.now() + 5.5 * 3600000 });
beforeAll(async () => { await seed(); }, 60000);

describe('storyboard', () => {
  it('uses verified findings only, in time order, with sources', async () => {
    as('RJ-CYB-2231');
    const d = await outcome.storyboard(K);
    expect(d.sentences.length).toBe(db.findings.filter((f) => f.caseId === K && f.status === 'Verified').length);
    expect(d.sentences.every((s) => s.cites.length > 0)).toBe(true);
    for (let i = 1; i < d.sentences.length; i++) expect(d.sentences[i].at).toBeGreaterThanOrEqual(d.sentences[i - 1].at);
  });
  it('keeps facts locked while wording changes', async () => {
    as('RJ-CYB-2231');
    const d = await outcome.storyboard(K);
    const s = d.sentences[0];
    await expect(outcome.saveSentence(K, s.id, s.original.replace(/\d+/, '999'))).rejects.toThrow(/figures/);
    await expect(outcome.saveSentence(K, s.id, `${s.original} The culprit.`)).rejects.toThrow(/guilt/);
    await outcome.saveSentence(K, s.id, `Records show that ${s.original.charAt(0).toLowerCase()}${s.original.slice(1)}`);
  });
});

describe('Court certificate (Sec. 63 BSA)', () => {
  it('rehashes originals and builds when they match', async () => {
    as('RJ-CYB-2231');
    const ids = db.files.filter((f) => f.caseId === K).map((f) => f.id);
    const r = await outcome.s63Build(K, ids);
    expect(r.checks.every((c) => c.ok)).toBe(true);
    expect(r.rows.length).toBeGreaterThan(0);
  });
  it('blocks the pack when an original was altered, and alerts the supervisor', async () => {
    as('RJ-CYB-2231');
    const f = db.files.find((x) => x.id === 'F-0004')!;
    const keep = f.bytes;
    f.bytes = new Uint8Array([...keep.slice(0, -2), 48, 10]);
    await expect(outcome.s63Build(K, ['F-0004'])).rejects.toThrow(/blocked/);
    expect(db.notifications.some((n) => n.to === 'RJ-CYB-1102' && /Hash mismatch on F-0004/.test(n.text))).toBe(true);
    f.bytes = keep;
  });
  it('refuses analysts and reviewers', async () => {
    as('RJ-LGL-0412');
    await expect(outcome.s63(K)).rejects.toThrow();
  });
});

describe('exports', () => {
  const rows = () => A.caseRecords(K).slice(0, 120);
  const meta = { caseId: K, filters: 'All rows', version: 3, officer: 'test', at: Date.UTC(2026, 10, 26, 14, 2), scope: 'current view' };
  it('names files by case, view, version and time', async () => {
    const b = await buildExport('csv', rows(), RECORD_COLS, meta, () => false);
    expect(b.name).toBe('CR-2026-0142_records_v3_20261126-1402.csv');
  });
  it.each(['csv', 'json', 'i2', 'pdf', 'xlsx', 'parquet'] as const)('%s keeps the row count and the locked source columns', async (fmt) => {
    const b = await buildExport(fmt, rows(), RECORD_COLS, meta, () => false);
    expect(b.rows).toBe(120);
    const bytes = new Uint8Array(await b.blob.arrayBuffer());
    if (fmt === 'csv' || fmt === 'i2') { const lines = new TextDecoder().decode(bytes).trim().split('\r\n'); expect(lines.length).toBe(121); }
    if (fmt === 'json') { const j = JSON.parse(new TextDecoder().decode(bytes)); expect(j.rows.length).toBe(120); expect(j.columns.slice(0, 2)).toEqual(['file_id', 'row_no']); }
    if (fmt === 'pdf') expect(new TextDecoder().decode(bytes.slice(0, 8))).toBe('%PDF-1.4');
    if (fmt === 'parquet') expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe('PAR1');
    if (fmt === 'xlsx') {
      const X = await import('xlsx');
      const wb = X.read(bytes, { type: 'array' });
      const data = X.utils.sheet_to_json<string[]>(wb.Sheets.Data, { header: 1 });
      expect(data.length).toBe(121);
      const head = X.utils.sheet_to_json<string[]>(wb.Sheets.Header, { header: 1 });
      expect(head.find((r) => /SHA-256/.test(r[0]))?.[1]).toBe(b.dataSha256);
    }
  });
  it('masked exports contain no unmasked bystander numbers', async () => {
    const known = new Set(A.subjectsOf(K).map((s) => s.number));
    const b = await buildExport('csv', rows(), RECORD_COLS, meta, (n) => !known.has(n));
    const text = new TextDecoder().decode(new Uint8Array(await b.blob.arrayBuffer()));
    for (const r of rows()) if (!known.has(r.b_party)) { expect(text).not.toContain(r.b_party.slice(3)); expect(text).toContain(maskNumber(r.b_party)); }
  });
  it('reviewers and auditors cannot export raw rows', async () => {
    as('RJ-LGL-0412'); await expect(records.exportPrepare(K)).rejects.toThrow(/cannot export/);
    as('RJ-AUD-0207'); await expect(records.exportPrepare(K)).rejects.toThrow();
  });
});

describe('docx', () => {
  it('is a zip with the three parts Word needs', () => {
    const b = buildDocx([{ kind: 'title', text: 'Test' }, { kind: 'table', rows: [['a', 'b']] }]);
    expect(String.fromCharCode(b[0], b[1])).toBe('PK');
    const txt = new TextDecoder().decode(b);
    expect(txt).toContain('[Content_Types].xml');
    expect(txt).toContain('word/document.xml');
  });
});

describe('severity', () => {
  it('suggests a level from a rule table with reasons', async () => {
    const { suggestSeverity } = await import('./severity');
    const k = db.cases.find((c) => c.id === 'CR-2026-0160')!;
    const s = suggestSeverity(k, { amount: 600000, threat: true });
    expect(s.level).toBe('S1');
    expect(s.reasons.join(' ')).toMatch(/Sextortion/);
  });
  it('an IO raising a case to S1 waits for a supervisor; every change is audited', async () => {
    const { severity } = await import('./api4');
    as('RJ-CYB-2231');
    const r = await severity.set(K, 'S1', 'Threat reported by complainant');
    expect(r.pending).toBe(true);
    expect(db.cases.find((c) => c.id === K)!.severity).toBe('S2');
    as('RJ-CYB-1102');
    await severity.decide(K, true, 'Agreed');
    expect(db.cases.find((c) => c.id === K)!.severity).toBe('S1');
    expect(db.audit.filter((e) => e.caseId === K && /severity\./.test(e.event)).length).toBeGreaterThanOrEqual(2);
  });
});
