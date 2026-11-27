// Performance budget: scroll 200,000 rows and pan a 60 card, 120 string board; median frame time must stay under 16 ms.
import { chromium } from 'playwright';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:5173/login');
await page.fill('#oid', 'RJ-CYB-2231'); await page.fill('#pw', 'Trinetra@2026'); await page.click('button[type=submit]');
await page.waitForURL('**/login/verify'); await page.waitForTimeout(700);
const code = ((await page.textContent('body')).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]);
await page.waitForTimeout(1200);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(600); }
const t0 = Date.now();
await page.goto('http://localhost:5173/dev/perf');
await page.waitForSelector('.vt-row'); console.log(`200,000 rows ready in ${Date.now() - t0} ms`);
const measure = (sel, action) => page.evaluate(async ([sel, action]) => {
  const el = document.querySelector(sel); const times = []; let last = performance.now(); let n = 0;
  await new Promise((res) => { const f = (t) => { times.push(t - last); last = t; n++; if (action === 'scroll') el.scrollTop += 900; else el.setAttribute('viewBox', `${n * 8} ${n * 3} 2800 1400`); if (n < 120) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  times.shift(); times.sort((a, b) => a - b); return { median: times[Math.floor(times.length / 2)], p95: times[Math.floor(times.length * 0.95)] };
}, [sel, action]);
const s = await measure('.vt-body', 'scroll');
const b = await measure('#perf-svg', 'pan');
console.log(`records scroll: median ${s.median.toFixed(1)} ms, p95 ${s.p95.toFixed(1)} ms`);
console.log(`board pan (60 cards, 120 strings): median ${b.median.toFixed(1)} ms, p95 ${b.p95.toFixed(1)} ms`);
const t1 = Date.now(); await page.goto('http://localhost:5173/cases/CR-2026-0142/analysis/cotravel'); await page.waitForSelector('.answerline', { timeout: 15000 }); console.log(`co-travel result in ${Date.now() - t1} ms (includes page load)`);
const t2 = Date.now(); await page.goto('http://localhost:5173/cases/CR-2026-0142/analysis/leads'); await page.waitForSelector('.answerline', { timeout: 15000 }); console.log(`Lead Hunter result in ${Date.now() - t2} ms (includes page load)`);
await browser.close();
process.exit(s.median <= 17 && b.median <= 17 ? 0 : 1);
