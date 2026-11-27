// P12 Devices: station certificates from the unit CA. Issue and revoke; a revoked computer cannot sign in.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { devices } from '../lib/api';
import { Button, Confirm, Field, Load, PageHead, Status, Table, useApi, useToast } from '../components/ui';
import { fmtDate } from '../lib/format';

export default function Devices() {
  const q = useApi(['devices'], () => devices.list());
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [rev, setRev] = useState<string | null>(null);
  return (
    <>
      <PageHead eyebrow="Unit" title="Devices" sub="Station certificates from the unit CA. Revoked computers cannot connect." />
      <section className="panel" style={{ marginBottom: 16 }}>
        <form className="row" onSubmit={async (e) => { e.preventDefault(); setErr(null); try { const d = await devices.issue(name.trim().toUpperCase()); toast(`Certificate issued for ${d.id}, serial ${d.serial}.`); setName(''); qc.invalidateQueries({ queryKey: ['devices'] }); } catch (x) { setErr((x as Error).message); } }}>
          <Field label="Station name" id="dv-n" error={err}><input id="dv-n" className="input mono" style={{ width: 240 }} value={name} onChange={(e) => setName(e.target.value)} placeholder="STN-JPR-DESK-12" /></Field>
          <Button kind="primary" type="submit" disabled={!name.trim()}>Issue certificate</Button>
        </form>
      </section>
      <Load q={q}>{(rows) => (
        <Table rows={rows} rowKey={(d) => d.id + d.serial} defaultSort={{ key: 'id', dir: 'asc' }} cols={[
          { key: 'id', label: 'Station', get: (d) => d.id, render: (d) => <span className="mono">{d.id}</span> },
          { key: 'serial', label: 'Serial', get: (d) => d.serial, mono: true },
          { key: 'fp', label: 'Fingerprint', get: (d) => d.fingerprint, mono: true },
          { key: 'exp', label: 'Expires', get: (d) => d.expiresAt, render: (d) => <span className="nowrap small">{fmtDate(d.expiresAt)}</span> },
          { key: 'status', label: 'Status', get: (d) => d.status, render: (d) => <span title={d.reason}><Status s={d.status} /></span> },
          { key: 'act', label: '', get: () => '', render: (d) => d.status === 'Valid' ? <Button small kind="danger" onClick={() => setRev(d.id)}>Revoke</Button> : <span className="small muted">{fmtDate(d.revokedAt)}</span> },
        ]} />
      )}</Load>
      {rev && <Confirm title={`Revoke the certificate of ${rev}?`} body={<p>The computer is refused at the proxy from the next connection. The revocation list is republished.</p>} action="Revoke certificate" reason onClose={() => setRev(null)} onConfirm={async (r) => { await devices.revoke(rev, r); qc.invalidateQueries({ queryKey: ['devices'] }); }} />}
    </>
  );
}
