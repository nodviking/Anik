// P10 System health and jobs
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { admin } from '../lib/api';
import { Button, Confirm, KV, Load, PageHead, Status, Table, useApi } from '../components/ui';
import { fmtDateTime } from '../lib/format';

export default function SystemHealth() {
  const q = useApi(['system'], () => admin.system());
  const qc = useQueryClient();
  const [restart, setRestart] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['system'] });
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="System health and jobs" sub="Services on the unit server with plain explanations and safe actions." actions={<Button kind="primary" disabled={busy} onClick={async () => { setBusy(true); await admin.evaluate(); refresh(); setBusy(false); }}>{busy ? 'Running evaluation' : 'Run AI evaluation'}</Button>} />
        <div className="grid">
          <section className="span-7 panel flush"><table className="t"><thead><tr><th><button>Service</button></th><th><button>Status</button></th><th><button>Note</button></th><th><button>Action</button></th></tr></thead><tbody>{d.services.map((s) => <tr key={s.name}><td>{s.name}</td><td><Status s={s.status} quiet={s.status !== 'Running'} /></td><td className="small">{s.note}</td><td><Button small kind="text" onClick={() => setRestart(s.name)}>Restart</Button></td></tr>)}</tbody></table>
            <div style={{ padding: 16 }}><label className="check"><input type="checkbox" checked={!d.connectorUp} onChange={(e) => { admin.setConnector(!e.target.checked); refresh(); }} />Simulate the records connector being unreachable (training)</label></div></section>
          <section className="span-5 panel"><h2 style={{ marginBottom: 8 }}>AI service</h2><KV rows={[
            ['Mode', d.ai?.mode === 'model' ? <Status s="Local model" /> : <Status s="Fallback: rule-based parser" quiet />],
            ['Model package', d.model],
            ...(d.ai ? [
              ['Model status', !d.ai.up ? `Ollama not reachable at ${d.ai.endpoint}` : !d.ai.installed ? `${d.ai.model} not installed` : d.ai.loaded ? `Loaded until ${d.ai.until}` : 'Installed, not loaded; loads on the next question'],
              ['Settings', `Thinking off for tool choice; keep alive ${d.ai.keepAlive}; endpoint ${d.ai.endpoint}`],
            ] as [string, string][] : []),
            ['Network', 'No internet access; tool results only'],
            ['Model evaluation', d.modelEval ? `${d.modelEval.at}: ${d.modelEval.questions} questions. Model alone: tool choice ${d.modelEval.tool_choice} (${d.modelEval.tool_choice_pct} percent), refusals ${d.modelEval.refusals}. As shipped, with the guard and fallback: tool choice ${d.modelEval.pipeline_tool_choice}, refusals ${d.modelEval.pipeline_refusals}. Average answer ${(d.modelEval.answer_mean_ms / 1000).toFixed(1)} s. Release rule ${d.modelEval.release_rule_met ? 'met' : 'not met'}.` : 'Not run on the unit server'],
            ['Parser evaluation', d.aiEval ? `${fmtDateTime(d.aiEval.at)}: tool choice English ${d.aiEval.en} percent, Hindi and Hinglish ${d.aiEval.hi} percent, correct refusals ${d.aiEval.refusals} percent, ${d.aiEval.total} questions` : 'Not run yet'],
            ['Release rule', 'At least 95 percent correct tool choice and 100 percent correct refusals'],
          ]} /></section>
          <section className="span-12"><h2 style={{ fontSize: 20, margin: '8px 0 12px' }}>Jobs</h2><Table rows={d.jobs} rowKey={(j) => j.id} defaultSort={{ key: 'at', dir: 'desc' }} cols={[
            { key: 'id', label: 'Job', get: (j) => j.id, mono: true }, { key: 'label', label: 'Work', get: (j) => j.label }, { key: 'case', label: 'Case', get: (j) => j.caseId || 'Unit', mono: true },
            { key: 'at', label: 'Started', get: (j) => j.startedAt, render: (j) => <span className="nowrap small">{fmtDateTime(j.startedAt)}</span> }, { key: 'p', label: 'Progress', num: true, get: (j) => j.progress, render: (j) => `${j.progress} percent` },
            { key: 'status', label: 'Status', get: (j) => j.status, render: (j) => <><Status s={j.status} quiet />{j.status === 'Failed' && <Button small kind="text" onClick={async () => { await admin.retryJob(j.id); refresh(); setTimeout(refresh, 1700); }}>Retry job</Button>}</> },
          ]} /></section>
        </div>
        {restart && <Confirm title={`Restart ${restart}?`} body={<p>Signed-in officers see a short notice; typed work is kept.</p>} action="Restart service" onClose={() => setRestart(null)} onConfirm={async () => { await admin.restart(restart); refresh(); }} />}
      </>
    )}</Load>
  );
}
