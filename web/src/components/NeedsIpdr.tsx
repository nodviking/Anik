// Honest empty state for IPDR based tools on cases without IPDR.
import { Link } from 'react-router-dom';
export function NeedsIpdr({ caseId, title }: { caseId: string; title: string }) {
  return (
    <>
      <div className="eyebrow">Analyse</div>
      <h1 style={{ fontSize: 40, marginBottom: 12 }}>{title}<span className="stop">.</span></h1>
      <div className="empty"><p>Needs IPDR. None received for this case.</p><Link className="btn primary plain" style={{ color: 'var(--ink-inv)' }} to={`/requisitions/new?case=${caseId}&kind=IPDR`}>Draft IPDR requisition</Link></div>
    </>
  );
}
