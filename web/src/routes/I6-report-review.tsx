// I6 Report review: read with evidence, comment on passages, request changes or approve.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { reports, officerName } from '../lib/api';
import { Banner, Button, Confirm, Dialog, Field, Load, PageHead, Status, useApi } from '../components/ui';
import { ReportDoc } from '../components/ReportDoc';
import { fmtDateTime } from '../lib/format';
import { useSession } from '../shells/session';

export default function ReportReview() {
  const { caseId = '', reportId = '' } = useParams();
  const q = useApi([caseId, 'report', reportId], () => reports.get(caseId, reportId));
  const qc = useQueryClient();
  const s = useSession();
  const [quote, setQuote] = useState<string | null>(null);
  const [decide, setDecide] = useState<'Approved' | 'Changes requested' | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: [caseId] });
  return (
    <Load q={q}>{(d) => {
      const canDecide = d.r.status === 'In review' && s?.roles.some((r) => r === 'SV' || r === 'RV');
      return (
        <>
          <PageHead title={`Review: ${d.r.title}`} sub={<><Status s={d.r.status} quiet={d.r.status !== 'Approved'} /> · submitted version {d.r.submittedVersion} by {officerName(d.r.author)} · reviewer {officerName(d.r.reviewer)}</>} actions={canDecide && <>
            <Button onClick={() => setDecide('Changes requested')}>Request changes</Button>
            {s?.roles.includes('SV') && <Button kind="primary" onClick={() => setDecide('Approved')}>Approve report</Button>}
          </>} />
          {d.r.status !== 'In review' && <Banner>This report is {d.r.status.toLowerCase()}. Comments stay visible.</Banner>}
          <p className="small muted">Select text in the report to comment on that passage. Citation chips open the evidence beside the text.</p>
          <div className="grid">
            <div className="span-8" onMouseUp={() => { const t = window.getSelection()?.toString().trim(); if (t && t.length > 4 && (d.canComment || canDecide)) setQuote(t); }}>
              <ReportDoc r={d.r} findings={d.findings} boards={d.boards} files={d.files} live={false} quoteHl={d.r.comments.map((c) => c.quote)} />
            </div>
            <aside className="span-4 stack">
              <section className="panel"><h2 style={{ fontSize: 18, marginBottom: 6 }}>Comments ({d.r.comments.length})</h2>
                {d.r.comments.map((c) => <div key={c.id} style={{ borderTop: '1px solid var(--ink-15)', padding: '8px 0' }}><div className="small muted">"{c.quote}"</div><p className="small" style={{ margin: '4px 0' }}><strong>{officerName(c.by)}</strong>, {fmtDateTime(c.at)}: {c.text}</p>{c.replies.map((r, i) => <p key={i} className="small" style={{ marginLeft: 12 }}>{officerName(r.by)}: {r.text}</p>)}</div>)}
              </section>
              {d.checks.length > 0 && <section className="panel"><h2 style={{ fontSize: 18, marginBottom: 6 }}>Automatic checks</h2><ul className="small" style={{ paddingLeft: 18 }}>{d.checks.map((c) => <li key={c}>{c}</li>)}</ul></section>}
            </aside>
          </div>
          {quote && <CommentDialog quote={quote} onClose={() => setQuote(null)} onSend={async (t) => { await reports.comment(caseId, reportId, quote, t); refresh(); }} />}
          {decide && <Confirm title={decide === 'Approved' ? `Approve report ${reportId}?` : `Request changes to report ${reportId}?`} body={<p>{decide === 'Approved' ? 'Approval is recorded with your name and time. The IO can then issue the report, which locks and hashes it.' : 'The author is notified and can edit again.'}</p>} action={decide === 'Approved' ? 'Approve report' : 'Request changes'} reason reasonLabel="Note to the author" onClose={() => setDecide(null)} onConfirm={async (r) => { await reports.decide(caseId, reportId, decide, r); refresh(); }} />}
        </>
      );
    }}</Load>
  );
}
function CommentDialog({ quote, onClose, onSend }: { quote: string; onClose: () => void; onSend: (t: string) => Promise<void> }) {
  const [t, setT] = useState('');
  return <Dialog title="Comment on this passage?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!t.trim()} onClick={async () => { await onSend(t); onClose(); }}>Add comment</Button></>}><blockquote className="small muted" style={{ borderLeft: '3px solid var(--accent)', margin: '0 0 12px', paddingLeft: 10 }}>{quote}</blockquote><Field label="Comment" id="cm"><textarea id="cm" className="input" value={t} onChange={(e) => setT(e.target.value)} /></Field></Dialog>;
}
