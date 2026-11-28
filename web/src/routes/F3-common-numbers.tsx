// F3 Common numbers: shared contacts and direct links. Facts only; interpretation stays with the officer.
import { useEffect } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { analysis } from '../lib/api';
import { Chips, Load, PageHead, Table, useApi, sum, Empty } from '../components/ui';
import { AskButton, Cites, PinButton, Subj, citesOf } from '../components/evidence';
import { fmtMsisdn } from '../lib/format';
import { useSession } from '../shells/session';

export default function CommonNumbers() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const subjects = sp.get('subjects')?.split(',').filter(Boolean);
  const tod = (sp.get('tod') as 'night' | 'day') || undefined;
  const min = sp.get('min') ? +sp.get('min')! : undefined;
  const hide = sp.get('hide') === '1';
  const region = sp.get('region');
  const q = useApi([caseId, 'common', sp.toString()], () => analysis.common(caseId, { subjects, tod, min, hideService: hide }));
  const nav = useNavigate();
  const s = useSession();
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  // A link from an older case or seed may name subjects this case does not have: keep the known ones, and open on
  // every subject when fewer than two remain, so the first view always shows the overlap (UI review, bug 2).
  const known = q.data?.subs.map((x) => x.letter);
  useEffect(() => {
    if (!known || !subjects) return;
    const ok = subjects.filter((x) => known.includes(x));
    if (ok.length === subjects.length) return;
    set('subjects', ok.length >= 2 ? ok.join(',') : null);
    if (region) set('region', null);
  }, [known?.join(','), subjects?.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Load q={q}>{(d) => {
      const subs = subjects || d.subs.map((x) => x.letter);
      if (d.subs.length < 2) return <><PageHead title="Common numbers" /><Empty text="Needs records of at least two subjects." /></>;
      const key = (r: (typeof d.rows)[number]) => r.subjects.join('');
      const counts: Record<string, number> = {}; for (const r of d.rows) counts[key(r)] = (counts[key(r)] || 0) + 1;
      const rows = region ? d.rows.filter((r) => key(r) === region) : d.rows;
      const canAct = s?.roles.some((r) => r === 'IO' || r === 'AN');
      const peak = Math.max(1, ...rows.flatMap((r) => subs.map((l) => r.per[l] || 0)));
      return (
        <>
          <PageHead title="Common numbers" sub="Numbers contacted by two or more subjects. Shared contacts are leads to check." actions={canAct && <>
            <AskButton caseId={caseId} q={`Which numbers did ${subs.join(' and ')} both contact${tod === 'night' ? ' after 10 pm' : ''}?`} label="Ask about these" />
            {d.mode === 'edit' && rows[0] && <PinButton caseId={caseId} card={{ kind: 'shared', title: `Shared numbers of ${subs.join(', ')}`, lines: rows.slice(0, 3).map((r) => `${fmtMsisdn(r.number)}: ${r.subjects.map((x) => `${x} ${r.per[x]}`).join(', ')}`), citations: citesOf(rows.slice(0, 3).flatMap((r) => r.records)) }} />}
          </>} />
          <div className="row" style={{ marginBottom: 8 }}>
            <span className="small">Subjects:</span>{d.subs.map((x) => <label key={x.letter} className="check"><input type="checkbox" checked={subs.includes(x.letter)} onChange={(e) => { const n = e.target.checked ? [...subs, x.letter] : subs.filter((y) => y !== x.letter); set('subjects', n.sort().join(',')); }} />{x.letter}</label>)}
            <span className="small" style={{ marginLeft: 16 }}>Time of day:</span>{([['', 'Any'], ['night', `Night ${d.night}`], ['day', 'Day']] as const).map(([k, l]) => <button key={k} className={`chip ${(tod || '') === k ? 'on' : 'plain'}`} onClick={() => set('tod', k || null)}>{l}</button>)}
            <label className="check" style={{ marginLeft: 16 }}><input type="checkbox" checked={hide} onChange={(e) => set('hide', e.target.checked ? '1' : null)} />Hide known service numbers</label>
          </div>
          <Chips items={[...(tod ? [{ key: 'tod', label: tod === 'night' ? `Night ${d.night}` : 'Day' }] : []), ...(region ? [{ key: 'region', label: `Shared by ${region.split('').join(', ')} only` }] : []), ...(min ? [{ key: 'min', label: `At least ${min} per subject` }] : [])]} onRemove={(k) => set(k, null)} onClear={() => setSp({})} />
          {hide && d.hiddenService > 0 && <p className="small muted">{d.hiddenService} known service number{d.hiddenService === 1 ? '' : 's'} hidden.</p>}
          <div className="grid">
            <section className="span-4 panel"><h2 style={{ marginBottom: 8 }}>Overlap</h2>{subs.length < 2 ? <p className="muted">Choose at least two subjects.</p> : subs.length <= 3
              ? <><Venn subs={subs} counts={counts} onPick={(k) => set('region', region === k ? null : k)} active={region} /><p className="small muted">Numbers in each region. Press a region to filter the table.</p></>
              : <><Combos subs={subs} counts={counts} onPick={(k) => set('region', region === k ? null : k)} active={region} /><p className="small muted">Which subjects share how many numbers. Press a row to filter the table.</p></>}</section>
            <section className="span-8"><Table rows={rows} rowKey={(r) => r.number} onRow={(r) => nav(`/cases/${caseId}/numbers/${r.number.replace('+', '')}`)} defaultSort={{ key: 'total', dir: 'desc' }} cols={[
              { key: 'number', label: 'Shared number', get: (r) => r.number, render: (r) => <><span className="mono">{fmtMsisdn(r.number)}</span>{r.service && <span className="tag" style={{ marginLeft: 6 }}>{r.service}</span>}</> },
              ...subs.map((l) => ({ key: `s${l}`, label: l, num: true, get: (r: (typeof rows)[number]) => r.per[l] || 0, render: (r: (typeof rows)[number]) => <Heat v={r.per[l] || 0} max={peak} />, total: sum((r: (typeof rows)[number]) => r.per[l] || 0) })),
              { key: 'total', label: 'Total', num: true, bar: true, barAcc: () => true, get: (r) => r.total, total: sum((r) => r.total) },
              { key: 'night', label: 'Night', num: true, get: (r) => r.night },
              { key: 'src', label: 'Source', get: () => 0, render: (r) => <Cites cites={citesOf(r.records)} max={1} title={`Records with ${fmtMsisdn(r.number)}`} /> },
            ]} /></section>
            <section className="span-12 panel"><h2 style={{ marginBottom: 8 }}>Calls and messages between subjects</h2>
              {d.direct.length === 0 ? <p className="muted">No direct contact between the chosen subjects.</p> : <table className="t"><thead><tr><th><button>Pair</button></th><th className="num"><button>Events</button></th><th className="num"><button>First to second</button></th><th className="num"><button>Second to first</button></th><th><button>Source</button></th></tr></thead><tbody>
                {d.direct.map((x) => <tr key={x.a + x.b}><td><Subj caseId={caseId} l={x.a} /> and <Subj caseId={caseId} l={x.b} /></td><td className="num">{x.count}</td><td className="num">{x.aToB}</td><td className="num">{x.bToA}</td><td><Cites cites={citesOf(x.records)} max={2} /></td></tr>)}</tbody></table>}
            </section>
          </div>
        </>
      );
    }}</Load>
  );
}
function Venn({ subs, counts, onPick, active }: { subs: string[]; counts: Record<string, number>; onPick: (k: string) => void; active: string | null }) {
  const c = (k: string) => counts[k] || 0;
  const Pill = ({ k, x, y, primary }: { k: string; x: number; y: number; primary?: boolean }) => {
    const on = active === k;
    return (
      <g onClick={() => onPick(k)} style={{ cursor: 'pointer' }} role="button" aria-label={`Shared by ${k.split('').join(', ')}: ${c(k)}`}>
        <rect x={x - 22} y={y - 14} width="44" height="28" rx="14"
          fill={on ? 'var(--accent-soft)' : 'var(--surface)'}
          stroke={on ? 'var(--accent)' : primary ? 'var(--accent-line)' : 'var(--border-strong)'}
          strokeWidth={on || primary ? 1.5 : 1} />
        <text x={x} y={y + 5} textAnchor="middle" fontSize="13" fontWeight={700}
          fill={on || primary ? 'var(--accent-ink)' : 'var(--ink)'}>{c(k)}</text>
      </g>
    );
  };
  if (subs.length === 2) {
    const [a, b] = subs;
    return <svg className="venn" viewBox="0 0 300 184" width="100%" role="img" aria-label={`Overlap of ${a} and ${b}`}>
      <circle cx="112" cy="96" r="68" fill="var(--surface-2)" fillOpacity="0.65" stroke="var(--ink-2)" strokeWidth="1.5" />
      <circle cx="188" cy="96" r="68" fill="var(--surface-2)" fillOpacity="0.65" stroke="var(--ink-2)" strokeWidth="1.5" />
      <text className="lab" x="64" y="22" textAnchor="middle">{a}</text>
      <text className="lab" x="236" y="22" textAnchor="middle">{b}</text>
      <Pill k={a + b} x={150} y={96} primary />
    </svg>;
  }
  const [a, b, cc] = subs;
  return <svg className="venn" viewBox="0 0 300 256" width="100%" role="img" aria-label="Overlap diagram">
    <circle cx="114" cy="96" r="70" fill="var(--surface-2)" fillOpacity="0.55" stroke="var(--ink-2)" strokeWidth="1.5" />
    <circle cx="186" cy="96" r="70" fill="var(--surface-2)" fillOpacity="0.55" stroke="var(--ink-2)" strokeWidth="1.5" />
    <circle cx="150" cy="154" r="70" fill="var(--surface-2)" fillOpacity="0.55" stroke="var(--ink-2)" strokeWidth="1.5" />
    <text className="lab" x="48" y="32" textAnchor="middle">{a}</text>
    <text className="lab" x="252" y="32" textAnchor="middle">{b}</text>
    <text className="lab" x="150" y="246" textAnchor="middle">{cc}</text>
    <Pill k={a + b} x={150} y={64} />
    <Pill k={a + cc} x={108} y={144} />
    <Pill k={b + cc} x={192} y={144} />
    <Pill k={a + b + cc} x={150} y={114} primary />
  </svg>;
}

/** A count shaded by its share of the largest count in the table, so the heavy contacts stand out at a glance. */
function Heat({ v, max }: { v: number; max: number }) {
  return <span className={`heat${v ? '' : ' zero'}`} style={{ ['--h' as string]: (v / max).toFixed(2) }}>{v || '·'}</span>;
}

/** Overlap for four or more subjects: each exact combination of subjects, largest first, as a dot matrix and a bar. */
function Combos({ subs, counts, onPick, active }: { subs: string[]; counts: Record<string, number>; onPick: (k: string) => void; active: string | null }) {
  const rows = Object.entries(counts).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, 8);
  const max = Math.max(1, ...rows.map((r) => r[1]));
  if (!rows.length) return <p className="muted">No shared numbers.</p>;
  return (
    <div className="combos" role="list">
      <div className="combo head" aria-hidden="true"><span className="dots">{subs.map((l) => <i key={l}>{l}</i>)}</span><span /></div>
      {rows.map(([k, n]) => {
        const inSet = (l: string) => k.includes(l);
        return (
          <button type="button" role="listitem" key={k} className={`combo${active === k ? ' on' : ''}`} onClick={() => onPick(k)} aria-label={`Shared by ${subs.filter(inSet).join(', ')}: ${n} numbers`}>
            <span className="dots">{subs.map((l) => <b key={l} className={inSet(l) ? 'in' : ''} />)}</span>
            <span className="cbar"><span style={{ width: `${(n / max) * 100}%` }} /><em>{n}</em></span>
          </button>
        );
      })}
    </div>
  );
}
