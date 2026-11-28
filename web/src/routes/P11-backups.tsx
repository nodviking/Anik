// P11 Backups: a copy of the state database every night at 01:30, kept two weeks, each one test-restored (it must
// open, pass SQLite's integrity check, hold an audit chain that verifies, and the originals must be unchanged).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Banner, Button, ErrorState, PageHead, Skeleton } from '../components/ui';
import { unitAdmin } from '../lib/v5';
import { fmtBytes, fmtDateTime, fromUnix } from '../lib/format';
import { t, useLang } from '../i18n';
import { useSession } from '../shells/session';

export default function Backups() {
  useLang();
  const s = useSession();
  const ad = !!s?.roles.includes('AD');
  const q = useQuery({ queryKey: ['admin', 'backups'], queryFn: unitAdmin.backups });
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (q.isLoading) return <Skeleton />;
  if (!q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const run = async (k: string, f: () => Promise<unknown>) => { setBusy(k); setErr(null); try { await f(); await q.refetch(); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); } };
  return (
    <div>
      <PageHead title={t('bk.title')} sub={t('bk.sub', { hour: q.data.hour, days: q.data.keep_days })}
        actions={ad && <Button kind="primary" disabled={!!busy} onClick={() => run('now', unitAdmin.backupNow)}>{busy === 'now' ? t('bk.working') : t('bk.now')}</Button>} />
      {err && <Banner>{err}</Banner>}
      {!q.data.list.length ? <p className="muted">{t('bk.none')}</p> : (
        <div className="tablewrap"><table>
          <thead><tr><th>{t('bk.when')}</th><th className="num">{t('bk.size')}</th><th className="num">{t('bk.originals')}</th><th>{t('bk.restore')}</th></tr></thead>
          <tbody>{q.data.list.map((b) => (
            <tr key={b.name}>
              <td className="nowrap">{fmtDateTime(fromUnix(b.at))}</td><td className="num">{fmtBytes(b.bytes)}</td><td className="num">{b.originals}</td>
              <td>{b.restore ? (b.restore.ok ? t('bk.passed', { at: fmtDateTime(fromUnix(b.restore.at)), n: b.restore.audit_events }) : t('bk.failed'))
                : ad ? <Button small disabled={!!busy} onClick={() => run(b.name, () => unitAdmin.testRestore(b.name))}>{busy === b.name ? t('bk.working') : t('bk.test')}</Button> : t('bk.notTested')}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}
