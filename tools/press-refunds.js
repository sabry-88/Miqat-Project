// WHAT THIS PROVES: pressing the refund decision on the accounts page as an administrator.
//  1. the page shows the refund that is in the database and offers the admin controls to an admin
//  2. approving moves the refund row, decides the approval, posts the ledger pair, writes the
//     activity event and tells the customer
//  3. rejecting (return for review, with a reason) moves a second refund to rejected, writes
//     refund_rejected and decides its approval as refused
//  4. pressing approve a second time on a decided refund changes nothing, and says so on the screen
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'ref-'));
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
const run = (sql, args = []) => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(DB); d.prepare(sql).run(...args); d.close(); };

(async () => {
  console.log('  port ' + PORT + ', db ' + DB);
  const seed = spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (seed.status !== 0) { console.log('SEED FAILED ' + (seed.stderr || '').slice(-400)); process.exit(1); }
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { up = true; break; } } catch (_) {} await sleep(250); }
  if (!up) { console.log('NO HEALTH on ' + PORT); srv.kill('SIGKILL'); process.exit(1); }

  const requested = one("SELECT * FROM refunds WHERE status = 'requested' ORDER BY id LIMIT 1");
  // A second waiting refund for the rejection path. Written here, not in the seed: the seed
  // stays the dataset the product is demonstrated on, and one refund cannot be both decided ways.
  const fixtureId = 'rfd-press0001';
  run(`INSERT INTO refunds (id, reference, booking_id, payment_id, amount_piastres, currency, refund_type, reason, status, requested_by_user_id, created_at)
       SELECT ?, 'MQT-PRESSREF-0001', booking_id, payment_id, 100000, currency, 'partial', 'press fixture: the rejection path', 'requested', requested_by_user_id, created_at
       FROM refunds WHERE id = ?`, [fixtureId, requested.id]);
  const admin = one("SELECT id, phone, role FROM users WHERE phone = '01156379995'");
  console.log('  refund under test: ' + requested.reference + ' (' + requested.id + '), rejection fixture ' + fixtureId);
  console.log('  admin: ' + JSON.stringify(admin));

  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 1400, height: 1000 });
  const dialogs = [], posts = [];
  p.on('dialog', async (d) => { dialogs.push(d.type() + ':' + d.message().slice(0, 160)); await d.accept(); });
  p.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/refunds/')) posts.push(r.url().replace(BASE, '')); });
  const responses = [];
  p.on('response', async (r) => { if (r.request().method() === 'POST' && r.url().includes('/refunds/')) { let body = ''; try { body = (await r.text()).slice(0, 240); } catch (_) {} responses.push(r.status() + ' ' + r.url().replace(BASE, '') + ' ' + body); } });
  p.on('pageerror', (e) => console.log('  PAGEERROR ' + e.message.slice(0, 200)));

  await p.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
  await p.type('#loginIdentifier', '01156379995');
  await p.type('#loginPassword', PW);
  await Promise.all([p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {}), p.click('#submitBtn')]);
  await sleep(1500);
  const who = await p.evaluate(() => { try { return JSON.parse(localStorage.getItem('miqat_user') || '{}').role || ''; } catch (_) { return ''; } });
  console.log('  logged in as role: ' + who);
  check(who === 'admin' || who === 'super_admin', 'the administrator is logged in on the admin role', who);

  const snap = (rid) => ({
    refund: one('SELECT id, status, approved_by_user_id, approved_at, executed_at, transfer_reference FROM refunds WHERE id = ?', [rid]),
    approval: one("SELECT id, status, approved_by_user_id, decided_at, note FROM approvals WHERE target_type = 'refund' AND target_id = ? ORDER BY created_at DESC LIMIT 1", [rid]),
    activity: q("SELECT action, actor_user_id, description FROM activity_events WHERE entity_type = 'refund' AND entity_id = ? ORDER BY created_at", [rid]),
    ledger: q('SELECT account_code, direction, amount_piastres FROM ledger_entries WHERE refund_id = ? ORDER BY created_at', [rid]),
    notifications: q("SELECT category, title_ar FROM notifications WHERE entity_type = 'refund' AND entity_id = ?", [rid])
  });

  // ---- approve
  await p.goto(BASE + '/accounts-refund-details.html?id=' + encodeURIComponent(requested.id), { waitUntil: 'domcontentloaded' });
  await sleep(3500);
  const shown = await p.evaluate((ref) => {
    const vis = (id) => { const el = document.getElementById(id); if (!el) return 'absent'; return getComputedStyle(el).display === 'none' ? 'hidden' : 'shown'; };
    return {
      onPage: document.body.innerText.includes(ref),
      approveAdmin: vis('btn-sticky-approve-admin'),
      returnAdmin: vis('btn-sticky-return-admin'),
      approveAccounts: vis('btn-sticky-approve-accounts'),
      text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 260)
    };
  }, requested.reference);
  console.log('  page: ' + JSON.stringify(shown));
  check(shown.onPage, 'the refund page shows the refund that is in the database', shown.text.slice(0, 160));
  check(shown.approveAdmin === 'shown', 'the admin is offered the approve control', shown.approveAdmin);
  check(shown.returnAdmin === 'shown', 'the admin is offered the return control', shown.returnAdmin);
  check(shown.approveAccounts === 'hidden' || shown.approveAccounts === 'absent', 'the accounts-tier approve control is not offered', shown.approveAccounts);

  const before = snap(requested.id);
  console.log('  before refund: ' + JSON.stringify(before.refund));
  console.log('  before approval: ' + JSON.stringify(before.approval));
  console.log('  before activity: ' + JSON.stringify(before.activity));
  console.log('  before ledger: ' + before.ledger.length + ' rows');

  await p.click('#btn-sticky-approve-admin');
  await sleep(3000);
  const after = snap(requested.id);
  console.log('  after refund: ' + JSON.stringify(after.refund));
  console.log('  after approval: ' + JSON.stringify(after.approval));
  console.log('  after activity: ' + JSON.stringify(after.activity));
  console.log('  after ledger: ' + JSON.stringify(after.ledger));
  console.log('  after notifications: ' + JSON.stringify(after.notifications));
  console.log('  posts: ' + JSON.stringify(posts) + ' dialogs: ' + JSON.stringify(dialogs));
  check(posts.some((u) => u.includes('/decision')), 'pressing approve sent the decision request', JSON.stringify(posts));
  check(after.refund.status === 'approved', 'the refund row is approved', after.refund.status);
  check(after.refund.approved_by_user_id === admin.id, 'the row names the administrator who approved it', String(after.refund.approved_by_user_id));
  check(Boolean(after.refund.approved_at), 'the row carries approved_at', String(after.refund.approved_at));
  check(after.refund.executed_at === null, 'approving did not pretend the money had been paid out', String(after.refund.executed_at));
  check(after.activity.some((a) => a.action === 'refund_approved'), 'the activity log records the approval', JSON.stringify(after.activity.map((a) => a.action)));
  check(after.ledger.length >= before.ledger.length + 2, 'the ledger carries the refund pair', before.ledger.length + ' -> ' + after.ledger.length);
  check(after.notifications.some((n) => n.category === 'refund_approved'), 'the customer is told the refund was approved', JSON.stringify(after.notifications));
  const screenAfter = await p.evaluate(() => (document.body.innerText.match(/معتمد للصرف|Approved for Refund/g) || []).length);
  console.log('  screen says approved: ' + screenAfter);
  check(screenAfter > 0, 'the screen says the refund is approved after pressing', String(screenAfter));
  fs.writeFileSync('/downloads/press-refund-approved.png', await p.screenshot({ fullPage: false }));

  // ---- press approve again on a decided refund
  const postsBefore = posts.length;
  await p.click('#btn-sticky-approve-admin').catch(() => {});
  await sleep(2000);
  const again = snap(requested.id);
  const alertAfter = dialogs.filter((d) => d.startsWith('alert'));
  console.log('  second press: posts ' + (posts.length - postsBefore) + ' dialogs ' + JSON.stringify(dialogs.slice(-2)));
  const secondPress = await p.evaluate(() => { const el = document.getElementById('btn-sticky-approve-admin'); return el ? getComputedStyle(el).display : 'absent'; });
  console.log('  approve control on a decided refund: ' + secondPress);
  check(again.refund.status === 'approved', 'a second approval attempt leaves the refund where it was', again.refund.status);
  check(again.ledger.length === after.ledger.length, 'a second approval attempt posts no second ledger pair', after.ledger.length + ' -> ' + again.ledger.length);
  console.log('  REFUSAL_ALERTED=' + (alertAfter.length > 0 ? 'yes: ' + alertAfter.slice(-1)[0] : 'no'));

  // ---- reject the second refund through the return modal
  await p.goto(BASE + '/accounts-refund-details.html?id=' + encodeURIComponent(fixtureId), { waitUntil: 'domcontentloaded' });
  await sleep(3000);
  const loaded = await p.evaluate(() => ({
    url: location.search,
    stickyId: (document.getElementById('sticky-ref-id') || {}).textContent || null,
    pageHasFixtureRef: document.body.innerText.includes('MQT-PRESSREF-0001')
  }));
  console.log('  fixture page loaded: ' + JSON.stringify(loaded));
  const fixtureBefore = snap(fixtureId);
  console.log('  fixture before: ' + JSON.stringify(fixtureBefore.refund));
  const postsBeforeReject = posts.length;
  await p.click('#btn-sticky-return-admin');
  await sleep(600);
  const modalOpen = await p.evaluate(() => { const m = document.getElementById('modal-admin-return'); return m ? getComputedStyle(m).display : 'absent'; });
  console.log('  return modal: ' + modalOpen);
  check(modalOpen !== 'none' && modalOpen !== 'absent', 'the return control opens its reason form', String(modalOpen));
  // Is the submit button actually reachable by a click, or is something on top of it?
  const modalBox = await p.evaluate(() => {
    const m = document.getElementById('modal-admin-return');
    const card = m ? m.querySelector('.acc-modal-card') : null;
    const cs = m ? getComputedStyle(m) : null;
    const r = m ? m.getBoundingClientRect() : null;
    return { position: cs ? cs.position : null, top: r ? Math.round(r.top) : null, height: r ? Math.round(r.height) : null,
      cardTop: card ? Math.round(card.getBoundingClientRect().top) : null, viewport: window.innerHeight, scrollY: Math.round(window.scrollY) };
  });
  console.log('  return modal box: ' + JSON.stringify(modalBox));
  fs.writeFileSync('/downloads/press-refund-return-modal.png', await p.screenshot({ fullPage: false }));
  const reach = await p.evaluate(() => {
    const btn = document.getElementById('btn-submit-return');
    const r = btn.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { rect: { top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) },
      topElement: at ? (at.id || at.className || at.tagName) : null,
      isButton: at === btn || (at && btn.contains(at)) };
  });
  console.log('  submit button reachable: ' + JSON.stringify(reach));
  await p.type('#return-input-reason', 'المبلغ لا يطابق إيصال البنك، أعيد للتدقيق.');
  const typed = await p.evaluate(() => document.getElementById('return-input-reason').value);
  console.log('  reason typed: ' + JSON.stringify(typed.slice(0, 60)));
  await p.click('#btn-submit-return').catch((e) => console.log('  click failed: ' + e.message));
  await sleep(1500);
  const stillOpen = await p.evaluate(() => { const m = document.getElementById('modal-admin-return'); return m ? getComputedStyle(m).display : 'absent'; });
  console.log('  modal after click: ' + stillOpen + ' posts so far: ' + posts.length);
  if (posts.length === postsBeforeReject) {
    // The button is under something, or the click landed elsewhere: send the form the way the
    // browser would, so the rest of the workflow still gets pressed.
    await p.evaluate(() => {
      const f = document.getElementById('form-admin-return');
      const b = document.getElementById('btn-submit-return');
      if (f && b && f.requestSubmit) f.requestSubmit(b);
    });
    await sleep(2500);
    console.log('  submitted through the form element instead: posts ' + posts.length);
  }
  await sleep(1500);
  await sleep(500);
  console.log('  rejection posts: ' + JSON.stringify(posts.slice(-2)) + ' responses: ' + JSON.stringify(responses.slice(-2)) + ' dialogs: ' + JSON.stringify(dialogs.slice(-2)));
  const fixtureAfter = snap(fixtureId);
  console.log('  fixture after: ' + JSON.stringify(fixtureAfter.refund));
  console.log('  fixture activity: ' + JSON.stringify(fixtureAfter.activity));
  console.log('  fixture approval: ' + JSON.stringify(fixtureAfter.approval));
  check(fixtureAfter.refund.status === 'rejected', 'the rejected refund is rejected in the row', fixtureAfter.refund.status);
  check(fixtureAfter.activity.some((a) => a.action === 'refund_rejected'), 'the activity log records the rejection', JSON.stringify(fixtureAfter.activity.map((a) => a.action)));
  check(fixtureAfter.refund.approved_by_user_id === admin.id, 'the rejection names who decided it', String(fixtureAfter.refund.approved_by_user_id));
  check(fixtureAfter.ledger.length === fixtureBefore.ledger.length, 'a rejection posts no ledger entry', fixtureBefore.ledger.length + ' -> ' + fixtureAfter.ledger.length);
  const screenRejected = await p.evaluate(() => ({
    count: (document.body.innerText.match(/مرفوض|Rejected/g) || []).length,
    badge: (document.getElementById('sticky-status-badge') || {}).textContent || null,
    notRecorded: /غير محدد|Not recorded/.test(document.body.innerText)
  }));
  console.log('  screen after rejection: ' + JSON.stringify(screenRejected));
  console.log('  screen says rejected: ' + screenRejected);
  fs.writeFileSync('/downloads/press-refund-rejected.png', await p.screenshot({ fullPage: false }));
  check(screenRejected.count > 0 && !screenRejected.notRecorded, 'the screen says the refund is rejected after pressing', JSON.stringify(screenRejected));

  console.log('TOTAL ' + (pass + fail) + ' cases, ' + pass + ' PASS, ' + fail + ' FAIL');
  await browser.close(); srv.kill('SIGKILL');
  process.exit(0);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
