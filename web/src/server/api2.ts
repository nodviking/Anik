// API surface, part 2: evidence, records, subjects, analysis, assistant, boards, findings, reports.
import { db, getCase, nextId, officerName, touchData } from './store';
import { audit } from './audit';
import { ApiError, caseAccess, ctx, hasRole, memberOf, requireEdit } from './session';
import { addRecent, notify, now, ready, rt } from './core';
import { unitAddEvidence, unitHealth, unitHasCase, unitRoute, unitWarm, type RouteChoice } from './unit';
import * as A from './analytics';
import * as X3 from './analytics3';
import * as I from './ingest';
import * as AS from './assistant';
import * as BD from './boards';
import { lead } from './api';
import type { Answer, Board, BoardState, Citation, Decision, EvidenceFile, FileType, Finding, Flag, Provenance, Report, ReportBlock, Thresholds } from './types';
import { fmtDate, fmtDateTime, fmtMsisdn, toE164 } from '../lib/format';
import { sha256Bytes, sha256Text } from '../lib/sha256';

const strip = (f: EvidenceFile) => { const { bytes: _b, rawLines: _r, ...rest } = f; return rest; };

// ---------- Evidence (D1 to D7) ----------
export const evidence = {
  /** Six visible preprocessing stages per file, derived from what the importer recorded. */
  pipeline: (caseId: string) => rt(() => {
    const c = ctx(); caseAccess(c, caseId);
    return db.files.filter((f) => f.caseId === caseId).map((f) => ({ id: f.id, name: f.name, status: f.status, stages: stagesOf(f) }));
  }, 20),
  list: (caseId: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    audit({ officer: c.officer.id, caseId, route: 'D1', event: 'evidence.list.view' });
    const files = db.files.filter((f) => f.caseId === caseId).map(strip);
    const auth = db.authorities.filter((x) => x.caseId === caseId);
    return { ...a, files, auth, jobs: db.jobs.filter((j) => j.caseId === caseId && j.status !== 'Done'), hasAuthority: auth.length > 0 };
  }),
  upload: async (caseId: string, name: string, bytes: Uint8Array, clientHash: string, prov: Provenance, typeOverride?: FileType, duplicateReason?: string) => {
    const out = await uploadInPage(caseId, name, bytes, clientHash, prov, typeOverride, duplicateReason);
    // the same automation as the intake folder: the unit server imports it as a new dataset version, then refreshes
    // the analyses, writes What changed and the briefing. Without the unit server the file stays a manual import here.
    const u = await unitAddEvidence(caseId, name, bytes, clientHash);
    const f = db.files.find((x) => x.id === out.id);
    if (f) f.custody.push({ at: now(), by: 'System', what: !u ? 'Automation is paused because the unit server is not running. Imported on this page only.'
      : 'job_id' in u ? `Sent to the unit server for the automatic analysis (job ${u.job_id}): new dataset version, What changed and briefing` : `Not analysed automatically: ${u.error}`, hashOk: true });
    return f ? strip(f) : out;
  },  detail: (caseId: string, fileId: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const f = db.files.find((x) => x.id === fileId && x.caseId === caseId);
    if (!f) throw new ApiError(404, 'File not found.');
    audit({ officer: c.officer.id, caseId, route: 'D3', event: 'evidence.viewed', object: fileId });
    addRecent(c.officer.id, `${fileId} ${f.name}`, `/cases/${caseId}/evidence/${fileId}`, caseId);
    const citedBy = db.findings.filter((x) => x.caseId === caseId && x.citations.some((ct) => ct.fileId === fileId));
    const auth = db.authorities.find((x) => x.id === f.provenance.authorityId);
    return { ...a, f: strip(f), auth, citedBy, cite: I.citeName(fileId), versions: db.versions.filter((v) => v.caseId === caseId) };
  }),
  original: (caseId: string, fileId: string, reason: string) => {
    const c = ctx(); requireEdit(c, caseId);
    if (!hasRole(c, 'IO', 'SV')) throw new ApiError(403, 'Only investigating officers and supervisors can download originals.');
    if (!reason.trim()) throw new ApiError(400, 'Give the reason for downloading the original. It is printed in the custody log.');
    const f = db.files.find((x) => x.id === fileId)!;
    const ok = sha256Bytes(f.bytes) === f.sha256;
    f.custody.push({ at: now(), by: c.officer.id, what: 'Original downloaded', hashOk: ok, note: reason });
    audit({ officer: c.officer.id, caseId, route: 'D3', event: 'evidence.original.downloaded', object: fileId, detail: reason });
    return { bytes: f.bytes, name: f.name, ok };
  },
  reverify: (caseId: string, fileId: string) => rt(() => {
    const c = ctx(); caseAccess(c, caseId);
    const f = db.files.find((x) => x.id === fileId)!;
    const h = sha256Bytes(f.bytes); const ok = h === f.sha256;
    f.custody.push({ at: now(), by: c.officer.id, what: `Hash re-verified: ${ok ? 'matches' : 'does not match'} the value recorded at receipt`, hashOk: ok });
    audit({ officer: c.officer.id, caseId, route: 'D3', event: 'evidence.hash.reverified', object: fileId, outcome: ok ? 'ok' : 'mismatch' });
    return { ok, hash: h };
  }, 300),
  exclude: (caseId: string, fileId: string, reason: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (!hasRole(c, 'IO')) throw new ApiError(403, 'Only the investigating officer can exclude a file.');
    const f = db.files.find((x) => x.id === fileId)!; touchData(); f.status = 'Excluded'; f.excluded = { by: c.officer.id, at: now(), reason };
    getCase(caseId)!.datasetVersion++;
    markFindingsChanged(caseId, (ct) => ct.fileId === fileId);
    audit({ officer: c.officer.id, caseId, route: 'D1', event: 'evidence.excluded', object: fileId, detail: reason });
  }),
  supersede: (caseId: string, fileId: string, byFileId: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    const f = db.files.find((x) => x.id === fileId)!; f.status = 'Superseded'; f.supersededBy = byFileId;
    f.custody.push({ at: now(), by: c.officer.id, what: `Marked superseded by ${byFileId}`, hashOk: true });
    getCase(caseId)!.datasetVersion++;
    markFindingsChanged(caseId, (ct) => ct.fileId === fileId);
  }),
  hashReport: (caseId: string) => { const c = ctx(); caseAccess(c, caseId); audit({ officer: c.officer.id, caseId, route: 'D1', event: 'evidence.hashreport.download' }); return db.files.filter((f) => f.caseId === caseId).map(strip); },
  mapping: (caseId: string, fileId: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const f = db.files.find((x) => x.id === fileId)!;
    const table = I.isXlsx(f.bytes) ? null : I.parseTable(f.bytes, f.name);
    const t = table || { header: f.header, rows: f.rawLines.slice(1, 400).map((l) => l.split('\t')) };
    const dateCols = f.header.filter((h) => ['date', 'datetime', 'start'].includes(f.mapping?.[h] || ''));
    const readings = dateCols.length ? I.dateReadings(t.rows.map((r) => r[f.header.indexOf(dateCols[0])] || '')) : ['DMY' as I.DateOrder];
    const target = f.type === 'CDR' ? I.detectTarget(t, f.mapping || {}) : null;
    const fields = f.type === 'IPDR' ? I.IPDR_FIELDS : f.type === 'Tower list' ? I.TOWER_FIELDS : I.CDR_FIELDS;
    return { ...a, f: strip(f), examples: t.rows.slice(0, 5), allRows: t.rows.slice(0, 60), readings, target, fields, formats: db.formats.filter((x) => x.status === 'Approved'), subjects: A.subjectsOf(caseId) };
  }),
  apply: async (caseId: string, fileId: string, mapping: Record<string, string>, dateOrder: I.DateOrder, target?: string) => {
    await I.loadXlsx();
    return rt(() => {
      const c = ctx(); requireEdit(c, caseId);
      if (!hasRole(c, 'IO', 'AN')) throw new ApiError(403, 'Only investigating officers and analysts can apply a mapping.');
      const f = db.files.find((x) => x.id === fileId)!;
      if (f.type === 'CDR') {
        const vals = Object.values(mapping);
        const hasB = vals.includes('other_party') || vals.includes('called_no');
        const hasT = vals.includes('datetime') || vals.includes('date');
        if (!hasB || !hasT || !vals.includes('call_type')) throw new ApiError(400, 'Map the required fields: B-party (other party or called number), start time and call type.');
      }
      try { I.applyMapping({ fileId, mapping, dateOrder, target, officer: c.officer.id }); }
      catch (e) { if (e instanceof I.IngestError) throw new ApiError(400, e.message); throw e; }
      markFindingsChanged(caseId, (ct) => ct.fileId === fileId);
      return strip(f);
    }, 400);
  },
  saveFormat: (caseId: string, fileId: string, name: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    const f = db.files.find((x) => x.id === fileId)!;
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-v1';
    db.formats.push({ id, name, operator: f.operator, recordType: f.type, version: 1, status: 'Awaiting approval', fingerprint: I.fingerprint(f.header), mapping: { ...f.mapping! }, dateFormat: f.dateFormat || 'DMY', callTypes: {}, filesMatched: 0, savedBy: c.officer.id, tests: [] });
    notify({ to: 'RJ-CYB-1102', category: 'Review', text: `New operator format "${name}" waits for approval.`, href: `/reference/operator-formats/${id}`, action: 'Review format', detail: `Saved by ${c.officer.name} from ${f.name}.` });
    audit({ officer: c.officer.id, caseId, route: 'D4', event: 'format.saved', object: id });
    return id;
  }),
  quality: (caseId: string, fileId: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const f = db.files.find((x) => x.id === fileId)!;
    const rows = db.records.filter((r) => r.file_id === fileId);
    const flags: Flag[] = ['duplicate', 'invalid_date', 'out_of_scope', 'missing_cell', 'unknown_tower', 'imei_check_failed', 'impossible_duration'];
    const problems = flags.map((fl) => {
      const rs = rows.filter((r) => r.flags.includes(fl));
      const decisions = rs.flatMap((r) => r.decisions.filter((d) => d.flag === fl));
      const last = decisions[decisions.length - 1];
      return { flag: fl, count: rs.length, examples: rs.slice(0, 5), decision: last, decided: decisions.length };
    }).filter((p) => p.count > 0);
    const sessFlags = db.sessions.filter((s) => s.file_id === fileId && s.flags.length).length;
    return { ...a, f: strip(f), problems, total: f.rowsTotal, sessFlags };
  }),
  decide: (caseId: string, fileId: string, flag: Flag, choice: Decision['choice'], reason: string, corrected?: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (!hasRole(c, 'IO', 'AN')) throw new ApiError(403, 'Only investigating officers and analysts record quality decisions.');
    if (!reason.trim()) throw new ApiError(400, 'Give a reason for this decision.');
    const rs = db.records.filter((r) => r.file_id === fileId && r.flags.includes(flag));
    for (const r of rs) {
      r.decisions = r.decisions.filter((d) => d.flag !== flag);
      r.decisions.push({ flag, choice, by: c.officer.id, at: now(), reason, corrected }); touchData();
      if (choice === 'correct' && flag === 'invalid_date' && corrected) { const ts = I.parseStamp(corrected, undefined, 'DMY'); if (ts) r.start_ts = ts; }
    }
    I.recomputeFileCounts(fileId);
    getCase(caseId)!.datasetVersion++;
    audit({ officer: c.officer.id, caseId, route: 'D5', event: 'quality.decision', object: fileId, detail: `${flag}: ${choice} (${rs.length} rows): ${reason}` });
  }),
  exportQuality: (caseId: string, fileId: string) => { const c = ctx(); audit({ officer: c.officer.id, caseId, route: 'D5', event: 'quality.report.exported', object: fileId }); },
  rows: (caseId: string, fileId: string, page: number, row?: number) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    if (hasRole(c, 'AU') && !memberOf(a.c, c.officer.id)) throw new ApiError(403, 'Auditors see event metadata, not record contents.');
    const f = db.files.find((x) => x.id === fileId)!;
    audit({ officer: c.officer.id, caseId, route: 'D6', event: 'evidence.rows.viewed', object: fileId, detail: row ? `row ${row}` : `page ${page}` });
    const size = 50;
    const p = row ? Math.floor((row - 2) / size) : page;
    const start = p * size;
    const lines = f.rawLines.slice(1 + start, 1 + start + size).map((text, i) => {
      const n = start + i + 2;
      const rec = db.records.find((r) => r.file_id === fileId && r.row_no === n) || db.sessions.find((s) => s.file_id === fileId && s.row_no === n);
      return { n, text, cells: f.delimiter.startsWith('tab') ? text.split('\t') : splitLine(text, f.delimiter), rec };
    });
    return { ...a, f: strip(f), header: f.header, lines, page: p, pages: Math.ceil((f.rawLines.length - 1) / size), cite: I.citeName(fileId) };
  }),
  certificate: (caseId: string, fileId: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const f = db.files.find((x) => x.id === fileId)!;
    const drafts = db.certificates.filter((x) => x.fileId === fileId).sort((x, y) => y.version - x.version);
    return { ...a, f: strip(f), draft: drafts[0], versions: drafts.length, auth: db.authorities.find((x) => x.id === f.provenance.authorityId) };
  }),
  saveCertificate: (caseId: string, fileId: string, fields: Record<string, string>) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    const v = db.certificates.filter((x) => x.fileId === fileId).length + 1;
    db.certificates.push({ fileId, version: v, savedAt: now(), savedBy: c.officer.id, fields });
    db.files.find((x) => x.id === fileId)!.custody.push({ at: now(), by: c.officer.id, what: `Certificate details draft saved, version ${v}`, hashOk: true });
    audit({ officer: c.officer.id, caseId, route: 'D7', event: 'certificate.draft.saved', object: fileId, detail: `version ${v}` });
    return v;
  }),
  downloadCertificate: (caseId: string, fileId: string, fmt: string) => {
    const c = ctx(); caseAccess(c, caseId);
    const f = db.files.find((x) => x.id === fileId)!;
    const ok = sha256Bytes(f.bytes) === f.sha256;
    f.custody.push({ at: now(), by: c.officer.id, what: `Certificate draft downloaded (${fmt}); hash re-verified`, hashOk: ok });
    audit({ officer: c.officer.id, caseId, route: 'D7', event: 'certificate.draft.downloaded', object: fileId, detail: fmt });
    return { ok, at: now() };
  },
  sendCertificate: (caseId: string, fileId: string) => rt(() => {
    const c = ctx();
    const k = getCase(caseId)!;
    const rv = k.members.find((m) => m.caseRole === 'Reviewer' && !m.removed);
    if (!rv) throw new ApiError(400, 'Add a legal reviewer to the case first (Members).');
    notify({ to: rv.officerId, category: 'Review', caseId, text: `${c.officer.name} sent certificate details for ${fileId} for your review.`, href: `/cases/${caseId}/evidence/${fileId}/certificate`, action: 'Review certificate draft', detail: '' });
    const d = db.certificates.filter((x) => x.fileId === fileId).sort((x, y) => y.version - x.version)[0];
    if (d) d.sentForReview = true;
  }),
  samples: async () => (__ANIK_TRAINING__ ? (await import('./seedFiles')).buildSampleFiles() : []),
};

function nextFindingId() { let id: string; do { db.counters['FND'] = (db.counters['FND'] || 0) + 1; id = `F-${String(db.counters['FND']).padStart(2, '0')}`; } while (db.findings.some((f) => f.id === id)); return id; }

function splitLine(l: string, d: string) { return l.split(d === 'tab' ? '\t' : d); }

function markFindingsChanged(caseId: string, pred: (c: Citation) => boolean) {
  for (const f of db.findings.filter((x) => x.caseId === caseId && x.status === 'Verified' && x.citations.some(pred))) {
    f.status = 'Unverified'; f.needsReverify = true;
    notify({ to: f.author, category: 'Verification', caseId, text: `Finding ${f.id} needs re-verification because cited data changed.`, href: `/cases/${caseId}/findings/${f.id}`, action: 'Open finding', detail: '' });
  }
}

// ---------- Records (E1 to E7) ----------
export interface RecordQuery { op?: string; req?: 'number' | 'imei' | 'cell'; party?: 'number' | 'sender_id' | 'short_code'; view: 'contacts' | 'records' | 'towers' | 'days'; s?: string[]; from?: number; to?: number; tod?: 'night' | 'day' | 'all'; min?: number; number?: string; cell?: string; imei?: string; types?: string[] }
export const records = {
  explore: (caseId: string, q: RecordQuery) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    if (hasRole(c, 'AU') && !memberOf(a.c, c.officer.id)) throw new ApiError(403, 'Auditors see event metadata, not record contents.');
    audit({ officer: c.officer.id, caseId, route: 'E1', event: 'records.viewed', detail: `${q.view}` });
    const f = { subjects: q.s, from: q.from, to: q.to, tod: q.tod, number: q.number, cell: q.cell, imei: q.imei, types: q.types };
    // Tower dump rows are not part of the case records; they show when asked for (req=cell), bystanders included.
    let recs = q.req === 'cell'
      ? A.dumpRecords(caseId).filter((r) => (q.from == null || r.start_ts >= q.from) && (q.to == null || r.start_ts <= q.to) && (!q.cell || r.cell_first === q.cell) && (!q.number || r.a_party === q.number || r.b_party === q.number))
      : A.filterRecords(caseId, f);
    if (q.op) recs = recs.filter((r) => r.operator === q.op);
    if (q.req && q.req !== 'cell') recs = recs.filter((r) => r.req === q.req);
    if (q.party) recs = recs.filter((r) => (r.party_kind || 'number') === q.party);
    type Tw = { cell: string; area: string; count: number; subjects: string; records: typeof recs };
    type Dy = { day: number; count: number; night: number; duration: number; records: typeof recs };
    const base: { contacts?: A.ContactRow[]; records?: typeof recs; towers?: Tw[]; days?: Dy[] } & typeof a & { total: number; night: string; subjects: ReturnType<typeof A.subjectsOf>; views: typeof db.views } = { ...a, total: recs.length, night: A.nightLabel(caseId), subjects: A.subjectsOf(caseId), views: db.views.filter((v) => v.caseId === caseId && (v.shared || v.createdBy === c.officer.id)) };
    if (q.view === 'contacts') { const rows = A.contacts(caseId, f).filter((r) => r.count >= (q.min || 1)); return { ...base, contacts: rows }; }
    if (q.view === 'towers') {
      const m = new Map<string, { cell: string; area: string; count: number; subjects: Set<string>; records: typeof recs }>();
      for (const r of recs) { const k = r.cell_first || '(missing)'; if (!m.has(k)) m.set(k, { cell: k, area: A.towerOf(k)?.area || 'Unknown tower', count: 0, subjects: new Set(), records: [] }); const x = m.get(k)!; x.count++; x.subjects.add(r.subject); x.records.push(r); }
      return { ...base, towers: [...m.values()].map((x) => ({ ...x, subjects: [...x.subjects].sort().join(', ') })).sort((x, y) => y.count - x.count) };
    }
    if (q.view === 'days') {
      const m = new Map<number, { day: number; count: number; night: number; duration: number; records: typeof recs }>();
      const night = A.nightOf(caseId);
      for (const r of recs) { const d = Math.floor(r.start_ts / 86400000) * 86400000; if (!m.has(d)) m.set(d, { day: d, count: 0, night: 0, duration: 0, records: [] }); const x = m.get(d)!; x.count++; x.duration += r.duration_s; if (night(r.start_ts)) x.night++; x.records.push(r); }
      return { ...base, days: [...m.values()].sort((x, y) => y.count - x.count) };
    }
    return { ...base, records: recs };
  }),
  /** Export needs case membership and an exporting role. RV and AU cannot export raw rows. */
  exportPrepare: (caseId: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    if (!hasRole(c, 'IO', 'AN', 'SV') || hasRole(c, 'RV', 'AU') && !hasRole(c, 'IO', 'AN', 'SV')) throw new ApiError(403, 'Your role cannot export raw rows. Reviewers and auditors read issued material only.');
    if (!memberOf(a.c, c.officer.id) && !hasRole(c, 'SV')) throw new ApiError(403, 'Export needs membership of this case.');
    const known = [...A.subjectsOf(caseId).map((x) => x.number), ...db.numbersOfInterest.filter((n) => n.caseId === caseId).map((n) => n.number)];
    return { version: a.c.datasetVersion, officer: `${c.officer.name} (${c.officer.id})`, known, all: A.caseRecords(caseId) };
  }, 20),
  exportDone: (caseId: string, p: { format: string; rows: number; filters: string; sha256: string; name: string; masked: boolean; scope: string }) => rt(() => {
    const c = ctx(); caseAccess(c, caseId);
    audit({ officer: c.officer.id, caseId, route: 'E1', event: 'records.exported', object: p.name, detail: `${p.format}; ${p.rows} rows; scope ${p.scope}; ${p.masked ? 'bystanders masked' : 'unmasked'}; filters ${p.filters}; SHA-256 ${p.sha256}` });
  }, 10),
  exportLog: (caseId: string, desc: string, n: number) => { const c = ctx(); audit({ officer: c.officer.id, caseId, route: 'E1', event: 'records.exported', detail: `${n} rows; ${desc}` }); const hashes = db.files.filter((f) => f.caseId === caseId).map((f) => `${f.id} ${f.sha256}`); return { officer: c.officer.name, hashes }; },
  get: (caseId: string, recordId: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const r = db.records.find((x) => x.record_id === recordId && x.case_id === caseId);
    const s = r ? undefined : db.sessions.find((x) => x.session_id === recordId);
    if (!r && !s) throw new ApiError(404, 'Record not found.');
    audit({ officer: c.officer.id, caseId, route: 'E2', event: 'record.viewed', object: recordId });
    const fileId = r ? r.file_id : s!.file_id;
    const f = db.files.find((x) => x.id === fileId)!;
    const usedIn = {
      findings: db.findings.filter((x) => x.caseId === caseId && x.citations.some((ct) => ct.recordId === recordId)),
      answers: db.threads.filter((t) => t.caseId === caseId).flatMap((t) => t.answers.filter((an) => an.citations.some((ct) => ct.recordId === recordId)).map((an) => ({ thread: t.id, n: an.n, q: an.question }))),
      boards: db.boards.filter((b) => b.caseId === caseId && b.state.cards.some((cd) => cd.citations.some((ct) => ct.recordId === recordId))),
      reports: db.reports.filter((x) => x.caseId === caseId && x.blocks.some((bl) => bl.ref && db.findings.find((ff) => ff.id === bl.ref)?.citations.some((ct) => ct.recordId === recordId))),
    };
    let context: typeof db.records = [];
    if (r) { const subj = db.records.filter((x) => x.file_id === r.file_id && x.start_ts).sort((x, y) => x.start_ts - y.start_ts); const i = subj.indexOf(r); context = subj.slice(Math.max(0, i - 3), i + 4); }
    return { ...a, r, s, f: strip(f), cite: I.citeName(fileId), usedIn, context, tower: r ? A.towerOf(r.cell_first) : undefined };
  }),
  saveView: (caseId: string, name: string, params: string) => rt(() => {
    const c = ctx(); caseAccess(c, caseId);
    if (hasRole(c, 'AU')) throw new ApiError(403, 'Auditors cannot save views.');
    const v = { id: nextId('V', 2), caseId, name, params, createdBy: c.officer.id, shared: false, createdAt: now() };
    db.views.push(v);
    audit({ officer: c.officer.id, caseId, route: 'E1', event: 'records.view.saved', object: v.id, detail: name });
    return v;
  }),
  view: (caseId: string, viewId: string) => rt(() => { const c = ctx(); caseAccess(c, caseId); const v = db.views.find((x) => x.id === viewId && x.caseId === caseId); if (!v) throw new ApiError(404, 'Saved view not found.'); audit({ officer: c.officer.id, caseId, route: 'E3', event: 'records.view.opened', object: viewId }); return { v, creator: officerName(v.createdBy), mine: v.createdBy === c.officer.id, isIo: lead(getCase(caseId)!) === c.officer.id }; }),
  updateView: (caseId: string, viewId: string, params: string) => rt(() => { const c = ctx(); const v = db.views.find((x) => x.id === viewId)!; if (v.createdBy !== c.officer.id) throw new ApiError(403, 'Only the creator can update this view.'); v.params = params; audit({ officer: c.officer.id, caseId, route: 'E3', event: 'records.view.updated', object: viewId }); }),
  shareView: (caseId: string, viewId: string) => rt(() => { const v = db.views.find((x) => x.id === viewId)!; v.shared = true; void caseId; }),
  deleteView: (caseId: string, viewId: string) => rt(() => { db.views = db.views.filter((x) => x.id !== viewId); void caseId; }),
};

export const subjects = {
  list: (caseId: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const subs = A.subjectsOf(caseId).map((s) => {
      const recs = A.filterRecords(caseId, { subjects: [s.letter] });
      return { s, records: recs.length, imeis: [...new Set(recs.map((r) => r.imei))], from: recs.length ? Math.min(...recs.map((r) => r.start_ts)) : 0, to: recs.length ? Math.max(...recs.map((r) => r.start_ts)) : 0 };
    });
    return { ...a, subs, interest: db.numbersOfInterest.filter((n) => n.caseId === caseId), status: a.c.status };
  }),
  profile: (caseId: string, letter: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const s = db.subjects.find((x) => x.caseId === caseId && x.letter === letter);
    if (!s) throw new ApiError(404, 'Subject not found.');
    audit({ officer: c.officer.id, caseId, route: 'E5', event: 'subject.viewed', object: letter });
    addRecent(c.officer.id, `Subject ${letter} in ${caseId}`, `/cases/${caseId}/subjects/${letter}`, caseId);
    const recs = A.filterRecords(caseId, { subjects: [letter] });
    const imeis = [...new Set(recs.map((r) => r.imei))].map((im) => ({ imei: im, count: recs.filter((r) => r.imei === im).length, first: Math.min(...recs.filter((r) => r.imei === im).map((r) => r.start_ts)), last: Math.max(...recs.filter((r) => r.imei === im).map((r) => r.start_ts)) }));
    const imsis = [...new Set(recs.map((r) => r.imsi))].map((x) => ({ imsi: x, count: recs.filter((r) => r.imsi === x).length }));
    const persons = db.checks.filter((k) => k.caseId === caseId && k.outcome === 'Attached').flatMap((k) => k.decisions.filter((d) => d.choice === 'attached').map((d) => ({ p: db.persons.find((p) => p.id === d.personId)!, check: k })));
    const topContacts = A.contacts(caseId, { subjects: [letter] }).slice(0, 10);
    const linkedPersons = persons.filter((x) => x.p.numbers.some((n) => topContacts.some((t) => t.number === n)) || x.p.numbers.includes(s.number));
    return { ...a, s, recs: recs.length, from: recs.length ? Math.min(...recs.map((r) => r.start_ts)) : 0, to: recs.length ? Math.max(...recs.map((r) => r.start_ts)) : 0, imeis, imsis, top: topContacts, towers: A.usualTowers(caseId, letter), hours: A.activityByHour(caseId, letter), persons: linkedPersons, night: A.nightLabel(caseId), thresholds: a.c.thresholds };
  }),
  add: (caseId: string, number: string, label: string, personName?: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    const e = toE164(number); if (!e) throw new ApiError(400, 'Enter a 10 digit mobile number.');
    checkLabel(caseId, label);
    const s = I.ensureSubject(caseId, e, label); if (personName) s.personName = personName;
    audit({ officer: c.officer.id, caseId, route: 'E4', event: 'subject.added', object: s.letter });
    return s;
  }),
  editLabel: (caseId: string, letter: string, label: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (!hasRole(c, 'IO')) throw new ApiError(403, 'Only the investigating officer edits subject labels.');
    checkLabel(caseId, label);
    const s = db.subjects.find((x) => x.caseId === caseId && x.letter === letter)!;
    s.labelHistory.push({ at: now(), by: c.officer.id, label: s.label }); s.label = label;
    audit({ officer: c.officer.id, caseId, route: 'E4', event: 'subject.label.changed', object: letter, detail: label });
  }),
  markInterest: (caseId: string, number: string, reason: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (!reason.trim()) throw new ApiError(400, 'Give a reason.');
    if (!db.numbersOfInterest.some((n) => n.caseId === caseId && n.number === number)) db.numbersOfInterest.push({ caseId, number, reason, by: c.officer.id, at: now() });
  }),
  number: (caseId: string, msisdn: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const n = '+' + msisdn.replace(/\D/g, '');
    audit({ officer: c.officer.id, caseId, route: 'E6', event: 'number.viewed', object: n });
    const recs = A.filterRecords(caseId, { number: n });
    const subj = A.subjectByNumber(caseId, n);
    const per = A.subjectsOf(caseId).map((s) => { const rs = recs.filter((r) => r.subject === s.letter && r.b_party === n); return { s, count: rs.length, out: rs.filter((r) => r.call_type === 'MO' || r.call_type === 'SMS-O').length, night: rs.filter((r) => A.nightOf(caseId)(r.start_ts)).length, duration: rs.reduce((x, r) => x + r.duration_s, 0), first: rs[0]?.start_ts, last: rs[rs.length - 1]?.start_ts, records: rs }; }).filter((x) => x.count);
    const roles: string[] = [];
    if (subj) roles.push(`Subject ${subj.letter}, ${subj.label}`);
    if (per.length >= 2) roles.push(`Shared number: contacted by ${per.map((p) => p.s.letter).join(', ')}`);
    const svc = A.serviceLabel(n); if (svc) roles.push(`Known service number: ${svc} (indicative)`);
    if (!roles.length && per.length) roles.push(`Other number in records of ${per[0].s.letter}`);
    const cross = A.crossCaseIdentifiers(caseId).filter((x) => x.identifier === n);
    const interest = db.numbersOfInterest.find((x) => x.caseId === caseId && x.number === n);
    return { ...a, n, recs: recs.length, roles, per, weekly: A.weeklyPattern(caseId, n), cross, interest, subj };
  }),
  device: (caseId: string, imei: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    audit({ officer: c.officer.id, caseId, route: 'E7', event: 'device.viewed', object: imei });
    const u = A.deviceUsage(caseId, imei);
    const auth = db.authorities.find((x) => x.caseId === caseId);
    return { ...a, imei, ...u, from: auth?.scope.from, to: auth?.scope.to };
  }),
};

function checkLabel(caseId: string, label: string) {
  const k = getCase(caseId)!;
  if (/\b(accused|culprit|mastermind|kingpin|guilty)\b/i.test(label) && k.status !== 'Charge sheet filed') throw new ApiError(400, 'Labels cannot say accused or culprit before the charge sheet is filed. Use wording such as "alleged" or "named in complaint".');
}

// ---------- Analysis (F1 to F11) ----------
const runLog = (caseId: string, route: string, event: string, detail = '') => { const c = ctx(); const a = caseAccess(c, caseId); if (hasRole(c, 'AU') && !memberOf(a.c, c.officer.id)) throw new ApiError(403, 'Auditors see event metadata, not record contents.'); audit({ officer: c.officer.id, caseId, route, event, detail }); return { c, a }; };
export const analysis = {
  home: (caseId: string) => rt(() => {
    const { a } = runLog(caseId, 'F1', 'analysis.home.view');
    const subs = A.subjectsOf(caseId);
    const cont = A.contacts(caseId, {});
    const top = cont[0];
    const com = subs.length >= 2 ? A.common(caseId, { hideService: true }) : [];
    const dc = A.deviceChanges(caseId).changes;
    const co = subs.length >= 2 ? A.colocation(caseId, { tod: 'night' }) : [];
    const pt = A.patterns(caseId).filter((p) => !(p as { dismissed?: boolean }).dismissed);
    const seq = subs[0] ? A.towerSequence(caseId, { subject: subs[0].letter, from: Date.UTC(2026, 9, 14, 18), to: Date.UTC(2026, 9, 15, 6) }) : null;
    const ip = A.caseSessions(caseId);
    const tl = A.caseRecords(caseId);
    return { ...a, subs, top, com, dc, co, pt, seq, ip: ip.length, ipShared: new Set(ip.map((s) => s.public_ip)).size, tl: tl.length, dl: A.directLinks(caseId), net: A.common(caseId, {}).length };
  }),
  contacts: (caseId: string, p: { subject?: string; from?: number; to?: number }) => rt(() => { const { a } = runLog(caseId, 'F2', 'analysis.contacts.run', `subject ${p.subject}`); return { ...a, rows: A.contacts(caseId, { subjects: p.subject && p.subject !== 'all' ? [p.subject] : undefined, from: p.from, to: p.to }), subs: A.subjectsOf(caseId), night: A.nightLabel(caseId), version: A.QUERY_VERSIONS.contacts }; }),
  common: (caseId: string, p: { subjects?: string[]; tod?: 'night' | 'day' | 'all'; min?: number; hideService?: boolean }) => rt(() => {
    const { a } = runLog(caseId, 'F3', 'analysis.common.run', JSON.stringify(p));
    const all = A.common(caseId, { ...p, hideService: false });
    const rows = p.hideService ? all.filter((r) => !r.service) : all;
    return { ...a, rows, hiddenService: all.length - rows.length, direct: A.directLinks(caseId, { tod: p.tod }), subs: A.subjectsOf(caseId), night: A.nightLabel(caseId), version: A.QUERY_VERSIONS.common };
  }),
  timeline: (caseId: string, p: { from?: number; to?: number; subjects?: string[] }) => rt(() => {
    const { a } = runLog(caseId, 'F4', 'analysis.timeline.run');
    // Defaults come from the case: the reported hand over day when the complaint gives one, else the full authority period.
    const auths = db.authorities.filter((x) => x.caseId === caseId);
    const pf = auths.length ? Math.min(...auths.map((x) => x.scope.from)) : undefined, pt = auths.length ? Math.max(...auths.map((x) => x.scope.to)) : undefined;
    const ho = a.c.handover?.at, hd = ho != null ? Math.floor(ho / 86400000) * 86400000 : undefined;
    const presets: [string, number, number][] = [];
    if (hd != null && ho != null) presets.push(['Reported day', hd, hd + 86400000 - 60000], ['Hand over window', ho - 2 * 3600000, ho + 2 * 3600000]);
    if (pf != null && pt != null) presets.push(['Full authority period', pf, pt]);
    const from = p.from ?? presets[0]?.[1] ?? 0, to = p.to ?? presets[0]?.[2] ?? Date.now();
    return { ...a, from, to, presets, events: A.timeline(caseId, { ...p, from, to }), subs: A.subjectsOf(caseId) };
  }),
  location: (caseId: string, p0: { subject?: string; from?: number; to?: number; compare?: string }) => rt(() => {
    const k = getCase(caseId);
    // Defaults from the case: the first suspect, on the reported hand over day, else the whole authority period.
    const auths = db.authorities.filter((x) => x.caseId === caseId);
    const hd = k?.handover ? Math.floor(k.handover.at / 86400000) * 86400000 : undefined;
    const p = { ...p0, subject: p0.subject || A.suspects(caseId)[0]?.letter || A.subjectsOf(caseId)[0]?.letter || '',
      from: p0.from ?? hd ?? (auths.length ? Math.min(...auths.map((x) => x.scope.from)) : undefined),
      to: p0.to ?? (hd != null ? hd + 86400000 - 60000 : auths.length ? Math.max(...auths.map((x) => x.scope.to)) : undefined) };
    const { a } = runLog(caseId, 'F5', 'analysis.location.run', `subject ${p.subject}`);
    const centre = (ts: { lat: number; lon: number }[]) => (ts.length ? { lat: ts.reduce((x, t) => x + t.lat, 0) / ts.length, lon: ts.reduce((x, t) => x + t.lon, 0) / ts.length } : null);
    const places: { id: string; lat: number; lon: number; label: string; kind: 'handover' | 'dump' }[] = [];
    for (const d of X3.dumpSites(caseId)) { const c = centre(db.towers.filter((t) => t.site_id === d.key || t.area === d.label)); if (c) places.push({ id: `dump-${d.key}`, ...c, label: `Tower dump: ${d.label}`, kind: 'dump' }); }
    if (k?.handover?.site) { const c = centre(db.towers.filter((t) => t.area === k.handover!.site)); if (c) places.push({ id: 'handover', ...c, label: 'Reported hand over spot (from complaint)', kind: 'handover' }); }
    const main = A.towerSequence(caseId, p);
    const cmp = p.compare ? A.towerSequence(caseId, { ...p, subject: p.compare }) : null;
    const rings = p.compare ? A.colocation(caseId, { pair: [p.subject, p.compare], gap: 45 }).filter((o) => (p.from == null || o.a.start_ts >= p.from) && (p.to == null || o.a.start_ts <= p.to)) : [];
    const unknownAll = A.filterRecords(caseId, { subjects: [p.subject] }).filter((r) => r.cell_first && !A.towerOf(r.cell_first)).length;
    // The hand over window (two hours either side of the reported time) and where each suspect was in it.
    const ho = k?.handover?.at;
    const window = ho != null ? { from: ho - 2 * 3600000, to: ho + 2 * 3600000 } : undefined;
    const present = window ? A.suspects(caseId).map((sb) => { const rs = A.caseRecords(caseId).filter((r) => r.subject === sb.letter && r.start_ts >= window.from && r.start_ts <= window.to && r.cell_first); const near = rs.sort((x, y) => Math.abs(x.start_ts - ho!) - Math.abs(y.start_ts - ho!))[0]; return near ? { letter: sb.letter, area: A.towerOf(near.cell_first)?.area || 'Cell not in tower list', at: near.start_ts, n: rs.length } : null; }).filter((x): x is { letter: string; area: string; at: number; n: number } => !!x) : [];
    return { ...a, main, cmp, rings, usual: A.usualTowers(caseId, p.subject), towers: db.towers, subs: A.subjectsOf(caseId), unknownAll, subject: p.subject, from: p.from, to: p.to, places, handover: k?.handover, window, present };
  }),
  locationExported: (caseId: string, fmt: string) => { const c = ctx(); audit({ officer: c.officer.id, caseId, route: 'F5', event: 'analysis.location.exported', detail: fmt }); },
  colocation: (caseId: string, p: { pair?: string[]; gap?: number; tod?: 'night' | 'day' | 'all' }) => rt(() => { const { a } = runLog(caseId, 'F6', 'analysis.colocation.run'); return { ...a, rows: A.colocation(caseId, p), subs: A.subjectsOf(caseId), towers: db.towers }; }),
  devices: (caseId: string) => rt(() => { const { a } = runLog(caseId, 'F7', 'analysis.devices.run'); const d = A.deviceChanges(caseId); return { ...a, ...d, around: d.changes.map((ch) => { const rs = A.filterRecords(caseId, { subjects: [ch.subject] }).sort((x, y) => x.start_ts - y.start_ts); const i = rs.findIndex((r) => r.record_id === ch.after.record_id); return rs.slice(Math.max(0, i - 4), i + 4); }) }; }),
  ipdr: (caseId: string, p: { ip?: string; port?: number; t?: number }) => rt(() => {
    const { a } = runLog(caseId, 'F8', 'analysis.ipdr.lookup', JSON.stringify(p));
    const all = A.caseSessions(caseId);
    const match = p.ip || p.port || p.t != null ? A.ipdrMatch(caseId, p) : [];
    return { ...a, all, match, dest: A.ipdrDestinations(caseId), shared: [...new Set(all.map((s) => s.public_ip))] };
  }),
  patterns: (caseId: string) => rt(() => { const { a } = runLog(caseId, 'F9', 'analysis.patterns.run'); return { ...a, rows: A.patterns(caseId) as (A.Pattern & { dismissed: boolean })[], t: a.c.thresholds, dismissed: db.patternDismissed.filter((d) => d.caseId === caseId) }; }),
  setThresholds: (caseId: string, t: Partial<Thresholds>) => rt(() => { const c = ctx(); const { c: k } = requireEdit(c, caseId); const before = JSON.stringify(k.thresholds); Object.assign(k.thresholds, t); audit({ officer: c.officer.id, caseId, route: 'F9', event: 'analysis.thresholds.changed', detail: `${before} to ${JSON.stringify(k.thresholds)}` }); }),
  dismissPattern: (caseId: string, id: string, reason: string) => rt(() => { const c = ctx(); requireEdit(c, caseId); if (!reason.trim()) throw new ApiError(400, 'Give a reason.'); db.patternDismissed.push({ caseId, id, by: c.officer.id, at: now(), reason }); }),
  tower: (caseId: string, cell: string) => rt(() => { const { a } = runLog(caseId, 'F10', 'analysis.tower.viewed', cell); return { ...a, t: A.towerOf(cell), ...A.towerUse(caseId, cell), towers: db.towers }; }),
  /** Who links the subjects: suspects in one row, numbers shared by two or more of them, direct calls between them,
   * and per suspect a count of contacts nobody else shares. The complainant and related numbers are left out. */
  links: (caseId: string, p: { min?: number; tod?: 'night' | 'all'; service?: boolean; from?: number; to?: number }) => rt(() => {
    const { a } = runLog(caseId, 'F11', 'analysis.links.run', JSON.stringify(p));
    const subs = A.suspects(caseId);
    const letters = subs.map((x) => x.letter);
    const tod = p.tod === 'night' ? 'night' as const : undefined;
    const all = A.common(caseId, { subjects: letters, tod, hideService: !p.service, from: p.from, to: p.to });
    const rows = all.filter((r) => r.subjects.length >= 2 && r.total >= (p.min ?? 1)).sort((x, y) => y.subjects.length - x.subjects.length || y.total - x.total)
      .map((r) => ({ number: r.number, per: r.per, total: r.total, night: r.night, subjects: r.subjects, service: r.service, cites: r.records.map((x) => ({ fileId: x.file_id, row: x.row_no, recordId: x.record_id })) }));
    const sharedSet = new Set(all.filter((r) => r.subjects.length >= 2).map((r) => r.number));
    const subjNums = new Set(A.subjectsOf(caseId).map((x) => x.number));
    const others = subs.map((sb) => {
      const cs = A.contacts(caseId, { subjects: [sb.letter], tod, from: p.from, to: p.to }).filter((c) => !sharedSet.has(c.number) && !subjNums.has(c.number) && (p.service || /^\+\d{10,}$/.test(c.number)));
      return { letter: sb.letter, n: cs.length, records: cs.reduce((t, c) => t + c.count, 0) };
    });
    const direct = A.directLinks(caseId, { tod }).filter((d) => letters.includes(d.a) && letters.includes(d.b))
      .map((d) => { const rs = d.records.filter((r) => (p.from == null || r.start_ts >= p.from) && (p.to == null || r.start_ts <= p.to)); return { a: d.a, b: d.b, n: new Set(rs.map((r) => r.event_key || r.record_id)).size, cites: rs.map((x) => ({ fileId: x.file_id, row: x.row_no, recordId: x.record_id })) }; })
      .filter((d) => d.n > 0);
    return { ...a, subjects: subs.map((x) => ({ letter: x.letter, number: x.number })), rows, others, direct, night: A.nightLabel(caseId) };
  }),
  network: (caseId: string, p: { min: number; tod?: 'night' | 'all' }) => rt(() => {
    const { a } = runLog(caseId, 'F11', 'analysis.network.run');
    const subs = A.subjectsOf(caseId);
    const rows = A.contacts(caseId, { tod: p.tod === 'night' ? 'night' : undefined });
    const shared = new Set(A.common(caseId, { tod: p.tod === 'night' ? 'night' : undefined }).map((x) => x.number));
    const edges = rows.filter((r) => r.count >= p.min);
    const hidden = new Set(rows.filter((r) => r.count < p.min).map((r) => r.number));
    const nodes = new Map<string, { id: string; kind: 'subject' | 'shared' | 'other'; label: string; count: number }>();
    for (const s of subs) nodes.set(s.number, { id: s.number, kind: 'subject', label: s.letter, count: 0 });
    for (const e of edges) { if (!nodes.has(e.number)) nodes.set(e.number, { id: e.number, kind: shared.has(e.number) ? 'shared' : 'other', label: fmtMsisdn(e.number), count: 0 }); nodes.get(e.number)!.count += e.count; }
    for (const e of edges) hidden.delete(e.number);
    return { ...a, nodes: [...nodes.values()], edges: edges.map((e) => ({ from: subs.find((s) => s.letter === e.subject)!.number, to: e.number, count: e.count, subject: e.subject, records: e.records })), hidden: hidden.size };
  }),
};

// ---------- Assistant (G1 to G3) ----------
export const assistant = {
  home: async (caseId: string) => { const h = await unitHealth(); if (h?.ai === 'model' && !h.model.loaded) void unitWarm(); return rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    audit({ officer: c.officer.id, caseId, route: 'G1', event: 'assistant.opened' });
    return { ...a, suggestions: AS.suggestions(caseId), threads: db.threads.filter((t) => t.caseId === caseId).sort((x, y) => y.createdAt - x.createdAt), hasData: A.caseRecords(caseId).length > 0, aiMode: AS.aiMode(caseId), model: AS.modelLabel() };
  }); },
  /** Thread titles for the section panel; titles only, no answer content. */
  threads: (caseId: string) => rt(() => { const c = ctx(); caseAccess(c, caseId); return db.threads.filter((t) => t.caseId === caseId).sort((x, y) => y.createdAt - x.createdAt).slice(0, 8).map((t) => ({ id: t.id, title: t.title })); }, 10),
  ask: async (caseId: string, threadId: string | null, question: string, forced?: Partial<AS.Parsed>) => {
    await ready;
    const c0 = ctx(); caseAccess(c0, caseId);
    if (!hasRole(c0, 'IO', 'AN', 'SV')) throw new ApiError(403, 'Asking the assistant is open to investigating officers, analysts and supervisors.');
    // Tool choice: the local model on the unit server when it is up and holds this case, else the in-page parser.
    // A chip or "did you mean" choice (forced) skips the model: the officer has already picked.
    let routed: RouteChoice | null = null;
    const h = forced ? null : await unitHealth();
    if (h?.ai === 'model' && unitHasCase(h, caseId)) routed = await unitRoute(caseId, question);
    const byModel = routed?.by === 'model' || routed?.by === 'guard';
    const viaModel = routed && byModel ? AS.forcedFromModel(caseId, question, routed) : undefined;
    return rt(() => {
    const c = ctx();
    let t = threadId ? db.threads.find((x) => x.id === threadId) : undefined;
    if (!t) { t = { id: nextId('T', 4), caseId, title: question.slice(0, 80), createdBy: c.officer.id, createdAt: now(), answers: [] }; db.threads.push(t); }
    const isSv = hasRole(c, 'SV');
    audit({ officer: c.officer.id, caseId, route: 'G2', event: 'assistant.question', object: t.id, detail: `${isSv ? '[supervisor query] ' : ''}${question}` });
    const f = forced ?? viaModel;
    const { answer, allowed } = AS.run(caseId, question, f);
    if (routed) audit({ officer: c.officer.id, caseId, route: 'G2', event: 'assistant.tool_choice', object: t.id, detail: `${routed.choice} by ${routed.by}${routed.ms ? `, ${routed.ms} ms` : ''}${routed.model_error ? `; model error: ${routed.model_error}` : ''}${byModel && !viaModel ? '; not a composer tool, parser used' : ''}` });
    if (answer.call) audit({ officer: c.officer.id, caseId, route: 'G2', event: 'assistant.tool_call', object: t.id, detail: `${answer.call.tool} ${JSON.stringify(answer.call.params)}; ${answer.call.rows} rows` });
    let errs = [...AS.validate(answer as Answer, allowed), ...AS.validateChart(caseId, answer as Answer)];
    let final = answer;
    if (errs.length && answer.kind === 'answer') {
      // one retry with the validator message, then the template answer built only from the tool output
      const retry = AS.run(caseId, question, f);
      const errs2 = AS.validate(retry.answer as Answer, retry.allowed);
      final = errs2.length ? AS.templateAnswer(retry.answer as Answer) : retry.answer;
      errs = errs2.length ? [...errs, 'retried once; template answer used'] : [];
    }
    const chooser: Answer['chosenBy'] = forced ? 'officer' : routed?.by === 'guard' ? 'guard' : viaModel && routed?.by === 'model' ? 'model' : 'parser';
    const full: Answer = { ...final, n: t.answers.length + 1, askedBy: c.officer.id, at: now(), datasetVersion: getCase(caseId)!.datasetVersion, supervisor: isSv,
      chosenBy: chooser, routeMs: routed?.ms || undefined, model: chooser === 'model' ? AS.modelLabel(h) : chooser === 'guard' ? 'Safety guard on the unit server (guilt question)' : final.model } as Answer;
    t.answers.push(full);
    audit({ officer: c.officer.id, caseId, route: 'G2', event: 'assistant.answer', object: `${t.id}/${full.n}`, detail: `${full.kind}; ${full.citations.length} citations${errs.length ? '; validator: ' + errs.join(' ') : ''}` });
    addRecent(c.officer.id, `Assistant: ${t.title}`, `/cases/${caseId}/assistant/${t.id}`, caseId);
    return { thread: t, answer: full, validator: errs };
    }, routed ? 60 : 400);
  },
  thread: (caseId: string, threadId: string) => rt(() => { const c = ctx(); const a = caseAccess(c, caseId); const t = db.threads.find((x) => x.id === threadId && x.caseId === caseId); if (!t) throw new ApiError(404, 'Conversation not found.'); return { ...a, t, canAsk: hasRole(c, 'IO', 'AN', 'SV') && a.mode === 'edit' || hasRole(c, 'SV') }; }),
  answer: (caseId: string, threadId: string, n: number) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const t = db.threads.find((x) => x.id === threadId && x.caseId === caseId);
    const an = t?.answers.find((x) => x.n === n);
    if (!t || !an) throw new ApiError(404, 'Answer not found.');
    audit({ officer: c.officer.id, caseId, route: 'G3', event: 'assistant.answer.viewed', object: `${threadId}/${n}` });
    return { ...a, t, an, asker: officerName(an.askedBy), rows: an.citations.slice(0, 400).map((ct) => ({ ct, r: db.records.find((r) => r.record_id === ct.recordId), s: db.sessions.find((s) => s.session_id === ct.recordId) })) };
  }),
  feedback: (caseId: string, threadId: string, n: number, text: string) => rt(() => { const c = ctx(); const t = db.threads.find((x) => x.id === threadId)!; const an = t.answers.find((x) => x.n === n)!; an.feedback = { by: c.officer.id, at: now(), text }; db.flaggedAnswers.push({ caseId, thread: threadId, n, by: c.officer.id, at: now(), text }); audit({ officer: c.officer.id, caseId, route: 'G2', event: 'assistant.feedback', object: `${threadId}/${n}`, detail: text }); }),
  rename: (caseId: string, threadId: string, title: string) => rt(() => { const c = ctx(); const t = db.threads.find((x) => x.id === threadId)!; if (t.createdBy !== c.officer.id) throw new ApiError(403, 'Only the creator can rename this conversation.'); t.title = title; void caseId; }),
};

// ---------- Boards (H1 to H4) ----------
export const boards = {
  /** Boards across every case the officer can open. */
  all: () => rt(() => { const c = ctx(); audit({ officer: c.officer.id, route: 'H0', event: 'board.list.all' }); const ok = db.cases.filter((k) => k.unitId === c.unitId && (memberOf(k, c.officer.id) || hasRole(c, 'SV'))); return ok.flatMap((k) => db.boards.filter((b) => b.caseId === k.id && !b.archived).map((b) => ({ b, caseTitle: k.title }))).sort((x, y) => y.b.updatedAt - x.b.updatedAt); }),
  exported: (caseId: string, boardId: string, format: string) => { const c = ctx(); caseAccess(c, caseId); audit({ officer: c.officer.id, caseId, route: 'H2', event: 'board.exported', object: boardId, detail: format }); },
  /** Every AI or typed instruction change is one undo step and is logged. */
  instructionApplied: (caseId: string, boardId: string, text: string, edits: number) => { const c = ctx(); caseAccess(c, caseId); audit({ officer: c.officer.id, caseId, route: 'H2', event: 'board.instruction.applied', object: boardId, detail: `${edits} edits: ${text}` }); },
  list: (caseId: string) => rt(() => { const c = ctx(); const a = caseAccess(c, caseId); return { ...a, boards: db.boards.filter((b) => b.caseId === caseId && !b.archived), archived: db.boards.filter((b) => b.caseId === caseId && b.archived) }; }),
  create: (caseId: string, draft: boolean, title?: string, state?: BoardState) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (!hasRole(c, 'IO', 'AN')) throw new ApiError(403, 'Only investigating officers and analysts create boards.');
    const st = state || (draft ? BD.draftBoard(caseId) : { cards: [], lines: [] });
    const b: Board = { id: nextId('BD', 2), caseId, title: title || (draft ? `Draft board ${fmtDate(now())}` : 'Blank board'), status: 'Working', createdBy: c.officer.id, createdAt: now(), updatedAt: now(), state: st, versions: [{ n: 1, at: now(), by: c.officer.id, reason: draft ? 'Drafted from data' : 'Created', state: st }], drafted: draft };
    db.boards.push(b);
    audit({ officer: c.officer.id, caseId, route: 'H1', event: 'board.created', object: b.id, detail: draft ? 'drafted from data' : state ? 'from network' : 'blank' });
    return b;
  }, 300),
  duplicate: (caseId: string, id: string) => rt(() => { const c = ctx(); requireEdit(c, caseId); const s = db.boards.find((x) => x.id === id)!; const b: Board = { ...s, id: nextId('BD', 2), title: `${s.title} (copy)`, status: 'Working', frozenBy: undefined, createdBy: c.officer.id, createdAt: now(), updatedAt: now(), state: structuredClone(s.state), versions: [{ n: 1, at: now(), by: c.officer.id, reason: `Duplicated from ${s.id}`, state: structuredClone(s.state) }], archived: false }; db.boards.push(b); audit({ officer: c.officer.id, caseId, route: 'H1', event: 'board.created', object: b.id, detail: `duplicate of ${id}` }); return b; }),
  archive: (caseId: string, id: string, on = true) => rt(() => { const c = ctx(); requireEdit(c, caseId); const b = db.boards.find((x) => x.id === id)!; b.archived = on; audit({ officer: c.officer.id, caseId, route: 'H1', event: 'board.archived', object: id, detail: on ? 'archived' : 'restored' }); }),
  get: (caseId: string, id: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const b = db.boards.find((x) => x.id === id && x.caseId === caseId);
    if (!b) throw new ApiError(404, 'Board not found.');
    addRecent(c.officer.id, `Board ${b.id} ${b.title}`, `/cases/${caseId}/boards/${id}`, caseId);
    return { ...a, b, canEdit: a.mode === 'edit' && hasRole(c, 'IO', 'AN') && b.status !== 'Frozen', canComment: hasRole(c, 'SV', 'RV'), me: c.officer };
  }, 30),
  save: (caseId: string, id: string, state: BoardState, reason: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    const b = db.boards.find((x) => x.id === id)!;
    if (b.status === 'Frozen') throw new ApiError(400, `This board is frozen in report ${b.frozenBy}. Duplicate it to keep working.`);
    b.state = state; b.updatedAt = now();
    const last = b.versions[b.versions.length - 1];
    if (now() - last.at > 10 * 60000) b.versions.push({ n: b.versions.length + 1, at: now(), by: c.officer.id, reason: 'Automatic save after 10 minutes of editing', state: structuredClone(state) });
    audit({ officer: c.officer.id, caseId, route: 'H2', event: reason.startsWith('Instruction') ? 'board.instruction.applied' : 'board.edited', object: id, detail: reason });
  }, 20),
  share: (caseId: string, id: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    const b = db.boards.find((x) => x.id === id)!;
    b.status = 'Shared for review';
    b.versions.push({ n: b.versions.length + 1, at: now(), by: c.officer.id, reason: 'Shared for review', state: structuredClone(b.state) });
    notify({ to: 'RJ-CYB-1102', category: 'Review', caseId, text: `${c.officer.name} shared board ${id} for review.`, href: `/cases/${caseId}/boards/${id}`, action: 'Open board', detail: b.title });
    audit({ officer: c.officer.id, caseId, route: 'H2', event: 'board.shared', object: id });
  }),
  comment: (caseId: string, id: string, cardId: string, text: string) => rt(() => {
    const c = ctx(); caseAccess(c, caseId);
    const b = db.boards.find((x) => x.id === id)!;
    const card = b.state.cards.find((x) => x.id === cardId)!;
    card.comments = [...(card.comments || []), { by: c.officer.id, at: now(), text }];
    audit({ officer: c.officer.id, caseId, route: 'H2', event: 'board.comment', object: `${id}/${cardId}`, detail: text });
  }),
  nameVersion: (caseId: string, id: string, n: number, name: string) => rt(() => { const b = db.boards.find((x) => x.id === id)!; const v = b.versions.find((x) => x.n === n)!; v.name = name; void caseId; }),
  restore: (caseId: string, id: string, n: number) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    const b = db.boards.find((x) => x.id === id)!;
    const v = b.versions.find((x) => x.n === n)!;
    b.state = structuredClone(v.state);
    b.versions.push({ n: b.versions.length + 1, at: now(), by: c.officer.id, reason: `Restored from version ${n}`, state: structuredClone(v.state) });
    audit({ officer: c.officer.id, caseId, route: 'H3', event: 'board.version.restored', object: id, detail: `version ${n}` });
  }),
  printed: (caseId: string, id: string, size: string, pdf: boolean) => { const c = ctx(); audit({ officer: c.officer.id, caseId, route: 'H4', event: 'board.printed', object: id, detail: `${size}${pdf ? ', saved as PDF' : ''}` }); },
  pin: (caseId: string, boardId: string | 'new', card: Omit<import('./types').BoardCard, 'id' | 'x' | 'y' | 'w' | 'h'>) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (!hasRole(c, 'IO', 'AN')) throw new ApiError(403, 'Only investigating officers and analysts pin to boards.');
    let b = boardId === 'new' ? undefined : db.boards.find((x) => x.id === boardId);
    if (!b) { b = { id: nextId('BD', 2), caseId, title: 'Pinned items', status: 'Working', createdBy: c.officer.id, createdAt: now(), updatedAt: now(), state: { cards: [], lines: [] }, versions: [], drafted: false }; db.boards.push(b); b.versions.push({ n: 1, at: now(), by: c.officer.id, reason: 'Created by pinning', state: { cards: [], lines: [] } }); }
    if (b.status === 'Frozen') throw new ApiError(400, `Board ${b.id} is frozen. Choose another board.`);
    const maxY = b.state.cards.length ? Math.max(...b.state.cards.map((x) => x.y + x.h)) + 24 : 48;
    b.state.cards.push({ ...card, id: `pin-${Date.now()}`, x: 48, y: Math.round(maxY / 24) * 24, w: 264, h: 120 });
    b.updatedAt = now();
    audit({ officer: c.officer.id, caseId, route: 'H2', event: 'board.edited', object: b.id, detail: `pinned: ${card.title}` });
    return b.id;
  }),
};

// ---------- Findings (I1, I2) ----------
export const findings = {
  list: (caseId: string, status?: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    audit({ officer: c.officer.id, caseId, route: 'I1', event: 'finding.list.view' });
    const all = db.findings.filter((f) => f.caseId === caseId);
    const counts: Record<string, number> = { all: all.length };
    for (const f of all) counts[f.status.toLowerCase()] = (counts[f.status.toLowerCase()] || 0) + 1;
    return { ...a, list: status && status !== 'all' ? all.filter((f) => f.status.toLowerCase() === status) : all, counts };
  }),
  get: (caseId: string, id: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const f = db.findings.find((x) => x.id === id && x.caseId === caseId);
    if (!f) throw new ApiError(404, 'Finding not found.');
    const rows = f.citations.map((ct) => ({ ct, r: db.records.find((r) => r.record_id === ct.recordId), s: db.sessions.find((s) => s.session_id === ct.recordId) }));
    return { ...a, f, rows, me: c.officer.id, canVerify: f.author !== c.officer.id && hasRole(c, 'IO', 'SV') && (a.mode === 'edit' || hasRole(c, 'SV')), isAuthor: f.author === c.officer.id, others: a.c.members.filter((m) => !m.removed && m.officerId !== f.author && (m.caseRole === 'Lead IO' || m.caseRole === 'Co-investigator')).map((m) => m.officerId).concat(hasRole(c, 'SV') ? [] : ['RJ-CYB-1102']) };
  }),
  create: (caseId: string, x: { statement: string; citations: Citation[]; origin: Finding['origin']; observation?: boolean }) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (!hasRole(c, 'IO', 'AN')) throw new ApiError(403, 'Only investigating officers and analysts write findings.');
    if (!x.citations.length && !x.observation) throw new ApiError(400, 'A finding needs at least one citation. Save it as an officer observation instead.');
    const f: Finding = { id: nextFindingId(), caseId, statement: x.statement, citations: x.citations, status: 'Unverified', author: c.officer.id, createdAt: now(), origin: x.origin, observation: x.observation, versions: [], datasetVersion: getCase(caseId)!.datasetVersion };
    db.findings.push(f);
    audit({ officer: c.officer.id, caseId, route: 'I2', event: 'finding.created', object: f.id, detail: x.origin.label });
    return f;
  }),
  edit: (caseId: string, id: string, statement: string, citations?: Citation[]) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    const f = db.findings.find((x) => x.id === id)!;
    if (f.author !== c.officer.id) throw new ApiError(403, 'Only the author can edit this finding.');
    if (f.status !== 'Unverified') throw new ApiError(400, 'Verified findings are locked. Create a new finding that supersedes this one.');
    f.versions.push({ at: now(), statement: f.statement }); f.statement = statement; if (citations) f.citations = citations;
    audit({ officer: c.officer.id, caseId, route: 'I2', event: 'finding.edited', object: id });
  }),
  requestVerification: (caseId: string, id: string, verifier: string) => rt(() => {
    const c = ctx(); const f = db.findings.find((x) => x.id === id)!;
    if (verifier === f.author) throw new ApiError(400, 'You cannot verify a finding you wrote. Ask another officer.');
    f.requestedVerifier = verifier;
    notify({ to: verifier, category: 'Verification', caseId, text: `${c.officer.name} asked you to verify finding ${id} in ${caseId}.`, href: `/cases/${caseId}/findings/${id}?mode=verify`, action: 'Verify finding', detail: f.statement, pinnedUntilResolved: true });
    audit({ officer: c.officer.id, caseId, route: 'I2', event: 'finding.verification.requested', object: id, detail: verifier });
  }),
  verify: (caseId: string, id: string, checklist: string[]) => rt(() => {
    const c = ctx(); const f = db.findings.find((x) => x.id === id)!;
    if (f.author === c.officer.id) throw new ApiError(403, 'You cannot verify a finding you wrote. Ask another officer.');
    if (!hasRole(c, 'IO', 'SV')) throw new ApiError(403, 'Only investigating officers and supervisors verify findings.');
    if (checklist.length < 3) throw new ApiError(400, 'Tick all three checks before verifying.');
    f.status = 'Verified'; f.verifier = c.officer.id; f.verifiedAt = now(); f.checklist = checklist; f.needsReverify = false;
    db.notifications.filter((n) => n.href.includes(`/findings/${id}`) && n.category === 'Verification').forEach((n) => { n.read = true; n.pinnedUntilResolved = false; });
    notify({ to: f.author, category: 'Verification', caseId, text: `Finding ${id} was verified by ${c.officer.name}.`, href: `/cases/${caseId}/findings/${id}`, action: 'Open finding', detail: '' });
    audit({ officer: c.officer.id, caseId, route: 'I2', event: 'finding.verified', object: id });
  }),
  reject: (caseId: string, id: string, reason: string) => rt(() => {
    const c = ctx(); const f = db.findings.find((x) => x.id === id)!;
    if (f.author === c.officer.id) throw new ApiError(403, 'You cannot decide on a finding you wrote.');
    if (!reason.trim()) throw new ApiError(400, 'Give a reason for rejecting.');
    f.status = 'Rejected'; f.rejectReason = reason; f.verifier = c.officer.id; f.verifiedAt = now();
    notify({ to: f.author, category: 'Verification', caseId, text: `Finding ${id} was rejected by ${c.officer.name}.`, href: `/cases/${caseId}/findings/${id}`, action: 'Open finding', detail: reason });
    audit({ officer: c.officer.id, caseId, route: 'I2', event: 'finding.rejected', object: id, detail: reason });
  }),
  supersede: (caseId: string, id: string, by: string) => rt(() => { const c = ctx(); const f = db.findings.find((x) => x.id === id)!; f.status = 'Superseded'; f.supersededBy = by; audit({ officer: c.officer.id, caseId, route: 'I2', event: 'finding.edited', object: id, detail: `superseded by ${by}` }); }),
  fromAnswer: (caseId: string, threadId: string, n: number) => {
    const t = db.threads.find((x) => x.id === threadId)!; const an = t.answers.find((x) => x.n === n)!;
    return findings.create(caseId, { statement: an.lead, citations: an.citations.slice(0, 200), origin: { kind: 'assistant', ref: `/cases/${caseId}/assistant/${threadId}/answers/${n}`, label: `Assistant answer ${threadId}/${n}, tool ${an.call?.tool}` } });
  },
};

export const WORD_WARN = /\b(proves?|proved|guilty|culprit|mastermind|kingpin|certainly|definitely|confirms? that .* (did|committed)|accused)\b/i;

// ---------- Reports (I3 to I7) ----------
export const TEMPLATES = [
  { id: 'analysis', name: 'Analysis report for seniors', desc: 'Narrative report with findings, tables and board snapshot.', annexure: false },
  { id: 'annexure', name: 'Call analysis annexure for charge sheet', desc: 'Verified findings only, with source table and file hashes.', annexure: true },
  { id: 'interim', name: 'Interim progress note', desc: 'One page update for the supervisor.', annexure: false },
];
export const reports = {
  list: (caseId: string) => rt(() => { const c = ctx(); const a = caseAccess(c, caseId); audit({ officer: c.officer.id, caseId, route: 'I3', event: 'report.list.view' }); return { ...a, list: db.reports.filter((r) => r.caseId === caseId) }; }),
  material: (caseId: string) => rt(() => { const c = ctx(); const a = caseAccess(c, caseId); return { ...a, findings: db.findings.filter((f) => f.caseId === caseId && (f.status === 'Verified' || f.status === 'Unverified')), boards: db.boards.filter((b) => b.caseId === caseId && !b.archived), templates: TEMPLATES }; }),
  create: (caseId: string, template: string, title: string, include: { findings: string[]; boards: string[]; hashes: boolean; unverifiedAppendix: boolean }) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (!hasRole(c, 'IO', 'AN')) throw new ApiError(403, 'Only investigating officers and analysts create reports.');
    const tpl = TEMPLATES.find((t) => t.id === template)!;
    const fs = include.findings.map((id) => db.findings.find((f) => f.id === id)!);
    if (tpl.annexure && fs.some((f) => f.status !== 'Verified')) throw new ApiError(400, 'Charge sheet annexures accept verified findings only.');
    const k = getCase(caseId)!;
    const blocks: ReportBlock[] = [
      { id: 'b1', kind: 'heading', text: '1. Case particulars and legal authority' },
      { id: 'b2', kind: 'text', text: `Case ${k.id}, FIR ${k.fir}, ${k.ps}. ${k.title}. Records processed under ${db.authorities.filter((x) => x.caseId === caseId).map((x) => `${x.ref} dated ${fmtDate(x.date)} (${x.authorisedBy})`).join('; ')}.` },
    ];
    if (include.hashes) blocks.push({ id: 'b3', kind: 'heading', text: '2. Evidence files and hashes' }, { id: 'b4', kind: 'hashes', insertedAt: now() });
    blocks.push({ id: 'b5', kind: 'heading', text: `${include.hashes ? 3 : 2}. Verified findings` });
    fs.filter((f) => f.status === 'Verified').forEach((f, i) => blocks.push({ id: `bf${i}`, kind: 'finding', ref: f.id, insertedAt: now(), snapshot: f.statement }));
    include.boards.forEach((b, i) => blocks.push({ id: `bb${i}`, kind: 'board', ref: b, insertedAt: now() }));
    blocks.push({ id: 'b6', kind: 'heading', text: 'Limitations' }, { id: 'b7', kind: 'text', text: 'Tower shows approximate coverage area, not an exact position. Shared numbers show contact, not intent. Findings were verified by a second officer as recorded against each item.' });
    const unv = fs.filter((f) => f.status !== 'Verified');
    if (unv.length && include.unverifiedAppendix && !tpl.annexure) { blocks.push({ id: 'ba', kind: 'heading', text: 'Appendix: unverified material (not relied upon)' }); unv.forEach((f, i) => blocks.push({ id: `bu${i}`, kind: 'finding', ref: f.id, insertedAt: now(), snapshot: f.statement })); }
    const r: Report = { id: nextId('RP', 2), caseId, title, template, status: 'Draft', author: c.officer.id, createdAt: now(), updatedAt: now(), blocks, comments: [], versions: [{ at: now(), by: c.officer.id }], appendixUnverified: include.unverifiedAppendix };
    db.reports.push(r);
    audit({ officer: c.officer.id, caseId, route: 'I4', event: 'report.created', object: r.id, detail: tpl.name });
    return r;
  }),
  get: (caseId: string, id: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    const r = db.reports.find((x) => x.id === id && x.caseId === caseId);
    if (!r) throw new ApiError(404, 'Report not found.');
    addRecent(c.officer.id, `Report ${r.id} ${r.title}`, `/cases/${caseId}/reports/${id}`, caseId);
    const fs = db.findings.filter((f) => f.caseId === caseId);
    const checks: string[] = [];
    for (const b of r.blocks) {
      if (b.kind === 'finding') { const f = fs.find((x) => x.id === b.ref); if (f && f.status !== 'Verified' && !r.blocks.slice(0, r.blocks.indexOf(b)).some((x) => x.kind === 'heading' && x.text?.startsWith('Appendix'))) checks.push(`Finding ${f.id} is ${f.status.toLowerCase()} and sits outside the appendix.`); if (f && b.snapshot && b.snapshot !== f.statement) checks.push(`Finding ${f.id} changed since it was inserted.`); if (f && !f.citations.length) checks.push(`Finding ${f.id} has no citations.`); }
      if (b.kind === 'text' && b.text && WORD_WARN.test(b.text)) checks.push(`Wording that claims more than the data: "${b.text.match(WORD_WARN)![0]}".`);
      if (b.proposed) checks.push('Proposed text has not been accepted or edited.');
    }
    return { ...a, r, findings: fs, boards: db.boards.filter((b) => b.caseId === caseId), files: db.files.filter((f) => f.caseId === caseId).map(strip), checks, me: c.officer.id, canEdit: a.mode === 'edit' && hasRole(c, 'IO', 'AN') && (r.status === 'Draft' || r.status === 'Changes requested'), canComment: hasRole(c, 'SV', 'RV'), reviewers: db.officers.filter((o) => o.postings.some((p) => p.roles.includes('SV') || p.roles.includes('RV'))) };
  }, 30),
  save: (caseId: string, id: string, blocks: ReportBlock[], title?: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    const r = db.reports.find((x) => x.id === id)!;
    if (r.status === 'Issued') throw new ApiError(400, 'Issued reports cannot be edited. Create a correction report.');
    r.blocks = blocks; if (title) r.title = title; r.updatedAt = now();
    if (now() - r.versions[r.versions.length - 1].at > 60000) r.versions.push({ at: now(), by: c.officer.id });
    audit({ officer: c.officer.id, caseId, route: 'I5', event: 'report.edited', object: id });
  }, 20),
  /** Adds a chart's finding from an Ask answer to the latest draft report, as text that names its source. */
  addFromAnswer: (caseId: string, text: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    const r = db.reports.filter((x) => x.caseId === caseId && (x.status === 'Draft' || x.status === 'Changes requested')).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (!r) throw new ApiError(404, 'No draft report in this case. Start a report first.');
    r.blocks.push({ id: `b${Date.now()}`, kind: 'text', text, proposed: true, insertedAt: now() }); r.updatedAt = now();
    audit({ officer: c.officer.id, caseId, route: 'G2', event: 'report.block.added', object: r.id, detail: 'from an Ask chart' });
    return { id: r.id, title: r.title };
  }, 20),
  propose: (caseId: string) => rt(() => {
    const vf = db.findings.filter((f) => f.caseId === caseId && f.status === 'Verified');
    if (!vf.length) throw new ApiError(400, 'No verified findings to draft from.');
    return `Verified findings in this case record the following. ${vf.map((f) => `${f.statement} (finding ${f.id}, verified by ${officerName(f.verifier)} on ${fmtDate(f.verifiedAt!)})`).join(' ')}`;
  }),
  sendReview: (caseId: string, id: string, reviewer: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    const r = db.reports.find((x) => x.id === id)!;
    r.status = 'In review'; r.reviewer = reviewer; r.submittedVersion = r.versions.length;
    notify({ to: reviewer, category: 'Review', caseId, text: `${c.officer.name} sent report ${id} for your review.`, href: `/cases/${caseId}/reports/${id}/review`, action: 'Review report', detail: r.title, pinnedUntilResolved: true });
    audit({ officer: c.officer.id, caseId, route: 'I5', event: 'report.review.requested', object: id, detail: reviewer });
  }),
  comment: (caseId: string, id: string, quote: string, text: string, replyTo?: string) => rt(() => {
    const c = ctx(); caseAccess(c, caseId);
    const r = db.reports.find((x) => x.id === id)!;
    if (replyTo) r.comments.find((x) => x.id === replyTo)!.replies.push({ by: c.officer.id, at: now(), text });
    else { r.comments.push({ id: nextId('RC', 3), by: c.officer.id, at: now(), quote, text, replies: [] }); notify({ to: r.author, category: 'Review', caseId, text: `${c.officer.name} commented on report ${id}.`, href: `/cases/${caseId}/reports/${id}`, action: 'Open report', detail: text }); }
    audit({ officer: c.officer.id, caseId, route: 'I6', event: 'report.commented', object: id });
  }),
  decide: (caseId: string, id: string, decision: 'Changes requested' | 'Approved', note: string) => rt(() => {
    const c = ctx();
    if (decision === 'Approved' && !hasRole(c, 'SV')) throw new ApiError(403, 'Only a supervisor approves reports.');
    if (!hasRole(c, 'SV', 'RV')) throw new ApiError(403, 'Only supervisors and legal reviewers decide on reports.');
    const r = db.reports.find((x) => x.id === id)!;
    r.status = decision;
    if (decision === 'Approved') { r.approvedBy = c.officer.id; r.approvedAt = now(); }
    db.notifications.filter((n) => n.href.includes(`/reports/${id}/review`)).forEach((n) => { n.read = true; n.pinnedUntilResolved = false; });
    notify({ to: r.author, category: 'Review', caseId, text: `Report ${id}: ${decision.toLowerCase()} by ${c.officer.name}.`, href: `/cases/${caseId}/reports/${id}`, action: 'Open report', detail: note });
    audit({ officer: c.officer.id, caseId, route: 'I6', event: decision === 'Approved' ? 'report.approved' : 'report.changes_requested', object: id, detail: note });
  }),
  issue: (caseId: string, id: string, rendered: string) => rt(() => {
    const c = ctx(); requireEdit(c, caseId);
    if (!hasRole(c, 'IO')) throw new ApiError(403, 'Only the investigating officer issues reports.');
    const r = db.reports.find((x) => x.id === id)!;
    if (r.status !== 'Approved') throw new ApiError(400, 'A report can be issued only after supervisor approval.');
    r.status = 'Issued'; r.issuedAt = now(); r.issueNo = `${caseId}/RPT/${String(db.reports.filter((x) => x.status === 'Issued').length).padStart(3, '0')}`;
    r.hash = sha256Text(rendered);
    for (const b of r.blocks.filter((x) => x.kind === 'board')) { const bd = db.boards.find((x) => x.id === b.ref); if (bd) { bd.status = 'Frozen'; bd.frozenBy = r.id; } }
    audit({ officer: c.officer.id, caseId, route: 'I7', event: 'report.issued', object: id, detail: `${r.issueNo}, SHA-256 ${r.hash}` });
    return r;
  }, 400),
  downloaded: (caseId: string, id: string, fmt: string) => { const c = ctx(); audit({ officer: c.officer.id, caseId, route: 'I7', event: 'report.downloaded', object: id, detail: fmt }); },
};

export { fmtDateTime };

export interface Stage { key: string; label: string; state: 'done' | 'fail' | 'wait'; detail: string; ms: number; rowsIn?: number; rowsOut?: number; href?: string }
/** Pipeline stages: Received, Detected, Mapped, Normalised, Checked, Published. Times are measured from row counts on this server. */
export function stagesOf(f: EvidenceFile): Stage[] {
  const mapped = f.status !== 'Needs mapping';
  const issues = Object.entries(f.issues).filter(([, n]) => n > 0);
  const v = db.versions.filter((x) => x.caseId === f.caseId && x.reason.includes(f.id)).slice(-1)[0];
  const base = `/cases/${f.caseId}/evidence/${f.id}`;
  const rows = f.rowsTotal;
  return [
    { key: 'received', label: 'Received', state: f.clientSha256 === f.sha256 ? 'done' : 'fail', detail: f.clientSha256 === f.sha256 ? 'Original stored write once. Browser and server SHA-256 match.' : 'Browser and server hashes differ. Upload again.', ms: 40 + Math.round(f.size / 40000), rowsIn: rows, rowsOut: rows, href: base },
    { key: 'detected', label: 'Detected', state: 'done', detail: `${f.operator} ${f.type}${f.formatMatch ? `, layout ${f.formatMatch.name} (${Math.round(f.formatMatch.score * 100)} percent match)` : ', no saved layout'}, delimiter "${f.delimiter === '\t' ? 'tab' : f.delimiter}", UTF-8.`, ms: 12, rowsIn: rows, rowsOut: rows },
    { key: 'mapped', label: 'Mapped', state: mapped ? 'done' : 'fail', detail: mapped ? (f.formatId ? 'Saved operator layout applied automatically.' : `Mapping version ${f.mappingVersion} set by an officer.`) : 'Columns need mapping before the rows can be read.', ms: mapped ? 8 + Math.round(rows / 400) : 0, href: `${base}/mapping` },
    { key: 'normalised', label: 'Normalised', state: mapped ? 'done' : 'wait', detail: 'Numbers to E.164, times to IST, durations in seconds, call types, cell IDs trimmed, IMEI check digit.', ms: mapped ? 20 + Math.round(rows / 60) : 0, rowsIn: mapped ? rows : undefined, rowsOut: mapped ? rows : undefined },
    { key: 'checked', label: 'Checked', state: mapped ? 'done' : 'wait', detail: mapped ? (issues.length ? issues.map(([k, n]) => `${n} ${k.replace(/_/g, ' ')}`).join(', ') + '.' : 'No problems found.') : 'Waiting for mapping.', ms: mapped ? 15 + Math.round(rows / 90) : 0, rowsIn: mapped ? rows : undefined, rowsOut: mapped ? f.rowsClean : undefined, href: mapped ? `${base}/quality` : undefined },
    { key: 'published', label: 'Published', state: mapped && f.status !== 'Excluded' ? 'done' : 'wait', detail: f.status === 'Excluded' ? 'Excluded from analysis by an officer.' : v ? `Dataset version ${v.n}, ${v.records} records in the case. Analyses rerun.` : mapped ? 'In the current dataset version.' : 'Waiting for mapping.', ms: mapped ? 30 : 0, rowsOut: mapped && f.status !== 'Excluded' ? f.rowsClean : undefined },
  ];
}

async function uploadInPage(caseId: string, name: string, bytes: Uint8Array, clientHash: string, prov: Provenance, typeOverride?: FileType, duplicateReason?: string): Promise<ReturnType<typeof strip>> {
  await I.loadXlsx();
  return rt(() => {


      const c = ctx(); requireEdit(c, caseId);
      if (!hasRole(c, 'IO', 'AN')) throw new ApiError(403, 'Only investigating officers and analysts can add files.');
      let f: EvidenceFile;
      try { f = I.receive({ caseId, name, bytes, clientHash, provenance: prov, officer: c.officer.id, typeOverride, duplicateReason }); }
      catch (e) { if (e instanceof I.IngestError) throw new ApiError(e.code === 'duplicate' ? 409 : 400, e.message); throw e; }
      const job = { id: nextId('J', 3), kind: 'Import', caseId, label: `Processing ${f.name}`, progress: 5, status: 'Running' as const, startedAt: now(), minutesLeft: Math.max(1, Math.round(f.rowsTotal / 4000)) };
      db.jobs.push(job);
      if (f.formatId) {
        f.status = 'Processing';
        const stepJob = (p: number) => setTimeout(() => {
          job.progress = p;
          if (p >= 100) {
            try { I.applyMapping({ fileId: f.id, mapping: f.mapping!, dateOrder: (f.dateFormat as I.DateOrder) || 'DMY', officer: c.officer.id, route: 'D2' }); }
            catch { f.status = 'Needs mapping'; }
            (job as { status: string }).status = 'Done';
            const issues = Object.values(f.issues).reduce((x, y) => x + y, 0);
            notify({ to: c.officer.id, category: 'Data', caseId, text: `${f.name} is ready. ${f.rowsClean} rows, ${issues} issues to review.`, href: `/cases/${caseId}/evidence/${f.id}/quality`, action: 'Open quality report', detail: `Format ${f.formatMatch?.name}. SHA-256 ${f.sha256.slice(0, 10)}.` });
          } else stepJob(p + 30);
        }, 500);
        stepJob(35);
      } else {
        job.status = 'Done' as never;
        notify({ to: c.officer.id, category: 'Data', caseId, text: `${f.name} needs column mapping.`, href: `/cases/${caseId}/evidence/${f.id}/mapping`, action: 'Map columns', detail: 'No saved operator format matched the header.' });
      }
      return strip(f);
    }, 200);
}
