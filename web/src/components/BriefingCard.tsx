// Ask page: the automatic case briefing as the first item, in the assistant's fixed structure. Each key finding has
// "Ask about this", which puts a question about it in the box. Prepared automatically, for the IO to review.
import { MessageSquare } from 'lucide-react';
import { auto, ms, pageCites } from '../server/automation';
import { AutoTag, AutomationPaused, useAuto } from './automation';
import { Cites } from './evidence';
import { Button } from './ui';
import { fmtDateTime } from '../lib/format';

/** A plain question about one briefing line, for the ask box: the identifiers in the line, never a conclusion. */
export function questionAbout(text: string): string {
  const num = text.match(/\b\d{10}\b/)?.[0];
  if (num) return `Which subjects called or were called by ${num}, how often, first and last?`;
  if (/handset|SIM|IMEI/i.test(text)) return 'Did anyone change handset or SIM?';
  if (/tower dump/i.test(text)) return 'Who appears in the tower dumps at the hand over spot?';
  return text;
}

export function BriefingCard({ caseId, onAsk }: { caseId: string; onAsk: (q: string) => void }) {
  const q = useAuto(['briefing', caseId], () => auto.briefing(caseId), { refetchMs: 30000 });
  if (q.down) return <section className="panel briefing" aria-label="Case briefing"><AutomationPaused compact /></section>;
  const b = q.data;
  if (!b || b.dataset_version == null) return null;
  const h = b.headings!;
  return (
    <section className="panel briefing" aria-labelledby="brief-h">
      <div className="panel-head"><h2 id="brief-h">{h.title}</h2><span className="row" style={{ gap: 8 }}><AutoTag job={b.job_id} /><span className="small muted">Dataset version {b.dataset_version}, {fmtDateTime(ms(b.created_at))}</span></span></div>
      <p className="small muted" style={{ margin: '0 0 10px' }}>{b.mark}</p>
      <h3 className="brief-sub">{h.key}</h3>
      <ul className="list-ruled">{(b.key_findings || []).map((k, i) => (
        <li key={i} className="item" style={{ alignItems: 'flex-start' }}>
          <span className="grow">{k.text}<span className="small muted" style={{ display: 'block' }}>{k.query}</span></span>
          <Cites cites={pageCites(caseId, k.sources)} title={k.text} max={1} />
          <Button small kind="text" icon={<MessageSquare size={15} />} onClick={() => onAsk(questionAbout(k.text))}>Ask about this</Button>
        </li>
      ))}</ul>
      <details className="more"><summary>{h.evidence}</summary><ul className="small">{(b.evidence || []).map((e) => <li key={e.query}>{e.query}: {e.rows} rows</li>)}</ul></details>
      <details className="more"><summary>{h.why}</summary><p className="small">{b.why_this_data}</p></details>
      <details className="more"><summary>{h.method}</summary><p className="small">{b.method}</p></details>
      <details className="more"><summary>{h.limits}</summary><p className="small">{b.limits}</p></details>
    </section>
  );
}
