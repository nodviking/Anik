// B1 Home. Hero: Needs you, the most urgent item large with its one action and the next two beside it. Then the
// officer's case folders, alerts and where they left off, and the security and AI status. Rows below the hero are a
// customisable board; the layout is kept per officer.
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, ShieldAlert, Cpu } from 'lucide-react';
import { home, security } from '../lib/api';
import { Button, LinkButton, Load, PageHead, useApi } from '../components/ui';
import { WidgetBoard, type Slot, type WidgetDef } from '../components/WidgetBoard';
import { CaseFolder, NewCaseFolder } from '../components/CaseFolder';
import { fmtDate, fmtDateTime, fmtWhen, nowIst, relTime } from '../lib/format';
import { useLang } from '../i18n';
import { useSession } from '../shells/session';

function greeting() { const h = new Date(nowIst()).getUTCHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
const firstName = (n: string) => n.replace(/^(Insp|SI|HC|ACP|DSP|Sh|Dr)\.?\s+/, '').split(/\s+/)[0].replace(/\.$/, '');
type D = Awaited<ReturnType<typeof home.dashboard>>;

function NeedsYou({ d }: { d: D }) {
  const nav = useNavigate();
  const queue = [...d.attention].sort((a, b) => (a.due ?? a.at) - (b.due ?? b.at));
  const [first, ...rest] = queue;
  return (
    <section className="hm-needs" data-level="1" aria-labelledby="ny">
      <div className="hm-main">
        <span className="eyebrow" id="ny" style={{ margin: 0 }}>Needs you</span>
        {first ? <>
          <p className="hm-main-t">{first.text}</p>
          <p className="hm-main-s">{first.caseId || 'Unit'} · {first.due ? `due ${fmtDate(first.due)}` : relTime(first.at)}</p>
          <div className="row" style={{ marginTop: 'auto' }}><Button kind="primary" onClick={() => nav(first.href)}>{first.action}</Button>{queue.length > 3 && <LinkButton kind="text" to="/inbox?filter=unread">{queue.length - 3} more in the inbox</LinkButton>}</div>
        </> : <><p className="hm-main-t">Nothing needs you right now.</p><div className="row" style={{ marginTop: 'auto' }}><LinkButton to="/cases">Open cases</LinkButton></div></>}
      </div>
      <div className="hm-side">
        {rest.slice(0, 2).map((n) => (
          <button key={n.id} type="button" className="hm-small plain" onClick={() => nav(n.href)}>
            <span className="hm-small-t">{n.text}</span>
            <span className="hm-small-s">{n.caseId || 'Unit'} · {n.due ? `due ${fmtDate(n.due)}` : relTime(n.at)}</span>
            <span className="hm-small-a">{n.action}</span>
          </button>
        ))}
        {rest.length === 0 && <div className="hm-small" style={{ cursor: 'default' }}><span className="hm-small-s">No other items.</span></div>}
      </div>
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
      {ok ? <ShieldCheck size={30} aria-hidden="true" /> : <ShieldAlert size={30} aria-hidden="true" />}
      <div><p className="wline"><strong>{ok ? (d.unknown.length ? 'Checked controls passing' : 'All controls passing') : `Failing: ${d.failing.join(', ')}`}</strong></p>
        <p className="wquiet">{d.verifiedAt ? `Originals and audit chain verified ${fmtWhen(d.verifiedAt)}.` : `Not yet verified this session: ${d.unknown.join(', ') || 'none'}.`}</p></div>
    </div>
  );
}
function AiCard() {
  const q = useApi(['security'], () => security.status());
  const ai = q.data?.ai;
  if (!ai) return <p className="wquiet">Checking the local model.</p>;
  return (
    <div className="hm-sec">
      <Cpu size={30} aria-hidden="true" />
      <div><p className="wline"><strong>{ai.ready ? `Local model ${ai.model === 'qwen3:8b' ? 'Qwen3 8B' : ai.model}, ready` : 'Local model not running'}</strong></p>
        <p className="wquiet">{ai.ready ? `${ai.loaded ? 'Loaded' : 'Loads on the first question'}${ai.medianMs ? `; median answer ${(ai.medianMs / 1000).toFixed(1)} s` : ''}. Nothing leaves this machine.` : 'Ask uses the rule router meanwhile. Start Ollama and run: ollama pull qwen3:8b'}</p></div>
    </div>
  );
}

export default function Dashboard() {
  useLang();
  const s = useSession();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useApi(['dashboard'], () => home.dashboard());
  const set = (d: D, layout: Slot[]) => qc.setQueryData(['dashboard'], { ...d, layout });
  return (
    <Load q={q} lines={8}>{(d) => {
      const defs: WidgetDef[] = [
        { id: 'cases', label: 'My cases', render: () => (
          <ul className="wfolders" tabIndex={0} aria-label="My case folders, scrollable">
            {d.folders.map((f) => <li key={f.id}><CaseFolder f={f} /></li>)}
            {s?.roles.some((r) => r === 'IO' || r === 'SV') && <li><NewCaseFolder /></li>}
          </ul>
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
          <PageHead eyebrow={fmtDate(nowIst())} title={`${greeting()}, ${s ? firstName(s.officer.name) : ''}.`} sub={d.unitName || 'What needs you first, then where you left off.'} />
          <NeedsYou d={d} />
          <WidgetBoard name="Home" defs={defs} layout={d.layout as Slot[]} onSave={async (l) => { await home.saveLayout(l); set(d, l); }} onReset={async () => { const l = await home.resetLayout(); set(d, l as Slot[]); return l as Slot[]; }} />
        </>
      );
    }}</Load>
  );
}
