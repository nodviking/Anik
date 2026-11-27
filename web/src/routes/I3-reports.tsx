// I3 Reports
import { OutcomeTabs } from '../components/OutcomeTabs';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, Download } from 'lucide-react';
import { reports, officerName, TEMPLATES } from '../lib/api';
import { Button, Load, PageHead, Status, Table, useApi, LinkButton } from '../components/ui';
import { fmtDateTime, fmtHash } from '../lib/format';
import { useSession } from '../shells/session';

export default function Reports() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'reports'], () => reports.list(caseId));
  const nav = useNavigate();
  const s = useSession();
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead eyebrow="Reports" title="Findings and reports" sub="Analysis reports, call analysis annexures and progress notes, with their review state." actions={s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' && <LinkButton kind="primary" to={`/cases/${caseId}/reports/new`} icon={<Plus size={18} />}>New report</LinkButton>} />
        <OutcomeTabs />
        <Table rows={d.list} rowKey={(r) => r.id} onRow={(r) => nav(`/cases/${caseId}/reports/${r.id}`)} defaultSort={{ key: 'updated', dir: 'desc' }} cols={[
          { key: 'id', label: 'Report', get: (r) => r.id, render: (r) => <><span className="mono">{r.id}</span> {r.title}</> },
          { key: 'tpl', label: 'Template', get: (r) => TEMPLATES.find((t) => t.id === r.template)?.name || r.template },
          { key: 'status', label: 'Status', get: (r) => r.status, render: (r) => <Status s={r.status} quiet={r.status === 'Draft'} /> },
          { key: 'author', label: 'Author', get: (r) => officerName(r.author) }, { key: 'reviewer', label: 'Reviewer', get: (r) => officerName(r.reviewer) },
          { key: 'updated', label: 'Last change', get: (r) => r.updatedAt, render: (r) => <span className="nowrap small">{fmtDateTime(r.updatedAt)}</span> },
          { key: 'hash', label: 'Hash', get: (r) => r.hash || '', render: (r) => r.hash ? <span className="row"><span className="mono small">{fmtHash(r.hash)}</span><Button small kind="text" icon={<Download size={14} />} onClick={(e) => { e.stopPropagation(); nav(`/cases/${caseId}/reports/${r.id}/export`); }}>Download</Button></span> : '' },
        ]} />
      </>
    )}</Load>
  );
}
