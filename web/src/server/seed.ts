// Deterministic training seed. Evidence enters through the real importer (receive, applyMapping),
// never by direct inserts. Work items (findings, boards, reports) are created through the same
// functions the routes use.
import { db, nextId } from './store';
import { loadTrainingFixtures } from './fixtures';
import { audit, setAuditClock } from './audit';
import * as I from './ingest';
import * as A from './analytics';
import * as AS from './assistant';
import * as BD from './boards';
import * as X from './analytics2';
import { buildSampleFiles, LOGINS, N, IMEI_A_NEW } from './seedFiles';
import { markReady, notify } from './core';
import { sha256Browser, sha256Text } from '../lib/sha256';
import { ist, nowIst, fmtMsisdn } from '../lib/format';
import type { Answer, Citation, Finding } from './types';

let T = ist(2026, 11, 13, 10, 0);
const at = (t: number) => { T = t; };

async function ingest(fileId: string, caseId: string, name: string, bytes: Uint8Array, officer: string, authorityId: string, sender: string, receivedOn: number, when: number) {
  at(when);
  const f = I.receive({ caseId, name, bytes, clientHash: await sha256Browser(bytes), provenance: { authorityId, sender, receivedOn, medium: 'Official email (nodal officer)' }, officer, route: 'D2', fileId });
  at(when + 4 * 60000);
  if (f.formatId) I.applyMapping({ fileId: f.id, mapping: f.mapping!, dateOrder: (f.dateFormat as I.DateOrder) || 'DMY', officer, route: 'D4' });
  return f;
}

const citeRecs = (rs: { file_id: string; row_no: number; record_id: string }[]): Citation[] => rs.map((r) => ({ fileId: r.file_id, row: r.row_no, recordId: r.record_id }));

export async function seed() {
  loadTrainingFixtures(db, { officers: true });
  setAuditClock(() => T);
  I.setIngestClock(() => T);
  await I.loadXlsx();
  const files = await buildSampleFiles();
  const get = (n: string) => files.find((f) => f.name === n)!;
  const RV = 'RJ-CYB-2231', CH = 'RJ-CYB-2417', PM = 'RJ-CYB-3058', SV = 'RJ-CYB-1102';
  const K = 'CR-2026-0142';

  // Earlier history in other cases
  at(ist(2025, 7, 15, 10, 0)); audit({ officer: RV, caseId: 'CR-2025-0877', route: 'C2', event: 'case.created' });
  await ingest('F-0007', 'CR-2025-0877', get('loanapp_target_operatorX.csv').name, get('loanapp_target_operatorX.csv').bytes, RV, 'LA-03', 'Operator X nodal officer', ist(2025, 7, 20), ist(2025, 7, 21, 11, 0));
  db.subjects.find((s) => s.caseId === 'CR-2025-0877')!.label = 'Recovery agent number (charge sheet filed)';
  at(ist(2026, 2, 27, 16, 30)); audit({ officer: SV, caseId: 'CR-2025-0877', route: 'C11', event: 'case.closed', detail: 'Charge sheet filed; final report issued RP-01.' });
  db.reports.push({ id: 'RP-01', caseId: 'CR-2025-0877', title: 'Final call analysis report', template: 'annexure', status: 'Issued', author: RV, createdAt: ist(2026, 2, 10), updatedAt: ist(2026, 2, 26), blocks: [{ id: 'b1', kind: 'heading', text: '1. Case particulars' }, { id: 'b2', kind: 'text', text: 'Case CR-2025-0877, FIR 0877/2025, Cyber PS Jaipur. Loan app harassment.' }], comments: [], approvedBy: SV, approvedAt: ist(2026, 2, 25), issueNo: 'CR-2025-0877/RPT/001', issuedAt: ist(2026, 2, 26, 12), hash: sha256Text('RP-01 issued'), versions: [{ at: ist(2026, 2, 10), by: RV }], appendixUnverified: false });
  db.counters['RP'] = 1;

  at(ist(2026, 10, 9, 12, 0)); audit({ officer: 'RJ-CYB-2290', caseId: 'CR-2026-0131', route: 'C2', event: 'case.created' });
  await ingest('F-0006', 'CR-2026-0131', 'kota_target_operatorX.csv', get('kota_target_operatorX.csv').bytes, PM, 'LA-02', 'Operator X nodal officer', ist(2026, 10, 14), ist(2026, 10, 15, 10, 30));
  db.subjects.find((s) => s.caseId === 'CR-2026-0131')!.label = 'Number used for extortion calls (alleged)';

  at(ist(2026, 7, 19, 15, 0)); audit({ officer: CH, caseId: 'CR-2026-0098', route: 'C2', event: 'case.created' });
  db.authorities.push({ id: 'LA-04', caseId: 'CR-2026-0098', kind: 'Requisition under authority of DCP', ref: 'REQ/CYB/2026/071', date: ist(2026, 7, 20), authorisedBy: 'DCP Cyber, Jaipur', scope: { numbers: ['+919352200981'], from: ist(2026, 6, 1), to: ist(2026, 7, 31, 23, 59, 59), types: ['CDR'] }, purpose: 'Investigation of FIR 0098/2026.', docName: 'REQ-CYB-2026-071.pdf', addedBy: CH, addedAt: ist(2026, 7, 20, 10), history: [], comments: [] });
  // an unknown layout that needs mapping, with dates that read both ways
  const unk = ['A No|B No|Dt|Tm|Secs|Dir|LAC-CI|Handset|Sim'];
  for (let i = 0; i < 48; i++) { const d = 1 + (i % 12), m = 7 - (i % 2); unk.push(`9352200981|9${String(810000000 + i * 7919).slice(0, 9)}|${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/2026|${String(9 + (i % 12)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}:10|${30 + i * 3}|${i % 3 ? 'O' : 'I'}|AJR-${200 + (i % 4)}|35366811${String(2000000 + i).slice(0, 7)}|40470000098${String(1000 + i).slice(0, 4)}`); }
  const unkBytes = new TextEncoder().encode(unk.join('\r\n') + '\r\n');
  at(ist(2026, 11, 24, 16, 5));
  I.receive({ caseId: 'CR-2026-0098', name: 'operatorZ_cdr_9352200981.txt', bytes: unkBytes, clientHash: await sha256Browser(unkBytes), provenance: { authorityId: 'LA-04', sender: 'Operator Z nodal officer', receivedOn: ist(2026, 11, 24), medium: 'Official email (nodal officer)' }, officer: CH, route: 'D2', fileId: 'F-0008' });
  db.subjects.push({ caseId: 'CR-2026-0098', letter: 'A', label: 'Number whose SIM was swapped (victim)', number: '+919352200981', addedAt: ist(2026, 7, 19), labelHistory: [] });

  // Training case CR-2026-0142
  at(ist(2026, 11, 2, 11, 5)); audit({ officer: RV, caseId: K, route: 'C2', event: 'case.draft.saved', detail: 'step 1' });
  at(ist(2026, 11, 2, 11, 6)); audit({ officer: RV, caseId: K, route: 'C5', event: 'legal.authority.added', object: 'LA-01', detail: 'REQ/CYB/2026/118' });
  at(ist(2026, 11, 2, 11, 7)); audit({ officer: RV, caseId: K, route: 'C2', event: 'case.purpose.confirmed' });
  at(ist(2026, 11, 2, 11, 8)); audit({ officer: RV, caseId: K, route: 'C2', event: 'case.created' });
  for (const [m, r] of [[CH, 'Co-investigator'], [PM, 'Analyst']]) audit({ officer: RV, caseId: K, route: 'C6', event: 'case.member.added', object: m, detail: r });
  at(ist(2026, 11, 2, 11, 9)); audit({ officer: RV, caseId: K, route: 'M2', event: 'playbook.applied', object: 'online-financial-fraud', detail: 'version 3' });

  const ft = await ingest('F-0001', K, 'cell_tower_list.csv', get('cell_tower_list.csv').bytes, PM, 'LA-01', 'Operator X nodal officer', ist(2026, 11, 12), ist(2026, 11, 13, 10, 2));
  const fa = await ingest('F-0002', K, 'suspectA_operatorX.csv', get('suspectA_operatorX.csv').bytes, PM, 'LA-01', 'Operator X nodal officer', ist(2026, 11, 12), ist(2026, 11, 13, 10, 20));
  const fb = await ingest('F-0003', K, 'suspectB_operatorY.xlsx', get('suspectB_operatorY.xlsx').bytes, PM, 'LA-01', 'Operator Y nodal officer', ist(2026, 11, 12), ist(2026, 11, 13, 10, 41));
  const fc = await ingest('F-0004', K, 'suspectC_operatorX.csv', get('suspectC_operatorX.csv').bytes, PM, 'LA-01', 'Operator X nodal officer', ist(2026, 11, 12), ist(2026, 11, 13, 11, 3));
  const fi = await ingest('F-0005', K, 'ipdr_sessions.csv', get('ipdr_sessions.csv').bytes, PM, 'LA-01', 'ISP Z compliance desk', ist(2026, 11, 14), ist(2026, 11, 14, 15, 10));
  void ft; void fc; void fi;
  await ingest('F-0009', K, 'ipdr_operatorY_cgnat_49.36.112.12.csv', get('ipdr_operatorY_cgnat_49.36.112.12.csv').bytes, PM, 'LA-05', 'Operator Y nodal officer', ist(2026, 11, 19), ist(2026, 11, 19, 16, 5));
  await ingest('F-0010', K, 'ipdrA_operatorX.csv', get('ipdrA_operatorX.csv').bytes, PM, 'LA-05', 'Operator X nodal officer', ist(2026, 11, 19), ist(2026, 11, 19, 16, 22));
  await ingest('F-0011', K, 'numberD_operatorX.csv', get('numberD_operatorX.csv').bytes, PM, 'LA-05', 'Operator X nodal officer', ist(2026, 11, 20), ist(2026, 11, 20, 11, 14));
  await ingest('F-0012', K, 'numberE_operatorX.csv', get('numberE_operatorX.csv').bytes, PM, 'LA-05', 'Operator X nodal officer', ist(2026, 11, 20), ist(2026, 11, 20, 11, 31));
  db.documents.push(
    { id: 'DOC-01', caseId: K, title: 'FIR 0142/2026, Cyber PS Jaipur', kind: 'FIR', source: 'Station record', receivedOn: ist(2026, 11, 2), pages: [
      'FIR 0142/2026 registered at Cyber Police Station, Jaipur on 02-11-2026 under sections of the BNS relating to cheating and the IT Act. Complainant reference CMP-2026-0457 (synthetic training record).',
      'The complainant states that between September and October 2026 callers from three mobile numbers, +91 98291 10210, +91 94144 41044 and +91 80030 27302, offered high returns on an online investment scheme. Payments were made through a payment platform. Logins to the complainant’s account from unknown devices followed.',
    ] },
    { id: 'DOC-02', caseId: K, title: 'Complaint statement', kind: 'Complaint', source: 'Complainant, recorded by IO', receivedOn: ist(2026, 11, 2), pages: [
      'The complainant received most calls late at night. One caller referred to a person who would collect cash in Raja Park. The complainant does not know the names of the callers.',
    ] },
    ...LOGINS.map((l, i) => ({ id: `DOC-0${3 + i}`, caseId: K, title: l.source, kind: 'Reply' as const, source: l.source, receivedOn: ist(2026, 11, 17 + i), pages: [`Reply to the requisition for login details of the complainant’s account. Relevant entry: ${l.line}. Times as given by the platform.`] })),
    { id: 'DOC-06', caseId: K, title: 'Requisition REQ/CYB/2026/131', kind: 'Requisition', source: 'Unit record', receivedOn: ist(2026, 11, 16), pages: ['Requisition to Operator X and Operator Y for CDR of two further numbers, IPDR of +91 98291 10210, and subscriber sessions behind 49.36.112.12 for October 2026.'] },
  );
  const labels: Record<string, string> = { A: 'Primary number named by complainant (alleged)', B: 'Second number named by complainant (alleged)', C: 'Third number named by complainant (alleged)', D: 'Number seen near A, records under second requisition', E: 'Number first active near C, records under second requisition' };
  for (const s of db.subjects.filter((x) => x.caseId === K)) s.label = labels[s.letter] || s.label;

  // Quality decisions on B
  at(ist(2026, 11, 13, 12, 10));
  const decide = (fileId: string, flag: 'duplicate' | 'invalid_date' | 'imei_check_failed', choice: 'keep' | 'exclude', reason: string, by: string) => {
    const rs = db.records.filter((r) => r.file_id === fileId && r.flags.includes(flag));
    for (const r of rs) r.decisions.push({ flag, choice, by, at: T, reason });
    I.recomputeFileCounts(fileId);
    audit({ officer: by, caseId: K, route: 'D5', event: 'quality.decision', object: fileId, detail: `${flag}: ${choice} (${rs.length} rows): ${reason}` });
  };
  decide(fb.id, 'duplicate', 'exclude', 'Exact repeats of the previous row in the operator file; originals kept.', PM);
  decide(fb.id, 'invalid_date', 'keep', 'Date 31/02/26 does not exist. Kept as flagged; operator asked to confirm.', PM);
  decide(fa.id, 'imei_check_failed', 'keep', 'IMEI values as printed by the operator. Check digit does not validate; kept unchanged and flagged.', PM);

  // Officers look at the case
  at(ist(2026, 11, 14, 10, 0)); audit({ officer: RV, caseId: K, route: 'C3', event: 'case.view' });
  audit({ officer: RV, caseId: K, route: 'F1', event: 'analysis.home.view' });
  audit({ officer: RV, caseId: K, route: 'F3', event: 'analysis.common.run', detail: 'subjects A,B,C night' });

  // Assistant conversations
  const ask = (threadId: string, by: string, q: string, when: number) => {
    at(when);
    let t = db.threads.find((x) => x.id === threadId);
    if (!t) { t = { id: threadId, caseId: K, title: q.slice(0, 80), createdBy: by, createdAt: T, answers: [] }; db.threads.push(t); }
    const { answer } = AS.run(K, q);
    audit({ officer: by, caseId: K, route: 'G2', event: 'assistant.question', object: threadId, detail: q });
    if (answer.call) audit({ officer: by, caseId: K, route: 'G2', event: 'assistant.tool_call', object: threadId, detail: `${answer.call.tool}; ${answer.call.rows} rows` });
    const full = { ...answer, n: t.answers.length + 1, askedBy: by, at: T, datasetVersion: db.cases.find((c) => c.id === K)!.datasetVersion } as Answer;
    t.answers.push(full);
    audit({ officer: by, caseId: K, route: 'G2', event: 'assistant.answer', object: `${threadId}/${full.n}`, detail: `${full.citations.length} citations` });
    return full;
  };
  ask('T-0019', PM, 'Who did A contact most often?', ist(2026, 11, 15, 11, 2));
  ask('T-0020', RV, 'Did any subject change handset or SIM?', ist(2026, 11, 16, 12, 30));
  const a1 = ask('T-0021', CH, 'Which numbers did A and B both contact after 10 pm?', ist(2026, 11, 18, 16, 40));
  const a2 = ask('T-0021', CH, 'Where was A on the night of 14-10-2026?', ist(2026, 11, 18, 16, 44));
  ask('T-0021', CH, 'Were A and B ever served by the same tower?', ist(2026, 11, 18, 16, 47));
  db.counters['T'] = 21;
  void a2;

  // Findings F-01 to F-07
  const finding = (id: string, statement: string, cites: Citation[], author: string, when: number, origin: Finding['origin'], status: Finding['status'] = 'Unverified', verifier?: string) => {
    at(when);
    const f: Finding = { id, caseId: K, statement, citations: cites, status, author, createdAt: T, origin, versions: [], datasetVersion: db.cases.find((c) => c.id === K)!.datasetVersion };
    db.findings.push(f);
    audit({ officer: author, caseId: K, route: 'I2', event: 'finding.created', object: id, detail: origin.label });
    if (status === 'Verified' && verifier) { at(when + 3 * 3600000); f.verifier = verifier; f.verifiedAt = T; f.checklist = ['rows', 'method', 'wording']; audit({ officer: verifier, caseId: K, route: 'I2', event: 'finding.verified', object: id }); }
    return f;
  };
  const shared = A.common(K, { hideService: true })[0];
  finding('F-01', `All three subjects contacted ${fmtMsisdn(N.SHARED)}: A ${shared.per.A}, B ${shared.per.B}, C ${shared.per.C} records between 01-09-2026 and 31-10-2026.`, citeRecs(shared.records), PM, ist(2026, 11, 15, 12, 0), { kind: 'analysis', ref: `/cases/${K}/analysis/common?subjects=A,B,C`, label: 'Common numbers (common v1.2), subjects A, B, C' }, 'Verified', RV);
  const dl = A.directLinks(K)[0];
  finding('F-02', `A and B were in direct contact ${dl.count} times between 01-09-2026 and 31-10-2026.`, citeRecs(dl.records), PM, ist(2026, 11, 15, 12, 20), { kind: 'analysis', ref: `/cases/${K}/analysis/common`, label: 'Direct links (direct_links v1.0)' }, 'Verified', CH);
  const dc = A.deviceChanges(K).changes;
  const hc = dc.find((d) => d.subject === 'A')!;
  finding('F-03', `The number of A moved from handset IMEI ${hc.from} to ${hc.to} at 12-10-2026 21:14.`, citeRecs([hc.before, hc.after]), RV, ist(2026, 11, 16, 13, 0), { kind: 'assistant', ref: `/cases/${K}/assistant/T-0020/answers/1`, label: 'Assistant answer T-0020/1, tool device_changes' }, 'Verified', CH);
  const sc = dc.find((d) => d.subject === 'C')!;
  finding('F-04', `The SIM (IMSI) used by C changed from ${sc.from} to ${sc.to} at 19-10-2026 09:02.`, citeRecs([sc.before, sc.after]), PM, ist(2026, 11, 16, 15, 0), { kind: 'analysis', ref: `/cases/${K}/analysis/devices`, label: 'Handset and SIM changes (device_changes v1.1)' }, 'Verified', RV);
  const burst = A.patterns(K).find((p) => p.kind === 'Burst then silence')!;
  finding('F-05', burst.sentence.replace(/^A: /, 'A made ').replace(' calls to', ' calls to'), citeRecs(burst.records), PM, ist(2026, 11, 17, 11, 0), { kind: 'analysis', ref: `/cases/${K}/analysis/patterns`, label: 'Patterns (patterns v1.2)' }, 'Rejected');
  const f5 = db.findings.find((f) => f.id === 'F-05')!; f5.verifier = RV; f5.verifiedAt = ist(2026, 11, 17, 16); f5.rejectReason = 'Rewrite as a plain count. Check whether the SMS rows should be counted as calls.';
  const colo = A.colocation(K, { pair: ['A', 'B'], gap: 45 }).find((o) => o.cell === 'JP-RJP-0117')!;
  finding('F-06', `On 14-10-2026, B (23:51) and A (23:58) were served by the same tower, Raja Park JP-RJP-0117, within 7 minutes. Tower shows approximate coverage area, not an exact position.`, citeRecs([colo.a, colo.b].sort((x, y) => x.start_ts - y.start_ts)), RV, ist(2026, 11, 18, 11, 0), { kind: 'analysis', ref: `/cases/${K}/analysis/colocation?pair=AB&gap=45`, label: 'Co-location (colocation v1.1), A and B, gap 45 min' }, 'Verified', 'RJ-CYB-1102');
  const f7 = finding('F-07', a1.lead, a1.citations, CH, ist(2026, 11, 18, 16, 52), { kind: 'assistant', ref: `/cases/${K}/assistant/T-0021/answers/1`, label: 'Assistant answer T-0021/1, tool common_contacts' });
  db.counters['F'] = Math.max(...db.files.map((f) => parseInt(f.id.slice(2), 10)));
  findingCounterFix();
  at(ist(2026, 11, 25, 17, 30));
  f7.requestedVerifier = RV;
  audit({ officer: CH, caseId: K, route: 'I2', event: 'finding.verification.requested', object: 'F-07', detail: RV });
  notify({ to: RV, category: 'Verification', caseId: K, text: 'SI M. Choudhary asked you to verify finding F-07 in CR-2026-0142.', href: `/cases/${K}/findings/F-07?mode=verify`, action: 'Verify finding', detail: f7.statement, pinnedUntilResolved: true, at: T });

  // Boards
  at(ist(2026, 11, 19, 10, 0));
  for (const [id, title] of [['BD-01', 'First look, A and B'], ['BD-02', 'Night of 14-10-2026']] as const) {
    const st = BD.draftBoard(K);
    const small = id === 'BD-01' ? { cards: st.cards.filter((c) => c.ref === 'A' || c.ref === 'B' || c.kind === 'shared'), lines: [] as typeof st.lines } : { cards: st.cards.filter((c) => c.kind === 'subject' || c.kind === 'place'), lines: st.lines.filter((l) => l.from.startsWith('subj') && l.to.startsWith('coloc')) };
    small.lines = st.lines.filter((l) => small.cards.some((c) => c.id === l.from) && small.cards.some((c) => c.id === l.to));
    db.boards.push({ id, caseId: K, title, status: id === 'BD-01' ? 'Working' : 'Shared for review', createdBy: PM, createdAt: T, updatedAt: T, state: small, versions: [{ n: 1, at: T, by: PM, reason: 'Created', state: structuredClone(small) }], drafted: false });
    audit({ officer: PM, caseId: K, route: 'H1', event: 'board.created', object: id });
  }
  at(ist(2026, 11, 20, 15, 0));
  const st3 = BD.draftBoard(K);
  st3.cards.find((c) => c.ref === N.SHARED)!.marker = 'To check';
  st3.cards.find((c) => c.kind === 'device' && c.ref === IMEI_A_NEW)!.marker = 'Needs requisition';
  db.boards.push({ id: 'BD-03', caseId: K, title: 'Case board, drafted from data', status: 'Working', createdBy: RV, createdAt: T, updatedAt: ist(2026, 11, 25, 16, 50), state: st3, versions: [{ n: 1, at: T, by: RV, reason: 'Drafted from data', state: structuredClone(BD.draftBoard(K)) }, { n: 2, at: ist(2026, 11, 21, 11, 0), by: RV, name: 'Before ACP briefing', reason: 'Named version', state: structuredClone(st3) }], drafted: true });
  audit({ officer: RV, caseId: K, route: 'H1', event: 'board.created', object: 'BD-03', detail: 'drafted from data' });
  db.counters['BD'] = 3;

  // Reports
  at(ist(2026, 11, 21, 12, 0));
  const fnd = (id: string) => db.findings.find((f) => f.id === id)!;
  db.reports.push({
    id: 'RP-02', caseId: K, title: 'Call analysis report, CR-2026-0142', template: 'analysis', status: 'In review', author: RV, createdAt: T, updatedAt: ist(2026, 11, 24, 18, 0), reviewer: SV, submittedVersion: 2,
    blocks: [
      { id: 'b1', kind: 'heading', text: '1. Case particulars and legal authority' },
      { id: 'b2', kind: 'text', text: 'Case CR-2026-0142, FIR 0142/2026, Cyber PS Jaipur. Online investment fraud. Records of three numbers named by the complainant were obtained under REQ/CYB/2026/118 dated 02-11-2026, authorised by DCP Cyber, Jaipur, for 01-09-2026 to 31-10-2026.' },
      { id: 'b3', kind: 'heading', text: '2. Evidence files and hashes' }, { id: 'b4', kind: 'hashes', insertedAt: T },
      { id: 'b5', kind: 'heading', text: '3. Shared contacts' }, { id: 'b6', kind: 'text', text: 'The three subjects share one outside number with a high night share. The table below is live until the report is issued.' },
      { id: 'b7', kind: 'finding', ref: 'F-01', insertedAt: T, snapshot: fnd('F-01').statement }, { id: 'b8', kind: 'finding', ref: 'F-02', insertedAt: T, snapshot: fnd('F-02').statement },
      { id: 'b9', kind: 'heading', text: '4. Movement and devices' }, { id: 'b10', kind: 'finding', ref: 'F-06', insertedAt: T, snapshot: fnd('F-06').statement }, { id: 'b11', kind: 'finding', ref: 'F-03', insertedAt: T, snapshot: fnd('F-03').statement }, { id: 'b12', kind: 'finding', ref: 'F-04', insertedAt: T, snapshot: fnd('F-04').statement },
      { id: 'b13', kind: 'board', ref: 'BD-03', insertedAt: T },
      { id: 'b14', kind: 'heading', text: 'Limitations' }, { id: 'b15', kind: 'text', text: 'Tower shows approximate coverage area, not an exact position. Shared numbers show contact, not intent. Each finding was verified by a second officer as recorded.' },
    ],
    comments: [{ id: 'RC-001', by: SV, at: ist(2026, 11, 25, 11, 0), quote: 'The three subjects share one outside number with a high night share.', text: 'State the night share as a number with the definition of night.', replies: [] }],
    versions: [{ at: T, by: RV }, { at: ist(2026, 11, 24, 18, 0), by: RV }], appendixUnverified: false,
  });
  audit({ officer: RV, caseId: K, route: 'I4', event: 'report.created', object: 'RP-02' });
  at(ist(2026, 11, 24, 18, 0)); audit({ officer: RV, caseId: K, route: 'I5', event: 'report.review.requested', object: 'RP-02', detail: SV });
  notify({ to: SV, category: 'Review', caseId: K, text: 'Insp. Rajveer Shekhawat sent report RP-02 for your review.', href: `/cases/${K}/reports/RP-02/review`, action: 'Review report', detail: 'Call analysis report, CR-2026-0142', pinnedUntilResolved: true, at: T });
  at(ist(2026, 11, 25, 11, 0)); audit({ officer: SV, caseId: K, route: 'I6', event: 'report.commented', object: 'RP-02' });
  notify({ to: RV, category: 'Review', caseId: K, text: 'ACP Sunita Meena commented on report RP-02.', href: `/cases/${K}/reports/RP-02`, action: 'Open report', detail: 'State the night share as a number with the definition of night.', at: T });
  db.reports.push({ id: 'RP-03', caseId: K, title: 'Interim progress note', template: 'interim', status: 'Draft', author: PM, createdAt: ist(2026, 11, 25, 15), updatedAt: ist(2026, 11, 25, 15, 20), blocks: [{ id: 'b1', kind: 'heading', text: 'Progress up to 25-11-2026' }, { id: 'b2', kind: 'text', text: 'Five files processed. Six findings recorded, five verified. Requisition RQ-0451 for the new handset of A is awaiting reply.' }], comments: [], versions: [{ at: ist(2026, 11, 25, 15), by: PM }], appendixUnverified: false });
  db.counters['RP'] = 3;

  // Notes
  const note = (id: string, by: string, when: number, body: string, cites: Citation[] = []) => { at(when); db.notes.push({ id, caseId: K, author: by, createdAt: T, body, versions: [], citations: cites }); audit({ officer: by, caseId: K, route: 'C8', event: 'note.created', object: id }); };
  note('NT-001', RV, ist(2026, 11, 13, 9, 30), 'Spoke to Operator Y nodal officer by phone. Corrected file for the 31/02/26 rows will follow by email.');
  note('NT-002', SV, ist(2026, 11, 17, 18, 0), '**Instruction from ACP Cyber:** prioritise the number shared by all three subjects. Check whether it appears in other cases of the unit.');
  note('NT-003', CH, ist(2026, 11, 18, 17, 5), `A called ${fmtMsisdn(N.SHARED)} at 23:58 on 14-10 for 312 seconds from Raja Park, seven minutes after B called the same number from the same tower. See @opX_A row.`, citeRecs([colo.a.subject === 'A' ? colo.a : colo.b]));
  db.notes.find((n) => n.id === 'NT-001')!.struck = { by: RV, at: ist(2026, 11, 20, 10), reason: 'Operator Y replied that no corrected file will be sent. Rows stay flagged.' };
  db.counters['NT'] = 3;

  // Tasks
  at(ist(2026, 11, 13, 11, 0));
  const pb = db.playbooks[0];
  const tk = (title: string, assignee: string, due: number, source: string, done?: { at: number; by: string; outcome?: string }, href?: string) => { const t = { id: nextId('T', 3), caseId: K, title, assignee, due, source, createdBy: RV, createdAt: T, done, href }; db.tasks.push(t); return t; };
  tk(pb.tasks[0].title, PM, ist(2026, 11, 14), `Playbook: ${pb.title}`, { at: ist(2026, 11, 13, 12), by: PM, outcome: 'Four files mapped with saved formats.' });
  tk(pb.tasks[1].title, PM, ist(2026, 11, 15), `Playbook: ${pb.title}`, { at: ist(2026, 11, 13, 12, 15), by: PM, outcome: 'Duplicates excluded; invalid dates kept flagged.' });
  tk(pb.tasks[2].title, CH, ist(2026, 11, 18), `Playbook: ${pb.title}`, { at: ist(2026, 11, 18, 16, 55), by: CH, outcome: 'Finding F-07 drafted.' });
  tk(pb.tasks[3].title, RV, ist(2026, 11, 19), `Playbook: ${pb.title}`, { at: ist(2026, 11, 16, 13, 5), by: RV, outcome: 'F-03 and F-04 recorded.' });
  tk('Send requisition to Operator X for IMEI 864712090388903', RV, ist(2026, 11, 20), `Playbook: ${pb.title}`, { at: ist(2026, 11, 18, 12), by: RV, outcome: 'RQ-0451 sent.' }, '/requisitions/RQ-0451');
  tk(pb.tasks[5].title, RV, ist(2026, 11, 27), `Playbook: ${pb.title}`, undefined, `/cases/${K}/findings?status=unverified`);
  tk('Verify finding F-07 for SI Choudhary', RV, ist(2026, 11, 26, 18), 'Self', undefined, `/cases/${K}/findings/F-07?mode=verify`);
  tk('Answer ACP comment on RP-02 about night share', RV, ist(2026, 11, 25, 18), 'Supervisor', undefined, `/cases/${K}/reports/RP-02`);
  tk('Draft requisition for subscriber details of +91 98293 01930', CH, ist(2026, 11, 28), 'Self');
  tk('Prepare certificate details for suspectB_operatorY.xlsx', RV, ist(2026, 12, 2), 'Self', undefined, `/cases/${K}/evidence/F-0003/certificate`);

  // Saved view
  db.views.push({ id: 'V-12', caseId: K, name: 'B night calls October', params: 'view=records&s=B&tod=night&from=' + ist(2026, 10, 1) + '&to=' + ist(2026, 10, 31, 23, 59), createdBy: PM, shared: true, createdAt: ist(2026, 11, 15, 10) });
  db.views.push({ id: 'V-11', caseId: K, name: 'Shared number, all subjects', params: `view=records&number=${encodeURIComponent(N.SHARED)}`, createdBy: RV, shared: false, createdAt: ist(2026, 11, 15, 9) });
  db.counters['V'] = 12;

  // Requisitions
  const rq = (id: string, kind: string, recipient: string, ids: { type: string; value: string }[], status: 'Draft' | 'Sent' | 'Data received', created: number, sent?: number, target = 7, fileIds: string[] = []) => {
    const r = { id, caseId: K, recipient, kind, identifiers: ids, from: ist(2026, 9, 1), to: ist(2026, 10, 31), records: kind === 'IPDR' ? ['IPDR'] : ['CDR with cell IDs', 'IMEI and IMSI'], status, createdBy: RV, createdAt: created, sentAt: sent, channel: sent ? 'Official email to nodal officer' : undefined, due: sent ? sent + target * 86400000 : undefined, events: [{ at: created, text: 'Draft created' }, ...(sent ? [{ at: sent, text: `Marked as sent. Reply due in ${target} days.` }] : [])], fileIds, authorityRef: 'REQ/CYB/2026/118' };
    db.requisitions.push(r); at(created); audit({ officer: RV, caseId: K, route: 'K2', event: 'requisition.drafted', object: id }); if (sent) { at(sent); audit({ officer: RV, caseId: K, route: 'K2', event: 'requisition.sent', object: id }); }
    return r;
  };
  const r446 = rq('RQ-0446', 'CDR', 'Operator X, nodal officer (law enforcement)', [{ type: 'Number', value: '+91 98291 10210' }, { type: 'Number', value: '+91 80030 27302' }], 'Data received', ist(2026, 11, 2, 12), ist(2026, 11, 3, 11), 7, [fa.id, fc.id]);
  r446.events.push({ at: ist(2026, 11, 12, 16), text: `Reply received; linked to ${fa.id}, ${fc.id}` });
  const r447 = rq('RQ-0447', 'CDR', 'Operator Y, nodal officer (law enforcement)', [{ type: 'Number', value: '+91 94144 41044' }], 'Data received', ist(2026, 11, 2, 12, 10), ist(2026, 11, 3, 11, 5), 7, [fb.id]);
  r447.events.push({ at: ist(2026, 11, 12, 17), text: `Reply received; linked to ${fb.id}` });
  rq('RQ-0451', 'CDR', 'Operator X, nodal officer (law enforcement)', [{ type: 'IMEI', value: IMEI_A_NEW }], 'Sent', ist(2026, 11, 18, 11, 40), ist(2026, 11, 18, 12), 7);
  rq('RQ-0452', 'Subscriber details', 'Operator X, nodal officer (law enforcement)', [{ type: 'Number', value: fmtMsisdn(N.SHARED) }], 'Sent', ist(2026, 11, 22, 10), ist(2026, 11, 22, 11), 7);
  rq('RQ-0453', 'IPDR', 'Internet service provider Z, compliance desk', [{ type: 'IP', value: '49.36.112.12' }], 'Draft', ist(2026, 11, 25, 16));
  notify({ to: RV, category: 'Requisition', caseId: K, text: 'Reply to RQ-0451 is overdue by 1 day.', href: '/requisitions/RQ-0451', action: 'Open requisition', detail: 'IMEI 864712090388903 to Operator X. SOP target 7 days.', at: ist(2026, 11, 26, 8) });
  notify({ to: RV, category: 'Requisition', caseId: K, text: 'Reply to RQ-0452 is due in 3 days.', href: '/requisitions/RQ-0452', action: 'Open requisition', detail: 'Subscriber details of +91 98293 01930.', at: ist(2026, 11, 26, 8) });

  // Records check RC-1182 attached as context
  at(ist(2026, 11, 19, 12, 0));
  db.checks.push({ id: 'RC-1182', caseId: K, by: RV, at: T, name: 'Imran Qureshi', number: N.SHARED, reason: 'Number shared by all three subjects; name given by complainant as the caller who promised returns.', matches: [{ personId: 'P-501', fields: ['name (exact)', 'mobile number'], strength: 'Strong' }, { personId: 'P-502', fields: ['name (exact)'], strength: 'Weak' }], outcome: 'Attached', decisions: [{ personId: 'P-501', choice: 'attached', reason: 'Name and number both match; father name matches complaint.', at: T + 600000 }, { personId: 'P-502', choice: 'dismissed', reason: 'Different father name and district; number does not match.', at: T + 660000 }] });
  audit({ officer: RV, caseId: K, route: 'J1', event: 'records_check.requested', object: 'RC-1182', detail: 'shared number' });
  audit({ officer: RV, caseId: K, route: 'J2', event: 'records_check.attached', object: 'RC-1182/P-501' });
  db.checks.push({ id: 'RC-1175', caseId: 'CR-2026-0098', by: CH, at: ist(2026, 10, 30, 11), name: 'Karan Mehra', number: '', reason: 'Name on SIM swap application form.', matches: [{ personId: 'P-504', fields: ['name (exact)'], strength: 'Weak' }], outcome: 'Open', decisions: [] });

  // Certificate draft
  db.certificates.push({ fileId: fb.id, version: 1, savedAt: ist(2026, 11, 21, 16), savedBy: RV, fields: { device: 'Unit server TRN-JPR-01, Ubuntu 22.04, ANIK 1.0', process: 'Received by official email from the Operator Y nodal officer; downloaded on station computer STN-JPR-DESK-04; uploaded to ANIK where SHA-256 was computed in the browser and on the server.', responsible: '', operatorCert: '' } });

  // Other notifications for officers
  notify({ to: RV, category: 'Data', caseId: K, text: 'suspectB_operatorY.xlsx is ready. 347 rows, 13 issues to review.', href: `/cases/${K}/evidence/${fb.id}/quality`, action: 'Open quality report', detail: 'Format Operator Y CDR v2.', at: ist(2026, 11, 13, 10, 46), read: true });
  notify({ to: RV, category: 'Case', caseId: 'CR-2026-0160', text: 'You were added to CR-2026-0160 as Lead IO.', href: '/cases/CR-2026-0160', action: 'Open case', detail: '', at: ist(2026, 11, 21, 13), read: true });
  notify({ to: RV, category: 'Task', caseId: K, text: 'Task: Answer ACP comment on RP-02 about night share, due 25-11-2026.', href: `/cases/${K}/tasks`, action: 'Open tasks', detail: '', at: ist(2026, 11, 25, 11, 5) });
  notify({ to: PM, category: 'Verification', caseId: K, text: 'Finding F-05 was rejected by Insp. Rajveer Shekhawat.', href: `/cases/${K}/findings/F-05`, action: 'Open finding', detail: f5.rejectReason!, at: ist(2026, 11, 17, 16) });
  notify({ to: CH, category: 'Data', caseId: 'CR-2026-0098', text: 'operatorZ_cdr_9352200981.txt needs column mapping.', href: '/cases/CR-2026-0098/evidence/F-0008/mapping', action: 'Map columns', detail: 'No saved operator format matched the header.', at: ist(2026, 11, 24, 16, 6) });
  notify({ to: SV, category: 'Verification', caseId: K, text: 'Insp. Rajveer Shekhawat asked you to verify finding F-06 in CR-2026-0142.', href: `/cases/${K}/findings/F-06`, action: 'Verify finding', detail: '', at: ist(2026, 11, 18, 11, 10), read: true });

  // Jobs, backups, verification runs, sessions, recents
  db.jobs.push({ id: 'J-101', kind: 'Analysis', caseId: K, label: 'Recomputing patterns after threshold change', progress: 100, status: 'Done', startedAt: ist(2026, 11, 20, 10) });
  db.jobs.push({ id: 'J-102', kind: 'Import', caseId: 'CR-2026-0131', label: 'Indexing kota_target_operatorX.csv for cross-case matching', progress: 64, status: 'Running', startedAt: ist(2026, 11, 26, 9, 50), minutesLeft: 3 });
  db.jobs.push({ id: 'J-103', kind: 'Report', label: 'Nightly hash re-verification of originals', progress: 0, status: 'Failed', startedAt: ist(2026, 11, 26, 2, 0) });
  db.counters['J'] = 103;
  for (let d = 0; d < 9; d++) { const t = ist(2026, 11, 18 + d > 26 ? 26 : 18 + d, 2, 30); if (t > ist(2026, 11, 26, 3)) break; db.backups.push({ id: `BK-${String(140 + d).padStart(3, '0')}`, at: t, kind: 'Scheduled', size: 41_000_000 + d * 380_000, hash: sha256Text('bk' + d), verified: true, restoreTested: d === 0 ? ist(2026, 10, 21, 15) : undefined }); }
  db.counters['BK'] = 148;

  db.recents.push(
    { officerId: RV, label: 'Board BD-03 Case board, drafted from data', href: `/cases/${K}/boards/BD-03`, caseId: K, at: ist(2026, 11, 25, 16, 50) },
    { officerId: RV, label: 'Report RP-02 Call analysis report', href: `/cases/${K}/reports/RP-02`, caseId: K, at: ist(2026, 11, 25, 15, 40) },
    { officerId: RV, label: 'Records: B night calls, October', href: `/cases/${K}/records?view=records&s=B&tod=night`, caseId: K, at: ist(2026, 11, 25, 12, 10) },
    { officerId: RV, label: 'Location of A, night of 14-10-2026', href: `/cases/${K}/analysis/location?subject=A&from=${ist(2026, 10, 14, 18)}&to=${ist(2026, 10, 15, 6)}&compare=B`, caseId: K, at: ist(2026, 11, 25, 11, 5) },
  );

  at(ist(2026, 11, 26, 3, 0));
  const v = (await import('./audit')).verifyChain();
  db.verifyRuns.push({ id: 'VR-001', at: T, by: 'System (daily job)', from: 1, to: db.audit.length, ok: v.ok, firstHash: v.first, lastHash: v.last, count: v.count });
  db.counters['VR'] = 1;
  db.counters['N'] = db.notifications.length;

  // switch to live clock
  for (const k of db.cases) X.refreshAlerts(k.id, ist(2026, 11, 20, 11, 40));
  I.onDatasetVersion((caseId) => X.refreshAlerts(caseId, nowIst()));
  setAuditClock(nowIst);
  I.setIngestClock(nowIst);
  markReady();
}

function findingCounterFix() {
  // finding IDs (F-01) and file IDs (F-0001) share the letter F; keep two counters
  db.counters['FND'] = 7;
}

let started = false;
export function startSeed() { if (!started) { started = true; seed().catch((e) => { console.error('Seed failed', e); markReady(); }); } }
