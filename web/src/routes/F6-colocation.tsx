// F6 Co-location: same tower within a time gap. Same tower does not mean same place.
import { lazy, Suspense, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { analysis } from '../lib/api';
import { Banner, Load, PageHead, SidePanel, Skeleton, Table, useApi, KV } from '../components/ui';
import { Cites, PinButton, citesOf, Num, TowerLink } from '../components/evidence';
import { fmtDateTime, fmtDuration } from '../lib/format';
import { useSession } from '../shells/session';
const MapView = lazy(() => import('../components/MapView'));

export default function Colocation() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const pair = sp.get('pair') ? sp.get('pair')!.replace(',', '').split('') : undefined;
  const gap = +(sp.get('gap') || 45);
  const tod = (sp.get('tod') as 'night' | 'day') || undefined;
  const q = useApi([caseId, 'coloc', sp.toString()], () => analysis.colocation(caseId, { pair, gap, tod }));
  const [sel, setSel] = useState<string | null>(null);
  const s = useSession();
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  return (
    <Load q={q}>{(d) => {
      const cur = d.rows.find((o) => o.id === sel);
      const pairs: string[] = []; const L = d.subs.map((x) => x.letter); for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) pairs.push(L[i] + L[j]);
      return (
        <>
          <PageHead title="Co-location" sub={`Occasions when two subjects were served by the same tower within ${gap} minutes. Useful for meetings, handovers and alibi checks.`} />
          <Banner>Same tower does not mean same place. Urban cells cover hundreds of metres; large rural cells cover kilometres.</Banner>
          <div className="row" style={{ marginBottom: 16 }}>
            <label className="small">Pair <select className="input" style={{ width: 160 }} value={pair?.join('') || ''} onChange={(e) => set('pair', e.target.value || null)}><option value="">All pairs</option>{pairs.map((p) => <option key={p} value={p}>{p[0]} and {p[1]}</option>)}</select></label>
            <label className="small">Time gap <select className="input" style={{ width: 150 }} value={gap} onChange={(e) => set('gap', e.target.value)}>{[10, 15, 30, 45, 60, 120].map((g) => <option key={g} value={g}>{g} minutes</option>)}</select></label>
            <label className="small">Time of day <select className="input" style={{ width: 150 }} value={tod || ''} onChange={(e) => set('tod', e.target.value || null)}><option value="">Any</option><option value="night">Night</option><option value="day">Day</option></select></label>
          </div>
          <div className="grid">
            <div className="span-7"><Table rows={d.rows} rowKey={(o) => o.id} selected={sel} onRow={(o) => setSel(o.id)} defaultSort={{ key: 'time', dir: 'asc' }} cols={[
              { key: 'time', label: 'Time (IST)', get: (o) => o.a.start_ts, render: (o) => <span className="nowrap">{fmtDateTime(o.a.start_ts)}</span> },
              { key: 'pair', label: 'Pair', get: (o) => o.pair, render: (o) => `${o.pair[0]} and ${o.pair[1]}` },
              { key: 'tower', label: 'Tower', get: (o) => o.area, render: (o) => <TowerLink caseId={caseId} cell={o.cell} /> },
              { key: 'gap', label: 'Gap', num: true, get: (o) => o.gapMin, render: (o) => `${o.gapMin} min` },
              { key: 'src', label: 'Records', get: () => 0, render: (o) => <Cites cites={citesOf([o.a, o.b])} max={2} /> },
            ]} /></div>
            <div className="span-5"><Suspense fallback={<Skeleton />}><MapView towers={d.towers} height={420} highlight={cur?.cell} center={cur ? [d.towers.find((t) => t.cell_id === cur.cell)!.lat, d.towers.find((t) => t.cell_id === cur.cell)!.lon] : undefined} zoom={cur ? 13 : 11.3} /></Suspense></div>
          </div>
          {cur && <SidePanel title={`${cur.area}, ${fmtDateTime(cur.a.start_ts)}`} onClose={() => setSel(null)} footer={s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' ? <PinButton caseId={caseId} card={{ kind: 'place', title: `${cur.area} (${cur.cell})`, lines: [`Co-location ${cur.a.subject} and ${cur.b.subject}`, `${fmtDateTime(cur.a.start_ts)}, gap ${cur.gapMin} min`], citations: citesOf([cur.a, cur.b]) }} /> : undefined}>
            {[cur.a, cur.b].map((r) => <div key={r.record_id} className="panel" style={{ marginBottom: 12 }}><div className="label">Subject {r.subject}</div><KV rows={[['Time', fmtDateTime(r.start_ts, true)], ['Type', r.call_type], ['Other number', <Num caseId={caseId} n={r.b_party} />], ['Duration', fmtDuration(r.duration_s)], ['Source', <Cites cites={citesOf([r])} />]]} /></div>)}
          </SidePanel>}
        </>
      );
    }}</Load>
  );
}
