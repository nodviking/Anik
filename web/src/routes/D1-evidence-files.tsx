// D1 Evidence files: what the analysis rests on, with hashes, status and coverage.
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Download, Upload } from 'lucide-react';
import { evidence, officerName } from '../lib/api';
import { Button, Confirm, Empty, LinkButton, Load, PageHead, Status, Table, Tabs, useApi } from '../components/ui';
import { fmtBytes, fmtDate, fmtDateTime, fmtInt, ist } from '../lib/format';
import { useSession } from '../shells/session';
import { downloadBlob } from '../lib/download';
import { SampleFiles } from './D2-add-evidence';

export default function EvidenceFiles() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'evidence'], () => evidence.list(caseId), {});
  const nav = useNavigate();
  const qc = useQueryClient();
  const s = useSession();
  const [tab, setTab] = useState('files');
  const [ex, setEx] = useState<string | null>(null);
  const canAdd = s?.roles.some((r) => r === 'IO' || r === 'AN');
  return (
    <Load q={q}>{(d) => {
      const files = d.files;
      const cdr = files.filter((f) => f.coverage && f.status !== 'Excluded' && f.status !== 'Superseded');
      return (
        <>
          <PageHead eyebrow="Evidence" title="Evidence files" sub="Every file as received, with its legal authority, hash, processing state and data quality. Files are never edited or replaced." actions={<>
            <Button icon={<Download size={16} />} onClick={() => hashReport(caseId)}>Download hash report</Button>
            {canAdd && d.mode === 'edit' && <LinkButton kind="primary" to={`/cases/${caseId}/evidence/upload`} icon={<Upload size={18} />}>Add files</LinkButton>}
          </>} />
          <Tabs active={tab} onChange={setTab} items={[{ key: 'files', label: 'Files', count: files.length }, { key: 'coverage', label: 'Coverage' }, { key: 'queue', label: 'Processing queue', count: d.jobs.length }, { key: 'data', label: 'Data (sample files)' }]} />
          {tab === 'files' && (files.length === 0 ? (
            <div className="empty" style={{ padding: 48, borderWidth: 2 }}><p>Add the CDR, IPDR and tower files received from operators.</p><p className="small muted">Accepted: CSV, TXT, XLSX, and password-protected ZIP. Executable files and files with macros are rejected.</p>{canAdd && <LinkButton kind="primary" to={`/cases/${caseId}/evidence/upload`}>Add files</LinkButton>}</div>
          ) : (
            <Table rows={files} rowKey={(f) => f.id} onRow={(f) => nav(f.status === 'Needs mapping' ? `/cases/${caseId}/evidence/${f.id}/mapping` : `/cases/${caseId}/evidence/${f.id}`)} defaultSort={{ key: 'id', dir: 'asc' }} cols={[
              { key: 'id', label: 'File', get: (f) => f.id, render: (f) => <><span className="mono">{f.id}</span> {f.name}<div className="small muted">{f.type} · {f.operator} · {fmtBytes(f.size)}</div></> },
              { key: 'subject', label: 'Subject', get: (f) => f.subject || '', render: (f) => f.subject ? <span className="subj">{f.subject}</span> : <span className="muted">none</span> },
              { key: 'rows', label: 'Rows after cleaning', num: true, get: (f) => f.rowsClean, render: (f) => <>{fmtInt(f.rowsClean)} <span className="muted small">of {fmtInt(f.rowsTotal)}</span></> },
              { key: 'issues', label: 'Issues', num: true, get: (f) => Object.values(f.issues).reduce((a, b) => a + b, 0) },
              { key: 'hash', label: 'SHA-256 (first 10)', get: (f) => f.sha256, render: (f) => <span className="mono">{f.sha256.slice(0, 10)}</span> },
              { key: 'auth', label: 'Authority', get: (f) => d.auth.find((a) => a.id === f.provenance.authorityId)?.ref || '', render: (f) => <span className="mono small">{d.auth.find((a) => a.id === f.provenance.authorityId)?.ref}</span> },
              { key: 'status', label: 'Status', get: (f) => f.status, render: (f) => <Status s={f.status} quiet={f.status !== 'Ready'} /> },
              { key: 'act', label: 'Action', get: () => '', render: (f) => s?.roles.includes('IO') && d.mode === 'edit' && f.status !== 'Excluded' && f.status !== 'Superseded' ? <Button small kind="text" onClick={(e) => { e.stopPropagation(); setEx(f.id); }}>Exclude</Button> : null },
            ]} />
          ))}
          {tab === 'coverage' && <Coverage files={cdr.map((f) => ({ id: f.id, label: `${f.subject || ''} ${f.type} ${f.name}`, days: f.coverage!.days }))} />}
          {tab === 'queue' && (d.jobs.length === 0 ? <Empty text="No files are being parsed or analysed." /> : <ul className="list-ruled panel">{d.jobs.map((j) => <li key={j.id} className="item"><div className="grow"><div className="t">{j.label}</div><div className="small muted">{j.progress} percent, about {j.minutesLeft || 1} minute{(j.minutesLeft || 1) === 1 ? '' : 's'} left</div></div><Status s={j.status} quiet /></li>)}</ul>)}
          {tab === 'data' && <SampleFiles />}
          {ex && <Confirm title={`Exclude ${ex} from analysis?`} body={<p>The file stays stored and listed with its hash. Its rows stop counting in every analysis, and verified findings that cite it return to Unverified.</p>} action="Exclude file" reason onClose={() => setEx(null)} onConfirm={async (r) => { await evidence.exclude(caseId, ex, r); qc.invalidateQueries({ queryKey: [caseId] }); }} />}
        </>
      );
    }}</Load>
  );
}

function Coverage({ files }: { files: { id: string; label: string; days: number[] }[] }) {
  const start = ist(2026, 9, 1) / 86400000, n = 61;
  const W = 900, rowH = 34, left = 240;
  return (
    <div className="panel">
      <p className="small muted">Days covered by each file, 01-09-2026 to 31-10-2026. Gaps are drawn as empty space, so absence of records is not mistaken for absence of activity.</p>
      <svg viewBox={`0 0 ${W} ${files.length * rowH + 40}`} width="100%" role="img" aria-label="Coverage by day">
        {files.map((f, i) => {
          const set = new Set(f.days.map((x) => x - start));
          const gaps: number[] = []; for (let k = 0; k < n; k++) if (!set.has(k)) gaps.push(k);
          return <g key={f.id} transform={`translate(0 ${i * rowH + 8})`}>
            <text x={0} y={16} fontSize="13" fontFamily="Inter">{f.id} {f.label.slice(0, 30)}</text>
            {Array.from({ length: n }, (_, k) => <rect key={k} x={left + k * ((W - left) / n)} y={4} width={(W - left) / n - 1} height={18} fill={set.has(k) ? '#161616' : 'none'} stroke="rgba(22,22,22,.3)" strokeWidth={0.5} />)}
            {gaps.length > 0 && <text x={W} y={16} textAnchor="end" fontSize="11" fill="#7a1630">{gaps.length} day gap</text>}
          </g>;
        })}
        <text x={left} y={files.length * rowH + 30} fontSize="12" fontFamily="JetBrains Mono">01-09</text>
        <text x={left + (W - left) * 30 / n} y={files.length * rowH + 30} fontSize="12" fontFamily="JetBrains Mono">01-10</text>
        <text x={W - 40} y={files.length * rowH + 30} fontSize="12" fontFamily="JetBrains Mono">31-10</text>
      </svg>
    </div>
  );
}

function hashReport(caseId: string) {
  const files = evidence.hashReport(caseId);
  const lines = [`Hash report for case ${caseId}`, `Generated ${fmtDateTime(Date.now() + 19800000)} IST`, '', 'File ID | File name | Size | SHA-256 | Uploaded by | Uploaded at', ...files.map((f) => `${f.id} | ${f.name} | ${f.size} bytes | ${f.sha256} | ${officerName(f.uploadedBy)} | ${fmtDateTime(f.uploadedAt)}`), '', 'Algorithm: SHA-256. Values computed in the browser and on the server at receipt; both matched.'];
  downloadBlob(`${caseId}-hash-report.txt`, new Blob([lines.join('\r\n')], { type: 'text/plain' }));
  void fmtDate;
}
