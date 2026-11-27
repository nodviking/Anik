// Importer for operator exports (PS03 formats). Runs inside the normal pipeline: the file is received, hashed and stored
// first; then the format parser turns rows into records. Three kinds of repetition are kept apart:
// exact duplicate rows in a file ('duplicate'), the same event already received in another file ('same_event'),
// and a call seen from both ends (two subjects' CDRs; both kept, counted once in pair statistics by event_key).
import { db } from '../store';
import { audit } from '../audit';
import { bumpVersion, ingestNow, IngestError, onReceive, type ReceiveInput } from '../ingest';
import { detect, eventKey, parseOperatorFile, splitCsv } from './parse';
import type { CallRecord, CallType, EvidenceFile, Flag, Tower } from '../types';

export const LRN: Record<string, string> = {};

/** Loads lrn_operator_codes.csv: LRN to operator name. */
export function loadLrn(text: string) {
  const [, ...lines] = text.trim().split(/\r?\n/);
  for (const l of lines) { const [lrn, op] = splitCsv(l); LRN[lrn] = op; }
}

/** Loads cell_master.csv into the tower list. Place labels always carry the city. */
export function loadCellMaster(text: string, source: string): number {
  const [h, ...lines] = text.trim().split(/\r?\n/);
  const cols = splitCsv(h);
  const ix = (n: string) => cols.indexOf(n);
  let n = 0;
  for (const l of lines) {
    const v = splitCsv(l);
    const city = v[ix('city')];
    const t: Tower = { cell_id: v[ix('cell_id')], operator: v[ix('operator')], lat: +v[ix('latitude')], lon: +v[ix('longitude')], azimuth: +v[ix('azimuth')] || 0, beamwidth: 65,
      radius: ['Jaipur', 'Ajmer', 'New Delhi'].includes(city) ? 600 : 1500, area: `${v[ix('site_name')]}, ${city}`, site_id: v[ix('site_id')], site_name: v[ix('site_name')], city,
      source_import: source, valid_from: ingestNow(), history: [] };
    const i = db.towers.findIndex((x) => x.cell_id === t.cell_id);
    if (i >= 0) db.towers[i] = t; else db.towers.push(t);
    n++;
  }
  return n;
}

const callType = (dir: string, service: string): CallType => (service === 'SMS' ? (dir === 'OUT' ? 'SMS-O' : 'SMS-T') : dir === 'OUT' ? 'MO' : 'MT');

function receivePs03(inp: ReceiveInput, c: NonNullable<ReturnType<typeof db.cases.find>>, hash: string): EvidenceFile | null {
  const text = new TextDecoder().decode(inp.bytes);
  if (/BSNL|Bharat Sanchar/i.test(text.slice(0, 2000)) && !detect(text)) throw new IngestError('bsnl', 'BSNL format not supported yet, sample needed. Send a sample file to the unit administrator.');
  const isCellMaster = /^operator,cell_id,mcc,mnc,lac,ci,site_id/.test(text);
  const det = detect(text);
  const isImage = /\.(svg|png|jpe?g|webp)$/i.test(inp.name);
  if (!det && !isCellMaster && !isImage) return null;
  const num = inp.fileId ? parseInt(inp.fileId.slice(2), 10) : (db.counters['F'] || 0) + 1;
  db.counters['F'] = Math.max(db.counters['F'] || 0, num);
  const id = `F-${String(num).padStart(4, '0')}`;
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const base: EvidenceFile = {
    id, caseId: c.id, name: inp.name, size: inp.bytes.length, sha256: hash, clientSha256: inp.clientHash, type: 'Tower list', operator: 'Unit reference', status: 'Ready',
    uploadedBy: inp.officer, uploadedAt: ingestNow(), provenance: inp.provenance, header: [], rawLines: lines, rowsTotal: 0, rowsClean: 0, issues: {}, bytes: inp.bytes, delimiter: ',', mappingVersion: 1,
    custody: [
      { at: inp.provenance.receivedOn, by: inp.officer, what: `Received from ${inp.provenance.sender} by ${inp.provenance.medium}`, hashOk: true },
      { at: ingestNow(), by: inp.officer, what: 'Uploaded to unit server', hashOk: true },
      { at: ingestNow(), by: 'System', what: `Hash verified: browser and server SHA-256 match (${hash.slice(0, 10)})`, hashOk: true },
    ],
  };
  db.files.push(base);
  audit({ officer: inp.officer, caseId: c.id, route: inp.route || 'D2', event: 'evidence.uploaded', object: id, detail: inp.name });
  audit({ officer: inp.officer, caseId: c.id, route: inp.route || 'D2', event: 'evidence.hash.recorded', object: id, detail: hash });
  if (isImage) {
    // Image evidence (screenshots, scans, CCTV stills): hashed and kept as received; no records come from it.
    Object.assign(base, { type: 'Image', operator: inp.provenance.sender, rawLines: [], mime: /\.svg$/i.test(inp.name) ? 'image/svg+xml' : /\.png$/i.test(inp.name) ? 'image/png' : /\.webp$/i.test(inp.name) ? 'image/webp' : 'image/jpeg' });
    base.custody.push({ at: ingestNow(), by: 'System', what: 'Image kept as received; nothing is read from it automatically', hashOk: true });
    audit({ officer: inp.officer, caseId: c.id, route: inp.route || 'D2', event: 'evidence.imported', object: id, detail: `image, ${inp.bytes.length} bytes` });
    return base;
  }
  if (isCellMaster) {
    const n = loadCellMaster(text, `${id} ${inp.name}`);
    Object.assign(base, { header: splitCsv(lines[0]), rowsTotal: n, rowsClean: n });
    bumpVersion(c.id, inp.officer, `Tower list ${id} loaded`);
    return base;
  }
  const p = parseOperatorFile(text);
  const f = Object.assign(base, {
    type: p.req === 'cell' ? 'Tower dump' : 'CDR', operator: p.operator, req: p.req, meta: p.meta, subscriber: p.subscriber, damagedSigns: p.damagedSigns,
    header: splitCsv(lines[p.headerLine - 1]).map((x) => x.trim()).filter(Boolean), formatMatch: { name: `${p.operator} export by ${p.req}`, score: 1 }, declaredTotal: p.totalDeclared,
  }) as EvidenceFile;
  const subj = new Map(db.subjects.filter((s) => s.caseId === c.id).map((s) => [s.number, s.letter]));
  if (p.req === 'number') { f.targetNumber = p.rows[0]?.target; f.subject = subj.get(f.targetNumber || ''); }
  const auth = db.authorities.find((a) => a.id === inp.provenance.authorityId) || db.authorities.find((a) => a.caseId === c.id)!;
  const towers = new Set(db.towers.map((t) => t.cell_id));
  const known = new Set(db.records.filter((r) => r.case_id === c.id && r.req !== 'cell' && !r.flags.includes('damaged')).map((r) => `${r.a_party}|${r.event_key}`));
  const firstOf = new Map(db.records.filter((r) => r.case_id === c.id && r.req !== 'cell').map((r) => [`${r.a_party}|${r.event_key}`, r.record_id]));
  const issues: Record<string, number> = {};
  const bump = (k: string) => (issues[k] = (issues[k] || 0) + 1);
  const seen = new Set<string>();
  const recs: CallRecord[] = p.rows.map((r) => {
    const flags: Flag[] = [];
    if (seen.has(r.raw)) { flags.push('duplicate'); bump('duplicate'); }
    seen.add(r.raw);
    const ek = eventKey(r);
    const k2 = `${r.target}|${ek}`;
    let sameAs: string | undefined;
    if (p.req !== 'cell' && !flags.includes('duplicate') && known.has(k2)) { flags.push('same_event'); bump('same_event'); sameAs = firstOf.get(k2); }
    if (r.damaged) { flags.push('damaged'); bump('damaged'); }
    if (!r.cell && r.service !== 'SMS') { flags.push('missing_cell'); bump('missing_cell'); }
    else if (r.cell && !towers.has(r.cell)) { flags.push('unknown_tower'); bump('unknown_tower'); }
    if (r.ts != null && (r.ts < auth.scope.from || r.ts > auth.scope.to)) { flags.push('out_of_scope'); bump('out_of_scope'); }
    const rec: CallRecord = {
      record_id: `R-${num}-${r.rowNo}`, case_id: c.id, dataset_version: c.datasetVersion + 1, file_id: id, row_no: r.rowNo, line_no: r.line, row_text: r.raw,
      subject: subj.get(r.target) || '', a_party: r.target, b_party: r.other, call_type: callType(r.dir, r.service), start_ts: r.ts ?? 0, duration_s: r.dur ?? 0,
      cell_first: r.cell || '', cell_last: r.cellLast || r.cell || '', imei: r.imei, imsi: r.imsi, flags, decisions: [], source_zone: 'IST (+05:30), as stated by operator',
      operator: p.operator, req: p.req, dir: r.dir, service: r.service, subtype: r.subtype, party_kind: r.partyKind, imei14: r.imei14, bts: r.bts, lrn: r.lrn,
      called_operator: LRN[r.lrn] || r.lrnOperator || undefined, event_key: ek, bystander: p.req === 'cell' && !subj.has(r.target), ip: r.ip, port: r.port, damaged_reason: r.damaged, same_as: sameAs,
    };
    if (p.req !== 'cell' && !flags.includes('damaged') && !known.has(k2)) { known.add(k2); firstOf.set(k2, rec.record_id); }
    return rec;
  });
  db.records.push(...recs);
  f.rowsTotal = recs.length;
  f.rowsClean = recs.filter((r) => !r.flags.some((x) => x === 'duplicate' || x === 'damaged' || x === 'same_event' || x === 'out_of_scope')).length;
  if (p.totalDeclared && p.totalDeclared !== recs.length) issues['declared_total_mismatch'] = 1;
  f.issues = issues;
  if (p.damaged) {
    f.status = 'Damaged';
    const orig = db.files.find((x) => x.caseId === c.id && x.id !== id && x.meta?.['Report Index'] === p.meta['Report Index'] && x.status !== 'Damaged');
    if (orig) { f.pairedWith = orig.id; orig.pairedWith = id; }
  } else f.status = Object.keys(issues).some((k) => k !== 'same_event') ? 'Ready with warnings' : 'Ready';
  const ts = recs.filter((r) => r.start_ts).map((r) => r.start_ts);
  const days = [...new Set(ts.map((t) => Math.floor(t / 86400000)))].sort((a, b) => a - b);
  f.coverage = ts.length ? { from: Math.min(...ts), to: Math.max(...ts), days } : undefined;
  f.custody.push({ at: ingestNow(), by: 'System', what: `${p.operator} export by ${p.req} recognised and normalised, ${recs.length} rows`, hashOk: true });
  bumpVersion(c.id, inp.officer, `Imported ${id}`);
  audit({ officer: inp.officer, caseId: c.id, route: inp.route || 'D2', event: 'evidence.imported', object: id, detail: `${p.operator} ${p.req}, ${recs.length} rows${p.damaged ? ', damaged copy' : ''}` });
  return f;
}

onReceive(receivePs03);
