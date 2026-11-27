// M2 Playbook detail: what it does to a case before it is applied.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { playbooks } from '../lib/api';
import { Button, Dialog, Field, LinkButton, Load, PageHead, Status, Tabs, useApi, useToast } from '../components/ui';
import { fmtDate } from '../lib/format';

export default function PlaybookDetail() {
  const { playbookId = '' } = useParams();
  const q = useApi(['playbook', playbookId], () => playbooks.get(playbookId));
  const [tab, setTab] = useState('tasks');
  const [apply, setApply] = useState(false);
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title={d.p.title} sub={<>Version {d.p.version} · approved by {d.approver}, {fmtDate(d.p.approvedAt)} · <Status s={d.p.status} quiet={d.p.status !== 'Approved'} /></>} actions={<>{d.isSv && <LinkButton to={`/playbooks/${d.p.id}/edit`}>Edit</LinkButton>}{d.canApply && <Button kind="primary" onClick={() => setApply(true)}>Apply to a case</Button>}</>} />
        <Tabs active={tab} onChange={setTab} items={[{ key: 'tasks', label: 'Tasks', count: d.p.tasks.length }, { key: 'questions', label: 'Questions', count: d.p.questions.length }, { key: 'thresholds', label: 'Thresholds' }, { key: 'outline', label: 'Report outline' }]} />
        <section className="panel">
          {tab === 'tasks' && <ol>{d.p.tasks.map((t, i) => <li key={i} style={{ marginBottom: 6 }}>{t.title} <span className="small muted">({t.when})</span></li>)}</ol>}
          {tab === 'questions' && <ul>{d.p.questions.map((x, i) => <li key={i}><span className="label">{x.group}</span> {x.text}</li>)}</ul>}
          {tab === 'thresholds' && (Object.keys(d.p.thresholds).length ? <ul>{Object.entries(d.p.thresholds).map(([k, v]) => <li key={k}><span className="mono">{k}</span>: {v}</li>)}</ul> : <p>Uses the unit default thresholds.</p>)}
          {tab === 'outline' && <ol>{d.p.outline.map((o) => <li key={o}>{o}</li>)}</ol>}
        </section>
        {apply && <ApplyDialog id={d.p.id} title={d.p.title} cases={d.cases} counts={[d.p.tasks.length, d.p.questions.length]} onClose={() => setApply(false)} />}
      </>
    )}</Load>
  );
}
function ApplyDialog({ id, title, cases, counts, onClose }: { id: string; title: string; cases: { id: string; title: string }[]; counts: number[]; onClose: () => void }) {
  const [c, setC] = useState(cases[0]?.id || '');
  const toast = useToast();
  return <Dialog title={`Apply "${title}" to a case?`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { await playbooks.apply(id, c); toast(`Applied to ${c}: ${counts[0]} tasks and ${counts[1]} questions added.`); onClose(); }}>Apply playbook</Button></>}>
    <p>{counts[0]} tasks and {counts[1]} prepared questions are added; thresholds are set. The change is logged in case activity.</p>
    <Field label="Case" id="ac"><select id="ac" className="input" value={c} onChange={(e) => setC(e.target.value)}>{cases.map((x) => <option key={x.id} value={x.id}>{x.id} {x.title}</option>)}</select></Field>
  </Dialog>;
}
