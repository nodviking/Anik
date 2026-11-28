// D4 Column mapping for a layout the unit server does not know.
import { useParams } from 'react-router-dom';
import { V5Mapping } from '../components/v5/evidence';

export default function ColumnMapping() {
  const { caseId = '', fileId = '' } = useParams();
  return <V5Mapping caseId={caseId} fileId={fileId} />;
}
