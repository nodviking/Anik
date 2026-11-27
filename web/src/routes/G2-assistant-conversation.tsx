// G2 Assistant conversation: answers that can be checked.
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { assistant, officerName } from '../lib/api';
import { Button, Dialog, Field, Load, PageHead, useApi } from '../components/ui';
import { AnswerView } from '../components/AnswerView';
import { AskBox, ASK_FOOTER } from './G1-assistant-new';
import { useSession } from '../shells/session';
import { fmtDateTime } from '../lib/format';

export default function AssistantConversation() {
  const { caseId = '', threadId = '' } = useParams();
  const q = useApi([caseId, 'thread', threadId], () => assistant.thread(caseId, threadId));
  const qc = useQueryClient();
  const s = useSession();
  const [busy, setBusy] = useState(false);
  const [rename, setRename] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const ask = async (text: string) => { setBusy(true); try { await assistant.ask(caseId, threadId, text); await qc.invalidateQueries({ queryKey: [caseId, 'thread', threadId] }); setTimeout(() => end.current?.scrollIntoView({ behavior: 'smooth' }), 100); } finally { setBusy(false); } };
  useEffect(() => { end.current?.scrollIntoView(); }, [q.data?.t.answers.length]);
  return (
    <Load q={q}>{(d) => {
      const canAct = !!s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit';
      const canAsk = !!s?.roles.some((r) => r === 'IO' || r === 'AN' || r === 'SV');
      const last = d.t.answers[d.t.answers.length - 1];
      return (
        <>
          <PageHead eyebrow={<><span className="mono">{d.t.id}</span>&nbsp;· {officerName(d.t.createdBy)}, {fmtDateTime(d.t.createdAt)}</>} title="Ask" sub={d.t.title.length > 88 ? d.t.title.slice(0, 87) + '…' : d.t.title} actions={d.t.createdBy === s?.officer.id && <Button onClick={() => setRename(true)}>Rename</Button>} />
          <div className="grid">
            <div className="span-12" style={{ maxWidth: 1000 }}>
              {d.t.answers.map((a) => <AnswerView key={a.n} caseId={caseId} threadId={threadId} a={a} canAct={canAct} onChoice={canAsk ? (c) => ask(c.startsWith('Subject ') ? a.question.replace(/\b(he|she|they|it)\b/i, c) + ` (${c})` : c) : undefined} />)}
              <div ref={end} />
              {canAsk && <div style={{ marginTop: 16, position: 'sticky', bottom: 12 }}><AskBox onAsk={ask} busy={busy} /></div>}
              <p className="small muted" style={{ marginTop: 8 }}>{ASK_FOOTER}</p>
              <details className="method"><summary>Case context given to the model</summary><ul className="small" style={{ paddingLeft: 18 }}>{(last?.context || []).map((c) => <li key={c}>{c}</li>)}</ul><p className="small muted">The model receives tool results only, capped at 200 rows. Model: <span className="mono">{last?.model}</span></p></details>
            </div>
          </div>
          {rename && <RenameDialog title={d.t.title} onClose={() => setRename(false)} onSave={async (t) => { await assistant.rename(caseId, threadId, t); qc.invalidateQueries({ queryKey: [caseId] }); }} />}
        </>
      );
    }}</Load>
  );
}
function RenameDialog({ title, onClose, onSave }: { title: string; onClose: () => void; onSave: (t: string) => Promise<void> }) {
  const [t, setT] = useState(title);
  return <Dialog title="Rename this conversation?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { await onSave(t); onClose(); }}>Save name</Button></>}><Field label="Name" id="rn"><input id="rn" className="input" value={t} onChange={(e) => setT(e.target.value)} /></Field></Dialog>;
}
