// Export builder for Records and every table: CSV (UTF-8 with BOM), XLSX with a header sheet, PDF, JSON, Parquet and i2 link chart CSV.
// file_id and row_no are always included. Bystander numbers can be masked.
import { sha256Bytes, sha256Text } from './sha256';
import { fmtDateTime, fmtMsisdn } from './format';
import type { CallRecord } from '../server/types';

export type ExportFormat = 'csv' | 'xlsx' | 'pdf' | 'json' | 'parquet' | 'i2';
export const FORMATS: { key: ExportFormat; label: string; hint: string }[] = [
  { key: 'csv', label: 'CSV', hint: 'UTF-8 with BOM, opens in Excel' },
  { key: 'xlsx', label: 'Excel workbook', hint: 'Data sheet plus a header sheet with the data hash' },
  { key: 'pdf', label: 'PDF', hint: 'Landscape table with page headers and row references' },
  { key: 'json', label: 'JSON', hint: 'Records plus export metadata' },
  { key: 'parquet', label: 'Parquet', hint: 'For analysts' },
  { key: 'i2', label: 'i2 link chart CSV', hint: 'Analyst’s Notebook compatible links' },
];

export interface ExportCol { key: string; label: string; get: (r: CallRecord) => string | number; number?: boolean; locked?: boolean }
export const RECORD_COLS: ExportCol[] = [
  { key: 'file_id', label: 'file_id', get: (r) => r.file_id, locked: true },
  { key: 'row_no', label: 'row_no', get: (r) => r.row_no, locked: true },
  { key: 'record_id', label: 'Record', get: (r) => r.record_id },
  { key: 'subject', label: 'Subject', get: (r) => r.subject },
  { key: 'time', label: 'Time IST +05:30', get: (r) => fmtDateTime(r.start_ts, true) },
  { key: 'type', label: 'Type', get: (r) => r.call_type },
  { key: 'a_party', label: 'Subject number', get: (r) => r.a_party, number: true },
  { key: 'b_party', label: 'Other number', get: (r) => r.b_party, number: true },
  { key: 'duration', label: 'Duration s', get: (r) => r.duration_s },
  { key: 'cell', label: 'Cell ID', get: (r) => r.cell_first },
  { key: 'imei', label: 'IMEI', get: (r) => r.imei },
  { key: 'imsi', label: 'IMSI', get: (r) => r.imsi || '' },
];

export function maskNumber(n: string): string {
  const d = n.replace(/\D/g, '').slice(-10);
  if (d.length < 10) return n;
  return `+91 ${d.slice(0, 2)}xxx xx${d.slice(7)}`;
}

export interface ExportMeta { caseId: string; filters: string; version: number; officer: string; at: number; scope: string }
export interface Built { blob: Blob; name: string; sha256: string; rows: number; dataSha256: string }

const stamp = (at: number) => { const d = new Date(at); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}`; };
export const exportName = (m: ExportMeta, what: string, ext: string) => `${m.caseId}_${what}_v${m.version}_${stamp(m.at)}.${ext}`;
const csvCell = (v: unknown) => { const s = String(v ?? ''); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export async function buildExport(format: ExportFormat, rows: CallRecord[], cols: ExportCol[], meta: ExportMeta, mask: (n: string) => boolean): Promise<Built> {
  const value = (c: ExportCol, r: CallRecord) => { const v = c.get(r); return c.number && typeof v === 'string' ? (mask(v) ? maskNumber(v) : fmtMsisdn(v)) : v; };
  const table = rows.map((r) => cols.map((c) => value(c, r)));
  const header = cols.map((c) => c.label);
  const dataCsv = [header, ...table].map((r) => r.map(csvCell).join(',')).join('\r\n');
  const dataSha256 = sha256Text(dataCsv);
  const metaLines: [string, string][] = [['Case', meta.caseId], ['Filters', meta.filters], ['Scope', meta.scope], ['Dataset version', String(meta.version)], ['Exported at (IST)', fmtDateTime(meta.at, true)], ['Officer', meta.officer], ['Rows', String(rows.length)], ['SHA-256 of data sheet (CSV form)', dataSha256]];
  let bytes: Uint8Array, mime: string, ext: string;
  if (format === 'csv') {
    bytes = new TextEncoder().encode('﻿' + dataCsv + '\r\n'); mime = 'text/csv'; ext = 'csv';
  } else if (format === 'json') {
    bytes = new TextEncoder().encode(JSON.stringify({ meta: Object.fromEntries(metaLines), columns: header, rows: table }, null, 2)); mime = 'application/json'; ext = 'json';
  } else if (format === 'xlsx') {
    const X = await import('xlsx');
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['Field', 'Value'], ...metaLines]), 'Header');
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([header, ...table]), 'Data');
    bytes = new Uint8Array(X.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer); mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'; ext = 'xlsx';
  } else if (format === 'parquet') {
    const { parquetWriteBuffer } = await import('hyparquet-writer');
    const buf = parquetWriteBuffer({ columnData: cols.map((c, i) => ({ name: c.key, data: table.map((r) => (typeof r[i] === 'number' ? r[i] : String(r[i] ?? ''))), type: table.every((r) => typeof r[i] === 'number') ? 'DOUBLE' as const : 'STRING' as const })) });
    bytes = new Uint8Array(buf); mime = 'application/vnd.apache.parquet'; ext = 'parquet';
  } else if (format === 'i2') {
    const lines = [['Entity1 Type', 'Entity1 ID', 'Link Type', 'Entity2 Type', 'Entity2 ID', 'Date', 'Time', 'Duration s', 'Direction', 'Cell ID', 'Source'].join(',')];
    for (const r of rows) {
      const a = mask(r.a_party) ? maskNumber(r.a_party) : r.a_party, b = mask(r.b_party) ? maskNumber(r.b_party) : r.b_party;
      const [d, t] = fmtDateTime(r.start_ts, true).split(' ');
      lines.push(['Telephone', a, r.call_type.startsWith('SMS') ? 'SMS' : 'Call', 'Telephone', b, d, t, r.duration_s, /O$/.test(r.call_type) || r.call_type === 'MO' ? 'Out' : 'In', r.cell_first, `${r.file_id} : ${r.row_no}`].map(csvCell).join(','));
    }
    bytes = new TextEncoder().encode('﻿' + lines.join('\r\n') + '\r\n'); mime = 'text/csv'; ext = 'csv';
  } else {
    bytes = pdfTable(header, table.map((r) => r.map((v) => String(v ?? ''))), meta, dataSha256); mime = 'application/pdf'; ext = 'pdf';
  }
  const name = exportName(meta, format === 'i2' ? 'records_i2' : 'records', ext);
  return { blob: new Blob([bytes as BlobPart], { type: mime }), name, sha256: sha256Bytes(bytes), rows: rows.length, dataSha256 };
}

/** Minimal PDF writer: A4 landscape, Helvetica, page header with case and filters, footer with page number. */
export function pdfTable(header: string[], rows: string[][], meta: ExportMeta, dataSha: string): Uint8Array {
  const W = 842, H = 595, M = 28, lh = 10.5, fs = 7;
  const perPage = Math.floor((H - 2 * M - 46) / lh);
  const pages = Math.max(1, Math.ceil(rows.length / perPage));
  const widths = header.map((h, i) => Math.max(h.length, ...rows.slice(0, 400).map((r) => (r[i] || '').length)));
  const total = widths.reduce((a, b) => a + b, 0) || 1;
  const xs: number[] = []; let x = M; for (const w of widths) { xs.push(x); x += ((W - 2 * M) * w) / total; }
  const esc = (s: string) => s.replace(/[^\x20-\x7e]/g, '?').replace(/([\\()])/g, '\\$1');
  const text = (tx: number, ty: number, s: string, size = fs, bold = false) => `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${tx.toFixed(1)} ${ty.toFixed(1)} Td (${esc(s)}) Tj ET`;
  const objs: string[] = [];
  const add = (s: string) => { objs.push(s); return objs.length; };
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');
  const pageIds: number[] = [];
  const pagesId = objs.length + 1 + pages * 2;
  for (let p = 0; p < pages; p++) {
    const ops: string[] = [];
    ops.push(text(M, H - M, `TRINETRA records export, case ${meta.caseId}, dataset version ${meta.version}`, 9, true));
    ops.push(text(M, H - M - 12, `Filters: ${meta.filters}. Scope: ${meta.scope}.`.slice(0, 180), 7));
    let y = H - M - 34;
    header.forEach((h, i) => ops.push(text(xs[i], y, h, fs, true)));
    ops.push(`${M} ${y - 3} m ${W - M} ${y - 3} l 0.5 w S`);
    for (const r of rows.slice(p * perPage, (p + 1) * perPage)) { y -= lh; r.forEach((v, i) => ops.push(text(xs[i], y, v.slice(0, Math.max(4, Math.floor(widths[i] * 1.1))), fs))); }
    ops.push(text(M, M - 12, `Exported ${fmtDateTime(meta.at)} IST by ${meta.officer}. Every row keeps file_id and row_no. Data SHA-256 ${dataSha.slice(0, 16)}`, 6.5));
    ops.push(text(W - M - 60, M - 12, `Page ${p + 1} of ${pages}`, 6.5));
    const stream = ops.join('\n');
    const cid = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    pageIds.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${cid} 0 R >>`));
  }
  add(`<< /Type /Pages /Kids [${pageIds.map((i) => `${i} 0 R`).join(' ')}] /Count ${pages} >>`);
  const catalog = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  let out = '%PDF-1.4\n';
  const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}
