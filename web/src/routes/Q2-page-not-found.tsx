// Q2 Page not found: suggest the closest valid route.
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ROUTES } from '../routeTable';
import { t, useLang } from '../i18n';

function lev(a: string, b: string) { const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
export default function PageNotFound() {
  useLang();
  const loc = useLocation();
  useEffect(() => { document.title = 'Page not found · ANIK'; }, []);
  const path = loc.pathname === '/404' ? '' : loc.pathname;
  const caseId = path.match(/\/cases\/(CR-[\d-]+)/)?.[1];
  let best: { to: string; title: string; d: number } | null = null;
  if (path) for (const r of ROUTES) {
    if (r.path.includes(':') && !r.path.startsWith('/cases/:caseId')) continue;
    if (r.path.split('/').length > 4 && !caseId) continue;
    const to = r.path.replace(':caseId', caseId || '').replace(/\/:[a-zA-Z]+/g, '');
    if (to.includes(':')) continue;
    const dd = lev(path.toLowerCase(), to.toLowerCase());
    if (!best || dd < best.d) best = { to, title: r.title, d: dd };
  }
  return (
    <>
      <div className="label">{t('pg.q2.1')}</div>
      <h1 style={{ fontSize: 34, margin: '8px 0 12px' }}>{t('pg.q2.2')}</h1>
      <p>{t('q2.why')} {path && <span className="mono">{path}</span>}</p>
      {best && best.d <= 6 && <p>{t('pg.q2.3')}<Link to={best.to}>{best.title}</Link> (<span className="mono">{best.to}</span>)?</p>}
      <p className="row" style={{ marginTop: 16 }}><Link className="btn primary plain" style={{ color: 'var(--ink-inv)' }} to="/search">{t('pg.q2.4')}</Link><Link className="btn plain" to="/dashboard">{t('pg.q2.5')}</Link></p>
    </>
  );
}
