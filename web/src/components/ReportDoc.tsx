// Report document rendering: identical in editor, review and preview. Inserted material keeps its sources.
import type { Board, EvidenceFile, Finding, Report, ReportBlock } from '../server/types';
import { BoardScene, bounds } from './BoardCanvas';
import { Cites } from './evidence';
import { fmtBytes, fmtDate, fmtDateTime } from '../lib/format';
import { officerName } from '../lib/api';

type F = Omit<EvidenceFile, 'bytes' | 'rawLines'>;
export function BlockView({ b, findings, boards, files, live, quoteHl }: { b: ReportBlock; findings: Finding[]; boards: Board[]; files: F[]; live: boolean; quoteHl?: string[] }) {
  const hl = (t: string) => { const q = quoteHl?.find((x) => t.includes(x)); if (!q) return t; const i = t.indexOf(q); return <>{t.slice(0, i)}<mark className="hlq">{q}</mark>{t.slice(i + q.length)}</>; };
  if (b.kind === 'heading') return <h2>{b.text}</h2>;
  if (b.kind === 'text') return <p className={b.proposed ? 'proposed' : ''}>{hl(b.text || '')}{b.proposed && <span className="tag" style={{ marginLeft: 6 }}>Proposed text, not yet accepted</span>}</p>;
  if (b.kind === 'finding') {
    const f = findings.find((x) => x.id === b.ref);
    if (!f) return <p className="muted">Finding {b.ref} not found.</p>;
    const text = live ? f.statement : b.snapshot || f.statement;
    return <div className="live">{live && <span className="tag">Live until issue</span>}<p style={{ margin: 0 }}>{hl(text)}</p><div className="small" style={{ marginTop: 4 }}>Finding {f.id}, {f.status.toLowerCase()}{f.verifier ? ` by ${officerName(f.verifier)} on ${fmtDate(f.verifiedAt)}` : ''}. Sources: <Cites cites={f.citations} max={3} /></div></div>;
  }
  if (b.kind === 'hashes') return <div className="live">{live && <span className="tag">Live until issue</span>}<table className="t" style={{ fontSize: 12 }}><thead><tr><th><button>File</button></th><th><button>Size</button></th><th><button>SHA-256</button></th><th><button>Received</button></th></tr></thead><tbody>{files.filter((f) => f.status !== 'Excluded').map((f) => <tr key={f.id}><td>{f.id} {f.name}</td><td>{fmtBytes(f.size)}</td><td className="mono" style={{ fontSize: 10.5, wordBreak: 'break-all' }}>{f.sha256}</td><td>{fmtDate(f.provenance.receivedOn)}</td></tr>)}</tbody></table></div>;
  if (b.kind === 'board') {
    const bd = boards.find((x) => x.id === b.ref);
    if (!bd) return null;
    const bb = bounds(bd.state);
    return <figure className="live" style={{ margin: '8px 0' }}>{live && <span className="tag">Board snapshot</span>}<svg viewBox={`${bb.x} ${bb.y} ${bb.w} ${bb.h}`} width="100%"><BoardScene st={bd.state} /></svg><figcaption className="small">Board {bd.id} {bd.title}, state at {fmtDateTime(bd.updatedAt)}.</figcaption></figure>;
  }
  return null;
}
export function ReportDoc({ r, findings, boards, files, live, issued, quoteHl }: { r: Report; findings: Finding[]; boards: Board[]; files: F[]; live: boolean; issued?: boolean; quoteHl?: string[] }) {
  return (
    <div className="doc" style={{ position: 'relative' }}>
      {!issued && <div className="watermark" aria-hidden>DRAFT</div>}
      <div style={{ textAlign: 'center', borderBottom: '2px solid var(--ink)', paddingBottom: 8, marginBottom: 16 }}><div style={{ fontWeight: 600 }}>CYBER POLICE STATION, JAIPUR COMMISSIONERATE</div><div>{r.title}</div><div className="small">{r.caseId} · {r.issueNo ? `Issue ${r.issueNo}` : `Report ${r.id}, ${r.status}`}</div></div>
      {r.blocks.map((b) => <BlockView key={b.id} b={b} findings={findings} boards={boards} files={files} live={live} quoteHl={quoteHl} />)}
      <div style={{ marginTop: 40 }}><p>Prepared by: {officerName(r.author)}</p>{r.approvedBy && <p>Approved by: {officerName(r.approvedBy)} on {fmtDate(r.approvedAt)}</p>}{r.hash && <p className="mono small">SHA-256 of issued report: {r.hash}</p>}</div>
    </div>
  );
}
export function renderText(r: Report, findings: Finding[], files: F[]) {
  return [r.title, r.caseId, ...r.blocks.map((b) => b.kind === 'finding' ? (findings.find((f) => f.id === b.ref)?.statement || '') : b.kind === 'hashes' ? files.map((f) => `${f.id} ${f.sha256}`).join('\n') : b.text || `[${b.kind} ${b.ref || ''}]`)].join('\n');
}
