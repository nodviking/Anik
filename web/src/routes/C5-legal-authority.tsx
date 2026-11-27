// C5 Legal authority and scope
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { FileText, Plus } from 'lucide-react';
import { legal } from '../lib/api';
import { Banner, Button, Confirm, Dialog, Field, Load, PageHead, ReqNote, useApi, KV } from '../components/ui';
import { fmtDate, fmtDateTime, fmtMsisdn, fromInputDateTime, toE164, toInputDate, nowIst } from '../lib/format';
import { officerName } from '../lib/api';
import { useSession } from '../shells/session';
import type { Authority } from '../server/types';

export default function Legal() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'legal'], () => legal.get(caseId));
  const qc = useQueryClient();
  const s = useSession();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Authority | null>(null);
  const [decide, setDecide] = useState<{ fileId: string; name: string; choice: 'exclude' | 'keep' } | null>(null);
  const [doc, setDoc] = useState<Authority | null>(null);
  const [comment, setComment] = useState('');
  const refresh = () => qc.invalidateQueries({ queryKey: [caseId] });
  return (
    <Load q={q}>{(d) => {
      const edit = d.mode === 'edit' && s?.roles.some((r) => r === 'IO' || r === 'SV');
      const undecided = d.oos.filter((o) => o.undecided > 0);
      return (
        <>
          <PageHead title="Legal authority and scope" sub="The legal basis of every file in this case. Every change is kept in history." actions={edit && <Button kind="primary" icon={<Plus size={18} />} onClick={() => setAdding(true)}>Add authority</Button>} />
          {undecided.length > 0 && <Banner>Data outside scope found in {undecided.length} file{undecided.length === 1 ? '' : 's'}. Decide below.</Banner>}
          <div className="stack">
            {d.auths.map((a) => (
              <section key={a.id} className="panel enter">
                <div className="panel-head"><h2><span className="mono">{a.ref}</span></h2><span className="row"><span className="small muted">{a.filesLinked} file{a.filesLinked === 1 ? '' : 's'} linked</span><Button small icon={<FileText size={14} />} onClick={() => setDoc(a)}>Open document</Button>{edit && <Button small onClick={() => setEditing(a)}>Edit scope</Button>}</span></div>
                <div className="grid">
                  <div className="span-6"><KV rows={[['Type', a.kind], ['Date', fmtDate(a.date)], ['Authorised by', a.authorisedBy], ['Purpose', a.purpose], ['Recorded by', `${officerName(a.addedBy)}, ${fmtDateTime(a.addedAt)}`]]} /></div>
                  <div className="span-6"><div className="label" style={{ marginBottom: 4 }}>Scope the system checks</div><KV rows={[['Numbers', <span className="mono">{a.scope.numbers.map(fmtMsisdn).join(', ')}</span>], ['Period', `${fmtDate(a.scope.from)} to ${fmtDate(a.scope.to)}`], ['Record types', a.scope.types.join(', ')]]} /></div>
                </div>
                {a.history.length > 0 && <details style={{ marginTop: 12 }}><summary>History ({a.history.length})</summary><ul>{a.history.map((h, i) => <li key={i} className="small">{fmtDateTime(h.at)}, {officerName(h.by)}: {h.before} to {h.after}. Reason: {h.reason}</li>)}</ul></details>}
                {(a.comments.length > 0 || s?.roles.includes('RV')) && <div style={{ marginTop: 12 }}><div className="label">Comments</div>{a.comments.map((c, i) => <p key={i} className="small">{officerName(c.by)}, {fmtDateTime(c.at)}: {c.text}</p>)}
                  {s?.roles.includes('RV') && <div className="row"><input className="input" style={{ maxWidth: 480 }} aria-label="Comment" value={comment} onChange={(e) => setComment(e.target.value)} /><Button onClick={async () => { await legal.comment(caseId, a.id, comment); setComment(''); refresh(); }}>Add comment</Button></div>}</div>}
              </section>
            ))}
            {d.auths.length === 0 && <div className="empty"><p>No legal authority recorded. Files cannot be added until one is.</p>{edit && <Button kind="primary" onClick={() => setAdding(true)}>Add authority</Button>}</div>}
            <section className="panel">
              <h2 style={{ marginBottom: 8 }}>Out-of-scope data</h2>
              <p className="small muted">Rows outside the permitted period or numbers are flagged, not deleted. Choose to exclude them from analysis or keep them with a justification. Excluded rows stay visible in Rows as received.</p>
              {d.oos.length === 0 ? <p>No rows fall outside the scope.</p> : (
                <table className="t"><thead><tr><th><button>File</button></th><th className="num"><button>Rows</button></th><th><button>Decision</button></th><th><button>Action</button></th></tr></thead><tbody>
                  {d.oos.map((o) => <tr key={o.fileId}><td><span className="mono">{o.fileId}</span> {o.name}</td><td className="num">{o.total}</td><td>{o.undecided ? `${o.undecided} undecided` : o.excluded ? `${o.excluded} excluded` : `${o.kept} kept with justification`}</td><td>{edit && s?.roles.includes('IO') && <span className="row"><Button small onClick={() => setDecide({ fileId: o.fileId, name: o.name, choice: 'exclude' })}>Exclude from analysis</Button><Button small kind="text" onClick={() => setDecide({ fileId: o.fileId, name: o.name, choice: 'keep' })}>Keep with justification</Button></span>}</td></tr>)}
                </tbody></table>
              )}
            </section>
          </div>
          {adding && <AuthorityForm caseId={caseId} onClose={() => setAdding(false)} onDone={refresh} />}
          {editing && <ScopeForm caseId={caseId} a={editing} onClose={() => setEditing(null)} onDone={refresh} />}
          {decide && <Confirm title={decide.choice === 'exclude' ? `Exclude out-of-scope rows of ${decide.name} from analysis?` : `Keep out-of-scope rows of ${decide.name} in analysis?`} body={<p>{decide.choice === 'exclude' ? 'The rows are hidden from analysis and stay stored and visible in Rows as received with your reason.' : 'The rows are used in analysis. Your justification is recorded with the rows.'} A new dataset version is created.</p>} action={decide.choice === 'exclude' ? 'Exclude rows' : 'Keep rows'} reason onClose={() => setDecide(null)} onConfirm={async (r) => { await legal.excludeOutOfScope(caseId, decide.fileId, decide.choice, r); refresh(); }} />}
          {doc && <Dialog wide title={`Document ${doc.docName}`} onClose={() => setDoc(null)} actions={<Button kind="primary" onClick={() => setDoc(null)}>Close document</Button>}>
            <div className="panel" style={{ fontFamily: 'var(--font-ui)', minHeight: 360 }}>
              <div className="row-between"><strong>OFFICE OF THE DEPUTY COMMISSIONER OF POLICE (CYBER), JAIPUR</strong><span className="mono">{doc.ref}</span></div>
              <hr className="hr" />
              <p>Date: {fmtDate(doc.date)}</p><p>To: The Nodal Officer (Law Enforcement)</p>
              <p>In connection with the investigation of FIR {d.c.fir}, {d.c.ps}, you are requested to furnish {doc.scope.types.join(', ')} of the numbers {doc.scope.numbers.map(fmtMsisdn).join(', ')} for the period {fmtDate(doc.scope.from)} to {fmtDate(doc.scope.to)}.</p>
              <p style={{ marginTop: 32 }}>{doc.authorisedBy}</p>
              <p className="small muted">Synthetic training document.</p>
            </div>
          </Dialog>}
        </>
      );
    }}</Load>
  );
}

function AuthorityForm({ caseId, onClose, onDone }: { caseId: string; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ ref: '', date: toInputDate(nowIst()), by: '', numbers: '', from: '', to: '', types: ['CDR'], purpose: '' });
  const [err, setErr] = useState<string | null>(null);
  return <Dialog wide title="Add a legal authority to this case?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { try { await legal.add(caseId, { kind: 'Requisition under authority of DCP', ref: f.ref, date: fromInputDateTime(f.date)!, authorisedBy: f.by, scope: { numbers: f.numbers.split(',').map((x) => toE164(x)).filter(Boolean) as string[], from: fromInputDateTime(f.from) || nowIst(), to: (fromInputDateTime(f.to) || nowIst()) + 86399000, types: f.types }, purpose: f.purpose, docName: `${f.ref.replace(/\//g, '-')}.pdf` }); onDone(); onClose(); } catch (e) { setErr((e as Error).message); } }}>Add authority</Button></>}>
    <ReqNote />
    <div className="formgrid">
      <Field label="Requisition reference" required id="ar" error={err}><input id="ar" className="input mono" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} /></Field>
      <Field label="Date" required id="ad"><input id="ad" type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
    </div>
    <Field label="Authorised by" required id="ab"><input id="ab" className="input" value={f.by} onChange={(e) => setF({ ...f, by: e.target.value })} /></Field>
    <Field label="Numbers in scope" required id="an" help="Separate with commas."><input id="an" className="input mono" value={f.numbers} onChange={(e) => setF({ ...f, numbers: e.target.value })} /></Field>
    <div className="formgrid"><Field label="From" required id="af"><input id="af" type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field><Field label="To" required id="at"><input id="at" type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field></div>
    <Field label="Purpose" id="ap"><textarea id="ap" className="input" value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} /></Field>
  </Dialog>;
}
function ScopeForm({ caseId, a, onClose, onDone }: { caseId: string; a: Authority; onClose: () => void; onDone: () => void }) {
  const [numbers, setNumbers] = useState(a.scope.numbers.map(fmtMsisdn).join(', '));
  const [from, setFrom] = useState(toInputDate(a.scope.from)), [to, setTo] = useState(toInputDate(a.scope.to));
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  return <Dialog title={`Change the scope of ${a.ref}?`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { try { await legal.editScope(caseId, a.id, { numbers: numbers.split(',').map((x) => toE164(x)).filter(Boolean) as string[], from: fromInputDateTime(from)!, to: fromInputDateTime(to)! + 86399000, types: a.scope.types }, reason); onDone(); onClose(); } catch (e) { setErr((e as Error).message); } }}>Save scope</Button></>}>
    <p>The old values stay in history. Rows newly outside the scope are flagged, not deleted.</p>
    <Field label="Numbers" id="sn"><input id="sn" className="input mono" value={numbers} onChange={(e) => setNumbers(e.target.value)} /></Field>
    <div className="formgrid"><Field label="From" id="sf"><input id="sf" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="To" id="st"><input id="st" type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field></div>
    <Field label="Reason" required id="sr" error={err}><textarea id="sr" className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
  </Dialog>;
}
