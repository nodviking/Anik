// Ingestion pipeline, PDF Chapter 36.
// 1 receive and hash, 2 store original, 3 detect, 4 map, 5 normalise, 6 quality checks, 7 write record version.
import { db, getCase, nextId, touchData } from './store';
import { audit } from './audit';
import { sha256Bytes } from '../lib/sha256';
import { toE164, ist, luhnOk, fmtDate } from '../lib/format';
import type { CallRecord, CallType, EvidenceFile, FileType, Flag, IpdrSession, Mapping, OperatorFormat, Provenance, Subject } from './types';

export class IngestError extends Error { constructor(public code: string, message: string) { super(message); } }

type XlsxMod = typeof import('xlsx');
let XLSX: XlsxMod | null = null;
export async function loadXlsx() { if (!XLSX) XLSX = await import('xlsx'); return XLSX; }

export interface Table { header: string[]; rows: string[][]; rawLines: string[]; delimiter: string; kind: 'csv' | 'xlsx' }

const norm = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

function splitCsvLine(line: string, d: string): string[] {
  const out: string[] = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === d) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

export function isXlsx(bytes: Uint8Array) { return bytes[0] === 0x50 && bytes[1] === 0x4b; }
export function isExecutable(bytes: Uint8Array, name: string) {
  return (bytes[0] === 0x4d && bytes[1] === 0x5a) || /\.(exe|bat|cmd|ps1|js|vbs|msi|xlsm|docm|scr|dll)$/i.test(name);
}

export function parseTable(bytes: Uint8Array, name: string): Table {
  if (isXlsx(bytes)) {
    if (!XLSX) throw new IngestError('xlsx', 'Spreadsheet reader not loaded.');
    const wb = XLSX.read(bytes, { type: 'array', raw: true, cellDates: false });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const aoa = XLSX.utils.sheet_to_json<(string | number)[]>(ws, { header: 1, raw: true, defval: '' });
    const all = aoa.map((r) => r.map((c) => String(c)));
    const header = all[0] || [];
    const rows = all.slice(1).filter((r) => r.some((c) => c !== ''));
    return { header, rows, rawLines: [header.join('\t'), ...rows.map((r) => r.join('\t'))], delimiter: 'tab (spreadsheet cells)', kind: 'xlsx' };
  }
  let text = new TextDecoder('utf-8').decode(bytes);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  const first = lines[0] || '';
  const delims = [',', ';', '\t', '|'];
  const d = delims.map((x) => [x, first.split(x).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const header = splitCsvLine(first, d);
  const rows = lines.slice(1).map((l) => splitCsvLine(l, d));
  return { header, rows, rawLines: lines, delimiter: d === '\t' ? 'tab' : d, kind: 'csv' };
  void name;
}

export function fingerprint(header: string[]) { return header.map(norm); }

export function matchFormat(header: string[]): { format?: OperatorFormat; score: number } {
  const fp = fingerprint(header);
  let best: { format?: OperatorFormat; score: number } = { score: 0 };
  for (const f of db.formats) {
    if (f.status !== 'Approved') continue;
    const a = new Set(fp), b = new Set(f.fingerprint);
    const inter = [...a].filter((x) => b.has(x)).length;
    const orderBonus = fp.every((x, i) => f.fingerprint[i] === x) ? 0.02 : 0;
    const score = Math.min(1, inter / Math.max(a.size, b.size) + orderBonus);
    if (score > best.score) best = { format: f, score };
  }
  return best;
}

export function guessType(header: string[]): FileType {
  const fp = fingerprint(header).join(' ');
  if (/public_ip|dest_ip|ipdr/.test(fp)) return 'IPDR';
  if (/lat/.test(fp) && /lon/.test(fp)) return 'Tower list';
  if (/call|dur|cell|imei|party|calling|called|\ba_no\b|\bb_no\b|lac|handset|secs/.test(fp)) return 'CDR';
  if (/subscriber|address|name/.test(fp)) return 'Subscriber details';
  return 'Other';
}

export const CDR_FIELDS: Record<string, string> = {
  calling_no: 'Calling number (A-party)', called_no: 'Called number (B-party)', target_no: 'Target number', other_party: 'Other party',
  datetime: 'Start date and time', date: 'Start date', time: 'Start time', duration: 'Duration in seconds', call_type: 'Call type',
  cell_first: 'First cell ID', cell_last: 'Last cell ID', imei: 'IMEI (handset)', imsi: 'IMSI (SIM)', roaming: 'Roaming circle', not_needed: 'Not needed',
};
export const IPDR_FIELDS: Record<string, string> = {
  msisdn: 'Subscriber number', imsi: 'IMSI (SIM)', public_ip: 'Public IP', public_port: 'Public port', private_ip: 'Private IP', dest_ip: 'Destination IP',
  dest_port: 'Destination port', start: 'Session start', end: 'Session end', bytes_up: 'Bytes up', bytes_down: 'Bytes down', cell: 'Cell ID',
  imei: 'IMEI (handset)', port_start: 'Public port block start', port_end: 'Public port block end', start_utc: 'Session start (UTC)', end_utc: 'Session end (UTC)', proto: 'Protocol', not_needed: 'Not needed',
};
export const TOWER_FIELDS: Record<string, string> = { cell_id: 'Cell ID', operator: 'Operator', lat: 'Latitude', lon: 'Longitude', azimuth: 'Azimuth', beamwidth: 'Beamwidth', area: 'Area name', radius: 'Approximate radius (m)', not_needed: 'Not needed' };
export const REQUIRED_CDR = ['b_party', 'start', 'call_type'];

/** Proposes a mapping from header words when no saved format matches. */
export function proposeMapping(header: string[], type: FileType): Mapping {
  const m: Mapping = {};
  for (const h of header) {
    const n = norm(h);
    let f = 'not_needed';
    if (type === 'CDR') {
      if (/calling|a_party|^a_no|^a_num|caller/.test(n)) f = 'calling_no';
      else if (/called|b_party|^b_no|^b_num/.test(n)) f = 'called_no';
      else if (/target|msisdn/.test(n)) f = 'target_no';
      else if (/other|party/.test(n)) f = 'other_party';
      else if (/date_time|datetime|timestamp/.test(n)) f = 'datetime';
      else if (/date|^dt$/.test(n)) f = 'date';
      else if (/time|^tm$/.test(n)) f = 'time';
      else if (/dur|^secs?$|seconds/.test(n)) f = 'duration';
      else if (/type|^dir$|direction/.test(n)) f = 'call_type';
      else if (/last_cell/.test(n)) f = 'cell_last';
      else if (/cell|lac|cgi/.test(n)) f = 'cell_first';
      else if (/imei|handset/.test(n)) f = 'imei';
      else if (/imsi|^sim$/.test(n)) f = 'imsi';
      else if (/roam|circle/.test(n)) f = 'roaming';
    } else if (type === 'IPDR') {
      for (const k of Object.keys(IPDR_FIELDS)) if (n.includes(k.replace('_', ''))) f = k;
      if (/msisdn|mobile/.test(n)) f = 'msisdn';
      if (/public_ip/.test(n)) f = 'public_ip';
      if (/public_port/.test(n)) f = 'public_port';
      if (/private_ip/.test(n)) f = 'private_ip';
      if (/dest_ip/.test(n)) f = 'dest_ip';
      if (/dest_port/.test(n)) f = 'dest_port';
      if (/start/.test(n)) f = 'start';
      if (/end/.test(n)) f = 'end';
      if (/up/.test(n) && /byte/.test(n)) f = 'bytes_up';
      if (/down/.test(n) && /byte/.test(n)) f = 'bytes_down';
      if (/cell/.test(n)) f = 'cell';
      if (/imsi/.test(n)) f = 'imsi';
    } else if (type === 'Tower list') {
      if (/cell/.test(n)) f = 'cell_id'; else if (/oper/.test(n)) f = 'operator'; else if (/^lat/.test(n)) f = 'lat'; else if (/^lon|lng/.test(n)) f = 'lon';
      else if (/azi/.test(n)) f = 'azimuth'; else if (/beam/.test(n)) f = 'beamwidth'; else if (/radius|range/.test(n)) f = 'radius'; else if (/area|name|loc/.test(n)) f = 'area';
    }
    m[h] = f;
  }
  return m;
}

export type DateOrder = 'DMY' | 'MDY' | 'YMD';

export function parseStamp(datePart: string, timePart: string | undefined, order: DateOrder): number | null {
  const s = (datePart + ' ' + (timePart || '')).trim();
  const nums = s.match(/\d+/g)?.map(Number) || [];
  if (nums.length < 3) return null;
  let y: number, mo: number, d: number;
  if (order === 'YMD') [y, mo, d] = nums; else if (order === 'DMY') [d, mo, y] = nums; else [mo, d, y] = nums;
  if (y < 100) y += 2000;
  const h = nums[3] || 0, mi = nums[4] || 0, sec = nums[5] || 0;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || sec > 59) return null;
  const ts = ist(y, mo, d, h, mi, sec);
  const chk = new Date(ts);
  if (chk.getUTCDate() !== d || chk.getUTCMonth() + 1 !== mo) return null;
  return ts;
}

/** Looks at date values and says which readings are possible. */
export function dateReadings(values: string[]): DateOrder[] {
  let firstOver12 = false, secondOver12 = false, yearFirst = false;
  for (const v of values.slice(0, 400)) {
    const n = v.match(/\d+/g)?.map(Number) || [];
    if (n.length < 3) continue;
    if (String(n[0]).length === 4) { yearFirst = true; break; }
    if (n[0] > 12) firstOver12 = true;
    if (n[1] > 12) secondOver12 = true;
  }
  if (yearFirst) return ['YMD'];
  if (firstOver12 && !secondOver12) return ['DMY'];
  if (secondOver12 && !firstOver12) return ['MDY'];
  return ['DMY', 'MDY'];
}

export function mapCallType(v: string, table: Record<string, CallType>): CallType | null {
  if (table[v]) return table[v];
  const n = v.toLowerCase().replace(/[^a-z]/g, '');
  if (/smsmo|smsout|smso$|outgoingsms/.test(n)) return 'SMS-O';
  if (/smsmt|smsin|smst$|incomingsms/.test(n)) return 'SMS-T';
  if (/^moc?$|outgoing|^out|^o$/.test(n)) return 'MO';
  if (/^mtc?$|incoming|^in|^i$/.test(n)) return 'MT';
  return null;
}

/** Short name a file is cited by in prose: operator, then subject or request type (airtel_S1, jio_imei, vi_dump). */
function shortName(f: EvidenceFile): string {
  if (f.type === 'IPDR') return 'ipdr' + (f.subject ? '_' + f.subject : '');
  if (f.type === 'Tower list') return 'towers';
  if (f.type === 'Image') return 'image';
  const op = /airtel/i.test(f.operator) ? 'airtel' : /jio/i.test(f.operator) ? 'jio' : /vodafone|\bvi\b|idea/i.test(f.operator) ? 'vi' : /bsnl/i.test(f.operator) ? 'bsnl' : (/operator\s*([a-z])/i.exec(f.operator)?.[1] ? `op${/operator\s*([a-z])/i.exec(f.operator)![1].toUpperCase()}` : 'file');
  const what = f.type === 'Tower dump' ? 'dump' : f.subject || (f.req && f.req !== 'number' ? f.req : '');
  return what ? `${op}_${what}` : op;
}
export const citeName = (fileId: string) => { const f = db.files.find((x) => x.id === fileId); return f ? shortName(f) : fileId; };

export interface ReceiveInput { caseId: string; name: string; bytes: Uint8Array; clientHash: string; provenance: Provenance; officer: string; typeOverride?: FileType; duplicateReason?: string; route?: string; fileId?: string }

/** Steps 1 to 3. Returns the stored file in status Needs mapping or ready to map. */
export function receive(inp: ReceiveInput): EvidenceFile {
  const c = getCase(inp.caseId);
  if (!c) throw new IngestError('no_case', 'Case not found.');
  if (!db.authorities.some((a) => a.caseId === c.id)) throw new IngestError('no_authority', 'Add the legal authority for this case before adding files.');
  if (isExecutable(inp.bytes, inp.name)) throw new IngestError('executable', 'Executable files and files with macros are not accepted.');
  const serverHash = sha256Bytes(inp.bytes);
  if (serverHash !== inp.clientHash) throw new IngestError('hash_mismatch', 'The file changed during transfer. Please try again.');
  const dup = db.files.find((f) => f.caseId === c.id && f.sha256 === serverHash && f.status !== 'Superseded');
  if (dup && !inp.duplicateReason) {
    audit({ officer: inp.officer, caseId: c.id, route: 'D2', event: 'evidence.duplicate_skipped', object: inp.name, detail: `same SHA-256 as ${dup.id}` });
    throw new IngestError('duplicate', `This file is identical to ${dup.name} added on ${fmtDate(dup.uploadedAt)} (same SHA-256). It was not added again.`);
  }
  const ps03 = receivePs03Hook?.(inp, c, serverHash);
  if (ps03) return ps03;
  const table = parseTable(inp.bytes, inp.name);
  const match = matchFormat(table.header);
  const type = inp.typeOverride || (match.format && match.score >= 0.9 ? match.format.recordType : guessType(table.header));
  const num = inp.fileId ? parseInt(inp.fileId.slice(2), 10) : (db.counters['F'] || 0) + 1;
  db.counters['F'] = Math.max(db.counters['F'] || 0, num);
  const id = `F-${String(num).padStart(4, '0')}`;
  const f: EvidenceFile = {
    id, caseId: c.id, name: inp.name, size: inp.bytes.length, sha256: serverHash, clientSha256: inp.clientHash, type,
    operator: match.format && match.score >= 0.6 ? match.format.operator : /operator\s*x/i.test(inp.name) || /operatorX/i.test(inp.name) ? 'Operator X' : /operatorY/i.test(inp.name) ? 'Operator Y' : 'Unknown',
    formatId: match.format && match.score >= 0.9 ? match.format.id : undefined, formatMatch: match.format ? { name: match.format.name, score: match.score } : undefined,
    status: 'Needs mapping', uploadedBy: inp.officer, uploadedAt: nowFn(), provenance: inp.provenance, header: table.header, rawLines: table.rawLines,
    rowsTotal: table.rows.length, rowsClean: 0, issues: {}, bytes: inp.bytes, delimiter: table.delimiter, mappingVersion: 0,
    custody: [
      { at: inp.provenance.receivedOn, by: inp.officer, what: `Received from ${inp.provenance.sender} by ${inp.provenance.medium}`, hashOk: true },
      { at: nowFn(), by: inp.officer, what: 'Uploaded to unit server', hashOk: true },
      { at: nowFn(), by: 'System', what: `Hash verified: browser and server SHA-256 match (${serverHash.slice(0, 10)})`, hashOk: true },
    ],
  };
  if (dup) f.custody.push({ at: nowFn(), by: inp.officer, what: `Added again although identical to ${dup.id}`, hashOk: true, note: inp.duplicateReason });
  db.files.push(f);
  audit({ officer: inp.officer, caseId: c.id, route: inp.route || 'D2', event: 'evidence.uploaded', object: f.id, detail: f.name });
  audit({ officer: inp.officer, caseId: c.id, route: inp.route || 'D2', event: 'evidence.hash.recorded', object: f.id, detail: serverHash });
  if (f.formatId) {
    const fmt = db.formats.find((x) => x.id === f.formatId)!;
    f.mapping = { ...fmt.mapping };
    f.dateFormat = fmt.dateFormat;
  } else {
    f.mapping = proposeMapping(table.header, type);
  }
  return f;
}

/** Operator export importer (server/ps03/ingest.ts) registers here, avoiding an import cycle. */
let receivePs03Hook: ((inp: ReceiveInput, c: NonNullable<ReturnType<typeof getCase>>, hash: string) => EvidenceFile | null) | null = null;
export function onReceive(h: typeof receivePs03Hook) { receivePs03Hook = h; }
export function bumpVersion(caseId: string, officer: string, reason: string) {
  touchData();
  const c = getCase(caseId)!; c.datasetVersion++;
  db.versions.push({ caseId, n: c.datasetVersion, at: nowFn(), by: officer, reason, records: db.records.filter((r) => r.case_id === caseId).length });
  versionHooks.forEach((h) => h(caseId));
}
export const ingestNow = () => nowFn();
const versionHooks: ((caseId: string) => void)[] = [];
/** Called after every new dataset version: analyses rerun, co-movement alerts and Lead Hunter refresh. */
export function onDatasetVersion(h: (caseId: string) => void) { versionHooks.push(h); }

let nowFn: () => number = () => Date.now() + 5.5 * 3600000;
export function setIngestClock(fn: () => number) { nowFn = fn; }

function nextLetter(caseId: string): string {
  const used = db.subjects.filter((s) => s.caseId === caseId).map((s) => s.letter);
  for (const l of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (!used.includes(l)) return l;
  return 'Z';
}

export function ensureSubject(caseId: string, number: string, label?: string): Subject {
  let s = db.subjects.find((x) => x.caseId === caseId && x.number === number);
  if (!s) {
    const letter = nextLetter(caseId);
    s = { caseId, letter, number, label: label || 'Target number, records obtained', addedAt: nowFn(), labelHistory: [] };
    db.subjects.push(s);
  }
  return s;
}

/** Finds the target number of a CDR from the mapping. */
export function detectTarget(table: { header: string[]; rows: string[][] }, mapping: Mapping): string | null {
  const idx = (f: string) => table.header.findIndex((h) => mapping[h] === f);
  const t = idx('target_no');
  const counts = new Map<string, number>();
  const bump = (v: string) => { const e = toE164(v); if (e) counts.set(e, (counts.get(e) || 0) + 1); };
  for (const r of table.rows.slice(0, 500)) {
    if (t >= 0) bump(r[t]);
    else { const a = idx('calling_no'), b = idx('called_no'); if (a >= 0) bump(r[a]); if (b >= 0) bump(r[b]); }
  }
  return [...counts.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] || null;
}

export interface ApplyInput { fileId: string; mapping: Mapping; dateOrder: DateOrder; target?: string; officer: string; route?: string }

/** Steps 4 to 7 for CDR, IPDR and tower files. */
export function applyMapping(inp: ApplyInput): EvidenceFile {
  const f = db.files.find((x) => x.id === inp.fileId)!;
  const c = getCase(f.caseId)!;
  const table = parseTable(f.bytes, f.name);
  f.mapping = { ...inp.mapping };
  f.dateFormat = inp.dateOrder;
  f.mappingVersion++;
  const col = (name: string) => table.header.findIndex((h) => inp.mapping[h] === name);
  const auth = db.authorities.find((a) => a.id === f.provenance.authorityId) || db.authorities.find((a) => a.caseId === c.id)!;
  const issues: Record<string, number> = {};
  const bump = (k: string) => (issues[k] = (issues[k] || 0) + 1);
  const fileNum = parseInt(f.id.slice(2), 10);

  if (f.type === 'Tower list') {
    const ci = col('cell_id'), op = col('operator'), la = col('lat'), lo = col('lon'), az = col('azimuth'), bw = col('beamwidth'), ar = col('area'), ra = col('radius');
    let n = 0;
    table.rows.forEach((r) => {
      const id = r[ci]?.trim();
      if (!id) { bump('missing_field'); return; }
      const existing = db.towers.find((t) => t.cell_id === id);
      const t = { cell_id: id, operator: r[op] || '', lat: +r[la], lon: +r[lo], azimuth: +(r[az] || 0), beamwidth: +(r[bw] || 65), radius: ra >= 0 && +r[ra] > 0 ? +r[ra] : undefined, area: r[ar] || id, source_import: `${f.id} ${f.name}`, valid_from: nowFn(), history: existing ? [...existing.history, { at: nowFn(), by: inp.officer, reason: `Imported in ${f.id}`, before: `${existing.lat}, ${existing.lon}` }] : [] };
      if (existing) Object.assign(existing, t); else db.towers.push(t);
      n++;
    });
    f.rowsClean = n; f.issues = issues; f.status = Object.keys(issues).length ? 'Ready with warnings' : 'Ready';
  } else if (f.type === 'IPDR') {
    db.sessions = db.sessions.filter((s) => s.file_id !== f.id);
    const g = (r: string[], k: string) => { const i = col(k); return i >= 0 ? r[i] : ''; };
    const out: IpdrSession[] = [];
    table.rows.forEach((r, i) => {
      const msisdn = toE164(g(r, 'msisdn')) || '';
      const utc = col('start_utc') >= 0;
      const shift = utc ? 5.5 * 3600000 : 0;
      const st0 = parseStamp(g(r, utc ? 'start_utc' : 'start'), undefined, inp.dateOrder), en0 = parseStamp(g(r, utc ? 'end_utc' : 'end'), undefined, inp.dateOrder);
      const st = st0 == null ? null : st0 + shift, en = en0 == null ? null : en0 + shift;
      const ps = +g(r, 'port_start') || 0, pe = +g(r, 'port_end') || 0;
      const flags: Flag[] = [];
      if (st == null) { flags.push('invalid_date'); bump('invalid_date'); }
      if (st != null && (st < auth.scope.from || st > auth.scope.to)) { flags.push('out_of_scope'); bump('out_of_scope'); }
      const dest = g(r, 'dest_ip');
      const hint = db.ipRanges.find((x) => dest.startsWith(x.prefix))?.label || '';
      const subj = msisdn ? db.subjects.find((s) => s.caseId === c.id && s.number === msisdn) : undefined;
      out.push({
        session_id: `S-${fileNum}${String(i + 2).padStart(4, '0')}`, file_id: f.id, row_no: i + 2, row_text: table.rawLines[i + 1], msisdn, imsi: g(r, 'imsi'),
        public_ip: g(r, 'public_ip'), public_port: +g(r, 'public_port') || ps, port_start: ps || undefined, port_end: pe || undefined, imei: g(r, 'imei') || undefined, proto: g(r, 'proto') || undefined, utc: utc || undefined,
        private_ip: g(r, 'private_ip'), dest_ip: dest, dest_port: +g(r, 'dest_port'),
        start_ts: st ?? 0, end_ts: en ?? st ?? 0, bytes_up: +g(r, 'bytes_up'), bytes_down: +g(r, 'bytes_down'), cell: g(r, 'cell'), service_hint: hint, subject: subj?.letter, flags,
      });
    });
    db.sessions.push(...out);
    f.subject = out.find((s) => s.subject)?.subject;
    f.targetNumber = out[0]?.msisdn;
    f.rowsClean = out.filter((s) => !s.flags.includes('invalid_date')).length;
    f.issues = issues; f.status = Object.keys(issues).length ? 'Ready with warnings' : 'Ready';
    const ts = out.filter((s) => s.start_ts).map((s) => s.start_ts);
    f.coverage = coverageOf(ts);
  } else {
    const target = inp.target || detectTarget(table, inp.mapping);
    if (!target) throw new IngestError('no_target', 'The target number could not be found. Choose it below.');
    const subj = ensureSubject(c.id, target);
    f.subject = subj.letter; f.targetNumber = target;
    db.records = db.records.filter((r) => r.file_id !== f.id);
    const fmt = f.formatId ? db.formats.find((x) => x.id === f.formatId) : undefined;
    const ctTable = fmt?.callTypes || {};
    const towerSet = new Set(db.towers.map((t) => t.cell_id));
    const seen = new Set<string>();
    const recs: CallRecord[] = [];
    table.rows.forEach((r, i) => {
      const g = (k: string) => { const j = col(k); return j >= 0 ? (r[j] ?? '').trim() : ''; };
      const flags: Flag[] = [];
      const raw = table.rawLines[i + 1];
      if (seen.has(raw)) { flags.push('duplicate'); bump('duplicate'); }
      seen.add(raw);
      let ts: number | null;
      let rawDate: string;
      if (col('datetime') >= 0) { rawDate = g('datetime'); ts = parseStamp(rawDate, undefined, inp.dateOrder); }
      else { rawDate = g('date') + ' ' + g('time'); ts = parseStamp(g('date'), g('time'), inp.dateOrder); }
      if (ts == null) { flags.push('invalid_date'); bump('invalid_date'); }
      let type = mapCallType(g('call_type'), ctTable) || 'MO';
      let other: string | null;
      if (col('target_no') >= 0) other = toE164(g('other_party'));
      else {
        const a = toE164(g('calling_no')), b = toE164(g('called_no'));
        const outgoing = a === target;
        other = outgoing ? b : a;
        if (outgoing && (type === 'MT' || type === 'SMS-T')) type = type === 'MT' ? 'MO' : 'SMS-O';
      }
      const cell = g('cell_first');
      if (!cell) { flags.push('missing_cell'); bump('missing_cell'); }
      else if (!towerSet.has(cell)) { flags.push('unknown_tower'); bump('unknown_tower'); }
      if (ts != null && (ts < auth.scope.from || ts > auth.scope.to)) { flags.push('out_of_scope'); bump('out_of_scope'); }
      const imei = g('imei').replace(/\D/g, '');
      if (imei && !luhnOk(imei)) { flags.push('imei_check_failed'); bump('imei_check_failed'); }
      const dur = Math.round(+g('duration') || 0);
      if (dur < 0 || dur > 6 * 3600) { flags.push('impossible_duration'); bump('impossible_duration'); }
      recs.push({
        record_id: `R-${fileNum}${String(i + 2).padStart(4, '0')}`, case_id: c.id, dataset_version: c.datasetVersion + 1, file_id: f.id, row_no: i + 2, row_text: raw,
        subject: subj.letter, a_party: target, b_party: other || g('other_party') || g('called_no'), call_type: type, start_ts: ts ?? 0, duration_s: type.startsWith('SMS') ? 0 : dur,
        cell_first: cell, cell_last: g('cell_last') || cell, imei, imsi: g('imsi'), roaming_circle: g('roaming') || undefined, flags, decisions: [], source_zone: 'IST (+05:30), as stated by operator', raw_date: rawDate,
      });
    });
    db.records.push(...recs);
    f.rowsClean = recs.filter(usable).length;
    f.issues = issues;
    f.status = Object.keys(issues).length ? 'Ready with warnings' : 'Ready';
    f.coverage = coverageOf(recs.filter((r) => r.start_ts && !r.flags.includes('out_of_scope')).map((r) => r.start_ts));
  }
  if (fmtUsed(f)) fmtUsed(f)!.filesMatched++;
  c.datasetVersion++;
  db.versions.push({ caseId: c.id, n: c.datasetVersion, at: nowFn(), by: inp.officer, reason: `Mapping applied to ${f.id}`, records: db.records.filter((r) => r.case_id === c.id).length });
  versionHooks.forEach((h) => h(c.id));
  f.custody.push({ at: nowFn(), by: inp.officer, what: `Mapped and normalised, dataset version ${c.datasetVersion}`, hashOk: sha256Bytes(f.bytes) === f.sha256 });
  audit({ officer: inp.officer, caseId: c.id, route: inp.route || 'D4', event: 'evidence.mapping.applied', object: f.id, detail: `version ${c.datasetVersion}` });
  return f;
}

function fmtUsed(f: EvidenceFile) { return f.formatId ? db.formats.find((x) => x.id === f.formatId) : undefined; }

function coverageOf(ts: number[]) {
  if (!ts.length) return undefined;
  const from = Math.min(...ts), to = Math.max(...ts);
  const days = [...new Set(ts.map((t) => Math.floor(t / 86400000)))];
  return { from, to, days };
}

/** A record takes part in analysis unless a flag stops it and no decision says keep. */
export function usable(r: CallRecord): boolean {
  if (r.decisions.some((d) => d.choice === 'exclude')) return false;
  for (const fl of r.flags) {
    if (fl === 'same_event' || fl === 'damaged') return false;
    if (fl === 'duplicate' || fl === 'invalid_date' || fl === 'out_of_scope') {
      const d = r.decisions.find((x) => x.flag === fl);
      if (!d || d.choice === 'exclude') return false;
      if (fl === 'invalid_date' && d.choice === 'keep') return false;
    }
  }
  return true;
}

export function recomputeFileCounts(fileId: string) {
  const f = db.files.find((x) => x.id === fileId);
  if (!f) return;
  if (f.type === 'CDR') f.rowsClean = db.records.filter((r) => r.file_id === fileId && usable(r)).length;
}

export function newJobId() { return nextId('J', 3); }
