// D1 Evidence files of the case (unit server).
import { useParams } from 'react-router-dom';
import { V5Evidence } from '../components/v5/evidence';
import { useV5Files } from '../components/v5/v5ui';
import { ErrorState, Skeleton } from '../components/ui';

export default function EvidenceFiles() {
  const { caseId = '' } = useParams();
  const v = useV5Files(caseId);
  if (v.isLoading) return <Skeleton />;
  if (!v.data) return <ErrorState error={v.error} retry={() => v.refetch()} />;
  return <V5Evidence caseId={caseId} files={v.data.files} />;
}
