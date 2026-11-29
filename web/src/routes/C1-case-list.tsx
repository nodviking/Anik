// C1 Cases: the cases this officer may open, from the unit server. Pills choose all, mine or needing action; a search
// box filters by title, number or FIR. Each row opens the case workspace.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Empty, ErrorState, PageHead, Skeleton } from '../components/ui';
import { SevChip } from '../shells/Shells';
import { v5Cases } from '../lib/v5';
import { officerName } from '../lib/api';
import { fmtDateTime, fromUnix } from '../lib/format';
import { crimeLabel, fmtNum, t, useLang } from '../i18n';
import { useSession } from '../shells/session';

export default function CaseList() {
  useLang();
  const s = useSession();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [text, setText] = useState(sp.get('q') || '');
  const q = useQuery({ queryKey: ['v5cases'], queryFn: v5Cases.list });
  useEffect(() => { document.title = `${t('nav.cases')} · ANIK`; }, []);
  const show = sp.get('show') || 'all';
  if (q.isLoading) return <Skeleton />;
  if (!q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const all = q.data.cases;
  const needs = (c: (typeof all)[number]) => c.waiting > 0 || c.observations > 0;
  const words = text.trim().toLowerCase();
  const rows = all.filter((c) => (show === 'mine' ? c.mine : show === 'action' ? needs(c) : true))
    .filter((c) => !words || [c.title, c.id, c.fir || ''].some((x) => x.toLowerCase().includes(words)));
  const canOpen = s?.roles.some((r) => r === 'IO' || r === 'SV');
  const pill = (k: string, label: string, n: number) => (
    <button type="button" className={`pill ${show === k ? 'on' : ''}`} aria-pressed={show === k} onClick={() => { const x = new URLSearchParams(sp); if (k === 'all') x.delete('show'); else x.set('show', k); setSp(x); }}>{label} <span className="n">{n}</span></button>
  );
  return (
    <div>
      <PageHead title={t('nav.cases')} sub={t('cl.sub')} actions={canOpen && <button type="button" className="btn primary" onClick={() => nav('/cases/new')}><Plus size={16} />{t('nav.newCase')}</button>} />
      <div className="row" style={{ gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <nav className="pills" aria-label={t('cl.which')}>{pill('all', t('cl.all'), all.length)}{pill('mine', t('cl.mine'), all.filter((c) => c.mine).length)}{pill('action', t('cl.action'), all.filter(needs).length)}</nav>
        <input className="input" style={{ maxWidth: 340 }} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('cl.search')} aria-label={t('cl.search')} />
      </div>
      {!rows.length ? <Empty text={all.length ? t('cl.noneMatch') : t('cl.none')} /> : (
        <div className="tablewrap"><table>
          <thead><tr><th>{t('cl.case')}</th><th>{t('cl.head')}</th><th className="num">{t('cl.files')}</th><th className="num">{t('cl.records')}</th><th className="num">{t('cl.toCheck')}</th><th>{t('cl.lead')}</th><th>{t('cl.last')}</th></tr></thead>
          <tbody>{rows.map((c) => (
            <tr key={c.id} className="clickable" onClick={() => nav(`/cases/${c.id}`)}>
              <td><Link to={`/cases/${c.id}`} className="plain"><strong data-data>{c.title}</strong></Link><div className="tiny muted"><span className="mono">{c.id}</span>{c.fir ? ` · FIR ${c.fir}` : ''} {c.severity && <SevChip s={c.severity} />}</div></td>
              <td className="small">{c.crime_head ? crimeLabel(c.crime_head) : ''}</td>
              <td className="num">{c.files}{c.waiting ? <span className="tiny status warn" style={{ marginLeft: 6 }}>{t('cl.waiting', { n: c.waiting })}</span> : null}</td>
              <td className="num">{fmtNum(c.rows)}</td>
              <td className="num">{c.observations}</td>
              <td className="small" data-data>{officerName(c.lead)}</td>
              <td className="small nowrap">{fmtDateTime(fromUnix(c.last_at))}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}
