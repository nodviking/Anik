// D7 Court certificate draft (Section 63, Bharatiya Sakshya Adhiniyam): rebuilt on the v5 custody record (item 2.3).
import { Navigate, useParams } from 'react-router-dom';

export default function CertificateDraft() {
  const { caseId = '', fileId = '' } = useParams();
  return <Navigate to={`/cases/${caseId}/evidence/${fileId}`} replace />;
}
