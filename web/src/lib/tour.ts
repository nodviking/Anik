// Installed app smoke test only. When the desktop shell was launched with ANIK_TEST=1 it passes a list of routes;
// the page signs in as the training IO, visits each route and reports it to the unit server, so the test script can
// capture the window. Never active in a normal launch.
import { auth } from './api';
import { apiBase, apiHeaders } from './desktop';
import { db } from '../server/store';
import { restoredFromSnapshot } from '../server/persist';

type Tour = { routes: string[]; dwellMs: number; password?: string };
export const tourOf = (): Tour | undefined => (typeof window !== 'undefined' ? (window as unknown as { __ANIK__?: { tour?: Tour } }).__ANIK__?.tour : undefined);

export async function runTour(go: (path: string) => void, done: () => void) {
  const t = tourOf(); if (!t) return;
  await new Promise((r) => setTimeout(r, 3000));
  await auth.login('RJ-CYB-2231', t.password || '');
  const v = await auth.verifyCode(await auth.trainingCode(), false) as { multiUnit?: boolean };
  if (v?.multiUnit) { const u = db.officers.find((o) => o.id === 'RJ-CYB-2231')?.postings[0]?.unitId; if (u) await auth.chooseUnit(u); }
  for (const [i, route] of t.routes.entries()) {
    go(route);
    await new Promise((res) => setTimeout(res, t.dwellMs));
    document.querySelector('.askchart')?.scrollIntoView({ block: 'start' });
    await new Promise((res) => setTimeout(res, 800));
    await fetch(`${apiBase()}/api/test/tour`, { method: 'POST', headers: { 'content-type': 'application/json', ...apiHeaders() }, body: JSON.stringify({ route, i, restored: restoredFromSnapshot }) }).catch(() => {});
    // wait until the test script confirms it captured this step (at most 20 seconds)
    for (let k = 0; k < 40; k++) {
      const st = await fetch(`${apiBase()}/api/test/tour`, { headers: apiHeaders() }).then((r) => r.json()).catch(() => ({}));
      if (st.ack === i) break;
      await new Promise((res) => setTimeout(res, 500));
    }
  }
  await fetch(`${apiBase()}/api/test/tour`, { method: 'POST', headers: { 'content-type': 'application/json', ...apiHeaders() }, body: JSON.stringify({ route: 'done', i: t.routes.length }) }).catch(() => {});
  done();
}
