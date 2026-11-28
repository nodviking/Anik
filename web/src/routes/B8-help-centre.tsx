// B8 Help centre
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ARTICLES, GLOSSARY } from '../content/help';
import { Button, Dialog, Field, PageHead } from '../components/ui';
import { me } from '../lib/api';
import { startWalkthrough } from '../components/Saathi';

export default function HelpCentre() {
  const [sp, setSp] = useSearchParams();
  const q = (sp.get('q') || '').toLowerCase();
  const [contact, setContact] = useState(false);
  const arts = ARTICLES.filter((a) => !q || a.title.toLowerCase().includes(q) || a.id.includes(q) || a.steps.some((s) => s.p.toLowerCase().includes(q)));
  const gl = GLOSSARY.filter(([t, d]) => !q || t.toLowerCase().includes(q) || d.toLowerCase().includes(q));
  const groups = [...new Set(arts.map((a) => a.group))];
  return (
    <>
      <PageHead title="Help centre" sub="Short task-based articles. Press F1 on any page for the article about that page." actions={<><Button onClick={() => startWalkthrough()}>Take the tour with Saathi</Button><Button kind="primary" onClick={() => setContact(true)}>Contact administrator</Button></>} />
      <input className="input big" style={{ maxWidth: 560, marginBottom: 24 }} aria-label="Search help" placeholder="Search articles and the glossary" value={sp.get('q') || ''} onChange={(e) => setSp(e.target.value ? { q: e.target.value } : {})} />
      <div className="grid">
        <div className="span-8 stack">
          {groups.map((g) => <section key={g} className="panel enter"><h2 style={{ marginBottom: 8 }}>{g}</h2><ul className="list-ruled">{arts.filter((a) => a.group === g).map((a) => <li key={a.id} className="item"><Link to={`/help/${a.id}`} className="grow">{a.title}</Link><span className="small muted">{a.steps.length} steps</span></li>)}</ul></section>)}
          {!arts.length && <p>No article matches "{q}".</p>}
        </div>
        <aside className="span-4 stack">
          <section className="panel"><h2 style={{ marginBottom: 8 }}>Glossary</h2><dl>{gl.map(([t, d]) => <div key={t} style={{ marginBottom: 8 }}><dt style={{ fontWeight: 600 }}>{t}</dt><dd style={{ margin: 0 }} className="small">{d}</dd></div>)}</dl></section>
          <section className="panel"><h2 style={{ marginBottom: 8 }}>People to call</h2><p>SI Amit Rathore, unit administrator<br /><span className="mono">+91 141 2600 690</span></p><p>ACP Sunita Meena, supervisor, for access to cases.</p></section>
        </aside>
      </div>
      {contact && <ContactAdmin onClose={() => setContact(false)} />}
    </>
  );
}
function ContactAdmin({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState(''), [b, setB] = useState(''), [sent, setSent] = useState(false);
  return <Dialog title="Send a message to the unit administrator?" onClose={onClose} actions={sent ? <Button kind="primary" onClick={onClose}>Close</Button> : <><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!s.trim()} onClick={async () => { await me.messageAdmin(s, b, 'B8'); setSent(true); }}>Send message</Button></>}>
    {sent ? <p>Sent to SI Amit Rathore.</p> : <><Field label="Subject" required id="ms"><input id="ms" className="input" value={s} onChange={(e) => setS(e.target.value)} /></Field><Field label="Message" id="mb" help="Do not include record data such as phone numbers."><textarea id="mb" className="input" value={b} onChange={(e) => setB(e.target.value)} /></Field></>}
  </Dialog>;
}
