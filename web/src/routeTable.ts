// Route inventory, PDF Chapter 7. 101 routes; access lists are binding (Part 7 of the build prompt).
import type { Role } from './server/types';

export type Layout = 'access' | 'global' | 'case' | 'account' | 'admin' | 'print' | 'system';
export interface RouteDef { id: string; title: string; path: string; roles: Role[] | 'all' | 'public'; layout: Layout; nav?: string; file: string }

const ALL = 'all' as const;
const PUB = 'public' as const;
const IAS_RA: Role[] = ['IO', 'AN', 'SV', 'RV', 'AU'];
const IAS_R: Role[] = ['IO', 'AN', 'SV', 'RV'];

export const ROUTES: RouteDef[] = [
  { id: 'A1', title: 'Sign in', path: '/login', roles: PUB, layout: 'access', file: 'A1-sign-in' },
  { id: 'A2', title: 'Second factor', path: '/login/verify', roles: PUB, layout: 'access', file: 'A2-second-factor' },
  { id: 'A3', title: 'Choose working unit', path: '/login/unit', roles: ALL, layout: 'access', file: 'A3-choose-unit' },
  { id: 'A4', title: 'Screen locked', path: '/session/locked', roles: ALL, layout: 'access', file: 'A4-screen-locked' },
  { id: 'A5', title: 'Access help', path: '/access-help', roles: PUB, layout: 'access', file: 'A5-access-help' },
  { id: 'A6', title: 'Signed out', path: '/logout', roles: PUB, layout: 'access', file: 'A6-signed-out' },

  { id: 'B1', title: 'Home', path: '/home', roles: ALL, layout: 'global', nav: 'dashboard', file: 'B1-dashboard' },
  { id: 'B1d', title: 'Home', path: '/dashboard', roles: ALL, layout: 'global', nav: 'dashboard', file: 'B1-dashboard' },
  { id: 'B2', title: 'Inbox', path: '/inbox', roles: ALL, layout: 'global', nav: 'inbox', file: 'B2-inbox' },
  { id: 'B3', title: 'My tasks', path: '/tasks', roles: ALL, layout: 'global', nav: 'tasks', file: 'B3-my-tasks' },
  { id: 'B4', title: 'Global search', path: '/search', roles: ALL, layout: 'global', nav: 'search', file: 'B4-global-search' },
  { id: 'B5', title: 'My profile', path: '/account/profile', roles: ALL, layout: 'account', nav: 'profile', file: 'B5-my-profile' },
  { id: 'B6', title: 'Sign-in and security', path: '/account/security', roles: ALL, layout: 'account', nav: 'security', file: 'B6-sign-in-security' },
  { id: 'B7', title: 'Preferences', path: '/account/preferences', roles: ALL, layout: 'account', nav: 'preferences', file: 'B7-preferences' },
  { id: 'B8', title: 'Help centre', path: '/help', roles: ALL, layout: 'account', nav: 'help', file: 'B8-help-centre' },
  { id: 'S1', title: 'Security', path: '/security', roles: ALL, layout: 'global', nav: 'security', file: 'S1-security' },
  { id: 'B10', title: 'Keyboard shortcuts', path: '/help/shortcuts', roles: ALL, layout: 'account', nav: 'shortcuts', file: 'B10-keyboard-shortcuts' },
  { id: 'B9', title: 'Help article', path: '/help/:articleId', roles: ALL, layout: 'account', nav: 'help', file: 'B9-help-article' },

  { id: 'C1', title: 'Case list', path: '/cases', roles: IAS_RA, layout: 'global', nav: 'cases', file: 'C1-case-list' },
  { id: 'C2', title: 'New case', path: '/cases/new', roles: ['IO', 'SV'], layout: 'global', nav: 'cases', file: 'C2-new-case' },
  { id: 'C3', title: 'Case overview', path: '/cases/:caseId', roles: IAS_RA, layout: 'case', nav: 'overview', file: 'C3-case-overview' },
  { id: 'C4', title: 'Edit case details', path: '/cases/:caseId/edit', roles: ['IO', 'SV'], layout: 'case', nav: 'overview', file: 'C4-edit-case' },
  { id: 'C5', title: 'Legal authority and scope', path: '/cases/:caseId/legal', roles: ['IO', 'SV', 'RV', 'AU'], layout: 'case', nav: 'legal', file: 'C5-legal-authority' },
  { id: 'C6', title: 'Case members', path: '/cases/:caseId/members', roles: ['IO', 'SV', 'AU'], layout: 'case', nav: 'members', file: 'C6-case-members' },
  { id: 'C7', title: 'Linked cases', path: '/cases/:caseId/linked', roles: ['IO', 'AN', 'SV'], layout: 'case', nav: 'linked', file: 'C7-linked-cases' },
  { id: 'C8', title: 'Case notes', path: '/cases/:caseId/notes', roles: IAS_R, layout: 'case', nav: 'notes', file: 'C8-case-notes' },
  { id: 'C9', title: 'Case tasks', path: '/cases/:caseId/tasks', roles: ['IO', 'AN', 'SV'], layout: 'case', nav: 'caseTasks', file: 'C9-case-tasks' },
  { id: 'C10', title: 'Case activity', path: '/cases/:caseId/activity', roles: ['IO', 'SV', 'RV', 'AU'], layout: 'case', nav: 'activity', file: 'C10-case-activity' },
  { id: 'C11', title: 'Case settings and closure', path: '/cases/:caseId/settings', roles: ['IO', 'SV'], layout: 'case', nav: 'settings', file: 'C11-case-settings' },

  { id: 'D1', title: 'Evidence files', path: '/cases/:caseId/evidence', roles: IAS_RA, layout: 'case', nav: 'evidence', file: 'D1-evidence-files' },
  { id: 'D2', title: 'Add evidence files', path: '/cases/:caseId/evidence/upload', roles: ['IO', 'AN'], layout: 'case', nav: 'evidence', file: 'D2-add-evidence' },
  { id: 'D3', title: 'File detail and chain of custody', path: '/cases/:caseId/evidence/:fileId', roles: IAS_RA, layout: 'case', nav: 'evidence', file: 'D3-file-detail' },
  { id: 'D4', title: 'Column mapping', path: '/cases/:caseId/evidence/:fileId/mapping', roles: ['IO', 'AN'], layout: 'case', nav: 'evidence', file: 'D4-column-mapping' },
  { id: 'D5', title: 'Data quality report', path: '/cases/:caseId/evidence/:fileId/quality', roles: IAS_R, layout: 'case', nav: 'evidence', file: 'D5-data-quality' },
  { id: 'D6', title: 'Rows as received', path: '/cases/:caseId/evidence/:fileId/preview', roles: IAS_RA, layout: 'case', nav: 'evidence', file: 'D6-rows-as-received' },
  { id: 'D7', title: 'Certificate details draft', path: '/cases/:caseId/evidence/:fileId/certificate', roles: ['IO', 'SV', 'RV'], layout: 'case', nav: 'evidence', file: 'D7-certificate-draft' },

  { id: 'E1', title: 'Records explorer', path: '/cases/:caseId/records', roles: IAS_R, layout: 'case', nav: 'records', file: 'E1-records-explorer' },
  { id: 'E3', title: 'Saved view', path: '/cases/:caseId/records/views/:viewId', roles: IAS_R, layout: 'case', nav: 'records', file: 'E3-saved-view' },
  { id: 'E2', title: 'Record detail', path: '/cases/:caseId/records/:recordId', roles: IAS_RA, layout: 'case', nav: 'records', file: 'E2-record-detail' },
  { id: 'E4', title: 'Subjects', path: '/cases/:caseId/subjects', roles: IAS_R, layout: 'case', nav: 'subjects', file: 'E4-subjects' },
  { id: 'E5', title: 'Subject profile', path: '/cases/:caseId/subjects/:subjectId', roles: IAS_R, layout: 'case', nav: 'subjects', file: 'E5-subject-profile' },
  { id: 'E6', title: 'Number in case', path: '/cases/:caseId/numbers/:msisdn', roles: IAS_R, layout: 'case', nav: 'records', file: 'E6-number-in-case' },
  { id: 'E7', title: 'Device in case', path: '/cases/:caseId/devices/:imei', roles: IAS_R, layout: 'case', nav: 'devices', file: 'E7-device-in-case' },

  { id: 'F1', title: 'Analysis home', path: '/cases/:caseId/analysis', roles: IAS_R, layout: 'case', nav: 'analysis', file: 'F1-analysis-home' },
  { id: 'F2', title: 'Contact frequency', path: '/cases/:caseId/analysis/contacts', roles: IAS_R, layout: 'case', nav: 'contacts', file: 'F2-contact-frequency' },
  { id: 'F3', title: 'Common numbers', path: '/cases/:caseId/analysis/common', roles: IAS_R, layout: 'case', nav: 'common', file: 'F3-common-numbers' },
  { id: 'F4', title: 'Activity timeline', path: '/cases/:caseId/analysis/timeline', roles: IAS_R, layout: 'case', nav: 'timeline', file: 'F4-activity-timeline' },
  { id: 'F5', title: 'Location and movement', path: '/cases/:caseId/analysis/location', roles: IAS_R, layout: 'case', nav: 'location', file: 'F5-location-movement' },
  { id: 'F6', title: 'Co-location', path: '/cases/:caseId/analysis/colocation', roles: IAS_R, layout: 'case', nav: 'colocation', file: 'F6-colocation' },
  { id: 'F7', title: 'Handset and SIM changes', path: '/cases/:caseId/analysis/devices', roles: IAS_R, layout: 'case', nav: 'devices', file: 'F7-handset-sim-changes' },
  { id: 'F8', title: 'IPDR sessions and IP attribution', path: '/cases/:caseId/analysis/ipdr', roles: IAS_R, layout: 'case', nav: 'ipdr', file: 'F8-ipdr-sessions' },
  { id: 'F9', title: 'Patterns and anomalies', path: '/cases/:caseId/analysis/patterns', roles: IAS_R, layout: 'case', nav: 'patterns', file: 'F9-patterns' },
  { id: 'F10', title: 'Tower in case', path: '/cases/:caseId/analysis/towers/:cellId', roles: IAS_R, layout: 'case', nav: 'location', file: 'F10-tower-in-case' },
  { id: 'F11', title: 'Contact network', path: '/cases/:caseId/network', roles: IAS_R, layout: 'case', nav: 'network', file: 'F11-contact-network' },
  { id: 'F19', title: 'Tower dumps', path: '/cases/:caseId/analysis/dumps', roles: IAS_R, layout: 'case', file: 'F19-tower-dumps' },
  { id: 'D8', title: 'Data quality', path: '/cases/:caseId/quality', roles: IAS_R, layout: 'case', file: 'D8-case-quality' },
  { id: 'F12', title: 'CGNAT resolver', path: '/cases/:caseId/analysis/cgnat', roles: IAS_R, layout: 'case', file: 'F12-cgnat-resolver' },
  { id: 'F13', title: 'Co-travel and convoy', path: '/cases/:caseId/analysis/cotravel', roles: IAS_R, layout: 'case', file: 'F13-co-travel' },
  { id: 'F14', title: 'Silent handover', path: '/cases/:caseId/analysis/handover', roles: IAS_R, layout: 'case', file: 'F14-silent-handover' },
  { id: 'F15', title: 'Dark calls', path: '/cases/:caseId/analysis/darkcalls', roles: IAS_R, layout: 'case', file: 'F15-dark-calls' },
  { id: 'F16', title: 'Lead Hunter', path: '/cases/:caseId/analysis/leads', roles: IAS_R, layout: 'case', file: 'F16-lead-hunter' },
  { id: 'F17', title: 'Calls between subjects', path: '/cases/:caseId/analysis/direct', roles: IAS_R, layout: 'case', file: 'F17-calls-between' },
  { id: 'F18', title: 'Night activity', path: '/cases/:caseId/analysis/night', roles: IAS_R, layout: 'case', file: 'F18-night-activity' },

  { id: 'G1', title: 'Assistant: new conversation', path: '/cases/:caseId/assistant', roles: ['IO', 'AN', 'SV'], layout: 'case', nav: 'assistant', file: 'G1-assistant-new' },
  { id: 'G2', title: 'Assistant conversation', path: '/cases/:caseId/assistant/:threadId', roles: IAS_R, layout: 'case', nav: 'assistant', file: 'G2-assistant-conversation' },
  { id: 'G3', title: 'Answer evidence view', path: '/cases/:caseId/assistant/:threadId/answers/:answerId', roles: IAS_RA, layout: 'case', nav: 'assistant', file: 'G3-answer-evidence' },

  { id: 'H0', title: 'All boards', path: '/boards', roles: IAS_R, layout: 'global', file: 'H0-all-boards' },
  { id: 'H1', title: 'Boards', path: '/cases/:caseId/boards', roles: IAS_R, layout: 'case', nav: 'boards', file: 'H1-boards' },
  { id: 'H2', title: 'Board editor', path: '/cases/:caseId/boards/:boardId', roles: IAS_R, layout: 'case', nav: 'boards', file: 'H2-board-editor' },
  { id: 'H3', title: 'Board versions', path: '/cases/:caseId/boards/:boardId/versions', roles: IAS_R, layout: 'case', nav: 'boards', file: 'H3-board-versions' },
  { id: 'H4', title: 'Board print layout', path: '/cases/:caseId/boards/:boardId/print', roles: IAS_R, layout: 'print', file: 'H4-board-print' },

  { id: 'I1', title: 'Findings', path: '/cases/:caseId/findings', roles: IAS_R, layout: 'case', nav: 'findings', file: 'I1-findings' },
  { id: 'I2', title: 'Finding detail and verification', path: '/cases/:caseId/findings/:findingId', roles: IAS_R, layout: 'case', nav: 'findings', file: 'I2-finding-detail' },
  { id: 'I8', title: 'Courtroom storyboard', path: '/cases/:caseId/storyboard', roles: IAS_R, layout: 'case', file: 'I8-storyboard' },
  { id: 'I9', title: 'Section 63 pack', path: '/cases/:caseId/section63', roles: ['IO', 'SV'], layout: 'case', file: 'I9-section63' },
  { id: 'I3', title: 'Reports', path: '/cases/:caseId/reports', roles: IAS_R, layout: 'case', nav: 'reports', file: 'I3-reports' },
  { id: 'I4', title: 'New report', path: '/cases/:caseId/reports/new', roles: ['IO', 'AN'], layout: 'case', nav: 'reports', file: 'I4-new-report' },
  { id: 'I5', title: 'Report editor', path: '/cases/:caseId/reports/:reportId', roles: IAS_R, layout: 'case', nav: 'reports', file: 'I5-report-editor' },
  { id: 'I6', title: 'Report review', path: '/cases/:caseId/reports/:reportId/review', roles: ['SV', 'RV', 'IO'], layout: 'case', nav: 'reports', file: 'I6-report-review' },
  { id: 'I7', title: 'Report preview and issue', path: '/cases/:caseId/reports/:reportId/export', roles: ['IO', 'SV', 'RV'], layout: 'print', file: 'I7-report-issue' },

  { id: 'J1', title: 'Records check', path: '/records-check', roles: ['IO', 'SV'], layout: 'global', nav: 'recordsCheck', file: 'J1-records-check' },
  { id: 'J3', title: 'Records check history', path: '/records-check/history', roles: ['IO', 'SV', 'AU'], layout: 'global', nav: 'recordsCheck', file: 'J3-records-check-history' },
  { id: 'J2', title: 'Records check result', path: '/records-check/:requestId', roles: ['IO', 'SV', 'AU'], layout: 'global', nav: 'recordsCheck', file: 'J2-records-check-result' },

  { id: 'K1', title: 'Requisitions', path: '/requisitions', roles: ['IO', 'SV', 'AU'], layout: 'global', nav: 'requisitions', file: 'K1-requisitions' },
  { id: 'K2', title: 'New requisition', path: '/requisitions/new', roles: ['IO'], layout: 'global', nav: 'requisitions', file: 'K2-new-requisition' },
  { id: 'K3', title: 'Requisition detail', path: '/requisitions/:requisitionId', roles: ['IO', 'SV', 'AU'], layout: 'global', nav: 'requisitions', file: 'K3-requisition-detail' },

  { id: 'L1', title: 'Number lookup', path: '/lookup/number/:msisdn', roles: ['IO', 'AN', 'SV'], layout: 'global', nav: 'search', file: 'L1-number-lookup' },
  { id: 'L2', title: 'IMEI lookup', path: '/lookup/imei/:imei', roles: ['IO', 'AN', 'SV'], layout: 'global', nav: 'search', file: 'L2-imei-lookup' },
  { id: 'L3', title: 'IP address lookup', path: '/lookup/ip/:ip', roles: ['IO', 'AN', 'SV'], layout: 'global', nav: 'search', file: 'L3-ip-lookup' },

  { id: 'M1', title: 'Playbooks', path: '/playbooks', roles: ALL, layout: 'global', nav: 'playbooks', file: 'M1-playbooks' },
  { id: 'M2', title: 'Playbook detail', path: '/playbooks/:playbookId', roles: ALL, layout: 'global', nav: 'playbooks', file: 'M2-playbook-detail' },
  { id: 'M3', title: 'Edit playbook', path: '/playbooks/:playbookId/edit', roles: ['SV'], layout: 'global', nav: 'playbooks', file: 'M3-edit-playbook' },

  { id: 'N1', title: 'Cell towers', path: '/reference/towers', roles: ['IO', 'AN', 'SV', 'AD'], layout: 'global', nav: 'reference', file: 'N1-cell-towers' },
  { id: 'N2', title: 'Import tower list', path: '/reference/towers/import', roles: ['IO', 'AN', 'AD'], layout: 'global', nav: 'reference', file: 'N2-import-towers' },
  { id: 'N3', title: 'Operator file formats', path: '/reference/operator-formats', roles: ['IO', 'AN', 'SV', 'AD'], layout: 'global', nav: 'reference', file: 'N3-operator-formats' },
  { id: 'N4', title: 'Operator format detail', path: '/reference/operator-formats/:formatId', roles: ['IO', 'AN', 'SV', 'AD'], layout: 'global', nav: 'reference', file: 'N4-operator-format-detail' },
  { id: 'N5', title: 'IP ranges and service numbers', path: '/reference/ip-ranges', roles: ['IO', 'AN', 'SV', 'AD'], layout: 'global', nav: 'reference', file: 'N5-ip-ranges' },

  { id: 'T3', title: 'Enrichment lists', path: '/reference/enrichment', roles: ['IO', 'AN', 'SV', 'AD'], layout: 'global', nav: 'reference', file: 'T3-enrichment-lists' },

  { id: 'O1', title: 'Unit supervision', path: '/supervision', roles: ['SV'], layout: 'global', nav: 'supervision', file: 'O1-unit-supervision' },
  { id: 'T2', title: 'Unit automation', path: '/supervision/automation', roles: ['SV'], layout: 'global', nav: 'supervision', file: 'T2-unit-automation' },
  { id: 'O2', title: 'Review queue', path: '/supervision/reviews', roles: ['SV'], layout: 'global', nav: 'supervision', file: 'O2-review-queue' },

  { id: 'P1', title: 'Administration overview', path: '/admin', roles: ['AD'], layout: 'admin', nav: 'overview', file: 'P1-admin-overview' },
  { id: 'P2', title: 'Users', path: '/admin/users', roles: ['AD'], layout: 'admin', nav: 'users', file: 'P2-users' },
  { id: 'P4', title: 'Add user', path: '/admin/users/new', roles: ['AD'], layout: 'admin', nav: 'users', file: 'P4-add-user' },
  { id: 'P3', title: 'User detail', path: '/admin/users/:userId', roles: ['AD', 'AU'], layout: 'admin', nav: 'users', file: 'P3-user-detail' },
  { id: 'P5', title: 'Roles and permissions', path: '/admin/roles', roles: ['AD', 'AU'], layout: 'admin', nav: 'roles', file: 'P5-roles-permissions' },
  { id: 'P6', title: 'Units', path: '/admin/units', roles: ['AD'], layout: 'admin', nav: 'units', file: 'P6-units' },
  { id: 'P7', title: 'Retention and deletion', path: '/admin/retention', roles: ['AD', 'SV', 'AU'], layout: 'admin', nav: 'retention', file: 'P7-retention' },
  { id: 'P8', title: 'Audit log', path: '/admin/audit', roles: ['AD', 'AU'], layout: 'admin', nav: 'audit', file: 'P8-audit-log' },
  { id: 'P9', title: 'Audit chain verification', path: '/admin/audit/verify', roles: ['AD', 'AU'], layout: 'admin', nav: 'verify', file: 'P9-audit-verify' },
  { id: 'P10', title: 'System health and jobs', path: '/admin/system', roles: ['AD'], layout: 'admin', nav: 'system', file: 'P10-system-health' },
  { id: 'P12', title: 'Devices', path: '/admin/devices', roles: ['AD'], layout: 'admin', file: 'P12-devices' },
  { id: 'P11', title: 'Backups', path: '/admin/backups', roles: ['AD'], layout: 'admin', nav: 'backups', file: 'P11-backups' },

  { id: 'T1', title: 'Automatic job', path: '/automation/jobs/:jobId', roles: ['IO', 'AN', 'SV', 'RV', 'AU', 'AD'], layout: 'global', file: 'T1-automatic-job' },

  { id: 'Q1', title: 'Not permitted', path: '/403', roles: ALL, layout: 'system', file: 'Q1-not-permitted' },
  { id: 'Q2', title: 'Page not found', path: '/404', roles: ALL, layout: 'system', file: 'Q2-page-not-found' },
  { id: 'Q3', title: 'Something went wrong', path: '/500', roles: ALL, layout: 'system', file: 'Q3-something-went-wrong' },
  { id: 'Q4', title: 'Maintenance', path: '/maintenance', roles: ALL, layout: 'system', file: 'Q4-maintenance' },
  { id: 'Q5', title: 'Connection lost', path: '/offline', roles: ALL, layout: 'global', nav: 'cases', file: 'Q5-connection-lost' },
];

export const roleOk = (r: RouteDef, roles: Role[]) => r.roles === 'public' || r.roles === 'all' || r.roles.some((x) => roles.includes(x));
