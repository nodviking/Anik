// Q4 Maintenance
import { ist, fmtDateTime } from '../lib/format';

export default function Maintenance() {
  const start = ist(2026, 11, 29, 22, 0), end = ist(2026, 11, 30, 1, 0);
  return (
    <>
      <div className="label">Planned maintenance</div>
      <h1 style={{ fontSize: 34, margin: '8px 0 12px' }}>TRINETRA is being updated</h1>
      <p>From <strong>{fmtDateTime(start)}</strong> to <strong>{fmtDateTime(end)}</strong> IST. A banner on every page announces the window 24 hours ahead.</p>
      <p>Saved drafts and all case data are kept. Sign in again after {fmtDateTime(end)}.</p>
      <p className="small muted">Release 1.0.1: offline signed update bundle installed by the unit administrator, SI Amit Rathore, +91 141 2600 690.</p>
    </>
  );
}
