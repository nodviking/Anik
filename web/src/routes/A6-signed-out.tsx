// A6 Signed out
import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AccessLayout } from '../shells/Shells';
import { auth } from '../lib/api';
import { queryClient } from '../App';
import { bumpSession } from '../shells/session';
import { t, useLang } from '../i18n';

const REASONS: Record<string, string> = {
  you: 'You signed out.',
  expired: 'The session expired after 8 hours.',
  admin: 'An administrator ended the session.',
  disabled: 'The account was disabled. Contact the unit administrator.',
};
export default function SignedOut() {
  useLang();
  const [sp] = useSearchParams();
  useEffect(() => {
    document.title = 'Signed out · ANIK';
    if (auth.pending()) { auth.logout(REASONS[sp.get('reason') || 'you']); bumpSession(); }
    queryClient.clear();
  }, [sp]);
  return (
    <AccessLayout>
      <div className="label">{t('pg.a6.1')}</div>
      <h1 style={{ marginTop: 12 }}>{REASONS[sp.get('reason') || 'you'] || REASONS.you}</h1>
      <p style={{ marginTop: 12 }}>{t('pg.a6.2')}</p>
      <div style={{ marginTop: 24 }}><Link to="/login" className="btn primary plain" style={{ color: 'var(--ink-inv)' }}>{t('pg.a6.3')}</Link></div>
    </AccessLayout>
  );
}
