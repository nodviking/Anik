// I1 Findings: short statements supported by cited records, each with a verification status.
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { findings, officerName } from '../lib/api';
import { Button, KV, LinkButton, Load, PageHead, SidePanel, Status, Table, useApi } from '../components/ui';
import { OutcomeTabs } from '../components/OutcomeTabs';
import { initials } from '../shell/util';
import { Cites } from '../components/evidence';
import { fmtDate, fmtDateTime } from '../lib/format';
import { useSession } from '../shells/session';
import { V5Findings } from '../components/v5/outcome';
import { hasV5, useV5Files } from '../components/v5/v5ui';
import { Skeleton as V5Skeleton } from '../components/ui';
import { legacyOn } from '../routeAccess';

function LegacyFindings() {
  const { caseId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const status = sp.get('status') || 'all';
  const open = sp.get('f');
  const q = useApi([caseId, 'findings', status], () => findings.list(caseId, status));
  const nav = useNavigate();
  const s = useSession();
  const setOpen = (id: string | null) => { const n = new URLSearchParams(sp); if (id) n.set('f', id); else n.delete('f'); setSp(n, { replace: true }); };
  return (
    <Load q={q}>{(d) => {
      const cur = d.list.find((f) => f.id === open);
      return (
        <div className={cur ? 'with-panel' : ''}>
          <PageHead title="Findings and reports" sub="Only verified findings enter a report. A different officer verifies." actions={s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit' && <Button kind="primary" icon={<Plus size={18} />} onClick={() => nav(`/cases/${caseId}/findings/new`)}>New finding</Button>} />
          <OutcomeTabs />
          {(() => {
            // Hero: how many findings wait for a second officer, and the first one ready to verify.
            const waiting = d.list.filter((f) => f.status === 'Unverified');
            const first = waiting[0];
            return <section className="fd-hero" data-level="1" aria-label="Awaiting verification">
              <span className="fd-n">{waiting.length}</span>
              <span className="grow"><span className="fd-t">{waiting.length === 1 ? 'finding awaits verification' : 'findings await verification'}</span>{first && <span className="fd-s">{first.id}: {first.statement}</span>}</span>
              {first && first.author !== s?.officer.id && <LinkButton kind="primary" to={`/cases/${caseId}/findings/${first.id}?mode=verify`}>Verify {first.id}</LinkButton>}
              {first && first.author === s?.officer.id && <span className="small muted">You wrote it; another officer verifies.</span>}
            </section>;
          })()}
          <div className="filterbar"><span className="seg">{['all', 'unverified', 'verified', 'rejected', 'superseded'].map((k) => <button key={k} className={status === k ? 'on' : ''} onClick={() => setSp({ status: k })}>{k[0].toUpperCase() + k.slice(1)} {d.counts[k] || 0}</button>)}</span></div>
          <Table rows={d.list} rowKey={(f) => f.id} selected={open} onRow={(f) => setOpen(f.id)} defaultSort={{ key: 'id', dir: 'asc' }} cols={[
            { key: 'id', label: 'ID', get: (f) => f.id, render: (f) => <span className="mono">{f.id}</span>, width: 70 },
            { key: 'statement', label: 'Statement', get: (f) => f.statement, render: (f) => <div className="clamp2" title={f.statement}>{f.statement}</div> },
            { key: 'cites', label: 'Sources', num: true, get: (f) => f.citations.length, render: (f) => <span className="chip plain">{f.citations.length}</span>, width: 100 },
            { key: 'status', label: 'Status', get: (f) => f.status, render: (f) => <Status s={f.status} />, width: 150 },
            { key: 'people', label: 'Author, verifier', get: (f) => officerName(f.author), render: (f) => <span className="avstack" title={`Author ${officerName(f.author)}${f.verifier ? `, verified by ${officerName(f.verifier)}` : ''}`}><span className="avatar sm">{initials(officerName(f.author))}</span>{f.verifier && <span className="avatar sm ink">{initials(officerName(f.verifier))}</span>}</span>, width: 130 },
          ]} />
          {cur && <SidePanel title={`Finding ${cur.id}`} onClose={() => setOpen(null)} footer={<><Button kind="primary" onClick={() => nav(`/cases/${caseId}/findings/${cur.id}${cur.status === 'Unverified' ? '?mode=verify' : ''}`)}>{cur.status === 'Unverified' ? 'Verify or reject' : 'Open finding'}</Button></>}>
            <div className="stack">
              <div className="row"><Status s={cur.status} />{cur.observation && <span className="tag">Officer observation</span>}</div>
              <p style={{ fontSize: 16 }}>{cur.statement}</p>
              <div><div className="label">Sources</div><Cites cites={cur.citations} title={`Sources of ${cur.id}`} /></div>
              <KV rows={[['Author', officerName(cur.author)], ['Created', fmtDateTime(cur.createdAt)], ['Origin', cur.origin.label], ['Verified by', cur.verifier ? `${officerName(cur.verifier)}, ${fmtDate(cur.verifiedAt)}` : 'not yet'], ['Checklist', cur.checklist?.length ? cur.checklist.join('; ') : 'not started']]} />
              {cur.versions.length > 0 && <div><div className="label">History</div><ul className="small">{cur.versions.map((v) => <li key={v.at}>{fmtDateTime(v.at)}: {v.statement}</li>)}</ul></div>}
            </div>
          </SidePanel>}
        </div>
      );
    }}</Load>
  );
}

export default function Findings() {
  const { caseId = '' } = useParams();
  const v = useV5Files(caseId);
  if (v.isLoading) return <V5Skeleton />;
  if (hasV5(v.data) || (!legacyOn() && v.data)) return <V5Findings caseId={caseId} />;
  return <LegacyFindings />;
}
