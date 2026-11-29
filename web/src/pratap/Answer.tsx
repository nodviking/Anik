// One answer from Pratap. The layout follows the question: a number, yes or no, a ranked table, hours or days, towers,
// links, side by side, a timeline, an explanation, nothing found, a short question back, or "who stands out". Every
// data answer has the proof (file, line, dataset version), what the records cannot show, how it was found, and next
// questions. Record values are shown as text (data-data), never as HTML.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { t, useLang } from '../i18n';
import type { Cell, PAnswer, ProofRow, PTable } from './api';

const recordsLink = (caseId: string, p: ProofRow) => `/cases/${caseId}/records?files=${encodeURIComponent(p.file_id)}${p.line ? `&line=${p.line}` : ''}`;

function Cite({ caseId, p }: { caseId: string; p: ProofRow }) {
  if (!caseId || !p.file_id) return null;
  return (
    <Link className="cite pr-cite" to={recordsLink(caseId, p)} title={t('pr.openRow')}>
      <span data-data>{p.file || p.file_id}</span>{p.line ? `, ${t('rec.line')} ${p.line}` : ''}{p.version ? `, v${p.version}` : ''}
    </Link>
  );
}

function Bars({ points, kind }: { points: { label: string; value: number }[]; kind: string }) {
  const max = Math.max(...points.map((x) => x.value), 1);
  const unit = kind === 'hour' ? t('pr.axisHour') : kind === 'day' ? t('pr.axisDay') : '';
  return (
    <figure className="bars pr-bars" aria-label={t('ask.chart')}>
      {unit && <figcaption className="small muted">{unit} · {t('pr.axisRecords')}</figcaption>}
      {points.slice(0, 31).map((x) => (
        <div key={x.label} className="bar-row" data-anik-ref={kind === 'hour' ? `hour:${parseInt(x.label, 10)}` : kind === 'day' ? `day:${x.label}` : undefined}
             data-anik-label={x.label}>
          <span className="bar-label mono small" data-data>{x.label}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${Math.max(2, (100 * x.value) / max)}%` }} /></span>
          <span className="num small">{x.value}</span>
        </div>
      ))}
    </figure>
  );
}

function Table({ table, caseId, max = 10 }: { table: PTable; caseId: string; max?: number }) {
  const [all, setAll] = useState(false);
  const rows = all ? table.rows : table.rows.slice(0, max);
  const barCol = table.bar;
  const top = barCol != null ? Math.max(...table.rows.map((r) => Number(r[barCol]) || 0), 1) : 1;
  return (
    <div className="pr-table">
      <div className="tablewrap"><table>
        <thead><tr>{table.cols.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={i}>{r.map((v, j) => {
            if (v && typeof v === 'object') {
              const cell = v as Cell;
              return <td key={j} className="num">{cell.cite && caseId ? <Link className="plain" to={recordsLink(caseId, cell.cite)} title={t('pr.openRow')}>{cell.value}</Link> : cell.value}</td>;
            }
            if (j === barCol) return <td key={j} className="num bar-cell"><span className="cell-bar" style={{ width: `${Math.round((Number(v) / top) * 100)}%` }} aria-hidden="true" /><span className="cell-v">{v}</span></td>;
            return <td key={j} className={typeof v === 'number' ? 'num' : 'small'} data-data>{v ?? ''}</td>;
          })}</tr>
        ))}</tbody>
      </table></div>
      {table.rows.length > max && <button type="button" className="linkbtn small" onClick={() => setAll(!all)}>{all ? t('pr.showFewer') : t('pr.showAll', { n: table.rows.length })}</button>}
    </div>
  );
}

function Places({ a }: { a: PAnswer }) {
  const pts = (a.map?.points || []).filter((p) => p.lat != null && p.lon != null);
  if (pts.length < 1) return null;
  const lats = pts.map((p) => p.lat!), lons = pts.map((p) => p.lon!);
  const [x0, x1, y0, y1] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const W = 320, H = 180, pad = 18;
  const sx = (v: number) => pad + ((v - x0) / Math.max(1e-6, x1 - x0)) * (W - 2 * pad);
  const sy = (v: number) => H - pad - ((v - y0) / Math.max(1e-6, y1 - y0)) * (H - 2 * pad);
  const max = Math.max(...pts.map((p) => p.count), 1);
  return (
    <figure className="pr-map" aria-label={t('pr.mapLabel')}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('pr.mapLabel')}>
        <rect x="0" y="0" width={W} height={H} rx="10" className="pr-map-bg" />
        {pts.map((p) => (
          <g key={p.cell} data-anik-ref={`tower:${p.cell}`} data-anik-label={p.label}>
            <circle cx={sx(p.lon!)} cy={sy(p.lat!)} r={4 + 10 * (p.count / max)} className="pr-map-dot"><title>{`${p.label}: ${p.count}`}</title></circle>
          </g>
        ))}
      </svg>
      <figcaption className="small muted">{t('pr.mapNote')}</figcaption>
    </figure>
  );
}

function Links({ a }: { a: PAnswer }) {
  const l = a.links;
  if (!l || !l.nodes.length) return null;
  const R = 70, W = 320, H = 180;
  const pos = new Map(l.nodes.map((n, i) => [n.id, { x: W / 2 + R * 1.6 * Math.cos((2 * Math.PI * i) / l.nodes.length), y: H / 2 + R * Math.sin((2 * Math.PI * i) / l.nodes.length) }]));
  return (
    <figure className="pr-links" aria-label={t('pr.linksLabel')}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('pr.linksLabel')}>
        {l.edges.map((e) => { const p = pos.get(e.a)!, q = pos.get(e.b)!; return <g key={e.a + e.b}><line x1={p.x} y1={p.y} x2={q.x} y2={q.y} className="pr-edge" strokeWidth={1 + Math.min(6, e.n / 2)} /><text x={(p.x + q.x) / 2} y={(p.y + q.y) / 2} className="pr-edge-n">{e.n}</text></g>; })}
        {l.nodes.map((n) => { const p = pos.get(n.id)!; return <g key={n.id} data-anik-ref={`num:${n.id.replace(/\D/g, '')}`} data-anik-label={n.id}><circle cx={p.x} cy={p.y} r="7" className="pr-node" /><text x={p.x} y={p.y - 11} className="pr-node-t" textAnchor="middle">{n.id.slice(-4)}</text></g>; })}
      </svg>
    </figure>
  );
}

export function Answer({ a, caseId, onAsk, onKeep, kept }: { a: PAnswer; caseId: string; onAsk: (q: string) => void; onKeep?: () => void; kept?: string }) {
  useLang();
  const data = !['explain', 'nothing', 'clarify', 'refuse'].includes(a.layout);
  const by = a.how?.by === 'model' ? (a.how.provider === 'groq' ? t('pr.byGroq') : t('pr.byLocal')) : a.how?.by === 'glossary' ? t('pr.byGlossary')
    : a.how?.by === 'guard' ? t('ask.byGuard') : a.how?.model_error ? t('ask.byRulesFallback') : t('pr.byRules');
  return (
    <div className={`pr-answer pr-${a.layout}`}>
      {a.layout === 'number' && a.big && <p className="pr-big" data-data>{a.big}</p>}
      {a.layout === 'yesno' && <p className={`pr-yes ${a.yesno ? 'y' : 'n'}`}>{a.yesno ? t('pr.yes') : t('pr.no')}</p>}
      <p className="pr-line" data-data>{a.layout === 'yesno' ? a.answer.replace(/^(Yes|No|हाँ|नहीं)[.।]\s*/, '') : a.answer}</p>
      {(a.sentences || []).slice(1).map((s) => <p key={s} className="pr-line" data-data>{s}</p>)}
      {(a.reading || []).map((r) => <p key={r} className="small pr-reading">{r}</p>)}
      {a.layout === 'clarify' && a.clarify && (
        <div className="row pr-choices" role="group" aria-label={a.clarify.question}>
          {a.clarify.choices.map((c) => <button key={c.label} type="button" className="chip" onClick={() => onAsk(c.question)}>{c.label}</button>)}
        </div>
      )}
      {a.layout === 'explain' && a.explain && (
        <div className="pr-explain">
          {a.explain.full && <p className="small"><strong>{a.explain.title}</strong>: {a.explain.full}</p>}
          {a.explain.example && <p className="small muted">{t('pr.example')} <span data-data>{a.explain.example}</span></p>}
          {a.explain.parts && <ul className="small">{a.explain.parts.map((p) => <li key={p}>{p}</li>)}</ul>}
          {a.explain.next && <p className="small"><strong>{t('pr.usuallyNext')}</strong> {a.explain.next}</p>}
          {a.explain.related && a.explain.related.length > 0 && <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>{a.explain.related.map((r) => <button key={r} type="button" className="chip small" onClick={() => onAsk(`${t('pr.whatIs')} ${r}?`)}>{r}</button>)}</div>}
        </div>
      )}
      {a.source && <p className="small muted">{t('pr.source')} {a.source.label}</p>}
      {a.layout === 'standout' && a.table && <Table table={a.table} caseId={caseId} max={12} />}
      {a.layout === 'standout' && a.closing && <p className="pr-closing">{a.closing}</p>}
      {a.layout === 'compare' && a.compare && (
        <div className="pr-compare">{a.compare.map((c) => (
          <div key={c.title} className="card pr-compare-card"><h4 data-data>{c.title}</h4><dl>{c.rows.map(([k, v]) => <div key={k} className="row-between"><dt className="small muted">{k}</dt><dd className="num" data-data>{v}</dd></div>)}</dl></div>
        ))}</div>
      )}
      {a.chart && a.chart.points.length > 1 && <Bars points={a.chart.points} kind={a.chart.kind} />}
      {a.layout === 'place' && <Places a={a} />}
      {a.layout === 'links' && <Links a={a} />}
      {a.layout !== 'standout' && a.table && a.table.rows.length > 0 && <Table table={a.table} caseId={caseId} />}
      {a.timeline && a.timeline.length > 0 && (
        <ol className="pr-timeline">{a.timeline.slice(0, 20).map((x, i) => (
          <li key={i}><span className="mono small">{x.time}</span> <span data-data>{x.text}</span>{x.cell ? <span className="small muted"> · {x.cell}</span> : null} <Cite caseId={caseId} p={x.cite} /></li>
        ))}</ol>
      )}
      {(a.notes || []).map((n) => <p key={n} className="small pr-note">{n}</p>)}
      {a.try && <p className="small">{a.try}</p>}
      {data && a.proof.rows.length > 0 && (
        <details className="details pr-proof" open={a.layout === 'yesno' || a.layout === 'number'}>
          <summary>{t('pr.howWeKnow')} <span className="small muted">({t('pr.rowsCount', { n: a.proof.count })})</span></summary>
          <ul className="pr-proof-rows">{a.proof.rows.slice(0, 8).map((p, i) => (
            <li key={i}>{p.text ? <span data-data>{p.text} </span> : null}<Cite caseId={caseId} p={p} /></li>
          ))}</ul>
          {a.coverage && <p className="small muted">{a.coverage}</p>}
        </details>
      )}
      {data && a.limits.length > 0 && (
        <details className="details pr-limits"><summary>{t('pr.notShown')}</summary><ul className="small">{a.limits.map((l) => <li key={l}>{l}</li>)}</ul></details>
      )}
      <details className="details pr-how"><summary className="small">{t('pr.howFound')}</summary>
        <p className="small muted">{by}{a.how?.ms != null ? ` · ${t('pr.ms', { ms: a.how.ms })}` : ''}</p>
        {(a.plan_words || []).length > 0 && <p className="small muted">{t('pr.plan')} {a.plan_words!.join('; ')}</p>}
      </details>
      <div className="row pr-actions">
        {data && caseId && a.proof.records && Object.keys(a.proof.records).length > 0 && (
          <Link className="btn small" to={`/cases/${caseId}/records?${new URLSearchParams(a.proof.records)}`}><ArrowUpRight size={14} aria-hidden="true" />{t('ask.openRecords')}</Link>
        )}
        {data && onKeep && (a.facts || []).length > 0 && (kept ? <span className="small">{t('ask.saved', { id: kept })}</span> : <button type="button" className="btn small" onClick={onKeep}>{t('ask.keep')}</button>)}
      </div>
      {a.next.length > 0 && (
        <div className="row pr-next" aria-label={t('ask.followups')}>{a.next.map((n) => <button key={n} type="button" className="chip" onClick={() => onAsk(n)}>{n}</button>)}</div>
      )}
    </div>
  );
}
