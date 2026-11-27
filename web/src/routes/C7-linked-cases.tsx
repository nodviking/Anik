// C7 Linked cases: identifiers only; raw rows of the other case stay under its own access.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { links, officerName } from '../lib/api';
import { Button, Confirm, Load, PageHead, Status, useApi } from '../components/ui';
import { Num } from '../components/evidence';
import { fmtDateTime, fmtMsisdn } from '../lib/format';
import { useSession } from '../shells/session';

export default function LinkedCases() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'links'], () => links.get(caseId));
  const qc = useQueryClient();
  const s = useSession();
  const [req, setReq] = useState<{ other: string; ident: string } | null>(null);
  const [dis, setDis] = useState<string | null>(null);
  const [un, setUn] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: [caseId] });
  const canLink = s?.roles.some((r) => r === 'IO' || r === 'SV');
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Linked cases" sub="Cases that share numbers, IMEI or IP addresses with this case. Linking is a deliberate, two-sided decision." />
        <section className="panel" style={{ marginBottom: 24 }}>
          <h2 style={{ marginBottom: 8 }}>Suggestions</h2>
          {d.suggestions.length === 0 ? <p className="muted">No new shared identifiers.{!d.c.crossCase && ' Cross-case matching is switched off for this case.'}</p> : (
            <ul className="list-ruled">{d.suggestions.map((x) => <li key={x.identifier + x.otherCase} className="item"><div className="grow"><Num n={x.identifier} /> appears {x.count} times in <span className="mono">{x.otherCase}</span> ({x.otherTitle}). <span className="muted small">Here: {x.mine} records.</span><div className="small muted">Only counts and identifiers are shown, never the other case records.</div></div>
              {canLink && d.mode === 'edit' && <><Button small kind="text" onClick={() => setDis(x.identifier + x.otherCase)}>Dismiss</Button><Button small onClick={() => setReq({ other: x.otherCase, ident: x.identifier })}>Request link</Button></>}</li>)}</ul>
          )}
        </section>
        <section className="panel">
          <h2 style={{ marginBottom: 8 }}>Linked and requested</h2>
          {d.linked.length === 0 ? <p className="muted">No linked cases.</p> : (
            <table className="t"><thead><tr><th><button>Case</button></th><th><button>Shared identifiers</button></th><th><button>Requested by</button></th><th><button>Status</button></th><th><button>Action</button></th></tr></thead><tbody>
              {d.linked.map((l) => <tr key={l.id}><td><span className="mono">{l.other.id}</span> {l.other.title}</td><td className="mono small">{l.identifiers.map(fmtMsisdn).join(', ')}</td><td className="small">{officerName(l.requestedBy)}, {fmtDateTime(l.at)}<div className="muted">{l.reason}</div></td><td><Status s={l.status} quiet={l.status !== 'Accepted'} /></td>
                <td>{l.status === 'Requested' && l.incoming ? <Button small kind="primary" onClick={async () => { await links.accept(l.id); refresh(); }}>Accept link</Button> : l.status === 'Accepted' && canLink ? <Button small onClick={() => setUn(l.id)}>Unlink</Button> : null}</td></tr>)}
            </tbody></table>
          )}
        </section>
        {req && <Confirm title={`Request a link between ${caseId} and ${req.other}?`} body={<p>The IO of {req.other} is notified and must accept. Shared identifiers then appear on boards and in answers; rows of the other case stay under its own access rules.</p>} action="Send link request" reason onClose={() => setReq(null)} onConfirm={async (r) => { await links.request(caseId, req.other, r, [req.ident]); refresh(); }} />}
        {dis && <Confirm title="Dismiss this suggestion?" body={<p>It is hidden. New shared identifiers bring it back.</p>} action="Dismiss suggestion" reason reasonLabel="Reason (optional)" onClose={() => setDis(null)} onConfirm={async (r) => { await links.dismiss(caseId, dis, r); refresh(); }} />}
        {un && <Confirm title="Unlink these cases?" body={<p>Context from the other case is removed from future answers. Past findings keep their citations.</p>} action="Unlink cases" onClose={() => setUn(null)} onConfirm={async () => { await links.unlink(un); refresh(); }} />}
      </>
    )}</Load>
  );
}
