// H0 All boards: every board across the officer's cases, newest first.
import { Link } from 'react-router-dom';
import { boards } from '../lib/api';
import { Empty, Load, PageHead, useApi } from '../components/ui';
import { BoardThumb } from '../components/BoardThumb';
import { fmtDateTime } from '../lib/format';

export default function AllBoards() {
  const q = useApi(['boards-all'], () => boards.all());
  return (
    <>
      <PageHead eyebrow="Your cases" title="Boards" sub="Every board across your cases, most recently edited first." />
      <Load q={q}>{(rows) => rows.length === 0 ? <Empty text="No boards yet. Open a case and draft one from data." /> : (
        <div className="thumbs">{rows.map(({ b, caseTitle }) => (
          <Link key={b.id + b.caseId} to={`/cases/${b.caseId}/boards/${b.id}`} className="plain">
            <div className="pv"><BoardThumb st={b.state} /></div>
            <div className="meta"><strong className="trunc" style={{ display: 'block' }}>{b.title}</strong><div className="small muted"><span className="mono">{b.caseId}</span> · {caseTitle}</div><div className="small muted">{b.state.cards.length} cards · {fmtDateTime(b.updatedAt)}</div></div>
          </Link>
        ))}</div>
      )}</Load>
    </>
  );
}
