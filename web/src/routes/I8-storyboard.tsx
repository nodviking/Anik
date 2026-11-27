// I8 Courtroom storyboard: a chronological narrative built only from verified findings. Wording is editable; facts and links are locked.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import { outcome } from '../lib/api';
import { Button, Empty, Load, PageHead, useApi, useToast } from '../components/ui';
import { OutcomeTabs } from '../components/OutcomeTabs';
import { useSession } from '../shells/session';
import { fmtDateTime, nowIst } from '../lib/format';
import { buildDocx, DOCX_MIME } from '../lib/docx';
import { downloadBlob } from '../lib/download';

export default function Storyboard() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'storyboard'], () => outcome.storyboard(caseId));
  const qc = useQueryClient();
  const toast = useToast();
  const s = useSession();
  const [edit, setEdit] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const can = s?.roles.some((r) => r === 'IO' || r === 'AN' || r === 'SV');
  return (
    <Load q={q}>{(d) => {
      const docx = () => downloadBlob(`${caseId}_storyboard_${new Date(nowIst()).toISOString().slice(0, 10)}.docx`, new Blob([buildDocx([
        { kind: 'title', text: `${caseId}: storyboard of verified findings` }, { kind: 'small', text: `Prepared ${fmtDateTime(nowIst())} IST. Every sentence ends with its sources as file and row as received.` },
        ...d.sentences.map((x) => ({ kind: 'p' as const, text: `${fmtDateTime(x.at)}. ${x.text} ${x.cites.slice(0, 6).map((c) => `[${c.fileId} : ${c.row}]`).join(' ')}${x.cites.length > 6 ? ` and ${x.cites.length - 6} more rows` : ''}` })),
      ]) as BlobPart], { type: DOCX_MIME }));
      return (
        <>
          <PageHead eyebrow={<span className="mono">{caseId}</span>} title="Findings and reports" sub="The storyboard tells the verified facts in time order, each with its rows." actions={<>
            <Button icon={<Download size={16} />} onClick={docx} disabled={!d.sentences.length}>DOCX</Button>
            <Button icon={<Printer size={16} />} onClick={() => window.print()} disabled={!d.sentences.length}>PDF</Button>
          </>} />
          <OutcomeTabs />
          {d.unverified > 0 && <p className="line-note">{d.unverified} unverified finding{d.unverified === 1 ? ' is' : 's are'} left out until verified.</p>}
          {d.sentences.length === 0 ? <Empty text="No verified findings yet." /> : (
            <section className="doc" style={{ minHeight: 0, padding: '48px 56px' }}>
              <h2 style={{ marginTop: 0 }}>Storyboard, {caseId}</h2>
              {d.sentences.map((x) => (
                <div key={x.id} style={{ marginBottom: 18 }}>
                  <div className="small muted mono">{fmtDateTime(x.at)} · {x.id} · verified by {x.verifier}{x.edited ? ' · wording edited' : ''}</div>
                  {edit === x.id ? (
                    <div>
                      <textarea className="input" value={text} onChange={(e) => setText(e.target.value)} />
                      {err && <p className="small" style={{ color: 'var(--danger)' }}>{err}</p>}
                      <div className="row" style={{ marginTop: 6 }}><Button small kind="primary" onClick={async () => { try { await outcome.saveSentence(caseId, x.id, text); setEdit(null); setErr(null); qc.invalidateQueries({ queryKey: [caseId, 'storyboard'] }); toast('Wording saved. Facts and sources unchanged.'); } catch (e) { setErr((e as Error).message); } }}>Save wording</Button><Button small onClick={() => { setEdit(null); setErr(null); }}>Cancel</Button></div>
                    </div>
                  ) : (
                    <p style={{ margin: '4px 0' }}>{x.text} {x.cites.slice(0, 4).map((c, i) => <Link key={i} className="cite plain" to={`/cases/${caseId}/evidence/${c.fileId}/preview?row=${c.row}`}>{c.fileId} : {c.row}</Link>)}{x.cites.length > 4 && <span className="small muted"> +{x.cites.length - 4} rows</span>}
                      {can && <button className="btn text small no-print" onClick={() => { setEdit(x.id); setText(x.text); }}>Edit wording</button>}</p>
                  )}
                </div>
              ))}
            </section>
          )}
        </>
      );
    }}</Load>
  );
}
