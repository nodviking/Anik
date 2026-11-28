// Signs a test in through the unit server, as the page does: password, then the training code (the sidecar runs
// with ANIK_TRAINING_MODE=1 in test launches), then a signed session token sent as a bearer. No header names the officer.
export const TRAINING_ENV = { ANIK_TRAINING_MODE: '1', ANIK_TRAINING_PASSWORD: process.env.ANIK_TRAINING_PASSWORD || 'Anik@2026' };

export async function signIn(base, token, officer = 'RJ-CYB-2231') {
  const h = { 'X-Anik-Token': token, 'content-type': 'application/json' };
  const post = (p, body, extra = {}) => fetch(base + p, { method: 'POST', headers: { ...h, ...extra }, body: JSON.stringify(body) }).then((r) => r.json());
  const pending = await post('/api/auth/login', { officer_id: officer, password: TRAINING_ENV.ANIK_TRAINING_PASSWORD });
  if (!pending.token) throw new Error(`sign-in failed for ${officer}: ${JSON.stringify(pending)}`);
  const bearer = { Authorization: `Bearer ${pending.token}` };
  const { code } = await fetch(base + '/api/auth/training-code', { headers: { ...h, ...bearer } }).then((r) => r.json());
  const full = await post('/api/auth/verify', { code }, bearer);
  if (!full.token) throw new Error(`second factor failed for ${officer}`);
  return { ...h, Authorization: `Bearer ${full.token}` };
}
