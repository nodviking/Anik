// Captures Home, Cases, Overview, Ask, Analyse, Map and Board in every accent preset into artifacts/accents/<preset>/.
import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
const PRESETS = { orange: 'FF5A1F', blue: '2F6FEB', green: '0F9D76', violet: '7C4DFF', rose: 'E0245E', rust: 'C2410C', teal: '0891B2', navy: '1F3A68' };
const PAGES = { home: '/home', cases: '/cases', overview: '/cases/CR-2026-0214', ask: '/cases/CR-2026-0214/assistant/T-0001', analyse: '/cases/CR-2026-0214/analysis', map: '/cases/CR-2026-0214/analysis/location', board: '/cases/CR-2026-0214/boards/BD-01' };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto('http://localhost:5173/login');
await page.fill('#oid', 'RJ-CYB-2231'); await page.fill('#pw', 'Trinetra@2026'); await page.click('button[type=submit]');
await page.waitForURL('**/login/verify'); await page.waitForTimeout(700);
const code = ((await page.textContent('body')).match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]);
await page.waitForTimeout(1200);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(600); }
for (const [name, hex] of Object.entries(PRESETS)) {
  mkdirSync(`../artifacts/accents/${name}`, { recursive: true });
  for (const [p, u] of Object.entries(PAGES)) {
    await page.goto(`http://localhost:5173${u}${u.includes('?') ? '&' : '?'}accent=${hex}`);
    await page.waitForTimeout(500); await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 12000 }).catch(() => {});
    await page.waitForTimeout(/location|board/.test(u) ? 1500 : 300);
    await page.screenshot({ path: `../artifacts/accents/${name}/${p}.png` });
  }
}
console.log('accent sweep done');
await browser.close();
