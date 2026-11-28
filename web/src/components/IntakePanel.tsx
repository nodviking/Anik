// Evidence, Intake folder tab: files the unit server took from the case's intake folder. Imported ones carry the
// Automatic tag; held ones say why and wait for a person. Nothing here imports by guessing.
import { Fragment, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { auto, ms, type IntakeFile } from '../server/automation';
import { AutoTag, AutomationPaused, useAuto } from './automation';
import { Button, CopyBtn, Empty, Status } from './ui';
import { fmtBytes, fmtDateTime } from '../lib/format';

export function IntakePanel({ caseId, canAct }: { caseId: string; canAct: boolean }) {
  const qc = useQueryClient();
  const q = useAuto(['intake', caseId], () => auto.intake(caseId), { refetchMs: 5000 });
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  if (q.down) return <AutomationPaused />;
  if (!q.data) return <p className="muted">{q.error || 'Checking the intake folder.'}</p>;
  const d = q.data;
  const act = async (f: IntakeFile, a: 'import_day_first' | 'dismiss') => {
    const r = await auto.resolve(caseId, f, a);
    setMsg(r.ok ? (a === 'dismiss' ? `${f.name} dismissed; it stays held.` : `${f.name} imported with day first dates. A new dataset version is being analysed.`) : r.error);
    qc.invalidateQueries({ queryKey: ['auto'] });
  };
  const held = d.files.filter((f) => f.status !== 'imported');
  return (
    <>
      <section className="panel" style={{ marginBottom: 16 }}>
        <p style={{ marginBottom: 6 }}>Files placed in this folder on the unit server are imported on their own when their layout matches a saved operator format. Anything else waits here for you.</p>
        {!d.metadata_only && <p className="row small" style={{ gap: 8 }}><span className="mono trunc">{d.folder}</span><CopyBtn text={d.folder} label="Copy folder path" /></p>}
        <p className="small muted">Dataset version {d.version ?? 'none yet'}{d.version ? `, ${d.version_files} files` : ''}. {held.length ? `${held.length} file${held.length === 1 ? '' : 's'} waiting for you.` : 'Nothing is waiting.'}</p>
      </section>
      {msg && <p className="small" role="status" style={{ marginBottom: 12 }}>{msg}</p>}
      {d.files.length === 0 ? <Empty text="No file has come through the intake folder yet." /> : (
        <div className="tablewrap"><table className="t"><thead><tr><th><button>File</button></th><th><button>Status</button></th><th><button>Format</button></th><th className="num"><button>Rows</button></th><th><button>Seen</button></th><th><button>Version</button></th><th><button>Action</button></th></tr></thead><tbody>
          {[...d.files].reverse().map((f) => {
            const k = f.sha256 + f.seen_at;
            return (<Fragment key={k}>
              <tr>
                <td><button type="button" className="plainbtn" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}><span className="trunc">{f.name || f.sha256.slice(0, 12)}</span></button><div className="small muted">{fmtBytes(f.size)}</div></td>
                <td>{f.status !== 'imported' ? <Status s={f.status_text} quiet /> : f.job_id ? <AutoTag job={f.job_id} label="Imported automatically" /> : <span className="small muted">{f.status_text}</span>}</td>
                <td className="small">{f.operator ? `${f.operator}, by ${f.req}` : f.status === 'needs_mapping' ? 'No saved format' : 'Not checked'}</td>
                <td className="num">{f.rows ?? ''}</td>
                <td className="small nowrap">{fmtDateTime(ms(f.seen_at))}</td>
                <td className="small">{f.dataset_version ? `v${f.dataset_version}` : 'Not in any'}</td>
                <td>{canAct && f.status === 'ambiguous_dates' && <Button small onClick={() => act(f, 'import_day_first')}>Import day first</Button>}
                  {canAct && f.status === 'needs_mapping' && <span className="small">Map it in Add evidence</span>}
                  {canAct && f.status !== 'imported' && !/Dismissed/.test(f.reason || '') && <Button small kind="text" onClick={() => act(f, 'dismiss')}>Dismiss</Button>}</td>
              </tr>
              {open === k && <tr><td colSpan={7} style={{ background: 'var(--surface-2)' }}>
                {f.reason && <p className="small" style={{ margin: '8px 0' }}>{f.reason}</p>}
                <p className="small muted" style={{ margin: '8px 0 4px' }}>Chain of custody</p>
                <ul className="small" style={{ margin: '0 0 8px', paddingLeft: 18 }}>{(f.custody || []).map((c, i) => <li key={i}>{fmtDateTime(ms(c.at))}: {c.what} ({c.by}){c.hashOk ? '' : ', hash mismatch'}</li>)}</ul>
              </td></tr>}
            </Fragment>);
          })}
        </tbody></table></div>
      )}
    </>
  );
}
