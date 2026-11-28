// Security item 2 (browser): signed in as the auditor, nothing in localStorage, sessionStorage, IndexedDB or window
// globals holds a password or a password hash, and the page holds no call records the auditor role may not read.
// Needs the dev server and the unit server running. Usage: node tools/security-browser.mjs
import { chromium } from 'playwright';
import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const base = 'http://localhost:5173';
const OFFICER = process.argv[2] || 'RJ-AUD-0207';
const PASSWORD = process.env.ANIK_TRAINING_PASSWORD || 'Anik@2026';
const b32 = (s) => { const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const c of s.replace(/=+$/, '')) bits += a.indexOf(c).toString(2).padStart(5, '0'); return Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2))); };
const totp = (secret) => { const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000))); const h = createHmac('sha1', b32(secret)).update(c).digest(); const o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); };
// the administrator's enrolment tool on the unit server gives the authenticator secret, as an officer's phone would hold it
const uri = execFileSync(resolve('..', 'backend/.venv/bin/python'), ['-m', 'app.auth.enrol', OFFICER], { cwd: resolve('..', 'backend') }).toString();
const secret = uri.match(/secret=([A-Z2-7]+)/)[1];

const browser = await chromium.launch(); const page = await browser.newPage();
await page.goto(base + '/login'); await page.waitForSelector('#oid');
await page.fill('#oid', OFFICER); await page.fill('#pw', PASSWORD); await page.click('button[type=submit]');
await page.waitForURL('**/login/verify'); await page.waitForTimeout(500);
const code = totp(secret); for (let i = 0; i < 6; i++) await page.fill(`[aria-label="Digit ${i + 1}"]`, code[i]);
await page.waitForTimeout(2500);
if (page.url().includes('/login/unit')) { await page.click('text=Continue'); await page.waitForTimeout(1500); }
await page.goto(base + '/cases/CR-2026-0214');
// count only after the page has finished loading what the unit server gave this officer
await page.waitForTimeout(1500);
await page.evaluate(async () => { const u = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/src\/server\/core\.ts(\?|$)/.test(n)).pop(); await (await import(u)).ready; });
await page.waitForTimeout(1000);

const found = await page.evaluate(async (pw) => {
  const hits = [];
  const bad = (s) => typeof s === 'string' && (s.includes(pw) || /\$argon2|\$2[aby]\$|"password"\s*:/i.test(s));
  for (const st of [localStorage, sessionStorage]) for (let i = 0; i < st.length; i++) { const k = st.key(i); if (bad(st.getItem(k)) || bad(k)) hits.push(`storage ${k}`); }
  const dbs = indexedDB.databases ? await indexedDB.databases() : [];
  for (const { name } of dbs) {
    const db = await new Promise((r) => { const q = indexedDB.open(name); q.onsuccess = () => r(q.result); q.onerror = () => r(null); });
    if (!db) continue;
    for (const store of db.objectStoreNames) {
      const all = await new Promise((r) => { const t = db.transaction(store).objectStore(store).getAll(); t.onsuccess = () => r(t.result); t.onerror = () => r([]); });
      const txt = JSON.stringify(all); if (bad(txt)) hits.push(`indexedDB ${name}/${store}`);
      if (/"officers"\s*:\s*\[\s*\{[^\]]*"roles"/.test(txt)) hits.push(`indexedDB ${name}/${store} holds an officer role table`);
    }
  }
  for (const k of Object.keys(window)) { try { const v = window[k]; if (v && typeof v === 'object' && bad(JSON.stringify(v).slice(0, 2_000_000))) hits.push(`window.${k}`); } catch { /* cyclic or host object */ } }
  // the page's own store: an auditor may not read call records
  // import the exact module URL the app loaded (Vite may add ?t=...), or the check would read a fresh, empty copy
  let records = -1, officerPasswords = 0, officers = 0;
  const url = performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /\/src\/server\/store\.ts(\?|$)/.test(n)).pop();
  try { const m = await import(url); records = m.db.records.length; officers = m.db.officers.length; officerPasswords = m.db.officers.filter((o) => 'password' in o).length; } catch { records = -1; }
  const roles = (await (await fetch('/api/me')).json()).roles || [];
  return { hits, records, officerPasswords, roles, officers, url };
}, PASSWORD);
await browser.close();
console.log(JSON.stringify(found));
// call records only for roles that may read records (IO, AN, SV, RV); never for auditors or administrators
const mayRead = found.roles.some((r) => ['IO', 'AN', 'SV', 'RV'].includes(r));
// the store must be the app's own (it holds the signed-in officer), and an IO must see its records: a positive control
const storeOk = found.officers > 0 && found.records >= 0 && (!mayRead || found.records > 0);
if (!storeOk) console.log('FAIL: could not read the page store, so nothing was proven');
const fail = !storeOk || found.hits.length || (!mayRead && found.records > 0) || found.officerPasswords > 0;
console.log(fail ? `FAIL: ${OFFICER} sees secrets or call records` : `PASS: ${OFFICER} holds no password, hash or role table in the browser${mayRead ? `, and the ${found.records} records its role may read` : ', and no call record'}`);
process.exit(fail ? 1 : 0);
