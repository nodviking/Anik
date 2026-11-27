// J1 Records check: tied to a case and a reason; results are context, never evidence of the present offence.
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { recordsCheck } from '../lib/api';
import { Banner, Button, Field, Load, PageHead, ReqNote, useApi, LinkButton } from '../components/ui';
import { fmtMsisdn } from '../lib/format';

export default function RecordsCheck() {
  const [sp] = useSearchParams();
  const q = useApi(['rc-form'], () => recordsCheck.form());
  const nav = useNavigate();
  const [f, setF] = useState({ caseId: sp.get('case') || '', name: '', number: sp.get('number') ? fmtMsisdn(sp.get('number')!) : '', reason: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Records check" sub="Search authorised police records through the state crime records connector for a person or number linked to a case." actions={<LinkButton to="/records-check/history">Open history</LinkButton>} />
        {!d.connectorUp && <Banner>The state records service is not reachable from this server right now. Your request is saved and will run when it is back.</Banner>}
        <div className="grid">
          <section className="span-7 panel">
            <ReqNote />
            <Field label="Case" required id="rc"><select id="rc" className="input" value={f.caseId} onChange={(e) => setF({ ...f, caseId: e.target.value })}><option value="">Choose the case this search is for</option>{d.cases.map((c) => <option key={c.id} value={c.id}>{c.id} {c.title}</option>)}</select></Field>
            <div className="formgrid">
              <Field label="Name" id="rn" help="More fields improve matching."><input id="rn" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
              <Field label="Mobile number" id="rm"><input id="rm" className="input mono" value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} /></Field>
            </div>
            <Field label="Reason" required id="rr" help="Written in the case activity log." error={err}><textarea id="rr" className="input" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
            <Button kind="primary" disabled={busy} onClick={async () => { setBusy(true); setErr(null); try { const r = await recordsCheck.search(f); nav(`/records-check/${r.id}`); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } }}>{busy ? 'Searching the state records service' : 'Search records'}</Button>
            <p className="small muted" style={{ marginTop: 8 }}>{d.today} of {d.limit} searches used today. High volumes are reported to the supervisor.</p>
          </section>
          <aside className="span-5 panel"><h2 style={{ marginBottom: 8 }}>Before you search</h2>
            <ul className="small" style={{ paddingLeft: 18 }}>
              <li>The check covers FIRs and their status in the state crime records system, including acquittals and closures.</li>
              <li>Names can match different people. Confirm identity before attaching a result.</li>
              <li>Absence of a record proves nothing. Spelling, aliases and unlinked numbers can hide matches.</li>
              <li>A result is context only. It is never evidence of the present offence, and its weight in any analysis is capped and shown separately.</li>
              <li>Analysts cannot run records checks. Searches without a case are not possible.</li>
            </ul>
            <p className="small"><Link to="/records-check/history">Your earlier checks</Link></p>
          </aside>
        </div>
      </>
    )}</Load>
  );
}
