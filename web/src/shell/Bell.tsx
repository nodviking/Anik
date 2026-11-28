// Bell at the top right of the content block: unread items, data jobs and the AI service mode.
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell as BellIcon } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { inbox, system } from '../lib/api';
import { useSession } from '../shells/session';
import { fmtDateTime } from '../lib/format';
import { auto, ms } from '../server/automation';
import { AutoTag } from '../components/automation';

export function useUnread() {
  const s = useSession();
  const page = useQuery({ queryKey: ['inbox-count', s?.officer.id], queryFn: async () => inbox.unread(), refetchInterval: 15000, enabled: !!s }).data ?? 0;
  return page + useAutoUnread().length;
}

/** Unread automation items (empty while the unit server is down). */
export function useAutoUnread() {
  const s = useSession();
  const r = useQuery({ queryKey: ['auto', 'items', '', ''], queryFn: () => auto.items(), refetchInterval: 15000, enabled: !!s, retry: false }).data;
  return r && r.ok ? r.data.filter((i) => !i.read) : [];
}

export function Bell() {
  const s = useSession();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const loc = useLocation();
  const unread = useUnread();
  const autoNew = useAutoUnread();
  const q = useQuery({ queryKey: ['bell', s?.officer.id, open], queryFn: async () => system.bell(), enabled: !!s && open });
  useEffect(() => { const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h); }, []);
  useEffect(() => setOpen(false), [loc.pathname]);
  if (!s) return null;
  const d = q.data;
  return (
    <div className="bell" ref={ref}>
      <button type="button" className="iconbtn bellbtn" aria-label={`Notifications, ${unread} unread`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <BellIcon size={18} strokeWidth={1.75} />{unread > 0 && <span className="badge" aria-hidden />}
      </button>
      {open && (
        <div className="menu" style={{ width: 360 }} role="dialog" aria-label="Notifications">
          {d?.aiMode === 'fallback' && <div className="mh"><span className="status warn">AI service in fallback mode</span></div>}
          <div className="mh">Unread, {unread}</div>
          {(d?.items || []).slice(0, 5).map((n) => (
            <Link key={n.id} to={n.href || '/inbox'} className="plain" style={{ alignItems: 'flex-start', padding: '8px 12px', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 14 }}>{n.text}</span><span className="small muted">{n.category} · {fmtDateTime(n.at)}</span>
            </Link>
          ))}
          {autoNew.slice(0, 3).map((n) => (
            <Link key={n.id} to="/inbox?filter=Automation" className="plain" style={{ alignItems: 'flex-start', padding: '8px 12px', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 14 }}>{n.title}</span><span className="small muted row" style={{ gap: 6 }}><AutoTag />{fmtDateTime(ms(n.created_at))}</span>
            </Link>
          ))}
          {d && d.jobs.length > 0 && <><div className="sep" /><div className="mh">Data jobs</div>{d.jobs.map((j) => <div key={j.id} className="small" style={{ padding: '4px 12px' }}>{j.label} · {j.status}</div>)}</>}
          {d && d.alerts.length > 0 && <><div className="sep" /><div className="mh">Co-movement alerts</div>{d.alerts.map((a) => <Link key={a.id} to={a.href} className="plain small" style={{ padding: '6px 12px' }}>{a.text}</Link>)}</>}
          <div className="sep" />
          <Link to="/inbox" className="plain">Open inbox</Link>
        </div>
      )}
    </div>
  );
}
