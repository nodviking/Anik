// N1 Cell towers: reference list used to place records on the map.
import { lazy, Suspense, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { reference } from '../lib/api';
import { Button, Dialog, Field, KV, LinkButton, Load, PageHead, SidePanel, Skeleton, Table, useApi } from '../components/ui';
import { fmtDate, fmtDateTime } from '../lib/format';
import { officerName } from '../lib/api';
import type { Tower } from '../server/types';
const MapView = lazy(() => import('../components/MapView'));

export default function CellTowers() {
  const [sp, setSp] = useSearchParams();
  const op = sp.get('operator') || '', area = sp.get('q') || '', cell = sp.get('cell');
  const q = useApi(['towers'], () => reference.towers());
  const qc = useQueryClient();
  const [edit, setEdit] = useState<Tower | null>(null);
  return (
    <Load q={q}>{(d) => {
      const rows = d.towers.filter((t) => (!op || t.operator.endsWith(op)) && (!area || (t.area + t.cell_id).toLowerCase().includes(area.toLowerCase())));
      const cur = d.towers.find((t) => t.cell_id === cell);
      return (
        <>
          <PageHead title="Cell towers" sub="Cell sites with location and area name. Lists come from operators with requisition replies and are merged with their source recorded." actions={d.canImport && <LinkButton kind="primary" to="/reference/towers/import" icon={<Upload size={18} />}>Import tower list</LinkButton>} />
          <div className="row" style={{ marginBottom: 12 }}><select className="input" style={{ width: 200 }} aria-label="Operator" value={op} onChange={(e) => setSp(e.target.value ? { operator: e.target.value } : {})}><option value="">All operators</option><option value="X">Operator X</option><option value="Y">Operator Y</option></select><input className="input" style={{ maxWidth: 320 }} aria-label="Search" placeholder="Area or cell ID" value={area} onChange={(e) => setSp({ ...(op ? { operator: op } : {}), q: e.target.value })} /></div>
          <div className={cur ? 'with-panel' : ''}><div className="grid">
            <div className="span-7"><Table rows={rows} rowKey={(t) => t.cell_id} selected={cell} onRow={(t) => setSp({ ...Object.fromEntries(sp), cell: t.cell_id })} defaultSort={{ key: 'cell', dir: 'asc' }} cols={[
              { key: 'cell', label: 'Cell ID', get: (t) => t.cell_id, mono: true }, { key: 'area', label: 'Area', get: (t) => t.area }, { key: 'op', label: 'Operator', get: (t) => t.operator },
              { key: 'loc', label: 'Location', get: (t) => t.lat, render: (t) => <span className="mono small">{t.lat.toFixed(4)}, {t.lon.toFixed(4)}</span> }, { key: 'az', label: 'Azimuth', num: true, get: (t) => t.azimuth },
              { key: 'src', label: 'From import', get: (t) => t.source_import, render: (t) => <span className="small">{t.source_import}</span> },
            ]} /></div>
            <div className="span-5"><Suspense fallback={<Skeleton />}><MapView towers={rows} height={460} highlight={cell} onTower={(c) => setSp({ ...Object.fromEntries(sp), cell: c })} /></Suspense></div>
          </div></div>
          {cur && <SidePanel title={`${cur.area} (${cur.cell_id})`} onClose={() => { const n = new URLSearchParams(sp); n.delete('cell'); setSp(n); }} footer={d.canEdit ? <Button onClick={() => setEdit(cur)}>Correct this cell</Button> : undefined}>
            <KV rows={[['Operator', cur.operator], ['Location', `${cur.lat}, ${cur.lon}`], ['Azimuth', `${cur.azimuth}, beamwidth ${cur.beamwidth}`], ['Source', cur.source_import], ['Valid from', fmtDate(cur.valid_from)]]} />
            <div className="label" style={{ marginTop: 12 }}>Cases that used it</div>{(d.usage[cur.cell_id] || []).map((c) => <div key={c}><Link to={`/cases/${c}/analysis/towers/${cur.cell_id}`}>{c}</Link></div>)}{!(d.usage[cur.cell_id] || []).length && <p className="small muted">None you can open.</p>}
            {cur.history.length > 0 && <><div className="label" style={{ marginTop: 12 }}>Earlier values</div>{cur.history.map((h, i) => <p key={i} className="small">{fmtDateTime(h.at)}, {h.by === 'System' ? 'System' : officerName(h.by)}: {h.before}. {h.reason}</p>)}</>}
          </SidePanel>}
          {edit && <EditTower t={edit} onClose={() => setEdit(null)} onDone={() => qc.invalidateQueries({ queryKey: ['towers'] })} />}
        </>
      );
    }}</Load>
  );
}
function EditTower({ t, onClose, onDone }: { t: Tower; onClose: () => void; onDone: () => void }) {
  const [lat, setLat] = useState(String(t.lat)), [lon, setLon] = useState(String(t.lon)), [area, setArea] = useState(t.area), [reason, setReason] = useState(''), [err, setErr] = useState<string | null>(null);
  return <Dialog title={`Correct cell ${t.cell_id}?`} onClose={onClose} actions={<><Button onClick={onClose}>Cancel</Button><Button kind="primary" onClick={async () => { try { await reference.editTower(t.cell_id, { lat: +lat, lon: +lon, area }, reason); onDone(); onClose(); } catch (e) { setErr((e as Error).message); } }}>Save correction</Button></>}>
    <p>The previous value is kept. Analyses use the corrected location from now on.</p>
    <div className="formgrid"><Field label="Latitude" id="la"><input id="la" className="input mono" value={lat} onChange={(e) => setLat(e.target.value)} /></Field><Field label="Longitude" id="lo"><input id="lo" className="input mono" value={lon} onChange={(e) => setLon(e.target.value)} /></Field></div>
    <Field label="Area name" id="an"><input id="an" className="input" value={area} onChange={(e) => setArea(e.target.value)} /></Field>
    <Field label="Reason" required id="rs" error={err}><textarea id="rs" className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
  </Dialog>;
}
