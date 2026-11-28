import { t } from './i18n';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation, useNavigate, useParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ROUTES, type RouteDef } from './routeTable';
import { onRoutesChange, routeOk, routesKnown } from './routeAccess';
import { AccountShell, AdminShell, CaseShell, GlobalShell, SystemLayout, helpFor } from './shells/Shells';
import { applyPrefs, bumpSession, useSession } from './shells/session';
import { ToastProvider, Skeleton, NoAccess, useToast } from './components/ui';
import { EvidenceProvider } from './components/evidence';
import { AnalyseFrame } from './components/AnalyseFrame';
import { onShell } from './lib/desktop';
import { runTour, tourOf } from './lib/tour';
import { auth, ready, seeded, system } from './lib/api';
import { db } from './server/store';

export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5000, refetchOnWindowFocus: false } } });

const modules = import.meta.glob<{ default: ComponentType }>('./routes/*.tsx');
const lazyFor = (file: string) => lazy(modules[`./routes/${file}.tsx`] as () => Promise<{ default: ComponentType }>);
// Sign-in is the first page most people see: start loading it at once, and show the plain page colour (not the grey
// loading shimmer) while it arrives (UI review 28-11-2026, bug 9).
if (typeof window !== 'undefined' && /^\/(login|logout)?$/.test(window.location.pathname)) void modules['./routes/A1-sign-in.tsx']?.();

/** The loading shimmer, shown only when loading takes longer than 400 ms, so quick loads never flash grey. */
function SlowSkeleton() {
  const [show, setShow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setShow(true), 400); return () => clearTimeout(t); }, []);
  return show ? <Skeleton /> : null;
}
const DevComponents = lazy(() => import('./dev/Components'));
const DevPerf = lazy(() => import('./dev/Perf'));

function Guard({ r, children }: { r: RouteDef; children: ReactNode }) {
  const s = useSession();
  const loc = useLocation();
  const pending = auth.pending();
  const [, rerender] = useState(0);
  useEffect(() => onRoutesChange(() => rerender((n) => n + 1)), []);
  useEffect(() => { void ready.then(() => rerender((n) => n + 1)); }, []);
  useEffect(() => { if (s && routesKnown() && !routeOk(r)) system.denied(loc.pathname); }, [s, r, loc.pathname]);
  if (r.roles === 'public') return <>{children}</>;
  if (r.id === 'A4') return pending ? <>{children}</> : <Navigate to="/login" replace />;
  if (r.id === 'A3') return pending?.mfa ? <>{children}</> : <Navigate to="/login" replace />;
  if (!pending) { auth.setIntended?.(loc.pathname + loc.search); return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />; }
  if (!pending.mfa) return <Navigate to="/login/verify" replace />;
  if (pending.locked) return <Navigate to={`/session/locked?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  // after a reload the store is filled from the unit server first (server/boot.ts): wait for it before deciding
  if (!s && !seeded()) return <Skeleton />;
  if (!s) return <Navigate to="/logout?reason=expired" replace />;
  if (!pending.unitId && s.officer.postings.length > 1) return <Navigate to="/login/unit" replace />;
  if (r.roles === 'restricted' && !routesKnown()) return <Skeleton />;
  if (!routeOk(r)) return <NoAccess message={t('ui.notOpen', { page: r.title, roles: s.roles.join(', ') })} />;
  return <>{children}</>;
}

function Shortcuts() {
  const nav = useNavigate();
  const loc = useLocation();
  const params = useParams();
  const g = useRef(0);
  const s = useSession();
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable;
      if (e.ctrlKey && (e.key === 'l' || e.key === 'L')) { e.preventDefault(); auth.lock(); bumpSession(); nav(`/session/locked?next=${encodeURIComponent(loc.pathname + loc.search)}`); return; }
      if (e.key === 'F1') { e.preventDefault(); nav(helpFor(loc.pathname)); return; }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '?') { nav('/help/shortcuts'); return; }
      const caseId = loc.pathname.match(/^\/cases\/(CR-[\d-]+)/)?.[1];
      if (Date.now() - g.current < 1200) {
        g.current = 0;
        const map: Record<string, string> = { h: '/home', d: '/home', c: '/cases', i: '/inbox' };
        if (map[e.key]) nav(map[e.key]);
        if (e.key === 'a' && caseId) nav(`/cases/${caseId}/assistant`);
        if (e.key === 'o' && caseId) nav(`/cases/${caseId}`);
        return;
      }
      if (e.key === 'g') { g.current = Date.now(); return; }
      if ((e.key === 'n' || e.key === 'N') && (loc.pathname === '/home' || loc.pathname === '/dashboard' || loc.pathname === '/cases') && s?.roles.some((r) => r === 'IO' || r === 'SV')) nav('/cases/new');
      if (e.key === 'f' && caseId) { const el = document.querySelector<HTMLElement>('[data-filters]'); el?.focus(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [nav, loc, s, params]);
  return null;
}

/** Idle lock after the unit's idle time (default 15 minutes). */
function IdleLock() {
  const nav = useNavigate();
  const loc = useLocation();
  const s = useSession();
  useEffect(() => {
    if (!s || s.locked) return;
    const mins = db.units.find((u) => u.id === s.unitId)?.idleMinutes || 15;
    let last = Date.now();
    const bump = () => { last = Date.now(); };
    const ev = ['mousemove', 'keydown', 'mousedown', 'scroll', 'touchstart'];
    ev.forEach((x) => window.addEventListener(x, bump, { passive: true }));
    const id = setInterval(() => { if (Date.now() - last > mins * 60000) { auth.lock(); bumpSession(); nav(`/session/locked?next=${encodeURIComponent(loc.pathname + loc.search)}`); } }, 15000);
    // Desktop app: the screen lock locks ANIK too.
    let off = () => {};
    void onShell('screen-locked', () => { auth.lock(); bumpSession(); nav(`/session/locked?next=${encodeURIComponent(loc.pathname + loc.search)}`); }).then((f) => { off = f; });
    return () => { ev.forEach((x) => window.removeEventListener(x, bump)); clearInterval(id); off(); };
  }, [s, nav, loc]);
  return null;
}

/** Installed app smoke test: the scripted tour (only when the shell was launched with ANIK_TEST=1). */
function TestTour() {
  const nav = useNavigate();
  useEffect(() => { if (tourOf()) void runTour((p) => { bumpSession(); nav(p); }, () => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Desktop app: a short notice when the shell restarted the unit server. */
function ShellNotices() {
  const toast = useToast();
  useEffect(() => {
    let off = () => {};
    void onShell('sidecar-restarted', (ok) => toast(ok ? 'The unit server stopped and was restarted. Your work is kept.' : 'The unit server stopped; restarting it.')).then((f) => { off = f; });
    return () => off();
  }, [toast]);
  return null;
}

function Prefs() {
  const s = useSession();
  useEffect(() => { if (s) applyPrefs(s.officer.prefs); }, [s, s?.officer.prefs.textSize, s?.officer.prefs.language, s?.officer.prefs.density, s?.officer.prefs.reduceMotion]);
  useEffect(() => { const off = () => system.offline(true), on = () => system.offline(false); window.addEventListener('offline', off); window.addEventListener('online', on); return () => { window.removeEventListener('offline', off); window.removeEventListener('online', on); }; }, []);
  return null;
}

const TrainingBanner = __ANIK_TRAINING__ ? lazy(() => import('./training/TrainingAids').then((m) => ({ default: m.TrainingBanner }))) : null;

function Root() {
  const loc = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  return <ToastProvider><EvidenceProvider>{TrainingBanner && <Suspense fallback={null}><TrainingBanner /></Suspense>}<Shortcuts /><IdleLock /><ShellNotices /><TestTour /><Prefs /><Suspense fallback={<div style={{ padding: 32 }}><SlowSkeleton /></div>}><Outlet /></Suspense></EvidenceProvider></ToastProvider>;
}

function wrap(r: RouteDef) {
  const C = lazyFor(r.file);
  const inner = <Suspense fallback={r.layout === 'access' || r.layout === 'system' ? null : <SlowSkeleton />}><C /></Suspense>;
  const L: Record<string, (c: ReactNode) => ReactNode> = {
    access: (c) => c, print: (c) => c, system: (c) => <SystemLayout>{c}</SystemLayout>,
    global: (c) => <GlobalShell>{c}</GlobalShell>, account: (c) => <AccountShell>{c}</AccountShell>, admin: (c) => <AdminShell>{c}</AdminShell>,
    case: (c) => (/\/analysis($|\/)|\/network/.test(r.path) && !/location|towers/.test(r.path) ? <AnalyseFrame>{c}</AnalyseFrame> : c),
  };
  return <Guard r={r}>{L[r.layout](inner)}</Guard>;
}

function CaseLayout() {
  return <CaseShell><Outlet /></CaseShell>;
}

export default function App() {
  const router = useMemo(() => {
    const caseRoutes = ROUTES.filter((r) => r.layout === 'case');
    const other = ROUTES.filter((r) => r.layout !== 'case');
    return createBrowserRouter([{
      element: <Root />,
      children: [
        { path: '/', element: <Navigate to="/dashboard" replace /> },
        ...other.map((r) => ({ path: r.path, element: wrap(r) })),
        { path: '/cases/:caseId', element: <CaseGate />, children: caseRoutes.map((r) => ({ path: r.path, element: wrap(r) })) },
        { path: '/dev/perf', element: <Suspense fallback={<Skeleton />}><GlobalShell><DevPerf /></GlobalShell></Suspense> },
        { path: '/dev/components', element: <Suspense fallback={<Skeleton />}><GlobalShell><DevComponents /></GlobalShell></Suspense> },
        { path: '*', element: wrap(ROUTES.find((r) => r.id === 'Q2')!) },
      ],
    }]);
  }, []);
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

function CaseGate() {
  const pending = auth.pending();
  const loc = useLocation();
  if (!pending) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (!pending.mfa) return <Navigate to="/login/verify" replace />;
  if (pending.locked) return <Navigate to={`/session/locked?next=${encodeURIComponent(loc.pathname)}`} replace />;
  return <CaseLayout />;
}
