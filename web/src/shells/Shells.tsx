// App shell in the StoreEnv layout: icon rail, section panel and content block on a grey page.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarCheck, ListChecks, FileText, Eye, Settings2, FolderOpen, User, FolderCheck, Archive, ClipboardList, LayoutGrid, FileStack, Table2, MessageSquare, BarChart3, Map, CheckSquare,
  MoreHorizontal, Shield, SlidersHorizontal, Users, KeyRound, Building2, RadioTower, FileCog, Hash, Trash2, ScrollText, ShieldCheck, ServerCog, HardDrive, Cpu, HelpCircle, Keyboard, MapPin, UserSearch, BookOpen, Inbox, Search, MonitorSmartphone,
} from 'lucide-react';
import { assistant, cases, officerName } from '../lib/api';
import { t, useLang, type Key } from '../i18n';
import { useSession } from './session';
import { Banner } from '../components/ui';
import { Rail, Logo } from '../shell/Rail';
import { Bell, useUnread } from '../shell/Bell';
import { CommandPalette } from '../shell/CommandPalette';
import { NotesDrawer } from '../shell/NotesDrawer';
import { panelPref, setPanelPref } from '../shell/util';
import type { Role } from '../server/types';

const HELP: [RegExp, string][] = [[/\/mapping/, 'map-operator-columns'], [/\/quality/, 'read-quality-report'], [/\/assistant/, 'ask-the-assistant'], [/\/boards/, 'build-a-board'], [/\/findings/, 'verify-a-finding'], [/\/location/, 'how-location-works'], [/\/upload/, 'add-evidence-files'], [/\/reports/, 'write-a-report'], [/\/common/, 'find-common-numbers'], [/\/cgnat/, 'resolve-a-login']];
export function helpFor(path: string) { const m = HELP.find(([re]) => re.test(path)); return m ? `/help/${m[1]}` : '/help'; }

// ---------- Section panel parts ----------
interface Row { to: string; label: string; icon: ReactNode; roles?: Role[]; end?: boolean; count?: number; active?: (p: string, sp: URLSearchParams) => boolean }
function Rows({ rows, roles }: { rows: Row[]; roles: Role[] }) {
  const loc = useLocation();
  const [sp] = useSearchParams();
  return <>{rows.filter((r) => !r.roles || r.roles.some((x) => roles.includes(x))).map((r) => (
    <NavLink key={r.to + r.label} to={r.to} end={r.end} className={({ isActive }) => `navrow plain ${(r.active ? r.active(loc.pathname, sp) : isActive) ? 'active' : ''}`}>
      {r.icon}<span className="grow">{r.label}</span>{r.count != null && <span className="count">{r.count}</span>}
    </NavLink>
  ))}</>;
}
const Group = ({ children }: { children: ReactNode }) => <div className="sp-group">{children}</div>;
const I = (C: typeof User) => <C size={18} strokeWidth={1.75} />;

function PanelHead({ title, sub, menu }: { title: ReactNode; sub?: ReactNode; menu?: ReactNode }) {
  return <><div className="sp-title"><h2>{title}</h2>{menu}</div>{sub && <div className="sp-sub">{sub}</div>}</>;
}

function HomePanel() {
  const s = useSession();
  const roles = s?.roles || [];
  return (
    <>
      <PanelHead title="Home" sub={s?.officer.name} />
      <nav aria-label="Home">
        <Rows roles={roles} rows={[
          { to: '/dashboard', label: 'Today', icon: I(CalendarCheck) },
          { to: '/inbox', label: t('nav.inbox'), icon: I(Inbox) },
          { to: '/tasks', label: t('nav.tasks'), icon: I(ListChecks) },
          { to: '/requisitions', label: t('nav.requisitions'), icon: I(FileText), roles: ['IO', 'SV', 'AU'] },
          { to: '/supervision', label: t('nav.supervision'), icon: I(Eye), roles: ['SV'] },
          { to: '/admin', label: t('nav.admin'), icon: I(Settings2), roles: ['AD'], end: true },
        ]} />
        <Group>Tools</Group>
        <Rows roles={roles} rows={[
          { to: '/search', label: 'Search results', icon: I(Search) },
          { to: '/records-check', label: t('nav.recordsCheck'), icon: I(UserSearch), roles: ['IO', 'SV', 'AU'] },
          { to: '/playbooks', label: t('nav.playbooks'), icon: I(BookOpen) },
        ]} />
      </nav>
    </>
  );
}

function CasesPanel() {
  const s = useSession();
  const q = useQuery({ queryKey: ['case-counts', s?.officer.id], queryFn: () => cases.counts(), enabled: !!s });
  const c = q.data;
  const f = (p: string, sp: URLSearchParams, k: string) => p === '/cases' && (sp.get('f') || 'all') === k;
  return (
    <>
      <PanelHead title={t('nav.cases')} sub="Unit cases" />
      <nav aria-label="Case filters">
        <Rows roles={s?.roles || []} rows={[
          { to: '/cases', label: 'All cases', icon: I(FolderOpen), count: c?.all, active: (p, sp) => f(p, sp, 'all') },
          { to: '/cases?f=mine', label: 'Mine', icon: I(User), count: c?.mine, active: (p, sp) => f(p, sp, 'mine') },
          { to: '/cases?f=review', label: 'Under review', icon: I(FolderCheck), count: c?.review, active: (p, sp) => f(p, sp, 'review') },
          { to: '/cases?f=closed', label: 'Closed', icon: I(Archive), count: c?.closed, active: (p, sp) => f(p, sp, 'closed') },
        ]} />
        {s?.roles.some((r) => r === 'IO' || r === 'SV') && <><Group>Start</Group><Rows roles={s.roles} rows={[{ to: '/cases/new', label: 'New case', icon: I(ClipboardList) }]} /></>}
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
        <Group>Case</Group>
        <Rows roles={roles} rows={[
          { to: b, label: t('nav.overview'), icon: I(LayoutGrid), end: true },
          { to: `${b}/evidence`, label: t('nav.evidence'), icon: I(FileStack) },
          { to: `${b}/records`, label: t('nav.records'), icon: I(Table2), roles: IASR, active: (x) => /\/(records|subjects|numbers|devices)/.test(x) },
        ]} />
        {roles.some((r) => IASR.includes(r)) && <>
          <Group>Investigate</Group>
          <Rows roles={roles} rows={[
            { to: `${b}/assistant`, label: 'Ask', icon: I(MessageSquare), end: true, active: (x) => /\/assistant/.test(x) },
            { to: `${b}/analysis`, label: 'Analyse', icon: I(BarChart3), active: (x) => (/\/analysis/.test(x) && !/\/analysis\/location/.test(x)) || /\/network/.test(x) },
            { to: `${b}/analysis/location`, label: 'Map', icon: I(Map) },
            { to: `${b}/boards`, label: 'Board', icon: I(LayoutGrid) },
          ]} />
          {/\/assistant/.test(p) && <Threads caseId={caseId} />}
          <Group>Outcome</Group>
          <Rows roles={roles} rows={[{ to: `${b}/findings`, label: 'Findings and reports', icon: I(CheckSquare), active: (x) => /\/(findings|reports|storyboard|section63)/.test(x) }]} />
        </>}
      </nav>
      {c && <div className="sp-foot">IO {officerName(q.data!.lead)}<br />{c.status}{p.includes('/notes') ? '' : <> · <span className="kbd">N</span> notes</>}</div>}
    </>
  );
}

function Threads({ caseId }: { caseId: string }) {
  const q = useQuery({ queryKey: [caseId, 'threads-panel'], queryFn: () => assistant.threads(caseId) });
  const loc = useLocation();
  if (!q.data?.length) return null;
  return <div style={{ margin: '2px 0 4px 30px' }} aria-label="Earlier conversations">{q.data.map((t) => <Link key={t.id} to={`/cases/${caseId}/assistant/${t.id}`} className="plain small trunc" style={{ display: 'block', padding: '5px 10px', borderRadius: 10, color: loc.pathname.includes(t.id) ? 'var(--ink)' : 'var(--ink-2)', fontWeight: loc.pathname.includes(t.id) ? 600 : 400 }} title={t.title}>{t.title}</Link>)}</div>;
}

function SettingsPanel() {
  const s = useSession();
  const roles = s?.roles || [];
  return (
    <>
      <PanelHead title="Settings" sub="Your account" />
      <nav aria-label="Settings">
        <Group>Account</Group>
        <Rows roles={roles} rows={[
          { to: '/account/profile', label: t('nav.profile'), icon: I(User) },
          { to: '/account/security', label: t('nav.security'), icon: I(Shield) },
          { to: '/account/preferences', label: t('nav.preferences'), icon: I(SlidersHorizontal) },
        ]} />
        {roles.some((r) => r === 'AD' || r === 'AU' || r === 'SV') && <Group>Unit</Group>}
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
          { to: '/admin/system?tab=ai', label: 'AI service', icon: I(Cpu), roles: ['AD'], active: (p, sp) => p === '/admin/system' && sp.get('tab') === 'ai' },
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
  const toggle = () => { if (window.innerWidth <= 1100) { setNarrowOpen(!narrowOpen); return; } setOpen(!open); setPanelPref(officer, !open); };
  const caseId = loc.pathname.match(/^\/cases\/(CR-[\d-]+)/)?.[1];
  return (
    <>
      <a href="#main" className="sr-only">Skip to content</a>
      <div className={`app ${open ? '' : 'collapsed'} ${narrowOpen ? 'panel-open' : ''}`}>
        <Rail onTogglePanel={toggle} panelOpen={open} unread={unread} />
        <aside className="secpanel" aria-label="Section">{panelFor(loc.pathname)}</aside>
        <div className="content" id="main">
          <div className="bell"><Bell /></div>
          <OfflineBar />
          <main className="main">{children}</main>
        </div>
      </div>
      <CommandPalette />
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
  return <span className="device"><span className="dot" />This computer: <span className="mono">STN-JPR-DESK-04</span>, certificate valid</span>;
}
export function SystemLayout({ children }: { children: ReactNode }) {
  return <div className="system-page"><div className="box enter">{children}</div></div>;
}

export type { Key };
