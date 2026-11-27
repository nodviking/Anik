// N4 Operator format detail
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { reference } from '../lib/api';
import { Button, Confirm, Field, KV, Load, PageHead, Status, useApi } from '../components/ui';
import { CDR_FIELDS, IPDR_FIELDS, TOWER_FIELDS } from '../server/ingest';
import { fmtDateTime } from '../lib/format';

export default function OperatorFormatDetail() {
  const { formatId = '' } = useParams();
  const q = useApi(['format', formatId], () => reference.format(formatId));
  const qc = useQueryClient();
  const [file, setFile] = useState('');
  const [res, setRes] = useState<{ rows: number; errors: number; missing: string[]; score: number } | null>(null);
  const [retire, setRetire] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Load q={q}>{(d) => {
      const F = { ...CDR_FIELDS, ...IPDR_FIELDS, ...TOWER_FIELDS } as Record<string, string>;
      return (
        <>
          <PageHead title={d.f.name} sub={<>{d.f.operator} · {d.f.recordType} · version {d.f.version} · saved by {d.savedBy} · <Status s={d.f.status} quiet={d.f.status !== 'Approved'} /></>} actions={<>
            {d.canRetire && d.f.status !== 'Retired' && <Button onClick={() => setRetire(true)}>Retire format</Button>}
            {d.canApprove && d.f.status === 'Awaiting approval' && <Button kind="primary" onClick={async () => { try { await reference.approveFormat(d.f.id); qc.invalidateQueries(); } catch (e) { setErr((e as Error).message); } }}>Approve format</Button>}
          </>} />
          {err && <p><strong>{err}</strong></p>}
          <div className="grid">
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>Mappings</h2><table className="t"><thead><tr><th><button>File column</button></th><th><button>Standard field</button></th></tr></thead><tbody>{Object.entries(d.f.mapping).map(([k, v]) => <tr key={k}><td>{k}</td><td>{F[v] || v}</td></tr>)}</tbody></table>
              {Object.keys(d.f.callTypes).length > 0 && <><div className="label" style={{ marginTop: 12 }}>Call type labels</div><p className="mono small">{Object.entries(d.f.callTypes).map(([k, v]) => `${k} = ${v}`).join(', ')}</p></>}</section>
            <section className="span-6 panel"><h2 style={{ marginBottom: 8 }}>How a file is recognised</h2><KV rows={[['Header fingerprint', <span className="mono small">{d.f.fingerprint.join(', ')}</span>], ['Rule', 'Normalised header names, count and order compared; 90 percent or more applies the format automatically'], ['Date format', d.f.dateFormat === 'DMY' ? 'DD-MM-YYYY' : d.f.dateFormat === 'MDY' ? 'MM-DD-YYYY' : 'YYYY-MM-DD']]} /></section>
            <section className="span-12 panel"><h2 style={{ marginBottom: 8 }}>Test on a file</h2>
              {d.canTest && <div className="row"><Field label="File from an authorised case" id="tf"><select id="tf" className="input" style={{ minWidth: 360 }} value={file} onChange={(e) => setFile(e.target.value)}><option value="">Choose a file</option>{d.files.map((f) => <option key={f.id} value={f.id}>{f.caseId} {f.id} {f.name}</option>)}</select></Field><Button disabled={!file} onClick={async () => { setRes(await reference.testFormat(d.f.id, file)); qc.invalidateQueries({ queryKey: ['format', formatId] }); }}>Test on file</Button></div>}
              {res && <p>{res.rows} rows read, {res.errors} date errors, header match {Math.round(res.score * 100)} percent{res.missing.length ? `; columns missing in file: ${res.missing.join(', ')}` : ''}. Nothing was changed.</p>}
              <table className="t"><thead><tr><th><button>Tested</button></th><th><button>File</button></th><th className="num"><button>Rows</button></th><th className="num"><button>Errors</button></th></tr></thead><tbody>{d.f.tests.map((t, i) => <tr key={i}><td className="nowrap small">{fmtDateTime(t.at)}</td><td>{t.file}</td><td className="num">{t.rows}</td><td className="num">{t.errors}</td></tr>)}{!d.f.tests.length && <tr><td colSpan={4} style={{ padding: 12 }} className="muted">No tests yet.</td></tr>}</tbody></table>
            </section>
          </div>
          {retire && <Confirm title={`Retire format ${d.f.name}?`} body={<p>It is no longer used for automatic matching. Files already processed keep their mapping.</p>} action="Retire format" onClose={() => setRetire(false)} onConfirm={async () => { await reference.retireFormat(d.f.id); qc.invalidateQueries(); }} />}
        </>
      );
    }}</Load>
  );
}
