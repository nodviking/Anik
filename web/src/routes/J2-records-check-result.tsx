// J2 Records check result: possible matches with reasons; record status exactly as in the source system.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { recordsCheck } from '../lib/api';
import { Banner, Button, Confirm, KV, Load, PageHead, Status, useApi, Empty } from '../components/ui';
import { fmtDateTime, fmtMsisdn } from '../lib/format';
import { useSession } from '../shells/session';

export default function RecordsCheckResult() {
  const { requestId = '' } = useParams();
  const q = useApi(['rc', requestId], () => recordsCheck.get(requestId));
  const qc = useQueryClient();
  const s = useSession();
  const [dec, setDec] = useState<{ id: string; name: string; choice: 'attached' | 'dismissed' } | null>(null);
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title={`Records check ${d.k.id}`} sub={<>For {d.k.caseId} by {d.by}, {fmtDateTime(d.k.at)} · <Status s={d.k.outcome} quiet={d.k.outcome !== 'Attached'} /></>} actions={s?.roles.some((r) => r === 'IO' || r === 'SV') && <Button icon={<Printer size={16} />} onClick={() => window.print()}>Print result</Button>} />
        <Banner>Prior record: context only. It is not evidence of the present offence.</Banner>
        <section className="panel" style={{ marginBottom: 16 }}><KV rows={[['Searched for', `${d.k.name || 'no name'}${d.k.number ? `, ${fmtMsisdn(d.k.number)}` : ''}`], ['Reason', d.k.reason], ['Case', d.k.caseId]]} /></section>
        {d.k.outcome === 'Queued' ? <Empty text="The request is queued and runs when the state records service is reachable." /> : d.expired ? <Empty text="This result expired from view after 30 days because it was not attached to a case. The request and its reason stay in the log." />
          : d.people.length === 0 ? <div className="empty"><p>No record found for these details.</p><p className="small muted">This does not mean the person has no record. Spelling, aliases and unlinked numbers can hide matches.</p></div>
          : <div className="stack">{d.people.map(({ m, p }) => {
            const decision = d.k.decisions.find((x) => x.personId === p.id);
            return (
              <section key={p.id} className="panel enter">
                <div className="panel-head"><h2>{p.name}{p.alias && <span className="small muted"> alias {p.alias}</span>}</h2><span className="row"><Status s={`${m.strength} match`} quiet />{decision && <Status s={decision.choice === 'attached' ? 'Attached as context' : 'Not the same person'} quiet />}</span></div>
                <div className="grid">
                  <div className="span-5"><KV rows={[['Matched on', m.fields.join(' and ')], ['Father', p.father], ['Date of birth', p.dob], ['District', p.district], ['Numbers on record', p.numbers.map(fmtMsisdn).join(', ') || 'None']]} /></div>
                  <div className="span-7"><table className="t"><thead><tr><th><button>Record</button></th><th><button>Police station</button></th><th><button>Section</button></th><th><button>Status in source</button></th></tr></thead><tbody>{p.records.map((r) => <tr key={r.ref}><td className="mono small">{r.ref}</td><td className="small">{r.ps}</td><td className="small">{r.section}</td><td><strong>{r.status}</strong></td></tr>)}</tbody></table></div>
                </div>
                {decision && <p className="small" style={{ marginTop: 8 }}>Decision: {decision.reason} ({fmtDateTime(decision.at)})</p>}
                {!decision && d.mine && s?.roles.includes('IO') && <div className="row" style={{ marginTop: 12 }}><Button onClick={() => setDec({ id: p.id, name: p.name, choice: 'dismissed' })}>Not the same person</Button><Button kind="primary" onClick={() => setDec({ id: p.id, name: p.name, choice: 'attached' })}>Attach to case as context</Button></div>}
              </section>
            );
          })}</div>}
        {dec && <Confirm title={dec.choice === 'attached' ? `Attach ${dec.name} to ${d.k.caseId} as a person of interest?` : `Record that ${dec.name} is not the same person?`} body={<p>{dec.choice === 'attached' ? 'Confirm identity first. The person appears on the subject profile and boards labelled "context only".' : 'The match is dismissed with your reason. The search stays in the log.'}</p>} action={dec.choice === 'attached' ? 'Attach as context' : 'Dismiss match'} reason onClose={() => setDec(null)} onConfirm={async (r) => { await recordsCheck.decide(requestId, dec.id, dec.choice, r); qc.invalidateQueries(); }} />}
      </>
    )}</Load>
  );
}
