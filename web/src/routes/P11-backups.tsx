// P11 Backups: encrypted, on the unit backup device or state data centre, never public cloud.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { admin } from '../lib/api';
import { Banner, Button, KV, Load, PageHead, Table, useApi } from '../components/ui';
import { fmtBytes, fmtDateTime, fmtHash } from '../lib/format';

export default function Backups() {
  const q = useApi(['backups'], () => admin.backups());
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['backups'] });
  return (
    <Load q={q}>{(d) => (
      <>
        <PageHead title="Backups" sub="Encrypted backups on the unit backup device and the state data centre. Never on public cloud storage." actions={<Button kind="primary" disabled={!!busy} onClick={async () => { setBusy('now'); await admin.backupNow(); refresh(); setBusy(null); }}>{busy === 'now' ? 'Backing up' : 'Back up now'}</Button>} />
        {d.stale && <Banner>The last restore test is older than 30 days. Test a restore.</Banner>}
        <section className="panel" style={{ marginBottom: 24 }}><KV rows={[['Last backup', d.last ? fmtDateTime(d.last.at) : 'None'], ['Last restore test', d.lastTest ? fmtDateTime(d.lastTest) : 'Never'], ['Schedule', 'Daily at 02:30, kept 30 days; monthly kept 1 year'], ['Encryption', 'AES-256, keys in the unit vault']]} /></section>
        <Table rows={d.list} rowKey={(b) => b.id} defaultSort={{ key: 'at', dir: 'desc' }} cols={[
          { key: 'id', label: 'Backup', get: (b) => b.id, mono: true }, { key: 'at', label: 'Time', get: (b) => b.at, render: (b) => <span className="mono small">{fmtDateTime(b.at)}</span> }, { key: 'kind', label: 'Kind', get: (b) => b.kind },
          { key: 'size', label: 'Size', num: true, get: (b) => b.size, render: (b) => fmtBytes(b.size) }, { key: 'hash', label: 'Hash verified', get: (b) => b.hash, render: (b) => <span className="mono small">{fmtHash(b.hash)} {b.verified ? 'verified' : ''}</span> },
          { key: 'test', label: 'Restore test', get: (b) => b.restoreTested || 0, render: (b) => b.restoreTested ? fmtDateTime(b.restoreTested) : <Button small disabled={!!busy} onClick={async () => { setBusy(b.id); await admin.testRestore(b.id); refresh(); setBusy(null); }}>{busy === b.id ? 'Restoring to test area' : 'Test restore'}</Button> },
        ]} />
      </>
    )}</Load>
  );
}
