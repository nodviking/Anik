// v5 case overview: what the case holds and what to do next, from the unit server.
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { FileText, Printer, Upload } from 'lucide-react';
import { Button, ErrorState, KV, LinkButton, PageHead, Skeleton } from '../ui';
import { v5, v5Case, v5Workspace } from '../../lib/v5';
import { officerName } from '../../lib/api';
import { InvestigationTimeline } from './workspace';
import { fmtTs } from './v5ui';
import { getLang, t, useLang, fmtNum } from '../../i18n';

export function V5Overview({ caseId }: { caseId: string }) {
  useLang();
  const q = useQuery({ queryKey: [caseId, 'v5overview'], queryFn: () => v5Case.overview(caseId) });
  const [sp, setSp] = useSearchParams();
  const scope: Record<string, string> = {};
  for (const k of ['from', 'to', 'subject', 'files']) { const v = sp.get(k); if (v) scope[k] = v; }
  const tl = useQuery({ queryKey: [caseId, 'timeline-events', scope], queryFn: () => v5Workspace.timeline(caseId, scope), enabled: !!q.data?.imported });
  const files = useQuery({ queryKey: [caseId, 'v5files'], queryFn: () => v5.files(caseId), enabled: !!q.data?.imported });
  const [sum, setSum] = useState(false);
  if (q.isLoading) return <Skeleton />;
  if (q.error || !q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const d = q.data;
  const next = !d.files ? 'ov.next.add' : d.waiting ? 'ov.next.waiting' : d.observations ? 'ov.next.verify' : 'ov.next.analyse';
  const nextTo = !d.files ? `/cases/${caseId}/evidence/upload` : d.waiting ? `/cases/${caseId}/evidence` : d.observations ? `/cases/${caseId}/findings` : `/cases/${caseId}/analysis`;
  const subj = sp.get('subject') || '';
  const set = (patch: Record<string, string | null>) => { const n = new URLSearchParams(sp); for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k); } setSp(n); };
  const last = d.last ? d.last.slice(0, 10) : null;
  const back = (days: number) => { if (!last) return null; const t0 = new Date(last + 'T00:00:00Z'); t0.setUTCDate(t0.getUTCDate() - days + 1); return t0.toISOString().slice(0, 10).split('-').reverse().join('-'); };
  const lastDmy = last ? last.split('-').reverse().join('-') : null;
  const preset = !sp.get('from') && !sp.get('to') ? 'all' : sp.get('from') === back(7) && sp.get('to') === lastDmy ? '7' : sp.get('from') === back(30) && sp.get('to') === lastDmy ? '30' : 'custom';
  const span = d.first && d.last ? Math.round((Date.parse(d.last.slice(0, 10)) - Date.parse(d.first.slice(0, 10))) / 86400000) + 1 : 0;
  const names = Object.fromEntries((files.data?.files || []).map((f) => [f.id, f.name]));
  const subjects = d.subjects.filter((s) => s.kind === 'number');
  return (
    <div className="v6overview">
      {d.subjects.length > 0 && (
        <section className="v6subjects" aria-label={t('ov.subjects')}>
          {subjects.map((s) => {
            const on = subj === s.value;
            const short = (s.label || '').split(/[,(]/)[0].trim();
            return (
              <button key={s.value} type="button" className={`v6subject ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => set({ subject: on ? null : s.value })} title={s.label}>
                <span className="ini" aria-hidden="true">{short.replace(/[^A-Za-z0-9]/g, '').slice(0, 1)}{short.match(/\d+/)?.[0] || ''}</span>
                <span className="txt"><span className="lab" data-data>{short || s.value}</span><span className="mono tiny muted">{s.value}</span></span>
              </button>
            );
          })}
        </section>
      )}
      <section className="v6vitals" aria-label={t('ov.vitals')}>
        <Link to={`/cases/${caseId}/evidence`} className="vital plain"><span className="k">{t('ov.files')}</span><span className="v">{d.files}</span><span className="sub">{t('ov.operatorsN', { n: d.operators.length })}</span></Link>
        <Link to={`/cases/${caseId}/records`} className="vital plain"><span className="k">{t('ov.rows')}</span><span className="v">{fmtNum(d.rows)}</span></Link>
        <div className="vital"><span className="k">{t('ov.period')}</span><span className="v">{span}<small>{t('ov.daysUnit')}</small></span><span className="sub">{t('range', { a: d.first ? fmtTs(d.first).slice(0, 10) : '', b: d.last ? fmtTs(d.last).slice(0, 10) : '' })}</span></div>
        <Link to={`/cases/${caseId}/findings`} className="vital plain"><span className="k">{t('ov.toVerify')}</span><span className="v">{d.observations}</span></Link>
        <Link to={`/cases/${caseId}/findings`} className="vital plain"><span className="k">{t('ov.findings')}</span><span className="v">{d.findings}</span></Link>
        <div className="v6vitals-acts">
          <Button icon={<FileText size={16} />} aria-expanded={sum} onClick={() => setSum(!sum)}>{t('sum.button')}</Button>
          <LinkButton to={`/cases/${caseId}/evidence/upload`} icon={<Upload size={16} />}>{t('ev.add')}</LinkButton>
        </div>
      </section>
      {sum && <CaseSummaryPanel caseId={caseId} onClose={() => setSum(false)} />}
      <section className="panel row-between v6next" aria-live="polite">
        <p style={{ margin: 0 }}>{t(next as 'ov.next.add')}</p>
        <LinkButton kind="primary" to={nextTo}>{t((next + 'Go') as 'ov.next.addGo')}</LinkButton>
      </section>
      {d.imported > 0 && (
        <section className="panel v6timeline">
          <div className="row-between" style={{ flexWrap: 'wrap', gap: 12 }}>
            <h2>{t('tl.title')}</h2>
            <nav className="pills" aria-label={t('flt.period')}>
              <button type="button" className={`pill ${preset === 'all' ? 'on' : ''}`} aria-pressed={preset === 'all'} onClick={() => set({ from: null, to: null })}>{t('flt.all')}</button>
              <button type="button" className={`pill ${preset === '7' ? 'on' : ''}`} aria-pressed={preset === '7'} onClick={() => set({ from: back(7), to: lastDmy })}>{t('flt.last7')}</button>
              <button type="button" className={`pill ${preset === '30' ? 'on' : ''}`} aria-pressed={preset === '30'} onClick={() => set({ from: back(30), to: lastDmy })}>{t('flt.last30')}</button>
              {preset === 'custom' && <span className="pill on">{t('range', { a: sp.get('from') || '', b: sp.get('to') || '' })}</span>}
              {subj && <button type="button" className="pill on" onClick={() => set({ subject: null })}>{subj} ×</button>}
            </nav>
          </div>
          <p className="small muted">{t('tl.help')}</p>
          {tl.isLoading ? <Skeleton lines={3} /> : tl.data ? <InvestigationTimeline caseId={caseId} data={tl.data} names={names} /> : null}
        </section>
      )}
      <section className="v6facts">
        <KV rows={[
          [t('ov.operators'), d.operators.length ? d.operators.map((o) => (o === 'Vodafone Idea' ? t('op.vi') : o)).join(', ') : t('ov.noRecords')],
          [t('ov.fir'), <span key="f" data-data>{[d.body.fir, d.body.ps].filter(Boolean).join(', ')}</span>],
          [t('ov.members'), <span key="m">{d.members.map(([o, r]) => `${officerName(o)} (${t(`role.${r.replace(/ /g, '')}` as 'role.LeadIO')})`).join(', ')}</span>],
        ]} />
      </section>
    </div>
  );
}

type F = { text: string; cite: { file_id: string; file: string; line: number | null } };
function Facts({ caseId, facts }: { caseId: string; facts: F[] }) {
  return <ol className="facts">{facts.map((f, i) => <li key={i}>{f.text} <Link className="cite" to={`/cases/${caseId}/records?files=${encodeURIComponent(f.cite.file_id)}${f.cite.line ? `&line=${f.cite.line}` : ''}`}><span data-data>{f.cite.file}</span>{f.cite.line ? `, ${t('rec.line')} ${f.cite.line}` : ''}</Link></li>)}</ol>;
}

/** One-click case summary: checked findings first; anything not yet checked by an officer is labelled so. */
function CaseSummaryPanel({ caseId, onClose }: { caseId: string; onClose: () => void }) {
  useLang();
  const q = useQuery({ queryKey: [caseId, 'summary', getLang()], queryFn: () => v5Case.summary(caseId, getLang()) });
  return (
    <section className="panel case-summary" aria-live="polite" style={{ marginBottom: 16, padding: 20 }}>
      <div className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
        <h2>{q.data?.title || t('sum.button')}</h2>
        <span className="row no-print" style={{ gap: 8 }}><Button small icon={<Printer size={14} />} onClick={() => window.print()}>{t('sum.print')}</Button><Button small kind="text" onClick={onClose}>{t('ex.close')}</Button></span>
      </div>
      {q.isLoading ? <Skeleton lines={4} /> : !q.data ? <ErrorState error={q.error} retry={() => q.refetch()} /> : (
        <>
          <p>{q.data.data}</p>
          <h3>{q.data.verified.heading}</h3>
          {q.data.verified.items.length ? q.data.verified.items.map((x) => <div key={x.id}><p><strong data-data>{x.text}</strong> <span className="small muted">{x.checked}</span></p><Facts caseId={caseId} facts={x.facts} /></div>)
            : <p className="muted">{q.data.verified.empty}</p>}
          {q.data.unverified.items.length > 0 && <><h3><span className="badge-pill warn">{q.data.unverified.heading}</span></h3>
            {q.data.unverified.items.map((x) => <div key={x.id}><p data-data>{x.text}</p><Facts caseId={caseId} facts={x.facts} /></div>)}</>}
          <h3><span className="badge-pill warn">{q.data.leads.heading}</span></h3>
          {q.data.leads.items.map((x) => <div key={x.analysis}><p><strong>{x.answer}</strong></p><Facts caseId={caseId} facts={x.facts} /></div>)}
        </>
      )}
    </section>
  );
}
