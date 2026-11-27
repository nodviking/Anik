// D8 Data quality for the whole case: what is unreliable, duplicated or incomplete, ranked, with one action each.
import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FileBars } from '../viz/charts';
import { fileBars } from '../viz/data';
import { ps03 } from '../lib/api';
import { Load, PageHead, useApi } from '../components/ui';
import { UnitCheck } from '../components/UnitCheck';
import { Cites } from '../components/evidence';

export default function CaseQuality() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'quality-case'], () => ps03.quality(caseId));
  const bars = useMemo(() => fileBars(caseId).filter((b) => b.total > 0), [caseId]);
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead eyebrow={<span className="mono">{caseId}</span>} title="Data quality" sub="Records that are unreliable, duplicated or incomplete, largest first." />
        <p className="l1" data-level="1">{d.items[0] ? `${d.items[0].title}: ${d.items[0].count} rows.` : 'No problems found.'}</p>
        <div className="panel" style={{ marginBottom: 24 }}><FileBars bars={bars} title="Rows per file: used, repeated, damaged and out of scope" /></div>
        <ol className="rank" style={{ listStyle: 'none' }}>{d.items.map((it, i) => (
          <li key={it.key} style={{ gridTemplateColumns: '28px minmax(0,1fr) 120px 200px', cursor: 'default', padding: '12px 0', alignItems: 'start' }}>
            <span className="n">{i + 1}</span>
            <span><span className="l2" style={{ display: 'block' }}>{it.title}</span><span className="l2body" style={{ display: 'block' }}>{it.detail}</span>{it.examples.length > 0 && <span style={{ display: 'block', marginTop: 4 }}><Cites cites={it.examples} title={it.title} /></span>}</span>
            <span className="c">{it.count ? `${it.count} rows` : ''}</span>
            <Link to={it.action.href} className="btn small plain">{it.action.label}</Link>
          </li>
        ))}</ol>
        <UnitCheck caseId={caseId} kind="quality" />
      </>
    )}</Load>
  );
}
