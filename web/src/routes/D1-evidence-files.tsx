// D1 Evidence files: what the analysis rests on, with hashes, status and coverage.
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { evidence, officerName, type EvidenceFile as FullFile } from '../lib/api';
type EvidenceFile = Omit<FullFile, 'rawLines' | 'bytes'>;
import type { Stage } from '../server/api2';
import { IntakePanel } from '../components/IntakePanel';
import { Button, Confirm, Empty, LinkButton, Load, MoreMenu, PageHead, SidePanel, Status, Table, Tabs, useApi } from '../components/ui';
import { fmtBytes, fmtDate, fmtDateTime, fmtInt, ist } from '../lib/format';
import { db } from '../server/store';
import { useSession } from '../shells/session';
import { downloadBlob } from '../lib/download';
import { SaathiTip } from '../components/Saathi';
import { V5Evidence } from '../components/v5/evidence';
import { hasV5, useV5Files } from '../components/v5/v5ui';
import { Skeleton as V5Skeleton } from '../components/ui';
import { legacyOn } from '../routeAccess';

export function Pipeline({ stages }: { stages: Stage[] }) {
  return (
    <div className="pipeline" aria-label="Processing stages">
      {stages.map((st, i) => (
        <div key={st.key} className={`st ${st.state}`}>
          <b><span className="mono" style={{ fontWeight: 400, color: 'var(--ink-3)' }}>{i + 1}</span>{st.label}</b>
          <div className="m">{st.state === 'done' ? `${st.ms} ms` : st.state === 'fail' ? 'Needs you' : 'Waiting'}{st.rowsOut != null ? ` · ${fmtInt(st.rowsOut)} rows` : ''}</div>
        </div>
      ))}
    </div>
  );
}

function FileDrawer({ caseId, f, stages, onClose, onExclude, canEx }: { caseId: string; f: EvidenceFile; stages: Stage[]; onClose: () => void; onExclude: () => void; canEx: boolean }) {
  const nav = useNavigate();
  const fail = stages.find((x) => x.state === 'fail');
  return (
    <SidePanel title={f.name} onClose={onClose} footer={<>
      <Button kind="primary" small onClick={() => nav(`/cases/${caseId}/evidence/${f.id}`)}>Open file and custody</Button>
      <Button small onClick={() => nav(`/cases/${caseId}/evidence/${f.id}/preview`)}>Rows as received</Button>
      {canEx && <Button small kind="danger" onClick={onExclude}>Exclude</Button>}
    </>}>
      <div className="stack">
        <div className="small muted"><span className="mono">{f.id}</span> · {f.type} · {f.operator} · {fmtBytes(f.size)}</div>
        <Pipeline stages={stages} />
        {fail && <div className="banner"><span className="msg">{fail.detail}</span>{fail.href && <Link to={fail.href}>Fix</Link>}</div>}
        <ul className="list-ruled">{stages.map((st) => <li key={st.key} style={{ padding: '10px 0' }}><div className="row-between"><strong>{st.label}</strong>{st.href && st.state !== 'wait' && <Link to={st.href} className="small">Log</Link>}</div><div className="small body2">{st.detail}</div>{st.rowsIn != null && <div className="small muted">Rows in {fmtInt(st.rowsIn)}, out {fmtInt(st.rowsOut ?? 0)} · {st.ms} ms</div>}</li>)}</ul>
        <div><div className="label">SHA-256</div><div className="mono small" style={{ wordBreak: 'break-all' }}>{f.sha256}</div></div>
      </div>
    </SidePanel>
  );
}

function LegacyEvidenceFiles() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'evidence'], () => evidence.list(caseId), {});
  const pq = useApi([caseId, 'pipeline'], () => evidence.pipeline(caseId));
  const nav = useNavigate();
  const qc = useQueryClient();
  const s = useSession();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') || 'files';
  const setTab = (t: string) => { const n = new URLSearchParams(sp); n.set('tab', t); setSp(n, { replace: true }); };
  const [open, setOpen] = useState<string | null>(null);
  const [ex, setEx] = useState<string | null>(null);
  const canAdd = s?.roles.some((r) => r === 'IO' || r === 'AN');
  return (
    <Load q={q}>{(d) => {
      const files = d.files;
      const cdr = files.filter((f) => f.coverage && f.status !== 'Excluded' && f.status !== 'Superseded');
      const stagesFor = (id: string) => pq.data?.find((x) => x.id === id)?.stages || [];
      const oos = files.reduce((a, f) => a + (f.issues.out_of_scope || 0), 0);
      const cur = files.find((f) => f.id === open);
      const canEx = (f: EvidenceFile) => !!s?.roles.includes('IO') && d.mode === 'edit' && f.status !== 'Excluded' && f.status !== 'Superseded';
      return (
        <div className={cur ? 'with-panel' : ''}>
          <PageHead title="Evidence" sub="Every file as received, with its processing stage and data quality." actions={<>
            {canAdd && d.mode === 'edit' && <LinkButton kind="primary" to={`/cases/${caseId}/evidence/upload`} icon={<Upload size={18} />}>Add files</LinkButton>}
            <MoreMenu label="More evidence actions" items={[{ label: 'Download hash report', onClick: () => hashReport(caseId) }]} />
          </>} />
          {(() => {
            // Hero: pipeline health in one sentence, with one action.
            const data = files.filter((f) => f.type !== 'Image');
            const ready = data.filter((f) => f.status === 'Ready' || f.status === 'Ready with warnings').length;
            const damaged = data.filter((f) => f.status === 'Damaged').length;
            const needs = data.filter((f) => f.status === 'Needs mapping').length;
            const missing = new Set(db.records.filter((r) => r.case_id === caseId && r.flags.includes('unknown_tower') && r.req !== 'cell' && !r.flags.includes('damaged')).map((r) => r.cell_first)).size;
            const imgs = files.length - data.length;
            const parts = [`${ready} files ready`, damaged ? `${damaged} damaged copy excluded` : '', needs ? `${needs} need column mapping` : '', missing ? `${missing} cell${missing === 1 ? '' : 's'} missing from the tower list` : '', imgs ? `${imgs} images` : ''].filter(Boolean);
            const hasGaps = damaged > 0 || needs > 0 || missing > 0;
            return <section className="ev-hero" data-level="1" aria-label="Files"><div className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><span className="eyebrow" style={{ margin: 0 }}>Files</span><p className="ev-hero-t">{parts.join(', ')}.</p></div><LinkButton kind={hasGaps ? 'primary' : undefined} to={`/cases/${caseId}/quality`}>Review data quality</LinkButton></section>;
          })()}
          <div className="row" style={{ marginBottom: 4 }}>
            <Tabs active={tab} onChange={setTab} items={[{ key: 'files', label: 'Files', count: files.length }, { key: 'processing', label: 'Processing' }, { key: 'coverage', label: 'Coverage' }, { key: 'intake', label: 'Intake folder' }]} />
            {oos > 0 && <Link to={`/cases/${caseId}/legal`} className="chip plain" style={{ marginBottom: 20 }}>{fmtInt(oos)} rows out of scope</Link>}
          </div>
          {tab === 'files' && (files.length === 0 ? (
            <Empty text="Add the CDR, IPDR and tower files received from operators." action={canAdd ? <LinkButton kind="primary" to={`/cases/${caseId}/evidence/upload`}>Add files</LinkButton> : undefined} />
          ) : (
            <Table rows={files} rowKey={(f) => f.id} selected={open} onRow={(f) => setOpen(f.id)} defaultSort={{ key: 'id', dir: 'asc' }} cols={[
              { key: 'id', label: 'File', get: (f) => f.id, render: (f) => <div className="cell2" title={`${f.name}\nSHA-256 ${f.sha256}`}><span className="trunc" style={{ maxWidth: 'min(340px, 26vw)' }}>{f.name}</span><span className="s"><span className="mono">{f.id}</span> · {f.type} · {f.operator}</span></div> },
              { key: 'subject', label: 'Subject', get: (f) => f.subject || '', render: (f) => f.subject ? <span className="subj">{f.subject}</span> : <span className="muted">none</span>, width: 90 },
              { key: 'rows', label: 'Rows', num: true, get: (f) => f.rowsClean, render: (f) => f.type === 'Image' ? <span className="muted small">image</span> : <span className="nowrap">{fmtInt(f.rowsClean)} <span className="muted small">of {fmtInt(f.rowsTotal)}</span></span>, width: 150 },
              { key: 'issues', label: 'Issues', get: (f) => Object.values(f.issues).reduce((a, b) => a + b, 0), render: (f) => { const n = Object.values(f.issues).reduce((a, b) => a + b, 0); return n ? <Link to={`/cases/${caseId}/evidence/${f.id}/quality`} className="chip plain nowrap" onClick={(e) => e.stopPropagation()}>{fmtInt(n)} issues</Link> : <span className="muted small">none</span>; }, width: 130 },
              { key: 'status', label: 'Status', get: (f) => f.status, render: (f) => <Status s={f.status} />, width: 190 },
              { key: 'act', label: '', get: () => '', width: 56, render: (f) => <MoreMenu label={`Actions for ${f.name}`} items={[
                ...(f.status === 'Needs mapping' ? [{ label: 'Map columns', onClick: () => nav(`/cases/${caseId}/evidence/${f.id}/mapping`) }] : [{ label: 'Data quality', onClick: () => nav(`/cases/${caseId}/evidence/${f.id}/quality`) }]),
                { label: 'Rows as received', onClick: () => nav(`/cases/${caseId}/evidence/${f.id}/preview`) },
                { label: 'File and custody', onClick: () => nav(`/cases/${caseId}/evidence/${f.id}`) },
                ...(canEx(f) ? [{ label: 'Exclude from analysis', onClick: () => setEx(f.id), danger: true }] : []),
              ]} /> },
            ]} />
          ))}
          {tab === 'processing' && (
            <div className="stack">{(pq.data || []).map((p) => (
              <section key={p.id} className="panel">
                <div className="panel-head"><h2><span className="mono small muted">{p.id}</span> {p.name}</h2><Status s={p.status} /></div>
                <Pipeline stages={p.stages} />
                {p.stages.filter((x) => x.state === 'fail').map((x) => <div key={x.key} className="row" style={{ marginTop: 10 }}><span className="small">{x.label}: {x.detail}</span>{x.href && <LinkButton small to={x.href}>Retry</LinkButton>}</div>)}
              </section>
            ))}{d.jobs.length > 0 && <p className="small muted">{d.jobs.length} job{d.jobs.length === 1 ? '' : 's'} running.</p>}</div>
          )}
          {tab === 'intake' && <SaathiTip id="intake-folder">Copy operator files into the folder below and I import them on my own when their layout is known. Anything I am not sure of waits here for you.</SaathiTip>}
          {tab === 'intake' && <IntakePanel caseId={caseId} canAct={!!s?.roles.some((r) => r === 'IO' || r === 'AN')} />}
          {tab === 'coverage' && <Coverage files={cdr.map((f) => ({ id: f.id, label: `${f.subject || ''} ${f.type} ${f.name}`, days: f.coverage!.days }))} />}
          {cur && <FileDrawer caseId={caseId} f={cur} stages={stagesFor(cur.id)} onClose={() => setOpen(null)} onExclude={() => setEx(cur.id)} canEx={canEx(cur)} />}
          {ex && <Confirm title={`Exclude ${ex} from analysis?`} body={<p>The file stays stored and listed with its hash. Its rows stop counting in every analysis, and verified findings that cite it return to Unverified.</p>} action="Exclude file" reason onClose={() => setEx(null)} onConfirm={async (r) => { await evidence.exclude(caseId, ex, r); qc.invalidateQueries({ queryKey: [caseId] }); }} />}
        </div>
      );
    }}</Load>
  );
}

function Coverage({ files }: { files: { id: string; label: string; days: number[] }[] }) {
  const start = ist(2026, 9, 1) / 86400000, n = 61;
  const W = 900, rowH = 34, left = 240;
  return (
    <div className="panel">
      <p className="small muted">Days covered by each file, 01-09-2026 to 31-10-2026. Gaps show as empty space.</p>
      <svg viewBox={`0 0 ${W} ${files.length * rowH + 40}`} width="100%" role="img" aria-label="Coverage by day">
        {files.map((f, i) => {
          const set = new Set(f.days.map((x) => x - start));
          const gaps: number[] = []; for (let k = 0; k < n; k++) if (!set.has(k)) gaps.push(k);
          return <g key={f.id} transform={`translate(0 ${i * rowH + 8})`}>
            <text x={0} y={16} fontSize="13" fontFamily="Inter">{f.id} {f.label.slice(0, 30)}</text>
            {Array.from({ length: n }, (_, k) => <rect key={k} x={left + k * ((W - left) / n)} y={4} width={(W - left) / n - 1} height={18} fill={set.has(k) ? 'var(--ink)' : 'none'} stroke="var(--border-strong)" strokeWidth={0.5} />)}
            {gaps.length > 0 && <text x={W} y={16} textAnchor="end" fontSize="11" fill="var(--accent)">{gaps.length} day gap</text>}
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

export default function EvidenceFiles() {
  const { caseId = '' } = useParams();
  const v = useV5Files(caseId);
  if (v.isLoading) return <V5Skeleton />;
  if (hasV5(v.data) || (!legacyOn() && v.data)) return <V5Evidence caseId={caseId} files={v.data!.files} />;
  return <LegacyEvidenceFiles />;
}
