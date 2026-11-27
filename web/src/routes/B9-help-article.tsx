// B9 Help article
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Printer } from 'lucide-react';
import { ARTICLES } from '../content/help';
import { Button, PageHead, LinkButton } from '../components/ui';
import { me } from '../lib/api';

export default function HelpArticle() {
  const { articleId = '' } = useParams();
  const a = ARTICLES.find((x) => x.id === articleId);
  const [fb, setFb] = useState<string | null>(null);
  if (!a) return <Navigate to={`/help?q=${encodeURIComponent(articleId.replace(/-/g, ' '))}`} replace />;
  return (
    <>
      <PageHead title={a.title} sub={<><Link to="/help">Help centre</Link> · {a.group}</>} actions={<><Button icon={<Printer size={16} />} onClick={() => window.print()}>Print article</Button>{a.route && <LinkButton kind="primary" to={a.route}>Go to this page</LinkButton>}</>} />
      <div className="grid">
        <nav className="span-3" aria-label="Contents"><div className="label" style={{ marginBottom: 8 }}>Contents</div><ol style={{ paddingLeft: 18, margin: 0 }}>{a.steps.map((s, i) => <li key={i}><a href={`#s${i}`}>{s.h}</a></li>)}</ol></nav>
        <article className="span-9 stack">
          {a.steps.map((s, i) => (
            <section key={i} id={`s${i}`} className="panel enter">
              <h2 style={{ fontSize: 20, marginBottom: 6 }}><span className="secno">{String(i + 1).padStart(2, '0')}</span>{s.h}</h2>
              <p>{s.p}</p>
              <figure className="gridpaper" style={{ margin: '12px 0 0', border: '1px solid var(--ink-30)', height: 120, display: 'grid', placeItems: 'center' }}><figcaption className="small muted">Screen from training case CR-2026-0142, step {i + 1}</figcaption></figure>
            </section>
          ))}
          <section className="panel">
            <h2 style={{ fontSize: 18, marginBottom: 8 }}>Did this help?</h2>
            {fb ? <p>Thank you. Your answer went to the unit administrator and the product team.</p> : <div className="row"><Button onClick={async () => { await me.messageAdmin(`Help feedback: ${a.id}`, 'Helpful', 'B9'); setFb('yes'); }}>Yes</Button><Button onClick={async () => { await me.messageAdmin(`Help feedback: ${a.id}`, 'Not helpful', 'B9'); setFb('no'); }}>No</Button></div>}
          </section>
        </article>
      </div>
    </>
  );
}
