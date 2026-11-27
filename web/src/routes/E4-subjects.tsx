// E4 Subjects: neutral labels, allegations marked as such.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { subjects } from '../lib/api';
import { Button, Dialog, Field, Load, PageHead, Table, useApi } from '../components/ui';
import { Imei, Num, Subj } from '../components/evidence';
import { fmtDate } from '../lib/format';
import { useSession } from '../shells/session';
import { officerName } from '../lib/api';

export default function Subjects() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'subjects'], () => subjects.list(caseId));
  const qc = useQueryClient();
  const nav = useNavigate();
  const s = useSession();
  const [add, setAdd] = useState(false);
  const [edit, setEdit] = useState<{ letter: string; label: string } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: [caseId] });
  const isIo = s?.roles.includes('IO');
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Subjects" sub="Target numbers whose records were obtained. Letters never change once assigned." actions={d.mode === 'edit' && s?.roles.some((r) => r === 'IO' || r === 'AN') && <Button kind="primary" icon={<Plus size={18} />} onClick={() => setAdd(true)}>Add subject</Button>} />
        <Table rows={d.subs} rowKey={(x) => x.s.letter} onRow={(x) => nav(`/cases/${caseId}/subjects/${x.s.letter}`)} defaultSort={{ key: 'letter', dir: 'asc' }} cols={[
          { key: 'letter', label: 'Subject', get: (x) => x.s.letter, render: (x) => <Subj caseId={caseId} l={x.s.letter} /> },
          { key: 'label', label: 'Label', get: (x) => x.s.label, render: (x) => <>{x.s.label}{isIo && d.mode === 'edit' && <Button small kind="text" onClick={(e) => { e.stopPropagation(); setEdit({ letter: x.s.letter, label: x.s.label }); }}>Edit label</Button>}{x.s.labelHistory.length > 0 && <div className="small muted">Earlier: {x.s.labelHistory.map((h) => h.label).join('; ')}</div>}</> },
          { key: 'number', label: 'Number', get: (x) => x.s.number, render: (x) => <Num caseId={caseId} n={x.s.number} /> },
          { key: 'devices', label: 'Handsets (IMEI)', get: (x) => x.imeis.length, render: (x) => <span className="small">{x.imeis.filter(Boolean).map((i) => <div key={i}><Imei caseId={caseId} imei={i} /></div>)}</span> },
          { key: 'records', label: 'Records', num: true, get: (x) => x.records },
          { key: 'period', label: 'Period', get: (x) => x.from, render: (x) => x.records ? <span className="nowrap small">{fmtDate(x.from)} to {fmtDate(x.to)}</span> : 'No data yet' },
        ]} />
        <section className="panel" style={{ marginTop: 24 }}>
          <h2 style={{ marginBottom: 8 }}>Numbers of interest</h2>
          <p className="small muted">Numbers flagged by officers without their records obtained yet.</p>
          {d.interest.length === 0 ? <p className="muted">None flagged. Use "Mark as number of interest" on any number page.</p> : <ul className="list-ruled">{d.interest.map((n) => <li key={n.number} className="item"><Num caseId={caseId} n={n.number} /><span className="grow small">{n.reason} · {officerName(n.by)}, {fmtDate(n.at)}</span>{isIo && <Link className="btn small plain" to={`/requisitions/new?case=${caseId}&number=${encodeURIComponent(n.number)}`}>Request records</Link>}</li>)}</ul>}
        </section>
        {add && <AddSubject caseId={caseId} status={d.status} onClose={() => setAdd(false)} onDone={refresh} />}
        {edit && <EditLabel caseId={caseId} {...edit} onClose={() => setEdit(null)} onDone={refresh} />}
      </>
    )}</Load>
  );
}
function AddSubject({ caseId, status, onClose, onDone }: { caseId: string; status: string; onClose: () => void; onDone: () => void }) {
  const [n, setN] = useState(''), [l, setL] = useState('Named in complaint (alleged)'), [p, setP] = useState(''), [err, setErr] = useState<string | null>(null);
  return <Dialog title="Add a subject to this case?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { try { await subjects.add(caseId, n, l, p); onDone(); onClose(); } catch (e) { setErr((e as Error).message); } }}>Add subject</Button></>}>
    <p>Subjects are usually added automatically from a new CDR file. Add by hand for a person without data yet. The next free letter is assigned.</p>
    <Field label="Number" required id="sn"><input id="sn" className="input mono" value={n} onChange={(e) => setN(e.target.value)} /></Field>
    <Field label="Label" required id="sl" error={err} help={status === 'Charge sheet filed' ? undefined : 'Use neutral words; "accused" is allowed only after the charge sheet is filed.'}><input id="sl" className="input" value={l} onChange={(e) => setL(e.target.value)} /></Field>
    <Field label="Person name, if known" id="sp"><input id="sp" className="input" value={p} onChange={(e) => setP(e.target.value)} /></Field>
  </Dialog>;
}
function EditLabel({ caseId, letter, label, onClose, onDone }: { caseId: string; letter: string; label: string; onClose: () => void; onDone: () => void }) {
  const [l, setL] = useState(label), [err, setErr] = useState<string | null>(null);
  return <Dialog title={`Change the label of subject ${letter}?`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { try { await subjects.editLabel(caseId, letter, l); onDone(); onClose(); } catch (e) { setErr((e as Error).message); } }}>Save label</Button></>}>
    <p>The earlier label stays in history.</p><Field label="Label" id="el" error={err}><input id="el" className="input" value={l} onChange={(e) => setL(e.target.value)} /></Field>
  </Dialog>;
}
