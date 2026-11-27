// I7 Report preview and issue: exact output; issuing locks, hashes and records the report.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, Printer } from 'lucide-react';
import { reports } from '../lib/api';
import { Button, Confirm, Field, Load, Status, useApi, CopyBtn } from '../components/ui';
import { ReportDoc, renderText } from '../components/ReportDoc';
import { downloadText } from '../lib/download';
import { fmtDateTime } from '../lib/format';
import { useSession } from '../shells/session';

export default function ReportIssue() {
  const { caseId = '', reportId = '' } = useParams();
  const q = useApi([caseId, 'report', reportId], () => reports.get(caseId, reportId));
  const qc = useQueryClient();
  const s = useSession();
  const [fmt, setFmt] = useState('PDF');
  const [issue, setIssue] = useState(false);
  return (
    <Load q={q}>{(d) => {
      const issued = d.r.status === 'Issued';
      const text = renderText(d.r, d.findings, d.files);
      return (
        <div className="printlayout">
          <aside className="settings stack-sm">
            <Link to={`/cases/${caseId}/reports/${reportId}`} className="small"><ArrowLeft size={14} /> Back to editor</Link>
            <h1 style={{ fontSize: 24 }}>Preview and issue</h1>
            <p><Status s={d.r.status} quiet={!['Approved', 'Issued'].includes(d.r.status)} /></p>
            {issued && <><p className="small">Issue number <span className="mono">{d.r.issueNo}</span>, {fmtDateTime(d.r.issuedAt)}</p><p className="small mono" style={{ wordBreak: 'break-all' }}>SHA-256 {d.r.hash}</p><CopyBtn text={d.r.hash!} label="Copy hash" /></>}
            <Field label="Output" id="of"><select id="of" className="input" value={fmt} onChange={(e) => setFmt(e.target.value)}><option>PDF</option><option value="DOCX">DOCX (derived copy)</option></select></Field>
            {fmt === 'DOCX' && <p className="small muted">DOCX is for units that must edit in office software after issue. It is marked "derived copy"; the PDF and its hash are the record.</p>}
            <Button className="block" icon={<Printer size={16} />} onClick={() => { reports.downloaded(caseId, reportId, issued ? fmt : `${fmt} draft`); window.print(); }}>{issued ? 'Print or save PDF' : 'Print draft copy'}</Button>
            <Button className="block" icon={<Download size={16} />} onClick={() => { reports.downloaded(caseId, reportId, fmt); downloadText(`${reportId}${issued ? '' : '-DRAFT'}${fmt === 'DOCX' ? '-derived-copy.doc' : '.txt'}`, (issued ? '' : 'DRAFT\r\n') + (fmt === 'DOCX' ? 'DERIVED COPY\r\n' : '') + text + (issued ? `\r\nSHA-256 ${d.r.hash}` : ''), fmt === 'DOCX' ? 'application/msword' : 'text/plain'); }}>{issued ? 'Download' : 'Download draft copy'}</Button>
            {!issued && s?.roles.includes('IO') && d.mode === 'edit' && <Button kind="primary" className="block" disabled={d.r.status !== 'Approved'} why="A report can be issued only after supervisor approval." onClick={() => setIssue(true)}>Issue report</Button>}
            {!issued && d.r.status !== 'Approved' && <p className="why">Issue is possible only after supervisor approval.</p>}
          </aside>
          <div className="sheet-wrap"><ReportDoc r={d.r} findings={d.findings} boards={d.boards} files={d.files} live={!issued} issued={issued} /></div>
          {issue && <Confirm title={`Issue report ${reportId}?`} body={<p>The report is locked, its SHA-256 is computed and stored, an issue number is assigned and the issue is recorded in the case diary. Boards inside it are frozen. A correction later is a new report that references this one.</p>} action="Issue report" onClose={() => setIssue(false)} onConfirm={async () => { await reports.issue(caseId, reportId, text); qc.invalidateQueries({ queryKey: [caseId] }); }} />}
        </div>
      );
    }}</Load>
  );
}
