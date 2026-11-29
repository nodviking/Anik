// The conversation with Pratap, the same in the side panel and on the full page. Above the box: what Pratap is
// using (this page, rows on screen, items added or circled, what is carried from earlier), each removable.
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Circle, Square, MoveUpRight, X, Plus, History, BookOpen, Save } from 'lucide-react';
import { getLang, t, useLang } from '../i18n';
import { v5Case, v5Outcome } from '../lib/v5';
import { Answer } from './Answer';
import { pratapApi, type PAnswer } from './api';
import { caseOf, collect, flash, routeOf } from './pageContext';
import { pratap, usePratap, type Turn } from './store';
import { PratapAvatar } from './Avatar';

const SUGGEST: [RegExp, string[]][] = [
  [/\/records/, ['pr.s.records1', 'pr.s.records2', 'pr.s.page']],
  [/\/analysis\/location/, ['pr.s.map1', 'pr.s.map2', 'pr.s.page']],
  [/\/findings/, ['pr.s.find1', 'pr.s.find2', 'pr.s.page']],
  [/\/analysis/, ['pr.s.an1', 'pr.s.standout', 'pr.s.page']],
  [/\/evidence/, ['pr.s.ev1', 'pr.s.evIssues', 'pr.s.ev2']],
  [/\/(network|boards)/, ['pr.s.net1', 'pr.s.standout', 'pr.s.page']],
  [/^\/cases\/[^/]+$/, ['pr.s.standout', 'pr.s.ev1', 'pr.s.case1']],
  [/./, ['pr.s.page', 'pr.s.imei', 'pr.s.howEvidence']],
];

/** "You are on: Records, case CR-2026-0301, filter night 1" in plain words. */
export function usePlace(): string {
  const loc = useLocation();
  useLang();
  const r = routeOf(loc.pathname);
  const caseId = caseOf(loc.pathname);
  const sp = new URLSearchParams(loc.search);
  const f = ['number', 'night', 'tod', 'from', 'to', 'tower', 'operator'].filter((k) => sp.get(k)).map((k) => `${k} ${sp.get(k)}`);
  const page = r ? t(`pr.page.${r.id}` as never) : '';
  const name = page && !page.startsWith('pr.page.') ? page : r?.title || '';
  return [name, caseId ? t('pr.caseX', { id: caseId }) : '', f.length ? t('pr.filterX', { f: f.join(', ') }) : ''].filter(Boolean).join(', ');
}

function ModelLine() {
  const q = useQuery({ queryKey: ['unit-status'], queryFn: v5Case.status, refetchInterval: 30000 });
  useLang();
  if (!q.data) return null;
  const groq = q.data.ai === 'model' && q.data.model.provider === 'groq';
  return <span className={`pr-model ${groq ? 'groq' : ''}`}>{q.data.ai !== 'model' ? t('pr.modelRules') : groq ? t('pr.modelGroq') : t('pr.modelLocal')}</span>;
}

export function Chat({ full = false }: { full?: boolean }) {
  useLang();
  const loc = useLocation();
  const st = usePratap();
  const qc = useQueryClient();
  const caseId = caseOf(loc.pathname) || '';
  const conv = pratap.conv(caseId);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [kept, setKept] = useState<Record<number, string>>({});
  const [showConvs, setShowConvs] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const place = usePlace();
  const convs = useQuery({ queryKey: [caseId, 'pratap-convs'], queryFn: () => pratapApi.conversations(caseId), enabled: !!caseId && showConvs });
  const { chips } = collect(st.items, st.hiddenCtx);
  const last = conv.turns[conv.turns.length - 1]?.a;
  const carried = (last?.carried || []).filter((c) => !st.drop.includes(c.key));
  const marks = [...new Set(st.items.filter((x) => x.mark).map((x) => x.mark!))].map((n) => [n, st.items.filter((x) => x.mark === n)] as const);
  const single = st.items.filter((x) => !x.mark);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [conv.turns.length, busy]);
  useEffect(() => {
    const h = (e: Event) => { const v = (e as CustomEvent<string>).detail; if (v) void send(v); };
    window.addEventListener('anik:pratap-ask', h);
    return () => window.removeEventListener('anik:pratap-ask', h);
  });
  useEffect(() => { if (st.draft && !busy) { setQ(''); } }, [st.draft, busy]);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setBusy(true); setQ(''); setStep(0);
    pratap.set({ draft: '' });
    const timer = window.setInterval(() => setStep((s) => Math.min(2, s + 1)), 700);
    const turns: Turn[] = [...pratap.conv(caseId).turns, { q: question, at: Date.now() }];
    pratap.setConv(caseId, { id: pratap.conv(caseId).id, turns });
    const { ctx } = collect(pratap.get().items, pratap.get().hiddenCtx);
    try {
      const a: PAnswer = caseId ? await pratapApi.ask(caseId, question, pratap.conv(caseId).id, ctx, pratap.get().drop) : await pratapApi.explain(question, ctx);
      pratap.setConv(caseId, { id: a.conversation_id || pratap.conv(caseId).id, turns: turns.map((x, i) => (i === turns.length - 1 ? { ...x, a } : x)) });
      pratap.set({ drop: [] });
    } catch (e) {
      pratap.setConv(caseId, { id: pratap.conv(caseId).id, turns: turns.map((x, i) => (i === turns.length - 1 ? { ...x, err: (e as Error).message } : x)) });
    } finally {
      window.clearInterval(timer);
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  const keep = async (i: number) => {
    const it = conv.turns[i];
    if (!it?.a?.facts?.length) return;
    try {
      const f = await v5Outcome.save(caseId, it.q, it.a.facts.map((x) => ({ text: x.text, cite: { file_id: x.cite.file_id, file: x.cite.file || '', line: x.cite.line ?? 0 } })) as never);
      setKept((k) => ({ ...k, [i]: f.id }));
      qc.invalidateQueries({ queryKey: [caseId, 'v5findings'] });
    } catch { /* the error shows on the next try */ }
  };

  const openConv = async (id: string) => {
    const c = await pratapApi.conversation(caseId, id);
    pratap.setConv(caseId, { id: c.id, turns: c.turns.map((x) => ({ q: x.question, a: x.answer, at: 0 })) });
    setShowConvs(false);
  };

  const saveMarks = async () => {
    if (!caseId || note === null) return;
    await pratapApi.saveMarks(caseId, pratap.get().items, note, loc.pathname);
    setNote(null);
  };

  const sugg = (SUGGEST.find(([rx]) => rx.test(loc.pathname)) || SUGGEST[SUGGEST.length - 1])[1];
  const lang = getLang();
  const steps = [t('pr.step1'), t('pr.step2'), t('pr.step3')];
  return (
    <div className={`pr-chat ${full ? 'full' : ''}`}>
      <header className="pr-head">
        <PratapAvatar size={full ? 48 : 40} />
        <div className="grow">
          <h2 className="pr-name">{t('pr.name')}</h2>
          <p className="small pr-where" title={place}>{t('pr.youAreOn')} {place || t('pr.page.none')}</p>
          <ModelLine />
        </div>
        {caseId && <button type="button" className="iconbtn" aria-label={t('pr.history')} title={t('pr.history')} onClick={() => setShowConvs(!showConvs)}><History size={18} /></button>}
        <button type="button" className="iconbtn" aria-label={t('pr.newChat')} title={t('pr.newChat')} onClick={() => pratap.newChat(caseId)}><Plus size={18} /></button>
      </header>
      {showConvs && (
        <div className="pr-convs card">
          {convs.isLoading ? <p className="small muted">{t('pr.loading')}</p> : (convs.data || []).length === 0 ? <p className="small muted">{t('pr.noConvs')}</p> : (
            <ul>{(convs.data || []).map((c) => <li key={c.id}><button type="button" className="linkbtn" onClick={() => void openConv(c.id)}><span data-data>{c.title}</span></button> <span className="small muted">{t('pr.turnsN', { n: c.turns })}</span></li>)}</ul>
          )}
        </div>
      )}
      <div className="pr-thread" aria-live="polite">
        {conv.turns.length === 0 && (
          <div className="pr-hello">
            <p>{caseId ? t('pr.hello') : t('pr.helloNoCase')}</p>
            <div className="row pr-sugg">{sugg.map((k) => <button key={k} type="button" className="chip" onClick={() => void send(t(k as never))}>{t(k as never)}</button>)}</div>
          </div>
        )}
        {conv.turns.map((it, i) => (
          <section key={i} className="pr-turn">
            <p className="pr-q" data-data>{it.q}</p>
            <div className="pr-a">
              <PratapAvatar size={28} className="pr-a-av" />
              <div className="grow">
                {it.err ? <p className="banner" role="alert">{it.err}</p> : !it.a ? (
                  <ul className="pr-steps small" aria-live="polite">{steps.slice(0, step + 1).map((s) => <li key={s}>{s}</li>)}</ul>
                ) : <Answer a={it.a} caseId={caseId} onAsk={(x) => void send(x)} onKeep={caseId ? () => void keep(i) : undefined} kept={kept[i]} />}
              </div>
            </div>
          </section>
        ))}
        <div ref={endRef} />
      </div>
      <div className="pr-chips" aria-label={t('pr.using')}>
        {chips.map((c) => (
          <span key={c.key} className="chip pr-chip ctx">{c.key === 'visible' ? t('pr.chipVisible', { n: c.label }) : t('pr.chipPage', { f: c.label })}
            <button type="button" aria-label={t('pr.remove')} onClick={() => pratap.set({ hiddenCtx: [...st.hiddenCtx, c.key] })}><X size={12} /></button></span>
        ))}
        {marks.map(([n, its]) => (
          <span key={`m${n}`} className="chip pr-chip item">
            <button type="button" className="pr-chip-label" onClick={() => flash(its[0].ref)}>
              {t('pr.markChip', { m: n, n: its.length, what: its.every((x) => x.ref.startsWith('row:')) ? t('pr.records') : t('pr.items') })}
            </button>
            <button type="button" aria-label={t('pr.remove')} onClick={() => pratap.removeMark(n)}><X size={12} /></button></span>
        ))}
        {single.map((it) => (
          <span key={it.ref} className="chip pr-chip item">
            <button type="button" className="pr-chip-label" onClick={() => flash(it.ref)}><span data-data>{it.label || it.ref}</span></button>
            <button type="button" aria-label={t('pr.remove')} onClick={() => pratap.removeItem(it.ref)}><X size={12} /></button></span>
        ))}
        {carried.map((c) => (
          <span key={c.key} className="chip pr-chip carried">{t('pr.fromEarlier')} <span data-data>{c.label.replace(/^From earlier: /, '')}</span>
            <button type="button" aria-label={t('pr.remove')} onClick={() => pratap.set({ drop: [...st.drop, c.key] })}><X size={12} /></button></span>
        ))}
        {st.hiddenCtx.length > 0 && <button type="button" className="linkbtn small" onClick={() => pratap.set({ hiddenCtx: [] })}>{t('pr.restoreCtx')}</button>}
      </div>
      {note !== null && (
        <div className="pr-note-box">
          <label className="small" htmlFor="pr-note">{t('pr.noteLabel')}</label>
          <input id="pr-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
          <div className="row" style={{ gap: 8 }}><button type="button" className="btn small primary" onClick={() => void saveMarks()}>{t('pr.saveNote')}</button><button type="button" className="btn small" onClick={() => setNote(null)}>{t('pr.cancel')}</button></div>
        </div>
      )}
      <form className="pr-form" onSubmit={(e) => { e.preventDefault(); void send(q); }}>
        <div className="row pr-tools" role="toolbar" aria-label={t('pr.markTools')}>
          {(['circle', 'box', 'arrow'] as const).map((k) => (
            <button key={k} type="button" className={`iconbtn ${st.markMode === k ? 'on' : ''}`} aria-pressed={st.markMode === k} aria-label={t(`pr.mark.${k}` as never)} title={t(`pr.mark.${k}` as never)}
                    onClick={() => pratap.set({ markMode: st.markMode === k ? false : k })}>
              {k === 'circle' ? <Circle size={16} /> : k === 'box' ? <Square size={16} /> : <MoveUpRight size={16} />}
            </button>
          ))}
          <button type="button" className="btn small" onClick={() => void send(t('pr.s.page'))}><BookOpen size={14} aria-hidden="true" />{t('pr.explainPage')}</button>
          {caseId && st.items.length > 0 && <button type="button" className="btn small primary" onClick={() => void send(t('pr.s.whatIsThis'))}>{t('pr.askAbout')}</button>}
          {caseId && st.items.length > 0 && <button type="button" className="btn small" onClick={() => setNote('')}><Save size={14} aria-hidden="true" />{t('pr.saveMarks')}</button>}
        </div>
        <label className="sr-only" htmlFor="pr-q">{t('ask.label')}</label>
        <div className="row pr-inputrow">
          <textarea id="pr-q" ref={inputRef} className="input grow" rows={2} value={q} placeholder={t('pr.placeholder')} lang={lang}
                    onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(q); } }} />
          <button type="submit" className="btn primary" disabled={busy || !q.trim()}>{t('ask.send')}</button>
        </div>
      </form>
    </div>
  );
}
