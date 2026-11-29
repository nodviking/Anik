// N1 Cell towers: the unit's tower list (CSV or Excel). Positions on the map and in the analyses come from the
// records themselves first, then from this list; a tower in neither is shown as "position unknown".
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { Banner, Button, PageHead, Skeleton } from '../components/ui';
import { towerList, type TowerUpload } from '../lib/v5';
import { fmtDateTime, fromUnix } from '../lib/format';
import { officerName } from '../lib/api';
import { useSession } from '../shells/session';
import { fmtNum, t, useLang, type Key } from '../i18n';

const FIELDS: [string, Key, boolean][] = [['cell', 'tw.f.cell', true], ['lat', 'tw.f.lat', true], ['lon', 'tw.f.lon', true], ['azimuth', 'tw.f.azimuth', false], ['address', 'tw.f.address', false], ['operator', 'tw.f.operator', false]];
const SKIP: Record<string, Key> = { 'no cell ID': 'tw.s.nocell', 'position not readable': 'tw.s.badpos', 'position outside India': 'tw.s.outside' };

export default function CellTowers() {
  useLang();
  const s = useSession();
  const canEdit = !!s?.roles.some((r) => ['IO', 'SV', 'AD'].includes(r));
  const [q, setQ] = useState('');
  const list = useQuery({ queryKey: ['towers', q], queryFn: () => towerList.search(q) });
  const [up, setUp] = useState<TowerUpload | null>(null);
  const [map, setMap] = useState<Record<string, string | null>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const done = async (r: TowerUpload) => { setUp(r); if (r.needs_mapping) setMap(r.proposed); else await list.refetch(); };
  const choose = async (f: File | undefined) => { if (!f) return; setBusy(true); setErr(null); try { await done(await towerList.upload(f)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const m = list.data?.meta;
  return (
    <div>
      <PageHead title={t('tw.title')} sub={t('tw.sub')}
        actions={canEdit && <Button kind="primary" icon={<Upload size={16} />} disabled={busy} onClick={() => input.current?.click()}>{busy ? t('bk.working') : t('tw.import')}</Button>} />
      <input ref={input} type="file" hidden accept=".csv,.txt,.xlsx,.xls" aria-label={t('tw.import')} onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
      {err && <Banner>{err}</Banner>}
      {up && !up.needs_mapping && <Banner>{t('tw.done', { read: fmtNum(up.read), total: fmtNum(up.towers) })}{Object.entries(up.skipped).map(([k, n]) => ` ${t(SKIP[k] || 'tw.s.badpos', { n })}`).join('')}</Banner>}
      {up?.needs_mapping && (
        <section className="panel" style={{ marginBottom: 16 }}>
          <h2>{t('tw.mapTitle')}</h2>
          <p className="small muted">{t('tw.mapHelp')}</p>
          <div className="grid2">{FIELDS.map(([k, label, need]) => (
            <label key={k} className="small">{t(label)}{need ? ' *' : ''}
              <select className="input" value={map[k] || ''} onChange={(e) => setMap({ ...map, [k]: e.target.value || null })}>
                <option value="">{t('tw.none')}</option>{up.header.map((h) => <option key={h} value={h}>{h}</option>)}
              </select></label>
          ))}</div>
          <div className="tablewrap" style={{ marginTop: 12 }}><table><thead><tr>{up.header.map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{up.preview.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="small" data-data>{c}</td>)}</tr>)}</tbody></table></div>
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
            <Button onClick={() => setUp(null)}>{t('tw.cancel')}</Button>
            <Button kind="primary" disabled={busy || !map.cell || !map.lat || !map.lon} onClick={async () => { setBusy(true); setErr(null); try { await done(await towerList.map(up.token, map)); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } }}>{t('tw.importMapped')}</Button>
          </div>
        </section>
      )}
      <p className="small">{m?.towers ? t('tw.meta', { n: fmtNum(m.towers), source: m.source || '', at: fmtDateTime(fromUnix(m.at || 0)), by: officerName(m.by || '') }) : t('tw.empty')}</p>
      <input className="input" style={{ maxWidth: 360, margin: '8px 0' }} placeholder={t('tw.search')} aria-label={t('tw.search')} value={q} onChange={(e) => setQ(e.target.value)} />
      {list.isLoading ? <Skeleton /> : list.data && list.data.rows.length > 0 && (
        <div className="tablewrap"><table>
          <thead><tr><th>{t('tw.f.cell')}</th><th className="num">{t('tw.f.lat')}</th><th className="num">{t('tw.f.lon')}</th><th className="num">{t('tw.f.azimuth')}</th><th>{t('tw.f.address')}</th><th>{t('tw.f.operator')}</th></tr></thead>
          <tbody>{list.data.rows.map((r) => <tr key={r.cell}><td className="mono" data-data>{r.cell}</td><td className="num">{r.lat.toFixed(4)}</td><td className="num">{r.lon.toFixed(4)}</td>
            <td className="num">{r.azimuth ?? ''}</td><td className="small" data-data>{r.address || ''}</td><td className="small">{r.operator || ''}</td></tr>)}</tbody>
        </table></div>
      )}
      {list.data && list.data.total > list.data.rows.length && <p className="small muted">{t('tw.more', { n: fmtNum(list.data.rows.length), total: fmtNum(list.data.total) })}</p>}
    </div>
  );
}
