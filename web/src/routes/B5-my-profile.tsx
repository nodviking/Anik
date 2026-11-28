// B5 My profile
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { me } from '../lib/api';
import { Button, Dialog, Field, KV, Load, PageHead, Status, useApi } from '../components/ui';
import { t, useLang } from '../i18n';

export default function MyProfile() {
  useLang();
  const q = useApi(['profile'], () => me.profile());
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title={t('pg.b5.1')} sub={t('pg.b5.2')} actions={<Button kind="primary" onClick={() => setOpen(true)}>{t('pg.b5.6')}</Button>} />
        <div className="grid">
          <section className="span-6 panel"><h2 style={{ marginBottom: 12 }}>{t('pg.b5.7')}</h2>
            <KV rows={[[t('b5.id'), <span className="mono">{d.officer.id}</span>], [t('b5.name'), <span data-data>{d.officer.name}</span>], [t('b5.rank'), <span data-data>{d.officer.rank}</span>], [t('b5.desig'), <span data-data>{d.officer.designation}</span>], [t('b5.phone'), <span className="mono">{d.officer.phone}</span>], [t('b5.sig'), <span style={{ whiteSpace: 'pre-line' }} data-data>{d.officer.signature}</span>]]} />
            <p className="small muted" style={{ marginTop: 8 }}>{t('pg.b5.8')}</p>
          </section>
          <section className="span-6 panel"><h2 style={{ marginBottom: 12 }}>{t('pg.b5.9')}</h2>
            <ul className="list-ruled">{d.units.map((u) => <li key={u.unitId} className="item"><div className="grow"><div className="t" data-data>{u.unit.name}</div><div className="small muted">{u.roles.map((r) => t(`roleName.${r}` as 'roleName.IO')).join(', ')}{u.readOnly ? ` · ${t('b5.ro')}` : ''}</div></div></li>)}</ul>
          </section>
          <section className="span-12 panel"><h2 style={{ marginBottom: 12 }}>{t('pg.b5.10')}</h2>
            <ul className="list-ruled">{d.memberships.map((m) => <li key={m.id} className="item"><span className="mono">{m.id}</span><Link to={`/cases/${m.id}`} className="grow" data-data>{m.title}</Link><span className="small" data-data>{m.role}</span><Status s={m.status} quiet={m.status !== 'Active'} /></li>)}</ul>
          </section>
        </div>
        {open && <Dialog title={t('pg.b5.3')} onClose={() => setOpen(false)} actions={sent ? <Button kind="primary" onClick={() => setOpen(false)}>{t('pg.b5.11')}</Button> : <><Button onClick={() => setOpen(false)}>{t('pg.b5.12')}</Button><Button kind="primary" disabled={!text.trim()} onClick={async () => { await me.requestChange(text); setSent(true); }}>{t('pg.b5.13')}</Button></>}>
          {sent ? <p>{t('pg.b5.14')}</p> : <Field label={t('pg.b5.4')} required id="rc" help={t('pg.b5.5')}><textarea id="rc" className="input" value={text} onChange={(e) => setText(e.target.value)} /></Field>}
        </Dialog>}
      </>
    )}</Load>
  );
}
