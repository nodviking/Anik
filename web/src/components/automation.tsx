// Shared pieces for v4 automation: the paused notice, the Automatic tag that opens the job record, and a query hook
// that keeps "the unit server is down" apart from real errors.
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bot } from 'lucide-react';
import { PAUSED, auto, type Outcome } from '../server/automation';
import { Banner } from './ui';

/** Runs an automation call; data is null and down is true when the unit server is not reachable. */
export function useAuto<T>(key: unknown[], fn: () => Promise<Outcome<T>>, opts: { enabled?: boolean; refetchMs?: number } = {}) {
  const q = useQuery({ queryKey: ['auto', ...key], queryFn: fn, enabled: opts.enabled ?? true, refetchInterval: opts.refetchMs, retry: false });
  const r = q.data;
  const down = !!r && !r.ok && /not reachable/.test(r.error);
  return { data: r && r.ok ? r.data : null, error: r && !r.ok && !down ? r.error : null, down, loading: q.isLoading, refetch: q.refetch };
}

export function AutomationPaused({ compact }: { compact?: boolean }) {
  return compact ? <p className="small muted auto-paused" role="status"><Bot size={14} aria-hidden="true" /> {PAUSED}</p> : <Banner>{PAUSED} Everything you start yourself still works.</Banner>;
}

/** The small tag every automatic item carries. It opens the job record. */
export function AutoTag({ job, label = 'Automatic' }: { job?: string | null; label?: string }) {
  const body = <><Bot size={12} aria-hidden="true" />{label}</>;
  return job ? <Link to={`/automation/jobs/${job}`} className="tag auto-tag plain" title={`Job ${job}`}>{body}</Link> : <span className="tag auto-tag">{body}</span>;
}

export const JOB_STATUS: Record<string, string> = { queued: 'Waiting', running: 'Running', done: 'Done', failed: 'Failed', cancelled: 'Cancelled', skipped: 'Skipped' };

/** Automation items for the signed-in officer, refreshed every 15 seconds; null while the unit server is down. */
export function useAutoItems(opts: { caseId?: string; kind?: string } = {}) {
  return useAuto(['items', opts.caseId || '', opts.kind || ''], () => auto.items(opts.caseId, opts.kind), { refetchMs: 15000 });
}
