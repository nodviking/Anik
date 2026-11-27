// B1 Dashboard: a work queue, not a statistics wall. Maximum six panels, no charts.
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, FolderOpen, PlayCircle, BookOpen, Keyboard } from 'lucide-react';
import { home } from '../lib/api';
import { Button, Empty, LinkButton, Load, PageHead, Status, useApi } from '../components/ui';
import { fmtDate, fmtDateTime, nowIst, relTime } from '../lib/format';
import { t, useLang } from '../i18n';
import { useSession } from '../shells/session';

export default function Dashboard() {
  useLang();
  const s = useSession();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useApi(['dashboard'], () => home.dashboard());
  const canCreate = s?.roles.some((r) => r === 'IO' || r === 'SV');
  const d = new Date(nowIst());
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  return (
    <>
      <PageHead eyebrow={`${s?.officer.name} · ${fmtDate(nowIst())}`} title="Your work today" sub="What needs you, where you left off, and what is running in the background." actions={<>
        <LinkButton to="/cases" icon={<FolderOpen size={18} />}>{t('dash.openCase')}</LinkButton>
        {canCreate && <LinkButton kind="primary" to="/cases/new" icon={<Plus size={18} />}>{t('dash.newCase')}</LinkButton>}
      </>} />
      <Load q={q}>{(data) => (
        <div className="grid">
          <section className="span-8 panel enter" aria-labelledby="att">
            <div className="panel-head"><h2 id="att">{t('dash.attention')}</h2><span className="small muted">{data.attention.length} item{data.attention.length === 1 ? '' : 's'}</span></div>
            {data.attention.length === 0 ? <p>{t('dash.nothing')}</p> : (
              <ul className="list-ruled stagger">{data.attention.map((n) => (
                <li key={n.id} className="item" style={{ cursor: 'pointer' }} onClick={() => nav(n.href)}>
                  <div className="grow"><div className="t">{n.text}</div><div className="small muted">{n.caseId} · <span title={fmtDateTime(n.at)}>{relTime(n.at)}</span></div></div>
                  <span className="row" onClick={(e) => e.stopPropagation()}><Button small kind="text" onClick={async () => { await home.dismissAttention(n.id); qc.invalidateQueries({ queryKey: ['dashboard'] }); }}>Hide for today</Button><Button small kind="secondary" onClick={() => nav(n.href)}>{n.action}</Button></span>
                </li>
              ))}</ul>
            )}
          </section>
          <aside className="span-4 panel dark enter" aria-label="Date" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: 320 }}>
            <div className="row-between"><span className="label">Today, IST</span><span className="mono small muted">Cyber PS Jaipur</span></div>
            <div className="hero-date" style={{ fontSize: 120 }}>{String(d.getUTCDate()).padStart(2, '0')}<span style={{ color: '#d97b92' }}>.</span><div style={{ fontSize: 44, letterSpacing: '-0.04em', marginTop: 6 }}>{months[d.getUTCMonth()].charAt(0) + months[d.getUTCMonth()].slice(1).toLowerCase()} {d.getUTCFullYear()}</div></div>
            <div className="stats" style={{ marginTop: 16 }}>
              <Link to="/cases?status=active" className="plain"><div className="v">{data.openCases.length}</div><div className="l">open cases</div></Link>
              <Link to="/inbox?filter=unread" className="plain accent"><div className="v">{data.attention.length}</div><div className="l">need you</div></Link>
            </div>
          </aside>

          <section className="span-6 panel enter" aria-labelledby="cont">
            <div className="panel-head"><h2 id="cont">{data.firstDay ? 'Getting started' : t('dash.continue')}</h2></div>
            {data.firstDay ? (
              <ul className="list-ruled">
                <li className="item"><PlayCircle size={20} /><Link to="/help/first-day" className="grow">Watch the 4 minute introduction</Link></li>
                <li className="item"><BookOpen size={20} /><Link to="/cases/CR-2026-0142" className="grow">Open the sample training case CR-2026-0142</Link></li>
                <li className="item"><Keyboard size={20} /><Link to="/help/shortcuts" className="grow">Print the shortcuts sheet</Link></li>
              </ul>
            ) : data.recents.length === 0 ? <p className="muted">Places you work will appear here.</p> : (
              <ul className="list-ruled stagger">{data.recents.map((r) => (
                <li key={r.href} className="item" style={{ cursor: 'pointer' }} onClick={() => nav(r.href)}><div className="grow"><div className="t">{r.label}</div><div className="small muted">{r.caseId} · <span title={fmtDateTime(r.at)}>{relTime(r.at)}</span></div></div><Button small onClick={() => nav(r.href)}>Resume</Button></li>
              ))}</ul>
            )}
          </section>

          <section className="span-6 panel enter" aria-labelledby="mc">
            <div className="panel-head"><h2 id="mc">{t('dash.cases')}</h2><Link to="/cases" className="small">All cases</Link></div>
            {data.openCases.length === 0 ? <Empty text="You are not a member of any open case." /> : (
              <ul className="list-ruled stagger">{data.openCases.map(({ c, last, next }) => (
                <li key={c.id} className="item" style={{ cursor: 'pointer' }} onClick={() => nav(`/cases/${c.id}`)}>
                  <div className="grow"><div className="t"><span className="mono small muted">{c.id}</span> {c.title}</div><div className="small muted">Next: {next} · <span title={fmtDateTime(last)}>{relTime(last)}</span></div></div>
                  <Status s={c.status} quiet={c.status !== 'Active'} />
                </li>
              ))}</ul>
            )}
          </section>

          <section className="span-6 panel enter" aria-labelledby="jobs">
            <div className="panel-head"><h2 id="jobs">{t('dash.jobs')}</h2></div>
            {data.jobs.length === 0 ? <p className="muted">No imports or analyses running.</p> : (
              <ul className="list-ruled">{data.jobs.map((j) => (
                <li key={j.id} className="item"><div className="grow"><div className="t">{j.label}</div><div className="small muted">{j.caseId || 'Unit'} · {j.status === 'Failed' ? 'Failed. The administrator has been told.' : `${j.progress} percent done, about ${j.minutesLeft ?? 1} minute${j.minutesLeft === 1 ? '' : 's'} left`}</div></div><Status s={j.status} quiet /></li>
              ))}</ul>
            )}
          </section>

          <section className="span-6 panel enter" aria-labelledby="rq">
            <div className="panel-head"><h2 id="rq">{t('dash.reqs')}</h2><Link to="/requisitions?status=awaiting" className="small">All requisitions</Link></div>
            {data.reqs.length === 0 ? <p className="muted">No requisitions awaiting reply.</p> : (
              <ul className="list-ruled">{data.reqs.map(({ r, days }) => (
                <li key={r.id} className="item" style={{ cursor: 'pointer' }} onClick={() => nav(`/requisitions/${r.id}`)}><div className="grow"><div className="t"><span className="mono">{r.id}</span> {r.kind} to {r.recipient.split(',')[0]}</div><div className="small muted">{r.caseId} · due {fmtDate(r.due)}</div></div><strong className="small">{days < 0 ? `Overdue by ${-days} day${days === -1 ? '' : 's'}` : days === 0 ? 'Due today' : `${days} day${days === 1 ? '' : 's'} left`}</strong></li>
              ))}</ul>
            )}
          </section>
        </div>
      )}</Load>
    </>
  );
}
