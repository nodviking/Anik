import { beforeEach, describe, expect, it } from 'vitest';
import {
  citesToCitations,
  citeToCitation,
  formatIstShort,
  isMarginSupportedPath,
  parseCitations,
  routeCodeFor,
  shortFileLabel,
} from './annotations';
import { annotationsLocal } from '../server/api';
import { markReady, now } from '../server/core';
import { DEFAULT_THRESHOLDS, defaultPrefs, resetDb, db } from '../server/store';
import { saveStored } from '../server/session';
import type { Role } from '../server/types';

function makeOfficer(id: string, name: string, roles: Role[]) {
  return {
    id,
    name,
    rank: roles[0],
    designation: roles[0],
    phone: '+91 98000 00001',
    email: `${id.toLowerCase()}@police.gov.in`,
    postings: [{ unitId: 'U-1', roles }],
    mfa: [],
    prefs: defaultPrefs(),
    failed: [],
    mfaFails: 0,
    history: [],
    signature: name,
  };
}

function signInAs(officerId: string) {
  saveStored({ sid: `S-${officerId}`, officerId, unitId: 'U-1', mfa: true, createdAt: now() });
}

describe('annotations client helpers', () => {
  it('maps Analyse and Records routes to route codes', () => {
    expect(routeCodeFor('/cases/CR-2026-0301/analysis')).toBe('F1');
    expect(routeCodeFor('/cases/CR-2026-0301/network')).toBe('F11');
    expect(routeCodeFor('/cases/CR-2026-0301/analysis/location')).toBe('F5');
    expect(routeCodeFor('/cases/CR-2026-0301/analysis/relay')).toBe('F22');
    expect(routeCodeFor('/cases/CR-2026-0301/analysis/silence')).toBe('F23');
    expect(routeCodeFor('/cases/CR-2026-0301/analysis/overlap')).toBe('F24');
    expect(routeCodeFor('/cases/CR-2026-0301/analysis/territory')).toBe('F25');
    expect(routeCodeFor('/cases/CR-2026-0301/records')).toBe('E1');
    expect(isMarginSupportedPath('/cases/CR-2026-0301/network')).toBe(true);
    expect(isMarginSupportedPath('/cases/CR-2026-0301/analysis/location')).toBe(true);
    expect(isMarginSupportedPath('/cases/CR-2026-0301/records')).toBe(true);
    expect(isMarginSupportedPath('/cases/CR-2026-0301/findings')).toBe(false);
  });

  it('deduplicates citations, parses serialized JSON safely, and formats IST', () => {
    expect(citeToCitation(null)).toBeNull();
    const list = citesToCitations([
      { file_id: 'F-0001', line: 147 },
      { file_id: 'F-0001', line: 147 },
      { file_id: 'F-0002', line: 19 },
    ]);
    expect(list).toEqual([
      { fileId: 'F-0001', row: 147 },
      { fileId: 'F-0002', row: 19 },
    ]);
    expect(parseCitations(JSON.stringify(list))).toEqual(list);
    expect(parseCitations('invalid-json')).toEqual([]);
    expect(shortFileLabel('CR-2026-0301-F0001-demo', { 'CR-2026-0301-F0001-demo': 'CDR_S1.csv' })).toBe('CDR_S1.csv');
    expect(shortFileLabel('CR-2026-0301-F0001-demo')).toBe('F0001');
    expect(formatIstShort('2026-03-15T14:22:10+05:30')).toBe('15-03-2026 14:22 IST');
  });
});

describe('annotationsLocal standalone fallback store & RBAC', () => {
  beforeEach(() => {
    markReady();
    if (typeof localStorage !== 'undefined') localStorage.clear();
    resetDb();
    db.officers = [
      makeOfficer('IO-1', 'Insp. R. Sharma', ['IO']),
      makeOfficer('AN-1', 'HC Pooja Meena', ['AN']),
      makeOfficer('SV-1', 'ACP Sunita', ['SV']),
      makeOfficer('RV-1', 'Sh. Bhatia', ['RV']),
      makeOfficer('AU-1', 'Auditor', ['AU']),
      makeOfficer('AD-1', 'Admin', ['AD']),
    ];
    db.cases = [
      {
        id: 'CR-2026-0301',
        unitId: 'U-1',
        title: 'Test Fraud Case',
        fir: '01/2026',
        ps: 'Cyber PS',
        crimeHead: 'Online financial fraud',
        description: '',
        complainantRef: '',
        status: 'Active',
        createdAt: 1000,
        createdBy: 'IO-1',
        members: [
          { officerId: 'IO-1', caseRole: 'Lead IO', addedAt: 1000, addedBy: 'IO-1' },
          { officerId: 'AN-1', caseRole: 'Analyst', addedAt: 1000, addedBy: 'IO-1' },
          { officerId: 'RV-1', caseRole: 'Reviewer', addedAt: 1000, addedBy: 'IO-1' },
          { officerId: 'AU-1', caseRole: 'Reviewer', addedAt: 1000, addedBy: 'IO-1' },
        ],
        crossCase: false,
        instructions: '',
        thresholds: { ...DEFAULT_THRESHOLDS },
        nextSteps: [],
        datasetVersion: 1,
        dismissedSuggestions: [],
      },
    ];
  });

  it('enforces IO/AN write, SV/RV read, and blocks AU/AD with 403', async () => {
    signInAs('IO-1');
    const created = await annotationsLocal.create('CR-2026-0301', {
      routeCode: 'F11',
      routeUrl: '/cases/CR-2026-0301/network',
      targetAnchor: {
        kind: 'row',
        selectorKey: 'common:9772650381',
        label: '9772650381 · 97 calls',
        citations: [{ fileId: 'F-0001', row: 147 }],
      },
      tag: 'Verify link',
      noteText: 'Check why S1 called 3 mins before Vaishali Nagar handover',
      showLeaderLine: true,
    });
    expect(created.id.startsWith('ann_')).toBe(true);
    expect(created.staleDataset).toBe(false);

    // AN can read and create own note, but cannot edit IO-1's note
    signInAs('AN-1');
    const anList = await annotationsLocal.list('CR-2026-0301');
    expect(anList.canWrite).toBe(true);
    expect(anList.annotations).toHaveLength(1);
    await expect(annotationsLocal.update('CR-2026-0301', created.id, { noteText: 'nope' })).rejects.toMatchObject({ status: 403 });

    // RV read-only
    signInAs('RV-1');
    const rvList = await annotationsLocal.list('CR-2026-0301');
    expect(rvList.canWrite).toBe(false);
    await expect(
      annotationsLocal.create('CR-2026-0301', {
        routeCode: 'F1',
        routeUrl: '/cases/CR-2026-0301/analysis',
        targetAnchor: { kind: 'row', selectorKey: 'x', label: 'x', citations: [] },
        noteText: 'rv blocked',
        showLeaderLine: false,
      }),
    ).rejects.toMatchObject({ status: 403 });

    // AU and AD strictly blocked
    for (const blocked of ['AU-1', 'AD-1']) {
      signInAs(blocked);
      await expect(annotationsLocal.list('CR-2026-0301')).rejects.toMatchObject({ status: 403 });
      await expect(
        annotationsLocal.create('CR-2026-0301', {
          routeCode: 'F1',
          routeUrl: '/cases/CR-2026-0301/analysis',
          targetAnchor: { kind: 'row', selectorKey: 'x', label: 'x', citations: [] },
          noteText: 'blocked',
          showLeaderLine: false,
        }),
      ).rejects.toMatchObject({ status: 403 });
    }
  });

  it('flags staleDataset when datasetVersion increments and promotes to H2 board & I1 finding', async () => {
    signInAs('IO-1');
    const created = await annotationsLocal.create('CR-2026-0301', {
      routeCode: 'F2',
      routeUrl: '/cases/CR-2026-0301/analysis/q/contacts',
      targetAnchor: {
        kind: 'row',
        selectorKey: 'contact:all:+919772650381',
        label: '+91 97726 50381 · 97 calls',
        citations: [{ fileId: 'F-0001', row: 147 }],
      },
      tag: 'Device swap',
      noteText: 'IMEI swap observed near handover',
      showLeaderLine: true,
    });

    const boardRes = await annotationsLocal.promote('CR-2026-0301', created.id, 'board');
    expect(boardRes.target).toBe('board');
    expect(db.boards).toHaveLength(1);
    expect(db.boards[0].state.cards[0].kind).toBe('note');
    expect(db.boards[0].state.cards[0].citations).toEqual([{ fileId: 'F-0001', row: 147 }]);

    const findingRes = await annotationsLocal.promote('CR-2026-0301', created.id, 'finding');
    expect(findingRes.target).toBe('finding');
    expect(db.findings).toHaveLength(1);
    expect(db.findings[0].status).toBe('Unverified');
    expect(db.findings[0].observation).toBe(true);
    expect(db.findings[0].citations).toEqual([{ fileId: 'F-0001', row: 147 }]);

    db.cases[0].datasetVersion = 2;
    const after = await annotationsLocal.list('CR-2026-0301');
    expect(after.datasetVersion).toBe(2);
    expect(after.annotations[0].staleDataset).toBe(true);
    expect(db.audit.some((e) => e.event === 'annotation.promoted')).toBe(true);
  });
});
