// B1 Home: StoreEnv hierarchy: Needs you hero (level 1), then customisable workspace cards with zero duplicate actions.
import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { openPalette } from '../shell/CommandPalette';
import { useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, ShieldAlert, Cpu, ArrowRight } from 'lucide-react';
import { home, security } from '../lib/api';
import { Load, useApi } from '../components/ui';
import { WidgetBoard, type Slot, type WidgetDef } from '../components/WidgetBoard';
import { CaseFolder } from '../components/CaseFolder';
import { fmtDate, fmtDateTime, fmtWhen, nowIst, relTime } from '../lib/format';
import { useLang } from '../i18n';
import { useSession } from '../shells/session';

function greeting() { const h = new Date(nowIst()).getUTCHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
const firstName = (n: string) => n.replace(/^(Insp|SI|HC|ACP|DSP|Sh|Dr)\.?\s+/, '').split(/\s+/)[0].replace(/\.$/, '');
type D = Awaited<ReturnType<typeof home.dashboard>>;

/** Level 1 (StoreEnv hero): the greeting on a dark card, with what needs the officer as the white action card beside it. */
function Hero({ d, name }: { d: D; name: string }) {
  const nav = useNavigate();
  const queue = [...d.attention].sort((a, b) => (a.due ?? a.at) - (b.due ?? b.at));
  const [first, ...rest] = queue;
  const quick: { k: string; t: string; s: string; go: () => void }[] = [
    ...rest.slice(0, 2).map((n) => ({ k: n.id, t: n.action, s: `${n.text.replace(/\.$/, '')} · ${n.caseId || 'Unit'}`, go: () => nav(n.href) })),
    { k: 'ask', t: 'Ask about a case', s: 'Questions in English, Hindi or Hinglish', go: () => nav('/cases?pick=ask') },
    { k: 'add', t: 'Add evidence', s: 'CDR, IPDR, tower dumps and images', go: () => nav('/cases?pick=upload') },
    { k: 'find', t: 'Find a number', s: 'Across every case you can open', go: () => openPalette() },
  ].slice(0, 4);
  return (
    <section className="hm-hero" data-level="1" aria-labelledby="hm-name">
      <div className="hm-hero-l">
        <span className="hm-hero-eb">{d.unitName || 'Your unit'}</span>
        <div>
          <p className="hm-hero-g">{greeting()},</p>
          <h1 id="hm-name" className="hm-hero-n">{name}<span className="stop">.</span></h1>
        </div>
      </div>
      <div className="hm-hero-r">
        <p className="hm-hero-status">{first ? `${queue.length} ${queue.length === 1 ? 'item needs' : 'items need'} you. ${first.text}` : 'Nothing is waiting on you. Every case is up to date.'}</p>
        <div className="hm-act">
          {first ? <button type="button" className="btn primary hm-act-cta" onClick={() => nav(first.href)}>{first.action}<ArrowRight size={18} aria-hidden="true" /></button>
            : <button type="button" className="btn primary hm-act-cta" onClick={() => nav('/cases')}>Open cases<ArrowRight size={18} aria-hidden="true" /></button>}
          <ul>{quick.map((q) => <li key={q.k}><button type="button" className="hm-act-row" onClick={q.go}><span className="grow"><span className="hm-act-t">{q.t}</span><span className="hm-act-s">{q.s}</span></span><ArrowRight size={18} aria-hidden="true" /></button></li>)}</ul>
        </div>
      </div>
    </section>
  );
}

/** "Your numbers.": four counts, each opening its list; the one that needs action is the filled orange tile. */
function Numbers({ d }: { d: D }) {
  const tiles: { n: number; l: string; to: string; tone?: 'grey' | 'accent' }[] = [
    { n: d.openCases.length, l: d.openCases.length === 1 ? 'Open case you work on' : 'Open cases you work on', to: '/cases?f=mine' },
    { n: d.reqs.length, l: d.reqs.length === 1 ? 'Requisition awaiting reply' : 'Requisitions awaiting reply', to: '/requisitions' },
    { n: d.alerts.length, l: d.alerts.length === 1 ? 'Alert on your cases' : 'Alerts on your cases', to: '/inbox', tone: 'grey' },
    { n: d.attention.length, l: d.attention.length === 1 ? 'Item needs you' : 'Items need you', to: '/inbox?filter=unread', tone: 'accent' },
  ];
  return (
    <section className="hm-block" aria-labelledby="hm-nums">
      <div className="hm-block-h"><h2 id="hm-nums" className="hm-block-t">Your numbers<span className="stop">.</span></h2><span className="hm-meta">Today</span></div>
      <div className="hm-tiles">{tiles.map((x) => (
        <Link key={x.l} to={x.to} className={`hm-tile plain ${x.tone || ''}`}><span className="hm-tile-n">{x.n}</span><span className="hm-tile-l">{x.l}<ArrowRight size={18} aria-hidden="true" /></span></Link>
      ))}</div>
    </section>
  );
}

function SecurityCard() {
  const q = useApi(['security'], () => security.status());
  if (!q.data) return <p className="wquiet">Checking the controls.</p>;
  const d = q.data;
  const ok = d.failing.length === 0;
  return (
    <div className={`hm-sec ${ok ? '' : 'bad'}`}>
      {ok ? <ShieldCheck size={24} aria-hidden="true" /> : <ShieldAlert size={24} aria-hidden="true" />}
      <div>
        <p className="wline"><strong>{ok ? (d.unknown.length ? 'Checked controls passing' : 'All controls passing') : `Failing: ${d.failing.join(', ')}`}</strong></p>
        <p className="wquiet">{d.verifiedAt ? `Originals and audit chain verified ${fmtWhen(d.verifiedAt)}.` : `Not yet verified this session: ${d.unknown.join(', ') || 'none'}.`}</p>
      </div>
    </div>
  );
}

function AiCard() {
  const q = useApi(['security'], () => security.status());
  const ai = q.data?.ai;
  if (!ai) return <p className="wquiet">Checking the local model.</p>;
  return (
    <div className="hm-sec">
      <Cpu size={24} aria-hidden="true" />
      <div>
        <p className="wline"><strong>{ai.groq ? `Groq ${ai.ready ? 'connected' : 'key missing'}` : ai.ready ? `Local model ${ai.model === 'qwen3:8b' ? 'Qwen3 8B' : ai.model}, ready` : 'Local model not running'}</strong></p>
        <p className="wquiet">{ai.groq ? 'Questions go to Groq; case records stay on this machine. Switch back in Preferences.' : ai.ready ? `${ai.loaded ? 'Loaded' : 'Loads on the first question'}${ai.medianMs ? `; median answer ${(ai.medianMs / 1000).toFixed(1)} s` : ''}. Nothing leaves this machine.` : 'Ask uses the rule router meanwhile. Start Ollama and run: ollama pull qwen3:8b'}</p>
      </div>
    </div>
  );
}

export default function Dashboard() {
  useLang();
  const s = useSession();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useApi(['dashboard'], () => home.dashboard());
  useEffect(() => { document.title = 'Home · ANIK'; }, []);
  const set = (d: D, layout: Slot[]) => qc.setQueryData(['dashboard'], { ...d, layout });
  return (
    <Load q={q} lines={8}>{(d) => {
      const defs: WidgetDef[] = [
        { id: 'cases', label: 'My cases', to: '/cases', render: () => (
          d.folders.length === 0 ? <p className="wquiet">No active cases assigned yet.</p> : (
            <ul className="wfolders" tabIndex={0} aria-label="My case folders, scrollable" onClick={(e) => e.stopPropagation()}>
              {d.folders.map((f) => <li key={f.id}><CaseFolder f={f} /></li>)}
            </ul>
          )
        ) },
        { id: 'alerts', label: 'Alerts', render: () => d.alerts.length === 0 ? <p className="wquiet">No open alerts on your cases. Co-movement, handset changes and linked numbers appear here.</p> : (
          <ul className="wlist">{d.alerts.slice(0, 4).map((a) => <li key={a.id}><button type="button" className="plainbtn" onClick={() => nav(`/cases/${a.caseId}/analysis/${a.kind === 'handover' ? 'handover' : 'cotravel'}`)}><span className="trunc">{a.text}</span><span className="wquiet">{a.caseId} · {relTime(a.at)}</span></button></li>)}</ul>
        ) },
        { id: 'continue', label: 'Continue', render: () => {
          const items = d.recents.length ? d.recents.slice(0, 4).map((r) => ({ k: r.href, t: r.label, sub: r.caseId, at: r.at, href: r.href })) : d.openCases.slice(0, 4).map(({ c, last, next }) => ({ k: c.id, t: c.title, sub: `Next: ${next}`, at: last, href: `/cases/${c.id}` }));
          return items.length === 0 ? <p className="wquiet">Answers, boards and reports you open appear here.</p> : (
            <ul className="wlist">{items.map((r) => <li key={r.k}><button type="button" className="plainbtn" onClick={() => nav(r.href)} title={fmtDateTime(r.at)}><span className="trunc">{r.t}</span><span className="wquiet">{r.sub} · {relTime(r.at)}</span></button></li>)}</ul>
          );
        } },
        { id: 'security', label: 'Security status', to: '/security', render: () => <SecurityCard /> },
        { id: 'ai', label: 'AI status', render: () => <AiCard /> },
        ...(d.pulse ? [{ id: 'pulse', label: 'Unit pulse', to: '/supervision', render: () => (
          <div className="wpulse">
            <div><p className="wquiet">By stage</p><ul className="wpairs">{d.pulse!.stages.map(([k, n]) => <li key={k}><span>{k}</span><strong>{n}</strong></li>)}</ul></div>
            <div><p className="wquiet">Open, by severity</p><ul className="wpairs">{d.pulse!.severity.map(([k, n]) => <li key={k}><span>{k}</span><strong>{n}</strong></li>)}</ul></div>
          </div>
        ) } as WidgetDef] : []),
      ];
      return (
        <>
          <div className="hm-top"><span className="eyebrow" style={{ margin: 0 }}>{fmtDate(nowIst())}</span></div>
          <Hero d={d} name={s ? firstName(s.officer.name) : ''} />
          <Numbers d={d} />
          <WidgetBoard name="Home" heading={<>Your workspace<span className="stop">.</span></>} defs={defs} layout={d.layout as Slot[]} onSave={async (l) => { await home.saveLayout(l); set(d, l); }} onReset={async () => { const l = await home.resetLayout(); set(d, l as Slot[]); return l as Slot[]; }} />
        </>
      );
    }}</Load>
  );
}
