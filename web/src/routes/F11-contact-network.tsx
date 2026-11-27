// F11 Contact network: subjects, shared numbers and contacts; line thickness by volume.
import { useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Download, LayoutGrid } from 'lucide-react';
import { analysis, boards } from '../lib/api';
import { Banner, Button, Load, PageHead, SidePanel, useApi, KV } from '../components/ui';
import { Cites, citesOf } from '../components/evidence';
import { fmtMsisdn } from '../lib/format';
import { svgToPng } from '../lib/download';
import { useSession } from '../shells/session';
import type { BoardState } from '../server/types';

type N = { id: string; kind: 'subject' | 'shared' | 'other'; label: string; count: number };
export default function ContactNetwork() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const min = +(sp.get('min') || 6);
  const tod = sp.get('tod') === 'night' ? 'night' : 'all';
  const q = useApi([caseId, 'network', min, tod], () => analysis.network(caseId, { min, tod }));
  const [sel, setSel] = useState<string | null>(null);
  const [moved, setMoved] = useState<Record<string, [number, number]>>({});
  const drag = useRef<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);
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
  const P = (id: string) => moved[id] || layout[id] || [0, 0];
  return (
    <Load q={q}>{(d) => {
      const tooMany = d.nodes.length > 150;
      const cur = d.nodes.find((n) => n.id === sel) as N | undefined;
      const maxE = Math.max(1, ...d.edges.map((e) => e.count));
      const toBoard = async () => {
        const st: BoardState = { cards: d.nodes.map((n) => ({ id: `n-${n.id}`, kind: n.kind === 'subject' ? 'subject' : n.kind === 'shared' ? 'shared' : 'number', x: Math.round(P(n.id)[0] / 24) * 24, y: Math.round(P(n.id)[1] / 24) * 24, w: 180, h: 72, title: n.kind === 'subject' ? `Subject ${n.label}` : n.label, lines: [`${n.count || ''} records`.trim()], citations: citesOf(d.edges.filter((e) => e.to === n.id).flatMap((e) => e.records)).slice(0, 100), ref: n.kind === 'subject' ? n.label : n.id })), lines: d.edges.map((e, i) => ({ id: `e${i}`, from: `n-${e.from}`, to: `n-${e.to}`, label: String(e.count), citations: citesOf(e.records).slice(0, 50) })) };
        const b = await boards.create(caseId, false, `Network, minimum ${min}`, st);
        nav(`/cases/${caseId}/boards/${b.id}`);
      };
      return (
        <>
          <PageHead title="Contact network" sub={`Who is connected to whom across all subjects. Lines with at least ${min} records; thickness by volume. ${d.hidden} numbers hidden below the threshold.`} actions={<>
            <Button icon={<Download size={16} />} onClick={() => svg.current && svgToPng(svg.current, `${caseId}-network.png`)}>Export image</Button>
            {s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' && <Button kind="primary" icon={<LayoutGrid size={16} />} onClick={toBoard} disabled={tooMany}>Open as board</Button>}
          </>} />
          <div className="row" style={{ marginBottom: 12 }}>
            <label className="small">Minimum records per line <input type="range" min={1} max={40} value={min} onChange={(e) => setSp({ min: e.target.value, ...(tod === 'night' ? { tod } : {}) }, { replace: true })} aria-label="Minimum contacts" /> <span className="mono">{min}</span></label>
            <label className="check"><input type="checkbox" checked={tod === 'night'} onChange={(e) => setSp({ min: String(min), ...(e.target.checked ? { tod: 'night' } : {}) })} />Night only</label>
          </div>
          {tooMany ? <Banner>{d.nodes.length} numbers exceed the 150 that can be read on screen. Raise the threshold.</Banner> : (
            <div className={cur ? 'with-panel' : ''}>
              <div className="boardcanvas">
                <svg ref={svg} viewBox="0 0 1000 640" width="100%" role="img" aria-label="Contact network" style={{ background: 'var(--surface)' }}
                  onMouseMove={(e) => { if (!drag.current) return; const r = svg.current!.getBoundingClientRect(); setMoved((m) => ({ ...m, [drag.current!]: [((e.clientX - r.left) / r.width) * 1000, ((e.clientY - r.top) / r.height) * 640] })); }} onMouseUp={() => (drag.current = null)} onMouseLeave={() => (drag.current = null)}>
                  {d.edges.map((e, i) => { const [x1, y1] = P(e.from), [x2, y2] = P(e.to); return <g key={i}><line x1={x1} y1={y1} x2={x2} y2={y2} stroke={sel && (e.to === sel || e.from === sel) ? 'var(--accent)' : 'var(--ink-3)'} strokeWidth={0.8 + (e.count / maxE) * 6} /><text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 3} fontSize="10" fontFamily="JetBrains Mono" fill="var(--ink-2)">{e.count}</text></g>; })}
                  {d.nodes.map((n) => { const [x, y] = P(n.id); return <g key={n.id} onMouseDown={() => (drag.current = n.id)} onClick={() => setSel(n.id)} style={{ cursor: 'pointer' }} tabIndex={0} role="button" aria-label={n.kind === 'subject' ? `Subject ${n.label}` : n.label} onKeyDown={(e) => { if (e.key === 'Enter') setSel(n.id); }}>
                    {n.kind === 'subject' ? <><circle cx={x} cy={y} r={22} fill="var(--ink)" /><text x={x} y={y + 6} textAnchor="middle" fill="var(--surface)" fontSize="18" fontWeight="600" fontFamily="Inter">{n.label}</text></>
                      : n.kind === 'shared' ? <><circle cx={x} cy={y} r={11} fill="var(--surface)" stroke="var(--accent)" strokeWidth={3} /><text x={x} y={y + 24} textAnchor="middle" fontSize="11" fontFamily="JetBrains Mono">{n.label}</text></>
                      : <><circle cx={x} cy={y} r={5} fill="var(--ink-3)" />{sel === n.id && <text x={x} y={y - 9} textAnchor="middle" fontSize="11" fontFamily="JetBrains Mono">{n.label}</text>}</>}
                  </g>; })}
                </svg>
              </div>
              <p className="small muted" style={{ marginTop: 8 }}>Dark circles: subjects. Accent rings: numbers shared by two or more subjects. Grey dots: other numbers. Drag a node to move it for this session.</p>
            </div>
          )}
          {cur && <SidePanel title={cur.kind === 'subject' ? `Subject ${cur.label}` : fmtMsisdn(cur.id)} onClose={() => setSel(null)} footer={cur.kind !== 'subject' ? <Button onClick={() => nav(`/cases/${caseId}/numbers/${cur.id.replace('+', '')}`)}>Open number in case</Button> : <Button onClick={() => nav(`/cases/${caseId}/subjects/${cur.label}`)}>Open subject</Button>}>
            <KV rows={[['Kind', cur.kind === 'shared' ? 'Shared number' : cur.kind === 'subject' ? 'Subject' : 'Other number'], ['Lines', d.edges.filter((e) => e.to === cur.id || e.from === cur.id).map((e) => `${e.subject}: ${e.count}`).join(', ')]]} />
            <div style={{ marginTop: 12 }}><Cites cites={citesOf(d.edges.filter((e) => e.to === cur.id).flatMap((e) => e.records))} max={4} /></div>
          </SidePanel>}
        </>
      );
    }}</Load>
  );
}
