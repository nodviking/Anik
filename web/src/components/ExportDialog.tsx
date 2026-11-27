// Export dialog for Records and other record tables: format, scope, columns (file_id and row_no locked on) and bystander masking.
import { useState } from 'react';
import { Lock } from 'lucide-react';
import { records } from '../lib/api';
import { Button, Dialog, useToast } from './ui';
import { buildExport, FORMATS, RECORD_COLS, type ExportFormat } from '../lib/exporter';
import { downloadBlob } from '../lib/download';
import { fmtInt, nowIst } from '../lib/format';
import type { CallRecord } from '../server/types';

export function ExportDialog({ caseId, view, selected, filters, onClose }: { caseId: string; view: CallRecord[]; selected?: CallRecord[]; filters: string; onClose: () => void }) {
  const toast = useToast();
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const [scope, setScope] = useState<'view' | 'selected' | 'all'>('view');
  const [cols, setCols] = useState<string[]>(RECORD_COLS.map((c) => c.key));
  const [mask, setMask] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const move = (k: string, d: -1 | 1) => { const i = cols.indexOf(k); const j = i + d; if (i < 0 || j < 0 || j >= cols.length) return; const n = [...cols]; [n[i], n[j]] = [n[j], n[i]]; setCols(n); };
  const run = async () => {
    setBusy(true); setErr(null);
    try {
      const prep = await records.exportPrepare(caseId);
      const rows = scope === 'all' ? prep.all : scope === 'selected' ? selected || [] : view;
      const known = new Set(prep.known);
      const chosen = cols.map((k) => RECORD_COLS.find((c) => c.key === k)!).filter(Boolean);
      const scopeLabel = scope === 'all' ? `whole case, dataset version ${prep.version}` : scope === 'selected' ? 'selected rows' : 'current view with its filters';
      const b = await buildExport(format, rows, chosen, { caseId, filters, version: prep.version, officer: prep.officer, at: nowIst(), scope: scopeLabel }, (n) => mask && !!n && !known.has(n));
      await records.exportDone(caseId, { format, rows: b.rows, filters, sha256: b.sha256, name: b.name, masked: mask, scope: scopeLabel });
      downloadBlob(b.name, b.blob);
      toast(<>Exported {fmtInt(b.rows)} rows as {b.name}. Recorded in case activity.</>);
      onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const count = scope === 'all' ? null : scope === 'selected' ? selected?.length || 0 : view.length;
  return (
    <Dialog title="Export records" wide onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" className="main" disabled={busy || (scope === 'selected' && !selected?.length)} onClick={run}>{busy ? 'Preparing' : 'Export'}</Button></>}>
      <div className="grid" style={{ gap: 20 }}>
        <div className="span-6">
          <div className="label" style={{ marginBottom: 8 }}>Format</div>
          <div className="radio-cards">{FORMATS.map((f) => <label key={f.key} className={format === f.key ? 'on' : ''}><input type="radio" name="fmt" checked={format === f.key} onChange={() => setFormat(f.key)} /><span><strong>{f.label}</strong><br /><span className="small muted">{f.hint}</span></span></label>)}</div>
        </div>
        <div className="span-6 stack">
          <div>
            <div className="label" style={{ marginBottom: 8 }}>Scope</div>
            {([['view', `Current view, ${fmtInt(view.length)} rows`], ['selected', `Selected rows, ${fmtInt(selected?.length || 0)}`], ['all', 'Whole case dataset version']] as const).map(([k, l]) => <label key={k} className="check"><input type="radio" name="scope" checked={scope === k} disabled={k === 'selected' && !selected?.length} onChange={() => setScope(k)} />{l}</label>)}
          </div>
          <label className="switch"><input type="checkbox" checked={mask} onChange={(e) => setMask(e.target.checked)} />Mask bystander numbers, for example +91 98xxx xx930</label>
          <div>
            <div className="label" style={{ marginBottom: 8 }}>Columns and order</div>
            <ul className="list-ruled" style={{ maxHeight: 260, overflowY: 'auto' }}>{RECORD_COLS.slice().sort((a, b) => (cols.indexOf(a.key) + 1 || 99) - (cols.indexOf(b.key) + 1 || 99)).map((c) => (
              <li key={c.key} className="row" style={{ padding: '4px 0' }}>
                <label className="check grow" style={{ minHeight: 28 }}><input type="checkbox" checked={cols.includes(c.key)} disabled={c.locked} onChange={(e) => setCols(e.target.checked ? [...cols, c.key] : cols.filter((x) => x !== c.key))} />{c.label}{c.locked && <Lock size={12} aria-label="Always included" />}</label>
                {cols.includes(c.key) && <><button className="iconbtn" style={{ width: 28, height: 28 }} aria-label={`Move ${c.label} up`} onClick={() => move(c.key, -1)}>↑</button><button className="iconbtn" style={{ width: 28, height: 28 }} aria-label={`Move ${c.label} down`} onClick={() => move(c.key, 1)}>↓</button></>}
              </li>
            ))}</ul>
          </div>
        </div>
      </div>
      <p className="small muted" style={{ marginTop: 12 }}>{count != null ? `${fmtInt(count)} rows. ` : ''}The export, its row count, filters and file hash are recorded in case activity.</p>
      {err && <p role="alert" style={{ color: 'var(--danger)' }}><strong>{err}</strong></p>}
    </Dialog>
  );
}
