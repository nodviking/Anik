// F12 CGNAT resolver: paste a line from a bank or platform reply; get the subscriber, the tower area at that second, and calls around it.
import { lazy, Suspense, useMemo, useState } from 'react';
import { NeedsIpdr } from '../components/NeedsIpdr';
import { ps03 } from '../lib/api';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { analyse, towerArea } from '../lib/api';
import { Button, Empty, Field, KV, Load, PageHead, Skeleton, useApi } from '../components/ui';
import { Cites, Num, Subj, TowerLink, Imei } from '../components/evidence';
import { ResultActions } from '../components/AnalyseFrame';
import { fmtDateTime, fmtDuration, fmtTime } from '../lib/format';
import { cite, type ParsedLine } from '../server/analytics2';

const MapView = lazy(() => import('../components/MapView'));
const ZONES = ['UTC', 'IST', '+05:30', '+00:00', '+01:00', '+04:00', '+05:00', '+08:00', '-04:00', '-05:00', '-07:00'];

function Highlight({ p }: { p: ParsedLine }) {
  const parts: React.ReactNode[] = [];
  let i = 0;
  p.spans.forEach((s, k) => { if (s.start > i) parts.push(p.raw.slice(i, s.start)); parts.push(<mark key={k} className="hl-ip" title={s.kind}>{p.raw.slice(s.start, s.end)}</mark>); i = s.end; });
  parts.push(p.raw.slice(i));
  return <div className="mono" style={{ fontSize: 14, lineHeight: 1.8, wordBreak: 'break-all' }}>{parts}</div>;
}

export default function CgnatResolver() {
  const { caseId = '' } = useParams();
  return ps03.hasIpdr(caseId) ? <CgnatResolverInner /> : <NeedsIpdr caseId={caseId} title="CGNAT resolver" />;
}
function CgnatResolverInner() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const line = sp.get('line') || '';
  const [text, setText] = useState(line);
  const zone = sp.get('zone') || undefined;
  const tol = +(sp.get('tol') || 60);
  const win = +(sp.get('win') || 15);
  const pick = sp.get('pick') || undefined;
  const set = (p: Record<string, string | null>) => { const n = new URLSearchParams(sp); for (const [k, v] of Object.entries(p)) { if (v) n.set(k, v); else n.delete(k); } setSp(n); };
  const preview = useMemo(() => analyse.parse(text), [text]);
  const q = useApi([caseId, 'cgnat', line, zone, tol, win, pick], () => analyse.cgnat(caseId, line, { zone, tolerance: tol, windowMin: win, pick }), { enabled: true });
  return (
    <>
      <PageHead title="CGNAT resolver" sub="Paste a login line from a reply. Times convert to IST; the zone is never guessed." />
      <section className="panel" style={{ marginBottom: 16 }}>
        <Field label="Paste a line from the reply" id="cg-line" help="IP and port, date, time and zone. IPv6 in brackets with a port also works.">
          <textarea id="cg-line" className="input" style={{ minHeight: 72, fontFamily: 'var(--mono)', fontSize: 14 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="Login from 49.36.112.12:40112 on 12-Oct-2026 at 02:45:09 UTC" />
        </Field>
        {text.trim() && <div style={{ marginBottom: 12 }}><div className="label" style={{ marginBottom: 6 }}>What the system read</div><Highlight p={preview} /></div>}
        {text.trim() && (
          <div className="chips" aria-label="Detected fields">
            <span className="chip plain">IP <span className="mono">{preview.ip || 'missing'}</span></span>
            <span className="chip plain">Port <span className="mono">{preview.port ?? 'missing'}</span></span>
            <span className="chip plain">Date <span className="mono">{preview.y ? `${String(preview.d).padStart(2, '0')}-${String(preview.mo).padStart(2, '0')}-${preview.y}` : 'missing'}</span></span>
            <span className="chip plain">Time <span className="mono">{preview.h != null ? `${String(preview.h).padStart(2, '0')}:${String(preview.mi).padStart(2, '0')}:${String(preview.s ?? 0).padStart(2, '0')}` : 'missing'}</span>{preview.secondsMissing && <span className="muted">no seconds</span>}</span>
            <label className="chip plain">Zone <select aria-label="Time zone" value={zone || preview.zone || ''} onChange={(e) => set({ zone: e.target.value || null })} style={{ border: 0, background: 'none', font: 'inherit' }}><option value="">{preview.zone ? `${preview.zone} (read)` : 'Choose'}</option>{ZONES.map((z) => <option key={z}>{z}</option>)}</select></label>
          </div>
        )}
        {preview.dateOrderNote && <p className="small" style={{ color: 'var(--warn)' }}>{preview.dateOrderNote}</p>}
        {text.trim() && preview.problems.filter((x) => !(zone && /zone/i.test(x))).map((x) => <p key={x} className="small" style={{ color: 'var(--danger)', margin: '2px 0' }}>{x}</p>)}
        <div className="row" style={{ marginTop: 8 }}>
          <Field label="Clock tolerance, seconds" id="cg-tol"><input id="cg-tol" className="input" style={{ width: 120 }} inputMode="numeric" value={tol} onChange={(e) => set({ tol: e.target.value.replace(/\D/g, '') || '0' })} /></Field>
          <Field label="Calls window, minutes" id="cg-win"><input id="cg-win" className="input" style={{ width: 120 }} inputMode="numeric" value={win} onChange={(e) => set({ win: e.target.value.replace(/\D/g, '') || '15' })} /></Field>
          <div style={{ flex: 1 }} />
          <Button kind="primary" className="main" disabled={!text.trim()} onClick={() => set({ line: text.trim(), pick: null })}>Resolve</Button>
        </div>
        <Load q={q}>{(d) => d.samples.length > 0 && !line ? <div className="chips" style={{ marginTop: 8 }}><span className="small muted" style={{ width: '100%' }}>Lines from case documents</span>{d.samples.map((x) => <button key={x.line} className="chip" title={x.source} onClick={() => { setText(x.line); set({ line: x.line, pick: null, zone: null }); }}>{x.source}</button>)}</div> : null}</Load>
      </section>
      {line && <Load q={q}>{(d) => <Result caseId={caseId} d={d} onPick={(id) => set({ pick: id })} onWiden={() => set({ tol: String(Math.max(300, tol * 5)) })} />}</Load>}
    </>
  );
}

type Data = Awaited<ReturnType<typeof analyse.cgnat>>;
function Result({ caseId, d, onPick, onWiden }: { caseId: string; d: Data; onPick: (id: string) => void; onWiden: () => void }) {
  const r = d.r;
  if (r.status === 'needs-input') return <Empty text={r.parsed.problems.join(' ') || 'Complete the fields above.'} />;
  const conv = <p className="answerline mono" style={{ fontSize: 15 }}>{r.utcText} UTC = {r.istText} IST</p>;
  if (r.status === 'none') return (
    <section className="panel">
      {conv}
      <p className="answerline">No session of {r.parsed.ip} with port {r.parsed.port} covers this time within {r.tolerance} s.</p>
      {r.nearest.length > 0 && <><div className="label" style={{ margin: '8px 0' }}>Nearest sessions for the same address</div><ul className="list-ruled">{r.nearest.map(({ s, minutes }) => <li key={s.session_id} className="item"><span className="grow"><Num caseId={caseId} n={s.msisdn} /> · ports {s.port_start ?? s.public_port}{s.port_end ? ` to ${s.port_end}` : ''} · {fmtDateTime(s.start_ts, true)} to {fmtTime(s.end_ts)}</span><span className="small muted">{minutes} min away</span><Cites cites={[cite(s)]} max={1} /></li>)}</ul></>}
      <Button style={{ marginTop: 12 }} onClick={onWiden}>Widen the tolerance</Button>
    </section>
  );
  if (r.status === 'several') return (
    <section className="panel">
      {conv}
      <p className="answerline">{r.matches.length} sessions fit. Choose one; the system does not pick for you.</p>
      <ul className="list-ruled">{r.matches.map((m) => <li key={m.s.session_id} className="item"><span className="grow"><Num caseId={caseId} n={m.s.msisdn} /> · {fmtDateTime(m.s.start_ts, true)} to {fmtTime(m.s.end_ts)}<div className="small muted">{m.reason}</div></span><Cites cites={[cite(m.s)]} max={1} /><Button small onClick={() => onPick(m.s.session_id)}>Use this session</Button></li>)}</ul>
    </section>
  );
  const m = r.matches[0], s = m.s, c = r.cdr!;
  const subj = r.subject;
  const cites = [cite(s), ...(c.before ? [cite(c.before)] : []), ...(c.after ? [cite(c.after)] : [])];
  const towers = d.towers.map((t) => ({ ...t!, radius: t!.radius }));
  const sentence = `The login from ${r.parsed.ip}:${r.parsed.port} at ${r.istText} IST matches one session of ${subj ? `subject ${subj}` : s.msisdn}.`;
  return (
    <div className="grid">
      <section className="panel span-12">
        {conv}
        <p className="answerline">{sentence}</p>
        <KV rows={[
          ['Subscriber', <span className="row"><Num caseId={caseId} n={s.msisdn} />{subj && <Subj caseId={caseId} l={subj} />}<Cites cites={[cite(s)]} max={1} /></span>],
          ['Device', s.imei ? <Imei caseId={caseId} imei={s.imei} /> : <span className="muted">not in the IPDR</span>],
          ['Session', <span className="nowrap">{fmtDateTime(s.start_ts, true)} to {fmtTime(s.end_ts, true)} IST{s.port_start ? `, port block ${s.port_start} to ${s.port_end}` : ''}</span>],
          ['At login', c.towerBefore || c.towerAfter ? <span>{r.istText?.slice(11)} IST, tower area <TowerLink caseId={caseId} cell={c.towerBefore || c.towerAfter!} /> <span className="small muted">(from CDR {c.before ? fmtTime(c.before.start_ts) : ''}{c.before && c.after ? ', ' : ''}{c.after ? fmtTime(c.after.start_ts) : ''})</span></span> : <span className="muted">No CDR event nearby</span>],
          ['Before', c.before ? <span className="row"><span className="nowrap">{fmtTime(c.before.start_ts)}</span>{c.before.call_type}<Num caseId={caseId} n={c.before.b_party} />{fmtDuration(c.before.duration_s)}<Cites cites={[cite(c.before)]} max={1} /></span> : <span className="muted">none in the window</span>],
          ['After', c.after ? <span className="row"><span className="nowrap">{fmtTime(c.after.start_ts)}</span>{c.after.call_type}<Num caseId={caseId} n={c.after.b_party} />{fmtDuration(c.after.duration_s)}<Cites cites={[cite(c.after)]} max={1} /></span> : <span className="muted">none in the window</span>],
        ]} />
        <p className="small muted" style={{ marginTop: 8 }}>{m.reason} Tower area is approximate. The subscriber name is not in the case data.</p>
        <ResultActions caseId={caseId} title={`Login ${r.parsed.ip}:${r.parsed.port}`} lines={[sentence, c.towerBefore ? `Tower area ${towerArea(c.towerBefore)}` : '']} cites={cites} ask={`What did ${subj || s.msisdn} do around ${r.istText}?`} statement={`${sentence} Session ${fmtDateTime(s.start_ts, true)} to ${fmtTime(s.end_ts, true)} IST.`} />
        <div className="row" style={{ marginTop: 8 }}>
          <Link className="btn small plain" to={`/cases/${caseId}/reports`}>Add to report</Link>
          <Link className="btn small plain" to={`/requisitions/new?case=${caseId}&number=${encodeURIComponent(s.msisdn)}&kind=Subscriber details`}>Draft a requisition for subscriber details</Link>
        </div>
      </section>
      <section className="span-12 grid" style={{ gap: 16 }}>
        {towers.length > 0 && <div className="span-6"><Suspense fallback={<Skeleton />}><MapView towers={towers} height={300} highlight={c.towerBefore || c.towerAfter} center={[towers[0].lat, towers[0].lon]} zoom={13} /></Suspense></div>}
        <div className="panel span-6">
          <h2 style={{ marginBottom: 8 }}>Plus and minus {r.windowMin} minutes</h2>
          <MiniTimeline t={r.t!} win={r.windowMin} rows={c.window} />
        </div>
      </section>
    </div>
  );
}

function MiniTimeline({ t, win, rows }: { t: number; win: number; rows: NonNullable<Data['r']['cdr']>['window'] }) {
  const W = 420, from = t - win * 60000, span = win * 120000;
  const x = (v: number) => 16 + ((v - from) / span) * (W - 32);
  return (
    <svg viewBox={`0 0 ${W} 78`} width="100%" role="img" aria-label="Calls around the login">
      <rect x={16} y={32} width={W - 32} height={8} rx={4} fill="var(--surface-2)" />
      <line x1={16} x2={W - 16} y1={36} y2={36} stroke="var(--border-strong)" />
      <line x1={x(t)} x2={x(t)} y1={10} y2={58} stroke="var(--accent)" strokeWidth={2} strokeDasharray="3 3" />
      <rect x={x(t) - 20} y={58} width={40} height={18} rx={9} fill="var(--accent-soft)" />
      <text x={x(t)} y={70} textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--accent-ink)">login</text>
      {rows.map((r, i) => <g key={r.record_id}><circle cx={x(r.start_ts)} cy={36} r={5} fill="var(--ink)" stroke="var(--surface)" strokeWidth={1.5} /><text x={x(r.start_ts)} y={i % 2 ? 52 : 24} textAnchor="middle" fontSize="10" fontFamily="var(--mono)" fill="var(--ink-2)" className="vz-halo">{fmtTime(r.start_ts)}</text></g>)}
      <text x={16} y={71} fontSize="10" fontFamily="var(--mono)" fill="var(--ink-3)">-{win} min</text>
      <text x={W - 16} y={71} fontSize="10" fontFamily="var(--mono)" textAnchor="end" fill="var(--ink-3)">+{win} min</text>
    </svg>
  );
}
