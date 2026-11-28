// C3 Case workspace.
import { useParams } from 'react-router-dom';
import { V5Overview } from '../components/v5/overview';

export default function CaseOverview() {
  const { caseId = '' } = useParams();
  return <V5Overview caseId={caseId} />;
}
