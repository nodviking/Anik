// F16 Lead Hunter: named checks over the case, each lead with a plain reason, its rows and a transparent score.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { analyse } from '../lib/api';
import { Button, Confirm, Empty, Load, PageHead, useApi } from '../components/ui';
import { AskButton, Cites, PinButton } from '../components/evidence';
import { useSession } from '../shells/session';

export default function LeadHunter() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'leads'], () => analyse.leads(caseId));
  const qc = useQueryClient();
  const s = useSession();
  const [dis, setDis] = useState<string | null>(null);
  const can = s?.roles.some((r) => r === 'IO' || r === 'AN');
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Lead Hunter" sub={`Named checks run on the case${d.playbook ? `, ordered by the playbook ${d.playbook}` : ''}. Leads to check, not conclusions.`} />
        <section className="ev-hero" data-level="1" aria-label="Lead Hunter summary" style={{ marginBottom: 20 }}>
          <div className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="eyebrow" style={{ margin: 0 }}>{d.playbook ? `Playbook ${d.playbook}` : 'Ranked checks'}</span>
            <p className="ev-hero-t">{d.leads.length} lead{d.leads.length === 1 ? '' : 's'} to check</p>
          </div>
          {d.leads[0] && <Link to={d.leads[0].href} className="btn plain">Open top lead</Link>}
        </section>
        {d.leads.length === 0 ? <Empty text="No checks found anything at current settings." /> : (
          <section className="panel" style={{ paddingTop: 8, paddingBottom: 8 }}>
            {d.leads.map((l, i) => (
              <div key={l.id} className="leadrow">
                <div className={`sc ${i === 0 ? 'top' : ''}`} title="Score">{l.score}</div>
                <div>
                  <span className="tag" style={{ marginBottom: 4 }}>{d.checks.find((c) => c.key === l.check)?.label}</span>
                  <div style={{ fontWeight: 600, fontSize: 16, margin: '4px 0' }}><Link to={l.href} className="plain">{l.title}</Link></div>
                  <div className="body2 small">{l.reason}</div>
                  <div className="row" style={{ marginTop: 8 }}>{l.cites.length > 0 ? <Cites cites={l.cites} title={l.title} /> : <span className="small muted">{l.rows} records in the other case</span>}</div>
                </div>
                <div className="row" style={{ justifyContent: 'flex-end' }}>
                  {can && l.cites.length > 0 && <PinButton small caseId={caseId} card={{ kind: 'pattern', title: l.title, lines: [l.reason], citations: l.cites }} />}
                  <AskButton caseId={caseId} q={l.ask} />
                  {can && <Button small kind="text" onClick={() => setDis(l.id)}>Dismiss</Button>}
                </div>
              </div>
            ))}
          </section>
        )}
        <details className="method"><summary>Method</summary><p className="small body2" style={{ marginTop: 6 }}>{d.formula}</p><ul className="small body2">{d.checks.map((c) => <li key={c.key}>{c.label}: weight {c.weight}</li>)}</ul></details>
        {dis && <Confirm title="Dismiss this lead?" body={<p>The lead stays in case activity with your reason.</p>} action="Dismiss lead" reason onClose={() => setDis(null)} onConfirm={async (r) => { await analyse.dismissLead(caseId, dis, r); qc.invalidateQueries({ queryKey: [caseId, 'leads'] }); }} />}
      </>
    )}</Load>
  );
}
