// F15 Dark calls: UDP bursts to a VoIP port inside gaps of the voice CDR, cross matched between subjects.
import { NeedsIpdr } from '../components/NeedsIpdr';
import { ps03 } from '../lib/api';
import { useParams, useSearchParams } from 'react-router-dom';
import { analyse } from '../lib/api';
import { Empty, Field, Load, PageHead, Table, useApi } from '../components/ui';
import { Cites } from '../components/evidence';
import { ResultActions } from '../components/AnalyseFrame';
import { fmtBytes, fmtDateTime, fmtTime } from '../lib/format';

export default function DarkCalls() {
  const { caseId = '' } = useParams();
  return ps03.hasIpdr(caseId) ? <DarkCallsInner /> : <NeedsIpdr caseId={caseId} title="Dark calls" />;
}
function DarkCallsInner() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const port = +(sp.get('port') || 3478), minBytes = +(sp.get('min') || 20000);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); n.set(k, v); setSp(n, { replace: true }); };
  const q = useApi([caseId, 'dark', port, minBytes], () => analyse.darkCalls(caseId, { port, minBytes }));
  return (
    <>
      <PageHead title="Dark calls" sub="Possible internet calls: content and app unknown." />
      <div className="parambar">
        <Field label="UDP port" id="dc-p" help="3478 is used by STUN and TURN"><input id="dc-p" className="input" style={{ width: 110 }} value={port} onChange={(e) => set('port', e.target.value.replace(/\D/g, '') || '3478')} /></Field>
        <Field label="Minimum bytes" id="dc-b"><input id="dc-b" className="input" style={{ width: 130 }} value={minBytes} onChange={(e) => set('min', e.target.value.replace(/\D/g, '') || '20000')} /></Field>
      </div>
      <Load q={q}>{(d) => d.rows.length === 0 ? <Empty text="No bursts to this port inside voice gaps." /> : (
        <>
          <p className="answerline">{d.rows.length} possible internet call{d.rows.length === 1 ? '' : 's'}; {d.rows.filter((x) => x.partner).length} matched in another subject within 5 seconds.</p>
          <Lanes rows={d.rows} voice={d.voice} />
          <Table rows={d.rows} rowKey={(r) => `${r.subject}${r.start}`} defaultSort={{ key: 'start', dir: 'asc' }} pageSize={15} cols={[
            { key: 'start', label: 'Start (IST)', get: (r) => r.start, render: (r) => <span className="nowrap">{fmtDateTime(r.start, true)}</span> },
            { key: 'len', label: 'Length', num: true, get: (r) => r.end - r.start, render: (r) => `${Math.round((r.end - r.start) / 60000)} min` },
            { key: 'subject', label: 'Subject', get: (r) => r.subject },
            { key: 'partner', label: 'Matched in', get: (r) => r.partner?.subject || '', render: (r) => r.partner ? `${r.partner.subject}, ${Math.abs(Math.round((r.partner.start - r.start) / 1000))} s apart` : <span className="muted">none</span> },
            { key: 'gap', label: 'Voice gap', get: (r) => (r.gapTo || 0) - (r.gapFrom || 0), render: (r) => <span className="small">{r.gapFrom ? fmtTime(r.gapFrom) : 'start'} to {r.gapTo ? fmtTime(r.gapTo) : 'end'}</span> },
            { key: 'bytes', label: 'Bytes', num: true, get: (r) => r.bytes, render: (r) => fmtBytes(r.bytes) },
            { key: 'src', label: 'Sources', get: () => 0, render: (r) => <Cites cites={r.cites} max={2} /> },
          ]} />
          <ResultActions caseId={caseId} title="Possible internet calls" lines={d.rows.slice(0, 3).map((r) => `${r.subject}${r.partner ? ` and ${r.partner.subject}` : ''}, ${fmtDateTime(r.start)}`)} cites={d.rows.flatMap((r) => r.cites)} ask="Were there internet calls between the subjects?" statement={`${d.rows.length} UDP bursts to port ${port} fall inside gaps in the voice records; ${d.rows.filter((x) => x.partner).length} start and end within 5 seconds of a burst of another subject. Possible internet calls, content and app unknown.`} />
          <details className="method"><summary>Method</summary><p className="small body2">IPDR sessions to UDP port {port} with at least {minBytes} bytes, kept when no voice call of the same subject overlaps them. A partner is a burst of another subject that starts and ends within 5 seconds. Every candidate is labelled a possible internet call; content and app are unknown.</p></details>
        </>
      )}</Load>
    </>
  );
}

function Lanes({ rows, voice }: { rows: Awaited<ReturnType<typeof analyse.darkCalls>>['rows']; voice: Awaited<ReturnType<typeof analyse.darkCalls>>['voice'] }) {
  const r = rows[0];
  const from = r.start - 3 * 3600000, to = r.end + 3 * 3600000, W = 900, L = 96;
  const x = (t: number) => L + ((t - from) / (to - from)) * (W - L - 16);
  const v = voice.filter((c) => c.subject === r.subject && c.start_ts > from && c.start_ts < to);
  return (
    <div className="panel" style={{ marginBottom: 16 }}>
      <h2 style={{ marginBottom: 10 }}>{r.subject}, {fmtDateTime(r.start).slice(0, 10)}: voice calls, silence and internet burst</h2>
      <svg viewBox={`0 0 ${W} 128`} width="100%" className="lanes3" role="img" aria-label="Three lanes">
        {[14, 50, 86].map((y) => <rect key={y} x={L} y={y} width={W - L - 16} height={16} rx={8} fill="var(--surface-2)" />)}
        <text x={0} y={26} fill="var(--ink)" fontWeight="600" fontSize="12">Voice calls</text>
        <text x={0} y={62} fill="var(--ink-2)" fontWeight="500" fontSize="12">Voice gap</text>
        <text x={0} y={98} fill="var(--accent-ink)" fontWeight="600" fontSize="12">UDP {r.port}</text>
        {v.map((c) => <rect key={c.record_id} x={x(c.start_ts)} y={15} width={Math.max(4, x(c.start_ts + c.duration_s * 1000) - x(c.start_ts))} height={14} rx={4} fill="var(--ink)" />)}
        <rect x={x(r.gapFrom || from)} y={51} width={Math.max(6, x(r.gapTo || to) - x(r.gapFrom || from))} height={14} rx={4} fill="var(--border-strong)" />
        <rect x={x(r.start)} y={87} width={Math.max(6, x(r.end) - x(r.start))} height={14} rx={4} fill="var(--accent)" />
        {r.partner && <text x={Math.min(W - 140, x(r.end) + 8)} y={98} fontSize="11" fontWeight="600" fill="var(--accent-ink)" className="vz-halo">matched in {r.partner.subject}</text>}
        <text x={L} y={120} fontSize="10" fontFamily="var(--mono)" fill="var(--ink-3)">{fmtTime(from)}</text>
        <text x={W - 16} y={120} textAnchor="end" fontSize="10" fontFamily="var(--mono)" fill="var(--ink-3)">{fmtTime(to)}</text>
      </svg>
    </div>
  );
}
