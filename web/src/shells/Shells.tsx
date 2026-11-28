// App shell in the StoreEnv layout: icon rail, single section panel, floating top utility bar, and content cards on --bg.
// Zero duplication: logo lives in the rail; search & bell live in the topbar; officer identity lives in one place at a time.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ListChecks, FileText, Eye, Settings2, FolderOpen, User, LayoutGrid, FileStack, Table2, MessageSquare, BarChart3, Map, CheckSquare,
  MoreHorizontal, SlidersHorizontal, PanelLeftClose, Users, KeyRound, Building2, RadioTower, FileCog, Hash, Trash2, ScrollText, ShieldCheck, ServerCog, HardDrive, Cpu, HelpCircle, Keyboard, MapPin, UserSearch, BookOpen, Inbox, Search, MonitorSmartphone, Lock, LogOut, ChevronUp, Plus, Settings, Home as HomeIcon, Tags, Bot,
} from 'lucide-react';
import { auth, cases, me } from '../lib/api';
import { LangPicker } from '../components/v5/v5ui';
import { db } from '../server/store';
import { t, useLang, type Key } from '../i18n';
import { applyPrefs, bumpSession, useSession } from './session';
import { Banner } from '../components/ui';
import { Rail, Logo } from '../shell/Rail';
import { Bell, useUnread } from '../shell/Bell';
import { CommandPalette, openPalette } from '../shell/CommandPalette';
import { AccentLab } from '../shell/AccentLab';
import { NotesDrawer } from '../shell/NotesDrawer';
import { initials, panelPref, setPanelPref } from '../shell/util';
import { activeNav } from '../shell/navMap';
import { pathOk, useRoutesVersion } from '../routeAccess';
import type { Role } from '../server/types';
import { Walkthrough } from '../components/Saathi';

const HELP: [RegExp, string][] = [[/\/mapping/, 'map-operator-columns'], [/\/quality/, 'read-quality-report'], [/\/assistant/, 'ask-the-assistant'], [/\/boards/, 'build-a-board'], [/\/findings/, 'verify-a-finding'], [/\/location/, 'how-location-works'], [/\/upload/, 'add-evidence-files'], [/\/reports/, 'write-a-report'], [/\/common/, 'find-common-numbers'], [/\/cgnat/, 'resolve-a-login']];
export function helpFor(path: string) { const m = HELP.find(([re]) => re.test(path)); return m ? `/help/${m[1]}` : '/help'; }

// ---------- Section panel parts ----------
interface Row { to: string; label: string; icon: ReactNode; roles?: Role[]; end?: boolean; count?: number }
function Rows({ rows, roles }: { rows: Row[]; roles: Role[] }) {
  useRoutesVersion();
  const loc = useLocation();
  const cur = activeNav(loc.pathname, loc.search).panel;
  return <>{rows.filter((r) => (!r.roles || r.roles.some((x) => roles.includes(x))) && pathOk(r.to)).map((r) => {
    const on = r.to === cur;
    return (
      <Link key={r.to + r.label} to={r.to} className={`navrow plain ${on ? 'active' : ''}`} aria-current={on ? 'page' : undefined}>
        {r.icon}<span className="grow">{r.label}</span>{r.count != null && <span className="count">{r.count}</span>}
      </Link>
    );
  })}</>;
}
const Group = ({ children }: { children: ReactNode }) => <div className="sp-group">{children}</div>;
const I = (C: typeof User) => <C size={18} strokeWidth={1.75} />;

function CollapseBtn() {
  return (
    <button type="button" className="iconbtn" aria-label="Hide panel" title="Hide panel ([)" onClick={() => window.dispatchEvent(new Event('anik:toggle-panel'))}>
      <PanelLeftClose size={18} strokeWidth={1.75} />
    </button>
  );
}

/** Single unified officer block in the sidebar footer (replaces the rail avatar whenever the sidebar is open). */
function OfficerBlock() {
  const s = useSession();
  const nav = useNavigate();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  useEffect(() => setOpen(false), [loc.pathname]);
  if (!s) return null;
  const ini = initials(s.officer.name);
  return (
    <div className="sp-foot2" ref={ref}>
      {open && (
        <div className="sp-menu" role="menu">
          <div className="mh"><strong style={{ color: 'var(--ink)' }}>{s.officer.name}</strong><br /><span className="mono">{s.officer.id}</span> · {s.roles.join(', ')}</div>
          <Link role="menuitem" to="/account/profile" className="plain"><User size={16} />{t('menu.profile')}</Link>
          <Link role="menuitem" to="/security" className="plain"><ShieldCheck size={16} />Security and device</Link>
          {s.officer.postings.length > 1 && <Link role="menuitem" to="/login/unit" className="plain"><Building2 size={16} />{t('menu.switchUnit')}</Link>}
          <button type="button" role="menuitem" onClick={() => { auth.lock(); bumpSession(); nav('/session/locked'); }}><Lock size={16} />{t('menu.lock')}</button>
          <div className="sep" />
          <button type="button" role="menuitem" onClick={() => { auth.logout(); bumpSession(); nav('/logout?reason=you'); }}><LogOut size={16} />{t('menu.signout')}</button>
        </div>
      )}
      <button type="button" className="sp-officer" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={`Officer menu, ${s.officer.name}`}>
        <span className="avatar">{ini}</span>
        <span className="grow"><span className="nm">{s.officer.name}</span><span className="st"><ShieldCheck size={13} aria-hidden="true" /> Device verified</span></span>
        <ChevronUp size={15} strokeWidth={1.75} className="muted" aria-hidden="true" />
      </button>
    </div>
  );
}

function PanelHead({ title, sub, menu, hideCollapse }: { title: ReactNode; sub?: ReactNode; menu?: ReactNode; hideCollapse?: boolean }) {
  return (
    <>
      <div className="sp-title">
        <h2>{title}</h2>
        <div className="sp-title-acts">{menu}{!hideCollapse && <CollapseBtn />}</div>
      </div>
      {sub && <div className="sp-sub">{sub}</div>}
    </>
  );
}

/** Top-level pages (StoreEnv): one wide sidebar with the brand, search, the main places, the primary action and the officer. */
const isSub = (path: string) => (/^\/cases\/CR-[\d-]+/.test(path)) || /^\/(account|admin|reference|help)/.test(path);
function MainSidebar() {
  useLang();
  const s = useSession();
  const loc = useLocation();
  useRoutesVersion();
  const nav = useNavigate();
  const unread = useUnread();
  const roles = s?.roles || [];
  const a = activeNav(loc.pathname, loc.search);
  const cur = a.rail === 'home' ? a.panel : a.rail ? `/${a.rail}` : null;
  const mac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
  const rows: (Row & { show?: boolean })[] = [
    { to: '/home', label: 'Home', icon: I(HomeIcon) },
    { to: '/cases', label: t('nav.cases'), icon: I(FolderOpen), show: roles.some((r) => r !== 'AD') },
    { to: '/boards', label: 'Boards', icon: I(LayoutGrid), show: roles.some((r) => ['IO', 'AN', 'SV', 'RV'].includes(r)) },
    { to: '/inbox', label: t('nav.inbox'), icon: I(Inbox), count: unread || undefined },
    { to: '/tasks', label: t('nav.tasks'), icon: I(ListChecks) },
    { to: '/requisitions', label: t('nav.requisitions'), icon: I(FileText), roles: ['IO', 'SV', 'AU'] },
    { to: '/supervision', label: t('nav.supervision'), icon: I(Eye), roles: ['SV'] },
    { to: '/supervision/automation', label: t('nav.automation'), icon: I(Bot), roles: ['SV'] },
    { to: '/security', label: 'Security', icon: I(ShieldCheck) },
  ];
  const tools: Row[] = [
    { to: '/records-check', label: t('nav.recordsCheck'), icon: I(UserSearch), roles: ['IO', 'SV', 'AU'] },
    { to: '/playbooks', label: t('nav.playbooks'), icon: I(BookOpen) },
  ];
  const Item = (r: Row) => {
    const on = r.to === cur;
    return <Link key={r.to} to={r.to} className={`navrow plain ${on ? 'active' : ''}`} aria-current={on ? 'page' : undefined}>{r.icon}<span className="grow">{r.label}</span>{r.count != null && <span className="count">{r.count}</span>}</Link>;
  };
  const vis = (r: Row & { show?: boolean }) => r.show !== false && (!r.roles || r.roles.some((x) => roles.includes(x))) && pathOk(r.to);
  return (
    <>
      <div className="ms-brand">
        <Link to="/home" className="plain ms-logo" aria-label="ANIK home"><Logo size={30} /><span>ANIK</span></Link>
        <CollapseBtn />
      </div>
      <button type="button" className={`ms-search ${cur === "/search" ? "on" : ""}`} aria-current={cur === "/search" ? "page" : undefined} onClick={() => openPalette()} aria-label="Search or jump to a case, number or page (Ctrl K)">
        <Search size={16} strokeWidth={1.75} aria-hidden="true" /><span className="grow">Search or jump to</span><kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
      <nav aria-label="Main">
        {rows.filter(vis).map(Item)}
        {tools.some(vis) && <Group>{t('nav.tools')}</Group>}
        {tools.filter(vis).map(Item)}
      </nav>
      <div className="ms-foot">
        {roles.some((r) => r === 'IO' || r === 'SV') && <button type="button" className="btn primary ms-cta" onClick={() => nav('/cases/new')}><Plus size={18} aria-hidden="true" />New case</button>}
        <Link to={roles.includes('AD') ? '/admin' : '/account/profile'} className="navrow plain">{I(Settings)}<span className="grow">Settings</span></Link>
        <Link to="/help" className="navrow plain">{I(HelpCircle)}<span className="grow">Help and shortcuts</span></Link>
      </div>
      <OfficerBlock />
    </>
  );
}

export function SevChip({ s }: { s?: string }) {
  if (!s) return null;
  // plain words first; the code stays in the tooltip (UI review: "S2" reads as Subject 2)
  const name: Record<string, string> = { S1: t('sev.S1'), S2: t('sev.S2'), S3: t('sev.S3'), S4: t('sev.S4') };
  return <span className={`sev ${s}`} title={s}>{name[s] || s}</span>;
}

function CasePanel({ caseId }: { caseId: string }) {
  useLang();
  const s = useSession();
  const roles = s?.roles || [];
  const q = useQuery({ queryKey: [caseId, 'strip'], queryFn: () => cases.get(caseId), retry: false });
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const loc = useLocation();
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  useEffect(() => setMenu(false), [loc.pathname]);
  const b = `/cases/${caseId}`;
  const c = q.data?.c;
  const IASR: Role[] = ['IO', 'AN', 'SV', 'RV'];
  const more: [string, string, Role[]][] = [
    [`${b}/legal`, 'Legal authority', ['IO', 'SV', 'RV', 'AU']], [`${b}/activity`, 'Activity', ['IO', 'SV', 'RV', 'AU']], [`${b}/members`, 'Members', ['IO', 'SV', 'AU']],
    [`${b}/linked`, 'Linked cases', ['IO', 'AN', 'SV']], [`${b}/notes`, 'Notes', IASR], [`${b}/tasks`, 'Case tasks', ['IO', 'AN', 'SV']], [`${b}/settings`, 'Settings', ['IO', 'SV']],
  ];
  const p = loc.pathname;
  return (
    <>
      <PanelHead
        title={c ? c.title : caseId}
        sub={<><span className="mono">{caseId}</span><SevChip s={c?.severity} />{c?.legalHold && <span className="tag">Legal hold</span>}{q.data?.mode === 'read' && <span className="tag">Read-only</span>}</>}
        menu={
          <div style={{ position: 'relative' }} ref={ref}>
            <button type="button" className="iconbtn" aria-label="More case pages" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal size={18} /></button>
            {menu && <div className="menu" role="menu" style={{ left: 0, right: 'auto', top: 40 }}>
              {more.filter(([to, , r]) => r.some((x) => roles.includes(x)) && pathOk(to)).map(([to, l]) => <Link key={to} to={to} role="menuitem" className="plain">{l}</Link>)}
            </div>}
          </div>
        }
      />
      <nav aria-label="Case">
        <Group>{t('nav.grpCase')}</Group>
        <Rows roles={roles} rows={[
          { to: b, label: t('nav.overview'), icon: I(LayoutGrid), end: true },
          { to: `${b}/evidence`, label: t('nav.evidence'), icon: I(FileStack) },
          { to: `${b}/records`, label: t('nav.records'), icon: I(Table2), roles: IASR },
        ]} />
        {roles.some((r) => IASR.includes(r)) && <>
          <Group>{t('nav.grpInvestigate')}</Group>
          <Rows roles={roles} rows={[
            { to: `${b}/assistant`, label: t('nav.ask'), icon: I(MessageSquare), end: true },
            { to: `${b}/analysis`, label: t('nav.analyse'), icon: I(BarChart3) },
            { to: `${b}/analysis/location`, label: t('nav.map'), icon: I(Map) },
            { to: `${b}/boards`, label: t('nav.board'), icon: I(LayoutGrid) },
          ]} />
          <Group>{t('nav.grpOutcome')}</Group>
          <Rows roles={roles} rows={[{ to: `${b}/findings`, label: t('nav.outcome'), icon: I(CheckSquare) }]} />
        </>}
      </nav>
      {c && <div className="sp-foot">{c.status}{p.includes('/notes') ? '' : <> · <span className="kbd">N</span> notes</>}</div>}
      <OfficerBlock />
    </>
  );
}

function SettingsPanel() {
  useLang();
  const s = useSession();
  const roles = s?.roles || [];
  return (
    <>
      <PanelHead title="Settings" sub="Account and unit" />
      <nav aria-label="Settings">
        <Group>{t('nav.account')}</Group>
        <Rows roles={roles} rows={[
          { to: '/account/profile', label: t('nav.profile'), icon: I(User) },
          { to: '/account/security', label: t('nav.security'), icon: I(Lock) },
          { to: '/account/preferences', label: t('nav.preferences'), icon: I(SlidersHorizontal) },
        ]} />
        {roles.some((r) => r === 'AD' || r === 'AU' || r === 'SV') && <Group>{t('nav.unit')}</Group>}
        <Rows roles={roles} rows={[
          { to: '/admin', label: 'Unit overview', icon: I(Settings2), roles: ['AD'], end: true },
          { to: '/admin/users', label: 'Users', icon: I(Users), roles: ['AD'] },
          { to: '/admin/roles', label: 'Roles', icon: I(KeyRound), roles: ['AD', 'AU'] },
          { to: '/admin/units', label: 'Units', icon: I(Building2), roles: ['AD'] },
          { to: '/admin/devices', label: 'Devices', icon: I(MonitorSmartphone), roles: ['AD'] },
          { to: '/reference/towers', label: 'Cell towers', icon: I(RadioTower), roles: ['AD', 'SV'] },
          { to: '/reference/operator-formats', label: 'Operator formats', icon: I(FileCog), roles: ['AD', 'SV'] },
          { to: '/reference/ip-ranges', label: 'Number ranges', icon: I(Hash), roles: ['AD', 'SV'] },
          { to: '/reference/enrichment', label: t('nav.enrichment'), icon: I(Tags), roles: ['AD', 'SV'] },
          { to: '/admin/retention', label: 'Retention', icon: I(Trash2), roles: ['AD', 'SV', 'AU'] },
          { to: '/admin/audit', label: 'Audit log', icon: I(ScrollText), roles: ['AD', 'AU'], end: true },
          { to: '/admin/audit/verify', label: 'Audit verification', icon: I(ShieldCheck), roles: ['AD', 'AU'] },
          { to: '/admin/system', label: 'System health', icon: I(ServerCog), roles: ['AD'] },
          { to: '/admin/backups', label: 'Backups', icon: I(HardDrive), roles: ['AD'] },
          { to: '/admin/system?tab=ai', label: 'AI service', icon: I(Cpu), roles: ['AD'] },
        ]} />
        {roles.some((r) => r === 'IO' || r === 'AN') && <><Group>Reference</Group><Rows roles={roles} rows={[
          { to: '/reference/towers', label: 'Cell towers', icon: I(RadioTower) },
          { to: '/reference/operator-formats', label: 'Operator formats', icon: I(FileCog) },
          { to: '/reference/ip-ranges', label: 'Number ranges', icon: I(Hash) },
          { to: '/reference/enrichment', label: t('nav.enrichment'), icon: I(Tags) },
        ]} /></>}
      </nav>
      <OfficerBlock />
    </>
  );
}

function HelpPanel() {
  const s = useSession();
  return (
    <>
      <PanelHead title={t('nav.help')} sub="How ANIK works" />
      <nav aria-label="Help">
        <Rows roles={s?.roles || []} rows={[
          { to: '/help', label: 'Help centre', icon: I(HelpCircle), end: true },
          { to: '/help/how-location-works', label: 'How location works', icon: I(MapPin) },
          { to: '/help/shortcuts', label: t('nav.shortcuts'), icon: I(Keyboard) },
        ]} />
      </nav>
      <OfficerBlock />
    </>
  );
}

/** Only Security stays rail + full-width canvas; every workspace supports toggling its section panel with [. */
export const noPanel = (path: string) => !isSub(path) && /^\/security/.test(path);

function panelFor(path: string): ReactNode {
  const m = path.match(/^\/cases\/(CR-[\d-]+)/);
  if (m && path !== '/cases/new') return <CasePanel caseId={m[1]} />;
  if (/^\/(account|admin|reference)/.test(path)) return <SettingsPanel />;
  if (/^\/help/.test(path)) return <HelpPanel />;
  return <SettingsPanel />;
}

/** Single unified search + bell bar at the top right of the content canvas. */
function TopUtility() {
  return (
    <div className="topbar-util">
      <OfflineBar />
      <div className="topbar-right"><LangPicker compact onPick={(l) => { void me.savePrefs({ language: l }).then((np) => { applyPrefs(np); bumpSession(); }).catch(() => undefined); }} /><Bell /></div>
    </div>
  );
}

// ---------- Frame ----------
export function Frame({ children }: { children: ReactNode }) {
  const s = useSession();
  const loc = useLocation();
  const unread = useUnread();
  const officer = s?.officer.id || 'anon';
  const [open, setOpen] = useState(() => panelPref(officer));
  const [narrowOpen, setNarrowOpen] = useState(false);
  useEffect(() => setNarrowOpen(false), [loc.pathname]);
  const [peek, setPeek] = useState(false);
  const toggle = () => { if (window.innerWidth <= 1100) { setNarrowOpen(!narrowOpen); return; } const next = !open; setOpen(next); setPanelPref(officer, next); setPeek(false); };
  useEffect(() => {
    const h = (e: KeyboardEvent) => { const el = e.target as HTMLElement; if (e.key === '[' && !e.ctrlKey && !e.metaKey && !(el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.tagName === 'SELECT' || el?.isContentEditable)) { e.preventDefault(); toggle(); } };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });
  useEffect(() => setPeek(false), [loc.pathname]);
  useEffect(() => { const h = () => toggle(); window.addEventListener('anik:toggle-panel', h); return () => window.removeEventListener('anik:toggle-panel', h); });
  const caseId = loc.pathname.match(/^\/cases\/(CR-[\d-]+)/)?.[1];
  const main = !isSub(loc.pathname);
  const hasPanel = main || !noPanel(loc.pathname);
  const mode = main ? (open ? 'mainside' : 'nopanel') : `${hasPanel ? '' : 'nopanel'} ${open ? '' : 'collapsed'} ${peek && !open ? 'peek' : ''}`;
  return (
    <>
      <a href="#main" className="sr-only">Skip to content</a>
      <div className={`app ${mode} ${narrowOpen ? 'panel-open' : ''}`}>
        <div className="railwrap" onMouseEnter={() => !main && !open && setPeek(true)}><Rail onTogglePanel={toggle} panelOpen={open} hasPanel={hasPanel} unread={unread} /></div>
        {main ? (open || narrowOpen) && <aside className="secpanel mainpanel" aria-label="Main">{<MainSidebar />}</aside>
          : hasPanel && <aside className="secpanel" aria-label="Section" onMouseLeave={() => setPeek(false)} aria-hidden={!open && !peek ? true : undefined}>{panelFor(loc.pathname)}</aside>}
        <div className="content" id="main">
          <TopUtility />
          <main className="main">{children}</main>
        </div>
      </div>
      <CommandPalette />
      <Walkthrough />
      <AccentLab />
      {caseId && <NotesDrawer caseId={caseId} />}
    </>
  );
}

export function GlobalShell({ children }: { children: ReactNode }) { return <Frame>{children}</Frame>; }
export function AccountShell({ children }: { children: ReactNode }) { return <Frame>{children}</Frame>; }
export function AdminShell({ children }: { children: ReactNode }) { return <Frame>{children}</Frame>; }

export function CaseShell({ children }: { children: ReactNode }) {
  const { caseId = '' } = useParams();
  const q = useQuery({ queryKey: [caseId, 'strip'], queryFn: () => cases.get(caseId), retry: false });
  const c = q.data?.c;
  return (
    <Frame>
      {c && (c.status === 'Closed' || c.status === 'Archived') && <Banner>This case is closed and read-only.</Banner>}
      {children}
    </Frame>
  );
}

function OfflineBar() {
  const [off, setOff] = useState(!navigator.onLine);
  useEffect(() => {
    const on = () => setOff(false), offf = () => setOff(true);
    window.addEventListener('online', on); window.addEventListener('offline', offf);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', offf); };
  }, []);
  if (!off) return null;
  return <div className="offbar" role="status"><span className="dot" />{t('state.offline')}<Link to="/help/offline" style={{ marginLeft: 'auto' }}>What works offline</Link></div>;
}

// ---------- Access and system layouts (StoreEnv split card for sign-in, single centred sheet otherwise) ----------
export function AccessLayout({ children, under, split }: { children: ReactNode; side?: ReactNode; under?: ReactNode; split?: ReactNode }) {
  if (split) {
    return (
      <div className="access">
        <div className="access-split enter">
          <div className="access-hero">{split}</div>
          <div className="access-pane">
            {children}
          </div>
        </div>
        {under ?? <LegalNotice />}
      </div>
    );
  }
  return (
    <div className="access">
      <div className="access-form">
        <div className="logo"><Logo size={30} />ANIK</div>
        {children}
      </div>
      {under ?? <LegalNotice />}
    </div>
  );
}
export function LegalNotice() {
  return <p className="under">{t('pg.a1.7')}</p>;
}
export function DeviceLine() {
  const d = devicesRegistry().find((x) => x.id === 'STN-JPR-DESK-04');
  const ok = d?.status !== 'Revoked';
  return <span className="device"><span className="dot" style={ok ? undefined : { background: 'var(--danger)' }} />This computer: <span className="mono">STN-JPR-DESK-04</span>, {ok ? 'certificate valid' : 'certificate revoked'}</span>;
}
const devicesRegistry = () => db.devices;
export function SystemLayout({ children }: { children: ReactNode }) {
  return <div className="system-page"><div className="box enter">{children}</div></div>;
}

export type { Key };
