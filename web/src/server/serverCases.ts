// Cases as the unit server sends them, for production builds: details, members, legal authority, subjects and, for
// roles that may read records, the operator files through the normal importer (hash, custody, parser). No synthetic
// work items: findings, boards and reports start empty, as in a real case.
import { db, DEFAULT_THRESHOLDS, UNIT } from './store';
import * as I from './ingest';
import { loadCellMaster, loadLrn } from './ps03/ingest';
import './ps03/ingest';
import { sha256Text } from '../lib/sha256';
import { nowIst } from '../lib/format';
import { at, type ServerCase, type ServerFile } from './boot';
import type { Case, Severity } from './types';

const ORDER = [/04_reference/, /02_cdr\/airtel/, /02_cdr\/jio/, /02_cdr\/vi/, /05_tower_dump/];

export async function loadServerCases(me: string, list: ServerCase[], filesOf: (id: string) => Promise<ServerFile[]>, cell: string | null, lrn: string | null) {
  if (lrn) loadLrn(lrn);
  if (cell) loadCellMaster(cell, 'cell_master.csv (unit server reference list)');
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
    if (!c.records || !c.authority) continue;
    const files = (await filesOf(c.id)).sort((a, b) => ORDER.findIndex((r) => r.test(a.path)) - ORDER.findIndex((r) => r.test(b.path)));
    let n = 0;
    for (const f of files) {
      n++;
      try {
        const file = I.receive({ caseId: c.id, name: f.name, bytes: new TextEncoder().encode(f.text), clientHash: sha256Text(f.text), officer: me, route: 'D2', fileId: `F-${String(n).padStart(4, '0')}`,
          provenance: { authorityId: c.authority.id, sender: 'Unit server', receivedOn: nowIst(), medium: 'Write-once original on the unit server' } });
        file.custody.push({ at: nowIst(), by: 'System', what: file.sha256 === f.sha256 ? 'SHA-256 matches the write-once copy on the unit server' : 'SHA-256 does not match the unit server copy', hashOk: file.sha256 === f.sha256 });
      } catch (e) { console.warn('File not imported', f.name, (e as Error).message); }
    }
  }
}
