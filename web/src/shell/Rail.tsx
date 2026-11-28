// Icon rail: global navigation anchor. Single Logo here; panel toggle appears only when collapsed/hidden;
// officer avatar menu appears here only when the section panel is closed so nothing repeats on screen.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Home, FolderOpen, Inbox, Search, Plus, LayoutGrid, Settings, HelpCircle, ShieldCheck, PanelLeft, User, Lock, LogOut, Building2 } from 'lucide-react';
import { auth } from '../lib/api';
import { bumpSession, useSession } from '../shells/session';
import { initials } from './util';
import { activeNav } from './navMap';
import { t } from '../i18n';
import { openPalette } from './CommandPalette';

/** The ANIK mark: a diagonal stroke joined to a dot, white on an ink tile (logo/anik-logo.svg is the source). */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" aria-hidden>
      <rect width="128" height="128" rx="30" fill="var(--ink)" />
      <g transform="translate(19 24) scale(0.84)" fill="var(--ink-inv)">
        <line x1="46" y1="14" x2="84" y2="78" stroke="var(--ink-inv)" strokeWidth="26" strokeLinecap="round" />
        <circle cx="16" cy="70" r="13.5" />
        <path d="M25 60 C32 66 40 69.5 47 68 C52 67 56 64 58.5 60.5 L84 78 L84 91 C70 91 58 77.5 45 77.5 C34 77.5 28 82 22 82 Z" />
      </g>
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

export function Rail({ onTogglePanel, panelOpen, hasPanel, unread = 0 }: { onTogglePanel?: () => void; panelOpen: boolean; hasPanel: boolean; unread?: number }) {
  const s = useSession();
  const loc = useLocation();
  const nav = useNavigate();
  const [meOpen, setMeOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setMeOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  useEffect(() => setMeOpen(false), [loc.pathname]);
  const roles = s?.roles || [];
  const p = loc.pathname;
  const railOn = activeNav(p, loc.search).rail;
  const showPanelRestore = !!onTogglePanel && hasPanel && !panelOpen;
  const showRailOfficer = !!s && (!hasPanel || !panelOpen);
  return (
    <nav className="rail" aria-label="Main" ref={ref}>
      <Link to="/home" className="logo plain" aria-label="ANIK home"><Logo size={30} /></Link>
      {showPanelRestore && (
        <button type="button" className="railbtn" onClick={onTogglePanel} aria-label="Show section panel" aria-pressed={false}>
          <PanelLeft size={18} strokeWidth={1.75} /><span className="tip">Show panel ([)</span>
        </button>
      )}
      <button type="button" className="railbtn" onClick={() => openPalette()} aria-label="Search (Ctrl K)"><Search size={18} strokeWidth={1.75} /><span className="tip">Search</span></button>
      <RailLink to="/home" label="Home" icon={<Home size={18} strokeWidth={1.75} />} active={railOn === 'home' && !p.startsWith('/inbox')} />
      {roles.some((r) => r !== 'AD') && <RailLink to="/cases" label={t('nav.cases')} icon={<FolderOpen size={18} strokeWidth={1.75} />} active={railOn === 'cases'} />}
      <RailLink to="/inbox" label={unread ? `Inbox, ${unread} unread` : 'Inbox'} icon={<Inbox size={18} strokeWidth={1.75} />} badge={unread > 0} active={p.startsWith('/inbox')} />
      {roles.some((r) => ['IO', 'AN', 'SV', 'RV'].includes(r)) && <RailLink to="/boards" label="Boards" icon={<LayoutGrid size={18} strokeWidth={1.75} />} active={railOn === 'boards'} />}
      <div className="sp" />
      {roles.some((r) => r === 'IO' || r === 'SV') && <button type="button" className="railbtn railcta" onClick={() => nav('/cases/new')} aria-label="New case"><Plus size={20} strokeWidth={2} /><span className="tip">New case</span></button>}
      <NavLink to={roles.includes('AD') ? '/admin' : '/account/profile'} className={() => `railbtn gear plain ${railOn === 'settings' ? 'active' : ''}`} aria-current={railOn === 'settings' ? 'page' : undefined} aria-label="Settings"><Settings size={18} strokeWidth={1.75} /><span className="tip">Settings</span></NavLink>
      <RailLink to="/security" label="Security" icon={<ShieldCheck size={18} strokeWidth={1.75} />} active={railOn === 'security'} />
      <RailLink to="/help" label="Help (F1)" icon={<HelpCircle size={18} strokeWidth={1.75} />} active={railOn === 'help'} />
      {showRailOfficer && (
        <div style={{ position: 'relative' }}>
          <button type="button" className="railbtn" aria-haspopup="menu" aria-expanded={meOpen} onClick={() => setMeOpen(!meOpen)} aria-label={`Officer menu, ${s.officer.name}`}>
            <span className="avatar">{initials(s.officer.name)}</span>
            <span className="tip">{s.officer.name}</span>
          </button>
          {meOpen && (
            <div className="railmenu" role="menu">
              <div className="mh"><strong style={{ color: 'var(--ink)' }}>{s.officer.name}</strong><br /><span className="mono">{s.officer.id}</span> · {s.roles.join(', ')}</div>
              <Link role="menuitem" to="/account/profile" className="plain"><User size={16} />{t('menu.profile')}</Link>
              {s.officer.postings.length > 1 && <Link role="menuitem" to="/login/unit" className="plain"><Building2 size={16} />{t('menu.switchUnit')}</Link>}
              <button type="button" role="menuitem" onClick={() => { auth.lock(); bumpSession(); nav('/session/locked'); }}><Lock size={16} />{t('menu.lock')}</button>
              <div className="sep" />
              <button type="button" role="menuitem" onClick={() => { auth.logout(); bumpSession(); nav('/logout?reason=you'); }}><LogOut size={16} />{t('menu.signout')}</button>
            </div>
          )}
        </div>
      )}
    </nav>
  );
}
