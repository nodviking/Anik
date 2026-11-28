// I2 Finding detail and verification: the human check between the data and any report.
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { afterVerify } from '../server/automation';
import { findings, officerName, WORD_WARN } from '../lib/api';
import { Banner, Button, Confirm, Dialog, Field, KV, Load, PageHead, Status, Table, useApi, useToast } from '../components/ui';
import { fmtDateTime, fmtDuration, fmtMsisdn } from '../lib/format';
import { citeName } from '../lib/api';
import { useSession } from '../shells/session';
import { db } from '../server/store';
import type { Citation } from '../server/types';

const CHECKS = ['I opened the cited rows and they say what the statement says.', 'The method (tool, filters, period) fits the question and the scope.', 'The wording states facts from the records and does not claim more than the data.'];
export default function FindingDetail() {
  const { caseId = '', findingId = '' } = useParams();
  if (findingId === 'new') return <NewFinding caseId={caseId} />;
  return <Detail caseId={caseId} findingId={findingId} />;
}
function Detail({ caseId, findingId }: { caseId: string; findingId: string }) {
  const [sp] = useSearchParams();
  const toast = useToast();
  const q = useApi([caseId, 'finding', findingId], () => findings.get(caseId, findingId));
  const qc = useQueryClient();
  const nav = useNavigate();
  const s = useSession();
  const [edit, setEdit] = useState<string | null>(null);
  const [checks, setChecks] = useState<string[]>([]);
  const [reqV, setReqV] = useState(false);
  const [rej, setRej] = useState(false);
  const [sup, setSup] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: [caseId] });
  return (
    <Load q={q}>{(d) => {
      const f = d.f;
      const verifyMode = sp.get('mode') === 'verify' || (f.status === 'Unverified' && f.requestedVerifier === d.me);
      return (
        <>
          <PageHead back={{ to: `/cases/${caseId}/findings`, label: 'Findings and reports' }} title={`Finding ${f.id}`} sub={<><Status s={f.status} quiet={f.status !== 'Verified'} /> · written by {officerName(f.author)}, {fmtDateTime(f.createdAt)}{f.verifier && ` · ${f.status === 'Verified' ? 'verified' : 'decided'} by ${officerName(f.verifier)}, ${fmtDateTime(f.verifiedAt)}`}</>} actions={<>
            {d.isAuthor && f.status === 'Unverified' && <Button onClick={() => setReqV(true)}>Request verification</Button>}
            {(d.isAuthor || s?.roles.includes('IO')) && f.status === 'Verified' && <Button onClick={() => setSup(true)}>Supersede with a new finding</Button>}
            {f.status === 'Unverified' && d.canVerify && <Button onClick={() => setRej(true)}>Reject finding</Button>}
            {f.status === 'Unverified' && (d.canVerify ? <Button kind="primary" disabled={checks.length < 3} why="Tick the three checks first." onClick={async () => { try { await findings.verify(caseId, f.id, checks); refresh(); void afterVerify(caseId, f.id).then((r) => { if (r) toast(r.reports.length ? `Draft reports ${r.reports.join(', ')} updated automatically; originals ${r.allOk ? 'match their hashes' : 'do not all match, the supervisor was alerted'}.` : `Originals rechecked automatically: ${r.allOk ? 'all match' : 'mismatch, the supervisor was alerted'}.`); }); } catch (e) { setErr((e as Error).message); } }}>Verify finding</Button> : d.isAuthor ? <span className="why" style={{ alignSelf: 'center' }}>You cannot verify a finding you wrote. Ask another officer.</span> : null)}
          </>} />
          {f.needsReverify && <Banner>A cited row was excluded or its file superseded after verification. The finding returned to Unverified and needs re-verification.</Banner>}
          {err && <p><strong>{err}</strong></p>}
          <div className="grid">
            <section className="span-8 panel">
              <div className="label">Statement</div>
              {edit != null ? <>
                <textarea className="input" style={{ fontSize: 18, minHeight: 100 }} value={edit} onChange={(e) => setEdit(e.target.value)} aria-label="Statement" />
                {WORD_WARN.test(edit) && <p className="small"><strong>"{edit.match(WORD_WARN)![0]}" claims more than the data. Describe what the records show.</strong></p>}
                <div className="row"><Button kind="primary" onClick={async () => { await findings.edit(caseId, f.id, edit); setEdit(null); refresh(); }}>Save statement</Button><Button onClick={() => setEdit(null)}>Cancel</Button></div>
              </> : <p style={{ fontSize: 20, lineHeight: 1.45 }}>{f.statement}</p>}
              {d.isAuthor && f.status === 'Unverified' && edit == null && <Button small onClick={() => setEdit(f.statement)}>Edit statement</Button>}
              {f.rejectReason && <p><strong>Rejected:</strong> {f.rejectReason}</p>}
              {f.supersededBy && <p>Superseded by <Link to={`/cases/${caseId}/findings/${f.supersededBy}`}>{f.supersededBy}</Link>.</p>}
              {f.versions.length > 0 && <details><summary className="small">Earlier versions ({f.versions.length})</summary>{f.versions.map((v, i) => <p key={i} className="small muted">{fmtDateTime(v.at)}: {v.statement}</p>)}</details>}
            </section>
            <aside className="span-4 panel"><div className="label" style={{ marginBottom: 6 }}>Origin</div>
              <KV rows={[['Produced by', f.origin.label], ['Link', f.origin.ref ? <Link to={f.origin.ref}>Open the {f.origin.kind === 'assistant' ? 'answer' : 'analysis'}</Link> : 'Officer observation'], ['Dataset version', f.datasetVersion], ['Requested verifier', officerName(f.requestedVerifier) || 'None yet']]} />
            </aside>
            {f.status === 'Unverified' && d.canVerify && <section className="span-12 panel" style={{ borderColor: verifyMode ? 'var(--accent)' : undefined }}>
              <h2 style={{ marginBottom: 8 }}>Verification checklist</h2>
              {CHECKS.map((c) => <label key={c} className="check" style={{ marginBottom: 6 }}><input type="checkbox" checked={checks.includes(c)} onChange={(e) => setChecks(e.target.checked ? [...checks, c] : checks.filter((x) => x !== c))} />{c}</label>)}
              <p className="small muted">All three ticks are required before Verify becomes active. The checklist is stored with your name and time.</p>
            </section>}
            {f.checklist && <section className="span-12 panel"><h2 style={{ marginBottom: 8 }}>Checklist recorded</h2><ul>{CHECKS.map((c) => <li key={c}>{c}</li>)}</ul></section>}
            <section className="span-12"><h2 style={{ fontSize: 20, margin: '8px 0 12px' }}>Cited rows ({f.citations.length})</h2>
              <Table rows={d.rows} rowKey={(x) => x.ct.fileId + x.ct.row} onRow={(x) => nav(`/cases/${caseId}/evidence/${x.ct.fileId}/preview?row=${x.ct.row}`)} defaultSort={{ key: 't', dir: 'asc' }} cols={[
                { key: 'c', label: 'Citation', get: (x) => x.ct.row, render: (x) => <span className="cite" title={citeName(x.ct.fileId)}>{x.ct.fileId} : {x.ct.row}</span> },
                { key: 't', label: 'Time (IST)', get: (x) => x.r?.start_ts || x.s?.start_ts || 0, render: (x) => <span className="nowrap small">{fmtDateTime(x.r?.start_ts || x.s?.start_ts, true)}</span> },
                { key: 'w', label: 'Record', get: (x) => x.r?.subject || '', render: (x) => <span className="nowrap">{x.r ? `${x.r.subject} ${x.r.call_type} ${fmtMsisdn(x.r.b_party)} ${fmtDuration(x.r.duration_s)}` : `${x.s?.public_ip}:${x.s?.public_port}`}</span> },
                { key: 'o', label: 'Original row', get: (x) => (x.r || x.s)?.row_text || '', render: (x) => <details className="rowtext" onClick={(e) => e.stopPropagation()}><summary className="mono small">{(x.r || x.s)?.row_text}</summary><div className="mono small">{(x.r || x.s)?.row_text}</div></details> },
              ]} />
            </section>
          </div>
          {reqV && <RequestDialog caseId={caseId} id={f.id} others={d.others} onClose={() => setReqV(false)} onDone={refresh} />}
          {rej && <Confirm title={`Reject finding ${f.id}?`} body={<p>The author is notified with your comment. The finding stays in the list as Rejected.</p>} action="Reject finding" reason reasonLabel="Comment for the author" onClose={() => setRej(false)} onConfirm={async (r) => { await findings.reject(caseId, f.id, r); refresh(); }} />}
          {sup && <Confirm title={`Supersede finding ${f.id} with a new one?`} body={<p>A new Unverified finding is created with the same citations. {f.id} is marked Superseded and links to it.</p>} action="Create new finding" onClose={() => setSup(false)} onConfirm={async () => { const n = await findings.create(caseId, { statement: f.statement, citations: f.citations, origin: { kind: 'officer', ref: `/cases/${caseId}/findings/${f.id}`, label: `Supersedes ${f.id}` } }); await findings.supersede(caseId, f.id, n.id); refresh(); nav(`/cases/${caseId}/findings/${n.id}`); }} />}
        </>
      );
    }}</Load>
  );
}
function RequestDialog({ caseId, id, others, onClose, onDone }: { caseId: string; id: string; others: string[]; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState(others[0] || ''), [err, setErr] = useState<string | null>(null);
  return <Dialog title={`Ask another officer to verify ${id}?`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { try { await findings.requestVerification(caseId, id, v); onDone(); onClose(); } catch (e) { setErr((e as Error).message); } }}>Request verification</Button></>}>
    <p>The officer is notified in the inbox. The request cannot be switched off and stays pinned until resolved.</p>
    <Field label="Verifier" id="vf" error={err}><select id="vf" className="input" value={v} onChange={(e) => setV(e.target.value)}>{[...new Set(others)].map((o) => <option key={o} value={o}>{officerName(o)}</option>)}</select></Field>
  </Dialog>;
}
function NewFinding({ caseId }: { caseId: string }) {
  const nav = useNavigate();
  const [st, setSt] = useState(''), [rows, setRows] = useState(''), [obs, setObs] = useState(false), [err, setErr] = useState<string | null>(null);
  const cites: Citation[] = rows.split(/[,\s]+/).filter(Boolean).map((r) => { const rec = db.records.find((x) => x.record_id === r.toUpperCase() && x.case_id === caseId); return rec ? { fileId: rec.file_id, row: rec.row_no, recordId: rec.record_id } : null; }).filter(Boolean) as Citation[];
  return (
    <>
      <PageHead title="New finding" sub="One or two sentences supported by cited rows." actions={<Button kind="primary" onClick={async () => { try { const f = await findings.create(caseId, { statement: st, citations: cites, origin: { kind: 'officer', label: obs ? 'Officer observation' : 'Written by officer from records' }, observation: obs }); nav(`/cases/${caseId}/findings/${f.id}`); } catch (e) { setErr((e as Error).message); } }}>Save finding</Button>} />
      <div className="panel" style={{ maxWidth: 860 }}>
        <Field label="Statement" required id="st" error={err}><textarea id="st" className="input" value={st} onChange={(e) => setSt(e.target.value)} /></Field>
        {WORD_WARN.test(st) && <p className="small"><strong>"{st.match(WORD_WARN)![0]}" claims more than the data.</strong></p>}
        <Field label="Cited record IDs" id="cr" help={`Separate with commas, for example R-21203. ${cites.length} recognised. Easier: use "Add to findings" on an assistant answer.`}><input id="cr" className="input mono" value={rows} onChange={(e) => setRows(e.target.value)} /></Field>
        <label className="check"><input type="checkbox" checked={obs} onChange={(e) => setObs(e.target.checked)} />Save without citations as an officer observation (labelled as such)</label>
      </div>
    </>
  );
}
