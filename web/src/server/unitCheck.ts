// Case data and analyses from the FastAPI unit server (Polars over the operator files as received), compared with
// the figures this page shows. A difference is reported, never hidden. Returns null when the unit server is not
// reachable or does not hold the case; the page then shows its in-page figures alone.
import { db } from './store';
import { audit } from './audit';
import { caseAccess, ctx } from './session';
import { ready } from './core';
import * as X3 from './analytics3';
import { unitFiles, unitHasCase, unitHealth, unitTool } from './unit';

export type UnitKind = 'quality' | 'sims' | 'dumps';
export interface UnitCheck { kind: UnitKind; ms: number; rows: number; agree: boolean; lines: string[]; diffs: string[]; files?: { n: number; ok: number; rows: number } }

const plain = (n: string) => n.replace(/^\+91/, '');
const fmt = (n: number) => n.toLocaleString('en-IN');

export async function unitCheck(caseId: string, kind: UnitKind): Promise<UnitCheck | null> {
  await ready;
  const c = ctx(); caseAccess(c, caseId);
  const h = await unitHealth();
  if (!unitHasCase(h, caseId)) return null;
  audit({ officer: c.officer.id, caseId, route: 'F1', event: 'analysis.unit.checked', detail: kind });
  if (kind === 'quality') {
    const [res, files] = await Promise.all([unitTool<{ problem: string; rows: number; file: string }>(caseId, 'data_quality'), unitFiles(caseId)]);
    if (!res) return null;
    const mine = X3.qualityList(caseId);
    // Several items can share a title (one per file): pick the one about the same file when there is more than one.
    const sum = (t: string, file: string) => { const same = mine.filter((x) => x.title.toLowerCase() === t); const pick = same.length > 1 ? same.filter((x) => file && x.detail.startsWith(file)) : same; return pick.reduce((a, x) => a + x.count, 0); };
    const lines: string[] = [], diffs: string[] = [];
    for (const r of res.rows.filter((x) => x.rows > 0)) {
      const here = sum(r.problem, r.file);
      lines.push(`${r.problem}: ${fmt(r.rows)} rows`);
      if (here !== r.rows) diffs.push(`${r.problem}: unit server ${fmt(r.rows)}, this page ${fmt(here)}`);
    }
    const ok = files ? files.files.filter((f) => f.rows_match && f.hash_match).length : 0;
    if (files && ok !== files.files.length) diffs.push(`${files.files.length - ok} files differ from MANIFEST.csv`);
    return { kind, ms: res.ms + (files?.ms || 0), rows: res.rows.length, agree: diffs.length === 0, lines, diffs, files: files ? { n: files.files.length, ok, rows: files.rows } : undefined };
  }
  if (kind === 'sims') {
    const res = await unitTool<{ kind: string; from: string; to: string; from_code?: string; subject?: string }>(caseId, 'device_changes');
    if (!res) return null;
    const theirs = res.rows.filter((r) => r.kind === 'new SIM in a subject handset').map((r) => `${r.from}>${r.to}`).sort();
    const mine = X3.simChanges(caseId).map((s) => `${plain(s.from.sim)}>${plain(s.to.sim)}`).sort();
    const code = (n: string) => db.subjects.find((s) => s.caseId === caseId && plain(s.number) === n)?.letter || n;
    const lines = res.rows.map((r) => r.kind === 'handset change' ? `${r.subject}: handset change` : `${code(r.from)} handset carries ${code(r.to)}`);
    const diffs = theirs.join() === mine.join() ? [] : [`New SIM in a known handset: unit server ${theirs.length}, this page ${mine.length}`];
    return { kind, ms: res.ms, rows: res.rows.length, agree: !diffs.length, lines, diffs };
  }
  const res = await unitTool<{ number: string; code: string; site: string }>(caseId, 'dump_presence', {});
  if (!res) return null;
  const per = new Map<string, Set<string>>();
  for (const r of res.rows) { const s = per.get(r.number) || new Set(); s.add(r.site.split(',')[0].toLowerCase()); per.set(r.number, s); }
  const mine = new Map(X3.dumpPresence(caseId).map((p) => [plain(p.number), p.sites.length]));
  const diffs: string[] = [];
  const lines: string[] = [];
  for (const [n, s] of per) {
    const code = res.rows.find((r) => r.number === n)?.code || n;
    lines.push(`${code}: ${s.size} of the dump sites`);
    if ((mine.get(n) || 0) !== s.size) diffs.push(`${code}: unit server ${s.size} sites, this page ${mine.get(n) || 0}`);
  }
  return { kind, ms: res.ms, rows: res.rows.length, agree: !diffs.length, lines, diffs };
}
