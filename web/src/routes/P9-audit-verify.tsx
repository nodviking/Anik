// P9 Audit chain verification: recompute h_n = SHA-256(h_(n-1) || event_n) over a range.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { admin, officerName } from '../lib/api';
import { Banner, Button, Field, Load, PageHead, Status, Table, useApi } from '../components/ui';
import { fmtDateTime, fmtHash } from '../lib/format';
import { downloadText } from '../lib/download';

export default function AuditVerify() {
  const q = useApi(['verify-runs'], () => admin.verifyRuns());
  const qc = useQueryClient();
  const [from, setFrom] = useState('1'), [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Load q={q}>{(d) => {
      const last = d.runs[0];
      return (
        <>
          <PageHead title="Audit chain verification" sub="Prove that the audit log has not been altered by recomputing the hash chain. An automatic daily run covers the last day." />
          {last && !last.ok && <Banner>Break found at entry {last.breakAt}. The supervisor and the state security cell were alerted; administrator changes are locked until reviewed.</Banner>}
          <section className="panel" style={{ marginBottom: 24 }}>
            <div className="row"><Field label="From entry" id="vf"><input id="vf" className="input mono" style={{ width: 120 }} value={from} onChange={(e) => setFrom(e.target.value.replace(/\D/g, ''))} /></Field><Field label={`To entry (latest ${d.total})`} id="vt"><input id="vt" className="input mono" style={{ width: 120 }} value={to || String(d.total)} onChange={(e) => setTo(e.target.value.replace(/\D/g, ''))} /></Field>
              <Button kind="primary" disabled={busy} onClick={async () => { setBusy(true); await admin.verify(Math.max(1, +from || 1), Math.min(d.total, +(to || d.total))); await qc.invalidateQueries({ queryKey: ['verify-runs'] }); setBusy(false); }}>{busy ? 'Recomputing the chain' : 'Verify now'}</Button></div>
            {last && <p style={{ marginTop: 8, fontSize: 17 }}>{last.ok ? `Entries ${last.from} to ${last.to} verified: the chain is intact.` : `The chain breaks at entry ${last.breakAt}.`} First hash <span className="mono">{fmtHash(last.firstHash)}</span>, last hash <span className="mono">{fmtHash(last.lastHash)}</span>. <Button small kind="text" onClick={() => downloadText(`${last.id}-verification.txt`, `Audit chain verification ${last.id}\r\nRun ${fmtDateTime(last.at)} IST by ${last.by}\r\nEntries ${last.from} to ${last.to} (${last.count})\r\nResult: ${last.ok ? 'intact' : 'break at ' + last.breakAt}\r\nFirst hash ${last.firstHash}\r\nLast hash ${last.lastHash}\r\n`, 'text/plain')}>Download result</Button></p>}
          </section>
          <Table rows={d.runs} rowKey={(r) => r.id} defaultSort={{ key: 'at', dir: 'desc' }} cols={[
            { key: 'id', label: 'Run', get: (r) => r.id, mono: true }, { key: 'at', label: 'Time', get: (r) => r.at, render: (r) => <span className="mono small">{fmtDateTime(r.at)}</span> },
            { key: 'by', label: 'By', get: (r) => r.by, render: (r) => officerName(r.by) || r.by }, { key: 'range', label: 'Entries', get: (r) => r.to, render: (r) => `${r.from} to ${r.to}` },
            { key: 'ok', label: 'Result', get: (r) => (r.ok ? 1 : 0), render: (r) => <Status s={r.ok ? 'Intact' : `Break at ${r.breakAt}`} quiet={r.ok} /> },
            { key: 'h', label: 'First and last hash', get: (r) => r.lastHash, render: (r) => <span className="mono small">{fmtHash(r.firstHash)} / {fmtHash(r.lastHash)}</span> },
          ]} />
        </>
      );
    }}</Load>
  );
}
