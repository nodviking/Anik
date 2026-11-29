// Route inventory, PDF Chapter 7. 101 routes; access lists are binding (Part 7 of the build prompt).

export type Layout = 'access' | 'global' | 'case' | 'account' | 'admin' | 'print' | 'system';
export interface RouteDef { id: string; title: string; path: string; roles: 'restricted' | 'all' | 'public'; layout: Layout; nav?: string; file: string }

const ALL = 'all' as const;
const PUB = 'public' as const;
// Which roles may open a restricted route is decided on the unit server (backend/app/auth/routes.py); the page only
// receives the route IDs the signed-in officer may open (src/routeAccess.ts).
const R = 'restricted' as const;

export const ROUTES: RouteDef[] = [
  { id: 'A1', title: 'Sign in', path: '/login', roles: PUB, layout: 'access', file: 'A1-sign-in' },
  { id: 'A2', title: 'Second factor', path: '/login/verify', roles: PUB, layout: 'access', file: 'A2-second-factor' },
  { id: 'A3', title: 'Choose working unit', path: '/login/unit', roles: ALL, layout: 'access', file: 'A3-choose-unit' },
  { id: 'A4', title: 'Screen locked', path: '/session/locked', roles: ALL, layout: 'access', file: 'A4-screen-locked' },
  { id: 'A5', title: 'Access help', path: '/access-help', roles: PUB, layout: 'access', file: 'A5-access-help' },
  { id: 'A6', title: 'Signed out', path: '/logout', roles: PUB, layout: 'access', file: 'A6-signed-out' },

  { id: 'B1', title: 'Home', path: '/home', roles: ALL, layout: 'global', nav: 'dashboard', file: 'B1-dashboard' },
  { id: 'B4', title: 'Global search', path: '/search', roles: ALL, layout: 'global', nav: 'search', file: 'B4-global-search' },
  { id: 'B5', title: 'My profile', path: '/account/profile', roles: ALL, layout: 'account', nav: 'profile', file: 'B5-my-profile' },
  { id: 'B6', title: 'Sign-in and security', path: '/account/security', roles: ALL, layout: 'account', nav: 'security', file: 'B6-sign-in-security' },
  { id: 'B7', title: 'Preferences', path: '/account/preferences', roles: ALL, layout: 'account', nav: 'preferences', file: 'B7-preferences' },
  { id: 'B8', title: 'Help centre', path: '/help', roles: ALL, layout: 'account', nav: 'help', file: 'B8-help-centre' },
  { id: 'B10', title: 'Keyboard shortcuts', path: '/help/shortcuts', roles: ALL, layout: 'account', nav: 'shortcuts', file: 'B10-keyboard-shortcuts' },
  { id: 'B9', title: 'Help article', path: '/help/:articleId', roles: ALL, layout: 'account', nav: 'help', file: 'B9-help-article' },

  { id: 'C1', title: 'Case list', path: '/cases', roles: R, layout: 'global', nav: 'cases', file: 'C1-case-list' },
  { id: 'C2', title: 'New case', path: '/cases/new', roles: R, layout: 'global', nav: 'cases', file: 'C2-new-case' },
  { id: 'C3', title: 'Case overview', path: '/cases/:caseId', roles: R, layout: 'case', nav: 'overview', file: 'C3-case-overview' },

  { id: 'D1', title: 'Evidence files', path: '/cases/:caseId/evidence', roles: R, layout: 'case', nav: 'evidence', file: 'D1-evidence-files' },
  { id: 'D2', title: 'Add evidence files', path: '/cases/:caseId/evidence/upload', roles: R, layout: 'case', nav: 'evidence', file: 'D2-add-evidence' },
  { id: 'D3', title: 'File detail and chain of custody', path: '/cases/:caseId/evidence/:fileId', roles: R, layout: 'case', nav: 'evidence', file: 'D3-file-detail' },
  { id: 'D4', title: 'Column mapping', path: '/cases/:caseId/evidence/:fileId/mapping', roles: R, layout: 'case', nav: 'evidence', file: 'D4-column-mapping' },
  { id: 'D7', title: 'Certificate details draft', path: '/cases/:caseId/evidence/:fileId/certificate', roles: R, layout: 'case', nav: 'evidence', file: 'D7-certificate-draft' },

  { id: 'E1', title: 'Records explorer', path: '/cases/:caseId/records', roles: R, layout: 'case', nav: 'records', file: 'E1-records-explorer' },

  { id: 'F1', title: 'Analysis home', path: '/cases/:caseId/analysis', roles: R, layout: 'case', nav: 'analysis', file: 'F1-analysis-home' },
  { id: 'F5', title: 'Location and movement', path: '/cases/:caseId/analysis/location', roles: R, layout: 'case', nav: 'location', file: 'F5-location-movement' },
  { id: 'F11', title: 'Contact network', path: '/cases/:caseId/network', roles: R, layout: 'case', nav: 'network', file: 'F11-contact-network' },
  { id: 'F20', title: 'Analysis question', path: '/cases/:caseId/analysis/q/:tool', roles: R, layout: 'case', nav: 'analysis', file: 'F20-analysis-question' },
  { id: 'F21', title: 'Compare files', path: '/cases/:caseId/analysis/compare', roles: R, layout: 'case', nav: 'analysis', file: 'F21-compare-files' },
  { id: 'F22', title: 'Sequential relay', path: '/cases/:caseId/analysis/relay', roles: R, layout: 'case', nav: 'analysis', file: 'F22-relay' },
  { id: 'F23', title: 'Collective silence', path: '/cases/:caseId/analysis/silence', roles: R, layout: 'case', nav: 'analysis', file: 'F23-silence' },
  { id: 'F24', title: 'Circle overlap', path: '/cases/:caseId/analysis/overlap', roles: R, layout: 'case', nav: 'analysis', file: 'F24-overlap' },
  { id: 'F25', title: 'Territory matrix', path: '/cases/:caseId/analysis/territory', roles: R, layout: 'case', nav: 'analysis', file: 'F25-territory' },

  { id: 'G1', title: 'AI Inspector Pratap (old Ask link)', path: '/cases/:caseId/assistant', roles: R, layout: 'case', nav: 'assistant', file: 'G1-assistant-new' },
  { id: 'G2', title: 'AI Inspector Pratap', path: '/cases/:caseId/pratap', roles: R, layout: 'case', nav: 'assistant', file: 'G2-pratap' },

  { id: 'H0', title: 'All boards', path: '/boards', roles: R, layout: 'global', nav: 'boards', file: 'H0-all-boards' },
  { id: 'H1', title: 'Boards', path: '/cases/:caseId/boards', roles: R, layout: 'case', nav: 'boards', file: 'H1-boards' },
  { id: 'H2', title: 'Board editor', path: '/cases/:caseId/boards/:boardId', roles: R, layout: 'case', nav: 'boards', file: 'H2-board-editor' },
  { id: 'H3', title: 'Board versions', path: '/cases/:caseId/boards/:boardId/versions', roles: R, layout: 'case', nav: 'boards', file: 'H3-board-versions' },
  { id: 'H4', title: 'Print board', path: '/cases/:caseId/boards/:boardId/print', roles: R, layout: 'print', file: 'H4-board-print' },

  { id: 'I1', title: 'Findings', path: '/cases/:caseId/findings', roles: R, layout: 'case', nav: 'findings', file: 'I1-findings' },





  { id: 'N1', title: 'Cell towers', path: '/reference/towers', roles: R, layout: 'global', nav: 'reference', file: 'N1-cell-towers' },



  { id: 'P1', title: 'Administration overview', path: '/admin', roles: R, layout: 'admin', nav: 'overview', file: 'P1-admin-overview' },
  { id: 'P2', title: 'Users', path: '/admin/users', roles: R, layout: 'admin', nav: 'users', file: 'P2-users' },
  { id: 'P5', title: 'Roles and permissions', path: '/admin/roles', roles: R, layout: 'admin', nav: 'roles', file: 'P5-roles-permissions' },
  { id: 'P7', title: 'Retention and deletion', path: '/admin/retention', roles: R, layout: 'admin', nav: 'retention', file: 'P7-retention' },
  { id: 'P8', title: 'Audit log', path: '/admin/audit', roles: R, layout: 'admin', nav: 'audit', file: 'P8-audit-log' },
  { id: 'P10', title: 'System health and jobs', path: '/admin/system', roles: R, layout: 'admin', nav: 'system', file: 'P10-system-health' },
  { id: 'P11', title: 'Backups', path: '/admin/backups', roles: R, layout: 'admin', nav: 'backups', file: 'P11-backups' },


  { id: 'Q1', title: 'Not permitted', path: '/403', roles: ALL, layout: 'system', file: 'Q1-not-permitted' },
  { id: 'Q2', title: 'Page not found', path: '/404', roles: ALL, layout: 'system', file: 'Q2-page-not-found' },
  { id: 'Q3', title: 'Something went wrong', path: '/500', roles: ALL, layout: 'system', file: 'Q3-something-went-wrong' },
  { id: 'Q4', title: 'Maintenance', path: '/maintenance', roles: ALL, layout: 'system', file: 'Q4-maintenance' },
  { id: 'Q5', title: 'Connection lost', path: '/offline', roles: ALL, layout: 'global', nav: 'cases', file: 'Q5-connection-lost' },
];

