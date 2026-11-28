// F1 Analyse: three-tier StoreEnv layout. Key leads hero (level 1), Start here charts (level 2),
// customisable More tools board, and Needs data bar when IPDR is absent.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight } from 'lucide-react';
import { HandsetRibbon, PresencePlot, RankedBars, Swimlanes } from '../viz/charts';
import { analyseBoard } from '../lib/api';
import { Load, PageHead, useApi } from '../components/ui';
import { MiniBars, RankBars, Spark, WidgetBoard, useRestoreScroll, type Slot, type WidgetDef, type WidgetSize } from '../components/WidgetBoard';
import { TOOLS, toolPath } from '../components/AnalyseFrame';
import { fmtDate, fmtInt, fmtMsisdn, fmtWhen } from '../lib/format';
import { SaathiTip } from '../components/Saathi';
import { V5AnalysisHome } from '../components/v5/analysis';
import { hasV5, useV5Files } from '../components/v5/v5ui';
import { Skeleton as V5Skeleton } from '../components/ui';
import { legacyOn } from '../routeAccess';

type D = Awaited<ReturnType<typeof analyseBoard.widgets>>;

const Big = ({ n, unit }: { n: number | string; unit?: string }) => <p className="wfig"><span className="n">{typeof n === 'number' ? fmtInt(n) : n}</span>{unit && <span className="u">{unit}</span>}</p>;
const Line = ({ children }: { children: React.ReactNode }) => <p className="wline">{children}</p>;
const Quiet = ({ children }: { children: React.ReactNode }) => <p className="wquiet">{children}</p>;

function CgnatBox({ caseId, ready }: { caseId: string; ready: boolean }) {
  const [v, setV] = useState('');
  const nav = useNavigate();
  if (!ready) return <><Line>Needs IPDR.</Line><Quiet>None received for this case.</Quiet></>;
  return (
    <form className="wform" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (v.trim()) nav(`${toolPath(caseId, 'cgnat')}?line=${encodeURIComponent(v.trim())}`); }}>
      <label className="sr-only" htmlFor="wcg">Platform login line</label>
      <input id="wcg" className="input" placeholder="Paste a login line" value={v} onChange={(e) => setV(e.target.value)} />
    </form>
  );
}

function render(id: string, d: D, caseId: string) {
  const x = d.data;
  return (size: WidgetSize): React.ReactNode => {
    const roomy = size !== 'S';
    switch (id) {
      case 'dumps': return x.dumps.sites ? <><Line>{x.dumps.all.length ? <><strong>{x.dumps.all.join(' and ')}</strong> appear at all {x.dumps.sites} sites.</> : 'No number appears at every site.'}</Line><Quiet>{x.dumps.sites} dump sites, {fmtInt(x.dumps.rows)} rows</Quiet></> : <Quiet>No tower dumps received.</Quiet>;
      case 'leads': return x.leads.length ? <RankBars rows={x.leads.slice(0, roomy ? 3 : 2).map((l) => ({ label: l.title, value: Math.round(l.score) }))} /> : <Quiet>No leads on this data.</Quiet>;
      case 'contacts': return x.contacts.top.length ? <><Quiet>Top contacts of {x.contacts.subject}</Quiet><RankBars rows={x.contacts.top.slice(0, roomy ? 5 : 3).map((t) => ({ label: <span className="mono">{fmtMsisdn(t.n)}</span>, value: t.v }))} /></> : <Quiet>No contacts yet.</Quiet>;
      case 'common': return <><Big n={x.common.n} unit="shared numbers" />{x.common.top && <Quiet>Top: <span className="mono">{fmtMsisdn(x.common.top.n)}</span>, {x.common.top.subjects} subjects</Quiet>}</>;
      case 'direct': return x.direct.pairs.length ? <ul className="wpairs">{x.direct.pairs.slice(0, roomy ? 8 : 4).map((p) => <li key={p.a + p.b}><span>{p.a} and {p.b}</span><strong>{p.n}</strong></li>)}</ul> : <Quiet>No calls between subjects.</Quiet>;
      case 'timeline': return <><Spark values={x.timeline.days} h={roomy ? 56 : 40} /><Quiet>{x.timeline.days.length} days with records</Quiet></>;
      case 'night': return <><MiniBars values={x.night.hours} marks={x.night.night} h={roomy ? 56 : 40} /><Quiet>All subjects, by hour. Night hours in accent.</Quiet></>;
      case 'day': return x.day.at ? <><MiniBars values={x.day.hours} h={roomy ? 56 : 40} /><Quiet>Subjects on {fmtWhen(x.day.at, false)}, by hour</Quiet></> : <Quiet>No hand over time in the complaint.</Quiet>;
      case 'devices': return x.devices.n ? <><Big n={x.devices.n} unit={x.devices.n === 1 ? 'change' : 'changes'} />{roomy && <Quiet>{x.devices.items.slice(0, 3).join('; ')}</Quiet>}</> : <Quiet>No handset or SIM changes.</Quiet>;
      case 'colocation': return <><Big n={x.colocation.n} unit="meetings" />{x.colocation.latest && <Quiet>Latest: {x.colocation.latest}</Quiet>}</>;
      case 'cotravel': return x.cotravel.top ? <Line>{x.cotravel.top}</Line> : <Quiet>No co-travel found.</Quiet>;
      case 'handover': return x.handover.n ? <><Big n={x.handover.n} unit="patterns" />{roomy && x.handover.top && <Quiet>{x.handover.top}</Quiet>}</> : <Quiet>No silent handover found.</Quiet>;
      case 'darkcalls': return x.darkcalls.n == null ? <><Line>Needs IPDR.</Line><Quiet>None received for this case.</Quiet></> : <Big n={x.darkcalls.n} unit="possible internet calls" />;
      case 'ipdr': return x.ipdr.n ? <><Big n={x.ipdr.n} unit="sessions" /><Quiet>{x.ipdr.ips} distinct public IPs</Quiet></> : <><Line>Needs IPDR.</Line><Quiet>None received for this case.</Quiet></>;
      case 'cgnat': return <CgnatBox caseId={caseId} ready={x.cgnat.ready} />;
      case 'network': return <><Big n={x.network.shared} unit="shared numbers" /><Quiet>linking {x.network.subjects} subjects</Quiet></>;
      case 'patterns': return <><Big n={x.patterns.n} unit="patterns" />{roomy && x.patterns.top && <Quiet>{x.patterns.top}</Quiet>}</>;
      case 'quality': return x.quality.top ? <><Line>{x.quality.top.title}</Line><Quiet>{x.quality.n} items to review</Quiet></> : <Quiet>No data quality items.</Quiet>;
      default: return null;
    }
  };
}

const TIER1 = new Set(['dumps', 'devices', 'day', 'common']);
const TIER3 = new Set(['cgnat', 'darkcalls', 'ipdr']);
type T = Awaited<ReturnType<typeof analyseBoard.tiers>>;
type Lead = T['leads'][number];

/** Clean mini visuals for the key leads: grey context, single accent focus, crisp baseline. */
function Mini({ l }: { l: Lead }) {
  if (l.kind === 'hub') {
    const v = l.mini as number[]; const max = Math.max(1, ...v);
    return (
      <svg viewBox="0 0 132 52" className="kl-mini" aria-hidden="true">
        <line x1={2} x2={130} y1={38} y2={38} stroke="var(--border-strong)" strokeWidth={1} />
        {v.map((n, i) => {
          const h = Math.max(3, (n / max) * 32);
          const top = n === max;
          return (
            <g key={i}>
              <rect x={i * 21 + 4} y={38 - h} width={15} height={h} rx={3} fill={top ? 'var(--accent-line)' : 'var(--ink-2)'} opacity={top ? 1 : 0.72} />
              <text x={i * 21 + 11.5} y={49} textAnchor="middle" className="kl-tick">S{i + 1}</text>
            </g>
          );
        })}
      </svg>
    );
  }
  if (l.kind === 'sim') {
    const m = l.mini as { from: number; to: number; spans: { from: number; to: number; isNew: boolean }[] };
    const x = (t: number) => 4 + ((t - m.from) / Math.max(1, m.to - m.from)) * 124;
    return (
      <svg viewBox="0 0 132 52" className="kl-mini" aria-hidden="true">
        <rect x={4} y={12} width={124} height={10} rx={5} fill="var(--surface-2)" />
        <rect x={4} y={30} width={124} height={10} rx={5} fill="var(--surface-2)" />
        {m.spans.map((sp, i) => (
          <rect key={i} x={x(sp.from)} y={sp.isNew ? 30 : 12} width={Math.max(8, x(sp.to) - x(sp.from))} height={10} rx={5} fill={sp.isNew ? 'var(--accent-line)' : 'var(--ink-2)'} />
        ))}
      </svg>
    );
  }
  const m = l.mini as { sites: string[]; a: { t: number; site: number }[]; b: { t: number; site: number }[] };
  const ts = [...m.a, ...m.b].map((p) => p.t); const t0 = Math.min(...ts), t1 = Math.max(...ts);
  const x = (t: number) => 6 + ((t - t0) / Math.max(1, t1 - t0)) * 120;
  const y = (i: number) => 8 + (i / Math.max(1, m.sites.length - 1)) * 36;
  return (
    <svg viewBox="0 0 132 52" className="kl-mini" aria-hidden="true">
      {m.sites.map((s, i) => <line key={s} x1={6} x2={126} y1={y(i)} y2={y(i)} stroke="var(--border)" strokeWidth={1} />)}
      <polyline points={m.a.map((p) => `${x(p.t)},${y(p.site)}`).join(' ')} fill="none" stroke="var(--ink)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <polyline points={m.b.map((p) => `${x(p.t)},${y(p.site)}`).join(' ')} fill="none" stroke="var(--accent-line)" strokeWidth={2} strokeDasharray="4 3" strokeLinecap="round" strokeLinejoin="round" />
      {m.b.map((p, i) => <circle key={i} cx={x(p.t)} cy={y(p.site)} r={2.5} fill="var(--accent-line)" />)}
    </svg>
  );
}

const LEAD_KIND: Record<Lead['kind'], string> = { hub: 'Shared hub', sim: 'SIM in old handset', route: 'Route match' };

function Tiers({ caseId }: { caseId: string }) {
  const q = useApi(['analyse-tiers', caseId], () => analyseBoard.tiers(caseId));
  return (
    <Load q={q} lines={6}>{(t) => (
      <>
        {t.leads.length > 0 && <section className="keyleads" data-level="1" aria-label="Key leads">
          {t.leads.map((l, idx) => (
            <Link key={l.kind} to={l.href} className={`kl plain ${idx === 0 ? 'primary' : ''}`}>
              <div className="kl-top">
                <span className="eyebrow" style={{ margin: 0 }}>{LEAD_KIND[l.kind]}</span>
                <ArrowUpRight size={16} className="kl-go" aria-hidden="true" />
              </div>
              <span className="kl-s">{l.sentence}.</span>
              <span className="kl-row">
                <span className="kl-fig"><span className="n">{l.figure}</span><span className="u">{l.figLabel}</span></span>
                <Mini l={l} />
              </span>
            </Link>
          ))}
        </section>}
        <h2 className="sechead tierhead">Start here</h2>
        <section className="tier1" aria-label="Start here">
          <div className="t1card" data-level="2"><PresencePlot sites={t.presence.sites} dots={t.presence.dots} from={t.presence.from} to={t.presence.to} handover={t.handover} title={<Link to={toolPath(caseId, 'dumps')}>Tower dumps: who was on the dumped cells around the hand over</Link>} /></div>
          <div className="t1card" data-level="2"><HandsetRibbon lanes={t.ribbon.lanes} from={t.ribbon.from} to={t.ribbon.to} title={<Link to={toolPath(caseId, 'devices')}>Handsets that carried a second SIM</Link>} /></div>
          <div className="t1card" data-level="2"><Swimlanes lanes={t.lanes} day={t.day} handover={t.handover} title={<Link to={toolPath(caseId, 'timeline')}>Activity on {fmtDate(t.day)}, subject by subject</Link>} /></div>
          <div className="t1card" data-level="2"><RankedBars rows={t.common} title={<Link to={toolPath(caseId, 'common')}>Numbers shared by two or more subjects</Link>} /></div>
        </section>
      </>
    )}</Load>
  );
}

function LegacyAnalyseHome() {
  const { caseId = '' } = useParams();
  const q = useApi(['analyse-board', caseId], () => analyseBoard.widgets(caseId));
  const qc = useQueryClient();
  useRestoreScroll('Analyse board', !!q.data);
  return (
    <div>
      <PageHead title="Analyse." sub="Key leads first, then the tools to start with. Every figure opens the rows behind it." />
      <SaathiTip id="analyse-start">Start with the three key leads below. Press any figure to see the rows behind it, or open a tool from Start here.</SaathiTip>
      <Tiers caseId={caseId} />
      <Load q={q} lines={8}>
        {(d) => {
          const noIpdr = !d.data.ipdr.n;
          const defs: WidgetDef[] = TOOLS.filter((t) => !TIER1.has(t.slug) && !(noIpdr && TIER3.has(t.slug))).map((t) => ({ id: t.slug, label: t.label, isNew: t.isNew, to: toolPath(caseId, t.slug), render: render(t.slug, d, caseId) }));
          const layout = (d.layout as Slot[]).filter((x) => defs.some((w) => w.id === x.id)).map((x) => ({ ...x, size: x.size === 'W' || x.size === 'M' ? 'S' as const : x.size }));
          return (
            <>
              <WidgetBoard name="Analyse board" heading="More tools" defs={defs} layout={layout}
                onSave={async (l) => { await analyseBoard.save(caseId, l); qc.setQueryData(['analyse-board', caseId], { ...d, layout: l }); }}
                onReset={async () => { const l = await analyseBoard.reset(caseId); qc.setQueryData(['analyse-board', caseId], { ...d, layout: l }); return l as Slot[]; }} />
              {noIpdr && <section className="tier3" aria-label="Needs data">
                <span className="t3-l">Needs data</span>
                {TOOLS.filter((t) => TIER3.has(t.slug)).map((t) => <Link key={t.slug} to={toolPath(caseId, t.slug)} className="plain t3-i">{t.label}</Link>)}
                <span className="t3-m">Needs IPDR. None received.</span>
                <Link to={`/requisitions/new?case=${caseId}&kind=IPDR`} className="btn small plain">Draft IPDR requisition</Link>
              </section>}
            </>
          );
        }}
      </Load>
    </div>
  );
}

export default function AnalyseHome() {
  const { caseId = '' } = useParams();
  const v = useV5Files(caseId);
  if (v.isLoading) return <V5Skeleton />;
  if (hasV5(v.data) || (!legacyOn() && v.data)) return <V5AnalysisHome caseId={caseId} files={v.data!.files} subjects={v.data!.subjects} />;
  return <LegacyAnalyseHome />;
}
