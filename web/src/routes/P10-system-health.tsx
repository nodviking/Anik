// P10 System health and jobs
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { admin } from '../lib/api';
import { Button, Confirm, KV, Load, PageHead, Status, Table, useApi } from '../components/ui';
import { fmtDateTime } from '../lib/format';
import { auto, ms } from '../server/automation';
import { AutomationPaused, useAuto } from '../components/automation';
import { t, useLang } from '../i18n';

/** v4: the automation runner on the unit server: state, queue, last failures and the last nightly run. */
function AutomationRunner() {
  const st = useAuto(['status'], () => auto.status(), { refetchMs: 5000 });
  if (st.down) return <AutomationPaused compact />;
  if (!st.data) return <p className="small muted">{st.error || t('adm10.1')}</p>;
  const d = st.data;
  const night = d.last_nightly;
  return (
    <>
      <KV rows={[
        [t('adm10.2'), <Status key="r" s={d.running ? t('adm10.3') : t('adm10.4')} quiet={!d.running} />],
        [t('adm10.5'), t('adm10.q', { w: d.queued, r: d.in_progress })],
        [t('adm10.6'), t('adm10.c', { d: d.counts.done || 0, f: d.counts.failed || 0, s: d.counts.skipped || 0 })],
        [t('adm10.7'), night ? `${fmtDateTime(ms(night.at))}: ${Object.entries(night.results).map(([k, v]) => `${t(`night.${k}` as 'night.audit_chain')} ${typeof v === 'object' && v && 'ok' in v ? ((v as { ok: boolean }).ok ? t('adm10.passed') : t('adm10.failedW')) : String(v)}`).join(', ')}` : t('adm10.8')],
        [t('adm10.9'), d.last_digest ? fmtDateTime(ms(d.last_digest)) : t('adm10.10')],
      ]} />
      <div style={{ marginTop: 10 }}><Button small onClick={async () => { await auto.nightlyNow(); setTimeout(() => st.refetch(), 4000); }}>{t('pg.p10.3')}</Button></div>
      {d.failures.length > 0 && <><h3 style={{ margin: '12px 0 6px', fontSize: 15 }}>{t('pg.p10.4')}</h3><ul className="list-ruled">{d.failures.map((f) => <li key={f.id} className="item"><a href={`/automation/jobs/${f.id}`} className="mono small">{f.id}</a><span className="grow small">{f.label}{f.case_id ? `, ${f.case_id}` : ''}: {f.error}</span><span className="small muted nowrap">{fmtDateTime(ms(f.finished_at))}</span></li>)}</ul></>}
    </>
  );
}

export default function SystemHealth() {
  useLang();
  const q = useApi(['system'], () => admin.system());
  const qc = useQueryClient();
  const [restart, setRestart] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['system'] });
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title={t('pg.p10.1')} sub={t('pg.p10.2')} actions={<Button kind="primary" disabled={busy} onClick={async () => { setBusy(true); await admin.evaluate(); refresh(); setBusy(false); }}>{busy ? t('adm10.11') : t('adm10.12')}</Button>} />
        <div className="grid">
          <section className="span-7 panel flush"><table className="t"><thead><tr><th><button>{t('pg.p10.5')}</button></th><th><button>{t('pg.p10.6')}</button></th><th><button>{t('pg.p10.7')}</button></th><th><button>{t('pg.p10.8')}</button></th></tr></thead><tbody>{d.services.map((s) => <tr key={s.name}><td>{s.name}</td><td><Status s={s.status} quiet={s.status !== 'Running'} /></td><td className="small">{s.note}</td><td><Button small kind="text" onClick={() => setRestart(s.name)}>{t('pg.p10.9')}</Button></td></tr>)}</tbody></table>
            <div style={{ padding: 16 }}><label className="check"><input type="checkbox" checked={!d.connectorUp} onChange={(e) => { admin.setConnector(!e.target.checked); refresh(); }} />{t('pg.p10.10')}</label></div></section>
          <section className="span-5 panel"><h2 style={{ marginBottom: 8 }}>{t('pg.p10.11')}</h2><KV rows={[
            [t('adm10.13'), d.ai?.mode === 'model' ? <Status s="Local model" /> : <Status s="Fallback: rule-based parser" quiet />],
            [t('adm10.14'), d.model],
            ...(d.ai ? [
              [t('adm10.15'), !d.ai.up ? t('adm10.down', { at: d.ai.endpoint ?? '' }) : !d.ai.installed ? t('adm10.notInst', { model: d.ai.model }) : d.ai.loaded ? t('adm10.until', { at: d.ai.until ?? '' }) : t('adm10.16')],
              [t('adm10.17'), t('adm10.set', { keep: d.ai.keepAlive ?? '', at: d.ai.endpoint ?? '' })],
            ] as [string, string][] : []),
            [t('adm10.18'), t('adm10.19')],
            [t('adm10.20'), d.modelEval ? t('adm10.eval', { at: d.modelEval.at, n: d.modelEval.questions, tc: d.modelEval.tool_choice, pct: d.modelEval.tool_choice_pct, ref: d.modelEval.refusals, ptc: d.modelEval.pipeline_tool_choice, pref: d.modelEval.pipeline_refusals, s: (d.modelEval.answer_mean_ms / 1000).toFixed(1) }) + ' ' + t(d.modelEval.release_rule_met ? 'adm10.met' : 'adm10.notMet') : t('adm10.21')],
            [t('adm10.22'), d.aiEval ? t('adm10.parser', { at: fmtDateTime(d.aiEval.at), en: d.aiEval.en, hi: d.aiEval.hi, ref: d.aiEval.refusals, n: d.aiEval.total }) : t('adm10.23')],
            [t('adm10.24'), t('adm10.25')],
          ]} /></section>
          <section className="span-12 panel" aria-labelledby="auto-h"><h2 id="auto-h" style={{ marginBottom: 8 }}>{t('pg.p10.12')}</h2><AutomationRunner /></section>
          <section className="span-12"><h2 style={{ fontSize: 20, margin: '8px 0 12px' }}>{t('pg.p10.13')}</h2><Table rows={d.jobs} rowKey={(j) => j.id} defaultSort={{ key: 'at', dir: 'desc' }} cols={[
            { key: 'id', label: t('adm10.26'), get: (j) => j.id, mono: true }, { key: 'label', label: t('adm10.27'), get: (j) => j.label }, { key: 'case', label: t('adm10.28'), get: (j) => j.caseId || t('adm10.29'), mono: true },
            { key: 'at', label: t('adm10.30'), get: (j) => j.startedAt, render: (j) => <span className="nowrap small">{fmtDateTime(j.startedAt)}</span> }, { key: 'p', label: t('adm10.31'), num: true, get: (j) => j.progress, render: (j) => `${j.progress} percent` },
            { key: 'status', label: t('adm10.32'), get: (j) => j.status, render: (j) => <><Status s={j.status} quiet />{j.status === 'Failed' && <Button small kind="text" onClick={async () => { await admin.retryJob(j.id); refresh(); setTimeout(refresh, 1700); }}>{t('pg.p10.14')}</Button>}</> },
          ]} /></section>
        </div>
        {restart && <Confirm title={`Restart ${restart}?`} body={<p>Signed-in officers see a short notice; typed work is kept.</p>} action="Restart service" onClose={() => setRestart(null)} onConfirm={async () => { await admin.restart(restart); refresh(); }} />}
      </>
    )}</Load>
  );
}
