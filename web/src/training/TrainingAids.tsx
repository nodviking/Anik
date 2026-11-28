// Training builds only (ANIK_TRAINING_MODE=1). Imported behind __ANIK_TRAINING__, so a production build has none of
// this: no banner, no training accounts, no password. The password itself comes from the unit server in training mode.
import { useEffect, useState } from 'react';
import { send } from '../server/unit';
import { t, useLang } from '../i18n';

/** Shown on every page of a training build. */
export function TrainingBanner() {
  return <div className="training-banner" role="status">{t('pg.tr.1')}</div>;
}

/** The training accounts on the sign-in page; picking one fills the ID and the training password. */
export default function TrainingAccounts({ onPick }: { onPick: (id: string, password: string) => void }) {
  useLang();
  const [info, setInfo] = useState<{ password: string; accounts: { id: string; label: string }[] } | null>(null);
  useEffect(() => { void send<{ password: string; accounts: { id: string; label: string }[] }>('/api/auth/training-info').then((r) => r.ok && setInfo(r.data)); }, []);
  if (!info) return null;
  return (
    <details className="access-training">
      <summary>{t('pg.tr.2')}<span className="mono">{info.password}</span>)</summary>
      <div className="chips" style={{ justifyContent: 'center', marginTop: 10, marginBottom: 0 }}>
        {info.accounts.map(({ id, label }) => <button key={id} type="button" className="chip" title={label} onClick={() => onPick(id, info.password)}><span className="mono">{id}</span><span className="muted">{label.split(', ')[1]}</span></button>)}
      </div>
    </details>
  );
}
