// F11 Contact network. Default view: who links the subjects (layered rows, no overlapping labels). Matrix for
// printing. The force graph stays as a third tab, Full graph.
import { useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Download, LayoutGrid } from 'lucide-react';
import { analysis, boards } from '../lib/api';
import { Banner, Button, Load, PageHead, SidePanel, Tabs, useApi, KV } from '../components/ui';
import { LinkMatrix, LinkView } from '../components/LinkView';
import { Cites, citesOf } from '../components/evidence';
import { NetworkGraph } from '../components/NetworkGraph';
import { useSession } from '../shells/session';
import { fmtMsisdn } from '../lib/format';
import type { BoardState } from '../server/types';

type N = { id: string; kind: 'subject' | 'shared' | 'other'; label: string; count: number };
function FullGraph({ tabs }: { tabs: React.ReactNode }) {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const min = +(sp.get('min') || 6);
  const tod = sp.get('tod') === 'night' ? 'night' : 'all';
  const q = useApi([caseId, 'network', min, tod], () => analysis.network(caseId, { min, tod }));
  const [sel, setSel] = useState<string | null>(null);
  const cyRef = useRef<import('cytoscape').Core | null>(null);
  const nav = useNavigate();
  const s = useSession();
  const layout = useMemo(() => {
    const pos: Record<string, [number, number]> = {};
    if (!q.data) return pos;
    const subs = q.data.nodes.filter((n) => n.kind === 'subject');
    const W = 1000, H = 640, cx = W / 2, cy = H / 2;
    subs.forEach((n, i) => { const a = (i / subs.length) * Math.PI * 2 - Math.PI / 2; pos[n.id] = [cx + Math.cos(a) * 200, cy + Math.sin(a) * 180]; });
    const linksOf = (id: string) => q.data!.edges.filter((e) => e.to === id).map((e) => e.from);
    const others = q.data.nodes.filter((n) => n.kind !== 'subject');
    const counter: Record<string, number> = {};
    for (const n of others) {
      const ls = linksOf(n.id).filter((x) => pos[x]);
      if (ls.length >= 2) { const x = ls.reduce((a, l) => a + pos[l][0], 0) / ls.length, y = ls.reduce((a, l) => a + pos[l][1], 0) / ls.length; const k = (counter['m' + ls.join()] = (counter['m' + ls.join()] || 0) + 1); pos[n.id] = [x + (k - 1) * 46 * (k % 2 ? 1 : -1) * 0.8, y + (k - 1) * 30]; }
      else { const p = pos[ls[0]] || [cx, cy]; const k = (counter[ls[0]] = (counter[ls[0]] || 0) + 1); const a = k * 0.55 + (Math.atan2(p[1] - cy, p[0] - cx)); pos[n.id] = [p[0] + Math.cos(a) * (110 + (k % 3) * 34), p[1] + Math.sin(a) * (100 + (k % 3) * 30)]; }
    }
    return pos;
  }, [q.data]);
  const P = (id: string): [number, number] => { const p = cyRef.current?.getElementById(id).position(); return p ? [p.x, p.y] : layout[id] || [0, 0]; };
  return (
    <Load q={q}>{(d) => {
      const tooMany = d.nodes.length > 150;
      const cur = d.nodes.find((n) => n.id === sel) as N | undefined;
      const toBoard = async () => {
        const st: BoardState = { cards: d.nodes.map((n) => ({ id: `n-${n.id}`, kind: n.kind === 'subject' ? 'subject' : n.kind === 'shared' ? 'shared' : 'number', x: Math.round(P(n.id)[0] / 24) * 24, y: Math.round(P(n.id)[1] / 24) * 24, w: 180, h: 72, title: n.kind === 'subject' ? `Subject ${n.label}` : n.label, lines: [`${n.count || ''} records`.trim()], citations: citesOf(d.edges.filter((e) => e.to === n.id).flatMap((e) => e.records)).slice(0, 100), ref: n.kind === 'subject' ? n.label : n.id })), lines: d.edges.map((e, i) => ({ id: `e${i}`, from: `n-${e.from}`, to: `n-${e.to}`, label: String(e.count), citations: citesOf(e.records).slice(0, 50) })) };
        const b = await boards.create(caseId, false, `Network, minimum ${min}`, st);
        nav(`/cases/${caseId}/boards/${b.id}`);
      };
      const curEdges = d.edges.filter((e) => e.to === sel || e.from === sel);
      return (
        <div className={cur ? 'with-panel' : ''}>
          <PageHead eyebrow="Analyse" title="Contact network" sub={`Lines with at least ${min} records; width by volume. ${d.hidden} numbers below the threshold.`} children={tabs} actions={<>
            <Button icon={<Download size={16} />} onClick={() => { const png = cyRef.current?.png({ full: true, scale: 2, bg: 'white' }); if (png) { const a = document.createElement('a'); a.href = png; a.download = `${caseId}-network.png`; a.click(); } }}>Export image</Button>
            {s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' && <Button kind="primary" icon={<LayoutGrid size={16} />} onClick={toBoard} disabled={tooMany}>Open on board</Button>}
          </>} />
          <div className="parambar">
            <label className="field" style={{ minWidth: 260 }}><span className="flabel">Minimum records per line: <span className="mono">{min}</span></span><input type="range" min={1} max={40} value={min} onChange={(e) => setSp({ min: e.target.value, ...(tod === 'night' ? { tod } : {}) }, { replace: true })} aria-valuetext={`${min} records`} /></label>
            <label className="switch"><input type="checkbox" checked={tod === 'night'} onChange={(e) => setSp({ min: String(min), ...(e.target.checked ? { tod: 'night' } : {}) }, { replace: true })} />Night only</label>
          </div>
          {tooMany ? <Banner>{d.nodes.length} numbers at this threshold. Raise the minimum to draw the network.</Banner> : (
            <div style={{ position: 'relative' }}>
              <NetworkGraph nodes={d.nodes as N[]} edges={d.edges} onSelect={setSel} height="calc(100vh - 380px)" onReady={(cy) => { cyRef.current = cy; }} />
              <div className="map-legend" style={{ top: 12, right: 12 }}>
                <span className="row"><span className="subj" style={{ width: 18, height: 18, fontSize: 10 }}>A</span>Subject</span>
                <span className="row"><span style={{ width: 14, height: 14, borderRadius: '50%', border: '3px solid var(--accent)', display: 'inline-block' }} />Shared by two or more</span>
                <span className="row"><span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--ink-3)', display: 'inline-block', margin: '0 3px' }} />Other number, label on hover</span>
                <span className="row"><span style={{ width: 22, height: 4, background: 'var(--border-strong)', display: 'inline-block' }} />Width: records</span>
              </div>
            </div>
          )}
          {cur && <SidePanel title={cur.kind === 'subject' ? `Subject ${cur.label}` : cur.label} onClose={() => setSel(null)}>
            <KV rows={[['Kind', cur.kind === 'subject' ? 'Subject' : cur.kind === 'shared' ? 'Shared number' : 'Number'], ['Lines', String(curEdges.length)], ['Records on lines', String(curEdges.reduce((a, e) => a + e.count, 0))]]} />
            <div style={{ marginTop: 12 }}><Cites cites={citesOf(curEdges.flatMap((e) => e.records))} title={`Records of ${cur.label}`} /></div>
          </SidePanel>}
        </div>
      );
    }}</Load>
  );
}

export default function ContactNetwork() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const view = sp.get('view') || 'links';
  const tabs = <Tabs items={[{ key: 'links', label: 'Who links the subjects' }, { key: 'matrix', label: 'Matrix' }, { key: 'graph', label: 'Full graph' }]} active={view} onChange={(k) => setSp(k === 'links' ? {} : { view: k }, { replace: true })} />;
  if (view === 'graph') return <FullGraph tabs={tabs} />;
  return <Layered caseId={caseId} view={view} tabs={tabs} />;
}

function Layered({ caseId, view, tabs }: { caseId: string; view: string; tabs: React.ReactNode }) {
  const [sp, setSp] = useSearchParams();
  const min = +(sp.get('min') || 1);
  const tod = sp.get('tod') === 'night' ? 'night' : 'all';
  const service = sp.get('service') === '1';
  const q = useApi([caseId, 'links', min, tod, service], () => analysis.links(caseId, { min, tod, service }));
  const s = useSession();
  const nav = useNavigate();
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  return (
    <Load q={q}>{(d) => {
      const toBoard = async () => {
        const W = 240, gap = 48, x0 = 48;
        const cards: BoardState['cards'] = d.subjects.map((x, i) => ({ id: `subj-${x.letter}`, kind: 'subject', x: x0 + i * (W + gap), y: 24, w: W, h: 120, title: `Subject ${x.letter}`, lines: [fmtMsisdn(x.number)], citations: [], ref: x.letter }));
        const mid = x0 + ((d.subjects.length - 1) * (W + gap)) / 2;
        d.rows.slice(0, 12).forEach((r, i) => cards.push({ id: `sh-${r.number}`, kind: 'shared', x: Math.round(mid / 24) * 24, y: 216 + i * 120, w: W, h: 96, title: /^\+/.test(r.number) ? fmtMsisdn(r.number) : r.number, lines: [`Shared by ${r.subjects.join(', ')}`, `${r.total} records`], citations: r.cites.slice(0, 300), ref: r.number }));
        d.others.forEach((o, i) => { if (o.n) cards.push({ id: `oth-${o.letter}`, kind: 'note', x: x0 + i * (W + gap), y: 216 + Math.min(12, d.rows.length) * 120 + 48, w: W, h: 72, title: `+${o.n} other contacts`, lines: [`${o.letter}, ${o.records} records`], citations: [] }); });
        const lines: BoardState['lines'] = d.rows.slice(0, 12).flatMap((r) => r.subjects.map((l) => ({ id: `l-${l}-${r.number}`, from: `subj-${l}`, to: `sh-${r.number}`, label: String(r.per[l]), citations: r.cites.slice(0, 50), style: 'call' as const })));
        for (const x of d.direct) lines.push({ id: `d-${x.a}-${x.b}`, from: `subj-${x.a}`, to: `subj-${x.b}`, label: `${x.n} direct`, citations: x.cites.slice(0, 100), style: 'call' });
        const b = await boards.create(caseId, false, 'Who links the subjects', { cards, lines });
        nav(`/cases/${caseId}/boards/${b.id}`);
      };
      const top = d.rows[0];
      return (
        <>
          <PageHead eyebrow="Analyse" title="Contact network" sub={top ? <>{d.rows.length} numbers are shared by two or more subjects. The most shared is <span className="mono">{/^\+/.test(top.number) ? fmtMsisdn(top.number) : top.number}</span>, with {top.subjects.length} subjects and {top.total} records.</> : 'No number is shared by two or more subjects.'} actions={s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' && <Button kind="primary" icon={<LayoutGrid size={16} />} onClick={toBoard}>Open on board</Button>}>{tabs}</PageHead>
          <div className="parambar">
            <label className="field" style={{ minWidth: 240 }}><span className="flabel">Minimum records per number: <span className="mono">{min}</span></span><input type="range" min={1} max={60} value={min} onChange={(e) => set('min', e.target.value === '1' ? null : e.target.value)} /></label>
            <label className="switch"><input type="checkbox" checked={tod === 'night'} onChange={(e) => set('tod', e.target.checked ? 'night' : null)} />Night only ({d.night})</label>
            <label className="switch"><input type="checkbox" checked={service} onChange={(e) => set('service', e.target.checked ? '1' : null)} />Include service numbers</label>
          </div>
          {view === 'matrix' ? <LinkMatrix d={d} /> : <LinkView d={d} caseId={caseId} />}
        </>
      );
    }}</Load>
  );
}
