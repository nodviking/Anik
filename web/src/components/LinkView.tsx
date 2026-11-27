// Who links the subjects: suspects in one row, shared numbers as rows under them, so labels never overlap.
// A dot in a subject's column means that subject contacted the row's number; its size follows the records.
// Direct calls between subjects are arcs above the row of subjects. Contacts nobody else shares collapse into
// one pill per subject. Hover a subject or a row to bring its links forward.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useEvidence } from './evidence';
import { fmtInt, fmtMsisdn } from '../lib/format';
import type { Citation } from '../lib/api';

export interface LinkData {
  subjects: { letter: string; number: string }[];
  rows: { number: string; per: Record<string, number>; total: number; night: number; subjects: string[]; service?: string; cites: Citation[] }[];
  others: { letter: string; n: number; records: number }[];
  direct: { a: string; b: string; n: number; cites: Citation[] }[];
}

export function LinkView({ d, caseId }: { d: LinkData; caseId: string }) {
  const open = useEvidence();
  const [hs, setHs] = useState<string | null>(null);
  const [hr, setHr] = useState<string | null>(null);
  const S = d.subjects.map((s) => s.letter);
  const max = Math.max(1, ...d.rows.flatMap((r) => S.map((l) => r.per[l] || 0)));
  const maxTotal = Math.max(1, ...d.rows.map((r) => r.total));
  const last: Record<string, number> = {};
  d.rows.forEach((r, i) => r.subjects.forEach((l) => (last[l] = i)));
  const lit = (l: string, r?: LinkData['rows'][number]) => (hs ? hs === l && (!r || !!r.per[l]) : hr ? !!d.rows.find((x) => x.number === hr)?.per[l] : true);
  const rowLit = (r: LinkData['rows'][number]) => (hs ? !!r.per[hs] : hr ? hr === r.number : true);
  const cols = `minmax(170px, 220px) repeat(${S.length}, minmax(56px, 1fr)) minmax(150px, 200px)`;
  // Each arc gets its own height, shortest spans lowest, so labels at the apex never collide.
  const arcs = d.direct.filter((x) => S.includes(x.a) && S.includes(x.b)).sort((x, y) => Math.abs(S.indexOf(x.b) - S.indexOf(x.a)) - Math.abs(S.indexOf(y.b) - S.indexOf(y.a)) || S.indexOf(x.a) - S.indexOf(y.a));
  const maxArc = Math.max(1, ...arcs.map((a) => a.n));
  const H = 24 + arcs.length * 16;
  return (
    <div className="linkview" tabIndex={0} aria-label="Who links the subjects, scrollable" onMouseLeave={() => { setHs(null); setHr(null); }}>
      {arcs.length > 0 && (
        <div className="lv-arcs" style={{ gridTemplateColumns: cols }}>
          <span className="lv-caption">Direct calls</span>
          <svg style={{ gridColumn: `2 / span ${S.length}`, height: H }} viewBox={`0 0 ${S.length * 100} ${H}`} preserveAspectRatio="none" aria-label="Direct calls between subjects">
            {arcs.map((x, k) => {
              const i = S.indexOf(x.a), j = S.indexOf(x.b), x0 = i * 100 + 50, x1 = j * 100 + 50, h = H, apex = h - 20 - k * 16, top = h + (apex - h) / 0.75;
              const on = !hs || hs === x.a || hs === x.b;
              return (
                <g key={x.a + x.b} className="lv-arc" opacity={on ? 1 : 0.15} onClick={() => open({ title: `Calls between ${x.a} and ${x.b}`, cites: x.cites })} role="button" tabIndex={0} aria-label={`${x.a} and ${x.b}: ${x.n} direct calls`}>
                  <path d={`M ${x0} ${h} C ${x0} ${top}, ${x1} ${top}, ${x1} ${h}`} fill="none" stroke="var(--ink-2)" strokeWidth={1 + (x.n / maxArc) * 3} vectorEffect="non-scaling-stroke" />
                  <text x={(x0 + x1) / 2} y={apex + 4} textAnchor="middle" className="lv-arcn">{x.n}</text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
      <div className="lv-grid" style={{ ['--lv-cols' as string]: cols }} role="table" aria-label="Numbers shared by two or more subjects">
        <div role="row" className="lv-head">
          <span role="columnheader" className="lv-caption">Shared numbers</span>
          {S.map((l) => <span role="columnheader" key={l} className={`lv-subj ${lit(l) ? '' : 'dim'}`} onMouseEnter={() => { setHs(l); setHr(null); }} onFocus={() => setHs(l)} tabIndex={0} title={fmtMsisdn(d.subjects.find((x) => x.letter === l)?.number)}><span className="subjc">{l}</span></span>)}
          <span role="columnheader" className="lv-caption">Records</span>
        </div>
        {d.rows.map((r, i) => (
          <div role="row" key={r.number} className={`lv-row ${rowLit(r) ? '' : 'dim'}`} onMouseEnter={() => { setHr(r.number); setHs(null); }}
            onClick={() => open({ title: `Records with ${fmtMsisdn(r.number)}`, cites: r.cites })} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') open({ title: `Records with ${fmtMsisdn(r.number)}`, cites: r.cites }); }}>
            <span role="cell" className="lv-num"><span className="mono">{/^\+/.test(r.number) ? fmtMsisdn(r.number) : r.number}</span>{r.service && <span className="lv-svc">{r.service}</span>}</span>
            {S.map((l) => {
              const v = r.per[l] || 0;
              return (
                <span role="cell" key={l} className={`lv-cell ${i <= (last[l] ?? -1) ? 'lv-rail' : ''} ${i === last[l] ? 'lv-end' : ''} ${lit(l, r) ? '' : 'dim'}`} aria-label={v ? `${l}: ${v} records` : `${l}: none`}>
                  {v > 0 && <><span className="lv-dot" style={{ width: 10 + Math.sqrt(v / max) * 22, height: 10 + Math.sqrt(v / max) * 22 }} /><span className="lv-v" style={{ left: `calc(50% + ${(10 + Math.sqrt(v / max) * 22) / 2 + 4}px)` }}>{v}</span></>}
                </span>
              );
            })}
            <span role="cell" className="lv-tot"><span className="lv-bar"><span style={{ width: `${(r.total / maxTotal) * 100}%` }} /></span><span>{fmtInt(r.total)}</span></span>
          </div>
        ))}
        {d.rows.length === 0 && <div className="lv-empty">No number is shared by two or more subjects at this setting.</div>}
        <div role="row" className="lv-foot">
          <span role="cell" className="lv-caption">Not shared</span>
          {S.map((l) => { const o = d.others.find((x) => x.letter === l); return <span role="cell" key={l}>{o && o.n > 0 && <Link className="lv-more plain" to={`/cases/${caseId}/analysis/contacts?subject=${l}`} title={`${fmtInt(o.n)} other contacts, ${fmtInt(o.records)} records`} aria-label={`${l}: ${fmtInt(o.n)} other contacts`}><strong>+{fmtInt(o.n)}</strong><span>other</span></Link>}</span>; })}
          <span role="cell" />
        </div>
      </div>
    </div>
  );
}

/** Matrix: shared numbers as rows, subjects as columns, cells shaded by records with the count printed. Sortable. */
export function LinkMatrix({ d }: { d: LinkData }) {
  const open = useEvidence();
  const [sort, setSort] = useState<string>('subjects');
  const S = d.subjects.map((s) => s.letter);
  const max = Math.max(1, ...d.rows.flatMap((r) => S.map((l) => r.per[l] || 0)));
  const rows = [...d.rows].sort((x, y) => sort === 'subjects' ? y.subjects.length - x.subjects.length || y.total - x.total : sort === 'total' ? y.total - x.total : (y.per[sort] || 0) - (x.per[sort] || 0));
  const th = (k: string, label: string) => <th key={k} aria-sort={sort === k ? 'descending' : 'none'}><button onClick={() => setSort(k)}>{label}</button></th>;
  return (
    <div className="tablewrap">
      <table className="t lmatrix">
        <thead><tr><th>Number</th>{th('subjects', 'Subjects')}{S.map((l) => th(l, l))}{th('total', 'Total')}</tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.number} onClick={() => open({ title: `Records with ${fmtMsisdn(r.number)}`, cites: r.cites })} className="click">
            <td className="mono">{/^\+/.test(r.number) ? fmtMsisdn(r.number) : r.number}</td><td className="num">{r.subjects.length}</td>
            {S.map((l) => { const v = r.per[l] || 0; return <td key={l} className="num lm-cell" style={{ background: v ? `color-mix(in oklab, var(--accent-line) ${Math.round(10 + (v / max) * 60)}%, var(--surface))` : undefined }}>{v || ''}</td>; })}
            <td className="num"><strong>{fmtInt(r.total)}</strong></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
