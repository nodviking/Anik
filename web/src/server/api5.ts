// Outcome endpoints: courtroom storyboard from verified findings, and the Section 63 BSA certificate pack (drafts only).
import { db } from './store';
import { audit, describe } from './audit';
import { ApiError, caseAccess, ctx, hasRole } from './session';
import { notify, now, rt } from './core';
import { officerName } from './store';
import { sha256Bytes } from '../lib/sha256';
import { BANNED } from './assistant';
import type { Citation } from './types';

const nums = (s: string) => (s.match(/\d[\d,.:]*/g) || []).map((x) => x.replace(/,/g, '')).sort().join('|');
const story: Record<string, Record<string, string>> = {};
const s63: Record<string, Record<string, string>> = {};
export const DRAFT_LINE = 'This prepares a draft. Signing and admissibility are decided outside this system.';

function firstTs(c: Citation[]) {
  let t = Infinity;
  for (const x of c.slice(0, 400)) { const r = db.records.find((y) => y.record_id === x.recordId) || db.sessions.find((y) => y.session_id === x.recordId); if (r && r.start_ts < t) t = r.start_ts; }
  return Number.isFinite(t) ? t : 0;
}

export const outcome = {
  storyboard: (caseId: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    audit({ officer: c.officer.id, caseId, route: 'I8', event: 'storyboard.view' });
    const verified = db.findings.filter((f) => f.caseId === caseId && f.status === 'Verified');
    const edits = story[caseId] || {};
    const sentences = verified.map((f) => ({ id: f.id, original: f.statement, text: edits[f.id] || f.statement, edited: !!edits[f.id], cites: f.citations, at: firstTs(f.citations), verifier: officerName(f.verifier) })).sort((x, y) => x.at - y.at);
    return { ...a, sentences, unverified: db.findings.filter((f) => f.caseId === caseId && f.status === 'Unverified').length };
  }, 40),
  /** Officers edit wording only. Numbers, dates and identifiers stay as verified; banned words are refused. */
  saveSentence: (caseId: string, findingId: string, text: string) => rt(() => {
    const c = ctx(); caseAccess(c, caseId);
    if (!hasRole(c, 'IO', 'AN', 'SV')) throw new ApiError(403, 'Only IO, AN and SV edit the storyboard.');
    const f = db.findings.find((x) => x.id === findingId && x.caseId === caseId && x.status === 'Verified');
    if (!f) throw new ApiError(404, 'Only verified findings enter the storyboard.');
    if (nums(text) !== nums(f.statement)) throw new ApiError(400, 'The figures, dates and numbers must stay exactly as verified. Change the wording only.');
    if (BANNED.some((w) => text.toLowerCase().includes(w))) throw new ApiError(400, 'The storyboard states facts. Words that decide guilt are not allowed.');
    (story[caseId] ||= {})[findingId] = text;
    audit({ officer: c.officer.id, caseId, route: 'I8', event: 'storyboard.edited', object: findingId });
  }),
  s63: (caseId: string) => rt(() => {
    const c = ctx(); const a = caseAccess(c, caseId);
    if (!hasRole(c, 'IO', 'SV')) throw new ApiError(403, 'The Court certificate (Sec. 63 BSA) is prepared by the IO or a supervisor.');
    audit({ officer: c.officer.id, caseId, route: 'I9', event: 'section63.view' });
    const files = db.files.filter((f) => f.caseId === caseId && f.status !== 'Superseded').map((f) => {
      const auth = db.authorities.find((x) => x.id === f.provenance.authorityId);
      const custody = db.audit.filter((e) => e.object === f.id && e.caseId === caseId).map((e) => ({ at: e.at, by: officerName(e.officer), what: describe(e), hash: e.hash }));
      return { id: f.id, name: f.name, size: f.size, sha256: f.sha256, type: f.type, operator: f.operator, receivedOn: f.provenance.receivedOn, sender: f.provenance.sender, medium: f.provenance.medium, authority: auth?.ref || '', uploadedBy: officerName(f.uploadedBy), uploadedAt: f.uploadedAt, rowsTotal: f.rowsTotal, custody };
    });
    const reports = db.reports.filter((r) => r.caseId === caseId).map((r) => ({ id: r.id, title: r.title, status: r.status }));
    const versions = db.versions.filter((v) => v.caseId === caseId).map((v) => ({ n: v.n, at: v.at, reason: v.reason }));
    return { ...a, files, reports, versions, fields: s63[caseId] || {}, system: { server: 'TRN-JPR-01, unit server', software: 'ANIK 1.0.0', device: 'STN-JPR-DESK-04 (registered station computer)', algorithm: 'SHA-256' }, officer: `${c.officer.name}, ${c.officer.designation}`, draftLine: DRAFT_LINE };
  }, 60),
  s63Save: (caseId: string, fields: Record<string, string>) => rt(() => { const c = ctx(); caseAccess(c, caseId); s63[caseId] = { ...fields }; audit({ officer: c.officer.id, caseId, route: 'I9', event: 'section63.saved', detail: `${Object.keys(fields).length} fields` }); }),
  /** Pack status shown on the page: every chosen original rehashed now. */
  s63Check: (caseId: string, fileIds: string[]) => rt(() => {
    const c = ctx(); caseAccess(c, caseId);
    const changed = fileIds.map((id) => db.files.find((x) => x.id === id && x.caseId === caseId)).filter((f) => f && sha256Bytes(f.bytes) !== f.sha256).map((f) => f!.id);
    return { ok: changed.length === 0, changed };
  }, 60),
  /** Rehashes every chosen original at download time. A mismatch blocks the pack and alerts the supervisor. */
  s63Build: (caseId: string, fileIds: string[], reportId?: string) => rt(() => {
    const c = ctx(); caseAccess(c, caseId);
    if (!hasRole(c, 'IO', 'SV')) throw new ApiError(403, 'The Court certificate (Sec. 63 BSA) is prepared by the IO or a supervisor.');
    const checks = fileIds.map((id) => { const f = db.files.find((x) => x.id === id && x.caseId === caseId)!; const now2 = sha256Bytes(f.bytes); return { id, name: f.name, stored: f.sha256, now: now2, ok: now2 === f.sha256 }; });
    const bad = checks.filter((x) => !x.ok);
    if (bad.length) {
      audit({ officer: c.officer.id, caseId, route: 'I9', event: 'section63.blocked', detail: `hash mismatch: ${bad.map((b) => b.id).join(', ')}` });
      for (const sv of db.officers.filter((o) => o.postings.some((p) => p.unitId === c.unitId && p.roles.includes('SV')))) notify({ to: sv.id, category: 'Case', caseId, text: `Hash mismatch on ${bad.map((b) => b.id).join(', ')} in ${caseId}. The Court certificate (Sec. 63 BSA) was blocked.`, href: `/cases/${caseId}/evidence`, action: 'Open evidence', detail: 'An original no longer matches the hash recorded at receipt.', pinnedUntilResolved: true });
      throw new ApiError(409, `The pack is blocked: ${bad.map((b) => `${b.id} ${b.name}`).join(', ')} no longer matches the SHA-256 recorded at receipt. The supervisor has been alerted.`);
    }
    const cited = db.findings.filter((f) => f.caseId === caseId && f.status === 'Verified').flatMap((f) => f.citations.map((x) => ({ ...x, finding: f.id })));
    const rows = cited.slice(0, 2000).map((x) => { const f = db.files.find((y) => y.id === x.fileId); return { file: x.fileId, row: x.row, finding: x.finding, text: f?.rawLines[x.row - 1] || '' }; });
    audit({ officer: c.officer.id, caseId, route: 'I9', event: 'section63.generated', detail: `${fileIds.length} files rehashed and matched; report ${reportId || 'none'}` });
    return { checks, rows, at: now() };
  }, 120),
};
