// F14 Silent handover: one number goes quiet at a tower and another becomes active nearby soon after. A handover pattern to check.
import { useParams, useSearchParams } from 'react-router-dom';
import { analyse } from '../lib/api';
import { Empty, Field, Load, PageHead, useApi } from '../components/ui';
import { Cites } from '../components/evidence';
import { ResultActions } from '../components/AnalyseFrame';

export default function SilentHandover() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const gapMin = +(sp.get('gap') || 15), radiusKm = +(sp.get('r') || 2), silenceH = +(sp.get('quiet') || 6);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); n.set(k, v); setSp(n, { replace: true }); };
  const q = useApi([caseId, 'handover', gapMin, radiusKm, silenceH], () => analyse.handover(caseId, { gapMin, radiusKm, silenceH }));
  return (
    <>
      <PageHead eyebrow="Analyse" title="Silent handover" sub="One number goes quiet, another starts nearby with shared contacts. A pattern to check." />
      <div className="parambar">
        <Field label="New number within, minutes" id="ho-g"><input id="ho-g" className="input" style={{ width: 110 }} value={gapMin} onChange={(e) => set('gap', e.target.value.replace(/\D/g, '') || '15')} /></Field>
        <Field label="Distance up to, km" id="ho-r"><input id="ho-r" className="input" style={{ width: 110 }} value={radiusKm} onChange={(e) => set('r', e.target.value.replace(/[^\d.]/g, '') || '2')} /></Field>
        <Field label="Silence of at least, hours" id="ho-s"><input id="ho-s" className="input" style={{ width: 110 }} value={silenceH} onChange={(e) => set('quiet', e.target.value.replace(/\D/g, '') || '6')} /></Field>
      </div>
      <Load q={q}>{(d) => d.rows.length === 0 ? <Empty text="No handover pattern at these settings." /> : (
        <>
          <p className="answerline">{d.rows.length} handover pattern{d.rows.length === 1 ? '' : 's'} to check. Strongest: {d.rows[0].from} to {d.rows[0].to}.</p>
          {d.rows.map((h) => (
            <section key={`${h.from}${h.to}${h.silentAt}`} className="panel" style={{ marginBottom: 12 }}>
              <div className="panel-head"><h2>{h.from} to {h.to}, handover pattern to check</h2><span className="mono small">score {h.score}</span></div>
              <ul style={{ margin: 0, paddingLeft: 18 }}>{h.reasons.map((x) => <li key={x}>{x}</li>)}</ul>
              <div style={{ marginTop: 10 }}><Cites cites={h.cites} title={`Handover ${h.from} to ${h.to}`} /></div>
              <ResultActions caseId={caseId} title={`Handover pattern ${h.from} to ${h.to}`} lines={h.reasons.slice(0, 2)} cites={h.cites} ask={`What did ${h.to} do after ${h.from} went silent?`} statement={h.reasons.slice(0, 3).join(' ')} />
            </section>
          ))}
          <details className="method"><summary>Method</summary><p className="small body2">For each subject, silences of at least {silenceH} hours that start at a known tower. Any other number in the case whose first record falls within {gapMin} minutes after the silence starts, at a tower within {radiusKm} km, and that shares a top 5 contact within 24 hours or a similar time of day profile. Score: 40 per shared contact, 30 times profile similarity, 20 for closeness, 10 for speed. Tower areas are approximate.</p></details>
        </>
      )}</Load>
    </>
  );
}
