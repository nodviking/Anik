// Case settings, Automation: each automation on or off for the case, Pause all, and the last 50 runs with status,
// duration, inputs and results (the job record), with Run again. Only the lead IO and supervisors change these.
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { auto, ms } from '../server/automation';
import { AutoTag, AutomationPaused, JOB_STATUS, useAuto } from './automation';
import { Button, Status } from './ui';
import { fmtDateTime } from '../lib/format';

export function AutomationSettings({ caseId }: { caseId: string }) {
  const qc = useQueryClient();
  const q = useAuto(['case-auto', caseId], () => auto.caseAuto(caseId), { refetchMs: 10000 });
  const refresh = () => qc.invalidateQueries({ queryKey: ['auto'] });
  if (q.down) return <section className="panel"><h2 style={{ marginBottom: 8 }}>Automation</h2><AutomationPaused compact /></section>;
  const d = q.data;
  if (!d) return <section className="panel"><p className="muted">{q.error || 'Loading.'}</p></section>;
  const set = async (key: string, on: boolean) => { await auto.setCaseAuto(caseId, key, on); refresh(); };
  return (
    <>
      <section className="panel">
        <div className="panel-head"><h2>Automation</h2>{d.can_change && <Button kind={d.paused ? 'primary' : undefined} onClick={() => set('paused', !d.paused)}>{d.paused ? 'Resume automation' : 'Pause all automation for this case'}</Button>}</div>
        <p className="small muted" style={{ margin: '0 0 12px' }}>Automation prepares, suggests and drafts. It never verifies a finding, signs a certificate, sends a requisition or changes an original.{d.can_change ? '' : ' Only the lead IO and supervisors change these settings.'}</p>
        {d.paused && <p className="small" role="status" style={{ marginBottom: 12 }}><strong>Paused</strong> by {d.paused_by}. Nothing automatic runs for this case until it is resumed; everything you start yourself still works.</p>}
        <ul className="list-ruled">{d.automations.map((a) => (
          <li key={a.key} className="item">
            <label className="switch grow" style={{ opacity: d.paused ? 0.6 : 1 }}><input type="checkbox" role="switch" checked={a.enabled} disabled={!d.can_change} onChange={(e) => set(a.key, e.target.checked)} />{a.label}</label>
            {a.by && <span className="small muted nowrap">changed by {a.by}{a.at ? `, ${fmtDateTime(ms(a.at))}` : ''}</span>}
          </li>
        ))}</ul>
      </section>
      <section className="panel" style={{ marginTop: 16 }}>
        <div className="panel-head"><h2>Last runs</h2><span className="small muted">{d.runs.length} of the last 50</span></div>
        {d.runs.length === 0 ? <p className="muted">No automatic job has run for this case yet.</p> : (
          <div className="tablewrap"><table className="t"><thead><tr><th><button>Job</button></th><th><button>Work</button></th><th><button>Status</button></th><th><button>Started</button></th><th className="num"><button>Took</button></th><th><button>Trigger</button></th><th><button>Action</button></th></tr></thead><tbody>
            {d.runs.map((j) => <tr key={j.id}>
              <td><AutoTag job={j.id} label={j.id} /></td><td>{j.label}</td><td><Status s={JOB_STATUS[j.status] || j.status} quiet={j.status !== 'done'} /></td>
              <td className="small nowrap">{j.started_at ? fmtDateTime(ms(j.started_at)) : 'Waiting'}</td><td className="num small">{j.duration_ms != null ? `${(j.duration_ms / 1000).toFixed(1)} s` : ''}</td>
              <td className="small trunc" style={{ maxWidth: 280 }} title={j.trigger}>{j.trigger}</td>
              <td>{d.can_change && j.status !== 'queued' && j.status !== 'running' ? <Button small kind="text" onClick={async () => { await auto.rerun(j.id); refresh(); }}>Run again</Button> : <Link to={`/automation/jobs/${j.id}`} className="small">Open</Link>}</td>
            </tr>)}
          </tbody></table></div>
        )}
      </section>
    </>
  );
}
