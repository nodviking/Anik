// API surface, part 3: records check, requisitions, lookup, playbooks, reference data, supervision, administration.
import { send } from './unit';
import { db, getCase, nextId, officerName, touchData } from './store';
import { audit, describe, verifyChain } from './audit';
import { ApiError, caseAccess, ctx, hasRole, memberOf } from './session';
import { notify, now, rt } from './core';
import { applyPlaybookTo, lead } from './api';
import type { Mapping, Playbook, Requisition, Role, Tower } from './types';
import { fmtDate, fmtDateTime, fmtMsisdn, toE164 } from '../lib/format';
import { unitEval, unitHealthDetail } from './unit';
import { sha256Text } from '../lib/sha256';

// ---------- Administration (P1 to P11) ----------
const needAd = (c: ReturnType<typeof ctx>, ...also: Role[]) => { if (!hasRole(c, 'AD', ...also)) throw new ApiError(403, 'This page is open to the unit administrator.'); };
export const PERMISSIONS: { key: string; label: string; roles: Role[]; fixed?: string }[] = [
  { key: 'case.create', label: 'Open a new case', roles: ['IO', 'SV'] },
  { key: 'evidence.upload', label: 'Add evidence files', roles: ['IO', 'AN'] },
  { key: 'evidence.original', label: 'Download original evidence', roles: ['IO', 'SV'] },
  { key: 'records.export', label: 'Export records', roles: ['IO', 'AN', 'SV'] },
  { key: 'assistant.ask', label: 'Ask AI Inspector Pratap', roles: ['IO', 'AN', 'SV'] },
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
    return { items, jobs, alerts, aiMode: 'fallback' as const };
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
    if (cur) pages.push(['Overview', `/cases/${cur}`], ['Evidence', `/cases/${cur}/evidence`], ['Records', `/cases/${cur}/records`], ['AI Inspector Pratap', `/cases/${cur}/pratap`], ['Analyse', `/cases/${cur}/analysis`], ['Map', `/cases/${cur}/analysis/location`], ['Board', `/cases/${cur}/boards`], ['Findings and reports', `/cases/${cur}/findings`], ['Notes', `/cases/${cur}/notes`]);
    for (const [l, h] of pages) if (l.toLowerCase().startsWith(lc) && t.length >= 2) actions.push({ title: `Go to ${l}`, href: h });
    if (actions.length) groups.push({ kind: 'Actions', items: actions.slice(0, 6) });
    if (cur && (/\s/.test(t) && t.split(/\s+/).length >= 3 || /\?$/.test(t) || /[\u0900-\u097F]/.test(t))) groups.unshift({ kind: 'AI Inspector Pratap', items: [{ title: t, sub: `Ask Pratap in ${cur}`, href: `/cases/${cur}/pratap?q=${encodeURIComponent(t)}` }] });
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
