// WHAT THIS PROVES: the customer pressing their own cancellation request, as the customer.
// Records what the screen tells them about their money, what rows the press writes (the
// cancellation, the internal request, the notifications, the activity), whether a refund is
// created, whether the ledger records who asked and when, and whether any door exists that
// could ever approve the request afterwards.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'cnl-'));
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
const one = (sql, args = []) => q(sql, args)[0] || null;

(async () => {
  console.log('  port ' + PORT + ', db ' + DB);
  const seed = spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (seed.status !== 0) { console.log('SEED FAILED ' + (seed.stderr || '').slice(-400)); process.exit(1); }
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { up = true; break; } } catch (_) {} await sleep(250); }
  if (!up) { console.log('NO HEALTH on ' + PORT); srv.kill('SIGKILL'); process.exit(1); }

  const customer = one("SELECT id, person_id FROM users WHERE phone = '01156379992'");
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 1400, height: 1000 });
  const dialogs = [], posts = [];
  p.on('dialog', async (d) => { dialogs.push(d.type() + ':' + d.message().slice(0, 120)); await d.accept(d.type() === 'prompt' ? 'السفر اتأجل ومش قادر أروح.' : undefined); });
  p.on('request', (r) => { if (r.method() === 'POST') posts.push(r.url().replace(BASE, '')); });
  p.on('pageerror', (e) => console.log('  PAGEERROR ' + e.message.slice(0, 160)));

  await p.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
  await p.type('#loginIdentifier', '01156379992');
  await p.type('#loginPassword', PW);
  await Promise.all([p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {}), p.click('#submitBtn')]);
  await sleep(1200);
  await p.goto(BASE + '/my-account.html', { waitUntil: 'domcontentloaded' });
  await sleep(4000);

  // The booking the customer is most likely to cancel: one that is live and has money on it.
  const target = one(`SELECT b.id, b.reference, b.status, (SELECT COALESCE(SUM(amount_piastres),0) FROM payments p WHERE p.booking_id = b.id AND p.status = 'paid') AS paid
    FROM bookings b WHERE b.person_id = ? AND b.status IN ('reserved','confirmed') ORDER BY paid DESC LIMIT 1`, [customer.person_id]);
  console.log('  booking under test: ' + JSON.stringify(target));

  const snap = () => ({
    booking: one('SELECT id, status, cancelled_at FROM bookings WHERE id = ?', [target.id]),
    cancellation: one('SELECT id, status, reason, requested_by_user_id, created_at FROM booking_cancellations WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1', [target.id]),
    internal: one("SELECT id, reference, kind, status, requested_by_user_id FROM internal_requests WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1", [target.id]),
    refunds: q('SELECT id, status, amount_piastres FROM refunds WHERE booking_id = ?', [target.id]),
    audit: q("SELECT action, actor_user_id FROM audit_log WHERE entity_type IN ('booking','booking_cancellation') AND entity_id = ?", [target.id]),
    activity: q("SELECT action, actor_user_id FROM activity_events WHERE entity_type = 'booking' AND entity_id = ? ORDER BY created_at", [target.id]),
    notices: q('SELECT category, title_ar, body_ar, recipient_user_id FROM notifications ORDER BY rowid DESC LIMIT 6')
  });

  const before = snap();
  console.log('  before booking: ' + JSON.stringify(before.booking));
  console.log('  before cancellation: ' + JSON.stringify(before.cancellation));
  console.log('  before refunds: ' + JSON.stringify(before.refunds) + ' audit rows: ' + before.audit.length);

  const btn = await p.evaluate((id) => {
    const b = document.querySelector('.client-cancel-btn[data-booking-id="' + id + '"]');
    if (!b) return null;
    b.scrollIntoView({ block: 'center' });
    return { text: b.textContent.trim() };
  }, target.id);
  console.log('  cancel control: ' + JSON.stringify(btn));
  check(Boolean(btn), 'the customer is offered a cancel control on a live booking', JSON.stringify(btn));

  const textBefore = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  await p.evaluate((id) => { document.querySelector('.client-cancel-btn[data-booking-id="' + id + '"]').click(); }, target.id);
  await sleep(3500);
  const after = snap();
  const textAfter = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  console.log('  after cancellation: ' + JSON.stringify(after.cancellation));
  console.log('  after internal request: ' + JSON.stringify(after.internal));
  console.log('  after refunds: ' + JSON.stringify(after.refunds) + ' audit rows: ' + after.audit.length);
  console.log('  after activity: ' + JSON.stringify(after.activity));
  console.log('  dialogs: ' + JSON.stringify(dialogs) + ' posts: ' + JSON.stringify(posts));

  check(posts.some((u) => u.includes('/cancel')), 'pressing cancel sent the cancellation request', JSON.stringify(posts));
  check(Boolean(after.cancellation) && after.cancellation.status === 'requested', 'a cancellation row is created in the requested state', JSON.stringify(after.cancellation));
  check(after.cancellation && after.cancellation.requested_by_user_id === customer.id, 'the cancellation names the account that asked', String(after.cancellation && after.cancellation.requested_by_user_id));
  check(Boolean(after.internal) && after.internal.kind === 'booking_cancellation', 'an internal request is opened for the desk', JSON.stringify(after.internal));
  check(after.booking.status === target.status, 'the booking itself is not cancelled by the request', after.booking.status);
  check(after.refunds.length === 0, 'no refund is created by the press', JSON.stringify(after.refunds));
  console.log('  REFUND_CREATED=' + (after.refunds.length ? 'yes' : 'no') + ' AUDIT_ROWS=' + after.audit.length);

  // What is the customer told about their money? Only the customer's own notice counts:
  // the desk's copy saying «القرار والاسترداد لدى الإدارة» tells the customer nothing.
  const own = after.notices.filter((n) => n.recipient_user_id === customer.id);
  const noticeText = own.map((n) => n.title_ar + ' | ' + n.body_ar).join('  //  ');
  const allText = after.notices.map((n) => n.title_ar + ' | ' + n.body_ar).join('  //  ');
  console.log('  the customer is told: ' + noticeText);
  console.log('  every notice written by the press: ' + allText);
  const saysMoney = /استرداد|هيترجع|ترجع|المبلغ|جنيه|refund/i.test(noticeText);
  const saysFee = /غرامة/.test(noticeText);
  console.log('  CUSTOMER_TOLD_WHAT_HAPPENS_TO_THE_MONEY=' + (saysMoney ? 'yes' : 'no') + ' MENTIONS_NO_PENALTY=' + (saysFee ? 'yes' : 'no'));
  check(saysMoney, 'the customer is told what happens to the money they paid', noticeText.slice(0, 220));

  const screenSays = /طلب إلغاء|بانتظار موافقة الإدارة/.test(textAfter);
  console.log('  screen changed: ' + (textAfter !== textBefore) + '  screen says a cancellation is pending: ' + screenSays);
  check(screenSays, 'the page says the cancellation is with the administration', textAfter.slice(0, 160));
  fs.writeFileSync('/downloads/press-cancellation-requested.png', await p.screenshot({ fullPage: false }));

  // Pressing again: the control should be gone, and the API should not open a second request.
  const again = await p.evaluate((id) => Boolean(document.querySelector('.client-cancel-btn[data-booking-id="' + id + '"]')), target.id);
  check(again === false, 'the cancel control disappears once a request is open', String(again));

  // Is there any door that could approve this request? Probe the routes the desk has.
  const login = await (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: '01156379993', password: PW }) })).json();
  const tok = login.token || (login.data && login.data.token);
  const probes = {};
  for (const action of ['approve', 'accept', 'decision', 'cancel']) {
    const r = await fetch(BASE + '/api/accounts/portal/cancellations/' + encodeURIComponent(after.cancellation.id) + '/' + action, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ note: 'probe' })
    });
    probes[action] = r.status;
  }
  console.log('  approve-door probes (accounts employee): ' + JSON.stringify(probes));
  check(Object.values(probes).every((s) => s === 404 || s === 405),
    'no route exists that approves a cancellation request', JSON.stringify(probes));
  const stillRequested = one('SELECT status FROM booking_cancellations WHERE id = ?', [after.cancellation.id]);
  check(stillRequested.status === 'requested', 'and the request is still waiting after the probes', stillRequested.status);

  console.log('TOTAL ' + (pass + fail) + ' cases, ' + pass + ' PASS, ' + fail + ' FAIL');
  await browser.close(); srv.kill('SIGKILL');
  process.exit(0);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
