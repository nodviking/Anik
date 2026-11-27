// I1 Findings: short statements supported by cited records, each with a verification status.
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { findings, officerName } from '../lib/api';
import { Button, Load, PageHead, Status, Table, Tabs, useApi } from '../components/ui';
import { Cites } from '../components/evidence';
import { fmtDate } from '../lib/format';
import { useSession } from '../shells/session';

export default function Findings() {
  const { caseId = '' } = useParams();
  const [sp] = useSearchParams();
  const status = sp.get('status') || 'all';
  const q = useApi([caseId, 'findings', status], () => findings.list(caseId, status));
  const nav = useNavigate();
  const s = useSession();
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead eyebrow="Findings" title="Findings" sub="Only verified findings can enter a final report. Verification is done by a different officer from the author." actions={s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' && <Button kind="primary" icon={<Plus size={18} />} onClick={() => nav(`/cases/${caseId}/findings/new`)}>New finding</Button>} />
        <Tabs active={status} items={['all', 'unverified', 'verified', 'rejected', 'superseded'].map((k) => ({ key: k, label: k[0].toUpperCase() + k.slice(1), count: d.counts[k] || 0, to: `?status=${k}` }))} />
        <Table rows={d.list} rowKey={(f) => f.id} onRow={(f) => nav(`/cases/${caseId}/findings/${f.id}`)} defaultSort={{ key: 'id', dir: 'asc' }} cols={[
          { key: 'id', label: 'Finding', get: (f) => f.id, render: (f) => <span className="mono">{f.id}</span>, width: 90 },
          { key: 'statement', label: 'Statement', get: (f) => f.statement, render: (f) => <>{f.statement}{f.observation && <span className="tag" style={{ marginLeft: 6 }}>Officer observation</span>}{f.needsReverify && <div className="small"><strong>Cited data changed; needs re-verification.</strong></div>}</> },
          { key: 'cites', label: 'Citations', num: true, get: (f) => f.citations.length, render: (f) => <Cites cites={f.citations} max={1} /> },
          { key: 'status', label: 'Status', get: (f) => f.status, render: (f) => <Status s={f.status} quiet={f.status !== 'Verified'} /> },
          { key: 'author', label: 'Author', get: (f) => officerName(f.author) },
          { key: 'verifier', label: 'Verified or decided by', get: (f) => officerName(f.verifier), render: (f) => f.verifier ? <>{officerName(f.verifier)}<div className="small muted">{fmtDate(f.verifiedAt)}</div></> : '' },
        ]} />
      </>
    )}</Load>
  );
}
