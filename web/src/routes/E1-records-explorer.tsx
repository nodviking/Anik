// E1 Records: all files normalised, or one operator or file as received.
import { useParams } from 'react-router-dom';
import { V5Records } from '../components/v5/records';
import { useV5Files } from '../components/v5/v5ui';
import { ErrorState, Skeleton } from '../components/ui';

export default function RecordsExplorer() {
  const { caseId = '' } = useParams();
  const v = useV5Files(caseId);
  if (v.isLoading) return <Skeleton />;
  if (!v.data) return <ErrorState error={v.error} retry={() => v.refetch()} />;
  return <V5Records caseId={caseId} files={v.data.files} subjects={v.data.subjects} />;
}
