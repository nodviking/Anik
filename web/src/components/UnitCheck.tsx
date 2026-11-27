// The same analysis computed on the unit server, beside this page's figures. Quiet when they agree; a difference is listed.
import { unitCheck, type UnitKind } from '../lib/api';
import { Status, useApi } from './ui';

const TITLES: Record<UnitKind, string> = { quality: 'Data quality', sims: 'Handset and SIM changes', dumps: 'Tower dump presence' };

export function UnitCheck({ caseId, kind }: { caseId: string; kind: UnitKind }) {
  const q = useApi([caseId, 'unit-check', kind], () => unitCheck(caseId, kind));
  if (q.isLoading) return <p className="small muted" role="status">Checking these figures on the unit server.</p>;
  const u = q.data;
  if (!u) return <p className="small muted">Unit server not reachable. Figures on this page come from the in-page server.</p>;
  return (
    <section className="panel" aria-label={`Unit server check, ${TITLES[kind]}`}>
      <div className="panel-head"><h2>Unit server check</h2>{u.agree ? <Status s="Same figures" /> : <Status s="Figures differ" />}</div>
      <p className="small">{TITLES[kind]} computed again on the unit server with Polars from the operator files as received, in {u.ms} ms.{u.files ? ` ${u.files.ok} of ${u.files.n} files match MANIFEST.csv on rows and SHA-256; ${u.files.rows.toLocaleString('en-IN')} rows.` : ''}</p>
      {u.diffs.length > 0 && <ul className="small">{u.diffs.map((d) => <li key={d}>{d}</li>)}</ul>}
      <p className="small muted">{u.lines.slice(0, 8).join('. ')}.</p>
    </section>
  );
}
