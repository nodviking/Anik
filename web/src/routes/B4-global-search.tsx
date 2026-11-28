// B4 Global search
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { search, recogniseType } from '../lib/api';
import type { SearchType } from '../server/api';
import { AddWatch, watchKindOf } from '../components/AddWatch';
import { Button, Dialog, Empty, Field, Load, PageHead, useApi } from '../components/ui';

const TYPES: SearchType[] = ['number', 'imei', 'ip', 'case', 'person', 'tower'];
export default function GlobalSearch() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get('q') || '';
  const type = (sp.get('type') as SearchType) || undefined;
  const wide = sp.get('wide') || '';
  const [text, setText] = useState(q);
  const [reqOpen, setReqOpen] = useState(false);
  const [wideOpen, setWideOpen] = useState(false);
  useEffect(() => setText(q), [q]);
  const r = useApi(['search', q, type, wide], () => search.run(q, type, wide || undefined), { enabled: !!q.trim() });
  return (
    <>
      <PageHead title="Search" sub="Type what you have: a number, IMEI, IP address, case or FIR number, name or tower ID." />
      <form className="row" style={{ marginBottom: 16 }} onSubmit={(e) => { e.preventDefault(); setSp({ q: text }); }}>
        <input className="input big" style={{ maxWidth: 560 }} aria-label="Search text" value={text} onChange={(e) => setText(e.target.value)} placeholder="9829301930" autoFocus />
        <Button kind="primary" type="submit" icon={<Search size={18} />} onClick={() => setSp({ q: text })}>Search</Button>
      </form>
      {q && (
        <p className="row" style={{ marginBottom: 16 }}>Searched as <strong>{type || recogniseType(q)}</strong>.<span className="muted">Change to:</span>
          {TYPES.filter((x) => x !== (type || recogniseType(q))).map((x) => <button key={x} className="chip plain" onClick={() => setSp({ q, type: x })}>{x}</button>)}
        </p>
      )}
      {!q ? <Empty text="Enter something to search. Every search is logged because searching a number is itself sensitive." /> : (
        <Load q={r}>{(d) => (
          <div className="stack">
            {d.error && <p><strong>{d.error}</strong></p>}
            {d.groups.length === 0 && !d.error && <Empty text={`Nothing found for ${q} in cases you can access.`} action={<Button onClick={() => setWideOpen(true)}>Search the whole unit with a reason</Button>} />}
            {d.groups.map((g) => (
              <section key={g.kind} className="panel enter">
                <div className="panel-head"><h2>{g.kind}</h2><span className="small muted">{g.items.length}</span></div>
                <ul className="list-ruled">{g.items.map((i) => <li key={i.href} className="item"><div className="grow"><Link to={i.href} className="t">{i.title}</Link><div className="small muted">{i.sub}</div></div><span className="small">{i.why}</span>{(() => { const k = watchKindOf(q); const cid = i.href.match(/^\/cases\/(CR-[\d-]+)/)?.[1]; return k && cid ? <AddWatch caseId={cid} kind={k} value={q} /> : null; })()}</li>)}</ul>
              </section>
            ))}
            {d.restricted > 0 && <div className="panel"><p>{d.restricted} more case{d.restricted === 1 ? '' : 's'} in your unit (restricted). Only the count is shown.</p><Button onClick={() => setReqOpen(true)}>Request access</Button></div>}
          </div>
        )}</Load>
      )}
      {reqOpen && <AccessReq q={q} onClose={() => setReqOpen(false)} />}
      {wideOpen && <WideDialog onClose={() => setWideOpen(false)} onGo={(reason) => setSp({ q, wide: reason })} />}
    </>
  );
}
function AccessReq({ q, onClose }: { q: string; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState(false);
  return <Dialog title="Request access to the restricted case?" onClose={onClose} actions={sent ? <Button kind="primary" onClick={onClose}>Close</Button> : <><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!reason.trim()} onClick={async () => { const s = await search.run(q); void s; await search.requestAccess('CR-2026-0131', reason); setSent(true); }}>Send request</Button></>}>
    {sent ? <p>Your request went to the case IO and the supervisor. They decide what to share.</p> : <><p>The request reaches that case IO and the supervisor with your reason. It is logged.</p><Field label="Reason" required id="ar"><textarea id="ar" className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field></>}
  </Dialog>;
}
function WideDialog({ onClose, onGo }: { onClose: () => void; onGo: (r: string) => void }) {
  const [reason, setReason] = useState('');
  return <Dialog title="Search the whole unit?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!reason.trim()} onClick={() => { onGo(reason); onClose(); }}>Search the unit</Button></>}>
    <p>Matches in cases you are not a member of are counted, not shown. The search and your reason are logged.</p>
    <Field label="Reason" required id="wr"><textarea id="wr" className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
  </Dialog>;
}
