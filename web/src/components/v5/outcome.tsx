// v5 Ask, findings and draft report on any case. Answers cite file and line for every fact and say so when the
// uploaded data does not show something. An answer can be kept as an observation; it becomes a finding only after
// an officer opens and ticks every cited row. The draft report exports as PDF and Excel with the cited rows.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check as Check2, Download, FilePlus, X } from 'lucide-react';
import { Banner, Button, Empty, ErrorState, Field, PageHead, Skeleton } from '../ui';
import { v5Case, v5Outcome, type AskAnswer, type ReportDraft, type V5Finding } from '../../lib/v5';
import { officerName } from '../../lib/api';
import { ScopeBar, UsedFiles } from './v5ui';
import type { V5File } from '../../lib/v5';
import { getLang, t, useLang } from '../../i18n';

const SAMPLES = ['ask.sample1', 'ask.sample2', 'ask.sample3', 'ask.sample4'] as const;

export function V5Ask({ caseId, files, subjects }: { caseId: string; files: V5File[]; subjects: { value: string; label: string }[] }) {
  useLang();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [thread, setThread] = useState<{ q: string; a?: AskAnswer; err?: string; saved?: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const send = async (text: string) => {
    if (!text.trim()) return;
    setBusy(true); setQ('');
    const i = thread.length;
    setThread((x) => [...x, { q: text }]);
    try {
      const a = await v5Outcome.ask(caseId, text, Object.fromEntries(new URLSearchParams(location.search)));
      setThread((x) => x.map((y, k) => (k === i ? { ...y, a } : y)));
    } catch (e) { setThread((x) => x.map((y, k) => (k === i ? { ...y, err: (e as Error).message } : y))); }
    setBusy(false);
  };
  const keep = async (i: number) => {
    const it = thread[i];
    if (!it.a) return;
    try {
      const f = await v5Outcome.save(caseId, it.q, it.a.facts);
      setThread((x) => x.map((y, k) => (k === i ? { ...y, saved: f.id } : y)));
      qc.invalidateQueries({ queryKey: [caseId, 'v5findings'] });
    } catch (e) { setThread((x) => x.map((y, k) => (k === i ? { ...y, err: (e as Error).message } : y))); }
  };
  return (
    <div>
      <PageHead title={t('ask.title')} sub={t('ask.sub')} actions={<ModelBadge />} />
      <ScopeBar files={files} subjects={subjects} />
      {thread.length === 0 && <div className="row" style={{ flexWrap: 'wrap', gap: 8, margin: '12px 0' }}>{SAMPLES.map((k) => <button key={k} className="chip" onClick={() => send(t(k, { n: subjects[0]?.value || '' }))}>{k === 'ask.sample4' ? <span data-data>{t(k, { n: subjects[0]?.value || '' })}</span> : t(k, { n: subjects[0]?.value || '' })}</button>)}</div>}
      {thread.map((it, i) => (
        <section key={i} className="answer" style={{ marginTop: 16 }}>
          <p><strong data-data>{it.q}</strong></p>
          {it.err ? <Banner>{it.err}</Banner> : !it.a ? <Skeleton lines={2} /> : (
            <>
              <p className="answer-line">{it.a.answer}</p>
              {it.a.facts.length > 0 && <ol className="facts">{it.a.facts.map((f, k) => <li key={k}>{f.text} <Link className="cite" to={`/cases/${caseId}/records?files=${encodeURIComponent(f.cite.file_id)}${f.cite.line ? `&line=${f.cite.line}` : ''}`}><span data-data>{f.cite.file}</span>{f.cite.line ? `, ${t('rec.line')} ${f.cite.line}` : ''}</Link></li>)}</ol>}
              {it.a.chart && <Bars items={it.a.chart} />}
              {it.a.table && it.a.table.rows.length > 0 && (
                <details className="details"><summary>{t('ask.rows', { n: it.a.table.rows.length })}</summary>
                  <div className="tablewrap"><table><thead><tr>{it.a.table.cols.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
                    <tbody>{it.a.table.rows.map((r, k) => <tr key={k}>{r.map((v, j) => <td key={j} className={typeof v === 'number' ? 'num' : 'small'} data-data>{v ?? ''}</td>)}</tr>)}</tbody></table></div>
                </details>
              )}
              <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {it.a.records && <Link className="btn small" to={`/cases/${caseId}/records?${new URLSearchParams(it.a.records)}`}>{t('ask.openRecords')}</Link>}
                {it.a.facts.length > 0 && (it.saved ? <span className="small">{t('ask.saved', { id: it.saved })}</span> : <Button small icon={<FilePlus size={14} />} onClick={() => keep(i)}>{t('ask.keep')}</Button>)}
              </div>
              <UsedFiles used={it.a.files_used} />
              {it.a.routed_by && <p className="small muted">{t(it.a.routed_by.by === 'model' ? (it.a.routed_by.provider === 'groq' ? 'ask.byGroq' : 'ask.byLocal') : it.a.routed_by.by === 'guard' ? 'ask.byGuard' : it.a.routed_by.model_error ? 'ask.byRulesFallback' : 'ask.byRules')}</p>}
              {i === thread.length - 1 && (it.a.followups || []).length > 0 && (
                <div className="row followups" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }} aria-label={t('ask.followups')}>
                  {it.a.followups!.map((f) => <button key={f} type="button" className="chip" disabled={busy} onClick={() => send(f)}>{f}</button>)}
                </div>
              )}
            </>
          )}
        </section>
      ))}
      <form className="askbox row" style={{ marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); void send(q); }}>
        <label className="sr-only" htmlFor="v5q">{t('ask.label')}</label>
        <input id="v5q" className="input grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ask.placeholder')} />
        <Button kind="primary" type="submit" disabled={busy || !q.trim()}>{t('ask.send')}</Button>
      </form>
      <p className="small muted">{t('ask.how')}</p>
    </div>
  );
}

/** Where the question goes: the officer always sees whether anything leaves this computer. */
function ModelBadge() {
  const q = useQuery({ queryKey: ['unit-status'], queryFn: v5Case.status, refetchInterval: 30000 });
  if (!q.data) return null;
  const k = q.data.ai !== 'model' ? 'ask.badge.rules' : q.data.model.provider === 'groq' ? 'ask.badge.groq' : 'ask.badge.local';
  return <span className={`badge-pill ${k === 'ask.badge.groq' ? 'warn' : ''}`} title={t(`${k}.tip` as 'ask.badge.local.tip')}>{t(k)}</span>;
}

/** The answer's numbers as bars: the same rows as the facts and the table, nothing more. */
function Bars({ items }: { items: { label: string; value: number }[] }) {
  const max = Math.max(...items.map((x) => x.value), 1);
  return (
    <figure className="bars" aria-label={t('ask.chart')}>
      {items.map((x) => (
        <div key={x.label} className="bar-row"><span className="bar-label mono small" data-data>{x.label}</span>
          <span className="bar-track"><span className="bar-fill" style={{ width: `${Math.max(2, (100 * x.value) / max)}%` }} /></span><span className="num small">{x.value}</span></div>
      ))}
    </figure>
  );
}

export function V5Findings({ caseId }: { caseId: string }) {
  useLang();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: [caseId, 'v5findings'], queryFn: () => v5Outcome.findings(caseId) });
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const dl = async (fmt: 'pdf' | 'xlsx') => { setBusy(fmt); try { await v5Outcome.report(caseId, fmt, getLang()); } finally { setBusy(''); } };
  const list = q.data || [];
  const toCheck = list.filter((f) => f.status === 'observation');
  const done = list.filter((f) => f.status !== 'observation');
  return (
    <div>
      <PageHead title={t('fd.title')} sub={t('fd.sub')} actions={<><Button icon={<Download size={16} />} disabled={!!busy} onClick={() => dl('xlsx')}>{t('fd.excel')}</Button>
        <Button kind="primary" icon={<Download size={16} />} disabled={!!busy} onClick={() => dl('pdf')}>{t('fd.pdf')}</Button></>} />
      {q.isLoading ? <Skeleton /> : q.error ? <ErrorState error={q.error} /> : (
        <div className="v6findings">
          <section className="panel" aria-labelledby="chk-h">
            <h2 id="chk-h">{t('fd.checklist')}</h2>
            {!list.length ? <Empty text={t('fd.none')} /> : (
              <ul className="v6check">
                {[...toCheck, ...done].map((f) => (
                  <li key={f.id} className={`v6check-item ${f.status}`}>
                    <span className={`v6check-box ${f.status}`} aria-hidden="true">{f.status === 'finding' ? <Check2 size={14} /> : f.status === 'rejected' ? <X size={14} /> : null}</span>
                    <div className="grow">
                      <div className="tiny muted">{f.id} · {t(`fd.status.${f.status}` as 'fd.status.observation')}</div>
                      <div data-data>{f.text}</div>
                      {open === f.id ? <Check caseId={caseId} f={f} onDone={() => { setOpen(null); qc.invalidateQueries({ queryKey: [caseId, 'v5findings'] }); }} />
                        : f.status === 'observation' ? <Button small onClick={() => setOpen(f.id)}>{t('fd.check')}</Button>
                        : <p className="tiny muted">{t('fd.decided', { who: officerName(f.verified_by || '') })}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <ReportEditor caseId={caseId} verified={list.filter((f) => f.status === 'finding')} />
        </div>
      )}
    </div>
  );
}

/** The report draft: title, introduction, the verified findings to include and a conclusion, saved on the unit server as
 * you type; the preview below is what the PDF and Excel carry, in the officer's language. */
function ReportEditor({ caseId, verified }: { caseId: string; verified: V5Finding[] }) {
  useLang();
  const q = useQuery({ queryKey: [caseId, 'draft'], queryFn: () => v5Outcome.draft(caseId) });
  const [d, setD] = useState<ReportDraft | null>(null);
  const [state, setState] = useState<'saved' | 'saving' | ''>('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { if (q.data && !d) setD(q.data); }, [q.data, d]);
  if (!d) return <Skeleton lines={4} />;
  const change = (patch: Partial<ReportDraft>) => {
    const n = { ...d, ...patch };
    setD(n); setState('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => { await v5Outcome.saveDraft(caseId, n); setState('saved'); }, 700);
  };
  const included = verified.filter((f) => !d.exclude.includes(f.id));
  return (
    <section className="v6report" aria-labelledby="rep-h">
      <div className="panel">
        <div className="row-between"><h2 id="rep-h">{t('rp.editor')}</h2><span className="tiny muted" aria-live="polite">{state === 'saving' ? t('rp.saving') : state === 'saved' ? t('rp.saved') : ''}</span></div>
        <Field label={t('rp.title')} id="rp-title"><input id="rp-title" className="input" value={d.title} onChange={(e) => change({ title: e.target.value })} placeholder={t('rp.titleEx')} /></Field>
        <Field label={t('rp.intro')} help={t('rp.introHelp')} id="rp-intro"><textarea id="rp-intro" className="input" rows={4} value={d.intro} onChange={(e) => change({ intro: e.target.value })} /></Field>
        <fieldset className="v6include"><legend className="small">{t('rp.include')}</legend>
          {!verified.length ? <p className="small muted">{t('rp.noVerified')}</p> : verified.map((f) => (
            <label key={f.id} className="check small"><input type="checkbox" checked={!d.exclude.includes(f.id)} onChange={(e) => change({ exclude: e.target.checked ? d.exclude.filter((x) => x !== f.id) : [...d.exclude, f.id] })} />
              <span><span className="mono">{f.id}</span> <span data-data>{f.text}</span></span></label>
          ))}
        </fieldset>
        <Field label={t('rp.conclusion')} help={t('rp.conclusionHelp')} id="rp-concl"><textarea id="rp-concl" className="input" rows={3} value={d.conclusion} onChange={(e) => change({ conclusion: e.target.value })} /></Field>
      </div>
      <article className="panel v6preview" aria-label={t('rp.preview')}>
        <div className="tiny muted">{t('rp.preview')}</div>
        <h3 className="v6preview-t" data-data>{d.title || t('rp.untitled')}</h3>
        <p className="tiny muted">{t('rp.draftNote')}</p>
        {d.intro && <><h4>{t('rp.intro')}</h4><p data-data className="pre">{d.intro}</p></>}
        <h4>{t('rp.findingsH', { n: included.length })}</h4>
        {!included.length ? <p className="small muted">{t('rp.noVerified')}</p> : included.map((f) => (
          <div key={f.id} className="v6preview-f"><p><strong>{f.id}</strong> <span data-data>{f.text}</span></p>
            <ol className="facts small">{f.facts.map((x, i) => <li key={i}>{x.text} <span className="cite">{x.cite.file}, {t('rec.line')} {x.cite.line}</span></li>)}</ol>
            <p className="tiny muted">{t('fd.decided', { who: officerName(f.verified_by || '') })}</p></div>
        ))}
        {d.conclusion && <><h4>{t('rp.conclusion')}</h4><p data-data className="pre">{d.conclusion}</p></>}
        <p className="tiny muted">{t('rp.rowsNote')}</p>
      </article>
    </section>
  );
}

function Check({ caseId, f, onDone }: { caseId: string; f: V5Finding; onDone: () => void }) {
  useLang();
  const rows = useQuery({ queryKey: [caseId, 'v5frows', f.id], queryFn: () => v5Outcome.rows(caseId, f.id) });
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  const decide = async (verify: boolean) => { try { await v5Outcome.decide(caseId, f.id, verify, ticked.size); onDone(); } catch (e) { setErr((e as Error).message); } };
  return (
    <div className="panel" style={{ padding: 12 }}>
      {err && <Banner>{err}</Banner>}
      <p className="small">{t('fd.checkHelp')}</p>
      {rows.isLoading ? <Skeleton lines={3} /> : (
        <ol>{f.facts.map((x, i) => { const r = rows.data?.find((y) => y.line === x.cite.line && y.file === x.cite.file); return (
          <li key={i}><label className="check"><input type="checkbox" checked={ticked.has(i)} onChange={() => { const n = new Set(ticked); if (n.has(i)) n.delete(i); else n.add(i); setTicked(n); }} /> {x.text}</label>
            <div className="small muted"><span data-data>{x.cite.file}</span>, {t('rec.line')} {x.cite.line}</div>{r && <pre className="mono small" style={{ whiteSpace: 'pre-wrap' }}>{r.header}{'\n'}{r.raw}</pre>}</li>
        ); })}</ol>
      )}
      <div className="row" style={{ gap: 8 }}><Button onClick={() => decide(false)}>{t('fd.reject')}</Button><Button kind="primary" disabled={ticked.size < f.facts.length} onClick={() => decide(true)}>{t('fd.verify')}</Button></div>
    </div>
  );
}
