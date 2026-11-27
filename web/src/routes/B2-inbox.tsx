// B2 Inbox: two panes, one reason and one action per notification.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { inbox } from '../lib/api';
import { Button, Confirm, Empty, Load, PageHead, Tabs, useApi } from '../components/ui';
import { fmtDateTime, relTime } from '../lib/format';

const CATS = ['all', 'unread', 'Verification', 'Review', 'Case', 'Data', 'Requisition', 'Task', 'System'];
export default function Inbox() {
  const [sp, setSp] = useSearchParams();
  const filter = sp.get('filter') || 'all';
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useApi(['inbox', filter], () => inbox.list(filter));
  const [sel, setSel] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const list = q.data?.list || [];
  const cur = list.find((n) => n.id === sel);
  const open = async (id: string) => { setSel(id); await inbox.read(id); qc.invalidateQueries({ queryKey: ['inbox-count'] }); qc.invalidateQueries({ queryKey: ['inbox', filter] }); };
  useEffect(() => { if (!sel && list.length) { const first = list.find((n) => !n.read) || list[0]; open(first.id); } }, [list.length, filter]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      const i = list.findIndex((n) => n.id === sel);
      if (e.key === 'j' && list[i + 1]) open(list[i + 1].id);
      if (e.key === 'k' && i > 0) open(list[i - 1].id);
      if (e.key === 'Enter' && cur) { inbox.act(cur.id); nav(cur.href); }
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  });
  return (
    <>
      <PageHead eyebrow="Inbox" title="Inbox" sub="Every notification with its reason and one action. Kept for 180 days." actions={<><Link to="/account/preferences#notifications" className="btn plain">Notification settings</Link><Button disabled={!list.some((n) => !n.read)} onClick={() => setConfirm(true)}>Mark all as read</Button></>} />
      <Load q={q}>{(d) => (
        <>
          <Tabs active={filter} items={CATS.filter((c) => c === 'all' || c === 'unread' || d.counts[c]).map((c) => ({ key: c, label: c === 'all' ? 'All' : c === 'unread' ? 'Unread' : c, count: d.counts[c] || 0, to: `/inbox?filter=${c}` }))} />
          {d.list.length === 0 ? <Empty text="Your inbox is empty." action={<Link to="/account/preferences#notifications">Notification settings</Link>} /> : (
            <div className="splitlist">
              <div style={{ display: 'flex', flexDirection: 'column', borderRight: '1px solid var(--border)' }}><div className="l" role="list" style={{ borderRight: 0, flex: 1 }}>{d.list.map((n) => (
                <button key={n.id} role="listitem" className={`inboxrow ${n.read ? '' : 'unread'} ${sel === n.id ? 'sel' : ''}`} onClick={() => open(n.id)}>
                  <div className="t">{n.text.replace(/\+91\s?\d{5}\s?\d{5}/g, 'a number')}</div>
                  <div className="small muted">{n.caseId || n.category} · <span title={fmtDateTime(n.at)}>{relTime(n.at)}</span>{n.pinnedUntilResolved && ' · stays until resolved'}</div>
                </button>
              ))}</div><div className="foot"><span className="kbd">J</span> <span className="kbd">K</span> move · <span className="kbd">Enter</span> opens the action</div></div>
              <div className="r">
                {!cur ? <p className="muted">Choose a notification.</p> : (
                  <div className="enter stack">
                    <div className="eyebrow">{cur.category}{cur.caseId ? ` · ${cur.caseId}` : ''}</div>
                    <h2 style={{ fontSize: 20 }}>{cur.text}</h2>
                    <div className="small muted">{fmtDateTime(cur.at)}</div>
                    {cur.detail && <p>{cur.detail}</p>}
                    <div><Button kind="primary" className="main" onClick={() => { inbox.act(cur.id); nav(cur.href); }}>{cur.action}</Button></div>
                  </div>
                )}
              </div>
            </div>
          )}
          {confirm && <Confirm title={`Mark ${d.list.filter((n) => !n.read).length} visible notifications as read?`} body={<p>Items stay in the inbox. Verification requests stay pinned until they are resolved.</p>} action="Mark as read" onClose={() => setConfirm(false)} onConfirm={async () => { await inbox.markAll(d.list.map((n) => n.id)); qc.invalidateQueries(); }} />}
        </>
      )}</Load>
    </>
  );
}
