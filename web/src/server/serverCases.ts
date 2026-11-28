// Case details as the unit server sends them (members, legal authority, subjects), for the pages that list cases.
// Evidence, records, analyses, findings and reports come from the unit server's case store (lib/v5.ts), never from here.
import { db, DEFAULT_THRESHOLDS, UNIT } from './store';
import { at, type ServerCase } from './boot';
import type { Case, Severity } from './types';

export function loadServerCases(me: string, list: ServerCase[]) {
  for (const c of list) {
    const k: Case = {
      id: c.id, unitId: UNIT, title: c.title, fir: c.fir, ps: c.ps, crimeHead: c.crime_head, status: c.status as Case['status'], severity: c.severity as Severity | undefined,
      description: c.description, complainantRef: c.complainant_ref || '', crossCase: true, instructions: c.instructions || '', thresholds: { ...DEFAULT_THRESHOLDS },
      nextSteps: [], datasetVersion: 0, dismissedSuggestions: [], createdAt: at(c.created), createdBy: c.lead || me,
      members: c.members.map(([officerId, caseRole]) => ({ officerId, caseRole: caseRole as Case['members'][number]['caseRole'], addedAt: at(c.created), addedBy: c.lead || me })),
      ...(c.handover ? { handover: { at: at(c.handover.at), label: c.handover.label, site: c.handover.site } } : {}),
    };
    db.cases.push(k);
    if (c.authority) db.authorities.push({ id: c.authority.id, caseId: c.id, kind: c.authority.kind, ref: c.authority.ref, date: at(c.authority.date), authorisedBy: c.authority.authorised_by,
      scope: { numbers: c.subjects.map((s) => s[1]), from: at(c.authority.from), to: at(c.authority.to), types: c.authority.types }, purpose: c.authority.purpose, docName: '', addedBy: c.lead || me,
      addedAt: at(c.authority.date), history: [], comments: [] });
    for (const [letter, number, label, role] of c.subjects) db.subjects.push({ caseId: c.id, letter, number, label, role: role as 'subject', addedAt: at(c.created), labelHistory: [] });
  }
}
