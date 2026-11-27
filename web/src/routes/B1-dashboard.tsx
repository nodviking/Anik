// B1 Home > Today: one queue of what needs the officer, sorted by due date, and where they left off.
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { home } from '../lib/api';
import { Button, Empty, Load, MoreMenu, PageHead, Stats, useApi } from '../components/ui';
import { fmtDate, fmtDateTime, nowIst, relTime } from '../lib/format';
import { useLang } from '../i18n';
import { useSession } from '../shells/session';

function greeting() { const h = new Date(nowIst()).getUTCHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
const firstName = (n: string) => n.replace(/^(Insp|SI|HC|ACP|DSP|Sh|Dr)\.?\s+/, '').split(/\s+/)[0].replace(/\.$/, '');

export default function Dashboard() {
  useLang();
  const s = useSession();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useApi(['dashboard'], () => home.dashboard());
  return (
    <>
      <PageHead eyebrow={`Today, ${fmtDate(nowIst())}`} title={`${greeting()}, ${s ? firstName(s.officer.name) : ''}.`} sub="What needs you first, then where you left off." />
      <Load q={q}>{(data) => {
        const week = data.reqs.filter((r) => r.days <= 7).length;
        const queue = [...data.attention].sort((a, b) => (a.due ?? a.at) - (b.due ?? b.at));
        return (
          <div className="stack">
            <Stats items={[
              { v: queue.length, l: 'Needs you', tone: 'dark', to: '/inbox?filter=unread' },
              { v: data.openCases.length, l: 'Open cases', to: '/cases?f=mine' },
              { v: week, l: 'Replies due this week', to: '/requisitions?status=awaiting' },
            ]} />
            <section className="panel" aria-labelledby="att">
              <div className="panel-head"><h2 id="att">Needs you</h2><span className="small muted">Sorted by due date</span></div>
              {queue.length === 0 ? <p className="muted">Nothing needs you right now.</p> : (
                <ul className="list-ruled">{queue.map((n) => (
                  <li key={n.id} className="item">
                    <div className="grow"><div className="t">{n.text}</div><div className="small muted">{n.caseId ? <span className="mono">{n.caseId}</span> : 'Unit'} · <span title={fmtDateTime(n.at)}>{relTime(n.at)}</span>{n.due ? ` · due ${fmtDate(n.due)}` : ''}</div></div>
                    <Button small kind="primary" onClick={() => nav(n.href)}>{n.action}</Button>
                    <MoreMenu items={[{ label: 'Hide for today', onClick: async () => { await home.dismissAttention(n.id); qc.invalidateQueries({ queryKey: ['dashboard'] }); } }]} />
                  </li>
                ))}</ul>
              )}
            </section>
            <section className="panel" aria-labelledby="cont">
              <div className="panel-head"><h2 id="cont">Continue where you left off</h2></div>
              {data.recents.length === 0 && data.openCases.length === 0 ? <Empty text="Places you work will appear here." /> : (
                <ul className="list-ruled">{(data.recents.length ? data.recents.slice(0, 4).map((r) => ({ k: r.href, t: r.label, sub: r.caseId, at: r.at, href: r.href })) : data.openCases.slice(0, 4).map(({ c, last, next }) => ({ k: c.id, t: c.title, sub: `${c.id} · Next: ${next}`, at: last, href: `/cases/${c.id}` }))).map((r) => (
                  <li key={r.k} className="item click" onClick={() => nav(r.href)}><div className="grow"><div className="t">{r.t}</div><div className="small muted"><span className="mono">{r.sub}</span> · {relTime(r.at)}</div></div><Button small onClick={() => nav(r.href)}>Resume</Button></li>
                ))}</ul>
              )}
            </section>
          </div>
        );
      }}</Load>
    </>
  );
}
