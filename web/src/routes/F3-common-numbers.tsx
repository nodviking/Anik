// F3 Common numbers: shared contacts and direct links. Facts only; interpretation stays with the officer.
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
  return (
    <Load q={q}>{(d) => {
      const subs = subjects || d.subs.map((x) => x.letter);
      if (d.subs.length < 2) return <><PageHead title="Common numbers" /><Empty text="Needs records of at least two subjects." /></>;
      const key = (r: (typeof d.rows)[number]) => r.subjects.join('');
      const counts: Record<string, number> = {}; for (const r of d.rows) counts[key(r)] = (counts[key(r)] || 0) + 1;
      const rows = region ? d.rows.filter((r) => key(r) === region) : d.rows;
      const canAct = s?.roles.some((r) => r === 'IO' || r === 'AN');
      return (
        <>
          <PageHead title="Common numbers" sub="Numbers contacted by two or more subjects, and contact between subjects. Shared contacts can point to a coordinator, a handler or a shared service; the page shows facts only." actions={canAct && <>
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
            <section className="span-4 panel"><h2 style={{ marginBottom: 8 }}>Overlap</h2><Venn subs={subs.slice(0, 3)} counts={counts} onPick={(k) => set('region', region === k ? null : k)} active={region} /><p className="small muted">Numbers in each region. Press a region to filter the table.</p></section>
            <section className="span-8"><Table rows={rows} rowKey={(r) => r.number} onRow={(r) => nav(`/cases/${caseId}/numbers/${r.number.replace('+', '')}`)} defaultSort={{ key: 'total', dir: 'desc' }} cols={[
              { key: 'number', label: 'Shared number', get: (r) => r.number, render: (r) => <><span className="mono">{fmtMsisdn(r.number)}</span>{r.service && <span className="tag" style={{ marginLeft: 6 }}>{r.service}</span>}</> },
              ...subs.map((l) => ({ key: `s${l}`, label: l, num: true, get: (r: (typeof rows)[number]) => r.per[l] || 0, total: sum((r: (typeof rows)[number]) => r.per[l] || 0) })),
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
  if (subs.length === 2) {
    const [a, b] = subs;
    return <svg className="venn" viewBox="0 0 300 180" width="100%" role="img" aria-label={`Overlap of ${a} and ${b}`}>
      <circle cx="115" cy="90" r="70" fill="none" stroke="#161616" /><circle cx="185" cy="90" r="70" fill="none" stroke="#161616" />
      <text className="lab" x="70" y="30">{a}</text><text className="lab" x="220" y="30">{b}</text>
      <g onClick={() => onPick(a + b)} style={{ cursor: 'pointer' }}><rect x="130" y="70" width="40" height="40" fill={active === a + b ? 'rgba(122,22,48,.12)' : 'transparent'} /><text x="150" y="96" textAnchor="middle">{c(a + b)}</text></g>
    </svg>;
  }
  const [a, b, cc] = subs;
  const R = (k: string, x: number, y: number) => <g key={k} onClick={() => onPick(k)} style={{ cursor: 'pointer' }} role="button" aria-label={`Shared by ${k.split('').join(', ')}: ${c(k)}`}><rect x={x - 18} y={y - 16} width="36" height="24" fill={active === k ? 'rgba(122,22,48,.15)' : 'transparent'} /><text x={x} y={y} textAnchor="middle" fill={k.length === 3 ? '#7a1630' : '#161616'} fontWeight={k.length === 3 ? 600 : 400}>{c(k)}</text></g>;
  return <svg className="venn" viewBox="0 0 300 260" width="100%" role="img" aria-label="Overlap diagram">
    <circle cx="115" cy="100" r="72" fill="none" stroke="#161616" /><circle cx="185" cy="100" r="72" fill="none" stroke="#161616" /><circle cx="150" cy="160" r="72" fill="none" stroke="#161616" />
    <text className="lab" x="50" y="40">{a}</text><text className="lab" x="240" y="40">{b}</text><text className="lab" x="146" y="250">{cc}</text>
    {R(a + b, 150, 70)}{R(a + cc, 110, 150)}{R(b + cc, 190, 150)}{R(a + b + cc, 150, 125)}
  </svg>;
}
