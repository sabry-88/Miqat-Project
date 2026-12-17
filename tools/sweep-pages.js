// HOW TO RUN: node tools/sweep-pages.js   (needs puppeteer-core and Chrome, like the
// other harnesses in this folder: set PUPPETEER_MODULE and CHROME_PATH)
//   SWEEP_FROM=0 SWEEP_TO=30 splits the 147 pages into chunks of thirty, which is what
//   a 2-minute shell window allows; SWEEP_OUT names the JSONL file it appends to.
// WHAT THIS DOES: opens every page of the front end as the role that would reach it,
// on a database with life in it, and records what happened: a page error, a request
// that failed, an API answer that carried rows while the page drew none, a figure
// with nothing behind it. One JSON line per page, appended as it goes, so a run that
// dies still leaves its evidence.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project';
const UI = path.join(ROOT, 'Miqat UI-UX');
const OUT = process.env.SWEEP_OUT || '/tmp/sweep-out.jsonl';
const ONLY = process.env.SWEEP_ONLY || '';
const FROM = Number(process.env.SWEEP_FROM || 0);
const TO = Number(process.env.SWEEP_TO || 100000);
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'sweep-'));
const DB = path.join(SCRATCH, 'life.db');
const PORT = String(20000 + Math.floor(Math.random() * 20000));
const BASE = 'http://127.0.0.1:' + PORT;
const PW = 'Miqat@Test1234';
const ENV = Object.assign({}, process.env, {
  MIQAT_DB_PATH: DB, PORT, MIQAT_REASSIGN_SWEEP: 'off',
  TEST_CUSTOMER_PASSWORD: PW, TEST_COMPANY_PASSWORD: PW, TEST_NEW_COMPANY_PASSWORD: PW,
  TEST_ACCOUNTS_EMPLOYEE_PASSWORD: PW, MIQAT_SALES_PASSWORD: PW, MIQAT_ADMIN_PASSWORD: PW,
  MIQAT_DOCUMENTS_DIR: path.join(SCRATCH, 'docs'), MIQAT_BACKUPS_DIR: path.join(SCRATCH, 'bk'),
  MIQAT_REPORTS_DIR: path.join(SCRATCH, 'rp'),
  MIQAT_ADMIN_PHONE: '01156379995', MIQAT_SALES_PHONE: '01156379994', MIQAT_SALES_EMAIL: 'sales-test@miqat.test'
});
const PHONE = { admin: '01156379995', accounts: '01156379993', sales: '01156379994', company: '01156379990', customer: '01156379992' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function roleFor(page) {
  if (page.startsWith('admin-')) return 'admin';
  if (page.startsWith('accounts-')) return 'accounts';
  if (page.startsWith('sales-')) return 'sales';
  if (page.startsWith('company-')) return 'company';
  if (['my-account.html', 'transactions.html', 'checkout.html', 'payment-result.html'].includes(page)) return 'customer';
  return null; // a visitor, no session
}

function biggestArray(obj, depth = 0) {
  if (depth > 6 || obj === null || obj === undefined) return 0;
  if (Array.isArray(obj)) {
    let n = obj.length;
    obj.slice(0, 5).forEach((v) => { n = Math.max(n, biggestArray(v, depth + 1)); });
    return n;
  }
  if (typeof obj === 'object') {
    let n = 0;
    Object.keys(obj).forEach((k) => { n = Math.max(n, biggestArray(obj[k], depth + 1)); });
    return n;
  }
  return 0;
}

(async () => {
  if (FROM === 0) fs.writeFileSync(OUT, '');
  const seeded = spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (seeded.status !== 0) { console.log('SEED FAILED ' + (seeded.stderr || '').slice(-600)); process.exit(1); }
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let ok = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { ok = true; break; } } catch (_) {} await sleep(250); }
  if (!ok) { console.log('NO HEALTH'); srv.kill('SIGKILL'); process.exit(1); }
  console.log('READY ' + PORT);

  const all = fs.readdirSync(UI).filter((f) => f.endsWith('.html')).filter((f) => !ONLY || f.includes(ONLY)).sort();
  const pages = all.slice(FROM, TO);
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const contexts = {};
  const pageFor = async (role) => {
    if (contexts[role]) return contexts[role];
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport({ width: 1400, height: 1200 });
    await p.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
    const res = await p.evaluate(async (ph, pw) => {
      const r = await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: ph, password: pw }) });
      const j = await r.json();
      const t = j.token || (j.data && j.data.token);
      if (t) { localStorage.setItem('miqat_token', t); localStorage.setItem('miqat_lang', 'ar'); }
      return r.status;
    }, PHONE[role], PW);
    contexts[role] = p;
    return p;
  };
  const anon = await browser.newPage();
  await anon.setViewport({ width: 1400, height: 1200 });
  contexts.visitor = anon;

  for (const page of pages) {
    const role = roleFor(page) || 'visitor';
    let p;
    try { p = await pageFor(role); } catch (e) { console.log('LOGIN FAIL ' + role + ' ' + e.message); }
    if (!p) continue;
    const rec = { page, role, errors: [], failed: [], api: [], text: 0, rows: 0, emptyState: false, nan: [], figures: 0, title: '' };
    const onErr = (e) => rec.errors.push(String(e.message || e).slice(0, 200));
    const onConsole = (m) => { if (m.type() === 'error') { const t = m.text().slice(0, 200); if (!/favicon|Failed to load resource/i.test(t)) rec.errors.push('console: ' + t); } };
    const onRes = async (r) => {
      const u = r.url();
      if (!u.includes('/api/')) return;
      const route = u.replace(BASE, '').split('?')[0];
      if (r.status() >= 400) { rec.failed.push(r.request().method() + ' ' + route + ' ' + r.status()); return; }
      try {
        const j = await r.json();
        rec.api.push({ route, rows: biggestArray(j) });
      } catch (_) { rec.api.push({ route, rows: 0 }); }
    };
    p.on('pageerror', onErr); p.on('console', onConsole); p.on('response', onRes);
    try {
      await p.goto(BASE + '/' + page, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await sleep(2600);
      const dom = await p.evaluate(() => {
        const t = document.body ? document.body.innerText : '';
        let rows = 0;
        document.querySelectorAll('table').forEach((tb) => { rows += tb.querySelectorAll('tbody tr').length; });
        return {
          text: t.length,
          sample: t.replace(/\s+/g, ' ').slice(0, 200),
          rows,
          emptyState: /لا توجد|لا يوجد|مفيش|لا شيء|No data|Nothing|no rows|لا توجد بيانات|غير مسجّل|not recorded/i.test(t),
          nan: (t.match(/NaN|undefined|Infinity/g) || []).slice(0, 5),
          figures: (t.match(/ج\.م|EGP|٪|%/g) || []).length,
          title: document.title || ''
        };
      });
      Object.assign(rec, dom);
    } catch (e) {
      rec.errors.push('NAV: ' + String(e.message).slice(0, 200));
    }
    p.off('pageerror', onErr); p.off('console', onConsole); p.off('response', onRes);
    fs.appendFileSync(OUT, JSON.stringify(rec) + '\n');
    console.log('PAGE ' + page + ' errors=' + rec.errors.length + ' failed=' + rec.failed.length + ' rows=' + rec.rows + ' text=' + rec.text);
  }
  await browser.close();
  srv.kill('SIGKILL');
  console.log('DONE ' + pages.length + ' of ' + all.length);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
