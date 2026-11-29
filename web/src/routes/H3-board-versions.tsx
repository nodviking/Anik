// H3 Board version history.
import { useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { v5Boards } from '../lib/v5';
import { Button, ErrorState, PageHead, Skeleton } from '../components/ui';
import { fmtDateTime } from '../lib/format';
import { BoardThumb } from '../components/BoardThumb';

export default function BoardVersions() {
  const { caseId = '', boardId = '' } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: [caseId, 'v5board', boardId], queryFn: () => v5Boards.get(caseId, boardId) });
  if (q.isLoading) return <Skeleton />;
  if (q.error || !q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const { b, canEdit } = q.data;
  return (
    <>
      <PageHead title="Board versions" sub={`${b.id} · ${b.title}`} back={{ to: `/cases/${caseId}/boards/${boardId}`, label: 'Board' }} />
      <div className="thumbs">
        {[...b.versions].reverse().map((v) => (
          <div key={v.n} className="panel" style={{ padding: 14 }}>
            <div style={{ height: 140, background: 'var(--cork)', borderRadius: 8, overflow: 'hidden', marginBottom: 10 }}><BoardThumb st={v.state} /></div>
            <div className="row-between">
              <strong>Version {v.n}</strong>
              <span className="small muted">{fmtDateTime(v.at)}</span>
            </div>
            <p className="small muted">{v.reason} · {v.by}</p>
            {canEdit && (
              <Button small onClick={async () => { await v5Boards.update(caseId, boardId, { state: v.state, reason: `Restored version ${v.n}` }); qc.invalidateQueries({ queryKey: [caseId, 'v5board', boardId] }); }}>Restore</Button>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
