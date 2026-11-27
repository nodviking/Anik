// Case severity: a transparent rule table suggests a level with its reasons. The IO sets it; a change to S1 needs a supervisor.
import { db, getCase } from './store';
import * as A from './analytics';
import type { Case, Severity, SeverityInputs } from './types';

export const SEVERITY_NAMES: Record<Severity, string> = { S1: 'S1 Critical', S2: 'S2 High', S3: 'S3 Medium', S4: 'S4 Low' };
export const DUE_DAYS_DEFAULT: Record<Severity, number> = { S1: 3, S2: 7, S3: 14, S4: 21 };

export function suggestSeverity(c: Case, inp: SeverityInputs = c.severityInputs || {}, now = Date.now() + 5.5 * 3600000): { level: Severity; points: number; reasons: string[] } {
  const reasons: string[] = [];
  let p = 0;
  const add = (n: number, why: string) => { p += n; reasons.push(`${why} (+${n})`); };
  if ((inp.amount || 0) >= 5000000) add(3, 'Amount involved is 50 lakh rupees or more'); else if ((inp.amount || 0) >= 500000) add(2, 'Amount involved is 5 lakh rupees or more'); else if ((inp.amount || 0) >= 50000) add(1, 'Amount involved is 50,000 rupees or more');
  if ((inp.victims || 0) >= 10) add(2, `${inp.victims} victims`); else if ((inp.victims || 0) >= 3) add(1, `${inp.victims} victims`);
  if (inp.vulnerable) add(2, 'Vulnerable victims: minors or senior citizens');
  if (inp.threat) add(4, 'Threat to life');
  if (/sextortion/i.test(c.crimeHead)) add(3, 'Sextortion');
  const last = Math.max(0, ...A.caseRecords(c.id).map((r) => r.start_ts));
  if (last && now - last <= 72 * 3600000) add(2, 'Activity in the last 72 hours');
  const links = db.links.filter((l) => l.status === 'Accepted' && (l.caseA === c.id || l.caseB === c.id)).length;
  if (links) add(Math.min(2, links), `${links} linked case${links === 1 ? '' : 's'}`);
  if (inp.interstate) add(2, 'Spread across states');
  const level: Severity = p >= 8 ? 'S1' : p >= 5 ? 'S2' : p >= 2 ? 'S3' : 'S4';
  if (!reasons.length) reasons.push('No rule applies yet. Add the amount, victims and other facts.');
  return { level, points: p, reasons };
}
export const caseSeverity = (id: string) => getCase(id)?.severity || 'S4';
