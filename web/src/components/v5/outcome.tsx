// v5 Ask, findings and draft report on any case. Answers cite file and line for every fact and say so when the
// uploaded data does not show something. An answer can be kept as an observation; it becomes a finding only after
// an officer opens and ticks every cited row. The draft report exports as PDF and Excel with the cited rows.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FilePlus } from 'lucide-react';
import { Banner, Button, Empty, ErrorState, PageHead, Skeleton } from '../ui';
import { v5Outcome, type AskAnswer, type V5Finding } from '../../lib/v5';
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
      <PageHead title={t('ask.title')} sub={t('ask.sub')} />
      <ScopeBar files={files} subjects={subjects} />
      {thread.length === 0 && <div className="row" style={{ flexWrap: 'wrap', gap: 8, margin: '12px 0' }}>{SAMPLES.map((k) => <button key={k} className="chip" onClick={() => send(t(k, { n: subjects[0]?.value || '' }))}>{k === 'ask.sample4' ? <span data-data>{t(k, { n: subjects[0]?.value || '' })}</span> : t(k, { n: subjects[0]?.value || '' })}</button>)}</div>}
      {thread.map((it, i) => (
        <section key={i} className="answer" style={{ marginTop: 16 }}>
          <p><strong data-data>{it.q}</strong></p>
          {it.err ? <Banner>{it.err}</Banner> : !it.a ? <Skeleton lines={2} /> : (
            <>
              <p>{it.a.answer}</p>
              {it.a.facts.length > 0 && <ol>{it.a.facts.map((f, k) => <li key={k}>{f.text} <Link className="cite" to={`/cases/${caseId}/records?files=${encodeURIComponent(f.cite.file_id)}${f.cite.line ? `&line=${f.cite.line}` : ''}`}><span data-data>{f.cite.file}</span>{f.cite.line ? `, ${t('rec.line')} ${f.cite.line}` : ''}</Link></li>)}</ol>}
              <UsedFiles used={it.a.files_used} />
              {it.a.routed_by && <p className="small muted">{t(it.a.routed_by.by === 'model' ? (it.a.routed_by.provider === 'groq' ? 'ask.byGroq' : 'ask.byLocal') : it.a.routed_by.by === 'guard' ? 'ask.byGuard' : it.a.routed_by.model_error ? 'ask.byRulesFallback' : 'ask.byRules')}</p>}
              {it.a.facts.length > 0 && (it.saved ? <p className="small">{t('ask.saved', { id: it.saved })}</p> : <Button small icon={<FilePlus size={14} />} onClick={() => keep(i)}>{t('ask.keep')}</Button>)}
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

export function V5Findings({ caseId }: { caseId: string }) {
  useLang();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: [caseId, 'v5findings'], queryFn: () => v5Outcome.findings(caseId) });
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const dl = async (fmt: 'pdf' | 'xlsx') => { setBusy(fmt); try { await v5Outcome.report(caseId, fmt, getLang()); } finally { setBusy(''); } };
  return (
    <div>
      <PageHead title={t('fd.title')} sub={t('fd.sub')} actions={<><Button icon={<Download size={16} />} disabled={!!busy} onClick={() => dl('xlsx')}>{t('fd.excel')}</Button>
        <Button kind="primary" className="main" icon={<Download size={16} />} disabled={!!busy} onClick={() => dl('pdf')}>{t('fd.pdf')}</Button></>} />
      {q.isLoading ? <Skeleton /> : q.error ? <ErrorState error={q.error} /> : !q.data?.length ? <Empty text={t('fd.none')} /> : (
        <ul className="list-ruled">{q.data.map((f) => (
          <li key={f.id} className="item" style={{ display: 'block' }}>
            <p><strong>{f.id}</strong> · {t(`fd.status.${f.status}` as 'fd.status.observation')} · <span data-data>{f.text}</span></p>
            {open === f.id ? <Check caseId={caseId} f={f} onDone={() => { setOpen(null); qc.invalidateQueries({ queryKey: [caseId, 'v5findings'] }); }} />
              : f.status === 'observation' ? <Button small onClick={() => setOpen(f.id)}>{t('fd.check')}</Button>
              : <p className="small muted">{t('fd.decided', { who: f.verified_by || '' })}</p>}
          </li>
        ))}</ul>
      )}
    </div>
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
