// I4 New report: template and material. Unverified findings only in a marked appendix, never in annexures.
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { reports } from '../lib/api';
import { Button, Field, Load, PageHead, Status, useApi } from '../components/ui';

export default function NewReport() {
  const { caseId = '' } = useParams();
  const q = useApi([caseId, 'report-material'], () => reports.material(caseId));
  const nav = useNavigate();
  const [tpl, setTpl] = useState('analysis');
  const [title, setTitle] = useState('Call analysis report');
  const [fs, setFs] = useState<string[] | null>(null);
  const [bs, setBs] = useState<string[]>([]);
  const [hashes, setHashes] = useState(true);
  const [appendix, setAppendix] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Load q={q}>{(d) => {
      const t = d.templates.find((x) => x.id === tpl)!;
      const chosen = fs ?? d.findings.filter((f) => f.status === 'Verified').map((f) => f.id);
      return (
        <>
          <PageHead title="New report" sub="Templates follow unit formats, so the output looks like documents seniors and courts already know." actions={<Button kind="primary" onClick={async () => { try { const r = await reports.create(caseId, tpl, title, { findings: chosen, boards: bs, hashes, unverifiedAppendix: appendix }); nav(`/cases/${caseId}/reports/${r.id}`); } catch (e) { setErr((e as Error).message); } }}>Create draft</Button>} />
          {err && <p><strong>{err}</strong></p>}
          <div className="grid">
            <section className="span-5 panel"><h2 style={{ marginBottom: 8 }}><span className="secno">01</span>Template</h2>
              <div className="radio-cards">{d.templates.map((x) => <label key={x.id} className={tpl === x.id ? 'on' : ''}><input type="radio" checked={tpl === x.id} onChange={() => { setTpl(x.id); setTitle(x.name.replace(' for charge sheet', '').replace(' for seniors', '')); }} /><span><strong>{x.name}</strong><br /><span className="small muted">{x.desc}</span></span></label>)}</div>
              <Field label="Title" id="rt"><input id="rt" className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            </section>
            <section className="span-7 panel"><h2 style={{ marginBottom: 8 }}><span className="secno">02</span>Material to include</h2>
              <div className="label">Findings</div>
              {d.findings.map((f) => { const blocked = t.annexure && f.status !== 'Verified'; return <label key={f.id} className="check" style={{ opacity: blocked ? 0.5 : 1 }}><input type="checkbox" disabled={blocked} checked={chosen.includes(f.id)} onChange={(e) => setFs(e.target.checked ? [...chosen, f.id] : chosen.filter((x) => x !== f.id))} /><span><span className="mono">{f.id}</span> <Status s={f.status} quiet={f.status !== 'Verified'} /> {f.statement.slice(0, 110)}</span></label>; })}
              {t.annexure ? <p className="small"><strong>Charge sheet annexures accept verified findings only.</strong></p> : <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={appendix} onChange={(e) => setAppendix(e.target.checked)} />Put chosen unverified findings in a marked appendix, not relied upon</label>}
              <div className="label" style={{ marginTop: 12 }}>Board snapshots</div>
              {d.boards.map((b) => <label key={b.id} className="check"><input type="checkbox" checked={bs.includes(b.id)} onChange={(e) => setBs(e.target.checked ? [...bs, b.id] : bs.filter((x) => x !== b.id))} /><span className="mono">{b.id}</span> {b.title}</label>)}
              <label className="check" style={{ marginTop: 12 }}><input type="checkbox" checked={hashes} onChange={(e) => setHashes(e.target.checked)} />Evidence files and hash table</label>
            </section>
          </div>
        </>
      );
    }}</Load>
  );
}
