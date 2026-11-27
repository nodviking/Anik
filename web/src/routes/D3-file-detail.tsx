// D3 File detail and chain of custody
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Download, ShieldCheck, FileSignature, Table2 } from 'lucide-react';
import { evidence, officerName } from '../lib/api';
import { evidenceImage } from '../lib/evidenceImage';
import { Button, Confirm, CopyBtn, KV, LinkButton, Load, PageHead, Status, Tabs, useApi, useToast } from '../components/ui';
import { fmtBytes, fmtDate, fmtDateTime, fmtInt } from '../lib/format';
import { downloadBlob } from '../lib/download';
import { useSession } from '../shells/session';
import { db } from '../server/store';

const FLAG: Record<string, string> = { duplicate: 'Exact duplicates', invalid_date: 'Invalid dates', out_of_scope: 'Outside the permitted scope', missing_cell: 'Missing cell ID', unknown_tower: 'Cell not in the tower list', imei_check_failed: 'IMEI check digit fails', impossible_duration: 'Impossible duration', missing_field: 'Missing field' };
export default function FileDetail() {
  const { caseId = '', fileId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') || 'summary';
  const q = useApi([caseId, 'file', fileId], () => evidence.detail(caseId, fileId));
  const qc = useQueryClient();
  const toast = useToast();
  const s = useSession();
  const [dl, setDl] = useState(false);
  const [sup, setSup] = useState(false);
  return (
    <Load q={q}>{(d) => {
      const f = d.f;
      const edit = d.mode === 'edit';
      const isImage = f.type === 'Image';
      return (
        <>
          <PageHead back={{ to: `/cases/${caseId}/evidence`, label: 'Evidence' }} eyebrow={<span className="mono">{f.id}</span>} title={f.name} sub={<>{f.type} from {f.operator} · <Status s={f.status} quiet={f.status !== 'Ready'} /> · cited as <span className="mono">{d.cite}</span></>} actions={<>
            {!isImage && <LinkButton to={`/cases/${caseId}/evidence/${fileId}/preview`} icon={<Table2 size={16} />}>Preview rows</LinkButton>}
            <Button icon={<ShieldCheck size={16} />} onClick={async () => { const r = await evidence.reverify(caseId, fileId); qc.invalidateQueries({ queryKey: [caseId, 'file', fileId] }); toast(r.ok ? 'Hash re-verified: matches the value recorded at receipt.' : 'Hash does not match. The administrator has been told.'); }}>Re-verify hash</Button>
            {edit && s?.roles.some((r) => r === 'IO' || r === 'SV') && <Button icon={<Download size={16} />} onClick={() => setDl(true)}>Download original</Button>}
            {edit && s?.roles.includes('IO') && <LinkButton kind="primary" to={`/cases/${caseId}/evidence/${fileId}/certificate`} icon={<FileSignature size={16} />}>Draft certificate details</LinkButton>}
          </>} />
          <Tabs active={tab} onChange={(k) => setSp({ tab: k })} items={[{ key: 'summary', label: 'Summary' }, ...(isImage ? [] : [{ key: 'quality', label: 'Quality' }]), { key: 'custody', label: 'Chain of custody', count: f.custody.length }, { key: 'used', label: 'Used in', count: d.citedBy.length }]} />
          {tab === 'summary' && <div className="grid">
            {isImage && evidenceImage(f.id) && <section className="span-12 panel"><img className="evimg" src={evidenceImage(f.id)} alt={`Evidence ${f.id}, ${f.name}`} /><p className="small muted" style={{ marginTop: 8 }}>Shown from the stored bytes; the SHA-256 below is of exactly this file. Nothing is read from an image automatically.</p></section>}
            <section className="span-7 panel"><KV rows={[
              ['SHA-256', <span className="mono" style={{ wordBreak: 'break-all' }}>{f.sha256} <CopyBtn text={f.sha256} /></span>], ['Browser hash at upload', <span className="mono" style={{ wordBreak: 'break-all' }}>{f.clientSha256 === f.sha256 ? 'Matches server hash' : f.clientSha256}</span>],
              ['Size', fmtBytes(f.size)], ...(isImage ? [['Media type', f.mime || 'image']] as [string, string][] : [['Rows received', fmtInt(f.rowsTotal)], ['Rows used after cleaning', fmtInt(f.rowsClean)]] as [string, string][]), ['Subject', f.subject ? <Link to={`/cases/${caseId}/subjects/${f.subject}`}>Subject {f.subject}</Link> : 'None'],
              ...(isImage ? [] : [['Format', f.formatMatch ? `${f.formatMatch.name}, ${Math.round(f.formatMatch.score * 100)} percent header match` : 'Mapped by hand'], ['Delimiter', f.delimiter]] as [string, string][]),
              ['Legal authority', <span className="mono">{d.auth?.ref}</span>], ['Received from', `${f.provenance.sender}, ${fmtDate(f.provenance.receivedOn)}, ${f.provenance.medium}`], ['Uploaded by', `${officerName(f.uploadedBy)}, ${fmtDateTime(f.uploadedAt)}`],
              ...(f.excluded ? [['Excluded', `${officerName(f.excluded.by)}, ${fmtDateTime(f.excluded.at)}: ${f.excluded.reason}`] as [string, string]] : []), ...(f.supersededBy ? [['Superseded by', f.supersededBy] as [string, string]] : []),
            ]} /></section>
            <section className="span-5 panel"><h2 style={{ marginBottom: 8 }}>Processing versions</h2><ul className="list-ruled">{d.versions.filter((v) => v.reason.includes(fileId)).map((v) => <li key={v.n} className="small" style={{ padding: '6px 0' }}>Dataset version {v.n}, {fmtDateTime(v.at)}, {officerName(v.by)}</li>)}</ul>
              {edit && s?.roles.includes('IO') && f.status !== 'Superseded' && <Button style={{ marginTop: 12 }} onClick={() => setSup(true)}>Mark superseded by a corrected file</Button>}
              {edit && !isImage && <p style={{ marginTop: 12 }}><Link to={`/cases/${caseId}/evidence/${fileId}/mapping`}>Review column mapping</Link></p>}
            </section>
          </div>}
          {tab === 'quality' && <section className="panel">
            {Object.keys(f.issues).length === 0 ? <p>No problems found while cleaning.</p> : <ul className="list-ruled">{Object.entries(f.issues).map(([k, v]) => <li key={k} className="item"><span className="grow">{FLAG[k] || k}</span><strong className="mono">{fmtInt(v)}</strong></li>)}</ul>}
            <p style={{ marginTop: 12 }}><Link to={`/cases/${caseId}/evidence/${fileId}/quality`}>Open the full data quality report</Link></p>
          </section>}
          {tab === 'custody' && <div className="tablewrap"><table className="t"><thead><tr><th><button>Time (IST)</button></th><th><button>Event</button></th><th><button>Officer</button></th><th><button>Hash</button></th></tr></thead><tbody>
            {f.custody.map((c, i) => <tr key={i}><td className="nowrap small">{fmtDateTime(c.at)}</td><td>{c.what}{c.note && <div className="small muted">Reason: {c.note}</div>}</td><td>{c.by === 'System' ? 'System' : officerName(c.by)}</td><td>{c.hashOk ? 'Matches' : <strong>Does not match</strong>}</td></tr>)}
          </tbody></table></div>}
          {tab === 'used' && <section className="panel">{d.citedBy.length === 0 ? <p>No finding cites rows of this file yet.</p> : <ul className="list-ruled">{d.citedBy.map((x) => <li key={x.id} className="item"><Link to={`/cases/${caseId}/findings/${x.id}`} className="mono">{x.id}</Link><span className="grow">{x.statement}</span><Status s={x.status} quiet={x.status !== 'Verified'} /></li>)}</ul>}</section>}
          {dl && <Confirm title={`Download the original of ${f.name}?`} body={<p>The exact bytes as received. The hash is re-verified at download and your reason is printed in the custody log.</p>} action="Download original" reason onClose={() => setDl(false)} onConfirm={async (r) => { const o = evidence.original(caseId, fileId, r); downloadBlob(o.name, new Blob([o.bytes as unknown as ArrayBuffer])); qc.invalidateQueries({ queryKey: [caseId, 'file', fileId] }); }} />}
          {sup && <SupersedeDialog caseId={caseId} fileId={fileId} onClose={() => setSup(false)} onDone={() => qc.invalidateQueries({ queryKey: [caseId] })} />}
        </>
      );
    }}</Load>
  );
}
function SupersedeDialog({ caseId, fileId, onClose, onDone }: { caseId: string; fileId: string; onClose: () => void; onDone: () => void }) {
  const others = db.files.filter((x) => x.caseId === caseId && x.id !== fileId && x.status !== 'Superseded');
  const [by, setBy] = useState(others[0]?.id || '');
  return <Confirm title={`Mark ${fileId} superseded?`} body={<><p>Analysis switches to the corrected file. This file stays stored and listed; findings that cite it return to Unverified.</p><select className="input" aria-label="Corrected file" value={by} onChange={(e) => setBy(e.target.value)}>{others.map((o) => <option key={o.id} value={o.id}>{o.id} {o.name}</option>)}</select></>} action="Mark superseded" onClose={onClose} onConfirm={async () => { await evidence.supersede(caseId, fileId, by); onDone(); }} />;
}
