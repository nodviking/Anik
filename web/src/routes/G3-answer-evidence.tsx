// G3 Answer evidence view: a permanent, frozen address for one answer.
import { Link, useNavigate, useParams } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { assistant } from '../lib/api';
import { Button, CopyBtn, KV, Load, PageHead, Table, useApi } from '../components/ui';
import { AnswerView } from '../components/AnswerView';
import { fmtDateTime, fmtDuration, fmtMsisdn } from '../lib/format';
import { citeName } from '../lib/api';
import { useSession } from '../shells/session';

export default function AnswerEvidence() {
  const { caseId = '', threadId = '', answerId = '' } = useParams();
  const q = useApi([caseId, 'answer', threadId, answerId], () => assistant.answer(caseId, threadId, +answerId));
  const nav = useNavigate();
  const s = useSession();
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead back={{ to: `/cases/${caseId}/assistant/${threadId}`, label: 'Conversation' }} title={`Answer ${threadId}/${answerId}`} sub={`Frozen with dataset version ${d.an.datasetVersion}. Later data changes do not alter this page.`} actions={<>
          <CopyBtn text={location.href} label="Copy link" />
          {s?.roles.some((r) => r === 'IO' || r === 'AN') && <Button kind="primary" icon={<RefreshCw size={16} />} onClick={async () => { await assistant.ask(caseId, threadId, d.an.question); nav(`/cases/${caseId}/assistant/${threadId}`); }}>Re-run on current data</Button>}
        </>} />
        <div className="grid">
          <section className="span-7 panel"><AnswerView showQuestion caseId={caseId} threadId={threadId} a={d.an} canAct={false} frozen /></section>
          <section className="span-5 panel"><h2 style={{ marginBottom: 8 }}>How it was produced</h2><KV rows={[['Asked by', d.asker], ['Asked at', fmtDateTime(d.an.at)], ['Language', d.an.lang], ['Tool', <span className="mono">{d.an.call?.tool || 'none'}</span>], ['Parameters', <span className="mono small">{JSON.stringify(d.an.call?.params || {})}</span>], ['Rows used', d.an.call?.rows ?? 0], ['Dataset version', d.an.datasetVersion], ['Model', <span className="small">{d.an.model}</span>]]} /><p style={{ marginTop: 8 }}><Link to={`/cases/${caseId}/assistant/${threadId}`}>Open the whole conversation</Link></p></section>
          <section className="span-12"><h2 style={{ fontSize: 20, margin: '8px 0 12px' }}>All rows the answer rests on</h2>
            <Table rows={d.rows} rowKey={(x) => x.ct.fileId + x.ct.row} onRow={(x) => nav(`/cases/${caseId}/evidence/${x.ct.fileId}/preview?row=${x.ct.row}`)} defaultSort={{ key: 'cite', dir: 'asc' }} cols={[
              { key: 'cite', label: 'Citation', get: (x) => `${citeName(x.ct.fileId)} ${String(x.ct.row).padStart(5, '0')}`, render: (x) => <span className="cite" title={citeName(x.ct.fileId)}>{x.ct.fileId} : {x.ct.row}</span> },
              { key: 'time', label: 'Time (IST)', get: (x) => x.r?.start_ts || x.s?.start_ts || 0, render: (x) => <span className="nowrap small">{fmtDateTime(x.r?.start_ts || x.s?.start_ts, true)}</span> },
              { key: 'what', label: 'Record', get: (x) => x.r ? `${x.r.subject} ${x.r.call_type}` : 'DATA', render: (x) => x.r ? `${x.r.subject} ${x.r.call_type} ${fmtMsisdn(x.r.b_party)} ${fmtDuration(x.r.duration_s)}` : `${x.s?.public_ip}:${x.s?.public_port}` },
              { key: 'row', label: 'Original row', get: (x) => (x.r || x.s)?.row_text || '', render: (x) => <span className="mono small">{(x.r || x.s)?.row_text}</span> },
            ]} />
          </section>
        </div>
      </>
    )}</Load>
  );
}
