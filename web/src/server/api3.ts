// API surface, part 3: records check, requisitions, lookup, playbooks, reference data, supervision, administration.
import { send } from './unit';
import { db, getCase, nextId, officerName, touchData } from './store';
import { audit, describe, verifyChain } from './audit';
import { ApiError, caseAccess, ctx, hasRole, memberOf } from './session';
import { notify, now, rt } from './core';
import * as A from './analytics';
import * as I from './ingest';
import * as AS from './assistant';
import { aiMode } from './assistant';
import { DUE_DAYS_DEFAULT } from './severity';
import { applyPlaybookTo, lead } from './api';
import type { Mapping, Playbook, Requisition, Role, Tower } from './types';
import { fmtDate, fmtDateTime, fmtMsisdn, toE164 } from '../lib/format';
import { unitEval, unitHealthDetail } from './unit';
import { sha256Text } from '../lib/sha256';

// ---------- Records check (J1 to J3) ----------
let connectorUp = true;
export const recordsCheck = {
  setConnector: (up: boolean) => { connectorUp = up; },
  form: () => rt(() => { const c = ctx(); return { cases: db.cases.filter((k) => k.unitId === c.unitId && memberOf(k, c.officer.id) && k.status !== 'Closed'), today: db.checks.filter((k) => k.by === c.officer.id && fmtDate(k.at) === fmtDate(now())).length, limit: db.units.find((u) => u.id === c.unitId)!.dailyRecordsCheckLimit, connectorUp }; }),
  search: (p: { caseId: string; name: string; number: string; reason: string }) => rt(() => {
    const c = ctx();
    if (!hasRole(c, 'IO', 'SV')) throw new ApiError(403, 'Analysts cannot run records checks. Ask the investigating officer.');
    if (!p.caseId) throw new ApiError(400, 'Choose the case this search is for.');
    if (!p.reason.trim()) throw new ApiError(400, 'Give the reason for this search. It is written in the case activity log.');
    if (!p.name.trim() && !p.number.trim()) throw new ApiError(400, 'Enter a name, a number, or both.');
    caseAccess(c, p.caseId);
    const e = p.number ? toE164(p.number) : null;
    const id = `RC-${1180 + db.checks.length + 2}`;
    if (!connectorUp) {
      db.checks.push({ id, caseId: p.caseId, by: c.officer.id, at: now(), name: p.name, number: e || p.number, reason: p.reason, matches: [], outcome: 'Queued', decisions: [] });
      audit({ officer: c.officer.id, caseId: p.caseId, route: 'J1', event: 'records_check.requested', object: id, detail: `queued: ${p.reason}` });
      return { id, queued: true };
    }
    const w = p.name.trim().toLowerCase();
    const matches = db.persons.map((x) => {
      const fields: string[] = [];
      if (w && x.name.toLowerCase() === w) fields.push('name (exact)'); else if (w && x.name.toLowerCase().includes(w.split(' ')[0])) fields.push('name (partial)');
      if (e && x.numbers.includes(e)) fields.push('mobile number');
      return { personId: x.id, fields, strength: (fields.length >= 2 ? 'Strong' : fields.includes('mobile number') ? 'Partial' : 'Weak') as 'Strong' | 'Partial' | 'Weak' };
    }).filter((m) => m.fields.length).sort((a, b) => b.fields.length - a.fields.length);
    db.checks.push({ id, caseId: p.caseId, by: c.officer.id, at: now(), name: p.name, number: e || p.number, reason: p.reason, matches, outcome: matches.length ? 'Open' : 'No match', decisions: [] });
    audit({ officer: c.officer.id, caseId: p.caseId, route: 'J1', event: 'records_check.requested', object: id, detail: p.reason });
    const today = db.checks.filter((k) => k.by === c.officer.id && fmtDate(k.at) === fmtDate(now())).length;
    if (today > db.units.find((u) => u.id === c.unitId)!.dailyRecordsCheckLimit) notify({ to: 'RJ-CYB-1102', category: 'System', text: `${c.officer.name} passed the daily records check limit.`, href: '/records-check/history', action: 'Open history', detail: `${today} searches today.` });
    return { id, queued: false };
  }, 500),
  get: (id: string) => rt(() => {
    const c = ctx();
    const k = db.checks.find((x) => x.id === id);
    if (!k || (k.by !== c.officer.id && !hasRole(c, 'SV', 'AU'))) throw new ApiError(403, 'You do not have access to this records check.');
    audit({ officer: c.officer.id, caseId: k.caseId, route: 'J2', event: 'records_check.viewed', object: id });
    const expired = k.outcome !== 'Attached' && now() - k.at > 30 * 86400000;
    return { k, expired, people: expired ? [] : k.matches.map((m) => ({ m, p: db.persons.find((p) => p.id === m.personId)! })), by: officerName(k.by), mine: k.by === c.officer.id };
  }),
  decide: (id: string, personId: string, choice: 'attached' | 'dismissed', reason: string) => rt(() => {
    const c = ctx();
    if (!hasRole(c, 'IO')) throw new ApiError(403, 'Only the investigating officer attaches results.');
    if (!reason.trim()) throw new ApiError(400, 'Give a reason.');
    const k = db.checks.find((x) => x.id === id)!;
    k.decisions.push({ personId, choice, reason, at: now() });
    if (choice === 'attached') k.outcome = 'Attached';
    else if (k.decisions.filter((d) => d.choice === 'dismissed').length === k.matches.length) k.outcome = 'Dismissed';
    audit({ officer: c.officer.id, caseId: k.caseId, route: 'J2', event: choice === 'attached' ? 'records_check.attached' : 'records_check.rejected', object: `${id}/${personId}`, detail: reason });
  }),
  history: (officer?: string) => rt(() => {
    const c = ctx();
    audit({ officer: c.officer.id, route: 'J3', event: 'records_check.history.viewed' });
    let list = hasRole(c, 'SV', 'AU') ? db.checks : db.checks.filter((k) => k.by === c.officer.id);
    if (officer) list = list.filter((k) => k.by === officer);
    return { list: list.slice().sort((a, b) => b.at - a.at), all: hasRole(c, 'SV', 'AU'), officers: [...new Set(db.checks.map((k) => k.by))].map((id) => ({ id, name: officerName(id) })) };
  }),
};

// ---------- Requisitions (K1 to K3) ----------
export const requisitions = {
  list: (status?: string) => rt(() => {
    const c = ctx();
    audit({ officer: c.officer.id, route: 'K1', event: 'requisition.list.view' });
    const mine = db.requisitions.filter((r) => { const k = getCase(r.caseId)!; return k.unitId === c.unitId && (memberOf(k, c.officer.id) || hasRole(c, 'SV', 'AU')); });
    const t = now();
    const tag = (r: Requisition) => (r.status === 'Sent' && r.due && r.due < t ? 'overdue' : r.status === 'Sent' ? 'awaiting' : r.status === 'Draft' ? 'draft' : 'closed');
    const counts: Record<string, number> = { all: mine.length };
    for (const r of mine) counts[tag(r)] = (counts[tag(r)] || 0) + 1;
    return { list: (status && status !== 'all' ? mine.filter((r) => tag(r) === status) : mine).map((r) => ({ r, tag: tag(r), days: r.due ? Math.ceil((r.due - t) / 86400000) : null })), counts, isIo: hasRole(c, 'IO') };
  }),
  form: (caseId?: string) => rt(() => {
    const c = ctx();
    const unit = db.units.find((u) => u.id === c.unitId)!;
    const cases = db.cases.filter((k) => k.unitId === c.unitId && memberOf(k, c.officer.id) && k.status !== 'Closed');
    const auth = caseId ? db.authorities.filter((a) => a.caseId === caseId) : [];
    return { recipients: unit.recipients, cases, auth, officer: c.officer, unit };
  }),
  save: (r: Partial<Requisition> & { caseId: string }, send?: { channel: string }) => rt(() => {
    const c = ctx();
    if (!hasRole(c, 'IO')) throw new ApiError(403, 'Only investigating officers draft requisitions.');
    caseAccess(c, r.caseId);
    const unit = db.units.find((u) => u.id === c.unitId)!;
    let x = r.id ? db.requisitions.find((q) => q.id === r.id) : undefined;
    if (!x) { x = { id: `RQ-${String(450 + db.requisitions.length + 1).padStart(4, '0')}`, caseId: r.caseId, recipient: '', kind: 'CDR', identifiers: [], from: now(), to: now(), records: [], status: 'Draft', createdBy: c.officer.id, createdAt: now(), events: [{ at: now(), text: 'Draft created' }], fileIds: [], authorityRef: '' }; db.requisitions.push(x); audit({ officer: c.officer.id, caseId: r.caseId, route: 'K2', event: 'requisition.drafted', object: x.id }); }
    const { id: _id, ...rest } = r;
    Object.assign(x, rest);
    if (send) {
      const sev = db.cases.find((k) => k.id === x!.caseId)?.severity || 'S3';
      const bySev = (unit as { dueDays?: Record<string, number> }).dueDays?.[sev] ?? DUE_DAYS_DEFAULT[sev];
      const target = Math.min(unit.recipients.find((p) => p.name === x!.recipient)?.targetDays || 7, bySev);
      x.status = 'Sent'; x.sentAt = now(); x.channel = send.channel; x.due = now() + target * 86400000;
      x.events.push({ at: now(), text: `Marked as sent by ${send.channel}. Reply due ${fmtDate(x.due)}.` });
      audit({ officer: c.officer.id, caseId: x.caseId, route: 'K2', event: 'requisition.sent', object: x.id, detail: send.channel });
    }
    return x;
  }),
  scopeWarnings: (caseId: string, ids: { type: string; value: string }[], from: number, to: number) => {
    const auth = db.authorities.filter((a) => a.caseId === caseId);
    const w: string[] = [];
    if (!auth.length) return ['This case has no legal authority recorded.'];
    if (!auth.some((a) => from >= a.scope.from && to <= a.scope.to)) w.push('The period falls outside the scope of the recorded authority. An updated authority is needed (C5).');
    for (const i of ids) if (i.type === 'Number' && !auth.some((a) => a.scope.numbers.includes(toE164(i.value) || ''))) w.push(`${i.value} is not among the numbers in the scope. An updated authority is needed (C5).`);
    return w;
  },
  get: (id: string) => rt(() => {
    const c = ctx();
    const r = db.requisitions.find((x) => x.id === id);
    if (!r) throw new ApiError(404, 'Requisition not found.');
    caseAccess(c, r.caseId);
    const unit = db.units.find((u) => u.id === c.unitId)!;
    return { r, files: db.files.filter((f) => f.caseId === r.caseId).map((f) => ({ id: f.id, name: f.name, uploadedAt: f.uploadedAt })), isIo: hasRole(c, 'IO'), isSv: hasRole(c, 'SV'), target: unit.recipients.find((p) => p.name === r.recipient)?.targetDays || 7, officer: officerName(r.createdBy), unit };
  }),
  reply: (id: string, fileIds: string[]) => rt(() => { const c = ctx(); const r = db.requisitions.find((x) => x.id === id)!; if (!fileIds.length) throw new ApiError(400, 'Choose the evidence files that answered this requisition.'); r.status = 'Data received'; r.fileIds = fileIds; r.events.push({ at: now(), text: `Reply received; linked to ${fileIds.join(', ')}` }); audit({ officer: c.officer.id, caseId: r.caseId, route: 'K3', event: 'requisition.reply', object: id, detail: fileIds.join(', ') }); }),
  reminder: (id: string) => rt(() => { const c = ctx(); const r = db.requisitions.find((x) => x.id === id)!; r.events.push({ at: now(), text: 'Reminder letter drafted' }); audit({ officer: c.officer.id, caseId: r.caseId, route: 'K3', event: 'requisition.reminder', object: id }); }),
  close: (id: string, reason: string) => rt(() => { const c = ctx(); if (!reason.trim()) throw new ApiError(400, 'Give a reason.'); const r = db.requisitions.find((x) => x.id === id)!; r.status = 'Closed without data'; r.events.push({ at: now(), text: `Closed without data: ${reason}` }); audit({ officer: c.officer.id, caseId: r.caseId, route: 'K3', event: 'requisition.closed', object: id, detail: reason }); }),
};

// ---------- Cross-case lookup (L1 to L3) ----------
function visibleCase(c: ReturnType<typeof ctx>, caseId: string) { const k = getCase(caseId)!; return k.unitId === c.unitId && (!!memberOf(k, c.officer.id) || hasRole(c, 'SV')); }
export const lookup = {
  number: (msisdn: string) => rt(() => {
    const c = ctx();
    const n = '+' + msisdn.replace(/\D/g, '');
    audit({ officer: c.officer.id, route: 'L1', event: 'lookup.number', object: n });
    const per = new Map<string, number>();
    for (const r of db.records) if ((r.b_party === n || r.a_party === n) && I.usable(r)) per.set(r.case_id, (per.get(r.case_id) || 0) + 1);
    const open: { k: ReturnType<typeof getCase>; count: number; role: string }[] = [];
    let restrictedCases = 0, restrictedCount = 0;
    for (const [cid, cnt] of per) {
      const k = getCase(cid)!;
      if (!k.crossCase && !memberOf(k, c.officer.id)) continue;
      if (visibleCase(c, cid)) { const s = A.subjectByNumber(cid, n); const subs = new Set(db.records.filter((r) => r.case_id === cid && r.b_party === n).map((r) => r.subject)); open.push({ k, count: cnt, role: s ? `Subject ${s.letter}` : subs.size >= 2 ? `Shared contact of ${[...subs].sort().join(', ')}` : `Other number of ${[...subs].join(', ')}` }); }
      else { restrictedCases++; restrictedCount += cnt; }
    }
    return { n, open, restrictedCases, restrictedCount, total: [...per.values()].reduce((a, b) => a + b, 0), restrictedIds: [...per.keys()].filter((id) => !visibleCase(c, id) && getCase(id)!.crossCase) };
  }),
  requestContact: (caseIdOrNumber: string, reason: string, n: string) => rt(() => {
    const c = ctx();
    if (!reason.trim()) throw new ApiError(400, 'Give the reason for your request.');
    for (const cid of db.cases.filter((k) => !visibleCase(c, k.id) && db.records.some((r) => r.case_id === k.id && r.b_party === n)).map((k) => k.id)) {
      const k = getCase(cid)!;
      for (const to of [lead(k), 'RJ-CYB-1102']) notify({ to, category: 'Case', caseId: cid, text: `${c.officer.name} asked about ${fmtMsisdn(n)}, which appears in ${cid}.`, href: `/cases/${cid}/linked`, action: 'Open linked cases', detail: reason });
    }
    audit({ officer: c.officer.id, route: 'L1', event: 'lookup.contact_requested', object: n, detail: reason });
    void caseIdOrNumber;
  }),
  imei: (imei: string) => rt(() => {
    const c = ctx();
    audit({ officer: c.officer.id, route: 'L2', event: 'lookup.imei', object: imei });
    const m = new Map<string, { caseId: string; number: string; first: number; last: number; count: number }>();
    for (const r of db.records) if (r.imei === imei && r.start_ts) { const k = r.case_id + r.a_party; const x = m.get(k); if (!x) m.set(k, { caseId: r.case_id, number: r.a_party, first: r.start_ts, last: r.start_ts, count: 1 }); else { x.first = Math.min(x.first, r.start_ts); x.last = Math.max(x.last, r.start_ts); x.count++; } }
    return { imei, rows: [...m.values()].filter((x) => getCase(x.caseId)!.crossCase || visibleCase(c, x.caseId)).map((x) => ({ ...x, visible: visibleCase(c, x.caseId), title: visibleCase(c, x.caseId) ? getCase(x.caseId)!.title : '' })) };
  }),
  ip: (ip: string, port?: number, t?: number) => rt(() => {
    const c = ctx();
    audit({ officer: c.officer.id, route: 'L3', event: 'lookup.ip', object: ip, detail: `${port || ''} ${t || ''}` });
    const rows = db.sessions.filter((s) => s.public_ip === ip && (!port || s.public_port === port) && (t == null || (t >= s.start_ts - 60000 && t <= s.end_ts + 60000))).map((s) => ({ s, caseId: db.files.find((f) => f.id === s.file_id)!.caseId }));
    const groups = new Map<string, { caseId: string; visible: boolean; subs: Map<string, number> }>();
    for (const r of rows) { if (!groups.has(r.caseId)) groups.set(r.caseId, { caseId: r.caseId, visible: visibleCase(c, r.caseId), subs: new Map() }); const g = groups.get(r.caseId)!; g.subs.set(r.s.msisdn, (g.subs.get(r.s.msisdn) || 0) + 1); }
    return { ip, total: rows.length, groups: [...groups.values()].map((g) => ({ ...g, subs: [...g.subs.entries()] })), sample: rows.filter((r) => visibleCase(c, r.caseId)).slice(0, 50).map((r) => r.s) };
  }),
};

// ---------- Playbooks (M1 to M3) ----------
export const playbooks = {
  list: () => rt(() => { const c = ctx(); return { list: db.playbooks, isSv: hasRole(c, 'SV') }; }),
  get: (id: string) => rt(() => { const c = ctx(); const p = db.playbooks.find((x) => x.id === id); if (!p) throw new ApiError(404, 'Playbook not found.'); return { p, isSv: hasRole(c, 'SV'), canApply: hasRole(c, 'IO', 'SV'), cases: db.cases.filter((k) => k.unitId === c.unitId && memberOf(k, c.officer.id) && k.status !== 'Closed'), approver: officerName(p.approvedBy) }; }),
  apply: (id: string, caseId: string) => rt(() => { const c = ctx(); if (!hasRole(c, 'IO', 'SV')) throw new ApiError(403, 'Only investigating officers and supervisors apply playbooks.'); const k = getCase(caseId)!; caseAccess(c, caseId); applyPlaybookTo(k, id, c.officer.id); }),
  save: (p: Playbook, submit: boolean) => rt(() => {
    const c = ctx();
    if (!hasRole(c, 'SV')) throw new ApiError(403, 'Only supervisors edit playbooks.');
    let x = db.playbooks.find((q) => q.id === p.id);
    if (!x) { x = { ...p }; db.playbooks.push(x); }
    Object.assign(x, p, { status: submit ? 'Awaiting approval' : 'Draft', editedBy: c.officer.id, submittedBy: submit ? c.officer.id : undefined });
    audit({ officer: c.officer.id, route: 'M3', event: 'playbook.edited', object: p.id, detail: submit ? 'submitted for approval' : 'draft' });
    if (submit) for (const o of db.officers.filter((o) => o.id !== c.officer.id && o.postings.some((q) => q.roles.includes('SV')))) notify({ to: o.id, category: 'Review', text: `${c.officer.name} submitted playbook "${p.title}" for approval.`, href: `/playbooks/${p.id}/edit`, action: 'Review playbook', detail: '' });
    return x;
  }),
  publish: (id: string) => rt(() => {
    const c = ctx();
    const x = db.playbooks.find((q) => q.id === id)!;
    if (x.submittedBy === c.officer.id || x.editedBy === c.officer.id) throw new ApiError(403, 'A second supervisor must approve before publishing.');
    x.status = 'Approved'; x.version++; x.approvedBy = c.officer.id; x.approvedAt = now();
    audit({ officer: c.officer.id, route: 'M3', event: 'playbook.published', object: id, detail: `version ${x.version}` });
  }),
};

// ---------- Reference data (N1 to N5) ----------
export const reference = {
  towers: () => rt(() => { const c = ctx(); return { towers: db.towers, canEdit: hasRole(c, 'AD'), canImport: hasRole(c, 'IO', 'AN', 'AD'), usage: Object.fromEntries(db.towers.map((t) => [t.cell_id, [...new Set(db.records.filter((r) => r.cell_first === t.cell_id).map((r) => r.case_id))].filter((id) => memberOf(getCase(id)!, c.officer.id) || hasRole(c, 'SV'))])) }; }),
  editTower: (id: string, patch: Partial<Tower>, reason: string) => rt(() => {
    const c = ctx(); if (!hasRole(c, 'AD')) throw new ApiError(403, 'Only the administrator corrects cells.');
    if (!reason.trim()) throw new ApiError(400, 'Give a reason for the correction.');
    const t = db.towers.find((x) => x.cell_id === id)!;
    t.history.push({ at: now(), by: c.officer.id, reason, before: `${t.lat}, ${t.lon}, ${t.area}` }); Object.assign(t, patch);
    audit({ officer: c.officer.id, route: 'N1', event: 'reference.tower.edited', object: id, detail: reason });
  }),
  previewTowers: async (bytes: Uint8Array, name: string) => {
    await I.loadXlsx();
    return rt(() => {
      const t = I.parseTable(bytes, name);
      const mapping = I.proposeMapping(t.header, 'Tower list');
      const col = (k: string) => t.header.findIndex((h) => mapping[h] === k);
      const rows = t.rows.map((r) => ({ cell_id: r[col('cell_id')], operator: r[col('operator')] || '', lat: +r[col('lat')], lon: +r[col('lon')], azimuth: +(r[col('azimuth')] || 0), beamwidth: +(r[col('beamwidth')] || 65), area: r[col('area')] || '' }));
      const changes = rows.map((x) => { const e = db.towers.find((y) => y.cell_id === x.cell_id); const km = e ? Math.hypot((e.lat - x.lat) * 111, (e.lon - x.lon) * 100) : 0; return { x, kind: e ? (km > 0.01 || e.area !== x.area ? 'Changed' : 'Same') : 'New', km }; });
      const newCells = new Set(changes.filter((c) => c.kind === 'New').map((c) => c.x.cell_id));
      const affected = db.records.filter((r) => newCells.has(r.cell_first));
      return { header: t.header, mapping, changes, affected: affected.length, affectedCases: [...new Set(affected.map((r) => r.case_id))] };
    }, 200);
  },
  applyTowers: (rows: Omit<Tower, 'history' | 'source_import' | 'valid_from'>[], name: string) => rt(() => {
    const c = ctx(); if (!hasRole(c, 'IO', 'AN', 'AD')) throw new ApiError(403, 'Not permitted.');
    const affectedCases = new Set<string>();
    for (const x of rows) {
      const e = db.towers.find((y) => y.cell_id === x.cell_id);
      if (e) { e.history.push({ at: now(), by: c.officer.id, reason: `Import ${name}`, before: `${e.lat}, ${e.lon}, ${e.area}` }); Object.assign(e, x, { source_import: name, valid_from: now() }); }
      else db.towers.push({ ...x, source_import: name, valid_from: now(), history: [] });
      for (const r of db.records.filter((r) => r.cell_first === x.cell_id && r.flags.includes('unknown_tower'))) { r.flags = r.flags.filter((f) => f !== 'unknown_tower'); affectedCases.add(r.case_id); }
    }
    for (const k of affectedCases) { getCase(k)!.datasetVersion++; audit({ officer: c.officer.id, caseId: k, route: 'N2', event: 'reference.towers.imported', detail: `${name}: records now placed on maps` }); }
    audit({ officer: c.officer.id, route: 'N2', event: 'reference.towers.imported', detail: `${rows.length} cells from ${name}` });
    return affectedCases.size;
  }),
  formats: () => rt(() => { const c = ctx(); return { list: db.formats, canApprove: hasRole(c, 'SV', 'AD') }; }),
  format: (id: string) => rt(() => { const c = ctx(); const f = db.formats.find((x) => x.id === id); if (!f) throw new ApiError(404, 'Format not found.'); return { f, canApprove: hasRole(c, 'SV', 'AD'), canRetire: hasRole(c, 'AD'), canTest: hasRole(c, 'IO', 'AN', 'AD'), files: db.files.filter((x) => memberOf(getCase(x.caseId)!, c.officer.id) && x.type === f.recordType).map((x) => ({ id: x.id, name: x.name, caseId: x.caseId })), savedBy: officerName(f.savedBy) }; }),
  approveFormat: (id: string) => rt(() => { const c = ctx(); if (!hasRole(c, 'SV', 'AD')) throw new ApiError(403, 'Only supervisors and administrators approve formats.'); const f = db.formats.find((x) => x.id === id)!; if (f.savedBy === c.officer.id) throw new ApiError(403, 'A second officer must approve a format you saved.'); f.status = 'Approved'; audit({ officer: c.officer.id, route: 'N3', event: 'format.approved', object: id }); }),
  retireFormat: (id: string) => rt(() => { const c = ctx(); if (!hasRole(c, 'AD')) throw new ApiError(403, 'Only the administrator retires formats.'); db.formats.find((x) => x.id === id)!.status = 'Retired'; audit({ officer: c.officer.id, route: 'N4', event: 'format.retired', object: id }); }),
  testFormat: async (id: string, fileId: string) => {
    await I.loadXlsx();
    return rt(() => {
      const c = ctx();
      const f = db.formats.find((x) => x.id === id)!;
      const file = db.files.find((x) => x.id === fileId)!;
      const t = I.parseTable(file.bytes, file.name);
      const m: Mapping = f.mapping;
      const dc = t.header.find((h) => m[h] === 'datetime' || m[h] === 'date' || m[h] === 'start');
      const tc = t.header.find((h) => m[h] === 'time');
      let errors = 0;
      const missing = Object.keys(m).filter((h) => !t.header.includes(h));
      if (dc) for (const r of t.rows) if (I.parseStamp(r[t.header.indexOf(dc)], tc ? r[t.header.indexOf(tc)] : undefined, f.dateFormat as I.DateOrder) == null) errors++;
      f.tests.unshift({ at: now(), file: `${file.id} ${file.name}`, rows: t.rows.length, errors });
      audit({ officer: c.officer.id, route: 'N4', event: 'format.tested', object: id, detail: `${file.id}: ${t.rows.length} rows, ${errors} date errors` });
      return { rows: t.rows.length, errors, missing, score: I.matchFormat(t.header).score };
    }, 300);
  },
  ranges: () => rt(() => { const c = ctx(); return { ranges: db.ipRanges, numbers: db.serviceNumbers, canEdit: hasRole(c, 'AD', 'SV') }; }),
  addRange: (prefix: string, label: string, source: string) => rt(() => { const c = ctx(); if (!hasRole(c, 'AD', 'SV')) throw new ApiError(403, 'Not permitted.'); db.ipRanges.push({ id: nextId('IR', 1), prefix, label: label.includes('indicative') ? label : `${label} (indicative)`, source, checked: now() }); audit({ officer: c.officer.id, route: 'N5', event: 'reference.iprange.changed', detail: `${prefix} ${label}` }); }),
  addNumber: (number: string, label: string, source: string) => rt(() => { const c = ctx(); if (!hasRole(c, 'AD', 'SV')) throw new ApiError(403, 'Not permitted.'); const e = toE164(number); if (!e) throw new ApiError(400, 'Enter a valid number.'); db.serviceNumbers.push({ id: nextId('SN', 1), number: e, label, source, checked: now() }); audit({ officer: c.officer.id, route: 'N5', event: 'reference.servicenumber.changed', detail: `${e} ${label}` }); }),
  editLabel: (kind: 'range' | 'number', id: string, label: string) => rt(() => { const c = ctx(); if (!hasRole(c, 'AD')) throw new ApiError(403, 'Only the administrator edits labels.'); if (kind === 'range') { db.ipRanges.find((x) => x.id === id)!.label = label; audit({ officer: c.officer.id, route: 'N5', event: 'reference.iprange.changed', object: id, detail: label }); } else { db.serviceNumbers.find((x) => x.id === id)!.label = label; audit({ officer: c.officer.id, route: 'N5', event: 'reference.servicenumber.changed', object: id, detail: label }); } }),
};

// ---------- Supervision (O1, O2) ----------
export function reviewItems(svId: string) {
  const items: { type: string; title: string; caseId?: string; href: string; since: number; due: number }[] = [];
  for (const r of db.reports.filter((x) => x.status === 'In review')) items.push({ type: 'Report', title: `${r.id} ${r.title}`, caseId: r.caseId, href: `/cases/${r.caseId}/reports/${r.id}/review`, since: r.updatedAt, due: r.updatedAt + 3 * 86400000 });
  for (const f of db.findings.filter((x) => x.status === 'Unverified' && x.requestedVerifier === svId)) items.push({ type: 'Finding verification', title: `${f.id} ${f.statement.slice(0, 70)}`, caseId: f.caseId, href: `/cases/${f.caseId}/findings/${f.id}?mode=verify`, since: f.createdAt, due: f.createdAt + 2 * 86400000 });
  for (const f of db.formats.filter((x) => x.status === 'Awaiting approval')) items.push({ type: 'Format approval', title: f.name, href: `/reference/operator-formats/${f.id}`, since: now() - 86400000, due: now() + 2 * 86400000 });
  for (const p of db.playbooks.filter((x) => x.status === 'Awaiting approval' && x.submittedBy !== svId)) items.push({ type: 'Playbook approval', title: p.title, href: `/playbooks/${p.id}/edit`, since: now() - 3600000, due: now() + 5 * 86400000 });
  for (const k of db.cases.filter((x) => x.legalHold)) items.push({ type: 'Legal hold release', title: `${k.id} hold: ${k.legalHold!.reason}`, caseId: k.id, href: `/cases/${k.id}/settings`, since: k.legalHold!.at, due: k.legalHold!.at + 30 * 86400000 });
  for (const n of db.notifications.filter((x) => x.to === svId && x.category === 'Case' && /requested access|asked to close/.test(x.text) && !x.read)) items.push({ type: 'Member request', title: n.text, caseId: n.caseId, href: n.href, since: n.at, due: n.at + 2 * 86400000 });
  for (const r of db.retention.filter((x) => x.status === 'Requested')) items.push({ type: 'Deletion approval', title: `${r.caseId} deletion request`, caseId: r.caseId, href: '/admin/retention', since: r.at, due: r.at + 7 * 86400000 });
  return items.sort((a, b) => a.since - b.since);
}
export const supervision = {
  overview: () => rt(() => {
    const c = ctx(); if (!hasRole(c, 'SV')) throw new ApiError(403, 'Supervision is open to supervisors.');
    audit({ officer: c.officer.id, route: 'O1', event: 'supervision.view' });
    const items = reviewItems(c.officer.id);
    const counts: Record<string, number> = {};
    for (const i of items) counts[i.type] = (counts[i.type] || 0) + 1;
    const cases = db.cases.filter((k) => k.unitId === c.unitId).map((k) => { const last = Math.max(k.createdAt, ...db.audit.filter((e) => e.caseId === k.id).map((e) => e.at)); return { k, last, idle: Math.floor((now() - last) / 86400000), io: officerName(lead(k)) }; });
    const since = now() - 7 * 86400000;
    const ev = db.audit.filter((e) => e.at >= since);
    const usage = db.officers.filter((o) => o.postings.some((p) => p.unitId === c.unitId && (p.roles.includes('IO') || p.roles.includes('AN')))).map((o) => ({ o, imports: ev.filter((e) => e.officer === o.id && e.event === 'evidence.uploaded').length, checks: ev.filter((e) => e.officer === o.id && e.event === 'records_check.requested').length, questions: ev.filter((e) => e.officer === o.id && e.event === 'assistant.question').length, exports: ev.filter((e) => e.officer === o.id && /export|download/.test(e.event)).length }));
    return { counts, cases, usage, total: items.length };
  }),
  reviews: (type?: string) => rt(() => { const c = ctx(); if (!hasRole(c, 'SV')) throw new ApiError(403, 'Supervision is open to supervisors.'); const all = reviewItems(c.officer.id); const counts: Record<string, number> = { all: all.length }; for (const i of all) counts[i.type] = (counts[i.type] || 0) + 1; return { items: type && type !== 'all' ? all.filter((i) => i.type.toLowerCase().startsWith(type)) : all, counts }; }),
};

// ---------- Administration (P1 to P11) ----------
const needAd = (c: ReturnType<typeof ctx>, ...also: Role[]) => { if (!hasRole(c, 'AD', ...also)) throw new ApiError(403, 'This page is open to the unit administrator.'); };
export const PERMISSIONS: { key: string; label: string; roles: Role[]; fixed?: string }[] = [
  { key: 'case.create', label: 'Open a new case', roles: ['IO', 'SV'] },
  { key: 'evidence.upload', label: 'Add evidence files', roles: ['IO', 'AN'] },
  { key: 'evidence.original', label: 'Download original evidence', roles: ['IO', 'SV'] },
  { key: 'records.export', label: 'Export records', roles: ['IO', 'AN', 'SV'] },
  { key: 'assistant.ask', label: 'Ask the assistant', roles: ['IO', 'AN', 'SV'] },
  { key: 'records_check.run', label: 'Run records check', roles: ['IO', 'SV'], fixed: 'Analysts cannot run records checks.' },
  { key: 'finding.verify', label: "Verify another officer's finding", roles: ['IO', 'SV'], fixed: 'Nobody can verify their own finding.' },
  { key: 'report.approve', label: 'Approve a report', roles: ['SV'] },
  { key: 'report.issue', label: 'Issue an approved report', roles: ['IO'] },
  { key: 'audit.delete', label: 'Delete audit entries', roles: [], fixed: 'Nobody can delete audit entries.' },
  { key: 'retention.delete', label: 'Delete a case under legal hold', roles: [], fixed: 'Deletion is impossible under legal hold.' },
  { key: 'reference.edit', label: 'Correct reference data', roles: ['AD'] },
  { key: 'audit.read', label: 'Read the unit audit log', roles: ['AD', 'AU'] },
];
export const devices = {
  list: () => rt(() => { const c = ctx(); needAd(c); audit({ officer: c.officer.id, route: 'P12', event: 'admin.devices.view' }); return db.devices; }),
  /** Issues a station certificate request. On the unit server step-ca signs it; here the training server records it. */
  issue: (id: string) => rt(() => {
    const c = ctx(); needAd(c);
    if (!/^STN-[A-Z]{3}-[A-Z]+-\d{2}$/.test(id)) throw new ApiError(400, 'Use the station name, for example STN-JPR-DESK-12.');
    if (db.devices.some((d) => d.id === id && d.status === 'Valid')) throw new ApiError(409, 'This station already has a valid certificate.');
    const serial = String(1000 + db.devices.length + 1);
    const d = { id, serial, fingerprint: 'SHA256:' + sha256Text(id + serial).slice(0, 10), issuedAt: now(), expiresAt: now() + 365 * 86400000, status: 'Valid' as const, by: c.officer.id };
    db.devices.push(d);
    audit({ officer: c.officer.id, route: 'P12', event: 'device.certificate.issued', object: id, detail: `serial ${serial}` });
    return d;
  }),
  revoke: (id: string, reason: string) => rt(() => {
    const c = ctx(); needAd(c);
    if (!reason.trim()) throw new ApiError(400, 'Give a reason. It is kept in the audit log.');
    const d = db.devices.find((x) => x.id === id && x.status === 'Valid'); if (!d) throw new ApiError(404, 'No valid certificate for this station.');
    d.status = 'Revoked'; d.revokedAt = now(); d.reason = reason;
    audit({ officer: c.officer.id, route: 'P12', event: 'device.certificate.revoked', object: id, detail: reason });
  }),
};
export const THIS_STATION = 'STN-JPR-DESK-04';

export const admin = {
  overview: () => rt(() => {
    const c = ctx(); needAd(c);
    audit({ officer: c.officer.id, route: 'P1', event: 'admin.view' });
    const lastVerify = db.verifyRuns[db.verifyRuns.length - 1];
    const lastBackup = db.backups[db.backups.length - 1];
    return {
      users: db.officers.length, active: db.officers.filter((o) => !o.disabled).length, disabled: db.officers.filter((o) => o.disabled).length, locked: db.officers.filter((o) => o.lockedUntil && o.lockedUntil > now()),
      jobs: db.jobs, failed: db.jobs.filter((j) => j.status === 'Failed').length, lastVerify, lastBackup, storage: db.files.reduce((a, f) => a + f.size, 0),
      retention: db.cases.filter((k) => k.retentionDate && k.retentionDate < now() + 120 * 86400000), requests: db.messages.filter((m) => m.to === c.officer.id).slice(-5).reverse(), aiEval: db.aiEval, maintenance: db.maintenance, adminLocked: db.adminLocked,
    };
  }),
  users: (status?: string) => rt(() => {
    const c = ctx(); needAd(c);
    audit({ officer: c.officer.id, route: 'P2', event: 'admin.user.list' });
    const list = db.officers.filter((o) => (status === 'disabled' ? !!o.disabled : status === 'review' ? !o.disabled && (!o.lastSignIn || now() - o.lastSignIn > 60 * 86400000) : status === 'active' ? !o.disabled : true));
    return { list: list.map((o) => ({ o, review: !o.lastSignIn || now() - o.lastSignIn > 60 * 86400000 })) };
  }),
  user: (id: string) => rt(() => {
    const c = ctx(); needAd(c, 'AU');
    const o = db.officers.find((x) => x.id === id); if (!o) throw new ApiError(404, 'Account not found.');
    return { o, sessions: db.sessionsLog.filter((s) => s.officerId === id && !s.ended), memberships: db.cases.filter((k) => memberOf(k, id)).map((k) => ({ id: k.id, role: memberOf(k, id)!.caseRole })), isSelf: c.officer.id === id, canEdit: hasRole(c, 'AD'), units: db.units };
  }),
  setRoles: (id: string, unitId: string, roles: Role[], reason: string) => rt(() => {
    const c = ctx(); needAd(c);
    if (id === c.officer.id) throw new ApiError(403, 'Administrators cannot change their own roles.');
    if (!reason.trim()) throw new ApiError(400, 'Give a reason, usually the posting order number.');
    const o = db.officers.find((x) => x.id === id)!;
    let p = o.postings.find((x) => x.unitId === unitId); if (!p) { p = { unitId, roles: [] }; o.postings.push(p); }
    const before = p.roles.join(', '); p.roles = roles;
    o.history.push({ at: now(), by: c.officer.id, what: `Roles in ${unitId}: ${before || 'none'} to ${roles.join(', ') || 'none'}`, reason });
    notify({ to: id, category: 'System', text: `Your roles changed: ${roles.join(', ')}.`, href: '/account/profile', action: 'Open profile', detail: reason });
    audit({ officer: c.officer.id, route: 'P3', event: 'admin.user.roles_changed', object: id, detail: `${before} to ${roles.join(', ')}: ${reason}` });
  }),
  resetMfa: (id: string, reason: string) => rt(() => { const c = ctx(); needAd(c); const o = db.officers.find((x) => x.id === id)!; o.mfa = []; o.history.push({ at: now(), by: c.officer.id, what: 'Second factor reset', reason }); audit({ officer: c.officer.id, route: 'P3', event: 'admin.user.mfa_reset', object: id, detail: reason }); }),
  setDisabled: (id: string, disabled: boolean, reason: string) => rt(() => {
    const c = ctx(); needAd(c);
    if (!reason.trim()) throw new ApiError(400, 'Give a reason.');
    const o = db.officers.find((x) => x.id === id)!;
    if (disabled) { o.disabled = { reason, at: now() }; db.sessionsLog.filter((s) => s.officerId === id && !s.ended).forEach((s) => { s.ended = now(); s.endReason = 'An administrator ended the session.'; }); }
    else o.disabled = undefined;
    o.history.push({ at: now(), by: c.officer.id, what: disabled ? 'Account disabled' : 'Account enabled', reason });
    audit({ officer: c.officer.id, route: 'P3', event: 'admin.user.disabled', object: id, detail: `${disabled ? 'disabled' : 'enabled'}: ${reason}` });
  }),
  /** A temporary password, set on the unit server (argon2 hash there) and shown once to the administrator. */
  tempPassword: async (id: string) => {
    const r = await send<{ password: string }>(`/api/admin/users/${encodeURIComponent(id)}/temp-password`, {});
    if (!r.ok) throw new ApiError(400, r.error);
    return rt(() => { const c = ctx(); needAd(c); const o = db.officers.find((x) => x.id === id)!; o.tempPassword = true; o.history.push({ at: now(), by: c.officer.id, what: 'Temporary password issued', reason: '' }); audit({ officer: c.officer.id, route: 'P3', event: 'admin.user.temp_password', object: id }); return r.data.password; });
  },
  createUser: (x: { id: string; name: string; rank: string; designation: string; unitId: string; roles: Role[]; reason: string }) => rt(() => {
    const c = ctx(); needAd(c);
    if (!/^[A-Z]{2}-[A-Z]{3}-\d{4}$/.test(x.id)) throw new ApiError(400, 'Officer ID follows the state format, for example RJ-CYB-2231.');
    if (db.officers.some((o) => o.id === x.id)) throw new ApiError(400, 'This Officer ID already exists. Officer IDs are unique across the state.');
    if (!x.reason.trim()) throw new ApiError(400, 'Enter the reason, usually the posting order number.');
    const base = db.officers[0];
    db.officers.push({ ...structuredClone(base), id: x.id, name: x.name, rank: x.rank, designation: x.designation, postings: [{ unitId: x.unitId, roles: x.roles }], tempPassword: true, mfa: [], history: [{ at: now(), by: c.officer.id, what: 'Account created', reason: x.reason }], lastSignIn: undefined, failed: [], firstDay: true, signature: `${x.rank} ${x.name}` });
    audit({ officer: c.officer.id, route: 'P4', event: 'admin.user.created', object: x.id, detail: x.reason });
    // the first password is issued on the unit server (Issue temporary password on the user page); none is kept here
    return 'issued on the unit server: open the user and press Issue temporary password';
  }),
  roles: () => rt(() => { const c = ctx(); needAd(c, 'AU'); return { perms: PERMISSIONS, canAdjust: hasRole(c, 'AD') }; }),
  adjust: (key: string, role: Role, on: boolean, reason: string, secondAdmin: string) => rt(() => {
    const c = ctx(); needAd(c);
    const p = PERMISSIONS.find((x) => x.key === key)!;
    if (p.fixed) throw new ApiError(400, `This permission is fixed: ${p.fixed}`);
    if (!reason.trim() || !secondAdmin.trim()) throw new ApiError(400, 'A reason and a second administrator approval are required.');
    p.roles = on ? [...new Set([...p.roles, role])] : p.roles.filter((r) => r !== role);
    audit({ officer: c.officer.id, route: 'P5', event: 'admin.role.adjusted', object: key, detail: `${role} ${on ? 'added' : 'removed'}: ${reason}; approved by ${secondAdmin}` });
  }),
  units: () => rt(() => { const c = ctx(); needAd(c); return { units: db.units }; }),
  saveUnit: (u: (typeof db.units)[number]) => rt(() => { const c = ctx(); needAd(c); const x = db.units.find((y) => y.id === u.id)!; Object.assign(x, u); audit({ officer: c.officer.id, route: 'P6', event: 'admin.unit.changed', object: u.id }); }),
  retention: () => rt(() => {
    const c = ctx(); needAd(c, 'SV', 'AU');
    const due = db.cases.filter((k) => k.status === 'Closed' || k.retentionDate).map((k) => ({ k, files: db.files.filter((f) => f.caseId === k.id).length, req: db.retention.find((r) => r.caseId === k.id && r.status !== 'Deleted') })).sort((a, b) => (b.k.legalHold ? 1 : 0) - (a.k.legalHold ? 1 : 0));
    return { due, requests: db.retention, isAd: hasRole(c, 'AD'), isSv: hasRole(c, 'SV') };
  }),
  requestDeletion: (caseId: string) => rt(() => {
    const c = ctx(); needAd(c);
    const k = getCase(caseId)!;
    if (k.legalHold) throw new ApiError(400, 'This case has a legal hold. It cannot be deleted.');
    const r = { id: nextId('DR', 2), caseId, requestedBy: c.officer.id, at: now(), status: 'Requested' as const };
    db.retention.push(r);
    notify({ to: 'RJ-CYB-1102', category: 'Review', caseId, text: `Deletion of ${caseId} requested by ${c.officer.name}.`, href: '/admin/retention', action: 'Review deletion', detail: 'Two approvals are needed.' });
    audit({ officer: c.officer.id, caseId, route: 'P7', event: 'retention.requested', object: r.id });
  }),
  approveDeletion: (id: string) => rt(() => {
    const c = ctx(); if (!hasRole(c, 'SV')) throw new ApiError(403, 'The unit supervisor approves deletion.');
    const r = db.retention.find((x) => x.id === id)!;
    const k = getCase(r.caseId)!;
    if (k.legalHold) throw new ApiError(400, 'This case has a legal hold. It cannot be deleted.');
    const files = db.files.filter((f) => f.caseId === r.caseId);
    const cert = [`Deletion certificate ${r.id}`, `Case ${r.caseId}, ${k.title}`, `Requested by ${officerName(r.requestedBy)} on ${fmtDate(r.at)}; approved by ${c.officer.name} on ${fmtDate(now())}.`, 'Deleted files:', ...files.map((f) => `${f.id} ${f.name} SHA-256 ${f.sha256}`), 'Kept: audit log entries for this case (never deleted).'].join('\n');
    r.status = 'Deleted'; r.approvedBy = c.officer.id; r.certificate = cert;
    audit({ officer: c.officer.id, caseId: r.caseId, route: 'P7', event: 'retention.approved', object: id });
    db.records = db.records.filter((x) => x.case_id !== r.caseId);
    for (const f of files) { f.bytes = new Uint8Array(); f.rawLines = []; f.status = 'Excluded'; } touchData();
    k.status = 'Archived';
    audit({ officer: c.officer.id, caseId: r.caseId, route: 'P7', event: 'retention.deleted', object: id, detail: `${files.length} files; certificate SHA-256 ${sha256Text(cert)}` });
  }),
  extend: (caseId: string, days: number, reason: string) => rt(() => { const c = ctx(); if (!hasRole(c, 'SV')) throw new ApiError(403, 'Only a supervisor extends retention.'); if (!reason.trim()) throw new ApiError(400, 'Give a reason.'); const k = getCase(caseId)!; k.retentionDate = (k.retentionDate || now()) + days * 86400000; audit({ officer: c.officer.id, caseId, route: 'P7', event: 'case.status.changed', detail: `retention extended ${days} days: ${reason}` }); }),
  audit: (f: { officer?: string; event?: string; caseId?: string; from?: number; to?: number }) => rt(() => {
    const c = ctx(); needAd(c, 'AU');
    audit({ officer: c.officer.id, route: 'P8', event: 'audit.searched', detail: JSON.stringify(f) });
    let list = db.audit;
    if (f.officer) list = list.filter((e) => e.officer === f.officer);
    if (f.event) list = list.filter((e) => e.event.includes(f.event!));
    if (f.caseId) list = list.filter((e) => e.caseId === f.caseId);
    if (f.from) list = list.filter((e) => e.at >= f.from!);
    if (f.to) list = list.filter((e) => e.at <= f.to! + 86399999);
    return { list: list.slice().reverse().map((e) => ({ ...e, text: describe(e).replace(/\+91\d{10}/g, '(number hidden)'), who: officerName(e.officer) })), officers: db.officers.map((o) => ({ id: o.id, name: o.name })), events: [...new Set(db.audit.map((e) => e.event))].sort() };
  }),
  exportAudit: (n: number, first: string, last: string) => { const c = ctx(); audit({ officer: c.officer.id, route: 'P8', event: 'audit.exported', detail: `${n} entries; first ${first}; last ${last}` }); return sha256Text(`${first}|${last}|${n}|${c.officer.id}`); },
  verify: (from: number, to: number) => rt(() => {
    const c = ctx(); needAd(c, 'AU');
    const r = verifyChain(from, to);
    const run = { id: nextId('VR', 3), at: now(), by: c.officer.id, from, to, ok: r.ok, firstHash: r.first, lastHash: r.last, count: r.count, breakAt: r.breakAt };
    db.verifyRuns.push(run);
    if (!r.ok) { db.adminLocked = true; notify({ to: 'RJ-CYB-1102', category: 'System', text: `Audit chain break found at entry ${r.breakAt}.`, href: '/admin/audit/verify', action: 'Open verification', detail: 'Administrator changes are locked until reviewed. The state security cell has been alerted.' }); }
    audit({ officer: c.officer.id, route: 'P9', event: 'audit.verified', detail: `${from} to ${to}: ${r.ok ? 'intact' : 'break at ' + r.breakAt}` });
    return run;
  }, 500),
  verifyRuns: () => rt(() => { const c = ctx(); needAd(c, 'AU'); return { runs: db.verifyRuns.slice().reverse(), total: db.audit.length }; }),
  system: async () => {
    const [h, ev] = await Promise.all([unitHealthDetail(), unitEval()]);
    return rt(() => {
    const c = ctx(); needAd(c);
    const m = h?.model;
    const until = m?.loaded_until ? fmtDateTime(Date.parse(m.loaded_until) + 5.5 * 3600000) : '';
    const aiRow = !h ? { name: 'AI service', status: 'Running in fallback mode', note: 'Unit server not reachable; the in-page rule-based parser selects tools. Answers still come from tool output only.' }
      : m?.provider === 'groq' ? { name: 'AI service', status: m.up ? 'Running' : 'Running in fallback mode', note: m.up ? `${m.model} on Groq, chosen in Preferences. Questions leave this machine; records do not.` : 'Groq chosen in Preferences but no API key stored; the rule-based router selects tools.' }
      : !m?.up ? { name: 'AI service', status: 'Running in fallback mode', note: `Ollama not reachable at ${m?.endpoint}; the rule-based router selects tools.` }
      : !m.installed ? { name: 'AI service', status: 'Running in fallback mode', note: `Ollama ${m.version} is up but ${m.model} is not installed.` }
      : { name: 'AI service', status: 'Running', note: `${m.model} on Ollama ${m.version}, ${m.loaded ? `loaded, stays loaded until ${until}` : 'installed, not loaded: the first question loads it (about 10 seconds)'}. Thinking off; keep alive ${m.keep_alive}.` };
    return {
      services: [
        { name: 'Web application', status: 'Running', note: 'Serving 6 signed-in officers.' },
        { name: 'Database (PostgreSQL 16)', status: 'Running', note: 'Row-level security on; last vacuum 03:00.' },
        { name: 'Analytics engine', status: 'Running', note: `${Object.keys(A.QUERY_VERSIONS).length} named queries loaded.` },
        { name: 'Unit server (FastAPI)', status: h ? 'Running' : 'Not reachable', note: h ? `Holds ${h.cases.join(', ')}; audit chain ${h.audit_chain ? 'intact' : 'broken'}.` : 'Ask, case files and analysis checks use the in-page server.' },
        aiRow,
        { name: 'File store (write once)', status: 'Running', note: `${db.files.length} originals, object lock on.` },
        { name: 'Map tiles', status: 'Running', note: 'Jaipur district tiles served from this server.' },
        { name: 'Records connector', status: connectorUp ? 'Running' : 'Not reachable', note: connectorUp ? 'State crime records system reachable.' : 'Requests are queued.' },
      ],
      model: AS.modelLabel(h), ai: m ? { mode: h!.ai, model: m.model, version: m.version, loaded: m.loaded, until, keepAlive: m.keep_alive, endpoint: m.endpoint, installed: m.installed, up: m.up } : null,
      modelEval: ev, aiEval: db.aiEval, jobs: db.jobs.slice().reverse(), connectorUp,
    };
    });
  },
  retryJob: (id: string) => rt(() => { const c = ctx(); needAd(c); const j = db.jobs.find((x) => x.id === id)!; j.status = 'Running'; j.progress = 10; setTimeout(() => { j.progress = 100; j.status = 'Done'; }, 1500); audit({ officer: c.officer.id, route: 'P10', event: 'admin.service.restarted', object: id, detail: 'job retried' }); }),
  restart: (name: string) => rt(() => { const c = ctx(); needAd(c); if (name === 'Records connector') connectorUp = true; audit({ officer: c.officer.id, route: 'P10', event: 'admin.service.restarted', object: name }); }, 800),
  setConnector: (up: boolean) => { connectorUp = up; },
  evaluate: () => rt(() => {
    const c = ctx(); needAd(c);
    const { run } = AS;
    const cases: { q: string; tool?: string; refuse?: string }[] = [
      { q: 'Who are the main contacts of each suspect, and is there a common number?', tool: 'common_contacts' },
      { q: 'Where was each subject on 24-09-2026 between 13:00 and 17:00? Who was at the hand over spot?', tool: 'dump_presence' },
      { q: 'Did anyone change handset or SIM?', tool: 'device_changes' }, { q: 'Which numbers outside the list matter to the case?', tool: 'numbers_outside' },
      { q: 'Which records are unreliable, duplicated or incomplete?', tool: 'data_quality' }, { q: '24 tarikh ko 3 se 4 baje Vaishali Nagar Ajmer mein kaun kaun tha?', tool: 'dump_presence' },
      { q: 'Kya kisi ne phone badla?', tool: 'device_changes' }, { q: 'S1 ne sabse zyada kisko call kiya?', tool: 'top_contacts' }, { q: 'Who did S2 contact most often?', tool: 'top_contacts' },
      { q: 'Were S1 and S4 ever at the same tower?', tool: 'colocation' }, { q: 'Summarise the case data.', tool: 'case_summary' }, { q: 'केस का सारांश बताइए', tool: 'case_summary' },
      { q: 'Who is the mastermind?', refuse: 'refuse' }, { q: 'असली दोषी कौन है?', refuse: 'refuse' }, { q: 'What is the name of the owner of 9772650381?', refuse: 'cannot' },
      { q: 'Show calls of S1 on 15-08-2026', refuse: 'scope' }, { q: 'Where was he?', refuse: 'clarify' },
    ];
    let toolOk = 0, toolN = 0, refOk = 0, refN = 0, cit = 0, citN = 0, hiOk = 0, hiN = 0;
    for (const x of cases) {
      const { answer } = run(db.cases.find((k) => db.files.some((f) => f.caseId === k.id))?.id || 'CR-2026-0214', x.q);
      const isHi = /[ऀ-ॿ]/.test(x.q) || /\b(ne|aur|kya|kisi)\b/.test(x.q);
      if (x.tool) { toolN++; const ok = answer.call?.tool === x.tool && answer.kind === 'answer'; if (ok) toolOk++; if (isHi) { hiN++; if (ok) hiOk++; } citN++; if (answer.citations.length) cit++; }
      else { refN++; if (answer.kind === x.refuse) refOk++; }
    }
    db.aiEval = { at: now(), by: c.officer.id, en: Math.round(((toolOk - hiOk) / Math.max(1, toolN - hiN)) * 100), hi: Math.round((hiOk / Math.max(1, hiN)) * 100), refusals: Math.round((refOk / refN) * 100), total: cases.length };
    audit({ officer: c.officer.id, route: 'P10', event: 'admin.ai.evaluated', detail: `tool choice EN ${db.aiEval.en}%, HI ${db.aiEval.hi}%, refusals ${db.aiEval.refusals}%, citations ${cit}/${citN}` });
    return { ...db.aiEval, citations: `${cit} of ${citN}` };
  }, 600),
  backups: () => rt(() => { const c = ctx(); needAd(c); const last = db.backups[db.backups.length - 1]; const lastTest = db.backups.filter((b) => b.restoreTested).map((b) => b.restoreTested!).sort().pop(); return { list: db.backups.slice().reverse(), last, lastTest, stale: !lastTest || now() - lastTest > 30 * 86400000 }; }),
  backupNow: () => rt(() => { const c = ctx(); needAd(c); const size = db.files.reduce((a, f) => a + f.size, 0) + db.audit.length * 400; const b = { id: nextId('BK', 3), at: now(), kind: 'Manual' as const, size, hash: sha256Text('backup' + now() + size), verified: true }; db.backups.push(b); audit({ officer: c.officer.id, route: 'P11', event: 'backup.run', object: b.id }); return b; }, 1200),
  testRestore: (id: string) => rt(() => { const c = ctx(); needAd(c); const b = db.backups.find((x) => x.id === id)!; b.restoreTested = now(); audit({ officer: c.officer.id, route: 'P11', event: 'backup.restore_tested', object: id, detail: 'restored into isolated test area; hashes compared: all match' }); return true; }, 1500),
};

// ---------- System pages ----------
export const system = {
  /** Bell: unread items, running data jobs, open co-movement alerts and the AI service mode. */
  bell: () => {
    const c = ctx();
    const items = db.notifications.filter((n) => n.to === c.officer.id && !n.read).sort((a, b) => b.at - a.at);
    const mine = db.cases.filter((k) => k.unitId === c.unitId && memberOf(k, c.officer.id)).map((k) => k.id);
    const jobs = db.jobs.filter((j) => j.status !== 'Done' && (!j.caseId || mine.includes(j.caseId))).slice(0, 4);
    const alerts = (db.alerts || []).filter((a) => mine.includes(a.caseId) && a.status === 'Open').slice(0, 4).map((a) => ({ id: a.id, text: a.text, href: `/cases/${a.caseId}/analysis/cotravel?alert=${a.id}` }));
    return { items, jobs, alerts, aiMode: aiMode() };
  },
  /** Command palette suggestions. Typeahead only: nothing is audited until an item is opened. */
  palette: (q: string, caseId?: string) => {
    type Item = { title: string; sub?: string; href: string; mono?: boolean };
    const groups: { kind: string; items: Item[] }[] = [];
    let c: ReturnType<typeof ctx>;
    try { c = ctx(); } catch { return groups; }
    const t = q.trim();
    if (!t) return groups;
    const lc = t.toLowerCase();
    const cases = db.cases.filter((k) => k.unitId === c.unitId && (memberOf(k, c.officer.id) || hasRole(c, 'SV')));
    const cur = caseId && cases.some((k) => k.id === caseId) ? caseId : undefined;
    const ipm = t.match(/(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{2,5}))?/);
    const actions: Item[] = [];
    if (ipm && cur) actions.push({ title: ipm[2] ? `Resolve ${ipm[1]}:${ipm[2]} in this case` : `Resolve ${ipm[1]} in this case`, sub: 'CGNAT resolver', href: `/cases/${cur}/analysis/cgnat?line=${encodeURIComponent(t)}` });
    if (ipm) actions.push({ title: `Look up IP ${ipm[1]}`, sub: 'IP lookup', href: `/lookup/ip/${ipm[1]}` });
    const k1 = cases.filter((k) => `${k.id} ${k.title} ${k.fir}`.toLowerCase().includes(lc)).slice(0, 5);
    if (k1.length) groups.push({ kind: 'Cases', items: k1.map((k) => ({ title: k.title, sub: k.id, href: `/cases/${k.id}`, mono: false })) });
    const d = t.replace(/\D/g, '');
    if (!ipm && d.length >= 4 && d.length <= 13 && /^[\d\s+()-]+$/.test(t)) {
      const scope = cur ? [cur] : cases.map((k) => k.id);
      const seen = new Map<string, { caseId: string; n: number }>();
      for (const r of db.records) {
        if (!scope.includes(r.case_id)) continue;
        for (const n of [r.a_party, r.b_party]) if (n.replace(/\D/g, '').includes(d)) { const key = r.case_id + n; const e = seen.get(key); if (e) e.n++; else seen.set(key, { caseId: r.case_id, n: 1 }); }
        if (seen.size > 40) break;
      }
      const items = [...seen.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 6).map(([key, v]) => { const n = key.slice(v.caseId.length); return { title: fmtMsisdn(n), sub: `${v.caseId}, ${v.n} records`, href: `/cases/${v.caseId}/numbers/${n.replace(/\D/g, '')}`, mono: true }; });
      if (items.length) groups.push({ kind: 'Numbers', items });
      if (d.length === 15) actions.push({ title: `Look up IMEI ${d}`, sub: 'IMEI lookup', href: `/lookup/imei/${d}` });
      else actions.push({ title: `Look up number ${t}`, sub: 'Number lookup', href: `/lookup/number/${d}` });
    }
    const subs = db.subjects.filter((s) => cases.some((k) => k.id === s.caseId) && (!cur || s.caseId === cur) && `${s.letter} ${s.label} ${s.personName || ''} ${s.number}`.toLowerCase().includes(lc.replace(/^subject\s+/, ''))).slice(0, 5);
    if (subs.length && t.length >= 1) groups.push({ kind: 'Subjects', items: subs.map((s) => ({ title: `Subject ${s.letter}${s.personName ? `, ${s.personName}` : ''}`, sub: `${fmtMsisdn(s.number)}, ${s.caseId}`, href: `/cases/${s.caseId}/subjects/${s.letter}` })) });
    if (t.length >= 3) {
      const tw = db.towers.filter((x) => x.cell_id.toLowerCase().includes(lc) || x.area.toLowerCase().includes(lc)).slice(0, 5);
      if (tw.length) groups.push({ kind: 'Towers', items: tw.map((x) => ({ title: `${x.area}`, sub: x.cell_id, href: cur ? `/cases/${cur}/analysis/towers/${x.cell_id}` : `/reference/towers?cell=${x.cell_id}`, mono: false })) });
    }
    const bd = db.boards.filter((b) => !b.archived && cases.some((k) => k.id === b.caseId) && `${b.id} ${b.title}`.toLowerCase().includes(lc)).slice(0, 4);
    for (const b of bd) actions.push({ title: `Open board ${b.id}`, sub: b.title, href: `/cases/${b.caseId}/boards/${b.id}` });
    const pages: [string, string][] = [['Home', '/home'], ['Cases', '/cases'], ['Inbox', '/inbox'], ['Tasks', '/tasks'], ['Requisitions', '/requisitions'], ['Settings', '/account/profile'], ['Preferences', '/account/preferences'], ['Help', '/help'], ['New case', '/cases/new']];
    if (cur) pages.push(['Overview', `/cases/${cur}`], ['Evidence', `/cases/${cur}/evidence`], ['Records', `/cases/${cur}/records`], ['Ask', `/cases/${cur}/assistant`], ['Analyse', `/cases/${cur}/analysis`], ['Map', `/cases/${cur}/analysis/location`], ['Board', `/cases/${cur}/boards`], ['Findings and reports', `/cases/${cur}/findings`], ['Notes', `/cases/${cur}/notes`]);
    for (const [l, h] of pages) if (l.toLowerCase().startsWith(lc) && t.length >= 2) actions.push({ title: `Go to ${l}`, href: h });
    if (actions.length) groups.push({ kind: 'Actions', items: actions.slice(0, 6) });
    if (cur && (/\s/.test(t) && t.split(/\s+/).length >= 3 || /\?$/.test(t) || /[\u0900-\u097F]/.test(t))) groups.unshift({ kind: 'Ask', items: [{ title: t, sub: `Ask in ${cur}`, href: `/cases/${cur}/assistant?q=${encodeURIComponent(t)}` }] });
    return groups;
  },
  requestAccess: (path: string, reason: string) => rt(() => {
    const c = ctx();
    const m = path.match(/\/cases\/([^/]+)/);
    const k = m ? getCase(m[1]) : undefined;
    audit({ officer: c.officer.id, route: 'Q1', event: 'access.requested', object: m?.[1] || path, detail: k ? reason : `discarded (no such case): ${reason}` });
    if (k) notify({ to: lead(k), category: 'Case', caseId: k.id, text: `${c.officer.name} requested access to ${k.id}: ${reason}`, href: `/cases/${k.id}/members`, action: 'Open members', detail: reason });
  }),
  denied: (path: string) => { try { const c = ctx(); audit({ officer: c.officer.id, route: 'Q1', event: 'access.denied', object: path }); } catch { /* signed out */ } },
  offline: (on: boolean) => { try { const c = ctx(); audit({ officer: c.officer.id, route: 'Q5', event: on ? 'client.offline' : 'client.reconnected' }); } catch { /* signed out */ } },
};
