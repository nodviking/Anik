// T3 Enrichment lists: IMEI TAC to handset, IP ranges to service, number series to operator and circle. Versioned,
// with a source note; only the administrator saves a new version. Enrichment shows these values beside records.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { auto, ms } from '../server/automation';
import { AutomationPaused, useAuto } from '../components/automation';
import { Button, Field, PageHead, Tabs } from '../components/ui';
import { fmtDateTime } from '../lib/format';

const NAMES = [['tac', 'IMEI TAC'], ['ip_ranges', 'IP ranges'], ['number_series', 'Number series']] as const;

export default function EnrichmentLists() {
  const [sp, setSp] = useSearchParams();
  const name = (sp.get('list') as (typeof NAMES)[number][0]) || 'tac';
  const qc = useQueryClient();
  const q = useAuto(['reflist', name], () => auto.refList(name));
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const d = q.data;
  const startEdit = () => { if (!d) return; setText(d.rows.map((r) => d.columns.map((c) => r[c]).join(', ')).join('\n')); setNote(''); setEdit(true); setMsg(null); };
  const save = async () => {
    if (!d) return;
    const rows = text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const v = l.split(',').map((x) => x.trim()); return Object.fromEntries(d.columns.map((c, i) => [c, v[i] || ''])); });
    const r = await auto.saveRefList(name, rows, note);
    if (r.ok) { setEdit(false); setMsg(`Saved as version ${r.data.version}. The next refresh of each case uses it.`); qc.invalidateQueries({ queryKey: ['auto', 'reflist', name] }); } else setMsg(r.error);
  };
  return (
    <>
      <PageHead title="Enrichment lists" sub="Reference values shown beside records, never written into them. Each value names its list and version." actions={d?.can_edit && !edit && <Button kind="primary" onClick={startEdit}>Save a new version</Button>} />
      <Tabs active={name} onChange={(k) => { setSp({ list: k }); setEdit(false); setMsg(null); }} items={NAMES.map(([k, l]) => ({ key: k, label: l }))} />
      {q.down ? <AutomationPaused /> : !d ? <p className="muted">{q.error || 'Loading the list.'}</p> : (
        <div className="grid">
          <section className="span-8 panel">
            <div className="panel-head"><h2>{d.title}, version {d.version}</h2><span className="small muted">{d.rows.length} rows</span></div>
            <p className="small muted" style={{ margin: '0 0 8px' }}>Source: {d.source_note}. Saved by {d.by}, {fmtDateTime(ms(d.created_at))}.</p>
            {msg && <p className="small" role="status">{msg}</p>}
            {edit ? <>
              <Field label={`One row per line: ${d.columns.join(', ')}`} id="rows"><textarea id="rows" className="input mono" rows={14} value={text} onChange={(e) => setText(e.target.value)} /></Field>
              <Field label="Source of this version" required id="src"><input id="src" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: unit handset register, November 2026" /></Field>
              <div className="row"><Button kind="primary" disabled={!note.trim()} onClick={save}>Save version {d.version + 1}</Button><Button onClick={() => setEdit(false)}>Cancel</Button></div>
            </> : <div className="tablewrap"><table className="t"><thead><tr>{d.columns.map((c) => <th key={c}><button>{c}</button></th>)}</tr></thead><tbody>
              {d.rows.map((r, i) => <tr key={i}>{d.columns.map((c, j) => <td key={c} className={j === 0 ? 'mono' : ''}>{r[c]}</td>)}</tr>)}</tbody></table></div>}
          </section>
          <section className="span-4 panel"><h2 style={{ marginBottom: 8 }}>Versions</h2><ul className="list-ruled">{d.history.map((h) => <li key={h.version} className="item"><span className="grow">Version {h.version}, {h.count} rows<span className="small muted" style={{ display: 'block' }}>{h.source_note}</span></span><span className="small muted nowrap">{fmtDateTime(ms(h.created_at))}</span></li>)}</ul>
            {!d.can_edit && <p className="small muted" style={{ marginTop: 8 }}>Only the administrator saves new versions.</p>}</section>
        </div>
      )}
    </>
  );
}
