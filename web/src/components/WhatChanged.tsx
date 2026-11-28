// Case overview: What changed after the last automatic refresh. Each line cites its query, dataset version and rows;
// the officer can pin it to a board or open it as a draft finding. A draft finding is not verified.
import { useState } from 'react';
import { FilePlus2 } from 'lucide-react';
import { auto, ms, pageCites, type ChangeLine } from '../server/automation';
import { analyse } from '../lib/api';
import { AutoTag, AutomationPaused, useAuto } from './automation';
import { Cites, PinButton } from './evidence';
import { Button, useToast } from './ui';
import { fmtDateTime } from '../lib/format';
import { EnrichLine, idsIn } from './Enrich';

export function WhatChanged({ caseId, canAct }: { caseId: string; canAct: boolean }) {
  const q = useAuto(['refresh', caseId], () => auto.refresh(caseId), { refetchMs: 15000 });
  const [all, setAll] = useState(false);
  const toast = useToast();
  const head = (extra?: React.ReactNode) => <div className="panel-head"><h2 id="what-changed">What changed</h2>{extra}</div>;
  if (q.down) return <section className="span-12 panel" aria-labelledby="what-changed">{head()}<AutomationPaused compact /></section>;
  const d = q.data;
  if (!d || d.version == null) return <section className="span-12 panel" aria-labelledby="what-changed">{head()}<p className="muted">{q.error || 'No automatic refresh has run for this case yet. It runs after every new dataset version.'}</p></section>;
  if (typeof d.lines === 'number') return <section className="span-12 panel" aria-labelledby="what-changed">{head(<AutoTag job={d.job_id} />)}<p className="muted">Dataset version {d.version}: {d.lines} lines. Your role sees the record of the refresh, not its case data.</p></section>;
  const lines = d.lines || [];
  const first = d.previous == null;
  const shown = all ? lines : first ? [] : lines.slice(0, 6);
  const draft = async (ln: ChangeLine) => {
    const cites = pageCites(caseId, ln.sources);
    try { const f = await analyse.saveDraft(caseId, ln.text, cites, `Automatic refresh, ${ln.query}`, `/cases/${caseId}#what-changed`); toast(<>Saved as finding {f.id}, unverified. A person verifies it.</>); }
    catch (e) { toast((e as Error).message); }
  };
  return (
    <section className="span-12 panel" aria-labelledby="what-changed" id="what-changed-card">
      {head(<span className="row" style={{ gap: 8 }}><AutoTag job={d.job_id} /><span className="small muted">Dataset version {d.version}, {fmtDateTime(ms(d.created_at))}</span></span>)}
      <p className="small muted" style={{ margin: '0 0 8px' }}>Prepared automatically from the unit server queries. Leads to check, not findings.</p>
      {first && <p>First analysis of this case: {lines.length} items from {d.queries?.length || 0} queries. From the next dataset version on, this card lists only what changed.</p>}
      {lines.length === 0 ? <p className="muted">Nothing changed in this dataset version.</p> : shown.length > 0 && (
        <ul className="list-ruled">{shown.map((ln, i) => {
          const cites = pageCites(caseId, ln.sources);
          return (
            <li key={i} className="item" style={{ alignItems: 'flex-start' }}>
              <div className="grow"><div>{ln.text}</div><div className="small muted">{ln.query}, dataset version {ln.dataset_version}</div><EnrichLine e={d.enrichment} {...idsIn(ln.text)} /></div>
              {cites.length > 0 && <Cites cites={cites} title={ln.text} max={1} />}
              {canAct && <span className="row nowrap" style={{ gap: 4 }}>
                <PinButton caseId={caseId} small card={{ kind: 'pattern', title: ln.text.slice(0, 80), lines: [ln.text, `${ln.query}, dataset version ${ln.dataset_version}`], citations: cites }} />
                <Button small icon={<FilePlus2 size={16} />} disabled={!cites.length} why="A finding needs at least one source row." onClick={() => draft(ln)}>Draft finding</Button>
              </span>}
            </li>
          );
        })}</ul>
      )}
      {(first ? lines.length > 0 : lines.length > 6) && <Button kind="text" small onClick={() => setAll(!all)}>{all ? (first ? 'Hide the items' : 'Show fewer') : first ? `Show the ${lines.length} items` : `Show all ${lines.length}`}</Button>}
      {d.not_automated && d.not_automated.length > 0 && <p className="small muted" style={{ marginTop: 8 }}>Not automated yet, open them in Analyse: {d.not_automated.join(', ')}.</p>}
    </section>
  );
}
