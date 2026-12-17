// WHAT THIS PROVES: the company settlement ladder, pressed by a person on the page, rung by
// rung: which controls each role is offered, what each press writes (status, ledger, notice),
// whether a refused press says anything on the screen, and whether the last rung has a door.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'stl-'));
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
const STL = 'stl-life-0001';

(async () => {
  console.log('  port ' + PORT + ', db ' + DB);
  const seed = spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (seed.status !== 0) { console.log('SEED FAILED ' + (seed.stderr || '').slice(-400)); process.exit(1); }
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { up = true; break; } } catch (_) {} await sleep(250); }
  if (!up) { console.log('NO HEALTH on ' + PORT); srv.kill('SIGKILL'); process.exit(1); }

  const snap = () => ({
    settlement: one('SELECT id, status, amount_piastres, customer_paid_piastres, miqat_commission_piastres, prepared_by_user_id, approved_by_user_id, executed_at, bank_reference FROM company_settlements WHERE id = ?', [STL]),
    ledger: q('SELECT account_code, direction, amount_piastres FROM ledger_entries WHERE settlement_id = ? ORDER BY created_at', [STL]),
    activity: q("SELECT action, actor_user_id FROM activity_events WHERE entity_type = 'company_settlement' AND entity_id = ? ORDER BY created_at", [STL]),
    notices: q("SELECT category, title_ar FROM notifications WHERE entity_type = 'company_settlement' AND entity_id = ?", [STL])
  });
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });

  const open = async (phone) => {
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport({ width: 1400, height: 1000 });
    const dialogs = [], posts = [];
    p.on('dialog', async (d) => { dialogs.push(d.type() + ':' + d.message().slice(0, 100)); await d.accept(); });
    p.on('request', (r) => { if (r.method() === 'POST') posts.push(r.url().replace(BASE, '')); });
    p.on('pageerror', (e) => console.log('  PAGEERROR ' + e.message.slice(0, 160)));
    await p.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
    await p.type('#loginIdentifier', phone);
    await p.type('#loginPassword', PW);
    await Promise.all([p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {}), p.click('#submitBtn')]);
    await sleep(1200);
    await p.goto(BASE + '/accounts-settlement-details.html?id=' + encodeURIComponent(STL), { waitUntil: 'domcontentloaded' });
    await sleep(3500);
    return { p, ctx, dialogs, posts };
  };
  const toggles = (p) => p.evaluate(() => ['role-toggle-accounts', 'role-toggle-admin'].map((id) => {
    const b = document.getElementById(id);
    return b ? { id, shown: getComputedStyle(b).display !== 'none' && b.offsetParent !== null, active: /is-active/.test(b.className), text: b.textContent.trim().slice(0, 40) } : { id, absent: true };
  }));
  const controls = (p) => p.evaluate(() => Array.from(document.querySelectorAll('button[id]'))
    .filter((b) => /approve|submit|prepare|resubmit|return|execute|confirm/.test(b.id))
    .map((b) => ({ id: b.id, shown: getComputedStyle(b).display !== 'none' && b.offsetParent !== null, text: b.textContent.trim().slice(0, 40) })));

  // ---- the accounts employee's rungs
  const acc = await open('01156379993');
  const accCtl = await controls(acc.p);
  console.log('  controls offered to the accounts employee: ' + JSON.stringify(accCtl));
  const start = snap();
  console.log('  settlement at the start: ' + JSON.stringify(start.settlement));

  // Submit: the row is already prepared, so this rung should refuse. Does the screen say so?
  const beforeSubmitText = await acc.p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  const submitShown = accCtl.some((c) => c.id === 'btn-accounts-submit' && c.shown);
  if (submitShown) {
    await acc.p.click('#btn-accounts-submit');
    await sleep(2000);
  }
  const afterSubmitText = await acc.p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  const afterSubmit = snap();
  console.log('  after submit press: status ' + afterSubmit.settlement.status + ', posts ' + JSON.stringify(acc.posts) + ', dialogs ' + JSON.stringify(acc.dialogs));
  console.log('  SUBMIT_REFUSAL_TOLD_ON_SCREEN=' + (afterSubmitText !== beforeSubmitText ? 'yes' : 'no'));
  check(afterSubmit.settlement.status === 'prepared', 'pressing submit on an already-prepared settlement leaves it prepared', afterSubmit.settlement.status);

  const accToggles = await toggles(acc.p);
  console.log('  role toggle offered to the accounts employee: ' + JSON.stringify(accToggles));
  const toggleShown = accToggles.some((t) => t.id === 'role-toggle-admin' && t.shown);
  check(!toggleShown, 'the accounts employee is not offered a control that switches the page to the admin role', JSON.stringify(accToggles));
  check(!accCtl.some((c) => c.id === 'btn-admin-approve' && c.shown), 'and is not offered the approve control behind it', JSON.stringify(accCtl));
  if (toggleShown) {
    await acc.p.click('#role-toggle-admin');
    await sleep(800);
    const accAfterToggle = await controls(acc.p);
    console.log('  controls after the employee flips the page to admin: ' + JSON.stringify(accAfterToggle));
    const approveNow = accAfterToggle.some((c) => c.id === 'btn-admin-approve' && c.shown);
    console.log('  EMPLOYEE_OFFERED_APPROVE_AFTER_TOGGLE=' + approveNow);
    if (approveNow) {
      const beforeT = await acc.p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
      const statuses = [];
      acc.p.on('response', (r) => { if (r.request().method() === 'POST') statuses.push(r.status() + ' ' + r.url().replace(BASE, '')); });
      await acc.p.click('#btn-admin-approve');
      await sleep(2500);
      const afterT = await acc.p.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
      const row = one('SELECT status FROM company_settlements WHERE id = ?', [STL]);
      console.log('  employee approve attempt: responses ' + JSON.stringify(statuses) + ', settlement still ' + row.status);
      console.log('  EMPLOYEE_REFUSAL_TOLD_ON_SCREEN=' + (afterT !== beforeT ? 'yes' : 'no'));
      check(row.status === 'prepared', 'an accounts employee pressing approve leaves the settlement prepared', row.status);
    }
  }

  // The admin's rungs, in the same page.
  const adm = await open('01156379995');
  const admToggles = await toggles(adm.p);
  console.log('  role toggle as the administrator lands on the page: ' + JSON.stringify(admToggles));
  if (!(await controls(adm.p)).some((c) => c.id === 'btn-admin-approve')) {
    await adm.p.click('#role-toggle-admin').catch(() => {});
    await sleep(800);
  }
  const admCtl = await controls(adm.p);
  console.log('  controls offered to the administrator: ' + JSON.stringify(admCtl));
  check(admCtl.some((c) => c.id === 'btn-admin-approve' && c.shown), 'the administrator is offered the approve control', JSON.stringify(admCtl));
  check(!accCtl.some((c) => c.id === 'btn-admin-approve' && c.shown), 'the accounts employee is not offered the approve control', JSON.stringify(accCtl));

  const beforeApprove = snap();
  await adm.p.click('#btn-admin-approve');
  await sleep(3000);
  const afterApprove = snap();
  console.log('  after approve: ' + JSON.stringify(afterApprove.settlement));
  console.log('  approve ledger: ' + JSON.stringify(afterApprove.ledger));
  check(afterApprove.settlement.status === 'approved', 'pressing approve moves the settlement to approved', afterApprove.settlement.status);
  check(afterApprove.settlement.approved_by_user_id === one("SELECT id FROM users WHERE phone = '01156379995'").id,
    'the row names the administrator who approved it', String(afterApprove.settlement.approved_by_user_id));
  check(afterApprove.ledger.length === beforeApprove.ledger.length + 2, 'approving posts the settlement pair to the ledger', beforeApprove.ledger.length + ' -> ' + afterApprove.ledger.length);
  fs.writeFileSync('/downloads/press-settlement-approved.png', await adm.p.screenshot({ fullPage: false }));

  // Execute: the transfer needs a bank reference.
  const execCtl = (await controls(adm.p)).find((c) => c.id === 'btn-admin-execute-transfer' && c.shown);
  console.log('  execute control shown after approval: ' + JSON.stringify(execCtl || null));
  if (execCtl) {
    await adm.p.click('#btn-admin-execute-transfer');
    await sleep(800);
    const modal = await adm.p.evaluate(() => { const m = document.getElementById('transfer-modal-backdrop'); return m ? getComputedStyle(m).display : 'absent'; });
    console.log('  transfer modal: ' + modal);
    await adm.p.type('#transfer-ref-input', 'SWIFT-PRESS-0001');
    const reachExec = await adm.p.evaluate(() => {
      const b = document.getElementById('btn-confirm-transfer');
      const r = b.getBoundingClientRect();
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { top: Math.round(r.top), viewport: window.innerHeight, value: document.getElementById('transfer-ref-input').value,
        topElement: at ? (at.id || at.className || at.tagName) : null, isButton: at === b || (at && b.contains(at)) };
    });
    console.log('  confirm-transfer button: ' + JSON.stringify(reachExec));
    await adm.p.click('#btn-confirm-transfer').catch((e) => console.log('  click failed: ' + e.message));
    await sleep(2500);
    console.log('  dialogs after confirm: ' + JSON.stringify(adm.dialogs) + ' posts: ' + JSON.stringify(adm.posts.slice(-2)));
    if (!adm.posts.some((u) => u.includes('/execute'))) {
      await adm.p.evaluate(() => { const b = document.getElementById('btn-confirm-transfer'); if (b) b.click(); });
      await sleep(2500);
      console.log('  after a DOM click instead: posts ' + JSON.stringify(adm.posts.slice(-2)) + ' dialogs ' + JSON.stringify(adm.dialogs));
    }
  }
  console.log('  dialogs after confirm: ' + JSON.stringify(adm.dialogs) + ' posts: ' + JSON.stringify(adm.posts.slice(-2)));
  const errText = await adm.p.evaluate(() => { const e = document.getElementById('sd-execute-error'); return e && getComputedStyle(e).display !== 'none' ? e.textContent.trim() : null; });
  console.log('  execute error shown on screen: ' + JSON.stringify(errText));
  const afterExecute = snap();
  console.log('  after execute: ' + JSON.stringify(afterExecute.settlement));
  console.log('  execute ledger: ' + JSON.stringify(afterExecute.ledger) + ' notices: ' + JSON.stringify(afterExecute.notices));
  check(afterExecute.settlement.status === 'executed', 'pressing execute moves the settlement to executed', afterExecute.settlement.status);
  check(Boolean(afterExecute.settlement.executed_at), 'the row carries the execution time', String(afterExecute.settlement.executed_at));
  check(afterExecute.settlement.bank_reference === 'SWIFT-PRESS-0001', 'the row carries the bank reference typed into the dialog', String(afterExecute.settlement.bank_reference));
  check(afterExecute.notices.some((n) => n.category === 'settlement_executed'), 'the company is told the transfer happened', JSON.stringify(afterExecute.notices));
  const screenAfterExecute = await adm.p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 600));
  console.log('  screen after execute: ' + screenAfterExecute);
  fs.writeFileSync('/downloads/press-settlement-executed.png', await adm.p.screenshot({ fullPage: false }));

  // The last rung: does anything move an executed settlement to confirmed?
  const finalCtl = await controls(adm.p);
  const confirmCtl = finalCtl.filter((c) => /confirm/i.test(c.id) && !/transfer|return/.test(c.id));
  const statusOnScreen = await adm.p.evaluate(() => (document.body.innerText.match(/بانتظار تأكيد الشركة|awaiting_conf|مكتمل|completed/gi) || []).slice(0, 4));
  console.log('  controls left after execute: ' + JSON.stringify(finalCtl));
  console.log('  status words on screen after execute: ' + JSON.stringify(statusOnScreen));
  const probes = {};
  const login = await (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: '01156379995', password: PW }) })).json();
  const tok = login.token || (login.data && login.data.token);
  for (const action of ['confirm', 'complete', 'company-confirm']) {
    const r = await fetch(BASE + '/api/accounts/portal/settlements/' + STL + '/' + action, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({}) });
    probes[action] = r.status;
  }
  console.log('  confirm-door probes (administrator): ' + JSON.stringify(probes));
  check(Object.values(probes).every((s) => s === 404 || s === 405), 'no route moves a settlement past executed', JSON.stringify(probes));
  const finalRow = one('SELECT status FROM company_settlements WHERE id = ?', [STL]);
  check(finalRow.status === 'executed', 'so the ladder ends at executed, with no control that reaches confirmed', finalRow.status);
  console.log('  CONFIRM_CONTROL_ON_PAGE=' + (confirmCtl.length ? JSON.stringify(confirmCtl) : 'none'));

  console.log('TOTAL ' + (pass + fail) + ' cases, ' + pass + ' PASS, ' + fail + ' FAIL');
  await browser.close(); srv.kill('SIGKILL');
  process.exit(0);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
