// A3 Choose working unit
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AccessLayout } from '../shells/Shells';
import { auth, me } from '../lib/api';
import { Button, useApi, Load } from '../components/ui';
import { bumpSession } from '../shells/session';

export default function ChooseUnit() {
  const nav = useNavigate();
  const q = useApi(['me-units'], () => me.profile());
  const [unit, setUnit] = useState('');
  useEffect(() => { document.title = 'Choose working unit · TRINETRA'; }, []);
  useEffect(() => { if (q.data && q.data.units.length === 1) { auth.chooseUnit(q.data.units[0].unitId).then(() => { bumpSession(); nav('/dashboard', { replace: true }); }); } if (q.data && !unit) setUnit(auth.pending()?.unitId || q.data.units[0].unitId); }, [q.data, nav, unit]);
  return (
    <AccessLayout>
      <div className="label">Working unit</div>
      <h1 style={{ marginTop: 12 }}>Choose the unit for this session</h1>
      <p className="muted" style={{ marginBottom: 20 }}>Cases, members and retention rules follow the unit. Data from different units never mixes in one view.</p>
      <Load q={q}>{(d) => (
        <>
          <div className="radio-cards" role="radiogroup">
            {d.units.map((u) => (
              <label key={u.unitId} className={unit === u.unitId ? 'on' : ''}>
                <input type="radio" name="unit" checked={unit === u.unitId} onChange={() => setUnit(u.unitId)} />
                <span><strong>{u.unit.name}</strong><br /><span className="small muted">{u.openCases} open case{u.openCases === 1 ? '' : 's'} you can see · roles {u.roles.join(', ')}</span>{u.readOnly && <><br /><span className="tag">Read-only posting: you cannot edit here</span></>}</span>
              </label>
            ))}
          </div>
          <div className="row" style={{ marginTop: 24 }}><Button kind="primary" onClick={async () => { await auth.chooseUnit(unit); bumpSession(); nav(auth.pending()?.intended || '/dashboard'); }}>Continue</Button></div>
        </>
      )}</Load>
    </AccessLayout>
  );
}
