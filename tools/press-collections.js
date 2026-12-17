// WHAT THIS PROVES: pressing the collection approve control on the accounts desk.
//  1. the page shows the payment that is in the database, not a prototype receipt
//  2. pressing approve moves the payment row (verification_status, verified_by, paid_at),
//     allocates the schedule line, posts the ledger group and writes the activity event
//  3. pressing approve on a payment the server refuses (already flagged) changes nothing,
//     and the report says whether the screen told the person why
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'col-'));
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

  // A collection that is waiting for the desk: the money was taken and nothing has
  // been decided about it yet. A cancelled payment attempt is not the same thing.
  const pending = one("SELECT * FROM payments WHERE verification_status = 'pending_review' AND status IN ('pending','initiated') ORDER BY id LIMIT 1");
  const flagged = one("SELECT * FROM payments WHERE verification_status = 'flagged' ORDER BY id LIMIT 1");
  console.log('  collection under test: ' + pending.reference + ' (' + pending.id + '), flagged one: ' + flagged.reference);
  const acctUser = one("SELECT id, phone FROM users WHERE phone = '01156379993'");
  console.log('  accounts employee: ' + JSON.stringify(acctUser));

  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 1400, height: 1000 });
  const dialogs = [], posts = [];
  p.on('dialog', async (d) => { dialogs.push(d.type() + ':' + d.message().slice(0, 120)); await d.accept(); });
  p.on('request', (r) => { if (r.method() === 'POST') posts.push(r.url().replace(BASE, '')); });
  p.on('pageerror', (e) => console.log('  PAGEERROR ' + e.message.slice(0, 200)));

  await p.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
  await p.type('#loginIdentifier', '01156379993');
  await p.type('#loginPassword', PW);
  await Promise.all([p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {}), p.click('#submitBtn')]);
  await sleep(1500);
  const who = await p.evaluate(() => { try { return JSON.parse(localStorage.getItem('miqat_user') || '{}').role || ''; } catch (_) { return ''; } });
  console.log('  logged in as role: ' + who);
  check(/^accounts/.test(who), 'the accounts employee is logged in on the accounts desk', who);

  const snap = () => ({
    payment: one('SELECT id, status, verification_status, verified_by_user_id, verified_at, paid_at, verification_notes FROM payments WHERE id = ?', [pending.id]),
    schedule: q('SELECT ps.id, ps.sequence, ps.status, ps.paid_piastres, ps.amount_piastres FROM payment_schedule ps JOIN payment_plans pp ON pp.id = ps.payment_plan_id WHERE pp.booking_id = ? ORDER BY ps.sequence', [pending.booking_id]),
    allocations: q('SELECT schedule_id, amount_piastres FROM payment_allocations WHERE payment_id = ?', [pending.id]),
    activity: q("SELECT action, actor_user_id, description FROM activity_events WHERE entity_type = 'payment' AND entity_id = ? ORDER BY created_at", [pending.id]),
    ledger: q('SELECT id, account_code, direction, amount_piastres FROM ledger_entries WHERE payment_id = ? ORDER BY created_at', [pending.id]),
    settlement: q('SELECT id, status, amount_piastres FROM company_settlements WHERE booking_id = ?', [pending.booking_id])
  });

  await p.goto(BASE + '/accounts-collection-details.html?id=' + encodeURIComponent(pending.id), { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  const shown = await p.evaluate((ref) => ({
    onPage: document.body.innerText.includes(ref),
    hasApprove: Boolean(document.getElementById('btn-approve-collection')),
    statusText: (document.body.innerText.match(/مطابق ومؤكد|Verified & Confirmed|قيد المراجعة|بانتظار التحقق|Pending[^\n]{0,20}/i) || [])[0] || null,
    body: document.body.innerText.replace(/\s+/g, ' ').slice(0, 400)
  }), pending.reference);
  console.log('  page: ' + JSON.stringify({ onPage: shown.onPage, hasApprove: shown.hasApprove, statusText: shown.statusText }));
  check(shown.onPage, 'the collection page shows the payment that is in the database', shown.body.slice(0, 160));
  check(shown.hasApprove, 'the page offers an approve control', String(shown.hasApprove));

  const before = snap();
  console.log('  before payment: ' + JSON.stringify(before.payment));
  console.log('  before schedule: ' + JSON.stringify(before.schedule));
  console.log('  before activity: ' + JSON.stringify(before.activity));
  console.log('  before ledger rows: ' + before.ledger.length);

  await p.click('#btn-approve-collection');
  await sleep(3000);
  const after = snap();
  console.log('  after payment: ' + JSON.stringify(after.payment));
  console.log('  after schedule: ' + JSON.stringify(after.schedule));
  console.log('  after activity: ' + JSON.stringify(after.activity));
  console.log('  after ledger rows: ' + JSON.stringify(after.ledger));
  console.log('  dialogs: ' + JSON.stringify(dialogs));
  console.log('  posts: ' + JSON.stringify(posts));
  check(posts.some((u) => u.includes('/approve')), 'pressing approve sent the approve request', JSON.stringify(posts));
  check(after.payment.verification_status === 'verified', 'the payment row is verified', after.payment.verification_status);
  check(after.payment.verified_by_user_id === acctUser.id, 'the row names the employee who verified it', String(after.payment.verified_by_user_id));
  check(Boolean(after.payment.paid_at), 'the row carries paid_at', String(after.payment.paid_at));
  check(after.activity.some((a) => a.action === 'payment_verified'), 'the activity log records the verification', JSON.stringify(after.activity.map((a) => a.action)));
  const allocated = after.schedule.some((s) => Number(s.paid_piastres) > 0);
  const wasAllocated = before.schedule.some((s) => Number(s.paid_piastres) > 0);
  check(allocated && JSON.stringify(before.schedule) !== JSON.stringify(after.schedule), 'the schedule line it pays is allocated', JSON.stringify(after.schedule));
  check(after.ledger.length > before.ledger.length, 'the ledger has entries for this payment', before.ledger.length + ' -> ' + after.ledger.length);
  const screenAfter = await p.evaluate(() => (document.body.innerText.match(/مطابق ومؤكد|Verified & Confirmed/g) || []).length);
  console.log('  screen says verified: ' + screenAfter);
  check(screenAfter > 0, 'the screen says the collection is verified after pressing', String(screenAfter));
  fs.writeFileSync('/downloads/press-collection-approved.png', await p.screenshot({ fullPage: false }));

  // 4. the refusal: a payment the server will not verify
  const flaggedBefore = one('SELECT id, verification_status, verified_at FROM payments WHERE id = ?', [flagged.id]);
  const flagActivityBefore = q("SELECT id FROM activity_events WHERE entity_type = 'payment' AND entity_id = ?", [flagged.id]).length;
  await p.goto(BASE + '/accounts-collection-details.html?id=' + encodeURIComponent(flagged.id), { waitUntil: 'domcontentloaded' });
  await sleep(2500);
  const flagPage = await p.evaluate(() => ({ hasApprove: Boolean(document.getElementById('btn-approve-collection')), text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 300) }));
  console.log('  flagged page: ' + JSON.stringify(flagPage));
  const beforeFlag = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  await p.click('#btn-approve-collection').catch((e) => console.log('  no approve button: ' + e.message));
  await sleep(2500);
  const afterFlag = await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  const flaggedAfter = one('SELECT id, verification_status, verified_at FROM payments WHERE id = ?', [flagged.id]);
  const flagActivityAfter = q("SELECT id FROM activity_events WHERE entity_type = 'payment' AND entity_id = ?", [flagged.id]).length;
  const toldOnScreen = afterFlag !== beforeFlag;
  console.log('  flagged before: ' + JSON.stringify(flaggedBefore) + ' after: ' + JSON.stringify(flaggedAfter));
  console.log('  flagged activity ' + flagActivityBefore + ' -> ' + flagActivityAfter);
  console.log('  screen changed after the refused press: ' + toldOnScreen + '  dialogs: ' + JSON.stringify(dialogs));
  check(flaggedAfter.verification_status === 'flagged', 'a refused approval leaves the flagged payment flagged', flaggedAfter.verification_status);
  check(flagActivityAfter === flagActivityBefore, 'a refused approval writes no activity event', flagActivityBefore + ' -> ' + flagActivityAfter);
  console.log('  REFUSAL_TOLD_ON_SCREEN=' + (toldOnScreen ? 'yes' : 'no') + ' REFUSAL_ALERTED=' + (dialogs.length > 0 ? 'yes' : 'no'));
  fs.writeFileSync('/downloads/press-collection-refused.png', await p.screenshot({ fullPage: false }));

  console.log('TOTAL ' + (pass + fail) + ' cases, ' + pass + ' PASS, ' + fail + ' FAIL');
  await browser.close(); srv.kill('SIGKILL');
  process.exit(0);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
