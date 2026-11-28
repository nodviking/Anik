// v4: applies the result of the unit server's report.recheck job to the page's draft reports and Section 63 draft.
// Called only with a finished job's output, never on its own: when the unit server is down nothing here runs.
import { db } from './store';
import { audit } from './audit';
import { ctx } from './session';
import { now } from './core';

export interface RecheckOut { finding_id: string; reports: string[]; checks: { name: string; ok: boolean | null; note?: string }[]; all_ok: boolean; at: number }
/** Section 63 drafts: the latest automatic hash recheck per case, shown on the pack page. Never signs or fills a person's fields. */
export const s63Auto: Record<string, { at: number; job: string; finding: string; allOk: boolean; files: { name: string; ok: boolean | null }[] }> = {};

const EDITABLE = new Set(['Draft', 'Changes requested']);

export function applyRecheck(caseId: string, jobId: string, out: RecheckOut): string[] {
  const c = ctx();
  const f = db.findings.find((x) => x.id === out.finding_id && x.caseId === caseId);
  const files = out.checks.map((k) => ({ name: k.name, ok: k.ok }));
  const at = Math.round(out.at * 1000) + 19800000;
  const touched: string[] = [];
  for (const r of db.reports.filter((x) => x.caseId === caseId && EDITABLE.has(x.status) && out.reports.includes(x.id))) {
    for (const b of r.blocks) if (b.kind === 'finding' && b.ref === out.finding_id && f) b.snapshot = f.statement;
    r.autoUpdate = { at, job: jobId, finding: out.finding_id, allOk: out.all_ok, files };
    touched.push(r.id);
    audit({ officer: c.officer.id, caseId, route: 'I5', event: 'report.auto.updated', object: r.id, detail: `finding ${out.finding_id} verified; ${files.length} originals rechecked by job ${jobId}; ${out.all_ok ? 'all match' : 'mismatch'}` });
  }
  s63Auto[caseId] = { at, job: jobId, finding: out.finding_id, allOk: out.all_ok, files };
  return touched;
}

export function markReviewed(caseId: string, reportId: string) {
  const c = ctx();
  const r = db.reports.find((x) => x.id === reportId && x.caseId === caseId);
  if (r?.autoUpdate && !r.autoUpdate.reviewedBy) {
    r.autoUpdate.reviewedBy = c.officer.id; r.autoUpdate.reviewedAt = now();
    audit({ officer: c.officer.id, caseId, route: 'I5', event: 'report.auto.reviewed', object: reportId });
  }
}
