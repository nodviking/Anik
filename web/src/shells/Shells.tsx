// App shell in the StoreEnv layout: icon rail, section panel and content block on a grey page.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarCheck, ListChecks, FileText, Eye, Settings2, FolderOpen, User, FolderCheck, Archive, ClipboardList, LayoutGrid, FileStack, Table2, MessageSquare, BarChart3, Map, CheckSquare,
  MoreHorizontal, Shield, SlidersHorizontal, PanelLeftClose, Plus, Users, KeyRound, Building2, RadioTower, FileCog, Hash, Trash2, ScrollText, ShieldCheck, ServerCog, HardDrive, Cpu, HelpCircle, Keyboard, MapPin, UserSearch, BookOpen, Inbox, Search, MonitorSmartphone,
} from 'lucide-react';
import { cases, officerName } from '../lib/api';
import { db } from '../server/store';
import { t, useLang, type Key } from '../i18n';
import { useSession } from './session';
import { Banner } from '../components/ui';
import { Rail, Logo } from '../shell/Rail';
import { Bell, useUnread } from '../shell/Bell';
import { CommandPalette, openPalette } from '../shell/CommandPalette';
import { AccentLab } from '../shell/AccentLab';
import { NotesDrawer } from '../shell/NotesDrawer';
import { panelPref, setPanelPref } from '../shell/util';
import { activeNav } from '../shell/navMap';
import type { Role } from '../server/types';

const HELP: [RegExp, string][] = [[/\/mapping/, 'map-operator-columns'], [/\/quality/, 'read-quality-report'], [/\/assistant/, 'ask-the-assistant'], [/\/boards/, 'build-a-board'], [/\/findings/, 'verify-a-finding'], [/\/location/, 'how-location-works'], [/\/upload/, 'add-evidence-files'], [/\/reports/, 'write-a-report'], [/\/common/, 'find-common-numbers'], [/\/cgnat/, 'resolve-a-login']];
export function helpFor(path: string) { const m = HELP.find(([re]) => re.test(path)); return m ? `/help/${m[1]}` : '/help'; }

// ---------- Section panel parts ----------
interface Row { to: string; label: string; icon: ReactNode; roles?: Role[]; end?: boolean; count?: number }
function Rows({ rows, roles }: { rows: Row[]; roles: Role[] }) {
  const loc = useLocation();
  const cur = activeNav(loc.pathname, loc.search).panel;
  return <>{rows.filter((r) => !r.roles || r.roles.some((x) => roles.includes(x))).map((r) => {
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

/** StoreEnv sidebar header on pages outside a case: the eye mark, the product name, and the collapse control. */
function ProductHead() {
  return (
    <div className="sp-product">
      <Link to="/home" className="plain sp-brand" aria-label="TRINETRA home"><Logo size={26} /><span>Trinetra</span></Link>
      <button type="button" className="iconbtn" aria-label="Hide panel" title="Hide panel ([)" onClick={() => window.dispatchEvent(new Event('trinetra:toggle-panel'))}><PanelLeftClose size={18} strokeWidth={1.75} /></button>
    </div>
  );
}
/** The sidebar search field with its key hint; opens the command palette. */
function SideSearch() {
  const mac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
  return <button type="button" className="sp-search" onClick={() => openPalette()} aria-label="Search, jump to a case, number or page"><Search size={16} strokeWidth={1.75} aria-hidden="true" /><span>Search</span><kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd></button>;
}
/** The officer block in the sidebar footer: initials, name, and the device status. */
function OfficerBlock() {
  const s = useSession();
  if (!s) return null;
  const ini = s.officer.name.replace(/^(Insp|SI|HC|ACP|DSP|Sh|Dr)\.?\s+/, '').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return (
    <Link to="/security" className="plain sp-officer" aria-label={`${s.officer.name}, device verified. Open Security`}>
      <span className="avatar">{ini}</span>
      <span className="grow"><span className="nm">{s.officer.name}</span><span className="st"><ShieldCheck size={13} aria-hidden="true" /> Device verified</span></span>
    </Link>
  );
}
function SideFoot({ newCase }: { newCase?: boolean }) {
  const s = useSession();
  const can = newCase && s?.roles.some((r) => r === 'IO' || r === 'SV');
  return <div className="sp-foot2">{can && <Link to="/cases/new" className="btn primary plain sp-new"><Plus size={16} aria-hidden="true" />New case</Link>}<OfficerBlock /></div>;
}

function PanelHead({ title, sub, menu }: { title: ReactNode; sub?: ReactNode; menu?: ReactNode }) {
  return <><div className="sp-title"><h2>{title}</h2>{menu}</div>{sub && <div className="sp-sub">{sub}</div>}</>;
}

function HomePanel() {
  useLang();
  const s = useSession();
  const roles = s?.roles || [];
  return (
    <>
      <ProductHead />
      <SideSearch />
      <nav aria-label="Home">
        <Rows roles={roles} rows={[
          { to: '/home', label: t('nav.today'), icon: I(CalendarCheck) },
          { to: '/inbox', label: t('nav.inbox'), icon: I(Inbox) },
          { to: '/tasks', label: t('nav.tasks'), icon: I(ListChecks) },
          { to: '/requisitions', label: t('nav.requisitions'), icon: I(FileText), roles: ['IO', 'SV', 'AU'] },
          { to: '/supervision', label: t('nav.supervision'), icon: I(Eye), roles: ['SV'] },
          { to: '/admin', label: t('nav.admin'), icon: I(Settings2), roles: ['AD'], end: true },
        ]} />
        <Group>{t('nav.tools')}</Group>
        <Rows roles={roles} rows={[
          { to: '/search', label: 'Search results', icon: I(Search) },
          { to: '/records-check', label: t('nav.recordsCheck'), icon: I(UserSearch), roles: ['IO', 'SV', 'AU'] },
          { to: '/playbooks', label: t('nav.playbooks'), icon: I(BookOpen) },
        ]} />
      </nav>
      <SideFoot newCase />
    </>
  );
}

function CasesPanel() {
  useLang();
  const s = useSession();
  const q = useQuery({ queryKey: ['case-counts', s?.officer.id], queryFn: () => cases.counts(), enabled: !!s });
  const c = q.data;
  return (
    <>
      <PanelHead title={t('nav.cases')} sub="Unit cases" />
      <nav aria-label="Case filters">
        <Rows roles={s?.roles || []} rows={[
          { to: '/cases', label: t('nav.allCases'), icon: I(FolderOpen), count: c?.all },
          { to: '/cases?f=mine', label: t('nav.mine'), icon: I(User), count: c?.mine },
          { to: '/cases?f=review', label: t('nav.review'), icon: I(FolderCheck), count: c?.review },
          { to: '/cases?f=closed', label: t('nav.closed'), icon: I(Archive), count: c?.closed },
        ]} />
        {s?.roles.some((r) => r === 'IO' || r === 'SV') && <><Group>Start</Group><Rows roles={s.roles} rows={[{ to: '/cases/new', label: t('nav.newCase'), icon: I(ClipboardList) }]} /></>}
      </nav>
    </>
  );
}

export function SevChip({ s }: { s?: string }) {
  if (!s) return null;
  const name: Record<string, string> = { S1: 'S1 Critical', S2: 'S2 High', S3: 'S3 Medium', S4: 'S4 Low' };
  return <span className={`sev ${s}`} title="Case severity">{name[s] || s}</span>;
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
            <button className="iconbtn" aria-label="More case pages" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal size={18} /></button>
            {menu && <div className="menu" role="menu" style={{ left: 0, right: 'auto', top: 40 }}>
              {more.filter(([, , r]) => r.some((x) => roles.includes(x))).map(([to, l]) => <Link key={to} to={to} role="menuitem" className="plain">{l}</Link>)}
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
      {c && <div className="sp-foot">IO {officerName(q.data!.lead)}<br />{c.status}{p.includes('/notes') ? '' : <> · <span className="kbd">N</span> notes</>}</div>}
    </>
  );
}


function SettingsPanel() {
  useLang();
  const s = useSession();
  const roles = s?.roles || [];
  return (
    <>
      <ProductHead />
      <SideSearch />
      <PanelHead title="Settings" sub="Your account" />
      <nav aria-label="Settings">
        <Group>{t('nav.account')}</Group>
        <Rows roles={roles} rows={[
          { to: '/account/profile', label: t('nav.profile'), icon: I(User) },
          { to: '/account/security', label: t('nav.security'), icon: I(Shield) },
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
        ]} /></>}
      </nav>
    </>
  );
}

function HelpPanel() {
  const s = useSession();
  return (
    <>
      <ProductHead />
      <SideSearch />
      <PanelHead title={t('nav.help')} sub="How TRINETRA works" />
      <nav aria-label="Help">
        <Rows roles={s?.roles || []} rows={[
          { to: '/help', label: 'Help centre', icon: I(HelpCircle), end: true },
          { to: '/help/how-location-works', label: 'How location works', icon: I(MapPin) },
          { to: '/help/shortcuts', label: t('nav.shortcuts'), icon: I(Keyboard) },
        ]} />
      </nav>
    </>
  );
}

function BoardsPanel() {
  const s = useSession();
  return <><PanelHead title="Boards" sub="All boards across your cases" /><nav><Rows roles={s?.roles || []} rows={[{ to: '/boards', label: 'All boards', icon: I(LayoutGrid), end: true }]} /></nav></>;
}

/** Pages whose section panel would only repeat filters already on the page: rail and content only, like StoreEnv Projects. */
export const noPanel = (path: string) => /^\/cases\/?$/.test(path) || /^\/boards\/?$/.test(path) || /^\/inbox(\/|$)/.test(path) || /^\/security/.test(path);

function panelFor(path: string): ReactNode {
  const m = path.match(/^\/cases\/(CR-[\d-]+)/);
  if (m && path !== '/cases/new') return <CasePanel caseId={m[1]} />;
  if (/^\/cases/.test(path)) return <CasesPanel />;
  if (/^\/(account|admin|reference)/.test(path)) return <SettingsPanel />;
  if (/^\/help/.test(path)) return <HelpPanel />;
  if (/^\/boards/.test(path)) return <BoardsPanel />;
  return <HomePanel />;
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
  useEffect(() => { const h = () => toggle(); window.addEventListener('trinetra:toggle-panel', h); return () => window.removeEventListener('trinetra:toggle-panel', h); });
  const caseId = loc.pathname.match(/^\/cases\/(CR-[\d-]+)/)?.[1];
  return (
    <>
      <a href="#main" className="sr-only">Skip to content</a>
      <div className={`app ${noPanel(loc.pathname) ? 'nopanel' : ''} ${open ? '' : 'collapsed'} ${narrowOpen ? 'panel-open' : ''} ${peek && !open ? 'peek' : ''}`}>
        <div onMouseEnter={() => !open && setPeek(true)} style={{ display: 'contents' }}><Rail onTogglePanel={toggle} panelOpen={open} unread={unread} /></div>
        {!noPanel(loc.pathname) && <aside className="secpanel" aria-label="Section" onMouseLeave={() => setPeek(false)} aria-hidden={!open && !peek ? true : undefined}>{panelFor(loc.pathname)}</aside>}
        <div className="content" id="main">
          <div className="bell"><Bell /></div>
          <OfflineBar />
          <main className="main">{children}</main>
        </div>
      </div>
      <CommandPalette />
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

// ---------- Access and system layouts ----------
export function AccessLayout({ children, under }: { children: ReactNode; side?: ReactNode; under?: ReactNode }) {
  return (
    <div className="access">
      <div className="access-form">
        <div className="logo"><Logo size={30} />TRINETRA</div>
        {children}
      </div>
      {under ?? <LegalNotice />}
    </div>
  );
}
export function LegalNotice() {
  return <p className="under">Authorised use only. Every action is recorded.</p>;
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
