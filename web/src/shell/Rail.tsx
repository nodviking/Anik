// Icon rail: global, always visible. Search, Home, Cases, Inbox, Boards; then New, Settings, Help and the officer.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Search, Home, FolderOpen, Inbox, LayoutGrid, Plus, Settings, HelpCircle, ShieldCheck, PanelLeft, User, Lock, LogOut, Building2, FilePlus2, Upload, MessageSquare } from 'lucide-react';
import { auth } from '../lib/api';
import { bumpSession, useSession } from '../shells/session';
import { initials } from './util';
import { openPalette } from './CommandPalette';
import { activeNav } from './navMap';
import { t } from '../i18n';

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden>
      <rect x="0" y="0" width="28" height="28" rx="9" fill="var(--ink)" />
      <path d="M5 14c2.6-4.2 5.6-6.3 9-6.3s6.4 2.1 9 6.3c-2.6 4.2-5.6 6.3-9 6.3S7.6 18.2 5 14z" fill="none" stroke="var(--ink-inv)" strokeWidth="1.75" />
      <circle cx="14" cy="14" r="3.2" fill="var(--accent)" />
    </svg>
  );
}

function RailLink({ to, label, icon, active, badge }: { to: string; label: string; icon: ReactNode; active?: boolean; badge?: boolean }) {
  return (
    <NavLink to={to} className={() => `railbtn plain ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} aria-label={label}>
      {icon}{badge && <span className="badge" aria-hidden />}<span className="tip" role="tooltip">{label}</span>
    </NavLink>
  );
}

export function Rail({ onTogglePanel, panelOpen, unread }: { onTogglePanel?: () => void; panelOpen: boolean; unread: number }) {
  const s = useSession();
  const loc = useLocation();
  const nav = useNavigate();
  const [menu, setMenu] = useState<'new' | 'me' | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(null); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  useEffect(() => setMenu(null), [loc.pathname]);
  const roles = s?.roles || [];
  const p = loc.pathname;
  const caseId = p.match(/^\/cases\/(CR-[\d-]+)/)?.[1];
  const railOn = activeNav(p, loc.search).rail;
  const canCase = roles.some((r) => r === 'IO' || r === 'SV');
  return (
    <nav className="rail" aria-label="Main" ref={ref}>
      <Link to="/home" className="logo plain" aria-label="TRINETRA home"><Logo /></Link>
      {onTogglePanel && <button className="railbtn" onClick={onTogglePanel} aria-label={panelOpen ? 'Hide section panel' : 'Show section panel'} aria-pressed={panelOpen}><PanelLeft size={18} strokeWidth={1.75} /><span className="tip">{panelOpen ? 'Hide panel' : 'Show panel'}</span></button>}
      <button className="railbtn" onClick={() => openPalette()} aria-label="Search (Ctrl K)"><Search size={18} strokeWidth={1.75} /><span className="tip">Search, Ctrl K</span></button>
      <RailLink to="/home" label="Home" icon={<Home size={18} strokeWidth={1.75} />} active={railOn === 'home'} />
      {roles.some((r) => r !== 'AD') && <RailLink to="/cases" label={t('nav.cases')} icon={<FolderOpen size={18} strokeWidth={1.75} />} active={railOn === 'cases'} />}
      <RailLink to="/inbox" label={unread ? `Inbox, ${unread} unread` : 'Inbox'} icon={<Inbox size={18} strokeWidth={1.75} />} badge={unread > 0} active={railOn === 'inbox'} />
      {roles.some((r) => ['IO', 'AN', 'SV', 'RV'].includes(r)) && <RailLink to="/boards" label="Boards" icon={<LayoutGrid size={18} strokeWidth={1.75} />} active={railOn === 'boards'} />}
      <div className="sp" />
      {roles.some((r) => ['IO', 'AN', 'SV'].includes(r)) && (
        <div style={{ position: 'relative' }}>
          <button className="railbtn new" aria-haspopup="menu" aria-expanded={menu === 'new'} onClick={() => setMenu(menu === 'new' ? null : 'new')} aria-label="New"><Plus size={20} strokeWidth={2} /><span className="tip">New</span></button>
          {menu === 'new' && (
            <div className="railmenu" role="menu">
              <div className="mh">New</div>
              {canCase && <button role="menuitem" onClick={() => nav('/cases/new')}><FilePlus2 size={16} />Case</button>}
              <button role="menuitem" onClick={() => nav(caseId ? `/cases/${caseId}/evidence/upload` : '/cases?pick=upload')}><Upload size={16} />Evidence upload</button>
              <button role="menuitem" onClick={() => nav(caseId ? `/cases/${caseId}/assistant` : '/cases?pick=ask')}><MessageSquare size={16} />Question</button>
            </div>
          )}
        </div>
      )}
      <NavLink to={roles.includes('AD') ? '/admin' : '/account/profile'} className={() => `railbtn gear plain ${railOn === 'settings' ? 'active' : ''}`} aria-current={railOn === 'settings' ? 'page' : undefined} aria-label="Settings"><Settings size={18} strokeWidth={1.75} /><span className="tip">Settings</span></NavLink>
      <RailLink to="/security" label="Security" icon={<ShieldCheck size={18} strokeWidth={1.75} />} active={railOn === 'security'} />
      <RailLink to="/help" label="Help (F1)" icon={<HelpCircle size={18} strokeWidth={1.75} />} active={railOn === 'help'} />
      {s && (
        <div style={{ position: 'relative' }}>
          <button className="railbtn" aria-haspopup="menu" aria-expanded={menu === 'me'} onClick={() => setMenu(menu === 'me' ? null : 'me')} aria-label={`Officer menu, ${s.officer.name}`}><span className="avatar">{initials(s.officer.name)}</span><span className="tip">{s.officer.name}</span></button>
          {menu === 'me' && (
            <div className="railmenu" role="menu">
              <div className="mh"><strong style={{ color: 'var(--ink)' }}>{s.officer.name}</strong><br /><span className="mono">{s.officer.id}</span> · {s.roles.join(', ')}</div>
              <Link role="menuitem" to="/account/profile" className="plain"><User size={16} />{t('menu.profile')}</Link>
              {s.officer.postings.length > 1 && <Link role="menuitem" to="/login/unit" className="plain"><Building2 size={16} />{t('menu.switchUnit')}</Link>}
              <button role="menuitem" onClick={() => { auth.lock(); bumpSession(); nav('/session/locked'); }}><Lock size={16} />{t('menu.lock')}</button>
              <div className="sep" />
              <button role="menuitem" onClick={() => { auth.logout(); bumpSession(); nav('/logout?reason=you'); }}><LogOut size={16} />{t('menu.signout')}</button>
            </div>
          )}
        </div>
      )}
    </nav>
  );
}
