// I1 Findings and report: observations checked row by row, then the draft report.
import { useParams } from 'react-router-dom';
import { V5Findings } from '../components/v5/outcome';

export default function Findings() {
  const { caseId = '' } = useParams();
  return <V5Findings caseId={caseId} />;
}
