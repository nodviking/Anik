// Board check: tray placing, image cards and lightbox, link types with counts, tidy layouts, focus mode. Usage: node tools/boardcheck.mjs <officer> <outDir>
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
void urls;
const go = async (p) => { await page.evaluate((x) => { history.pushState({}, '', x); dispatchEvent(new PopStateEvent('popstate')); }, p); await page.waitForTimeout(2500); };
const counts = async () => (await page.textContent('body')).match(/(\d+) cards, (\d+) strings/)?.slice(1).map(Number) || [0, 0];
let ok = true;
const check = (cond, msg) => { console.log(cond ? 'ok  ' : 'FAIL', msg); if (!cond) ok = false; };

await go('/cases/CR-2026-0214/boards/BD-01');
check(await page.isVisible('.boardtray'), 'tray is shown beside the board');
const [c0, l0] = await counts();

// Images tab: place an image card with Enter, and its thumbnail is the evidence image
await page.click('.bt-tabs button:has-text("Images")');
const imgs = await page.$$('.bt-list li');
check(imgs.length === 3, `Images tab lists the 3 evidence images (${imgs.length})`);
await imgs[2].focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(800);
const [c1] = await counts();
check(c1 === c0 + 1, `placing an image adds a card (${c0} to ${c1})`);
check(await page.$$eval('svg image', (els) => els.some((e) => (e.getAttribute('href') || '').startsWith('data:image/svg+xml'))), 'the image card draws the evidence bytes');
await page.screenshot({ path: `${out}/board-image.png` });

// Select the new card: the inspector shows the image; open the lightbox with the hash
await page.click('[aria-label="Board canvas"] g[role] >> nth=-1').catch(() => {});
const card = await page.$('text=/cctv panchsheel|complaint scan|threat messages/');
if (card) await card.click();
await page.waitForTimeout(500);
if (await page.isVisible('.insp-img')) {
  await page.click('.insp-img'); await page.waitForTimeout(500);
  check(/SHA-256/.test(await page.textContent('[role=dialog]')), 'lightbox shows the SHA-256 and provenance');
  await page.screenshot({ path: `${out}/board-lightbox.png` });
  await page.click('[role=dialog] button:has-text("Close")');
} else check(false, 'inspector shows the image');

// Connect S3 to S4: the link type dialog offers Call with the count from the records (16, as the oracle says)
await page.click('aside[aria-label="Inspector"] button:has-text("Close")').catch(() => {});
await page.waitForTimeout(300);
await page.keyboard.press('c');
await page.click('svg[aria-label="Board canvas"] text:text-is("Subject S3")'); await page.click('svg[aria-label="Board canvas"] text:text-is("Subject S4")'); await page.waitForTimeout(500);
const dlg = (await page.textContent('[role=dialog]').catch(() => '')) || '';
check(/Call, 16 in the records/.test(dlg), `link dialog offers "Call, 16 in the records" (${dlg.match(/Call[^A-Z]*/)?.[0] || 'none'})`);
await page.click('[role=dialog] button:has-text("Call")'); await page.waitForTimeout(500);
const [, l2] = await counts();
check(l2 === l0 + 1, `the string is added (${l0} to ${l2})`);
await page.keyboard.press('v');

// Tidy by subject, then undo is one step
await page.click('.board-toolbar [aria-label="Tidy"]'); await page.click('text=By subject, in rows'); await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/board-tidy.png` });
await page.waitForFunction(() => /tidied/i.test(document.querySelector('.toast')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
const toastText = (await page.textContent('.toast').catch(() => '')) || '';
check(/tidied/i.test(toastText) && /Undo/.test(toastText), `tidy shows a toast with Undo (${toastText.trim()})`);
const before = await page.$$eval('svg[aria-label="Board canvas"] > g > g[transform]', (els) => els.map((e) => e.getAttribute('transform')).join('|'));
await page.click('.toast button:has-text("Undo")'); await page.waitForTimeout(500);
const after = await page.$$eval('svg[aria-label="Board canvas"] > g > g[transform]', (els) => els.map((e) => e.getAttribute('transform')).join('|'));
check(before !== after, 'Undo in the toast puts the cards back');

// Focus mode on a subject card
await page.click('svg[aria-label="Board canvas"] text:text-is("Subject S3")'); await page.keyboard.press('f'); await page.waitForTimeout(400);
check(await page.isVisible('.focus-label'), 'focus mode shows its label');
const faded = await page.$$eval('[aria-label="Board canvas"] g[opacity="0.15"]', (e) => e.length);
check(faded > 0, `focus fades unrelated cards (${faded})`);
await page.screenshot({ path: `${out}/board-focus.png` });
await page.keyboard.press('Escape');

// Zoom limits and panning: 10 to 400 percent; panning never scrolls the page
await page.click('aside[aria-label="Inspector"] button:has-text("Close")').catch(() => {});
await page.waitForTimeout(300);
await page.click('svg[aria-label="Board canvas"]', { position: { x: 5, y: 5 } }).catch(() => {});
const zoomText = async () => (await page.textContent('.board-toolbar .mono')).trim();
for (let i = 0; i < 20; i++) await page.keyboard.press('-');
check(await zoomText() === '10%', `zoom out stops at 10% (${await zoomText()})`);
for (let i = 0; i < 30; i++) await page.keyboard.press('+');
check(await zoomText() === '400%', `zoom in stops at 400% (${await zoomText()})`);
await page.keyboard.press('0');
const head0 = await page.$eval('.pagehead', (e) => e.getBoundingClientRect().top);
const box = await page.$eval('svg[aria-label="Board canvas"]', (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await page.mouse.move(box.x, box.y);
for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 50);
await page.waitForTimeout(300);
const scroll = await page.evaluate(() => document.scrollingElement.scrollTop);
const head1 = await page.$eval('.pagehead', (e) => e.getBoundingClientRect().top);
check(scroll === 0 && head0 === head1, `panning 500 px leaves the page still (scrollTop ${scroll}, header moved ${head1 - head0} px)`);
await page.keyboard.down('Control'); await page.mouse.wheel(0, -200); await page.keyboard.up('Control'); await page.waitForTimeout(200);
check(await zoomText() !== '100%', `Ctrl and wheel zooms (${await zoomText()})`);

console.log(ok ? 'board check passed' : 'board check FAILED');
console.log(errors.length ? 'ERRORS ' + errors.slice(0, 5).join('\n') : 'no console errors');
await browser.close();
process.exit(ok ? 0 : 1);
