// Findings and reports: one area with four tabs.
import { useParams, useLocation } from 'react-router-dom';
import { Tabs } from './ui';
import { useSession } from '../shells/session';
export function OutcomeTabs() {
  const { caseId = '' } = useParams();
  const p = useLocation().pathname;
  const s = useSession();
  const b = `/cases/${caseId}`;
  const active = /\/reports/.test(p) ? 'reports' : /\/storyboard/.test(p) ? 'story' : /\/section63/.test(p) ? 's63' : 'findings';
  const items = [{ key: 'findings', label: 'Findings', to: `${b}/findings` }, { key: 'reports', label: 'Reports', to: `${b}/reports` }, { key: 'story', label: 'Storyboard', to: `${b}/storyboard` }];
  if (s?.roles.some((r) => r === 'IO' || r === 'SV')) items.push({ key: 's63', label: 'Court certificate (Sec. 63 BSA)', to: `${b}/section63` });
  return <Tabs active={active} items={items} />;
}
