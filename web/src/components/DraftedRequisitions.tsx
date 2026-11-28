// Requisitions: drafts the unit server prepared from leads with no data in the case. Each says where it came from and
// what is left for the IO. Opening one fills the New requisition form; nothing is ever sent from here.
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { auto, pageCites, type ReqDraft } from '../server/automation';
import { AutoTag, AutomationPaused, useAuto } from './automation';
import { Cites } from './evidence';
import { Button } from './ui';

export function DraftedRequisitions({ isIo }: { isIo: boolean }) {
  const q = useAuto(['drafts'], () => auto.drafts(), { refetchMs: 30000 });
  const nav = useNavigate();
  const qc = useQueryClient();
  if (q.down) return <section className="panel" id="drafted" style={{ marginBottom: 16 }}><h2 style={{ marginBottom: 6 }}>Drafted automatically</h2><AutomationPaused compact /></section>;
  const list = q.data || [];
  if (!list.length) return null;
  const open = async (d: ReqDraft) => {
    await auto.decideDraft(d, 'used');
    const p = new URLSearchParams({ case: d.case_id, [d.id_type === 'IMEI' ? 'imei' : d.id_type === 'IP' ? 'ip' : 'number']: d.id_value, draft: d.id });
    nav(`/requisitions/new?${p}`);
  };
  return (
    <section className="panel" id="drafted" aria-labelledby="drafted-h" style={{ marginBottom: 16 }}>
      <div className="panel-head"><h2 id="drafted-h">Drafted automatically</h2><span className="small muted">{list.length} waiting for you</span></div>
      <p className="small muted" style={{ margin: '0 0 8px' }}>Never sent and never submitted on their own. Legal authority, the date range with its justification and the signature are yours to add.</p>
      <ul className="list-ruled">{list.map((d) => (
        <li key={d.id} className="item" style={{ alignItems: 'flex-start' }}>
          <div className="grow">
            <div><span className="mono">{d.id_value}</span> · {d.kind} by {d.id_type.toLowerCase()} · {d.recipient} · <span className="mono small">{d.case_id}</span></div>
            <div className="small muted">{d.note}</div>
          </div>
          <Cites cites={pageCites(d.case_id, d.sources)} title={d.lead} max={1} />
          <AutoTag job={d.job_id} />
          {isIo && <span className="row nowrap" style={{ gap: 4 }}><Button small kind="primary" onClick={() => open(d)}>Open as requisition</Button>
            <Button small kind="text" onClick={async () => { await auto.decideDraft(d, 'dismiss'); qc.invalidateQueries({ queryKey: ['auto', 'drafts'] }); }}>Dismiss</Button></span>}
        </li>
      ))}</ul>
    </section>
  );
}
