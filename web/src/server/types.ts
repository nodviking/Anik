// Canonical object model (PDF Chapter 5 and Appendix F).

export type Role = 'IO' | 'AN' | 'SV' | 'AD' | 'RV' | 'AU';
export const ROLE_NAMES: Record<Role, string> = {
  IO: 'Investigating Officer', AN: 'Analyst', SV: 'Supervisor', AD: 'Administrator', RV: 'Legal reviewer', AU: 'Auditor',
};
export type CaseRole = 'Lead IO' | 'Co-investigator' | 'Analyst' | 'Reviewer';

export interface Posting { unitId: string; roles: Role[]; readOnly?: boolean }
export interface MfaDevice { id: string; kind: 'Authenticator app' | 'Security key'; name: string; addedAt: number; lastUsed?: number }
export interface SessionInfo { id: string; officerId: string; computer: string; network: string; createdAt: number; lastSeen: number; unitId?: string; ended?: number; endReason?: string; mfaAt?: number }
export interface Preferences {
  textSize: 16 | 18 | 20; density: 'Comfortable' | 'Compact'; language: 'en' | 'hi'; dateFormat: 'DD-MM-YYYY';
  startPage: '/home' | '/dashboard' | '/cases' | '/inbox'; reduceMotion: boolean; rememberId: boolean;
  notify: Record<string, 'Inbox' | 'Inbox and email digest' | 'Off'>;
}
export interface Officer {
  id: string; name: string; rank: string; designation: string; phone: string; email: string;
  postings: Posting[]; mfa: MfaDevice[]; disabled?: { reason: string; at: number };
  lastSignIn?: number; prefs: Preferences; failed: number[]; lockedUntil?: number; mfaFails: number; history: { at: number; by: string; what: string; reason: string }[];
  tempPassword?: boolean; signature: string; firstDay?: boolean;
}
export interface Unit {
  id: string; name: string; code: string; caseFormat: string; letterhead: string; adminId: string; adminPhone: string;
  hours: string; idleMinutes: number; recipients: { name: string; kind: string; targetDays: number; address: string }[];
  crossCase: boolean; dailyRecordsCheckLimit: number;
}

export type CaseStatus = 'Draft' | 'Active' | 'Under review' | 'Charge sheet filed' | 'Closed' | 'Archived';
export interface Member { officerId: string; caseRole: CaseRole; addedAt: number; addedBy: string; lastOpened?: number; reason?: string; removed?: number }
export interface Thresholds { nightStart: number; nightEnd: number; burstMin: number; burstHours: number; silenceDays: number; newContactMin: number; oneWayMin: number; nightShare: number; colocGap: number }
export interface Case {
  id: string; unitId: string; title: string; fir: string; ps: string; crimeHead: string; description: string; complainantRef: string;
  status: CaseStatus; handover?: { at: number; label: string; site?: string }; severity?: Severity; severityInputs?: SeverityInputs; severityPending?: { to: Severity; by: string; at: number; reason: string }; severityHistory?: { at: number; by: string; from?: Severity; to: Severity; reason: string; approvedBy?: string }[]; createdAt: number; createdBy: string; members: Member[]; legalHold?: { by: string; at: number; reason: string };
  retentionDate?: number; closedAt?: number; closureReason?: string; crossCase: boolean; instructions: string; thresholds: Thresholds;
  playbookId?: string; playbookVersion?: number; nextSteps: NextStep[]; draftStep?: number; purposeConfirmed?: { by: string; at: number };
  datasetVersion: number; dismissedSuggestions: string[]; restrictedFrom?: string[]; summaryAt?: number;
}
export interface NextStep { id: string; text: string; href: string; source: string; done?: { by: string; at: number }; dismissed?: boolean }

export interface Scope { numbers: string[]; from: number; to: number; types: string[] }
export interface Authority {
  id: string; caseId: string; kind: string; ref: string; date: number; authorisedBy: string; scope: Scope; purpose: string;
  docName: string; addedBy: string; addedAt: number; history: { at: number; by: string; reason: string; before: string; after: string }[];
  comments: { at: number; by: string; text: string }[];
}

export type FileType = 'CDR' | 'IPDR' | 'Tower list' | 'Tower dump' | 'Subscriber details' | 'Image' | 'Other';
export type FileStatus = 'Needs mapping' | 'Processing' | 'Ready' | 'Ready with warnings' | 'Excluded' | 'Superseded' | 'Damaged';
export interface CustodyEvent { at: number; by: string; what: string; hashOk: boolean; note?: string }
export interface Provenance { authorityId: string; sender: string; receivedOn: number; medium: string }
export interface Mapping { [column: string]: string } // file column to standard field or 'not_needed'
export interface EvidenceFile {
  /** Media type of image evidence. */
  mime?: string;
  id: string; caseId: string; name: string; size: number; sha256: string; clientSha256: string; type: FileType; operator: string;
  formatId?: string; formatMatch?: { name: string; score: number }; subject?: string; targetNumber?: string; status: FileStatus;
  uploadedBy: string; uploadedAt: number; provenance: Provenance; header: string[]; rawLines: string[]; rowsTotal: number; rowsClean: number;
  issues: Record<string, number>; custody: CustodyEvent[]; mapping?: Mapping; dateFormat?: string; supersededBy?: string; excluded?: { by: string; at: number; reason: string };
  bytes: Uint8Array; delimiter: string; mappingVersion: number; jobProgress?: number; coverage?: { from: number; to: number; days: number[] };
  req?: 'number' | 'imei' | 'cell'; meta?: Record<string, string>; subscriber?: Record<string, string>; damagedSigns?: string[]; pairedWith?: string; declaredTotal?: number;
}

export type CallType = 'MO' | 'MT' | 'SMS-O' | 'SMS-T';
export type Flag = 'invalid_date' | 'missing_cell' | 'out_of_scope' | 'imei_check_failed' | 'duplicate' | 'unknown_tower' | 'impossible_duration' | 'same_event' | 'damaged';
export interface Decision { flag: Flag; choice: 'keep' | 'exclude' | 'correct'; by: string; at: number; reason: string; corrected?: string }
export interface CallRecord {
  record_id: string; case_id: string; dataset_version: number; file_id: string; row_no: number; row_text: string; subject: string;
  a_party: string; b_party: string; call_type: CallType; start_ts: number; duration_s: number; cell_first: string; cell_last: string;
  imei: string; imsi: string; roaming_circle?: string; flags: Flag[]; decisions: Decision[]; source_zone: string; raw_date?: string;
  /** Operator export detail. line_no is the physical line in the file; row_no counts data rows from 1. */
  operator?: string; req?: 'number' | 'imei' | 'cell'; dir?: 'IN' | 'OUT' | 'FWD'; service?: 'VOICE' | 'VIDEO' | 'SMS'; subtype?: string; party_kind?: 'number' | 'sender_id' | 'short_code' | 'other';
  imei14?: string; line_no?: number; bts?: string; lrn?: string; called_operator?: string; event_key?: string; bystander?: boolean; ip?: string; port?: string; damaged_reason?: string; same_as?: string;
}
export interface IpdrSession {
  session_id: string; file_id: string; row_no: number; row_text: string; msisdn: string; imsi: string; public_ip: string; public_port: number;
  private_ip: string; dest_ip: string; dest_port: number; start_ts: number; end_ts: number; bytes_up: number; bytes_down: number; cell: string;
  service_hint: string; subject?: string; flags: Flag[];
  /** CGNAT port block, handset, protocol, and whether the operator gave times in UTC (stored converted to IST). */
  port_start?: number; port_end?: number; imei?: string; proto?: string; utc?: boolean;
}
export interface Tower { cell_id: string; operator: string; lat: number; lon: number; azimuth: number; beamwidth: number; radius?: number; area: string; site_id?: string; site_name?: string; city?: string; source_import: string; valid_from: number; history: { at: number; by: string; reason: string; before: string }[] }

export interface Subject { caseId: string; letter: string; label: string; number: string; personName?: string; addedAt: number; labelHistory: { at: number; by: string; label: string }[]; role?: 'subject' | 'complainant' | 'related' }
export interface NumberOfInterest { caseId: string; number: string; reason: string; by: string; at: number }

export interface Citation { fileId: string; row: number; recordId?: string }
export interface Finding {
  id: string; caseId: string; statement: string; citations: Citation[]; status: 'Unverified' | 'Verified' | 'Rejected' | 'Superseded';
  author: string; createdAt: number; origin: { kind: 'assistant' | 'analysis' | 'officer'; ref?: string; label: string }; observation?: boolean;
  versions: { at: number; statement: string }[]; verifier?: string; verifiedAt?: number; checklist?: string[]; rejectReason?: string;
  requestedVerifier?: string; supersededBy?: string; datasetVersion: number; needsReverify?: boolean;
}

export interface BoardCard {
  id: string; kind: 'subject' | 'shared' | 'number' | 'place' | 'device' | 'note' | 'pattern' | 'summary' | 'person' | 'linked' | 'finding' | 'record' | 'most_connected' | 'timeline' | 'image';
  /** Evidence file id of an image shown on the card (image cards, or a subject's photo attached from evidence). */
  image?: string;
  x: number; y: number; w: number; h: number; title: string; lines: string[]; citations: Citation[]; marker?: 'To check' | 'Checked' | 'Ruled out' | 'Needs requisition';
  ref?: string; officerNote?: boolean; comments?: { by: string; at: number; text: string }[]; hypo?: boolean;
}
export interface BoardLine { id: string; from: string; to: string; label?: string; citations: Citation[]; dashed?: boolean; style?: 'call' | 'coloc' | 'device' }
export interface BoardState { cards: BoardCard[]; lines: BoardLine[] }
export interface BoardVersion { n: number; at: number; by: string; name?: string; reason: string; state: BoardState }
export interface Board { id: string; caseId: string; title: string; status: 'Working' | 'Shared for review' | 'Frozen'; frozenBy?: string; createdBy: string; createdAt: number; updatedAt: number; state: BoardState; versions: BoardVersion[]; archived?: boolean; drafted: boolean }

export interface ToolCall { tool: string; params: Record<string, unknown>; rows: number }
export interface Answer {
  n: number; question: string; lang: 'en' | 'hi' | 'hinglish'; askedBy: string; at: number; kind: 'answer' | 'cannot' | 'scope' | 'clarify' | 'refuse';
  lead: string; details: { cols: string[]; rows: (string | number)[][] } | null; bullets?: string[]; citations: Citation[]; call?: ToolCall;
  datasetVersion: number; model: string; choices?: string[]; context: string[]; feedback?: { by: string; at: number; text: string }; supervisor?: boolean;
  helpRoute?: { label: string; href: string }; followUps?: string[]; openAs?: string;
  /** Fixed answer structure (v3 section 6.7), generated from the tool call plan, never by the model. */
  keyFindings?: { text: string; cites: Citation[] }[]; why?: { datasets: string[]; filters: string[]; fit: string; excluded: string[] }; limits?: string; runMs?: number; scanned?: number; fallback?: boolean;
  /** Who chose the tool: the local model, the safety guard, the in-page parser (fallback) or the officer (a chip or choice). */
  chosenBy?: 'model' | 'guard' | 'parser' | 'officer'; routeMs?: number;
}
export interface Thread { id: string; caseId: string; title: string; createdBy: string; createdAt: number; answers: Answer[] }

export interface ReportBlock { id: string; kind: 'heading' | 'text' | 'finding' | 'table' | 'board' | 'hashes'; text?: string; ref?: string; proposed?: boolean; insertedAt?: number; snapshot?: string }
export interface Report {
  id: string; caseId: string; title: string; template: string; status: 'Draft' | 'In review' | 'Changes requested' | 'Approved' | 'Issued';
  author: string; createdAt: number; updatedAt: number; blocks: ReportBlock[]; reviewer?: string; submittedVersion?: number;
  comments: { id: string; by: string; at: number; quote: string; text: string; replies: { by: string; at: number; text: string }[] }[];
  approvedBy?: string; approvedAt?: number; issueNo?: string; issuedAt?: number; hash?: string; versions: { at: number; by: string }[]; appendixUnverified: boolean;
  /** v4: set only from a unit server job after a person verified a cited finding; cleared when a person reviews it. */
  autoUpdate?: { at: number; job: string; finding: string; allOk: boolean; files: { name: string; ok: boolean | null }[]; reviewedBy?: string; reviewedAt?: number };
}

export interface Note { id: string; caseId: string; author: string; createdAt: number; body: string; versions: { at: number; body: string }[]; struck?: { by: string; at: number; reason: string }; citations: Citation[] }
export interface Task { id: string; caseId: string; title: string; assignee: string; due: number; source: string; createdBy: string; createdAt: number; done?: { at: number; by: string; outcome?: string }; href?: string }
export interface SavedView { id: string; caseId: string; name: string; params: string; createdBy: string; shared: boolean; createdAt: number }

export interface Notification { id: string; to: string; category: 'Verification' | 'Review' | 'Case' | 'Data' | 'Requisition' | 'Task' | 'System'; text: string; caseId?: string; at: number; read?: boolean; href: string; action: string; detail: string; pinnedUntilResolved?: boolean; dismissedOn?: string; due?: number }

export interface Requisition { id: string; caseId: string; recipient: string; kind: string; identifiers: { type: string; value: string }[]; from: number; to: number; records: string[]; status: 'Draft' | 'Sent' | 'Data received' | 'Closed without data'; createdBy: string; createdAt: number; sentAt?: number; channel?: string; due?: number; events: { at: number; text: string }[]; fileIds: string[]; authorityRef: string }

export interface RecordsCheckPerson { id: string; name: string; alias?: string; father: string; dob: string; district: string; numbers: string[]; records: { ref: string; ps: string; section: string; year: number; status: string }[] }
export interface RecordsCheck { id: string; caseId: string; by: string; at: number; name: string; number: string; reason: string; matches: { personId: string; fields: string[]; strength: 'Strong' | 'Partial' | 'Weak' }[]; outcome: 'Attached' | 'Dismissed' | 'No match' | 'Open' | 'Queued'; decisions: { personId: string; choice: 'attached' | 'dismissed'; reason: string; at: number }[] }

export interface Playbook { id: string; title: string; caseType: string; version: number; approvedBy: string; approvedAt: number; status: 'Approved' | 'Draft' | 'Awaiting approval'; tasks: { title: string; when: string }[]; questions: { group: string; text: string }[]; thresholds: Partial<Thresholds>; outline: string[]; editedBy?: string; submittedBy?: string }

export interface OperatorFormat { id: string; name: string; operator: string; recordType: FileType; version: number; status: 'Approved' | 'Awaiting approval' | 'Retired'; fingerprint: string[]; mapping: Mapping; dateFormat: string; callTypes: Record<string, CallType>; filesMatched: number; savedBy: string; tests: { at: number; file: string; rows: number; errors: number }[] }
export interface IpRange { id: string; prefix: string; label: string; source: string; checked: number }
export interface ServiceNumber { id: string; number: string; label: string; source: string; checked: number }

export interface AuditEvent { seq: number; at: number; officer: string; unit: string; caseId?: string; route: string; event: string; object: string; outcome: string; client: string; detail: string; prev: string; hash: string }

export interface CaseLink { id: string; caseA: string; caseB: string; requestedBy: string; at: number; reason: string; status: 'Requested' | 'Accepted' | 'Removed'; identifiers: string[] }

export interface Job { id: string; kind: string; caseId?: string; label: string; progress: number; status: 'Running' | 'Done' | 'Failed' | 'Queued'; startedAt: number; minutesLeft?: number }
export interface RetentionRequest { id: string; caseId: string; requestedBy: string; at: number; status: 'Requested' | 'Approved' | 'Deleted'; approvedBy?: string; certificate?: string }
export interface Backup { id: string; at: number; kind: 'Scheduled' | 'Manual'; size: number; hash: string; verified: boolean; restoreTested?: number }
export interface VerifyRun { id: string; at: number; by: string; from: number; to: number; ok: boolean; firstHash: string; lastHash: string; count: number; breakAt?: number }
export interface Recent { officerId: string; label: string; caseId?: string; href: string; at: number }
export interface AccessRequest { id: string; by: string; caseId: string; reason: string; at: number }
export interface CertificateDraft { fileId: string; version: number; savedAt: number; savedBy: string; fields: Record<string, string>; sentForReview?: boolean }

/** Co-movement and handover alerts raised after each dataset version. Language is 'to check', never a conclusion. */
export interface Alert { id: string; caseId: string; kind: 'co-travel' | 'handover'; text: string; at: number; status: 'Open' | 'Confirmed' | 'Dismissed'; pair: string[]; day?: string; by?: string; reason?: string; findingId?: string }
export type Severity = 'S1' | 'S2' | 'S3' | 'S4';

/** Case documents (FIR copy, complaint, requisition replies, notes) searched by the assistant with page references. */
export interface CaseDocument { id: string; caseId: string; title: string; kind: 'FIR' | 'Complaint' | 'Reply' | 'Requisition' | 'Note'; source: string; receivedOn: number; pages: string[] }
export interface SeverityInputs { amount?: number; victims?: number; vulnerable?: boolean; threat?: boolean; interstate?: boolean }
export interface DeviceCert { id: string; serial: string; fingerprint: string; issuedAt: number; expiresAt: number; status: 'Valid' | 'Revoked'; revokedAt?: number; reason?: string; by: string }
/** A widget on a customisable board (Analyse, Home): which one, its size and whether it is hidden. */
export interface WidgetSlot { id: string; size: 'S' | 'M' | 'W' | 'T'; hidden?: boolean }

export type MarginTag = 'Check timing' | 'Verify link' | 'Tower gap' | 'Device swap' | 'Follow up';
export interface MarginAnnotation {
  id: string;
  caseId: string;
  datasetVersion: number;
  routeCode: string;
  routeUrl: string;
  targetAnchor: {
    kind: 'row' | 'chart-mark' | 'tower' | 'range';
    selectorKey: string;
    label: string;
    citations: Citation[];
  };
  tag?: MarginTag;
  noteText: string;
  showLeaderLine: boolean;
  createdBy: { userId: string; name: string; role: 'IO' | 'AN' };
  createdAtIst: string;
  updatedAtIst?: string;
  staleDataset?: boolean;
}
