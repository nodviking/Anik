// "How location works" drawer, reachable from every map and location result.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SidePanel } from './ui';
import { LOCATION_STEPS } from '../content/help';

export function HowLocationWorks({ label = 'How location works' }: { label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn text small" onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <SidePanel title="How location works" onClose={() => setOpen(false)} footer={<Link to="/help/how-location-works">Open as a help page</Link>}>
          <div className="stack">{LOCATION_STEPS.map((s, i) => <div key={s.h}><div className="eyebrow" style={{ marginBottom: 4 }}><span className="mono">{String(i + 1).padStart(2, '0')}</span>&nbsp;{s.h}</div><p className="body2" style={{ margin: 0 }}>{s.p}</p></div>)}</div>
        </SidePanel>
      )}
    </>
  );
}
