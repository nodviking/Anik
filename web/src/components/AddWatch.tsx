// Add to watchlist: from any place an identifier appears. The officer gives a reason and chooses the expiry; every
// new dataset version in any case is then checked for it. Needs the unit server.
import { useState } from 'react';
import { Eye } from 'lucide-react';
import { auto, PAUSED, type WatchKind } from '../server/automation';
import { Button, Dialog, Field } from './ui';

const LABEL: Record<WatchKind, string> = { number: 'Number', imei: 'IMEI', imsi: 'IMSI', ip: 'IP address' };

export function AddWatch({ caseId, kind, value, small = true }: { caseId: string; kind: WatchKind; value: string; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [days, setDays] = useState(30);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const r = await auto.watch({ case_id: caseId, kind, value, reason, expires_in_days: days });
    setBusy(false);
    setMsg(r.ok ? { ok: true, text: `On the watchlist as ${r.data.id} until ${new Date(r.data.expires_at * 1000).toLocaleDateString('en-GB')}. You are told when it appears in new data.` }
      : { ok: false, text: /not reachable/.test(r.error) ? PAUSED : r.error });
  };
  return (
    <>
      <Button small={small} icon={<Eye size={15} />} onClick={() => { setOpen(true); setMsg(null); }}>Watch</Button>
      {open && <Dialog title={`Watch ${LABEL[kind]} ${value}?`} onClose={() => setOpen(false)} actions={msg?.ok ? <Button kind="primary" onClick={() => setOpen(false)}>Close</Button> : <>
        <Button onClick={() => setOpen(false)}>Cancel</Button><Button kind="primary" disabled={busy || !reason.trim()} onClick={save}>Add to watchlist</Button></>}>
        {msg?.ok ? <p>{msg.text}</p> : <>
          <p>Every new dataset version in every case on the unit server is checked for it. Members of a case where it appears get the records; others are only told it appears in another case.</p>
          <Field label="Reason" required id="wr"><textarea id="wr" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: linked to all six subjects" /></Field>
          <Field label="Watch for" id="wd"><select id="wd" className="input" value={days} onChange={(e) => setDays(+e.target.value)}>{[7, 14, 30, 90, 180, 365].map((d) => <option key={d} value={d}>{d} days</option>)}</select></Field>
          <p className="small muted">Case {caseId}. You own this entry; a supervisor can see and expire it.</p>
          {msg && <p className="small" style={{ color: 'var(--danger-ink)' }} role="alert">{msg.text}</p>}
        </>}
      </Dialog>}
    </>
  );
}

/** Which watch kind a search text is, or null when it is not an identifier. */
export function watchKindOf(v: string): WatchKind | null {
  const d = v.replace(/\D/g, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v.trim())) return 'ip';
  if (/^(\+?91)?\d{10}$/.test(v.replace(/\s/g, ''))) return 'number';
  if (d.length === 15 && /^40[45]/.test(d)) return 'imsi';
  if (d.length === 14 || d.length === 15) return 'imei';
  return null;
}
