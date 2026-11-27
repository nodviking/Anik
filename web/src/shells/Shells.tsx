// Fixed shells: top bar, global navigation, case strip and case navigation, account and admin navigation.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Search, Inbox, HelpCircle, ChevronDown, LayoutDashboard, FolderOpen, ListChecks, UserSearch, FileText, BookOpen, Database, Eye, Settings, User, Shield, SlidersHorizontal,
  Keyboard, FileStack, Table2, Users, BarChart3, Share2, MessageSquare, LayoutGrid, CheckSquare, ScrollText, NotebookPen, Link2, Scale, History, Lock, LogOut, Building2, Menu,
  KeyRound, ServerCog, HardDrive, ShieldCheck, ArrowLeft, Trash2,
} from 'lucide-react';
import { auth, cases, inbox, officerName } from '../lib/api';
import { t, useLang, type Key } from '../i18n';
import { bumpSession, useSession } from './session';
import { fmtDate } from '../lib/format';
import { Status, Banner } from '../components/ui';
import type { Role } from '../server/types';

function useUnread() {
  const s = useSession();
  return useQuery({ queryKey: ['inbox-count', s?.officer.id], queryFn: async () => inbox.unread(), refetchInterval: 15000, enabled: !!s }).data ?? 0;
}

export function TopBar({ onMenu }: { onMenu?: () => void }) {
  useLang();
  const s = useSession();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const unread = useUnread();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  const unit = s?.officer.postings.find((p) => p.unitId === s.unitId);
  return (
    <header className="topbar" role="banner">
      {onMenu && <button className="topbtn menu-toggle" onClick={onMenu} aria-label="Menu"><Menu size={18} /> Menu</button>}
      <Link to="/dashboard" className="brand plain" aria-label="TRINETRA, go to dashboard"><span className="mark" aria-hidden />Trinetra<span className="period">.</span></Link>
      {s && <span className="unit" title="Working unit">{unitLabel(s.unitId)}{unit?.readOnly ? ', read-only' : ''}</span>}
      <form className="topsearch" role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) nav(`/search?q=${encodeURIComponent(q.trim())}`); }}>
        <Search size={18} aria-hidden />
        <input id="global-search" aria-label="Search" placeholder={t('top.search')} value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <div style={{ flex: 1 }} />
      <Link to="/inbox" className="topbtn plain" aria-label={`Inbox, ${unread} unread`}><Inbox size={18} aria-hidden /><span className="lbl">{t('top.inbox')}</span>{unread > 0 && <span className="count">{unread}</span>}</Link>
      <Link to={helpFor(location.pathname)} className="topbtn plain" title="Help for this page (F1)" aria-label="Help"><HelpCircle size={18} aria-hidden /></Link>
      {s && (
        <div style={{ position: 'relative' }} ref={ref}>
          <button className="topbtn dark" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><span className="lbl">{s.officer.name}</span><span className="orb"><ChevronDown size={15} aria-hidden /></span></button>
          {open && (
            <div className="menu" role="menu">
              <div style={{ padding: '6px 14px 10px' }} className="small muted">{s.officer.id} · {s.roles.join(', ')}</div>
              <Link role="menuitem" to="/account/profile" className="plain" onClick={() => setOpen(false)}><User size={18} />{t('menu.profile')}</Link>
              {s.officer.postings.length > 1 && <Link role="menuitem" to="/login/unit" className="plain" onClick={() => setOpen(false)}><Building2 size={18} />{t('menu.switchUnit')}</Link>}
              <button role="menuitem" onClick={() => { auth.lock(); bumpSession(); nav('/session/locked'); }}><Lock size={18} />{t('menu.lock')}</button>
              <div className="sep" />
              <button role="menuitem" onClick={() => { auth.logout(); bumpSession(); nav('/logout?reason=you'); }}><LogOut size={18} />{t('menu.signout')}</button>
            </div>
          )}
        </div>
      )}
    </header>
  );
}

import { unitName } from '../lib/api';
const unitLabel = (id: string) => unitName(id);
const HELP: [RegExp, string][] = [[/\/mapping/, 'map-operator-columns'], [/\/quality/, 'read-quality-report'], [/\/assistant/, 'ask-the-assistant'], [/\/boards/, 'build-a-board'], [/\/findings/, 'verify-a-finding'], [/\/location/, 'read-the-map'], [/\/upload/, 'add-evidence-files'], [/\/reports/, 'write-a-report'], [/\/common/, 'find-common-numbers']];
export function helpFor(path: string) { const m = HELP.find(([re]) => re.test(path)); return m ? `/help/${m[1]}` : '/help'; }

interface NavItem { to: string; k: Key; icon: ReactNode; roles?: Role[]; end?: boolean; sub?: boolean }
function NavList({ items, roles }: { items: NavItem[]; roles: Role[] }) {
  useLang();
  return <>{items.filter((i) => !i.roles || i.roles.some((r) => roles.includes(r))).map((i) => (
    <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => `plain ${isActive ? 'active' : ''} ${i.sub ? 'sub' : ''}`}>{!i.sub && i.icon}{t(i.k)}</NavLink>
  ))}</>;
}

const GLOBAL: NavItem[] = [
  { to: '/dashboard', k: 'nav.dashboard', icon: <LayoutDashboard size={20} /> },
  { to: '/cases', k: 'nav.cases', icon: <FolderOpen size={20} />, roles: ['IO', 'AN', 'SV', 'RV', 'AU'] },
  { to: '/search', k: 'nav.search', icon: <Search size={20} /> },
  { to: '/inbox', k: 'nav.inbox', icon: <Inbox size={20} /> },
  { to: '/tasks', k: 'nav.tasks', icon: <ListChecks size={20} /> },
  { to: '/records-check', k: 'nav.recordsCheck', icon: <UserSearch size={20} />, roles: ['IO', 'SV', 'AU'] },
  { to: '/requisitions', k: 'nav.requisitions', icon: <FileText size={20} />, roles: ['IO', 'SV', 'AU'] },
  { to: '/playbooks', k: 'nav.playbooks', icon: <BookOpen size={20} /> },
  { to: '/reference/towers', k: 'nav.reference', icon: <Database size={20} />, roles: ['IO', 'AN', 'SV', 'AD'] },
  { to: '/supervision', k: 'nav.supervision', icon: <Eye size={20} />, roles: ['SV'] },
  { to: '/admin', k: 'nav.admin', icon: <Settings size={20} />, roles: ['AD', 'AU'] },
];

export function Frame({ nav, children }: { nav: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  return (
    <>
      <a href="#main" className="sr-only">Skip to content</a>
      <TopBar onMenu={() => setOpen(!open)} />
      <div className="shell">
        <nav className={`leftnav ${open ? 'open' : ''}`} aria-label="Navigation">{nav}</nav>
        <div className="content" id="main"><OfflineBanner /><MaintenanceBanner />{children}</div>
      </div>
    </>
  );
}

export function GlobalShell({ children }: { children: ReactNode }) {
  const s = useSession();
  const roles = s?.roles || [];
  const loc = useLocation();
  const refNav = loc.pathname.startsWith('/reference');
  return (
    <Frame nav={<>
      <NavList items={GLOBAL} roles={roles} />
      {refNav && <div style={{ marginTop: 4 }}>
        {[['/reference/towers', 'Cell towers'], ['/reference/operator-formats', 'Operator file formats'], ['/reference/ip-ranges', 'IP ranges and service numbers']].map(([to, l]) => <NavLink key={to} to={to} className={({ isActive }) => `plain sub ${isActive ? 'active' : ''}`}>{l}</NavLink>)}
      </div>}
    </>}><main className="main">{children}</main></Frame>
  );
}

export function AccountShell({ children }: { children: ReactNode }) {
  const s = useSession();
  return (
    <Frame nav={<>
      <Link to="/dashboard" className="plain back"><ArrowLeft size={18} />Back to dashboard</Link>
      <div className="navlabel label">Account</div>
      <NavList roles={s?.roles || []} items={[{ to: '/account/profile', k: 'nav.profile', icon: <User size={20} /> }, { to: '/account/security', k: 'nav.security', icon: <Shield size={20} /> }, { to: '/account/preferences', k: 'nav.preferences', icon: <SlidersHorizontal size={20} /> }]} />
      <div className="navlabel label">Help</div>
      <NavList roles={s?.roles || []} items={[{ to: '/help', k: 'nav.help', icon: <HelpCircle size={20} />, end: false }, { to: '/help/shortcuts', k: 'nav.shortcuts', icon: <Keyboard size={20} /> }]} />
    </>}><main className="main">{children}</main></Frame>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const s = useSession();
  const roles = s?.roles || [];
  const items: [string, string, ReactNode, Role[]][] = [
    ['/admin', 'Overview', <LayoutDashboard size={20} />, ['AD']], ['/admin/users', 'Users', <Users size={20} />, ['AD']], ['/admin/roles', 'Roles', <KeyRound size={20} />, ['AD', 'AU']],
    ['/admin/units', 'Units', <Building2 size={20} />, ['AD']], ['/admin/retention', 'Retention', <Trash2 size={20} />, ['AD', 'SV', 'AU']], ['/admin/audit', 'Audit log', <ScrollText size={20} />, ['AD', 'AU']],
    ['/admin/audit/verify', 'Audit verification', <ShieldCheck size={20} />, ['AD', 'AU']], ['/admin/system', 'System health', <ServerCog size={20} />, ['AD']], ['/admin/backups', 'Backups', <HardDrive size={20} />, ['AD']],
  ];
  return (
    <Frame nav={<>
      <Link to="/dashboard" className="plain back"><ArrowLeft size={18} />Back to dashboard</Link>
      <div className="navlabel label">Administration</div>
      {items.filter((i) => i[3].some((r) => roles.includes(r))).map(([to, l, ic]) => <NavLink key={to} to={to} end className={({ isActive }) => `plain ${isActive ? 'active' : ''}`}>{ic}{l}</NavLink>)}
    </>}><main className="main">{children}</main></Frame>
  );
}

export function CaseShell({ children }: { children: ReactNode }) {
  useLang();
  const { caseId = '' } = useParams();
  const s = useSession();
  const roles = s?.roles || [];
  const q = useQuery({ queryKey: [caseId, 'strip'], queryFn: () => cases.get(caseId), retry: false });
  const loc = useLocation();
  const inAnalysis = /\/analysis|\/network/.test(loc.pathname);
  const base = `/cases/${caseId}`;
  const items: NavItem[] = [
    { to: base, k: 'nav.overview', icon: <LayoutGrid size={20} />, end: true },
    { to: `${base}/evidence`, k: 'nav.evidence', icon: <FileStack size={20} /> },
    { to: `${base}/records`, k: 'nav.records', icon: <Table2 size={20} />, roles: ['IO', 'AN', 'SV', 'RV'] },
    { to: `${base}/subjects`, k: 'nav.subjects', icon: <Users size={20} />, roles: ['IO', 'AN', 'SV', 'RV'] },
  ];
  const analysis: NavItem[] = [
    { to: `${base}/analysis/contacts`, k: 'nav.contacts', icon: null, sub: true }, { to: `${base}/analysis/common`, k: 'nav.common', icon: null, sub: true },
    { to: `${base}/analysis/timeline`, k: 'nav.timeline', icon: null, sub: true }, { to: `${base}/analysis/location`, k: 'nav.location', icon: null, sub: true },
    { to: `${base}/analysis/colocation`, k: 'nav.colocation', icon: null, sub: true }, { to: `${base}/analysis/devices`, k: 'nav.devices', icon: null, sub: true },
    { to: `${base}/analysis/ipdr`, k: 'nav.ipdr', icon: null, sub: true }, { to: `${base}/analysis/patterns`, k: 'nav.patterns', icon: null, sub: true },
  ];
  const rest: NavItem[] = [
    { to: `${base}/network`, k: 'nav.network', icon: <Share2 size={20} />, roles: ['IO', 'AN', 'SV', 'RV'] },
    { to: `${base}/assistant`, k: 'nav.assistant', icon: <MessageSquare size={20} />, roles: ['IO', 'AN', 'SV', 'RV'] },
    { to: `${base}/boards`, k: 'nav.boards', icon: <LayoutGrid size={20} />, roles: ['IO', 'AN', 'SV', 'RV'] },
    { to: `${base}/findings`, k: 'nav.findings', icon: <CheckSquare size={20} />, roles: ['IO', 'AN', 'SV', 'RV'] },
    { to: `${base}/reports`, k: 'nav.reports', icon: <FileText size={20} />, roles: ['IO', 'AN', 'SV', 'RV'] },
    { to: `${base}/notes`, k: 'nav.notes', icon: <NotebookPen size={20} />, roles: ['IO', 'AN', 'SV', 'RV'] },
    { to: `${base}/tasks`, k: 'nav.caseTasks', icon: <ListChecks size={20} />, roles: ['IO', 'AN', 'SV'] },
    { to: `${base}/linked`, k: 'nav.linked', icon: <Link2 size={20} />, roles: ['IO', 'AN', 'SV'] },
    { to: `${base}/legal`, k: 'nav.legal', icon: <Scale size={20} />, roles: ['IO', 'SV', 'RV', 'AU'] },
    { to: `${base}/members`, k: 'nav.members', icon: <Users size={20} />, roles: ['IO', 'SV', 'AU'] },
    { to: `${base}/activity`, k: 'nav.activity', icon: <History size={20} />, roles: ['IO', 'SV', 'RV', 'AU'] },
    { to: `${base}/settings`, k: 'nav.settings', icon: <Settings size={20} />, roles: ['IO', 'SV'] },
  ];
  const c = q.data?.c;
  const views = c ? (q.data as unknown as { c: { id: string } }) : null;
  void views;
  return (
    <Frame nav={<>
      <Link to="/cases" className="plain back"><ArrowLeft size={18} />{t('nav.allCases')}</Link>
      <div style={{ height: 6 }} />
      <NavList items={items} roles={roles} />
      {roles.some((r) => ['IO', 'AN', 'SV', 'RV'].includes(r)) && <>
        <NavLink to={`${base}/analysis`} end className={({ isActive }) => `plain ${isActive || inAnalysis ? 'active' : ''}`}><BarChart3 size={20} />{t('nav.analysis')}</NavLink>
        <NavList items={analysis} roles={roles} />
      </>}
      <NavList items={rest} roles={roles} />
    </>}>
      {c && (
        <div className="casestrip" aria-label="Case">
          <span className="cid">{c.id}</span>
          <span className="ctitle">{c.title}</span>
          <span className="meta">
            <Status s={c.status} quiet={c.status !== 'Active'} />
            <span>{t('strip.io')}: {officerName(q.data!.lead)}</span>
            <span>{c.legalHold ? <strong>{t('strip.hold')}: placed {fmtDate(c.legalHold.at)}</strong> : t('strip.noHold')}</span>
            <span>{t('strip.retention')}: {c.retentionDate ? `until ${fmtDate(c.retentionDate)}` : 'starts at closure'}</span>
            {q.data!.mode === 'read' && <span className="tag">Read-only for you</span>}
          </span>
        </div>
      )}
      <main className="main">
        {c && (c.status === 'Closed' || c.status === 'Archived') && <Banner>This case was closed on {fmtDate(c.closedAt)} and is read-only.</Banner>}
        {children}
      </main>
    </Frame>
  );
}

function OfflineBanner() {
  const [off, setOff] = useState(!navigator.onLine);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    const on = () => setOff(false), offf = () => setOff(true);
    window.addEventListener('online', on); window.addEventListener('offline', offf);
    const id = setInterval(() => { if (!navigator.onLine) setTries((x) => x + 1); }, 5000);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', offf); clearInterval(id); };
  }, []);
  if (!off) return null;
  return <div style={{ padding: '16px 32px 0' }}><Banner link={{ label: 'Connection status', to: '/offline' }}>{t('state.offline')} Attempt {tries + 1} at {new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}.</Banner></div>;
}
function MaintenanceBanner() { return null; }

export function AccessLayout({ children, side }: { children: ReactNode; side?: ReactNode }) {
  return (
    <div className="access">
      <div className="access-card">
        <div className="access-side" aria-label="About TRINETRA">
          <div className="tagline">CDR and IPDR investigation workspace</div>
          <div>
            <p className="lede"><b>TRINETRA</b> keeps every call record, tower and IPDR session of a case traceable to the exact row it came from, so findings stand up to a supervisor and a court.</p>
            <div className="hero">Trinetra<span className="dot" /></div>
            <div style={{ marginTop: 24 }}>{side || <LegalNotice />}</div>
          </div>
        </div>
        <div className="access-form">{children}</div>
      </div>
    </div>
  );
}
export function LegalNotice() {
  return (
    <div className="notice">
      <strong>Authorised use only.</strong> This system holds records obtained under legal authority for specific investigations. Every sign-in, search, view and export is recorded in an unchangeable audit log. Use it only for cases you are assigned to.
      <div style={{ marginTop: 8 }} className="mono small">Server TRN-JPR-01 · TRINETRA 1.0.0 · Cyber Police Station, Jaipur · training data</div>
    </div>
  );
}

export function SystemLayout({ children }: { children: ReactNode }) {
  return <div className="system-page"><div className="box enter">{children}</div></div>;
}
