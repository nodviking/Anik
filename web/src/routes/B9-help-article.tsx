// B9 Help article
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { helpArticles } from '../content/help5';
import { Button, PageHead, LinkButton } from '../components/ui';
import { me } from '../lib/api';
import { t, useLang } from '../i18n';

export default function HelpArticle() {
  useLang();
  const { articleId = '' } = useParams();
  const a = helpArticles().find((x) => x.id === articleId);
  const [fb, setFb] = useState<string | null>(null);
  if (!a) return <Navigate to={`/help?q=${encodeURIComponent(articleId.replace(/-/g, ' '))}`} replace />;
  return (
    <>
      <PageHead title={a.title} sub={<><Link to="/help">{t('pg.b9.2')}</Link> · {a.group}</>} actions={<><Button icon={<Printer size={16} />} onClick={() => window.print()}>{t('pg.b9.3')}</Button>{a.route && <LinkButton kind="primary" to={a.route}>{t('pg.b9.4')}</LinkButton>}</>} />
      <div className="grid">
        <nav className="span-3" aria-label={t('pg.b9.1')}><div className="label" style={{ marginBottom: 8 }}>{t('pg.b9.1')}</div><ol style={{ paddingLeft: 18, margin: 0 }}>{a.steps.map((s, i) => <li key={i}><a href={`#s${i}`}>{s.h}</a></li>)}</ol></nav>
        <article className="span-9 stack">
          {a.steps.map((s, i) => (
            <section key={i} id={`s${i}`} className="panel enter">
              <h2 style={{ fontSize: 20, marginBottom: 6 }}><span className="secno">{String(i + 1).padStart(2, '0')}</span>{s.h}</h2>
              <p>{s.p}</p>
              <figure className="gridpaper" style={{ margin: '12px 0 0', border: '1px solid var(--ink-30)', height: 120, display: 'grid', placeItems: 'center' }}><figcaption className="small muted">{t('b9.screen', { n: i + 1 })}</figcaption></figure>
            </section>
          ))}
          <section className="panel">
            <h2 style={{ fontSize: 18, marginBottom: 8 }}>{t('pg.b9.5')}</h2>
            {fb ? <p>{t('pg.b9.6')}</p> : <div className="row"><Button onClick={async () => { await me.messageAdmin(`Help feedback: ${a.id}`, 'Helpful', 'B9'); setFb('yes'); }}>{t('b9.yes')}</Button><Button onClick={async () => { await me.messageAdmin(`Help feedback: ${a.id}`, 'Not helpful', 'B9'); setFb('no'); }}>{t('b9.no')}</Button></div>}
          </section>
        </article>
      </div>
    </>
  );
}
