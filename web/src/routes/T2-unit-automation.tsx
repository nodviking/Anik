// T2 Unit automation (supervisors): jobs by case, failures and paused cases across the unit.
import { Link } from 'react-router-dom';
import { auto, ms } from '../server/automation';
import { AutoTag, AutomationPaused, useAuto } from '../components/automation';
import { PageHead, Status } from '../components/ui';
import { fmtDateTime } from '../lib/format';

export default function UnitAutomation() {
  const q = useAuto(['unit-auto'], () => auto.unitAuto(), { refetchMs: 10000 });
  const d = q.data;
  return (
    <>
      <PageHead title="Automation" sub="What runs on its own in each case of the unit, what failed and which cases are paused." />
      {q.down ? <AutomationPaused /> : !d ? <p className="muted">{q.error || 'Loading.'}</p> : (
        <div className="grid">
          <section className="span-8 panel flush"><table className="t"><thead><tr><th><button>Case</button></th><th className="num"><button>Done</button></th><th className="num"><button>Failed</button></th><th className="num"><button>Waiting</button></th><th><button>Last run</button></th><th><button>State</button></th></tr></thead><tbody>
            {d.cases.map((c) => <tr key={c.case_id}>
              <td><Link to={`/cases/${c.case_id}/settings#automation`} className="mono">{c.case_id}</Link></td>
              <td className="num">{c.counts.done || 0}</td><td className="num">{c.counts.failed || 0}</td><td className="num">{(c.counts.queued || 0) + (c.counts.running || 0)}</td>
              <td className="small nowrap">{c.last_run ? fmtDateTime(ms(c.last_run)) : 'Never'}</td>
              <td>{c.paused ? <Status s={`Paused by ${c.paused_by}`} quiet /> : c.off.length ? <span className="small">On, except {c.off.join(', ')}</span> : <Status s="On" />}</td>
            </tr>)}
          </tbody></table></section>
          <section className="span-4 panel"><h2 style={{ marginBottom: 8 }}>Recent failures</h2>
            {d.failures.length === 0 ? <p className="muted">No failed job.</p> : <ul className="list-ruled">{d.failures.map((f) => <li key={f.id} className="item"><AutoTag job={f.id} label={f.id} /><span className="grow small">{f.label}{f.case_id ? `, ${f.case_id}` : ''}</span><span className="small muted nowrap">{fmtDateTime(ms(f.finished_at))}</span></li>)}</ul>}
            <p className="small muted" style={{ marginTop: 8 }}>Runner {d.runner ? 'running' : 'not running'}.</p>
          </section>
        </div>
      )}
    </>
  );
}
