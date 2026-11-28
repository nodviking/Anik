// Security item 3 (training build): with ANIK_TRAINING_MODE=1 (make dev-training) the sign-in pages show the
// "Training mode" banner, the training accounts and password, and the current code. The production side is
// tools/bundle-check.mjs --item 3. Usage: node tools/training-ui.mjs [baseUrl]
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:5173';
const browser = await chromium.launch(); const page = await browser.newPage();
await page.goto(base + '/login');
const banner = await page.locator('.training-banner').textContent({ timeout: 10000 }).catch(() => '');
await page.locator('.access-training summary').click({ timeout: 10000 });
const summary = await page.locator('.access-training summary').textContent();
await page.locator('.access-training .chip').first().click();
await page.click('button[type=submit]');
await page.waitForURL('**/login/verify');
const code = await page.getByText('Training server: current code').textContent({ timeout: 10000 }).catch(() => '');
await browser.close();
const ok = /Training mode/.test(banner) && /password/.test(summary) && /\d{3} \d{3}/.test(code);
console.log(JSON.stringify({ banner, summary, code }));
console.log(ok ? 'PASS: training build shows the banner, the training accounts and the current code' : 'FAIL');
process.exit(ok ? 0 : 1);
