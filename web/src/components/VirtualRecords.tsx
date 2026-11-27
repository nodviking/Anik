// Virtualised record table: sticky header, 44 px rows, renders only visible rows. Used beyond a few hundred rows.
import { useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Cites, citesOf, Num, Subj, TowerLink } from './evidence';
import { fmtDateTime, fmtDuration, fmtInt } from '../lib/format';
import type { CallRecord } from '../server/types';

type Key = 'time' | 'subject' | 'type' | 'other' | 'dur' | 'cell' | 'opreq' | 'src';
const REQ: Record<string, string> = { number: 'by number', imei: 'by IMEI', cell: 'tower dump' };
const COLS: { key: Key; label: string; w: string; num?: boolean; get: (r: CallRecord) => string | number }[] = [
  { key: 'time', label: 'Time (IST +05:30)', w: '176px', get: (r) => r.start_ts },
  { key: 'subject', label: 'Subject', w: '72px', get: (r) => r.subject },
  { key: 'type', label: 'Type', w: '64px', get: (r) => r.call_type },
  { key: 'other', label: 'Number', w: 'minmax(190px, 1.3fr)', get: (r) => r.b_party },
  { key: 'dur', label: 'Talk time', w: '90px', num: true, get: (r) => r.duration_s },
  { key: 'cell', label: 'Tower', w: 'minmax(120px, 1fr)', get: (r) => r.cell_first },
  { key: 'opreq', label: 'Operator', w: '120px', get: (r) => `${r.operator || ''} ${r.req || ''}` },
  { key: 'src', label: 'Source', w: '120px', get: (r) => r.file_id + String(r.row_no).padStart(6, '0') },
];

export function VirtualRecords({ caseId, rows, onRow, selected, onSelect, active, height = 'calc(100vh - 360px)' }: { caseId: string; rows: CallRecord[]; onRow?: (r: CallRecord) => void; selected?: Set<string>; onSelect?: (s: Set<string>) => void; active?: string | null; height?: string }) {
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: 'time', dir: 1 });
  const sorted = useMemo(() => { const c = COLS.find((x) => x.key === sort.key)!; return [...rows].sort((a, b) => { const x = c.get(a), y = c.get(b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * sort.dir; }); }, [rows, sort]);
  const parent = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: sorted.length, getScrollElement: () => parent.current, estimateSize: () => 44, overscan: 12 });
  const grid = `${onSelect ? '44px ' : ''}${COLS.map((c) => c.w).join(' ')}`;
  const allOn = !!selected && selected.size === rows.length && rows.length > 0;
  return (
    <div className="tablewrap vt" role="table" aria-rowcount={sorted.length} aria-label="Records">
      <div role="rowgroup"><div className="vt-head" role="row" style={{ gridTemplateColumns: grid }}>
        {onSelect && <span role="columnheader" className="vt-c"><input type="checkbox" aria-label="Select all rows" checked={allOn} onChange={() => onSelect(allOn ? new Set() : new Set(rows.map((r) => r.record_id)))} /></span>}
        {COLS.map((c) => <button key={c.key} role="columnheader" className={`vt-c ${c.num ? 'num' : ''}`} aria-sort={sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'} onClick={() => setSort({ key: c.key, dir: sort.key === c.key ? (sort.dir === 1 ? -1 : 1) : c.num ? -1 : 1 })}>{c.label}{sort.key === c.key && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button>)}
      </div></div>
      <div ref={parent} className="vt-body" style={{ height, maxHeight: Math.max(220, sorted.length * 44 + 4) }}>
        <div role="rowgroup" style={{ height: v.getTotalSize(), position: 'relative' }}>
          {v.getVirtualItems().map((it) => {
            const r = sorted[it.index];
            const on = selected?.has(r.record_id);
            return (
              <div key={r.record_id} role="row" aria-rowindex={it.index + 1} className={`vt-row ${onRow ? 'click' : ''} ${on || active === r.record_id ? 'sel' : ''}`} style={{ transform: `translateY(${it.start}px)`, gridTemplateColumns: grid }} onClick={() => onRow?.(r)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') onRow?.(r); }}>
                {onSelect && <span role="cell" className="vt-c" onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Select ${r.record_id}`} checked={!!on} onChange={() => { const n = new Set(selected); if (on) n.delete(r.record_id); else n.add(r.record_id); onSelect(n); }} /></span>}
                <span role="cell" className="vt-c tnum nowrap">{fmtDateTime(r.start_ts, true)}</span>
                <span role="cell" className="vt-c"><Subj caseId={caseId} l={r.subject} /></span>
                <span role="cell" className="vt-c">{r.call_type}</span>
                <span role="cell" className="vt-c" onClick={(e) => e.stopPropagation()}><Num caseId={caseId} n={r.b_party} />{r.party_kind && r.party_kind !== 'number' && <span className="tag" style={{ marginLeft: 6 }}>{r.party_kind === 'sender_id' ? 'sender ID' : 'short code'}</span>}{r.bystander && (!r.party_kind || r.party_kind === 'number') && <span className="tag" style={{ marginLeft: 6 }}>bystander</span>}</span>
                <span role="cell" className="vt-c num">{fmtDuration(r.duration_s)}</span>
                <span role="cell" className="vt-c trunc" onClick={(e) => e.stopPropagation()}><TowerLink caseId={caseId} cell={r.cell_first} /></span>
                <span role="cell" className="vt-c small"><span title={r.req ? REQ[r.req] : undefined}>{r.operator ?? ""}</span>{r.req && r.req !== 'number' && <span className="tag" style={{ marginLeft: 4 }}>{r.req === 'cell' ? 'dump' : 'IMEI'}</span>}</span>
                <span role="cell" className="vt-c" onClick={(e) => e.stopPropagation()}><Cites cites={citesOf([r])} max={1} /></span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="pager"><span>{fmtInt(sorted.length)} rows{selected?.size ? `, ${fmtInt(selected.size)} selected` : ''}</span><span>Talk time {fmtDuration(rows.reduce((a, r) => a + r.duration_s, 0))}</span></div>
    </div>
  );
}
