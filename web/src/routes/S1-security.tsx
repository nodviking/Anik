// S1 Security: every control with its status, its evidence and when it was last checked. Verify now rehashes every
// original the officer can see, verifies the audit chain and runs the no egress check. The report export is audited.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, ShieldAlert, Download } from 'lucide-react';
import { security } from '../lib/api';
import { Button, Load, PageHead, useApi } from '../components/ui';
import { fmtWhen } from '../lib/format';
import { downloadText } from '../lib/download';

export default function Security() {
  const q = useApi(['security'], () => security.status());
  const qc = useQueryClient();
  const [prog, setProg] = useState<{ done: number; total: number } | null>(null);
  const verify = async (files: { id: string }[]) => {
    setProg({ done: 0, total: files.length });
    const res: { id: string; ok: boolean }[] = [];
    for (const [i, f] of files.entries()) { res.push(await security.rehash(f.id)); setProg({ done: i + 1, total: files.length }); }
    await security.finishVerify(res);
    setProg(null);
    qc.invalidateQueries({ queryKey: ['security'] });
  };
  return (
    <Load q={q}>{(d) => {
      const pass = d.failing.length === 0 && d.unknown.length === 0;
      const report = () => {
        security.exported();
        downloadText(`trinetra-security-${new Date().toISOString().slice(0, 10)}.txt`, ['TRINETRA security report', `Generated ${new Date().toISOString()}`, '', ...d.rows.map((r) => `${r.ok === true ? 'PASS' : r.ok === false ? 'FAIL' : 'NOT CHECKED'}  ${r.title}: ${r.evidence}${r.mono ? ` (${r.mono})` : ''}${r.checkedAt ? ` [checked ${new Date(r.checkedAt).toISOString()}]` : ''}`)].join('\n'));
      };
      return (
        <>
          <PageHead eyebrow="Security" title="Security." sub="Every control that protects case data, with its evidence. Nothing here leaves this machine." actions={<>
            <Button icon={<Download size={16} />} onClick={report}>Export security report</Button>
            <Button kind="primary" icon={<ShieldCheck size={16} />} disabled={!!prog} onClick={() => verify(d.files)}>Verify now</Button>
          </>} />
          <section className={`sec-hero ${d.failing.length ? 'bad' : ''}`} data-level="1" aria-live="polite">
            {d.failing.length ? <ShieldAlert size={44} aria-hidden="true" /> : <ShieldCheck size={44} aria-hidden="true" />}
            <div className="grow">
              <p className="sec-hero-t">{d.failing.length ? `Failing: ${d.failing.join(', ')}` : pass ? 'All controls passing' : `All checked controls passing; not yet checked: ${d.unknown.join(', ')}`}</p>
              <p className="sec-hero-s">{d.verifiedAt ? `Originals and audit chain last verified ${fmtWhen(d.verifiedAt)}.` : 'Originals and audit chain not verified in this session yet.'}</p>
              {prog && <div className="sec-prog" role="progressbar" aria-valuenow={prog.done} aria-valuemax={prog.total} aria-label="Verifying originals"><span style={{ width: `${(prog.done / Math.max(1, prog.total)) * 100}%` }} /><em>Rehashing original {prog.done} of {prog.total}</em></div>}
            </div>
          </section>
          <ul className="sec-rows">{d.rows.map((r) => (
            <li key={r.key} className="sec-row" data-level="3">
              <span className={`sec-dot ${r.ok === true ? 'ok' : r.ok === false ? 'bad' : 'na'}`} aria-label={r.ok === true ? 'Passing' : r.ok === false ? 'Failing' : 'Not checked'} />
              <div className="grow"><p className="sec-t">{r.title}</p><p className="sec-e">{r.evidence}</p>{r.detail && <p className="sec-d">{r.detail}</p>}{r.mono && <p className="sec-m mono">{r.mono}</p>}</div>
              <span className="sec-when">{r.checkedAt ? fmtWhen(r.checkedAt) : r.ok === null ? 'not checked' : 'live'}</span>
            </li>
          ))}</ul>
        </>
      );
    }}</Load>
  );
}
