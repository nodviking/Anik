// H4 Print view for a case board.
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { v5Boards } from '../lib/v5';
import { Button, ErrorState, PageHead, Skeleton } from '../components/ui';
import { BoardScene, bounds } from '../components/BoardCanvas';

export default function BoardPrint() {
  const { caseId = '', boardId = '' } = useParams();
  const q = useQuery({ queryKey: [caseId, 'v5board', boardId], queryFn: () => v5Boards.get(caseId, boardId) });
  if (q.isLoading) return <Skeleton />;
  if (q.error || !q.data) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const { b } = q.data;
  const bb = bounds(b.state);
  return (
    <div style={{ padding: 24 }}>
      <PageHead title={b.title} sub={`${caseId} · ${b.id}`} back={{ to: `/cases/${caseId}/boards/${boardId}`, label: 'Board' }} actions={<Button kind="primary" icon={<Printer size={16} />} onClick={() => window.print()}>Print</Button>} />
      <div className="panel" style={{ padding: 16, background: 'var(--cork)' }}>
        <svg viewBox={`${bb.x} ${bb.y} ${bb.w} ${bb.h}`} width="100%" style={{ maxHeight: '75vh' }}>
          <BoardScene st={b.state} />
        </svg>
      </div>
    </div>
  );
}
