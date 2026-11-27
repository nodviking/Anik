// H3 Board versions: restore creates a new version; nothing is overwritten.
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { boards, officerName } from '../lib/api';
import { Button, Confirm, Dialog, Field, Load, PageHead, useApi } from '../components/ui';
import { BoardScene, bounds } from '../components/BoardCanvas';
import { fmtDateTime } from '../lib/format';
import { useSession } from '../shells/session';

export default function BoardVersions() {
  const { caseId = '', boardId = '' } = useParams();
  const q = useApi([caseId, 'board', boardId], () => boards.get(caseId, boardId));
  const qc = useQueryClient();
  const s = useSession();
  const [sel, setSel] = useState<number | null>(null);
  const [cmp, setCmp] = useState(false);
  const [restore, setRestore] = useState<number | null>(null);
  const [name, setName] = useState<number | null>(null);
  return (
    <Load q={q}>{(d) => {
      const vs = d.b.versions;
      const v = vs.find((x) => x.n === sel) || vs[vs.length - 1];
      const curIds = new Set(d.b.state.cards.map((c) => c.id)), vIds = new Set(v.state.cards.map((c) => c.id));
      const added = d.b.state.cards.filter((c) => !vIds.has(c.id)), removed = v.state.cards.filter((c) => !curIds.has(c.id));
      const changed = v.state.cards.filter((c) => { const n = d.b.state.cards.find((x) => x.id === c.id); return n && (n.x !== c.x || n.y !== c.y || n.title !== c.title || n.marker !== c.marker); });
      const bb = bounds(v.state);
      const canEdit = s?.roles.some((r) => r === 'IO' || r === 'AN') && d.mode === 'edit';
      return (
        <>
          <PageHead title={`Versions of ${d.b.id}`} sub="Saved automatically every 10 minutes of editing and on every share. Restore creates a new version identical to the old one." />
          <div className="grid">
            <section className="span-4 panel flush"><ul className="list-ruled">{vs.slice().reverse().map((x) => <li key={x.n} className="item" style={{ padding: '10px 16px', cursor: 'pointer', background: v.n === x.n ? 'var(--accent-12)' : undefined }} onClick={() => setSel(x.n)}><div className="grow"><div className="t">Version {x.n}{x.name ? `: ${x.name}` : ''}</div><div className="small muted">{fmtDateTime(x.at)} · {officerName(x.by)} · {x.reason}</div></div></li>)}</ul></section>
            <section className="span-8 stack">
              <div className="row">{canEdit && <Button onClick={() => setName(v.n)}>Name this version</Button>}<Button onClick={() => setCmp(!cmp)}>{cmp ? 'Hide comparison' : 'Compare with current'}</Button>{canEdit && <Button kind="primary" onClick={() => setRestore(v.n)}>Restore version {v.n}</Button>}</div>
              {cmp && <div className="panel small"><strong>Compared with the current board:</strong> {added.length} added ({added.map((c) => c.title).join(', ') || 'none'}), {removed.length} removed ({removed.map((c) => c.title).join(', ') || 'none'}), {changed.length} changed ({changed.map((c) => c.title).join(', ') || 'none'}).</div>}
              <div className="boardcanvas" style={{ height: 480 }}><svg viewBox={`${bb.x} ${bb.y} ${bb.w} ${bb.h}`} width="100%" height="100%" aria-label={`Version ${v.n}, read-only`}><BoardScene st={v.state} /></svg></div>
            </section>
          </div>
          {restore != null && <Confirm title={`Restore version ${restore} of ${d.b.id}?`} body={<p>A new version identical to version {restore} is created. The current state stays in the history.</p>} action="Restore version" onClose={() => setRestore(null)} onConfirm={async () => { await boards.restore(caseId, boardId, restore); qc.invalidateQueries({ queryKey: [caseId] }); }} />}
          {name != null && <NameDialog onClose={() => setName(null)} onSave={async (t) => { await boards.nameVersion(caseId, boardId, name, t); qc.invalidateQueries({ queryKey: [caseId] }); }} />}
        </>
      );
    }}</Load>
  );
}
function NameDialog({ onClose, onSave }: { onClose: () => void; onSave: (t: string) => Promise<void> }) {
  const [t, setT] = useState('');
  return <Dialog title="Name this version?" onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" disabled={!t.trim()} onClick={async () => { await onSave(t); onClose(); }}>Save name</Button></>}><Field label="Name" id="vn"><input id="vn" className="input" value={t} onChange={(e) => setT(e.target.value)} placeholder="Before ACP briefing" /></Field></Dialog>;
}
