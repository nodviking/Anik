// B6 Sign-in and security
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { me, auth } from '../lib/api';
import { Button, Confirm, Dialog, Field, Load, PageHead, Saved, useApi, useSaved } from '../components/ui';
import { fmtDateTime } from '../lib/format';
import { t, useLang } from '../i18n';

export default function Security() {
  useLang();
  const q = useApi(['security'], () => me.sessions());
  const qc = useQueryClient();
  const [cur, setCur] = useState(''), [n1, setN1] = useState(''), [n2, setN2] = useState(''), [elsewhere, setElsewhere] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, flash] = useSaved();
  const [add, setAdd] = useState(false);
  const [rm, setRm] = useState<string | null>(null);
  const [endAll, setEndAll] = useState(false);
  const [reconfirm, setReconfirm] = useState(false);
  const checks = [[n1.length >= 12, t('b6.r1')], [n1 === n2 && !!n1, t('b6.r2')], [!!n1 && n1 !== cur, t('b6.r3')]] as const;
  const refresh = () => qc.invalidateQueries({ queryKey: ['security'] });
  const guard = (fn: () => void) => () => { if (q.data?.needsReconfirm && !reconfirm) { setReconfirm(true); return; } fn(); };
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title={t('pg.b6.1')} sub={t('pg.b6.2')} />
        <div className="grid">
          <section className="span-6 panel">
            <h2 style={{ marginBottom: 12 }}>{t('pg.b6.14')}<Saved show={saved} /></h2>
            <Field label={t('pg.b6.3')} id="cp"><input id="cp" type="password" className="input" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
            <Field label={t('pg.b6.4')} id="np"><input id="np" type="password" className="input" value={n1} onChange={(e) => setN1(e.target.value)} /></Field>
            <Field label={t('pg.b6.5')} id="np2" error={err}><input id="np2" type="password" className="input" value={n2} onChange={(e) => setN2(e.target.value)} /></Field>
            <ul className="small" style={{ paddingLeft: 18 }}>{checks.map(([ok, l]) => <li key={l} style={{ fontWeight: ok ? 600 : 400 }}>{ok ? t('b6.met') : t('b6.notYet')}{l}</li>)}<li>{t('pg.b6.15')}</li></ul>
            <label className="check"><input type="checkbox" checked={elsewhere} onChange={(e) => setElsewhere(e.target.checked)} />{t('pg.b6.16')}</label>
            <Button kind="primary" disabled={!checks.every((c) => c[0])} onClick={async () => { try { await me.changePassword(cur, n1, elsewhere); setCur(''); setN1(''); setN2(''); setErr(null); flash(); refresh(); } catch (e) { setErr((e as Error).message); } }}>{t('pg.b6.17')}</Button>
          </section>
          <section className="span-6 panel">
            <div className="panel-head"><h2>{t('pg.b6.18')}</h2><Button onClick={guard(() => setAdd(true))}>{t('pg.b6.19')}</Button></div>
            <ul className="list-ruled">{d.devices.map((x) => <li key={x.id} className="item"><div className="grow"><div className="t" data-data>{x.name}</div><div className="small muted">{x.kind === 'Security key' ? t('b6.key') : t('b6.app')} · {t('b6.added', { at: fmtDateTime(x.addedAt) })}{x.lastUsed ? ` · ${t('b6.used', { at: fmtDateTime(x.lastUsed) })}` : ''}</div></div><Button small kind="text" onClick={async () => { const nm = prompt(t('b6.newName'), x.name); if (nm) { await me.renameDevice(x.id, nm); refresh(); } }}>{t('pg.b6.20')}</Button><Button small disabled={d.devices.length <= 1} why={t('pg.b6.6')} onClick={guard(() => setRm(x.id))}>{t('pg.b6.21')}</Button></li>)}</ul>
            {d.devices.length <= 1 && <p className="why">{t('pg.b6.22')}</p>}
          </section>
          <section className="span-12 panel">
            <div className="panel-head"><h2>{t('pg.b6.23')}</h2><Button onClick={() => setEndAll(true)} disabled={d.list.length <= 1}>{t('pg.b6.24')}</Button></div>
            <ul className="list-ruled">{d.list.map((s) => <li key={s.id} className="item"><div className="grow"><div className="t"><span data-data>{s.computer}</span>{s.id === d.current && ` (${t('b6.thisPc')})`}</div><div className="small muted"><span data-data>{s.network}</span> · {t('b6.since', { at: fmtDateTime(s.createdAt) })} · {t('b6.lastAct', { at: fmtDateTime(s.lastSeen) })}</div></div>{s.id !== d.current && <Button small onClick={async () => { await me.endSession(s.id); refresh(); }}>{t('pg.b6.25')}</Button>}</li>)}</ul>
          </section>
        </div>
        {add && <AddDevice onClose={() => setAdd(false)} onDone={refresh} />}
        {rm && <Confirm title={t('pg.b6.7')} body={<p>{t('pg.b6.26')}</p>} action="Remove device" onClose={() => setRm(null)} onConfirm={async () => { await me.removeDevice(rm); refresh(); }} />}
        {endAll && <Confirm title={t('pg.b6.8')} body={<p>{t('pg.b6.27')}</p>} action="End other sessions" onClose={() => setEndAll(false)} onConfirm={async () => { await me.endOthers(); refresh(); }} />}
        {reconfirm && <Reconfirm onClose={() => setReconfirm(false)} />}
      </>
    )}</Load>
  );
}
function AddDevice({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<'Authenticator app' | 'Security key'>('Authenticator app');
  const [name, setName] = useState('');
  return <Dialog title={t('pg.b6.9')} onClose={onClose} actions={<><Button onClick={onClose}>{t('pg.b6.28')}</Button><Button kind="primary" onClick={async () => { await me.addDevice(kind, name); onDone(); onClose(); }}>{t('pg.b6.19')}</Button></>}>
    <div className="radio-cards">{(['Authenticator app', 'Security key'] as const).map((k) => <label key={k} className={kind === k ? 'on' : ''}><input type="radio" checked={kind === k} onChange={() => setKind(k)} />{k}</label>)}</div>
    {kind === 'Authenticator app' ? <div style={{ margin: '16px 0' }}><QrBlock /><p className="small muted">{t('pg.b6.29')}</p></div> : <p style={{ margin: '16px 0' }}>{t('pg.b6.30')}</p>}
    <Field label={t('pg.b6.10')} id="dn" help='For example "Personal phone".'><input id="dn" className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
  </Dialog>;
}
function QrBlock() {
  const cells = Array.from({ length: 21 * 21 }, (_, i) => ((i * 7919) % 13) < 6 || (i % 21 < 7 && Math.floor(i / 21) < 7));
  return <svg width="168" height="168" viewBox="0 0 21 21" role="img" aria-label={t('pg.b6.11')} style={{ border: '8px solid var(--surface)', background: 'var(--surface)' }}>{cells.map((on, i) => on ? <rect key={i} x={i % 21} y={Math.floor(i / 21)} width="1" height="1" fill="var(--ink)" /> : null)}</svg>;
}
function Reconfirm({ onClose }: { onClose: () => void }) {
  const [pw, setPw] = useState(''); const [err, setErr] = useState<string | null>(null);
  return <Dialog title={t('pg.b6.12')} onClose={onClose} actions={<><Button onClick={onClose}>{t('pg.b6.28')}</Button><Button kind="primary" onClick={async () => { try { await auth.unlock(pw); onClose(); } catch (e) { setErr((e as Error).message); } }}>{t('pg.b6.31')}</Button></>}>
    <p>{t('pg.b6.32')}</p>
    <Field label={t('pg.b6.13')} id="rp" error={err}><input id="rp" type="password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
  </Dialog>;
}
