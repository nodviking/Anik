// App shell, v6: a dark frame holds a narrow icon rail and a warm grey stage. A case opens as a workspace: a round
// close button, the case title and pill tabs on top (Overview, Records, Analyse, Map, Ask, Findings and report), a
// collapsible activity panel on the right and the date scrubber along the bottom. Pills keep the chosen dates,
// subject and files, so a filter set on one tab holds on the next.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Building2, FolderOpen, HelpCircle, Home as HomeIcon, Lock, LogOut, PanelRight, Plus, Search, Settings, User, X } from 'lucide-react';
import { auth, me } from '../lib/api';
import { v5Case } from '../lib/v5';
import { LangPicker } from '../components/v5/v5ui';
import { db } from '../server/store';
import { t, useLang, type Key } from '../i18n';
import { applyPrefs, bumpSession, useSession } from './session';
import { Logo } from '../shell/Rail';
import { CommandPalette, openPalette } from '../shell/CommandPalette';
import { initials } from '../shell/util';
import { pathOk, useRoutesVersion } from '../routeAccess';
import { Walkthrough } from '../components/Saathi';
import { ActivityPanel, Scrubber } from '../components/v5/workspace';

const HELP: [RegExp, string][] = [[/\/mapping/, 'map-operator-columns'], [/\/evidence\//, 'read-quality-report'], [/\/assistant/, 'ask-the-assistant'],
  [/\/findings/, 'verify-a-finding'], [/\/location/, 'how-location-works'], [/\/upload/, 'add-evidence-files']];
export function helpFor(path: string) { const m = HELP.find(([re]) => re.test(path)); return m ? `/help/${m[1]}` : '/help'; }

const SCOPE_KEYS = ['from', 'to', 'subject', 'files'];
/** The scope part of the current query (dates, subject, files), to carry across tabs. */
function scopeOf(search: string) {
  const sp = new URLSearchParams(search);
  const out = new URLSearchParams();
  for (const k of SCOPE_KEYS) { const v = sp.get(k); if (v) out.set(k, v); }
  const s = out.toString();
  return s ? `?${s}` : '';
}

export function SevChip({ s }: { s?: string }) {
  if (!s) return null;
  const name: Record<string, string> = { S1: t('sev.S1'), S2: t('sev.S2'), S3: t('sev.S3'), S4: t('sev.S4') };
  return <span className={`sev ${s}`} title={s}>{name[s] || s}</span>;
}

// ---------- rail ----------
function RailLink({ to, label, icon, on }: { to: string; label: string; icon: ReactNode; on: boolean }) {
  return (
    <NavLink to={to} className={() => `v6rail-btn plain ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined} aria-label={label}>
      {icon}<span className="tip" role="tooltip">{label}</span>
    </NavLink>
  );
}

function OfficerMenu() {
  useLang();
  const s = useSession();
  const nav = useNavigate();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  useEffect(() => setOpen(false), [loc.pathname]);
  if (!s) return null;
  return (
    <div className="v6officer" ref={ref}>
      <button type="button" className="v6rail-btn avatar-btn" aria-haspopup="menu" aria-expanded={open} aria-label={t('menu.officer', { name: s.officer.name })} onClick={() => setOpen(!open)}>
        <span className="avatar">{initials(s.officer.name)}</span>
      </button>
      {open && (
        <div className="menu v6officer-menu" role="menu">
          <div className="mh"><strong>{s.officer.name}</strong><br /><span className="small muted">{s.officer.designation}</span></div>
          <Link role="menuitem" to="/account/profile" className="plain"><User size={16} />{t('menu.profile')}</Link>
          {s.officer.postings.length > 1 && <Link role="menuitem" to="/login/unit" className="plain"><Building2 size={16} />{t('menu.switchUnit')}</Link>}
          <button type="button" role="menuitem" onClick={() => { auth.lock(); bumpSession(); nav('/session/locked'); }}><Lock size={16} />{t('menu.lock')}</button>
          <div className="sep" />
          <button type="button" role="menuitem" onClick={() => { auth.logout(); bumpSession(); nav('/logout?reason=you'); }}><LogOut size={16} />{t('menu.signout')}</button>
        </div>
      )}
    </div>
  );
}

function Rail6() {
  useLang();
  useRoutesVersion();
  const s = useSession();
  const loc = useLocation();
  const nav = useNavigate();
  const p = loc.pathname;
  const roles = s?.roles || [];
  const area = /^\/cases(\/|$)/.test(p) ? 'cases' : /^\/(account|admin|reference)/.test(p) ? 'settings' : /^\/help/.test(p) ? 'help' : /^\/search/.test(p) ? 'search' : 'home';
  return (
    <nav className="v6rail" aria-label={t('nav.main')}>
      <Link to="/home" className="plain v6logo" aria-label={t('nav.homeLogo')}><Logo size={34} /></Link>
      <RailLink to="/home" label={t('nav.home')} icon={<HomeIcon size={20} strokeWidth={1.75} />} on={area === 'home'} />
      {roles.some((r) => r !== 'AD') && <RailLink to="/cases" label={t('nav.cases')} icon={<FolderOpen size={20} strokeWidth={1.75} />} on={area === 'cases'} />}
      <button type="button" className={`v6rail-btn ${area === 'search' ? 'on' : ''}`} aria-label={t('nav.searchKey')} onClick={() => openPalette()}><Search size={20} strokeWidth={1.75} /><span className="tip" role="tooltip">{t('nav.searchKey')}</span></button>
      <div className="grow" />
      {roles.some((r) => r === 'IO' || r === 'SV') && pathOk('/cases/new') && (
        <button type="button" className="v6rail-btn add" aria-label={t('nav.newCase')} onClick={() => nav('/cases/new')}><Plus size={22} strokeWidth={2} /><span className="tip" role="tooltip">{t('nav.newCase')}</span></button>
      )}
      <RailLink to={roles.includes('AD') ? '/admin' : '/account/profile'} label={t('nav.settings')} icon={<Settings size={20} strokeWidth={1.75} />} on={area === 'settings'} />
      <RailLink to="/help" label={t('nav.help')} icon={<HelpCircle size={20} strokeWidth={1.75} />} on={area === 'help'} />
      <OfficerMenu />
    </nav>
  );
}

// ---------- top bars ----------
const CASE_TABS: { key: Key; to: string; match: RegExp }[] = [
  { key: 'tab.overview', to: '', match: /^\/cases\/[^/]+(\/evidence.*)?$/ },
  { key: 'tab.records', to: '/records', match: /\/records/ },
  { key: 'tab.analyse', to: '/analysis', match: /\/analysis(?!\/location)|\/network/ },
  { key: 'tab.map', to: '/analysis/location', match: /\/analysis\/location/ },
  { key: 'tab.ask', to: '/assistant', match: /\/assistant/ },
  { key: 'tab.findings', to: '/findings', match: /\/findings/ },
];

function CaseTop({ caseId, activity, toggleActivity }: { caseId: string; activity: boolean; toggleActivity: () => void }) {
  useLang();
  useRoutesVersion();
  const loc = useLocation();
  const q = useQuery({ queryKey: [caseId, 'v5overview'], queryFn: () => v5Case.overview(caseId), retry: false });
  const b = `/cases/${caseId}`;
  const keep = scopeOf(loc.search);
  return (
    <header className="v6top">
      <div className="v6top-title">
        <Link to="/cases" className="roundbtn plain" aria-label={t('tab.closeCase')} title={t('tab.closeCase')}><X size={18} /></Link>
        <div className="v6case-name">
          <div className="nm" data-data title={q.data?.title}>{q.data?.title || caseId}</div>
          <div className="small muted"><span className="mono">{caseId}</span>{q.data?.body?.severity && <> <SevChip s={q.data.body.severity} /></>}</div>
        </div>
      </div>
      <nav className="pills v6tabs" aria-label={t('tab.case')}>
        {CASE_TABS.filter((x) => pathOk(b + x.to)).map((x) => {
          const on = x.match.test(loc.pathname);
          return <Link key={x.key} to={b + x.to + keep} className={`pill ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined}>{t(x.key)}</Link>;
        })}
      </nav>
      <div className="v6top-tools">
        <Lang />
        <button type="button" className="roundbtn" aria-pressed={activity} aria-label={t('act.toggle')} title={t('act.toggle')} onClick={toggleActivity}><PanelRight size={18} /></button>
      </div>
    </header>
  );
}

const SETTINGS: { group: Key; roles?: string[]; items: { to: string; key: Key; roles?: string[] }[] }[] = [
  { group: 'set.mine', items: [{ to: '/account/profile', key: 'nav.profile' }, { to: '/account/security', key: 'nav.security' }, { to: '/account/preferences', key: 'nav.preferences' }] },
  { group: 'set.unit', roles: ['AD', 'AU', 'SV', 'IO', 'AN'], items: [
    { to: '/admin', key: 'set.overview', roles: ['AD'] }, { to: '/admin/users', key: 'set.users', roles: ['AD'] }, { to: '/admin/roles', key: 'set.roles', roles: ['AD', 'AU'] },
    { to: '/admin/retention', key: 'set.retention', roles: ['AD', 'SV', 'AU'] }, { to: '/admin/audit', key: 'set.audit', roles: ['AD', 'AU'] },
    { to: '/admin/system', key: 'set.health', roles: ['AD', 'AU'] }, { to: '/admin/backups', key: 'set.backups', roles: ['AD', 'AU'] },
    { to: '/reference/towers', key: 'set.towers', roles: ['AD', 'SV', 'IO', 'AN'] }] },
];

function SettingsTop() {
  useLang();
  useRoutesVersion();
  const s = useSession();
  const loc = useLocation();
  const roles = s?.roles || [];
  const vis = (it: { to: string; roles?: string[] }) => (!it.roles || it.roles.some((r) => (roles as string[]).includes(r))) && pathOk(it.to);
  const groups = SETTINGS.map((g) => ({ ...g, items: g.items.filter(vis) })).filter((g) => g.items.length);
  const cur = groups.find((g) => g.items.some((i) => loc.pathname === i.to || (i.to !== '/admin' && loc.pathname.startsWith(i.to)))) || groups[0];
  return (
    <header className="v6top settings">
      <div className="v6top-title"><div className="v6case-name"><div className="nm">{t('nav.settings')}</div></div></div>
      <div className="v6set-nav">
        <nav className="pills" aria-label={t('nav.settings')}>
          {groups.map((g) => <Link key={g.group} to={g.items[0].to} className={`pill ${g === cur ? 'on' : ''}`} aria-current={g === cur ? 'true' : undefined}>{t(g.group)}</Link>)}
        </nav>
        {cur && <nav className="pills sub" aria-label={t(cur.group)}>
          {cur.items.map((i) => { const on = loc.pathname === i.to || (i.to !== '/admin' && loc.pathname.startsWith(i.to)); return <Link key={i.to} to={i.to} className={`pill ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined}>{t(i.key)}</Link>; })}
        </nav>}
      </div>
      <div className="v6top-tools"><Lang /></div>
    </header>
  );
}

function PlainTop() {
  return <header className="v6top plain"><div className="grow" /><div className="v6top-tools"><Lang /></div></header>;
}

function Lang() {
  return <LangPicker compact onPick={(l) => { void me.savePrefs({ language: l }).then((np) => { applyPrefs(np); bumpSession(); }).catch(() => undefined); }} />;
}

// ---------- frame ----------
const ACT_KEY = 'anik.activity';
function activityPref(): boolean { try { return localStorage.getItem(ACT_KEY) !== '0'; } catch { return true; } }

export function Frame({ children, kind = 'global' }: { children: ReactNode; kind?: 'global' | 'settings' | 'case' }) {
  const loc = useLocation();
  const { caseId = '' } = useParams();
  const [activity, setActivity] = useState(activityPref);
  const toggle = () => { const n = !activity; setActivity(n); try { localStorage.setItem(ACT_KEY, n ? '1' : '0'); } catch { /* private window */ } };
  const isCase = kind === 'case' && !!caseId && loc.pathname !== '/cases/new';
  return (
    <>
      <a href="#main" className="sr-only">{t('nav.skip')}</a>
      <div className="v6app">
        <Rail6 />
        <div className={`v6stage ${isCase ? 'case' : ''}`}>
          {isCase ? <CaseTop caseId={caseId} activity={activity} toggleActivity={toggle} /> : kind === 'settings' ? <SettingsTop /> : <PlainTop />}
          <div className="v6body">
            <main className="main v6main" id="main">{children}</main>
            {isCase && activity && <ActivityPanel caseId={caseId} onClose={toggle} />}
          </div>
          {isCase && <Scrubber caseId={caseId} />}
        </div>
      </div>
      <CommandPalette />
      <Walkthrough />
    </>
  );
}

export function GlobalShell({ children }: { children: ReactNode }) {
  const loc = useLocation();
  return <Frame kind={/^\/(account|admin|reference)/.test(loc.pathname) ? 'settings' : 'global'}>{children}</Frame>;
}
export function AccountShell({ children }: { children: ReactNode }) { return <Frame kind="settings">{children}</Frame>; }
export function AdminShell({ children }: { children: ReactNode }) { return <Frame kind="settings">{children}</Frame>; }
export function CaseShell({ children }: { children: ReactNode }) { return <Frame kind="case">{children}</Frame>; }

// ---------- access and system layouts ----------
export function AccessLayout({ children, under, split }: { children: ReactNode; side?: ReactNode; under?: ReactNode; split?: ReactNode }) {
  if (split) {
    return (
      <div className="access">
        <div className="access-split enter">
          <div className="access-pane">{children}</div>
          <div className="access-hero" aria-hidden="true">{split}</div>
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
  const d = db.devices.find((x) => x.id === 'STN-JPR-DESK-04');
  const ok = d?.status !== 'Revoked';
  return <span className="device"><span className="dot" style={ok ? undefined : { background: 'var(--danger)' }} />{t('dev.this')} <span className="mono">STN-JPR-DESK-04</span>, {ok ? t('dev.ok') : t('dev.revoked')}</span>;
}
export function SystemLayout({ children }: { children: ReactNode }) {
  return <div className="system-page"><div className="box enter">{children}</div></div>;
}

export type { Key };
