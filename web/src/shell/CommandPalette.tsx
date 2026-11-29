// Command palette: Ctrl K or / from anywhere. Numbers, IMEI, IP, IP:port, case and FIR numbers, cell IDs, names or a question.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, CornerDownLeft } from 'lucide-react';
import { system } from '../lib/api';
import { v5 } from '../lib/v5';

let open = false;
const subs = new Set<() => void>();
export function openPalette() { open = true; subs.forEach((f) => f()); }
function closePalette() { open = false; subs.forEach((f) => f()); }
const useOpen = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => open);

export function CommandPalette() {
  const isOpen = useOpen();
  const loc = useLocation();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const caseId = loc.pathname.match(/^\/cases\/(CR-[\d-]+)/)?.[1];
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); openPalette(); }
      else if (e.key === '/' && !typing && !open) { e.preventDefault(); openPalette(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  useEffect(() => { if (isOpen) { setQ(''); setI(0); setTimeout(() => input.current?.focus(), 10); } }, [isOpen]);
  useEffect(() => { closePalette(); }, [loc.pathname]);
  const savedQ = useQuery({ queryKey: ['allSavedFilters'], queryFn: v5.allSavedFilters, enabled: isOpen, retry: false, staleTime: 30000 });
  const baseGroups = useMemo(() => (isOpen ? system.palette(q, caseId) : []), [q, caseId, isOpen]);
  const groups = useMemo(() => {
    const sf = (savedQ.data || []).filter((f) => {
      if (caseId && f.case_id !== caseId && q.trim() === '') return false;
      const needle = q.trim().toLowerCase();
      return !needle || `${f.name} ${f.description} ${f.case_id}`.toLowerCase().includes(needle);
    }).slice(0, 6);
    if (!sf.length) return baseGroups;
    return [
      ...baseGroups,
      {
        kind: 'Saved filters',
        items: sf.map((f) => {
          const sp = new URLSearchParams(f.params || {});
          if (f.ast?.children?.length) sp.set('ast', JSON.stringify(f.ast));
          sp.set('saved_id', f.id);
          return {
            title: f.name,
            sub: `${f.case_id} · ${f.visibility === 'team' ? 'Case team' : 'My filter'}`,
            href: `/cases/${f.case_id}/records?${sp.toString()}`,
            mono: false,
          };
        }),
      },
    ];
  }, [baseGroups, savedQ.data, q, caseId]);
  const flat = groups.flatMap((g) => g.items);
  const searchAll = q.trim() ? { title: `Search everywhere for "${q.trim()}"`, href: `/search?q=${encodeURIComponent(q.trim())}` } : null;
  const all = searchAll ? [...flat, searchAll] : flat;
  if (!isOpen) return null;
  const go = (href: string) => { closePalette(); nav(href); };
  let n = -1;
  return (
    <div className="palette" onMouseDown={(e) => { if (e.target === e.currentTarget) closePalette(); }}>
      <div className="box" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="in">
          <Search size={18} strokeWidth={1.75} aria-hidden />
          <input ref={input} value={q} placeholder="Number, IMEI, IP:port, case, cell ID, name or a question" aria-label="Search or ask" aria-controls="pal-res"
            onChange={(e) => { setQ(e.target.value); setI(0); }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') closePalette();
              if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(all.length - 1, x + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
              if (e.key === 'Enter' && all[i]) go(all[i].href);
            }} />
          <span className="kbd">Esc</span>
        </div>
        <div className="res" id="pal-res" role="listbox">
          {!q.trim() && <div className="grp">Type a number, IMEI, IP address with port, case number, cell ID or a question{caseId ? ` about ${caseId}` : ''}.</div>}
          {groups.map((g) => (
            <div key={g.kind}>
              <div className="grp">{g.kind}</div>
              {g.items.map((it) => { n++; const k = n; return (
                <div key={g.kind + it.href + it.title} role="option" aria-selected={i === k} className={`opt ${i === k ? 'on' : ''}`} onMouseEnter={() => setI(k)} onClick={() => go(it.href)}>
                  <span className={it.mono ? 'mono' : ''}>{it.title}</span>{it.sub && <span className="k">{it.sub}</span>}
                </div>
              ); })}
            </div>
          ))}
          {searchAll && (() => { n++; const k = n; return <div className={`opt ${i === k ? 'on' : ''}`} role="option" aria-selected={i === k} onMouseEnter={() => setI(k)} onClick={() => go(searchAll.href)}><span>{searchAll.title}</span><span className="k">Full results</span></div>; })()}
        </div>
        <div className="foot"><span><span className="kbd">↑</span> <span className="kbd">↓</span> move</span><span><CornerDownLeft size={12} /> open</span><span><span className="kbd">Ctrl K</span> or <span className="kbd">/</span> anywhere</span></div>
      </div>
    </div>
  );
}
