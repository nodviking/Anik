// F23 Collective silence and radio-dark windows on any case.
import { useParams } from 'react-router-dom';
import { Empty, Skeleton } from '../components/ui';
import { V5Question } from '../components/v5/analysis';
import { useV5Files } from '../components/v5/v5ui';
import { t, useLang } from '../i18n';

export default function CollectiveSilence() {
  useLang();
  const { caseId = '' } = useParams();
  const v = useV5Files(caseId);
  if (v.isLoading) return <Skeleton />;
  if (!v.data?.files.length) return <Empty text={t('an.noFiles')} />;
  return <V5Question caseId={caseId} files={v.data.files} subjects={v.data.subjects} tool="silence" />;
}
