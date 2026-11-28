// G1 Assistant: new conversation. Suggested questions use real values from the data.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { fmtWhen } from '../lib/format';
import { ArrowUp } from 'lucide-react';
import { assistant } from '../lib/api';
import { lastHealth } from '../server/unit';
import { BriefingCard } from '../components/BriefingCard';
import { Button, Load, PageHead, useApi, Empty, LinkButton } from '../components/ui';
import { SaathiSays } from '../components/Saathi';
import { V5Ask } from '../components/v5/outcome';
import { hasV5, useV5Files } from '../components/v5/v5ui';
import { Skeleton as V5Skeleton } from '../components/ui';
import { legacyOn } from '../routeAccess';

export const STATEMENT = 'The assistant answers from case records only, through read-only analysis tools. Every figure has citations and is Unverified until an officer verifies it. It does not decide guilt and does not use the internet.';
export function AskBox({ onAsk, busy, initial = '' }: { onAsk: (q: string) => void; busy: boolean; initial?: string }) {
  const [q, setQ] = useState(initial);
  const [focus, setFocus] = useState(false);
  useEffect(() => setQ(initial), [initial]);
  return (
    <form className="askbox" onSubmit={(e) => { e.preventDefault(); if (q.trim()) { onAsk(q.trim()); setQ(''); } }}>
      <label htmlFor="askq" className="sr-only">Question</label>
      <textarea id="askq" onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} value={q} onChange={(e) => setQ(e.target.value)} placeholder='For example: "Which numbers did S1 and S2 both contact after 10 pm?" or "S1 ne sabse zyada kisko call kiya?"' onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (q.trim()) { onAsk(q.trim()); setQ(''); } } if (e.key === 'Escape') setQ(''); }} autoFocus />
      <div className="row-between"><span className="askhint" aria-hidden={!focus}>{focus ? 'Esc clears · Enter asks · Shift Enter adds a line' : ''}</span><Button kind="primary" className="main" type="submit" disabled={busy || !q.trim()} icon={<ArrowUp size={16} />} onClick={() => { if (q.trim()) { onAsk(q.trim()); setQ(''); } }}>{busy ? 'Running the analysis tool' : 'Ask'}</Button></div>
    </form>
  );
}
export const ASK_FOOTER = 'Answers come from case records only, with sources, and stay Unverified until an officer verifies them.';
function LegacyAssistantNew() {
  const { caseId = '' } = useParams();
  const [sp] = useSearchParams();
  const q = useApi([caseId, 'assistant-home'], () => assistant.home(caseId));
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [prefill, setPrefill] = useState('');
  const ask = async (text: string) => { setBusy(true); try { const r = await assistant.ask(caseId, null, text); nav(`/cases/${caseId}/assistant/${r.thread.id}`); } finally { setBusy(false); } };
  return (
    <Load q={q}>{(d) => (
      <div style={{ maxWidth: 860 }}>
        <PageHead eyebrow={d.aiMode === "fallback" ? "AI service in fallback mode" : lastHealth()?.model.provider === "groq" ? "Groq cloud model" : "Local model"} title="Ask" sub="Ask in English, Hindi or Hinglish. Every figure comes from an analysis tool." />
        {!d.hasData ? <Empty text="Add evidence files first. Ask answers from case records only." action={<LinkButton kind="primary" to={`/cases/${caseId}/evidence/upload`}>Add evidence files</LinkButton>} /> : <>
          <AskBox onAsk={ask} busy={busy} initial={prefill || sp.get('q') || ''} />
          <SaathiSays pose={busy ? 'think' : 'point'} size={56} className="ask-guide">{busy ? 'Running the analysis tool. I only choose which analysis to run; every figure comes from your records.' : 'Try one of these, or ask in your own words in English, Hindi or Hinglish.'}</SaathiSays>
          <section className="asksugg" aria-label="Suggested questions">{d.suggestions.slice(0, 6).map((s, i) => <button key={s.text} type="button" className={`chip ${i === 0 ? 'lg' : ''}`} disabled={busy} onClick={() => ask(s.text)}>{s.text}</button>)}</section>
          <p className="small muted" style={{ marginTop: 16 }}>{ASK_FOOTER}</p>
          <BriefingCard caseId={caseId} onAsk={(t) => { setPrefill(t); document.getElementById('askq')?.focus(); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
          {d.threads.length > 0 && <section className="askrecent" aria-labelledby="rq">
            <h2 id="rq" className="l2">Recent questions</h2>
            <ul className="list-ruled">{d.threads.slice(0, 8).map((t) => <li key={t.id} className="item"><Link to={`/cases/${caseId}/assistant/${t.id}`} className="plain grow"><span className="trunc" style={{ display: 'block' }}>{t.title}</span><span className="small muted">{t.answers.length} answer{t.answers.length === 1 ? '' : 's'} · {fmtWhen(t.createdAt)}</span></Link></li>)}</ul>
          </section>}
        </>}
      </div>
    )}</Load>
  );
}

export default function AssistantNew() {
  const { caseId = '' } = useParams();
  const v = useV5Files(caseId);
  if (v.isLoading) return <V5Skeleton />;
  if (hasV5(v.data) || (!legacyOn() && v.data)) return <V5Ask caseId={caseId} files={v.data!.files} subjects={v.data!.subjects} />;
  return <LegacyAssistantNew />;
}
