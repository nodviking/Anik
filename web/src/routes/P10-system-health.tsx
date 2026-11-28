// P10 System health: disk, imports, the model, the audit chain and the last backup, as the unit server reports them.
import { useQuery } from '@tanstack/react-query';
import { Button, ErrorState, KV, PageHead, Skeleton, Status } from '../components/ui';
import { unitAdmin } from '../lib/v5';
import { fmtBytes, fmtDateTime, fromUnix } from '../lib/format';
import { t, useLang } from '../i18n';
import { useSession } from '../shells/session';

const at = (s: number | null | undefined) => (s ? fmtDateTime(fromUnix(s)) : t('sh.never'));

export default function SystemHealth() {
  useLang();
  const s = useSession();
  const q = useQuery({ queryKey: ['admin', 'health'], queryFn: unitAdmin.health, refetchInterval: 10000 });
  if (q.isLoading) return <Skeleton />;
  if (!q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const d = q.data, pct = Math.round((100 * d.disk.free) / d.disk.total);
  const r = d.backup?.restore;
  return (
    <div>
      <PageHead title={t('pg.p10.1')} sub={t('sh.sub')} />
      <div className="grid">
        <section className="span-6 panel"><h2>{t('sh.storage')}</h2><KV rows={[
          [t('sh.disk'), <span key="d" className={pct < 10 ? 'status warn' : ''}>{t('sh.diskFree', { free: fmtBytes(d.disk.free), total: fmtBytes(d.disk.total), pct })}</span>],
          [t('sh.imports'), t('sh.importsN', { w: d.imports.waiting, r: d.imports.reading, m: d.imports.needs_mapping, f: d.imports.failed })],
          [t('sh.imported'), String(d.imports.imported)],
          [t('sh.uptime'), t('sh.hours', { h: Math.floor(d.uptime_s / 3600) })],
        ]} /></section>
        <section className="span-6 panel"><h2>{t('sh.model')}</h2><KV rows={[
          [t('sh.modelWhere'), d.model.provider === 'groq' ? t('sh.groq') : t('sh.local')],
          [t('sh.modelState'), d.model.mode === 'model' ? <Status key="m" s={t('sh.modelUp', { m: d.model.model || '' })} /> : <Status key="m" s={t('sh.modelDown')} quiet />],
        ]} /></section>
        <section className="span-6 panel"><h2>{t('sh.audit')}</h2><KV rows={[
          [t('sh.chain'), d.audit.ok == null ? t('sh.notChecked') : d.audit.ok ? <Status key="a" s={t('sh.chainOk')} /> : <span key="a" className="status bad">{t('sh.chainBroken')}</span>],
          [t('sh.checkedAt'), at(d.audit.checked_at)],
        ]} />
          <div style={{ marginTop: 10 }}><Button small onClick={async () => { await unitAdmin.checkAudit(); await q.refetch(); }}>{t('sh.checkNow')}</Button></div>
        </section>
        <section className="span-6 panel"><h2>{t('sh.backup')}</h2><KV rows={[
          [t('sh.lastBackup'), d.backup ? `${at(d.backup.at)}, ${fmtBytes(d.backup.bytes)}` : t('sh.never')],
          [t('sh.lastRestore'), r ? (r.ok ? t('sh.restoreOk', { at: at(r.at) }) : t('sh.restoreBad', { at: at(r.at) })) : t('sh.never')],
          [t('sh.nightly'), at(d.nightly?.at)],
        ]} />
          {s?.roles.includes('AD') && <div style={{ marginTop: 10 }}><a href="/admin/backups">{t('sh.openBackups')}</a></div>}
        </section>
      </div>
    </div>
  );
}
