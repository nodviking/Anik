// In-memory unit server state. Nothing here is written to browser storage.
import type { WidgetSlot, Alert, CaseDocument, DeviceCert,
  Officer, Unit, Case, Authority, EvidenceFile, CallRecord, IpdrSession, Tower, Subject, Finding, Board, Thread, Report, Note, Task, SavedView,
  Notification, Requisition, RecordsCheckPerson, RecordsCheck, Playbook, OperatorFormat, IpRange, ServiceNumber, AuditEvent, CaseLink, Job,
  RetentionRequest, Backup, VerifyRun, Recent, SessionInfo, NumberOfInterest, Thresholds, Preferences, AccessRequest, CertificateDraft, MarginAnnotation,
} from './types';
import { ist } from '../lib/format';

export const TODAY = ist(2026, 11, 26, 10, 20);

export const DEFAULT_THRESHOLDS: Thresholds = { nightStart: 22, nightEnd: 6, burstMin: 30, burstHours: 36, silenceDays: 5, newContactMin: 15, oneWayMin: 12, nightShare: 40, colocGap: 45 };

export const defaultPrefs = (): Preferences => ({
  textSize: 16, density: 'Comfortable', language: 'en', dateFormat: 'DD-MM-YYYY', startPage: '/home', reduceMotion: false, rememberId: false,
  notify: { 'Verification requested': 'Inbox', 'Finding verified or rejected': 'Inbox', 'Review requested': 'Inbox', 'File processed': 'Inbox', 'Requisition due': 'Inbox and email digest', 'Task assigned or due': 'Inbox', 'Board shared': 'Inbox' },
});

export interface DatasetVersion { caseId: string; n: number; at: number; by: string; reason: string; records: number }

export interface DB {
  officers: Officer[]; units: Unit[]; cases: Case[]; authorities: Authority[]; files: EvidenceFile[]; records: CallRecord[]; sessions: IpdrSession[];
  towers: Tower[]; subjects: Subject[]; numbersOfInterest: NumberOfInterest[]; findings: Finding[]; boards: Board[]; threads: Thread[]; reports: Report[];
  notes: Note[]; tasks: Task[]; views: SavedView[]; notifications: Notification[]; requisitions: Requisition[]; persons: RecordsCheckPerson[];
  checks: RecordsCheck[]; playbooks: Playbook[]; formats: OperatorFormat[]; ipRanges: IpRange[]; serviceNumbers: ServiceNumber[]; audit: AuditEvent[];
  links: CaseLink[]; jobs: Job[]; retention: RetentionRequest[]; backups: Backup[]; verifyRuns: VerifyRun[]; recents: Recent[]; sessionsLog: SessionInfo[];
  versions: DatasetVersion[]; accessRequests: AccessRequest[]; certificates: CertificateDraft[]; counters: Record<string, number>; aiEval?: { at: number; by: string; en: number; hi: number; refusals: number; total: number };
  patternDismissed: { caseId: string; id: string; by: string; at: number; reason: string }[]; deviceRegistrations: string[]; maintenance?: { start: number; end: number; note: string };
  adminLocked?: boolean; flaggedAnswers: { caseId: string; thread: string; n: number; by: string; at: number; text: string }[]; messages: { id: string; from: string; to: string; at: number; subject: string; body: string }[];
  collections: { id: string; name: string; by: string; unitId: string; caseIds: string[] }[]; analyseLayouts: Record<string, WidgetSlot[]>; homeLayouts: Record<string, WidgetSlot[]>; devices: DeviceCert[]; documents: CaseDocument[]; alerts: Alert[]; leadsDismissed: { caseId: string; id: string; by: string; at: number; reason: string }[];
  annotations: MarginAnnotation[];
}


export const UNIT = 'U-JPR-CYB';
export const UNIT2 = 'U-JPR-RCC';

export function createDb(): DB {
  const units: Unit[] = [
    {
      id: UNIT, name: 'Cyber Police Station, Jaipur', code: 'CYB-JPR', caseFormat: 'CR-YYYY-NNNN', letterhead: 'Cyber Police Station, Jaipur Commissionerate, Rajasthan Police',
      adminId: 'RJ-CYB-2690', adminPhone: '+91 141 2600 690', hours: '09:30 to 18:00, Monday to Saturday', idleMinutes: 15, crossCase: true, dailyRecordsCheckLimit: 25,
      recipients: [
        { name: 'Operator X, nodal officer (law enforcement)', kind: 'Telecom operator', targetDays: 7, address: 'Nodal cell, Operator X, Jaipur circle' },
        { name: 'Operator Y, nodal officer (law enforcement)', kind: 'Telecom operator', targetDays: 7, address: 'Nodal cell, Operator Y, Rajasthan circle' },
        { name: 'Internet service provider Z, compliance desk', kind: 'ISP', targetDays: 10, address: 'Compliance desk, ISP Z' },
        { name: 'Messaging platform, law enforcement response team', kind: 'Platform', targetDays: 30, address: 'Platform LE portal' },
      ],
    },
    {
      id: UNIT2, name: 'Range Cyber Coordination Cell, Jaipur Range', code: 'RCC-JPR', caseFormat: 'RC-YYYY-NNNN', letterhead: 'Range Cyber Coordination Cell, Jaipur Range',
      adminId: 'RJ-CYB-2690', adminPhone: '+91 141 2600 690', hours: '10:00 to 17:30', idleMinutes: 15, crossCase: false, dailyRecordsCheckLimit: 10, recipients: [],
    },
  ];

  const playbooks: Playbook[] = [
    {
      id: 'online-financial-fraud', title: 'Online financial fraud', caseType: 'Online financial fraud', version: 3, approvedBy: 'RJ-CYB-1102', approvedAt: ist(2026, 6, 4), status: 'Approved',
      tasks: [
        { title: 'Map every CDR file and resolve date format questions', when: 'after first CDR file is added' },
        { title: 'Review the data quality report of each file', when: 'after a file is mapped' },
        { title: 'Check common numbers across all subjects at night', when: 'after records of two subjects are ready' },
        { title: 'Check handset and SIM changes after the complaint date', when: 'after first CDR file is mapped' },
        { title: 'Draft requisitions for new IMEI values', when: 'after a handset change is found' },
        { title: 'Verify findings before the analysis report', when: 'before report review' },
      ],
      questions: [
        { group: 'Shared contacts', text: 'Which numbers did {A} and {B} both contact after 10 pm?' },
        { group: 'Frequency', text: 'Who did {A} contact most often?' },
        { group: 'Places', text: 'Where was {A} on the night of 14-10-2026?' },
        { group: 'Devices', text: 'Did any subject change handset or SIM?' },
        { group: 'IPDR', text: 'Which sessions used 49.36.112.12 on 23-10-2026?' },
        { group: 'Case summary', text: 'Summarise the case data.' },
      ],
      thresholds: { burstMin: 30, burstHours: 36, silenceDays: 5 },
      outline: ['Case particulars and legal authority', 'Evidence files and hashes', 'Shared contacts', 'Movement on dates of interest', 'Handset and SIM changes', 'Verified findings', 'Limitations of tower data'],
    },
    { id: 'extortion', title: 'Extortion calls', caseType: 'Extortion', version: 2, approvedBy: 'RJ-CYB-1102', approvedAt: ist(2026, 4, 11), status: 'Approved', tasks: [{ title: 'Map caller CDR', when: 'after first CDR file is added' }, { title: 'Check calls to the victim in the complaint window', when: 'after mapping' }], questions: [{ group: 'Frequency', text: 'Which numbers called the victim most often?' }], thresholds: {}, outline: ['Particulars', 'Calls to victim', 'Findings'] },
    { id: 'sextortion', title: 'Sextortion', caseType: 'Sextortion', version: 1, approvedBy: 'RJ-CYB-1187', approvedAt: ist(2026, 3, 2), status: 'Approved', tasks: [{ title: 'Switch off cross-case matching where a minor is involved', when: 'at case creation' }], questions: [{ group: 'IPDR', text: 'Which sessions match the platform reply IP and time?' }], thresholds: {}, outline: ['Particulars', 'IP attribution', 'Findings'] },
    { id: 'missing-person', title: 'Missing person', caseType: 'Other', version: 1, approvedBy: 'RJ-CYB-1102', approvedAt: ist(2026, 2, 20), status: 'Approved', tasks: [{ title: 'Last known towers of the missing person', when: 'after first CDR file is mapped' }], questions: [{ group: 'Places', text: 'What were the last towers of {A}?' }], thresholds: {}, outline: ['Particulars', 'Last movements'] },
    { id: 'sim-box', title: 'SIM box', caseType: 'Other', version: 1, approvedBy: 'RJ-CYB-1187', approvedAt: ist(2026, 5, 14), status: 'Approved', tasks: [{ title: 'One-way outgoing patterns', when: 'after mapping' }], questions: [{ group: 'Patterns', text: 'Which numbers only make outgoing calls?' }], thresholds: { oneWayMin: 50 }, outline: ['Particulars', 'Patterns'] },
  ];

  const formats: OperatorFormat[] = [
    {
      id: 'operator-x-v1', name: 'Operator X CDR', operator: 'Operator X', recordType: 'CDR', version: 1, status: 'Approved', filesMatched: 0, savedBy: 'RJ-CYB-3058', tests: [],
      fingerprint: ['calling_no', 'called_no', 'call_date_time', 'duration', 'call_type', 'first_cell_id', 'imei', 'imsi'],
      mapping: { CALLING_NO: 'calling_no', CALLED_NO: 'called_no', CALL_DATE_TIME: 'datetime', DURATION: 'duration', CALL_TYPE: 'call_type', FIRST_CELL_ID: 'cell_first', IMEI: 'imei', IMSI: 'imsi' },
      dateFormat: 'DMY', callTypes: { MOC: 'MO', MTC: 'MT', SMSMO: 'SMS-O', SMSMT: 'SMS-T' },
    },
    {
      id: 'operator-y-v2', name: 'Operator Y CDR', operator: 'Operator Y', recordType: 'CDR', version: 2, status: 'Approved', filesMatched: 0, savedBy: 'RJ-CYB-3058', tests: [],
      fingerprint: ['target_no', 'other_party', 'call_date', 'call_time', 'dur_s', 'call_type', 'first_cell_id', 'imei', 'imsi', 'roaming_circle'],
      mapping: { 'Target No': 'target_no', 'Other Party': 'other_party', 'Call Date': 'date', 'Call Time': 'time', 'Dur(s)': 'duration', 'Call Type': 'call_type', 'First Cell ID': 'cell_first', IMEI: 'imei', IMSI: 'imsi', 'Roaming Circle': 'roaming' },
      dateFormat: 'DMY', callTypes: { Outgoing: 'MO', Incoming: 'MT', 'SMS Out': 'SMS-O', 'SMS In': 'SMS-T' },
    },
    {
      id: 'isp-z-ipdr-v1', name: 'ISP Z IPDR', operator: 'ISP Z', recordType: 'IPDR', version: 1, status: 'Approved', filesMatched: 0, savedBy: 'RJ-CYB-3058', tests: [],
      fingerprint: ['msisdn', 'imsi', 'public_ip', 'public_port', 'private_ip', 'dest_ip', 'dest_port', 'start_time', 'end_time', 'bytes_up', 'bytes_down', 'cell_id'],
      mapping: { MSISDN: 'msisdn', IMSI: 'imsi', PUBLIC_IP: 'public_ip', PUBLIC_PORT: 'public_port', PRIVATE_IP: 'private_ip', DEST_IP: 'dest_ip', DEST_PORT: 'dest_port', START_TIME: 'start', END_TIME: 'end', BYTES_UP: 'bytes_up', BYTES_DOWN: 'bytes_down', CELL_ID: 'cell' },
      dateFormat: 'YMD', callTypes: {},
    },
    {
      id: 'operator-y-ipdr-cgnat-v1', name: 'Operator Y IPDR, CGNAT port blocks', operator: 'Operator Y', recordType: 'IPDR', version: 1, status: 'Approved', filesMatched: 0, savedBy: 'RJ-CYB-3058', tests: [],
      fingerprint: ['msisdn', 'imsi', 'imei', 'public_ip', 'public_port_start', 'public_port_end', 'private_ip', 'session_start_utc', 'session_end_utc', 'cell_id', 'uplink_bytes', 'downlink_bytes', 'dest_ip', 'dest_port', 'protocol'],
      mapping: { MSISDN: 'msisdn', IMSI: 'imsi', IMEI: 'imei', PUBLIC_IP: 'public_ip', PUBLIC_PORT_START: 'port_start', PUBLIC_PORT_END: 'port_end', PRIVATE_IP: 'private_ip', SESSION_START_UTC: 'start_utc', SESSION_END_UTC: 'end_utc', CELL_ID: 'cell', UPLINK_BYTES: 'bytes_up', DOWNLINK_BYTES: 'bytes_down', DEST_IP: 'dest_ip', DEST_PORT: 'dest_port', PROTOCOL: 'proto' },
      dateFormat: 'YMD', callTypes: {},
    },
    {
      id: 'operator-x-ipdr-v1', name: 'Operator X IPDR', operator: 'Operator X', recordType: 'IPDR', version: 1, status: 'Approved', filesMatched: 0, savedBy: 'RJ-CYB-3058', tests: [],
      fingerprint: ['msisdn', 'imsi', 'imei', 'apn', 'public_ip', 'public_port', 'private_ip', 'start_utc', 'end_utc', 'cell_id', 'bytes_up', 'bytes_down', 'dest_ip', 'dest_port', 'protocol'],
      mapping: { MSISDN: 'msisdn', IMSI: 'imsi', IMEI: 'imei', APN: 'not_needed', PUBLIC_IP: 'public_ip', PUBLIC_PORT: 'public_port', PRIVATE_IP: 'private_ip', START_UTC: 'start_utc', END_UTC: 'end_utc', CELL_ID: 'cell', BYTES_UP: 'bytes_up', BYTES_DOWN: 'bytes_down', DEST_IP: 'dest_ip', DEST_PORT: 'dest_port', PROTOCOL: 'proto' },
      dateFormat: 'YMD', callTypes: {},
    },
    {
      id: 'tower-list-v2', name: 'Tower list with radius', operator: 'Any', recordType: 'Tower list', version: 2, status: 'Approved', filesMatched: 0, savedBy: 'RJ-CYB-2690', tests: [],
      fingerprint: ['cell_id', 'operator', 'lat', 'lon', 'azimuth', 'beamwidth', 'area', 'radius_m'],
      mapping: { CELL_ID: 'cell_id', OPERATOR: 'operator', LAT: 'lat', LON: 'lon', AZIMUTH: 'azimuth', BEAMWIDTH: 'beamwidth', AREA: 'area', RADIUS_M: 'radius' }, dateFormat: 'DMY', callTypes: {},
    },
    {
      id: 'tower-list-v1', name: 'Tower list, standard', operator: 'Any', recordType: 'Tower list', version: 1, status: 'Approved', filesMatched: 0, savedBy: 'RJ-CYB-2690', tests: [],
      fingerprint: ['cell_id', 'operator', 'lat', 'lon', 'azimuth', 'beamwidth', 'area'],
      mapping: { CELL_ID: 'cell_id', OPERATOR: 'operator', LAT: 'lat', LON: 'lon', AZIMUTH: 'azimuth', BEAMWIDTH: 'beamwidth', AREA: 'area' }, dateFormat: 'DMY', callTypes: {},
    },
    {
      id: 'operator-y-v1', name: 'Operator Y CDR (2024 layout)', operator: 'Operator Y', recordType: 'CDR', version: 1, status: 'Retired', filesMatched: 14, savedBy: 'RJ-CYB-3058', tests: [],
      fingerprint: ['target', 'b_party', 'date', 'time', 'duration', 'type', 'cell'], mapping: {}, dateFormat: 'DMY', callTypes: {},
    },
  ];

  const ipRanges: IpRange[] = [
    { id: 'IR-1', prefix: '157.240.16.', label: 'WhatsApp/Meta (indicative)', source: 'Public routing registry extract, unit copy', checked: ist(2026, 10, 1) },
    { id: 'IR-2', prefix: '149.154.167.', label: 'Telegram (indicative)', source: 'Public routing registry extract, unit copy', checked: ist(2026, 10, 1) },
    { id: 'IR-3', prefix: '142.250.183.', label: 'Google (indicative)', source: 'Public routing registry extract, unit copy', checked: ist(2026, 10, 1) },
    { id: 'IR-4', prefix: '13.107.42.', label: 'Microsoft (indicative)', source: 'Public routing registry extract, unit copy', checked: ist(2026, 10, 1) },
    { id: 'IR-5', prefix: '103.21.244.', label: 'Content delivery network (indicative)', source: 'Public routing registry extract, unit copy', checked: ist(2026, 10, 1) },
  ];
  const serviceNumbers: ServiceNumber[] = [
    { id: 'SN-1', number: '+919223366001', label: 'Bank alerts sender (synthetic)', source: 'Unit list, training', checked: ist(2026, 9, 20) },
    { id: 'SN-2', number: '+918045126600', label: 'Delivery service helpline (synthetic)', source: 'Unit list, training', checked: ist(2026, 9, 20) },
  ];


  // Officers, cases and their authorities come from the unit server after sign-in (server/boot.ts); training
  // fixtures (server/fixtures.ts) only in training builds and tests. Nothing about people or cases is built in.
  return {
    officers: [], units, cases: [], authorities: [], files: [], records: [], sessions: [], towers: [], subjects: [], numbersOfInterest: [], findings: [], boards: [], threads: [],
    reports: [], notes: [], tasks: [], views: [], notifications: [], requisitions: [], persons: [], checks: [], playbooks, formats, ipRanges, serviceNumbers, audit: [],
    links: [], jobs: [], retention: [], backups: [], verifyRuns: [], recents: [], sessionsLog: [], versions: [], accessRequests: [], certificates: [], collections: [], analyseLayouts: {}, homeLayouts: {}, devices: [
      { id: 'STN-JPR-DESK-04', serial: '1001', fingerprint: 'SHA256:7c41b2e09a', issuedAt: ist(2026, 6, 1), expiresAt: ist(2027, 6, 1), status: 'Valid', by: 'RJ-CYB-2690' },
      { id: 'STN-JPR-DESK-07', serial: '1002', fingerprint: 'SHA256:1f9a03cd44', issuedAt: ist(2026, 6, 1), expiresAt: ist(2027, 6, 1), status: 'Valid', by: 'RJ-CYB-2690' },
      { id: 'STN-JPR-DESK-09', serial: '1003', fingerprint: 'SHA256:b28e61f0a7', issuedAt: ist(2026, 6, 1), expiresAt: ist(2027, 6, 1), status: 'Revoked', revokedAt: ist(2026, 10, 2), reason: 'Computer sent for repair outside the unit', by: 'RJ-CYB-2690' },
    ], documents: [], alerts: [], leadsDismissed: [],
    counters: {}, patternDismissed: [], deviceRegistrations: ['STN-JPR-DESK-04', 'STN-JPR-DESK-07'], flaggedAnswers: [], messages: [], annotations: [],
  };
}

export const db: DB = createDb();
/** Empties every collection, for the next officer signing in on the same page. */
export function resetDb() { Object.assign(db, createDb()); }

/** Data epoch: bumped on every change to records, decisions or file status, so cached analyses know to recompute. */
export const touchData = () => { db.counters['EPOCH'] = (db.counters['EPOCH'] || 0) + 1; };
const cache = new Map<string, unknown>();
/** Caches an analysis result until the case's data changes. The key must name the analysis and its parameters. */
export function cached<T>(caseId: string, key: string, f: () => T): T {
  const k = db.cases.find((c) => c.id === caseId);
  const full = `${caseId}|${k?.datasetVersion}|${db.counters['EPOCH'] || 0}|${db.records.length}|${db.sessions.length}|${db.subjects.length}|${key}`;
  if (cache.has(full)) return cache.get(full) as T;
  if (cache.size > 400) cache.clear();
  const v = f(); cache.set(full, v); return v;
}

/** True when any collection already holds a row with this id (seeded rows set ids by hand). */
function idTaken(id: string): boolean {
  for (const v of Object.values(db)) {
    if (!Array.isArray(v) || !v.length || typeof v[0] !== 'object' || v[0] === null || !('id' in v[0])) continue;
    if ((v as { id?: string }[]).some((x) => x.id === id)) return true;
  }
  return false;
}
export function nextId(prefix: string, width = 2): string {
  let id: string;
  do { db.counters[prefix] = (db.counters[prefix] || 0) + 1; id = `${prefix}-${String(db.counters[prefix]).padStart(width, '0')}`; } while (idTaken(id));
  return id;
}

export const officerName = (id?: string) => (id ? db.officers.find((o) => o.id === id)?.name || id : '');
export const getCase = (id: string) => db.cases.find((c) => c.id === id);
