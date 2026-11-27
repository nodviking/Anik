// P1 Administration overview: plain status lines, anything needing action at the top.
import { Link } from 'react-router-dom';
import { admin, officerName } from '../lib/api';
import { Banner, Load, PageHead, Stats, useApi } from '../components/ui';
import { fmtBytes, fmtDate, fmtDateTime } from '../lib/format';

export default function AdminOverview() {
  const q = useApi(['admin'], () => admin.overview());
  return (
    <Load q={q}>{(d) => {
      const lines = [
        d.lastVerify ? `Audit chain ${d.lastVerify.ok ? 'intact' : 'broken'} at last check, ${fmtDateTime(d.lastVerify.at)}.` : 'Audit chain not yet verified.',
        d.lastBackup ? `Last backup ${fmtDateTime(d.lastBackup.at)}, verified.` : 'No backup yet.',
        d.failed ? `${d.failed} background job failed and can be retried.` : 'No failed jobs.',
        'AI service running in fallback mode: rule-based tool selection; answers still come only from tool output.',
      ];
      return (
        <>
          <PageHead eyebrow="Administration" title="Administration" sub="Status of users, storage, background jobs, AI service, audit chain and backups." />
          {d.adminLocked && <Banner link={{ label: 'Open verification', to: '/admin/audit/verify' }}>An audit chain break was found. Administrator changes are locked until reviewed.</Banner>}
          <section className="panel" style={{ marginBottom: 24 }}><ul className="list-ruled">{lines.map((l) => <li key={l} className="item">{l}</li>)}</ul></section>
          <Stats items={[{ v: d.active, l: 'active accounts', to: '/admin/users?status=active' }, { v: d.disabled, l: 'disabled accounts', to: '/admin/users?status=disabled' }, { v: d.failed, l: 'failed jobs', to: '/admin/system' }, { v: fmtBytes(d.storage), l: 'originals stored', to: '/admin/system' }]} />
          <div className="grid" style={{ marginTop: 24 }}>
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>Needs action</h2><ul className="list-ruled">
              {d.locked.map((o) => <li key={o.id} className="item"><Link to={`/admin/users/${o.id}`}>{o.name}</Link><span className="grow small">sign-in locked until {fmtDateTime(o.lockedUntil)}</span></li>)}
              {d.requests.map((m) => <li key={m.id} className="item"><span className="grow">{officerName(m.from)}: {m.subject}<div className="small muted">{m.body}</div></span><span className="small mono">{fmtDateTime(m.at)}</span></li>)}
              {d.retention.map((k) => <li key={k.id} className="item"><Link to="/admin/retention">{k.id}</Link><span className="grow small">retention ends {fmtDate(k.retentionDate)}</span></li>)}
              {!d.locked.length && !d.requests.length && !d.retention.length && <li className="item muted">Nothing needs action.</li>}
            </ul></section>
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>Settings</h2><ul className="list-ruled">{[['/admin/units', 'Unit details, letterhead, SOP targets'], ['/admin/units', 'Report templates and certificate template wording'], ['/admin/roles', 'Roles and permissions'], ['/admin/retention', 'Retention and deletion'], ['/admin/backups', 'Backups'], ['/admin/system', 'System health and AI evaluation']].map(([to, l]) => <li key={l} className="item"><Link to={to}>{l}</Link></li>)}</ul></section>
          </div>
        </>
      );
    }}</Load>
  );
}
