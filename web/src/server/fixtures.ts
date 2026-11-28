// Training and test fixtures: officers, example cases with their legal authorities, and the people of the records check.
// Imported only by the training seed (loaded when ANIK_TRAINING_MODE is on) and by tests, never by production code,
// so a production build carries none of it. No passwords: sign-in is checked on the unit server.
import { DEFAULT_THRESHOLDS, defaultPrefs, UNIT, UNIT2, type DB } from './store';
import { ist } from '../lib/format';
import type { Authority, Case, Officer, RecordsCheckPerson } from './types';

function officer(id: string, name: string, rank: string, designation: string, postings: Officer['postings'], extra: Partial<Officer> = {}): Officer {
  return {
    id, name, rank, designation, phone: '+91 141 2600 ' + id.slice(-3), email: id.toLowerCase() + '@police.unit.local', postings,
    mfa: [{ id: 'D-' + id.slice(-4), kind: rank === 'ACP' || id === 'RJ-CYB-2690' || rank === 'DSP' ? 'Security key' : 'Authenticator app', name: 'Issued device', addedAt: ist(2026, 1, 12) }],
    prefs: defaultPrefs(), failed: [], mfaFails: 0, history: [], signature: `${rank} ${name.replace(/^\S+ /, '')}\n${designation}`, ...extra,
  };
}

export function trainingOfficers(): Officer[] {
  const officers: Officer[] = [
    officer('RJ-CYB-2231', 'Insp. Rajveer Shekhawat', 'Inspector', 'SHO, Cyber PS Jaipur', [{ unitId: UNIT, roles: ['IO'] }, { unitId: UNIT2, roles: ['IO'], readOnly: true }]),
    officer('RJ-CYB-2417', 'SI M. Choudhary', 'Sub-Inspector', 'Cyber PS Jaipur', [{ unitId: UNIT, roles: ['IO'] }]),
    officer('RJ-CYB-3058', 'HC Pooja Meena', 'Head Constable', 'Analyst, Cyber Cell Jaipur', [{ unitId: UNIT, roles: ['AN'] }]),
    officer('RJ-CYB-1102', 'ACP Sunita Meena', 'ACP', 'ACP Cyber, Jaipur', [{ unitId: UNIT, roles: ['SV'] }]),
    officer('RJ-CYB-1187', 'DSP Arvind Singh', 'DSP', 'DSP Cyber, Jaipur Range', [{ unitId: UNIT, roles: ['SV'] }]),
    officer('RJ-CYB-2690', 'SI Amit Rathore', 'Sub-Inspector', 'Unit IT officer', [{ unitId: UNIT, roles: ['AD'] }]),
    officer('RJ-CYB-2290', 'Insp. Kavita Sharma', 'Inspector', 'Cyber PS Jaipur', [{ unitId: UNIT, roles: ['IO'] }]),
    officer('RJ-LGL-0412', 'Sh. R. K. Bhatia', 'APP', 'Assistant Public Prosecutor, Jaipur', [{ unitId: UNIT, roles: ['RV'] }]),
    officer('RJ-AUD-0207', 'Insp. Vikram Joshi', 'Inspector', 'State security cell, internal audit', [{ unitId: UNIT, roles: ['AU'] }]),
    officer('RJ-CYB-3311', 'Const. Deepak Saini', 'Constable', 'Cyber PS Jaipur', [{ unitId: UNIT, roles: ['AN'] }], { lastSignIn: ist(2026, 9, 2), firstDay: true }),
  ];
  officers[0].lastSignIn = ist(2026, 11, 25, 18, 4);
  return officers;
}

export function trainingCases(): { cases: Case[]; authorities: Authority[] } {
  const baseCase = (c: Partial<Case> & Pick<Case, 'id' | 'title' | 'fir' | 'crimeHead' | 'status' | 'createdAt' | 'createdBy' | 'members'>): Case => ({
    unitId: UNIT, ps: 'Cyber PS Jaipur', description: '', complainantRef: '', crossCase: true, instructions: '', thresholds: { ...DEFAULT_THRESHOLDS },
    nextSteps: [], datasetVersion: 0, dismissedSuggestions: [], ...c,
  });

  const cases: Case[] = [
    baseCase({
      id: 'CR-2026-0142', severity: 'S2', title: 'Online investment fraud, Jaipur', fir: '0142/2026', crimeHead: 'Online financial fraud', status: 'Active',
      description: 'Complainant reports transferring money to an online trading scheme promoted through phone calls and a messaging group. Three numbers given in the complaint are under examination.',
      complainantRef: 'Complaint 3381/2026, Cyber PS Jaipur', createdAt: ist(2026, 11, 2, 11, 5), createdBy: 'RJ-CYB-2231',
      instructions: 'Treat night as 22:00 to 06:00. Focus on contact between the three subjects and the number +91 98293 01930. Label subjects as alleged.',
      playbookId: 'online-financial-fraud', playbookVersion: 3, retentionDate: undefined,
      members: [
        { officerId: 'RJ-CYB-2231', caseRole: 'Lead IO', addedAt: ist(2026, 11, 2, 11, 5), addedBy: 'RJ-CYB-2231', lastOpened: ist(2026, 11, 25, 17, 52) },
        { officerId: 'RJ-CYB-2417', caseRole: 'Co-investigator', addedAt: ist(2026, 11, 2, 11, 8), addedBy: 'RJ-CYB-2231', lastOpened: ist(2026, 11, 25, 16, 10) },
        { officerId: 'RJ-CYB-3058', caseRole: 'Analyst', addedAt: ist(2026, 11, 2, 11, 9), addedBy: 'RJ-CYB-2231', lastOpened: ist(2026, 11, 26, 9, 40) },
        { officerId: 'RJ-LGL-0412', caseRole: 'Reviewer', addedAt: ist(2026, 11, 18, 15, 0), addedBy: 'RJ-CYB-2231', lastOpened: ist(2026, 11, 24, 12, 30) },
      ],
      purposeConfirmed: { by: 'RJ-CYB-2231', at: ist(2026, 11, 2, 11, 7) },
    }),
    baseCase({
      id: 'CR-2026-0131', severity: 'S2', title: 'Extortion calls, Kota', fir: '0131/2026', crimeHead: 'Extortion', status: 'Active', createdAt: ist(2026, 10, 9, 12, 0), createdBy: 'RJ-CYB-2290',
      description: 'Extortion calls received by a Kota trader, case registered at Cyber PS Jaipur on transfer.',
      members: [
        { officerId: 'RJ-CYB-2290', caseRole: 'Lead IO', addedAt: ist(2026, 10, 9, 12, 0), addedBy: 'RJ-CYB-2290', lastOpened: ist(2026, 11, 24, 11, 0) },
        { officerId: 'RJ-CYB-3058', caseRole: 'Analyst', addedAt: ist(2026, 10, 9, 12, 5), addedBy: 'RJ-CYB-2290', lastOpened: ist(2026, 11, 20, 11, 0) },
      ],
      purposeConfirmed: { by: 'RJ-CYB-2290', at: ist(2026, 10, 9, 12, 1) },
    }),
    baseCase({
      id: 'CR-2025-0877', severity: 'S3', title: 'Loan app harassment, Jaipur', fir: '0877/2025', crimeHead: 'Online financial fraud', status: 'Closed', createdAt: ist(2025, 7, 14, 10, 0), createdBy: 'RJ-CYB-2231',
      closedAt: ist(2026, 2, 27, 16, 30), closureReason: 'Charge sheet filed; final report issued RP-01.', retentionDate: ist(2027, 2, 27),
      description: 'Harassment calls from recovery agents of an unregistered loan application.',
      members: [{ officerId: 'RJ-CYB-2231', caseRole: 'Lead IO', addedAt: ist(2025, 7, 14, 10, 0), addedBy: 'RJ-CYB-2231', lastOpened: ist(2026, 2, 27, 16, 30) }],
      purposeConfirmed: { by: 'RJ-CYB-2231', at: ist(2025, 7, 14, 10, 1) },
    }),
    baseCase({
      id: 'CR-2026-0098', severity: 'S3', title: 'SIM swap fraud, Ajmer Road', fir: '0098/2026', crimeHead: 'Identity theft', status: 'Under review', createdAt: ist(2026, 7, 19, 15, 0), createdBy: 'RJ-CYB-2417',
      description: 'Duplicate SIM issued without the subscriber present; bank OTPs intercepted.',
      members: [
        { officerId: 'RJ-CYB-2417', caseRole: 'Lead IO', addedAt: ist(2026, 7, 19, 15, 0), addedBy: 'RJ-CYB-2417', lastOpened: ist(2026, 11, 14, 11, 0) },
        { officerId: 'RJ-CYB-2231', caseRole: 'Co-investigator', addedAt: ist(2026, 7, 20, 10, 0), addedBy: 'RJ-CYB-2417', lastOpened: ist(2026, 10, 30, 12, 0) },
      ],
      purposeConfirmed: { by: 'RJ-CYB-2417', at: ist(2026, 7, 19, 15, 2) },
    }),
    baseCase({
      id: 'CR-2026-0160', severity: 'S1', title: 'Sextortion through video calls, Sodala', fir: '0160/2026', crimeHead: 'Sextortion', status: 'Active', createdAt: ist(2026, 11, 21, 13, 0), createdBy: 'RJ-CYB-2231',
      crossCase: false, description: 'Victim is a minor. Cross-case matching switched off.',
      members: [{ officerId: 'RJ-CYB-2231', caseRole: 'Lead IO', addedAt: ist(2026, 11, 21, 13, 0), addedBy: 'RJ-CYB-2231', lastOpened: ist(2026, 11, 24, 10, 0) }],
      purposeConfirmed: { by: 'RJ-CYB-2231', at: ist(2026, 11, 21, 13, 2) },
    }),
  ];

  const authorities: Authority[] = [
    {
      id: 'LA-01', caseId: 'CR-2026-0142', kind: 'Requisition under authority of DCP', ref: 'REQ/CYB/2026/118', date: ist(2026, 11, 2), authorisedBy: 'DCP Cyber, Jaipur',
      scope: { numbers: ['+919829110210', '+919414441044', '+918003027302'], from: ist(2026, 9, 1), to: ist(2026, 10, 31, 23, 59, 59), types: ['CDR', 'IPDR', 'Tower list'] },
      purpose: 'Investigation of FIR 0142/2026 (online investment fraud). Records of three numbers named in the complaint.', docName: 'REQ-CYB-2026-118.pdf',
      addedBy: 'RJ-CYB-2231', addedAt: ist(2026, 11, 2, 11, 6), history: [], comments: [],
    },
    {
      id: 'LA-05', caseId: 'CR-2026-0142', kind: 'Requisition under authority of DCP', ref: 'REQ/CYB/2026/131', date: ist(2026, 11, 16), authorisedBy: 'DCP Cyber, Jaipur',
      scope: { numbers: ['+919829110210', '+919649071144', '+917340118822'], from: ist(2026, 9, 1), to: ist(2026, 10, 31, 23, 59, 59), types: ['CDR', 'IPDR'] },
      purpose: 'Second requisition: records of two numbers seen near the subjects, IPDR of A, and subscribers behind 49.36.112.12 named in platform replies.', docName: 'REQ-CYB-2026-131.pdf',
      addedBy: 'RJ-CYB-2231', addedAt: ist(2026, 11, 16, 15, 40), history: [], comments: [],
    },
    {
      id: 'LA-02', caseId: 'CR-2026-0131', kind: 'Requisition under authority of DCP', ref: 'REQ/CYB/2026/104', date: ist(2026, 10, 10), authorisedBy: 'DCP Cyber, Jaipur',
      scope: { numbers: ['+919784531131'], from: ist(2026, 8, 10), to: ist(2026, 9, 30, 23, 59, 59), types: ['CDR'] }, purpose: 'Investigation of FIR 0131/2026.', docName: 'REQ-CYB-2026-104.pdf',
      addedBy: 'RJ-CYB-2290', addedAt: ist(2026, 10, 9, 12, 1), history: [], comments: [],
    },
    {
      id: 'LA-03', caseId: 'CR-2025-0877', kind: 'Requisition under authority of DCP', ref: 'REQ/CYB/2025/301', date: ist(2025, 7, 15), authorisedBy: 'DCP Cyber, Jaipur',
      scope: { numbers: ['+917023308877'], from: ist(2025, 6, 1), to: ist(2025, 7, 15, 23, 59, 59), types: ['CDR'] }, purpose: 'Investigation of FIR 0877/2025.', docName: 'REQ-CYB-2025-301.pdf',
      addedBy: 'RJ-CYB-2231', addedAt: ist(2025, 7, 15, 10, 0), history: [], comments: [],
    },
  ];

  return { cases, authorities };
}

export function trainingPersons(): RecordsCheckPerson[] {
  const persons: RecordsCheckPerson[] = [
    { id: 'P-501', name: 'Imran Qureshi', alias: 'Imran Bhai', father: 'Salim Qureshi', dob: '11-04-1989', district: 'Jaipur', numbers: ['+919829301930'], records: [
      { ref: 'FIR 0412/2019', ps: 'PS Ramganj, Jaipur', section: 'Cheating (old code)', year: 2019, status: 'Acquitted' },
      { ref: 'FIR 0088/2026', ps: 'PS Kotwali, Kota', section: 'Extortion', year: 2026, status: 'Under investigation' },
    ] },
    { id: 'P-502', name: 'Imran Qureshi', father: 'Rashid Qureshi', dob: '02-12-1996', district: 'Tonk', numbers: ['+919660012345'], records: [{ ref: 'FIR 0211/2022', ps: 'PS Kotwali, Tonk', section: 'Theft', year: 2022, status: 'Closed, final report' }] },
    { id: 'P-503', name: 'Sunil Bairwa', father: 'Ramesh Bairwa', dob: '17-08-1992', district: 'Jaipur', numbers: ['+919001552855'], records: [{ ref: 'FIR 0391/2021', ps: 'PS Sanganer, Jaipur', section: 'Online fraud', year: 2021, status: 'Charge sheet filed' }] },
    { id: 'P-504', name: 'Karan Mehra', father: 'Vijay Mehra', dob: '05-01-1999', district: 'Ajmer', numbers: [], records: [{ ref: 'FIR 0155/2024', ps: 'PS Civil Lines, Ajmer', section: 'Identity theft', year: 2024, status: 'Under investigation' }] },
  ];
  return persons;
}

/** Fills the collections a training or test run starts from. Officers only when the unit server did not provide them. */
export function loadTrainingFixtures(db: DB, opts: { officers?: boolean } = {}) {
  if (opts.officers ?? db.officers.length === 0) db.officers = trainingOfficers();
  const t = trainingCases();
  db.cases = t.cases; db.authorities = t.authorities; db.persons = trainingPersons();
}
