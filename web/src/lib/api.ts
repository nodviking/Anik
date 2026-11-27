// Client facade over the unit server API (Chapter 41). In deployment these calls go over HTTPS to
// FastAPI services; in this build the unit server module runs in the page and keeps all data in memory.
export * as server from '../server/api';
export { auth, me, home, inbox, tasks, search, cases, legal, members, links, notes, activity, settings, recogniseType, nextStepFor, lead } from '../server/api';
export { evidence, records, subjects, analysis, assistant, boards, findings, reports, TEMPLATES, WORD_WARN } from '../server/api2';
export { recordsCheck, requisitions, lookup, playbooks, reference, supervision, admin, system, devices, PERMISSIONS } from '../server/api3';
export { ApiError } from '../server/session';
export { security } from '../server/securityApi';
export { analyse, severity, ps03, board as analyseBoard } from '../server/api4';
export { outcome } from '../server/api5';
export { unitCheck, type UnitKind, type UnitCheck } from '../server/unitCheck';
export { ready, seeded } from '../server/core';
export { officerName } from '../server/store';
export { citeName } from '../server/ingest';
import { db } from '../server/store';
import { startSeed } from '../server/ps03/seed';
import type { Citation } from '../server/types';
export type * from '../server/types';

// The training data is prepared after the first page has painted, so first load stays under the script budget.
// In deployment this happens once on the unit server, not in the browser.
if (typeof window !== 'undefined') {
  const go = () => setTimeout(startSeed, 0);
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
} else startSeed();

/** Resolves citations to their rows for the evidence panel. */
export function resolveCitations(cites: Citation[]) {
  return cites.map((c) => {
    const r = db.records.find((x) => x.record_id === c.recordId) || db.records.find((x) => x.file_id === c.fileId && x.row_no === c.row);
    const s = r ? undefined : db.sessions.find((x) => x.session_id === c.recordId) || db.sessions.find((x) => x.file_id === c.fileId && x.row_no === c.row);
    const f = db.files.find((x) => x.id === c.fileId);
    return { c, r, s, caseId: f?.caseId, fileName: f?.name, hash: f?.sha256 };
  });
}
export const towerArea = (cell: string) => db.towers.find((t) => t.cell_id === cell)?.area;
export const unitName = (id: string) => db.units.find((u) => u.id === id)?.name || id;
export const caseTitle = (id: string) => db.cases.find((c) => c.id === id)?.title;
export const subjectLetters = (caseId: string) => db.subjects.filter((s) => s.caseId === caseId).map((s) => s.letter).sort();
export const caseBoards = (caseId: string) => db.boards.filter((b) => b.caseId === caseId && !b.archived && b.status !== 'Frozen').map((b) => ({ id: b.id, title: b.title }));
