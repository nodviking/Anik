// B8 Help centre
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { helpArticles, helpGlossary } from '../content/help5';
import { Button, Dialog, Field, PageHead } from '../components/ui';
import { me } from '../lib/api';
import { startWalkthrough } from '../components/Saathi';
import { t, useLang } from '../i18n';

export default function HelpCentre() {
  useLang();
  const [sp, setSp] = useSearchParams();
  const q = (sp.get('q') || '').toLowerCase();
  const [contact, setContact] = useState(false);
  const arts = helpArticles().filter((a) => !q || a.title.toLowerCase().includes(q) || a.id.includes(q) || a.steps.some((s) => s.p.toLowerCase().includes(q)));
  const gl = helpGlossary().filter(([t, d]) => !q || t.toLowerCase().includes(q) || d.toLowerCase().includes(q));
  const groups = [...new Set(arts.map((a) => a.group))];
  return (
    <>
      <PageHead title={t('pg.b8.1')} sub={t('pg.b8.2')} actions={<><Button onClick={() => startWalkthrough()}>{t('pg.b8.9')}</Button><Button kind="primary" onClick={() => setContact(true)}>{t('pg.b8.10')}</Button></>} />
      <input className="input big" style={{ maxWidth: 560, marginBottom: 24 }} aria-label={t('pg.b8.3')} placeholder={t('pg.b8.4')} value={sp.get('q') || ''} onChange={(e) => setSp(e.target.value ? { q: e.target.value } : {})} />
      <div className="grid">
        <div className="span-8 stack">
          {groups.map((g) => <section key={g} className="panel enter"><h2 style={{ marginBottom: 8 }}>{g}</h2><ul className="list-ruled">{arts.filter((a) => a.group === g).map((a) => <li key={a.id} className="item"><Link to={`/help/${a.id}`} className="grow">{a.title}</Link><span className="small muted">{t('b8.steps', { n: a.steps.length })}</span></li>)}</ul></section>)}
          {!arts.length && <p>{t('b8.none', { q })}</p>}
        </div>
        <aside className="span-4 stack">
          <section className="panel"><h2 style={{ marginBottom: 8 }}>{t('pg.b8.11')}</h2><dl>{gl.map(([t, d]) => <div key={t} style={{ marginBottom: 8 }}><dt style={{ fontWeight: 600 }}>{t}</dt><dd style={{ margin: 0 }} className="small">{d}</dd></div>)}</dl></section>
          <section className="panel"><h2 style={{ marginBottom: 8 }}>{t('pg.b8.12')}</h2><p>{t('pg.b8.13')}<br /><span className="mono">+91 141 2600 690</span></p><p>{t('pg.b8.14')}</p></section>
        </aside>
      </div>
      {contact && <ContactAdmin onClose={() => setContact(false)} />}
    </>
  );
}
function ContactAdmin({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState(''), [b, setB] = useState(''), [sent, setSent] = useState(false);
  return <Dialog title={t('pg.b8.5')} onClose={onClose} actions={sent ? <Button kind="primary" onClick={onClose}>{t('pg.b8.15')}</Button> : <><Button onClick={onClose}>{t('pg.b8.16')}</Button><Button kind="primary" disabled={!s.trim()} onClick={async () => { await me.messageAdmin(s, b, 'B8'); setSent(true); }}>{t('pg.b8.17')}</Button></>}>
    {sent ? <p>{t('pg.b8.18')}</p> : <><Field label={t('pg.b8.6')} required id="ms"><input id="ms" className="input" value={s} onChange={(e) => setS(e.target.value)} /></Field><Field label={t('pg.b8.7')} id="mb" help={t('pg.b8.8')}><textarea id="mb" className="input" value={b} onChange={(e) => setB(e.target.value)} /></Field></>}
  </Dialog>;
}
