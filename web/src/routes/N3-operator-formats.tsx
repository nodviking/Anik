// N3 Operator file formats
import { useNavigate } from 'react-router-dom';
import { reference } from '../lib/api';
import { Load, PageHead, Status, Table, useApi } from '../components/ui';
import { officerName } from '../lib/api';

export default function OperatorFormats() {
  const q = useApi(['formats'], () => reference.formats());
  const nav = useNavigate();
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Operator file formats" sub="Saved column layouts for each operator and record type, so files are recognised automatically. New formats wait for supervisor approval." />
        <Table rows={d.list} rowKey={(f) => f.id} onRow={(f) => nav(`/reference/operator-formats/${f.id}`)} defaultSort={{ key: 'name', dir: 'asc' }} cols={[
          { key: 'name', label: 'Format', get: (f) => f.name, render: (f) => <>{f.name} <span className="mono small muted">{f.id}</span></> }, { key: 'op', label: 'Operator', get: (f) => f.operator }, { key: 'type', label: 'Record type', get: (f) => f.recordType },
          { key: 'cols', label: 'Columns', num: true, get: (f) => f.fingerprint.length }, { key: 'matched', label: 'Files matched', num: true, get: (f) => f.filesMatched },
          { key: 'by', label: 'Saved by', get: (f) => officerName(f.savedBy) }, { key: 'status', label: 'Status', get: (f) => f.status, render: (f) => <Status s={f.status} quiet={f.status !== 'Approved'} /> },
        ]} />
      </>
    )}</Load>
  );
}
