// Record filters shared by E1 and E3: chips that state values in words, kept in the URL.
import { useState } from 'react';
import { Button, Chips, Field, SidePanel } from './ui';
import { fmtDate, fmtMsisdn, fromInputDateTime, toInputDate, toE164 } from '../lib/format';
import type { RecordQuery } from '../server/api2';

export function parseRecordParams(sp: URLSearchParams): RecordQuery {
  const num = (k: string) => (sp.get(k) ? +sp.get(k)! : undefined);
  return {
    view: (sp.get('view') as RecordQuery['view']) || 'records', s: sp.get('s') ? sp.get('s')!.split(',') : undefined, from: num('from'), to: num('to'),
    tod: (sp.get('tod') as RecordQuery['tod']) || undefined, min: num('min'), number: sp.get('number') || undefined, cell: sp.get('cell') || undefined, imei: sp.get('imei') || undefined,
    types: sp.get('types') ? sp.get('types')!.split(',') : undefined,
    op: sp.get('op') || undefined, req: (sp.get('req') as RecordQuery['req']) || undefined, party: (sp.get('party') as RecordQuery['party']) || undefined,
  };
}
export function describeFilters(q: RecordQuery, night: string): string {
  const p: string[] = [];
  p.push(q.view === 'contacts' ? 'By contact' : q.view === 'records' ? 'All rows' : q.view === 'towers' ? 'By tower' : 'By day');
  if (q.s) p.push(`subjects ${q.s.join(', ')}`);
  if (q.tod === 'night') p.push(`at night (${night})`); if (q.tod === 'day') p.push('by day');
  if (q.from) p.push(`from ${fmtDate(q.from)}`); if (q.to) p.push(`to ${fmtDate(q.to)}`);
  if (q.number) p.push(`with ${fmtMsisdn(q.number)}`); if (q.cell) p.push(`at tower ${q.cell}`); if (q.imei) p.push(`handset ${q.imei}`);
  if (q.types) p.push(`types ${q.types.join(', ')}`); if (q.min) p.push(`at least ${q.min} records`);
  if (q.op) p.push(q.op); if (q.req) p.push(q.req === 'cell' ? 'tower dump rows' : q.req === 'imei' ? 'IMEI wise CDRs' : 'CDRs by number'); if (q.party) p.push(q.party === 'sender_id' ? 'service senders' : q.party === 'short_code' ? 'short codes' : 'phone numbers');
  return p.join(', ');
}
export function FilterChips({ q, night, set, clear, onAdd }: { q: RecordQuery; night: string; set: (k: string, v: string | null) => void; clear: () => void; onAdd?: () => void }) {
  const items: { key: string; label: string }[] = [];
  if (q.s) items.push({ key: 's', label: `Subjects ${q.s.join(', ')}` });
  if (q.tod) items.push({ key: 'tod', label: q.tod === 'night' ? `Night ${night}` : 'Day' });
  if (q.from) items.push({ key: 'from', label: `From ${fmtDate(q.from)}` });
  if (q.to) items.push({ key: 'to', label: `To ${fmtDate(q.to)}` });
  if (q.number) items.push({ key: 'number', label: `Number ${fmtMsisdn(q.number)}` });
  if (q.cell) items.push({ key: 'cell', label: `Tower ${q.cell}` });
  if (q.imei) items.push({ key: 'imei', label: `IMEI ${q.imei}` });
  if (q.types) items.push({ key: 'types', label: `Types ${q.types.join(', ')}` });
  if (q.min) items.push({ key: 'min', label: `At least ${q.min} records` });
  if (q.op) items.push({ key: 'op', label: `Operator ${q.op}` });
  if (q.req) items.push({ key: 'req', label: q.req === 'cell' ? 'Tower dump rows' : q.req === 'imei' ? 'IMEI wise CDRs' : 'CDRs by number' });
  if (q.party) items.push({ key: 'party', label: q.party === 'sender_id' ? 'Service senders' : q.party === 'short_code' ? 'Short codes' : 'Phone numbers' });
  if (!items.length && !onAdd) return null;
  return <Chips items={items} onRemove={(k) => set(k, null)} onAdd={onAdd} onClear={clear} />;
}
export function FilterPanel({ q, subjects, night, apply, onClose }: { q: RecordQuery; subjects: string[]; night: string; apply: (p: Record<string, string | null>) => void; onClose: () => void }) {
  const [s, setS] = useState<string[]>(q.s || []);
  const [tod, setTod] = useState(q.tod || 'all');
  const [from, setFrom] = useState(q.from ? toInputDate(q.from) : ''), [to, setTo] = useState(q.to ? toInputDate(q.to) : '');
  const [number, setNumber] = useState(q.number ? fmtMsisdn(q.number) : '');
  const [types, setTypes] = useState<string[]>(q.types || []);
  const [min, setMin] = useState(q.min ? String(q.min) : '');
  return (
    <SidePanel title="Filters" onClose={onClose} footer={<><Button kind="primary" onClick={() => { apply({ s: s.length ? s.join(',') : null, tod: tod === 'all' ? null : tod, from: from ? String(fromInputDateTime(from)) : null, to: to ? String(fromInputDateTime(to)! + 86399000) : null, number: number ? toE164(number) : null, types: types.length ? types.join(',') : null, min: min || null }); onClose(); }}>Apply filters</Button><Button onClick={onClose}>Cancel</Button></>}>
      <fieldset style={{ border: 0, padding: 0, marginBottom: 16 }}><legend className="small" style={{ fontWeight: 500 }}>Subjects</legend><div className="row">{subjects.map((l) => <label key={l} className="check"><input type="checkbox" checked={s.includes(l)} onChange={(e) => setS(e.target.checked ? [...s, l] : s.filter((x) => x !== l))} />Subject {l}</label>)}</div></fieldset>
      <Field label="Time of day" id="ftod" help={`Night is ${night}, set for this case in Patterns thresholds.`}><select id="ftod" className="input" value={tod} onChange={(e) => setTod(e.target.value as 'all')}><option value="all">Any time</option><option value="night">Night ({night})</option><option value="day">Day</option></select></Field>
      <div className="formgrid"><Field label="From" id="ff"><input id="ff" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="To" id="ft"><input id="ft" type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field></div>
      <Field label="Other number" id="fn"><input id="fn" className="input mono" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="+91 98293 01930" /></Field>
      <fieldset style={{ border: 0, padding: 0, marginBottom: 16 }}><legend className="small" style={{ fontWeight: 500 }}>Record type</legend><div className="row">{[['MO', 'Outgoing call'], ['MT', 'Incoming call'], ['SMS-O', 'SMS sent'], ['SMS-T', 'SMS received']].map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={types.includes(k)} onChange={(e) => setTypes(e.target.checked ? [...types, k] : types.filter((x) => x !== k))} />{l}</label>)}</div></fieldset>
      <Field label="Minimum records per contact" id="fm"><input id="fm" className="input" inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))} /></Field>
    </SidePanel>
  );
}

/** Inline filter bar: subject, number, type, date range, time of day and tower. Values live in the URL. */
export function FilterBar({ q, subjects, night, apply, onMore }: { q: RecordQuery; subjects: string[]; night: string; apply: (p: Record<string, string | null>) => void; onMore: () => void }) {
  const [num, setNum] = useState(q.number ? fmtMsisdn(q.number) : '');
  const [cell, setCell] = useState(q.cell || '');
  const toggle = (l: string) => { const cur = q.s || []; const n = cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l]; apply({ s: n.length ? n.join(',') : null }); };
  return (
    <div className="filterbar" data-filters tabIndex={-1} aria-label="Filters">
      <span className="seg" role="group" aria-label="Subjects">{subjects.map((l) => <button key={l} className={q.s?.includes(l) ? 'on' : ''} aria-pressed={!!q.s?.includes(l)} onClick={() => toggle(l)}>Subject {l}</button>)}</span>
      <form onSubmit={(e) => { e.preventDefault(); apply({ number: num ? toE164(num) : null }); }}><input className="input mono" style={{ width: 170 }} aria-label="Number" placeholder="Number" value={num} onChange={(e) => setNum(e.target.value)} onBlur={() => apply({ number: num ? toE164(num) : null })} /></form>
      <select className="input" aria-label="Record type" value={q.types?.join(',') || ''} onChange={(e) => apply({ types: e.target.value || null })}><option value="">Any type</option><option value="MO,MT">Calls</option><option value="SMS-O,SMS-T">SMS</option><option value="MO">Outgoing calls</option><option value="MT">Incoming calls</option></select>
      <input className="input" type="date" aria-label="From date" value={q.from ? toInputDate(q.from) : ''} onChange={(e) => apply({ from: e.target.value ? String(fromInputDateTime(e.target.value)) : null })} />
      <input className="input" type="date" aria-label="To date" value={q.to ? toInputDate(q.to) : ''} onChange={(e) => apply({ to: e.target.value ? String(fromInputDateTime(e.target.value)! + 86399000) : null })} />
      <select className="input" aria-label="Time of day" value={q.tod || ''} onChange={(e) => apply({ tod: e.target.value || null })}><option value="">Any time</option><option value="night">Night {night}</option><option value="day">Day</option></select>
      <form onSubmit={(e) => { e.preventDefault(); apply({ cell: cell.trim() || null }); }}><input className="input mono" style={{ width: 150 }} aria-label="Tower cell ID" placeholder="Tower cell ID" value={cell} onChange={(e) => setCell(e.target.value.toUpperCase())} onBlur={() => apply({ cell: cell.trim() || null })} /></form>
      <button className="btn small text" onClick={onMore}>More filters</button>
    </div>
  );
}
