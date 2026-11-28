// Demo seed: the organisers' PS03 dataset as case CR-2026-0214. Every file enters through the real importer
// (receive: hash, provenance, custody, then the operator format parser). Nothing is inserted directly.
import { db } from '../store';
import { audit, setAuditClock } from '../audit';
import * as I from '../ingest';
import * as X from '../analytics2';
import * as BD from '../boards';
import { markReady, notify } from '../core';
import { restore, startSaving } from '../persist';
import type { Ps03File } from './files';
import { loadTrainingFixtures } from '../fixtures';
import { TRAINING } from '../../lib/mode';
import { loadLrn } from './ingest';
import './ingest';
import { sha256Text } from '../../lib/sha256';
import { ist, nowIst } from '../../lib/format';
import type { Answer, Case, Citation } from '../types';
import * as AS from '../assistant';

export const K = 'CR-2026-0214';
export const PS03_SUBJECTS: [string, string, string, 'subject' | 'complainant' | 'related'][] = [
  ['S1', '+919001472836', 'Airtel, Jaipur (Malviya Nagar). CDR in two parts', 'subject'],
  ['S2', '+917340512998', 'Jio. The number that called the complainant', 'subject'],
  ['S3', '+919784031562', 'Vodafone Idea, Ajmer', 'subject'],
  ['S4', '+919667204418', 'Airtel, Ajmer', 'subject'],
  ['S5', '+919799163240', 'Vodafone Idea, Kishangarh', 'subject'],
  ['S6', '+916377912045', 'Jio, Jaipur (Jhotwara)', 'subject'],
  ['V', '+919829563104', 'Complainant. Records given with consent', 'complainant'],
  ['N1', '+919772650381', 'Number that came up in the first analysis. CDR received later', 'related'],
];
/** Order of import: tower list first, then CDRs by number, then IMEI CDRs, then the damaged copy, then tower dumps. */
const ORDER = [/cell_master/, /9001472836_1/, /9001472836_2/, /9667204418/, /9829563104/, /7340512998/, /6377912045/, /9784031562_404127731_INC202609301142\.csv/, /9799163240/, /9772650381/, /86617960298290/, /013048126542806/, /received copy/, /05_tower_dump\/airtel/, /05_tower_dump\/jio/, /05_tower_dump\/vi/];

let T = ist(2026, 10, 14, 10, 0);
const at = (t: number) => { T = t; };

export async function seedPs03(src?: { files: Ps03File[]; brief?: string }) {
  // tests read the shipped PS03 folder; the page always passes the files the unit server gave this officer
  if (!src && import.meta.env.MODE === 'test') { const f = await import('./files'); src = { files: await f.loadFiles(), brief: await f.brief() }; }
  if (!src) throw new Error('The training data comes from the unit server.');
  loadTrainingFixtures(db);
  setAuditClock(() => T);
  I.setIngestClock(() => T);
  const IO = 'RJ-CYB-2231', CO = 'RJ-CYB-2417', AN = 'RJ-CYB-3058';
  // Unit and example cases. The old training case and its invented files are not part of the demo.
  const u = db.units[0];
  Object.assign(u, { name: 'Cyber Police Station, Ajmer', code: 'CYB-AJM', letterhead: 'Cyber Police Station, Ajmer, Rajasthan Police' });
  const io = db.officers.find((o) => o.id === IO)!; io.designation = 'Inspector (Cyber), Ajmer';
  db.cases = db.cases.filter((c) => c.id === 'CR-2025-0877' || c.id === 'CR-2026-0098');
  for (const c of db.cases) Object.assign(c, { status: 'Closed', closedAt: c.closedAt || ist(2026, 8, 30, 16), description: 'Example, no data.', ps: 'Cyber PS Ajmer' });
  db.authorities = db.authorities.filter((a) => db.cases.some((c) => c.id === a.caseId));
  const base = db.cases[0];
  const kase: Case = {
    ...base, id: K, title: 'Extortion with morphed photos, Ajmer', fir: '214/2026', ps: 'Cyber PS Ajmer', crimeHead: 'Extortion', status: 'Active', severity: 'S2',
    severityInputs: { amount: 650000, threat: true }, handover: { at: ist(2026, 9, 24, 15, 30), label: 'Reported hand over spot (from complaint): Panchsheel Circle, Vaishali Nagar, Ajmer', site: 'Vaishali Nagar, Ajmer' }, closedAt: undefined, closureReason: undefined, retentionDate: undefined, legalHold: undefined,
    description: 'u/s 308(2), 308(5), 61(2) BNS and 66D IT Act. Repeated threatening calls from 7340512998 from 4 Sep 2026; Rs 6.5 lakh handed over near Panchsheel Circle, Vaishali Nagar, Ajmer on 24 Sep 2026 at about 15:30 to two men on a motorcycle.',
    complainantRef: 'Complaint of 26-09-2026, Cyber PS Ajmer', createdAt: ist(2026, 9, 26, 12, 0), createdBy: IO, crossCase: true,
    instructions: 'Records period 01-09-2026 to 10-10-2026, IST. Treat the complainant as a witness, never as a subject. Hand over window 24-09-2026 15:00 to 17:00.',
    playbookId: undefined, playbookVersion: undefined, nextSteps: [], datasetVersion: 0, dismissedSuggestions: [],
    members: [
      { officerId: IO, caseRole: 'Lead IO', addedAt: ist(2026, 9, 26, 12, 0), addedBy: IO, lastOpened: ist(2026, 11, 26, 17, 0) },
      { officerId: CO, caseRole: 'Co-investigator', addedAt: ist(2026, 9, 26, 12, 5), addedBy: IO, lastOpened: ist(2026, 11, 25, 16, 0) },
      { officerId: AN, caseRole: 'Analyst', addedAt: ist(2026, 9, 26, 12, 6), addedBy: IO, lastOpened: ist(2026, 11, 26, 9, 40) },
      { officerId: 'RJ-LGL-0412', caseRole: 'Reviewer', addedAt: ist(2026, 10, 20, 15, 0), addedBy: IO },
    ],
    purposeConfirmed: { by: IO, at: ist(2026, 9, 26, 12, 2) },
  };
  db.cases.unshift(kase);
  db.authorities.push({
    id: 'LA-14', caseId: K, kind: 'Requisition under authority of SP Ajmer', ref: 'REQ/CYB-AJM/2026/214', date: ist(2026, 9, 27), authorisedBy: 'SP Ajmer',
    scope: { numbers: PS03_SUBJECTS.map((s) => s[1]), from: ist(2026, 9, 1), to: ist(2026, 10, 10, 23, 59, 59), types: ['CDR', 'CDR by IMEI', 'Tower dump', 'Tower list'] },
    purpose: 'Investigation of FIR 214/2026: CDRs of six numbers and the complainant (with consent), two IMEI wise CDRs, one further number, and tower dumps of 24-09-2026.',
    docName: 'REQ-CYB-AJM-2026-214.pdf', addedBy: IO, addedAt: ist(2026, 9, 27, 11, 0), history: [], comments: [],
  });
  for (const [code, number, label, role] of PS03_SUBJECTS) db.subjects.push({ caseId: K, letter: code, number, label, role, addedAt: ist(2026, 9, 27, 11, 5), labelHistory: [] });
  db.documents.push({ id: 'DOC-01', caseId: K, title: 'Case brief, FIR 214/2026', kind: 'FIR', source: "Organisers' demo dataset", receivedOn: ist(2026, 11, 27), pages: [(src.brief || 'Case brief held on the unit server.').slice(0, 6000)] });

  // Files through the importer, in order
  const all = src.files;
  loadLrn(all.find((f) => /lrn_operator_codes/.test(f.path))!.text);
  const files = ORDER.flatMap((re) => all.filter((f) => re.test(f.path)));
  let n = 0;
  for (const f of files) {
    n++;
    at(ist(2026, 10, 14, 10, 0) + n * 5 * 60000);
    const bytes = new TextEncoder().encode(f.text);
    const hash = sha256Text(f.text);
    const op = /airtel/.test(f.path) ? 'Airtel' : /jio/.test(f.path) ? 'Jio' : /vi\//.test(f.path) ? 'Vodafone Idea' : 'Unit';
    const file = I.receive({ caseId: K, name: f.name, bytes, clientHash: hash, officer: AN, route: 'D2', fileId: `F-${String(n).padStart(4, '0')}`,
      provenance: { authorityId: 'LA-14', sender: `${op} nodal officer`, receivedOn: ist(2026, 10, 14), medium: "Organisers' demo dataset, 27-11-2026" } });
    file.custody.push({ at: T, by: 'System', what: f.manifest && f.manifest.sha256 === hash ? 'SHA-256 matches MANIFEST.csv, the hash at receipt' : 'SHA-256 does not match MANIFEST.csv', hashOk: !!f.manifest && f.manifest.sha256 === hash });
  }
  // Synthetic training images, drawn by tools/make-training-images.mjs: no photos, no faces.
  const images = import.meta.glob('./images/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  const IMG: [string, string, string][] = [
    ['complaint-scan.svg', 'Complainant, through the SHO', 'Complaint copy, scanned at the station'],
    ['threat-messages.svg', 'Complainant', 'Screenshot from the complainant, with consent'],
    ['cctv-panchsheel.svg', 'Traffic control room, Ajmer', 'CCTV still exported on request'],
  ];
  for (const [name, sender, medium] of IMG) {
    const text = images[`./images/${name}`];
    if (!text) continue;
    n++;
    at(ist(2026, 10, 16, 11, 0) + n * 60000);
    const hash = sha256Text(text);
    I.receive({ caseId: K, name, bytes: new TextEncoder().encode(text), clientHash: hash, officer: IO, route: 'D2', fileId: `F-${String(n).padStart(4, '0')}`,
      provenance: { authorityId: 'LA-14', sender, receivedOn: ist(2026, 10, 16), medium: `${medium}. Synthetic training image` } });
  }
  db.counters['F'] = n;

  // First work items, made the way officers make them
  at(ist(2026, 10, 15, 11, 0));
  const hub = db.records.filter((r) => r.case_id === K && r.req === 'number' && !r.flags.includes('same_event') && !r.flags.includes('duplicate') && r.b_party === '+919772650381' && /^S\d$/.test(r.subject) && r.service !== 'SMS');
  const cites = (rs: typeof hub): Citation[] => rs.map((r) => ({ fileId: r.file_id, row: r.row_no, recordId: r.record_id }));
  db.findings.push({ id: 'F-01', caseId: K, statement: 'All six subjects were in voice contact with 9772650381 between 01-09-2026 and 10-10-2026.', citations: cites(hub), status: 'Verified', author: AN, createdAt: T,
    origin: { kind: 'analysis', ref: `/cases/${K}/analysis/common`, label: 'Common numbers' }, versions: [], verifier: IO, verifiedAt: ist(2026, 10, 16, 10, 0), checklist: ['Rows opened', 'Method fits', 'Wording states facts'], datasetVersion: kase.datasetVersion });
  const dmg = db.files.find((f) => f.caseId === K && f.status === 'Damaged');
  if (dmg) db.findings.push({ id: 'F-02', caseId: K, statement: `${dmg.name} is a spreadsheet re-saved copy of ${dmg.pairedWith}; long numbers lost digits. The original is used for analysis.`, citations: db.records.filter((r) => r.file_id === dmg.id).slice(0, 5).map((r) => ({ fileId: r.file_id, row: r.row_no, recordId: r.record_id })),
    status: 'Unverified', author: AN, createdAt: T, origin: { kind: 'analysis', ref: `/cases/${K}/evidence/${dmg.id}`, label: 'Data quality' }, versions: [], datasetVersion: kase.datasetVersion, requestedVerifier: IO });
  db.counters['FND'] = db.findings.length;
  audit({ officer: AN, caseId: K, route: 'I2', event: 'finding.created', object: 'F-01' });
  at(ist(2026, 10, 16, 15, 0));
  const st = BD.draftBoard(K);
  db.boards.push({ id: 'BD-01', caseId: K, title: 'Case board, drafted from data', status: 'Working', createdBy: IO, createdAt: T, updatedAt: T, state: st, versions: [{ n: 1, at: T, by: IO, reason: 'Drafted from data', state: structuredClone(st) }], drafted: true });

  // A first Ask thread: two of the IO's questions, answered by the tools on the imported records.
  const ask = (threadId: string, by: string, q: string, when: number) => {
    at(when);
    let t = db.threads.find((x) => x.id === threadId);
    if (!t) { t = { id: threadId, caseId: K, title: q.slice(0, 80), createdBy: by, createdAt: T, answers: [] }; db.threads.push(t); }
    const { answer } = AS.run(K, q);
    audit({ officer: by, caseId: K, route: 'G2', event: 'assistant.question', object: threadId, detail: q });
    const full = { ...answer, n: t.answers.length + 1, askedBy: by, at: T, datasetVersion: kase.datasetVersion } as Answer;
    t.answers.push(full);
    audit({ officer: by, caseId: K, route: 'G2', event: 'assistant.answer', object: `${threadId}/${full.n}`, detail: `${full.citations.length} citations` });
  };
  ask('T-0001', IO, 'Who are the main contacts of each suspect, and is there a common number?', ist(2026, 10, 15, 12, 0));
  ask('T-0001', IO, 'Did anyone change handset or SIM?', ist(2026, 10, 15, 12, 6));
  db.counters['T'] = Math.max(db.counters['T'] || 0, 1);

  // A report draft from the verified finding, the hashes and the board. Wording states facts only.
  at(ist(2026, 10, 17, 16, 0));
  db.reports.push({
    id: 'RP-01', caseId: K, title: 'Call analysis report, CR-2026-0214', template: 'analysis', status: 'Draft', author: IO, createdAt: T, updatedAt: T,
    blocks: [
      { id: 'b1', kind: 'heading', text: '1. Case particulars and legal authority' },
      { id: 'b2', kind: 'text', text: 'Case CR-2026-0214, FIR 214/2026, Cyber Police Station, Ajmer. Extortion by threat of morphed photographs. Call records of six numbers and of the complainant (with consent), two IMEI wise CDRs and tower dumps of 24-09-2026 were obtained under REQ/CYB-AJM/2026/214, period 01-09-2026 to 10-10-2026.' },
      { id: 'b3', kind: 'heading', text: '2. Evidence files and hashes' }, { id: 'b4', kind: 'hashes', insertedAt: T },
      { id: 'b5', kind: 'heading', text: '3. Shared contacts' }, { id: 'b6', kind: 'finding', ref: 'F-01', insertedAt: T, snapshot: db.findings.find((f) => f.id === 'F-01')!.statement },
      { id: 'b7', kind: 'heading', text: '4. Board' }, { id: 'b8', kind: 'board', ref: 'BD-01', insertedAt: T },
      { id: 'b9', kind: 'heading', text: 'Limitations' },
      { id: 'b10', kind: 'text', text: 'A tower shows an approximate coverage area, not an exact position. A shared number shows contact, not intent. Each statement cites its source rows; the officer draws the conclusions.' },
    ],
    comments: [], versions: [{ at: T, by: IO }], appendixUnverified: false,
  });
  audit({ officer: IO, caseId: K, route: 'I4', event: 'report.created', object: 'RP-01' });
  for (const [id, kind, text] of [['RQ-0601', 'CDR', 'CDR of 8107354926, seen on the same route as S1 on 24-09-2026'], ['RQ-0602', 'Tower details', 'Location of cell 404-70-1305-150418939, missing from the tower list'], ['RQ-0603', 'IPDR', 'IPDR of the six subjects for 20 to 28 Sep 2026']] as const)
    db.requisitions.push({ id, caseId: K, recipient: kind === 'CDR' ? 'Airtel nodal officer' : kind === 'IPDR' ? 'All operators' : 'Airtel nodal officer', kind, identifiers: [], from: ist(2026, 9, 1), to: ist(2026, 10, 10), records: [text], status: 'Draft', createdBy: IO, createdAt: T, events: [], fileIds: [], authorityRef: 'REQ/CYB-AJM/2026/214' });
  notify({ to: IO, category: 'Verification', caseId: K, text: 'HC Pooja Meena asked you to verify finding F-02 in CR-2026-0214.', href: `/cases/${K}/findings/F-02?mode=verify`, action: 'Verify finding', detail: 'Damaged spreadsheet copy of the S3 CDR.', pinnedUntilResolved: true, at: ist(2026, 11, 26, 18) });
  notify({ to: IO, category: 'Requisition', caseId: K, text: 'Draft requisition RQ-0601 for the CDR of 8107354926 is ready to send.', href: '/requisitions/RQ-0601', action: 'Open requisition', detail: '', at: ist(2026, 11, 26, 18, 5) });
  X.refreshAlerts(K, ist(2026, 10, 16, 11, 40));
  I.onDatasetVersion((caseId) => X.refreshAlerts(caseId, nowIst()));
  setAuditClock(nowIst);
  I.setIngestClock(nowIst);
  // training only: the officer's practice work from earlier sessions on this computer
  if (TRAINING) { await restore(); startSaving(); }
  markReady();
}
