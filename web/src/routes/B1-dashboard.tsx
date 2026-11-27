// B1 Home: a customisable board for the officer. Level 1 is "Needs you": the top three items, each with one action.
// Then the officer's case folders, replies due, alerts across their cases, where they left off, and for
// supervisors the unit pulse. The layout is kept per officer.
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { home } from '../lib/api';
import { Button, LinkButton, Load, PageHead, useApi } from '../components/ui';
import { WidgetBoard, type Slot, type WidgetDef } from '../components/WidgetBoard';
import { CaseFolder } from '../components/CaseFolder';
import { fmtDate, fmtDateTime, nowIst, relTime } from '../lib/format';
import { useLang } from '../i18n';
import { useSession } from '../shells/session';

function greeting() { const h = new Date(nowIst()).getUTCHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
const firstName = (n: string) => n.replace(/^(Insp|SI|HC|ACP|DSP|Sh|Dr)\.?\s+/, '').split(/\s+/)[0].replace(/\.$/, '');
type D = Awaited<ReturnType<typeof home.dashboard>>;

const EmptyOne = ({ text, to, label }: { text: string; to: string; label: string }) => (
  <div className="wempty"><p className="wquiet">{text}</p><LinkButton small to={to}>{label}</LinkButton></div>
);

export default function Dashboard() {
  useLang();
  const s = useSession();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useApi(['dashboard'], () => home.dashboard());
  const set = (d: D, layout: Slot[]) => qc.setQueryData(['dashboard'], { ...d, layout });
  return (
    <>
      <PageHead eyebrow={fmtDate(nowIst())} title={`${greeting()}, ${s ? firstName(s.officer.name) : ''}.`} sub="What needs you first, then where you left off." />
      <Load q={q} lines={8}>{(d) => {
        const queue = [...d.attention].sort((a, b) => (a.due ?? a.at) - (b.due ?? b.at));
        const defs: WidgetDef[] = [
          { id: 'needs', label: 'Needs you', render: (size) => queue.length === 0 ? <EmptyOne text="Nothing needs you right now." to="/cases" label="Open cases" /> : (
            <>
              <ul className="wlist">{queue.slice(0, size === 'T' ? 3 : 1).map((n, i) => (
                <li key={n.id} className={i === 0 ? 'wtop' : ''}><span className="grow"><span className={i === 0 ? 'wline' : 'trunc'}>{n.text}</span><span className="wquiet">{n.caseId || 'Unit'} · {n.due ? `due ${fmtDate(n.due)}` : relTime(n.at)}</span></span>
                  <Button small kind={i === 0 ? 'primary' : 'secondary'} onClick={() => nav(n.href)}>{n.action}</Button></li>
              ))}</ul>
              <LinkButton small kind="text" to="/inbox?filter=unread">{queue.length > (size === 'T' ? 3 : 1) ? `${queue.length - (size === 'T' ? 3 : 1)} more in the inbox` : 'Open inbox'}</LinkButton>
            </>
          ) },
          { id: 'cases', label: 'My cases', render: () => d.folders.length === 0 ? <EmptyOne text="You are not on any open case." to="/cases/new" label="New case" /> : (
            <ul className="wfolders" tabIndex={0} aria-label="My case folders, scrollable">{d.folders.slice(0, 4).map((f) => <li key={f.id}><CaseFolder f={f} /></li>)}</ul>
          ) },
          { id: 'replies', label: 'Replies due', to: '/requisitions?status=awaiting', render: () => d.reqs.length === 0 ? <EmptyOne text="No replies awaited." to="/requisitions" label="Requisitions" /> : (
            <>
              <p className="wfig"><span className="n">{d.reqs.filter((r) => r.days <= 7).length}</span><span className="u">this week</span></p>
              <ul className="wlist">{d.reqs.slice(0, 3).map(({ r, days }) => <li key={r.id}><span className="grow trunc">{r.recipient}, {r.kind}</span><span className={days < 0 ? 'wover' : 'wquiet'}>{days < 0 ? `${-days} days overdue` : `due in ${days} days`}</span></li>)}</ul>
            </>
          ) },
          { id: 'alerts', label: 'Alerts', render: () => d.alerts.length === 0 ? <p className="wquiet">No open alerts on your cases.</p> : (
            <ul className="wlist">{d.alerts.slice(0, 3).map((a) => <li key={a.id}><button type="button" className="plainbtn" onClick={() => nav(`/cases/${a.caseId}/analysis/${a.kind === 'handover' ? 'handover' : 'cotravel'}`)}><span className="trunc">{a.text}</span><span className="wquiet">{a.caseId} · {relTime(a.at)}</span></button></li>)}</ul>
          ) },
          { id: 'continue', label: 'Continue', render: () => {
            const items = d.recents.length ? d.recents.slice(0, 4).map((r) => ({ k: r.href, t: r.label, sub: r.caseId, at: r.at, href: r.href })) : d.openCases.slice(0, 4).map(({ c, last, next }) => ({ k: c.id, t: c.title, sub: `Next: ${next}`, at: last, href: `/cases/${c.id}` }));
            return items.length === 0 ? <p className="wquiet">Places you work will appear here.</p> : (
              <ul className="wlist">{items.map((r) => <li key={r.k}><button type="button" className="plainbtn" onClick={() => nav(r.href)} title={fmtDateTime(r.at)}><span className="trunc">{r.t}</span><span className="wquiet">{r.sub} · {relTime(r.at)}</span></button></li>)}</ul>
            );
          } },
          ...(d.pulse ? [{ id: 'pulse', label: 'Unit pulse', to: '/supervision', render: () => (
            <div className="wpulse">
              <div><p className="wquiet">By stage</p><ul className="wpairs">{d.pulse!.stages.map(([k, n]) => <li key={k}><span>{k}</span><strong>{n}</strong></li>)}</ul></div>
              <div><p className="wquiet">Open, by severity</p><ul className="wpairs">{d.pulse!.severity.map(([k, n]) => <li key={k}><span>{k}</span><strong>{n}</strong></li>)}</ul></div>
            </div>
          ) } as WidgetDef] : []),
        ];
        return <WidgetBoard name="Home" defs={defs} layout={d.layout as Slot[]} onSave={async (l) => { await home.saveLayout(l); set(d, l); }} onReset={async () => { const l = await home.resetLayout(); set(d, l as Slot[]); return l as Slot[]; }} />;
      }}</Load>
    </>
  );
}
