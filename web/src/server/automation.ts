// Client for v4 automation on the unit server. Automation runs only there; when the unit server is down the page
// says automation is paused and every manual path keeps working. Nothing here fakes an automatic result.
import { send, type Outcome } from './unit';
import { db } from './store';
import type { Citation } from './types';

export const PAUSED = 'Automation is paused because the unit server is not running.';

export interface Job {
  id: string; type: string; label: string; case_id: string | null; status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled' | 'skipped'; attempts: number; max_attempts: number;
  trigger: string; on_behalf: string; created_at: number; started_at: number | null; finished_at: number | null; duration_ms: number | null; inputs_hash: string; outputs_hash: string | null;
  metadata_only: boolean; inputs?: Record<string, unknown>; output?: Record<string, unknown> | null; error?: string | null;
}
export interface RunnerStatus {
  running: boolean; last_tick: number | null; queued: number; in_progress: number; counts: Record<string, number>;
  failures: { id: string; type: string; label: string; case_id: string | null; finished_at: number; error: string }[];
  last_nightly: { at: number; results: Record<string, unknown> } | null; last_digest: number | null; types: Record<string, string>;
}

const q = (o: Record<string, string | number | undefined>) => { const s = Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&'); return s ? `?${s}` : ''; };

export interface ChangeLine { kind: string; text: string; query: string; dataset_version: number; sources: string[]; data: { number?: string } }
export interface Refresh {
  version: number | null; previous?: number | null; created_at?: number; job_id?: string; not_automated?: string[]; queries?: { name: string; query: string; rows: number; ms: number }[];
  lines?: ChangeLine[] | number; rejected?: number; metadata_only?: boolean; enrichment?: Enrichment | null;
}

/** Unit server citations ("file : row") as page citations. Both parsers number rows the same way (parity test). */
export function pageCites(caseId: string, sources: string[]): Citation[] {
  const out: Citation[] = [];
  for (const s of sources) {
    const m = s.match(/^(.*) : (\d+)$/);
    const f = m && db.files.find((x) => x.caseId === caseId && x.name === m[1]);
    if (f) out.push({ fileId: f.id, row: +m![2] });
  }
  return out;
}

export interface Briefing {
  dataset_version: number | null; title?: string; headings?: Record<'title' | 'key' | 'evidence' | 'why' | 'method' | 'limits', string>; mark?: string; lang?: string;
  key_findings?: { text: string; sources: string[]; query: string }[]; evidence?: { query: string; rows: number; sources: string[] }[]; why_this_data?: string; method?: string;
  limits?: string; chosen_by?: string; created_at?: number; job_id?: string; status?: string;
}
export interface AutoPrefs { language: 'en' | 'hi'; digest: boolean }

export type WatchKind = 'number' | 'imei' | 'imsi' | 'ip';
export interface WatchEntry {
  id: string; case_id: string; kind: WatchKind; value: string; reason: string; owner: string; created_at: number; expires_at: number; status: 'active' | 'expired';
  expired_at: number | null; expired_by: string | null; hits: { case_id: string | null; version: number | null; rows: number | null; at: number; note?: string }[];
}

export interface Enrichment { lists: Record<string, number>; labels: Record<string, string>; imei: Record<string, string>; number: Record<string, string>; ip: Record<string, string>; none?: boolean }
export interface RefList {
  name: string; title: string; version: number; created_at: number; by: string; source_note: string; columns: string[]; rows: Record<string, string>[]; can_edit: boolean;
  history: { version: number; created_at: number; by: string; source_note: string; count: number }[];
}

export interface ReqDraft {
  id: string; case_id: string; kind: string; id_type: 'Number' | 'IMEI' | 'IP'; id_value: string; recipient: string; lead: string; sources: string[]; dataset_version: number;
  job_id: string | null; created_at: number; status: string; note: string; left_for_io: string[];
}

export interface CaseAuto { paused: boolean; paused_by: string | null; automations: { key: string; label: string; enabled: boolean; by: string | null; at: number | null }[]; runs: Job[]; can_change: boolean }
export interface UnitAuto { cases: { case_id: string; counts: Record<string, number>; last_run: number | null; paused: boolean; paused_by: string | null; off: string[] }[]; failures: Job[]; runner: boolean }

export const auto = {
  jobs: (caseId?: string, status?: string, limit = 50) => send<Job[]>(`/api/jobs${q({ case: caseId, status, limit })}`),
  job: (id: string) => send<Job>(`/api/jobs/${encodeURIComponent(id)}`),
  cancel: (id: string) => send<Job>(`/api/jobs/${encodeURIComponent(id)}/cancel`, {}),
  rerun: (id: string) => send<Job>(`/api/jobs/${encodeURIComponent(id)}/rerun`, {}),
  status: () => send<RunnerStatus>('/api/automation/status'),
  nightlyNow: () => send<Job>('/api/automation/nightly/run', {}),
  intake: (caseId: string) => send<Intake>(`/api/cases/${encodeURIComponent(caseId)}/intake`),
  resolve: (caseId: string, f: IntakeFile, action: 'import_day_first' | 'dismiss') => send<{ status: string }>(`/api/cases/${encodeURIComponent(caseId)}/intake/resolve`, { sha256: f.sha256, seen_at: f.seen_at, action }),
  refresh: (caseId: string) => send<Refresh>(`/api/cases/${encodeURIComponent(caseId)}/refresh/latest`),
  briefing: (caseId: string) => send<Briefing>(`/api/cases/${encodeURIComponent(caseId)}/briefing/latest`),
  prefs: () => send<AutoPrefs>('/api/automation/prefs'),
  setPrefs: (p: Partial<AutoPrefs>) => send<AutoPrefs>('/api/automation/prefs', p),
  watchlist: (caseId?: string) => send<WatchEntry[]>(`/api/watchlist${q({ case: caseId })}`),
  watch: (b: { case_id: string; kind: WatchKind; value: string; reason: string; expires_in_days: number }) => send<WatchEntry>('/api/watchlist', b),
  expire: (id: string) => send<WatchEntry>(`/api/watchlist/${encodeURIComponent(id)}/expire`, {}),
  enrichment: (caseId: string) => send<Enrichment>(`/api/cases/${encodeURIComponent(caseId)}/enrichment`),
  refList: (name: string) => send<RefList>(`/api/reference/${name}`),
  saveRefList: (name: string, rows: Record<string, string>[], source_note: string) => send<RefList>(`/api/reference/${name}`, { rows, source_note }),
  drafts: () => send<ReqDraft[]>('/api/requisition-drafts'),
  decideDraft: (d: ReqDraft, what: 'dismiss' | 'used') => send<ReqDraft>(`/api/cases/${encodeURIComponent(d.case_id)}/requisition-drafts/${d.id}/${what}`, {}),
  caseAuto: (caseId: string) => send<CaseAuto>(`/api/cases/${encodeURIComponent(caseId)}/automation`),
  setCaseAuto: (caseId: string, key: string, enabled: boolean) => send<CaseAuto>(`/api/cases/${encodeURIComponent(caseId)}/automation`, { key, enabled }),
  unitAuto: () => send<UnitAuto>('/api/automation/unit'),
  items: (caseId?: string, kind?: string) => send<AutoItem[]>(`/api/automation/items${q({ case: caseId, kind })}`),
  decide: (id: string, what: 'read' | 'accept' | 'dismiss') => send<AutoItem>(`/api/automation/items/${encodeURIComponent(id)}/${what}`, {}),
};

/** Seconds since epoch (unit server) to the page's time values, which hold IST wall clock time (lib/format ist()). */
export const ms = (s: number | null | undefined) => (s ? Math.round(s * 1000) + 19800000 : 0);
export type { Outcome };

export interface IntakeFile {
  sha256: string; name?: string; size: number; status: 'imported' | 'needs_mapping' | 'ambiguous_dates' | 'duplicate'; status_text: string; reason?: string | null;
  duplicate_of?: string | null; operator?: string | null; req?: string | null; rows?: number | null; damaged?: number | null; dataset_version: number | null; job_id: string | null;
  seen_at: number; placed_by?: string; custody?: { at: number; by: string; what: string; hashOk: boolean }[];
}
export interface Intake { folder: string; files: IntakeFile[]; version: number | null; version_files: number; metadata_only: boolean }
export interface AutoItem {
  id: string; to_officer: string; case_id: string | null; kind: string; category: string; title: string; body: Record<string, unknown>; href: string | null; action: string | null;
  job_id: string | null; created_at: number; read: boolean; state: 'open' | 'accepted' | 'dismissed';
}

/** After a person verified a finding: ask the unit server to recheck the originals behind it, wait for the job and
 *  apply its result to the citing draft reports and the Section 63 draft. Returns null when automation is paused. */
export async function afterVerify(caseId: string, findingId: string): Promise<{ job: string; reports: string[]; allOk: boolean } | null> {
  const { applyRecheck } = await import('./autoApply');
  const f = db.findings.find((x) => x.id === findingId && x.caseId === caseId);
  if (!f) return null;
  const fileIds = [...new Set(f.citations.map((c) => c.fileId))];
  const files = fileIds.map((id) => db.files.find((x) => x.id === id)).filter(Boolean).map((x) => ({ name: x!.name, sha256: x!.sha256 }));
  const reports = db.reports.filter((r) => r.caseId === caseId && r.blocks.some((b) => b.kind === 'finding' && b.ref === findingId)).map((r) => r.id);
  const j = await send<Job>(`/api/cases/${encodeURIComponent(caseId)}/automation/finding-verified`, { finding_id: findingId, files, reports });
  if (!j.ok) return null;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 750));
    const r = await auto.job(j.data.id);
    if (!r.ok) return null;
    if (r.data.status === 'done' && r.data.output) {
      const out = r.data.output as unknown as import('./autoApply').RecheckOut;
      return { job: j.data.id, reports: applyRecheck(caseId, j.data.id, out), allOk: out.all_ok };
    }
    if (r.data.status === 'failed' || r.data.status === 'skipped' || r.data.status === 'cancelled') return null;
  }
  return null;
}
