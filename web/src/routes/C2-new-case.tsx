// C2 New case: one card on the unit server. Case number (the next free one is suggested), title, FIR, police station,
// crime head, a short description and the team. Uploads open as soon as the case exists.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Field, PageHead } from '../components/ui';
import { useSession } from '../shells/session';
import { v5, v5Case } from '../lib/v5';
import { ApiError } from '../server/session';
import { send } from '../server/unit';
import { crimeLabel, t, useLang } from '../i18n';

const HEADS = ['Online financial fraud', 'Extortion', 'Sextortion', 'Identity theft', 'Other'];
const ROLES: [string, 'pg.c2.36' | 'pg.c2.37' | 'pg.c2.38'][] = [['Co-investigator', 'pg.c2.36'], ['Analyst', 'pg.c2.37'], ['Reviewer', 'pg.c2.38']];
interface Colleague { id: string; name: string; rank: string; roles: string[] }

export default function NewCase() {
  useLang();
  const nav = useNavigate();
  const qc = useQueryClient();
  const s = useSession()!;
  const next = useQuery({ queryKey: ['v5', 'next-id'], queryFn: () => v5Case.nextId() });
  const dir = useQuery({ queryKey: ['directory'], queryFn: async () => { const r = await send<Colleague[]>('/api/directory'); return r.ok ? r.data : []; } });
  const [f, setF] = useState({ id: '', title: '', fir: '', ps: '', crime_head: HEADS[0], description: '', ref: '', date: '', by: '' });
  const [team, setTeam] = useState<[string, string][]>([]);
  const [pick, setPick] = useState<[string, string]>(['', 'Co-investigator']);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (next.data && !f.id) setF((x) => ({ ...x, id: next.data.id })); }, [next.data, f.id]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const others = (dir.data || []).filter((o) => o.id !== s.officer.id && !team.some(([id]) => id === o.id) && o.roles.some((r) => ['IO', 'AN', 'RV'].includes(r)));

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{2,40}$/.test(f.id)) e.id = t('nc.idBad');
    if (!f.title.trim()) e.title = t('nc.titleNeeded');
    if (!f.fir.trim()) e.fir = t('nc.firNeeded');
    if (f.date && f.date > new Date().toISOString().slice(0, 10)) e.date = t('nc.dateFuture');
    if (/\d{9,}/.test(f.description.replace(/\D(?=\d)/g, ''))) e.description = t('pg.c2.31');
    setErrs(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await v5.createCase(f.id, f.title.trim(), [[s.officer.id, 'Lead IO'], ...team], { fir: f.fir.trim(), ps: f.ps.trim(), crime_head: f.crime_head, description: f.description.trim(), authority: { ref: f.ref.trim(), date: f.date, by: f.by.trim() } });
      await qc.invalidateQueries();
      nav(`/cases/${f.id}/evidence/upload`);
    } catch (x) {
      setErrs({ id: x instanceof ApiError && x.status === 409 ? t('nc.idTaken') : (x as Error).message });
    } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHead title={t('pg.c2.1')} sub={t('nc.sub')} />
      <section className="panel" style={{ maxWidth: 760 }}>
        <div className="grid2">
          <Field label={t('nc.id')} required error={errs.id} id="nc-id"><input id="nc-id" value={f.id} onChange={set('id')} data-data /></Field>
          <Field label={t('pg.c2.4')} required error={errs.fir} id="nc-fir"><input id="nc-fir" value={f.fir} onChange={set('fir')} placeholder="0142/2026" /></Field>
        </div>
        <Field label={t('pg.c2.2')} required error={errs.title} id="nc-title"><input id="nc-title" value={f.title} onChange={set('title')} placeholder={t('pg.c2.3')} /></Field>
        <div className="grid2">
          <Field label={t('pg.c2.5')} id="nc-ps"><input id="nc-ps" value={f.ps} onChange={set('ps')} /></Field>
          <Field label={t('pg.c2.6')} id="nc-head"><select id="nc-head" value={f.crime_head} onChange={set('crime_head')}>{HEADS.map((h) => <option key={h} value={h}>{crimeLabel(h)}</option>)}</select></Field>
        </div>
        <Field label={t('pg.c2.7')} help={t('pg.c2.8')} error={errs.description} id="nc-desc"><textarea id="nc-desc" rows={3} maxLength={2000} value={f.description} onChange={set('description')} /></Field>
        <h2 style={{ marginTop: 16 }}>{t('c2.s2')}</h2>
        <div className="grid2">
          <Field label={t('pg.c2.11')} id="nc-ref"><input id="nc-ref" value={f.ref} onChange={set('ref')} placeholder={t('pg.c2.12')} /></Field>
          <Field label={t('pg.c2.13')} error={errs.date} id="nc-date"><input id="nc-date" type="date" value={f.date} onChange={set('date')} /></Field>
        </div>
        <Field label={t('pg.c2.15')} id="nc-by"><input id="nc-by" value={f.by} onChange={set('by')} placeholder={t('pg.c2.16')} /></Field>
        <h2 style={{ marginTop: 16 }}>{t('c2.s3')}</h2>
        <ul className="list-ruled">
          <li className="item"><span className="grow">{s.officer.name}</span><span className="small muted">{t('nc.lead')}</span></li>
          {team.map(([id, role]) => (
            <li key={id} className="item"><span className="grow">{dir.data?.find((o) => o.id === id)?.name || id}</span>
              <span className="small muted">{t(ROLES.find((r) => r[0] === role)?.[1] || 'pg.c2.36')}</span>
              <Button small onClick={() => setTeam(team.filter((m) => m[0] !== id))}>{t('pg.c2.39')}</Button></li>
          ))}
        </ul>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <select aria-label={t('pg.c2.40')} value={pick[0]} onChange={(e) => setPick([e.target.value, pick[1]])}>
            <option value="">{t('pg.c2.40')}</option>{others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <select aria-label={t('pg.c2.25')} value={pick[1]} onChange={(e) => setPick([pick[0], e.target.value])}>{ROLES.map(([v, k]) => <option key={v} value={v}>{t(k)}</option>)}</select>
          <Button small disabled={!pick[0]} onClick={() => { setTeam([...team, pick]); setPick(['', pick[1]]); }}>{t('pg.c2.41')}</Button>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 20 }}>
          <Button kind="primary" disabled={busy} onClick={submit}>{t('pg.c2.30')}</Button>
        </div>
      </section>
    </div>
  );
}
