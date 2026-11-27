// Board item tray: case items by tab (Subjects, Numbers, Places, Findings, Images, Answers). Drag an item onto the
// board, or press Enter on it to place it at the centre. Items already on the board show a pin mark.
// Part of the section panel area: Hide panel hides it with the rest.
import { useMemo, useState } from 'react';
import { Pin } from 'lucide-react';
import { db } from '../server/store';
import * as AN from '../server/analytics';
import { fmtMsisdn, fmtDateTime } from '../lib/format';
import { CARD_SIZE, evidenceImage, imageFiles } from '../lib/evidenceImage';
import type { BoardCard, BoardState } from '../server/types';

export type TrayCard = Omit<BoardCard, 'id' | 'x' | 'y' | 'w' | 'h'>;
const TABS = ['Subjects', 'Numbers', 'Places', 'Findings', 'Images', 'Answers'] as const;
type Tab = (typeof TABS)[number];
export const DRAG_TYPE = 'application/x-trinetra-card';

const cites = (rs: { file_id: string; row_no: number; record_id: string }[]) => rs.map((r) => ({ fileId: r.file_id, row: r.row_no, recordId: r.record_id }));

function itemsFor(caseId: string): Record<Tab, { key: string; label: string; sub: string; card: TrayCard; thumb?: string }[]> {
  const out: Record<Tab, { key: string; label: string; sub: string; card: TrayCard; thumb?: string }[]> = { Subjects: [], Numbers: [], Places: [], Findings: [], Images: [], Answers: [] };
  for (const s of AN.subjectsOf(caseId)) {
    const rs = AN.filterRecords(caseId, { subjects: [s.letter] });
    const role = s.role === 'complainant' ? 'Complainant' : s.role === 'related' ? 'Related number' : `Subject ${s.letter}`;
    out.Subjects.push({ key: s.letter, label: role, sub: fmtMsisdn(s.number), card: { kind: s.role === 'complainant' ? 'person' : 'subject', title: s.role === 'complainant' ? 'Complainant' : `Subject ${s.letter}`, lines: [fmtMsisdn(s.number), `${rs.length} records`], citations: cites(rs.slice(0, 3)), ref: s.letter } });
  }
  for (const r of AN.common(caseId, {}).slice(0, 30)) out.Numbers.push({ key: r.number, label: fmtMsisdn(r.number), sub: `Shared by ${r.subjects.join(', ')}`, card: { kind: 'shared', title: fmtMsisdn(r.number), lines: [`Shared by ${r.subjects.join(', ')}`, `${r.total} records`], citations: cites(r.records.slice(0, 300)), ref: r.number } });
  for (const r of AN.topNumbersCase(caseId).slice(0, 40)) if (!out.Numbers.some((x) => x.key === r.number)) out.Numbers.push({ key: r.number, label: fmtMsisdn(r.number), sub: `${r.count} records`, card: { kind: 'number', title: fmtMsisdn(r.number), lines: [`${r.count} records`], citations: [], ref: r.number } });
  const sites = new Map<string, { area: string; n: number }>();
  for (const r of AN.caseRecords(caseId)) { const t = r.cell_first && AN.towerOf(r.cell_first); if (!t) continue; const e = sites.get(t.area) || { area: t.area, n: 0 }; e.n++; sites.set(t.area, e); }
  for (const s of [...sites.values()].sort((a, b) => b.n - a.n).slice(0, 40)) out.Places.push({ key: s.area, label: s.area, sub: `${s.n} records`, card: { kind: 'place', title: s.area, lines: [`${s.n} records in this tower area`], citations: [], ref: s.area } });
  for (const f of db.findings.filter((x) => x.caseId === caseId)) out.Findings.push({ key: f.id, label: `Finding ${f.id}`, sub: `${f.status}. ${f.statement}`, card: { kind: 'finding', title: `Finding ${f.id}`, lines: [f.statement.slice(0, 80), f.status], citations: f.citations.slice(0, 300), ref: f.id } });
  for (const f of imageFiles(caseId)) out.Images.push({ key: f.id, label: f.name.replace(/\.\w+$/, '').replace(/-/g, ' '), sub: `${f.id} · ${f.provenance.sender}`, thumb: evidenceImage(f.id), card: { kind: 'image', title: f.name.replace(/\.\w+$/, '').replace(/-/g, ' '), lines: [f.id], citations: [], image: f.id, ref: f.id } });
  for (const t of db.threads.filter((x) => x.caseId === caseId)) for (const a of t.answers.filter((x) => x.kind === 'answer')) out.Answers.push({ key: `${t.id}/${a.n}`, label: a.lead.slice(0, 70), sub: `${t.id} answer ${a.n}, ${fmtDateTime(a.at)}`, card: { kind: 'pattern', title: `Answer ${t.id}/${a.n}`, lines: [a.lead.slice(0, 120), 'Unverified answer'], citations: a.citations.slice(0, 300), ref: `${t.id}/${a.n}` } });
  return out;
}

export function BoardTray({ caseId, st, canEdit, onPlace }: { caseId: string; st: BoardState; canEdit: boolean; onPlace: (c: TrayCard) => void }) {
  const [tab, setTab] = useState<Tab>('Subjects');
  const [q, setQ] = useState('');
  const items = useMemo(() => itemsFor(caseId), [caseId]);
  const onBoard = new Set(st.cards.map((c) => c.ref || c.title));
  const list = items[tab].filter((i) => !q || (i.label + i.sub).toLowerCase().includes(q.toLowerCase()));
  return (
    <aside className="boardtray" aria-label="Items for the board">
      <div className="bt-tabs" role="tablist">{TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}<span className="n">{items[t].length}</span></button>)}</div>
      <input className="input" placeholder={`Filter ${tab.toLowerCase()}`} aria-label={`Filter ${tab.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="bt-list">
        {list.map((i) => {
          const placed = onBoard.has(i.card.ref || i.card.title);
          return (
            <li key={i.key} draggable={canEdit} tabIndex={0} aria-label={`${i.label}${placed ? ', already on the board' : ''}. Drag onto the board or press Enter.`}
              onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(i.card)); e.dataTransfer.effectAllowed = 'copy'; }}
              onKeyDown={(e) => { if (e.key === 'Enter' && canEdit) onPlace(i.card); }} className={placed ? 'placed' : ''}>
              {i.thumb && <img src={i.thumb} alt="" className="bt-thumb" />}
              <span className="grow"><span className="bt-label">{i.label}</span><span className="bt-sub">{i.sub}</span></span>
              {placed && <Pin size={14} aria-hidden="true" className="bt-pin" />}
            </li>
          );
        })}
        {list.length === 0 && <li className="bt-empty">{items[tab].length ? 'Nothing matches the filter.' : `No ${tab.toLowerCase()} in this case yet.`}</li>}
      </ul>
    </aside>
  );
}

export const sizeOf = (kind: string): [number, number] => CARD_SIZE[kind] || [216, 96];
