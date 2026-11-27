// Analyse: a tool list on the left and the selected tool on the right. The URL carries the tool and its parameters.
import { useState, type ReactNode } from 'react';
import { NavLink, useLocation, useParams } from 'react-router-dom';
import { FilePlus2 } from 'lucide-react';
import { analyse, type Citation } from '../lib/api';
import { AskButton, PinButton } from './evidence';
import { Button, useToast } from './ui';
import { useSession } from '../shells/session';

export const TOOLS: { slug: string; label: string; d: string; isNew?: boolean }[] = [
  { slug: 'leads', label: 'Lead Hunter', d: 'Named checks ranked by a visible score', isNew: true },
  { slug: 'contacts', label: 'Contact frequency', d: 'Who each subject called most' },
  { slug: 'common', label: 'Common numbers', d: 'Numbers shared by two or more subjects' },
  { slug: 'direct', label: 'Calls between subjects', d: 'Direct contact, count and timing' },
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
];

export function AnalyseFrame({ children }: { children: ReactNode }) {
  const { caseId = '' } = useParams();
  const loc = useLocation();
  const base = `/cases/${caseId}/analysis`;
  const path = loc.pathname;
  const active = (slug: string) => (slug === 'network' ? /\/network/.test(path) : slug === 'leads' ? path === base || path.endsWith('/leads') : path.startsWith(`${base}/${slug}`));
  return (
    <div className="analyse">
      <nav className="toollist" aria-label="Analysis tools">
        {TOOLS.map((t) => (
          <NavLink key={t.slug} to={t.slug === 'network' ? `/cases/${caseId}/network` : `${base}/${t.slug}`} className={() => `plain ${active(t.slug) ? 'active' : ''}`} aria-current={active(t.slug) ? 'page' : undefined}>
            {t.label}{t.isNew && <span className="new">New</span>}<span className="d">{t.d}</span>
          </NavLink>
        ))}
      </nav>
      <div className="toolbody">{children}</div>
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
