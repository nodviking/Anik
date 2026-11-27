// G1 Assistant: new conversation. Suggested questions use real values from the data.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowUp } from 'lucide-react';
import { assistant } from '../lib/api';
import { Button, Load, PageHead, useApi, Empty, LinkButton } from '../components/ui';
import { fmtDateTime } from '../lib/format';

export const STATEMENT = 'The assistant answers from case records only, through read-only analysis tools. Every figure has citations and is Unverified until an officer verifies it. It does not decide guilt and does not use the internet.';
export function AskBox({ onAsk, busy, initial = '' }: { onAsk: (q: string) => void; busy: boolean; initial?: string }) {
  const [q, setQ] = useState(initial);
  useEffect(() => setQ(initial), [initial]);
  return (
    <form className="askbox" onSubmit={(e) => { e.preventDefault(); if (q.trim()) { onAsk(q.trim()); setQ(''); } }}>
      <label htmlFor="askq" className="sr-only">Question</label>
      <textarea id="askq" value={q} onChange={(e) => setQ(e.target.value)} placeholder='For example: "Which numbers did A and B both contact after 10 pm?" or "A ne sabse zyada kisko call kiya?"' onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (q.trim()) { onAsk(q.trim()); setQ(''); } } if (e.key === 'Escape') setQ(''); }} autoFocus />
      <div className="row-between"><span className="mono small muted">esc clear · enter ask · shift+enter new line · English, हिन्दी, Hinglish</span><Button kind="primary" type="submit" disabled={busy || !q.trim()} icon={<ArrowUp size={16} />} onClick={() => { if (q.trim()) { onAsk(q.trim()); setQ(''); } }}>{busy ? 'Running the analysis tool' : 'Ask'}</Button></div>
    </form>
  );
}
export default function AssistantNew() {
  const { caseId = '' } = useParams();
  const [sp] = useSearchParams();
  const q = useApi([caseId, 'assistant-home'], () => assistant.home(caseId));
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const ask = async (text: string) => { setBusy(true); try { const r = await assistant.ask(caseId, null, text); nav(`/cases/${caseId}/assistant/${r.thread.id}`); } finally { setBusy(false); } };
  return (
    <Load q={q}>{(d) => {
      const groups = [...new Set(d.suggestions.map((s) => s.group))];
      return (
        <div className="gridpaper" style={{ margin: '-24px -32px', padding: '24px 32px', minHeight: 'calc(100vh - 140px)' }}>
          <PageHead eyebrow="Assistant" title="Ask the case" sub={STATEMENT} />
          {!d.hasData ? <Empty text="Add evidence files first. The assistant only answers from case records." action={<LinkButton kind="primary" to={`/cases/${caseId}/evidence/upload`}>Add evidence files</LinkButton>} /> : <>
            <div style={{ maxWidth: 860 }}><AskBox onAsk={ask} busy={busy} initial={sp.get('q') || ''} /></div>
            <div className="grid" style={{ marginTop: 24 }}>
              <section className="span-8"><h2 style={{ fontSize: 20, marginBottom: 12 }}>Suggested questions</h2>
                <div className="grid stagger">{groups.map((g) => <div key={g} className="span-6 panel"><div className="label" style={{ marginBottom: 8 }}>{g}</div>{d.suggestions.filter((s) => s.group === g).map((s) => <button key={s.text} className="btn text" style={{ display: 'block', textAlign: 'left', whiteSpace: 'normal', height: 'auto', padding: '6px 0', color: 'var(--ink)' }} disabled={busy} onClick={() => ask(s.text)}>{s.text}{s.playbook && <span className="tag" style={{ marginLeft: 6 }}>playbook</span>}</button>)}</div>)}</div>
              </section>
              <aside className="span-4 panel"><h2 style={{ fontSize: 20, marginBottom: 8 }}>Earlier conversations</h2>
                <ul className="list-ruled">{d.threads.map((t) => <li key={t.id} style={{ padding: '8px 0' }}><Link to={`/cases/${caseId}/assistant/${t.id}`}>{t.title}</Link><div className="small muted"><span className="mono">{t.id}</span> · {fmtDateTime(t.createdAt)} · {t.answers.length} answers</div></li>)}{d.threads.length === 0 && <li className="muted">None yet.</li>}</ul>
              </aside>
            </div>
          </>}
        </div>
      );
    }}</Load>
  );
}
