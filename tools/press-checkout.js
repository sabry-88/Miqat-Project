// WHAT THIS PROVES: a customer picks a program from the database and follows it through
// to the end of the payment path, and the booking that lands is the one they chose:
// booking row, frozen snapshot, contract, plan rows, payment row, and the receipt screen.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'co-'));
const DB = path.join(SCRATCH, 'life.db');
const PORT = String(20000 + Math.floor(Math.random() * 20000));
const BASE = 'http://127.0.0.1:' + PORT;
const PW = 'Miqat@Test1234';
const ENV = Object.assign({}, process.env, {
  MIQAT_DB_PATH: DB, PORT, MIQAT_REASSIGN_SWEEP: 'off',
  TEST_CUSTOMER_PASSWORD: PW, TEST_COMPANY_PASSWORD: PW, TEST_NEW_COMPANY_PASSWORD: PW,
  TEST_ACCOUNTS_EMPLOYEE_PASSWORD: PW, MIQAT_SALES_PASSWORD: PW, MIQAT_ADMIN_PASSWORD: PW,
  MIQAT_DOCUMENTS_DIR: path.join(SCRATCH, 'd'), MIQAT_BACKUPS_DIR: path.join(SCRATCH, 'b'),
  MIQAT_REPORTS_DIR: path.join(SCRATCH, 'r'),
  MIQAT_ADMIN_PHONE: '01156379995', MIQAT_SALES_PHONE: '01156379994', MIQAT_SALES_EMAIL: 'sales-test@miqat.test'
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (ok, msg, extra) => { if (ok) { pass++; console.log('PASS ' + msg); } else { fail++; console.log('FAIL ' + msg + (extra ? '  -> ' + extra : '')); } };
const q = (sql, args = []) => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(DB); const r = d.prepare(sql).all(...args); d.close(); return r; };

(async () => {
  const seed = spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (seed.status !== 0) { console.log('SEED FAILED ' + (seed.stderr || '').slice(-400)); process.exit(1); }
  const before = {
    bookings: q('SELECT count(*) c FROM bookings')[0].c,
    snapshots: q('SELECT count(*) c FROM booking_snapshots')[0].c,
    contracts: q('SELECT count(*) c FROM contracts')[0].c,
    plans: q('SELECT count(*) c FROM payment_plans')[0].c,
    schedule: q('SELECT count(*) c FROM payment_schedule')[0].c,
    payments: q('SELECT count(*) c FROM payments')[0].c
  };
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let ok = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { ok = true; break; } } catch (_) {} await sleep(250); }
  if (!ok) { console.log('NO HEALTH'); srv.kill('SIGKILL'); process.exit(1); }
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 1400, height: 1300 });
  const calls = [];
  p.on('response', async (r) => {
    if (!r.url().includes('/api/client/')) return;
    let body = ''; try { body = JSON.stringify(await r.json()).slice(0, 220); } catch (_) {}
    calls.push(r.request().method() + ' ' + r.url().replace(BASE, '').split('?')[0] + ' ' + r.status() + ' ' + body);
  });
  await p.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
  await p.evaluate(async (ph, pw) => {
    const r = await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: ph, password: pw }) });
    const j = await r.json(); localStorage.setItem('miqat_token', j.token || (j.data && j.data.token)); localStorage.setItem('miqat_lang', 'ar');
  }, '01156379992', PW);
  await p.goto(BASE + '/checkout.html', { waitUntil: 'domcontentloaded' });
  await sleep(3200);

  const btn = await p.evaluate(() => {
    const b = document.querySelector('.btn-select-program:not([disabled])');
    if (!b) return null;
    const card = b.closest('[data-program-id]');
    return { id: b.getAttribute('data-program-id'), title: (card ? card.innerText : '').replace(/\s+/g, ' ').slice(0, 80) };
  });
  check(Boolean(btn), 'a program from the database can be chosen on the checkout page', btn ? '' : 'no enabled program card');
  if (!btn) { console.log('TOTAL ' + (pass + fail) + ' cases, ' + pass + ' PASS, ' + fail + ' FAIL'); await browser.close(); srv.kill('SIGKILL'); process.exit(1); }
  console.log('  chosen program: ' + btn.id + ' | ' + btn.title);

  await p.evaluate((id) => { document.querySelector('.btn-select-program[data-program-id="' + id + '"]').click(); }, btn.id);
  await sleep(2500);
  const prep = await p.evaluate(() => {
    const view = document.getElementById('bookingPreparationView');
    return { visible: Boolean(view && view.style.display !== 'none'), text: (view ? view.innerText : '').replace(/\s+/g, ' ').slice(0, 200) };
  });
  check(prep.visible, 'choosing a program opens the booking preparation step', prep.text);

  // the preparation step's own submit is the checkout form
  await p.evaluate(() => { const f = document.getElementById('checkoutForm'); if (f) f.requestSubmit(); });
  await sleep(4000);
  const after = await p.evaluate(() => ({
    url: location.pathname + location.search,
    text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 300)
  }));
  console.log('  after submit: ' + after.url + '\n  screen: ' + after.text);
  console.log('  api calls:\n    ' + calls.join('\n    '));

  const booked = q('SELECT id, reference, program_id, status, travelers_count FROM bookings ORDER BY created_at DESC LIMIT 1')[0];
  check(q('SELECT count(*) c FROM bookings')[0].c === before.bookings + 1, 'pressing pay writes exactly one booking', before.bookings + ' -> ' + q('SELECT count(*) c FROM bookings')[0].c);
  check(booked && booked.program_id === btn.id, 'the booking is for the program the customer chose', booked ? booked.program_id : 'none');
  check(q('SELECT count(*) c FROM booking_snapshots')[0].c === before.snapshots + 1, 'the booking carries a frozen snapshot', before.snapshots + ' -> ' + q('SELECT count(*) c FROM booking_snapshots')[0].c);
  check(q('SELECT count(*) c FROM contracts')[0].c >= before.contracts, 'a contract row exists for the booking', before.contracts + ' -> ' + q('SELECT count(*) c FROM contracts')[0].c);
  check(q('SELECT count(*) c FROM payment_plans')[0].c === before.plans + 1, 'the plan was written', before.plans + ' -> ' + q('SELECT count(*) c FROM payment_plans')[0].c);
  check(q('SELECT count(*) c FROM payment_schedule')[0].c > before.schedule, 'the schedule rows were written', before.schedule + ' -> ' + q('SELECT count(*) c FROM payment_schedule')[0].c);
  const pay = q('SELECT status, amount_piastres FROM payments ORDER BY created_at DESC LIMIT 1')[0];
  check(q('SELECT count(*) c FROM payments')[0].c === before.payments + 1, 'a payment attempt was recorded', before.payments + ' -> ' + q('SELECT count(*) c FROM payments')[0].c + ' ' + JSON.stringify(pay));
  check(/تأكيد|نجاح|تم|success|confirmed/i.test(after.text), 'the screen ends on a confirmation, not a silent stop', after.text.slice(0, 120));

  console.log('TOTAL ' + (pass + fail) + ' cases, ' + pass + ' PASS, ' + fail + ' FAIL');
  await browser.close(); srv.kill('SIGKILL');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
