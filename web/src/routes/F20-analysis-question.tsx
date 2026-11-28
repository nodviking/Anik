// F20 One analysis question on any case (v5): who talks to whom, numbers shared by suspects, where was this phone,
// handset or SIM changes, night activity, internet sessions. Files and Subject at the top; citations on every row.
import { useParams } from 'react-router-dom';
import { Empty, Skeleton } from '../components/ui';
import { V5Question } from '../components/v5/analysis';
import { useV5Files } from '../components/v5/v5ui';
import { t, useLang } from '../i18n';

export default function AnalysisQuestion() {
  useLang();
  const { caseId = '', tool = '' } = useParams();
  const v = useV5Files(caseId);
  if (v.isLoading) return <Skeleton />;
  if (!v.data?.files.length) return <Empty text={t('an.noFiles')} />;
  return <V5Question caseId={caseId} files={v.data.files} subjects={v.data.subjects} tool={tool} />;
}
