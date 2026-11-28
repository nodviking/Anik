// D3 File detail and chain of custody: layout, validation report, custody details and SHA-256 (unit server).
import { useParams } from 'react-router-dom';
import { V5Quality } from '../components/v5/evidence';

export default function FileDetail() {
  const { caseId = '', fileId = '' } = useParams();
  return <V5Quality caseId={caseId} fileId={fileId} />;
}
