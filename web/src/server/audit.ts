// Append-only, hash-chained audit log: h_n = SHA-256(h_(n-1) || event_n).
import { db } from './store';
import { sha256Text } from '../lib/sha256';
import type { AuditEvent } from './types';
import { nowIst } from '../lib/format';

export const GENESIS = '0'.repeat(64);
let clock: () => number = nowIst;
export function setAuditClock(fn: () => number) { clock = fn; }

export interface AuditInput { officer: string; unit?: string; caseId?: string; route: string; event: string; object?: string; outcome?: string; detail?: string }

function body(e: Omit<AuditEvent, 'hash'>): string {
  return [e.seq, e.at, e.officer, e.unit, e.caseId || '', e.route, e.event, e.object, e.outcome, e.client, e.detail].join('|');
}

export function audit(input: AuditInput): AuditEvent {
  const prev = db.audit.length ? db.audit[db.audit.length - 1].hash : GENESIS;
  const e: Omit<AuditEvent, 'hash'> = {
    seq: db.audit.length + 1, at: clock(), officer: input.officer, unit: input.unit || 'U-JPR-CYB', caseId: input.caseId, route: input.route,
    event: input.event, object: input.object || '', outcome: input.outcome || 'ok', client: 'STN-JPR-DESK-04 (10.21.4.17)', detail: input.detail || '', prev,
  };
  const hash = sha256Text(prev + body(e));
  const full = { ...e, hash };
  db.audit.push(full);
  return full;
}

export function verifyChain(from = 1, to = db.audit.length): { ok: boolean; breakAt?: number; first: string; last: string; count: number } {
  let prev = from <= 1 ? GENESIS : db.audit[from - 2].hash;
  for (let i = from - 1; i < to; i++) {
    const e = db.audit[i];
    if (e.prev !== prev) return { ok: false, breakAt: e.seq, first: db.audit[from - 1]?.hash || '', last: e.hash, count: i - from + 1 };
    const h = sha256Text(prev + body(e));
    if (h !== e.hash) return { ok: false, breakAt: e.seq, first: db.audit[from - 1]?.hash || '', last: e.hash, count: i - from + 1 };
    prev = e.hash;
  }
  return { ok: true, first: db.audit[from - 1]?.hash || GENESIS, last: db.audit[to - 1]?.hash || GENESIS, count: to - from + 1 };
}

/** Plain-words description of an audit event for C10 and P8. */
export function describe(e: AuditEvent): string {
  const map: Record<string, string> = {
    'case.view': 'Opened the case', 'case.created': 'Created the case', 'case.updated': 'Edited case details', 'evidence.uploaded': 'Added evidence file',
    'evidence.hash.recorded': 'Recorded file hash', 'evidence.mapping.applied': 'Applied column mapping', 'evidence.viewed': 'Viewed file detail',
    'evidence.rows.viewed': 'Viewed rows as received', 'records.viewed': 'Viewed records', 'records.exported': 'Exported records', 'assistant.question': 'Asked the assistant',
    'assistant.answer': 'Received an answer', 'assistant.tool_call': 'Assistant ran an analysis tool', 'finding.created': 'Created a finding', 'finding.verified': 'Verified a finding',
    'finding.rejected': 'Rejected a finding', 'finding.verification.requested': 'Requested verification', 'board.created': 'Created a board', 'board.edited': 'Edited a board',
    'report.created': 'Created a report', 'report.edited': 'Edited a report', 'report.issued': 'Issued a report', 'quality.decision': 'Recorded a data quality decision',
    'annotation.created': 'Attached a margin note', 'annotation.updated': 'Updated a margin note', 'annotation.deleted': 'Removed a margin note', 'annotation.promoted': 'Promoted a margin note',
  };
  const base = map[e.event] || e.event.replace(/[._]/g, ' ');
  return [base, e.object, e.detail].filter(Boolean).join(': ').replace(/: :/g, ':');
}
