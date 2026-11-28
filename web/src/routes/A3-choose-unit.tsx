// A3 Choose working unit
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AccessLayout } from '../shells/Shells';
import { auth, me } from '../lib/api';
import { Button, useApi, Load } from '../components/ui';
import { bumpSession } from '../shells/session';
import { t, useLang } from '../i18n';

export default function ChooseUnit() {
  useLang();
  const nav = useNavigate();
  const q = useApi(['me-units'], () => me.profile());
  const [unit, setUnit] = useState('');
  useEffect(() => { document.title = 'Choose working unit · ANIK'; }, []);
  useEffect(() => { if (q.data && q.data.units.length === 1) { auth.chooseUnit(q.data.units[0].unitId).then(() => { bumpSession(); nav('/home', { replace: true }); }); } if (q.data && !unit) setUnit(auth.pending()?.unitId || q.data.units[0].unitId); }, [q.data, nav, unit]);
  return (
    <AccessLayout>
      <div className="label">{t('pg.a3.1')}</div>
      <h1 style={{ marginTop: 12 }}>{t('pg.a3.2')}</h1>
      <p className="muted" style={{ marginBottom: 20 }}>{t('pg.a3.3')}</p>
      <Load q={q}>{(d) => (
        <>
          <div className="radio-cards" role="radiogroup">
            {d.units.map((u) => (
              <label key={u.unitId} className={unit === u.unitId ? 'on' : ''}>
                <input type="radio" name="unit" checked={unit === u.unitId} onChange={() => setUnit(u.unitId)} />
                <span><strong>{u.unit.name}</strong><br /><span className="small muted">{u.openCases} open case{u.openCases === 1 ? '' : 's'} you can see · roles {u.roles.join(', ')}</span>{u.readOnly && <><br /><span className="tag">{t('pg.a3.4')}</span></>}</span>
              </label>
            ))}
          </div>
          <div className="row" style={{ marginTop: 24 }}><Button kind="primary" onClick={async () => { await auth.chooseUnit(unit); bumpSession(); nav(auth.pending()?.intended || '/home'); }}>{t('pg.a3.5')}</Button></div>
        </>
      )}</Load>
    </AccessLayout>
  );
}
