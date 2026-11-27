// C6 Case members: need-to-know access.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { members } from '../lib/api';
import { Button, Confirm, Dialog, Field, Load, PageHead, useApi } from '../components/ui';
import { fmtDateTime } from '../lib/format';
import { useSession } from '../shells/session';
import type { CaseRole } from '../server/types';

const CAN: [string, string, string, string, string][] = [
  ['Open the case and read records', 'Yes', 'Yes', 'Yes', 'Yes'], ['Add files and map columns', 'Yes', 'Yes', 'Yes', 'No'], ['Ask the assistant and build boards', 'Yes', 'Yes', 'Yes', 'No'],
  ['Write findings', 'Yes', 'Yes', 'Yes', 'No'], ["Verify another officer's finding", 'Yes', 'Yes', 'No', 'No'], ['Add or remove members', 'Yes', 'No', 'No', 'No'], ['Comment on reports', 'Yes', 'Yes', 'No', 'Yes'],
];
export default function CaseMembers() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'members'], () => members.list(caseId));
  const qc = useQueryClient();
  const s = useSession();
  const [add, setAdd] = useState(false);
  const [rm, setRm] = useState<{ id: string; name: string } | null>(null);
  const [lead, setLead] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: [caseId] });
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Case members" sub="Being in the same unit does not give access to a case." actions={<>{s?.roles.includes('SV') && <Button onClick={() => setLead(true)}>Transfer lead IO</Button>}{d.canManage && <Button kind="primary" icon={<UserPlus size={18} />} onClick={() => setAdd(true)}>Add member</Button>}</>} />
        <div className="grid">
          <section className="span-7 panel flush">
            <table className="t"><thead><tr><th><button>Officer</button></th><th><button>Case role</button></th><th><button>Last opened</button></th><th><button>Actions</button></th></tr></thead><tbody>
              {d.members.map((m) => <tr key={m.officerId}><td><div>{m.officer.name}</div><div className="small muted">{m.officer.designation}</div></td>
                <td>{d.canManage && m.caseRole !== 'Lead IO' ? <select className="input" aria-label={`Role of ${m.officer.name}`} value={m.caseRole} onChange={async (e) => { await members.changeRole(caseId, m.officerId, e.target.value as CaseRole); refresh(); }}><option>Co-investigator</option><option>Analyst</option><option>Reviewer</option></select> : m.caseRole}</td>
                <td className="mono small">{m.lastOpened ? fmtDateTime(m.lastOpened) : 'Never'}</td>
                <td>{d.canManage && m.caseRole !== 'Lead IO' && <Button small onClick={() => setRm({ id: m.officerId, name: m.officer.name })}>Remove</Button>}</td></tr>)}
            </tbody></table>
          </section>
          <section className="span-5 panel"><h2 style={{ marginBottom: 8 }}>What each case role can do</h2>
            <table className="t"><thead><tr><th><button>Action</button></th><th><button>Lead IO</button></th><th><button>Co-inv.</button></th><th><button>Analyst</button></th><th><button>Reviewer</button></th></tr></thead><tbody>{CAN.map((r) => <tr key={r[0]}><td className="small">{r[0]}</td>{r.slice(1).map((v, i) => <td key={i} className="small">{v}</td>)}</tr>)}</tbody></table>
            <p className="small muted" style={{ marginTop: 8 }}>Case roles narrow what a unit role can do; they never widen it.</p>
          </section>
        </div>
        {add && <AddMember caseId={caseId} dir={d.directory} sv={!!s?.roles.includes('SV')} onClose={() => setAdd(false)} onDone={refresh} />}
        {rm && <Confirm title={`Remove ${rm.name} from ${caseId}?`} body={<p>Access ends at once. Their findings, notes and answers stay with their name.</p>} action="Remove member" onClose={() => setRm(null)} onConfirm={async () => { await members.remove(caseId, rm.id); refresh(); }} />}
        {lead && <TransferLead caseId={caseId} list={d.members.filter((m) => m.caseRole !== 'Lead IO')} onClose={() => setLead(false)} onDone={refresh} />}
      </>
    )}</Load>
  );
}
function AddMember({ caseId, dir, sv, onClose, onDone }: { caseId: string; dir: { id: string; name: string; designation: string }[]; sv: boolean; onClose: () => void; onDone: () => void }) {
  const [o, setO] = useState(dir[0]?.id || ''); const [role, setRole] = useState<CaseRole>('Co-investigator'); const [reason, setReason] = useState(''); const [err, setErr] = useState<string | null>(null);
  return <Dialog title={`Add a member to ${caseId}?`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { try { await members.add(caseId, o, role, reason); onDone(); onClose(); } catch (e) { setErr((e as Error).message); } }}>Add member</Button></>}>
    <p>The officer is notified and can open the case at once.{sv ? ' As supervisor you can add officers from other units for joint investigations, with a reason.' : ''}</p>
    <Field label="Officer" required id="mo"><select id="mo" className="input" value={o} onChange={(e) => setO(e.target.value)}>{dir.map((x) => <option key={x.id} value={x.id}>{x.name}, {x.designation}</option>)}</select></Field>
    <Field label="Case role" required id="mr"><select id="mr" className="input" value={role} onChange={(e) => setRole(e.target.value as CaseRole)}><option>Co-investigator</option><option>Analyst</option><option>Reviewer</option></select></Field>
    <Field label="Reason" required id="mre" error={err}><textarea id="mre" className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
  </Dialog>;
}
function TransferLead({ caseId, list, onClose, onDone }: { caseId: string; list: { officerId: string; officer: { name: string } }[]; onClose: () => void; onDone: () => void }) {
  const [to, setTo] = useState(list[0]?.officerId || '');
  return <Dialog title={`Transfer the lead IO of ${caseId}?`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { await members.transferLead(caseId, to); onDone(); onClose(); }}>Transfer lead</Button></>}>
    <p>There is always exactly one lead IO. The current lead becomes a co-investigator.</p>
    <Field label="New lead IO" id="tl"><select id="tl" className="input" value={to} onChange={(e) => setTo(e.target.value)}>{list.map((m) => <option key={m.officerId} value={m.officerId}>{m.officer.name}</option>)}</select></Field>
  </Dialog>;
}
