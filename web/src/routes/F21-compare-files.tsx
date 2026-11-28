// F21 Compare files, subjects or date ranges side by side (v5).
import { useParams } from 'react-router-dom';
import { Empty, Skeleton } from '../components/ui';
import { V5Compare } from '../components/v5/compare';
import { useV5Files } from '../components/v5/v5ui';
import { t, useLang } from '../i18n';

export default function CompareFiles() {
  useLang();
  const { caseId = '' } = useParams();
  const v = useV5Files(caseId);
  if (v.isLoading) return <Skeleton />;
  if (!v.data?.files.length) return <Empty text={t('an.noFiles')} />;
  return <V5Compare caseId={caseId} files={v.data.files} subjects={v.data.subjects} />;
}
