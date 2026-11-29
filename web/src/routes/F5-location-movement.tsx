// F5 Location and movement on the v5 case store.
import { useParams } from 'react-router-dom';
import { V5Map } from '../components/v5/analysis';
import { useV5Files } from '../components/v5/v5ui';
import { ErrorState, Skeleton } from '../components/ui';

export default function LocationMovement() {
  const { caseId = '' } = useParams();
  const v = useV5Files(caseId);
  if (v.isLoading) return <Skeleton />;
  if (!v.data) return <ErrorState error={v.error} retry={() => v.refetch()} />;
  return <V5Map caseId={caseId} files={v.data.files} subjects={v.data.subjects} />;
}
