// Board item tray: subjects, top contacts, tower areas, findings and notes from the case's v5 store.
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Pin } from 'lucide-react';
import { v5, v5Outcome, type AnalysisResult, type TowerGroup, type V5BoardCard, type V5BoardState } from '../lib/v5';
import { t, useLang } from '../i18n';

export type TrayCard = Omit<V5BoardCard, 'id' | 'x' | 'y' | 'w' | 'h'>;
const TABS = ['Subjects', 'Numbers', 'Towers', 'Findings', 'Notes'] as const;
type Tab = (typeof TABS)[number];
export const DRAG_TYPE = 'application/x-anik-card';

export function sizeOf(kind: string): [number, number] {
  if (kind === 'subject') return [240, 176];
  if (kind === 'summary') return [240, 152];
  if (kind === 'place') return [240, 96];
  if (kind === 'note' || kind === 'finding') return [228, 120];
  return [216, 96];
}

export function BoardTray({ caseId, st, canEdit, onPlace }: { caseId: string; st: V5BoardState; canEdit: boolean; onPlace: (c: TrayCard) => void }) {
  useLang();
  const [tab, setTab] = useState<Tab>('Subjects');
  const [q, setQ] = useState('');
  const fq = useQuery({ queryKey: [caseId, 'v5files'], queryFn: () => v5.files(caseId), retry: false });
  const cq = useQuery({ queryKey: [caseId, 'tray-contacts'], queryFn: () => v5.analyse<AnalysisResult & { contacts: { number: string; events: number; calls: number; sms: number }[] }>(caseId, 'contacts', {}), retry: false });
  const tq = useQuery({ queryKey: [caseId, 'tray-towers'], queryFn: () => v5.records(caseId, { view: 'towers', limit: 25 }), retry: false });
  const oq = useQuery({ queryKey: [caseId, 'v5findings'], queryFn: () => v5Outcome.findings(caseId), retry: false });

  const items = useMemo(() => {
    const out: Record<Tab, { key: string; label: string; sub: string; card: TrayCard }[]> = {
      Subjects: [],
      Numbers: [],
      Towers: [],
      Findings: [],
      Notes: [
        { key: 'note-tpl', label: 'Officer note', sub: 'Sticky note for an observation', card: { kind: 'note', title: 'Officer note', lines: ['Select and edit in the inspector'], citations: [], officerNote: true } },
        { key: 'summary-tpl', label: 'Case summary card', sub: 'Newsprint heading card', card: { kind: 'summary', title: 'Case summary', lines: ['Key points', 'Draft note'], citations: [], officerNote: true } },
      ],
    };
    for (const s of fq.data?.subjects || []) {
      out.Subjects.push({
        key: s.value,
        label: s.label || s.value,
        sub: s.value,
        card: { kind: 'subject', title: s.label || s.value, lines: [s.value, s.kind === 'imei' ? 'Handset IMEI' : 'Case subject'], citations: [], ref: s.value },
      });
    }
    for (const c of (cq.data?.contacts || []).slice(0, 30)) {
      out.Numbers.push({
        key: c.number,
        label: c.number,
        sub: `${c.events.toLocaleString()} events (${c.calls} calls, ${c.sms} SMS)`,
        card: { kind: 'number', title: c.number, lines: [`${c.events.toLocaleString()} events`, `${c.calls} calls, ${c.sms} SMS`], citations: [], ref: c.number },
      });
    }
    for (const tw of (tq.data?.groups || []) as TowerGroup[]) {
      out.Towers.push({
        key: tw.cell,
        label: tw.area || tw.cell,
        sub: `${tw.cell} · ${tw.events.toLocaleString()} records`,
        card: { kind: 'place', title: tw.area || `Cell ${tw.cell}`, lines: [`${tw.events.toLocaleString()} records`, `Cell ${tw.cell}`], citations: [], ref: tw.cell },
      });
    }
    for (const f of oq.data || []) {
      out.Findings.push({
        key: f.id,
        label: f.text.slice(0, 56),
        sub: f.status,
        card: { kind: 'finding', title: f.status, lines: [f.text.slice(0, 80)], citations: [], ref: f.id },
      });
    }
    return out;
  }, [fq.data, cq.data, tq.data, oq.data]);

  const onBoard = new Set(st.cards.map((c) => c.ref || c.title));
  const list = items[tab].filter((i) => !q || (i.label + i.sub).toLowerCase().includes(q.toLowerCase()));

  return (
    <aside className="boardtray" aria-label={t('brd.title')}>
      <div className="bt-tabs" role="tablist">
        {TABS.map((tb) => (
          <button key={tb} type="button" role="tab" aria-selected={tab === tb} className={tab === tb ? 'on' : ''} onClick={() => setTab(tb)}>
            {tb}<span className="n">{items[tb].length}</span>
          </button>
        ))}
      </div>
      <input className="input" placeholder={tab} aria-label={tab} value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="bt-list">
        {list.map((i) => {
          const placed = onBoard.has(i.card.ref || i.card.title);
          return (
            <li
              key={i.key}
              role="button"
              draggable={canEdit}
              tabIndex={0}
              onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(i.card)); e.dataTransfer.effectAllowed = 'copy'; }}
              onClick={() => { if (canEdit) onPlace(i.card); }}
              onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && canEdit) { e.preventDefault(); onPlace(i.card); } }}
              className={placed ? 'placed' : ''}
            >
              <span className="grow"><span className="bt-label">{i.label}</span><span className="bt-sub">{i.sub}</span></span>
              {placed && <Pin size={14} aria-hidden="true" className="bt-pin" />}
            </li>
          );
        })}
        {list.length === 0 && <li className="bt-empty muted small">{t('ui.noMatch')}</li>}
      </ul>
    </aside>
  );
}
