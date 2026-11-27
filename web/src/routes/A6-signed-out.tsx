// A6 Signed out
import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AccessLayout } from '../shells/Shells';
import { auth } from '../lib/api';
import { queryClient } from '../App';
import { bumpSession } from '../shells/session';

const REASONS: Record<string, string> = {
  you: 'You signed out.',
  expired: 'The session expired after 8 hours.',
  admin: 'An administrator ended the session.',
  disabled: 'The account was disabled. Contact the unit administrator.',
};
export default function SignedOut() {
  const [sp] = useSearchParams();
  useEffect(() => {
    document.title = 'Signed out · TRINETRA';
    if (auth.pending()) { auth.logout(REASONS[sp.get('reason') || 'you']); bumpSession(); }
    queryClient.clear();
  }, [sp]);
  return (
    <AccessLayout>
      <div className="label">Session ended</div>
      <h1 style={{ marginTop: 12 }}>{REASONS[sp.get('reason') || 'you'] || REASONS.you}</h1>
      <p style={{ marginTop: 12 }}>Nothing from your cases remains on this screen or in this browser. On a shared station computer you can leave it as it is.</p>
      <div style={{ marginTop: 24 }}><Link to="/login" className="btn primary plain" style={{ color: 'var(--ink-inv)' }}>Sign in again</Link></div>
    </AccessLayout>
  );
}
