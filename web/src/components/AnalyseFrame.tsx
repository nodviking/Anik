// Analyse: the board of widgets at /analysis; each tool page has a way back (All tools, Backspace, Alt Left) and a
// switcher to jump to another tool. The page uses the full content width. The URL carries the tool and its parameters.
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, FilePlus2 } from 'lucide-react';
import { analyse, type Citation } from '../lib/api';
import { AskButton, PinButton } from './evidence';
import { Button, useToast } from './ui';
import { useSession } from '../shells/session';

export const TOOLS: { slug: string; label: string; d: string; isNew?: boolean }[] = [
  { slug: 'dumps', label: 'Tower dumps', d: 'Who was on the dumped cells, and where else', isNew: true },
  { slug: 'leads', label: 'Lead Hunter', d: 'Named checks ranked by a visible score', isNew: true },
  { slug: 'contacts', label: 'Contact frequency', d: 'Who each subject called most' },
  { slug: 'common', label: 'Common numbers', d: 'Numbers shared by two or more subjects' },
  { slug: 'direct', label: 'Calls between subjects', d: 'Direct contact, count and timing' },
  { slug: 'day', label: 'Hand over day', d: 'Subject activity hour by hour on the reported day' },
  { slug: 'timeline', label: 'Activity timeline', d: 'Swimlanes per subject on one axis' },
  { slug: 'night', label: 'Night activity', d: 'Contacts made in night hours' },
  { slug: 'devices', label: 'Handset and SIM changes', d: 'IMEI and IMSI changes with both sides' },
  { slug: 'colocation', label: 'Co-location', d: 'Two subjects at one tower area' },
  { slug: 'cotravel', label: 'Co-travel and convoy', d: 'Tower sequences that move together', isNew: true },
  { slug: 'handover', label: 'Silent handover', d: 'One number goes quiet, another starts nearby', isNew: true },
  { slug: 'darkcalls', label: 'Dark calls', d: 'Possible internet calls in voice gaps', isNew: true },
  { slug: 'ipdr', label: 'IPDR sessions', d: 'Sessions, destinations and services' },
  { slug: 'cgnat', label: 'CGNAT resolver', d: 'A login line to a subscriber and tower area', isNew: true },
  { slug: 'network', label: 'Contact network', d: 'Who links to whom' },
  { slug: 'patterns', label: 'Patterns to check', d: 'Rules with visible thresholds' },
  { slug: 'quality', label: 'Data quality', d: 'Damaged, repeated and incomplete records' },
];

/** The page a tool lives on. Most are under /analysis; a few have their own place in the case. */
export function toolPath(caseId: string, slug: string): string {
  const k = `/cases/${caseId}`;
  if (slug === 'network') return `${k}/network`;
  if (slug === 'quality') return `${k}/quality`;
  if (slug === 'day') return `${k}/analysis/timeline`;
  return `${k}/analysis/${slug}`;
}

/** Which tool a path belongs to, or null on the Analyse board itself. */
export function toolOf(path: string): (typeof TOOLS)[number] | null {
  if (/\/network/.test(path)) return TOOLS.find((t) => t.slug === 'network')!;
  const m = path.match(/\/analysis\/([a-z]+)/);
  return m ? TOOLS.find((t) => t.slug === m[1]) || null : null;
}

export function AnalyseFrame({ children }: { children: ReactNode }) {
  const { caseId = '' } = useParams();
  const loc = useLocation();
  const nav = useNavigate();
  const tool = toolOf(loc.pathname);
  const board = `/cases/${caseId}/analysis`;
  useEffect(() => {
    if (!tool) return;
    const h = (e: globalThis.KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return;
      if ((e.key === 'Backspace' && !e.metaKey && !e.ctrlKey) || (e.key === 'ArrowLeft' && e.altKey)) { e.preventDefault(); nav(board); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [tool, board, nav]);
  if (!tool) return <>{children}</>;
  return (
    <div className="analyse-tool">
      <div className="toolbar">
        <Link to={board} className="backlink plain"><ArrowLeft size={16} aria-hidden="true" />All tools</Link>
        <label className="toolswitch">
          <span className="sr-only">Jump to another tool</span>
          <select className="input" value={tool.slug} onChange={(e) => nav(toolPath(caseId, e.target.value))}>
            {TOOLS.map((t) => <option key={t.slug} value={t.slug}>{t.label}</option>)}
          </select>
        </label>
      </div>
      <p className="crumb"><span className="dot" aria-hidden="true" /><Link to={board}>Analyse</Link> / {tool.label}</p>
      {children}
    </div>
  );
}

/** The three actions every result carries: Pin to board, Save as finding draft, Ask about this. */
export function ResultActions({ caseId, title, lines, cites, ask, statement, kind = 'pattern' }: { caseId: string; title: string; lines: string[]; cites: Citation[]; ask: string; statement: string; kind?: 'pattern' | 'note' | 'place' | 'number' }) {
  const s = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const can = s?.roles.some((r) => r === 'IO' || r === 'AN');
  return (
    <div className="resactions">
      {can && <PinButton caseId={caseId} small card={{ kind, title, lines, citations: cites }} />}
      {can && <Button small icon={<FilePlus2 size={16} />} disabled={busy || !cites.length} why="A finding needs at least one source row." onClick={async () => { setBusy(true); try { const f = await analyse.saveDraft(caseId, statement, cites, title, location.pathname + location.search); toast(<>Saved as finding {f.id}, unverified.</>); } catch (e) { toast((e as Error).message); } finally { setBusy(false); } }}>Save finding draft</Button>}
      <AskButton caseId={caseId} q={ask} />
    </div>
  );
}
