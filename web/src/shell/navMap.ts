// One table maps every route to exactly one rail item and at most one section panel item.
// The active item is the entry whose pattern matches the longest part of the path. No other code decides what is selected.

type Entry = { re: RegExp; rail: string; panel: string | null; len: number };
const C = '/cases/(CR-[\\d-]+)';
const raw: [string, string, string | null][] = [
  // [pattern, rail id, panel item key: the row's `to` with :case for the case id]
  ['^/dashboard$', 'home', '/home'], ['^/home$', 'home', '/home'], ['^/inbox', 'home', '/inbox'], ['^/tasks', 'home', '/tasks'],
  ['^/requisitions', 'home', '/requisitions'], ['^/supervision', 'home', '/supervision'], ['^/supervision/automation', 'home', '/supervision/automation'], ['^/search', 'home', '/search'],
  ['^/records-check', 'home', '/records-check'], ['^/playbooks', 'home', '/playbooks'], ['^/lookup', 'home', '/search'],
  ['^/cases$', 'cases', '/cases'], ['^/cases/new', 'cases', '/cases'],
  [`^${C}$`, 'cases', ':case'], [`^${C}/(edit|legal|activity|members|linked|notes|tasks|settings)`, 'cases', ':case'],
  [`^${C}/evidence`, 'cases', ':case/evidence'], [`^${C}/quality`, 'cases', ':case/evidence'],
  [`^${C}/(records|subjects|numbers|devices)`, 'cases', ':case/records'],
  [`^${C}/(assistant|pratap)`, 'cases', ':case/pratap'],
  [`^${C}/(analysis|analyse|network)`, 'cases', ':case/analysis'],
  [`^${C}/analysis/location`, 'cases', ':case/analysis/location'],
  [`^${C}/analysis/towers`, 'cases', ':case/analysis/location'],
  [`^${C}/boards`, 'boards', ':case/boards'],
  [`^${C}/(findings|reports|storyboard|section63)`, 'cases', ':case/findings'],
  [`^${C}/evidence/[^/]+/certificate`, 'cases', ':case/findings'],
  ['^/boards', 'boards', '/boards'],
  ['^/account/profile', 'settings', '/account/profile'], ['^/account/security', 'settings', '/account/security'], ['^/account/preferences', 'settings', '/account/preferences'],
  ['^/admin$', 'settings', '/admin'], ['^/admin/users', 'settings', '/admin/users'], ['^/admin/roles', 'settings', '/admin/roles'], ['^/admin/units', 'settings', '/admin/units'],
  ['^/admin/devices', 'settings', '/admin/devices'], ['^/admin/retention', 'settings', '/admin/retention'], ['^/admin/audit$', 'settings', '/admin/audit'],
  ['^/admin/audit/verify', 'settings', '/admin/audit/verify'], ['^/admin/system', 'settings', '/admin/system'], ['^/admin/backups', 'settings', '/admin/backups'],
  ['^/reference/towers', 'settings', '/reference/towers'], ['^/reference/operator-formats', 'settings', '/reference/operator-formats'], ['^/reference/ip-ranges', 'settings', '/reference/ip-ranges'], ['^/reference/enrichment', 'settings', '/reference/enrichment'],
  ['^/security', 'security', null],
  ['^/help$', 'help', '/help'], ['^/help/', 'help', '/help'], ['^/help/how-location-works', 'help', '/help/how-location-works'], ['^/help/shortcuts', 'help', '/help/shortcuts'],
];
const TABLE: Entry[] = raw.map(([p, rail, panel]) => ({ re: new RegExp(p), rail, panel, len: p.length }));

export function activeNav(pathname: string, search = ''): { rail: string | null; panel: string | null } {
  let best: Entry | null = null;
  let m: RegExpMatchArray | null = null;
  // Longest matched text wins; the pattern length breaks ties (so an alternation never beats a literal path).
  for (const e of TABLE) { const x = pathname.match(e.re); if (x && (!best || x[0].length > m![0].length || (x[0].length === m![0].length && e.len > best.len))) { best = e; m = x; } }
  if (!best) return { rail: null, panel: null };
  let panel = best.panel;
  if (panel?.startsWith(':case')) panel = `/cases/${m![1]}${panel.slice(5)}`;
  const sp = new URLSearchParams(search);
  if (panel === '/cases' && sp.get('f') && sp.get('f') !== 'all') panel = `/cases?f=${sp.get('f')}`;
  if (panel === '/admin/system' && sp.get('tab') === 'ai') panel = '/admin/system?tab=ai';
  return { rail: best.rail, panel };
}
