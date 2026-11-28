// G1 Ask: questions in English, Hindi or Hinglish, every fact cited.
import { useParams } from 'react-router-dom';
import { V5Ask } from '../components/v5/outcome';
import { useV5Files } from '../components/v5/v5ui';
import { ErrorState, Skeleton } from '../components/ui';

export default function AssistantNew() {
  const { caseId = '' } = useParams();
  const v = useV5Files(caseId);
  if (v.isLoading) return <Skeleton />;
  if (!v.data) return <ErrorState error={v.error} retry={() => v.refetch()} />;
  return <V5Ask caseId={caseId} files={v.data.files} subjects={v.data.subjects} />;
}
