// F5 on the v5 case store: the "locations" analysis view (unit server).
import { useParams } from 'react-router-dom';
import { V5Question } from '../components/v5/analysis';
import { useV5Files } from '../components/v5/v5ui';
import { ErrorState, Skeleton } from '../components/ui';

export default function LocationMovement() {
  const { caseId = '' } = useParams();
  const v = useV5Files(caseId);
  if (v.isLoading) return <Skeleton />;
  if (!v.data) return <ErrorState error={v.error} retry={() => v.refetch()} />;
  return <V5Question caseId={caseId} files={v.data.files} subjects={v.data.subjects} tool="locations" />;
}
