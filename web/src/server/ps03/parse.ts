// Parsers for the three real operator formats in the PS03 dataset: Airtel, Jio and Vodafone Idea (Vi),
// each by number, by IMEI and by cell (tower dump). Pure functions: text in, rows and file metadata out.
// Layouts follow data/ps03/_format_notes.md exactly.
import { ist } from '../../lib/format';

export type Operator = 'Airtel' | 'Jio' | 'Vodafone Idea';
export type RequestType = 'number' | 'imei' | 'cell';
export type PartyKind = 'number' | 'sender_id' | 'short_code' | 'other';
export interface PRow {
  rowNo: number; line: number; raw: string; target: string; other: string; partyKind: PartyKind; dir: 'IN' | 'OUT' | 'FWD';
  service: 'VOICE' | 'VIDEO' | 'SMS'; subtype?: string; ts: number | null; dur: number | null; cell: string | null; cellLast: string | null;
  bts: string; imei: string; imei14: string; imsi: string; lrn: string; lrnOperator: string; ip?: string; port?: string; damaged?: string;
}
export interface PFile {
  operator: Operator; req: RequestType; input: string; meta: Record<string, string>; subscriber?: Record<string, string>;
  damaged: boolean; damagedSigns: string[]; headerLine: number; rows: PRow[]; totalDeclared?: number;
}

/** CSV line splitter with double quotes. */
export function splitCsv(line: string): string[] {
  const out: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}
const unq = (v: string | undefined) => (v ?? '').trim().replace(/^'+|'+$/g, '').trim();
/** E.164 for numbers; sender IDs and short codes kept as text with their kind. */
export function party(v: string): { value: string; kind: PartyKind } {
  const s = unq(v);
  const d = s.replace(/\D/g, '');
  if (/E\+/i.test(s)) return { value: s, kind: 'other' };
  if (/^\d+$/.test(s)) {
    if (d.length === 12 && d.startsWith('91')) return { value: '+' + d, kind: 'number' };
    if (d.length === 10) return { value: '+91' + d, kind: 'number' };
    if (d.length === 11 && d.startsWith('0')) return { value: '+91' + d.slice(1), kind: 'number' };
    if (d.length <= 6) return { value: d, kind: 'short_code' };
    return { value: d, kind: 'other' };
  }
  if (/^[A-Z]{2}-[A-Z0-9]+(-[A-Z])?$/i.test(s)) return { value: s.toUpperCase(), kind: 'sender_id' };
  return { value: s, kind: s ? 'other' : 'other' };
}
const stamp = (d: string, t: string): number | null => {
  const m = unq(d).match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/), n = t.trim().match(/^(\d{2}):(\d{2}):(\d{2})$/);
  if (!m || !n) return null;
  const ts = ist(+m[3], +m[2], +m[1], +n[1], +n[2], +n[3]);
  return new Date(ts).getUTCDate() === +m[1] ? ts : null;
};
const cellOf = (v: string) => { const s = unq(v); return !s || s === '404-70--' || s === '---' || s === '-' ? null : s; };
const imeiOf = (v: string) => unq(v).replace(/\D/g, '');

export function detect(text: string): { operator: Operator; req: RequestType } | null {
  const head = text.slice(0, 3000);
  if (/^BHARTI AIRTEL LIMITED/.test(head)) return { operator: 'Airtel', req: /Call Details of CELL ID/.test(head) ? 'cell' : 'number' };
  if (/^Ticket Number :/.test(head)) {
    if (/Subscriber Name:/.test(head)) return { operator: 'Jio', req: 'number' };
    const input = unq(head.split('\n')[1]?.split(',')[1]);
    return { operator: 'Jio', req: /^\d{14,15}$/.test(input) ? 'imei' : 'cell' };
  }
  if (/Vodafone Idea Call Data Records/.test(head)) return { operator: 'Vodafone Idea', req: /IMEI : -/.test(head) ? 'imei' : /CELL ID : -/.test(head) ? 'cell' : 'number' };
  return null;
}

export function parseOperatorFile(text: string): PFile {
  const d = detect(text);
  if (!d) throw new Error('Not a supported operator format. Supported: Airtel, Jio and Vodafone Idea CDR, IMEI and cell exports.');
  const crlf = /\r\n/.test(text);
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const meta: Record<string, string> = {};
  const signs: string[] = [];
  if (crlf) signs.push('Windows line endings');
  const rows: PRow[] = [];
  let headerIdx = 0, input = '', subscriber: Record<string, string> | undefined, total: number | undefined;
  const push = (r: Omit<PRow, 'rowNo'>) => rows.push({ ...r, rowNo: rows.length + 1 });

  if (d.operator === 'Airtel') {
    const m = lines[4].match(/'([^']+)' from '([^']+)' to '([^']+)'/);
    input = m?.[1] || ''; meta['Date range'] = m ? `${m[2]} to ${m[3]}` : '';
    meta['Report'] = (lines.find((l) => /Report generated on/.test(l)) || '').replace(/.*Report generated on:\s*/, '');
    headerIdx = lines.findIndex((l) => l.startsWith('Target No,'));
    const cols = splitCsv(lines[headerIdx]);
    const ix = (n: string) => cols.indexOf(n);
    for (let i = headerIdx + 1; i < lines.length; i++) {
      const raw = lines[i]; const v = splitCsv(raw);
      if (v.length !== cols.length) continue;
      const ts = stamp(v[ix('Date')], v[ix('Time')]); if (ts == null) continue;
      const ct = unq(v[ix('Call Type')]).toUpperCase();
      const svc = unq(v[ix('Service Type')]).toUpperCase();
      const p = party(v[ix('B Party No')]);
      const imei = imeiOf(v[ix('IMEI')]);
      push({ line: i + 1, raw, target: party(v[ix('Target No')]).value, other: p.value, partyKind: p.kind,
        dir: ct === 'FOW' ? 'FWD' : /OUT|SMO/.test(ct) ? 'OUT' : 'IN', service: svc === 'SMS' ? 'SMS' : /VDO/.test(ct) ? 'VIDEO' : 'VOICE',
        ts, dur: svc === 'SMS' ? null : +v[ix('Dur(s)')] || 0, cell: cellOf(v[ix('First CGI')]), cellLast: cellOf(v[ix('Last CGI')]), bts: unq(v[ix('First CGI Lat/Long')]),
        imei, imei14: imei.slice(0, 14), imsi: imeiOf(v[ix('IMSI')]), lrn: unq(v[ix('LRN No')]).replace(/\.0$/, ''), lrnOperator: unq(v[ix('LRN TSP-LSA')]),
        ip: unq(v[ix('Vowifi First UE IP')]) || undefined, port: unq(v[ix('Port1')]) || undefined });
    }
  } else if (d.operator === 'Jio') {
    headerIdx = lines.findIndex((l) => l.startsWith('Target / A Party Number'));
    for (const l of lines.slice(0, headerIdx)) { const [k, ...rest] = splitCsv(l); if (k && k.includes(':')) meta[k.replace(/\s*:\s*$/, '').trim()] = unq(rest.join(',')); }
    input = meta['Input Value (MSISDN/B PARTY/IMEI/IMSI/CELL ID)'] || '';
    total = +meta['Total Records'] || undefined;
    if (meta['Subscriber Name']) subscriber = { Name: meta['Subscriber Name'], 'Father or husband name': meta['Father/Husband Name'], Address: meta['Local Address'], Circle: meta['Circle'], 'SIM activation date': meta['SIM Activation Date'], 'MSISDN or IMSI': meta['MSISDN/IMSI'] };
    const cols = splitCsv(lines[headerIdx]);
    const ix = (n: string) => cols.indexOf(n);
    for (let i = headerIdx + 1; i < lines.length; i++) {
      const raw = lines[i]; const v = splitCsv(raw);
      if (v.length !== cols.length) continue;
      const ts = stamp(v[ix('Call Date')], v[ix('Call Time')]); if (ts == null) continue;
      const ct = unq(v[ix('Call Type (In/Out)')]).toUpperCase();
      const svc = unq(v[ix('Service Type (Voice/SMS)')]).toUpperCase();
      const p = party(v[ix('B Party Number')]);
      const imei = imeiOf(v[ix('IMEI')]);
      push({ line: i + 1, raw, target: party(v[ix('Target / A Party Number')]).value, other: p.value, partyKind: p.kind,
        dir: ct === 'FRW' ? 'FWD' : ct === 'OUT' ? 'OUT' : 'IN', service: svc === 'A2P' || svc === 'P2P' ? 'SMS' : svc === 'VIDEO' ? 'VIDEO' : 'VOICE', subtype: svc === 'A2P' || svc === 'P2P' ? svc : undefined,
        ts, dur: v[ix('Call Duration')].trim() === '' ? null : +v[ix('Call Duration')], cell: cellOf(v[ix('First Cell ID')]), cellLast: cellOf(v[ix('Last Cell ID')]), bts: v[ix('First BTS Location-Address')].trim(),
        imei, imei14: imei.slice(0, 14), imsi: imeiOf(v[ix('IMSI')]), lrn: unq(v[ix('LRN Called No')]), lrnOperator: unq(v[ix('LRN Operator Name with LSA')]) });
    }
  } else {
    for (const l of lines.slice(0, 12)) { const m = l.match(/^(MSISDN|IMEI|CELL ID|Report Type|From Date|Till Date|Report Index|Report Date)\s*:\s*-?\s*(.*)$/); if (m) meta[m[1]] = m[2].replace(/,+$/, '').trim(); }
    input = meta['MSISDN'] || meta['IMEI'] || meta['CELL ID'] || '';
    headerIdx = lines.findIndex((l) => l.startsWith('Target /A PARTY'));
    const cols = splitCsv(lines[headerIdx]).map((c) => c.trim()).filter((c, k, a) => c || k < a.findIndex((x) => !x.trim()));
    const width = 24;
    if (lines.some((l) => /^-{255},*$/.test(l))) signs.push('dash lines cut to 255 characters');
    if (lines.some((l) => /,{3,}$/.test(l) && /^-/.test(l))) signs.push('trailing comma padding');
    const ix = (n: string) => cols.indexOf(n);
    for (let i = headerIdx + 1; i < lines.length; i++) {
      const raw = lines[i]; const v = splitCsv(raw).slice(0, width);
      if (v.length !== width || !/^\d{2}-\d{2}-\d{4}$/.test(v[ix('Call date')]?.trim() || '')) continue;
      const ts = stamp(v[ix('Call date')], v[ix('Call Initiation Time')]); if (ts == null) continue;
      const svc = unq(v[ix('Service Type')]).toUpperCase();
      const p = party(v[ix('B PARTY NUMBER')]);
      const imeiRaw = unq(v[ix('IMEI')]);
      const eplus = [v[ix('Target /A PARTY NUMBER')], v[ix('B PARTY NUMBER')], imeiRaw, v[ix('IMSI')], v[ix('First Cell Global Id')]].some((x) => /E\+/i.test(x || ''));
      const imei = /E\+/i.test(imeiRaw) ? '' : imeiOf(imeiRaw);
      push({ line: i + 1, raw, target: party(v[ix('Target /A PARTY NUMBER')]).value, other: p.value, partyKind: p.kind,
        dir: /^OUT/i.test(v[ix('CALL_TYPE')]) ? 'OUT' : 'IN', service: svc === 'SMS' ? 'SMS' : 'VOICE',
        ts, dur: svc === 'SMS' ? null : +v[ix('Call Duration')] || 0, cell: cellOf(v[ix('First Cell Global Id')]), cellLast: cellOf(v[ix('Last Cell Global Id')]), bts: v[ix('First BTS Location')].trim(),
        imei, imei14: imei.slice(0, 14), imsi: /E\+/i.test(v[ix('IMSI')]) ? '' : imeiOf(v[ix('IMSI')]), lrn: unq(v[ix('LRN- B Party Number')]).replace(/^-$/, ''), lrnOperator: unq(v[ix('Translation of LRN')]).replace(/^-$/, ''),
        ip: unq(v[ix('IP Address')]).replace(/^-$/, '') || undefined, port: unq(v[ix('Port No')]).replace(/^-$/, '') || undefined,
        damaged: eplus ? 'Number changed by a spreadsheet, digits lost' : undefined });
    }
    if (rows.some((r) => r.damaged)) signs.push('numbers in E+ notation');
  }
  const damaged = d.operator === 'Vodafone Idea' && signs.some((x) => /E\+|255|padding/.test(x));
  return { operator: d.operator, req: d.req, input, meta, subscriber, damaged, damagedSigns: signs, headerLine: headerIdx + 1, rows, totalDeclared: total };
}

/** Event key: caller, callee, start time and duration. The same call seen from both ends gives one key. */
export function eventKey(r: { target: string; other: string; dir: string; ts: number | null; dur: number | null; service: string }) {
  const [caller, callee] = r.dir === 'OUT' ? [r.target, r.other] : [r.other, r.target];
  return `${caller}|${callee}|${r.ts}|${r.dur ?? ''}|${r.service === 'SMS' ? 'S' : 'V'}`;
}
