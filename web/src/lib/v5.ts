// Client for the v5 unit-server API (backend/app/ingest/api.py): cases, chunked resumable upload, files and their
// quality report, records in the normalised and the original view, row detail, exports, analyses and compare.
// Files are sent in 8 MB slices read one at a time from disk: the browser never holds a whole file, and hashes it
// chunk by chunk (the unit server hashes it again while it streams in, and refuses it when the two differ).
import { apiBase, apiHeaders } from './desktop';
import { ApiError } from '../server/session';
import { Sha256 } from './sha256';
import { downloadBlob } from './download';

export interface Quality {
  status: string; reason: string | null; lines: number; data_lines: number; rows: number; skipped: Record<string, number>; missing: Record<string, number>;
  duplicates: number; damaged: number; outside_period: number | null; declared_total: number | null; period: [string, string] | null; first: string | null; last: string | null;
  coverage: number; seconds: number; timings?: Record<string, number>; damage?: Record<string, number>;
}
export interface V5File {
  id: string; case_id: string; name: string; size: number; operator: string | null; layout: string | null; label: string | null; family: string | null;
  kind: 'cdr' | 'tower' | 'ipdr' | null; request: string | null; status: string; reason: string | null; quality: Quality | null;
  progress: { stage?: string; rows?: number; part?: number; parts?: number; proposed?: Record<string, string | null>; key?: string } | null;
  created_by: string; created_at: number; finished_at: number | null; header: string[] | null; header_line: number | null;
  sha256?: string; meta?: Record<string, unknown>; provenance?: Partial<Provenance> | null; preview?: { header: string[]; header_line: number; rows: { line: number; cells: string[] }[] }; candidates?: [string, number][];
}
export interface CustodyEvent { at: number; officer: string; event: string; device: string | null; detail: Record<string, string | number | boolean> }
export interface Subject { value: string; kind: 'number' | 'imei'; label: string; source: 'file' | 'officer'; file_id: string | null }
export interface LayoutInCase { key: string; operator: string; layout: string; label: string; columns: number; files: number }
export interface FilesUsed { id: string; name: string; operator: string; layout: string }
export interface Cite { file_id: string; line: number }
export interface Headline { key: string; values: Record<string, string | number> }

export async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(apiBase() + path, { credentials: 'same-origin', ...init, headers: { ...(init.body instanceof ArrayBuffer || init.body instanceof Blob ? {} : { 'content-type': 'application/json' }), ...apiHeaders(), ...(init.headers || {}) } });
  } catch {
    throw new ApiError(503, 'The unit server is not reachable. Check that it is running, then try again.');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, (j && typeof j.detail === 'string' && j.detail) || `The unit server refused the request (${r.status}).`);
  return j as T;
}
export const post = <T,>(path: string, body: unknown) => call<T>(path, { method: 'POST', body: JSON.stringify(body) });
const qs = (p: Record<string, unknown>) => new URLSearchParams(Object.entries(p).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : String(v)])).toString();

export const v5 = {
  createCase: (id: string, title: string, members: [string, string][] = [], more: { fir?: string; ps?: string; crime_head?: string; description?: string; authority?: Record<string, string> } = {}) => post<{ id: string }>('/api/v5/cases', { id, title, members, ...more }),
  files: (caseId: string) => call<{ files: V5File[]; subjects: Subject[]; layouts: LayoutInCase[]; limit_bytes: number; chunk: number }>(`/api/v5/cases/${encodeURIComponent(caseId)}/files`),
  file: (caseId: string, fid: string) => call<V5File>(`/api/v5/cases/${encodeURIComponent(caseId)}/files/${encodeURIComponent(fid)}`),
  custody: (caseId: string, fid: string) => call<{ log: CustodyEvent[] }>(`/api/v5/cases/${encodeURIComponent(caseId)}/files/${encodeURIComponent(fid)}/custody`),
  checkHash: (caseId: string, fid: string) => post<{ ok: boolean; sha256: string; at: number }>(`/api/v5/cases/${encodeURIComponent(caseId)}/files/${encodeURIComponent(fid)}/check-hash`, {}),
  certificate: async (caseId: string, fid: string, lang: string) => {
    const r = await fetch(apiBase() + `/api/v5/cases/${encodeURIComponent(caseId)}/files/${encodeURIComponent(fid)}/certificate.pdf?lang=${lang}`, { credentials: 'same-origin', headers: apiHeaders() });
    if (!r.ok) { const j = await r.json().catch(() => ({})); throw new ApiError(r.status, (j && j.detail) || `The unit server refused the request (${r.status}).`); }
    downloadBlob(`${fid}-section-63-draft.pdf`, await r.blob());
  },
  mapping: (caseId: string, fid: string, body: { fields: Record<string, string | null>; operator: string; family: string; date_order: string }) =>
    post<{ key: string }>(`/api/v5/cases/${encodeURIComponent(caseId)}/files/${encodeURIComponent(fid)}/mapping`, body),
  subjects: (caseId: string) => call<Subject[]>(`/api/v5/cases/${encodeURIComponent(caseId)}/subjects`),
  addSubject: (caseId: string, value: string, label = '') => post<Subject[]>(`/api/v5/cases/${encodeURIComponent(caseId)}/subjects`, { value, label }),
  removeSubject: (caseId: string, value: string) => post<Subject[]>(`/api/v5/cases/${encodeURIComponent(caseId)}/subjects/remove`, { value }),
  records: (caseId: string, p: Record<string, unknown>) => call<RecordsPage>(`/api/v5/cases/${encodeURIComponent(caseId)}/records?${qs(p)}`),
  filterFacets: (caseId: string, p: { files?: string; dedup?: boolean } = {}) =>
    call<FilterFacets>(`/api/v5/cases/${encodeURIComponent(caseId)}/filter-facets?${qs({ ...(p.files ? { files: p.files } : {}), dedup: p.dedup ? '1' : '0' })}`),
  savedFilters: (caseId: string) => call<SavedFilter[]>(`/api/v5/cases/${encodeURIComponent(caseId)}/saved-filters`),
  allSavedFilters: () => call<SavedFilter[]>('/api/v5/saved-filters'),
  saveFilter: (caseId: string, body: { id?: string; name: string; description?: string; visibility: 'private' | 'team'; params: Record<string, string>; ast: FilterGroupNode }) =>
    post<SavedFilter>(`/api/v5/cases/${encodeURIComponent(caseId)}/saved-filters`, body),
  deleteSavedFilter: (caseId: string, fid: string) =>
    call<{ deleted: string }>(`/api/v5/cases/${encodeURIComponent(caseId)}/saved-filters/${encodeURIComponent(fid)}`, { method: 'DELETE' }),
  planFilterText: (caseId: string, text: string) =>
    post<FilterPlanResult>(`/api/v5/cases/${encodeURIComponent(caseId)}/filters/plan-text`, { text }),
  recordsColumns: (kind: string) => call<RecordsColPref>(`/api/v5/preferences/records-columns?kind=${encodeURIComponent(kind)}`),
  saveRecordsColumns: (body: RecordsColPref) => call<RecordsColPref>('/api/v5/preferences/records-columns', { method: 'PUT', body: JSON.stringify(body) }),
  row: (caseId: string, fid: string, line: number) => call<RowDetail>(`/api/v5/cases/${encodeURIComponent(caseId)}/records/${encodeURIComponent(fid)}/${line}`),
  analyse: <T = AnalysisResult>(caseId: string, name: string, body: Record<string, unknown>) => post<T>(`/api/v5/cases/${encodeURIComponent(caseId)}/analyse/${name}`, body),
  explain: <T,>(caseId: string, view: string, body: Record<string, unknown>, lang: string) => post<T>(`/api/v5/cases/${encodeURIComponent(caseId)}/explain/${view}?lang=${lang}`, body),
  compare: (caseId: string, sides: Record<string, unknown>[]) => post<CompareResult>(`/api/v5/cases/${encodeURIComponent(caseId)}/compare`, { sides }),
  async export(caseId: string, p: Record<string, unknown>, name: string) {
    const r = await fetch(apiBase() + `/api/v5/cases/${encodeURIComponent(caseId)}/export?${qs(p)}`, { credentials: 'same-origin', headers: apiHeaders() });
    if (!r.ok) throw new ApiError(r.status, ((await r.json().catch(() => ({}))) as { detail?: string }).detail || 'The export failed.');
    downloadBlob(name, await r.blob());
  },
};

export interface ContactGroup { subject: string; number: string; calls: number; sms: number; seconds: number; night: number; days: number; first: string | null; last: string | null; file_id: string; file: string; line: number; events: number; shared?: boolean }
export interface TowerGroup { cell: string; area: string; lat: number | null; lon: number | null; subjects: string[]; unique_numbers?: number; first: string | null; last: string | null; events: number; seconds?: number; night?: number }
export interface DayGroup { day: string; events: number; calls: number; sms: number; night: number; subjects: string[]; unique_numbers?: number; seconds?: number }
export interface HandsetGroup { imei: string; tac: string; events: number; calls: number; sms: number; seconds: number; night: number; subjects: string[]; unique_numbers?: number; first: string | null; last: string | null }
export interface RecordsColPref { kind: string; hidden: string[]; widths: Record<string, number>; order?: string[] }
export interface FilterCondNode { kind: 'cond'; field: string; operator: string; value: string; value2?: string }
export interface FilterGroupNode { kind: 'group'; op: 'AND' | 'OR'; children: (FilterCondNode | FilterGroupNode)[] }
export interface SavedFilter {
  id: string; case_id: string; name: string; description: string; visibility: 'private' | 'team';
  params: Record<string, string>; ast: FilterGroupNode; created_by: string; created_by_name: string;
  created_at: number; updated_at: number;
}
export interface FilterPlanResult { ast: FilterGroupNode; summary: string; matched: number }
export interface FilterFacets {
  subjects: { value: string; label: string; kind: string; count: number }[];
  numbers: { value: string; count: number; is_subject: boolean; shared: boolean }[];
  towers: { cell: string; place: string; lat: number | null; lon: number | null; count: number; known: boolean }[];
  imeis: { value: string; imei14: string; count: number; shared: boolean }[];
  imsis: { value: string; count: number }[];
  roaming: { value: string; count: number }[];
  operators: { value: string; count: number }[];
  services: { value: string; count: number }[];
  directions: { value: string; count: number }[];
  public_ips: { value: string; count: number }[];
  dest_ips: { value: string; count: number }[];
  ports: { value: number; count: number }[];
  date_bounds: { first: string | null; last: string | null; today_in_case: string | null; focus_day: string | null };
  files: { id: string; name: string; operator: string | null; kind: string | null; family: string | null; rows: number; damaged: number }[];
}
export interface RecordsSummary { records: number; subjects: number; subject_values: string[]; distinct_others: number; first: string | null; last: string | null; talk_seconds: number; night_count: number; night_share: number }
export interface SingleFileCard { id: string; name: string; operator: string | null; kind: string | null; family: string | null; rows: number; from: string | null; to: string | null; quality: Quality | null; sha256?: string | null }
export interface RecordsRow {
  file_id: string; file: string; line: number;
  values?: Record<string, string | number | null>; cells?: string[]; damaged?: boolean;
  first_tower_name?: string; first_tower_known?: boolean; last_tower_name?: string; last_tower_known?: boolean;
  operator?: string; file_kind?: string; flags?: ('night' | 'burst' | 'new_handset' | 'new_sim' | 'coloc')[];
  other_tag?: 'common' | 'outside' | ''; session_seconds?: number | null;
}

export interface RecordsPage {
  view: 'normalised' | 'original' | 'contacts' | 'towers' | 'days' | 'handsets';
  columns?: string[]; total: number; group_total?: number; max_events?: number; offset: number; ms?: number;
  files_used: FilesUsed[]; layouts?: LayoutInCase[]; layout?: LayoutInCase; needs_layout?: boolean;
  summary?: RecordsSummary; single_file?: SingleFileCard | null; scope_kind?: 'cdr' | 'ipdr' | 'tower' | 'mixed';
  rows?: RecordsRow[];
  groups?: ContactGroup[] | TowerGroup[] | DayGroup[] | HandsetGroup[];
}
export interface RowDetail {
  file: { id: string; name: string; operator: string; layout: string; label: string; kind?: string | null; family?: string | null };
  line: number; original: { column: string; value: string }[]; normalised: Record<string, unknown>; raw: string;
  towers?: { first_name: string; first_known: boolean; last_name: string; last_known: boolean };
}
export interface AnalysisResult { files_used: FilesUsed[]; rows: number; headline: Headline; ms?: number; [k: string]: unknown }
export interface CompareSide { files_used: FilesUsed[]; rows: number; first: string | null; last: string | null; in: number; out: number; night: number; in_out: string; top: { number: string; events: number }[] }
export interface CompareResult { sides: CompareSide[]; differences: { metric: string; values: number[] }[]; only_in: string[][]; common_numbers: string[]; common_towers: string[]; common_imeis: string[]; headline: Headline }

export interface UploadProgress { sent: number; size: number; stage: 'hashing' | 'sending' | 'checking' | 'done'; retries: number }

/** Sends one file in slices with a retry per slice, resuming the parts the unit server already has. */
export interface Provenance { sender: string; nodal_officer?: string; received_on: string; medium: string; reference?: string }
export async function uploadFile(caseId: string, file: File, onProgress: (p: UploadProgress) => void, signal?: AbortSignal, provenance?: Provenance): Promise<V5File> {
  const start = await post<{ id: string; chunk: number; received: number[] }>(`/api/v5/cases/${encodeURIComponent(caseId)}/uploads`, { name: file.name, size: file.size, sha256: 'pending' });
  const have = new Set(start.received);
  const size = start.chunk;
  const n = Math.ceil(file.size / size);
  const hash = new Sha256();
  let sent = have.size * size, retries = 0;
  for (let k = 0; k < n; k++) {
    if (signal?.aborted) throw new ApiError(499, 'Upload stopped. Add the file again to resume where it stopped.');
    const bytes = new Uint8Array(await file.slice(k * size, Math.min(file.size, (k + 1) * size)).arrayBuffer());
    hash.update(bytes);
    if (!have.has(k)) {
      for (let attempt = 0; ; attempt++) {
        try {
          await call(`/api/v5/uploads/${start.id}/chunks/${k}`, { method: 'POST', body: bytes.buffer as ArrayBuffer, headers: { 'content-type': 'application/octet-stream' } });
          break;
        } catch (e) {
          if (attempt >= 5 || (e instanceof ApiError && e.status >= 400 && e.status < 500)) throw e;
          retries++;
          await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
        }
      }
      sent += bytes.length;
    }
    onProgress({ sent: Math.min(sent, file.size), size: file.size, stage: 'sending', retries });
  }
  onProgress({ sent: file.size, size: file.size, stage: 'checking', retries });
  const f = await post<V5File>(`/api/v5/uploads/${start.id}/complete`, { sha256: hash.hex(), provenance });
  onProgress({ sent: file.size, size: file.size, stage: 'done', retries });
  return f;
}

export const citeLabel = (c: Cite | null | undefined, files: Record<string, string>) => (c ? `${files[c.file_id] || c.file_id}, line ${c.line}` : '');

export interface AskFact { text: string; cite: { file_id: string; file: string; line: number | null; number?: string; time?: string } }
export interface AskAnswer {
  lang: 'en' | 'hi'; intent: string | null; answer: string; facts: AskFact[]; files_used: FilesUsed[]; grounded: boolean; routed_by?: { by: string; provider?: string; model_error?: string };
  table?: { cols: { key: string; label: string }[]; rows: (string | number | null)[][] } | null; chart?: { label: string; value: number }[] | null;
  records?: Record<string, string> | null; followups?: string[]; period?: string | null;
}
export interface V5Finding { id: string; case_id: string; text: string; facts: AskFact[]; source: string; status: 'observation' | 'finding' | 'rejected'; created_by: string; created_at: number; verified_by: string | null; verified_at: number | null }

export const v5Outcome = {
  ask: (caseId: string, question: string, scope: Record<string, unknown>) => {
    const body: Record<string, unknown> = { ...scope, question };
    if (typeof scope.files === 'string') body.files = scope.files.split(',').filter(Boolean);
    return post<AskAnswer>(`/api/v5/cases/${encodeURIComponent(caseId)}/ask`, body);
  },
  findings: (caseId: string) => call<V5Finding[]>(`/api/v5/cases/${encodeURIComponent(caseId)}/findings`),
  save: (caseId: string, text: string, facts: AskFact[]) => post<V5Finding>(`/api/v5/cases/${encodeURIComponent(caseId)}/findings`, { text, facts, source: 'assistant' }),
  rows: (caseId: string, fid: string) => post<{ file: string; line: number; header: string; raw: string }[]>(`/api/v5/cases/${encodeURIComponent(caseId)}/findings/${fid}/rows`, {}),
  decide: (caseId: string, fid: string, verify: boolean, checked: number) => post<V5Finding>(`/api/v5/cases/${encodeURIComponent(caseId)}/findings/${fid}/decide`, { verify, checked }),
  async report(caseId: string, fmt: 'pdf' | 'xlsx', lang = 'en') {
    const r = await fetch(apiBase() + `/api/v5/cases/${encodeURIComponent(caseId)}/report.${fmt}?lang=${lang}`, { credentials: 'same-origin', headers: apiHeaders() });
    if (!r.ok) throw new ApiError(r.status, 'The report could not be made.');
    downloadBlob(`${caseId}-draft-report.${fmt}`, await r.blob());
  },
};

export interface V5Home { cases: number; need_action: number; to_verify: number; processing: number; last: { id: string; title: string } | null }
export interface V5Overview { id: string; title: string; body: Record<string, string>; members: [string, string][]; subjects: Subject[]; files: number; imported: number; waiting: number; rows: number; first: string | null; last: string | null; operators: string[]; observations: number; findings: number }
type SumFact = { text: string; cite: { file_id: string; file: string; line: number | null } };
export interface CaseSummary {
  title: string; data: string; subjects: { value: string; label: string }[];
  verified: { heading: string; empty: string; items: { id: string; text: string; facts: SumFact[]; checked?: string }[] };
  unverified: { heading: string; items: { id: string; text: string; facts: SumFact[] }[] };
  leads: { heading: string; items: { analysis: string; answer: string; facts: SumFact[] }[] };
}
export interface UnitStatus { ai: 'model' | 'fallback'; model: { provider?: string; model?: string; external?: boolean } }
export const v5Case = {
  status: () => call<UnitStatus>('/api/status'),
  home: () => call<V5Home>('/api/v5/home'),
  nextId: () => call<{ id: string }>('/api/v5/next-case-number'),
  overview: (caseId: string) => call<V5Overview>(`/api/v5/cases/${encodeURIComponent(caseId)}/overview`),
  summary: (caseId: string, lang: string) => call<CaseSummary>(`/api/v5/cases/${encodeURIComponent(caseId)}/summary?lang=${lang}`),
};

export interface Backup { name: string; at: number; bytes: number; originals: number; restore: { at: number; ok: boolean; integrity: boolean; audit_chain: boolean; audit_events: number; originals_changed: number } | null }
export interface Health {
  uptime_s: number; disk: { free: number; total: number }; imports: { waiting: number; reading: number; failed: number; needs_mapping: number; imported: number };
  model: { mode: string; provider: string; model: string; up: boolean; external: boolean }; audit: { ok: boolean | null; checked_at: number | null }; backup: Backup | null;
  nightly: { at: number } | null;
}
/** Unit administration on the unit server (backend/app/admin_api.py). Times are Unix seconds. */
export const unitAdmin = {
  health: () => call<Health>('/api/admin/health'),
  backups: () => call<{ list: Backup[]; keep_days: number; hour: string }>('/api/admin/backups'),
  backupNow: () => post<Backup>('/api/admin/backups', {}),
  testRestore: (name: string) => post<NonNullable<Backup['restore']>>(`/api/admin/backups/${encodeURIComponent(name)}/test`, {}),
  checkAudit: () => post<{ audit_ok: boolean; audit_at: number }>('/api/admin/audit/check', {}),
};

export interface TowerMeta { towers: number; added: number; read: number; skipped: Record<string, number>; source: string; at: number; by: string }
export interface TowerRow { cell: string; lat: number; lon: number; azimuth: number | null; address: string | null; operator: string | null }
export type TowerUpload = (TowerMeta & { needs_mapping?: undefined }) | { needs_mapping: true; token: string; name: string; header: string[]; proposed: Record<string, string | null>; preview: string[][] };
/** The unit's cell tower list (backend/app/ingest/towers.py). */
export const towerList = {
  search: (q: string) => call<{ meta: Partial<TowerMeta>; total: number; rows: TowerRow[] }>(`/api/v5/towers?${new URLSearchParams({ q, limit: '100' })}`),
  upload: async (file: File) => call<TowerUpload>(`/api/v5/towers/upload?${new URLSearchParams({ name: file.name })}`, { method: 'POST', body: await file.arrayBuffer() }),
  map: (token: string, mapping: Record<string, string | null>) => post<TowerMeta>('/api/v5/towers/map', { token, mapping }),
};

export interface V5BoardCard { id: string; kind: 'subject' | 'shared' | 'number' | 'place' | 'device' | 'pattern' | 'finding' | 'person' | 'linked' | 'note' | 'summary' | 'image'; x: number; y: number; w: number; h: number; title: string; lines: string[]; citations: { fileId: string; row: number; recordId?: string }[]; ref?: string; note?: string; officerNote?: boolean; colour?: string }
export interface V5BoardLine { id: string; from: string; to: string; label?: string; citations: { fileId: string; row: number; recordId?: string }[]; dashed?: boolean; style?: 'call' | 'coloc' | 'device' }
export interface V5BoardState { cards: V5BoardCard[]; lines: V5BoardLine[] }
export interface V5BoardVersion { n: number; at: number; by: string; name?: string; reason: string; state: V5BoardState }
export interface V5Board { id: string; caseId: string; title: string; status: 'Working' | 'Shared for review' | 'Frozen'; frozenBy?: string; createdBy: string; createdAt: number; updatedAt: number; archived?: boolean; drafted: boolean; state: V5BoardState; versions: V5BoardVersion[] }

export const v5Boards = {
  all: () => call<{ b: V5Board; caseTitle: string }[]>('/api/v5/boards'),
  list: (caseId: string) => call<{ boards: V5Board[]; archived: V5Board[]; mode: 'edit' | 'read' }>(`/api/v5/cases/${encodeURIComponent(caseId)}/boards`),
  get: (caseId: string, boardId: string) => call<{ b: V5Board; canEdit: boolean; canComment: boolean; me: { id: string; name: string } }>(`/api/v5/cases/${encodeURIComponent(caseId)}/boards/${encodeURIComponent(boardId)}`),
  create: (caseId: string, fromData: boolean, title?: string) => post<V5Board>(`/api/v5/cases/${encodeURIComponent(caseId)}/boards`, { fromData, title }),
  update: (caseId: string, boardId: string, body: { state: V5BoardState; title?: string; reason?: string; status?: string }) => call<V5Board>(`/api/v5/cases/${encodeURIComponent(caseId)}/boards/${encodeURIComponent(boardId)}`, { method: 'PUT', body: JSON.stringify(body) }),
  redraft: (caseId: string, boardId: string) => post<V5Board>(`/api/v5/cases/${encodeURIComponent(caseId)}/boards/${encodeURIComponent(boardId)}/redraft`, {}),
  duplicate: (caseId: string, boardId: string) => post<V5Board>(`/api/v5/cases/${encodeURIComponent(caseId)}/boards/${encodeURIComponent(boardId)}/duplicate`, {}),
  archive: (caseId: string, boardId: string, archived?: boolean) => post<V5Board>(`/api/v5/cases/${encodeURIComponent(caseId)}/boards/${encodeURIComponent(boardId)}/archive`, archived === undefined ? {} : { archived }),
};
