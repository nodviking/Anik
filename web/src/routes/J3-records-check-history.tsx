// J3 Records check history
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { recordsCheck, officerName } from '../lib/api';
import { Button, Load, PageHead, Status, Table, useApi } from '../components/ui';
import { fmtDateTime, fmtMsisdn } from '../lib/format';
import { downloadText, toCsv } from '../lib/download';

export default function RecordsCheckHistory() {
  const [sp, setSp] = useSearchParams();
  const officer = sp.get('officer') || '';
  const q = useApi(['rc-history', officer], () => recordsCheck.history(officer || undefined));
  const nav = useNavigate();
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Records check history" sub={d.all ? 'All records checks of the unit with their reasons and outcomes.' : 'Your records checks with their reasons and outcomes.'} actions={d.all && <Button kind="primary" icon={<Download size={16} />} onClick={() => downloadText('records-check-history.csv', toCsv(['Request', 'Time', 'Officer', 'Case', 'Searched', 'Reason', 'Outcome'], d.list.map((k) => [k.id, fmtDateTime(k.at), officerName(k.by), k.caseId, `${k.name} ${k.number}`, k.reason, k.outcome])))}>Export CSV</Button>} />
        {d.all && <div className="row" style={{ marginBottom: 12 }}><select className="input" style={{ maxWidth: 300 }} aria-label="Officer" value={officer} onChange={(e) => setSp(e.target.value ? { officer: e.target.value } : {})}><option value="">All officers</option>{d.officers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div>}
        <Table rows={d.list} rowKey={(k) => k.id} onRow={(k) => nav(`/records-check/${k.id}`)} defaultSort={{ key: 'at', dir: 'desc' }} cols={[
          { key: 'id', label: 'Request', get: (k) => k.id, mono: true }, { key: 'at', label: 'Time', get: (k) => k.at, render: (k) => <span className="nowrap small">{fmtDateTime(k.at)}</span> },
          { key: 'by', label: 'Officer', get: (k) => officerName(k.by) }, { key: 'case', label: 'Case', get: (k) => k.caseId, mono: true },
          { key: 'who', label: 'Searched for', get: (k) => k.name + k.number, render: (k) => <>{k.name}{k.number && <span className="mono small"> {fmtMsisdn(k.number)}</span>}</> },
          { key: 'reason', label: 'Reason', get: (k) => k.reason, render: (k) => <span className="small">{k.reason}</span> },
          { key: 'outcome', label: 'Outcome', get: (k) => k.outcome, render: (k) => <Status s={k.outcome} quiet /> },
        ]} />
      </>
    )}</Load>
  );
}
