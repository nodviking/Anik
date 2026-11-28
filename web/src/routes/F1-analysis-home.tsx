// F1 Analyse: one question per card.
import { useParams } from 'react-router-dom';
import { V5AnalysisHome } from '../components/v5/analysis';
import { useV5Files } from '../components/v5/v5ui';
import { ErrorState, Skeleton } from '../components/ui';

export default function AnalyseHome() {
  const { caseId = '' } = useParams();
  const v = useV5Files(caseId);
  if (v.isLoading) return <Skeleton />;
  if (!v.data) return <ErrorState error={v.error} retry={() => v.refetch()} />;
  return <V5AnalysisHome caseId={caseId} files={v.data.files} subjects={v.data.subjects} />;
}
