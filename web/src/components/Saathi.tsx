// Saathi, the ANIK guide: a small green character for the walkthrough, tips and AI suggestions. Original drawing;
// colours from tokens.css (--mascot-*, --bubble). Motion stops with Reduce motion like everything else.
import { useEffect, useId, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useSession } from '../shells/session';
import { Button } from './ui';
import { PratapAvatar } from '../pratap/Avatar';

export type Pose = 'wave' | 'point' | 'think' | 'calm';

/** The helper's picture. Pratap replaced Saathi: one helper on screen. The pose is kept for callers; the picture is the same. */
export function Saathi({ size = 96 }: { pose?: Pose; size?: number; title?: string }) {
  return <PratapAvatar size={Math.round(size * 0.8)} className="helper" />;
}

/** Saathi's original drawing, kept for the design notes; not shown in the app. */
export function SaathiDrawing({ pose = 'wave', size = 96, title }: { pose?: Pose; size?: number; title?: string }) {
  const id = useId().replace(/:/g, '');
  const arm = { stroke: 'var(--mascot-a)', strokeWidth: 9, strokeLinecap: 'round' as const, fill: 'none' };
  const hand = { fill: 'var(--mascot-a)' };
  const eyeY = pose === 'think' ? -4 : 0;
  return (
    <svg className={`saathi saathi-${pose}`} width={size} height={size * 1.125} viewBox="0 0 160 180" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <defs>
        <linearGradient id={`${id}g`} x1="0.1" y1="0.9" x2="0.9" y2="0.1"><stop offset="0" style={{ stopColor: 'var(--mascot-a)' }} /><stop offset="1" style={{ stopColor: 'var(--mascot-b)' }} /></linearGradient>
        <radialGradient id={`${id}h`} cx="0.5" cy="0.5" r="0.5"><stop offset="0.6" style={{ stopColor: 'var(--mascot-glow)' }} /><stop offset="1" style={{ stopColor: 'var(--mascot-glow)', stopOpacity: 0 }} /></radialGradient>
      </defs>
      <circle cx="72" cy="74" r="70" fill={`url(#${id}h)`} />
      {/* legs */}
      <path d="M60 118 L52 172" {...arm} /><path d="M86 118 L94 172" {...arm} />
      {/* arms by pose */}
      {pose === 'wave' && <><path d="M30 96 Q16 112 12 132" {...arm} /><g className="saathi-hand"><path d="M112 88 Q132 74 138 48" {...arm} /><circle cx="139" cy="42" r="10" {...hand} /><path d="M131 30 L135 38 M141 28 L141 36 M150 33 L146 40" stroke="var(--mascot-a)" strokeWidth="6" strokeLinecap="round" /></g></>}
      {pose === 'point' && <><path d="M30 96 Q16 112 12 132" {...arm} /><path d="M112 90 Q134 88 148 80" {...arm} /><circle cx="152" cy="78" r="9" {...hand} /></>}
      {pose === 'think' && <><path d="M30 96 Q16 112 12 132" {...arm} /><path d="M112 96 Q126 116 106 120" {...arm} /><circle cx="102" cy="119" r="8" {...hand} /></>}
      {pose === 'calm' && <><path d="M30 96 Q18 114 18 134" {...arm} /><path d="M114 96 Q126 114 126 134" {...arm} /></>}
      {/* body */}
      <g transform="rotate(-8 72 70)"><rect x="22" y="22" width="100" height="96" rx="48" ry="46" fill={`url(#${id}g)`} /></g>
      {/* leaf sprout */}
      <path d="M80 26 Q82 14 90 8" stroke="var(--mascot-a)" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M90 8 Q104 2 108 14 Q96 20 90 8 Z" fill="var(--mascot-b)" />
      {/* face */}
      <g className="saathi-eyes" transform={`translate(0 ${eyeY})`}>
        <ellipse cx="56" cy="64" rx="6" ry="7.5" fill="var(--mascot-ink)" /><ellipse cx="88" cy="60" rx="6" ry="7.5" fill="var(--mascot-ink)" />
        <circle cx="58" cy="61" r="2" fill="var(--bubble)" /><circle cx="90" cy="57" r="2" fill="var(--bubble)" />
      </g>
      <circle cx="44" cy="80" r="6" fill="var(--mascot-b)" opacity="0.7" /><circle cx="100" cy="74" r="6" fill="var(--mascot-b)" opacity="0.7" />
      {pose === 'wave' ? <path d="M60 82 Q73 98 88 79 Q74 86 60 82 Z" fill="var(--mascot-ink)" />
        : pose === 'think' ? <path d="M64 86 Q72 84 80 85" stroke="var(--mascot-ink)" strokeWidth="4" strokeLinecap="round" fill="none" />
        : <path d="M60 83 Q73 94 87 80" stroke="var(--mascot-ink)" strokeWidth="4" strokeLinecap="round" fill="none" />}
    </svg>
  );
}

/** Saathi with a cream speech bubble. */
export function SaathiSays({ pose = 'point', children, size = 64, actions, onClose, className = '' }: { pose?: Pose; children: ReactNode; size?: number; actions?: ReactNode; onClose?: () => void; className?: string }) {
  return (
    <div className={`saathi-says ${className}`} role="note">
      <Saathi pose={pose} size={size} />
      <div className="bubble">
        {onClose && <button type="button" className="iconbtn bubble-x" aria-label="Close tip" onClick={onClose}><X size={14} /></button>}
        <div className="bubble-t">{children}</div>
        {actions && <div className="bubble-a">{actions}</div>}
      </div>
    </div>
  );
}

const tipKey = (officer: string, id: string) => `anik.tip.${officer}.${id}`;
/** Whether this officer has closed a tip on this computer (a UI convenience, no record data). */
export function useTipSeen(id: string): [boolean, () => void] {
  const s = useSession();
  const k = tipKey(s?.officer.id || 'anon', id);
  const [seen, setSeen] = useState(() => { try { return localStorage.getItem(k) === '1'; } catch { return false; } });
  return [seen, () => { setSeen(true); try { localStorage.setItem(k, '1'); } catch { /* storage blocked */ } }];
}

/** A one-time tip from Saathi, closed for good with "Got it". */
export function SaathiTip({ id, pose = 'point', children }: { id: string; pose?: Pose; children: ReactNode }) {
  const [seen, close] = useTipSeen(id);
  if (seen) return null;
  return <SaathiSays pose={pose} onClose={close} className="tip enter" actions={<Button small onClick={close}>Got it</Button>}>{children}</SaathiSays>;
}

// ---------------------------------------------------------------- walkthrough
interface Step { sel?: string; text: ReactNode; pose: Pose }
const STEPS: Step[] = [
  { pose: 'wave', text: <><strong>Namaste. I am AI Inspector Pratap.</strong> I will show you around ANIK in seven short steps. You can replay this from Help at any time.</> },
  { sel: '.pr-fab', pose: 'point', text: 'Press this button, or the P key, on any page to ask me about the records on screen. Every answer shows the file and line it came from.' },
  { sel: '.ms-search, .rail [aria-label^="Search"]', pose: 'point', text: 'Search any number, IMEI, IP or case here. Ctrl K opens it from anywhere.' },
  { sel: '.hm-act, .hm-hero', pose: 'point', text: 'What needs you first is always at the top of Home, with one button to start it.' },
  { sel: '.mainpanel a[href="/cases"], .rail a[href="/cases"]', pose: 'point', text: 'Each case is a folder: evidence, records, analysis, board and findings.' },
  { sel: '.bell', pose: 'point', text: 'New files, refreshes, briefings and watchlist hits arrive here and in the Inbox. Items tagged Automatic were prepared by the unit server for you to check.' },
  { sel: '.mainpanel a[href="/help"], .rail a[href="/help"]', pose: 'calm', text: 'Help and shortcuts live here. Every figure in ANIK opens the rows behind it, and nothing becomes a finding until a person verifies it.' },
];
export const TOUR_EVENT = 'anik:walkthrough';
export const startWalkthrough = () => window.dispatchEvent(new Event(TOUR_EVENT));

/** First-run walkthrough. Starts once per officer on this computer, or from Help (startWalkthrough). */
export function Walkthrough() {
  const s = useSession();
  const [seen, markSeen] = useTipSeen('walkthrough-v1');
  const [i, setI] = useState<number | null>(null);
  const [box, setBox] = useState<DOMRect | null>(null);
  useEffect(() => { const h = () => setI(0); window.addEventListener(TOUR_EVENT, h); return () => window.removeEventListener(TOUR_EVENT, h); }, []);
  // automated test browsers (navigator.webdriver) never get the automatic start
  useEffect(() => { if (s && !seen && !navigator.webdriver && location.pathname === '/home') { const t = setTimeout(() => setI(0), 900); return () => clearTimeout(t); } }, [s, seen]);
  useEffect(() => {
    if (i == null) return;
    const el = STEPS[i].sel ? document.querySelector(STEPS[i].sel!) as HTMLElement | null : null;
    el?.scrollIntoView({ block: 'nearest' });
    const upd = () => setBox(el ? el.getBoundingClientRect() : null);
    upd(); window.addEventListener('resize', upd); return () => window.removeEventListener('resize', upd);
  }, [i]);
  useEffect(() => { if (i == null) return; const h = (e: KeyboardEvent) => { if (e.key === 'Escape') end(); if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft' && i > 0) setI(i - 1); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); });
  if (i == null || !s) return null;
  const st = STEPS[i];
  const end = () => { setI(null); markSeen(); };
  const next = () => (i + 1 < STEPS.length ? setI(i + 1) : end());
  const W = 420;
  const pos: React.CSSProperties = !box ? { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
    : box.width > window.innerWidth * 0.45  // wide targets: below them, or just inside their top edge
      ? { left: Math.max(16, Math.min(window.innerWidth - W - 16, box.left + 24)), top: box.bottom + 260 < window.innerHeight ? box.bottom + 12 : Math.max(16, box.top + 24) }
      : { left: Math.min(window.innerWidth - W - 16, Math.max(16, box.left + box.width + 16 > window.innerWidth - W ? box.left - W - 16 : box.left + box.width + 16)), top: Math.min(window.innerHeight - 240, Math.max(16, box.top - 8)) };
  return (
    <div className="walk" role="dialog" aria-modal="true" aria-label={`Walkthrough, step ${i + 1} of ${STEPS.length}`}>
      <div className="walk-scrim" onClick={end} />
      {box && <div className="walk-ring" style={{ left: box.left - 6, top: box.top - 6, width: box.width + 12, height: box.height + 12 }} />}
      <div className="walk-card" style={{ ...pos, width: W }}>
        <SaathiSays pose={st.pose} size={96} onClose={end} actions={<>
          <span className="small muted">{i + 1} of {STEPS.length}</span>
          <span className="grow" />
          {i > 0 && <Button small kind="text" onClick={() => setI(i - 1)}>Back</Button>}
          <Button small kind="primary" onClick={next}>{i + 1 < STEPS.length ? 'Next' : 'Done'}</Button>
        </>}>{st.text}</SaathiSays>
      </div>
    </div>
  );
}
