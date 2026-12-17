// WHAT THIS DOES: presses the controls on a page and records, for each one, what it
// sent, what came back, what changed in the database and what changed on the screen.
// A control that looks alive and does nothing is the finding this pass exists for.
// HOW TO RUN: PRESS_PAGES="sales:sales-customer-edit.html,customer:my-account.html" node tools/press-pages.js
//   needs puppeteer-core and Chrome, like the other harnesses here. It records, per
//   control: the request it sent and the answer, a content hash per table before and
//   after (a count alone misses an edit), whether the screen changed, and any
//   validation message the page showed, so "nothing was sent" can be told apart from
//   "the control is dead".
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'press-'));
const DB = path.join(SCRATCH, 'life.db');
const PORT = String(20000 + Math.floor(Math.random() * 20000));
const BASE = 'http://127.0.0.1:' + PORT;
const PW = 'Miqat@Test1234';
const OUT = process.env.PRESS_OUT || '/tmp/press-out.jsonl';
const ENV = Object.assign({}, process.env, {
  MIQAT_DB_PATH: DB, PORT, MIQAT_REASSIGN_SWEEP: 'off',
  TEST_CUSTOMER_PASSWORD: PW, TEST_COMPANY_PASSWORD: PW, TEST_NEW_COMPANY_PASSWORD: PW,
  TEST_ACCOUNTS_EMPLOYEE_PASSWORD: PW, MIQAT_SALES_PASSWORD: PW, MIQAT_ADMIN_PASSWORD: PW,
  MIQAT_DOCUMENTS_DIR: path.join(SCRATCH, 'd'), MIQAT_BACKUPS_DIR: path.join(SCRATCH, 'b'),
  MIQAT_REPORTS_DIR: path.join(SCRATCH, 'r'),
  MIQAT_ADMIN_PHONE: '01156379995', MIQAT_SALES_PHONE: '01156379994', MIQAT_SALES_EMAIL: 'sales-test@miqat.test'
});
const PHONE = { admin: '01156379995', accounts: '01156379993', sales: '01156379994', company: '01156379990', customer: '01156379992', visitor: null };
const SKIP = /skip|تخطي|تجاوز|language|اللغة|theme|الوضع الداكن|logout|تسجيل الخروج|menu|القائمة|إغلاق|close/i;
const TABLES = ['sales_customers', 'sales_customer_history', 'sales_customer_comments', 'requests', 'request_status_history', 'request_sla', 'customers', 'crm_customers', 'bookings', 'payments', 'refunds',
  'reconciliation_cases', 'complaints', 'contracts', 'company_settlements', 'notifications', 'tasks', 'lead_assignments', 'audit_log', 'activity_events'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const crypto = require('crypto');

// A count is not enough: an edit changes a value and leaves the count alone. Each
// table gets a count and a hash of its whole content, so a row that changed in place
// shows up as changed.
function counts() {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(DB);
  const out = {};
  TABLES.forEach((t) => {
    try {
      const rows = db.prepare('SELECT * FROM ' + t).all();
      out[t] = rows.length + ':' + crypto.createHash('md5').update(JSON.stringify(rows)).digest('hex').slice(0, 8);
    } catch (_) { out[t] = null; }
  });
  db.close();
  return out;
}

(async () => {
  fs.writeFileSync(OUT, '');
  const seed = spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (seed.status !== 0) { console.log('SEED FAILED ' + (seed.stderr || '').slice(-400)); process.exit(1); }
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let ok = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { ok = true; break; } } catch (_) {} await sleep(250); }
  if (!ok) { console.log('NO HEALTH'); srv.kill('SIGKILL'); process.exit(1); }
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const list = String(process.env.PRESS_PAGES || '').split(',').map((x) => x.trim()).filter(Boolean);

  for (const spec of list) {
    const [role, page] = spec.split(':');
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport({ width: 1400, height: 1200 });
    const net = [];
    p.on('request', (r) => { if (r.url().includes('/api/') && r.method() !== 'GET') net.push({ m: r.method(), u: r.url().replace(BASE, '').split('?')[0], body: (r.postData() || '').slice(0, 160) }); });
    p.on('response', async (r) => {
      if (!r.url().includes('/api/')) return;
      const hit = net.find((n) => n.u === r.url().replace(BASE, '').split('?')[0] && !n.status);
      if (hit) { hit.status = r.status(); try { const j = await r.json(); hit.res = JSON.stringify(j).slice(0, 200); } catch (_) { hit.res = ''; } }
    });
    const downloads = [];
    try { await p._client().send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: path.join(SCRATCH, 'dl') }); } catch (_) {}
    p.on('response', (r) => { if (/download|export|\.csv|\.xlsx/i.test(r.url())) downloads.push(r.status() + ' ' + r.url().replace(BASE, '')); });
    const errs = [];
    p.on('pageerror', (e) => errs.push(String(e.message).slice(0, 140)));
    await p.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
    if (PHONE[role]) {
      await p.evaluate(async (ph, pw) => {
        const r = await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: ph, password: pw }) });
        const j = await r.json(); localStorage.setItem('miqat_token', j.token || (j.data && j.data.token)); localStorage.setItem('miqat_lang', 'ar');
      }, PHONE[role], PW);
    }
    await p.goto(BASE + '/' + page, { waitUntil: 'domcontentloaded' });
    await sleep(3000);

    const controls = await p.evaluate((skipSrc) => {
      const skip = new RegExp(skipSrc, 'i');
      const all = Array.from(document.querySelectorAll('button, [role="button"], input[type="submit"], a[href^="#"]'));
      const out = [];
      all.forEach((el, i) => {
        const label = (el.innerText || el.value || el.getAttribute('aria-label') || '').trim().slice(0, 40);
        if (!label || skip.test(label)) return;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        el.setAttribute('data-press-idx', String(i));
        out.push({ idx: i, label, disabled: Boolean(el.disabled) });
      });
      return out.slice(0, 14);
    }, SKIP.source);

    const rec = { page, role, controls: [], pageErrors: errs.slice(0, 3) };
    for (const c of controls) {
      net.length = 0; downloads.length = 0;
      const before = counts();
      const textBefore = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
      try {
        await p.evaluate((idx) => { const el = document.querySelector('[data-press-idx="' + idx + '"]'); if (el) el.click(); }, c.idx);
      } catch (e) { /* a click that throws is still a finding */ }
      await sleep(1500);
      const after = counts();
      const textAfter = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
      const delta = {};
      Object.keys(after).forEach((t) => { if (after[t] !== before[t]) delta[t] = before[t] + ' -> ' + after[t]; });
      // Why a control sent nothing matters: a validation message is the product
      // working, a click that does nothing at all is the defect.
      const shown = await p.evaluate(() => {
        const out = [];
        document.querySelectorAll('[class*="error"], [class*="invalid"], [aria-invalid="true"], .field-error, .form-error').forEach((el) => {
          const t = (el.innerText || '').trim();
          if (t && out.length < 3) out.push(t.slice(0, 90));
        });
        document.querySelectorAll('input[required], select[required], textarea[required]').forEach((el) => {
          if (!el.value && out.length < 5) out.push('empty required: ' + (el.name || el.id || el.type));
        });
        return out;
      });
      const toast = await p.evaluate(() => {
        const sel = ['.toast', '.acc-toast', '[role="alert"]', '.sls-toast', '.adm-toast'];
        for (const s of sel) { const el = document.querySelector(s); if (el && el.innerText.trim()) return el.innerText.trim().slice(0, 120); }
        return '';
      });
      rec.controls.push({
        label: c.label, disabled: c.disabled,
        sent: net.map((n) => n.m + ' ' + n.u + ' ' + (n.status || '-') + (n.res ? ' ' + n.res : '')),
        db: delta, screenChanged: textBefore !== textAfter, toast, shown, downloads: downloads.slice(),
        modal: await p.evaluate(() => Boolean(document.querySelector('dialog[open], .modal.is-open, .is-visible[role="dialog"]')))
      });
    }
    fs.appendFileSync(OUT, JSON.stringify(rec) + '\n');
    console.log('PRESSED ' + page + ' controls=' + rec.controls.length + ' errors=' + errs.length);
    await ctx.close();
  }
  await browser.close();
  srv.kill('SIGKILL');
  console.log('DONE');
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
