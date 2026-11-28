// I5 Report editor: the officer's own text; inserted tables and figures stay live until issue.
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUp, ArrowDown, Eye, Send, Wand2, Trash2 } from 'lucide-react';
import { reports, officerName } from '../lib/api';
import { AutoTag } from '../components/automation';
import { markReviewed } from '../server/autoApply';
import { Banner, Button, Dialog, Field, Load, PageHead, Saved, Status, useApi, useSaved } from '../components/ui';
import { BlockView } from '../components/ReportDoc';
import { fmtDateTime } from '../lib/format';
import type { ReportBlock } from '../server/types';

export default function ReportEditor() {
  const { caseId = '', reportId = '' } = useParams();
  const q = useApi([caseId, 'report', reportId], () => reports.get(caseId, reportId));
  return <Load q={q}>{(d) => <Editor key={d.r.id + d.r.status} d={d} caseId={caseId} />}</Load>;
}
type D = Awaited<ReturnType<typeof reports.get>>;
function Editor({ d, caseId }: { d: D; caseId: string }) {
  const qc = useQueryClient();
  const [blocks, setBlocks] = useState<ReportBlock[]>(d.r.blocks);
  const [cursor, setCursor] = useState<number>(blocks.length - 1);
  const [saved, flash] = useSaved();
  const [send, setSend] = useState(false);
  const [comment, setComment] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!d.canEdit) return;
    const t = setTimeout(async () => { await reports.save(caseId, d.r.id, blocks); flash(); }, 1500);
    return () => clearTimeout(t);
  }, [blocks]); // eslint-disable-line react-hooks/exhaustive-deps
  const insert = (b: Omit<ReportBlock, 'id'>) => { const n = [...blocks]; n.splice(cursor + 1, 0, { ...b, id: `b${Date.now()}` } as ReportBlock); setBlocks(n); setCursor(cursor + 1); };
  const move = (i: number, dir: -1 | 1) => { const n = [...blocks]; const j = i + dir; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; setBlocks(n); };
  const headings = blocks.map((b, i) => ({ b, i })).filter((x) => x.b.kind === 'heading');
  const live = d.r.status !== 'Issued';
  return (
    <>
      {d.r.autoUpdate && !d.r.autoUpdate.reviewedBy && <Banner link={{ label: 'Mark as reviewed', onClick: () => { markReviewed(caseId, d.r.id); qc.invalidateQueries({ queryKey: [caseId] }); } }}><AutoTag job={d.r.autoUpdate.job} /> Draft updated automatically on {fmtDateTime(d.r.autoUpdate.at)} after finding {d.r.autoUpdate.finding} was verified. Originals {d.r.autoUpdate.allOk ? 'match their hashes' : 'do not all match their hashes; the supervisor was alerted'}. Review it before submitting.</Banner>}
      <PageHead back={{ to: `/cases/${caseId}/reports`, label: 'Reports' }} title={d.r.title} sub={<><span className="mono">{d.r.id}</span> · <Status s={d.r.status} quiet={d.r.status === 'Draft'} /> · by {officerName(d.r.author)} · last saved {fmtDateTime(d.r.updatedAt)} <Saved show={saved} /></>} actions={<>
        <Link className="btn plain" to={`/cases/${caseId}/reports/${d.r.id}/export`}><Eye size={16} />Preview</Link>
        {d.r.status === 'In review' && (d.canComment || d.me === d.r.reviewer) && <Link className="btn plain" to={`/cases/${caseId}/reports/${d.r.id}/review`}>Open review</Link>}
        {d.canEdit && <Button kind="primary" icon={<Send size={16} />} onClick={() => setSend(true)}>Send for review</Button>}
      </>} />
      {!d.canEdit && <Banner>{d.r.status === 'Issued' ? `Issued ${fmtDateTime(d.r.issuedAt)} as ${d.r.issueNo}. Locked; a correction is a new report.` : `Status ${d.r.status}. Editing is closed for you on this report.`}</Banner>}
      {d.r.comments.length > 0 && <section className="panel" style={{ marginBottom: 16 }}><h2 style={{ fontSize: 18, marginBottom: 6 }}>Review comments</h2>{d.r.comments.map((c) => <div key={c.id} style={{ marginBottom: 8 }}><p className="small" style={{ margin: 0 }}><strong>{officerName(c.by)}</strong>, {fmtDateTime(c.at)}, on "<em>{c.quote}</em>": {c.text}</p>{c.replies.map((r, i) => <p key={i} className="small muted" style={{ margin: '0 0 0 16px' }}>{officerName(r.by)}: {r.text}</p>)}{d.me === d.r.author && <Button small kind="text" onClick={() => setComment(c.id)}>Reply</Button>}</div>)}</section>}
      <div className="grid">
        <nav className="span-3 panel" aria-label="Outline"><div className="label" style={{ marginBottom: 6 }}>Outline</div><ul className="outline-list" style={{ paddingLeft: 0, margin: 0, listStyle: 'none' }}>{headings.map(({ b, i }) => <li key={b.id} className="small" style={{ marginBottom: 6 }}><a href={`#blk-${b.id}`}>{b.text}</a>{d.canEdit && <span><Button small kind="text" aria-label="Move up" onClick={() => move(i, -1)}><ArrowUp size={12} /></Button><Button small kind="text" aria-label="Move down" onClick={() => move(i, 1)}><ArrowDown size={12} /></Button></span>}</li>)}</ul></nav>
        <div className="span-6">
          <div className="doc" style={{ padding: '48px 52px' }}>
            {blocks.map((b, i) => (
              <div key={b.id} id={`blk-${b.id}`} onClick={() => setCursor(i)} style={{ position: 'relative', outline: cursor === i && d.canEdit ? '1px dashed var(--accent-30)' : undefined, outlineOffset: 4 }}>
                {d.canEdit && (b.kind === 'heading' || b.kind === 'text') ? (
                  b.kind === 'heading' ? <input className="input" style={{ fontWeight: 600, fontSize: 18, border: 0, padding: '6px 0', background: 'transparent' }} aria-label="Heading" value={b.text} onChange={(e) => setBlocks(blocks.map((x) => (x.id === b.id ? { ...x, text: e.target.value } : x)))} />
                    : <><textarea className="input" rows={Math.max(2, Math.ceil((b.text || '').length / 64) + (b.text || '').split('\n').length - 1)} style={{ border: 0, padding: '4px 0', minHeight: 60, resize: 'vertical', fieldSizing: 'content', background: b.proposed ? 'var(--accent-7)' : 'transparent', fontSize: 16 } as React.CSSProperties} aria-label="Paragraph" value={b.text} onChange={(e) => setBlocks(blocks.map((x) => (x.id === b.id ? { ...x, text: e.target.value, proposed: false } : x)))} />{b.proposed && <span className="tag">Proposed text: edit or accept</span>}{b.proposed && <Button small kind="text" onClick={() => setBlocks(blocks.map((x) => (x.id === b.id ? { ...x, proposed: false } : x)))}>Accept text</Button>}</>
                ) : <BlockView b={b} findings={d.findings} boards={d.boards} files={d.files} live={live} />}
                {d.canEdit && cursor === i && <Button small kind="text" icon={<Trash2 size={12} />} onClick={() => setBlocks(blocks.filter((x) => x.id !== b.id))}>Remove block</Button>}
              </div>
            ))}
          </div>
        </div>
        <aside className="span-3 stack">
          {d.canEdit && <section className="panel"><h2 style={{ fontSize: 18, marginBottom: 6 }}>Insert at cursor</h2>
            <div className="stack-sm">
              <Button small className="block" onClick={() => insert({ kind: 'heading', text: 'New section' })}>Heading</Button>
              <Button small className="block" onClick={() => insert({ kind: 'text', text: '' })}>Paragraph</Button>
              <Button small className="block" onClick={() => insert({ kind: 'hashes', insertedAt: Date.now() })}>Hash table</Button>
              <Button small className="block" icon={<Wand2 size={14} />} onClick={async () => { try { const t = await reports.propose(caseId); insert({ kind: 'text', text: t, proposed: true }); } catch (e) { setErr((e as Error).message); } }}>Draft this section from verified findings</Button>
            </div>
            <div className="label" style={{ margin: '12px 0 4px' }}>Verified findings</div>
            {d.findings.filter((f) => f.status === 'Verified').map((f) => <button key={f.id} className="btn text small" style={{ display: 'block', whiteSpace: 'normal', textAlign: 'left', height: 'auto', padding: '4px 0', overflowWrap: 'anywhere', maxWidth: '100%' }} onClick={() => insert({ kind: 'finding', ref: f.id, insertedAt: Date.now(), snapshot: f.statement })}><span className="mono">{f.id}</span> {f.statement.slice(0, 60)}</button>)}
            <div className="label" style={{ margin: '12px 0 4px' }}>Board snapshots</div>
            {d.boards.filter((b) => !b.archived).map((b) => <button key={b.id} className="btn text small" style={{ display: 'block', whiteSpace: 'normal', textAlign: 'left', height: 'auto', padding: '4px 0', overflowWrap: 'anywhere', maxWidth: '100%' }} onClick={() => insert({ kind: 'board', ref: b.id, insertedAt: Date.now() })}>{b.title}</button>)}
            {err && <p className="small"><strong>{err}</strong></p>}
          </section>}
          <section className="panel"><h2 style={{ fontSize: 18, marginBottom: 6 }}>Checks before sending</h2>{d.checks.length === 0 ? <p className="small">No unverified material, missing citations, guilt wording or changed figures found.</p> : <ul className="small" style={{ paddingLeft: 18 }}>{d.checks.map((c) => <li key={c}>{c}</li>)}</ul>}</section>
        </aside>
      </div>
      {send && <SendDialog caseId={caseId} id={d.r.id} reviewers={d.reviewers} checks={d.checks} onClose={() => setSend(false)} onDone={() => qc.invalidateQueries({ queryKey: [caseId] })} />}
      {comment && <ReplyDialog onClose={() => setComment(null)} onSend={async (t) => { await reports.comment(caseId, d.r.id, '', t, comment); qc.invalidateQueries({ queryKey: [caseId] }); }} />}
    </>
  );
}
function SendDialog({ caseId, id, reviewers, checks, onClose, onDone }: { caseId: string; id: string; reviewers: { id: string; name: string; designation: string }[]; checks: string[]; onClose: () => void; onDone: () => void }) {
  const [r, setR] = useState(reviewers[0]?.id || '');
  return <Dialog title={`Send report ${id} for review?`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { await reports.sendReview(caseId, id, r); onDone(); onClose(); }}>Send for review</Button></>}>
    <p>The report is frozen at this version for review. You can keep editing after a change request.</p>
    {checks.length > 0 && <p className="small"><strong>{checks.length} check{checks.length > 1 ? 's' : ''} still open:</strong> {checks.join(' ')}</p>}
    <Field label="Reviewer" id="rv"><select id="rv" className="input" value={r} onChange={(e) => setR(e.target.value)}>{reviewers.map((x) => <option key={x.id} value={x.id}>{x.name}, {x.designation}</option>)}</select></Field>
  </Dialog>;
}
function ReplyDialog({ onClose, onSend }: { onClose: () => void; onSend: (t: string) => Promise<void> }) {
  const [t, setT] = useState('');
  return <Dialog title="Reply to this comment?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!t.trim()} onClick={async () => { await onSend(t); onClose(); }}>Send reply</Button></>}><Field label="Reply" id="rp"><textarea id="rp" className="input" value={t} onChange={(e) => setT(e.target.value)} /></Field></Dialog>;
}
