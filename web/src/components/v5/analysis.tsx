// v5 Analyse: the analysis home asks one question per card in plain words and answers it in one sentence; each card
// opens the full tool. Files and Subject are chosen once at the top and every result says which files it used.
import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Lightbulb } from 'lucide-react';
import { Button, Empty, ErrorState, PageHead, Skeleton } from '../ui';
import { v5, type AnalysisResult, type Cite, type V5File } from '../../lib/v5';
import { CiteLink, ScopeBar, UsedFiles, fmtDur, fmtTs, headline, useScope } from './v5ui';
import { NetworkGraph } from '../NetworkGraph';
import { getLang, t, useLang, type Key } from '../../i18n';

const MapView = lazy(() => import('../MapView'));

export const QUESTIONS: { tool: string; q: Key; card: string }[] = [
  { tool: 'contacts', q: 'aq.contacts', card: 'contacts' },
  { tool: 'common', q: 'aq.common', card: 'common' },
  { tool: 'locations', q: 'aq.locations', card: 'locations' },
  { tool: 'devices', q: 'aq.devices', card: 'devices' },
  { tool: 'night', q: 'aq.night', card: 'night' },
  { tool: 'colocation', q: 'aq.colocation', card: 'colocation' },
  { tool: 'patterns', q: 'aq.patterns', card: 'patterns' },
  { tool: 'ipdr', q: 'aq.ipdr', card: 'cgnat' },
  { tool: 'compare', q: 'aq.compare', card: '' },
];

type Ctx = { caseId: string; files: V5File[]; subjects: { value: string; label: string }[] };
const names = (files: V5File[]) => Object.fromEntries(files.map((f) => [f.id, f.name]));

function useBody(): Record<string, unknown> {
  const s = useScope();
  const b: Record<string, unknown> = {};
  if (s.files.length) b.files = s.files;
  if (s.subject) b.subject = s.subject;
  for (const k of ['from', 'to', 'night_start', 'night_end']) { const v = s.sp.get(k); if (v) b[k] = v; }
  return b;
}

export function V5AnalysisHome({ caseId, files, subjects }: Ctx) {
  useLang();
  const body = useBody();
  const q = useQuery({ queryKey: [caseId, 'v5home', body], queryFn: () => v5.analyse<{ cards: Record<string, { headline?: AnalysisResult['headline']; rows?: number; error?: string }>; files_used: AnalysisResult['files_used'] }>(caseId, 'home', body) });
  const s = useScope();
  const qs = s.sp.toString();
  return (
    <div>
      <PageHead title={t('an.title')} sub={t('an.sub')} />
      <ScopeBar files={files} subjects={subjects} />
      {q.isLoading ? <Skeleton /> : q.error ? <ErrorState error={q.error} retry={() => q.refetch()} /> : (
        <>
          <div className="hm-tiles" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12, marginTop: 12 }}>
            {QUESTIONS.map(({ tool, q: key, card }) => {
              const c = card ? q.data?.cards[card] : undefined;
              const to = tool === 'compare' ? `/cases/${caseId}/analysis/compare?${qs}` : `/cases/${caseId}/analysis/q/${tool}?${qs}`;
              return (
                <Link key={tool} to={to} className="hm-tile" style={{ display: 'block', padding: 16 }}>
                  <p className="hm-tile-l"><strong>{t(key)}</strong> <ArrowUpRight size={14} aria-hidden="true" /></p>
                  <p className="small">{tool === 'compare' ? t('aq.compareLine') : c?.error ? t('an.cardError') : c?.rows === 0 && !Object.keys(c?.headline?.values || {}).length ? t(`an.empty.${card}` as Key) : headline(c?.headline)}</p>
                </Link>
              );
            })}
          </div>
          <UsedFiles used={q.data?.files_used || []} />
        </>
      )}
    </div>
  );
}

export function V5Question({ caseId, files, subjects, tool }: Ctx & { tool: string }) {
  useLang();
  const meta = QUESTIONS.find((x) => x.tool === tool);
  const [ex, setEx] = useState(false);
  return (
    <div>
      <PageHead title={meta ? t(meta.q) : tool} back={{ to: `/cases/${caseId}/analysis${location.search}`, label: t('an.title') }} actions={<Button icon={<Lightbulb size={16} />} aria-expanded={ex} onClick={() => setEx(!ex)}>{t('ex.button')}</Button>} />
      <ScopeBar files={files} subjects={subjects} />
      {ex && <ExplainPanel caseId={caseId} view={tool} onClose={() => setEx(false)} />}
      {tool === 'contacts' ? <Contacts caseId={caseId} files={files} />
        : tool === 'common' ? <Common caseId={caseId} files={files} subjects={subjects} />
        : tool === 'locations' ? <Locations caseId={caseId} files={files} />
        : tool === 'devices' ? <Devices caseId={caseId} files={files} />
        : tool === 'night' ? <Night caseId={caseId} files={files} />
        : tool === 'ipdr' ? <Ipdr caseId={caseId} files={files} />
        : tool === 'colocation' ? <Colocation caseId={caseId} files={files} />
        : tool === 'patterns' ? <Patterns caseId={caseId} files={files} />
        : <Empty text={t('an.noTool')} />}
    </div>
  );
}

type Expl = { how: string; answer: string; facts: { text: string; cite: { file_id: string; file: string; line: number | null } }[] };

/** Explain: how to read this view, then its main facts, each cited. Written from the result by templates. */
export function ExplainPanel({ caseId, view, onClose }: { caseId: string; view: string; onClose: () => void }) {
  useLang();
  const body = useBody();
  const q = useQuery({ queryKey: [caseId, 'explain', view, body, getLang()], queryFn: () => v5.explain<Expl>(caseId, view, body, getLang()) });
  return (
    <>
      {(
        <aside className="explain panel" role="region" aria-label={t('ex.title')} aria-live="polite">
          <div className="row" style={{ justifyContent: 'space-between' }}><h2>{t('ex.title')}</h2><Button small kind="text" onClick={onClose}>{t('ex.close')}</Button></div>
          {q.isLoading ? <Skeleton lines={3} /> : q.error || !q.data ? <ErrorState error={q.error} retry={() => q.refetch()} /> : (
            <>
              <p className="small muted">{q.data.how}</p>
              <p><strong>{q.data.answer}</strong></p>
              {q.data.facts.length > 0 && <ol className="facts">{q.data.facts.map((f, i) => <li key={i}>{f.text} <Link className="cite" to={`/cases/${caseId}/records?files=${encodeURIComponent(f.cite.file_id)}${f.cite.line ? `&line=${f.cite.line}` : ''}`}><span data-data>{f.cite.file}</span>{f.cite.line ? `, ${t('rec.line')} ${f.cite.line}` : ''}</Link></li>)}</ol>}
              <p className="small muted">{t('ex.note')}</p>
            </>
          )}
        </aside>
      )}
    </>
  );
}

type Moment = { a: string; b: string; cell: string; at_a: string; at_b: string; minutes: number; cite_a: Cite; cite_b: Cite };
function Colocation({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const q = useRun<AnalysisResult & { pairs: { a: string; b: string; moments: number }[]; moments: Moment[] }>(caseId, 'colocation');
  const nm = names(files);
  return (
    <Result q={q} empty="an.empty.colocation">{(d) => (
      <>
        <div className="tablewrap"><table><thead><tr><th>{t('co.a')}</th><th>{t('co.b')}</th><th>{t('loc.cell')}</th><th>{t('co.at')}</th><th className="num">{t('co.minutes')}</th><th>{t('an.source')}</th></tr></thead>
          <tbody>{d.moments.map((m, i) => <tr key={i}><td className="mono">{m.a}</td><td className="mono">{m.b}</td><td className="mono">{m.cell}</td><td className="small">{fmtTs(m.at_a)}</td><td className="num">{m.minutes}</td>
            <td><CiteLink c={m.cite_a} names={nm} caseId={caseId} /> <CiteLink c={m.cite_b} names={nm} caseId={caseId} /></td></tr>)}</tbody></table></div>
        <p className="small muted">{t('co.caveat')}</p>
      </>
    )}</Result>
  );
}

type Pat = { rule: string; number: string; other?: string; day?: string; to?: string; from?: string; hours?: number; events?: number; median?: number; cite?: Cite };
function Patterns({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const q = useRun<AnalysisResult & { patterns: Pat[] }>(caseId, 'patterns');
  const nm = names(files);
  const say = (p: Pat) => t(`pt.${p.rule}` as Key, { number: p.number, other: p.other ?? '', day: p.day ?? '', to: fmtTs(p.to ?? ''), from: fmtTs(p.from ?? ''), hours: p.hours ?? 0, events: p.events ?? 0, median: p.median ?? 0 });
  return (
    <Result q={q} empty="an.empty.patterns">{(d) => (
      <ul className="list-ruled">{d.patterns.slice(0, 100).map((p, i) => <li key={i} className="item"><span className="grow">{say(p)}</span>{p.cite && <CiteLink c={p.cite} names={nm} caseId={caseId} />}</li>)}</ul>
    )}</Result>
  );
}

function useRun<T = AnalysisResult>(caseId: string, name: string, extra: Record<string, unknown> = {}, enabled = true) {
  const body = { ...useBody(), ...extra };
  return useQuery({ queryKey: [caseId, 'v5an', name, body], queryFn: () => v5.analyse<T>(caseId, name, body), enabled });
}

function Result<T extends AnalysisResult>({ q, children, empty }: { q: ReturnType<typeof useRun<T>>; children: (d: T) => React.ReactNode; empty: Key }) {
  if (q.isLoading) return <Skeleton />;
  if (q.error || !q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const d = q.data;
  return (
    <section style={{ marginTop: 12 }}>
      <p><strong>{headline(d.headline) || ''}</strong></p>
      {d.rows === 0 ? <Empty text={t(empty)} /> : children(d)}
      <UsedFiles used={d.files_used} />
      {d.ms != null && <p className="small muted">{t('an.ms', { ms: d.ms })}</p>}
    </section>
  );
}

type Contact = { number: string; events: number; calls: number; sms: number; seconds: number; in: number; out: number; night: number; first: string; last: string; cite_first: Cite; cite_last: Cite; subjects: number };

function Contacts({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const [tab, setTab] = useState<'list' | 'graph' | 'ratio' | 'patterns'>('list');
  const s = useScope();
  const q = useRun<AnalysisResult & { contacts: Contact[] }>(caseId, 'contacts');
  const g = useRun<AnalysisResult & { nodes: { id: string; subject: boolean; degree: number }[]; edges: { from: string; to: string; events: number }[] }>(caseId, 'network', s.subject ? { subjects: [s.subject] } : {}, tab === 'graph');
  const r = useRun<AnalysisResult & { numbers: { number: string; in: number; out: number; total: number; out_share: number }[] }>(caseId, 'ratio', {}, tab === 'ratio');
  const p = useRun<AnalysisResult & { patterns: Record<string, unknown>[] }>(caseId, 'patterns', {}, tab === 'patterns');
  const nm = names(files);
  return (
    <>
      <div className="seg" role="tablist" style={{ marginTop: 8 }}>
        {(['list', 'graph', 'ratio', 'patterns'] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t(`ct.${k}` as Key)}</button>)}
      </div>
      {tab === 'list' && <Result q={q} empty="an.empty.contacts">{(d) => (
        <div className="tablewrap"><table><thead><tr><th>{t('ct.number')}</th><th className="num">{t('ct.events')}</th><th className="num">{t('ct.calls')}</th><th className="num">{t('ct.sms')}</th><th className="num">{t('ct.time')}</th><th className="num">{t('ct.inout')}</th><th className="num">{t('ct.night')}</th><th>{t('ct.first')}</th><th>{t('ct.last')}</th></tr></thead>
          <tbody>{d.contacts.map((c) => <tr key={c.number}><td className="mono">{c.number}</td><td className="num">{c.events}</td><td className="num">{c.calls}</td><td className="num">{c.sms}</td><td className="num">{fmtDur(c.seconds)}</td><td className="num">{c.in}:{c.out}</td><td className="num">{c.night}</td>
            <td><span className="small">{fmtTs(c.first)}</span><br /><CiteLink c={c.cite_first} names={nm} caseId={caseId} /></td><td><span className="small">{fmtTs(c.last)}</span><br /><CiteLink c={c.cite_last} names={nm} caseId={caseId} /></td></tr>)}</tbody></table></div>
      )}</Result>}
      {tab === 'graph' && <Result q={g} empty="an.empty.contacts">{(d) => (
        <NetworkGraph height={520} onSelect={() => undefined} nodes={d.nodes.map((n) => ({ id: n.id, label: n.id, kind: n.subject ? 'subject' : n.degree > 1 ? 'shared' : 'other', count: n.degree }))} edges={d.edges.map((e) => ({ from: e.from, to: e.to, count: e.events }))} />
      )}</Result>}
      {tab === 'ratio' && <Result q={r} empty="an.empty.contacts">{(d) => (
        <div className="tablewrap"><table><thead><tr><th>{t('ct.number')}</th><th className="num">{t('dir.IN')}</th><th className="num">{t('dir.OUT')}</th><th className="num">{t('ct.outShare')}</th></tr></thead>
          <tbody>{d.numbers.map((n) => <tr key={n.number}><td className="mono">{n.number}</td><td className="num">{n.in}</td><td className="num">{n.out}</td><td className="num">{Math.round(100 * (n.out_share || 0))}%</td></tr>)}</tbody></table></div>
      )}</Result>}
      {tab === 'patterns' && <Result q={p} empty="an.empty.patterns">{(d) => (
        <ul>{d.patterns.map((x, i) => <li key={i}>{t(`pt.${String(x.rule)}` as Key, Object.fromEntries(Object.entries(x).filter(([, v]) => typeof v !== 'object').map(([k, v]) => [k, k === 'from' || k === 'to' ? fmtTs(v) : String(v)])))} <CiteLink c={x.cite as Cite} names={nm} caseId={caseId} /></li>)}</ul>
      )}</Result>}
    </>
  );
}

function Common({ caseId, files, subjects }: Ctx) {
  useLang();
  const [pick, setPick] = useState<string[]>([]);
  const q = useRun<AnalysisResult & { numbers: { number: string; subjects: number; who: string[]; events: number; per_subject: Record<string, number>; first: string; cite: Cite }[]; subjects: string[] }>(caseId, 'common', pick.length ? { subjects: pick } : {});
  const nm = names(files);
  return (
    <>
      <fieldset className="row" style={{ flexWrap: 'wrap', gap: 8, marginTop: 8, border: 0, padding: 0 }}>
        <legend className="small">{t('cm.pick')}</legend>
        {subjects.map((x) => <label key={x.value} className="check small"><input type="checkbox" checked={pick.includes(x.value)} onChange={() => setPick(pick.includes(x.value) ? pick.filter((y) => y !== x.value) : [...pick, x.value])} /> <span className="mono">{x.value}</span></label>)}
      </fieldset>
      <Result q={q} empty="an.empty.common">{(d) => (
        <div className="tablewrap"><table><thead><tr><th>{t('ct.number')}</th><th className="num">{t('cm.subjects')}</th><th>{t('cm.who')}</th><th className="num">{t('ct.events')}</th><th>{t('ct.first')}</th></tr></thead>
          <tbody>{d.numbers.map((n) => <tr key={n.number}><td className="mono">{n.number}</td><td className="num">{n.subjects}</td><td className="mono small">{n.who.map((w) => `${w} (${n.per_subject[w] ?? ''})`).join(', ')}</td><td className="num">{n.events}</td><td><span className="small">{fmtTs(n.first)}</span><br /><CiteLink c={n.cite} names={nm} caseId={caseId} /></td></tr>)}</tbody></table></div>
      )}</Result>
    </>
  );
}

type Point = { at: string; cell: string; lat: number | null; lon: number | null; place: string | null; number: string; cite: Cite; service: string; other: string | null };
function Locations({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const s = useScope();
  const q = useRun<AnalysisResult & { points: Point[]; sequence: { cell: string; first: string; last: string; events: number; lat: number | null; lon: number | null; place: string | null; cite: Cite }[]; placed: number }>(caseId, 'locations', {}, !!s.subject);
  const nm = names(files);
  if (!s.subject) return <Empty text={t('loc.pickSubject')} />;
  return (
    <Result q={q} empty="an.empty.locations">{(d) => {
      const placed = d.sequence.filter((x) => x.lat != null && x.lon != null);
      return (
        <>
          {placed.length > 0 && (
            <Suspense fallback={<Skeleton />}>
              <MapView height={420} towers={[...new Map(placed.map((x) => [x.cell, { cell_id: x.cell, area: x.place || x.cell, lat: x.lat!, lon: x.lon! }])).values()]}
                stops={placed.slice(0, 200).map((x, i) => ({ n: i + 1, lat: x.lat!, lon: x.lon!, label: `${fmtTs(x.first)} ${x.place || x.cell}`, cell: x.cell }))} />
            </Suspense>
          )}
          <p className="small muted">{t('loc.caveat')} {t('loc.placed', { n: d.placed, total: d.points.length })}</p>
          {(d as { unknown_count?: number }).unknown_count ? <p className="small">{t('loc.unknown', { n: (d as { unknown_count?: number }).unknown_count ?? 0 })} <Link to="/reference/towers">{t('loc.importTowers')}</Link></p> : null}
          <h3>{t('loc.sequence')}</h3>
          <div className="tablewrap"><table><thead><tr><th>#</th><th>{t('loc.cell')}</th><th>{t('loc.place')}</th><th>{t('ct.first')}</th><th>{t('ct.last')}</th><th className="num">{t('ct.events')}</th><th>{t('an.source')}</th></tr></thead>
            <tbody>{d.sequence.slice(0, 300).map((x, i) => <tr key={i}><td>{i + 1}</td><td className="mono">{x.cell}</td><td className="small">{x.lat == null ? t('loc.posUnknown') : x.place || ''}</td><td className="small">{fmtTs(x.first)}</td><td className="small">{fmtTs(x.last)}</td><td className="num">{x.events}</td><td><CiteLink c={x.cite} names={nm} caseId={caseId} /></td></tr>)}</tbody></table></div>
        </>
      );
    }}</Result>
  );
}

type DevRow = { number: string; imei: string; events: number; first: string; last: string; cite_first: Cite };
function Devices({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const q = useRun<AnalysisResult & { handset_changes: { number: string; imeis: DevRow[] }[]; sim_changes: { imei: string; numbers: DevRow[] }[] }>(caseId, 'devices');
  const nm = names(files);
  const list = (rows: DevRow[], key: 'imei' | 'number') => <ol className="small">{rows.map((r) => <li key={r[key]}><span className="mono">{r[key]}</span> · {t('range', { a: fmtTs(r.first), b: fmtTs(r.last) })} · {t('dv.events', { n: r.events })} <CiteLink c={r.cite_first} names={nm} caseId={caseId} /></li>)}</ol>;
  return (
    <Result q={q} empty="an.empty.devices">{(d) => (
      <div className="row" style={{ alignItems: 'flex-start', gap: 24, flexWrap: 'wrap' }}>
        <section style={{ flex: 1, minWidth: 300 }}><h3>{t('dv.handset')}</h3>{d.handset_changes.length ? d.handset_changes.map((h) => <div key={h.number}><p className="mono"><strong>{h.number}</strong></p>{list(h.imeis, 'imei')}</div>) : <p className="muted">{t('dv.noneHandset')}</p>}</section>
        <section style={{ flex: 1, minWidth: 300 }}><h3>{t('dv.sim')}</h3>{d.sim_changes.length ? d.sim_changes.map((h) => <div key={h.imei}><p className="mono"><strong>{h.imei}</strong></p>{list(h.numbers, 'number')}</div>) : <p className="muted">{t('dv.noneSim')}</p>}</section>
      </div>
    )}</Result>
  );
}

function Night({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const s = useScope();
  const ns = s.sp.get('night_start') || '22', ne = s.sp.get('night_end') || '6';
  const q = useRun<AnalysisResult & { by_hour: { hour: number; events: number }[]; pairs: { subject: string; number: string; events: number; cite: Cite }[]; total: number }>(caseId, 'night');
  const nm = names(files);
  return (
    <>
      <div className="row small" style={{ gap: 8, marginTop: 8 }}>
        <label>{t('nt.from')} <input className="input" type="number" min={0} max={23} defaultValue={ns} onBlur={(e) => s.set('night_start', e.target.value)} style={{ width: 70 }} /></label>
        <label>{t('nt.to')} <input className="input" type="number" min={0} max={23} defaultValue={ne} onBlur={(e) => s.set('night_end', e.target.value)} style={{ width: 70 }} /></label>
      </div>
      <Result q={q} empty="an.empty.night">{(d) => {
        const max = Math.max(1, ...d.by_hour.map((h) => h.events));
        const night = (h: number) => (+ns > +ne ? h >= +ns || h < +ne : h >= +ns && h < +ne);
        return (
          <>
            <div role="img" aria-label={t('nt.chart')} style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 120, marginTop: 8 }}>
              {d.by_hour.map((h) => <div key={h.hour} title={`${String(h.hour).padStart(2, '0')}:00 · ${h.events}`} style={{ flex: 1, height: `${(100 * h.events) / max}%`, background: night(h.hour) ? 'var(--accent)' : 'var(--border-strong)' }} />)}
            </div>
            <p className="small muted">{t('nt.axis')}</p>
            <div className="tablewrap"><table><thead><tr><th>{t('nt.subject')}</th><th>{t('ct.number')}</th><th className="num">{t('ct.events')}</th><th>{t('an.source')}</th></tr></thead>
              <tbody>{d.pairs.map((p, i) => <tr key={i}><td className="mono">{p.subject}</td><td className="mono">{p.number}</td><td className="num">{p.events}</td><td><CiteLink c={p.cite} names={nm} caseId={caseId} /></td></tr>)}</tbody></table></div>
          </>
        );
      }}</Result>
    </>
  );
}

type Session = { subscriber: string; imei: string; private_ip: string; private_port: number; public_port: number; start: string; end: string; dest_ip: string; dest_port: number; cite: Cite; port_unknown: boolean };
function Ipdr({ caseId, files }: { caseId: string; files: V5File[] }) {
  useLang();
  const [form, setForm] = useState({ ip: '', port: '', at: '', tol: '60' });
  const [ask, setAsk] = useState<Record<string, unknown> | null>(null);
  const lk = useRun<AnalysisResult & { sessions: Session[]; subscribers: string[]; possible: string[] }>(caseId, 'ipdr_lookup', ask || {}, !!ask);
  const cg = useRun<AnalysisResult & { shared: { ip: string; subscribers: number; who: string[]; sessions: number; first: string; last: string; cite: Cite }[] }>(caseId, 'cgnat');
  const sv = useRun<AnalysisResult & { ports: { port: number; indicator: string; sessions: number; subscribers: number }[]; apns: { apn: string; sessions: number }[] }>(caseId, 'services');
  const nm = names(files);
  const hasIpdr = files.some((f) => f.family === 'ipdr' && f.status === 'imported');
  if (!hasIpdr) return <Empty text={t('ip.none')} />;
  return (
    <>
      <form className="row" style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); setAsk({ ip: form.ip.trim(), port: form.port.trim(), at: form.at.trim(), tolerance_s: +form.tol || 60 }); }}>
        <label className="small">{t('ip.ip')}<input className="input" required value={form.ip} onChange={(e) => setForm({ ...form, ip: e.target.value })} /></label>
        <label className="small">{t('ip.port')}<input className="input" value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })} style={{ width: 90 }} /></label>
        <label className="small">{t('ip.at')}<input className="input" required placeholder="DD-MM-YYYY HH:MM:SS" value={form.at} onChange={(e) => setForm({ ...form, at: e.target.value })} /></label>
        <label className="small">{t('ip.tol')}<input className="input" type="number" value={form.tol} onChange={(e) => setForm({ ...form, tol: e.target.value })} style={{ width: 80 }} /></label>
        <Button kind="primary" type="submit">{t('ip.find')}</Button>
      </form>
      {ask && <Result q={lk} empty="ip.noSession">{(d) => (
        <>
          {d.possible?.length > 0 && <p className="small">{t('ip.possible', { n: d.possible.length })}: <span className="mono">{d.possible.join(', ')}</span></p>}
          <div className="tablewrap"><table><thead><tr><th>{t('ip.subscriber')}</th><th>{t('col.imei')}</th><th>{t('col.private_ip')}</th><th className="num">{t('col.public_port')}</th><th>{t('ip.window')}</th><th>{t('an.source')}</th></tr></thead>
            <tbody>{d.sessions.map((x, i) => <tr key={i}><td className="mono">{x.subscriber}</td><td className="mono">{x.imei}</td><td className="mono">{x.private_ip}{x.private_port ? `:${x.private_port}` : ''}</td><td className="num">{x.port_unknown ? t('ip.noPort') : x.public_port}</td><td className="small">{t('range', { a: fmtTs(x.start), b: fmtTs(x.end) })}</td><td><CiteLink c={x.cite} names={nm} caseId={caseId} /></td></tr>)}</tbody></table></div>
        </>
      )}</Result>}
      <h3 style={{ marginTop: 20 }}>{t('ip.shared')}</h3>
      <Result q={cg} empty="an.empty.cgnat">{(d) => (
        <div className="tablewrap"><table><thead><tr><th>{t('col.public_ip')}</th><th className="num">{t('ip.subscribers')}</th><th className="num">{t('ip.sessions')}</th><th>{t('ip.who')}</th><th>{t('an.source')}</th></tr></thead>
          <tbody>{d.shared.map((x) => <tr key={x.ip}><td className="mono">{x.ip}</td><td className="num">{x.subscribers}</td><td className="num">{x.sessions}</td><td className="mono small">{x.who.slice(0, 8).join(', ')}</td><td><CiteLink c={x.cite} names={nm} caseId={caseId} /></td></tr>)}</tbody></table></div>
      )}</Result>
      <h3 style={{ marginTop: 20 }}>{t('ip.indicators')}</h3>
      <p className="small muted">{t('ip.indicatorNote')}</p>
      <Result q={sv} empty="ip.noIndicators">{(d) => (
        <div className="tablewrap"><table><thead><tr><th>{t('col.dest_port')}</th><th>{t('ip.indicator')}</th><th className="num">{t('ip.sessions')}</th><th className="num">{t('ip.subscribers')}</th></tr></thead>
          <tbody>{d.ports.map((x) => <tr key={x.port}><td className="mono">{x.port}</td><td>{x.indicator}</td><td className="num">{x.sessions}</td><td className="num">{x.subscribers}</td></tr>)}</tbody></table></div>
      )}</Result>
    </>
  );
}
