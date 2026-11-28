// D4 Column mapping: proposed from saved formats, checked against a live preview.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { evidence } from '../lib/api';
import { Banner, Button, Dialog, Field, Load, PageHead, useApi, Status } from '../components/ui';
import { fmtDateTime, fmtMsisdn, toE164 } from '../lib/format';
import { parseStamp, mapCallType, type DateOrder } from '../server/ingest';
import { V5Mapping } from '../components/v5/evidence';

function LegacyColumnMapping() {
  const { caseId = '', fileId = '' } = useParams();
  const q = useApi([caseId, 'mapping', fileId], () => evidence.mapping(caseId, fileId));
  return <Load q={q}>{(d) => <Mapper d={d} caseId={caseId} fileId={fileId} />}</Load>;
}
type D = Awaited<ReturnType<typeof evidence.mapping>>;
function Mapper({ d, caseId, fileId }: { d: D; caseId: string; fileId: string }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [m, setM] = useState<Record<string, string>>(d.f.mapping || {});
  const [order, setOrder] = useState<DateOrder>((d.f.dateFormat as DateOrder) || (d.readings.length === 1 ? d.readings[0] : 'DMY'));
  const [target, setTarget] = useState(d.target || '');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveFmt, setSaveFmt] = useState(false);
  const [fmtName, setFmtName] = useState(`${d.f.operator} ${d.f.type}`);
  useEffect(() => { document.title = 'Column mapping · ANIK'; }, []);
  const idx = (f: string) => d.f.header.findIndex((h) => m[h] === f);
  const preview = useMemo(() => d.examples.map((r) => {
    const g = (f: string) => { const i = idx(f); return i >= 0 ? r[i] : ''; };
    const ts = idx('datetime') >= 0 ? parseStamp(g('datetime'), undefined, order) : parseStamp(g('date'), g('time'), order);
    const a = toE164(g('calling_no')), b = toE164(g('called_no'));
    const other = idx('other_party') >= 0 ? toE164(g('other_party')) : a === target ? b : a;
    return { ts, other, type: mapCallType(g('call_type'), {}) || g('call_type'), dur: g('duration'), cell: g('cell_first') };
  }), [m, order, target, d.examples]); // eslint-disable-line react-hooks/exhaustive-deps
  const ambiguous = d.readings.length > 1;
  const unmapped = d.f.header.filter((h) => !m[h]);
  const missingReq = d.f.type === 'CDR' ? [['other_party', 'called_no'], ['datetime', 'date'], ['call_type']].filter((alts) => !alts.some((a) => Object.values(m).includes(a))).length : 0;
  const apply = async () => {
    setBusy(true); setErr(null);
    try { await evidence.apply(caseId, fileId, m, order, target ? toE164(target) || target : undefined); qc.invalidateQueries({ queryKey: [caseId] }); nav(`/cases/${caseId}/evidence/${fileId}/quality`); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const ex = (h: string) => d.examples.find((r) => r[d.f.header.indexOf(h)])?.[d.f.header.indexOf(h)] || '';
  return (
    <>
      <PageHead title="Column mapping" sub={<>{d.f.id} {d.f.name} · {d.f.rowsTotal} rows</>} actions={<><Button onClick={() => setSaveFmt(true)}>Save as new operator format</Button><Button kind="primary" disabled={busy || d.mode !== 'edit'} onClick={apply}>{busy ? 'Processing all rows' : 'Apply mapping'}</Button></>} />
      {d.f.formatMatch && d.f.formatMatch.score >= 0.9 ? <Banner>Matched saved format {d.f.formatMatch.name}: header names, count and order agree ({Math.round(d.f.formatMatch.score * 100)} percent). Check the preview and apply.</Banner>
        : <Banner>No saved format matched closely{d.f.formatMatch ? ` (nearest: ${d.f.formatMatch.name}, ${Math.round(d.f.formatMatch.score * 100)} percent)` : ''}. The mapping below is proposed from the header words.</Banner>}
      {err && <p role="alert"><strong>{err}</strong></p>}
      <div className="grid">
        <section className="span-7 panel flush">
          <div className="panel-head"><h2>Columns</h2><span className="small muted">{unmapped.length ? `${unmapped.length} unmapped` : missingReq ? `${missingReq} required field${missingReq > 1 ? 's' : ''} not yet chosen` : 'All columns mapped'}</span></div>
          <table className="t"><thead><tr><th><button>File column</button></th><th><button>Example value</button></th><th><button>Standard field</button></th></tr></thead><tbody>
            {d.f.header.map((h) => <tr key={h} style={!m[h] ? { background: 'var(--accent-7)' } : undefined}><td><strong>{h}</strong></td><td className="mono small">{ex(h)}</td><td><select className="input" aria-label={`Field for ${h}`} value={m[h] || ''} onChange={(e) => setM({ ...m, [h]: e.target.value })}><option value="">Choose a field</option>{Object.entries(d.fields).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td></tr>)}
          </tbody></table>
          {d.f.type === 'CDR' && <p className="small muted" style={{ padding: 16 }}>Required for CDR: B-party (other party or called number), start time and call type.</p>}
        </section>
        <aside className="span-5 stack">
          {d.f.type === 'CDR' && <section className="panel"><h2 style={{ marginBottom: 8 }}>Target number</h2><p className="small">The target decides direction (incoming or outgoing). Confirm it.</p>
            <Field label="Target number" id="tg"><select id="tg" className="input mono" value={target} onChange={(e) => setTarget(e.target.value)}>{[d.target, ...d.subjects.map((s) => s.number)].filter((x, i, a) => x && a.indexOf(x) === i).map((n) => <option key={n!} value={n!}>{fmtMsisdn(n!)}</option>)}</select></Field></section>}
          <section className="panel"><h2 style={{ marginBottom: 8 }}>Date format</h2>
            {ambiguous && <p><strong>Dates in this file can be read two ways. Choose the format that matches the operator letter.</strong></p>}
            <div className="radio-cards">{(['DMY', 'MDY', 'YMD'] as DateOrder[]).map((o) => <label key={o} className={order === o ? 'on' : ''}><input type="radio" checked={order === o} onChange={() => setOrder(o)} /><span><strong>{o === 'DMY' ? 'DD-MM-YYYY' : o === 'MDY' ? 'MM-DD-YYYY' : 'YYYY-MM-DD'}</strong>{ambiguous && d.readings.includes(o) && <span className="small"><br />{d.examples.slice(0, 3).map((r, i) => { const di = d.f.header.findIndex((h) => ['date', 'datetime'].includes(m[h])); const ti = d.f.header.findIndex((h) => m[h] === 'time'); const ts = di >= 0 ? parseStamp(r[di], ti >= 0 ? r[ti] : undefined, o) : null; return <span key={i} className="mono">{r[di]} reads as {ts ? fmtDateTime(ts) : 'invalid'}<br /></span>; })}</span>}</span></label>)}</div>
          </section>
          <section className="panel"><h2 style={{ marginBottom: 8 }}>Preview, normalised</h2>
            <table className="t"><thead><tr><th><button>Time IST</button></th><th><button>Other number</button></th><th><button>Type</button></th></tr></thead><tbody>
              {preview.map((p, i) => <tr key={i}><td className="mono small">{p.ts ? fmtDateTime(p.ts) : <strong>invalid</strong>}</td><td className="mono small">{p.other ? fmtMsisdn(p.other) : ''}</td><td className="small">{p.type}</td></tr>)}
            </tbody></table>
            <p className="small muted" style={{ marginTop: 8 }}>Numbers become +91 and ten digits; times are IST; durations in seconds.</p>
          </section>
        </aside>
      </div>
      {saveFmt && <Dialog title="Save this mapping as a new operator format?" onClose={() => setSaveFmt(false)} actions={<><Button onClick={() => setSaveFmt(false)}>Cancel</Button><Button kind="primary" onClick={async () => { await evidence.saveFormat(caseId, fileId, fmtName); setSaveFmt(false); }}>Save format</Button></>}>
        <p>The format becomes available to the unit after supervisor approval. <Status s="Awaiting approval" quiet /></p>
        <Field label="Format name" id="fn"><input id="fn" className="input" value={fmtName} onChange={(e) => setFmtName(e.target.value)} /></Field>
      </Dialog>}
    </>
  );
}

export default function ColumnMapping() {
  const { caseId = '', fileId = '' } = useParams();
  if (/-F\d{3}-[0-9a-f]{4}$/.test(fileId)) return <V5Mapping caseId={caseId} fileId={fileId} />;
  return <LegacyColumnMapping />;
}
