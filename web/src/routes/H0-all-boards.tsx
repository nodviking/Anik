// H0 Global boards list across readable cases.
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { v5Boards } from '../lib/v5';
import { Empty, ErrorState, PageHead, Skeleton } from '../components/ui';
import { BoardThumb } from '../components/BoardThumb';
import { fmtDateTime } from '../lib/format';
import { t, useLang } from '../i18n';

export default function AllBoards() {
  useLang();
  const q = useQuery({ queryKey: ['v5allBoards'], queryFn: () => v5Boards.all() });
  return (
    <>
      <PageHead title={t('brd.allTitle')} sub={t('brd.allSub')} />
      {q.isLoading ? <Skeleton /> : q.error ? <ErrorState error={q.error} retry={() => q.refetch()} /> : !q.data?.length ? <Empty text={t('brd.empty')} /> : (
        <div className="thumbs">
          {q.data.map(({ b, caseTitle }) => (
            <Link key={`${b.caseId}:${b.id}`} to={`/cases/${b.caseId}/boards/${b.id}`} className="plain">
              <div className="pv"><BoardThumb st={b.state} /></div>
              <div className="meta">
                <strong className="trunc" style={{ display: 'block' }}>{b.title}</strong>
                <div className="small muted"><span className="mono">{b.caseId}</span> · {caseTitle}</div>
                <div className="small muted">{t('brd.cardsN', { n: b.state.cards.length })} · {fmtDateTime(b.updatedAt)}</div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
