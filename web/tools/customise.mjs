// Usage: node tools/shot.mjs <officerId> <outDir> <url> [url...]
// Signs in on the training server and checks customise mode on the Analyse board. Usage: node tools/customise.mjs <officer> <outDir>
import { chromium } from 'playwright';
const [officer, out, ...urls] = process.argv.slice(2);
const base = 'http://localhost:5173';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: +(process.env.W || 1440), height: +(process.env.H || 900) } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${page.url()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push(`[${page.url()}] PAGEERROR ${e.message}`));
await page.goto(base + '/login');
await page.fill('#oid', officer);
await page.fill('#pw', 'Trinetra@2026');
await page.click('button[type=submit]');
await page.waitForURL('**/login/verify');
await page.waitForTimeout(800);
const txt = await page.textContent('body');
const code = (txt.match(/current code (\d{3}) (\d{3})/) || []).slice(1).join('');
if (code) { for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]); }
else await page.click('text=Use security key').catch(() => {});
await page.waitForTimeout(1500);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(800); }
// Customise mode on the Analyse board: hide, keyboard move, add back, Done; then a tool page and back.
const go = async (p) => { await page.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')); }, p); await page.waitForTimeout(1500); };
const order = () => page.$$eval('.wgrid > li .eyebrow', (els) => els.map((e) => e.firstChild?.textContent));
await go('/cases/CR-2026-0214/analysis');
console.log('before', (await order()).slice(0, 4).join(' | '));
await page.click('text=Customise');
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/customise.png` });
await page.click('[aria-label="Hide Contact frequency"]');
console.log('hidden pill:', await page.isVisible('.waddpill:has-text("Contact frequency")'));
await page.focus('[data-handle="devices"]'); await page.keyboard.press('ArrowLeft');
await page.waitForTimeout(200);
console.log('after move', (await order()).slice(0, 3).join(' | '));
await page.focus('[data-handle="devices"]'); await page.keyboard.press('Shift+ArrowRight');
console.log('size', await page.textContent('[aria-label^="Size of Handset"]'));
await page.click('.waddpill:has-text("Contact frequency")');
await page.click('text=Done'); await page.waitForTimeout(500);
console.log('saved order', (await order()).slice(0, 3).join(' | '));
await page.click('.wcard[aria-label="Open Tower dumps"]'); await page.waitForTimeout(1500);
console.log('opened', page.url());
await page.keyboard.press('Backspace'); await page.waitForTimeout(1500);
console.log('back at', page.url(), 'order', (await order()).slice(0, 2).join(' | '));
console.log(errors.length ? 'ERRORS ' + errors.join('\n') : 'no console errors');
await browser.close();
