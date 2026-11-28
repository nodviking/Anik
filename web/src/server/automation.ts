// Client for v4 automation on the unit server. Automation runs only there; when the unit server is down the page
// says automation is paused and every manual path keeps working. Nothing here fakes an automatic result.
import { send, type Outcome } from './unit';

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

export const auto = {
  jobs: (caseId?: string, status?: string, limit = 50) => send<Job[]>(`/api/jobs${q({ case: caseId, status, limit })}`),
  job: (id: string) => send<Job>(`/api/jobs/${encodeURIComponent(id)}`),
  cancel: (id: string) => send<Job>(`/api/jobs/${encodeURIComponent(id)}/cancel`, {}),
  rerun: (id: string) => send<Job>(`/api/jobs/${encodeURIComponent(id)}/rerun`, {}),
  status: () => send<RunnerStatus>('/api/automation/status'),
};

/** Seconds since epoch (unit server) to milliseconds (page). */
export const ms = (s: number | null | undefined) => (s ? Math.round(s * 1000) : 0);
export type { Outcome };
