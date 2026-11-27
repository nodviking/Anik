// Notes drawer on every case page. Shortcut N. Notes are case records, kept on the unit server only.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { notes, officerName } from '../lib/api';
import { Button, SidePanel, useApi, Load } from '../components/ui';
import { fmtDateTime } from '../lib/format';

let open = false;
const subs = new Set<() => void>();
export function openNotes() { open = true; subs.forEach((f) => f()); }
function close() { open = false; subs.forEach((f) => f()); }
const useOpen = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => open);

export function NotesDrawer({ caseId }: { caseId: string }) {
  const isOpen = useOpen();
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.tagName === 'SELECT' || el?.isContentEditable;
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'n' || e.key === 'N') && !/\/(cases|dashboard)$/.test(location.pathname)) { e.preventDefault(); openNotes(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  useEffect(() => () => close(), [caseId]);
  if (!isOpen) return null;
  return <Inner caseId={caseId} />;
}

function Inner({ caseId }: { caseId: string }) {
  const qc = useQueryClient();
  const q = useApi([caseId, 'notes'], () => notes.list(caseId));
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <SidePanel title="Case notes" onClose={close} footer={<Link to={`/cases/${caseId}/notes`}>All notes with versions</Link>}>
      <Load q={q}>{(d) => (
        <div className="stack">
          {d.mode !== 'read' && (
            <div>
              <label htmlFor="quick-note" className="label">New note</label>
              <textarea id="quick-note" className="input" style={{ marginTop: 6 }} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Observation, call with an operator, instruction from a senior" />
              {err && <p className="small" style={{ color: 'var(--danger)' }}>{err}</p>}
              <div className="row" style={{ marginTop: 8 }}>
                <Button kind="primary" small disabled={!body.trim() || busy} onClick={async () => { setBusy(true); setErr(null); try { await notes.save(caseId, null, body.trim(), []); setBody(''); qc.invalidateQueries({ queryKey: [caseId, 'notes'] }); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } }}>Save note</Button>
              </div>
            </div>
          )}
          <ul className="list-ruled">
            {d.notes.slice(0, 12).map((n) => (
              <li key={n.id} style={{ padding: '12px 0' }}>
                <div className="small muted">{officerName(n.author)} · {fmtDateTime(n.createdAt)}</div>
                <div style={{ whiteSpace: 'pre-wrap' }}>{n.body}</div>
              </li>
            ))}
            {d.notes.length === 0 && <li className="muted" style={{ padding: '12px 0' }}>No notes yet.</li>}
          </ul>
        </div>
      )}</Load>
    </SidePanel>
  );
}
