// T1 Automatic job: what an automatic job did, for whom, from which inputs, with its result. Auditors and
// administrators see the record without case data.
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { auto, ms } from '../server/automation';
import { AutomationPaused, JOB_STATUS, useAuto } from '../components/automation';
import { Button, KV, PageHead, Skeleton, Status } from '../components/ui';
import { fmtDateTime } from '../lib/format';

export default function AutomaticJob() {
  const { jobId = '' } = useParams();
  const qc = useQueryClient();
  const j = useAuto(['job', jobId], () => auto.job(jobId), { refetchMs: 3000 });
  if (j.down) return <><PageHead title="Automatic job" /><AutomationPaused /></>;
  if (j.loading) return <Skeleton />;
  if (!j.data) return <><PageHead title="Automatic job" /><p className="muted">{j.error || 'No such job.'}</p></>;
  const d = j.data;
  const act = async (f: () => Promise<unknown>) => { await f(); qc.invalidateQueries({ queryKey: ['auto'] }); };
  return (
    <>
      <PageHead eyebrow={<span className="mono">{d.id}</span>} title={d.label} sub={`Automation, on behalf of ${d.on_behalf}. ${d.trigger}.`} actions={!d.metadata_only && <>
        {(d.status === 'queued' || d.status === 'running') && <Button onClick={() => act(() => auto.cancel(d.id))}>Cancel job</Button>}
        {(d.status === 'failed' || d.status === 'done' || d.status === 'skipped') && <Button onClick={() => act(() => auto.rerun(d.id))}>Run again</Button>}
      </>} />
      <div className="grid">
        <section className="span-6 panel"><h2 style={{ marginBottom: 12 }}>Run</h2><KV rows={[
          ['Status', <Status key="s" s={JOB_STATUS[d.status] || d.status} quiet={d.status !== 'done'} />],
          ['Case', d.case_id ? <span className="mono">{d.case_id}</span> : 'Unit'],
          ['Queued', fmtDateTime(ms(d.created_at))],
          ['Started', d.started_at ? fmtDateTime(ms(d.started_at)) : 'Not yet'],
          ['Finished', d.finished_at ? `${fmtDateTime(ms(d.finished_at))}, ${((d.duration_ms || 0) / 1000).toFixed(1)} s` : 'Not yet'],
          ['Attempts', `${d.attempts} of ${d.max_attempts}`],
          ['Inputs hash', <span key="i" className="mono small">{d.inputs_hash.slice(0, 16)}</span>],
          ['Result hash', d.outputs_hash ? <span key="o" className="mono small">{d.outputs_hash.slice(0, 16)}</span> : 'None yet'],
        ]} /></section>
        <section className="span-6 panel"><h2 style={{ marginBottom: 12 }}>Inputs and result</h2>
          {d.metadata_only ? <p className="muted">Your role sees the record of this job, not the case data it used.</p> : <>
            {d.error && <p className="small" style={{ color: 'var(--danger-ink)', whiteSpace: 'pre-wrap' }}>{d.error.split('\n')[0]}</p>}
            <details className="more" open><summary>Inputs</summary><pre className="mono small codebox">{JSON.stringify(d.inputs, null, 2)}</pre></details>
            <details className="more"><summary>Result</summary><pre className="mono small codebox">{JSON.stringify(d.output, null, 2)}</pre></details>
          </>}
        </section>
      </div>
    </>
  );
}
