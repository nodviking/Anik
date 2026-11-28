// D2 Add evidence files: hashed in the browser during upload and again on the server.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { takeFiles } from '../lib/handoff';
import { useQueryClient } from '@tanstack/react-query';
import { Download, Upload } from 'lucide-react';
import { evidence, ApiError } from '../lib/api';
import { Banner, Button, Field, Load, PageHead, ReqNote, Status, useApi, Dialog } from '../components/ui';
import { sha256Browser } from '../lib/sha256';
import { fmtBytes, toInputDate, nowIst, fromInputDateTime } from '../lib/format';
import { downloadBlob } from '../lib/download';
import { guessType, isExecutable, isXlsx, matchFormat, loadXlsx, parseTable } from '../server/ingest';
import type { FileType } from '../server/types';

interface Item { file: File; bytes?: Uint8Array; hash?: string; progress: number; type?: FileType; operator?: string; state: 'hashing' | 'ready' | 'uploading' | 'done' | 'error' | 'duplicate'; msg?: string; resultId?: string; dupReason?: string }

export default function AddEvidence() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'evidence'], () => evidence.list(caseId));
  const nav = useNavigate();
  const qc = useQueryClient();
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const [prov, setProv] = useState({ authorityId: '', sender: 'Airtel nodal officer', receivedOn: toInputDate(nowIst()), medium: 'Official email (nodal officer)' });
  const [zipPw, setZipPw] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (q.data?.auth[0] && !prov.authorityId) setProv((p) => ({ ...p, authorityId: q.data!.auth[0].id })); }, [q.data, prov.authorityId]);
  const add = async (fl: FileList | File[]) => {
    for (const file of Array.from(fl)) {
      if (/\.zip$/i.test(file.name)) { setZipPw(file); continue; }
      const it: Item = { file, progress: 0, state: 'hashing' };
      setItems((x) => [...x, it]);
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (isExecutable(bytes, file.name)) { update(file, { state: 'error', msg: 'Executable files and files with macros are not accepted.' }); continue; }
      for (let p = 20; p <= 80; p += 30) { await new Promise((r) => setTimeout(r, 120)); update(file, { progress: p }); }
      const hash = await sha256Browser(bytes);
      let type: FileType = 'Other', operator = 'Unknown';
      try { if (isXlsx(bytes)) await loadXlsx(); const t = parseTable(bytes, file.name); const m = matchFormat(t.header); type = m.format && m.score >= 0.9 ? m.format.recordType : guessType(t.header); operator = m.format && m.score >= 0.6 ? m.format.operator : 'Unknown'; } catch { /* unknown */ }
      update(file, { bytes, hash, progress: 100, state: 'ready', type, operator });
    }
  };
  // Files dropped on this case's folder on the Cases page.
  const took = useRef(false);
  useEffect(() => { if (took.current || !q.data) return; took.current = true; const fl = takeFiles(caseId); if (fl.length) add(fl); }, [q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const update = (f: File, patch: Partial<Item>) => setItems((x) => x.map((i) => (i.file === f ? { ...i, ...patch } : i)));
  const upload = async () => {
    for (const it of items.filter((i) => i.state === 'ready' || (i.state === 'duplicate' && i.dupReason))) {
      update(it.file, { state: 'uploading' });
      try {
        const f = await evidence.upload(caseId, it.file.name, it.bytes!, it.hash!, { authorityId: prov.authorityId, sender: prov.sender, receivedOn: fromInputDateTime(prov.receivedOn)!, medium: prov.medium }, it.type, it.dupReason);
        update(it.file, { state: 'done', resultId: f.id, msg: f.status === 'Needs mapping' ? 'Stored. Needs column mapping.' : 'Stored. Processing in the background.' });
      } catch (e) {
        const er = e as ApiError;
        update(it.file, er.status === 409 ? { state: 'duplicate', msg: er.message } : { state: 'error', msg: er.message });
      }
    }
    qc.invalidateQueries({ queryKey: [caseId] });
  };
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Add evidence files" sub="Drop files, record where they came from, then review what the system detected." actions={<><Button onClick={() => nav(`/cases/${caseId}/evidence`)}>Back to files</Button><Button kind="primary" icon={<Upload size={18} />} disabled={!d.hasAuthority || !items.some((i) => i.state === 'ready' || (i.state === 'duplicate' && i.dupReason))} onClick={upload}>Upload and process</Button></>} />
        {!d.hasAuthority ? <Banner link={{ label: 'Record legal authority', to: `/cases/${caseId}/legal` }}>Add the legal authority for this case before adding files.</Banner> : (
          <div className="grid">
            <div className="span-8 stack">
              <div className="empty" role="button" tabIndex={0} style={{ padding: 48, borderWidth: 2, borderColor: over ? 'var(--accent)' : undefined, background: over ? 'var(--accent-7)' : undefined, cursor: 'pointer' }}
                onClick={() => input.current?.click()} onKeyDown={(e) => { if (e.key === 'Enter') input.current?.click(); }}
                onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}>
                <p><strong>Drop files here</strong> or press to choose. Many files at once are fine.</p>
                <p className="small muted">CDR, IPDR, tower lists and subscriber details as CSV, TXT or XLSX. Password-protected ZIP files ask for the password, which is not stored.</p>
                <input ref={input} type="file" multiple hidden onChange={(e) => e.target.files && add(e.target.files)} />
              </div>
              {items.length > 0 && <div className="panel flush"><table className="t"><thead><tr><th><button>File</button></th><th><button>Detected type</button></th><th><button>SHA-256 in browser</button></th><th><button>State</button></th><th><button>Action</button></th></tr></thead><tbody>
                {items.map((it) => <tr key={it.file.name + it.file.size}>
                  <td>{it.file.name}<div className="small muted">{fmtBytes(it.file.size)} · {it.operator || 'reading header'}</div></td>
                  <td>{it.state === 'ready' ? <select className="input" aria-label="Type" value={it.type} onChange={(e) => update(it.file, { type: e.target.value as FileType })}>{['CDR', 'IPDR', 'Tower list', 'Subscriber details', 'Other'].map((x) => <option key={x}>{x}</option>)}</select> : it.type}</td>
                  <td className="mono small">{it.hash ? it.hash.slice(0, 16) + '...' : `${it.progress} percent hashed`}</td>
                  <td>{it.state === 'done' ? <><Status s="Stored" quiet /> <span className="small">{it.msg} <Link to={`/cases/${caseId}/evidence/${it.resultId}`}>{it.resultId}</Link></span></> : it.state === 'duplicate' ? <div className="small"><strong>{it.msg}</strong><input className="input" placeholder="Reason to add it again" value={it.dupReason || ''} onChange={(e) => update(it.file, { dupReason: e.target.value })} /></div> : it.state === 'error' ? <strong className="small">{it.msg}</strong> : <span className="small">{it.state === 'uploading' ? 'Uploading, hashing on the server' : it.state === 'hashing' ? 'Hashing' : 'Ready to upload'}</span>}</td>
                  <td>{(it.state === 'ready' || it.state === 'error' || it.state === 'duplicate') && <Button small kind="text" onClick={() => setItems(items.filter((x) => x !== it))}>Remove</Button>}</td>
                </tr>)}
              </tbody></table></div>}
              <p className="small muted">After upload, processing runs in the background. You can leave this page; the inbox tells you when each file is ready.</p>
            </div>
            <aside className="span-4 panel">
              <h2 style={{ marginBottom: 8 }}>Provenance of this batch</h2>
              <ReqNote />
              <Field label="Legal authority" required id="pa"><select id="pa" className="input" value={prov.authorityId} onChange={(e) => setProv({ ...prov, authorityId: e.target.value })}>{d.auth.map((a) => <option key={a.id} value={a.id}>{a.ref}</option>)}</select></Field>
              <Field label="Sender" required id="ps"><input id="ps" className="input" value={prov.sender} onChange={(e) => setProv({ ...prov, sender: e.target.value })} /></Field>
              <Field label="Date received" required id="pd"><input id="pd" type="date" className="input" value={prov.receivedOn} onChange={(e) => setProv({ ...prov, receivedOn: e.target.value })} /></Field>
              <Field label="Medium" required id="pm"><select id="pm" className="input" value={prov.medium} onChange={(e) => setProv({ ...prov, medium: e.target.value })}><option>Official email (nodal officer)</option><option>Operator portal download</option><option>Sealed CD or DVD</option><option>Pen drive handed over</option></select></Field>
              <p className="small muted">These go into the chain-of-custody record and the certificate draft. Files never leave the unit server.</p>
            </aside>
            <div className="span-12"><SampleFiles caseId={caseId} /></div>
          </div>
        )}
        {zipPw && <Dialog title={`Password for ${zipPw.name}?`} onClose={() => setZipPw(null)} actions={<><Button onClick={() => setZipPw(null)}>Cancel</Button><Button kind="primary" onClick={() => setZipPw(null)}>Open archive</Button></>}><p>The password is used once to open the archive and is not stored.</p><Field label="Archive password" id="zp"><input id="zp" type="password" className="input" /></Field><p className="small muted">Archives in this training build hold no files; extract operator files before adding them.</p></Dialog>}
      </>
    )}</Load>
  );
}

/** Sample operator files of this case's synthetic training set, for demonstrating the importer by drag and drop.
 *  Hidden in a case with no samples of its own (UI review, bug 3). */
export function SampleFiles({ caseId, emptyText }: { caseId: string; emptyText?: string }) {
  const [list, setList] = useState<{ name: string; bytes: Uint8Array; mime: string; caseId: string; note: string }[] | null>(null);
  useEffect(() => { evidence.samples().then((l) => setList(l.filter((f) => f.caseId === caseId))); }, [caseId]);
  if (list && list.length === 0) return emptyText ? <p className="muted">{emptyText}</p> : null;
  return (
    <section className="panel">
      <div className="panel-head"><h2>Sample files, training case</h2><span className="small muted">Synthetic data. Download, then drag into the drop area above.</span></div>
      {!list ? <p className="muted">Preparing sample files.</p> : <ul className="list-ruled">{list.map((f) => <li key={f.name} className="item"><div className="grow"><span className="mono">{f.name}</span><div className="small muted">{f.note} · {f.caseId} · {fmtBytes(f.bytes.length)}</div></div><Button small icon={<Download size={14} />} onClick={() => downloadBlob(f.name, new Blob([f.bytes as unknown as ArrayBuffer], { type: f.mime }))}>Download</Button></li>)}</ul>}
    </section>
  );
}
