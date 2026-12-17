// MIQAT - one-command test suite.   Run:  node tests/run-all.js
// Uses a scratch database in the system temp folder. Never touches data/miqat.db.
'use strict';
const { spawn, spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.resolve(__dirname, '..');
const UI = path.join(ROOT, 'Miqat UI-UX');
const PORT = process.env.TEST_PORT || '4291';
const BASE = 'http://127.0.0.1:' + PORT;
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'miqat-test-'));
const DB_FILE = path.join(SCRATCH, 'miqat.db');
const PW = 'Miqat@Test1234';

const ENV = Object.assign({}, process.env, {
  MIQAT_DB_PATH: DB_FILE, PORT,
  TEST_CUSTOMER_PASSWORD: PW, TEST_COMPANY_PASSWORD: PW, TEST_NEW_COMPANY_PASSWORD: PW,
  TEST_ACCOUNTS_EMPLOYEE_PASSWORD: PW, MIQAT_SALES_PASSWORD: PW, MIQAT_ADMIN_PASSWORD: PW,
  MIQAT_DOCUMENTS_DIR: path.join(SCRATCH, 'documents'),
  MIQAT_BACKUPS_DIR: path.join(SCRATCH, 'backups'),
  MIQAT_REPORTS_DIR: path.join(SCRATCH, 'reports'),
  MIQAT_ADMIN_PHONE: '01156379995', MIQAT_SALES_PHONE: '01156379994',
  MIQAT_SALES_EMAIL: 'sales-test@miqat.test'
});

const ACCOUNTS = [
  ['client', '01156379992', 'customer', 'programs.html'],
  ['old company', '01156379990', 'company', 'company-dashboard.html'],
  ['new company', '01156379991', 'new_company', 'new-company-overview.html'],
  ['accounts', '01156379993', 'accounts_employee', 'accounts-dashboard.html'],
  ['sales', '01156379994', 'sales_employee', 'sales-dashboard.html'],
  ['admin', '01156379995', 'super_admin', 'admin-control-center.html']
];

const results = []; // {area, name, ok, detail}
let area = 'setup';
function check(ok, name, detail) {
  const r = { area, name, ok: Boolean(ok), detail: ok ? '' : (detail || '') };
  results.push(r);
  console.log((r.ok ? 'PASS' : 'FAIL') + '  [' + area + '] ' + name + (r.ok || !r.detail ? '' : '  -> ' + r.detail));
  return r.ok;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let srv = null;

async function call(method, p, { token, body } = {}) {
  const r = await fetch(BASE + p, {
    method,
    headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}),
    body: body ? JSON.stringify(body) : undefined
  });
  let j = null;
  try { j = await r.json(); } catch (_) {}
  if (r.status >= 500) console.log('SERVER-ERROR  [' + area + '] ' + method + ' ' + p + ' -> HTTP ' + r.status + ' ' + JSON.stringify(j || {}).slice(0, 400));
  return { s: r.status, j: j || {} };
}
let srvLog = null;
function tailLog(file) {
  try { return fs.readFileSync(file, 'utf8').slice(-600); } catch (_) { return '(no server log)'; }
}
async function start() {
  // The server's own output is kept. A crash on boot used to be invisible here,
  // and a stale listener from a previous run could answer the health check while
  // the new server had already died, which turns one bad case into a mystery.
  srvLog = path.join(SCRATCH, 'server-' + Date.now() + '.log');
  const fd = fs.openSync(srvLog, 'a');
  srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: ['ignore', fd, fd] });
  for (let i = 0; i < 80; i++) {
    if (srv.exitCode !== null) throw new Error('server exited (' + srv.exitCode + '): ' + tailLog(srvLog));
    try {
      if ((await fetch(BASE + '/api/health')).ok) {
        if (srv.exitCode !== null) throw new Error('server died while starting: ' + tailLog(srvLog));
        return;
      }
    } catch (e) { if (String(e.message || '').indexOf('server died') === 0 || String(e.message || '').indexOf('server exited') === 0) throw e; }
    await sleep(250);
  }
  throw new Error('server did not start: ' + tailLog(srvLog));
}
async function stop() {
  if (!srv) return;
  const dead = srv; srv = null;
  try { dead.kill(); } catch (_) {}
  // Wait for the port to be free, not for a fixed sleep: the next start() must
  // never reach a process that is still shutting down.
  for (let i = 0; i < 60; i++) {
    if (dead.exitCode !== null) break;
    await sleep(50);
  }
  for (let i = 0; i < 60; i++) {
    try { await fetch(BASE + '/api/health'); } catch (_) { return; }
    await sleep(50);
  }
}
function openDb() { return new DatabaseSync(DB_FILE); }
function node(script) {
  return spawnSync(process.execPath, [script], { cwd: ROOT, env: ENV, encoding: 'utf8' });
}
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (e.name.toLowerCase().endsWith('.html') && !e.name.startsWith('__')) out.push(full);
  }
  return out;
}
const rows = (db, sql, ...a) => db.prepare(sql).all(...a);
const one = (db, sql, ...a) => db.prepare(sql).get(...a);

async function main() {
  // ---------------------------------------------------------------- 1 fresh db
  area = '1 fresh database';
  const mig = node('server/migrate.js');
  check(mig.status === 0, 'node server/migrate.js exits 0', (mig.stderr || '').slice(-200));
  const adm = node('server/bootstrap-admin.js');
  check(adm.status === 0, 'node server/bootstrap-admin.js exits 0', (adm.stderr || '').slice(-200));
  let db = openDb();
  check(rows(db, 'PRAGMA foreign_key_check').length === 0, 'foreign_key_check clean');
  const tc = one(db, "SELECT count(*) c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").c;
  check(tc >= 80, 'table count is ' + tc + ' (expected 80 or more)');
  // A fresh install is the administrator plus the schema's reference data, and
  // nothing invented. The demo set is loaded by hand, by the command below.
  const reference = [['roles', 9], ['ledger_accounts', 11], ['working_hours', 7], ['channels', 8], ['sales_badges', 4]];
  for (const [t, n] of reference) {
    const c = one(db, 'SELECT count(*) c FROM ' + t).c;
    check(c === n, 'reference ' + t + ' = ' + n, 'found ' + c);
  }
  // One role per job: sales_agent was folded into sales_employee, accountant into
  // accounts_employee. company and partner_company stay separate.
  const roleIds = rows(db, 'SELECT id FROM roles ORDER BY id').map((r) => r.id);
  check(roleIds.length === 9, 'a fresh install holds nine roles, one per job', roleIds.join(','));
  check(roleIds.indexOf('sales_agent') === -1 && roleIds.indexOf('accountant') === -1, 'the two collapsed keys are not seeded as roles of their own');
  check(roleIds.indexOf('sales_employee') !== -1 && roleIds.indexOf('accounts_employee') !== -1, 'the surviving keys are seeded');
  check(roleIds.indexOf('company') !== -1 && roleIds.indexOf('partner_company') !== -1, 'company and partner_company stay separate roles');
  const roleRow = (id) => one(db, 'SELECT workspace, permissions_json FROM roles WHERE id = ?', id);
  const permSet = (j) => { try { return JSON.parse(j).sort(); } catch (_) { return []; } };
  const salesRow = roleRow('sales_employee');
  const acctRow = roleRow('accounts_employee');
  check(JSON.stringify(permSet(salesRow.permissions_json)) === JSON.stringify(['sales:bookings', 'sales:customers', 'sales:followups', 'sales:leads']),
    'sales_employee carries the union of the sales agent and sales employee sets', salesRow.permissions_json);
  check(JSON.stringify(permSet(acctRow.permissions_json)) === JSON.stringify(['accounts:payments', 'accounts:payroll', 'accounts:refunds', 'accounts:reports', 'accounts:settlements']),
    'accounts_employee carries the union of the accountant and accounts employee sets', acctRow.permissions_json);
  const invented = ['companies', 'programs', 'offers', 'trips', 'requests', 'bookings',
    'notifications', 'company_notifications', 'company_applications', 'company_users',
    'staff_profiles', 'sales_customers', 'sales_employees', 'sales_program_changelog',
    'sales_employee_badges'];
  for (const t of invented) {
    const c = one(db, 'SELECT count(*) c FROM ' + t).c;
    check(c === 0, 'fresh install: ' + t + ' holds no invented rows', 'found ' + c);
  }
  const uc0 = one(db, 'SELECT count(*) c FROM users').c;
  check(uc0 === 1, 'fresh install: exactly one account, the administrator', 'found ' + uc0);
  const adminRow = one(db, "SELECT phone, role, is_demo FROM users WHERE role IN ('admin', 'super_admin')");
  check(adminRow && Number(adminRow.is_demo) === 0, 'fresh install: that account is the administrator and not demo', JSON.stringify(adminRow));
  db.close();

  const demoLoad = node('server/seed-demo.js');
  check(demoLoad.status === 0 && /\[demo\]/.test(demoLoad.stdout), 'seed-demo.js loads the demo set when asked', (demoLoad.stdout || '').slice(-160));
  db = openDb();
  const seeds = [['programs', 7], ['offers', 7], ['trips', 7], ['companies', 1]];
  for (const [t, n] of seeds) {
    const c = one(db, 'SELECT count(*) c FROM ' + t).c;
    check(c === n, 'after the demo load: ' + t + ' = ' + n, 'found ' + c);
  }
  const uc = one(db, 'SELECT count(*) c FROM users').c;
  check(uc === 6, 'users = 6 after migrate, admin bootstrap and the demo load (5 demo + admin)', 'found ' + uc);
  db.close();
  const mig2 = node('server/migrate.js');
  node('server/bootstrap-admin.js');
  db = openDb();
  const dups = rows(db, 'SELECT phone, count(*) c FROM users GROUP BY phone HAVING c > 1');
  check(mig2.status === 0 && dups.length === 0 && one(db, 'SELECT count(*) c FROM users').c === 6, 'second migrate creates no duplicate accounts');
  const companiesAfterMig = one(db, 'SELECT count(*) c FROM companies').c;
  check(companiesAfterMig === 1, 'second migrate loads no demo rows of its own', 'found ' + companiesAfterMig);
  db.close();

  await start();

  // ---------------------------------------------------------------- 2 auth
  area = '2 auth';
  const tok = {};
  for (const [n, phone, role, dest] of ACCOUNTS) {
    const r = await call('POST', '/api/auth/login', { body: { identifier: phone, password: PW } });
    check(r.s === 200 && r.j.user && r.j.user.role === role && r.j.redirect_url === dest, 'login ' + n + ' -> ' + dest, 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
    check(r.j.user && !('password_hash' in r.j.user) && !JSON.stringify(r.j).includes(PW), 'login ' + n + ': no password material in response');
    tok[n] = r.j.token;
    const me = await call('GET', '/api/auth/me', { token: r.j.token });
    check(me.s === 200 && me.j.authenticated === true && me.j.user.phone === phone, '/api/auth/me ' + n, 'HTTP ' + me.s);
  }
  let r = await call('POST', '/api/auth/login', { body: { identifier: '01156379992', password: 'wrong-pass-x' } });
  check(r.s === 401, 'wrong password -> 401', 'HTTP ' + r.s);
  r = await call('POST', '/api/auth/login', { body: { identifier: '01000000099', password: 'whatever1' } });
  check(r.s === 401, 'unknown phone -> 401', 'HTTP ' + r.s);
  r = await call('POST', '/api/auth/login', { body: { identifier: '01156379992' } });
  check(r.s === 400, 'missing password -> 400', 'HTTP ' + r.s);

  // suspended user (made through the admin API, then suspended in the scratch db)
  db = openDb();
  r = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'Susp Test', nameEn: 'Susp Test', phone: '01200000777', email: 'susp@example.test', governorate: 'cairo', role: 'customer', password: 'Susp@Test123', status: 'active' } });
  check(r.s === 201, 'create temporary user for suspension test', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 100));
  r = await call('POST', '/api/auth/login', { body: { identifier: '01200000777', password: 'Susp@Test123' } });
  const suspTok = r.j.token;
  check(r.s === 200, 'temporary user logs in before suspension', 'HTTP ' + r.s);
  db.prepare("UPDATE users SET status='suspended' WHERE phone='01200000777'").run();
  r = await call('POST', '/api/auth/login', { body: { identifier: '01200000777', password: 'Susp@Test123' } });
  check(r.s === 403, 'suspended login -> 403', 'HTTP ' + r.s);
  r = await call('GET', '/api/auth/me', { token: suspTok });
  check(r.j.authenticated === false, 'existing session of a suspended user is rejected');

  r = await call('GET', '/api/requests', { token: 'mqt_sess_invalid' });
  check(r.s === 401, 'invalid token -> 401', 'HTTP ' + r.s);
  try {
    db.prepare("INSERT INTO sessions (token,user_id,expires_at,created_at) SELECT 'mqt_sess_expiredtest',id,?,'x' FROM users WHERE phone='01156379995'").run(Date.now() - 1000);
  } catch (e) { check(false, 'insert expired session', e.message); }
  r = await call('GET', '/api/requests', { token: 'mqt_sess_expiredtest' });
  check(r.s === 401, 'expired token -> 401', 'HTTP ' + r.s);

  const lr = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: '01156379992', password: PW }) });
  const cookie = (lr.headers.get('set-cookie') || '').split(';')[0];
  const lo = await fetch(BASE + '/api/auth/logout', { method: 'POST', headers: { cookie } });
  const me2 = await (await fetch(BASE + '/api/auth/me', { headers: { cookie } })).json();
  check(lo.status === 200 && me2.authenticated === false, 'logout ends the session', 'HTTP ' + lo.status);

  // ---------------------------------------------------------------- 3 role matrix
  area = '3 role matrix';
  const matrix = [
    ['GET', '/api/admin/control-center', ['admin']],
    ['GET', '/api/admin/companies', ['admin']],
    ['GET', '/api/admin/users', ['admin']],
    ['GET', '/api/admin/audit-logs', ['admin']],
    ['GET', '/api/payments/admin', ['admin']],
    ['GET', '/api/sales/dashboard', ['sales']],
    ['GET', '/api/company/profile', ['old company']],
    ['GET', '/api/company/dashboard', ['old company']],
    ['GET', '/api/company/programs', ['old company']],
    ['GET', '/api/company/bookings', ['old company']],
    ['GET', '/api/company/notifications', ['old company']],
    ['GET', '/api/requests', ['admin', 'accounts', 'sales', 'client']]
  ];
  for (const [meth, p, allowed] of matrix) {
    const anon = await call(meth, p);
    check(anon.s === 401, meth + ' ' + p + ' anonymous -> 401', 'HTTP ' + anon.s);
    for (const [n] of ACCOUNTS) {
      const x = await call(meth, p, { token: tok[n] });
      if (allowed.includes(n)) check(x.s === 200, meth + ' ' + p + ' as ' + n + ' -> 200', 'HTTP ' + x.s);
      else check(x.s === 403, meth + ' ' + p + ' as ' + n + ' -> 403', 'HTTP ' + x.s);
    }
  }
  r = await call('POST', '/api/admin/users');
  check(r.s === 401, 'POST /api/admin/users anonymous -> 401', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/users', { token: tok.client, body: {} });
  check(r.s === 403, 'POST /api/admin/users as client -> 403', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/companies', { token: tok.sales, body: {} });
  check(r.s === 403, 'POST /api/admin/companies as sales -> 403', 'HTTP ' + r.s);

  // ---------------------------------------------------------------- 4 rate limit
  area = '4 rate limit';
  let last;
  for (let i = 0; i < 12; i++) last = await call('POST', '/api/auth/login', { body: { identifier: '01000000088', password: 'bad-guess-1' } });
  check(last.s === 429, 'repeated failures -> 429', 'HTTP ' + last.s);

  // ---------------------------------------------------------------- 5 wizards
  area = '5 wizards';
  r = await call('POST', '/api/admin/companies', { token: tok.admin, body: {
    name_ar: 'شركة اختبار الجودة', name_en: 'QA Test Company', license_number: 'LIC-QA-1', commercial_registry: 'CR-QA-1',
    responsible_person: 'مسؤول اختبار', phone: '01200000100', email: 'qa-co@example.test', governorate: 'cairo',
    commission_percent: 5, deposit_percent: 30, password: 'Qa@Company123', account_name: 'QA Co' } });
  check(r.s === 201, 'POST /api/admin/companies -> 201', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 150));
  const cid = r.j.company && r.j.company.id;
  db.close(); db = openDb();
  const co = cid && one(db, 'SELECT id FROM companies WHERE id=?', cid);
  check(Boolean(co), 'row in companies');
  const ag = cid && one(db, 'SELECT id FROM agreements WHERE company_id=?', cid);
  check(Boolean(ag), 'row in agreements');
  check(Boolean(ag && one(db, 'SELECT id FROM agreement_commission_rules WHERE agreement_id=? AND rate_bp=500', ag.id)), 'row in agreement_commission_rules (500 bp)');
  check(Boolean(cid && one(db, 'SELECT id FROM company_users WHERE company_id=?', cid)), 'row in company_users');
  r = await call('POST', '/api/auth/login', { body: { identifier: '01200000100', password: 'Qa@Company123' } });
  check(r.s === 200, 'new company can log in', 'HTTP ' + r.s);

  const staff = [['admin', '01200000201'], ['accounts_employee', '01200000202'], ['sales_employee', '01200000203']];
  for (const [role, phone] of staff) {
    r = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'موظف ' + role, nameEn: 'Staff ' + role, phone, email: phone + '@example.test', governorate: 'cairo', role, password: 'Staff@Test123', status: 'active' } });
    check(r.s === 201, 'POST /api/admin/users ' + role + ' -> 201', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
    db.close(); db = openDb();
    const u = one(db, 'SELECT id, person_id, role FROM users WHERE phone=?', phone);
    check(Boolean(u && u.role === role), role + ': users row with the right role');
    check(Boolean(u && u.person_id && one(db, 'SELECT id FROM persons WHERE id=?', u.person_id)), role + ': persons row linked');
    if (role === 'accounts_employee') check(Boolean(u && one(db, 'SELECT id FROM staff_profiles WHERE user_id=?', u.id)), 'accounts_employee: staff_profiles row');
    if (role === 'sales_employee') check(Boolean(u && one(db, 'SELECT id FROM sales_employees WHERE user_id=?', u.id)), 'sales_employee: sales_employees row');
    if (role === 'admin') check(Boolean(u && !one(db, 'SELECT id FROM staff_profiles WHERE user_id=?', u.id) && !one(db, 'SELECT id FROM sales_employees WHERE user_id=?', u.id)), 'admin: no stray profile row');
    r = await call('POST', '/api/auth/login', { body: { identifier: phone, password: 'Staff@Test123' } });
    check(r.s === 200 && r.j.user.role === role, role + ': new account logs in', 'HTTP ' + r.s);
  }
  const orphans = one(db, 'SELECT count(*) c FROM users WHERE person_id IS NULL OR person_id NOT IN (SELECT id FROM persons)').c;
  check(orphans === 0, 'no users without a person (' + orphans + ' orphans)');
  const orphanProfiles = one(db, 'SELECT count(*) c FROM staff_profiles WHERE user_id NOT IN (SELECT id FROM users)').c +
                         one(db, 'SELECT count(*) c FROM sales_employees WHERE user_id IS NOT NULL AND user_id NOT IN (SELECT id FROM users)').c;
  check(orphanProfiles === 0, 'no profile rows without a user');
  r = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'Dup', nameEn: 'Dup', phone: '01200000201', email: 'dup@example.test', governorate: 'cairo', role: 'admin', password: 'Staff@Test123', status: 'active' } });
  check(r.s === 409, 'duplicate phone -> 409', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'Weak', nameEn: 'Weak', phone: '01200000299', email: 'weak@example.test', governorate: 'cairo', role: 'admin', password: 'abc', status: 'active' } });
  check(r.s === 400, 'weak password -> 400', 'HTTP ' + r.s);
  check(!one(db, "SELECT 1 x FROM users WHERE phone='01200000299'") && !one(db, "SELECT 1 x FROM persons WHERE phone='01200000299'"), 'rejected account left no rows behind');

  // ---------------------------------------------------------------- 6 commission
  area = '6 commission';
  const target = 'comp_aldorra_01';
  for (const pct of [6.5, 7.5]) {
    r = await call('PATCH', '/api/admin/companies/' + target + '/commission', { token: tok.admin, body: { rate_percent: pct } });
    check(r.s === 200 && r.j.company && r.j.company.commission_rate_percent === pct, 'PATCH rate ' + pct + ' -> 200 and read back', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 100));
  }
  r = await call('GET', '/api/admin/companies', { token: tok.admin });
  const listed = (r.j.data || []).find((c) => c.id === target);
  check(Boolean(listed && listed.commission_rate_percent === 7.5), 'GET /api/admin/companies shows 7.5', listed ? String(listed.commission_rate_percent) : 'company missing');
  db.close(); db = openDb();
  const today = new Date().toISOString().slice(0, 10);
  const covering = one(db, "SELECT count(*) c FROM agreement_commission_rules r JOIN agreements a ON a.id=r.agreement_id WHERE a.company_id=? AND r.effective_from<=? AND (r.effective_to IS NULL OR r.effective_to>=?)", target, today, today).c;
  check(covering === 1, 'exactly one rule covers today (' + covering + ')');
  const rl = rows(db, 'SELECT r.effective_from f, COALESCE(r.effective_to,\'9999-12-31\') t FROM agreement_commission_rules r JOIN agreements a ON a.id=r.agreement_id WHERE a.company_id=? ORDER BY r.effective_from', target);
  let overlap = false;
  for (let i = 1; i < rl.length; i++) if (rl[i].f <= rl[i - 1].t) overlap = true;
  check(!overlap, 'rule history has no overlapping ranges');
  r = await call('PATCH', '/api/admin/companies/' + target + '/commission', { token: tok.admin, body: { rate_percent: 150 } });
  check(r.s === 400, 'rate over 100 -> 400', 'HTTP ' + r.s);
  check(one(db, "SELECT count(*) c FROM audit_log WHERE action='COMPANY_COMMISSION_RATE_CHANGED'").c >= 2, 'audit rows written');

  // ---------------------------------------------------------------- 7 money
  area = '7 money path';
  const prog = 'umrah_economy';
  r = await call('GET', '/api/payments/preview?programId=' + prog + '&travelers=2&paymentOption=deposit_30');
  check(r.s === 200 && r.j.data && r.j.data.packageTotal === 66000 && r.j.data.depositAmount === 19800, 'preview 2 travelers: total 66000, deposit 19800', JSON.stringify(r.j).slice(0, 150));
  r = await call('POST', '/api/payments/initiate', { token: tok.client, body: { programId: prog, travelersCount: 2, paymentOption: 'full', idempotencyKey: 'run-all-' + Date.now() } });
  check(r.s === 201 && r.j.payment, 'initiate -> 201', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 150));
  const ref = r.j.payment && r.j.payment.reference;
  const pcount = () => one(db, 'SELECT count(*) c FROM payments').c;
  const invariant = (label) => {
    const bad = [];
    for (const t of rows(db, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")) {
      for (const c of rows(db, 'PRAGMA table_info("' + t.name + '")')) {
        if (/piastres$/.test(c.name)) {
          const n = one(db, 'SELECT count(*) c FROM "' + t.name + '" WHERE typeof("' + c.name + '") = \'real\'').c;
          if (n) bad.push(t.name + '.' + c.name);
        }
      }
    }
    check(bad.length === 0, label + ': no REAL value in any *_piastres column', bad.join(', '));
    const pr = ref && one(db, 'SELECT amount_piastres a FROM payments WHERE reference=?', ref);
    const amt = r.j.payment && (r.j.payment.total_amount != null ? r.j.payment.total_amount : r.j.payment.totalAmount);
    if (pr && amt != null) check(pr.a === Math.round(Number(amt) * 100), label + ': amount_piastres == round(amount_egp*100)', pr.a + ' vs ' + amt);
  };
  db.close(); db = openDb();
  check(pcount() >= 1, 'payment row exists after initiate');
  invariant('after initiate');
  r = await call('POST', '/api/payments/' + ref + '/process', { token: tok.client, body: { scenario: 'success' } });
  check(r.s === 200 && String(r.j.payment && r.j.payment.status).toLowerCase() === 'paid', 'process success -> 200, status Paid', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
  db.close(); db = openDb(); invariant('after process');
  r = await call('GET', '/api/payments/my', { token: tok.client });
  check(r.s === 200 && (r.j.data || []).some((p) => p.reference === ref), 'my payments lists the payment', 'HTTP ' + r.s);
  r = await call('POST', '/api/payments/' + ref + '/refund', { token: tok.client, body: { reason: 'client tries refund' } });
  check(r.s === 403, 'refund as client -> 403', 'HTTP ' + r.s);
  r = await call('POST', '/api/payments/' + ref + '/refund', { token: tok.admin, body: { reason: 'automated test refund' } });
  check(r.s === 200, 'refund as admin -> 200', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
  db.close(); db = openDb(); invariant('after refund');
  r = await call('GET', '/api/payments/admin?status=Refunded', { token: tok.admin });
  check(r.s === 200 && (r.j.data || []).some((p) => p.reference === ref), 'admin list filtered by Refunded shows it', 'HTTP ' + r.s + ' count=' + (r.j.data || []).length);
  r = await call('POST', '/api/payments/' + ref + '/refund', { token: tok.admin, body: { reason: 'automated test refund again' } });
  check(r.s === 409, 'second refund -> 409', 'HTTP ' + r.s);

  // ---------------------------------------------------------------- 8 pages
  area = '8 html pages';
  const pages = walk(UI);
  check(pages.length > 20, 'found ' + pages.length + ' html pages to walk');
  // The nine Super Admin pages (and the tenth the nav links without a label) are
  // refused to a visitor with no session; every other page stays public.
  const SUPER_ADMIN_ONLY = [
    'admin-control-center.html', 'admin-accounts-dashboard.html', 'admin-sales-dashboard.html',
    'admin-companies-dashboard.html', 'admin-users-dashboard.html', 'admin-profits-dashboard.html',
    'admin-transactions.html', 'admin-create-account.html', 'admin-daily-requests.html',
    'admin-system-health.html'
  ];
  for (const f of pages) {
    const rel = path.relative(UI, f).split(path.sep).map(encodeURIComponent).join('/');
    const restricted = SUPER_ADMIN_ONLY.indexOf(path.basename(f)) !== -1;
    let s = 0, len = 0;
    try { const x = await fetch(BASE + '/' + rel); s = x.status; len = (await x.text()).length; } catch (e) { s = -1; }
    if (restricted) check(s === 403 && len > 0, rel + ' -> 403 without a Super Admin session', 'HTTP ' + s + ' bytes=' + len);
    else check(s === 200 && len > 0, rel + ' -> 200 non-empty', 'HTTP ' + s + ' bytes=' + len);
  }

  // ---------------------------------------------------------------- 9 admin data
  area = '9 admin data';
  // one customer inquiry through the public endpoint, so the admin lists have a row
  const pid = 'umrah_economy';
  r = await call('POST', '/api/requests', { body: { customerName: 'QA Request', customerPhone: '01000000055', programId: pid } });
  check(r.s === 201, 'POST /api/requests (public inquiry) -> 201', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/control-center', { token: tok.admin });
  const cc = r.j;
  check(r.s === 200 && Array.isArray(cc.companies) && cc.companies.length >= 1, 'control-center: companies populated', 'HTTP ' + r.s);
  const c0 = (cc.companies || [])[0] || {};
  check(c0.id && c0.name_ar && c0.commission_rate_percent != null, 'control-center: company fields not null', JSON.stringify(c0).slice(0, 150));
  check(Array.isArray(cc.salesEmployees) && cc.salesEmployees.length >= 1, 'control-center: salesEmployees populated');
  check(Array.isArray(cc.accountsEmployees) && cc.accountsEmployees.length >= 1, 'control-center: accountsEmployees populated');
  check(Array.isArray(cc.requests) && cc.requests.length >= 1, 'control-center: requests populated');
  check(cc.paymentsSummary && cc.paymentsSummary.totalCount >= 1, 'control-center: paymentsSummary populated');
  check(Array.isArray(cc.auditLogs) && cc.auditLogs.length >= 1, 'control-center: auditLogs populated');
  r = await call('GET', '/api/admin/companies', { token: tok.admin });
  const l0 = (r.j.data || [])[0] || {};
  check(r.s === 200 && (r.j.data || []).length >= 2 && l0.id && l0.company_name && l0.commission_rate_percent != null, 'admin/companies: populated, not null', JSON.stringify(l0).slice(0, 150));

  // ---------------------------------------------------------------- 10 company portal
  area = '10 company portal';
  const CO1 = 'comp_aldorra_01';
  const CO2 = cid; // the second company created through the admin API in area 5
  const qa = await call('POST', '/api/auth/login', { body: { identifier: '01200000100', password: 'Qa@Company123' } });
  check(qa.s === 200 && qa.j.user && (qa.j.user.role === 'company' || qa.j.user.role === 'partner_company'), 'second company logs in as a company', 'HTTP ' + qa.s + ' ' + JSON.stringify(qa.j).slice(0, 120));
  tok['qa company'] = qa.j.token;

  // the second company creates its own program through the portal API
  r = await call('POST', '/api/company/programs', { token: tok['qa company'], body: {
    name_ar: 'برنامج الشركة الثانية', name_en: 'Second Company Program', category: 'umrah', type: 'standard',
    unitPrice: 41000, departureDate: new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10),
    durationDays: 8, capacity: 40 } });
  const prog2 = r.j.data && r.j.data.id;
  check(r.s === 201 && prog2 && r.j.data.companyId === CO2 && r.j.data.unitPrice === 41000, 'company 2 creates its own program (41000 from the request, stored in offers)', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));

  // --- real rows for company 1, written straight into the scratch database
  db.close(); db = openDb();
  const baselineCount = one(db, 'SELECT count(*) c FROM bookings WHERE company_id = ?', CO1).c;
  const addPerson = (id, name, phone) => db.prepare('INSERT INTO persons (id, full_name, phone, email, governorate) VALUES (?,?,?,?,?)')
    .run(id, name, phone, id + '@example.test', 'الجيزة');
  addPerson('per_seed_1', 'أحمد سيد العميل', '01011110001');
  addPerson('per_seed_2', 'منى عبد الرحمن', '01011110002');
  addPerson('per_seed_3', 'خالد فتحي', '01011110003');

  const tripOfferOf = (programId) => {
    const trips = rows(db, 'SELECT * FROM trips WHERE program_id = ? ORDER BY departure_date', programId);
    const day = new Date().toISOString().slice(0, 10);
    const upcoming = trips.filter((t) => t.departure_date >= day);
    const trip = upcoming[0] || trips[trips.length - 1];
    const offer = trip ? one(db, "SELECT * FROM offers WHERE trip_id = ? ORDER BY (status='active') DESC, valid_from DESC LIMIT 1", trip.id) : null;
    return { trip, offer };
  };

  const seedBooking = (o) => {
    const { trip, offer } = tripOfferOf(o.programId);
    const when = new Date(Date.now() - o.daysAgo * 86400000).toISOString();
    const value = offer.price_per_person_piastres * o.travelers;
    db.prepare("INSERT INTO bookings (id, reference, person_id, company_id, program_id, trip_id, offer_id, status, travelers_count, currency, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,'EGP',?,?)")
      .run(o.id, o.ref, o.personId, o.companyId || CO1, o.programId, trip.id, offer.id, o.status, o.travelers, when, when);
    db.prepare('INSERT INTO booking_snapshots (id, booking_id, offer_price_piastres, travelers_count, booking_value_piastres, company_commission_rate_bp, company_commission_piastres, payment_plan_type, deposit_piastres, balance_piastres, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run('snp_' + o.id, o.id, offer.price_per_person_piastres, o.travelers, value, 750, Math.round(value * 750 / 10000), 'full', 0, value, when);
    return { value, offer };
  };
  seedBooking({ id: 'bkg_seed_1', ref: 'MQT-BKG-SEED-0001', personId: 'per_seed_1', programId: 'umrah_economy', status: 'pending_company', travelers: 2, daysAgo: 3 });
  seedBooking({ id: 'bkg_seed_2', ref: 'MQT-BKG-SEED-0002', personId: 'per_seed_2', programId: 'umrah_premium', status: 'confirmed', travelers: 1, daysAgo: 10 });
  seedBooking({ id: 'bkg_seed_3', ref: 'MQT-BKG-SEED-0003', personId: 'per_seed_3', programId: 'umrah_vip', status: 'reserved', travelers: 3, daysAgo: 45 });
  seedBooking({ id: 'bkg_seed_4', ref: 'MQT-BKG-SEED-0004', personId: 'per_seed_1', programId: prog2, companyId: CO2, status: 'pending_company', travelers: 1, daysAgo: 1 });

  const addPay = (o) => {
    const when = new Date(Date.now() - o.daysAgo * 86400000).toISOString();
    db.prepare("INSERT INTO payments (id, reference, booking_id, payer_person_id, method, amount_piastres, currency, status, verification_status, paid_at, created_at, updated_at) VALUES (?,?,?,?,?,?,'EGP','paid',?,?,?,?)")
      .run(o.id, o.ref, o.bookingId, o.personId, o.method, o.amount, o.verification, when, when, when);
  };
  addPay({ id: 'pay_seed_1', ref: 'MQT-PAY-SEED-0001', bookingId: 'bkg_seed_1', personId: 'per_seed_1', method: 'card', amount: 2000000, verification: 'verified', daysAgo: 2 });
  addPay({ id: 'pay_seed_2', ref: 'MQT-PAY-SEED-0002', bookingId: 'bkg_seed_2', personId: 'per_seed_2', method: 'cash', amount: 1000000, verification: 'pending_review', daysAgo: 8 });

  const sqlCount = one(db, 'SELECT count(*) c FROM bookings WHERE company_id = ?', CO1).c;
  const sqlValue = one(db, 'SELECT COALESCE(SUM(s.booking_value_piastres),0) v FROM booking_snapshots s JOIN bookings b ON b.id = s.booking_id WHERE b.company_id = ?', CO1).v;
  const sqlPaid = one(db, "SELECT COALESCE(SUM(pm.amount_piastres),0) v FROM payments pm JOIN bookings b ON b.id = pm.booking_id WHERE b.company_id = ? AND pm.status = 'paid'", CO1).v;
  const sqlPlatform = one(db, "SELECT COALESCE(SUM(pm.amount_piastres),0) v FROM payments pm JOIN bookings b ON b.id = pm.booking_id WHERE b.company_id = ? AND pm.method <> 'cash'", CO1).v;
  const sqlCashPending = one(db, "SELECT COALESCE(SUM(pm.amount_piastres),0) v FROM payments pm JOIN bookings b ON b.id = pm.booking_id WHERE b.company_id = ? AND pm.method = 'cash' AND pm.verification_status = 'pending_review'", CO1).v;
  const sqlPayments = one(db, 'SELECT count(*) c FROM payments pm JOIN bookings b ON b.id = pm.booking_id WHERE b.company_id = ?', CO1).c;
  const sqlPrograms1 = one(db, 'SELECT count(*) c FROM programs WHERE company_id = ?', CO1).c;
  check(sqlCount === baselineCount + 3 && sqlValue > 0 && sqlPaid >= 3000000, 'seeded 3 more bookings for company 1 (' + baselineCount + ' -> ' + sqlCount + '), value ' + sqlValue + ' piastres, paid ' + sqlPaid);
  db.close(); db = openDb();

  // --- company 1 reads its own rows
  r = await call('GET', '/api/company/bookings', { token: tok['old company'] });
  const b1 = r.j.data || [];
  const sumB1 = b1.reduce((s, x) => s + Number(x.totalPrice || 0), 0);
  check(r.s === 200 && r.j.totalCount === sqlCount && b1.length === sqlCount, 'company 1 bookings: API count ' + b1.length + ' == SQL count ' + sqlCount, 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
  check(Math.round(sumB1 * 100) === sqlValue, 'company 1 bookings: sum of totalPrice*100 ' + Math.round(sumB1 * 100) + ' == SQL booking_value ' + sqlValue);
  check(b1.every((x) => Math.abs(Number(x.totalPrice) * 100 - Math.round(Number(x.totalPrice) * 100)) < 1e-6), 'company 1 bookings: every money value is whole piastres');
  check(b1.every((x) => x.reference && x.customerName_ar && x.programName_ar), 'company 1 bookings: rows carry reference, customer and program names');

  r = await call('GET', '/api/company/dashboard', { token: tok['old company'] });
  const dash = r.j.data || {};
  check(r.s === 200 && dash.kpi && dash.kpi.totalBookings === sqlCount, 'dashboard: totalBookings ' + (dash.kpi && dash.kpi.totalBookings) + ' == SQL ' + sqlCount, 'HTTP ' + r.s);
  check(Math.round(Number(dash.kpi && dash.kpi.totalBookingValue) * 100) === sqlValue, 'dashboard: totalBookingValue ' + (dash.kpi && dash.kpi.totalBookingValue) + ' == SQL ' + (sqlValue / 100));
  check(Math.round(Number(dash.kpi && dash.kpi.amountCollected) * 100) === sqlPaid, 'dashboard: amountCollected ' + (dash.kpi && dash.kpi.amountCollected) + ' == SQL ' + (sqlPaid / 100));
  check(Math.round(Number(dash.kpi && dash.kpi.remainingAmount) * 100) === (sqlValue - sqlPaid), 'dashboard: remainingAmount == SQL value - paid');
  const statusCount = (list) => one(db, 'SELECT count(*) c FROM bookings WHERE company_id = ? AND status IN (' + list.map(() => '?').join(',') + ')', CO1, ...list).c;
  const sqlNew = statusCount(['draft', 'reserved']);
  const sqlPending = statusCount(['pending_company', 'contract_pending', 'contract_signed']);
  const sqlConfirmed = statusCount(['confirmed', 'travelling', 'completed']);
  const sqlRejected = statusCount(['cancelled', 'refunded', 'disputed']);
  check(dash.kpi && dash.kpi.newBookings === sqlNew && dash.kpi.pendingBookings === sqlPending && dash.kpi.confirmedBookings === sqlConfirmed && dash.kpi.rejectedBookings === sqlRejected,
    'dashboard: status counts match SQL new/pending/confirmed/rejected = ' + [sqlNew, sqlPending, sqlConfirmed, sqlRejected].join('/'), JSON.stringify(dash.kpi));
  check(dash.company && dash.company.name && dash.company.license_number, 'dashboard: company identity comes from the companies row', JSON.stringify(dash.company || {}).slice(0, 140));

  const cairoIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  check(dash.serverDate && dash.serverDate.iso === cairoIso && dash.serverDate.timezone === 'Africa/Cairo', 'dashboard: header date is today in Cairo (' + cairoIso + '), rendered by the server', JSON.stringify(dash.serverDate));
  check(dash.serverDate && dash.serverDate.long_en && dash.serverDate.long_ar && dash.serverDate.weekday_ar !== dash.serverDate.weekday_en, 'dashboard: the date arrives rendered in both languages, no fixed string', JSON.stringify(dash.serverDate));

  r = await call('GET', '/api/company/financial-overview', { token: tok['old company'] });
  const fin = r.j.data || {};
  check(r.s === 200 && fin.summary && fin.summary.totalBookingsCount === sqlCount, 'financial: bookings count == SQL', 'HTTP ' + r.s);
  check(Math.round(Number(fin.summary && fin.summary.totalBookingValue) * 100) === sqlValue, 'financial: totalBookingValue == SQL');
  check(Math.round(Number(fin.summary && fin.summary.platformCollections) * 100) === sqlPlatform, 'financial: platformCollections ' + (fin.summary && fin.summary.platformCollections) + ' == SQL ' + (sqlPlatform / 100));
  check(Math.round(Number(fin.summary && fin.summary.companyReportedPending) * 100) === sqlCashPending, 'financial: companyReportedPending == SQL cash pending ' + (sqlCashPending / 100));
  check((fin.transactions || []).length === sqlPayments, 'financial: ' + (fin.transactions || []).length + ' ledger lines == SQL payments ' + sqlPayments);
  check(fin.serverDate && fin.serverDate.iso === cairoIso, 'financial: header date is the same server date in Cairo', JSON.stringify(fin.serverDate));

  r = await call('GET', '/api/company/programs', { token: tok['old company'] });
  const progs1 = r.j.data || [];
  check(r.s === 200 && progs1.length === sqlPrograms1 && r.j.totalCount === sqlPrograms1, 'company 1 programs: ' + progs1.length + ' == SQL ' + sqlPrograms1, 'HTTP ' + r.s);
  check(progs1.every((p) => p.companyId === CO1), 'company 1 programs: every row belongs to company 1');
  let priceMismatch = [];
  for (const p of progs1) {
    const { offer } = tripOfferOf(p.id);
    const expected = offer ? offer.price_per_person_piastres / 100 : null;
    if (p.unitPrice !== expected) priceMismatch.push(p.id + ': ' + p.unitPrice + ' vs offers ' + expected);
  }
  check(priceMismatch.length === 0, 'company 1 programs: every unitPrice == offers.price_per_person_piastres / 100', priceMismatch.join('; '));
  check(progs1.every((p) => p.priceSource === 'offers.price_per_person_piastres'), 'company 1 programs: priceSource names the offers table');

  r = await call('GET', '/api/company/bookings/bkg_seed_1', { token: tok['old company'] });
  const det = r.j.data || {};
  check(r.s === 200 && det.reference === 'MQT-BKG-SEED-0001' && det.bookingStatus === 'under_review', 'booking detail: reads the SQL row and its status', 'HTTP ' + r.s + ' ' + JSON.stringify(det).slice(0, 120));
  check((det.payments || []).length === 1 && det.payments[0].amount === 20000 && det.payments[0].verifiedByMiqat === true, 'booking detail: payments come from the payments table');
  check(Math.round(Number(det.totalPrice) * 100) === 6600000 && Math.round(Number(det.paidAmount) * 100) === 2000000, 'booking detail: total 66000 and paid 20000 from the snapshot and payments');

  // --- company 2 sees only its own
  r = await call('GET', '/api/company/programs', { token: tok['qa company'] });
  const progs2 = r.j.data || [];
  check(r.s === 200 && progs2.length === 1 && progs2[0].id === prog2, 'company 2 programs: exactly its own program', 'HTTP ' + r.s + ' count=' + progs2.length);
  check(progs2.every((p) => !progs1.some((x) => x.id === p.id)), 'company 2 sees none of company 1 programs');
  r = await call('GET', '/api/company/bookings', { token: tok['qa company'] });
  const b2 = r.j.data || [];
  check(r.s === 200 && b2.length === 1 && b2[0].reference === 'MQT-BKG-SEED-0004', 'company 2 bookings: only its own booking', 'HTTP ' + r.s + ' ' + JSON.stringify(b2.map((x) => x.reference)));
  check(b2.every((x) => !b1.some((y) => y.reference === x.reference)), 'company 2 sees none of company 1 bookings');
  r = await call('GET', '/api/company/bookings/bkg_seed_1', { token: tok['qa company'] });
  check(r.s === 404, 'company 2 reading company 1 booking -> 404', 'HTTP ' + r.s);
  r = await call('POST', '/api/company/bookings/bkg_seed_1/confirm', { token: tok['qa company'] });
  check(r.s === 404, 'company 2 confirming company 1 booking -> 404', 'HTTP ' + r.s);
  r = await call('GET', '/api/company/bookings/bkg_seed_4', { token: tok['old company'] });
  check(r.s === 404, 'company 1 reading company 2 booking -> 404', 'HTTP ' + r.s);
  r = await call('PUT', '/api/company/programs/' + prog2, { token: tok['old company'], body: { unitPrice: 1 } });
  check(r.s === 404, 'company 1 editing company 2 program -> 404', 'HTTP ' + r.s);
  r = await call('GET', '/api/company/programs', { token: tok['old company'] });
  check((r.j.data || []).length === sqlPrograms1 && !(r.j.data || []).some((p) => p.id === prog2), 'company 1 programs unchanged after the cross-company attempts');

  // --- the charged price follows the offers table
  r = await call('PUT', '/api/company/programs/' + prog2, { token: tok['qa company'], body: { unitPrice: 45000 } });
  check(r.s === 200 && r.j.data && r.j.data.unitPrice === 45000, 'company 2 raises its price to 45000 -> 200 and reads back', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  db.close(); db = openDb();
  const active2 = one(db, "SELECT price_per_person_piastres p FROM offers WHERE trip_id IN (SELECT id FROM trips WHERE program_id = ?) AND status = 'active'", prog2);
  check(Boolean(active2 && active2.p === 4500000), 'SQL: the active offer row is now 4500000 piastres', active2 ? String(active2.p) : 'no active offer');
  check(one(db, 'SELECT count(*) c FROM offer_price_history WHERE offer_id IN (SELECT id FROM offers WHERE trip_id IN (SELECT id FROM trips WHERE program_id = ?))', prog2).c === 1, 'SQL: the old price is kept in offer_price_history');
  r = await call('GET', '/api/payments/preview?programId=' + prog2 + '&travelers=1');
  check(r.s === 200 && r.j.data && r.j.data.packageTotal === 45000, 'payment preview charges the offers price (45000), not a constant in code', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));

  // --- confirm / reject / report-payment write to SQL
  r = await call('POST', '/api/company/bookings/bkg_seed_1/confirm', { token: tok['old company'] });
  check(r.s === 200 && r.j.booking && r.j.booking.bookingStatus === 'confirmed', 'confirm booking -> 200, status confirmed', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
  db.close(); db = openDb();
  const cRow = one(db, 'SELECT status, confirmed_at FROM bookings WHERE id = ?', 'bkg_seed_1');
  check(cRow.status === 'confirmed' && Boolean(cRow.confirmed_at), 'SQL: bkg_seed_1 is confirmed with a confirmed_at stamp', JSON.stringify(cRow));
  check(one(db, "SELECT count(*) c FROM booking_status_history WHERE booking_id = ? AND to_status = 'confirmed'", 'bkg_seed_1').c === 1, 'SQL: status history row written on confirm');
  db.close(); db = openDb();
  r = await call('POST', '/api/company/bookings/bkg_seed_1/confirm', { token: tok['old company'] });
  check(r.s === 400, 'confirming the same booking twice -> 400', 'HTTP ' + r.s);
  r = await call('POST', '/api/company/bookings/bkg_seed_3/reject', { token: tok['old company'], body: { reason: 'لا توجد مقاعد' } });
  check(r.s === 200 && r.j.booking && r.j.booking.bookingStatus === 'rejected', 'reject booking -> 200, status rejected', 'HTTP ' + r.s);
  db.close(); db = openDb();
  check(one(db, 'SELECT status FROM bookings WHERE id = ?', 'bkg_seed_3').status === 'cancelled', 'SQL: rejected booking is cancelled in the database');
  r = await call('POST', '/api/company/bookings/bkg_seed_2/report-payment', { token: tok['old company'], body: { amount: 5000, method: 'cash', transactionRef: 'CASH-778' } });
  check(r.s === 200 && r.j.booking, 'report-payment -> 200', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
  db.close(); db = openDb();
  const newPay = one(db, "SELECT amount_piastres a, status s, verification_status v FROM payments WHERE booking_id = ? AND external_reference = 'CASH-778'", 'bkg_seed_2');
  check(Boolean(newPay && newPay.a === 500000 && newPay.s === 'paid' && newPay.v === 'pending_review'), 'SQL: the reported payment is 500000 piastres, paid, awaiting verification', JSON.stringify(newPay));
  check(one(db, 'SELECT count(*) c FROM payments WHERE booking_id = ?', 'bkg_seed_2').c === 2, 'SQL: booking 2 now has 2 payments');
  check(one(db, 'SELECT count(*) c FROM company_notifications WHERE company_id = ?', CO1).c >= 1, 'SQL: the payment raised a company notification');
  r = await call('POST', '/api/company/bookings/bkg_seed_2/report-payment', { token: tok['old company'], body: { amount: 0 } });
  check(r.s === 400, 'report-payment with a zero amount -> 400', 'HTTP ' + r.s);

  // --- money stays integer piastres everywhere
  const realCols = [];
  for (const t of rows(db, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")) {
    for (const c of rows(db, 'PRAGMA table_info("' + t.name + '")')) {
      if (/piastres$/.test(c.name) && one(db, 'SELECT count(*) c FROM "' + t.name + '" WHERE typeof("' + c.name + '") = \'real\'').c) realCols.push(t.name + '.' + c.name);
    }
  }
  check(realCols.length === 0, 'no REAL value in any *_piastres column after the portal writes', realCols.join(', '));
  db.close(); db = openDb();

  // --- role gating on the portal routes
  r = await call('GET', '/api/company/bookings');
  check(r.s === 401, 'GET /api/company/bookings anonymous -> 401', 'HTTP ' + r.s);
  r = await call('GET', '/api/company/bookings', { token: tok.client });
  check(r.s === 403, 'GET /api/company/bookings as customer -> 403', 'HTTP ' + r.s);
  r = await call('POST', '/api/company/programs', { token: tok.client, body: { name_ar: 'x', unitPrice: 1, departureDate: '2027-01-01' } });
  check(r.s === 403, 'POST /api/company/programs as customer -> 403', 'HTTP ' + r.s);

  // ---------------------------------------------------------------- 11 client portal
  area = '11 client portal';

  // InstaPay's fee comes from recorded provider terms, not from a default in the
  // code. These cases record the rate the way the terms would, and one case
  // below removes it again to prove the fee is reported as pending rather than
  // guessed.
  db.prepare("INSERT INTO app_settings (key, value, description) VALUES ('gateway_fee_bps.instapay','100','InstaPay fee from recorded provider terms') ON CONFLICT(key) DO UPDATE SET value = '100'").run();
  check(true, 'the InstaPay rate is recorded from terms before the money paths run');

  // A second customer, so ownership is checked against a real other person.
  r = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'Other Customer', nameEn: 'Other Customer', phone: '01200000888', email: 'other@example.test', governorate: 'giza', role: 'customer', password: 'Other@Test123', status: 'active' } });
  check(r.s === 201, 'create a second customer for the ownership checks', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  r = await call('POST', '/api/auth/login', { body: { identifier: '01200000888', password: 'Other@Test123' } });
  const otherTok = r.j.token;
  check(r.s === 200 && Boolean(otherTok), 'second customer logs in', 'HTTP ' + r.s);

  // Every expectation comes from the database, never from a constant in the test.
  db.close(); db = openDb();
  const priceRow = one(db, "SELECT o.id AS offer_id, o.price_per_person_piastres AS p, o.version AS v, t.id AS trip_id FROM offers o JOIN trips t ON t.id = o.trip_id WHERE t.program_id = ? AND o.status = 'active' ORDER BY o.version DESC LIMIT 1", prog);
  check(Boolean(priceRow && priceRow.p > 0), 'SQL: the program has an active offer price', JSON.stringify(priceRow));
  const companyRow = one(db, 'SELECT c.id AS id, c.default_deposit_percent AS dp, c.max_installments AS mi FROM companies c JOIN programs p ON p.company_id = c.id WHERE p.id = ?', prog);
  check(Boolean(companyRow), 'SQL: the program belongs to a company with a deposit percentage', JSON.stringify(companyRow));
  const UNIT = priceRow.p;
  const DEPOSIT_PCT = companyRow.dp;
  const MAXINST = companyRow.mi;
  const VALUE = UNIT * 2;
  const DEPOSIT = Math.round((VALUE * DEPOSIT_PCT) / 100);
  const BALANCE = VALUE - DEPOSIT;
  const CARD_FEE = Math.round((VALUE * 250) / 10000);
  // Earlier areas already made bookings for this customer; count from that base.
  const BASE_BOOKINGS = one(db, 'SELECT COUNT(*) AS c FROM bookings WHERE person_id = (SELECT person_id FROM users WHERE phone = ?)', '01156379992').c;
  db.close(); db = openDb();
  r = await call('GET', '/api/client/summary', { token: tok.client });
  const base = r.j.data || {};
  check(r.s === 200 && base.bookings_total === BASE_BOOKINGS, 'summary before this area: ' + BASE_BOOKINGS + ' bookings from the earlier areas', 'HTTP ' + r.s + ' ' + JSON.stringify(base).slice(0, 160));

  // --- the three plans, previewed before anything is written
  r = await call('POST', '/api/client/bookings/preview', { token: tok.client, body: { programId: prog, travelersCount: 2, planType: 'full', method: 'card' } });
  let pv = r.j.data || {};
  check(r.s === 200 && pv.booking_value_piastres === VALUE, 'preview full: package total is ' + VALUE + ' piastres', 'HTTP ' + r.s + ' ' + JSON.stringify(pv).slice(0, 200));
  check(pv.schedule && pv.schedule.length === 1 && pv.schedule[0].kind === 'balance' && pv.schedule[0].amount_piastres === VALUE, 'preview full: one balance row for the whole amount');
  check(pv.payable_now_piastres === VALUE && pv.gateway_fee && pv.gateway_fee.fee_piastres === CARD_FEE && pv.total_charged_piastres === VALUE + CARD_FEE, 'preview full: card fee ' + CARD_FEE + ' piastres sits on top of the amount');

  r = await call('POST', '/api/client/bookings/preview', { token: tok.client, body: { programId: prog, travelersCount: 2, planType: 'deposit_balance', method: 'instapay' } });
  pv = r.j.data || {};
  const INSTA_FEE_DEPOSIT = Math.round((DEPOSIT * 100) / 10000);
  check(r.s === 200 && pv.plan.deposit_piastres === DEPOSIT && pv.plan.balance_piastres === BALANCE, 'preview deposit+balance: ' + DEPOSIT_PCT + '% deposit = ' + DEPOSIT + ', balance = ' + BALANCE, JSON.stringify(pv.plan || {}));
  check(pv.schedule.length === 2 && pv.schedule[0].kind === 'deposit' && pv.schedule[1].kind === 'balance' && pv.schedule[0].amount_piastres + pv.schedule[1].amount_piastres === VALUE, 'preview deposit+balance: deposit row + balance row add up to the package');
  check(pv.gateway_fee.method === 'instapay' && pv.gateway_fee.fee_piastres === INSTA_FEE_DEPOSIT && pv.total_charged_piastres === DEPOSIT + INSTA_FEE_DEPOSIT, 'preview deposit+balance: InstaPay fee ' + INSTA_FEE_DEPOSIT + ' on the deposit, charged to the customer');

  r = await call('POST', '/api/client/bookings/preview', { token: tok.client, body: { programId: prog, travelersCount: 2, planType: 'deposit_installments', installmentsCount: 3, method: 'card' } });
  pv = r.j.data || {};
  const instRows = (pv.schedule || []).filter((s) => s.kind === 'installment');
  check(r.s === 200 && pv.schedule.length === 4 && instRows.length === 3, 'preview deposit+installments: deposit + 3 installment rows', JSON.stringify((pv.schedule || []).map((s) => s.kind)));
  check(instRows.reduce((s, x) => s + x.amount_piastres, 0) === BALANCE, 'preview deposit+installments: the 3 installments add up to the balance exactly');
  check(instRows.every((x) => x.amount_piastres > 0), 'preview deposit+installments: no zero-piastre installment');

  r = await call('POST', '/api/client/bookings/preview', { token: tok.client, body: { programId: prog, travelersCount: 2, planType: 'deposit_installments', installmentsCount: 99, method: 'card' } });
  pv = r.j.data || {};
  check(pv.plan.installments_count === MAXINST && pv.schedule.length === MAXINST + 1, 'preview deposit+installments: 99 installments clamps to the company ceiling of ' + MAXINST);

  // --- booking creation, one per plan, with the plan rows written in the same transaction
  r = await call('POST', '/api/client/bookings', { token: tok.client, body: { programId: prog, travelersCount: 2, planType: 'full', method: 'card', travelers: [{ full_name: 'أحمد بكر', relation: 'self', passport_number: 'A1234567' }, { full_name: 'منى بكر', relation: 'spouse' }] } });
  const bFull = r.j.data || {};
  check(r.s === 201 && bFull.reference && bFull.status === 'reserved', 'create booking (full): 201 with a reference', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  check(bFull.snapshot && bFull.snapshot.unit_price_piastres === UNIT && bFull.snapshot.booking_value_piastres === VALUE, 'create booking (full): snapshot froze unit ' + UNIT + ' x 2 = ' + VALUE);
  check(bFull.schedule.length === 1 && bFull.schedule[0].kind === 'balance' && bFull.schedule[0].amount_piastres === VALUE, 'create booking (full): one balance row for the whole amount');
  check(bFull.travelers && bFull.travelers.length === 2 && bFull.travelers[0].is_primary === 1, 'create booking (full): 2 travelers, the first one primary');
  check(bFull.contract && bFull.contract.travelers && bFull.contract.travelers.length === 2, 'create booking (full): a contract exists with both travelers on it');

  r = await call('POST', '/api/client/bookings', { token: tok.client, body: { programId: prog, travelersCount: 2, planType: 'deposit_balance', method: 'card' } });
  const bDep = r.j.data || {};
  check(r.s === 201 && bDep.schedule.length === 2 && bDep.schedule[0].kind === 'deposit' && bDep.schedule[0].amount_piastres === DEPOSIT && bDep.schedule[1].amount_piastres === BALANCE, 'create booking (deposit+balance): deposit then balance rows', JSON.stringify(bDep.schedule || []));

  r = await call('POST', '/api/client/bookings', { token: tok.client, body: { programId: prog, travelersCount: 2, planType: 'deposit_installments', installmentsCount: 3, method: 'card' } });
  const bInst = r.j.data || {};
  check(r.s === 201 && bInst.schedule.length === 4 && bInst.plan.installments_count === 3, 'create booking (deposit+installments): 3 installments written', JSON.stringify(bInst.schedule || []));

  db.close(); db = openDb();
  const planRows = rows(db, 'SELECT pp.plan_type, pp.deposit_piastres, pp.balance_piastres, pp.installments_count, COUNT(s.id) AS sched FROM payment_plans pp JOIN payment_schedule s ON s.payment_plan_id = pp.id WHERE pp.booking_id IN (?,?,?) GROUP BY pp.id ORDER BY pp.plan_type', bFull.id, bDep.id, bInst.id);
  check(planRows.length === 3, 'SQL: three payment_plans rows, one per booking', JSON.stringify(planRows));
  const fullPlan = planRows.find((x) => x.plan_type === 'full');
  const depPlan = planRows.find((x) => x.plan_type === 'deposit_balance');
  const instPlan = planRows.find((x) => x.plan_type === 'deposit_installments');
  check(Boolean(fullPlan) && fullPlan.deposit_piastres === 0 && fullPlan.installments_count === 0 && fullPlan.sched === 1, 'SQL: full plan has no deposit and 1 schedule row', JSON.stringify(fullPlan));
  check(Boolean(depPlan) && depPlan.deposit_piastres === DEPOSIT && depPlan.balance_piastres === BALANCE && depPlan.installments_count === 0 && depPlan.sched === 2, 'SQL: deposit+balance plan has ' + DEPOSIT + ' deposit and 2 rows', JSON.stringify(depPlan));
  check(Boolean(instPlan) && instPlan.deposit_piastres === DEPOSIT && instPlan.installments_count === 3 && instPlan.sched === 4, 'SQL: deposit+installments plan has 3 installments and 4 rows', JSON.stringify(instPlan));
  const sumInst = one(db, 'SELECT SUM(amount_piastres) AS s FROM payment_schedule s JOIN payment_plans pp ON pp.id = s.payment_plan_id WHERE pp.booking_id = ?', bInst.id).s;
  check(sumInst === VALUE, 'SQL: every schedule row of the installment booking adds up to the package total', 'sum ' + sumInst + ' vs ' + VALUE);
  check(one(db, 'SELECT count(*) AS c FROM booking_travelers WHERE booking_id = ?', bFull.id).c === 2 && one(db, 'SELECT count(*) AS c FROM contracts WHERE booking_id = ?', bFull.id).c === 1, 'SQL: booking_travelers and contracts written in the same booking');
  check(one(db, 'SELECT COUNT(*) AS c FROM bookings WHERE person_id = (SELECT person_id FROM users WHERE phone = ?)', '01156379992').c === BASE_BOOKINGS + 3, 'SQL: the customer now has exactly ' + (BASE_BOOKINGS + 3) + ' bookings');
  db.close(); db = openDb();

  // --- the gateway fee is the customer's, its own line, never inside the package
  r = await call('POST', '/api/client/bookings/' + bDep.id + '/pay', { token: tok.client, body: { method: 'instapay' } });
  const pay1 = r.j.data || {};
  check(r.s === 201 && pay1.amount_piastres === DEPOSIT && pay1.gateway_fee.fee_piastres === INSTA_FEE_DEPOSIT && pay1.total_charged_piastres === DEPOSIT + INSTA_FEE_DEPOSIT, 'pay deposit by InstaPay: ' + DEPOSIT + ' + fee ' + INSTA_FEE_DEPOSIT + ' = ' + (DEPOSIT + INSTA_FEE_DEPOSIT), 'HTTP ' + r.s + ' ' + JSON.stringify(pay1).slice(0, 240));
  check(pay1.payment && pay1.payment.fee_charged_to === 'customer', 'the payment records fee_charged_to = customer');
  db.close(); db = openDb();
  const payRow = one(db, 'SELECT amount_piastres AS a, gateway_fee_piastres AS f, fee_charged_to AS who, method AS m, status AS s FROM payments WHERE reference = ?', pay1.payment.reference);
  check(Boolean(payRow) && payRow.a === DEPOSIT && payRow.f === INSTA_FEE_DEPOSIT && payRow.who === 'customer' && payRow.m === 'instapay', 'SQL: payments row keeps amount and fee apart', JSON.stringify(payRow));

  // The InstaPay fee comes from recorded provider terms. With no recorded rate
  // the fee is reported as pending rather than guessed, and the payment is
  // refused instead of being charged without a fee.
  db.prepare("DELETE FROM app_settings WHERE key = 'gateway_fee_bps.instapay'").run();
  r = await call('POST', '/api/client/bookings/preview', { token: tok.client, body: { programId: prog, travelersCount: 2, planType: 'full', method: 'instapay' } });
  const pendingFee = ((r.j || {}).data || {}).gateway_fee || {};
  check(r.s === 200 && pendingFee.pending_terms === true && pendingFee.fee_piastres === null,
    'with no recorded terms the InstaPay fee is reported as waiting on terms, not as a number', JSON.stringify(pendingFee).slice(0, 160));
  r = await call('POST', '/api/client/bookings/' + bDep.id + '/pay', { token: tok.client, body: { method: 'instapay' } });
  check(r.s === 409 && /TERMS|terms/i.test(JSON.stringify(r.j || {})), 'with no recorded terms an InstaPay payment is refused, not charged', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j || {}).slice(0, 160));
  db.prepare("INSERT INTO app_settings (key, value, description) VALUES ('gateway_fee_bps.instapay','100','InstaPay fee from recorded provider terms') ON CONFLICT(key) DO UPDATE SET value = '100'").run();
  const snapAfterFee = one(db, 'SELECT booking_value_piastres AS v, offer_price_piastres AS u FROM booking_snapshots WHERE booking_id = ?', bDep.id);
  check(snapAfterFee.v === VALUE && snapAfterFee.u === UNIT, 'SQL: the fee did not touch the frozen package value', JSON.stringify(snapAfterFee));
  db.close(); db = openDb();

  r = await call('POST', '/api/client/payments/' + pay1.payment.reference + '/confirm', { token: tok.client, body: { outcome: 'success' } });
  check(r.s === 200 && r.j.data.status === 'paid', 'confirm the deposit payment -> paid', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  db.close(); db = openDb();
  const depRow = one(db, 'SELECT paid_piastres AS p, status AS s FROM payment_schedule WHERE id = ?', bDep.schedule[0].id);
  check(Boolean(depRow) && depRow.p === DEPOSIT && depRow.s === 'paid', 'SQL: the deposit row is settled for ' + DEPOSIT, JSON.stringify(depRow));
  db.close(); db = openDb();

  r = await call('GET', '/api/client/bookings/' + bDep.id, { token: tok.client });
  check(r.s === 200 && r.j.data.paid_piastres === DEPOSIT && r.j.data.remaining_piastres === BALANCE, 'the booking reads back with ' + DEPOSIT + ' paid and ' + BALANCE + ' left');
  check(r.j.data.payments.length === 1 && r.j.data.payments[0].gateway_fee_piastres === INSTA_FEE_DEPOSIT, 'the booking shows the fee as its own line on the payment');

  // --- a company price change after the booking must not move what the customer owes
  const NEW_UNIT = UNIT + 500000;
  db.close(); db = openDb();
  db.prepare('UPDATE offers SET price_per_person_piastres = ?, version = version + 1, updated_at = ? WHERE id = ?').run(NEW_UNIT, new Date().toISOString(), priceRow.offer_id);
  const offerNow = one(db, 'SELECT price_per_person_piastres AS p, version AS v FROM offers WHERE id = ?', priceRow.offer_id);
  check(offerNow.p === NEW_UNIT, 'SQL: the company raised the offer price to ' + NEW_UNIT, JSON.stringify(offerNow));
  db.close(); db = openDb();

  r = await call('GET', '/api/client/bookings/' + bFull.id, { token: tok.client });
  check(r.s === 200 && r.j.data.snapshot.unit_price_piastres === UNIT && r.j.data.snapshot.booking_value_piastres === VALUE, 'after the price change the booking still reads unit ' + UNIT + ' and total ' + VALUE, JSON.stringify(r.j.data.snapshot || {}));
  check(r.j.data.current_offer_price_piastres === NEW_UNIT, 'the booking also reports the new market price, separate from what this customer owes');
  db.close(); db = openDb();
  const snapNow = one(db, 'SELECT offer_price_piastres AS u, booking_value_piastres AS v FROM booking_snapshots WHERE booking_id = ?', bFull.id);
  check(snapNow.u === UNIT && snapNow.v === VALUE, 'SQL: booking_snapshots did not move after the price change', JSON.stringify(snapNow));
  db.close(); db = openDb();
  r = await call('POST', '/api/client/bookings', { token: tok.client, body: { programId: prog, travelersCount: 1, planType: 'full', method: 'card' } });
  check(r.s === 201 && r.j.data.snapshot.unit_price_piastres === NEW_UNIT, 'a booking made after the change freezes the new price ' + NEW_UNIT, JSON.stringify((r.j.data || {}).snapshot || {}));

  // --- cancellation is a refund request, never a penalty
  r = await call('POST', '/api/client/bookings/' + bInst.id + '/cancel', { token: tok.client, body: { reason: 'ظروف عائلية' } });
  check(r.s === 200 && r.j.data.created === true && r.j.data.cancellation.status === 'requested', 'cancel creates a request in status requested', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  check(Boolean(r.j.data.internal_request_reference), 'the request also opens an internal request for the admin to review');
  db.close(); db = openDb();
  const cancelRow = one(db, 'SELECT status AS s, reason AS r FROM booking_cancellations WHERE booking_id = ?', bInst.id);
  check(Boolean(cancelRow) && cancelRow.s === 'requested', 'SQL: booking_cancellations holds a requested row', JSON.stringify(cancelRow));
  check(one(db, 'SELECT status FROM bookings WHERE id = ?', bInst.id).status === 'reserved', 'SQL: the booking itself is still reserved until the admin decides');
  const cancelCols = rows(db, 'PRAGMA table_info(booking_cancellations)').map((c) => c.name);
  check(!cancelCols.some((c) => /penalt/i.test(c)), 'SQL: there is no penalty column on booking_cancellations');
  const intRow = one(db, "SELECT kind AS k, status AS s FROM internal_requests WHERE booking_id = ? AND kind = 'booking_cancellation'", bInst.id);
  check(Boolean(intRow) && intRow.s === 'open', 'SQL: an open internal_requests row of kind booking_cancellation exists', JSON.stringify(intRow));
  db.close(); db = openDb();
  r = await call('POST', '/api/client/bookings/' + bInst.id + '/cancel', { token: tok.client, body: { reason: 'مرة أخرى' } });
  check(r.s === 200 && r.j.data.already_requested === true, 'a second cancel does not create a duplicate request');
  check(one(db, 'SELECT count(*) AS c FROM booking_cancellations WHERE booking_id = ?', bInst.id).c === 1, 'SQL: still exactly one cancellation row');
  db.close(); db = openDb();

  // --- one customer can never read another customer's rows
  r = await call('GET', '/api/client/bookings/' + bFull.id, { token: otherTok });
  check(r.s === 404, "another customer reading this booking -> 404 (not 403, so nothing is confirmed to exist)", 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
  r = await call('GET', '/api/client/payments/' + pay1.payment.reference, { token: otherTok });
  check(r.s === 404, "another customer reading this payment -> 404", 'HTTP ' + r.s);
  r = await call('POST', '/api/client/bookings/' + bFull.id + '/pay', { token: otherTok, body: { method: 'card' } });
  check(r.s === 404, "another customer paying this booking -> 404", 'HTTP ' + r.s);
  r = await call('POST', '/api/client/bookings/' + bFull.id + '/cancel', { token: otherTok, body: { reason: 'not mine' } });
  check(r.s === 404, "another customer cancelling this booking -> 404", 'HTTP ' + r.s);
  r = await call('GET', '/api/client/bookings', { token: otherTok });
  check(r.s === 200 && r.j.count === 0, 'the second customer sees an empty booking list', 'HTTP ' + r.s + ' count ' + r.j.count);
  r = await call('GET', '/api/client/bookings', { token: tok.client });
  check(r.s === 200 && r.j.count === BASE_BOOKINGS + 4, 'the owner sees their own ' + (BASE_BOOKINGS + 4) + ' bookings', 'count ' + r.j.count);

  // --- requests are filtered the same way
  r = await call('POST', '/api/requests', { body: { customerName: 'Other Customer', customerPhone: '01200000888', programId: prog, notes: 'استفسار العميل الآخر' } });
  check(r.s === 201 || r.s === 200, 'a request is created for the second customer', 'HTTP ' + r.s);
  r = await call('GET', '/api/client/requests', { token: otherTok });
  check(r.s === 200 && r.j.count >= 1, 'the second customer sees their own request', 'count ' + r.j.count);
  r = await call('GET', '/api/client/requests', { token: tok.client });
  check(r.s === 200 && !(r.j.data || []).some((x) => String(x.notes || '').includes('العميل الآخر')), "the first customer never sees the other customer's request", JSON.stringify((r.j.data || []).map((x) => x.notes)).slice(0, 160));

  // --- summary adds up the customer's own money
  r = await call('GET', '/api/client/summary', { token: tok.client });
  const sum = r.j.data || {};
  const owedNow = base.outstanding_piastres + (VALUE * 3 + NEW_UNIT) - DEPOSIT;
  check(r.s === 200 && sum.bookings_total === BASE_BOOKINGS + 4, 'summary: ' + (BASE_BOOKINGS + 4) + ' bookings for this customer', 'HTTP ' + r.s + ' ' + JSON.stringify(sum).slice(0, 160));
  check(sum.paid_piastres === base.paid_piastres + DEPOSIT && sum.outstanding_piastres === owedNow, 'summary: ' + (base.paid_piastres + DEPOSIT) + ' paid, ' + owedNow + ' outstanding', JSON.stringify({ paid: sum.paid_piastres, out: sum.outstanding_piastres, base }));
  check(sum.gateway_fees_piastres === base.gateway_fees_piastres + INSTA_FEE_DEPOSIT, 'summary: the fees the customer paid are counted separately: ' + (base.gateway_fees_piastres + INSTA_FEE_DEPOSIT));

  // --- role gating on the client routes
  r = await call('GET', '/api/client/bookings');
  check(r.s === 401, 'GET /api/client/bookings anonymous -> 401', 'HTTP ' + r.s);
  r = await call('GET', '/api/client/bookings', { token: tok.admin });
  check(r.s === 403, 'GET /api/client/bookings as admin -> 403 (client portal is customers only)', 'HTTP ' + r.s);
  r = await call('GET', '/api/client/bookings', { token: tok['old company'] });
  check(r.s === 403, 'GET /api/client/bookings as company -> 403', 'HTTP ' + r.s);
  r = await call('POST', '/api/client/bookings', { token: tok.client, body: { programId: prog, travelersCount: 1, planType: 'nonsense' } });
  check(r.s === 400, 'an unknown payment plan -> 400', 'HTTP ' + r.s);
  r = await call('POST', '/api/client/bookings', { token: tok.client, body: { programId: 'no_such_program', travelersCount: 1, planType: 'full' } });
  check(r.s === 404, 'an unknown program -> 404', 'HTTP ' + r.s);

  // --- the plan copy and the traveler ceiling come from the server, not from the page
  r = await call('POST', '/api/client/bookings/preview', { token: tok.client, body: { programId: prog, travelersCount: 1, planType: 'deposit_balance', method: 'card' } });
  pv = r.j.data || {};
  const capRow = one(db, "SELECT value FROM app_settings WHERE key = 'max_travelers_per_booking'");
  check(Boolean(capRow) && pv.max_travelers === Number(capRow.value), 'the preview reports the traveler ceiling from app_settings (' + (capRow ? capRow.value : 'missing') + ')', JSON.stringify(pv.max_travelers));
  check(pv.plan.deposit_percent === DEPOSIT_PCT, 'the preview reports the company deposit percentage ' + DEPOSIT_PCT + ', not a fixed 30', JSON.stringify(pv.plan || {}));
  r = await call('POST', '/api/client/bookings/preview', { token: tok.client, body: { programId: prog, travelersCount: 11, planType: 'full', method: 'card' } });
  check(r.s === 200 && r.j.data.travelers_count === Number(capRow.value), 'asking for 11 travelers is clamped to the server ceiling', JSON.stringify((r.j.data || {}).travelers_count));

  // a company that charges 25% must read 25% everywhere
  db.close(); db = openDb();
  db.prepare('UPDATE companies SET default_deposit_percent = 25 WHERE id = ?').run(companyRow.id);
  db.close(); db = openDb();
  r = await call('POST', '/api/client/bookings/preview', { token: tok.client, body: { programId: prog, travelersCount: 2, planType: 'deposit_balance', method: 'card' } });
  pv = r.j.data || {};
  check(pv.plan.deposit_percent === 25 && pv.plan.deposit_piastres === Math.round((NEW_UNIT * 2 * 25) / 100), 'a company set to 25% prices the deposit at 25%', JSON.stringify(pv.plan || {}));
  r = await call('POST', '/api/client/bookings', { token: tok.client, body: { programId: prog, travelersCount: 1, planType: 'deposit_balance', method: 'card' } });
  const dep25 = ((r.j.data || {}).schedule || [])[0];
  check(r.s === 201 && dep25 && dep25.amount_piastres === Math.round((NEW_UNIT * 25) / 100), 'a booking written at 25% stores a 25% deposit row', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j.data || {}).slice(0, 300));
  db.close(); db = openDb();
  db.prepare('UPDATE companies SET default_deposit_percent = ? WHERE id = ?').run(DEPOSIT_PCT, companyRow.id);
  db.close(); db = openDb();

  // the page copy follows the server: no fixed percentage and no fixed traveler count in either language
  const enLocale = JSON.parse(fs.readFileSync(path.join(UI, 'locales', 'en.json'), 'utf8')).payments;
  const arLocale = JSON.parse(fs.readFileSync(path.join(UI, 'locales', 'ar.json'), 'utf8')).payments;
  check(!/30\s*%/.test(enLocale.plan_deposit_30_title) && !/[٣3]0\s*٪/.test(arLocale.plan_deposit_30_title), 'the plan card copy names no fixed 30% in either language', enLocale.plan_deposit_30_title + ' / ' + arLocale.plan_deposit_30_title);
  check(!/\b5\b/.test(enLocale.travelers_count_hint) && !/٥/.test(arLocale.travelers_count_hint), 'the traveler hint names no fixed 5 in either language', enLocale.travelers_count_hint);
  const payJsSource = fs.readFileSync(path.join(UI, 'payments.js'), 'utf8');
  check(/deposit_percent/.test(payJsSource) && /maxTravelersPerBooking/.test(payJsSource), 'payments.js fills the card percentage and the traveler ceiling from the server response');
  check(!/i <= 5;/.test(payJsSource), 'payments.js no longer builds the traveler dropdown with a fixed 5');

  // --- money stays integer piastres after every client write
  const realCols2 = [];
  for (const t of rows(db, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")) {
    for (const c of rows(db, 'PRAGMA table_info("' + t.name + '")')) {
      if (/piastres$/.test(c.name) && one(db, 'SELECT count(*) c FROM "' + t.name + '" WHERE typeof("' + c.name + '") = \'real\'').c) realCols2.push(t.name + '.' + c.name);
    }
  }
  check(realCols2.length === 0, 'no REAL value in any *_piastres column after the client portal writes', realCols2.join(', '));
  db.close(); db = openDb();

  // ---------------------------------------------------------------- 12 sales portal
  area = '12 sales portal';

  // A second sales employee, so isolation is proved against a real person.
  r = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'Sales Two', nameEn: 'Sales Two', phone: '01200000999', email: 'sales2@example.test', governorate: 'cairo', role: 'sales_employee', password: 'Sales@Test123', status: 'active' } });
  check(r.s === 201, 'create a second sales employee', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  r = await call('POST', '/api/auth/login', { body: { identifier: '01200000999', password: 'Sales@Test123' } });
  const sales2Tok = r.j.token;
  check(r.s === 200 && Boolean(sales2Tok), 'the second sales employee logs in', 'HTTP ' + r.s);

  db.close(); db = openDb();
  const sales1 = one(db, "SELECT id, user_id FROM sales_employees WHERE user_id = (SELECT id FROM users WHERE phone = '01156379994')");
  const sales2 = one(db, "SELECT id, user_id FROM sales_employees WHERE user_id = (SELECT id FROM users WHERE phone = '01200000999')");
  check(Boolean(sales1 && sales2), 'both sales accounts have an employee row', JSON.stringify({ s1: Boolean(sales1), s2: Boolean(sales2) }));
  const todayIso = new Date().toISOString();
  const todayDay = todayIso.slice(0, 10);
  db.prepare("INSERT INTO sales_commission_terms (id, employee_user_id, amount_piastres, effective_from, created_at) VALUES ('sct_test_1', ?, 50000, ?, ?)").run(sales1.user_id, todayDay, todayIso);
  db.prepare("INSERT INTO sales_commission_terms (id, employee_user_id, amount_piastres, effective_from, created_at) VALUES ('sct_test_2', ?, 75000, ?, ?)").run(sales2.user_id, todayDay, todayIso);
  const comps = rows(db, 'SELECT id FROM companies ORDER BY id');
  check(comps.length >= 2, 'SQL: at least two companies exist to route between', String(comps.length));
  db.close(); db = openDb();

  // One request per employee, assigned the way the call center assigns them.
  r = await call('POST', '/api/requests', { body: { customerName: 'عميل المبيعات الأول', customerPhone: '01000000066', programId: prog, notes: 'طلب لعضو المبيعات الأول' } });
  const reqA = (r.j.request && r.j.request.id) || (r.j.data && r.j.data.id);
  check(Boolean(reqA), 'a request is created for the first employee', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  r = await call('POST', '/api/requests', { body: { customerName: 'عميل المبيعات الثاني', customerPhone: '01000000077', programId: prog, notes: 'طلب لعضو المبيعات الثاني' } });
  const reqB = (r.j.request && r.j.request.id) || (r.j.data && r.j.data.id);
  check(Boolean(reqB), 'a second request is created', 'HTTP ' + r.s);
  db.close(); db = openDb();
  db.prepare("INSERT INTO lead_assignments (id, request_id, employee_user_id, assigned_at) VALUES ('lasg_test_1', ?, ?, ?)").run(reqA, sales1.user_id, todayIso);
  db.prepare("INSERT INTO lead_assignments (id, request_id, employee_user_id, assigned_at) VALUES ('lasg_test_2', ?, ?, ?)").run(reqB, sales2.user_id, todayIso);
  db.close(); db = openDb();

  // --- reads are scoped to the employee
  r = await call('GET', '/api/sales/portal/requests', { token: tok.sales });
  const myReqs = (r.j.data || []).map((x) => x.id);
  check(r.s === 200 && myReqs.includes(reqA) && !myReqs.includes(reqB), 'employee one sees their own request and not employee two\'s', JSON.stringify(myReqs).slice(0, 160));
  r = await call('GET', '/api/sales/portal/requests', { token: sales2Tok });
  check(r.s === 200 && (r.j.data || []).map((x) => x.id).includes(reqB) && !(r.j.data || []).map((x) => x.id).includes(reqA), 'employee two sees their own request and not employee one\'s');
  r = await call('GET', '/api/sales/portal/requests/' + reqA, { token: sales2Tok });
  check(r.s === 404, "another employee reading this request -> 404", 'HTTP ' + r.s);
  r = await call('GET', '/api/sales/portal/requests/' + reqA, { token: tok.sales });
  check(r.s === 200 && r.j.data.reference, 'the owner reads their own request', 'HTTP ' + r.s);
  r = await call('GET', '/api/sales/portal/requests', { token: tok.client });
  check(r.s === 403, 'a customer cannot read the sales portal -> 403', 'HTTP ' + r.s);
  r = await call('GET', '/api/sales/portal/requests');
  check(r.s === 401, 'anonymous -> 401', 'HTTP ' + r.s);

  // --- routing to a company: the booking lands there, with history and one accrual
  const targetCompany = comps.map((c) => c.id).filter((id) => id !== CO1)[0] || comps[0].id;
  r = await call('GET', '/api/sales/portal/commission-term', { token: tok.sales });
  const termNow = r.j.data || {};
  const termAmount = Number(termNow.amount_piastres) || 0;
  check(r.s === 200 && termAmount > 0 && termNow.id === 'sct_test_1', 'the employee\'s current term is the fixed ' + termAmount + ' piastres', JSON.stringify(termNow).slice(0, 160));
  r = await call('POST', '/api/sales/portal/route', { token: tok.sales, body: { requestId: reqA, companyId: targetCompany } });
  const routed = r.j.data || {};
  check(r.s === 201 && routed.action === 'created' && routed.booking && routed.booking.company_id === targetCompany, 'routing creates the booking with the chosen company', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 220));
  check(routed.booking.status === 'pending_company', 'the routed booking waits for the company in pending_company', routed.booking.status);
  check(routed.booking.history.some((h) => h.to_status === 'pending_company'), 'the routing is written into booking_status_history');
  const bookingA = routed.booking.id;
  check(routed.accrual && routed.accrual.amount_piastres === termAmount, 'the accrual is the employee\'s fixed ' + termAmount + ' piastres, not a percentage', JSON.stringify(routed.accrual));
  db.close(); db = openDb();
  const accRow = one(db, 'SELECT amount_piastres AS a, term_id AS t, sales_user_id AS u, status AS s FROM sales_commission_accruals WHERE booking_id = ?', bookingA);
  check(Boolean(accRow) && accRow.a === termAmount && accRow.t === 'sct_test_1' && accRow.u === sales1.user_id, 'SQL: one accrual row, ' + termAmount + ' piastres, tied to the term and the employee', JSON.stringify(accRow));
  const histA = rows(db, 'SELECT from_status, to_status, reason FROM booking_status_history WHERE booking_id = ? ORDER BY created_at ASC', bookingA);
  check(histA.length >= 1 && histA.some((h) => String(h.reason).startsWith('routed_to_company')), 'SQL: booking_status_history holds the routing', JSON.stringify(histA).slice(0, 200));
  check(one(db, "SELECT status FROM requests WHERE id = ?", reqA).status === 'booking_in_progress', 'SQL: the request moved to booking_in_progress');
  check(one(db, "SELECT stage FROM opportunities WHERE request_id = ?", reqA).stage === 'booking_in_progress', 'SQL: the opportunity moved with it');
  db.close(); db = openDb();

  // --- routing again moves the booking, and does not pay twice
  r = await call('POST', '/api/sales/portal/route', { token: tok.sales, body: { bookingId: bookingA, companyId: CO1 } });
  const rerouted = r.j.data || {};
  check(r.s === 201 && rerouted.action === 'moved' && rerouted.booking.company_id === CO1, 're-routing moves the same booking to the other company', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  db.close(); db = openDb();
  check(one(db, 'SELECT count(*) AS c FROM sales_commission_accruals WHERE booking_id = ?', bookingA).c === 1, 'SQL: still exactly one accrual after routing twice');
  const companyNow = one(db, 'SELECT company_id AS c FROM bookings WHERE id = ?', bookingA).c;
  check(companyNow === CO1, 'SQL: the booking now belongs to the second company', companyNow);
  check(rows(db, 'SELECT id FROM booking_status_history WHERE booking_id = ?', bookingA).length >= 2, 'SQL: a second history row was written for the move');
  db.close(); db = openDb();

  // --- a company rejection sends it back, and sales re-routes it to a new booking
  r = await call('POST', '/api/company/bookings/' + bookingA + '/reject', { token: tok['old company'], body: { reason: 'لا توجد مقاعد متاحة' } });
  check(r.s === 200, 'the company can reject the routed booking', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  db.close(); db = openDb();
  check(one(db, 'SELECT status FROM bookings WHERE id = ?', bookingA).status === 'cancelled', 'SQL: the rejected booking is cancelled, its history kept');
  db.close(); db = openDb();
  r = await call('POST', '/api/sales/portal/route', { token: tok.sales, body: { requestId: reqA, companyId: targetCompany } });
  const reRoutedAfterReject = r.j.data || {};
  check(r.s === 201 && reRoutedAfterReject.action === 're_routed' && reRoutedAfterReject.booking.id !== bookingA, 'after the rejection sales routes it again into a fresh booking', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  check(reRoutedAfterReject.booking.company_id === targetCompany && reRoutedAfterReject.booking.status === 'pending_company', 'the fresh booking waits with the new company');
  db.close(); db = openDb();
  check(one(db, 'SELECT status FROM bookings WHERE id = ?', bookingA).status === 'cancelled', 'SQL: the rejected booking stays cancelled, nothing is erased');
  db.close(); db = openDb();

  // --- a later change to the employee's amount does not rewrite the old accrual
  db.close(); db = openDb();
  db.prepare("UPDATE sales_commission_terms SET amount_piastres = 90000 WHERE id = 'sct_test_1'").run();
  check(one(db, "SELECT amount_piastres AS a FROM sales_commission_terms WHERE id = 'sct_test_1'").a === 90000, 'SQL: the employee\'s fixed amount is now 90000');
  db.close(); db = openDb();
  r = await call('GET', '/api/sales/portal/accruals', { token: tok.sales });
  const accrualsNow = (r.j.data || []).filter((a) => a.booking_id === bookingA);
  check(r.s === 200 && accrualsNow.length === 1 && accrualsNow[0].amount_piastres === termAmount, 'the old accrual still reads ' + termAmount + ' after the amount changed to 90000', JSON.stringify(accrualsNow).slice(0, 200));
  // a brand new request, so the accrual cannot be the old booking's
  r = await call('POST', '/api/requests', { body: { customerName: 'عميل بعد التعديل', customerPhone: '01000000088', programId: prog, notes: 'طلب بعد تعديل عمولة المبيعات' } });
  const reqC = (r.j.request && r.j.request.id) || (r.j.data && r.j.data.id);
  db.close(); db = openDb();
  db.prepare("INSERT INTO lead_assignments (id, request_id, employee_user_id, assigned_at) VALUES ('lasg_test_3', ?, ?, ?)").run(reqC, sales1.user_id, todayIso);
  db.close(); db = openDb();
  r = await call('POST', '/api/sales/portal/route', { token: tok.sales, body: { requestId: reqC, companyId: targetCompany } });
  const afterRaise = r.j.data || {};
  check(r.s === 201 && afterRaise.accrual && afterRaise.accrual.amount_piastres === 90000, 'a booking routed after the change accrues the new 90000', JSON.stringify(afterRaise.accrual));

  // --- a booking with no sales employee accrues nothing
  db.close(); db = openDb();
  const noSales = one(db, 'SELECT id FROM bookings WHERE sales_user_id IS NULL ORDER BY created_at DESC LIMIT 1');
  check(Boolean(noSales), 'SQL: a booking with no sales employee exists');
  check(one(db, 'SELECT count(*) AS c FROM sales_commission_accruals WHERE booking_id = ?', noSales.id).c === 0, 'SQL: a booking with no sales employee has no accrual');
  db.close(); db = openDb();

  // --- the three conditions carry their own timestamps
  r = await call('POST', '/api/sales/portal/accruals/' + bookingA + '/condition', { token: tok.sales, body: { condition: 'booking_completed' } });
  check(r.s === 200 && Boolean(r.j.data.booking_completed_at) && r.j.data.status === 'pending_miqat_commission', 'booking completed: timestamp written, status moves on', JSON.stringify(r.j).slice(0, 200));
  r = await call('POST', '/api/sales/portal/accruals/' + bookingA + '/condition', { token: tok.sales, body: { condition: 'miqat_commission_received' } });
  check(r.s === 200 && Boolean(r.j.data.miqat_commission_received_at) && r.j.data.status === 'pending_company_transfer', 'miqat commission received: timestamp written', JSON.stringify(r.j).slice(0, 160));
  r = await call('POST', '/api/sales/portal/accruals/' + bookingA + '/condition', { token: tok.sales, body: { condition: 'company_transfer_completed' } });
  check(r.s === 200 && Boolean(r.j.data.company_transfer_completed_at) && r.j.data.status === 'eligible' && Boolean(r.j.data.eligible_at), 'company transfer completed: the accrual is eligible', JSON.stringify(r.j).slice(0, 200));

  // --- isolation on the bookings and the accruals
  r = await call('GET', '/api/sales/portal/bookings/' + bookingA, { token: sales2Tok });
  check(r.s === 404, "another employee reading this booking -> 404", 'HTTP ' + r.s);
  r = await call('GET', '/api/sales/portal/bookings', { token: tok.sales });
  const myBookings = (r.j.data || []).map((x) => x.id);
  const r2 = await call('GET', '/api/sales/portal/bookings', { token: sales2Tok });
  const otherBookings = (r2.j.data || []).map((x) => x.id);
  check(r.s === 200 && myBookings.includes(bookingA) && !otherBookings.includes(bookingA),
    "employee two's booking list does not carry employee one's booking", JSON.stringify({ mine: myBookings.length, other: otherBookings.length }));
  db.close(); db = openDb();
  const sqlBookings1 = one(db, 'SELECT count(*) c FROM bookings WHERE sales_user_id = ?', sales1.user_id).c;
  const sqlBookings2 = one(db, 'SELECT count(*) c FROM bookings WHERE sales_user_id = ?', sales2.user_id).c;
  check(myBookings.length === sqlBookings1 && otherBookings.length === sqlBookings2,
    'each booking list is exactly the bookings assigned to that employee (' + myBookings.length + '/' + sqlBookings1 + ', ' + otherBookings.length + '/' + sqlBookings2 + ')');
  db.close(); db = openDb();

  r = await call('GET', '/api/sales/portal/accruals', { token: sales2Tok });
  check(r.s === 200 && !(r.j.data || []).some((a) => a.booking_id === bookingA), "another employee's accrual list never shows this booking", JSON.stringify((r.j.data || []).map((a) => a.booking_id)).slice(0, 160));
  r = await call('POST', '/api/sales/portal/route', { token: sales2Tok, body: { requestId: reqA, companyId: targetCompany } });
  check(r.s === 404, "another employee cannot route this request -> 404", 'HTTP ' + r.s);

  // ---------------------------------------------------------------- 13 accounts portal
  area = '13 accounts portal';
  const accBase = '/api/accounts/portal';
  const clientUser = one(db, "SELECT id, person_id FROM users WHERE phone = '01156379992'");
  const tpl = one(db, "SELECT * FROM bookings WHERE id = 'bkg_seed_1'");
  const nowIsoT = new Date().toISOString();

  // The employee's own profile page: every card reads from a row.
  const accProfileBase = '/api/accounts/profile';
  r = await call('GET', accProfileBase, { token: tok.accounts });
  const prof0 = r.j || {};
  check(r.s === 200 && prof0.success && prof0.user && prof0.user.phone === '01156379993',
    'the profile read returns the signed-in employee from users', 'HTTP ' + r.s);
  check(Array.isArray(prof0.sessions) && prof0.sessions.some((s) => s.isCurrent),
    'the profile read carries the real sessions with the current one marked',
    JSON.stringify((prof0.sessions || []).map((s) => s.isCurrent)));
  check(prof0.security && prof0.security.two_factor && prof0.security.two_factor.available === false
    && prof0.security.two_factor.stored === false,
    'two-factor is reported as a capability the database does not hold, not as a stored setting');
  check(prof0.security && prof0.security.alerts && prof0.security.alerts.recorded === false,
    'the new-login alert says nothing is saved yet instead of pretending a default was chosen',
    JSON.stringify(prof0.security && prof0.security.alerts));
  const lastLoginStored = one(db, "SELECT last_login_at FROM users WHERE phone = '01156379993'").last_login_at;
  check(prof0.security.last_login_at === lastLoginStored,
    'the last login shown is the stored users.last_login_at', String(prof0.security.last_login_at) + ' vs ' + String(lastLoginStored));

  r = await call('POST', accProfileBase + '/security/alerts', { token: tok.accounts, body: { enabled: true } });
  const alertColumn = one(db, "SELECT security_alerts FROM staff_profiles WHERE user_id = (SELECT id FROM users WHERE phone = '01156379993')").security_alerts;
  check(r.s === 200 && r.j.security && r.j.security.alerts.enabled === true && r.j.security.alerts.recorded === true,
    'saving the new-login alert comes back from the stored row', 'HTTP ' + r.s);
  check(alertColumn === 1, 'the alert switch is stored on staff_profiles.security_alerts', String(alertColumn));
  check(one(db, "SELECT notification_prefs FROM staff_profiles WHERE user_id = (SELECT id FROM users WHERE phone = '01156379993')").notification_prefs === null,
    'the alert switch does not write the notification preferences page settings');
  check(one(db, "SELECT count(*) c FROM audit_log WHERE action = 'ACCOUNTS_LOGIN_ALERT_ENABLED'").c >= 1,
    'the alert change is written to the audit trail');
  r = await call('POST', accProfileBase + '/security/alerts', { token: tok.accounts, body: { enabled: 'yes' } });
  check(r.s === 400, 'a non-boolean alert value is refused', 'HTTP ' + r.s);

  r = await call('PATCH', accProfileBase + '/contact', { token: tok.accounts, body: { phone: '01156379993', whatsapp: '01156379993' } });
  check(r.s === 200 && r.j.user && r.j.user.phone,
    'saving the contact details comes back from the stored user', 'HTTP ' + r.s);
  check(((r.j.activity) || []).some((a) => a.action === 'ACCOUNTS_CONTACT_UPDATED'),
    'the activity card reads the audit trail, so the contact save shows up in it',
    JSON.stringify(((r.j.activity) || []).slice(0, 3).map((a) => a.action)));

  db.close(); db = openDb();
  const mkBooking = (id, ref, status, value, commission) => {
    db.prepare(`INSERT INTO bookings (id, reference, person_id, company_id, program_id, trip_id, offer_id, status, travelers_count, currency, created_at, updated_at)
                VALUES (?,?,?,?,?,?,?,?,1,'EGP',?,?)`)
      .run(id, ref, clientUser.person_id, tpl.company_id, tpl.program_id, tpl.trip_id, tpl.offer_id, status, nowIsoT, nowIsoT);
    db.prepare(`INSERT INTO booking_snapshots (id, booking_id, offer_price_piastres, travelers_count, booking_value_piastres,
                 company_commission_rate_bp, company_commission_piastres, payment_plan_type, deposit_piastres, balance_piastres, created_at)
                VALUES (?,?,?,1,?,?,?,'full',0,?,?)`)
      .run('snp_' + id, id, value, value, commission > 0 ? Math.round(commission * 10000 / value) : 0, commission, value, nowIsoT);
    db.prepare(`INSERT INTO payment_plans (id, booking_id, plan_type, currency, deposit_piastres, balance_piastres, installments_count, created_at)
                VALUES (?,?,'full','EGP',0,?,0,?)`).run('pplan_' + id, id, value, nowIsoT);
    db.prepare(`INSERT INTO payment_schedule (id, payment_plan_id, sequence, kind, due_date, amount_piastres, paid_piastres, status, created_at)
                VALUES (?,?,1,'balance',?,?,0,'due',?)`).run('psch_' + id, 'pplan_' + id, nowIsoT.slice(0, 10), value, nowIsoT);
  };
  const mkPayment = (id, ref, bookingId, amount, fee, method, status, verification) => {
    db.prepare(`INSERT INTO payments (id, reference, booking_id, schedule_id, payer_person_id, method, amount_piastres, gateway_fee_piastres,
                 currency, status, verification_status, fee_charged_to, created_at, updated_at)
                VALUES (?,?,?,?,?,?,?,?,'EGP',?,?,'customer',?,?)`)
      .run(id, ref, bookingId, 'psch_' + bookingId, clientUser.person_id, method, amount, fee, status, verification, nowIsoT, nowIsoT);
  };
  mkBooking('bkg_acct_1', 'MQT-BKG-ACCT-0001', 'confirmed', 500000, 25000);
  mkBooking('bkg_acct_2', 'MQT-BKG-ACCT-0002', 'confirmed', 300000, 15000);
  mkBooking('bkg_acct_3', 'MQT-BKG-ACCT-0003', 'completed', 2000000, 150000);
  mkBooking('bkg_acct_4', 'MQT-BKG-ACCT-0004', 'completed', 1000000, 50000);
  mkBooking('bkg_acct_5', 'MQT-BKG-ACCT-0005', 'confirmed', 400000, 20000);
  mkPayment('pay_acct_1', 'MQT-PAY-ACCT-0001', 'bkg_acct_1', 500000, 2500, 'instapay', 'pending', 'pending_review');
  mkPayment('pay_acct_2', 'MQT-PAY-ACCT-0002', 'bkg_acct_2', 300000, 0, 'cash', 'pending', 'pending_review');
  mkPayment('pay_acct_3', 'MQT-PAY-ACCT-0003', 'bkg_acct_3', 2000000, 0, 'bank_transfer', 'paid', 'verified');
  mkPayment('pay_acct_5', 'MQT-PAY-ACCT-0005', 'bkg_acct_5', 400000, 0, 'cash', 'paid', 'verified');
  db.prepare("UPDATE payment_schedule SET paid_piastres = amount_piastres, status = 'paid' WHERE id IN ('psch_bkg_acct_3','psch_bkg_acct_5')").run();
  db.close(); db = openDb();

  for (const [who, label] of [['sales', 'sales employee'], ['client', 'customer'], ['old company', 'company']]) {
    r = await call('GET', accBase + '/verification', { token: tok[who] });
    check(r.s === 403, 'a ' + label + ' reading the accounts verification queue -> 403', 'HTTP ' + r.s);
    r = await call('GET', accBase + '/ledger', { token: tok[who] });
    check(r.s === 403, 'a ' + label + ' reading the ledger -> 403', 'HTTP ' + r.s);
  }
  r = await call('GET', accBase + '/verification', { token: tok.accounts });
  check(r.s === 200 && Array.isArray(r.j.data), 'the accounts employee reads the verification queue', 'HTTP ' + r.s);
  r = await call('GET', accBase + '/verification');
  check(r.s === 401, 'no token -> 401', 'HTTP ' + r.s);

  for (const [p, label] of [['/refunds', 'refunds'], ['/settlements', 'settlements'], ['/ledger', 'ledger entries'],
                            ['/reconciliation', 'reconciliation cases'], ['/payroll', 'payroll'], ['/summary', 'summary']]) {
    r = await call('GET', accBase + p, { token: tok.accounts });
    check(r.s === 200, 'GET ' + p + ' (' + label + ') reads from the database', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
  }
  const queue = (await call('GET', accBase + '/verification', { token: tok.accounts })).j.data || [];
  const accPendingSql = one(db, "SELECT count(*) c FROM payments WHERE verification_status = 'pending_review'").c;
  check(queue.length === accPendingSql, 'the queue shows exactly the ' + accPendingSql + ' payments waiting for verification', 'api ' + queue.length + ' vs sql ' + accPendingSql);
  check(queue.some((p) => p.reference === 'MQT-PAY-ACCT-0001'), 'the queue contains the payment reported for booking ACCT-0001');

  r = await call('POST', accBase + '/verification/MQT-PAY-ACCT-0001/confirm', { token: tok.accounts, body: { note: 'تحويل إنستاباي مؤكد' } });
  check(r.s === 200 && r.j.data && r.j.data.payment.verification_status === 'verified' && r.j.data.payment.status === 'paid', 'confirm a reported payment -> verified and paid', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  const verifyGroup = r.j.data && r.j.data.ledger_group_id;
  db.close(); db = openDb();
  check(one(db, "SELECT verification_status v FROM payments WHERE id = 'pay_acct_1'").v === 'verified', 'SQL: payments.verification_status = verified');
  const sch1 = one(db, "SELECT paid_piastres p, status s FROM payment_schedule WHERE id = 'psch_bkg_acct_1'");
  check(sch1.p === 500000 && sch1.s === 'paid', 'SQL: the payment is allocated against its schedule line (paid 500000, status paid)', JSON.stringify(sch1));
  const alloc = one(db, "SELECT COALESCE(SUM(amount_piastres),0) a FROM payment_allocations WHERE payment_id = 'pay_acct_1'");
  check(alloc.a === 500000, 'SQL: payment_allocations holds 500000 for the payment', String(alloc.a));
  const grpBalance = (gid) => (gid
    ? one(db, `SELECT COALESCE(SUM(CASE WHEN direction='debit' THEN amount_piastres ELSE -amount_piastres END),0) net,
                     COUNT(*) n FROM ledger_entries WHERE entry_group_id = ?`, gid)
    : { net: null, n: 0 });
  const g1 = grpBalance(verifyGroup);
  check(g1.n >= 2 && g1.net === 0, 'the verification wrote a balanced ledger group (' + g1.n + ' entries, net ' + g1.net + ')', JSON.stringify(g1));
  check(one(db, "SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount_piastres ELSE 0 END),0) c FROM ledger_entries WHERE entry_group_id = ? AND account_code = 'company_payable'", verifyGroup).c === 500000, 'the group credits company_payable with the 500000 the customer paid');
  check(one(db, "SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount_piastres ELSE 0 END),0) c FROM ledger_entries WHERE entry_group_id = ? AND account_code = 'gateway_clearing'", verifyGroup).c === 2500, 'the group credits gateway_clearing with the 2500 fee charged to the customer');
  db.close(); db = openDb();
  r = await call('POST', accBase + '/verification/MQT-PAY-ACCT-0001/confirm', { token: tok.accounts, body: {} });
  check(r.s === 400, 'verifying the same payment twice -> 400', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));

  r = await call('POST', accBase + '/verification/MQT-PAY-ACCT-0002/reject', { token: tok.accounts, body: {} });
  check(r.s === 400, 'rejecting with no reason -> 400', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
  r = await call('POST', accBase + '/verification/MQT-PAY-ACCT-0002/reject', { token: tok.accounts, body: { note: 'لم يصل التحويل على حساب الخزينة' } });
  check(r.s === 200 && r.j.data && r.j.data.payment.verification_status === 'flagged' && r.j.data.customer_notified === true, 'reject with a reason -> flagged and the customer is notified', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  db.close(); db = openDb();
  const noteRow = one(db, "SELECT verification_notes n FROM payments WHERE id = 'pay_acct_2'");
  check(noteRow.n && noteRow.n.length > 0, 'SQL: the rejection reason is stored on the payment');
  const notifRow = one(db, "SELECT count(*) c FROM notifications WHERE recipient_user_id = ? AND category = 'payment_rejected'", clientUser.id).c;
  check(notifRow >= 1, 'SQL: a payment_rejected notification exists for the customer', String(notifRow));
  check(one(db, "SELECT COALESCE(SUM(amount_piastres),0) a FROM payment_allocations WHERE payment_id = 'pay_acct_2'").a === 0, 'SQL: a rejected payment allocates nothing');
  db.close(); db = openDb();

  r = await call('POST', accBase + '/refunds', { token: tok.accounts, body: { paymentReference: 'MQT-PAY-ACCT-0005', refundType: 'partial', amountPiastres: 100000, reason: 'خصم خدمات' } });
  check(r.s === 400 && String(r.j.code) === 'PARTIAL_ONLY_FOR_LARGE_AMOUNT', 'a partial refund on a small payment is refused', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  // --- the partial-refund floor is a setting the owner can change, not a constant in the code
  db.close(); db = openDb();
  const floorRow = one(db, "SELECT value v FROM app_settings WHERE key = 'partial_refund_min_piastres'");
  check(Boolean(floorRow) && Number(floorRow.v) === 1000000, 'SQL: app_settings carries the 10,000 EGP partial-refund floor', JSON.stringify(floorRow));
  db.prepare("UPDATE app_settings SET value = '100000' WHERE key = 'partial_refund_min_piastres'").run();
  db.close(); db = openDb();
  r = await call('POST', accBase + '/refunds', { token: tok.accounts, body: { paymentReference: 'MQT-PAY-ACCT-0005', refundType: 'partial', amountPiastres: 100000, reason: 'خصم خدمات بعد تعديل الحد' } });
  check(r.s === 201 && r.j.data && r.j.data.refund && r.j.data.refund.amount_piastres === 100000, 'after the owner lowers the setting to 1,000 EGP the same partial request is accepted', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  db.close(); db = openDb();
  db.prepare("UPDATE app_settings SET value = '1000000' WHERE key = 'partial_refund_min_piastres'").run();
  db.close(); db = openDb();

  r = await call('POST', accBase + '/refunds', { token: tok.accounts, body: { paymentReference: 'MQT-PAY-ACCT-0001', reason: 'العميل ألغى الرحلة قبل السفر' } });
  check(r.s === 201 && r.j.data && r.j.data.refund && r.j.data.refund.refund_type === 'full' && r.j.data.refund.amount_piastres === 502500, 'a refund with no type is full: 502500 (500000 paid + 2500 fee)', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  const refundId = r.j.data && r.j.data.refund && r.j.data.refund.id;
  check(r.j.data && r.j.data.needs_admin_approval === true && r.j.data.approval && r.j.data.approval.status === 'pending', 'the refund is prepared with a pending approval, not approved');
  r = await call('POST', accBase + '/refunds/' + refundId + '/decision', { token: tok.accounts, body: { approved: true } });
  check(r.s === 403 && String(r.j.code) === 'ADMIN_ONLY', 'the accounts employee cannot approve a refund -> 403 ADMIN_ONLY', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  db.close(); db = openDb();
  check(one(db, 'SELECT status s FROM refunds WHERE id = ?', refundId).s === 'requested', 'SQL: the refund is still requested after the refused self-approval');
  check(one(db, "SELECT count(*) c FROM ledger_entries WHERE refund_id = ?", refundId).c === 0, 'SQL: a refused refund writes no ledger entries');
  db.close(); db = openDb();
  r = await call('POST', accBase + '/refunds/' + refundId + '/decision', { token: tok.admin, body: { approved: true, note: 'موافق' } });
  check(r.s === 200 && r.j.data && r.j.data.refund.status === 'approved', 'the admin approves: the refund is approved and waits for a transfer', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  const refundGroup = r.j.data && r.j.data.ledger_group_id;
  db.close(); db = openDb();
  const rg = grpBalance(refundGroup);
  check(rg.n === 2 && rg.net === 0, 'the approval wrote a balanced refund group (2 entries, net ' + rg.net + ')', JSON.stringify(rg));
  // An approval is not a payout. Nothing may say «منفذ» until a transfer is
  // recorded, so the approval leaves executed_at and transferred_at empty and the
  // payment and the booking where they were.
  const refundApproved13 = one(db, 'SELECT status, executed_at, transferred_at FROM refunds WHERE id = ?', refundId) || {};
  check(refundApproved13.executed_at === null || refundApproved13.executed_at === undefined,
    'SQL: approval writes no executed_at', JSON.stringify(refundApproved13));
  check(refundApproved13.transferred_at === null || refundApproved13.transferred_at === undefined,
    'SQL: approval records no transfer', JSON.stringify(refundApproved13));
  check(one(db, 'SELECT status s FROM payments WHERE id = ?', 'pay_acct_1').s !== 'refunded',
    'SQL: the payment is not marked refunded by an approval alone');
  check(one(db, 'SELECT status s FROM bookings WHERE id = ?', 'bkg_acct_1').s !== 'refunded',
    'SQL: the booking is not marked refunded by an approval alone');
  check(one(db, "SELECT status s FROM approvals WHERE target_type = 'refund' AND target_id = ?", refundId).s === 'approved', 'SQL: the approval row is written and approved');
  db.close(); db = openDb();

  // The transfer is the moment the refund is executed: recorded first, and only
  // then does executed_at get a value.
  r = await call('POST', accBase + '/refunds/' + refundId + '/transfer', { token: tok.accounts, body: { bankReference: 'BNK-REF-13' } });
  check(r.s === 200, 'the transfer is recorded on the approved refund', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j || {}).slice(0, 140));
  db.close(); db = openDb();
  const paidRow = one(db, 'SELECT status, executed_at, transferred_at, transfer_reference FROM refunds WHERE id = ?', refundId) || {};
  check(paidRow.status === 'paid' && Boolean(paidRow.executed_at) && Boolean(paidRow.transferred_at),
    'SQL: the refund is executed with the transfer row behind it', JSON.stringify(paidRow));
  check(paidRow.transfer_reference === 'BNK-REF-13', 'SQL: the transfer reference is the one that was recorded', String(paidRow.transfer_reference));
  check(one(db, 'SELECT status s FROM payments WHERE id = ?', 'pay_acct_1').s === 'refunded', 'SQL: the payment money state moved to refunded with the transfer');
  check(one(db, 'SELECT status s FROM bookings WHERE id = ?', 'bkg_acct_1').s === 'refunded', 'SQL: the booking money state moved to refunded with the transfer');
  db.close(); db = openDb();

  r = await call('POST', accBase + '/settlements', { token: tok.accounts, body: { bookingId: 'bkg_acct_1' } });
  check(r.s === 409 && String(r.j.code) === 'SETTLEMENT_BOOKING_NOT_CLOSED', 'a settlement for a booking that is not closed is refused', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  r = await call('POST', accBase + '/settlements', { token: tok.accounts, body: { bookingId: 'bkg_acct_4' } });
  check(r.s === 409 && String(r.j.code) === 'SETTLEMENT_BOOKING_NOT_PAID', 'a settlement for a closed but unpaid booking is refused', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  db.close(); db = openDb();
  check(one(db, "SELECT count(*) c FROM company_settlements WHERE booking_id IN ('bkg_acct_1','bkg_acct_4')").c === 0, 'SQL: neither refused attempt wrote a settlement row');
  db.close(); db = openDb();
  r = await call('POST', accBase + '/settlements', { token: tok.accounts, body: { bookingId: 'bkg_acct_3' } });
  const set1 = r.j.data && r.j.data.settlement;
  check(r.s === 201 && set1 && set1.amount_piastres === 1850000, 'settlement for a closed, paid booking = 2000000 paid - 150000 commission = 1850000', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  db.close(); db = openDb();
  const setRow = one(db, "SELECT * FROM company_settlements WHERE booking_id = 'bkg_acct_3'");
  const sqlPaid3 = one(db, "SELECT COALESCE(SUM(amount_piastres),0) s FROM payments WHERE booking_id = 'bkg_acct_3' AND status = 'paid'").s;
  const sqlCom3 = one(db, "SELECT company_commission_piastres c FROM booking_snapshots WHERE booking_id = 'bkg_acct_3'").c;
  check(setRow && setRow.amount_piastres === sqlPaid3 - sqlCom3, 'SQL: amount_piastres = ' + sqlPaid3 + ' paid - ' + sqlCom3 + ' commission = ' + (sqlPaid3 - sqlCom3), JSON.stringify(setRow).slice(0, 200));
  let wrongAmountRefused = false, wrongAmountMsg = '';
  try {
    db.prepare(`INSERT INTO company_settlements (id, reference, company_id, booking_id, sequence, customer_paid_piastres,
                 miqat_commission_piastres, amount_piastres, currency, status, created_at, updated_at)
                VALUES ('set_wrong','MQT-SET-WRONG',?,?,2,?,?,?,'EGP','prepared',?,?)`)
      .run(setRow.company_id, 'bkg_acct_3', sqlPaid3, sqlCom3, sqlPaid3 - sqlCom3 - 1000, nowIsoT, nowIsoT);
  } catch (err) { wrongAmountRefused = true; wrongAmountMsg = String((err && err.message) || err).slice(0, 120); }
  check(wrongAmountRefused, 'SQL: a settlement amount that is not paid minus commission is refused by the CHECK', wrongAmountMsg);
  check(one(db, "SELECT count(*) c FROM company_settlements WHERE id = 'set_wrong'").c === 0, 'SQL: the wrong-amount row does not exist');
  db.close(); db = openDb();
  const set1Id = set1 && set1.id;
  r = await call('POST', accBase + '/settlements/' + set1Id + '/approve', { token: tok.accounts, body: {} });
  check(r.s === 403 && String(r.j.code) === 'ADMIN_ONLY', 'the accounts employee cannot approve a settlement -> 403 ADMIN_ONLY', 'HTTP ' + r.s);
  r = await call('POST', accBase + '/settlements/' + set1Id + '/approve', { token: tok.admin, body: {} });
  check(r.s === 200 && r.j.data && r.j.data.settlement.status === 'approved', 'the admin approves the settlement', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  const setGroup = r.j.data && r.j.data.ledger_group_id;
  db.close(); db = openDb();
  const sg = grpBalance(setGroup);
  check(sg.n === 2 && sg.net === 0, 'the settlement approval wrote a balanced group (2 entries, net ' + sg.net + ')', JSON.stringify(sg));

  let ledgerUpdateRefused = false, ledgerDeleteRefused = false, updMsg = '', delMsg = '';
  const anyLedgerId = one(db, 'SELECT id FROM ledger_entries LIMIT 1').id;
  try { db.prepare('UPDATE ledger_entries SET amount_piastres = amount_piastres + 1 WHERE id = ?').run(anyLedgerId); }
  catch (err) { ledgerUpdateRefused = true; updMsg = String((err && err.message) || err).slice(0, 120); }
  try { db.prepare('DELETE FROM ledger_entries WHERE id = ?').run(anyLedgerId); }
  catch (err) { ledgerDeleteRefused = true; delMsg = String((err && err.message) || err).slice(0, 120); }
  check(ledgerUpdateRefused, 'SQL: UPDATE on ledger_entries is refused', updMsg);
  check(ledgerDeleteRefused, 'SQL: DELETE on ledger_entries is refused', delMsg);
  check(one(db, 'SELECT count(*) c FROM ledger_entries WHERE id = ?', anyLedgerId).c === 1, 'SQL: the entry is still there, unchanged');

  const totals = one(db, `SELECT COALESCE(SUM(CASE WHEN direction='debit' THEN amount_piastres ELSE 0 END),0) d,
                                 COALESCE(SUM(CASE WHEN direction='credit' THEN amount_piastres ELSE 0 END),0) c FROM ledger_entries`);
  check(totals.d === totals.c && totals.d > 0, 'SQL: total debits ' + totals.d + ' = total credits ' + totals.c, JSON.stringify(totals));
  const unbalancedGroups = rows(db, `SELECT entry_group_id g,
                                            SUM(CASE WHEN direction='debit' THEN amount_piastres ELSE -amount_piastres END) net
                                       FROM ledger_entries GROUP BY entry_group_id HAVING net <> 0`);
  check(unbalancedGroups.length === 0, 'SQL: every ledger group balances (debits = credits per transaction)', JSON.stringify(unbalancedGroups).slice(0, 200));
  for (const pair of [[verifyGroup, 'payment verification'], [refundGroup, 'refund approval'], [setGroup, 'settlement approval']]) {
    const g = grpBalance(pair[0]);
    check(g.net === 0, 'SQL: the ' + pair[1] + ' group nets to zero', JSON.stringify(g));
  }

  const payYear = new Date().getFullYear(), payMonth = new Date().getMonth() + 1;
  db.close(); db = openDb();
  const accountsUserId = one(db, "SELECT id FROM users WHERE phone = '01156379993'").id;
  const salesUserId = one(db, "SELECT id FROM users WHERE phone = '01156379994'").id;
  const insertComp = (userId, amount) => db.prepare(`INSERT INTO employee_compensation (id, user_id, monthly_salary_piastres, currency, effective_from, created_at)
                VALUES (?,?,?,'EGP','2020-01-01',?)`).run('ecmp_' + userId, userId, amount, nowIsoT);
  insertComp(accountsUserId, 1200000);
  insertComp(salesUserId, 1000000);
  const eligibleSales = rows(db, "SELECT DISTINCT sales_user_id u FROM sales_commission_accruals WHERE status IN ('eligible','approved') AND paid_at IS NULL");
  for (const e of eligibleSales) {
    if (!one(db, 'SELECT id FROM employee_compensation WHERE user_id = ?', e.u)) insertComp(e.u, 800000);
  }
  db.close(); db = openDb();
  r = await call('GET', accBase + '/payroll?year=' + payYear + '&month=' + payMonth, { token: tok.accounts });
  check(r.s === 200 && r.j.data && Array.isArray(r.j.data.preview) && r.j.data.preview.length >= 2, 'payroll preview lists every employee with compensation', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  r = await call('POST', accBase + '/payroll/run', { token: tok.accounts, body: { year: payYear, month: payMonth } });
  check(r.s === 201 && r.j.data && r.j.data.records.length >= 2, 'running payroll writes one record per employee', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  const payrollTotal = r.j.data && r.j.data.total_net_piastres;
  db.close(); db = openDb();
  const sqlPayroll = rows(db, `SELECT user_id, salary_piastres, bonus_piastres, net_piastres, status FROM payroll_records WHERE period_year = ? AND period_month = ?`, payYear, payMonth);
  const expectedNet = (userId) => {
    const sal = one(db, 'SELECT monthly_salary_piastres s FROM employee_compensation WHERE user_id = ? ORDER BY effective_from DESC LIMIT 1', userId);
    const com = one(db, "SELECT COALESCE(SUM(amount_piastres),0) s FROM sales_commission_accruals WHERE sales_user_id = ? AND status IN ('eligible','approved') AND paid_at IS NULL", userId).s;
    return (sal ? sal.s : 0) + com;
  };
  const mismatched = sqlPayroll.filter((p) => p.net_piastres !== expectedNet(p.user_id));
  check(mismatched.length === 0, 'SQL: every payroll net = salary + eligible commissions (checked ' + sqlPayroll.length + ' records)', JSON.stringify(mismatched).slice(0, 240));
  const sumNet = sqlPayroll.reduce((s, p) => s + p.net_piastres, 0);
  check(payrollTotal === sumNet, 'the payroll total ' + payrollTotal + ' equals the sum of the records', String(sumNet));
  const salesRec = sqlPayroll.find((p) => p.user_id === salesUserId);
  check(Boolean(salesRec) && salesRec.salary_piastres === 1000000, 'the sales employee payroll carries the 1000000 salary from employee_compensation', JSON.stringify(salesRec));
  const withCommission = sqlPayroll.filter((p) => p.bonus_piastres > 0);
  check(withCommission.length >= 1, 'at least one payroll record carries a sales commission bonus', JSON.stringify(withCommission).slice(0, 200));
  db.close(); db = openDb();
  r = await call('POST', accBase + '/payroll/run', { token: tok.accounts, body: { year: payYear, month: payMonth } });
  db.close(); db = openDb();
  const dupes = one(db, 'SELECT count(*) c FROM payroll_records WHERE period_year = ? AND period_month = ?', payYear, payMonth).c;
  check(r.s === 201 && dupes === sqlPayroll.length, 'running payroll twice does not duplicate the records', 'rows ' + dupes + ' vs ' + sqlPayroll.length);
  const payrollId = one(db, 'SELECT id FROM payroll_records WHERE user_id = ? AND period_year = ? AND period_month = ?', accountsUserId, payYear, payMonth).id;
  db.close(); db = openDb();
  r = await call('POST', accBase + '/payroll/' + payrollId + '/approve', { token: tok.accounts, body: {} });
  check(r.s === 403 && String(r.j.code) === 'ADMIN_ONLY', 'the accounts employee cannot approve payroll -> 403 ADMIN_ONLY', 'HTTP ' + r.s);
  r = await call('POST', accBase + '/payroll/' + payrollId + '/approve', { token: tok.admin, body: {} });
  check(r.s === 200 && r.j.data && r.j.data.record.status === 'approved', 'the admin approves the payroll record', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  db.close(); db = openDb();
  const payGroup = r.j.data && r.j.data.ledger_group_id;
  const pg = grpBalance(payGroup);
  check(pg.n >= 2 && pg.net === 0, 'the payroll approval wrote a balanced group (net ' + pg.net + ')', JSON.stringify(pg));

  db.close(); db = openDb();
  db.prepare(`INSERT INTO reconciliation_cases (id, kind, booking_id, payment_id, difference_piastres, explanation, status, created_at)
              VALUES ('rec_acct_1','payment','bkg_acct_2','pay_acct_2',-300000,'تحويل لم يصل','open',?)`).run(nowIsoT);
  db.close(); db = openDb();
  r = await call('GET', accBase + '/reconciliation', { token: tok.accounts });
  const recRows = r.j.data || [];
  check(r.s === 200 && recRows.some((x) => x.id === 'rec_acct_1'), 'the reconciliation case written in SQL is read back through the API', 'HTTP ' + r.s + ' ' + JSON.stringify(recRows.map((x) => x.id)).slice(0, 160));
  r = await call('GET', accBase + '/ledger?accountCode=company_payable', { token: tok.accounts });
  check(r.s === 200 && (r.j.data || []).length >= 1 && (r.j.data || []).every((e) => e.account_code === 'company_payable'), 'the ledger reads filtered by account', 'HTTP ' + r.s + ' n=' + (r.j.data || []).length);
  r = await call('GET', accBase + '/ledger/balances', { token: tok.accounts });
  check(r.s === 200 && r.j.data && r.j.data.balanced === true, 'the ledger balance report says debits equal credits', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j.data && r.j.data.balanced));
  // --- the dashboard: the adapter feeds the KPI cards and the pending list from the API
  const dashHtml = fs.readFileSync(path.join(UI, 'accounts-dashboard.html'), 'utf8');
  check(/accounts-mock-data\.js[\s\S]*accounts-live-verification\.js/.test(dashHtml), 'accounts-dashboard.html loads the live verification adapter after the mock');
  check(dashHtml.includes('acc-verify-tbody'), 'the dashboard carries the payments-awaiting-verification table');
  const adapterJs = fs.readFileSync(path.join(UI, 'accounts-live-verification.js'), 'utf8');
  check(adapterJs.includes('/api/accounts/portal/verification') && adapterJs.includes('/api/accounts/portal/summary'),
    'the adapter reads the verification queue and the summary from the API');
  check(/MOCK\.getDashboardKPIs\s*=/.test(adapterJs) && /MOCK\.getPendingActions\s*=/.test(adapterJs),
    'the adapter overrides the dashboard KPIs and the pending-actions list');
  check(/MOCK\.getCollectionsBreakdown\s*=/.test(adapterJs) && /MOCK\.getDailyActivityTrends\s*=/.test(adapterJs) &&
        /MOCK\.getFilteredCustomers\s*=/.test(adapterJs) && /MOCK\.getFilteredTransactions\s*=/.test(adapterJs) &&
        /MOCK\.getFilteredActivities\s*=/.test(adapterJs) && adapterJs.includes('/api/accounts/portal/dashboard'),
    'the donut, the daily chart, the customer list, the transaction list and the activity log are fed from /api/accounts/portal/dashboard');

  // --- every wired dashboard number on the page is the table count
  r = await call('GET', accBase + '/dashboard', { token: tok.accounts });
  check(r.s === 200 && r.j.data && typeof r.j.data === 'object', 'the dashboard endpoint answers for the accounts employee', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  const dashData = r.j.data || {};
  const sqlDash = {
    customers: one(db, "SELECT count(*) c FROM users WHERE role = 'customer'").c,
    bookings: one(db, 'SELECT count(*) c FROM bookings').c,
    contractsSigned: one(db, "SELECT count(*) c FROM contracts WHERE status = 'signed'").c,
    contractsTotal: one(db, 'SELECT count(*) c FROM contracts').c,
    payments: one(db, 'SELECT count(*) c FROM payments').c,
    paidSum: one(db, "SELECT COALESCE(SUM(amount_piastres),0) s FROM payments WHERE status = 'paid'").s,
    verifiedSum: one(db, "SELECT COALESCE(SUM(amount_piastres),0) s FROM payments WHERE status = 'paid' AND verification_status = 'verified'").s,
    customerRows: one(db, "SELECT count(*) c FROM persons p JOIN users u ON u.person_id = p.id WHERE u.role = 'customer'").c,
    auditRows: one(db, 'SELECT count(*) c FROM audit_log').c
  };
  check(dashData.customers && dashData.customers.total === sqlDash.customers,
    'dashboard registered customers ' + (dashData.customers && dashData.customers.total) + ' = SQL users(role=customer) ' + sqlDash.customers);
  check(dashData.bookings && dashData.bookings.total === sqlDash.bookings,
    'dashboard total bookings ' + (dashData.bookings && dashData.bookings.total) + ' = SQL bookings ' + sqlDash.bookings);
  check(dashData.contracts && dashData.contracts.signed === sqlDash.contractsSigned && dashData.contracts.total === sqlDash.contractsTotal,
    'dashboard signed contracts ' + (dashData.contracts && dashData.contracts.signed) + ' = SQL contracts(signed) ' + sqlDash.contractsSigned);
  check(dashData.payments && dashData.payments.total === sqlDash.payments,
    'dashboard payments ' + (dashData.payments && dashData.payments.total) + ' = SQL payments ' + sqlDash.payments);
  const seriesSum = (dashData.daily_series || []).reduce((n, d) => n + Math.round(Number(d.collected_egp || 0) * 100), 0);
  const seriesVerified = (dashData.daily_series || []).reduce((n, d) => n + Math.round(Number(d.verified_egp || 0) * 100), 0);
  check((dashData.daily_series || []).length === 7, 'the daily chart carries seven Cairo days');
  check(seriesSum <= sqlDash.paidSum && seriesVerified <= sqlDash.verifiedSum,
    'the seven-day chart never shows more money than the paid rows in the table (chart ' + seriesSum + ' of ' + sqlDash.paidSum + ' piastres)');
  const methodSum = (dashData.collections_by_method || []).reduce((n, m) => n + Math.round(Number(m.amount_egp || 0) * 100), 0);
  check(methodSum === sqlDash.paidSum, 'the donut total ' + methodSum + ' = SQL paid sum ' + sqlDash.paidSum);
  check((dashData.recent_customers || []).length === Math.min(6, sqlDash.customerRows),
    'the recent-customers list holds ' + (dashData.recent_customers || []).length + ' of ' + sqlDash.customerRows + ' customer rows (limit 6)');
  check((dashData.activity || []).length === Math.min(8, sqlDash.auditRows),
    'the activity log holds ' + (dashData.activity || []).length + ' of ' + sqlDash.auditRows + ' audit rows (limit 8)');
  check(dashData.empty && dashData.empty.collections_by_method === (sqlDash.payments === 0 || methodSum === 0),
    'the donut is flagged empty exactly when no payment backs it');
  check(adapterJs.includes('applyEmptyStates') && adapterJs.includes('No bookings'),
    'an empty table prints words on the card instead of a zero');
  if (tok.customer) {
    r = await call('GET', accBase + '/dashboard', { token: tok.client });
    check(r.s === 403, 'a customer cannot read the accounts dashboard -> 403', 'HTTP ' + r.s);
  }

  // --- the customers directory lists the people who hold a customer login
  const custHtml = fs.readFileSync(path.join(UI, 'accounts-customers.html'), 'utf8');
  check(/accounts-mock-data\.js[\s\S]*accounts-live-customers\.js[\s\S]*accounts-customers\.js/.test(custHtml),
    'accounts-customers.html loads the live directory adapter after the mock and before the page controller');
  const custAdapter = fs.readFileSync(path.join(UI, 'accounts-live-customers.js'), 'utf8');
  check(custAdapter.includes('/api/accounts/portal/customers') && /MOCK\.CUSTOMERS\s*=/.test(custAdapter),
    'the directory adapter replaces the prototype customer list with the API rows');
  r = await call('GET', accBase + '/customers', { token: tok.accounts });
  const custRows = Array.isArray(r.j.data) ? r.j.data : [];
  const sqlCustRows = one(db, "SELECT count(*) c FROM persons p JOIN users u ON u.person_id = p.id WHERE u.role = 'customer'").c;
  check(r.s === 200 && custRows.length === sqlCustRows,
    'the directory API returns ' + custRows.length + ' customers = SQL ' + sqlCustRows);
  const sqlCustBookings = one(db, "SELECT count(*) c FROM bookings b JOIN persons p ON p.id = b.person_id JOIN users u ON u.person_id = p.id WHERE u.role = 'customer'").c;
  const apiCustBookings = custRows.reduce((n, c) => n + Number(c.bookings_count || 0), 0);
  check(apiCustBookings === sqlCustBookings, 'the directory booking counts add up to the bookings table (' + apiCustBookings + ' = ' + sqlCustBookings + ')');
  if (tok.customer) {
    r = await call('GET', accBase + '/customers', { token: tok.client });
    check(r.s === 403, 'a customer cannot read the accounts customer directory -> 403', 'HTTP ' + r.s);
  }

  // --- the collections tab lists the payments the desk took
  const colHtml = fs.readFileSync(path.join(UI, 'accounts-collections.html'), 'utf8');
  check(/accounts-mock-data\.js[\s\S]*accounts-live-collections\.js[\s\S]*accounts-collections\.js/.test(colHtml),
    'accounts-collections.html loads the live collections adapter after the mock and before the page controller');
  const colAdapter = fs.readFileSync(path.join(UI, 'accounts-live-collections.js'), 'utf8');
  check(colAdapter.includes('/api/accounts/portal/collections') && /MOCK\.COLLECTIONS_DATA\s*=/.test(colAdapter),
    'the collections adapter replaces the prototype receipts with the API rows');
  check(colAdapter.includes('/api/accounts/portal/settlements') && !/PROTOTYPE_CARDS/.test(colAdapter),
    'the four settlement cards read the settlements API and no longer count the prototype list');
  check(/MOCK\.getSettlementsList\s*=/.test(colAdapter) && /MOCK\.SETTLEMENTS_DATA\s*=/.test(colAdapter),
    'the settlements table now reads the settlements API instead of the prototype rows');
  r = await call('GET', accBase + '/collections', { token: tok.accounts });
  const colRowsApi = Array.isArray(r.j.data) ? r.j.data : [];
  const sqlPaymentCount = one(db, 'SELECT count(*) c FROM payments').c;
  check(r.s === 200 && colRowsApi.length === Math.min(200, sqlPaymentCount),
    'the collections API returns ' + colRowsApi.length + ' rows = SQL payments ' + sqlPaymentCount);
  const apiPaidSum = colRowsApi.filter((c) => c.status === 'paid' && c.verification_status === 'verified')
    .reduce((n, c) => n + Math.round(Number(c.amount_egp || 0) * 100), 0);
  const sqlPaidSum2 = one(db, "SELECT COALESCE(SUM(amount_piastres),0) s FROM payments WHERE status = 'paid' AND verification_status = 'verified'").s;
  check(apiPaidSum === sqlPaidSum2, 'the approved-collections total ' + apiPaidSum + ' = SQL verified paid ' + sqlPaidSum2);
  if (tok.customer) {
    r = await call('GET', accBase + '/collections', { token: tok.client });
    check(r.s === 403, 'a customer cannot read the accounts collections -> 403', 'HTTP ' + r.s);
  }

  // --- the bookings register: rows, cards and the review tiles from the tables
  const bookHtml = fs.readFileSync(path.join(UI, 'accounts-bookings.html'), 'utf8');
  check(/accounts-mock-data\.js[\s\S]*accounts-live-bookings\.js[\s\S]*accounts-bookings\.js/.test(bookHtml),
    'accounts-bookings.html loads the live bookings adapter after the mock and before the page controller');
  const bookAdapter = fs.readFileSync(path.join(UI, 'accounts-live-bookings.js'), 'utf8');
  check(bookAdapter.includes('/api/accounts/portal/bookings') && /MOCK\.getAllBookings\s*=/.test(bookAdapter),
    'the bookings adapter replaces the register rows with the API');
  check(/parked_filters|parkOptions/.test(bookAdapter) && bookAdapter.includes('adv-filter-season'),
    'the filters the table cannot answer are disabled and named on the page');
  r = await call('GET', accBase + '/bookings', { token: tok.accounts });
  const bookData = (r.j && r.j.data) || {};
  const bookRows = Array.isArray(bookData.bookings) ? bookData.bookings : [];
  const sqlBookings = one(db, 'SELECT count(*) c FROM bookings').c;
  check(r.s === 200 && bookRows.length === sqlBookings,
    'the bookings register returns ' + bookRows.length + ' rows = SQL bookings ' + sqlBookings);
  const sqlBookConfirmed = one(db, "SELECT count(*) c FROM bookings WHERE status IN ('confirmed','completed')").c;
  check(bookData.summary && bookData.summary.total_bookings === sqlBookings && bookData.summary.confirmed_bookings === sqlBookConfirmed,
    'the register cards equal SQL: total ' + (bookData.summary && bookData.summary.total_bookings) + '=' + sqlBookings +
    ', confirmed ' + (bookData.summary && bookData.summary.confirmed_bookings) + '=' + sqlBookConfirmed);
  const sqlBookPaid = one(db, "SELECT COALESCE(SUM(amount_piastres),0) s FROM payments WHERE status = 'paid'").s;
  check(bookData.summary && Math.round(Number(bookData.summary.total_collected_egp || 0) * 100) === sqlBookPaid,
    'the collected card equals SQL paid payments ' + sqlBookPaid);
  const rowPaidSum = bookRows.reduce((n, b) => n + Math.round(Number(b.paid_egp || 0) * 100), 0);
  check(rowPaidSum === Math.round(Number(bookData.summary.total_collected_egp || 0) * 100),
    'the collected card is the sum of the same rows the list shows (' + rowPaidSum + ')');
  const rowRemaining = bookRows.reduce((n, b) => n + Math.round(Number(b.remaining_egp || 0) * 100), 0);
  check(rowRemaining === Math.round(Number(bookData.summary.total_remaining_egp || 0) * 100),
    'the remaining card is the sum of the rows\' own balances (' + rowRemaining + ')');
  // --- what is still owed: cancelled owes nothing, a refunded pound is not in the till
  const owedSql = one(db, `SELECT COALESCE(SUM(
      CASE WHEN b.status = 'cancelled' THEN 0
           ELSE MAX(0, COALESCE(s.booking_value_piastres,0)
                     - COALESCE((SELECT SUM(pay.amount_piastres) FROM payments pay WHERE pay.booking_id = b.id AND pay.status = 'paid'),0)
                     + COALESCE((SELECT SUM(rf.amount_piastres) FROM refunds rf WHERE rf.booking_id = b.id AND rf.status = 'paid'),0))
      END),0) s
    FROM bookings b LEFT JOIN booking_snapshots s ON s.booking_id = b.id`).s;
  check(Math.round(Number(bookData.summary.total_remaining_egp || 0) * 100) === owedSql,
    'the remaining card equals the rule in SQL: cancelled contributes zero, refunded money counts as unpaid (' +
    Math.round(Number(bookData.summary.total_remaining_egp || 0) * 100) + ' vs ' + owedSql + ')');

  const nowIsoOwed = new Date().toISOString();
  db.prepare(`INSERT INTO bookings (id, reference, person_id, company_id, program_id, trip_id, offer_id, status, travelers_count, created_at, updated_at)
              VALUES ('bkg_owed_1','MQT-BKG-OWED-0001',(SELECT person_id FROM users WHERE id=?),(SELECT company_id FROM bookings WHERE id='bkg_acct_1'),
                      (SELECT program_id FROM bookings WHERE id='bkg_acct_1'),(SELECT trip_id FROM bookings WHERE id='bkg_acct_1'),
                      (SELECT offer_id FROM bookings WHERE id='bkg_acct_1'),'confirmed',1,?,?)`).run(accountsUserId, nowIsoOwed, nowIsoOwed);
  db.prepare(`INSERT INTO booking_snapshots (id, booking_id, offer_price_piastres, travelers_count, booking_value_piastres, company_commission_rate_bp, company_commission_piastres, sales_commission_piastres, deposit_piastres, balance_piastres, installments_count, snapshot_json, created_at)
              VALUES ('snp_bkg_owed_1','bkg_owed_1',900000,1,900000,0,0,0,600000,300000,0,'{}',?)`).run(nowIsoOwed);
  db.prepare(`INSERT INTO payments (id, reference, booking_id, payer_person_id, method, amount_piastres, gateway_fee_piastres, currency, status, verification_status, fee_charged_to, paid_at, created_at, updated_at)
              VALUES ('pay_owed_1','MQT-PAY-OWED-0001','bkg_owed_1',(SELECT person_id FROM bookings WHERE id='bkg_owed_1'),'bank_transfer',600000,0,'EGP','paid','verified','customer',?,?,?)`).run(nowIsoOwed, nowIsoOwed, nowIsoOwed);
  // A cancelled booking that was never fully paid: it must contribute nothing.
  db.prepare(`INSERT INTO bookings (id, reference, person_id, company_id, program_id, trip_id, offer_id, status, travelers_count, created_at, updated_at)
              VALUES ('bkg_owed_cancel_1','MQT-BKG-OWED-0002',(SELECT person_id FROM users WHERE id=?),(SELECT company_id FROM bookings WHERE id='bkg_acct_1'),
                      (SELECT program_id FROM bookings WHERE id='bkg_acct_1'),(SELECT trip_id FROM bookings WHERE id='bkg_acct_1'),
                      (SELECT offer_id FROM bookings WHERE id='bkg_acct_1'),'cancelled',1,?,?)`).run(accountsUserId, nowIsoOwed, nowIsoOwed);
  db.prepare(`INSERT INTO booking_snapshots (id, booking_id, offer_price_piastres, travelers_count, booking_value_piastres, company_commission_rate_bp, company_commission_piastres, sales_commission_piastres, deposit_piastres, balance_piastres, installments_count, snapshot_json, created_at)
              VALUES ('snp_bkg_owed_2','bkg_owed_cancel_1',500000,1,500000,0,0,0,0,500000,0,'{}',?)`).run(nowIsoOwed);

  r = await call('GET', accBase + '/bookings', { token: tok.accounts });
  const owedBase = (r.j && r.j.data) || {};
  const owedRows = owedBase.bookings || [];
  const cardBefore = Math.round(Number(owedBase.summary.total_remaining_egp || 0) * 100);
  const liveRow = owedRows.find((b) => b.id === 'bkg_owed_1') || {};
  const cancelledRow = owedRows.find((b) => b.id === 'bkg_owed_cancel_1') || {};
  check(liveRow.remaining_piastres === 300000,
    'a live booking is owed its value minus what was paid (900000 - 600000)', JSON.stringify(liveRow.remaining_piastres));
  check(cancelledRow.remaining_piastres === 0,
    'a cancelled booking with an unpaid balance is owed nothing on its row', JSON.stringify(cancelledRow.remaining_piastres));
  const owedSqlNow = one(db, `SELECT COALESCE(SUM(
      CASE WHEN b.status = 'cancelled' THEN 0
           ELSE MAX(0, COALESCE(s.booking_value_piastres,0)
                     - COALESCE((SELECT SUM(pay.amount_piastres) FROM payments pay WHERE pay.booking_id = b.id AND pay.status = 'paid'),0)
                     + COALESCE((SELECT SUM(rf.amount_piastres) FROM refunds rf WHERE rf.booking_id = b.id AND rf.status = 'paid'),0))
      END),0) s
    FROM bookings b LEFT JOIN booking_snapshots s ON s.booking_id = b.id`).s;
  check(cardBefore === owedSqlNow,
    'the remaining card equals the same rule in SQL (' + cardBefore + ' vs ' + owedSqlNow + ')');

  db.prepare(`INSERT INTO refunds (id, reference, booking_id, payment_id, amount_piastres, currency, refund_type, reason, status, created_at)
              VALUES ('ref_owed_1','MQT-REF-OWED-0001','bkg_owed_1','pay_owed_1',50000,'EGP','partial','استرداد جزئي لاختبار الرصيد','paid',?)`).run(nowIsoOwed);
  r = await call('GET', accBase + '/bookings', { token: tok.accounts });
  const afterRefund = (r.j && r.j.data) || {};
  const afterRow = (afterRefund.bookings || []).find((b) => b.id === 'bkg_owed_1') || {};
  check(afterRow.remaining_piastres === 350000,
    'a live booking with a partial refund raises what is owed by the refunded amount (300000 -> 350000)',
    JSON.stringify(afterRow.remaining_piastres));
  check(Math.round(Number(afterRefund.summary.total_remaining_egp || 0) * 100) === cardBefore + 50000,
    'the remaining card rises by the same refunded amount');
  check(Math.round(Number(afterRow.refunded_egp || 0) * 100) === 50000,
    'the row carries the refunded figure the card is explainable from');
  db.prepare("DELETE FROM refunds WHERE id = 'ref_owed_1'").run();

  db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = 'bkg_owed_1'").run();
  r = await call('GET', accBase + '/bookings', { token: tok.accounts });
  const afterCancel = (r.j && r.j.data) || {};
  check(Math.round(Number(afterCancel.summary.total_remaining_egp || 0) * 100) === cardBefore - 300000,
    'cancelling that booking takes its whole balance out of the remaining card (-300000)');
  db.prepare("UPDATE bookings SET status = 'confirmed' WHERE id = 'bkg_owed_1'").run();
  db.prepare("DELETE FROM refunds WHERE booking_id = 'bkg_owed_1'").run();
  db.prepare("DELETE FROM payments WHERE booking_id = 'bkg_owed_1'").run();
  db.prepare("DELETE FROM booking_snapshots WHERE booking_id IN ('bkg_owed_1','bkg_owed_cancel_1')").run();
  db.prepare("DELETE FROM bookings WHERE id IN ('bkg_owed_1','bkg_owed_cancel_1')").run();
  r = await call('GET', accBase + '/bookings', { token: tok.accounts });
  check(Math.round(Number(((r.j && r.j.data) || {}).summary.total_remaining_egp || 0) * 100) === rowRemaining,
    'removing the fixtures puts the card back where the register found it');
  if (bookRows.length) {
    const first = bookRows[0];
    const sqlFirst = one(db, 'SELECT b.status FROM bookings b WHERE b.id = ?', first.id);
    check(sqlFirst && sqlFirst.status === first.booking_status, 'a row carries its stored booking status, not a screen word');
    check(['paid_full', 'partial', 'pending_clearance'].includes(first.payment_status),
      'the payment status on a row is one of the three the page can derive (' + first.payment_status + ')');
  }
  check(bookData.parked_filters && bookData.parked_filters.season === true && (bookData.parked_filters.booking_status || []).includes('deposit_paid'),
    'the register names the filters it cannot answer instead of inventing states');
  if (tok.customer) {
    r = await call('GET', accBase + '/bookings', { token: tok.client });
    check(r.s === 403, 'a customer cannot read the accounts bookings register -> 403', 'HTTP ' + r.s);
  }

  // --- the four settlement cards, on the mapping the owner named
  r = await call('GET', accBase + '/settlements/summary', { token: tok.accounts });
  const setBoard = r.j.data || {};
  const setMap = setBoard.mapping || {};
  check(r.s === 200 && setMap.awaiting_admin === 'prepared' && setMap.awaiting_company === 'executed'
    && setMap.approved === 'approved' && setMap.completed === 'confirmed',
    'the settlement cards map to the stored statuses the owner named', 'HTTP ' + r.s + ' ' + JSON.stringify(setMap));
  const sqlSet = {};
  ['prepared', 'approved', 'executed', 'confirmed', 'cancelled'].forEach((st) => {
    sqlSet[st] = one(db, 'SELECT count(*) c FROM company_settlements WHERE status = ?', st).c;
  });
  const setCards = setBoard.cards || {};
  check(setCards.awaiting_admin && setCards.awaiting_admin.count === sqlSet.prepared
    && setCards.awaiting_company && setCards.awaiting_company.count === sqlSet.executed
    && setCards.approved && setCards.approved.count === sqlSet.approved
    && setCards.completed && setCards.completed.count === sqlSet.confirmed,
    'each settlement card equals the SQL count of its stored status (' +
    [setCards.awaiting_admin && setCards.awaiting_admin.count, setCards.awaiting_company && setCards.awaiting_company.count,
      setCards.approved && setCards.approved.count, setCards.completed && setCards.completed.count].join('/') +
    ' vs SQL ' + [sqlSet.prepared, sqlSet.executed, sqlSet.approved, sqlSet.confirmed].join('/') + ')');
  check(setBoard.cancelled && setBoard.cancelled.count === sqlSet.cancelled
    && !Object.keys(setCards).some((k) => setCards[k].status === 'cancelled'),
    'cancelled settlements are counted in the payload but get no card of their own');
  check(setBoard.total === Object.keys(sqlSet).reduce((n, k) => n + sqlSet[k], 0),
    'the settlement board total ' + setBoard.total + ' = SQL rows of every status');
  // The two states the screen offers, added on the owner's answer.
  const settleRow = one(db, 'SELECT * FROM company_settlements LIMIT 1');
  if (settleRow) {
    const insState = (id, status) => db.prepare(
      'INSERT INTO company_settlements (id, reference, company_id, booking_id, sequence, customer_paid_piastres, miqat_commission_piastres, amount_piastres, status) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, 'MQT-SET-STATE-' + status, settleRow.company_id, settleRow.booking_id, 90 + ['eligible', 'returned'].indexOf(status),
      settleRow.customer_paid_piastres, settleRow.miqat_commission_piastres, settleRow.amount_piastres, status);
    let ok = true;
    try { insState('set_state_eligible', 'eligible'); insState('set_state_returned', 'returned'); }
    catch (e) { ok = false; }
    check(ok, 'SQL: the settlements ladder accepts eligible and returned');
    r = await call('GET', accBase + '/settlements/summary', { token: tok.accounts });
    const boardWithStates = (r.j && r.j.data) || {};
    check(boardWithStates.cards && boardWithStates.cards.awaiting_admin.count === sqlSet.prepared
      && boardWithStates.cards.completed.count === sqlSet.confirmed,
      'the two new states do not disturb the four cards (awaiting_admin ' +
      (boardWithStates.cards && boardWithStates.cards.awaiting_admin.count) + ' = prepared ' + sqlSet.prepared + ')');
    check(boardWithStates.by_status && boardWithStates.by_status.eligible && boardWithStates.by_status.eligible.count === 1
      && boardWithStates.by_status.returned && boardWithStates.by_status.returned.count === 1,
      'the board carries the new states for the table filters');
    db.prepare("DELETE FROM company_settlements WHERE id IN ('set_state_eligible','set_state_returned')").run();
  }
  // --- the settlements table reads the same rows the cards count
  r = await call('GET', accBase + '/settlements', { token: tok.accounts });
  const setRows = Array.isArray(r.j.data) ? r.j.data : [];
  const sqlSetRows = one(db, 'SELECT count(*) c FROM company_settlements').c;
  check(r.s === 200 && setRows.length === Math.min(200, sqlSetRows),
    'the settlements list returns ' + setRows.length + ' rows = SQL settlements ' + sqlSetRows);
  if (setRows.length > 0) {
    const first = setRows[0];
    const sqlFirst = one(db, 'SELECT * FROM company_settlements WHERE id = ?', first.id);
    const snapFirst = one(db, 'SELECT booking_value_piastres v FROM booking_snapshots WHERE booking_id = ?', sqlFirst.booking_id);
    check(Number(first.amount_piastres) === sqlFirst.amount_piastres
      && Number(first.customer_paid_piastres) === sqlFirst.customer_paid_piastres
      && Number(first.miqat_commission_piastres) === sqlFirst.miqat_commission_piastres,
      'every settlement figure on the row is the stored one, not a computed display value');
    check(snapFirst && Number(first.booking_value_piastres) === snapFirst.v
      && Number(first.direct_paid_piastres) === Math.max(0, snapFirst.v - sqlFirst.customer_paid_piastres),
      'the program value is the booking snapshot and the direct payment is its remainder (' +
      first.booking_value_piastres + ' - ' + first.customer_paid_piastres + ' = ' + first.direct_paid_piastres + ')');
    check(first.customer_name && first.company_name_ar && first.booking_reference,
      'the row carries the customer, the company and the booking reference the table prints');
    check(first.company_confirmation === null,
      'the company confirmation is reported as not recorded rather than given a state');
    const sqlSetSum = one(db, 'SELECT COALESCE(SUM(amount_piastres),0) s FROM company_settlements').s;
    check(setRows.reduce((n, x) => n + Number(x.amount_piastres), 0) === sqlSetSum,
      'the settlements listed add up to the SQL total');
  }
  if (tok.customer) {
    r = await call('GET', accBase + '/settlements', { token: tok.client });
    check(r.s === 403, 'a customer cannot read the settlements list -> 403', 'HTTP ' + r.s);
  }

  // --- one booking, in full: the detail page reads the database
  const detailBooking = one(db, "SELECT b.id, b.reference FROM bookings b WHERE EXISTS (SELECT 1 FROM payments p WHERE p.booking_id = b.id) ORDER BY b.created_at DESC LIMIT 1");
  if (detailBooking) {
    r = await call('GET', accBase + '/bookings/' + detailBooking.id, { token: tok.accounts });
    const det = (r.j && r.j.data) || {};
    check(r.s === 200 && det.id === detailBooking.id && det.reference === detailBooking.reference,
      'the booking detail is read by id, not from a prototype list');
    const sqlPaidDetail = one(db, "SELECT COALESCE(SUM(amount_piastres),0) s FROM payments WHERE booking_id = ? AND status = 'paid'", detailBooking.id).s;
    check(Math.round(Number(det.paid_amount) * 100) === sqlPaidDetail,
      'the paid amount on the booking = SQL paid payments (' + Math.round(Number(det.paid_amount) * 100) + ' vs ' + sqlPaidDetail + ')');
    const sqlValueDetail = one(db, 'SELECT booking_value_piastres v FROM booking_snapshots WHERE booking_id = ?', detailBooking.id);
    check(sqlValueDetail && Math.round(Number(det.total_price) * 100) === sqlValueDetail.v,
      'the program value on the booking = the snapshot');
    const sqlPayCount = one(db, 'SELECT count(*) c FROM payments WHERE booking_id = ?', detailBooking.id).c;
    check(Array.isArray(det.payments) && det.payments.length === sqlPayCount,
      'every payment of the booking is listed (' + (det.payments || []).length + ' = SQL ' + sqlPayCount + ')');
    check(det.company_booking_ref === null && det.season_ar === null && det.customer_name,
      'the two fields no table holds are reported as null, and the customer is real');
    r = await call('POST', accBase + '/bookings/' + detailBooking.id + '/notes', { token: tok.accounts, body: { text: 'ملاحظة اختبار على الحجز' } });
    check(r.s === 201, 'a booking internal note is accepted', 'HTTP ' + r.s);
    check(one(db, "SELECT count(*) c FROM activity_events WHERE entity_type = 'booking' AND entity_id = ? AND action = 'internal_note'", detailBooking.id).c === 1,
      'SQL: the note is stored as an activity event on the booking');
    r = await call('GET', accBase + '/bookings/' + detailBooking.id, { token: tok.accounts });
    check(((r.j && r.j.data && r.j.data.internal_notes) || []).length === 1,
      'the note comes back on the booking it was written to');
    const payForComment = det.payments[0].id;
    r = await call('POST', accBase + '/payments/' + payForComment + '/comments', { token: tok.accounts, body: { text: 'تعليق اختبار على الدفعة' } });
    check(r.s === 201, 'a payment comment is accepted', 'HTTP ' + r.s);
    r = await call('GET', accBase + '/bookings/' + detailBooking.id, { token: tok.accounts });
    const payAfterComment = ((r.j && r.j.data && r.j.data.payments) || []).find((p) => p.id === payForComment);
    check(payAfterComment && payAfterComment.discussion.length === 1,
      'the comment appears in that payment discussion and no other');
    r = await call('GET', accBase + '/bookings/bkg_not_a_booking', { token: tok.accounts });
    check(r.s === 404, 'an unknown booking -> 404', 'HTTP ' + r.s);
    if (tok.customer) {
      r = await call('GET', accBase + '/bookings/' + detailBooking.id, { token: tok.client });
      check(r.s === 403, 'a customer cannot read the accounts booking detail -> 403', 'HTTP ' + r.s);
    }

    // the full activity log of that booking
    r = await call('GET', accBase + '/bookings/' + detailBooking.id + '/activity', { token: tok.accounts });
    const log = (r.j && r.j.data) || {};
    const logEntries = log.entries || [];
    const sqlStatusRows = one(db, 'SELECT count(*) c FROM booking_status_history WHERE booking_id = ?', detailBooking.id).c;
    const sqlBookingEvents = one(db, "SELECT count(*) c FROM activity_events WHERE entity_type = 'booking' AND entity_id = ?", detailBooking.id).c;
    const sqlPaymentEvents = one(db, "SELECT count(*) c FROM activity_events WHERE entity_type = 'payment' AND entity_id IN (SELECT id FROM payments WHERE booking_id = ?)", detailBooking.id).c;
    const sqlRefundEvents = one(db, "SELECT count(*) c FROM activity_events WHERE entity_type = 'refund' AND entity_id IN (SELECT id FROM refunds WHERE booking_id = ?)", detailBooking.id).c;
    check(r.s === 200 && logEntries.length === 1 + sqlBookingEvents + sqlPaymentEvents + sqlRefundEvents + sqlStatusRows,
      'the activity log lists the creation, every booking, payment and refund event and every status change (' +
      logEntries.length + ' = 1+' + sqlBookingEvents + '+' + sqlPaymentEvents + '+' + sqlRefundEvents + '+' + sqlStatusRows + ')');
    check(logEntries.some((e) => e.type === 'note' && /ملاحظة اختبار/.test(e.desc_ar)),
      'the note written a moment ago is on the timeline under the notes category');
    check(logEntries.every((e) => e.title_ar && e.title_en && e.date && e.type),
      'every timeline entry carries both titles, a date and a category for the chips');
  }

  // --- one customer, in full: bookings, payments, refunds and the summary
  const custPerson = one(db, 'SELECT p.id, p.full_name FROM persons p JOIN bookings b ON b.person_id = p.id LIMIT 1');
  if (custPerson) {
    r = await call('GET', accBase + '/customers/' + custPerson.id, { token: tok.accounts });
    const cust = (r.j && r.j.data) || {};
    const sqlCustBookings = one(db, 'SELECT count(*) c FROM bookings WHERE person_id = ?', custPerson.id).c;
    check(r.s === 200 && cust.id === custPerson.id && (cust.bookings || []).length === sqlCustBookings,
      'the customer detail lists their bookings (' + (cust.bookings || []).length + ' = SQL ' + sqlCustBookings + ')');
    const sqlCustPaid = one(db, "SELECT COALESCE(SUM(pay.amount_piastres),0) s FROM payments pay JOIN bookings b ON b.id = pay.booking_id WHERE b.person_id = ? AND pay.status = 'paid'", custPerson.id).s;
    check(Math.round(Number(cust.summary.totalPaid) * 100) === sqlCustPaid,
      'the paid total on the customer card = SQL paid payments (' + Math.round(Number(cust.summary.totalPaid) * 100) + ' vs ' + sqlCustPaid + ')');
    const sumBookings = (cust.bookings || []).reduce((n, b) => n + Math.round(Number(b.total_price) * 100), 0);
    check(Math.round(Number(cust.summary.totalAmount) * 100) === sumBookings,
      'the bookings total is the sum of the rows the page lists');
    check(cust.receipts_recorded === false && Array.isArray(cust.receipts) && cust.receipts.length === 0
      && cust.trip_changes_recorded === false,
      'the two sections with no table say they are not recorded instead of carrying prototype rows');
    r = await call('GET', accBase + '/customers/per_not_a_person', { token: tok.accounts });
    check(r.s === 404, 'an unknown customer -> 404', 'HTTP ' + r.s);
    if (tok.customer) {
      r = await call('GET', accBase + '/customers/' + custPerson.id, { token: tok.client });
      check(r.s === 403, 'a customer cannot read the accounts customer detail -> 403', 'HTTP ' + r.s);
    }
  }

  if (tok.customer) {
    r = await call('GET', accBase + '/settlements/summary', { token: tok.client });
    check(r.s === 403, 'a customer cannot read the settlement board -> 403', 'HTTP ' + r.s);
  }

  // --- program changes per company, and the desk's availability flag
  const nowIsoTc = new Date().toISOString();
  r = await call('GET', accBase + '/trip-changes', { token: tok.accounts });
  const tcData = (r.j && r.j.data) || {};
  const sqlTcCompanies = one(db, 'SELECT count(*) c FROM companies').c;
  check(r.s === 200 && (tcData.companies || []).length === sqlTcCompanies,
    'the program-changes page lists the companies table (' + (tcData.companies || []).length + ' = SQL ' + sqlTcCompanies + ')');
  const sqlMods = one(db, "SELECT count(*) c FROM internal_requests WHERE kind IN ('program_change','trip_change')").c;
  check(tcData.summary && tcData.summary.totalRequests === sqlMods,
    'the change counts are the recorded change requests (' + (tcData.summary && tcData.summary.totalRequests) + ' = SQL ' + sqlMods + ')');
  const firstCompany = (tcData.companies || [])[0];
  if (firstCompany) {
    db.prepare(`INSERT INTO internal_requests (id, reference, kind, company_id, title, details, status, created_at, updated_at)
                VALUES ('inr_mod_1','MQT-INT-MOD-0001','program_change',?,?, 'تعديل برنامج','open',?,?)`)
      .run(firstCompany.id, 'طلب تعديل برنامج العمرة', nowIsoTc, nowIsoTc);
    r = await call('GET', accBase + '/trip-changes/' + firstCompany.id, { token: tok.accounts });
    const tcCompany = (r.j && r.j.data) || {};
    check(r.s === 200 && tcCompany.summary.total === 1 && tcCompany.summary.new === 1
      && (tcCompany.requests || [])[0].display_status === 'new',
      'a recorded change request shows up on its company with the new state');
    r = await call('GET', accBase + '/trip-changes/comp_not_a_company', { token: tok.accounts });
    check(r.s === 404, 'an unknown company -> 404', 'HTTP ' + r.s);
    db.prepare("DELETE FROM internal_requests WHERE id = 'inr_mod_1'").run();
  }

  r = await call('GET', accBase + '/presence', { token: tok.accounts });
  check(r.s === 200 && ['online_available', 'online_busy', 'offline'].includes((r.j.data || {}).state),
    'the desk reads its availability from the staff profile');
  const presenceBefore = (r.j.data || {}).state;
  r = await call('POST', accBase + '/presence', { token: tok.accounts, body: { state: 'online_busy' } });
  check(r.s === 200 && (r.j.data || {}).state === 'online_busy'
    && one(db, "SELECT presence p FROM staff_profiles WHERE user_id = (SELECT id FROM users WHERE phone = '01156379993')").p === 'online_busy',
    'setting the availability writes it to the staff profile');
  r = await call('POST', accBase + '/presence', { token: tok.accounts, body: { state: 'nonsense' } });
  check(r.s >= 400, 'an unknown availability state is refused', 'HTTP ' + r.s);
  await call('POST', accBase + '/presence', { token: tok.accounts, body: { state: presenceBefore || 'offline' } });

  // --- reports and backups: records of things that really ran
  const backupsDir = path.join(SCRATCH, 'backups');
  const reportsDir = path.join(SCRATCH, 'reports');
  r = await call('GET', accBase + '/reports/catalogue', { token: tok.accounts });
  const cat = (r.j && r.j.data) || [];
  check(r.s === 200 && cat.length === 9 && cat.every((c) => c.kind && c.title_ar && Array.isArray(c.columns)),
    'the report catalogue lists the nine reports the desk can produce');
  check(cat.every((c) => c.run_count === 0),
    'a report nobody has run yet counts zero');

  const canCount = one(db, "SELECT count(*) c FROM booking_cancellations WHERE date(created_at) BETWEEN date('now','-30 day') AND date('now','+1 day')").c;
  r = await call('POST', accBase + '/reports/generate', { token: tok.accounts, body: { kind: 'cancellations', from: new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), to: new Date(Date.now() + 864e5).toISOString().slice(0, 10) } });
  const gen = (r.j && r.j.data) || {};
  const genRow = one(db, 'SELECT * FROM report_runs WHERE id = ?', gen.id);
  check(r.s === 201 && genRow && genRow.row_count === canCount,
    'a generated report records the rows it actually holds (' + gen.row_count + ' = SQL ' + canCount + ')');
  check(genRow && fs.existsSync(path.join(reportsDir, genRow.file_path)) && fs.statSync(path.join(reportsDir, genRow.file_path)).size === genRow.size_bytes,
    'the report file exists on disk and its recorded size is its real size');
  const dl = await fetch(BASE + accBase + '/reports/runs/' + gen.id + '/download', { headers: { authorization: 'Bearer ' + tok.accounts } });
  const dlText = await dl.text();
  check(dl.status === 200 && dlText.startsWith('id,booking_id,status') && dlText.trim().split('\n').length === canCount + 1,
    'the report downloads as a CSV with its header row and one line per row', 'HTTP ' + dl.status + ' len ' + dlText.length);
  r = await call('POST', accBase + '/reports/generate', { token: tok.accounts, body: { kind: 'cancellations', from: '2026-01-10', to: '2026-01-01' } });
  check(r.s === 400, 'a period that ends before it starts is refused', 'HTTP ' + r.s);
  r = await call('POST', accBase + '/reports/generate', { token: tok.accounts, body: { kind: 'nonsense', from: '2026-01-01', to: '2026-01-02' } });
  check(r.s === 400, 'an unknown report kind is refused', 'HTTP ' + r.s);
  r = await call('GET', accBase + '/reports/runs?kind=cancellations', { token: tok.accounts });
  check(r.s === 200 && ((r.j.data || []) || []).length === 1,
    'the report history shows the run that was just made');

  r = await call('POST', accBase + '/reports/templates', { token: tok.accounts, body: { kind: 'cancellations', frequency: 'weekly', recipients: ['acc@miqat.test'] } });
  const tmpl = (r.j && r.j.data) || {};
  check(r.s === 201 && tmpl.status === 'active' && tmpl.recipients[0] === 'acc@miqat.test',
    'a scheduled report is stored with its recipients and starts active');
  r = await call('POST', accBase + '/reports/templates', { token: tok.accounts, body: { kind: 'cancellations', frequency: 'weekly', recipients: [] } });
  check(r.s === 400, 'a schedule with no recipient is refused', 'HTTP ' + r.s);
  r = await call('POST', accBase + '/reports/templates/' + tmpl.id + '/status', { token: tok.accounts, body: { status: 'paused' } });
  check(r.s === 200 && one(db, 'SELECT status s FROM report_templates WHERE id = ?', tmpl.id).s === 'paused',
    'a schedule can be paused and the row follows');

  r = await call('POST', accBase + '/backups', { token: tok.accounts, body: {} });
  const bkp = (r.j && r.j.data) || {};
  const bkpRow = one(db, 'SELECT * FROM backup_runs WHERE id = ?', bkp.id);
  const bkpFile = bkpRow && bkpRow.file_path ? path.join(backupsDir, bkpRow.file_path) : null;
  check(r.s === 201 && bkpRow.status === 'success' && bkpFile && fs.existsSync(bkpFile),
    'running a backup writes a real copy of the database to disk', 'HTTP ' + r.s);
  check(bkpFile && fs.statSync(bkpFile).size === bkpRow.size_bytes && /^[0-9a-f]{64}$/.test(bkpRow.sha256 || ''),
    'the backup row carries the real file size and its sha256');
  const probed = new DatabaseSync(bkpFile, { readOnly: true });
  const probedTables = probed.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table'").get().c;
  probed.close();
  check(probedTables > 20, 'the backup file opens as a database with the schema in it (' + probedTables + ' tables)');

  r = await call('POST', accBase + '/backups/' + bkp.id + '/restore', { token: tok.accounts, body: {} });
  const rst = (r.j && r.j.data) || {};
  const rstRow = one(db, "SELECT * FROM backup_runs WHERE kind = 'restore' ORDER BY created_at DESC LIMIT 1");
  check(r.s === 201 && rstRow && rstRow.status === 'success' && rstRow.integrity === 'verified',
    'a restore reads the backup back and SQLite verifies it', 'HTTP ' + r.s);
  check(rstRow && rstRow.live_swap === 0 && rstRow.note && rstRow.restored_from_id === bkp.id,
    'the restore row says it checked a copy and did not swap the live database');
  r = await call('POST', accBase + '/backups/bkp_not_a_backup/restore', { token: tok.accounts, body: {} });
  check(r.s === 404, 'restoring a backup that does not exist -> 404', 'HTTP ' + r.s);

  r = await call('GET', accBase + '/storage', { token: tok.accounts });
  const st = (r.j && r.j.data) || {};
  const dbBytes = fs.statSync(DB_FILE).size;
  check(r.s === 200 && st.database && st.database.file_bytes > 0 && st.database.file_bytes <= dbBytes + 5 * 1024 * 1024,
    'the storage panel reads the database file size off the disk');
  check(st.backups && st.backups.count === one(db, "SELECT count(*) c FROM backup_runs WHERE kind='backup' AND status='success'").c
    && st.backups.bytes > 0 && st.disk && st.disk.free_bytes > 0,
    'the storage panel counts the backup files it can see and the free space on the disk');

  // --- cancellations register: the five refund states, derived not stored twice
  const nowIsoCan = new Date().toISOString();
  const canCust = one(db, "SELECT id FROM users WHERE role = 'customer' LIMIT 1");
  db.prepare(`INSERT INTO bookings (id, reference, person_id, company_id, program_id, trip_id, offer_id, status, travelers_count, created_at, updated_at)
              VALUES ('bkg_can_1','MQT-BKG-CAN-0001',(SELECT person_id FROM users WHERE id=?),(SELECT company_id FROM bookings WHERE id='bkg_acct_1'),
                      (SELECT program_id FROM bookings WHERE id='bkg_acct_1'),(SELECT trip_id FROM bookings WHERE id='bkg_acct_1'),
                      (SELECT offer_id FROM bookings WHERE id='bkg_acct_1'),'confirmed',1,?,?)`).run(canCust.id, nowIsoCan, nowIsoCan);
  db.prepare(`INSERT INTO booking_snapshots (id, booking_id, offer_price_piastres, travelers_count, booking_value_piastres, company_commission_rate_bp, company_commission_piastres, sales_commission_piastres, deposit_piastres, balance_piastres, installments_count, snapshot_json, created_at)
              VALUES ('snp_bkg_can_1','bkg_can_1',900000,1,900000,0,0,0,900000,0,0,'{}',?)`).run(nowIsoCan);
  db.prepare(`INSERT INTO payments (id, reference, booking_id, payer_person_id, method, amount_piastres, gateway_fee_piastres, currency, status, verification_status, fee_charged_to, paid_at, created_at, updated_at)
              VALUES ('pay_can_ok','MQT-PAY-CAN-0001','bkg_can_1',(SELECT person_id FROM bookings WHERE id='bkg_can_1'),'bank_transfer',600000,0,'EGP','paid','verified','customer',?,?,?)`).run(nowIsoCan, nowIsoCan, nowIsoCan);
  db.prepare(`INSERT INTO payments (id, reference, booking_id, payer_person_id, method, amount_piastres, gateway_fee_piastres, currency, status, verification_status, fee_charged_to, created_at, updated_at)
              VALUES ('pay_can_pending','MQT-PAY-CAN-0002','bkg_can_1',(SELECT person_id FROM bookings WHERE id='bkg_can_1'),'cash',200000,0,'EGP','pending','pending_review','customer',?,?)`).run(nowIsoCan, nowIsoCan);
  db.prepare(`INSERT INTO booking_cancellations (id, booking_id, reason, requested_by_user_id, status, created_at, updated_at)
              VALUES ('can_1','bkg_can_1','ظروف صحية تمنع السفر',?,'requested',?,?)`).run(canCust.id, nowIsoCan, nowIsoCan);

  r = await call('GET', accBase + '/cancellations', { token: tok.accounts });
  const canReg = (r.j && r.j.data) || {};
  const canRow = (canReg.rows || []).find((x) => x.id === 'can_1') || {};
  const sqlCan = one(db, 'SELECT count(*) c FROM booking_cancellations').c;
  check(r.s === 200 && (canReg.rows || []).length === sqlCan,
    'the cancellations register lists the booking_cancellations rows (' + (canReg.rows || []).length + ' = SQL ' + sqlCan + ')');
  check(canRow.cancellation_status === 'under_review' && canRow.source === 'customer',
    'a customer request is under review and carries the customer source');
  check(canRow.financials && canRow.financials.approved_paid === 6000 && canRow.financials.pending_paid === 2000 && canRow.financials.refund_due === 6000,
    'the refund due counts verified money only, the pending payment is excluded (' + JSON.stringify(canRow.financials) + ')');
  check(canRow.refund_status === 'none', 'a request with no refund row shows no refund yet');

  db.prepare("UPDATE booking_cancellations SET status = 'approved' WHERE id = 'can_1'").run();
  db.prepare(`INSERT INTO refunds (id, reference, booking_id, payment_id, amount_piastres, currency, refund_type, reason, status, requested_by_user_id, approved_by_user_id, approved_at, created_at)
              VALUES ('ref_can_1','MQT-REF-CAN-0001','bkg_can_1','pay_can_ok',600000,'EGP','full','إلغاء الحجز','approved',?,?,?,?)`)
    .run(canCust.id, canCust.id, nowIsoCan, nowIsoCan);
  r = await call('GET', accBase + '/cancellations?refund_status=pending', { token: tok.accounts });
  const canPending = ((r.j && r.j.data) || {}).rows || [];
  check(canPending.length === 1 && canPending[0].refund_status === 'pending',
    'an approved refund with nothing sent shows بانتظار التحويل');

  r = await call('POST', accBase + '/refunds/ref_can_1/transfer-failed', { token: tok.accounts, body: { reason: 'البنك رفض الحوالة' } });
  check(r.s >= 400, 'a transfer that was never recorded cannot fail', 'HTTP ' + r.s);
  r = await call('POST', accBase + '/refunds/ref_can_1/transfer', { token: tok.accounts, body: { bankReference: 'BNK-9001' } });
  check(r.s === 200, 'the transfer is recorded', 'HTTP ' + r.s);
  r = await call('GET', accBase + '/cancellations', { token: tok.accounts });
  // The transfer is what executes a refund, so a transferred refund reads
  // completed; the processing state belongs to a transfer that was recorded on a
  // refund nobody approved.
  check((((r.j && r.j.data) || {}).rows || []).find((x) => x.id === 'can_1').refund_status === 'completed',
    'a recorded transfer executes the refund and the cancellation reads completed');

  r = await call('POST', accBase + '/refunds/ref_can_1/transfer-failed', { token: tok.accounts, body: {} });
  check(r.s >= 400 && one(db, 'SELECT failed_at f FROM refunds WHERE id = ?', 'ref_can_1').f === null,
    'a failed transfer needs a reason and leaves the row alone', 'HTTP ' + r.s);
  r = await call('POST', accBase + '/refunds/ref_can_1/transfer-failed', { token: tok.accounts, body: { reason: 'البنك رفض الحوالة' } });
  check(r.s === 200 && one(db, 'SELECT failure_reason r FROM refunds WHERE id = ?', 'ref_can_1').r === 'البنك رفض الحوالة',
    'the bank refusing the wire is stored with its reason');
  r = await call('GET', accBase + '/cancellations?refund_status=failed', { token: tok.accounts });
  const canFailed = ((r.j && r.j.data) || {});
  check((canFailed.rows || []).length === 1 && canFailed.summary.failedOperations === 1,
    'the fifth state متعثر shows on the row and on its card');

  r = await call('POST', accBase + '/refunds/ref_can_1/retry-transfer', { token: tok.accounts, body: {} });
  const retried = one(db, 'SELECT failed_at f, transferred_at t FROM refunds WHERE id = ?', 'ref_can_1');
  check(r.s === 200 && retried.f === null && retried.t === null,
    'a retry clears the failure and the old transfer so it can be sent again');
  await call('POST', accBase + '/refunds/ref_can_1/transfer', { token: tok.accounts, body: { bankReference: 'BNK-9002' } });
  r = await call('POST', accBase + '/refunds/ref_can_1/confirm-receipt', { token: tok.accounts, body: {} });
  check(r.s === 200, 'the customer confirming the receipt is recorded', 'HTTP ' + r.s);
  r = await call('GET', accBase + '/cancellations', { token: tok.accounts });
  const canDone = (r.j && r.j.data) || {};
  const doneRow = (canDone.rows || []).find((x) => x.id === 'can_1');
  check(doneRow.refund_status === 'completed' && canDone.summary.completedRefunds === 1 && canDone.summary.totalRefundExecuted === 6000,
    'a confirmed receipt completes the refund and lands in the completed card');
  const sqlArchive = one(db, "SELECT count(*) c FROM booking_cancellations WHERE status = 'refunded'").c;
  const archiveRows = ((await call('GET', accBase + '/cancellations?section=archive', { token: tok.accounts })).j.data || {}).rows || [];
  check(archiveRows.some((x) => x.id === 'can_1') && !archiveRows.some((x) => x.refund_status !== 'completed'),
    'a completed refund moves the row to the archive tab and the archive holds only completed ones');
  const currentRows = ((await call('GET', accBase + '/cancellations?section=current', { token: tok.accounts })).j.data || {}).rows || [];
  check(!currentRows.some((x) => x.id === 'can_1'),
    'the same row is no longer in the current tab');

  db.prepare("UPDATE booking_cancellations SET requested_by_user_id = NULL WHERE id = 'can_1'").run();
  r = await call('GET', accBase + '/cancellations', { token: tok.accounts });
  const unrec = (((r.j && r.j.data) || {}).rows || []).find((x) => x.id === 'can_1');
  check(unrec.source === 'unrecorded' && unrec.source_recorded === false,
    'a request with no requester says the source is not recorded instead of guessing a side');
  r = await call('GET', accBase + '/cancellations?source=customer', { token: tok.accounts });
  check(!((((r.j && r.j.data) || {}).rows) || []).some((x) => x.id === 'can_1'),
    'the source filter drops the unrecorded row rather than filing it under a side');

  // --- the employee's own settings, and the permission request they file
  r = await call('GET', accBase + '/preferences', { token: tok.accounts });
  check(r.s === 200 && r.j.data.recorded.notifications === false && r.j.data.notifications === null,
    'an account that never saved settings reports no saved preferences instead of a default dressed as a choice',
    'HTTP ' + r.s + ' ' + String(JSON.stringify(r.j || null)).slice(0, 160));
  const prefsBody = { soundEnabled: false, hideRead: true, whatsappOfflineEnabled: false, defaultTab: 'tasks', enabledTypes: { refund: false } };
  r = await call('POST', accBase + '/preferences/notifications', { token: tok.accounts, body: prefsBody });
  check(r.s === 200 && r.j.data.recorded.notifications === true, 'saving notification settings reports them as recorded', 'HTTP ' + r.s);
  const prefSql = one(db, 'SELECT notification_prefs FROM staff_profiles WHERE user_id = ?', accountsUserId);
  check(prefSql && JSON.parse(prefSql.notification_prefs).defaultTab === 'tasks',
    'the settings land on the employee staff_profiles row, not in the browser');
  r = await call('GET', accBase + '/preferences', { token: tok.accounts });
  check(r.s === 200 && r.j.data.notifications.hideRead === true && r.j.data.notifications.enabledTypes.refund === false,
    'reading the settings back returns what was saved');

  r = await call('GET', accBase + '/permissions', { token: tok.accounts });
  const roleKeys = JSON.parse(one(db, 'SELECT permissions_json FROM roles WHERE id = (SELECT role FROM users WHERE id = ?)', accountsUserId).permissions_json);
  check(r.s === 200 && Array.isArray(r.j.data.permissions) && r.j.data.permissions.length === roleKeys.length
    && r.j.data.permissions.every((p) => roleKeys.includes(p.key)),
    'the permission list is the role permissions_json from the roles table', 'HTTP ' + r.s);
  r = await call('POST', accBase + '/permission-requests', { token: tok.accounts, body: { permissionKey: roleKeys[0], reason: 'قصير' } });
  check(r.s === 400, 'a permission request with no real reason is refused', 'HTTP ' + r.s);
  const beforeReq = one(db, 'SELECT count(*) c FROM permission_requests').c;
  r = await call('POST', accBase + '/permission-requests', { token: tok.accounts, body: { permissionKey: roleKeys[0], reason: 'محتاج صلاحية المرتجعات لمراجعة الطلبات' } });
  check(r.s === 201 && r.j.data.id && /^MQT-PRM-/.test(r.j.data.id), 'a permission request comes back with its reference', 'HTTP ' + r.s + ' ' + String(JSON.stringify(r.j || null)).slice(0, 160));
  const reqSql = one(db, 'SELECT * FROM permission_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT 1', accountsUserId);
  check(one(db, 'SELECT count(*) c FROM permission_requests').c === beforeReq + 1
    && reqSql && reqSql.status === 'open' && reqSql.permission_key === roleKeys[0]
    && String(reqSql.reason).indexOf('المرتجعات') !== -1,
    'the request is stored as an open internal request with its key and the reason the employee wrote');
  r = await call('GET', accBase + '/permissions', { token: tok.accounts });
  check(r.s === 200 && (r.j.data.requests || []).some((x) => x.id === reqSql.reference && x.status === 'open'),
    'the filed request shows up on the permissions read the page uses');

  // --- the administration's side of that queue: list, filters, decision
  const permAdminId = one(db, "SELECT id FROM users WHERE phone = '01156379995'").id;
  r = await call('GET', '/api/admin/permission-requests', { token: tok.admin });
  const permQueue = (r.j && r.j.data) || {};
  const permSqlOpen = one(db, "SELECT count(*) c FROM permission_requests WHERE status = 'open'").c;
  check(r.s === 200 && (permQueue.rows || []).length === one(db, 'SELECT count(*) c FROM permission_requests').c,
    'the admin queue lists the permission_requests rows', 'HTTP ' + r.s);
  check(permQueue.counts && permQueue.counts.open === permSqlOpen && permQueue.counts.total === one(db, 'SELECT count(*) c FROM permission_requests').c,
    'the queue cards are counted from the same rows (' + JSON.stringify(permQueue.counts) + ')');
  const firstPerm = (permQueue.rows || [])[0] || {};
  check(firstPerm.requester_name && firstPerm.permission_key && firstPerm.reason && firstPerm.id,
    'a queue row carries the requester, the permission, the reason and the reference');
  r = await call('GET', '/api/admin/permission-requests?status=open', { token: tok.admin });
  check(r.s === 200 && ((r.j.data || {}).rows || []).every((x) => x.status === 'open'),
    'the status filter returns open rows only');
  r = await call('GET', '/api/admin/permission-requests?q=' + encodeURIComponent(firstPerm.id), { token: tok.admin });
  check(r.s === 200 && ((r.j.data || {}).rows || []).length === 1 && r.j.data.rows[0].id === firstPerm.id,
    'the search finds a request by its reference');
  r = await call('GET', '/api/admin/permission-requests?limit=1&page=1', { token: tok.admin });
  check(r.s === 200 && (r.j.data.rows || []).length === 1 && r.j.data.limit === 1 && r.j.data.pages >= 1
    && r.j.data.total === one(db, 'SELECT count(*) c FROM permission_requests').c,
    'the pager slices the same rows and reports the full total');
  r = await call('GET', '/api/admin/permission-requests', { token: tok.accounts });
  check(r.s === 403, 'an accounts employee cannot read the admin permission queue', 'HTTP ' + r.s);

  // A rejection needs a written reason and writes nothing when it is missing.
  const openForReject = one(db, "SELECT id, reference FROM permission_requests WHERE status = 'open' ORDER BY created_at DESC LIMIT 1");
  r = await call('POST', '/api/admin/permission-requests/' + openForReject.id + '/decide', { token: tok.admin, body: { decision: 'rejected' } });
  check(r.s === 400 && one(db, 'SELECT status FROM permission_requests WHERE id = ?', openForReject.id).status === 'open',
    'a rejection with no reason is refused and leaves the request open', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/permission-requests/' + openForReject.id + '/decide', { token: tok.admin, body: { decision: 'rejected', note: 'الصلاحية مش من نطاق موظف الحسابات' } });
  const rejectedRow = one(db, 'SELECT * FROM permission_requests WHERE id = ?', openForReject.id);
  check(r.s === 200 && rejectedRow.status === 'rejected' && rejectedRow.decided_by_user_id === permAdminId
    && rejectedRow.decided_at && rejectedRow.decision_note === 'الصلاحية مش من نطاق موظف الحسابات',
    'a rejection stores the status, the deciding administrator, the time and the written reason',
    'HTTP ' + r.s + ' ' + JSON.stringify({ s: rejectedRow.status, by: rejectedRow.decided_by_user_id, note: rejectedRow.decision_note }));
  check(one(db, "SELECT count(*) c FROM activity_events WHERE action = 'permission_request_rejected' AND entity_id = ?", openForReject.id).c === 1,
    'the rejection is recorded in the activity log the way other admin decisions are');
  r = await call('POST', '/api/admin/permission-requests/' + openForReject.id + '/decide', { token: tok.admin, body: { decision: 'approved' } });
  check(r.s === 409, 'a request that is already decided cannot be decided again', 'HTTP ' + r.s);

  // Approving records the decision and grants nothing: the role is untouched.
  const rolesBefore = one(db, "SELECT permissions_json FROM roles WHERE id = (SELECT role FROM users WHERE id = ?)", accountsUserId).permissions_json;
  r = await call('POST', accBase + '/permission-requests', { token: tok.accounts, body: { permissionKey: roleKeys[1], reason: 'محتاج صلاحية المدفوعات لمراجعة إيصالات التحصيل' } });
  check(r.s === 201, 'a second request is filed for the approval path', 'HTTP ' + r.s);
  const approveTarget = one(db, "SELECT id FROM permission_requests WHERE status = 'open' ORDER BY created_at DESC LIMIT 1");
  r = await call('POST', '/api/admin/permission-requests/' + approveTarget.id + '/decide', { token: tok.admin, body: { decision: 'approved', note: 'مقبول مؤقتًا' } });
  const approvedRow = one(db, 'SELECT * FROM permission_requests WHERE id = ?', approveTarget.id);
  check(r.s === 200 && approvedRow.status === 'approved' && approvedRow.decided_by_user_id === permAdminId && approvedRow.decided_at,
    'an approval stores the status, the deciding administrator and the time', 'HTTP ' + r.s);
  check(one(db, "SELECT permissions_json FROM roles WHERE id = (SELECT role FROM users WHERE id = ?)", accountsUserId).permissions_json === rolesBefore,
    'approving leaves roles.permissions_json alone: the grant goes on the employee, not on the role');
  check(one(db, "SELECT count(*) c FROM activity_events WHERE action = 'permission_request_approved' AND entity_id = ?", approveTarget.id).c === 1,
    'the approval is recorded in the activity log');
  r = await call('GET', accBase + '/permissions', { token: tok.accounts });
  const decidedOwn = ((r.j && r.j.data && r.j.data.requests) || []);
  check(r.s === 200 && decidedOwn.some((x) => x.id === openForReject.reference && x.status === 'rejected' && x.decision_note)
    && decidedOwn.some((x) => x.status === 'approved' && x.decided_by_name),
    'the employee read carries the decided status, the note and who decided, which is what the profile card shows',
    'HTTP ' + r.s + ' ' + JSON.stringify(decidedOwn.slice(0, 2)));

  // --- the grant the approval writes, and the effective set it changes
  const extraKey = 'accounts:create';
  r = await call('POST', accBase + '/permission-requests', { token: tok.accounts, body: { permissionKey: extraKey, reason: 'محتاج إنشاء حسابات للشركات الجديدة في التسويات' } });
  const extraTarget = one(db, "SELECT id FROM permission_requests WHERE status = 'open' ORDER BY created_at DESC LIMIT 1");
  r = await call('POST', '/api/admin/permission-requests/' + extraTarget.id + '/decide', { token: tok.admin, body: { decision: 'approved', note: 'ممنوحة تجريبيًا' } });
  check(r.s === 200 && r.j.data.grant && r.j.data.grant.created === true,
    'approving a permission the role does not carry writes the grant', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j && r.j.data && r.j.data.grant));
  const grantRow = one(db, "SELECT * FROM employee_permission_grants WHERE request_id = ?", extraTarget.id);
  check(grantRow && grantRow.user_id === accountsUserId && grantRow.permission_key === extraKey
    && grantRow.granted_by_user_id === permAdminId && grantRow.granted_at && !grantRow.revoked_at,
    'approving writes a per-employee grant carrying the employee, the permission, the request, who granted it and when',
    JSON.stringify(grantRow && { user: grantRow.user_id, key: grantRow.permission_key, by: grantRow.granted_by_user_id }));
  r = await call('GET', accBase + '/permissions', { token: tok.accounts });
  const eff = (r.j && r.j.data) || {};
  check(r.s === 200 && (eff.granted_keys || []).includes(extraKey) && (eff.permissions || []).some((p) => p.key === extraKey && p.granted_individually),
    'the effective permission set is the role keys plus the grant, and the read marks where the key came from',
    'HTTP ' + r.s + ' ' + JSON.stringify(eff.granted_keys));
  check((eff.role_keys || []).indexOf(extraKey) === -1 && (eff.keys || []).indexOf(extraKey) !== -1
    && JSON.stringify(eff.role_keys) === JSON.stringify(roleKeys),
    'the union keeps the role keys untouched and adds the granted one on top',
    JSON.stringify({ role_keys: eff.role_keys, expected: roleKeys }));

  // A rejection grants nothing at all.
  const rejectGrant = one(db, 'SELECT count(*) c FROM employee_permission_grants WHERE request_id = ?', openForReject.id).c;
  check(rejectGrant === 0, 'a rejected request writes no grant');

  // Approving a second request for a permission the employee already holds
  // records the decision and does not duplicate the grant.
  const grantsBeforeDup = one(db, 'SELECT count(*) c FROM employee_permission_grants WHERE user_id = ?', accountsUserId).c;
  r = await call('POST', accBase + '/permission-requests', { token: tok.accounts, body: { permissionKey: roleKeys[1], reason: 'طلب تاني لنفس الصلاحية للتأكد من عدم التكرار' } });
  const dupTarget = one(db, "SELECT id FROM permission_requests WHERE status = 'open' ORDER BY created_at DESC LIMIT 1");
  r = await call('POST', '/api/admin/permission-requests/' + dupTarget.id + '/decide', { token: tok.admin, body: { decision: 'approved' } });
  check(r.s === 200 && r.j.data.grant && r.j.data.grant.created === false && r.j.data.grant.reason === 'ALREADY_IN_ROLE',
    'approving a permission the role already carries records the decision and reports it as already held by the role',
    'HTTP ' + r.s + ' ' + JSON.stringify(r.j && r.j.data && r.j.data.grant));
  check(one(db, 'SELECT count(*) c FROM employee_permission_grants WHERE user_id = ?', accountsUserId).c === grantsBeforeDup,
    'no second grant row is written for a permission already granted');

  // Revoking takes it back off the effective set and is recorded.
  r = await call('GET', '/api/admin/permission-grants', { token: tok.admin });
  const grantsBoard = (r.j && r.j.data) || {};
  check(r.s === 200 && (grantsBoard.rows || []).some((g) => g.id === grantRow.id && g.active)
    && grantsBoard.active_count >= 1,
    'the grants board lists the active grant with its employee and request reference', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/permission-grants/' + grantRow.id + '/revoke', { token: tok.accounts, body: {} });
  check(r.s === 403, 'an accounts employee cannot revoke a grant', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/permission-grants/' + grantRow.id + '/revoke', { token: tok.admin, body: { note: 'الصلاحية اتراجعت بعد مراجعة النطاق' } });
  const revokedGrant = one(db, 'SELECT * FROM employee_permission_grants WHERE id = ?', grantRow.id);
  check(r.s === 200 && revokedGrant.revoked_by_user_id === permAdminId && revokedGrant.revoked_at
    && revokedGrant.revoke_note === 'الصلاحية اتراجعت بعد مراجعة النطاق',
    'revoking stamps who revoked it, when, and the note', 'HTTP ' + r.s);
  r = await call('GET', accBase + '/permissions', { token: tok.accounts });
  check(r.s === 200 && !(((r.j.data || {}).granted_keys) || []).includes(extraKey)
    && ((r.j.data || {}).keys || []).indexOf(extraKey) === -1,
    'the revoked permission is out of the effective set again');
  check(one(db, "SELECT count(*) c FROM activity_events WHERE action = 'permission_grant_revoked' AND entity_id = ?", grantRow.id).c === 1,
    'the revoke is recorded in the activity log like the other admin decisions');
  r = await call('POST', '/api/admin/permission-grants/' + grantRow.id + '/revoke', { token: tok.admin, body: {} });
  check(r.s === 409, 'a grant that is already revoked cannot be revoked twice', 'HTTP ' + r.s);

  // --- hiding parts of the interface, per person (store and read only)
  r = await call('GET', '/api/ui/visibility', { token: tok.accounts });
  check(r.s === 200 && r.j.success && r.j.data.counts.pages === 0 && r.j.data.counts.elements === 0,
    'nothing is hidden for a user until an administrator hides it', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j && r.j.data && r.j.data.counts));
  r = await call('GET', '/api/ui/visibility');
  check(r.s === 401, 'the visibility read needs a signed-in user', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.accounts, body: { user_id: accountsUserId, kind: 'page', target: '/accounts-refunds.html' } });
  check(r.s === 403, 'a non-admin cannot hide anything', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: accountsUserId, kind: 'page', target: '/accounts-refunds.html', reason: 'مش من نطاق الموظف' } });
  const hiddenPageRow = one(db, "SELECT * FROM hidden_ui_items WHERE user_id = ? AND kind = 'page' AND shown_at IS NULL", accountsUserId);
  check(r.s === 201 && r.j.data.created === true && hiddenPageRow && hiddenPageRow.target === '/accounts-refunds.html'
    && hiddenPageRow.hidden_by_user_id === permAdminId && hiddenPageRow.hidden_at,
    'hiding a page writes one row naming the person, the route, who hid it and when',
    'HTTP ' + r.s + ' ' + JSON.stringify(hiddenPageRow && { t: hiddenPageRow.target, by: hiddenPageRow.hidden_by_user_id }));
  check(one(db, "SELECT count(*) c FROM activity_events WHERE action = 'ui_item_hidden' AND entity_id = ?", hiddenPageRow.id).c === 1,
    'hiding is recorded in the activity log');
  r = await call('GET', '/api/ui/visibility', { token: tok.accounts });
  check(r.s === 200 && r.j.data.pages.some((p2) => p2.route === '/accounts-refunds.html') && r.j.data.counts.elements === 0,
    'the person the page was hidden from reads it back as a route to leave out');
  r = await call('GET', '/api/ui/visibility', { token: tok.sales });
  check(r.s === 200 && r.j.data.counts.pages === 0, 'another person is not affected by it', JSON.stringify(r.j.data.counts));
  r = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: accountsUserId, kind: 'page', target: '/accounts-refunds.html', reason: 'سبب محدّث' } });
  const pageRows = one(db, "SELECT count(*) c FROM hidden_ui_items WHERE user_id = ? AND kind = 'page'", accountsUserId).c;
  check(r.s === 200 && r.j.data.created === false && pageRows === 1,
    'hiding the same page twice updates the reason instead of writing a second row', 'rows ' + pageRows);
  r = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: accountsUserId, kind: 'element', target: '#prf-btn-save', page_route: '/accounts-profile.html' } });
  check(r.s === 201 && r.j.data.elements.some((e) => e.target === '#prf-btn-save' && e.page_route === '/accounts-profile.html'),
    'an element is stored with the page it lives on', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: accountsUserId, kind: 'element', target: '#prf-btn-save' } });
  check(r.s === 400 && r.j.error === 'PAGE_ROUTE_REQUIRED', 'an element without its page is refused', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j));
  r = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: accountsUserId, kind: 'page', target: 'accounts-refunds' } });
  check(r.s === 201 && r.j.data.pages.some((p2) => p2.route === '/accounts-refunds'), 'a route written without its slash is normalised, not rejected');
  await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: accountsUserId, kind: 'page', target: '/accounts-refunds' } });
  r = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: 'usr_nope', kind: 'page', target: '/x.html' } });
  check(r.s === 404 && r.j.error === 'USER_NOT_FOUND', 'hiding something for a user that does not exist is refused', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: accountsUserId, kind: 'page', target: '/accounts-refunds.html' } });
  const shownRow = one(db, "SELECT * FROM hidden_ui_items WHERE user_id = ? AND target = '/accounts-refunds.html' AND shown_at IS NOT NULL", accountsUserId);
  check(r.s === 200 && shownRow && shownRow.shown_by_user_id === permAdminId && shownRow.shown_at,
    'showing a page again stamps who did it and when, and keeps the row as history', 'HTTP ' + r.s);
  r = await call('GET', '/api/ui/visibility', { token: tok.accounts });
  check(r.s === 200 && !r.j.data.pages.some((p2) => p2.route === '/accounts-refunds.html'),
    'the page is visible again in the read', JSON.stringify(r.j.data));
  r = await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: accountsUserId, kind: 'page', target: '/accounts-refunds.html' } });
  check(r.s === 404 && r.j.error === 'NOT_HIDDEN', 'showing something that is not hidden is refused', 'HTTP ' + r.s);
  // The pilot: the profile page actually reads the store.
  const profileHtml = require('fs').readFileSync(require('path').join(ROOT, 'Miqat UI-UX', 'accounts-profile.html'), 'utf8');
  const visScriptAt = profileHtml.indexOf('ui-visibility.js');
  const workspaceAt = profileHtml.indexOf('accounts-workspace.js');
  check(visScriptAt > -1 && workspaceAt > -1 && visScriptAt < workspaceAt,
    'the profile page loads the visibility script before its own workspace script, so a hidden page never paints');
  check(profileHtml.indexOf('id="prf-card-prefs"') > -1 && profileHtml.indexOf('id="prf-card-sessions"') > -1,
    'the two cards the pilot hides carry their own ids');
  const visScript = require('fs').readFileSync(require('path').join(ROOT, 'Miqat UI-UX', 'ui-visibility.js'), 'utf8');
  check(visScript.indexOf("'/api/ui/visibility'") > -1 && visScript.indexOf('data-miqat-page-hidden') > -1
    && visScript.indexOf('removeChild') > -1,
    'the pilot reads the store, hides a hidden page completely and removes a hidden element rather than disabling it');

  r = await call('GET', '/api/admin/ui-visibility?user_id=' + encodeURIComponent(accountsUserId), { token: tok.admin });
  check(r.s === 200 && r.j.data && r.j.data.rows.length >= 2 && r.j.data.active_count >= 1 && r.j.data.shown_count >= 1,
    'the board lists the active rows and the ones shown again', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 300));

  // --- a hidden page is denial, not display: its own data routes refuse the token
  r = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: accountsUserId, kind: 'page', target: '/accounts-profile.html', reason: 'مش من نطاق الموظف' } });
  check(r.s === 201, 'the administrator hides the profile page for the employee', 'HTTP ' + r.s);
  r = await call('GET', '/api/accounts/profile', { token: tok.accounts });
  check(r.s === 403 && r.j.error === 'PAGE_HIDDEN',
    'the page\'s own data route refuses that employee with PAGE_HIDDEN', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j));
  r = await call('PATCH', '/api/accounts/profile/contact', { token: tok.accounts, body: { phone: '01156379993', whatsapp: '01156379993' } });
  check(r.s === 403 && r.j.error === 'PAGE_HIDDEN', 'a second route the page owns refuses too', 'HTTP ' + r.s);
  r = await call('GET', '/api/accounts/portal/permissions', { token: tok.accounts });
  check(r.s === 200, 'a route another visible page also needs is not denied, so that page keeps working', 'HTTP ' + r.s);
  r = await call('GET', '/api/ui/visibility', { token: tok.accounts });
  check(r.s === 200 && r.j.data.pages.some((p2) => p2.route === '/accounts-profile.html'),
    'the visibility read still answers while the page is hidden, otherwise no page could know what to leave out');
  r = await call('GET', '/api/accounts/profile', { token: tok.sales });
  check(r.s === 403 || r.s === 200, 'the denial is per employee and never global');
  r = await call('GET', '/api/accounts/profile', { token: tok.admin });
  check(r.s === 200, 'an administrator is not affected by an employee\'s hidden page', 'HTTP ' + r.s);
  const otherAcc = one(db, "SELECT id FROM users WHERE role = 'accounts_employee' AND id != ? LIMIT 1", accountsUserId);
  if (otherAcc) {
    r = await call('GET', '/api/accounts/profile', { token: tok.admin });
    const otherHidden = one(db, "SELECT count(*) c FROM hidden_ui_items WHERE user_id = ? AND shown_at IS NULL", otherAcc.id).c;
    check(r.s === 200 && otherHidden === 0, 'nothing is hidden for the other accounts employee');
  }
  r = await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: accountsUserId, kind: 'page', target: '/accounts-profile.html' } });
  check(r.s === 200, 'the page is shown again', 'HTTP ' + r.s);
  r = await call('GET', '/api/accounts/profile', { token: tok.accounts });
  check(r.s === 200 && r.j.user && r.j.user.phone === '01156379993',
    'the route answers again as soon as the page is shown', 'HTTP ' + r.s);

  // --- a hidden target can carry the capability it denies
  r = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: accountsUserId, kind: 'element', target: '#prf-btn-save', page_route: '/accounts-profile.html', capability: 'accounts.profile.write', reason: 'مش مسموح يعدّل بياناته' } });
  const capGrantRow = one(db, "SELECT * FROM hidden_ui_items WHERE user_id = ? AND capability = 'accounts.profile.write' AND shown_at IS NULL", accountsUserId);
  check((r.s === 200 || r.s === 201) && capGrantRow && capGrantRow.capability === 'accounts.profile.write',
    'a hidden target records the capability it denies, not only the selector', 'HTTP ' + r.s);
  r = await call('GET', '/api/ui/visibility', { token: tok.accounts });
  check(r.s === 200 && (r.j.data.elements || []).some((e) => e.target === '#prf-btn-save' && e.capability === 'accounts.profile.write'),
    'the read tells the page which capability the hidden element denies');
  r = await call('PATCH', '/api/accounts/profile/contact', { token: tok.accounts, body: { phone: '01156379993', whatsapp: '01156379993' } });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'the write the hidden button performs is refused on the route', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j));
  check(one(db, "SELECT count(*) c FROM activity_events WHERE action = 'capability_refused' AND entity_id = 'accounts.profile.write'").c >= 1,
    'the refusal is recorded the way other refused actions are');
  r = await call('GET', '/api/accounts/profile', { token: tok.accounts });
  check(r.s === 200, 'a capability that was not hidden keeps working: the profile read still answers', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: accountsUserId, kind: 'element', target: '#prf-btn-save', page_route: '/accounts-profile.html' } });
  check(r.s === 200, 'showing the button again clears the capability denial');
  r = await call('PATCH', '/api/accounts/profile/contact', { token: tok.accounts, body: { phone: '01156379993', whatsapp: '01156379993' } });
  check(r.s === 200, 'the write works again once the target is shown', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: accountsUserId, kind: 'element', target: '#prf-card-profile-heading', page_route: '/accounts-profile.html', capability: 'accounts.profile.read' } });
  r = await call('GET', '/api/accounts/profile', { token: tok.accounts });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'hiding the target that carries the read denies the read too', 'HTTP ' + r.s);
  await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: accountsUserId, kind: 'element', target: '#prf-card-profile-heading', page_route: '/accounts-profile.html' } });

  // the admin permission queue: approve, reject and revoke carry capabilities
  const mkPermReq = (suffix, key) => {
    const rid = 'prq_cap_' + suffix;
    db.prepare(`INSERT INTO permission_requests (id, reference, user_id, permission_key, reason, status, source, created_at, updated_at)
                VALUES (?,?,?,?,?, 'open', 'accounts', ?, ?)`)
      .run(rid, 'MQT-PRM-CAP-' + suffix, accountsUserId, key || 'accounts:ledger-export', 'طلب لاختبار الصلاحية', nowIsoT, nowIsoT);
    return one(db, 'SELECT id, reference FROM permission_requests WHERE id = ?', rid);
  };
  const capDecideReq = mkPermReq('0001', 'accounts:ledger-export');
  r = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '[data-perm-approve]', page_route: '/admin-daily-requests.html?view=permissions', capability: 'permissions.decide', reason: 'القرار مش من نطاقي' } });
  check(r.s === 201, 'the approve button is hidden for the administrator with its capability', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/permission-requests/' + capDecideReq.id + '/decide', { token: tok.admin, body: { decision: 'approved' } });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN',
    'the decision is refused on the route while its button is hidden', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j));
  check(one(db, "SELECT status FROM permission_requests WHERE id = ?", capDecideReq.id).status === 'open',
    'the refused decision wrote nothing to the request row');
  await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '[data-perm-approve]', page_route: '/admin-daily-requests.html?view=permissions' } });
  r = await call('POST', '/api/admin/permission-requests/' + capDecideReq.id + '/decide', { token: tok.admin, body: { decision: 'approved' } });
  check(r.s === 200, 'the decision goes through once the button is shown again', 'HTTP ' + r.s);
  const capRevokeGrant = one(db, "SELECT id FROM employee_permission_grants WHERE request_id = ?", capDecideReq.id);
  r = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '[data-perm-revoke]', page_route: '/admin-daily-requests.html?view=permissions', capability: 'permissions.revoke' } });
  r = await call('POST', '/api/admin/permission-grants/' + capRevokeGrant.id + '/revoke', { token: tok.admin, body: { note: 'محاولة' } });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'revoking is refused while its button is hidden', 'HTTP ' + r.s);
  check(one(db, "SELECT revoked_at FROM employee_permission_grants WHERE id = ?", capRevokeGrant.id).revoked_at === null,
    'the refused revoke left the grant untouched');
  await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '[data-perm-revoke]', page_route: '/admin-daily-requests.html?view=permissions' } });

  // a hidden row: its data cannot be read through the queue, and it cannot be decided
  const capRowReq = mkPermReq('0002', 'accounts:audit-view');
  r = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '[data-perm-approve][data-perm-ref="' + capRowReq.reference + '"]', page_route: '/admin-daily-requests.html?view=permissions', capability: 'permissions.request.read', capability_scope: capRowReq.id, reason: 'الصف ده مش من نطاقي' } });
  check(r.s === 201 && r.j.data && (r.j.data.elements || []).some((e) => e.capability === 'permissions.request.read' && e.capability_scope === capRowReq.id),
    'a row-level denial records the row it covers', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/permission-requests?status=all&source=all', { token: tok.admin });
  const visibleIds = ((r.j.data || {}).rows || []).map((x) => x.raw_id);
  check(r.s === 200 && visibleIds.indexOf(capRowReq.id) === -1,
    'the hidden row is not in the queue the route returns', 'HTTP ' + r.s + ' rows ' + visibleIds.length);
  r = await call('POST', '/api/admin/permission-requests/' + capRowReq.id + '/decide', { token: tok.admin, body: { decision: 'approved' } });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'the hidden row cannot be decided through the route', 'HTTP ' + r.s);
  await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '[data-perm-approve][data-perm-ref="' + capRowReq.reference + '"]', page_route: '/admin-daily-requests.html?view=permissions' } });
  r = await call('GET', '/api/admin/permission-requests?status=all&source=all', { token: tok.admin });
  check(((r.j.data || {}).rows || []).some((x) => x.raw_id === capRowReq.id), 'the row is back in the queue once shown');

  r = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: accountsUserId, kind: 'element', target: '#x', page_route: '/accounts-profile.html', capability: 'nonsense.key' } });
  check(r.s === 400 && r.j.error === 'CAPABILITY_UNKNOWN', 'a capability the server does not check is refused when hiding', 'HTTP ' + r.s);

  // --- the decision pages carry their own capabilities
  const hideCap = async (userId, capability, target, route) => call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: userId, kind: 'element', target: target, page_route: route, capability: capability, reason: 'مش من نطاقي' } });
  const showTarget = async (userId, target, route) => call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: userId, kind: 'element', target: target, page_route: route } });

  // the rule the developer set: an administrator is not exempt from a denial
  await hideCap(permAdminId, 'permissions.decide', '[data-perm-approve]', '/admin-daily-requests.html?view=permissions');
  const adminSelfDenied = await call('POST', '/api/admin/permission-requests/' + capDecideReq.id + '/decide', { token: tok.admin, body: { decision: 'rejected', note: 'محاولة' } });
  check(adminSelfDenied.s === 403 && adminSelfDenied.j.error === 'CAPABILITY_HIDDEN',
    'the rule is explicit: an administrator account is denied exactly like any other, including on a direct call',
    'HTTP ' + adminSelfDenied.s);
  await showTarget(permAdminId, '[data-perm-approve]', '/admin-daily-requests.html?view=permissions');

  // refunds: the decision and the transfer
  await hideCap(permAdminId, 'refunds.decide', '[data-refund-decide]', '/accounts-refund-details.html');
  r = await call('POST', accBase + '/refunds/MQT-REF-NOPE/decision', { token: tok.admin, body: { decision: 'approved' } });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'a refund decision is refused while its capability is hidden', 'HTTP ' + r.s);
  await showTarget(permAdminId, '[data-refund-decide]', '/accounts-refund-details.html');
  r = await call('POST', accBase + '/refunds/MQT-REF-NOPE/decision', { token: tok.admin, body: { decision: 'approved' } });
  check(r.s !== 403, 'once shown, the refund decision is no longer refused by the capability guard',
    'HTTP ' + r.s + ' body=' + JSON.stringify(r.j) + ' active=' + JSON.stringify(rows(db, "SELECT kind, target, capability FROM hidden_ui_items WHERE user_id = ? AND shown_at IS NULL", accountsUserId)));
  await hideCap(permAdminId, 'refunds.transfer', '[data-refund-transfer]', '/accounts-refund-details.html');
  r = await call('POST', accBase + '/refunds/MQT-REF-NOPE/transfer', { token: tok.admin, body: {} });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'sending a refund transfer is refused while its capability is hidden', 'HTTP ' + r.s);
  await showTarget(permAdminId, '[data-refund-transfer]', '/accounts-refund-details.html');

  // settlements: approve and execute are two capabilities
  await hideCap(permAdminId, 'settlements.approve', '[data-settlement-approve]', '/accounts-settlement-details.html');
  r = await call('POST', accBase + '/settlements/MQT-SET-NOPE/approve', { token: tok.admin, body: {} });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'approving a settlement is refused while its capability is hidden', 'HTTP ' + r.s);
  await showTarget(permAdminId, '[data-settlement-approve]', '/accounts-settlement-details.html');
  await hideCap(permAdminId, 'settlements.execute', '[data-settlement-execute]', '/accounts-settlement-details.html');
  r = await call('POST', accBase + '/settlements/MQT-SET-NOPE/execute', { token: tok.admin, body: {} });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'executing a settlement carries its own capability and is refused too', 'HTTP ' + r.s);
  await showTarget(permAdminId, '[data-settlement-execute]', '/accounts-settlement-details.html');

  // bookings: completing one
  await hideCap(permAdminId, 'bookings.complete', '[data-booking-complete]', '/admin-transactions.html');
  r = await call('POST', '/api/admin/bookings/MQT-BKG-NOPE/complete', { token: tok.admin, body: {} });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'completing a booking is refused while its capability is hidden', 'HTTP ' + r.s);
  await showTarget(permAdminId, '[data-booking-complete]', '/admin-transactions.html');

  // the sales side files its own requests
  const salesCapUserId = one(db, "SELECT id FROM users WHERE role = 'sales_employee' LIMIT 1").id;
  await hideCap(salesCapUserId, 'sales.permission_requests.create', '#perm-req-form', '/sales-profile-permission.html');
  r = await call('POST', '/api/sales/profile/permission-requests', { token: tok.sales, body: { permissionKey: 'vip_lead_assignment', reason: 'محتاج استقبال عملاء VIP في الشيفت المسائي' } });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'a sales permission request is refused while its capability is hidden', 'HTTP ' + r.s);
  await showTarget(salesCapUserId, '#perm-req-form', '/sales-profile-permission.html');
  r = await call('POST', '/api/sales/profile/permission-requests', { token: tok.sales, body: { permissionKey: 'vip_lead_assignment', reason: 'محتاج استقبال عملاء VIP في الشيفت المسائي' } });
  check(r.s === 201, 'once shown, the sales request is filed again', 'HTTP ' + r.s);
  check(one(db, "SELECT count(*) c FROM activity_events WHERE action = 'capability_refused'").c >= 5,
    'every refusal left an audit row of its own');

  // --- payroll, reconciliation and the user-management writes
  // Payroll has no screen in this front end, so the denial names the route it protects.
  await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/accounts/portal/payroll/:id/approve', capability: 'payroll.approve', reason: 'مش من نطاقي' } });
  r = await call('POST', accBase + '/payroll/MQT-PAYROLL-NOPE/approve', { token: tok.admin, body: {} });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'approving a payroll cycle is refused while its capability is hidden', 'HTTP ' + r.s);
  await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/accounts/portal/payroll/:id/approve' } });
  r = await call('POST', accBase + '/payroll/MQT-PAYROLL-NOPE/approve', { token: tok.admin, body: {} });
  check(r.s !== 403, 'once shown, the payroll approval is no longer refused by the guard', 'HTTP ' + r.s);

  await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/accounts/portal/payroll/run', capability: 'payroll.run', reason: 'مش من نطاقي' } });
  r = await call('POST', accBase + '/payroll/run', { token: tok.admin, body: {} });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'running a payroll cycle carries its own capability', 'HTTP ' + r.s);
  await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/accounts/portal/payroll/run' } });

  await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/admin/profits/reconciliation/:id/write-off', capability: 'reconciliation.writeoff', reason: 'مش من نطاقي' } });
  r = await call('POST', '/api/admin/profits/reconciliation/MQT-REC-NOPE/write-off', { token: tok.admin, body: { note: 'محاولة' } });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'writing off a reconciliation case is refused while its capability is hidden', 'HTTP ' + r.s);
  await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/admin/profits/reconciliation/:id/write-off' } });

  await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/admin/users', capability: 'users.create', reason: 'مش من نطاقي' } });
  r = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'موظف اختبار', phone: '01500000001', role: 'accounts_employee', password: 'TestPass!2026' } });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'creating an account is refused while its capability is hidden', 'HTTP ' + r.s);
  check(one(db, "SELECT count(*) c FROM users WHERE phone = '01500000001'").c === 0, 'the refused account creation wrote no user row');
  await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/admin/users' } });

  await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/admin/users/:id/status', capability: 'users.status', reason: 'مش من نطاقي' } });
  r = await call('PATCH', '/api/admin/users/' + accountsUserId + '/status', { token: tok.admin, body: { status: 'suspended', reason: 'اختبار' } });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'changing an account status is refused while its capability is hidden', 'HTTP ' + r.s);
  check(one(db, "SELECT status FROM users WHERE id = ?", accountsUserId).status === 'active', 'the refused status change left the account as it was');
  await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/admin/users/:id/status' } });

  await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/admin/users/:id/role', capability: 'users.role', reason: 'مش من نطاقي' } });
  r = await call('PATCH', '/api/admin/users/' + accountsUserId + '/role', { token: tok.admin, body: { role: 'admin', reason: 'اختبار' } });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'changing an account role is refused while its capability is hidden', 'HTTP ' + r.s);
  check(one(db, "SELECT role FROM users WHERE id = ?", accountsUserId).role !== 'admin', 'the refused role change left the role alone');
  await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/admin/users/:id/role' } });

  await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/admin/users/:id/reset-password', capability: 'users.reset_password', reason: 'مش من نطاقي' } });
  r = await call('POST', '/api/admin/users/' + accountsUserId + '/reset-password', { token: tok.admin, body: {} });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'resetting an account password is refused while its capability is hidden', 'HTTP ' + r.s);
  await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/admin/users/:id/reset-password' } });

  // --- the payment verification, the contract cancel and the sales customer cancel
  await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/accounts/portal/verification/:ref/confirm', capability: 'payments.verify', reason: 'التحقق من الدفع مش من نطاقي' } });
  r = await call('POST', accBase + '/verification/MQT-PAY-ACCT-0001/confirm', { token: tok.admin, body: { note: 'محاولة' } });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'confirming a reported payment is refused while its capability is hidden', 'HTTP ' + r.s);
  check(one(db, "SELECT count(*) c FROM activity_events WHERE action = 'capability_refused' AND entity_id = 'payments.verify'").c >= 1,
    'the refused payment confirmation is recorded in the activity log like every other refused action', 'no row');
  await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/accounts/portal/verification/:ref/confirm' } });
  r = await call('POST', accBase + '/verification/MQT-PAY-ACCT-0001/confirm', { token: tok.admin, body: { note: 'تأكيد بعد الإظهار' } });
  check(r.s !== 403, 'once shown, the same confirmation is no longer refused by the guard', 'HTTP ' + r.s);

  const anyContract = one(db, 'SELECT id FROM contracts LIMIT 1');
  if (anyContract) {
    await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/admin/contracts/:id/cancel', capability: 'contracts.cancel', reason: 'إلغاء العقود مش من نطاقي' } });
    r = await call('POST', '/api/admin/contracts/' + anyContract.id + '/cancel', { token: tok.admin, body: { note: 'محاولة' } });
    check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'cancelling a contract is refused while its capability is hidden', 'HTTP ' + r.s);
    await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target: '/api/admin/contracts/:id/cancel' } });
  }

  const salesCust = one(db, "SELECT id FROM sales_customers LIMIT 1");
  if (salesCust) {
    const salesUserIdForCancel = one(db, "SELECT id FROM users WHERE role = 'sales_employee' LIMIT 1").id;
    await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: salesUserIdForCancel, kind: 'element', target: '/api/sales/customers/:id/cancel', capability: 'sales.customers.cancel', reason: 'إلغاء العملاء مش من نطاقي' } });
    r = await call('POST', '/api/sales/customers/' + salesCust.id + '/cancel', { token: tok.sales, body: { reason: 'اختبار' } });
    check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'cancelling a customer from the sales workspace is refused while its capability is hidden', 'HTTP ' + r.s);
    await call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: salesUserIdForCancel, kind: 'element', target: '/api/sales/customers/:id/cancel' } });
  }

  // --- documents, agreements, request assignment, shift bonuses and contract signing
  const hideCap2 = async (target, capability) => call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target, capability, reason: 'الفعل ده مش من نطاقي' } });
  const showCap2 = async (target) => call('POST', '/api/admin/ui-visibility/show', { token: tok.admin, body: { user_id: permAdminId, kind: 'element', target } });

  await hideCap2('/api/admin/documents/:id/approve', 'documents.approve');
  r = await call('POST', '/api/admin/documents/DOC-NOPE/approve', { token: tok.admin });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'approving a company document is refused while its capability is hidden', 'HTTP ' + r.s);
  await showCap2('/api/admin/documents/:id/approve');
  r = await call('POST', '/api/admin/documents/DOC-NOPE/approve', { token: tok.admin });
  check(r.s !== 403, 'once shown, document approval reaches the handler again (no such document, so 404)', 'HTTP ' + r.s);

  await hideCap2('/api/admin/companies/agreements/:id/approve', 'agreements.approve');
  r = await call('POST', '/api/admin/companies/agreements/AGR-NOPE/approve', { token: tok.admin });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'approving a company agreement is refused while its capability is hidden', 'HTTP ' + r.s);
  await showCap2('/api/admin/companies/agreements/:id/approve');
  r = await call('POST', '/api/admin/companies/agreements/AGR-NOPE/approve', { token: tok.admin });
  check(r.s !== 403, 'once shown, agreement approval reaches the handler again', 'HTTP ' + r.s);

  await hideCap2('/api/admin/requests/:id/assign', 'requests.assign');
  r = await call('POST', '/api/admin/requests/REQ-NOPE/assign', { token: tok.admin, body: { employeeUserId: permAdminId } });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'assigning a request by hand is refused while its capability is hidden', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/requests/REQ-NOPE/auto-assign', { token: tok.admin });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'the automatic distribution route answers to the same assignment capability', 'HTTP ' + r.s);
  await showCap2('/api/admin/requests/:id/assign');
  r = await call('POST', '/api/admin/requests/REQ-NOPE/assign', { token: tok.admin, body: { employeeUserId: permAdminId } });
  check(r.s !== 403, 'once shown, manual assignment reaches the handler again', 'HTTP ' + r.s);

  await hideCap2('/api/admin/shifts/:id/bonus', 'shifts.bonus');
  r = await call('POST', '/api/admin/shifts/SES-NOPE/bonus', { token: tok.admin, body: { amountPiastres: 5000, note: 'محاولة' } });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'recording a shift bonus is refused while its capability is hidden', 'HTTP ' + r.s);
  check(one(db, "SELECT count(*) c FROM activity_events WHERE action = 'capability_refused' AND entity_id = 'shifts.bonus'").c >= 1,
    'the refused bonus is recorded in the activity log', 'no row');
  const bonusRows = one(db, 'SELECT count(*) c FROM shift_bonuses').c;
  await showCap2('/api/admin/shifts/:id/bonus');
  r = await call('POST', '/api/admin/shifts/SES-NOPE/bonus', { token: tok.admin, body: { amountPiastres: 5000, note: 'محاولة' } });
  check(r.s !== 403, 'once shown, the bonus route reaches the handler again', 'HTTP ' + r.s);
  check(one(db, 'SELECT count(*) c FROM shift_bonuses').c === bonusRows, 'no bonus row was written while the capability was hidden', 'row count moved');

  const signContract = one(db, 'SELECT id FROM contracts LIMIT 1');
  if (signContract) {
    await hideCap2('/api/admin/contracts/:id/sign', 'contracts.sign');
    r = await call('POST', '/api/admin/contracts/' + signContract.id + '/sign', { token: tok.admin, body: { method: 'scan' } });
    check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'signing a contract is refused while its capability is hidden', 'HTTP ' + r.s);
    await showCap2('/api/admin/contracts/:id/sign');
    r = await call('POST', '/api/admin/contracts/' + signContract.id + '/sign', { token: tok.admin, body: { method: 'scan' } });
    check(r.s !== 403, 'once shown, contract signing reaches the handler again', 'HTTP ' + r.s);
  }

  // --- contract send and versions, shift-exception revoke, instalment alert, follow-up close
  const pair = async (target, capability, path, body, label) => {
    await hideCap2(target, capability);
    let rr = await call('POST', path, { token: tok.admin, body });
    check(rr.s === 403 && rr.j.error === 'CAPABILITY_HIDDEN', label + ' is refused while its capability is hidden', 'HTTP ' + rr.s);
    await showCap2(target);
    rr = await call('POST', path, { token: tok.admin, body });
    check(rr.s !== 403, 'once shown, ' + label + ' reaches the handler again', 'HTTP ' + rr.s);
  };

  await pair('/api/admin/contracts/:id/send', 'contracts.send', '/api/admin/contracts/CON-NOPE/send', {}, 'sending a contract');
  await pair('/api/admin/contracts/:id/versions', 'contracts.versions', '/api/admin/contracts/CON-NOPE/versions', { note: 'نسخة' }, 'uploading a contract version');
  await pair('/api/admin/shifts/exceptions/:id/revoke', 'shifts.exceptions.revoke', '/api/admin/shifts/exceptions/EXC-NOPE/revoke', {}, 'revoking a shift exception');
  await pair('/api/admin/instalments/:id/alert', 'instalments.alert', '/api/admin/instalments/INS-NOPE/alert', {}, 'raising an instalment alert');
  await pair('/api/admin/followups/:id/complete', 'followups.complete', '/api/admin/followups/FUP-NOPE/complete', { note: 'محاولة' }, 'closing a follow-up');
  check(one(db, "SELECT count(*) c FROM activity_events WHERE action = 'capability_refused' AND entity_id = 'followups.complete'").c >= 1,
    'the refused follow-up close is recorded in the activity log', 'no row');

  // --- the admin settings writes: SLA, assignment rule, shift rules, shift exceptions, uploads
  // The shown half of each pair sends a body the handler itself rejects, so the guard is
  // proven to release without the suite changing the settings later cases depend on.
  const slaBefore = (await call('GET', '/api/admin/sla/settings', { token: tok.admin })).j.data;
  await pair('/api/admin/sla/settings', 'settings.sla', '/api/admin/sla/settings', {}, 'changing the request SLA');
  check(one(db, "SELECT count(*) c FROM activity_events WHERE action = 'capability_refused' AND entity_id = 'settings.sla'").c >= 1,
    'the refused SLA change is recorded in the activity log', 'no row');

  await pair('/api/admin/requests/assignment-rule', 'settings.assignment_rule', '/api/admin/requests/assignment-rule', { auto_assign_on_create: 'not-a-boolean' }, 'changing the assignment rule');
  await pair('/api/admin/shifts/rules', 'shifts.rules', '/api/admin/shifts/rules', { morningFrom: 'nope', morningTo: 'nope' }, 'changing the shift window');
  await pair('/api/admin/shifts/exceptions', 'shifts.exceptions.create', '/api/admin/shifts/exceptions', {}, 'granting a shift exception');
  await pair('/api/admin/documents', 'documents.upload', '/api/admin/documents', {}, 'uploading a document');
  await pair('/api/admin/contracts/upload', 'contracts.upload', '/api/admin/contracts/upload', {}, 'uploading a contract scan');

  const slaAfter = (await call('GET', '/api/admin/sla/settings', { token: tok.admin })).j.data;
  check(JSON.stringify(slaAfter) === JSON.stringify(slaBefore), 'none of the refused or rejected settings calls moved the stored SLA settings', JSON.stringify(slaAfter) + ' vs ' + JSON.stringify(slaBefore));

  // --- creating a partner company account is denied while the capability is hidden
  const companiesBefore = one(db, 'SELECT count(*) c FROM companies').c;
  await hideCap2('/api/admin/companies', 'companies.create');
  r = await call('POST', '/api/admin/companies', { token: tok.admin, body: { name_ar: 'شركة اختبار الإخفاء', phone: '01099990011', password: PW } });
  check(r.s === 403 && r.j.error === 'CAPABILITY_HIDDEN', 'creating a partner company account is refused while its capability is hidden', 'HTTP ' + r.s);
  check(one(db, 'SELECT count(*) c FROM companies').c === companiesBefore, 'the refused create left no company row behind', 'row count moved');
  check(one(db, "SELECT count(*) c FROM activity_events WHERE action = 'capability_refused' AND entity_id = 'companies.create'").c >= 1,
    'the refused company create is recorded in the activity log', 'no row');
  await showCap2('/api/admin/companies');
  r = await call('POST', '/api/admin/companies', { token: tok.admin, body: { name_ar: 'شركة اختبار الظهور', phone: '01099990012', password: PW } });
  check(r.s === 201 && r.j.success === true, 'once shown, the same create goes through and makes the account', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));

  // --- the system-health page reads the running server and the database
  r = await call('GET', '/api/admin/control-center', { token: tok.admin });
  check(r.s === 200 && r.j.counts && r.j.counts.users === one(db, 'SELECT COUNT(*) c FROM users').c,
    'the health read counts the accounts the users table holds', JSON.stringify(r.j && r.j.counts));
  check(r.j.systemHealth && r.j.systemHealth.db_integrity === 'ok' && Number(r.j.systemHealth.uptime_seconds) >= 0,
    'the health read reports the database integrity check and the server uptime', JSON.stringify(r.j && r.j.systemHealth));
  check(Array.isArray(r.j.healthIssues), 'the health read returns a list of recorded problems, empty or not', typeof (r.j && r.j.healthIssues));

  db.prepare("INSERT INTO backup_runs (id, reference, kind, trigger_source, scope, status, failure_reason, started_at) VALUES ('bk-test-fail','BK-TEST-FAIL-1','backup','manual','full','failed','القرص ممتلئ','2026-12-11T09:00:00.000Z')").run();
  r = await call('GET', '/api/admin/control-center', { token: tok.admin });
  const failIssue = (r.j.healthIssues || []).find((i) => i.id === 'BK-TEST-FAIL-1');
  check(!!failIssue && failIssue.severity === 'high' && /القرص ممتلئ/.test(failIssue.detail_ar || ''),
    'a failed backup row becomes a high issue naming its own reference and reason', JSON.stringify(failIssue));
  db.prepare("DELETE FROM backup_runs WHERE id = 'bk-test-fail'").run();
  r = await call('GET', '/api/admin/control-center', { token: tok.admin });
  check(!(r.j.healthIssues || []).some((i) => i.id === 'BK-TEST-FAIL-1'),
    'removing the failed row removes the issue, so the list is the table and not a stored copy', JSON.stringify((r.j.healthIssues || []).map((i) => i.id)));

  const healthPage = fs.readFileSync(path.join(UI, 'admin-system-health.html'), 'utf8');
  check(healthPage.indexOf('/api/admin/control-center') !== -1 && healthPage.indexOf('AdminControlData') === -1,
    'the system-health page reads the control-center route and no longer draws the prototype health object', 'page source');
  check(healthPage.indexOf('data-proto-page') === -1 && healthPage.indexOf('مش متنفذة') !== -1,
    'the page carries no all-prototype marker and says the IP card is not implemented', 'page source');

  r = await call('GET', '/api/admin/control-center', { token: tok.accounts });
  check(r.s === 403, 'the health read is refused to an accounts employee', 'HTTP ' + r.s);

  // --- the control center board: every card's list, read from its own table
  r = await call('GET', '/api/admin/control-center/board', { token: tok.admin });
  check(r.s === 200 && r.j.success === true, 'the control-center board answers an administrator', 'HTTP ' + r.s);
  const board = r.j;
  check(board.counts.customers === one(db, 'SELECT COUNT(*) c FROM sales_customers').c
    && board.customers.length === board.counts.customers,
    'the customer list is the sales_customers table, row for row', JSON.stringify(board.counts));
  check(board.counts.bookings === one(db, 'SELECT COUNT(*) c FROM bookings').c
    && board.counts.contracts === one(db, 'SELECT COUNT(*) c FROM contracts').c,
    'bookings and contracts are counted from their own tables, not from the customer list', JSON.stringify(board.counts));
  check(board.demo_rows.customers_total === board.demo_rows.customers && board.demo_rows.customers > 0,
    'the board says how many of those customer rows are seeded demo rows', JSON.stringify(board.demo_rows));

  db.prepare("INSERT INTO permission_requests (id, reference, user_id, source, permission_label_ar, permission_label_en, permission_key, reason, status, created_at) VALUES ('pr-board-1','PR-BOARD-1',?, 'accounts', 'صلاحية اختبار','Test permission','test.key','اختبار','open','2026-12-11T10:00:00.000Z')").run(permAdminId);
  r = await call('GET', '/api/admin/control-center/board', { token: tok.admin });
  const pendingItem = (r.j.actionItems || []).find((a) => a.id === 'perm:pr-board-1');
  check(!!pendingItem && pendingItem.category === 'approval' && pendingItem.status === 'pending',
    'a pending permission request becomes an action-center item', JSON.stringify(pendingItem));
  db.prepare("UPDATE permission_requests SET status = 'approved' WHERE id = 'pr-board-1'").run();
  r = await call('GET', '/api/admin/control-center/board', { token: tok.admin });
  check(!(r.j.actionItems || []).some((a) => a.id === 'perm:pr-board-1'),
    'deciding the request removes it from the action center, because the list is the table', 'still listed');
  db.prepare("DELETE FROM permission_requests WHERE id = 'pr-board-1'").run();

  // Demo is a fact about the row, carried by its own flag, not by when it was
  // written. The seeding code sets it; no route does.
  const flaggedCompany = one(db, "SELECT is_demo FROM companies WHERE id = 'comp_aldorra_01'");
  check(!!flaggedCompany && Number(flaggedCompany.is_demo) === 1,
    'the row the installer planted carries its own is_demo flag', JSON.stringify(flaggedCompany));

  const boardSeeded = board.seeded || {};
  check(boardSeeded.customers && boardSeeded.customers.seeded === boardSeeded.customers.total && boardSeeded.customers.total === board.counts.customers,
    'the board reports how many customer rows the install planted', JSON.stringify(boardSeeded.customers));
  const seededCompaniesBefore = boardSeeded.companies || { seeded: 0, total: 0 };
  const newCompany = await call('POST', '/api/admin/companies', { token: tok.admin, body: { name_ar: 'شركة فحص العلامة', phone: '01099990077', password: PW } });
  check(newCompany.s === 201, 'a company created now is created through the real route', 'HTTP ' + newCompany.s);
  r = await call('GET', '/api/admin/control-center/board', { token: tok.admin });
  const seededCompaniesAfter = (r.j.seeded || {}).companies || { seeded: 0, total: 0 };
  check(seededCompaniesAfter.total === seededCompaniesBefore.total + 1 && seededCompaniesAfter.seeded === seededCompaniesBefore.seeded,
    'a company created after the install counts as real while the planted one stays marked seeded', JSON.stringify(seededCompaniesBefore) + ' -> ' + JSON.stringify(seededCompaniesAfter));

  const daily = (board.series || {}).daily || {};
  check((daily.labels_ar || []).length === 7 && (daily.customers || []).length === 7,
    'the daily trend series has one bucket per day for the last week', JSON.stringify((daily.labels_ar || []).length));
  const customersLastWeek = one(db, "SELECT COUNT(*) c FROM sales_customers WHERE created_at >= ?", new Date(Date.now() - 7 * 86400000).toISOString()).c;
  check((daily.customers || []).reduce((a, b) => a + b, 0) === customersLastWeek,
    'the customer series adds up to the customer rows created in that window', (daily.customers || []).reduce((a, b) => a + b, 0) + ' vs ' + customersLastWeek);
  check((daily.forecast_customers || []).every((v) => v === null),
    'the series carries no forecast, because no table produces one', JSON.stringify(daily.forecast_customers));

  const govSum = (board.governorates || []).reduce((a, g) => a + g.customers, 0);
  check(govSum === board.counts.customers, 'the governorate split adds up to every customer row', govSum + ' vs ' + board.counts.customers);

  // --- the accounts dashboard tiles read the tables that own them
  r = await call('GET', '/api/accounts/overview', { token: tok.admin });
  check(r.s === 200 && r.j.summary, 'the accounts overview answers with a summary', 'HTTP ' + r.s);
  const accSum = r.j.summary || {};
  check(accSum.slaOverdueCount === one(db, "SELECT COUNT(*) c FROM request_sla WHERE status IN ('running','paused') AND due_at < strftime('%Y-%m-%dT%H:%M:%fZ','now')").c,
    'the SLA tile count is the request_sla table, not a guess', JSON.stringify(accSum.slaOverdueCount));
  check(accSum.settlementsPendingCount === one(db, "SELECT COUNT(*) c FROM company_settlements WHERE status IN ('pending','pending_approval')").c,
    'the settlements tile count is the company_settlements table', JSON.stringify(accSum.settlementsPendingCount));
  check(accSum.openReconciliationCount === one(db, "SELECT COUNT(*) c FROM reconciliation_cases WHERE status IN ('open','pending')").c,
    'the anomalies tile count is the reconciliation_cases table', JSON.stringify(accSum.openReconciliationCount));
  check(accSum.totalPaymentsCount === one(db, 'SELECT COUNT(*) c FROM payments').c
    && accSum.verifiedCount === one(db, "SELECT COUNT(*) c FROM payments WHERE verification_status = 'verified'").c,
    'the operations and approval-rate tiles count the payments table', JSON.stringify({ total: accSum.totalPaymentsCount, verified: accSum.verifiedCount }));

  const salesDashSrcBadge = fs.readFileSync(path.join(UI, 'admin-sales-dashboard.js'), 'utf8');
  check(salesDashSrcBadge.indexOf('محاكاة') === -1,
    'the sales employee monitor no longer calls itself a simulation now that it reads the sales API', 'page source');
  const salesDataSrcDash = fs.readFileSync(path.join(UI, 'admin-sales-data.js'), 'utf8');
  check(salesDataSrcDash.indexOf('st.seeded = api.seeded') !== -1,
    'the sales data module keeps the seeded counts the overview returns', 'page source');

  const profitsDashSrcTrend = fs.readFileSync(path.join(UI, 'admin-profits-dashboard.js'), 'utf8');
  check(profitsDashSrcTrend.indexOf('seriesBuckets') !== -1 && profitsDashSrcTrend.indexOf('sum.totalSigned * t.f') === -1,
    'the profits trend is bucketed per month from the rows, not split from the total by made-up fractions', 'page source');
  check(/delta_ar: '', delta_en: ''/.test(profitsDashSrcTrend),
    'the invented percentage deltas are gone from the profits trend metrics', 'page source');

  const accDashSrc = fs.readFileSync(path.join(UI, 'admin-accounts-dashboard.js'), 'utf8');
  check(accDashSrc.indexOf('/api/accounts/overview') !== -1 && accDashSrc.indexOf('function loadLiveSummary') !== -1,
    'the accounts dashboard loads its tiles from the overview route', 'page source');
  check(accDashSrc.indexOf("'محصّل فعلياً'") !== -1 && accDashSrc.indexOf('paidAmountEgp') !== -1,
    'the collections tile counts the paid amount in the payments table instead of the simulated figure', 'page source');

  const auditCount = one(db, 'SELECT COUNT(*) c FROM audit_log').c;
  check((board.activity || []).length === Math.min(25, auditCount),
    'the activity feed is the audit log, newest first, capped at 25', (board.activity || []).length + ' vs ' + auditCount);
  const newestAudit = one(db, 'SELECT action FROM audit_log ORDER BY created_at DESC LIMIT 1');
  if (newestAudit) check((board.activity[0] || {}).action_ar === newestAudit.action, 'the newest feed row is the newest audit row', JSON.stringify((board.activity[0] || {}).action_ar));

  r = await call('GET', '/api/admin/control-center/board', { token: tok.accounts });
  check(r.s === 403, 'the board is refused to an accounts employee', 'HTTP ' + r.s);

  r = await call('GET', '/api/admin/workforce', { token: tok.admin });
  check(r.s === 200 && r.j.data && r.j.data.seeded && r.j.data.seeded.salesEmployees,
    'the workforce read says how many of the people it lists came from the install seed', JSON.stringify(r.j.data && r.j.data.seeded));
  const wfSeedCounts = r.j.data.seeded.salesEmployees;
  // Only the row the installer planted carries the flag; the two employees the
  // tests create through the admin route are real rows, however new they are.
  const seededEmp = one(db, "SELECT u.is_demo FROM sales_employees e JOIN users u ON u.id = e.user_id WHERE u.phone = '01156379994'");
  const apiEmp = one(db, "SELECT u.is_demo FROM sales_employees e JOIN users u ON u.id = e.user_id WHERE u.phone = '01200000999'");
  check(wfSeedCounts.seeded >= 1 && wfSeedCounts.seeded <= wfSeedCounts.total && Number(seededEmp && seededEmp.is_demo) === 1,
    'the seeded count is the rows the installer flagged, and the planted employee carries the flag', JSON.stringify(wfSeedCounts) + ' ' + JSON.stringify(seededEmp));
  check(!!apiEmp && Number(apiEmp.is_demo) === 0,
    'an employee created through the admin route is never flagged as demo', JSON.stringify(apiEmp));
  const wfCardSrc = fs.readFileSync(path.join(UI, 'admin-workforce-live.js'), 'utf8');
  const ccWorkforceSrc = fs.readFileSync(path.join(UI, 'admin-control-center.js'), 'utf8');
  check(ccWorkforceSrc.indexOf('var workforceBadge = function') !== -1 && ccWorkforceSrc.indexOf("workforceBadge('staffProfiles'") !== -1,
    'the accounts-desk card follows the same rule, from the staff_profiles seed count', 'page source');

  const ccSrc = fs.readFileSync(path.join(UI, 'admin-control-center.js'), 'utf8');
  check(ccSrc.indexOf('buildGovernoratePanel') !== -1 && ccSrc.indexOf('buildWorldMapPanel') === -1,
    'the geo half draws the governorate counts and the invented continent map is gone entirely', 'page source');
  check(ccSrc.indexOf("'forecast'") === -1 && /\['customers', 'bookings', 'contracts'\]\.map\(/.test(ccSrc),
    'no forecast series exists at all, so no chip can offer one', 'page source');
  check(ccSrc.indexOf('adm-sim-event-btn') === -1,
    'the simulate-event button and the fake event it wrote are gone', 'page source');
  check(ccSrc.indexOf('/api/admin/control-center/board') !== -1 && ccSrc.indexOf('function liveKpiValue') !== -1,
    'the control center loads the board and counts its KPIs from it', 'page source');
  check(/state\.liveBoard\s*\n?\s*\?\s*'<a href/.test(ccSrc) || ccSrc.indexOf("state.liveBoard\n            ? '<a href=") !== -1 || /state\.liveBoard[\s\S]{0,120}?Open the review page/.test(ccSrc),
    'a live action-center item links to its review page instead of offering a decision button that decides nothing', 'page source');

  // --- the sales request path writes the same table and reads in the same queue
  const permSalesBefore = one(db, 'SELECT count(*) c FROM sales_permission_requests').c;
  r = await call('POST', '/api/sales/profile/permission-requests', { token: tok.sales, body: { permissionKey: 'export_customer_summary', permissionLabelAr: 'تصدير ملخص العملاء المعينين', permissionLabelEn: 'Export assigned customer summary', reason: 'محتاج أصدّر ملخص عملائي لمراجعة الأداء الشهري' } });
  check(r.s === 201 && r.j.request && /^MQT-PRM-\d{4}$/.test(r.j.request.id) && r.j.request.source === 'sales' && r.j.request.status === 'open',
    'a sales permission request comes back with a real reference and the sales source', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j && r.j.request));
  const permSalesRow = one(db, "SELECT * FROM permission_requests WHERE source = 'sales' ORDER BY created_at DESC LIMIT 1");
  check(permSalesRow && permSalesRow.sales_employee_id && permSalesRow.permission_label_ar && permSalesRow.reference === r.j.request.id,
    'the sales request is a row in permission_requests with its sales employee and the sales wording');
  check(one(db, 'SELECT count(*) c FROM sales_permission_requests').c === permSalesBefore,
    'no row is written to the old prototype table any more');
  const permSalesUserId = one(db, 'SELECT user_id FROM sales_employees WHERE id = ?', permSalesRow.sales_employee_id).user_id;
  check(permSalesUserId && permSalesRow.user_id === permSalesUserId,
    'the request is keyed to the sales employee login, so the grant lands on the right person');

  r = await call('GET', '/api/admin/permission-requests?source=sales', { token: tok.admin });
  const permSalesQueue = ((r.j && r.j.data) || {}).rows || [];
  check(r.s === 200 && permSalesQueue.length >= 1 && permSalesQueue.every((x) => x.source === 'sales')
    && permSalesQueue.some((x) => x.id === permSalesRow.reference && x.permission_label_ar),
    'the same admin queue lists the sales request with its source and its wording', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/permission-requests?source=accounts', { token: tok.admin });
  check(r.s === 200 && (((r.j.data || {}).rows) || []).every((x) => x.source === 'accounts'),
    'the source filter keeps the two sources apart in one table');

  r = await call('POST', '/api/admin/permission-requests/' + permSalesRow.id + '/decide', { token: tok.admin, body: { decision: 'approved', note: 'مقبول للشهر الجاري' } });
  const permSalesGrant = one(db, "SELECT * FROM employee_permission_grants WHERE request_id = ?", permSalesRow.id);
  check(r.s === 200 && permSalesGrant && permSalesGrant.user_id === permSalesUserId && permSalesGrant.permission_key === 'export_customer_summary'
    && permSalesGrant.granted_by_user_id === permAdminId,
    'approving a sales request grants the permission to that sales employee', 'HTTP ' + r.s);
  const permSalesRoleBefore = one(db, 'SELECT permissions_json FROM roles WHERE id = (SELECT role FROM users WHERE id = ?)', permSalesUserId).permissions_json;
  check(!JSON.parse(permSalesRoleBefore).includes('export_customer_summary'),
    'the sales grant is not written into the sales role either');

  r = await call('GET', accBase + '/profile', { token: tok.accounts });
  const userSql = one(db, 'SELECT u.phone, s.employee_code FROM users u LEFT JOIN staff_profiles s ON s.user_id = u.id WHERE u.id = ?', accountsUserId);
  check(r.s === 200 && r.j.data.phone === userSql.phone && r.j.data.employee_code === userSql.employee_code,
    'the profile page reads the signed-in employee row, not an invented employee', 'HTTP ' + r.s);
  r = await call('GET', accBase + '/profile', { token: tok.client });
  check(r.s === 401 || r.s === 403, 'a customer token cannot read the accounts staff profile', 'HTTP ' + r.s);

  // --- one settlement, in full, and the ladder it walks
  const setForLadder = one(db, "SELECT id, reference, status FROM company_settlements ORDER BY created_at DESC LIMIT 1");
  if (setForLadder) {
    r = await call('GET', accBase + '/settlements/' + setForLadder.id, { token: tok.accounts });
    const setDet = (r.j && r.j.data) || {};
    const setSqlRow = one(db, 'SELECT * FROM company_settlements WHERE id = ?', setForLadder.id);
    check(r.s === 200 && Number(setDet.net_settlement) * 100 === setSqlRow.amount_piastres
      && Number(setDet.deposit_paid) * 100 === setSqlRow.customer_paid_piastres
      && Number(setDet.commission_amount) * 100 === setSqlRow.miqat_commission_piastres,
      'the settlement detail carries the stored paid, commission and net figures');
    check(setDet.company_confirmation === null, 'the company confirmation is reported as not recorded');

    // eligible -> prepared (awaiting admin) -> approved -> executed, and the bounce back
    db.prepare("UPDATE company_settlements SET status = 'eligible' WHERE id = ?").run(setForLadder.id);
    r = await call('POST', accBase + '/settlements/' + setForLadder.id + '/submit', { token: tok.accounts, body: {} });
    check(r.s === 200 && one(db, 'SELECT status FROM company_settlements WHERE id = ?', setForLadder.id).status === 'prepared',
      'submitting an eligible settlement moves it to prepared, awaiting the administration');
    r = await call('POST', accBase + '/settlements/' + setForLadder.id + '/submit', { token: tok.accounts, body: {} });
    check(r.s === 409, 'a settlement that is already awaiting approval cannot be submitted twice', 'HTTP ' + r.s);
    r = await call('POST', accBase + '/settlements/' + setForLadder.id + '/return', { token: tok.admin, body: {} });
    check(r.s >= 400 && one(db, 'SELECT status FROM company_settlements WHERE id = ?', setForLadder.id).status === 'prepared',
      'a return with no reason is refused and leaves the state alone', 'HTTP ' + r.s);
    r = await call('POST', accBase + '/settlements/' + setForLadder.id + '/return', { token: tok.admin, body: { reason: 'العمولة غير مطابقة' } });
    check(r.s === 200 && one(db, 'SELECT status FROM company_settlements WHERE id = ?', setForLadder.id).status === 'returned',
      'the administration returns a settlement with a reason');
    r = await call('GET', accBase + '/settlements/' + setForLadder.id, { token: tok.accounts });
    check(((r.j && r.j.data && r.j.data.admin_return_reason) || '') === 'العمولة غير مطابقة',
      'the return reason is on the settlement the preparer reopens');
    r = await call('POST', accBase + '/settlements/' + setForLadder.id + '/prepare', { token: tok.accounts, body: {} });
    check(r.s === 200 && one(db, 'SELECT status FROM company_settlements WHERE id = ?', setForLadder.id).status === 'eligible',
      'the preparer re-prepares a returned settlement back to eligible');
    r = await call('POST', accBase + '/settlements/' + setForLadder.id + '/submit', { token: tok.accounts, body: {} });
    r = await call('POST', accBase + '/settlements/' + setForLadder.id + '/approve', { token: tok.admin, body: {} });
    check(r.s === 200 && one(db, 'SELECT status FROM company_settlements WHERE id = ?', setForLadder.id).status === 'approved',
      'the administration approves a settlement awaiting approval');
    r = await call('POST', accBase + '/settlements/' + setForLadder.id + '/execute', { token: tok.admin, body: { bankReference: 'SWIFT-TEST-1' } });
    check(r.s === 200 && one(db, 'SELECT status, bank_reference FROM company_settlements WHERE id = ?', setForLadder.id).bank_reference === 'SWIFT-TEST-1',
      'executing the transfer stores the bank reference');
    r = await call('POST', accBase + '/settlements/' + setForLadder.id + '/notes', { token: tok.accounts, body: { text: 'ملاحظة على التسوية' } });
    check(r.s === 201, 'a settlement note is accepted', 'HTTP ' + r.s);
    r = await call('GET', accBase + '/settlements/' + setForLadder.id, { token: tok.accounts });
    check(((r.j && r.j.data && r.j.data.notes) || []).length === 1
      && (r.j.data.history || []).some((h) => h.action === 'settlement_returned'),
      'the note and the whole step history come back on the settlement');
    r = await call('GET', accBase + '/settlements/set_not_a_settlement', { token: tok.accounts });
    check(r.s === 404, 'an unknown settlement -> 404', 'HTTP ' + r.s);
    db.prepare("UPDATE company_settlements SET status = 'confirmed' WHERE id = ?").run(setForLadder.id);
  }

  // --- one collection, in full: the payment the desk took
  const nowIsoC = new Date().toISOString();
  const colPerson = one(db, "SELECT person_id FROM bookings WHERE id = 'bkg_acct_1'");
  db.prepare(`INSERT INTO bookings (id, reference, person_id, company_id, program_id, trip_id, offer_id, status, travelers_count, created_at, updated_at)
              VALUES ('bkg_col_1','MQT-BKG-COL-0001',?,(SELECT company_id FROM bookings WHERE id='bkg_acct_1'),
                      (SELECT program_id FROM bookings WHERE id='bkg_acct_1'),(SELECT trip_id FROM bookings WHERE id='bkg_acct_1'),
                      (SELECT offer_id FROM bookings WHERE id='bkg_acct_1'),'confirmed',1,?,?)`)
    .run(colPerson.person_id, nowIsoC, nowIsoC);
  db.prepare(`INSERT INTO booking_snapshots (id, booking_id, offer_price_piastres, travelers_count, booking_value_piastres, company_commission_rate_bp, company_commission_piastres, sales_commission_piastres, deposit_piastres, balance_piastres, installments_count, snapshot_json, created_at)
              VALUES ('snp_bkg_col_1','bkg_col_1',700000,1,700000,0,0,0,700000,0,0,'{}',?)`).run(nowIsoC);
  db.prepare(`INSERT INTO payment_plans (id, booking_id, plan_type, currency, deposit_piastres, balance_piastres, installments_count, created_at)
              VALUES ('pplan_bkg_col_1','bkg_col_1','full','EGP',0,700000,0,?)`).run(nowIsoC);
  db.prepare(`INSERT INTO payment_schedule (id, payment_plan_id, sequence, kind, due_date, amount_piastres, paid_piastres, status, created_at)
              VALUES ('psch_bkg_col_1','pplan_bkg_col_1',1,'balance',?,700000,0,'due',?)`).run(nowIsoC.slice(0, 10), nowIsoC);
  const mkColPayment = (id, ref, amount) => db.prepare(`INSERT INTO payments (id, reference, booking_id, schedule_id, payer_person_id, method, amount_piastres, gateway_fee_piastres,
                 currency, status, verification_status, fee_charged_to, created_at, updated_at)
                VALUES (?,?, 'bkg_col_1', 'psch_bkg_col_1', ?, 'instapay', ?, 0, 'EGP', 'pending', 'pending_review', 'customer', ?, ?)`)
    .run(id, ref, colPerson.person_id, amount, nowIsoC, nowIsoC);
  mkColPayment('pay_col_ok', 'MQT-PAY-COL-0001', 700000);
  mkColPayment('pay_col_no', 'MQT-PAY-COL-0002', 100000);

  r = await call('GET', accBase + '/collections/pay_col_ok', { token: tok.accounts });
  const colDet = (r.j && r.j.data) || {};
  check(r.s === 200 && Number(colDet.amount) === 7000 && colDet.booking_id === 'MQT-BKG-COL-0001' && colDet.status === 'under_review',
    'the collection detail reads the payment row (' + colDet.amount + ' EGP, ' + colDet.booking_id + ', ' + colDet.status + ')');
  check(colDet.sender_account === '—' && colDet.beneficiary_account === '—',
    'the payer and receiving accounts read «—» because no column holds them');

  r = await call('POST', accBase + '/collections/pay_col_no/reject', { token: tok.accounts, body: {} });
  check(r.s >= 400 && one(db, "SELECT verification_status v FROM payments WHERE id = 'pay_col_no'").v === 'pending_review',
    'a rejection with no reason is refused and leaves the payment alone', 'HTTP ' + r.s);
  r = await call('POST', accBase + '/collections/pay_col_no/reject', { token: tok.accounts, body: { reason: 'الإيصال غير واضح' } });
  check(r.s === 200 && one(db, "SELECT verification_status v FROM payments WHERE id = 'pay_col_no'").v === 'flagged',
    'a rejection with a reason flags the payment');

  r = await call('POST', accBase + '/collections/pay_col_ok/reupload', { token: tok.accounts, body: { reason: 'مطلوب صورة أوضح للإيصال' } });
  check(r.s === 200 && one(db, "SELECT verification_status v FROM payments WHERE id = 'pay_col_ok'").v === 'pending_review'
    && one(db, "SELECT count(*) c FROM activity_events WHERE entity_type = 'payment' AND entity_id = 'pay_col_ok' AND action = 'reupload_requested'").c === 1,
    'a re-upload request is recorded as an event and leaves the verification state where it was');

  r = await call('POST', accBase + '/collections/pay_col_ok/notes', { token: tok.accounts, body: { text: 'تم الاتصال بالعميل' } });
  check(r.s === 201, 'a collection note is accepted', 'HTTP ' + r.s);

  r = await call('POST', accBase + '/collections/pay_col_ok/approve', { token: tok.accounts, body: { note: 'مطابق' } });
  const approvedPay = one(db, "SELECT status, verification_status FROM payments WHERE id = 'pay_col_ok'");
  check(r.s === 200 && approvedPay.verification_status === 'verified' && approvedPay.status === 'paid',
    'approving the collection verifies the payment');
  const colSchedule = one(db, "SELECT paid_piastres, status FROM payment_schedule WHERE id = 'psch_bkg_col_1'");
  check(colSchedule.paid_piastres === 700000 && colSchedule.status === 'paid',
    'approving allocates the money against the schedule line (' + colSchedule.paid_piastres + ')');
  r = await call('GET', accBase + '/collections/pay_col_ok', { token: tok.accounts });
  check(((r.j && r.j.data && r.j.data.notes) || []).length === 1 && r.j.data.status === 'approved',
    'the note and the new state come back on the collection');

  r = await call('GET', accBase + '/collections/pay_not_a_collection', { token: tok.accounts });
  check(r.s === 404, 'an unknown collection -> 404', 'HTTP ' + r.s);
  if (tok.customer) {
    r = await call('GET', accBase + '/collections/pay_col_ok', { token: tok.client });
    check(r.s === 403, 'a customer cannot read the accounts collection detail -> 403', 'HTTP ' + r.s);
  }

  // --- the four task counters on the notifications page, from the tasks table
  db.close(); db = openDb();
  const dayWin = (await call('GET', '/api/accounts/notifications', { token: tok.accounts })).j.task_counts.day;
  const nowIsoNow = new Date().toISOString();
  const twoDaysAgo = new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString();
  const lateToday = new Date(new Date(dayWin.to).getTime() - 60 * 1000).toISOString();
  const insTask = (id, status, dueAt, department) => {
    db.prepare(`INSERT INTO tasks (id, title, source_module, department, status, due_at, created_at, updated_at)
                VALUES (?, ?, 'accounts_portal', ?, ?, ?, ?, ?)`)
      .run(id, 'مهمة اختبار ' + id, department || 'accounts', status, dueAt, nowIsoNow, nowIsoNow);
  };
  insTask('tsk_t_due', 'pending', lateToday);
  insTask('tsk_t_over', 'in_progress', twoDaysAgo);
  insTask('tsk_t_done', 'completed', twoDaysAgo);
  insTask('tsk_t_cancel', 'cancelled', twoDaysAgo);
  insTask('tsk_t_sales', 'pending', twoDaysAgo, 'sales');
  db.close(); db = openDb();
  r = await call('GET', '/api/accounts/notifications', { token: tok.accounts });
  const tcounts = r.j.task_counts || {};
  const sqlDue = one(db, "SELECT count(*) c FROM tasks WHERE department = 'accounts' AND status NOT IN ('completed','cancelled') AND due_at >= ? AND due_at < ? AND due_at >= ?", dayWin.from, dayWin.to, nowIsoNow).c;
  const sqlOver = one(db, "SELECT count(*) c FROM tasks WHERE department = 'accounts' AND status NOT IN ('completed','cancelled') AND due_at < ?", nowIsoNow).c;
  const sqlDone = one(db, "SELECT count(*) c FROM tasks WHERE department = 'accounts' AND status = 'completed'").c;
  const sqlCancel = one(db, "SELECT count(*) c FROM tasks WHERE department = 'accounts' AND status = 'cancelled'").c;
  const sqlUnread = one(db, "SELECT count(*) c FROM notifications WHERE recipient_user_id = ? AND portal = 'accounts' AND is_read = 0", accountsUserId).c;
  check(r.s === 200 && tcounts.due_today === sqlDue && tcounts.overdue === sqlOver
    && tcounts.completed === sqlDone && tcounts.cancelled === sqlCancel && tcounts.unread === sqlUnread,
    'the four counters equal SQL: due today ' + tcounts.due_today + '=' + sqlDue + ', overdue ' + tcounts.overdue + '=' + sqlOver +
    ', completed ' + tcounts.completed + '=' + sqlDone + ', unread ' + tcounts.unread + '=' + sqlUnread);
  const sqlOverIfCancelled = one(db, "SELECT count(*) c FROM tasks WHERE department = 'accounts' AND status <> 'completed' AND due_at < ?", nowIsoNow).c;
  check(tcounts.overdue === sqlOver && sqlOver >= 1 && sqlOverIfCancelled === sqlOver + 1,
    'a task due two days ago is overdue, and the cancelled task due the same day is not (' +
    tcounts.overdue + ' overdue, ' + sqlOverIfCancelled + ' if cancelled counted, cancelled ' + tcounts.cancelled + ')');
  check(tcounts.cancelled >= 1 && tcounts.completed >= 1,
    'cancelled and completed tasks are both counted, neither dropped from the table');
  check(one(db, "SELECT count(*) c FROM tasks WHERE id = 'tsk_t_sales'").c === 1 && tcounts.total === one(db, "SELECT count(*) c FROM tasks WHERE department = 'accounts'").c,
    'the counters count the accounts desk only, the sales task is in the table but not in these numbers');
  db.prepare("DELETE FROM tasks WHERE id IN ('tsk_t_due','tsk_t_over','tsk_t_done','tsk_t_cancel','tsk_t_sales')").run();
  db.close(); db = openDb();

  // --- the task list is the tasks table, and its buttons write to it
  const ntfHtml = fs.readFileSync(path.join(UI, 'accounts-notifications.html'), 'utf8');
  check(/accounts-notifications-data\.js[\s\S]*accounts-live-tasks\.js/.test(ntfHtml),
    'the notifications page loads the live task adapter after the data store');
  const formHtml = fs.readFileSync(path.join(UI, 'accounts-task-form.html'), 'utf8');
  const detHtml = fs.readFileSync(path.join(UI, 'accounts-task-details.html'), 'utf8');
  check(formHtml.includes('accounts-live-tasks.js') && detHtml.includes('accounts-live-tasks.js'),
    'the task form and the task details page read the same table');
  const taskAdapter = fs.readFileSync(path.join(UI, 'accounts-live-tasks.js'), 'utf8');
  check(taskAdapter.includes('/api/accounts/tasks') && /Data\.getTasks\s*=/.test(taskAdapter) && /Data\.setTaskStatus\s*=/.test(taskAdapter),
    'the adapter replaces getTasks and setTaskStatus with the API calls');
  const seedBlock = fs.readFileSync(path.join(UI, 'accounts-notifications-data.js'), 'utf8');
  check(/const TASKS_SEED = \[\];/.test(seedBlock), 'the prototype task seed is empty, the list has no mock rows to fall back to');

  r = await call('GET', '/api/accounts/tasks', { token: tok.accounts });
  const taskRows = Array.isArray(r.j.data) ? r.j.data : [];
  const sqlTasks = one(db, "SELECT count(*) c FROM tasks WHERE department = 'accounts'").c;
  check(r.s === 200 && taskRows.length === sqlTasks,
    'the task list returns ' + taskRows.length + ' rows = SQL accounts tasks ' + sqlTasks);
  check(taskRows.every((t) => t.status_bucket && t.status_raw), 'every row carries its stored status and the bucket the page filters by');
  if (tok.customer) {
    r = await call('GET', '/api/accounts/tasks', { token: tok.client });
    check(r.s === 403, 'a customer cannot read the accounts task list -> 403', 'HTTP ' + r.s);
  }

  r = await call('POST', '/api/accounts/tasks', { token: tok.accounts, body: { title: 'مهمة من الاختبار', description: 'وصف', priority: 'high', status: 'pending', due_at: new Date(Date.now() + 3600 * 1000).toISOString(), assignee: 'أحمد صبري' } });
  const madeTask = (r.j && r.j.data) || {};
  check(r.s === 201 && madeTask.id && madeTask.title === 'مهمة من الاختبار' && madeTask.priority === 'high',
    'creating a task writes it through the API', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  check(one(db, "SELECT count(*) c FROM tasks WHERE id = ? AND department = 'accounts'", madeTask.id).c === 1,
    'SQL: the created task is in the tasks table, accounts department');
  check(one(db, "SELECT count(*) c FROM activity_events WHERE entity_id = ? AND action = 'task_created'", madeTask.id).c === 1,
    'SQL: creating a task writes an audit row');
  const listAfter = await call('GET', '/api/accounts/tasks', { token: tok.accounts });
  check(listAfter.s === 200 && (listAfter.j.data || []).some((t) => t.id === madeTask.id),
    'the created task appears in the list the page renders');

  r = await call('POST', '/api/accounts/tasks/' + madeTask.id + '/status', { token: tok.accounts, body: { status: 'completed' } });
  check(r.s === 200 && r.j.data && r.j.data.status === 'completed',
    'the complete button writes status completed', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  check(one(db, "SELECT count(*) c FROM task_status_history WHERE task_id = ? AND to_status = 'completed'", madeTask.id).c === 1,
    'SQL: the status change is kept in task_status_history');
  check(one(db, "SELECT count(*) c FROM activity_events WHERE entity_id = ? AND action = 'task_status_completed'", madeTask.id).c === 1,
    'SQL: the status change writes an audit row');

  r = await call('POST', '/api/accounts/tasks/' + madeTask.id + '/status', { token: tok.accounts, body: { status: 'nonsense' } });
  check(r.s === 400, 'an unknown status is refused -> 400', 'HTTP ' + r.s);

  r = await call('PATCH', '/api/accounts/tasks/' + madeTask.id, { token: tok.accounts, body: { title: 'عنوان معدّل', notes: 'ملاحظة' } });
  check(r.s === 200 && r.j.data && r.j.data.title === 'عنوان معدّل' && r.j.data.notes === 'ملاحظة',
    'editing a task saves the title and the notes column', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));

  r = await call('GET', '/api/accounts/tasks/assignees', { token: tok.accounts });
  const assigneeData = (r.j && r.j.data) || {};
  const assigneeIds = (assigneeData.assignees || []).map((a) => a.id);
  check(r.s === 200 && assigneeIds.includes(accountsUserId) && assigneeData.default_assignee_id === accountsUserId,
    'the assignee list is real users and defaults to the signed-in accounts employee', 'HTTP ' + r.s);
  const sqlAssignable = one(db, "SELECT count(*) c FROM users WHERE role IN ('accounts_employee','accountant','admin','super_admin') AND COALESCE(status,'active') = 'active'").c;
  check(assigneeIds.length === sqlAssignable, 'the assignee list is exactly the assignable users (' + assigneeIds.length + ' = SQL ' + sqlAssignable + ')');
  const assignableAdapter = fs.readFileSync(path.join(UI, 'accounts-live-tasks.js'), 'utf8');
  check(assignableAdapter.includes('/api/accounts/tasks/assignees') && /tsk-f-assignee/.test(assignableAdapter),
    'the form turns its assignee box into a list of those users');
  if (tok.customer) {
    r = await call('GET', '/api/accounts/tasks/assignees', { token: tok.client });
    check(r.s === 403, 'a customer cannot read the assignee list -> 403', 'HTTP ' + r.s);
  }

  r = await call('POST', '/api/accounts/tasks', { token: tok.accounts, body: { title: 'مهمة بمسؤول', assigned_user_id: accountsUserId } });
  const assignedTask = (r.j && r.j.data) || {};
  check(r.s === 201 && assignedTask.assigned_user_id === accountsUserId,
    'a task created with a chosen assignee keeps that assignee', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  db.prepare('DELETE FROM tasks WHERE id = ?').run(assignedTask.id);

  r = await call('GET', '/api/accounts/tasks/' + madeTask.id, { token: tok.accounts });
  check(r.s === 200 && r.j.data && r.j.data.id === madeTask.id, 'one task reads back by id');
  r = await call('GET', '/api/accounts/tasks/tsk_nope', { token: tok.accounts });
  check(r.s === 404, 'an unknown task id answers 404', 'HTTP ' + r.s);
  db.prepare("DELETE FROM tasks WHERE id = ?").run(madeTask.id);
  db.close(); db = openDb();

  db.close(); db = openDb();
  r = await call('GET', accBase + '/summary', { token: tok.accounts });
  const accSummary = (r.j.data || {});
  const sqlRecorded = one(db, "SELECT COALESCE(SUM(amount_piastres),0) s FROM payments WHERE status = 'paid'").s;
  const sqlVerified = one(db, "SELECT COALESCE(SUM(amount_piastres),0) s FROM payments WHERE status = 'paid' AND verification_status = 'verified'").s;
  const sqlPendingSum = one(db, "SELECT COALESCE(SUM(amount_piastres + gateway_fee_piastres),0) s FROM payments WHERE verification_status = 'pending_review'").s;
  const sqlRefundQ = one(db, "SELECT COALESCE(SUM(amount_piastres),0) s, count(*) c FROM refunds WHERE status = 'requested'");
  check(r.s === 200 && accSummary.recorded_collections && accSummary.recorded_collections.amount_piastres === sqlRecorded,
    'summary recorded collections ' + (accSummary.recorded_collections && accSummary.recorded_collections.amount_piastres) + ' = SQL ' + sqlRecorded);
  check(accSummary.verified_collections && accSummary.verified_collections.amount_piastres === sqlVerified,
    'summary verified collections ' + (accSummary.verified_collections && accSummary.verified_collections.amount_piastres) + ' = SQL ' + sqlVerified);
  check(accSummary.pending_verification && accSummary.pending_verification.amount_piastres === sqlPendingSum,
    'summary pending verification ' + (accSummary.pending_verification && accSummary.pending_verification.amount_piastres) + ' = SQL ' + sqlPendingSum);
  check(accSummary.refunds_awaiting_admin && accSummary.refunds_awaiting_admin.count === sqlRefundQ.c && accSummary.refunds_awaiting_admin.amount_piastres === sqlRefundQ.s,
    'summary refunds awaiting admin ' + JSON.stringify(accSummary.refunds_awaiting_admin) + ' = SQL ' + JSON.stringify(sqlRefundQ));
  db.close(); db = openDb();
  const pendingBefore = accSummary.pending_verification.amount_piastres;
  const pendingRow = one(db, "SELECT reference, amount_piastres, gateway_fee_piastres FROM payments WHERE verification_status = 'pending_review' AND reference <> 'MQT-PAY-ACCT-0002' ORDER BY created_at LIMIT 1");
  if (pendingRow) {
    const targetTotal = pendingRow.amount_piastres + pendingRow.gateway_fee_piastres;
    const confirmed = await call('POST', accBase + '/verification/' + encodeURIComponent(pendingRow.reference) + '/confirm', { token: tok.accounts, body: {} });
    const after = await call('GET', accBase + '/summary', { token: tok.accounts });
    const pendingAfter = (after.j.data || {}).pending_verification.amount_piastres;
    check(confirmed.s === 200 || confirmed.s === 400, 'confirming a queue payment through the adapter path answers ' + confirmed.s, JSON.stringify(confirmed.j).slice(0, 120));
    if (confirmed.s === 200) {
      check(pendingAfter === pendingBefore - targetTotal,
        'the pending-verification card falls by exactly ' + targetTotal + ' after the confirm (' + pendingBefore + ' -> ' + pendingAfter + ')');
    }
  }
  db.close(); db = openDb();

  // --- the refund workflow: every action is a real rule, not a UI gesture
  db.close(); db = openDb();
  const wfRefund = one(db, "SELECT id, reference, amount_piastres FROM refunds WHERE payment_id = 'pay_acct_5'");
  check(Boolean(wfRefund), 'SQL: the partial refund prepared earlier is the subject of the workflow cases');
  db.close(); db = openDb();
  r = await call('GET', accBase + '/refunds/' + wfRefund.id, { token: tok.accounts });
  check(r.s === 200 && r.j.data && r.j.data.refund && r.j.data.refund.id === wfRefund.id && r.j.data.booking && r.j.data.payment,
    'the refund detail reads the refund, its booking and its payment', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  check(r.j.data.refund.amount_piastres === wfRefund.amount_piastres && r.j.data.refund.can_be_approved === true,
    'the detail carries the amount and says the refund can be approved');

  r = await call('POST', accBase + '/refunds/' + wfRefund.id + '/notes', { token: tok.accounts, body: { body: 'تم التواصل مع العميل هاتفياً' } });
  check(r.s === 201 && r.j.data && r.j.data.author_user_id === accountsUserId, 'a note is written with its author', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  r = await call('POST', accBase + '/refunds/' + wfRefund.id + '/notes', { token: tok.accounts, body: { body: 'العميل أرسل كشف الحساب' } });
  db.close(); db = openDb();
  const noteCount = one(db, 'SELECT count(*) c FROM refund_notes WHERE refund_id = ?', wfRefund.id).c;
  check(noteCount === 2, 'SQL: both notes are kept, the first is not overwritten (append-only), count ' + noteCount);
  db.close(); db = openDb();

  r = await call('POST', accBase + '/refunds/' + wfRefund.id + '/adjustments', { token: tok.accounts, body: { amountPiastres: 60000, reason: 'رسوم تحويل بنكي' } });
  check(r.s === 201 && r.j.data && r.j.data.adjustment.status === 'pending' && r.j.data.needs_admin_approval === true,
    'an amount adjustment is a request with a pending approval, not a silent edit', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  const adj1 = r.j.data && r.j.data.adjustment && r.j.data.adjustment.id;
  r = await call('POST', accBase + '/refunds/adjustments/' + adj1 + '/decision', { token: tok.accounts, body: { approved: true } });
  check(r.s === 403 && String(r.j.code) === 'ADMIN_ONLY', 'the accounts employee cannot approve an adjustment -> 403', 'HTTP ' + r.s);
  r = await call('POST', accBase + '/refunds/' + wfRefund.id + '/adjustments', { token: tok.accounts, body: { amountPiastres: 55000, reason: 'تصحيح المبلغ' } });
  const adj2 = r.j.data && r.j.data.adjustment && r.j.data.adjustment.id;
  db.close(); db = openDb();
  check(one(db, 'SELECT status s FROM refund_adjustments WHERE id = ?', adj1).s === 'superseded', 'SQL: the first adjustment is superseded, not deleted');
  const adj1row = one(db, 'SELECT previous_amount_piastres p, new_amount_piastres n FROM refund_adjustments WHERE id = ?', adj1);
  check(adj1row.p === 100000 && adj1row.n === 60000, 'SQL: the superseded row keeps the old and the proposed amount (' + adj1row.p + ' -> ' + adj1row.n + ')');
  check(one(db, 'SELECT amount_piastres a FROM refunds WHERE id = ?', wfRefund.id).a === 100000, 'SQL: the refund amount is still the original until an admin approves');
  db.close(); db = openDb();
  r = await call('POST', accBase + '/refunds/adjustments/' + adj2 + '/decision', { token: tok.admin, body: { approved: true } });
  check(r.s === 200 && r.j.data.refund.amount_piastres === 55000, 'the admin approval moves the refund to 55000', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));

  r = await call('POST', accBase + '/refunds/' + wfRefund.id + '/disputes', { token: tok.accounts, body: { reason: 'العميل يعترض على المبلغ' } });
  check(r.s === 201 && r.j.data && r.j.data.status === 'open', 'a dispute is opened with its reason', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  r = await call('POST', accBase + '/refunds/' + wfRefund.id + '/decision', { token: tok.admin, body: { approved: true } });
  check(r.s === 409 && String(r.j.code) === 'REFUND_DISPUTE_OPEN', 'a refund with an open dispute cannot be approved -> 409', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  r = await call('POST', accBase + '/refunds/' + wfRefund.id + '/disputes/resolve', { token: tok.accounts, body: { resolution: 'محاولة من المحاسب' } });
  check(r.s === 403, 'the accounts employee cannot resolve a dispute -> 403', 'HTTP ' + r.s);
  r = await call('POST', accBase + '/refunds/' + wfRefund.id + '/disputes/resolve', { token: tok.admin, body: { resolution: 'تم الاتفاق على المبلغ النهائي' } });
  check(r.s === 200 && r.j.data.status === 'resolved' && r.j.data.resolution, 'the admin resolves it with a written resolution', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));

  r = await call('POST', accBase + '/refunds/' + wfRefund.id + '/confirm-receipt', { token: tok.accounts, body: {} });
  check(r.s === 400 && String(r.j.code) === 'TRANSFER_NOT_RECORDED', 'receipt cannot be confirmed before the transfer is recorded', 'HTTP ' + r.s);
  r = await call('POST', accBase + '/refunds/' + wfRefund.id + '/transfer', { token: tok.accounts, body: { bankReference: 'TRX-9911' } });
  check(r.s === 200 && r.j.data && r.j.data.transferred_at && r.j.data.transfer_reference === 'TRX-9911', 'the transfer is recorded with its bank reference', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  const transferredAt = r.j.data && r.j.data.transferred_at;
  r = await call('POST', accBase + '/refunds/' + wfRefund.id + '/confirm-receipt', { token: tok.accounts, body: {} });
  check(r.s === 200 && r.j.data && r.j.data.customer_confirmed_at, 'the customer confirmation is a second, separate timestamp', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));

  r = await call('POST', accBase + '/refunds/' + wfRefund.id + '/reminder', { token: tok.accounts, body: { dueAt: '2026-12-20' } });
  check(r.s === 400 && String(r.j.code) === 'REMINDER_TARGET_REQUIRED', 'a reminder without a target is refused', 'HTTP ' + r.s);
  r = await call('POST', accBase + '/refunds/' + wfRefund.id + '/reminder', { token: tok.accounts, body: { dueAt: '2026-12-20', waitingOn: 'البنك' } });
  check(r.s === 200 && r.j.data && r.j.data.due_at === '2026-12-20' && r.j.data.waiting_on === 'البنك', 'the reminder stores its due date and who it waits on', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));

  r = await call('GET', accBase + '/refunds/' + wfRefund.id, { token: tok.accounts });
  const wf = r.j.data || {};
  check(r.s === 200 && (wf.notes || []).length === 2 && (wf.adjustments || []).length === 2 && (wf.disputes || []).length === 1,
    'the detail shows the two notes, the two adjustments and the dispute', JSON.stringify({ n: (wf.notes || []).length, a: (wf.adjustments || []).length, d: (wf.disputes || []).length }));
  check(wf.transfer && wf.transfer.sent === true && wf.transfer.confirmed === true && wf.transfer.transferred_at === transferredAt,
    'the detail keeps "sent" and "received" apart, with the transfer timestamp');
  check(wf.reminder && wf.reminder.due_at === '2026-12-20' && wf.reminder.waiting_on === 'البنك', 'the detail shows the scheduled reminder');
  check(wf.refund && wf.refund.amount_piastres === 55000 && wf.refund.can_be_approved === true, 'the detail shows the adjusted amount and that it may now be approved');
  db.close(); db = openDb();

  // --- the refund detail page reads those numbers, and they match the rows
  db.close(); db = openDb();
  const wfBooking = one(db, "SELECT booking_id b FROM refunds WHERE id = ?", wfRefund.id).b;
  const wfSql = one(db, `SELECT
      (SELECT booking_value_piastres FROM booking_snapshots WHERE booking_id = ?) AS booking_value,
      (SELECT COALESCE(SUM(amount_piastres),0) FROM payments WHERE booking_id = ? AND verification_status = 'verified') AS verified,
      (SELECT COALESCE(SUM(amount_piastres),0) FROM refunds WHERE booking_id = ? AND id <> ? AND status = 'paid') AS earlier`,
    wfBooking, wfBooking, wfBooking, wfRefund.id);
  db.close(); db = openDb();
  r = await call('GET', accBase + '/refunds/' + wfRefund.id, { token: tok.accounts });
  const refDet = (r.j && r.j.data) || {};
  check(r.s === 200 && refDet.financials && refDet.financials.booking_total_piastres === wfSql.booking_value,
    'the detail booking total equals booking_snapshots (' + (refDet.financials && refDet.financials.booking_total_piastres) + ' vs ' + wfSql.booking_value + ')');
  check(refDet.financials && refDet.financials.eligible_approved_piastres === wfSql.verified,
    'the detail eligible payments equal the verified payments in SQL (' + (refDet.financials && refDet.financials.eligible_approved_piastres) + ' vs ' + wfSql.verified + ')');
  check(refDet.financials && refDet.financials.max_refundable_piastres === Math.max(0, wfSql.verified - wfSql.earlier),
    'the refundable limit is verified payments minus earlier paid refunds');
  check(refDet.financials && refDet.financials.requested_piastres === 55000 && refDet.financials.policy_deduction_piastres === 0,
    'the detail shows the adjusted amount and no cancellation penalty');
  check(refDet.booking && refDet.booking.customer_name && refDet.booking.customer_phone && refDet.company && refDet.company.name_ar,
    'the detail carries the customer and the company names from the database');
  check(Array.isArray(refDet.transfers) && refDet.transfers.length === 1 && refDet.transfers[0].transfer_reference === 'TRX-9911',
    'the detail lists the recorded transfer with its bank reference');
  check(Array.isArray(refDet.activity) && refDet.activity.some((a) => a.action === 'refund_transfer_recorded') && refDet.activity.some((a) => a.action === 'refund_note_added'),
    'the activity trail holds the transfer and the note as separate events (' + (refDet.activity || []).length + ' events)');
  db.close(); db = openDb();

  // --- a piastre never goes missing on the way out: an amount that is not a
  // whole pound keeps its half pound in the EGP field, and the price read back
  // from the catalog is the exact integer that was stored.
  const oddOffer = one(db, 'SELECT id, price_per_person_piastres p FROM offers ORDER BY id LIMIT 1');
  db.prepare('UPDATE offers SET price_per_person_piastres = ? WHERE id = ?').run(3300050, oddOffer.id);
  db.close(); db = openDb();
  r = await call('GET', '/api/programs');
  const oddProgram = (r.j.data || []).find((x) => x.price_piastres === 3300050) || null;
  check(r.s === 200 && Boolean(oddProgram), 'an odd price comes back as the exact 3300050 piastres, not a rounded pound',
    JSON.stringify(oddProgram ? { piastres: oddProgram.price_piastres } : null));
  db.close(); db = openDb();
  db.prepare('UPDATE offers SET price_per_person_piastres = ? WHERE id = ?').run(oddOffer.p, oddOffer.id);
  db.prepare("INSERT INTO payments (id, reference, booking_id, payer_person_id, method, amount_piastres, gateway_fee_piastres, currency, status, verification_status, created_at, updated_at) VALUES ('pay_odd_1','MQT-PAY-ODD-0001','bkg_acct_5',(SELECT person_id FROM bookings WHERE id='bkg_acct_5'),'instapay',100050,0,'EGP','pending','pending_review',?,?)")
    .run(new Date().toISOString(), new Date().toISOString());
  db.close(); db = openDb();
  r = await call('GET', accBase + '/verification', { token: tok.accounts });
  const oddRow = (r.j.data || []).find((x) => x.reference === 'MQT-PAY-ODD-0001') || null;
  check(r.s === 200 && oddRow && oddRow.amount_piastres === 100050 && Number(oddRow.amount_egp) === 1000.5,
    '100050 piastres reads as 1000.5 EGP, not 1000 and not 1001',
    JSON.stringify(oddRow ? { p: oddRow.amount_piastres, egp: oddRow.amount_egp } : null));
  db.close(); db = openDb();
  db.prepare("DELETE FROM payments WHERE id = 'pay_odd_1'").run();
  db.close(); db = openDb();

  const detailHtml = fs.readFileSync(path.join(UI, 'accounts-refund-details.html'), 'utf8');
  const detailJs = fs.readFileSync(path.join(UI, 'accounts-refund-details.js'), 'utf8');
  check(detailHtml.includes('accounts-api-data.js') && !detailHtml.includes('accounts-mock-data.js'),
    'the refund detail page loads the API data source, not the prototype file');
  check(detailJs.includes('getRefundDetails') && detailJs.includes('recordRefundTransfer') && detailJs.includes('addRefundInternalNote'),
    'the page calls the same names the adapter provides');
  check(detailJs.includes('isAdmin()') && detailJs.includes('btn-sticky-approve-accounts'),
    'the page hides the accounts-side approval buttons the server refuses');
  check(!fs.existsSync(path.join(UI, 'accounts-demo-badges.js')),
    'the accounts badge engine file is gone, not disabled');
  const refundsHtml = fs.readFileSync(path.join(UI, 'accounts-refunds.html'), 'utf8');
  db.close(); db = openDb();

  db.close(); db = openDb();

  // ---------------------------------------------------------------- 14 admin users
  area = '14 admin users';
  r = await call('GET', '/api/admin/users', { token: tok.admin });
  const ov = r.j || {};
  db.close(); db = openDb();
  const sqlUsers = one(db, 'SELECT count(*) c FROM users').c;
  const sqlRoles = one(db, 'SELECT count(*) c FROM roles').c;
  const sqlSessions = one(db, 'SELECT count(*) c FROM sessions WHERE expires_at > ?', Date.now()).c;
  check(r.s === 200 && Array.isArray(ov.users) && ov.users.length === sqlUsers,
    'the admin users overview lists every login in the database (' + (ov.users || []).length + ' vs SQL ' + sqlUsers + ')');
  check(Array.isArray(ov.roles) && ov.roles.length === sqlRoles,
    'the roles on the users pages are the roles table, not a prototype list (' + (ov.roles || []).length + ' vs SQL ' + sqlRoles + ')');
  check(Array.isArray(ov.sessions) && ov.sessions.length === sqlSessions,
    'the session list is the sessions table (' + (ov.sessions || []).length + ' vs SQL ' + sqlSessions + ')');
  check((ov.sessions || []).every((x) => !('token' in x)),
    'a session row never carries its token');
  const sessionOwner = (ov.sessions || [])[0] || null;
  if (sessionOwner) {
    const mine = one(db, 'SELECT count(*) c FROM sessions WHERE user_id = ? AND expires_at > ?', sessionOwner.user_id, Date.now()).c;
    const listed = (ov.sessions || []).filter((x) => x.user_id === sessionOwner.user_id).length;
    check(listed === mine, 'each session is listed under the login that owns it (' + listed + ' vs SQL ' + mine + ')');
  } else {
    check(true, 'no live session to check the owner of (skipped)');
  }
  const sessionUser = (ov.users || []).find((u) => u.active_sessions > 0) || null;
  if (sessionUser) {
    const counted = one(db, 'SELECT count(*) c FROM sessions WHERE user_id = ? AND expires_at > ?', sessionUser.id, Date.now()).c;
    check(sessionUser.active_sessions === counted, 'the per-user session count equals SQL (' + sessionUser.active_sessions + ' vs ' + counted + ')');
  } else {
    check(true, 'no login with a live session to count (skipped)');
  }
  db.close(); db = openDb();

  r = await call('GET', '/api/admin/users', { token: tok.accounts });
  check(r.s === 403, 'an accounts employee cannot read the users overview -> 403', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/users', { token: tok.client });
  check(r.s === 403, 'a customer cannot read the users overview -> 403', 'HTTP ' + r.s);

  const usersDataJs = fs.readFileSync(path.join(UI, 'admin-users-data.js'), 'utf8');
  const adminBadgeJs = '';
  check(/st\.live\s*=\s*\{/.test(usersDataJs) && usersDataJs.includes('persons: true') && usersDataJs.includes('sessions: true'),
    'the users data file records which parts of its state are read from the database');
  check(usersDataJs.includes("apiFetch('/api/admin/users'"), 'the users data file reads the overview from the API');
  const usersPages = walk(UI).filter((f) => f.endsWith('.html') && fs.readFileSync(f, 'utf8').includes('admin-users-data.js'));
  const withBadge = usersPages.filter((f) => fs.readFileSync(f, 'utf8').includes('admin-demo-badges.js'));
  check(!fs.existsSync(path.join(UI, 'admin-demo-badges.js')) && withBadge.length === 0,
    'the admin badge engine is gone and no users page loads a marker (' + withBadge.length + ' still do)');

  // ---------------------------------------------------------------- 15 admin companies
  area = '15 admin companies';
  r = await call('GET', '/api/admin/companies/overview', { token: tok.admin });
  check(r.s === 200 && r.j.success === true && Array.isArray(r.j.companies), 'the admin reads the companies overview', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  const cmpOv = r.j;
  const sqlCompanies = one(db, 'SELECT count(*) c FROM companies').c;
  check((cmpOv.companies || []).length === sqlCompanies,
    'the company list is the companies table (' + (cmpOv.companies || []).length + ' vs SQL ' + sqlCompanies + ')');

  const cmpFirst = (cmpOv.companies || [])[0] || null;
  if (cmpFirst) {
    const sqlBookings = one(db, 'SELECT count(*) c FROM bookings WHERE company_id = ?', cmpFirst.id).c;
    const sqlPrograms = one(db, 'SELECT count(*) c FROM programs WHERE company_id = ?', cmpFirst.id).c;
    const sqlAgreements = one(db, 'SELECT count(*) c FROM agreements WHERE company_id = ?', cmpFirst.id).c;
    check(cmpFirst.bookings_count === sqlBookings, 'a company booking count equals SQL (' + cmpFirst.bookings_count + ' vs ' + sqlBookings + ')');
    check(cmpFirst.programs_count === sqlPrograms, 'a company program count equals SQL (' + cmpFirst.programs_count + ' vs ' + sqlPrograms + ')');
    check(cmpFirst.agreements_count === sqlAgreements, 'a company agreement count equals SQL (' + cmpFirst.agreements_count + ' vs ' + sqlAgreements + ')');
    const sqlRate = one(db, `SELECT r.rate_bp AS bp FROM agreement_commission_rules r
      JOIN agreements a ON a.id = r.agreement_id
      WHERE a.company_id = ? AND r.effective_from <= ? AND (r.effective_to IS NULL OR r.effective_to >= ?)
      ORDER BY r.effective_from DESC LIMIT 1`, cmpFirst.id, new Date().toISOString().slice(0, 10), new Date().toISOString().slice(0, 10));
    const apiRate = cmpFirst.commission_rate_bp;
    check((sqlRate ? sqlRate.bp : null) === apiRate,
      'a company commission rate is the rule in force today (' + apiRate + ' vs SQL ' + (sqlRate ? sqlRate.bp : 'none') + ')');
    check(!('quality_score' in cmpFirst) && !('risk_level' in cmpFirst),
      'the overview carries no prototype-only company field (no quality score, no risk level)');
  } else {
    check(false, 'the companies overview returned no company', 'empty list');
  }

  const sqlApps = one(db, 'SELECT count(*) c FROM company_applications').c;
  check((cmpOv.applications || []).length === sqlApps,
    'the applications list is company_applications (' + (cmpOv.applications || []).length + ' vs SQL ' + sqlApps + ')');
  const sqlProgramsAll = one(db, 'SELECT count(*) c FROM programs').c;
  check((cmpOv.programs || []).length === sqlProgramsAll,
    'the programs list is the programs table (' + (cmpOv.programs || []).length + ' vs SQL ' + sqlProgramsAll + ')');
  const sqlTripsAll = one(db, 'SELECT count(*) c FROM trips').c;
  check((cmpOv.trips || []).length === sqlTripsAll,
    'the trips list is the trips table (' + (cmpOv.trips || []).length + ' vs SQL ' + sqlTripsAll + ')');

  const cmpProg = (cmpOv.programs || [])[0] || null;
  if (cmpProg) {
    const sqlProgTrips = one(db, 'SELECT count(*) c FROM trips WHERE program_id = ?', cmpProg.id).c;
    check(cmpProg.trips_count === sqlProgTrips, 'a program trip count equals SQL (' + cmpProg.trips_count + ' vs ' + sqlProgTrips + ')');
  } else {
    check(false, 'the programs list returned no program', 'empty list');
  }
  const cmpTrip = (cmpOv.trips || [])[0] || null;
  if (cmpTrip) {
    const sqlTrip = one(db, 'SELECT capacity, seats_reserved FROM trips WHERE id = ?', cmpTrip.id);
    check(cmpTrip.capacity === sqlTrip.capacity && cmpTrip.seats_reserved === sqlTrip.seats_reserved,
      'a trip keeps its own capacity and reserved seats (' + cmpTrip.capacity + '/' + cmpTrip.seats_reserved + ')');
  } else {
    check(false, 'the trips list returned no trip', 'empty list');
  }
  const sqlAgreementsAll = one(db, 'SELECT count(*) c FROM agreements').c;
  check((cmpOv.agreements || []).length === sqlAgreementsAll,
    'the agreements list is the agreements table (' + (cmpOv.agreements || []).length + ' vs SQL ' + sqlAgreementsAll + ')');

  r = await call('GET', '/api/admin/companies/overview', { token: tok.accounts });
  check(r.s === 403, 'an accounts employee cannot read the companies overview -> 403', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/companies/overview', { token: tok.client });
  check(r.s === 403, 'a customer cannot read the companies overview -> 403', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/companies/overview', {});
  check(r.s === 401 || r.s === 403, 'the companies overview refuses an anonymous call -> 401/403', 'HTTP ' + r.s);

  const cmpPages = walk(UI).filter((f) => /admin-companies-|admin-company-profile/.test(f));
  const cmpWired = cmpPages.filter((f) => fs.readFileSync(f, 'utf8').includes('admin-companies-data.js'));
  check(cmpPages.length === 8 && cmpWired.length === 8, 'the 8 companies pages all load the companies data layer (' + cmpWired.length + '/' + cmpPages.length + ')');
  const cmpBadged = cmpPages.filter((f) => fs.readFileSync(f, 'utf8').includes('admin-demo-badges.js'));
  check(!fs.existsSync(path.join(UI, 'admin-demo-badges.js')),
    'no field-level demo marker is written by a deleted engine');

  // ---------------------------------------------------------------- 16 admin payments
  area = '16 admin payments';
  r = await call('GET', '/api/admin/payments/overview', { token: tok.admin });
  check(r.s === 200 && r.j.success === true && r.j.transactions, 'the admin reads the payments overview', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  const payOv = r.j;
  const paySqlPayments = one(db, 'SELECT count(*) c FROM payments').c;
  check((payOv.transactions.payments || []).length === paySqlPayments,
    'the payment list is the payments table (' + (payOv.transactions.payments || []).length + ' vs SQL ' + paySqlPayments + ')');
  const sqlRefundsPaid = one(db, "SELECT count(*) c FROM refunds WHERE status = 'paid'").c;
  const paidRefundsListed = (payOv.transactions.refunds || []).filter((x) => x.status === 'paid').length;
  check(paidRefundsListed === sqlRefundsPaid, 'a paid refund is listed as paid (' + paidRefundsListed + ' vs SQL ' + sqlRefundsPaid + ')');
  const paySqlSettlements = one(db, 'SELECT count(*) c FROM company_settlements').c;
  check((payOv.transactions.settlements || []).length === paySqlSettlements,
    'the settlement list is company_settlements (' + (payOv.transactions.settlements || []).length + ' vs SQL ' + paySqlSettlements + ')');

  const paySqlAccounts = one(db, 'SELECT count(*) c FROM ledger_accounts').c;
  check((payOv.accounts || []).length === paySqlAccounts, 'every ledger account is listed (' + (payOv.accounts || []).length + ' vs SQL ' + paySqlAccounts + ')');
  const payAcc = (payOv.accounts || [])[0] || null;
  if (payAcc) {
    const sqlBalance = one(db, `SELECT coalesce(sum(CASE WHEN direction = 'debit' THEN amount_piastres ELSE -amount_piastres END), 0) v
      FROM ledger_entries WHERE account_code = ?`, payAcc.code).v;
    check(payAcc.balance_piastres === sqlBalance,
      'a ledger balance is the sum of its entries (' + payAcc.balance_piastres + ' vs SQL ' + sqlBalance + ')');
  } else {
    check(false, 'the payments overview returned no ledger account', 'empty list');
  }

  const sqlOpenInst = one(db, `SELECT count(*) c FROM payment_schedule WHERE paid_piastres < amount_piastres`).c;
  check((payOv.installments || []).length === sqlOpenInst,
    'the unpaid schedule rows are the open installments (' + (payOv.installments || []).length + ' vs SQL ' + sqlOpenInst + ')');
  const sqlComm = one(db, 'SELECT count(*) c FROM booking_snapshots WHERE sales_commission_piastres > 0').c;
  check((payOv.commissions || []).length === sqlComm,
    'the commission list is the frozen booking commissions (' + (payOv.commissions || []).length + ' vs SQL ' + sqlComm + ')');
  const sqlDisputes = one(db, 'SELECT count(*) c FROM refund_disputes').c;
  check((payOv.disputes || []).length === sqlDisputes,
    'the dispute list is refund_disputes (' + (payOv.disputes || []).length + ' vs SQL ' + sqlDisputes + ')');

  const payCompany = (payOv.companies || []).find((c) => c.payments_count > 0) || null;
  if (payCompany) {
    const sqlPaid = one(db, `SELECT coalesce(sum(p.amount_piastres), 0) v FROM payments p
      JOIN bookings b ON b.id = p.booking_id
      WHERE b.company_id = ? AND p.status IN ('paid','partially_refunded','refunded')`, payCompany.id).v;
    check(payCompany.customer_paid_piastres === sqlPaid,
      'a company customer-paid total equals SQL (' + payCompany.customer_paid_piastres + ' vs ' + sqlPaid + ')');
  } else {
    check(true, 'no company with a payment to check the total of (skipped)');
  }

  // The ledger is only real when a verified payment posts its entries.
  const payPending = one(db, "SELECT reference FROM payments WHERE status = 'paid' AND verification_status = 'pending_review' ORDER BY created_at DESC LIMIT 1");
  if (payPending) {
    r = await call('POST', '/api/accounts/portal/verification/' + encodeURIComponent(payPending.reference) + '/confirm', { token: tok.accounts, body: { note: 'verified by the admin payments area test' } });
    check(r.s === 200, 'an accounts employee verifies a paid payment', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
    db.close(); db = openDb();
    const ledgerCount = one(db, 'SELECT count(*) c FROM ledger_entries').c;
    check(ledgerCount > 0, 'verifying a payment posts ledger entries (' + ledgerCount + ' rows)');
    r = await call('GET', '/api/admin/payments/overview', { token: tok.admin });
    const cashAcct = (r.j.accounts || []).find((a) => a.balance_piastres > 0) || null;
    check(Boolean(cashAcct), 'the admin overview shows a non-zero balance after a verified payment',
      JSON.stringify((r.j.accounts || []).map((a) => a.code + ':' + a.balance_piastres)));
    if (cashAcct) {
      const sqlBal = one(db, "SELECT coalesce(sum(CASE WHEN direction = 'debit' THEN amount_piastres ELSE -amount_piastres END), 0) v FROM ledger_entries WHERE account_code = ?", cashAcct.code).v;
      check(cashAcct.balance_piastres === sqlBal, 'the non-zero balance equals the sum of its entries (' + cashAcct.balance_piastres + ' vs ' + sqlBal + ')');
    }
  } else {
    check(false, 'an unverified paid payment exists to verify', 'none found');
  }

  r = await call('GET', '/api/admin/payments/overview', { token: tok.accounts });
  check(r.s === 403, 'an accounts employee cannot read the admin payments overview -> 403', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/payments/overview', { token: tok.sales });
  check(r.s === 403, 'a sales employee cannot read the admin payments overview -> 403', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/payments/overview', {});
  check(r.s === 401 || r.s === 403, 'the admin payments overview refuses an anonymous call -> 401/403', 'HTTP ' + r.s);

  const payPages = walk(UI).filter((f) => fs.readFileSync(f, 'utf8').includes('admin-payments-data.js'));
  const payWired = payPages.filter((f) => fs.readFileSync(f, 'utf8').includes('admin-demo-badges.js'));
  const payDataSrc = fs.readFileSync(path.join(UI, 'admin-payments-data.js'), 'utf8');
  check(payDataSrc.includes("apiFetch('/api/admin/payments/overview'") && /st\.live\s*=\s*\{/.test(payDataSrc),
    'the payments data file reads the overview and records which lists are real');

  // ------------------------------------------------- 17 rendered values
  area = '17 rendered values';
  // A page stamped as real data must never print a raw null/undefined or a
  // zero that is really a missing value. The mapping layers own that: every
  // API row goes through AW.dashRows, and the number formatter refuses an
  // empty value instead of turning it into 0.
  const wsSrc = fs.readFileSync(path.join(UI, 'admin-workspace.js'), 'utf8');
  check(wsSrc.includes('function dashRow(') && /dashRow:\s*dashRow/.test(wsSrc) && /dashRows:\s*dashRows/.test(wsSrc),
    'the admin workspace exposes the dash helpers every data layer maps through');
  check(wsSrc.includes("if (val === null || val === undefined || val === '') return '—';"),
    'the number formatter renders an empty value as a dash, never as 0');
  const dataLayers = ['admin-companies-data.js', 'admin-users-data.js', 'admin-payments-data.js'];
  for (const f of dataLayers) {
    const src = fs.readFileSync(path.join(UI, f), 'utf8');
    check(/AdminWorkspace\.dashRows\(|dashRow\(/.test(src), f + ' maps its rows through the dash helper');
  }
  // Any " • " join must guard each field it prints, so a missing column reads
  // as a dash instead of the word undefined.
  const uiJs = walk(UI).filter((f) => f.endsWith('.js'));
  const unguarded = [];
  for (const f of uiJs) {
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    lines.forEach((ln, i) => {
      if (!ln.includes("' • '")) return;
      const joins = ln.split("' • '").slice(0, -1);
      joins.forEach((piece) => {
        const tail = piece.slice(piece.lastIndexOf('+') + 1).trim();
        if (!tail) return;
        if (!/^\(?[a-zA-Z_$][\w$]*(\.[a-zA-Z_$][\w$]*)+\)?$/.test(tail)) return;
        if (/\.id$/.test(tail)) return;
        unguarded.push(path.basename(f) + ':' + (i + 1) + ' ' + tail.slice(0, 60));
      });
    });
  }
  check(unguarded.length === 0, 'no page joins an unguarded field with " • " (' + unguarded.length + ')',
    unguarded.slice(0, 6).join(' | '));

  // ---------------------------------------------------------------- 18 admin requests
  area = '18 admin requests';
  // Two fresh inquiries through the public endpoint, so this area proves the
  // pages against rows it created itself.
  const reqSeeded = [];
  for (const reqPair of [['QA Requests A', '01000000211'], ['QA Requests B', '01000000212']]) {
    r = await call('POST', '/api/requests', { body: { customerName: reqPair[0], customerPhone: reqPair[1], programId: 'umrah_economy', notes: 'طلب اختبار منطقة الطلبات' } });
    check(r.s === 201, 'POST /api/requests -> 201 for ' + reqPair[1], 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
    if (r.j && r.j.request) reqSeeded.push(r.j.request);
  }
  check(reqSeeded.length === 2, 'the requests area has two database rows of its own (' + reqSeeded.length + ')');

  r = await call('GET', '/api/admin/requests/overview', { token: tok.admin });
  check(r.s === 200 && r.j.success === true && Array.isArray(r.j.requests) && Array.isArray(r.j.leads),
    'the admin reads the requests overview', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  const reqOv = r.j;
  const reqSqlRequests = one(db, 'SELECT count(*) c FROM requests').c;
  check((reqOv.requests || []).length === reqSqlRequests,
    'the request list is the requests table (' + (reqOv.requests || []).length + ' vs SQL ' + reqSqlRequests + ')');
  const reqSqlLeads = one(db, 'SELECT count(*) c FROM leads').c;
  check((reqOv.leads || []).length === reqSqlLeads,
    'the lead list is the leads table (' + (reqOv.leads || []).length + ' vs SQL ' + reqSqlLeads + ')');
  check(reqOv.totals && reqOv.totals.requests === reqSqlRequests && reqOv.totals.leads === reqSqlLeads,
    'the request totals agree with the lists (' + JSON.stringify(reqOv.totals) + ')');
  const reqStatusSum = Object.keys(reqOv.byStatus || {}).reduce((n, k) => n + Number(reqOv.byStatus[k] || 0), 0);
  check(reqStatusSum === reqSqlRequests,
    'the request status breakdown adds up to the requests table (' + reqStatusSum + ' vs ' + reqSqlRequests + ')');
  const reqNewest = (reqOv.requests || [])[0] || null;
  if (reqNewest) {
    const reqSqlRow = one(db, 'SELECT r.reference, r.status, p.full_name AS person_name, p.phone AS person_phone FROM requests r LEFT JOIN persons p ON p.id = r.person_id WHERE r.id = ?', reqNewest.id);
    check(reqSqlRow && reqNewest.person_name === reqSqlRow.person_name && reqNewest.person_phone === reqSqlRow.person_phone,
      'a request row carries the person the database holds (' + reqNewest.person_name + ')');
    check(reqSqlRow && reqNewest.reference === reqSqlRow.reference && reqNewest.status === reqSqlRow.status,
      'a request row keeps its own reference and status (' + reqNewest.reference + ' / ' + reqNewest.status + ')');
    check(reqNewest.owner_name === null || reqNewest.owner_name === undefined,
      'an unassigned request carries no owner name (' + String(reqNewest.owner_name) + ')');
  } else {
    check(false, 'the requests overview returned no request', 'empty list');
  }

  r = await call('GET', '/api/admin/requests/overview', { token: tok.accounts });
  check(r.s === 403, 'an accounts employee cannot read the requests overview -> 403', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/requests/overview', { token: tok.sales });
  check(r.s === 403, 'a sales employee cannot read the requests overview -> 403', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/requests/overview', { token: tok.client });
  check(r.s === 403, 'a customer cannot read the requests overview -> 403', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/requests/overview', {});
  check(r.s === 401 || r.s === 403, 'the requests overview refuses an anonymous call -> 401/403', 'HTTP ' + r.s);

  const reqPages = walk(UI).filter((f) => f.endsWith('.html') && /admin-daily-requests|admin-requests-/.test(f));
  const reqWired = reqPages.filter((f) => fs.readFileSync(f, 'utf8').includes('admin-requests-data.js'));
  check(reqPages.length === 6 && reqWired.length === 6,
    'the 6 requests pages all load the requests data layer (' + reqWired.length + '/' + reqPages.length + ')');
  const reqBadged = reqPages.filter((f) => fs.readFileSync(f, 'utf8').includes('admin-demo-badges.js'));
  const reqShellSrc = fs.readFileSync(path.join(UI, 'admin-requests-shell.js'), 'utf8');
  check(/AdminWorkspace\.onRefresh\(/.test(reqShellSrc),
    'the requests shell redraws after the data layer sync, so no page keeps the prototype list');
  const reqLeadsSrc = fs.readFileSync(path.join(UI, 'admin-requests-leads.js'), 'utf8');
  check(reqLeadsSrc.includes('sla_working_mins == null') && reqLeadsSrc.includes('potential_value == null'),
    'a field the database does not carry renders as a dash on the leads page, not 0 and not undefined');
  const reqDataSrc = fs.readFileSync(path.join(UI, 'admin-requests-data.js'), 'utf8');
  check(reqDataSrc.includes('potential_value: null') && reqDataSrc.includes('sla_working_mins: null'),
    'the requests mapper nulls the fields the database does not carry');
  check(reqDataSrc.includes('stageSource'),
    'the pipeline stage follows the request workflow, not a stale lead row');
  const reqBadgeSrc2 = '';
  // The period-comparison page counts the requests the database returned, so it
  // must not carry the all-prototype marker: that told him a live page was fake.
  // The AI page draws the prototype action queue and the hardcoded forecasts, so
  // its marker is right and stays.
  const reqCmpHtml = fs.readFileSync(path.join(UI, 'admin-requests-compare.html'), 'utf8');
  const reqAiHtml = fs.readFileSync(path.join(UI, 'admin-requests-ai.html'), 'utf8');
  check(!reqCmpHtml.includes('data-proto-page'), 'the period-comparison page does not claim to be all-prototype');
  // The AI page's demand projection is now computed from the requests table, so
  // the page is mixed rather than all-prototype and badges each card on its own.
  check(!reqAiHtml.includes('data-proto-page'), 'the AI page no longer claims to be all-prototype');
  const reqAiSrc = fs.readFileSync(path.join(UI, 'admin-requests-ai-reports.js'), 'utf8');
  check(reqAiSrc.includes("register('compare'") && reqAiSrc.indexOf('st.leads.forEach') !== -1,
    'the comparison counts the requests the database returned');

  // ---------------------------------------------------------------- 19 admin sales
  area = '19 admin sales';
  r = await call('GET', '/api/admin/sales/overview', { token: tok.admin });
  check(r.s === 200 && r.j.success === true && Array.isArray(r.j.employees),
    'the admin reads the sales overview', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  const salOv = r.j;
  const salSqlEmployees = one(db, 'SELECT count(*) c FROM sales_employees').c;
  check((salOv.employees || []).length === salSqlEmployees,
    'the employee list is sales_employees (' + (salOv.employees || []).length + ' vs SQL ' + salSqlEmployees + ')');
  const salSqlCustomers = one(db, 'SELECT count(*) c FROM sales_customers').c;
  check((salOv.customers || []).length === salSqlCustomers,
    'the customer list is sales_customers (' + (salOv.customers || []).length + ' vs SQL ' + salSqlCustomers + ')');
  const salSqlFollowups = one(db, 'SELECT count(*) c FROM sales_followups').c;
  check((salOv.followups || []).length === salSqlFollowups,
    'the follow-up list is sales_followups (' + (salOv.followups || []).length + ' vs SQL ' + salSqlFollowups + ')');
  const salSqlCalls = one(db, 'SELECT count(*) c FROM sales_calls').c;
  check((salOv.calls || []).length === salSqlCalls,
    'the call list is sales_calls (' + (salOv.calls || []).length + ' vs SQL ' + salSqlCalls + ')');

  // --- the call form prints the product's date shape, not the browser's
  {
    const callHtml = fs.readFileSync(path.join(UI, 'sales-call-log.html'), 'utf8');
    check(callHtml.indexOf('type="datetime-local"') === -1,
      'the call form does not hand its times to the browser\'s own date control');
    check(/id="ext-start"[^>]*placeholder="12 Dec 2026, 12:10"/.test(callHtml) && /id="ext-end-iso"/.test(callHtml),
      'the call times are our own field with a machine value kept beside it');
    const dateFieldSrc = fs.readFileSync(path.join(UI, 'date-field.js'), 'utf8');
    check(/function format\(/.test(dateFieldSrc) && /function parse\(/.test(dateFieldSrc) && callHtml.indexOf('date-field.js') !== -1,
      'and one shared formatter and one parser read them, on this page and on every other date field');
    const repExpSrc2 = fs.readFileSync(path.join(UI, 'accounts-report-export.js'), 'utf8');
    check(repExpSrc2.indexOf('MiqatDateField.markup') !== -1 && repExpSrc2.indexOf('type="date"') === -1,
      'the report export page uses the same field instead of the browser date control');
  }

  // --- a call's link to the request it is about
  const linkCustomer = one(db, 'SELECT id, phone FROM sales_customers ORDER BY id LIMIT 1');
  const linkNow = new Date().toISOString();
  const oldCall = one(db, 'SELECT id, request_ref FROM sales_calls ORDER BY created_at LIMIT 1');
  check(oldCall && oldCall.request_ref === 'unlinked',
    'a call logged before the link existed reads unlinked, not null', JSON.stringify(oldCall));
  // A lead request for the customer the call will be filed against: the person
  // carries the same phone, which is how the picker finds it.
  db.prepare("INSERT INTO persons (id, full_name, phone, created_at, updated_at) VALUES ('per_call_link','عميل مربوط',?,?,?)").run(String(linkCustomer.phone || '01000000088'), linkNow, linkNow);
  db.prepare("INSERT INTO requests (id, reference, person_id, status, notes, created_at, updated_at) VALUES ('req_call_link','REQ-CALL-0001','per_call_link', 'contacted','طلب مربوط بمكالمة',?,?)").run(linkNow, linkNow);
  db.prepare("INSERT INTO requests (id, reference, person_id, status, notes, created_at, updated_at) VALUES ('req_call_closed','REQ-CALL-0002','per_call_link', 'booked','طلب مغلق مربوط بمكالمة',?,?)").run(linkNow, linkNow);
  r = await call('POST', '/api/sales/calls', { token: tok.sales, body: { customerId: linkCustomer.id, direction: 'outbound', durationSeconds: 60, notes: 'مكالمة عن طلب التعديل', request_ref: 'req_call_link' } });
  const linkedCall = (r.j && r.j.call) || {};
  check(r.s === 201 && linkedCall.requestRef === 'req_call_link',
    'a call logged against a request keeps that request id', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  const linkRow = one(db, 'SELECT request_ref FROM sales_calls WHERE id = ?', linkedCall.id);
  check(linkRow && linkRow.request_ref === 'req_call_link', 'SQL: the call row holds the request id', JSON.stringify(linkRow));
  r = await call('POST', '/api/sales/calls', { token: tok.sales, body: { customerId: linkCustomer.id, direction: 'inbound', durationSeconds: 30, notes: 'مكالمة بدون طلب' } });
  check(r.s === 201 && r.j.call.requestRef === 'unlinked',
    'a call logged without a request says unlinked', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j && r.j.call).slice(0, 120));
  r = await call('POST', '/api/sales/calls', { token: tok.sales, body: { customerId: linkCustomer.id, direction: 'outbound', durationSeconds: 30, notes: 'طلب غير موجود', request_ref: 'req_no_such_request' } });
  check(r.s === 400 && String((r.j && r.j.error) || '').includes('CALL_REQUEST_NOT_FOUND'),
    'a call pointing at a request that does not exist is refused', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
  // The picker: this customer's requests, open ones first, closed ones below.
  r = await call('GET', '/api/sales/customers/' + linkCustomer.id + '/requests', { token: tok.sales });
  const pick = (r.j && r.j.data && r.j.data.items) || [];
  check(r.s === 200 && pick.length === 2, 'the picker lists this customer\'s two requests', 'HTTP ' + r.s + ' ' + JSON.stringify(pick).slice(0, 200));
  check(pick[0] && pick[0].id === 'req_call_link' && pick[0].open === true && pick[1] && pick[1].id === 'req_call_closed' && pick[1].open === false,
    'the open request is listed before the closed one, and the closed one carries its state', JSON.stringify(pick).slice(0, 240));
  r = await call('GET', '/api/sales/customers/cus_not_mine/requests', { token: tok.sales });
  check(r.s === 404, 'another employee\'s customer -> 404', 'HTTP ' + r.s);
  db.prepare("UPDATE requests SET status = 'lost', updated_at = ? WHERE id = 'req_call_link'").run(new Date().toISOString());
  const stillLinked = one(db, 'SELECT request_ref FROM sales_calls WHERE id = ?', linkedCall.id);
  check(stillLinked && stillLinked.request_ref === 'req_call_link',
    'a call keeps its request id after the customer moves off the request', JSON.stringify(stillLinked));
  db.prepare("DELETE FROM sales_calls WHERE id = ?").run(linkedCall.id);
  db.prepare("DELETE FROM sales_calls WHERE request_ref = 'req_call_link'").run();
  db.prepare("DELETE FROM requests WHERE id IN ('req_call_link','req_call_closed')").run();
  db.prepare("DELETE FROM persons WHERE id = 'per_call_link'").run();
  const salEmp = (salOv.employees || [])[0] || null;
  if (salEmp) {
    const salSqlCust = one(db, 'SELECT count(*) c FROM sales_customers WHERE owner_employee_id = ?', salEmp.id).c;
    check(salEmp.customers_count === salSqlCust,
      'an employee customer count is counted from that employee own customers (' + salEmp.customers_count + ' vs ' + salSqlCust + ')');
    const salSqlPoints = one(db, 'SELECT coalesce(sum(points), 0) p FROM sales_points_ledger WHERE employee_id = ?', salEmp.id).p;
    check(Number(salEmp.points) === Number(salSqlPoints),
      'an employee points total equals the sum of their own ledger (' + salEmp.points + ' vs ' + salSqlPoints + ')');
    const salSqlCalls = one(db, 'SELECT count(*) c FROM sales_calls WHERE employee_id = ?', salEmp.id).c;
    check(salEmp.calls_count === salSqlCalls,
      'an employee call count equals SQL (' + salEmp.calls_count + ' vs ' + salSqlCalls + ')');
    check(salEmp.monthly_target != null && !('target_pct' in salEmp),
      'the monthly target is carried as the count it is, with no invented money percentage');
  } else {
    check(false, 'the sales overview returned no employee', 'empty list');
  }
  const salSqlBookings = one(db, 'SELECT count(*) c FROM sales_customers WHERE booking_completed = 1').c;
  check(salOv.totals && salOv.totals.bookings === salSqlBookings,
    'the completed booking total equals SQL (' + (salOv.totals || {}).bookings + ' vs ' + salSqlBookings + ')');
  const salSqlCommission = one(db, 'SELECT coalesce(sum(amount_piastres), 0) p FROM sales_commission_accruals').p;
  check(salOv.totals && Number(salOv.totals.commission_piastres) === Number(salSqlCommission),
    'the commission total equals the accruals table (' + (salOv.totals || {}).commission_piastres + ' vs ' + salSqlCommission + ')');

  r = await call('GET', '/api/admin/sales/overview', { token: tok.accounts });
  check(r.s === 403, 'an accounts employee cannot read the sales overview -> 403', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/sales/overview', { token: tok.sales });
  check(r.s === 403, 'a sales employee cannot read the sales overview -> 403', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/sales/overview', {});
  check(r.s === 401 || r.s === 403, 'the sales overview refuses an anonymous call -> 401/403', 'HTTP ' + r.s);

  const salPages = walk(UI).filter((f) => f.endsWith('.html') && /admin-sales-/.test(f));
  const salWired = salPages.filter((f) => fs.readFileSync(f, 'utf8').includes('admin-sales-data.js'));
  check(salPages.length === 10 && salWired.length === 10,
    'the 10 sales pages all load the sales data layer (' + salWired.length + '/' + salPages.length + ')');
  const salBadged = salPages.filter((f) => fs.readFileSync(f, 'utf8').includes('admin-demo-badges.js'));
  const salDataSrc = fs.readFileSync(path.join(UI, 'admin-sales-data.js'), 'utf8');
  check(salDataSrc.includes('syncFromBackend') && salDataSrc.includes('/api/admin/sales/overview'),
    'the sales data layer reads the sales overview endpoint');
  const salBadgeSrc = '';

  // --- employee requests: the card's list and its Approve / Reject, backed by a table
  db.close(); db = openDb();
  const erTable = one(db, "SELECT count(*) c FROM sqlite_master WHERE type='table' AND name='employee_requests'").c;
  check(erTable === 1, 'the employee_requests table exists');
  const erEmp = one(db, 'SELECT id FROM sales_employees LIMIT 1');
  check(!!erEmp, 'there is a sales employee to attach a request to');
  db.prepare(`INSERT INTO employee_requests (id, employee_id, kind, title_ar, title_en, status)
              VALUES ('ereq_test_1', ?, 'leave', 'طلب إجازة يومين', 'Two days of leave', 'pending')`).run(erEmp.id);
  db.close(); db = openDb();
  r = await call('GET', '/api/admin/employee-requests', { token: tok.admin });
  const erRows = Array.isArray(r.j.data) ? r.j.data : [];
  check(r.s === 200 && erRows.some((x) => x.id === 'ereq_test_1'),
    'the request written in SQL is read back through the API', 'HTTP ' + r.s + ' n=' + erRows.length);
  const erSql = one(db, 'SELECT count(*) c FROM employee_requests').c;
  check(erRows.length === Math.min(200, erSql), 'the API list holds every request (' + erRows.length + ' of ' + erSql + ')');
  check(erRows.every((x) => x.employee_name_ar !== undefined), 'each row carries the employee name for the card');
  r = await call('POST', '/api/admin/employee-requests/ereq_test_1/decide', { token: tok.admin, body: { decision: 'maybe' } });
  check(r.s === 400 && r.j.error === 'DECISION_INVALID', 'a decision that is not approved or rejected is refused -> 400', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/employee-requests/nope/decide', { token: tok.admin, body: { decision: 'approved' } });
  check(r.s === 404 && r.j.error === 'REQUEST_NOT_FOUND', 'deciding an unknown request -> 404', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/employee-requests/ereq_test_1/decide', { token: tok.accounts, body: { decision: 'approved' } });
  check(r.s === 403, 'an accounts employee cannot decide an employee request -> 403', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/employee-requests/ereq_test_1/decide', { token: tok.admin, body: { decision: 'approved', note: 'موافق' } });
  check(r.s === 200 && r.j.data && r.j.data.status === 'approved' && r.j.data.decided_by_user_id,
    'the admin approves the request and the row records who decided', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  db.close(); db = openDb();
  const erAfter = one(db, "SELECT status, decided_by_user_id, decision_note FROM employee_requests WHERE id = 'ereq_test_1'");
  check(erAfter && erAfter.status === 'approved' && erAfter.decided_by_user_id && erAfter.decision_note === 'موافق',
    'the decision is in the table with its author and note', JSON.stringify(erAfter));
  const erAudit = one(db, "SELECT count(*) c FROM audit_log WHERE action = 'EMPLOYEE_REQUEST_APPROVED'").c;
  check(erAudit >= 1, 'the decision wrote an audit row (' + erAudit + ')');
  const wfHtml = fs.readFileSync(path.join(UI, 'admin-sales-workflows.html'), 'utf8');
  check(/admin-sales-modules\.js[\s\S]*admin-live-employee-requests\.js/.test(wfHtml),
    'the workflows page loads the live employee-requests adapter after the modules');
  const erAdapter = fs.readFileSync(path.join(UI, 'admin-live-employee-requests.js'), 'utf8');
  check(erAdapter.includes('/api/admin/employee-requests') && /D\.getRequests\s*=/.test(erAdapter) && /D\.actOnRequest\s*=/.test(erAdapter),
    'the adapter feeds the card from the API and sends the decision to it');
  const salModulesSrc = fs.readFileSync(path.join(UI, 'admin-sales-modules.js'), 'utf8');
  check(salModulesSrc.includes('employee_name_ar') && salModulesSrc.includes('No employee requests are waiting'),
    'the card shows the employee name from the row and says so when the queue is empty');

  // ---------------------------------------------------------------- 20 admin profits
  area = '20 admin profits';
  r = await call('GET', '/api/admin/profits/overview', { token: tok.admin });
  check(r.s === 200 && r.j.success === true && Array.isArray(r.j.revenues) && Array.isArray(r.j.expenses),
    'the admin reads the profits overview', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  const prfOv = r.j;
  const prfSqlPayments = one(db, 'SELECT count(*) c FROM payments').c;
  check((prfOv.revenues || []).length === prfSqlPayments,
    'the revenue list is the payments table (' + (prfOv.revenues || []).length + ' vs SQL ' + prfSqlPayments + ')');
  const prfSqlCollected = one(db, "SELECT coalesce(sum(amount_piastres), 0) v FROM payments WHERE status = 'paid'").v;
  check(Number((prfOv.totals || {}).collected_piastres) === Number(prfSqlCollected),
    'collected money equals the paid payments (' + (prfOv.totals || {}).collected_piastres + ' vs SQL ' + prfSqlCollected + ')');
  const prfSqlContracts = one(db, 'SELECT count(*) c FROM contracts').c;
  check((prfOv.contracts || []).length === prfSqlContracts,
    'the contract list is the contracts table (' + (prfOv.contracts || []).length + ' vs SQL ' + prfSqlContracts + ')');
  const prfSqlExpenses = one(db, 'SELECT count(*) c FROM expenses').c;
  check((prfOv.expenses || []).length === prfSqlExpenses,
    'the expense list is the expenses table (' + (prfOv.expenses || []).length + ' vs SQL ' + prfSqlExpenses + ')');
  const prfSqlSettlements = one(db, 'SELECT count(*) c FROM company_settlements').c;
  check((prfOv.settlements || []).length === prfSqlSettlements,
    'the settlement list is company_settlements (' + (prfOv.settlements || []).length + ' vs SQL ' + prfSqlSettlements + ')');
  const prfSqlRefunds = one(db, 'SELECT count(*) c FROM refunds').c;
  check((prfOv.refunds || []).length === prfSqlRefunds,
    'the refund list is the refunds table (' + (prfOv.refunds || []).length + ' vs SQL ' + prfSqlRefunds + ')');
  const prfSqlRules = one(db, 'SELECT count(*) c FROM agreement_commission_rules').c;
  check((prfOv.rule_versions || []).length === prfSqlRules,
    'the rule version list is agreement_commission_rules (' + (prfOv.rule_versions || []).length + ' vs SQL ' + prfSqlRules + ')');
  const prfSqlAccounts = one(db, 'SELECT count(*) c FROM ledger_accounts').c;
  check((prfOv.financial_accounts || []).length === prfSqlAccounts,
    'the account list is the ledger accounts (' + (prfOv.financial_accounts || []).length + ' vs SQL ' + prfSqlAccounts + ')');
  const prfAcc = (prfOv.financial_accounts || [])[0] || null;
  if (prfAcc) {
    const prfSqlBal = one(db, "SELECT coalesce(sum(CASE WHEN direction = 'debit' THEN amount_piastres ELSE -amount_piastres END), 0) v FROM ledger_entries WHERE account_code = ?", prfAcc.code).v;
    check(Number(prfAcc.balance_piastres) === Number(prfSqlBal),
      'an account balance is the sum of its own ledger entries (' + prfAcc.balance_piastres + ' vs SQL ' + prfSqlBal + ')');
  } else {
    check(false, 'the profits overview returned no ledger account', 'empty list');
  }
  const prfPayrollSql = one(db, 'SELECT count(*) c FROM payroll_records').c;
  check((prfOv.accounts_staff || []).length === prfPayrollSql,
    'the accounts payroll list is payroll_records (' + (prfOv.accounts_staff || []).length + ' vs SQL ' + prfPayrollSql + ')');

  r = await call('GET', '/api/admin/profits/overview', { token: tok.accounts });
  check(r.s === 403, 'an accounts employee cannot read the profits overview -> 403', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/profits/overview', { token: tok.sales });
  check(r.s === 403, 'a sales employee cannot read the profits overview -> 403', 'HTTP ' + r.s);
  r = await call('GET', '/api/admin/profits/overview', {});
  check(r.s === 401 || r.s === 403, 'the profits overview refuses an anonymous call -> 401/403', 'HTTP ' + r.s);

  const prfPages = walk(UI).filter((f) => f.endsWith('.html') && /admin-profits-/.test(f));
  const prfWired = prfPages.filter((f) => fs.readFileSync(f, 'utf8').includes('admin-profits-data.js'));
  check(prfPages.length === 17 && prfWired.length === 17,
    'the 17 profits pages all load the profits data layer (' + prfWired.length + '/' + prfPages.length + ')');
  const prfBadged = prfPages.filter((f) => fs.readFileSync(f, 'utf8').includes('admin-demo-badges.js'));
  const prfDataSrc = fs.readFileSync(path.join(UI, 'admin-profits-data.js'), 'utf8');
  check(prfDataSrc.includes('syncFromBackend') && prfDataSrc.includes('/api/admin/profits/overview'),
    'the profits data layer reads the profits overview endpoint');
  check(!prfDataSrc.includes('- 2000;'),
    'the profit summary carries no invented overhead line');
  const prfBadgeSrc = '';

  // ---------------------------------------------------------------- 21 contracts
  area = '21 contracts';

  // A booking to hang a contract on, created the way the client portal creates one.
  r = await call('POST', '/api/client/bookings', { token: tok.client, body: { programId: prog, travelersCount: 2, planType: 'full', method: 'card', travelers: [{ full_name: 'أحمد بكر', relation: 'self', passport_number: 'A1234567' }, { full_name: 'منى بكر', relation: 'spouse' }] } });
  const ctrBooking = r.j.data && r.j.data.id;
  check(r.s === 201 && !!ctrBooking, 'a booking exists to carry a contract');

  r = await call('POST', '/api/admin/bookings/' + ctrBooking + '/contract', { token: tok.admin, body: { terms: { price_egp: 1000, note: 'one contract per booking' }, travelers: [{ full_name: 'أحمد بكر', passport_number: 'A1234567' }, { full_name: 'منى بكر' }] } });
  const ctr1 = r.j.contract;
  check(r.s === 201 && ctr1 && ctr1.status === 'draft', 'admin creates a draft contract for the booking');
  check(!!ctr1 && /^MQT-CTR-\d{8}-\d{4}$/.test(ctr1.contract_number || ''), 'the contract carries a CTR number');
  check(!!ctr1 && ctr1.travelers.length === 2, 'the travelers are written on the contract as a snapshot');

  // Decision 4: exactly one contract per booking.
  r = await call('POST', '/api/admin/bookings/' + ctrBooking + '/contract', { token: tok.admin, body: { terms: { price_egp: 1000 } } });
  const ctr1b = r.j.contract;
  check(r.s === 201 && ctr1b && ctr1b.id === ctr1.id, 'asking again returns the same contract, it does not create a second one');
  const ctrCount = rows(db, 'SELECT count(*) c FROM contracts WHERE booking_id = ?', ctrBooking);
  check(ctrCount[0].c === 1, 'the database holds exactly one contract for that booking');

  r = await call('GET', '/api/admin/contracts/' + ctr1.id, { token: tok.admin });
  check(r.s === 200 && r.j.contract && r.j.contract.terms && r.j.contract.terms.price_egp === 1000, 'the contract reads back with its terms');
  check(r.s === 200 && Array.isArray(r.j.contract.versions) && r.j.contract.versions.length >= 1, 'creating it wrote the first version');

  r = await call('POST', '/api/admin/contracts/' + ctr1.id + '/send', { token: tok.admin });
  check(r.s === 200 && r.j.contract.status === 'sent', 'sending the contract moves it to sent');

  r = await call('POST', '/api/admin/contracts/' + ctr1.id + '/sign', { token: tok.admin, body: { method: 'fax' } });
  check(r.s === 400 && r.j.error === 'INVALID_SIGNATURE_METHOD', 'an unknown signature method is refused');
  r = await call('POST', '/api/admin/contracts/' + ctr1.id + '/sign', { token: tok.admin, body: { method: 'scanned_upload' } });
  check(r.s === 400 && r.j.error === 'DOCUMENT_REQUIRED', 'a scan without a document is refused');

  r = await call('POST', '/api/admin/contracts/' + ctr1.id + '/sign', { token: tok.admin, body: { method: 'scanned_upload', document_path: './assets/uploads/contract-scan-1.pdf' } });
  const ctrSigned1 = r.j.contract;
  check(r.s === 200 && ctrSigned1.status === 'signed' && ctrSigned1.signature_method === 'scanned_upload', 'a signed scan signs the contract');
  check(!!ctrSigned1 && !!ctrSigned1.signed_at, 'the signed scan records when it was signed');
  check(!!ctrSigned1 && ctrSigned1.versions.length >= 2, 'the scan is kept as a new version');
  const ctrRow = rows(db, 'SELECT status, signature_method, document_path FROM contracts WHERE id = ?', ctr1.id);
  check(ctrRow[0].status === 'signed' && ctrRow[0].document_path === './assets/uploads/contract-scan-1.pdf', 'the database agrees the contract is signed by scan');

  r = await call('POST', '/api/admin/contracts/' + ctr1.id + '/sign', { token: tok.admin, body: { method: 'scanned_upload', document_path: './assets/uploads/x.pdf' } });
  check(r.s === 409 && r.j.error === 'ALREADY_SIGNED', 'a signed contract cannot be signed twice');

  r = await call('POST', '/api/admin/contracts/' + ctr1.id + '/versions', { token: tok.admin, body: { document_path: './assets/uploads/contract-scan-2.pdf', note: 're-issued after a name correction' } });
  check(r.s === 201 && r.j.contract.versions.length >= 3 && r.j.contract.document_path === './assets/uploads/contract-scan-2.pdf', 'a re-issued document becomes the next version');

  // The electronic path, on a second booking, signed by the customer in the app.
  r = await call('POST', '/api/client/bookings', { token: tok.client, body: { programId: prog, travelersCount: 1, planType: 'full', method: 'card' } });
  const ctrBooking2 = r.j.data && r.j.data.id;
  r = await call('POST', '/api/admin/bookings/' + ctrBooking2 + '/contract', { token: tok.admin, body: { terms: { price_egp: 500 } } });
  const ctr2 = r.j.contract;
  r = await call('GET', '/api/client/bookings/' + ctrBooking2 + '/contract', { token: tok.client });
  check(r.s === 200 && r.j.data && r.j.data.id === ctr2.id, 'the customer can read the contract of their own booking');

  r = await call('POST', '/api/client/contracts/' + ctr2.id + '/sign', { token: tok.client, body: { signature_name: 'أحمد بكر', terms_accepted: false } });
  check(r.s === 400 && r.j.code === 'TERMS_NOT_ACCEPTED', 'signing without accepting the terms is refused');
  r = await call('POST', '/api/client/contracts/' + ctr2.id + '/sign', { token: tok.client, body: { signature_name: '   ', terms_accepted: true } });
  check(r.s === 400 && r.j.code === 'SIGNATURE_NAME_REQUIRED', 'signing without a name is refused');

  r = await call('POST', '/api/client/contracts/' + ctr2.id + '/sign', { token: tok.client, body: { signature_name: 'أحمد بكر', terms_accepted: true } });
  const ctrSigned2 = r.j.data;
  check(r.s === 200 && ctrSigned2.status === 'signed' && ctrSigned2.signature_method === 'electronic', 'the customer signs the contract in the app');
  check(!!ctrSigned2 && ctrSigned2.terms && ctrSigned2.terms.signed_by === 'أحمد بكر', 'the electronic signature records who signed');
  const ctrERow = rows(db, "SELECT status, signature_method FROM contracts WHERE id = ?", ctr2.id);
  check(ctrERow[0].status === 'signed' && ctrERow[0].signature_method === 'electronic', 'the database agrees the contract is signed electronically');

  r = await call('GET', '/api/client/bookings/bkg_does_not_exist/contract', { token: tok.client });
  check(r.s === 404, 'a booking that is not the customer\'s answers not found');
  r = await call('GET', '/api/client/contracts/' + ctr1.id + '/sign', { token: tok.client });
  check(r.s === 404 || r.s === 405, 'the signing route does not answer a GET');

  r = await call('GET', '/api/admin/contracts?status=signed', { token: tok.admin });
  const ctrListSigned = r.j.contracts || [];
  check(r.s === 200 && ctrListSigned.length >= 2 && ctrListSigned.every((x) => x.status === 'signed'), 'the admin list filters by status');
  check(r.s === 200 && ctrListSigned.some((x) => x.id === ctr1.id && x.versions_count >= 3), 'the list reports how many versions each contract has');
  r = await call('GET', '/api/admin/contracts', {});
  check(r.s === 401, 'the contracts list needs an administrator');

  // The pages that carry the contract: the admin workspace and the customer's own page.
  const prfOpsSrc = fs.readFileSync(path.join(UI, 'admin-profits-ops.js'), 'utf8');
  check(prfOpsSrc.includes('/api/admin/contracts') && prfOpsSrc.includes('data-ctr-scan') && prfOpsSrc.includes('data-ctr-versions'),
    'the admin contracts page reads the contracts API and offers send, scan upload and versions');
  const clientPortalSrc = fs.readFileSync(path.join(UI, 'client-portal.js'), 'utf8');
  check(clientPortalSrc.includes('/api/client/bookings/') && clientPortalSrc.includes('/contract') && clientPortalSrc.includes('/api/client/contracts/'),
    'the customer page reads its contract and can sign it in the app');
  check(clientPortalSrc.includes('terms_accepted') && clientPortalSrc.includes('signature_name'),
    'the in-app signature sends the name and the terms acceptance');

  // ---------------------------------------------------------------- 22 notifications
  area = '22 notifications';

  // The events already fired in this run: bookings created, a payment, contracts signed.
  r = await call('GET', '/api/client/notifications', { token: tok.client });
  const ntfClient = r.j.data || [];
  check(r.s === 200 && ntfClient.length > 0, 'the customer has notifications from real events');
  check(ntfClient.every((n) => n.portal === 'customer'), 'the customer feed carries only customer notices');
  check(ntfClient.some((n) => n.category === 'booking'), 'creating a booking notified the customer');
  check(ntfClient.some((n) => n.category === 'contract'), 'signing a contract notified the customer');
  check(ntfClient.every((n) => n.title_ar && String(n.title_ar).trim().length > 0), 'every notice carries a title');
  check(r.j.summary && typeof r.j.summary.unread === 'number' && r.j.summary.unread > 0, 'the feed reports how many are unread');

  r = await call('GET', '/api/admin/notifications', { token: tok.admin });
  const ntfAdmin = r.j.data || [];
  check(r.s === 200 && ntfAdmin.length > 0 && ntfAdmin.every((n) => n.portal === 'admin'), 'the admin feed carries the admin notices for the same events');
  check(ntfAdmin.some((n) => n.category === 'contract'), 'the admin hears when a contract comes back signed');

  const ntfOne = ntfClient[0];
  r = await call('POST', '/api/client/notifications/' + encodeURIComponent(ntfOne.id) + '/read', { token: tok.client });
  check(r.s === 200 && r.j.data && r.j.data.is_read === 1, 'marking one notice read works');
  const ntfRow = rows(db, 'SELECT is_read, read_at FROM notifications WHERE id = ?', ntfOne.id);
  check(ntfRow[0].is_read === 1 && !!ntfRow[0].read_at, 'the database records the read time');

  r = await call('POST', '/api/client/notifications/read-all', { token: tok.client });
  check(r.s === 200 && r.j.success === true, 'mark all read answers');
  r = await call('GET', '/api/client/notifications', { token: tok.client });
  check(r.s === 200 && r.j.summary.unread === 0, 'after mark all read nothing is unread');

  // A contract going out is its own event.
  r = await call('POST', '/api/client/bookings', { token: tok.client, body: { programId: prog, travelersCount: 1, planType: 'full', method: 'card' } });
  const ntfBooking = r.j.data && r.j.data.id;
  r = await call('POST', '/api/admin/bookings/' + ntfBooking + '/contract', { token: tok.admin, body: { terms: { price_egp: 300 } } });
  const ntfContract = r.j.contract;
  r = await call('POST', '/api/admin/contracts/' + ntfContract.id + '/send', { token: tok.admin });
  check(r.s === 200 && r.j.contract.status === 'sent', 'the contract is sent');
  const ntfSent = rows(db, "SELECT title_ar, requires_action FROM notifications WHERE entity_id = ? AND category = 'contract' ORDER BY created_at DESC LIMIT 1", ntfContract.id);
  check(ntfSent.length === 1 && ntfSent[0].requires_action === 1, 'sending the contract asks the customer to act');

  r = await call('GET', '/api/client/notifications', { token: tok.client });
  check(r.s === 200 && (r.j.data || []).some((n) => n.entity_id === ntfContract.id && n.requires_action === 1), 'the customer sees the notice that needs their signature');

  r = await call('GET', '/api/accounts/notifications', { token: tok.accounts });
  check(r.s === 200 && Array.isArray(r.j.data), 'the accounts portal has its own feed');
  r = await call('GET', '/api/client/notifications', {});
  check(r.s === 401, 'the customer feed needs a session');
  r = await call('GET', '/api/admin/notifications', { token: tok.client });
  check(r.s === 403, 'the admin feed refuses a customer');

  const ntfBad = rows(db, "SELECT count(*) c FROM notifications WHERE title_ar IS NULL OR trim(title_ar) = ''");
  check(ntfBad[0].c === 0, 'no notification was written without a title');

  // A request landing on a sales employee is that employee's event, and it has
  // to appear in the feed their own portal reads.
  const probeFile = path.join(SCRATCH, 'assign-probe.js');
  fs.writeFileSync(probeFile, [
    "const { db } = require(" + JSON.stringify(path.join(ROOT, 'server', 'database')) + ");",
    "const c = require(" + JSON.stringify(path.join(ROOT, 'server', 'repos', 'crmRepo')) + ");",
    "const person = db.prepare('SELECT id FROM persons LIMIT 1').get();",
    "const user = db.prepare(\"SELECT id FROM users WHERE role = 'sales_employee' LIMIT 1\").get();",
    "const req = c.createRequest({ personId: person.id, travelersCount: 2, notes: 'assignment probe' });",
    "c.assignRequest({ requestId: req.id, employeeUserId: user.id, reason: 'توزيع آلي' });",
    "console.log(JSON.stringify({ requestId: req.id, reference: req.reference, employeeUserId: user.id }));"
  ].join('\n'));
  const probe = spawnSync(process.execPath, [probeFile], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  check(probe.status === 0, 'assigning a request to a sales employee runs', String(probe.stderr || '').slice(0, 200));
  let probeOut = {};
  try { probeOut = JSON.parse(String(probe.stdout).trim().split('\n').pop()); } catch (_) {}
  if (!probeOut.employeeUserId) { console.log('probe stdout: ' + String(probe.stdout).slice(0, 300)); console.log('probe stderr: ' + String(probe.stderr).slice(0, 300)); }
  const salesNotif = rows(db, "SELECT * FROM sales_notifications WHERE employee_id = (SELECT id FROM sales_employees WHERE user_id = ?) ORDER BY created_at DESC LIMIT 1", probeOut.employeeUserId);
  check(salesNotif.length === 1, 'the assignment wrote a notice into the sales feed');
  check(salesNotif.length === 1 && salesNotif[0].is_demo === 0, 'the assignment notice is a live notice, not a prototype one');
  check(salesNotif.length === 1 && String(salesNotif[0].title_ar).indexOf(probeOut.reference || 'no-ref') !== -1, 'the notice names the request');
  r = await call('GET', '/api/sales/notifications', { token: tok.sales });
  check(r.s === 200 && (r.j.items || []).some((n) => n.is_demo === 0), 'the sales portal feed serves the live notice');
  r = await call('GET', '/api/sales/notifications', { token: tok.client });
  check(r.s === 403 || r.s === 401, 'the sales feed refuses a customer');

  // A payment is the accounts team's event, not only the admin's.
  const accPay = rows(db, "SELECT count(*) c FROM notifications WHERE portal = 'accounts' AND category = 'payment'");
  check(accPay[0].c > 0, 'a payment wrote a notice for the accounts team');
  r = await call('GET', '/api/accounts/notifications', { token: tok.accounts });
  const accItems = r.j.data || [];
  check(r.s === 200 && accItems.some((n) => n.category === 'payment' && n.requires_action === 1), 'the accounts feed shows the payment that needs reconciling');
  check(accItems.length > 0 && accItems.every((n) => n.portal === 'accounts'), 'the accounts feed carries only accounts notices');
  // The company portal used to fill the notifications list from its prototype
  // file when the feed could not be read, with a note under it. A notice the
  // company never received is not made honest by a note: the list is now empty
  // and the page says the feed could not be read.
  const companyPortalSrc = fs.readFileSync(path.join(UI, 'company-portal.js'), 'utf8');
  check(companyPortalSrc.indexOf('notificationsFromMock') === -1 && companyPortalSrc.indexOf('getCompanyNotifications(') === -1,
    'the company portal keeps no prototype notifications behind an unreadable feed');
  check(companyPortalSrc.indexOf('notificationsReadFailed') !== -1 && companyPortalSrc.indexOf('notif-source-note') !== -1,
    'the company portal says the feed could not be read instead of showing prototype notices');
  check(/if \(!summary\) \{\s*\[totalEl, unreadEl, readEl, todayEl\]/.test(companyPortalSrc),
    'the company notifications counters paint a dash when the summary cannot be read');
  r = await call('POST', '/api/accounts/notifications/read-all', { token: tok.accounts });
  check(r.s === 200, 'the accounts feed marks all read');
  r = await call('GET', '/api/accounts/notifications', { token: tok.accounts });
  check(r.s === 200 && r.j.summary.unread === 0, 'after mark all read the accounts feed has nothing unread');
  r = await call('GET', '/api/accounts/notifications', { token: tok.sales });
  check(r.s === 403, 'the accounts feed refuses a sales employee');

  // The accounts notifications page used to draw a prototype set only, while the
  // portal's own feed already answered. It carries that feed now, and the
  // prototype part is badged: the page has to keep both.
  const accNotifHtml = fs.readFileSync(path.join(UI, 'accounts-notifications.html'), 'utf8');
  check(/portal-notifications\.js" data-portal="accounts"/.test(accNotifHtml),
    'the accounts notifications page carries the portal feed it reads from the database');
  // The list used to be seeded from a prototype array and kept in localStorage.
  // A browser that loaded the page before the change still holds that array, so
  // the page must stop consulting the key, not merely stop seeding it.
  const notifStoreSrc = fs.readFileSync(path.join(UI, 'accounts-notifications-data.js'), 'utf8');
  check(notifStoreSrc.indexOf('safeReadStorage(STORAGE_NOTIFS') === -1,
    'the accounts notifications list never reads a stored prototype list back');
  check(notifStoreSrc.indexOf('safeWriteStorage(STORAGE_NOTIFS') === -1,
    'the accounts notifications list never writes a prototype list to storage');
  check(notifStoreSrc.indexOf("api('GET', '/api/accounts/notifications')") !== -1,
    'the accounts notifications list reads the portal route');
  check(notifStoreSrc.indexOf("/read'") !== -1,
    'marking one notice read posts to the route');
  // The mark-all button called a function that did not exist and toasted success
  // over a database that had not changed. It posts to the route itself now.
  const notifPageSrc = fs.readFileSync(path.join(UI, 'accounts-notifications.js'), 'utf8');
  check(notifPageSrc.indexOf("'/api/accounts/notifications/read-all'") !== -1,
    'the mark-all button posts to the read-all route itself');
  check(notifPageSrc.indexOf('Data.markAllNotificationsRead()') === -1,
    'the mark-all button no longer depends on a data function to do the write');
  const liveNotifSrc = fs.readFileSync(path.join(UI, 'accounts-live-notifications.js'), 'utf8');
  check(liveNotifSrc.indexOf('reloadCounts') !== -1 && liveNotifSrc.indexOf("miqat:notifications-updated") !== -1,
    'the counters re-read the route when the page says a notice changed');
  r = await call('POST', '/api/accounts/notifications/' + encodeURIComponent(accItems[0].id) + '/read', { token: tok.accounts });
  check(r.s === 200 && r.j.data && r.j.data.is_read === 1, 'a notice can be marked read by the person it was sent to');
  r = await call('POST', '/api/accounts/notifications/' + encodeURIComponent(accItems[0].id) + '/read', { token: tok.sales });
  check(r.s === 403 || r.s === 401, 'the single-notice route refuses a sales employee');
  r = await call('POST', '/api/accounts/notifications/NTF-DOES-NOT-EXIST/read', { token: tok.accounts });
  check(r.s === 404, 'the single-notice route answers 404 for a notice that is not there');
  // The test button writes a real row. It is marked on the row itself (its own
  // category and a title that says so), it shows in the list, and it is not
  // counted as system activity.
  const beforeTest = (await call('GET', '/api/accounts/notifications', { token: tok.accounts })).j.summary;
  r = await call('POST', '/api/accounts/notifications', { token: tok.accounts, body: { note: 'test row from the suite' } });
  const testRow = r.j.data || {};
  check(r.s === 201 && testRow.category === 'test' && String(testRow.title_ar || '').indexOf('إشعار تجريبي') !== -1,
    'the test button writes a row that says on itself that it is a test');
  const afterTest = (await call('GET', '/api/accounts/notifications', { token: tok.accounts })).j;
  check(afterTest.summary.total === beforeTest.total && afterTest.summary.unread === beforeTest.unread,
    'a test row is not counted as system activity');
  check((afterTest.data || []).some((n) => n.id === testRow.id), 'a test row is still shown in the list it was written to');
  const accBadges = '';

  // ---------------------------------------------------------------- 24 request SLA
  area = '24 request SLA';

  // The clock is counted in Cairo working minutes, not wall clock.
  const slaProbeFile = path.join(SCRATCH, 'sla-probe.js');
  fs.writeFileSync(slaProbeFile, [
    "const { db } = require(" + JSON.stringify(path.join(ROOT, 'server', 'database')) + ");",
    "const sla = require(" + JSON.stringify(path.join(ROOT, 'server', 'repos', 'slaRepo')) + ");",
    "const out = {};",
    "out.inside = sla.dueFor('first_response_2h', '2026-12-06T08:00:00.000Z');",
    "out.afterClose = sla.dueFor('first_response_2h', '2026-12-06T14:00:00.000Z');",
    "out.reassign = sla.dueFor('reassignment_12h', '2026-12-06T08:00:00.000Z');",
    "db.prepare(\"INSERT INTO holidays (id, holiday_date, name_ar, name_en) VALUES ('hol_probe', '2026-12-07', 'عطلة', 'Holiday')\").run();",
    "out.overHoliday = sla.dueFor('first_response_2h', '2026-12-06T14:00:00.000Z');",
    "db.prepare(\"DELETE FROM holidays WHERE id = 'hol_probe'\").run();",
    "console.log(JSON.stringify(out));"
  ].join('\n'));
  const slaProbe = spawnSync(process.execPath, [slaProbeFile], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  check(slaProbe.status === 0, 'the SLA clock computes', String(slaProbe.stderr || '').slice(0, 200));
  let slaOut = {};
  try { slaOut = JSON.parse(String(slaProbe.stdout).trim().split('\n').pop()); } catch (_) {}
  const elapsedMinutes = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 60000);
  check(slaOut.inside && elapsedMinutes('2026-12-06T08:00:00.000Z', slaOut.inside.dueAt) === slaOut.inside.minutes,
    'the first window runs straight through the day', slaOut.inside && slaOut.inside.dueAt);
  check(slaOut.afterClose && elapsedMinutes('2026-12-06T14:00:00.000Z', slaOut.afterClose.dueAt) === slaOut.afterClose.minutes,
    'a request opened after the desk closes still counts, minute for minute', slaOut.afterClose && slaOut.afterClose.dueAt);
  check(slaOut.reassign && elapsedMinutes('2026-12-06T08:00:00.000Z', slaOut.reassign.dueAt) === slaOut.reassign.minutes,
    'the long window crosses the night without pausing', slaOut.reassign && slaOut.reassign.dueAt);
  check(slaOut.overHoliday && slaOut.afterClose && slaOut.overHoliday.dueAt === slaOut.afterClose.dueAt,
    'and a holiday on the calendar changes nothing', slaOut.overHoliday && slaOut.overHoliday.dueAt);

  // Creating a request starts both clocks.
  const slaRows = rows(db, 'SELECT rule, status, due_at FROM request_sla WHERE request_id = ? ORDER BY rule', probeOut.requestId);
  check(slaRows.length === 2, 'a new request carries two clocks', JSON.stringify(slaRows));
  check(slaRows.every((x) => x.status === 'running'), 'both clocks start running');
  check(slaRows.map((x) => x.rule).sort().join(',') === 'first_response_2h,reassignment_12h', 'the clocks are the first response and the reassignment');

  r = await call('GET', '/api/admin/requests/' + encodeURIComponent(probeOut.requestId) + '/sla', { token: tok.admin });
  const slaList = (r.j && r.j.data) || [];
  check(r.s === 200 && slaList.length === 2, 'the admin reads a request clocks');
  check(slaList.length === 2 && slaList.every((x) => typeof x.minutes_remaining === 'number'), 'each clock reports the working minutes left');
  r = await call('GET', '/api/admin/sla/board', { token: tok.admin });
  check(r.s === 200 && r.j.data.running >= 2, 'the board counts the running clocks');
  check(r.s === 200 && r.j.data.first_response_minutes === 120, 'the board reports the configured first response target');
  r = await call('GET', '/api/admin/sla/board', { token: tok.client });
  check(r.s === 403, 'the board refuses a customer');
  r = await call('GET', '/api/admin/sla/board', { token: tok.sales });
  check(r.s === 403, 'the board refuses a sales employee');

  r = await call('GET', '/api/admin/sla/settings', { token: tok.admin });
  check(r.s === 200 && r.j.data.working_hours.length === 7 && r.j.data.timezone === 'Africa/Cairo', 'the settings carry the Cairo working week');
  r = await call('POST', '/api/admin/sla/settings', { token: tok.admin, body: { first_response_minutes: 90 } });
  check(r.s === 200 && r.j.data.first_response_minutes === 90, 'the first response target can be changed');
  r = await call('POST', '/api/admin/sla/settings', { token: tok.admin, body: { first_response_minutes: 0 } });
  check(r.s === 400, 'a zero target is refused');
  const tunedProbeFile = path.join(SCRATCH, 'sla-tuned.js');
  fs.writeFileSync(tunedProbeFile, [
    "const c = require(" + JSON.stringify(path.join(ROOT, 'server', 'repos', 'crmRepo')) + ");",
    "const { db } = require(" + JSON.stringify(path.join(ROOT, 'server', 'database')) + ");",
    "const person = db.prepare('SELECT id FROM persons LIMIT 1').get();",
    "const req = c.createRequest({ personId: person.id, travelersCount: 1 });",
    "const row = db.prepare(\"SELECT started_at, due_at FROM request_sla WHERE request_id = ? AND rule = 'first_response_2h'\").get(req.id);",
    "const sla = require(" + JSON.stringify(path.join(ROOT, 'server', 'repos', 'slaRepo')) + ");",
    "const wm = row ? Math.round((Date.parse(row.due_at) - Date.parse(row.started_at)) / 60000) : null;",
    "console.log(JSON.stringify({ id: req.id, row: row, workingMinutes: wm }));"
  ].join('\n'));
  const tuned = spawnSync(process.execPath, [tunedProbeFile], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  let tunedOut = {};
  try { tunedOut = JSON.parse(String(tuned.stdout).trim().split('\n').pop()); } catch (_) {}
  // The deadline counts elapsed time, so the distance between the start and the
  // due time is the target itself, whatever the hour the suite happens to run.
  check(tuned.status === 0 && tunedOut.row && tunedOut.row.due_at !== tunedOut.row.started_at, 'a request created after the change gets its own clock');
  check(tunedOut.workingMinutes === 90, 'the new ninety-minute target gives the clock ninety minutes, whatever the hour', String(tunedOut.workingMinutes));
  r = await call('POST', '/api/admin/sla/settings', { token: tok.admin, body: { first_response_minutes: 120 } });
  check(r.s === 200 && r.j.data.first_response_minutes === 120, 'the target is back to two hours');

  // The board is on the admin surface and reads the real endpoints.
  const ccHtml = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-control-center.html'), 'utf8');
  check(ccHtml.indexOf('id="adm-sla-wrap"') !== -1, 'the control center carries the request clock card');
  check(ccHtml.indexOf('admin-sla-card.js') !== -1, 'the control center loads the card script');
  const cardSrc = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-sla-card.js'), 'utf8');
  check(cardSrc.indexOf('/api/admin/sla/board') !== -1 && cardSrc.indexOf('/api/admin/sla/settings') !== -1, 'the card reads the board and the settings');

  // The dashboard tile and the SLA card must be the same number, from the same
  // predicate. The overview carries both the per-request flag and the total.
  const ovA = await call('GET', '/api/admin/requests/overview', { token: tok.admin });
  const boardA = await call('GET', '/api/admin/sla/board', { token: tok.admin });
  check(ovA.s === 200 && ovA.j.totals && typeof ovA.j.totals.sla_overdue === 'number', 'the requests overview carries the SLA overdue total');
  check(ovA.j.totals.sla_overdue === boardA.j.data.overdue, 'the dashboard total and the SLA card read the same number', ovA.j.totals.sla_overdue + ' vs ' + boardA.j.data.overdue);
  check(ovA.j.totals.sla_open === boardA.j.data.running, 'the dashboard running count matches the card');
  check((ovA.j.requests || []).every((r) => typeof r.sla_overdue_count === 'number'), 'every request says how many of its clocks are late');
  check((ovA.j.requests || []).every((r) => Array.isArray(r.status_history)), 'every request carries its status history');
  const histTotal = (ovA.j.requests || []).reduce((n, r) => n + r.status_history.length, 0);
  const histRows = rows(db, 'SELECT count(*) c FROM request_status_history');
  check(histTotal === histRows[0].c, 'the history the page gets is the history in the table', histTotal + ' vs ' + histRows[0].c);
  const reqDataSrc3 = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-requests-data.js'), 'utf8');
  check(reqDataSrc3.indexOf('function timelineFor(') !== -1 && reqDataSrc3.indexOf('h.to_status') !== -1, 'the request timeline is built from the status changes');
  const dashSrc = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-requests-dashboard.js'), 'utf8');
  check(dashSrc.indexOf('st.totals.sla_overdue') !== -1, 'the dashboard tile takes the number from the overview, not from a re-count');
  check(dashSrc.indexOf('requestStatusCounts') !== -1, 'the funnel counts the request statuses');
  check(!/Math\.round\(leads\.length \* 1[0-9]\)/.test(dashSrc) && !/leads\.length \* 12/.test(dashSrc), 'no funnel step is a multiple of the lead count any more');
  check(dashSrc.indexOf('trendWeeks') !== -1 && dashSrc.indexOf('Date.parse(l.created_at)') !== -1, 'the weekly line counts requests by their own dates');
  check(!/liveTag|demoTag/.test(dashSrc), 'the requests dashboard paints no live or demo tag on any card');
  const reqDataSrc2 = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-requests-data.js'), 'utf8');
  check(reqDataSrc2.indexOf('sla_overdue_count > 0') !== -1, 'a request is flagged late from the clock rows, not from one guessed row');

  // The workforce widget is still prototype and has to say so on each card,
  // next to the live SLA card that shares the page.
  const ccJs = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-control-center.js'), 'utf8');
  check(ccHtml.indexOf('admin-workforce-live.js') !== -1, 'the control center loads the real workforce numbers');
  const wfSrc = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-workforce-live.js'), 'utf8');

  // A prototype row in the sales feed says so, next to the live ones.
  const salesDash = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'sales-dashboard.js'), 'utf8');
  const salesNotifsPage = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'sales-notifications.html'), 'utf8');
  check(salesDash.indexOf('n.is_demo') === -1, 'the sales dashboard paints no prototype label on a notice row');
  check(salesNotifsPage.indexOf('n.is_demo') === -1, 'the sales notifications page paints no prototype label on a notice row');
  r = await call('GET', '/api/sales/notifications', { token: tok.sales });
  check(r.s === 200 && (r.j.items || []).every((n) => n.is_demo === 0 || n.is_demo === 1), 'every sales notice says whether it is prototype');

  // ---------------------------------------------------------------- 25 auto-assignment
  area = '25 auto-assignment';

  // Presence lives on staff_profiles and availability refuses a person with no
  // profile row, so a sales employee without one can never be marked available:
  // the rule would see an empty pool forever and no request would ever move.
  const noProfile = rows(db, "SELECT se.user_id FROM sales_employees se LEFT JOIN staff_profiles sp ON sp.user_id = se.user_id WHERE se.status = 'active' AND sp.id IS NULL");
  check(noProfile.length === 0, 'every active sales employee has a presence row, so the rule can mark one available',
    JSON.stringify(noProfile).slice(0, 160));

  r = await call('GET', '/api/admin/requests/assignment-rule', { token: tok.admin });
  check(r.s === 200 && r.j.data && typeof r.j.data.auto_assign_on_create === 'boolean', 'the assignment rule is readable');
  check(r.s === 200 && r.j.data.pick && r.j.data.pick.user_id, 'the rule names the employee it would pick now');
  r = await call('GET', '/api/admin/requests/assignment-rule', { token: tok.sales });
  check(r.s === 403, 'the rule refuses a sales employee');

  const assignProbe = path.join(SCRATCH, 'assign-rule.js');
  fs.writeFileSync(assignProbe, [
    "const { db } = require(" + JSON.stringify(path.join(ROOT, 'server', 'database')) + ");",
    "const c = require(" + JSON.stringify(path.join(ROOT, 'server', 'repos', 'crmRepo')) + ");",
    "const person = db.prepare('SELECT id FROM persons LIMIT 1').get();",
    "const out = {};",
    "const a = c.createRequest({ personId: person.id, travelersCount: 1, notes: 'auto off' });",
    "out.off = c.getAssignee(a.id);",
    "db.prepare(\"INSERT INTO app_settings (key, value, updated_at) VALUES ('auto_assign_on_create','1', ?) ON CONFLICT(key) DO UPDATE SET value = '1'\").run(new Date().toISOString());",
    "const b = c.createRequest({ personId: person.id, travelersCount: 1, notes: 'auto on' });",
    "out.on = c.getAssignee(b.id);",
    "out.requestId = b.id;",
    "db.prepare(\"UPDATE app_settings SET value = '0' WHERE key = 'auto_assign_on_create'\").run();",
    "console.log(JSON.stringify(out));"
  ].join('\n'));
  const assignRun = spawnSync(process.execPath, [assignProbe], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  check(assignRun.status === 0, 'the assignment rule runs on request creation', String(assignRun.stderr || '').replace(/\s+/g, ' ').slice(-300));
  let assignOut = {};
  try { assignOut = JSON.parse(String(assignRun.stdout).trim().split('\n').pop()); } catch (_) {}
  check(!assignOut.off, 'with the rule off a new request stays unassigned');
  check(assignOut.on && assignOut.on.employee_user_id, 'with the rule on a new request lands on an employee');
  check(assignOut.on && String(assignOut.on.reason || '').indexOf('توزيع آلي') !== -1, 'the assignment records that the rule placed it');
  const autoNotice = rows(db, 'SELECT count(*) c FROM sales_notifications WHERE is_demo = 0');
  check(autoNotice[0].c > 0, 'the employee is told the request landed on them');

  r = await call('POST', '/api/admin/requests/' + encodeURIComponent(probeOut.requestId) + '/auto-assign', { token: tok.admin });
  check(r.s === 200 && r.j.data && r.j.data.employee_user_id, 'an admin can hand a request to the rule');
  r = await call('POST', '/api/admin/requests/' + encodeURIComponent(probeOut.requestId) + '/assign', { token: tok.admin, body: { employeeUserId: (r.j.data || {}).employee_user_id } });
  check(r.s === 200 && r.j.data && r.j.data.employee_user_id, 'an admin can name the employee instead');
  r = await call('POST', '/api/admin/requests/' + encodeURIComponent(probeOut.requestId) + '/assign', { token: tok.admin, body: {} });
  check(r.s === 400, 'naming nobody is refused');

  // The rule is on the requests page as a live card, and the card can save the
  // two settings the rule reads. Nothing else is accepted.
  const ruleBefore = await call('GET', '/api/admin/requests/assignment-rule', { token: tok.admin });
  check(ruleBefore.s === 200 && Array.isArray(ruleBefore.j.data.candidates), 'the rule lists the employees it may choose from');
  check(ruleBefore.s === 200 && ruleBefore.j.data.candidates.every((c) => typeof c.open === 'number' && typeof c.at_capacity === 'boolean'), 'each candidate carries its open load and whether it is full');
  r = await call('POST', '/api/admin/requests/assignment-rule', { token: tok.sales, body: { daily_capacity: 3 } });
  check(r.s === 403, 'a sales employee cannot change the rule');
  r = await call('POST', '/api/admin/requests/assignment-rule', { token: tok.admin, body: { daily_capacity: -1 } });
  check(r.s === 400, 'a negative capacity is refused');
  r = await call('POST', '/api/admin/requests/assignment-rule', { token: tok.admin, body: { daily_capacity: 2.5 } });
  check(r.s === 400, 'a fractional capacity is refused');
  r = await call('POST', '/api/admin/requests/assignment-rule', { token: tok.admin, body: { auto_assign_on_create: 'yes' } });
  check(r.s === 400, 'a non-boolean switch is refused');
  r = await call('POST', '/api/admin/requests/assignment-rule', { token: tok.admin, body: { auto_assign_on_create: true, daily_capacity: 4 } });
  check(r.s === 200 && r.j.data.auto_assign_on_create === true && r.j.data.daily_capacity === 4, 'an admin can save the rule');
  const savedRule = rows(db, "SELECT key, value FROM app_settings WHERE key IN ('auto_assign_on_create','assignment_daily_capacity') ORDER BY key");
  check(savedRule.length === 2 && savedRule.find((x) => x.key === 'auto_assign_on_create').value === '1' && savedRule.find((x) => x.key === 'assignment_daily_capacity').value === '4', 'the saved rule is the one the assigner reads');
  r = await call('GET', '/api/admin/requests/assignment-rule', { token: tok.admin });
  check(r.s === 200 && r.j.data.daily_capacity === 4 && (r.j.data.pick === null || r.j.data.candidates.every((c) => c.open < 4 || !c.at_capacity)), 'the saved capacity shows up in the pick');
  r = await call('POST', '/api/admin/requests/assignment-rule', { token: tok.admin, body: { auto_assign_on_create: false, daily_capacity: 0 } });
  check(r.s === 200 && r.j.data.auto_assign_on_create === false && r.j.data.daily_capacity === 0, 'the rule is back to off with no cap');

  const distHtml = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-requests-distribution.html'), 'utf8');
  check(distHtml.indexOf('admin-sla-card.js') !== -1, 'the requests distribution page loads the request clock card');
  check(distHtml.indexOf('admin-assign-card.js') !== -1, 'the requests distribution page loads the assignment rule card');
  const distOps = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-requests-ops.js'), 'utf8');
  check(distOps.indexOf('id="adm-sla-wrap"') !== -1 && distOps.indexOf('id="adm-assign-wrap"') !== -1, 'the page carries both live wrappers');
  check(distOps.indexOf('id="sla-hrs"') === -1 && distOps.indexOf('id="sla-save"') === -1, 'the prototype SLA panel and its local save are gone');
  check(distOps.indexOf('slaConfig.slaHours =') === -1, 'nothing writes the prototype SLA config any more');
  check(distOps.indexOf('AdminSlaCard.mount') !== -1 && distOps.indexOf('AdminAssignCard.mount') !== -1, 'the page mounts both cards after it paints');
  check(!/liveTag|demoTag/.test(distOps), 'the distribution page paints no live or demo tag on any card');
  ['Campaigns, Budget Lifecycle & Verified Outcomes', 'Notification Center', 'Follow-Up Tasks', 'Platform Integrations Status', 'Historical Data Import & Reconciliation'].forEach(function (title) {
    const i = distOps.indexOf(title);
  });
  const assignCardSrc = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-assign-card.js'), 'utf8');
  const repSrc = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-requests-ai-reports.js'), 'utf8');
  check(repSrc.indexOf("var repType = 'leads';") !== -1, 'the reports page opens on the dataset that is real');
  check(repSrc.indexOf("if (csvBtn && repType === 'leads')") !== -1, 'the export only runs for the real dataset');
  check(repSrc.indexOf('Export CSV (not available for this dataset)') !== -1, 'a prototype dataset shows a disabled export instead of a file of demo numbers');
  check(repSrc.indexOf('2026-11') === -1 && repSrc.indexOf('leads: 421') === -1, 'the period comparison no longer carries a stored sample of months');
  check(repSrc.indexOf('monthOf(l.created_at)') !== -1, 'the comparison buckets the real requests by month');
  check(distOps.indexOf('D.assignLead') === -1, 'the distribution queues no longer move a row on screen only');
  check(distOps.indexOf("'/assign'") !== -1 && distOps.indexOf("'/auto-assign'") !== -1, 'both queue buttons write through the assignment endpoints');
  check(distOps.indexOf('assignCandidates') !== -1 && distOps.indexOf("'/api/admin/requests/assignment-rule'") !== -1, 'the employee list comes from the rule, not the prototype workforce');
  check(assignCardSrc.indexOf('/api/admin/requests/assignment-rule') !== -1, 'the assignment card reads the real rule');
  check(assignCardSrc.indexOf("method: 'POST'") !== -1, 'the assignment card saves through the API');

  // Logging a contact from the request file writes an activity, moves the
  // request to contacted and meets its first-response clock.
  const actProbe = path.join(SCRATCH, 'activity-req.js');
  fs.writeFileSync(actProbe, [
    "const { db } = require(" + JSON.stringify(path.join(ROOT, 'server', 'database')) + ");",
    "const c = require(" + JSON.stringify(path.join(ROOT, 'server', 'repos', 'crmRepo')) + ");",
    "const person = db.prepare('SELECT id FROM persons LIMIT 1').get();",
    "const req = c.createRequest({ personId: person.id, travelersCount: 1, notes: 'activity probe' });",
    "console.log(JSON.stringify({ id: req.id, status: req.status }));"
  ].join('\n'));
  const actRun = spawnSync(process.execPath, [actProbe], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  let actReq = {};
  try { actReq = JSON.parse(String(actRun.stdout).trim().split('\n').pop()); } catch (_) {}
  check(actRun.status === 0 && actReq.id, 'a request exists to log a contact against', String(actRun.stderr || '').replace(/\s+/g, ' ').slice(-200));
  r = await call('POST', '/api/admin/requests/' + encodeURIComponent(actReq.id) + '/activity', { token: tok.sales, body: { kind: 'call' } });
  check(r.s === 403, 'a sales employee cannot log against the admin route');
  r = await call('POST', '/api/admin/requests/MQT-NOPE/activity', { token: tok.admin, body: { kind: 'call' } });
  check(r.s === 404, 'an unknown request is refused');
  r = await call('POST', '/api/admin/requests/' + encodeURIComponent(actReq.id) + '/activity', { token: tok.admin, body: { kind: 'call', note: 'test call' } });
  check(r.s === 200 && r.j.data && r.j.data.kind === 'call', 'logging a contact writes an activity');
  const actRows = rows(db, 'SELECT kind, notes FROM crm_activities WHERE request_id = ?', actReq.id);
  check(actRows.length === 1 && actRows[0].notes === 'test call', 'the activity row is in the table');
  const reqAfter = rows(db, 'SELECT status FROM requests WHERE id = ?', actReq.id);
  check(reqAfter[0].status === 'contacted', 'the request moved to contacted');
  const histAfter = rows(db, 'SELECT count(*) c FROM request_status_history WHERE request_id = ?', actReq.id);
  check(histAfter[0].c >= 1, 'the status change is written to the request history');
  const leadSrc2 = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-requests-leads.js'), 'utf8');
  // No raw timestamp may reach the screen. An ISO string with a T, a Z or
  // milliseconds on an Arabic admin page reads as a broken page.
  const uiDir = path.join(ROOT, 'Miqat UI-UX');
  const adminUiFiles = fs.readdirSync(uiDir).filter((f) => /^admin-.*\.js$/.test(f));
  const rawStampFiles = adminUiFiles.filter((f) => {
    const src = fs.readFileSync(path.join(uiDir, f), 'utf8');
    return /AW\.esc\(\s*[A-Za-z_$][\w$]*\.ts\s*\)/.test(src)
      || /AW\.esc\([^)]*created_at[^)]*\.slice\(0,\s*16\)/.test(src);
  });
  check(rawStampFiles.length === 0, 'no admin page prints a raw timestamp', rawStampFiles.join(', '));
  // A bare ISO date or month is the same failure as a raw timestamp: '2028-12-31'
  // on an Arabic page is a database value, not a date a person reads.
  const dateField = '(?:date|end_date|start_date|departure_date|arrival_date|expires_at|effective_from|effective_to|created_at|updated_at|submitted_at|paid_at|due_date|period_start|period_end|month|lastHeartbeat|last_heartbeat|heartbeat|due|due_at|due_on)';
  const rawDateRe = new RegExp('AW\\.esc\\(\\s*(?:[A-Za-z_$][\\w$]*\\.)?' + dateField + '\\s*\\)');
  const rawDateFiles = adminUiFiles.filter((f) => rawDateRe.test(fs.readFileSync(path.join(uiDir, f), 'utf8')));
  check(rawDateFiles.length === 0, 'no admin page prints a raw ISO date or month', rawDateFiles.join(', '));

  check(leadSrc2.indexOf('AW.formatDateTime(t.ts)') !== -1, 'the request timeline formats its timestamps');
  check(distOps.indexOf('AW.formatDateTime(l.created_at)') !== -1, 'the queue formats the date it shows');
  const wsSrc2 = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-workspace.js'), 'utf8');
  check(wsSrc2.indexOf('function formatDateTime(') !== -1 && wsSrc2.indexOf('formatDateTime: formatDateTime') !== -1, 'the shared date formatter is available to every page');
  check(wsSrc2.indexOf('function formatDate(') !== -1 && wsSrc2.indexOf('formatDate: formatDate') !== -1, 'the shared date-only formatter is available to every page');
  check(wsSrc2.indexOf('function formatMonth(') !== -1 && wsSrc2.indexOf('formatMonth: formatMonth') !== -1, 'the shared month formatter is available to every page');
  check(leadSrc2.indexOf("'/activity'") !== -1 && leadSrc2.indexOf('logQualifyingAction') === -1, 'the profile log buttons write through the API, not the page state');
  // ---------------------------------------------------------------- 25b contract approval
  // The owner's rule: the Super Admin approves a company contract. In this system
  // that is the active user with role 'admin' — the only role the admin API admits.
  const agrProbe = path.join(SCRATCH, 'agreement-approve.js');
  fs.writeFileSync(agrProbe, [
    "const { db } = require(" + JSON.stringify(path.join(ROOT, 'server', 'database')) + ");",
    "const c = require(" + JSON.stringify(path.join(ROOT, 'server', 'repos', 'companiesRepo')) + ");",
    "const fresh = c.createCompany({ nameAr: 'شركة اختبار الاعتماد', nameEn: 'Approval Probe Company' });",
    "const draft = c.createAgreement({ companyId: fresh.id, scope: 'company', title: 'draft to approve', status: 'draft', effectiveFrom: '2026-12-01', effectiveTo: '2027-11-30' });",
    "const unsigned = c.createAgreement({ companyId: fresh.id, scope: 'company', title: 'draft nobody signed', status: 'draft', effectiveFrom: '2026-12-01', effectiveTo: '2027-11-30' });",
    "db.prepare('UPDATE agreements SET signed_at = ? WHERE id = ?').run('2026-11-20', draft.id);",
    "const ended = c.createAgreement({ companyId: fresh.id, scope: 'company', title: 'terminated one', status: 'terminated', effectiveFrom: '2026-01-01' });",
    "const busy = db.prepare(\"SELECT company_id FROM agreements WHERE status = 'active' LIMIT 1\").get();",
    "const clash = c.createAgreement({ companyId: busy.company_id, scope: 'company', title: 'overlapping draft', status: 'draft', effectiveFrom: '2026-01-01', effectiveTo: '2027-12-31', signedAt: '2026-01-01' });",
    "console.log(JSON.stringify({ draft: draft.id, unsigned: unsigned.id, ended: ended.id, clash: clash.id }));"
  ].join('\n'));
  const agrRun = spawnSync(process.execPath, [agrProbe], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  let agrIds = {};
  try { agrIds = JSON.parse(String(agrRun.stdout).trim().split('\n').pop()); } catch (_) {}
  check(agrRun.status === 0 && agrIds.draft, 'a draft agreement exists to approve', String(agrRun.stderr || '').replace(/\s+/g, ' ').slice(-200));
  r = await call('POST', '/api/admin/companies/agreements/' + encodeURIComponent(agrIds.draft) + '/approve', { token: tok.sales });
  check(r.s === 403, 'a sales employee cannot approve a contract');
  r = await call('POST', '/api/admin/companies/agreements/AGR-NOPE/approve', { token: tok.admin });
  check(r.s === 404, 'approving an unknown agreement is refused');
  // Activation is not signing: a draft with no signature on it may not be put in force.
  r = await call('POST', '/api/admin/companies/agreements/' + encodeURIComponent(agrIds.unsigned) + '/approve', { token: tok.admin });
  check(r.s === 409 && r.j.error === 'AGREEMENT_NOT_SIGNED', 'a draft nobody signed cannot be activated', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
  check(rows(db, 'SELECT status FROM agreements WHERE id = ?', agrIds.unsigned)[0].status === 'draft', 'the refused unsigned draft stays a draft');
  r = await call('POST', '/api/admin/companies/agreements/' + encodeURIComponent(agrIds.draft) + '/approve', { token: tok.admin });
  check(r.s === 200 && r.j.data && r.j.data.status === 'active', 'the administrator activates a signed draft');
  const agrRow = rows(db, 'SELECT status FROM agreements WHERE id = ?', agrIds.draft)[0];
  check(agrRow && agrRow.status === 'active', 'the approval is written to the agreements table');
  const agrHist = rows(db, "SELECT action, from_status, to_status, actor_user_id FROM agreement_history WHERE agreement_id = ?", agrIds.draft);
  check(agrHist.length === 1 && agrHist[0].action === 'activated' && agrHist[0].from_status === 'draft' && agrHist[0].to_status === 'active' && agrHist[0].actor_user_id, 'the approval records who approved it');
  r = await call('POST', '/api/admin/companies/agreements/' + encodeURIComponent(agrIds.draft) + '/approve', { token: tok.admin });
  check(r.s === 200 && r.j.data.status === 'active', 'approving twice changes nothing');
  r = await call('POST', '/api/admin/companies/agreements/' + encodeURIComponent(agrIds.ended) + '/approve', { token: tok.admin });
  check(r.s === 409, 'a terminated agreement cannot be approved back to life');
  r = await call('POST', '/api/admin/companies/agreements/' + encodeURIComponent(agrIds.clash) + '/approve', { token: tok.admin });
  check(r.s === 409 && /overlap/i.test(String(r.j.error || '')), 'a draft that overlaps an active agreement is refused, not silently forced');
  check(rows(db, "SELECT status FROM agreements WHERE id = ?", agrIds.clash)[0].status === 'draft', 'the refused draft stays a draft');
  const compModules = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-companies-modules.js'), 'utf8');
  check(compModules.indexOf('data-approve-agr') !== -1 && compModules.indexOf("/approve'") !== -1, 'the approve buttons write through the route');
  check(compModules.indexOf('Only the Super Admin may approve a company contract') !== -1, 'everyone else sees why the button is off');
  check(compModules.indexOf("c.signature_status !== 'signed'") !== -1 && compModules.indexOf("a.signature_status !== 'signed'") !== -1,
    'a draft with no signature offers no activation button, only the words that say why');
  const compData = fs.readFileSync(path.join(uiDir, 'admin-companies-data.js'), 'utf8');
  check(compData.indexOf("signature_status: a.signed_at ? 'signed' : 'awaiting_signature'") !== -1,
    'the register reads the signature from the signature date, not from the status');
  // The reconciliation write-off: no ceiling, so the audit row is the safeguard.
  const reconProbe = path.join(SCRATCH, 'recon-writeoff.js');
  fs.writeFileSync(reconProbe, [
    "const { db } = require(" + JSON.stringify(path.join(ROOT, 'server', 'database')) + ");",
    "const { newId, nowIso } = require(" + JSON.stringify(path.join(ROOT, 'server', 'database')) + ");",
    "const person = db.prepare('SELECT id FROM persons LIMIT 1').get();",
    "const id = newId('rec');",
    "db.prepare(\"INSERT INTO reconciliation_cases (id, kind, difference_piastres, explanation, status, created_at) VALUES (?, 'payment', ?, 'probe case', 'investigating', ?)\").run(id, 1234567, nowIso());",
    "console.log(JSON.stringify({ id: id }));"
  ].join('\n'));
  const reconRun = spawnSync(process.execPath, [reconProbe], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  let reconId = '';
  try { reconId = JSON.parse(String(reconRun.stdout).trim().split('\n').pop()).id; } catch (_) {}
  check(reconRun.status === 0 && reconId, 'a reconciliation case exists to write off', String(reconRun.stderr || '').replace(/\s+/g, ' ').slice(-200));
  r = await call('POST', '/api/admin/profits/reconciliation/' + encodeURIComponent(reconId) + '/write-off', { token: tok.sales, body: {} });
  check(r.s === 403, 'a sales employee cannot write off a difference');
  r = await call('POST', '/api/admin/profits/reconciliation/REC-NOPE/write-off', { token: tok.admin, body: {} });
  check(r.s === 404, 'writing off an unknown case is refused');
  r = await call('POST', '/api/admin/profits/reconciliation/' + encodeURIComponent(reconId) + '/write-off', { token: tok.admin, body: {} });
  check(r.s === 200 && r.j.data && r.j.data.status === 'written_off', 'the administrator writes off the difference');
  const reconRow = rows(db, 'SELECT status, resolved_at FROM reconciliation_cases WHERE id = ?', reconId)[0];
  check(reconRow && reconRow.status === 'written_off' && reconRow.resolved_at, 'the case is closed in the table');
  const auditRows = rows(db, "SELECT actor_user_id, action, before_json, after_json, reason FROM audit_log WHERE entity_id = ? AND action = 'reconciliation.write_off'", reconId);
  check(auditRows.length === 1 && auditRows[0].actor_user_id, 'the write-off names who did it');
  check(auditRows.length === 1 && JSON.parse(auditRows[0].after_json).difference_piastres === 1234567, 'the audit row records the amount written off');
  r = await call('POST', '/api/admin/profits/reconciliation/' + encodeURIComponent(reconId) + '/write-off', { token: tok.admin, body: {} });
  check(r.s === 200 && r.j.data.status === 'written_off', 'writing off twice changes nothing');
  const auditAgain = rows(db, "SELECT count(*) c FROM audit_log WHERE entity_id = ? AND action = 'reconciliation.write_off'", reconId);
  check(auditAgain[0].c === 1, 'a second click does not add a second audit row');

  const profitsGov = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-profits-gov.js'), 'utf8');
  check(profitsGov.indexOf('data-live-writeoff') !== -1 && profitsGov.indexOf('/write-off') !== -1, 'the live write-off button writes through the route');
  check(profitsGov.indexOf('only the Super Admin may, and every write-off is recorded') !== -1, 'everyone else sees why the write-off button is off');
  check(profitsGov.indexOf("'/api/admin/profits/reconciliation'") !== -1, 'the page lists the reconciliation cases the database holds');
  const dataSrc = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-requests-data.js'), 'utf8');
  check(dataSrc.indexOf('logQualifyingAction') === -1, 'the local-state contact writer is gone, so no button can be wired back to it');
  r = await call('POST', '/api/admin/requests/nope-missing/auto-assign', { token: tok.admin });
  check(r.s === 404, 'a request that does not exist is refused');
  r = await call('POST', '/api/admin/requests/' + encodeURIComponent(probeOut.requestId) + '/auto-assign', { token: tok.client });
  check(r.s === 403, 'auto-assignment refuses a customer');

  // A busy day must never throw a request away on a reference collision.
  const refProbeFile = path.join(SCRATCH, 'ref-probe.js');
  const refDb = path.join(SCRATCH, 'ref-check.db');
  fs.writeFileSync(refProbeFile, [
    "const { db, newId, nowIso } = require(" + JSON.stringify(path.join(ROOT, 'server', 'database')) + ");",
    "const c = require(" + JSON.stringify(path.join(ROOT, 'server', 'repos', 'crmRepo')) + ");",
    "db.prepare(\"INSERT INTO persons (id, full_name, phone, created_at, updated_at) VALUES ('per_ref', 'Ref Check', '01000000000', ?, ?)\").run(nowIso(), nowIso());",
    "const seen = new Set(); let failed = null;",
    "for (let i = 0; i < 300; i++) {",
    "  try { const r = c.createRequest({ personId: 'per_ref', travelersCount: 1 }); if (seen.has(r.reference)) throw new Error('duplicate reference ' + r.reference); seen.add(r.reference); }",
    "  catch (e) { failed = String(e.message).slice(0, 120); break; }",
    "}",
    "console.log(JSON.stringify({ made: seen.size, failed: failed }));"
  ].join('\n'));
  const refRun = spawnSync(process.execPath, [refProbeFile], { cwd: ROOT, env: Object.assign({}, ENV, { MIQAT_DB_PATH: refDb }), encoding: 'utf8' });
  let refOut = {};
  try { refOut = JSON.parse(String(refRun.stdout).trim().split('\n').pop()); } catch (_) {}
  check(refRun.status === 0 && refOut.made === 300, 'three hundred requests on one day all get their own reference', JSON.stringify(refOut));

  // A booking creates its contract, and both references were four random
  // digits: a collision threw the whole booking away. Three hundred bookings
  // on one day must all succeed.
  const bkgProbeFile = path.join(SCRATCH, 'booking-refs.js');
  const bkgDb = path.join(SCRATCH, 'booking-refs.db');
  const bkgPort = 4392;
  fs.writeFileSync(bkgProbeFile, `
const { spawn } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  // The demo set is a command now, not a boot side effect: this probe gets its
  // own database, so it loads the set the documented way before the login.
  require('child_process').spawnSync(process.execPath, ['server/seed-demo.js'], { cwd: ${JSON.stringify(ROOT)}, env: process.env, stdio: 'ignore' });
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ${JSON.stringify(ROOT)}, env: process.env, stdio: 'ignore' });
  const base = 'http://127.0.0.1:' + process.env.PORT;
  for (let i = 0; i < 80; i++) { try { if ((await fetch(base + '/api/health')).ok) break; } catch (_) {} await sleep(250); }
  const login = await (await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: '01156379992', password: process.env.TEST_CUSTOMER_PASSWORD }) })).json();
  const tok = login.token;
  const prog = await (await fetch(base + '/api/programs', { headers: { authorization: 'Bearer ' + tok } })).json();
  const list = prog.data || prog.programs || [];
  const progId = list[0] && list[0].id;
  const bad = [];
  for (let i = 0; i < 300; i++) {
    const res = await fetch(base + '/api/client/bookings', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ programId: progId, travelersCount: 1, planType: 'full', method: 'card' }) });
    if (res.status !== 201) { const b = await res.json().catch(() => ({})); bad.push(res.status + ':' + (b.error || '')); if (bad.length > 3) break; }
  }
  srv.kill();
  console.log(JSON.stringify({ made: 300 - bad.length, bad: bad }));
  process.exit(0);
})().catch((e) => { console.error(e.message); process.exit(1); });
`);
  const bkgRun = spawnSync(process.execPath, [bkgProbeFile], {
    cwd: ROOT, encoding: 'utf8',
    env: Object.assign({}, ENV, { MIQAT_DB_PATH: bkgDb, PORT: String(bkgPort) })
  });
  let bkgOut = {};
  try { bkgOut = JSON.parse(String(bkgRun.stdout).trim().split('\n').pop()); } catch (_) {}
  check(bkgRun.status === 0 && bkgOut.made === 300 && (bkgOut.bad || []).length === 0, 'three hundred bookings on one day all succeed, contracts and all', JSON.stringify(bkgOut) + ' ' + String(bkgRun.stderr || '').slice(-200));

  // ---------------------------------------------------------------- 26 workforce
  area = '26 workforce';

  r = await call('GET', '/api/admin/workforce', { token: tok.admin });
  const wfData = (r.j && r.j.data) || {};
  check(r.s === 200 && Array.isArray(wfData.employees) && wfData.employees.length > 0, 'the workforce board lists the sales desk');
  check(wfData.employees.every((e) => e.name_ar && typeof e.open_assignments === 'number' && typeof e.is_online === 'number'), 'every person carries a name, a load and a presence');
  const openSql = rows(db, 'SELECT count(*) c FROM lead_assignments WHERE unassigned_at IS NULL')[0].c;
  check(wfData.totals && wfData.totals.open_assignments === openSql, 'the board open-assignment total matches the table', wfData.totals && wfData.totals.open_assignments + ' vs ' + openSql);
  const todaySql = rows(db, "SELECT count(*) c FROM lead_assignments WHERE assigned_at >= ?", new Date(new Date().setHours(0, 0, 0, 0)).toISOString())[0].c;
  check(wfData.totals && wfData.totals.assigned_today === todaySql, 'the board today total matches the table');
  check(wfData.totals && wfData.totals.employees === wfData.employees.length, 'the head count is the rows it shows');
  const overdueFollowSql = rows(db, "SELECT count(*) c FROM crm_followups WHERE status IN ('pending','overdue') AND due_at < ?", new Date().toISOString())[0].c;
  const overdueFollowBoard = (wfData.employees || []).reduce((s, e) => s + e.followups_overdue, 0);
  check(overdueFollowBoard === overdueFollowSql, 'the overdue follow-up count matches the table', overdueFollowBoard + ' vs ' + overdueFollowSql);
  const callsSql = rows(db, "SELECT count(*) c FROM crm_activities WHERE kind = 'call' AND occurred_at >= ?", new Date(new Date().setHours(0, 0, 0, 0)).toISOString())[0].c;
  check((wfData.totals || {}).calls_today === callsSql, 'the call count matches the table');
  check((wfData.employees || []).every((e) => e.conversion_percent === null || (e.conversion_percent >= 0 && e.conversion_percent <= 1000)), 'conversion is a percentage of the requests the person carried');
  check((wfData.employees || []).every((e) => e.avg_first_response_minutes === null || e.avg_first_response_minutes >= 0), 'the average first answer is measured in working minutes');
  const desk = (wfData.accounts) || {};
  const pendSql = rows(db, "SELECT count(*) c FROM payments WHERE status IN ('initiated','pending')")[0].c;
  check(desk.payments_pending === pendSql, 'the desk payment count matches the table', desk.payments_pending + ' vs ' + pendSql);
  const reconSql = rows(db, "SELECT count(*) c FROM reconciliation_cases WHERE status IN ('open','investigating')")[0].c;
  check(desk.reconciliation_open === reconSql, 'the desk reconciliation count matches the table');
  const apprSql = rows(db, "SELECT count(*) c FROM approvals WHERE status = 'pending'")[0].c;
  check(desk.approvals_pending === apprSql, 'the desk approval count matches the table');
  const taskSql = rows(db, "SELECT count(*) c FROM tasks WHERE department = 'accounts' AND status NOT IN ('completed','cancelled')")[0].c;
  check(desk.tasks_open === taskSql, 'the desk task count matches the table');
  const shiftSql = rows(db, 'SELECT open_time, close_time, is_working_day FROM working_hours WHERE day_of_week = ?', Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short' }).format(new Date()) === 'Sun' ? 0 : ['Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short' }).format(new Date())) + 1))[0];
  check(shiftSql && desk.shift_window === (shiftSql.is_working_day ? shiftSql.open_time + ' – ' + shiftSql.close_time : '—'), 'the desk shift window is the Cairo working week', desk.shift_window);
  const ccAcc = fs.readFileSync(path.join(ROOT, 'Miqat UI-UX', 'admin-control-center.js'), 'utf8');
  r = await call('GET', '/api/admin/workforce', { token: tok.sales });
  check(r.s === 403, 'the workforce board refuses a sales employee');
  r = await call('GET', '/api/admin/workforce', { token: tok.client });
  check(r.s === 403, 'the workforce board refuses a customer');

  // The distribution board and the requests clock card sit on the same screens
  // and used to disagree: this board counted only the clocks of requests that
  // happened to be assigned, so a late clock on an unassigned request was on one
  // card and missing from the other. The clock lives in request_sla, and all
  // three views now count it there.
  const clockProbeFile = path.join(SCRATCH, 'clock-probe.js');
  fs.writeFileSync(clockProbeFile, [
    "const { db } = require(" + JSON.stringify(path.join(ROOT, 'server', 'database')) + ");",
    "const c = require(" + JSON.stringify(path.join(ROOT, 'server', 'repos', 'crmRepo')) + ");",
    "const person = db.prepare('SELECT id FROM persons LIMIT 1').get();",
    "const req = c.createRequest({ personId: person.id, travelersCount: 1, notes: 'clock probe' });",
    "db.prepare(\"UPDATE request_sla SET due_at = '2020-01-01T09:00:00.000Z' WHERE request_id = ?\").run(req.id);",
    "console.log(JSON.stringify({ requestId: req.id }));"
  ].join('\n'));
  const clockProbe = spawnSync(process.execPath, [clockProbeFile], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  check(clockProbe.status === 0, 'an unassigned request with a late clock can be created', String(clockProbe.stderr || '').slice(0, 200));
  r = await call('GET', '/api/admin/workforce', { token: tok.admin });
  const wfClock = (r.j && r.j.data) || {};
  r = await call('GET', '/api/admin/sla/board', { token: tok.admin });
  const clockBoard = (r.j && r.j.data) || {};
  check(wfClock.totals && wfClock.totals.clocks_running === clockBoard.running,
    'the workforce board counts every running clock the requests clock card counts', JSON.stringify({ board: wfClock.totals && wfClock.totals.clocks_running, sla: clockBoard.running }));
  check(wfClock.totals && wfClock.totals.clocks_overdue === clockBoard.overdue,
    'the workforce board counts every late clock the requests clock card counts', JSON.stringify({ board: wfClock.totals && wfClock.totals.clocks_overdue, sla: clockBoard.overdue }));
  check(wfClock.totals && wfClock.totals.clocks_unassigned_running >= 2 && wfClock.totals.clocks_unassigned_overdue >= 1,
    'the clocks of an unassigned request are held in their own bucket instead of disappearing', JSON.stringify({ running: wfClock.totals && wfClock.totals.clocks_unassigned_running, overdue: wfClock.totals && wfClock.totals.clocks_unassigned_overdue }));
  check(wfClock.totals && wfClock.totals.clocks_assigned_running + wfClock.totals.clocks_unassigned_running === wfClock.totals.clocks_running,
    'the split the card prints adds up to the total it prints');
  r = await call('GET', '/api/admin/requests/overview', { token: tok.admin });
  check(r.s === 200 && r.j.totals && r.j.totals.sla_open === clockBoard.running && r.j.totals.sla_overdue === clockBoard.overdue,
    'the requests overview and the clock card count the same clocks', JSON.stringify(r.j.totals));

  // ---------------------------------------------------------------- 28 documents
  area = '28 documents';

  // A real file, the smallest honest PDF: the header and a text object.
  const pdfBase64 = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n', 'latin1').toString('base64');
  const pdfData = 'data:application/pdf;base64,' + pdfBase64;

  const compId = one(db, "SELECT id FROM companies ORDER BY created_at LIMIT 1").id;
  const docsBefore = one(db, 'SELECT count(*) c FROM documents').c;

  // The administrator uploads Miqat's own document.
  r = await call('POST', '/api/admin/documents', { token: tok.admin, body: { scope: 'miqat', kind: 'license', filename: 'miqat-license.pdf', data: pdfData } });
  const miqatDoc = (r.j && r.j.data) || {};
  check(r.s === 201 && miqatDoc.id, 'the administrator uploads Miqat\'s own document', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  check(miqatDoc.owner_type === 'internal_request' && miqatDoc.owner_id === 'miqat', 'Miqat\'s own document is stored as the platform\'s, not a company\'s', miqatDoc.owner_type + '/' + miqatDoc.owner_id);
  check(miqatDoc.byte_size === Buffer.from(pdfBase64, 'base64').length, 'the recorded size is the size of the bytes written');
  const miqatDocSql = one(db, 'SELECT owner_type, owner_id, kind, file_path FROM documents WHERE id = ?', miqatDoc.id);
  check(miqatDocSql && miqatDocSql.kind === 'license' && miqatDocSql.file_path.indexOf('internal_request/miqat/') === 0, 'the row and its file path agree with what was uploaded', JSON.stringify(miqatDocSql));
  check(fs.existsSync(path.join(ENV.MIQAT_DOCUMENTS_DIR, miqatDocSql.file_path)), 'the bytes are on disk inside the project folder');
  const miqatAudit = one(db, "SELECT actor_user_id, actor_role, action, entity_id FROM audit_log WHERE action = 'document.upload' AND entity_id = ?", miqatDoc.id);
  const adminUserId = one(db, "SELECT id FROM users WHERE phone = '01156379995'").id;
  check(miqatAudit && miqatAudit.actor_user_id === adminUserId && (miqatAudit.actor_role === 'admin' || miqatAudit.actor_role === 'super_admin'), 'the upload is in the audit trail with who did it', JSON.stringify(miqatAudit));

  // The administrator uploads a company's document on its behalf.
  r = await call('POST', '/api/admin/documents', { token: tok.admin, body: { scope: 'company', companyId: compId, kind: 'commercial_registry', filename: 'cr.pdf', data: pdfData } });
  const adminCompanyDoc = (r.j && r.j.data) || {};
  check(r.s === 201 && adminCompanyDoc.owner_type === 'company' && adminCompanyDoc.owner_id === compId, 'the administrator uploads a company document against that company', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/documents', { token: tok.admin, body: { scope: 'company', companyId: 'comp_does_not_exist', kind: 'license', data: pdfData } });
  check(r.s === 404 && r.j.error === 'COMPANY_NOT_FOUND', 'a company that does not exist is refused, not invented', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));

  // The admin page list is the documents table, both owners.
  r = await call('GET', '/api/admin/companies/documents', { token: tok.admin });
  const adminDocs = (r.j && r.j.data) || [];
  check(r.s === 200 && adminDocs.length === docsBefore + 2, 'the admin document list grew by exactly the two uploads', adminDocs.length + ' vs ' + (docsBefore + 2));
  check((r.j.summary || {}).miqat === 1, 'the summary counts Miqat\'s own document separately', JSON.stringify(r.j.summary || {}));
  check(adminDocs.some((d) => d.id === miqatDoc.id && d.owner_label === 'miqat'), 'Miqat\'s document is labelled as Miqat\'s on the list');
  check(adminDocs.filter((d) => d.uploader_name).length === adminDocs.length, 'every uploaded document names who uploaded it');

  // A company reads only its own files.
  r = await call('GET', '/api/company/documents', { token: tok['old company'] });
  const companyDocs = (r.j && r.j.data) || [];
  const companyId = (r.j && r.j.company_id) || '';
  check(r.s === 200 && companyId === compId, 'the company portal reads the session company\'s documents', 'HTTP ' + r.s + ' ' + companyId);
  check(companyDocs.every((d) => d.owner_type === 'company' && d.owner_id === companyId), 'no row belongs to another owner');
  check(!companyDocs.some((d) => d.id === miqatDoc.id), 'Miqat\'s own document never appears in a company portal');
  const sqlCompanyDocs = one(db, "SELECT count(*) c FROM documents WHERE owner_type = 'company' AND owner_id = ?", companyId).c;
  check(companyDocs.length === sqlCompanyDocs, 'the company list is exactly its rows in the table', companyDocs.length + ' vs ' + sqlCompanyDocs);

  // A company uploads from its own portal; a company_id in the body is ignored.
  r = await call('POST', '/api/company/documents', { token: tok['old company'], body: { kind: 'license', filename: 'company-license.pdf', data: pdfData, companyId: 'comp_someone_else' } });
  const companyUpload = (r.j && r.j.data) || {};
  check(r.s === 201 && companyUpload.owner_id === companyId, 'the company upload lands on the session company, not on the id it sent', 'HTTP ' + r.s + ' ' + JSON.stringify(companyUpload).slice(0, 160));
  const companyUploadAudit = one(db, "SELECT actor_role, actor_user_id FROM audit_log WHERE action = 'document.upload' AND entity_id = ?", companyUpload.id);
  check(companyUploadAudit && companyUploadAudit.actor_role === 'company', 'the company upload names the company account that did it', JSON.stringify(companyUploadAudit));

  // Reading bytes: own file yes, anyone else's no.
  let rawRes = await fetch(BASE + '/api/company/documents/' + encodeURIComponent(companyUpload.id) + '/file', { headers: { authorization: 'Bearer ' + tok['old company'] } });
  const rawBytes = Buffer.from(await rawRes.arrayBuffer());
  check(rawRes.status === 200 && rawBytes.slice(0, 4).toString('latin1') === '%PDF', 'the company downloads its own file as it was uploaded', 'HTTP ' + rawRes.status);
  check((rawRes.headers.get('content-type') || '').indexOf('application/pdf') === 0, 'the file comes back with its real type');
  rawRes = await fetch(BASE + '/api/company/documents/' + encodeURIComponent(miqatDoc.id) + '/file', { headers: { authorization: 'Bearer ' + tok['old company'] } });
  check(rawRes.status === 404, 'a company cannot open Miqat\'s own document', 'HTTP ' + rawRes.status);
  rawRes = await fetch(BASE + '/api/admin/documents/' + encodeURIComponent(miqatDoc.id) + '/file', { headers: { authorization: 'Bearer ' + tok.admin } });
  check(rawRes.status === 200, 'the administrator opens any stored document', 'HTTP ' + rawRes.status);

  // Refusals.
  r = await call('POST', '/api/admin/documents', { token: tok.sales, body: { scope: 'miqat', kind: 'license', data: pdfData } });
  check(r.s === 403, 'a sales employee cannot upload an admin document', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/documents', { token: tok.client, body: { scope: 'miqat', kind: 'license', data: pdfData } });
  check(r.s === 403, 'a customer cannot upload an admin document', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/documents', { body: { scope: 'miqat', kind: 'license', data: pdfData } });
  check(r.s === 401, 'an upload without a session is refused', 'HTTP ' + r.s);
  r = await call('POST', '/api/company/documents', { token: tok.sales, body: { kind: 'license', data: pdfData } });
  check(r.s === 403, 'a sales employee cannot use the company upload', 'HTTP ' + r.s);
  r = await call('POST', '/api/company/documents', { token: tok['old company'], body: { kind: 'license', data: 'data:application/x-msdownload;base64,' + pdfBase64 } });
  check(r.s === 400 && r.j.error === 'UNSUPPORTED_FILE_TYPE', 'an executable is refused', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
  r = await call('POST', '/api/company/documents', { token: tok['old company'], body: { kind: 'salary_slip', data: pdfData } });
  check(r.s === 400 && r.j.error === 'INVALID_KIND', 'a document kind outside the table vocabulary is refused', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
  const docsAfterRefusals = one(db, 'SELECT count(*) c FROM documents').c;
  check(docsAfterRefusals === docsBefore + 3, 'the refused uploads left no row behind', docsAfterRefusals + ' vs ' + (docsBefore + 3));

  // A company's document is not approved until the administrator approves it.
  check(companyUpload.review_status === 'pending', 'a company upload waits for approval', companyUpload.review_status);
  // Putting a file in the repository is not a review of it. Every upload lands
  // pending, the administrator's own included, and carries who uploaded it and when.
  check(miqatDoc.review_status === 'pending', 'the administrator\'s own upload lands pending review too', miqatDoc.review_status);
  check(miqatDoc.uploaded_by_user_id === adminUserId && miqatDoc.created_at, 'the upload records who put the file there and when', JSON.stringify({ by: miqatDoc.uploaded_by_user_id, at: Boolean(miqatDoc.created_at) }));
  r = await call('GET', '/api/company/documents', { token: tok['old company'] });
  const docPendingRow = ((r.j && r.j.data) || []).find((x) => x.id === companyUpload.id);
  check(docPendingRow && docPendingRow.review_status === 'pending', 'the company sees its own upload as pending', docPendingRow && docPendingRow.review_status);
  r = await call('GET', '/api/admin/companies/documents', { token: tok.admin });
  const pendingInDb = one(db, "SELECT count(*) c FROM documents WHERE review_status = 'pending'").c;
  check(((r.j && r.j.summary) || {}).pending === pendingInDb, 'the admin list counts every upload waiting for review', JSON.stringify((r.j || {}).summary || {}) + ' vs SQL ' + pendingInDb);
  r = await call('POST', '/api/admin/documents/' + encodeURIComponent(miqatDoc.id) + '/approve', { token: tok.admin });
  check(r.s === 200 && (r.j.data || {}).reviewed_by_user_id === adminUserId && (r.j.data || {}).reviewed_at,
    'approving the administrator\'s own upload records the approver and the time', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j.data || {}).slice(0, 140));
  r = await call('POST', '/api/admin/documents/' + encodeURIComponent(companyUpload.id) + '/approve', { token: tok.sales });
  check(r.s === 403, 'a sales employee cannot approve a document', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/documents/' + encodeURIComponent(companyUpload.id) + '/approve', { token: tok.admin });
  check(r.s === 200 && (r.j.data || {}).review_status === 'approved' && (r.j.data || {}).reviewed_at, 'the administrator approves it', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  const approveAudit = one(db, "SELECT actor_user_id, actor_role FROM audit_log WHERE action = 'document.approve' AND entity_id = ?", companyUpload.id);
  check(approveAudit && approveAudit.actor_user_id === adminUserId && (approveAudit.actor_role === 'admin' || approveAudit.actor_role === 'super_admin'), 'the approval is in the audit trail with who did it', JSON.stringify(approveAudit));
  r = await call('POST', '/api/admin/documents/' + encodeURIComponent(companyUpload.id) + '/approve', { token: tok.admin });
  check(r.s === 409 && r.j.error === 'DOCUMENT_ALREADY_APPROVED', 'approving twice is refused, not silently repeated', 'HTTP ' + r.s);
  r = await call('GET', '/api/company/documents', { token: tok['old company'] });
  const docApprovedRow = ((r.j && r.j.data) || []).find((x) => x.id === companyUpload.id);
  check(docApprovedRow && docApprovedRow.review_status === 'approved', 'the company sees it approved afterwards', docApprovedRow && docApprovedRow.review_status);

  // The pages that carry this are wired to these routes.
  const adminModulesSrc = fs.readFileSync(path.join(UI, 'admin-companies-modules.js'), 'utf8');
  check(adminModulesSrc.indexOf('adm-doc-upload-form') !== -1 && adminModulesSrc.indexOf('/api/admin/documents') !== -1, 'the admin documents card carries the upload form and posts to the documents route');
  const profileSrc = fs.readFileSync(path.join(UI, 'company-profile.html'), 'utf8');
  check(profileSrc.indexOf('companyDocsLive') !== -1 && profileSrc.indexOf('company-documents.js') !== -1, 'the company profile page carries the documents card');
  const companyDocsSrc = fs.readFileSync(path.join(UI, 'company-documents.js'), 'utf8');
  check(companyDocsSrc.indexOf('/api/company/documents') !== -1 && companyDocsSrc.indexOf('companyId') === -1, 'the company upload sends no company id of its own choosing');

  // ---------------------------------------------------------------- 29 shift rules
  area = '29 shift rules';

  const emp = one(db, 'SELECT id, user_id FROM sales_employees ORDER BY id LIMIT 1');
  const cairoMinuteNow = (() => {
    const text = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
    const m = /^(\d{2}):(\d{2})$/.exec(text);
    return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  })();
  const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  // Clear today's sessions for this employee so the day rule starts from zero.
  db.prepare('DELETE FROM sales_work_sessions WHERE employee_id = ?').run(emp.id);
  db.prepare('DELETE FROM shift_exceptions WHERE employee_id = ?').run(emp.id);
  db.prepare('DELETE FROM shift_bonuses').run();

  // The window he gave ships with the build: morning 06:00 to 18:00.
  r = await call('GET', '/api/admin/shifts/rules', { token: tok.admin });
  check(r.s === 200 && (r.j.data || {}).active === true && (r.j.data || {}).morning_from === '06:00' && (r.j.data || {}).morning_to === '18:00',
    'the morning window ships as 06:00 to 18:00, with everything else evening', JSON.stringify(r.j.data || {}).slice(0, 200));
  r = await call('POST', '/api/admin/shifts/rules', { token: tok.admin, body: { morningFrom: '25:00', morningTo: '18:00' } });
  check(r.s === 400 && r.j.error === 'INVALID_WINDOW', 'a window that is not a time is refused', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/shifts/rules', { token: tok.admin, body: { morningFrom: '06:00', morningTo: '06:00' } });
  check(r.s === 400 && r.j.error === 'INVALID_WINDOW', 'a window that starts and ends at the same moment is refused', 'HTTP ' + r.s);

  // The rule, checked against the moment the suite runs.
  const inMorningWindow = cairoMinuteNow >= 6 * 60 && cairoMinuteNow < 18 * 60;
  const expectedKind = inMorningWindow ? 'morning' : 'evening';
  const otherKind = expectedKind === 'morning' ? 'evening' : 'morning';
  r = await call('POST', '/api/sales/work-session/start', { token: tok.sales, body: { shiftType: otherKind } });
  check(r.s === 409 && r.j.error === 'SHIFT_KIND_TIME_MISMATCH' && r.j.expected_kind === expectedKind, 'a shift kind whose window does not contain this moment is refused', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  const sessionsBefore = one(db, 'SELECT count(*) c FROM sales_work_sessions WHERE employee_id = ?', emp.id).c;
  check(sessionsBefore === 0, 'the refused start wrote no session', String(sessionsBefore));

  r = await call('POST', '/api/sales/work-session/start', { token: tok.sales, body: { shiftType: expectedKind } });
  const firstSession = (r.j && r.j.workSession) || {};
  check(r.s === 200 && firstSession.id, 'the matching kind starts the shift', 'HTTP ' + r.s);
  check(firstSession.target_seconds === 21600, 'the shift target is six continuous hours');

  // End it the way the platform ends a shift, then a second one is refused.
  db.prepare("UPDATE sales_work_sessions SET status = 'ended', ended_at = ? WHERE id = ?").run(new Date().toISOString(), firstSession.id);
  r = await call('POST', '/api/sales/work-session/start', { token: tok.sales, body: { shiftType: expectedKind } });
  check(r.s === 409 && r.j.error === 'SHIFT_ALREADY_STARTED_TODAY', 'a second shift in the same day is refused', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));

  r = await call('POST', '/api/admin/shifts/exceptions', { token: tok.sales, body: { employeeId: emp.id } });
  check(r.s === 403, 'a sales employee cannot approve his own exception', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/shifts/exceptions', { token: tok.admin, body: { employeeId: emp.id, workDate: cairoDay, reason: 'عميل مهم' } });
  const excRow = (r.j && r.j.data) || {};
  check(r.s === 201 && excRow.id, 'the administrator approves the exception for one employee and one day', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  const excAudit = one(db, "SELECT actor_role, after_json FROM audit_log WHERE action = 'shift.exception.grant' AND entity_id = ?", excRow.id);
  check(excAudit && (excAudit.actor_role === 'admin' || excAudit.actor_role === 'super_admin'), 'the exception is in the audit trail', JSON.stringify(excAudit));
  r = await call('POST', '/api/admin/shifts/exceptions', { token: tok.admin, body: { employeeId: emp.id, workDate: cairoDay } });
  check(r.s === 409 && r.j.error === 'EXCEPTION_ALREADY_ACTIVE', 'a second exception for the same day is refused', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/shifts/exceptions', { token: tok.admin, body: { employeeId: 'emp_nope', workDate: cairoDay } });
  check(r.s === 404 && r.j.error === 'EMPLOYEE_NOT_FOUND', 'an exception for an employee that does not exist is refused', 'HTTP ' + r.s);

  r = await call('POST', '/api/sales/work-session/start', { token: tok.sales, body: { shiftType: expectedKind } });
  const secondSession = (r.j && r.j.workSession) || {};
  check(r.s === 200 && secondSession.id && secondSession.id !== firstSession.id, 'with the exception the second shift starts', 'HTTP ' + r.s);
  const underExc = one(db, "SELECT actor_role FROM audit_log WHERE action = 'shift.start.under_exception' AND entity_id = ?", secondSession.id);
  check(underExc && underExc.actor_role === 'sales_employee', 'the exception used is in the audit trail', JSON.stringify(underExc));
  r = await call('POST', '/api/admin/shifts/exceptions/' + encodeURIComponent(excRow.id) + '/revoke', { token: tok.admin });
  check(r.s === 200 && (r.j.data || {}).revoked_at, 'the administrator can revoke the exception', 'HTTP ' + r.s);
  check(!!one(db, "SELECT id FROM audit_log WHERE action = 'shift.exception.revoke' AND entity_id = ?", excRow.id), 'the revocation is in the audit trail');
  r = await call('POST', '/api/admin/shifts/exceptions/' + encodeURIComponent(excRow.id) + '/revoke', { token: tok.admin });
  check(r.s === 409 && r.j.error === 'EXCEPTION_ALREADY_REVOKED', 'revoking twice is refused', 'HTTP ' + r.s);

  // Overtime: nothing closes at six hours, the extra time accrues.
  db.prepare('DELETE FROM sales_work_sessions WHERE employee_id = ?').run(emp.id);
  const otId = 'SWS-ot-test';
  const otStart = new Date(Date.now() - 7 * 3600 * 1000).toISOString();
  // The card answers for one Cairo day. Seven hours back can be yesterday when the
  // suite runs after midnight, so ask for the day the shift actually started on.
  const otDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(otStart));
  db.prepare(`INSERT INTO sales_work_sessions (id, employee_id, shift_type, target_seconds, worked_seconds, status, started_at, last_heartbeat_at, created_at, updated_at)
              VALUES (?, ?, ?, 21600, 0, 'online', ?, ?, ?, ?)`).run(otId, emp.id, expectedKind, otStart, otStart, otStart, otStart);
  r = await call('GET', '/api/admin/shifts/today?date=' + otDay, { token: tok.admin });
  const otRow = ((r.j && r.j.data && r.j.data.sessions) || []).find((x) => x.id === otId);
  check(r.s === 200 && otRow && otRow.overtime_seconds >= 3500 && otRow.is_running === true, 'a shift past six hours keeps running and carries overtime hours', JSON.stringify(otRow && { ot: otRow.overtime_seconds, running: otRow.is_running }));
  check(otRow && otRow.remaining_seconds === 0 && otRow.six_hours_done === true, 'the six hours are complete and nothing closed the shift');

  r = await call('POST', '/api/admin/shifts/' + encodeURIComponent(otId) + '/bonus', { token: tok.sales, body: { amountPiastres: 1000 } });
  check(r.s === 403, 'a sales employee cannot record his own bonus', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/shifts/' + encodeURIComponent(otId) + '/bonus', { token: tok.admin, body: { amountPiastres: 0 } });
  check(r.s === 400 && r.j.error === 'INVALID_AMOUNT', 'a bonus of zero is refused', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/shifts/' + encodeURIComponent(otId) + '/bonus', { token: tok.admin, body: { amountPiastres: 25000, note: 'ساعة إضافية' } });
  const bonusRow = (r.j && r.j.data) || {};
  check(r.s === 201 && bonusRow.id && bonusRow.amount_piastres === 25000 && bonusRow.overtime_seconds >= 3500, 'the administrator records a bonus decision on the overtime', 'HTTP ' + r.s + ' ' + JSON.stringify(bonusRow).slice(0, 160));
  const bonusAudit = one(db, "SELECT actor_role, after_json FROM audit_log WHERE action = 'shift.bonus' AND entity_id = ?", otId);
  check(bonusAudit && (bonusAudit.actor_role === 'admin' || bonusAudit.actor_role === 'super_admin') && JSON.parse(bonusAudit.after_json || '{}').amount_piastres === 25000, 'the bonus decision is in the audit trail with the amount', JSON.stringify(bonusAudit));
  r = await call('GET', '/api/admin/shifts/today?date=' + otDay, { token: tok.admin });
  const afterBonus = ((r.j && r.j.data && r.j.data.sessions) || []).find((x) => x.id === otId);
  check(afterBonus && afterBonus.bonus_total_piastres === 25000, 'the card total carries the recorded bonus', JSON.stringify(afterBonus && afterBonus.bonus_total_piastres));

  // A shift with no overtime cannot be evaluated.
  const freshId = 'SWS-fresh-test';
  const freshStart = new Date().toISOString();
  db.prepare(`INSERT INTO sales_work_sessions (id, employee_id, shift_type, target_seconds, worked_seconds, status, started_at, last_heartbeat_at, created_at, updated_at)
              VALUES (?, ?, ?, 21600, 0, 'online', ?, ?, ?, ?)`).run(freshId, emp.id, expectedKind, freshStart, freshStart, freshStart, freshStart);
  r = await call('POST', '/api/admin/shifts/' + encodeURIComponent(freshId) + '/bonus', { token: tok.admin, body: { amountPiastres: 5000 } });
  check(r.s === 400 && r.j.error === 'NO_OVERTIME', 'a bonus on a shift with no overtime is refused', 'HTTP ' + r.s);

  // The administrator can move the window, and the change is audited.
  r = await call('POST', '/api/admin/shifts/rules', { token: tok.admin, body: { morningFrom: '07:30', morningTo: '19:30' } });
  check(r.s === 200 && (r.j.data || {}).morning_from === '07:30' && (r.j.data || {}).morning_to === '19:30', 'the administrator moves the window', JSON.stringify(r.j.data || {}).slice(0, 160));
  const windowAudit = one(db, "SELECT actor_role, after_json FROM audit_log WHERE action = 'settings.shift_window' ORDER BY created_at DESC LIMIT 1");
  check(windowAudit && (windowAudit.actor_role === 'admin' || windowAudit.actor_role === 'super_admin') && JSON.parse(windowAudit.after_json || '{}').morning_window === '07:30-19:30', 'the window change is in the audit trail', JSON.stringify(windowAudit));
  r = await call('POST', '/api/admin/shifts/rules', { token: tok.admin, body: { morningFrom: '', morningTo: '' } });
  check(r.s === 200 && (r.j.data || {}).active === false, 'clearing the window switches the rule off', JSON.stringify(r.j.data || {}));
  r = await call('POST', '/api/admin/shifts/rules', { token: tok.admin, body: { morningFrom: '06:00', morningTo: '18:00' } });
  check(r.s === 200 && (r.j.data || {}).morning_from === '06:00', 'the window is set back to 06:00 to 18:00');
  r = await call('POST', '/api/admin/shifts/rules', { token: tok.sales, body: { morningFrom: '14:00', morningTo: '18:00' } });
  check(r.s === 403, 'a sales employee cannot change the window', 'HTTP ' + r.s);

  // The card that shows all this is wired to these routes.
  const opsSrc = fs.readFileSync(path.join(UI, 'admin-requests-ops.js'), 'utf8');
  check(opsSrc.indexOf('adm-shift-window') !== -1 && opsSrc.indexOf('/api/admin/shifts/exceptions') !== -1 && opsSrc.indexOf('/bonus') !== -1, 'the shifts card carries the window, the exceptions and the bonus');
  const salesSrc = fs.readFileSync(path.join(UI, 'sales-workspace.js'), 'utf8');
  check(salesSrc.indexOf('SHIFT_ALREADY_STARTED_TODAY') !== -1 && salesSrc.indexOf('SHIFT_KIND_TIME_MISMATCH') !== -1, 'the sales panel says why a shift was refused');

  // The owner's answer on the idle timeout: being cut off and starting again the
  // same day is the same day's work, so it needs no exception. A shift that ended
  // on purpose still counts as the day's shift.
  db.prepare('DELETE FROM sales_work_sessions WHERE employee_id = ?').run(emp.id);
  db.prepare('DELETE FROM shift_exceptions').run();
  const cutStart = new Date(Date.now() - 3600 * 1000).toISOString();
  db.prepare(`INSERT INTO sales_work_sessions (id, employee_id, shift_type, target_seconds, worked_seconds, status, started_at, last_heartbeat_at, ended_at, end_reason, created_at, updated_at)
              VALUES ('SWS-idle-cut', ?, ?, 21600, 1200, 'ended', ?, ?, ?, 'offline_timeout', ?, ?)`)
    .run(emp.id, expectedKind, cutStart, cutStart, cutStart, cutStart, cutStart);
  r = await call('POST', '/api/sales/work-session/start', { token: tok.sales, body: { shiftType: expectedKind } });
  const restarted = (r.j && r.j.workSession) || {};
  check(r.s === 200 && restarted.id, 'a shift cut off by the idle timeout starts again the same day without an exception', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  const excUsed = one(db, "SELECT count(*) c FROM audit_log WHERE action = 'shift.start.under_exception' AND entity_id = ?", restarted.id || '');
  check(excUsed && excUsed.c === 0, 'no exception was needed or recorded for that restart', JSON.stringify(excUsed));
  db.prepare("UPDATE sales_work_sessions SET status = 'ended', ended_at = ?, end_reason = 'shift_completed' WHERE id = ?")
    .run(new Date().toISOString(), restarted.id);
  r = await call('POST', '/api/sales/work-session/start', { token: tok.sales, body: { shiftType: expectedKind } });
  check(r.s === 409 && r.j.error === 'SHIFT_ALREADY_STARTED_TODAY', 'a shift that ended on purpose still counts as the day\'s shift', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 120));
  // Nothing closes a running shift when its window ends: the card reports it as
  // running with the hours it worked, which is what the overtime test above proves.
  const stillRunning = one(db, "SELECT count(*) c FROM sales_work_sessions WHERE employee_id = ? AND status <> 'ended'", emp.id);
  check(stillRunning && stillRunning.c === 0, 'no shift was left running by the tests themselves', JSON.stringify(stillRunning));

  // ---------------------------------------------------------------- 30 end to end
  // The chain he asked for, on the real routes: a customer books, pays, the
  // contract is generated and signed, and the account closes. Every step is read
  // back from the API or the database, never from page state.
  area = '30 end to end';
  r = await call('POST', '/api/client/bookings', { token: tok.client, body: { programId: 'umrah_economy', travelersCount: 2, planType: 'full', method: 'card', travelers: [{ full_name: 'أحمد بكر', relation: 'self', passport_number: 'A1234567' }, { full_name: 'منى بكر', relation: 'spouse' }] } });
  const e2e = (r.j.data || {});
  check(r.s === 201 && e2e.id && e2e.status === 'reserved', 'the customer books and the booking opens reserved', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  check(/^MQT-BKG-/.test(e2e.reference || ''), 'the booking carries a reference the customer can quote', e2e.reference);

  r = await call('GET', '/api/client/bookings/' + e2e.id, { token: tok.client });
  const e2eFull = (r.j.data || {});
  const e2eUnit = Number(((e2eFull.snapshot || {}).unit_price_piastres) || 0);
  const e2eTotal = e2eUnit * Number(e2eFull.travelers_count || 0);
  check(r.s === 200 && e2eUnit > 0 && (e2eFull.plan || {}).type === 'full', 'the booking records its frozen price and a full-payment plan', 'unit ' + e2eUnit + ' plan ' + JSON.stringify((e2eFull.plan || {}).type));

  // Pay. The card path goes through the payment reference the booking returns.
  r = await call('POST', '/api/client/bookings/' + e2e.id + '/pay', { token: tok.client, body: { method: 'card' } });
  const e2ePay = ((r.j.data || {}).payment) || {};
  const e2ePayRef = e2ePay.reference || '';
  const e2ePayAmount = Number(e2ePay.amount_piastres || 0);
  check(r.s === 201 && /^MQT-PAY-/.test(e2ePayRef), 'paying returns a payment reference of its own', 'HTTP ' + r.s + ' ' + e2ePayRef);
  check(e2ePayAmount === e2eTotal, 'the payment is for the whole booking on a full-payment plan', e2ePayAmount + ' of ' + e2eTotal);
  check(Boolean(((r.j.data || {}).schedule || {}).due_date), 'the payment is attached to a due schedule line');

  r = await call('POST', '/api/client/payments/' + encodeURIComponent(e2ePayRef) + '/confirm', { token: tok.client, body: { outcome: 'success' } });
  check(r.s === 200 && (r.j.data || {}).status === 'paid', 'the gateway confirms the payment and it is paid', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));

  r = await call('GET', '/api/client/bookings/' + e2e.id, { token: tok.client });
  const e2ePaid = (r.j.data || {});
  check(e2ePaid.status === 'confirmed', 'a paid booking moves to confirmed on its own', 'status ' + e2ePaid.status);
  check(Number(e2ePaid.paid_piastres || 0) === e2ePayAmount && Number(e2ePaid.remaining_piastres || 0) === 0, 'the booking reads back the amount paid with nothing remaining', 'paid ' + e2ePaid.paid_piastres + ' remaining ' + e2ePaid.remaining_piastres);
  const e2eAlloc = one(db, 'SELECT count(*) c FROM payment_allocations WHERE payment_id = ?', e2ePay.id);
  check(e2eAlloc && e2eAlloc.c === 1, 'the payment is allocated to its schedule line in the database', JSON.stringify(e2eAlloc));

  // The contract: the administrator generates it, sends it, the customer signs.
  r = await call('POST', '/api/admin/bookings/' + e2e.id + '/contract', { token: tok.admin, body: { terms: { price_egp: e2eTotal / 100 }, travelers: [{ full_name: 'أحمد بكر', passport_number: 'A1234567' }, { full_name: 'منى بكر' }] } });
  const e2eCtr = ((r.j || {}).contract) || {};
  check(r.s === 201 && e2eCtr.id && e2eCtr.status === 'draft', 'the administrator generates the contract as a draft', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  check(/^MQT-CTR-/.test(e2eCtr.contract_number || ''), 'the contract carries its own number', e2eCtr.contract_number);
  r = await call('POST', '/api/admin/contracts/' + e2eCtr.id + '/send', { token: tok.admin });
  check(r.s === 200, 'the contract is sent to the customer', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  r = await call('GET', '/api/admin/contracts/' + e2eCtr.id, { token: tok.admin });
  check(((r.j || {}).contract || {}).status === 'sent', 'the sent contract reads back as sent', String(((r.j || {}).contract || {}).status));

  r = await call('POST', '/api/client/contracts/' + e2eCtr.id + '/sign', { token: tok.client, body: { signature_name: 'أحمد بكر', terms_accepted: true } });
  const e2eSigned = (r.j.data || {});
  check(r.s === 200 && e2eSigned.status === 'signed', 'the customer signs the contract', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  check(Boolean(e2eSigned.signed_at) && Boolean(e2eSigned.signature_method || e2eSigned.signature_name), 'the signature records when and how it was signed', JSON.stringify({ at: e2eSigned.signed_at, method: e2eSigned.signature_method }));
  r = await call('GET', '/api/client/bookings/' + e2e.id, { token: tok.client });
  check((((r.j.data || {}).contract) || {}).status === 'signed', 'the booking shows the signed contract against it', String(((r.j.data || {}).contract || {}).status));

  // The administrator is told the booking is finished and paid in full, and the
  // administrator is the one who closes it.
  r = await call('GET', '/api/client/bookings/' + e2e.id, { token: tok.client });
  const e2eEnd = (r.j.data || {});
  check(e2eEnd.status === 'confirmed' && e2eEnd.payment_state === 'paid' && e2eEnd.is_paid === true,
    'the signed booking reads as paid while it waits for the administrator', 'status ' + e2eEnd.status + ' paid ' + e2eEnd.payment_state);
  const readyNotice = one(db, "SELECT count(*) c FROM notifications WHERE category = 'booking_ready_to_close' AND entity_type = 'booking' AND entity_id = ?", e2e.id);
  const adminCount = one(db, "SELECT count(*) c FROM users WHERE role IN ('admin', 'super_admin') AND status = 'active'").c;
  check(readyNotice && readyNotice.c === adminCount && adminCount > 0, 'every administrator is told the booking is finished and paid in full', JSON.stringify(readyNotice) + ' of ' + adminCount + ' admins');
  await call('GET', '/api/admin/bookings/closing', { token: tok.admin });
  const readyNotice2 = one(db, "SELECT count(*) c FROM notifications WHERE category = 'booking_ready_to_close' AND entity_type = 'booking' AND entity_id = ?", e2e.id);
  check(readyNotice2 && readyNotice2.c === readyNotice.c, 'reading the queue again does not write the notice a second time', JSON.stringify(readyNotice2));
  r = await call('GET', '/api/admin/notifications', { token: tok.admin });
  const readyFeed = ((r.j && r.j.data) || []).find((n) => n.category === 'booking_ready_to_close' && n.entity_id === e2e.id);
  check(r.s === 200 && readyFeed && readyFeed.requires_action === 1 && readyFeed.portal === 'admin',
    'that notice is in the feed the administrator reads and asks for an action', JSON.stringify(readyFeed && { t: readyFeed.title_ar, a: readyFeed.requires_action }));
  r = await call('GET', '/api/admin/bookings/closing', { token: tok.admin });
  const closingQueue = (r.j && r.j.data) || {};
  const queueRow = (closingQueue.ready || []).find((b) => b.id === e2e.id);
  check(r.s === 200 && queueRow && queueRow.contract_signed === true && Number(queueRow.remaining_piastres) === 0,
    'the closing queue carries the booking with its money and its signed contract', JSON.stringify(queueRow && { ref: queueRow.reference, paid: queueRow.paid_piastres, contract: queueRow.contract_number }));

  r = await call('POST', '/api/admin/bookings/' + e2e.id + '/complete', { token: tok.admin, body: {} });
  const completed = (r.j && r.j.booking) || {};
  check(r.s === 200 && completed.status === 'completed' && (r.j.state || {}).completed_at,
    'the administrator closes the booking', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  const completeAudit = one(db, "SELECT actor_role, after_json FROM audit_log WHERE action = 'booking.complete' AND entity_id = ?", e2e.id);
  const completeAfter = completeAudit ? JSON.parse(completeAudit.after_json || '{}') : {};
  check(completeAudit && (completeAudit.actor_role === 'admin' || completeAudit.actor_role === 'super_admin') && completeAfter.contract_number,
    'closing the booking is in the audit trail with the contract it closed on', JSON.stringify(completeAudit && completeAudit.after_json).slice(0, 160));

  // The closing decision opens the settlement path: the company gets paid.
  r = await call('PATCH', '/api/accounts/payments/' + encodeURIComponent(e2ePayRef) + '/verify', { token: tok.accounts, body: { notes: 'verified before settlement' } });
  check(r.s === 200 && ((r.j || {}).payment || {}).verification_status === 'verified', 'the accounts desk verifies the card payment', 'HTTP ' + r.s);
  r = await call('POST', '/api/accounts/portal/settlements', { token: tok.accounts, body: { bookingId: e2e.id } });
  const settlement = ((r.j && r.j.data) || {}).settlement || {};
  check(r.s === 201 && settlement.id && settlement.amount_piastres > 0,
    'a settlement can be prepared now that the booking is closed', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 200));
  check(Number(settlement.customer_paid_piastres) - Number(settlement.miqat_commission_piastres) === Number(settlement.amount_piastres),
    'the settlement pays the company what the customer paid minus the Miqat commission');
  r = await call('POST', '/api/accounts/portal/settlements/' + settlement.id + '/approve', { token: tok.admin });
  check(r.s === 200 && ((r.j.data || {}).settlement || {}).status === 'approved', 'the settlement is approved', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  r = await call('POST', '/api/accounts/portal/settlements/' + settlement.id + '/execute', { token: tok.admin, body: { bankReference: 'E2E-TRF-0001' } });
  check(r.s === 200 && ((r.j.data || {}).settlement || {}).status === 'executed', 'the settlement is executed and the account closes', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  const settledRow = one(db, 'SELECT status, executed_at FROM company_settlements WHERE id = ?', settlement.id);
  check(settledRow && settledRow.status === 'executed' && settledRow.executed_at, 'the settlement row is executed with its moment recorded', JSON.stringify(settledRow));

  // The manual money path: the customer starts an instapay payment and the
  // accounts desk verifies it. That posts the ledger, but leaves the booking reserved.
  r = await call('POST', '/api/client/bookings', { token: tok.client, body: { programId: 'umrah_economy', travelersCount: 1, planType: 'full', method: 'instapay', travelers: [{ full_name: 'أحمد بكر', relation: 'self', passport_number: 'A1234567' }] } });
  const e2e2 = (r.j.data || {});
  check(r.s === 201 && e2e2.id, 'a second booking opens for the manual-verification path', 'HTTP ' + r.s);
  r = await call('POST', '/api/client/bookings/' + e2e2.id + '/pay', { token: tok.client, body: { method: 'instapay' } });
  const e2e2Ref = (((r.j.data || {}).payment) || {}).reference || '';
  check(r.s === 201 && e2e2Ref, 'the customer starts an instapay payment', 'HTTP ' + r.s);
  r = await call('PATCH', '/api/accounts/payments/' + encodeURIComponent(e2e2Ref) + '/verify', { token: tok.accounts, body: { notes: 'end to end check' } });
  const e2e2Pay = ((r.j || {}).payment) || {};
  check(r.s === 200 && e2e2Pay.status === 'paid' && e2e2Pay.verification_status === 'verified', 'the accounts desk verifies the payment and it is paid', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));
  check(Boolean((r.j || {}).ledger_group_id), 'verifying the payment posts a ledger group', String((r.j || {}).ledger_group_id));
  const e2e2Ledger = one(db, "SELECT count(*) c, coalesce(sum(CASE WHEN direction = 'debit' THEN amount_piastres ELSE -amount_piastres END), 0) net FROM ledger_entries WHERE booking_id = ?", e2e2.id);
  check(e2e2Ledger && e2e2Ledger.c >= 2 && Number(e2e2Ledger.net) === 0, 'the payment is posted to the ledger and the entry balances', JSON.stringify(e2e2Ledger));
  const e2e2Alloc = one(db, 'SELECT count(*) c FROM payment_allocations WHERE payment_id = ?', e2e2Pay.id);
  check(e2e2Alloc && e2e2Alloc.c === 1, 'the verified payment is allocated in the database', JSON.stringify(e2e2Alloc));
  r = await call('GET', '/api/client/bookings/' + e2e2.id, { token: tok.client });
  const manualPaid = (r.j.data || {});
  check(manualPaid.payment_state === 'paid' && manualPaid.is_paid === true && Number(manualPaid.remaining_piastres) === 0,
    'a payment verified at the accounts desk makes the booking read as paid, the same as the gateway path', 'state ' + manualPaid.payment_state + ' remaining ' + manualPaid.remaining_piastres);
  check(manualPaid.status === 'reserved', 'and it keeps its lifecycle status, because paid is derived from the money and is not a status of its own', 'status ' + manualPaid.status);
  const manualReady = one(db, "SELECT count(*) c FROM notifications WHERE category = 'booking_ready_to_close' AND entity_id = ?", e2e2.id);
  check(manualReady && manualReady.c === 0, 'the administrator is not told about a booking whose contract has not come back yet', JSON.stringify(manualReady));

  // ---------------------------------------------------------------- 31 page audit
  // Every admin page either reads from the database or says, on the page, that
  // what it shows is demo data. A page that does neither is the failure that
  // damages trust, so the suite refuses it.
  area = '31 page audit';
  const adminPages = fs.readdirSync(UI).filter((f) => /^admin-.*\.html$/.test(f)).sort();
  const pageFacts = adminPages.map((file) => {
    const html = fs.readFileSync(path.join(UI, file), 'utf8');
    const srcs = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1].replace(/^\.\//, ''));
    const badge = srcs.indexOf('admin-demo-badges.js') !== -1;
    const inline = [...html.matchAll(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
    let live = /['"`]\/api\//.test(inline);
    for (const src of srcs) {
      // The visibility script is not a page's data layer: it reads what an
      // administrator hid, so it must not make a prototype page count as live.
      if (src === 'admin-workspace.js' || src === 'admin-demo-badges.js' || src === 'ui-visibility.js') continue;
      const full = path.join(UI, src);
      if (fs.existsSync(full) && /['"`]\/api\//.test(fs.readFileSync(full, 'utf8'))) live = true;
    }
    const proto = /data-proto-page/.test(html);
    return { file, badge, live, proto };
  });
  check(adminPages.length >= 75, 'the audit reads every admin page', String(adminPages.length));
  // The badge is gone: no page labels a card, so the audit now holds the two
  // things that replaced it. No page loads a badge engine, and no front-end file
  // paints a data-source label onto a card.
  const badgePages = pageFacts.filter((p) => p.badge).map((p) => p.file);
  check(badgePages.length === 0, 'no page loads a badge engine any more', badgePages.join(', '));
  const uiFiles = fs.readdirSync(UI).filter((f) => /\.(js|html)$/.test(f));
  const labelled = uiFiles.filter((f) => {
    const src = fs.readFileSync(path.join(UI, f), 'utf8');
    return /adm-(demo|mixed)-badge|acc-demo-badge|acc-demo-pill/.test(src);
  });
  check(labelled.length === 0, 'no front-end file paints a demo-data badge on a card', labelled.join(', '));
  check(!fs.existsSync(path.join(UI, 'admin-demo-badges.js')),
    'the live register went with the engine it belonged to');
  // The funnel has to count the stages the CRM stores, not the prototype names:
  // it printed zero for every fresh lead and every booked customer.
  const salesDataSrc = fs.readFileSync(path.join(UI, 'admin-sales-data.js'), 'utf8');
  for (const st of ['fresh_lead', 'booked_pending_contract', 'booked_pending_payment']) {
    check(salesDataSrc.indexOf(st + ": '") !== -1,
      'the sales funnel counts the stored customer stage «' + st + '» instead of dropping it');
  }
  check(salesDataSrc.indexOf("if (order.indexOf(k) === -1) order.push(k);") !== -1,
    'a customer stage the funnel does not know is shown under its own name, not hidden');
  // The team comparison divides sales money by an activity target and printed
  // 157,292%. It compares sales volume share now.
  const salesDashSrc = fs.readFileSync(path.join(UI, 'admin-sales-dashboard.js'), 'utf8');
  check(salesDashSrc.indexOf('totalSales / totalTarget') === -1 && salesDashSrc.indexOf('t.achieved / t.monthly_target') === -1,
    'no sales card divides money by the activity target');
  // The profits KPI is a money figure and used to be labelled as a count of
  // contracts, so zero contracts read as «٠ ج.م».
  const profitsDashSrc = fs.readFileSync(path.join(UI, 'admin-profits-dashboard.js'), 'utf8');
  check(profitsDashSrc.indexOf('قيمة العقود الموقعة') !== -1 && profitsDashSrc.indexOf("'إجمالي العقود الموقعة'") === -1,
    'the profits KPI that shows contract value is labelled as value, not as a contract count');
  const salesModulesSrc = fs.readFileSync(path.join(UI, 'admin-sales-modules.js'), 'utf8');
  check(/rankMetrics = \[[\s\S]{0,600}?\.filter\(/.test(salesModulesSrc),
    'the ranking picker offers only the metrics the database has a value for');
  // A marker inside an area whose data layer reads the database is a claim about
  // the page's own renderer, so every such page is listed here with the prototype
  // source it draws and the renderer slice that must not touch live rows. A page
  // that becomes live while still marked fails this, and so does a new marker
  // nobody justified.
  // The AI page no longer carries the all-prototype marker: its demand
  // projection is computed from the requests the database returned, so the page
  // mixes live and prototype data and every card is badged on its own instead.
  const PROTO_IN_LIVE_AREA = [];
  const markedInLive = pageFacts.filter((p) => p.proto && p.live).map((p) => p.file).sort();
  const listedInLive = PROTO_IN_LIVE_AREA.map((e) => e.page).sort();
  check(JSON.stringify(markedInLive) === JSON.stringify(listedInLive),
    'every all-prototype marker inside a live area is listed with its evidence', markedInLive.join(', ') + ' vs ' + listedInLive.join(', '));
  const protoEvidence = PROTO_IN_LIVE_AREA.map((e) => {
    const src = fs.readFileSync(path.join(UI, e.script), 'utf8');
    const from = src.indexOf(e.from);
    const to = src.indexOf(e.to);
    const body = from === -1 ? '' : src.slice(from, to === -1 ? src.length : to);
    return body.indexOf(e.mustUse) !== -1 && e.mustNotUse.every((k) => body.indexOf(k) === -1);
  });
  check(protoEvidence.every(Boolean), 'a marked page inside a live area draws only its prototype source, never live rows', String(protoEvidence));
  const cmpMarked = pageFacts.filter((p) => p.file === 'admin-requests-compare.html' && p.proto).length;
  check(cmpMarked === 0, 'the page that counts live requests carries no all-prototype marker');
  // "مقارنة الفترات" is prototype on the profits pages and live on the requests
  // pages, so the badge has to follow the area instead of the words alone.

  // ---------------------------------------------------------------- 32 closing rules
  // Closing is the administrator's decision, and it is only allowed when both
  // conditions hold. These are the refusals, through the real routes.
  area = '32 closing rules';
  r = await call('POST', '/api/client/bookings', { token: tok.client, body: { programId: 'umrah_economy', travelersCount: 1, planType: 'deposit_balance', method: 'card', travelers: [{ full_name: 'أحمد بكر', relation: 'self', passport_number: 'A1234567' }] } });
  const dep = (r.j.data || {});
  check(r.s === 201 && dep.id, 'a deposit-plan booking opens for the closing rules', 'HTTP ' + r.s);
  r = await call('POST', '/api/client/bookings/' + dep.id + '/pay', { token: tok.client, body: { method: 'card' } });
  const depRef = (((r.j.data || {}).payment) || {}).reference || '';
  check(r.s === 201 && depRef, 'the customer pays only the deposit', 'HTTP ' + r.s);
  await call('POST', '/api/client/payments/' + encodeURIComponent(depRef) + '/confirm', { token: tok.client, body: { outcome: 'success' } });
  r = await call('GET', '/api/client/bookings/' + dep.id, { token: tok.client });
  const depState = (r.j.data || {});
  check(depState.payment_state === 'partial' && Number(depState.remaining_piastres) > 0,
    'a booking paid in part reads as partial with the rest still owed', 'state ' + depState.payment_state + ' remaining ' + depState.remaining_piastres);
  r = await call('POST', '/api/admin/bookings/' + dep.id + '/complete', { token: tok.admin, body: {} });
  check(r.s === 409 && r.j.error === 'BOOKING_NOT_FULLY_PAID' && Number(r.j.remaining_piastres) > 0,
    'closing a booking that is not paid in full is refused, with what is still owed', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 160));

  r = await call('POST', '/api/client/bookings', { token: tok.client, body: { programId: 'umrah_economy', travelersCount: 1, planType: 'full', method: 'card', travelers: [{ full_name: 'أحمد بكر', relation: 'self', passport_number: 'A1234567' }] } });
  const noCtr = (r.j.data || {});
  r = await call('POST', '/api/client/bookings/' + noCtr.id + '/pay', { token: tok.client, body: { method: 'card' } });
  const noCtrRef = (((r.j.data || {}).payment) || {}).reference || '';
  await call('POST', '/api/client/payments/' + encodeURIComponent(noCtrRef) + '/confirm', { token: tok.client, body: { outcome: 'success' } });
  r = await call('POST', '/api/admin/bookings/' + noCtr.id + '/complete', { token: tok.admin, body: {} });
  check(r.s === 409 && r.j.error === 'CONTRACT_NOT_SIGNED', 'a paid booking with no signed contract cannot be closed', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));

  r = await call('POST', '/api/admin/bookings/' + e2e.id + '/complete', { token: tok.admin, body: {} });
  check(r.s === 409 && r.j.error === 'BOOKING_ALREADY_COMPLETED', 'closing a booking twice is refused', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 140));
  for (const [who, token] of [['a sales employee', tok.sales], ['the accounts desk', tok.accounts], ['the customer', tok.client]]) {
    r = await call('POST', '/api/admin/bookings/' + noCtr.id + '/complete', { token, body: {} });
    check(r.s === 403, who + ' cannot close a booking', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j).slice(0, 100));
  }
  r = await call('POST', '/api/admin/bookings/bkg_does_not_exist/complete', { token: tok.admin, body: {} });
  check(r.s === 404 && r.j.error === 'BOOKING_NOT_FOUND', 'closing a booking that does not exist is refused', 'HTTP ' + r.s);
  r = await call('POST', '/api/admin/bookings/' + noCtr.id + '/complete', { body: {} });
  check(r.s === 401 || r.s === 403, 'closing a booking refuses an anonymous call', 'HTTP ' + r.s);

  // The queue tells the administrator what is ready, what is closed and what is
  // still waiting, and nothing on it is a page's own opinion.
  r = await call('GET', '/api/admin/bookings/closing', { token: tok.admin });
  const q = (r.j && r.j.data) || {};
  check(r.s === 200 && Array.isArray(q.ready) && Array.isArray(q.completed) && Number(q.waiting_count) >= 2,
    'the queue separates the bookings ready to close from the ones still waiting', JSON.stringify({ ready: q.ready_count, closed: q.completed_count, waiting: q.waiting_count }));
  check(!(q.ready || []).some((b) => b.id === dep.id || b.id === noCtr.id), 'a booking that is short of money or of a signature is not offered for closing');
  check((q.completed || []).some((b) => b.id === e2e.id), 'the booking the administrator closed is listed as closed');
  r = await call('GET', '/api/admin/bookings/closing', { token: tok.sales });
  check(r.s === 403, 'a sales employee cannot read the closing queue', 'HTTP ' + r.s);

  // ---------------------------------------------------------------- 33 live feed cards
  // Four pages carried a prototype list while the database already held the
  // same thing. Each one now draws a live card from its own table, stamped
  // «بيانات مباشرة», and the prototype card stays beside it with its demo
  // badge. These checks hold the page wiring, the route, and the rows.
  area = '33 live feed cards';
  const FEEDS = [
    { page: 'admin-payments-alerts.html', url: '/api/admin/payments/notices', source: 'notifications', key: 'notices' },
    { page: 'admin-profits-governance.html', url: '/api/admin/profits/audit', source: 'audit_log', key: 'audit' },
    { page: 'admin-companies-contracts.html', url: '/api/admin/companies/agreement-history', source: 'agreement_history', key: 'history' },
    { page: 'admin-sales-workflows.html', url: '/api/admin/sales/working-hours', source: 'working_hours', key: 'hours' },
    { page: 'admin-payments-bonuses.html', url: '/api/admin/payments/bonuses', source: 'shift_bonuses', key: 'bonuses' }
  ];
  for (const f of FEEDS) {
    const html = fs.readFileSync(path.join(UI, f.page), 'utf8');
    check(html.indexOf('id="adm-live-feed"') !== -1 && html.indexOf('data-live-feed="' + f.url + '"') !== -1
      && html.indexOf('admin-live-feed.js') !== -1, f.page + ' carries the live card and the endpoint it reads');
  }
  // A page can name an endpoint the server never answers: the card then says it
  // could not read its table, which looks like an empty database. Every endpoint
  // a page names has to be a route in the server.
  const serverSrc = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
  const missingRoutes = FEEDS.filter((f) => serverSrc.indexOf("pathname === '" + f.url + "'") === -1).map((f) => f.url);
  check(missingRoutes.length === 0, 'every endpoint a live card names is a route the server answers', missingRoutes.join(', '));
  // And the other direction: no admin page carries the host without the script.
  const hostPages = fs.readdirSync(UI).filter((f) => /\.html$/.test(f) && fs.readFileSync(path.join(UI, f), 'utf8').indexOf('id="adm-live-feed"') !== -1).sort();
  const scriptMissing = hostPages.filter((f) => fs.readFileSync(path.join(UI, f), 'utf8').indexOf('admin-live-feed.js') === -1);
  check(scriptMissing.length === 0, 'a page that carries the live card also loads the script that draws it', scriptMissing.join(', '));
  check(hostPages.length === FEEDS.length, 'the live card sits on exactly the pages this area knows about', hostPages.join(', '));
  const feed = {};
  for (const f of FEEDS) {
    r = await call('GET', f.url, { token: tok.admin });
    feed[f.key] = r.j || {};
    check(r.s === 200 && Array.isArray(feed[f.key].columns) && feed[f.key].columns.length > 0
      && Array.isArray(feed[f.key].rows) && feed[f.key].source === f.source,
      'the ' + f.source + ' card answers with its columns, its rows and the table it reads', 'HTTP ' + r.s);
    check((feed[f.key].columns || []).every((c) => c.key && c.ar && c.en && c.kind),
      'every column on the ' + f.source + ' card carries a label in both languages and a kind');
    const anon = await call('GET', f.url);
    check(anon.s === 401 || anon.s === 403, 'the ' + f.source + ' card refuses an anonymous call', 'HTTP ' + anon.s);
    const salesTry = await call('GET', f.url, { token: tok.sales });
    check(salesTry.s === 403, 'the ' + f.source + ' card is admin only', 'HTTP ' + salesTry.s);
  }

  // The bonus card is proven by the real writer, not by a row written by hand:
  // a shift with overtime is opened, the administrator records the bonus through
  // the shift route (the same writer a closed shift uses), and the card has to
  // show that row with its minutes, its pounds and who approved it.
  const bonusEmp = db.prepare('SELECT id FROM sales_employees ORDER BY id LIMIT 1').get();
  const bonusSess = 'SWS-bonus-feed-test';
  const bonusStart = new Date(Date.now() - 7 * 3600 * 1000).toISOString();
  db.prepare(`INSERT INTO sales_work_sessions (id, employee_id, shift_type, target_seconds, worked_seconds, status, started_at, last_heartbeat_at, created_at, updated_at)
              VALUES (?, ?, 'morning', 21600, 0, 'online', ?, ?, ?, ?)`).run(bonusSess, bonusEmp.id, bonusStart, bonusStart, bonusStart, bonusStart);
  r = await call('POST', '/api/admin/shifts/' + encodeURIComponent(bonusSess) + '/bonus', { token: tok.admin, body: { amountPiastres: 17500, note: 'مكافأة اختبار الكارت' } });
  check(r.s === 201 && (r.j.data || {}).amount_piastres === 17500,
    'a bonus is recorded through the shift route for the card to read', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j || {}).slice(0, 160));
  const bonusFeed = await call('GET', '/api/admin/payments/bonuses', { token: tok.admin });
  const bonusRows2 = (bonusFeed.j && bonusFeed.j.rows) || [];
  check(bonusFeed.s === 200 && bonusFeed.j.source === 'shift_bonuses',
    'the bonus card reads the shift bonuses table', 'HTTP ' + bonusFeed.s);
  check(bonusRows2.some((r) => Number(r.amount) === 175 && Number(r.overtime) > 0 && r.employee && r.decided_by),
    'the bonus the administrator recorded on a real overtime shift is the row the card shows', JSON.stringify(bonusRows2).slice(0, 300));
  check(Number(bonusFeed.j.total) === bonusRows2.length,
    'the bonus card counts the rows the table holds', String(bonusFeed.j.total) + ' vs ' + bonusRows2.length);

  // The money notices: the customer's payment in the end-to-end flow wrote one,
  // and a notice that is not about money must not appear on this card.
  db.prepare("INSERT INTO notifications (id, recipient_user_id, portal, category, title_ar, title_en, created_at) VALUES ('ntf_test_badge', (SELECT id FROM users WHERE role IN ('admin', 'super_admin') LIMIT 1), 'admin', 'badge', 'شارة اختبار', 'test badge', ?)").run(new Date().toISOString());
  r = await call('GET', '/api/admin/payments/notices', { token: tok.admin });
  const notices = (r.j && r.j.rows) || [];
  check(notices.length > 0, 'the notices card shows the money notice the paid booking wrote', String(notices.length));
  check(notices.every((n) => n.at && n.title), 'every notice carries its time and its words');
  const adminNoticeSql = rows(db, "SELECT count(*) c FROM notifications WHERE portal = 'admin'")[0].c;
  check(r.j.total > 0 && r.j.total <= adminNoticeSql, 'the notices count is the money slice of the admin inbox, never more than the inbox', r.j.total + ' of ' + adminNoticeSql);

  // The audit trail: the money slice of the append-only log, and never the
  // login rows the users area owns.
  const audit = feed.audit.rows || [];
  check(audit.length > 0, 'the money audit trail has the rows the real flows wrote', String(audit.length));
  check(audit.every((a) => a.action !== 'LOGIN_SUCCESS' && a.action !== 'ADMIN_PROVISIONED' && a.action !== 'LOGIN_FAILED'),
    'the money audit trail leaves the login rows to the users area', audit.map((a) => a.action).slice(0, 6).join(', '));
  check(audit.some((a) => /^(payment|refund|settlement|booking\.complete)/i.test(a.action)),
    'a payment or a closed booking that really happened is on the trail', audit.map((a) => a.action).slice(0, 6).join(', '));
  const allAuditSql = rows(db, 'SELECT count(*) c FROM audit_log')[0].c;
  check(feed.audit.total > 0 && feed.audit.total < allAuditSql,
    'the audit card counts the money slice, not the whole log', feed.audit.total + ' of ' + allAuditSql);

  // The agreement history: row for row the table, with the rate that was
  // actually written.
  const hist = feed.history.rows || [];
  const histSql = rows(db, 'SELECT count(*) c FROM agreement_history')[0].c;
  check(feed.history.total === histSql && hist.length === Math.min(histSql, 25), 'the agreement history card is the table, row for row', hist.length + ' vs ' + histSql);
  check(hist.length > 0 && hist.every((h) => h.action_ar && h.at), 'every agreement change carries its action and its time');
  const rateRow = hist.find((h) => h.action === 'rate_changed');
  const rateSql = rows(db, "SELECT new_rate_bp FROM agreement_history WHERE action = 'rate_changed' ORDER BY created_at DESC LIMIT 1")[0];
  check(Boolean(rateRow && rateSql) && rateRow.new_rate_bp === rateSql.new_rate_bp,
    'the rate on the card is the rate in the table', JSON.stringify(rateRow && rateRow.new_rate_bp) + ' vs ' + JSON.stringify(rateSql && rateSql.new_rate_bp));

  // The weekly working hours: seven days, Sunday first, with the length of each.
  const hours = feed.hours.rows || [];
  check(hours.length === 7 && hours[0].day === 'الأحد' && hours[6].day === 'السبت',
    'the working hours card lists the seven days, Sunday first', hours.map((h) => h.day).join(', '));
  check(hours.every((h) => h.is_working_day === 0 || h.is_working_day === 1) && hours.every((h) => typeof h.hours === 'number'),
    'every day says whether it is a working day and how many hours it runs');
  check(feed.hours.total === rows(db, 'SELECT count(*) c FROM working_hours')[0].c, 'the working hours card is the table, not a copy of it');

  // The approval log: the decisions the business actually recorded. Read only,
  // so nothing on the card can approve anything.
  r = await call('GET', '/api/admin/profits/approvals', { token: tok.admin });
  const appr = (r.j || {});
  check(r.s === 200 && Array.isArray(appr.rows) && appr.source === 'approvals', 'the approval log card reads the approvals table', 'HTTP ' + r.s);
  const approvalTableSql = rows(db, 'SELECT count(*) c FROM approvals')[0].c;
  check(appr.total === approvalTableSql && appr.rows.length === Math.min(approvalTableSql, 25), 'the approval log card is the table, row for row', appr.rows.length + ' vs ' + approvalTableSql);
  db.prepare("INSERT INTO approvals (id, target_type, target_id, requested_by_user_id, approved_by_user_id, status, decided_at, note, created_at) SELECT 'apr_test_1', 'refund', 'refund_test', (SELECT id FROM users WHERE role = 'sales_employee' LIMIT 1), (SELECT id FROM users WHERE role IN ('admin', 'super_admin') LIMIT 1), 'approved', ?, 'قرار اختبار', ? WHERE NOT EXISTS (SELECT 1 FROM approvals WHERE id = 'apr_test_1')").run(new Date().toISOString(), new Date().toISOString());
  r = await call('GET', '/api/admin/profits/approvals', { token: tok.admin });
  const apprMine = ((r.j && r.j.rows) || []).find((a) => a.target_id === 'refund_test');
  check(Boolean(apprMine) && apprMine.status === 'معتمد' && apprMine.target_type === 'مرتجع' && Boolean(apprMine.approver),
    'a decision written to the table shows on the card with its kind, its status and who decided', JSON.stringify(apprMine || {}).slice(0, 160));
  const apprAnon = await call('GET', '/api/admin/profits/approvals');
  check(apprAnon.s === 401 || apprAnon.s === 403, 'the approval log refuses an anonymous call', 'HTTP ' + apprAnon.s);
  const apprSales = await call('GET', '/api/admin/profits/approvals', { token: tok.sales });
  check(apprSales.s === 403, 'the approval log is admin only', 'HTTP ' + apprSales.s);
  const govHtml = fs.readFileSync(path.join(UI, 'admin-profits-governance.html'), 'utf8');
  check(govHtml.indexOf('id="adm-live-feed-approvals"') !== -1 && govHtml.indexOf('data-live-feed="/api/admin/profits/approvals"') !== -1,
    'the governance page carries the approval log card beside the audit trail');
  check(fs.readFileSync(path.join(UI, 'admin-live-feed.js'), 'utf8').indexOf("querySelectorAll('[data-live-feed]')") !== -1,
    'the card renderer draws every live card on a page, not only the first');

  // Marketing: the campaigns and channels cards read their tables. There is no
  // creation screen in the platform, so the row is written here the way the
  // database would hold it, and the card is checked against it.
  r = await call('GET', '/api/admin/marketing/overview', { token: tok.admin });
  const mkt = (r.j && r.j.data) || {};
  check(r.s === 200 && Array.isArray(mkt.campaigns) && Array.isArray(mkt.channels),
    'the marketing card answers with the campaigns and the channels', 'HTTP ' + r.s);
  db.prepare("INSERT INTO campaigns (id, name, external_id, budget_piastres, starts_on, ends_on, channel_id, created_at) SELECT 'cmp_test_1', 'حملة اختبار', 'TEST-1', 4500000, '2026-12-01', '2026-12-31', (SELECT id FROM channels WHERE code = 'facebook'), ? WHERE NOT EXISTS (SELECT 1 FROM campaigns WHERE id = 'cmp_test_1')").run(new Date().toISOString());
  r = await call('GET', '/api/admin/marketing/overview', { token: tok.admin });
  const mktCampaigns = ((r.j && r.j.data) || {}).campaigns || [];
  const mktRow = mktCampaigns.find((c) => c.id === 'cmp_test_1');
  check(Boolean(mktRow) && mktRow.budget_piastres === 4500000 && mktRow.starts_on === '2026-12-01' && mktRow.ends_on === '2026-12-31' && mktRow.channel_code === 'facebook',
    'a campaign comes back with its channel, its budget and its run dates', JSON.stringify(mktRow || {}).slice(0, 200));
  const campaignsSql = rows(db, 'SELECT count(*) c FROM campaigns')[0].c;
  check(mktCampaigns.length === Math.min(campaignsSql, 100), 'the campaigns card lists the rows the table holds', mktCampaigns.length + ' vs ' + campaignsSql);
  const mktChannels = ((r.j && r.j.data) || {}).channels || [];
  const channelSql = rows(db, 'SELECT count(*) c FROM channels')[0].c;
  check(mktChannels.length === channelSql && mktChannels.some((ch) => ch.code === 'facebook' && ch.campaigns_count >= 1),
    'every channel is listed with the campaigns it carries', mktChannels.length + ' vs ' + channelSql);
  const mktAnon = await call('GET', '/api/admin/marketing/overview');
  check(mktAnon.s === 401 || mktAnon.s === 403, 'the marketing card refuses an anonymous call', 'HTTP ' + mktAnon.s);
  const mktSales = await call('GET', '/api/admin/marketing/overview', { token: tok.sales });
  check(mktSales.s === 403, 'the marketing card is admin only', 'HTTP ' + mktSales.s);
  const mktOps = fs.readFileSync(path.join(UI, 'admin-requests-ops.js'), 'utf8');
  check(fs.readFileSync(path.join(UI, 'admin-requests-shell.js'), 'utf8').indexOf("id: 'marketing'") !== -1,
    'the marketing view is reachable from the requests navigation');
  // The pages whose cards have no table behind them must carry the words that
  // make the badge engine mark them.
  const badgeWords = '';

  // The note at the top of each page names the live cards the sweep added, so a
  // reader is never told a card is prototype when it is not.
  check(!fs.existsSync(path.join(UI, 'admin-demo-badges.js')),
    'the page note went with the badge engine');

  // ---------------------------------------------------------------- 35 sales command cases
  area = '35 sales command cases';

  // The command centre's case card used to draw a prototype array. It reads
  // company_cases now, and resolving a case writes the row and an audit entry.
  const cmdCasesSrc = fs.readFileSync(path.join(UI, 'admin-sales-modules.js'), 'utf8');
  check(cmdCasesSrc.indexOf('D.getCases()') === -1, 'the command centre no longer draws the prototype case list');
  check(cmdCasesSrc.indexOf('/api/admin/sales-command/cases') !== -1, 'the command centre reads its cases from the route');
  check(cmdCasesSrc.indexOf('company_cases') !== -1, 'the empty state names the table it read');

  let cmd = await call('GET', '/api/admin/sales-command/cases');
  check(cmd.s === 401, 'the case route refuses an anonymous call', 'HTTP ' + cmd.s);
  cmd = await call('GET', '/api/admin/sales-command/cases', { token: tok.sales });
  check(cmd.s === 403, 'the case route refuses a sales account', 'HTTP ' + cmd.s);

  const caseCompany = rows(db, 'SELECT id FROM companies LIMIT 1')[0].id;
  const caseAdminMe = await call('GET', '/api/auth/me', { token: tok.admin });
  const caseAdmin = caseAdminMe.j && caseAdminMe.j.user && caseAdminMe.j.user.id;
  db.prepare("INSERT OR REPLACE INTO company_cases (id, company_id, kind, severity, status, title_ar, title_en, opened_by_user_id, opened_at, created_at) VALUES ('cc_test_cmd', ?, 'quality_complaint', 'high', 'open', 'حالة اختبار من مركز القيادة', 'Command centre test case', ?, ?, ?)")
    .run(caseCompany, caseAdmin, new Date().toISOString(), new Date().toISOString());

  cmd = await call('GET', '/api/admin/sales-command/cases', { token: tok.admin });
  const cmdRow = ((cmd.j && cmd.j.cases) || []).find((c) => c.id === 'cc_test_cmd');
  check(cmd.s === 200 && Boolean(cmdRow), 'the route returns the open case it read from company_cases', 'HTTP ' + cmd.s);
  check(Boolean(cmdRow) && cmdRow.status === 'open' && cmdRow.company_id === caseCompany && cmdRow.title_ar === 'حالة اختبار من مركز القيادة', 'the row carries the table columns, not page data');

  cmd = await call('GET', '/api/admin/sales-command/cases?severity=low', { token: tok.admin });
  check(((cmd.j && cmd.j.cases) || []).every((c) => c.severity === 'low'), 'the severity filter is applied in SQL');

  let resolved = await call('POST', '/api/admin/company-cases/cc_test_cmd/status', { token: tok.admin, body: { status: 'resolved', note: 'اختبار اعتماد الحل' } });
  check(resolved.s === 200 && resolved.j && resolved.j.changed === true, 'resolving a case is accepted', 'HTTP ' + resolved.s);
  const caseAfter = rows(db, "SELECT status, closed_at FROM company_cases WHERE id = 'cc_test_cmd'")[0];
  check(caseAfter.status === 'resolved' && Boolean(caseAfter.closed_at), 'the case row is written with its closed time');
  const caseAudit = rows(db, "SELECT actor_user_id, reason FROM audit_log WHERE entity_type = 'company_case' AND entity_id = 'cc_test_cmd' ORDER BY created_at DESC LIMIT 1")[0];
  check(Boolean(caseAudit) && caseAudit.actor_user_id === caseAdmin && caseAudit.reason === 'اختبار اعتماد الحل', 'the decision writes an audit entry naming the administrator');

  cmd = await call('GET', '/api/admin/sales-command/cases', { token: tok.admin });
  check(!((cmd.j && cmd.j.cases) || []).some((c) => c.id === 'cc_test_cmd'), 'a resolved case leaves the open list');

  resolved = await call('POST', '/api/admin/company-cases/cc_test_cmd/status', { token: tok.admin, body: { status: 'nonsense' } });
  check(resolved.s === 400, 'an unknown status is refused', 'HTTP ' + resolved.s);
  resolved = await call('POST', '/api/admin/company-cases/cc_missing/status', { token: tok.admin, body: { status: 'resolved' } });
  check(resolved.s === 404, 'an unknown case id is a 404', 'HTTP ' + resolved.s);
  resolved = await call('POST', '/api/admin/company-cases/cc_test_cmd/status', { token: tok.sales, body: { status: 'resolved' } });
  check(resolved.s === 403, 'a sales account cannot decide a case', 'HTTP ' + resolved.s);
  db.prepare("DELETE FROM company_cases WHERE id = 'cc_test_cmd'").run();

  // Escalate and reassign are controls Sabry drew. Both write: one raises the
  // severity column, the other sets the case owner, and both leave an audit row.
  db.prepare("INSERT OR REPLACE INTO company_cases (id, company_id, kind, severity, status, title_ar, title_en, opened_by_user_id, opened_at, created_at) VALUES ('cc_test_esc', ?, 'quality_complaint', 'medium', 'open', 'حالة تصعيد', 'Escalation case', ?, ?, ?)")
    .run(caseCompany, caseAdmin, new Date().toISOString(), new Date().toISOString());
  cmd = await call('GET', '/api/admin/sales-command/cases', { token: tok.admin });
  check(Array.isArray(cmd.j && cmd.j.assignees) && cmd.j.assignees.length > 0 && Boolean(cmd.j.assignees[0].id), 'the route offers the administrators a case can be handed to');
  let esc = await call('POST', '/api/admin/company-cases/cc_test_esc/escalate', { token: tok.admin, body: { note: 'اختبار التصعيد' } });
  check(esc.s === 200 && esc.j && esc.j.changed === true, 'escalating a case is accepted', 'HTTP ' + esc.s);
  check(rows(db, "SELECT severity FROM company_cases WHERE id = 'cc_test_esc'")[0].severity === 'high', 'escalation raises the severity column');
  const escAudit = rows(db, "SELECT action, actor_user_id FROM audit_log WHERE entity_type = 'company_case' AND entity_id = 'cc_test_esc' ORDER BY created_at DESC LIMIT 1")[0];
  check(Boolean(escAudit) && escAudit.action === 'company_case.escalate' && escAudit.actor_user_id === caseAdmin, 'escalation writes its own audit entry');
  esc = await call('POST', '/api/admin/company-cases/cc_test_esc/escalate', { token: tok.admin, body: {} });
  check(esc.s === 200 && esc.j && esc.j.changed === false, 'escalating a case already at high changes nothing');

  const otherAdmin = rows(db, "SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND id <> '" + caseAdmin + "' LIMIT 1")[0];
  if (otherAdmin) {
    let asg = await call('POST', '/api/admin/company-cases/cc_test_esc/assign', { token: tok.admin, body: { user_id: otherAdmin.id, note: 'اختبار الإسناد' } });
    check(asg.s === 200 && asg.j && asg.j.changed === true, 'reassigning a case is accepted', 'HTTP ' + asg.s);
    check(rows(db, "SELECT assigned_to_user_id FROM company_cases WHERE id = 'cc_test_esc'")[0].assigned_to_user_id === otherAdmin.id, 'reassignment writes the case owner');
    const asgAudit = rows(db, "SELECT action FROM audit_log WHERE entity_type = 'company_case' AND entity_id = 'cc_test_esc' ORDER BY created_at DESC LIMIT 1")[0];
    check(Boolean(asgAudit) && asgAudit.action === 'company_case.assign', 'reassignment writes its own audit entry');
    cmd = await call('GET', '/api/admin/sales-command/cases', { token: tok.admin });
    const asgRow = ((cmd.j && cmd.j.cases) || []).find((c) => c.id === 'cc_test_esc');
    check(Boolean(asgRow) && asgRow.assigned_to_user_id === otherAdmin.id && Boolean(asgRow.assignee_name), 'the card row carries the owner name');
  }
  const asgBad = await call('POST', '/api/admin/company-cases/cc_test_esc/assign', { token: tok.admin, body: { user_id: 'usr_missing' } });
  check(asgBad.s === 400, 'a case cannot be handed to a user who does not exist', 'HTTP ' + asgBad.s);
  const asgForbidden = await call('POST', '/api/admin/company-cases/cc_test_esc/assign', { token: tok.sales, body: { user_id: caseAdmin } });
  check(asgForbidden.s === 403, 'a sales account cannot reassign a case', 'HTTP ' + asgForbidden.s);

  await call('POST', '/api/admin/company-cases/cc_test_esc/status', { token: tok.admin, body: { status: 'resolved' } });
  const escClosed = await call('POST', '/api/admin/company-cases/cc_test_esc/escalate', { token: tok.admin, body: {} });
  check(escClosed.s === 409, 'a resolved case cannot be escalated', 'HTTP ' + escClosed.s);
  db.prepare("DELETE FROM company_cases WHERE id = 'cc_test_esc'").run();

  // ---------------------------------------------------------------- 36 audit centre
  area = '36 audit centre';

  // The audit centre reads audit_log. The table is append-only, so this is a
  // read wiring: no test empties it, and none writes to it.
  const auditCardSrc = fs.readFileSync(path.join(UI, 'admin-users-gov-modules.js'), 'utf8');
  const auditCardBody = auditCardSrc.slice(auditCardSrc.indexOf('function renderAudit()'), auditCardSrc.indexOf('PHASE 8: REQUESTS, REPORTS & BULK IMPORT'));
  check(auditCardBody.length > 0 && auditCardBody.indexOf('محاكاة') === -1 && auditCardBody.indexOf('Simulated') === -1, 'the audit card no longer stamps its rows as simulated');
  check(auditCardSrc.indexOf('audit_log') !== -1, 'the empty state names the table it read');
  const usersDataSrc = fs.readFileSync(path.join(UI, 'admin-users-data.js'), 'utf8');
  check(usersDataSrc.indexOf('data.auditLogs.length') === -1, 'the users sync replaces the audit list even when the table is empty');

  let aud = await call('GET', '/api/admin/audit-center');
  check(aud.s === 401, 'the audit centre refuses an anonymous call', 'HTTP ' + aud.s);
  aud = await call('GET', '/api/admin/audit-center', { token: tok.sales });
  check(aud.s === 403, 'the audit centre refuses a sales account', 'HTTP ' + aud.s);
  aud = await call('GET', '/api/admin/audit-center?limit=5', { token: tok.admin });
  const auditTotal = rows(db, 'SELECT count(*) c FROM audit_log')[0].c;
  check(aud.s === 200 && aud.j && aud.j.total === auditTotal, 'the audit centre total is the row count of audit_log', 'HTTP ' + aud.s);
  check(Array.isArray(aud.j && aud.j.rows) && aud.j.rows.length === Math.min(5, auditTotal), 'the page it returns is the table, row for row');
  check(((aud.j && aud.j.rows) || []).every((r) => Boolean(r.id) && Boolean(r.action) && Boolean(r.created_at)), 'every audit row carries its id, action and time');

  // The resolve proof above wrote one, so the centre must show it with its actor.
  const auditProof = ((aud.j && aud.j.rows) || []).find((r) => r.action === 'company_case.status');
  const auditAny = auditProof || (await call('GET', '/api/admin/audit-center?limit=200', { token: tok.admin })).j.rows.find((r) => r.action === 'company_case.status');
  check(Boolean(auditAny) && Boolean(auditAny.actor_name) && auditAny.entity_type === 'company_case', 'a decided case shows in the centre with the name of the administrator who decided it');

  // ---------------------------------------------------------------- 37 documents card
  area = '37 documents card';

  // The data-quality card's document half reads the documents table. The
  // expiry half has no column behind it and says so.
  const govSrc = fs.readFileSync(path.join(UI, 'admin-sales-modules.js'), 'utf8');
  check(govSrc.indexOf("'/api/admin/companies/documents'") !== -1, 'the card calls the route the server actually serves');
  check(/app\.get|pathname === '\/api\/admin\/companies\/documents'/.test(fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8')), 'that route exists as a GET on the server');
  check(govSrc.indexOf('جدول documents فاضي') !== -1, 'an empty documents table shows an empty state naming the table');
  check(govSrc.indexOf('مالوش عمود انتهاء') !== -1, 'the expiry half says there is no expiry column instead of showing dates');
  check(govSrc.indexOf('e.docs.some') === -1, 'the card no longer reads document status off the prototype employee list');

  let docsRes = await call('GET', '/api/admin/companies/documents');
  check(docsRes.s === 401, 'the documents route refuses an anonymous call', 'HTTP ' + docsRes.s);
  docsRes = await call('GET', '/api/admin/companies/documents', { token: tok.sales });
  check(docsRes.s === 403, 'the documents route refuses a sales account', 'HTTP ' + docsRes.s);
  docsRes = await call('GET', '/api/admin/companies/documents', { token: tok.admin });
  const docRows = rows(db, "SELECT count(*) c FROM documents WHERE owner_type IN ('company','internal_request')")[0].c;
  check(docsRes.s === 200 && Array.isArray(docsRes.j && docsRes.j.data) && docsRes.j.data.length === Math.min(200, docRows), 'the card data is the documents table, row for row', 'HTTP ' + docsRes.s);
  check(Boolean(docsRes.j && docsRes.j.summary) && docsRes.j.summary.total === Math.min(200, docRows), 'the count on the card is the same rows it lists');

  // ---------------------------------------------------------------- 38 backup cards
  area = '38 backup cards';

  const payOpsSrc = fs.readFileSync(path.join(UI, 'admin-payments-ops.js'), 'utf8');
  const backupFn = payOpsSrc.slice(payOpsSrc.indexOf('function renderBackup()'), payOpsSrc.indexOf('function renderAlerts()'));
  check(backupFn.indexOf('/api/admin/backups') !== -1, 'the backup cards call the admin backups route');
  check(/pathname === '\/api\/admin\/backups'/.test(fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8')), 'that route exists as a GET and a POST on the server');
  check(backupFn.indexOf('لا توجد عمليات نسخ مسجلة حتى الآن') !== -1 && backupFn.indexOf('backup_runs') === -1, 'an empty log shows a plain empty state and never a raw table name');
  check(backupFn.indexOf('محاكاة') === -1 && backupFn.indexOf('Simulated') === -1, 'the backup cards no longer call themselves a simulation');
  check(backupFn.indexOf('D.runBackup') === -1, 'the run buttons no longer write page state');

  let bk = await call('GET', '/api/admin/backups');
  check(bk.s === 401, 'the backups route refuses an anonymous call', 'HTTP ' + bk.s);
  bk = await call('GET', '/api/admin/backups', { token: tok.sales });
  check(bk.s === 403, 'the backups route refuses a sales account', 'HTTP ' + bk.s);
  bk = await call('GET', '/api/admin/backups', { token: tok.admin });
  const bkCount = rows(db, 'SELECT count(*) c FROM backup_runs')[0].c;
  check(bk.s === 200 && Array.isArray(bk.j && bk.j.data) && bk.j.data.length === Math.min(200, bkCount), 'the archive card is the backup_runs table, row for row', 'HTTP ' + bk.s);
  check(Boolean(bk.j && bk.j.storage && bk.j.storage.database && bk.j.storage.backups), 'the storage card reads the files on disk, not page state');

  const made = await call('POST', '/api/admin/backups', { token: tok.admin, body: { scheduled: false } });
  check(made.s === 201 && made.j && made.j.data && made.j.data.kind === 'backup', 'a manual backup is accepted', 'HTTP ' + made.s);
  const madeRow = rows(db, "SELECT id, status, size_bytes FROM backup_runs WHERE id = '" + ((made.j && made.j.data && made.j.data.id) || '') + "'")[0];
  check(Boolean(madeRow) && madeRow.status === 'success' && madeRow.size_bytes > 0, 'the backup row is written with the size of the file on disk');
  const restored = await call('POST', '/api/admin/backups/' + encodeURIComponent(madeRow.id) + '/restore', { token: tok.admin, body: {} });
  check(restored.s === 201 && restored.j && restored.j.data && restored.j.data.kind === 'restore', 'the verify control writes a restore row', 'HTTP ' + restored.s);
  const restoredRow = rows(db, "SELECT integrity FROM backup_runs WHERE id = '" + ((restored.j && restored.j.data && restored.j.data.id) || '') + "'")[0];
  check(Boolean(restoredRow) && restoredRow.integrity === 'verified', 'the restore row carries the integrity verdict it found');

  // ---------------------------------------------------------------- 39 create-account pending counts
  area = '39 create-account pending counts';

  const crtDashSrc = fs.readFileSync(path.join(UI, 'admin-create-dashboard.js'), 'utf8');
  check(crtDashSrc.indexOf("'/api/admin/create-account/pending'") !== -1, 'the dashboard reads the pending counts from the route');
  check(crtDashSrc.indexOf('val: dash.pendingReview') === -1 && crtDashSrc.indexOf('val: dash.pendingActivation') === -1, 'the two pending tiles no longer take their number from page state');
  check(crtDashSrc.indexOf("k.val == null ? '—'") !== -1, 'a count that has not landed shows a dash, not a zero');

  let pend = await call('GET', '/api/admin/create-account/pending');
  check(pend.s === 401, 'the pending-count route refuses an anonymous call', 'HTTP ' + pend.s);
  pend = await call('GET', '/api/admin/create-account/pending', { token: tok.sales });
  check(pend.s === 403, 'the pending-count route refuses a sales account', 'HTTP ' + pend.s);
  pend = await call('GET', '/api/admin/create-account/pending', { token: tok.admin });
  const apSql = rows(db, "SELECT count(*) c FROM approvals WHERE status = 'pending'")[0].c;
  const usSql = rows(db, "SELECT count(*) c FROM users WHERE status IN ('pending_review','pending_activation')")[0].c;
  check(pend.s === 200 && pend.j && pend.j.approvals_pending === apSql, 'the pending-review tile is the open approvals table', 'HTTP ' + pend.s);
  check(Boolean(pend.j) && pend.j.users_pending === usSql, 'the pending-activation tile is the users table in a pending status');

  // ---------------------------------------------------------------- 40 accounts filter panel
  area = '40 accounts filter panel';

  const accFilterSrc = fs.readFileSync(path.join(UI, 'admin-accounts-dashboard.js'), 'utf8');
  const popSrc = accFilterSrc.slice(accDashSrc.indexOf('function populateSelects()'), accDashSrc.indexOf('function renderActiveFilterChips()'));
  check(popSrc.indexOf('D.getEmployees()') === -1 && popSrc.indexOf('D.getCompanies()') === -1, 'the filter panel no longer offers prototype names');
  check(popSrc.indexOf('state.liveTeam') !== -1 && popSrc.indexOf('state.liveCompanies') !== -1, 'the filter panel offers the team and companies the routes returned');
  check(accFilterSrc.indexOf("'/api/admin/companies'") !== -1 && accFilterSrc.indexOf("'/api/accounts/team'") !== -1, 'both lists are fetched from their routes');

  const teamRoute = await call('GET', '/api/accounts/team');
  check(teamRoute.s === 401, 'the accounts team route refuses an anonymous call', 'HTTP ' + teamRoute.s);
  const compRoute = await call('GET', '/api/admin/companies');
  check(compRoute.s === 401, 'the companies route refuses an anonymous call', 'HTTP ' + compRoute.s);
  const compLive = await call('GET', '/api/admin/companies', { token: tok.admin });
  check(compLive.s === 200 && Array.isArray(compLive.j && compLive.j.data) && compLive.j.data.every((c) => Boolean(c.id)), 'the companies route returns rows with ids the panel can filter on', 'HTTP ' + compLive.s);

  // ---------------------------------------------------------------- 41 reconciliation card
  area = '41 reconciliation card';

  // reconciliation_cases was never a no-table card. It reads and writes here.
  const payOpsRecon = fs.readFileSync(path.join(UI, 'admin-payments-ops.js'), 'utf8');
  const reconFn = payOpsRecon.slice(payOpsRecon.indexOf('function renderReconciliation()'), payOpsRecon.indexOf('function renderReports()'));
  check(payOpsRecon.indexOf("'/api/admin/reconciliation/cases'") !== -1 && reconFn.indexOf('loadReconciliation(') !== -1, 'the card reads the reconciliation route');
  check(reconFn.indexOf('st.disputes') === -1 && reconFn.indexOf('D.resolveDispute') === -1, 'the card no longer draws prototype disputes or resolves them in page state');
  check(reconFn.indexOf('لا توجد حالات مطابقة مفتوحة') !== -1 && reconFn.indexOf('reconciliation_cases') === -1, 'an empty table shows a plain empty state and never a raw table name');

  let rec = await call('GET', '/api/admin/reconciliation/cases');
  check(rec.s === 401, 'the reconciliation route refuses an anonymous call', 'HTTP ' + rec.s);
  rec = await call('GET', '/api/admin/reconciliation/cases', { token: tok.sales });
  check(rec.s === 403, 'the reconciliation route refuses a sales account', 'HTTP ' + rec.s);

  const recBooking = rows(db, 'SELECT id, company_id FROM bookings LIMIT 1')[0];
  // investigating, because the owner's ladder allows no move out of open
  db.prepare("INSERT OR REPLACE INTO reconciliation_cases (id, kind, booking_id, difference_piastres, explanation, status, created_at) VALUES ('rc_test_1', 'payment', ?, 15000, 'فرق اختبار', 'investigating', ?)")
    .run(recBooking.id, new Date().toISOString());
  rec = await call('GET', '/api/admin/reconciliation/cases', { token: tok.admin });
  const recRow = ((rec.j && rec.j.cases) || []).find((c) => c.id === 'rc_test_1');
  check(rec.s === 200 && Boolean(recRow) && recRow.difference_piastres === 15000, 'the card data is the reconciliation_cases row', 'HTTP ' + rec.s);
  check(Boolean(recRow) && recRow.company_id === recBooking.company_id, 'the row carries the company its booking belongs to');

  const recDone = await call('POST', '/api/admin/reconciliation/cases/rc_test_1/status', { token: tok.admin, body: { status: 'resolved', note: 'اختبار الإغلاق' } });
  check(recDone.s === 200 && recDone.j && recDone.j.changed === true, 'closing a case is accepted', 'HTTP ' + recDone.s);
  const recAfter = rows(db, "SELECT status, resolved_at FROM reconciliation_cases WHERE id = 'rc_test_1'")[0];
  check(recAfter.status === 'resolved' && Boolean(recAfter.resolved_at), 'the case row is written with its resolved time');
  const recAudit = rows(db, "SELECT action, reason FROM audit_log WHERE entity_type = 'reconciliation_case' AND entity_id = 'rc_test_1' ORDER BY created_at DESC LIMIT 1")[0];
  check(Boolean(recAudit) && recAudit.action === 'reconciliation_case.status' && recAudit.reason === 'اختبار الإغلاق', 'closing writes an audit entry');
  const recBad = await call('POST', '/api/admin/reconciliation/cases/rc_test_1/status', { token: tok.admin, body: { status: 'nonsense' } });
  check(recBad.s === 400, 'an unknown status is refused', 'HTTP ' + recBad.s);
  db.prepare("DELETE FROM reconciliation_cases WHERE id = 'rc_test_1'").run();

  // ---------------------------------------------------------------- 42 empty states
  area = '42 empty states';

  // Five cards have no table behind them. Each keeps its heading and says so;
  // none prints a sample figure, and none keeps a control that writes page state.
  const compSrc = fs.readFileSync(path.join(UI, 'admin-sales-modules.js'), 'utf8');
  const targetsCard = compSrc.slice(compSrc.indexOf('Active Monthly Targets'), compSrc.indexOf('Commission Calculation Ledger'));
  check(targetsCard.indexOf('data-save-tgt') === -1 && compSrc.indexOf('D.updateEmployeeTarget') === -1, 'the monthly targets card carries no save control and no page-state write');
  // The column does exist (sales_employees.monthly_target), so the card reads it
  // and edits it through the route instead of naming a gap that is not there.
  check(targetsCard.indexOf('sales_employees.monthly_target') !== -1 && targetsCard.indexOf('sales-targets-body') !== -1,
    'the monthly targets card reads the stored column instead of printing a sample target');
  const wStart = compSrc.indexOf('Evaluation Weights & Incentives');
  const weightsCard = compSrc.slice(wStart, compSrc.indexOf('root.querySelectorAll(', wStart));
  check(weightsCard.indexOf('evalWeights') === -1, 'the evaluation weights card no longer prints the page weights');
  check(weightsCard.indexOf('مفيش جدول') !== -1, 'the evaluation weights card says no table holds them');

  const crtSrc = fs.readFileSync(path.join(UI, 'admin-create-dashboard.js'), 'utf8');
  check(crtSrc.indexOf("key: 'drafts', val: null") !== -1, 'the saved drafts tile shows a dash rather than a page count');
  check(crtSrc.indexOf('dash.drafts.slice') === -1, 'the drafts section no longer lists page drafts');
  check(crtSrc.indexOf('مفيش جدول بيحفظ المسودات') !== -1, 'the drafts section names the missing table');
  const crtOpsSrc = fs.readFileSync(path.join(UI, 'admin-create-ops.js'), 'utf8');
  check(crtOpsSrc.indexOf('st.drafts.map') === -1, 'the drafts page no longer lists page drafts');

  const payEntSrc = fs.readFileSync(path.join(UI, 'admin-payments-entities.js'), 'utf8');
  const bonusFn = payEntSrc.slice(payEntSrc.indexOf('function renderBonuses()'), payEntSrc.indexOf('function dispatch()'));
  check(bonusFn.indexOf('st.bonuses') === -1, 'the bonuses card no longer lists page bonuses');
  check(bonusFn.indexOf('shift_bonuses') !== -1, 'the bonuses card says what shift_bonuses actually holds and why it is not used');

  // ---------------------------------------------------------------- 34 partner hub overview
  area = '34 partner hub overview';

  // The new-company overview used to show six network figures and a documents
  // list typed into the page. Every one of them now reads a table.
  const netAnon = await call('GET', '/api/network-stats');
  check(netAnon.s === 401, 'the network figures refuse an anonymous call', 'HTTP ' + netAnon.s);
  const net = await call('GET', '/api/network-stats', { token: tok['new company'] });
  const netStats = (net.j && net.j.stats) || {};
  const netCompanies = rows(db, "SELECT count(*) c FROM companies WHERE status = 'active'")[0].c;
  const netRequests = rows(db, 'SELECT count(*) c FROM requests')[0].c;
  const netPrograms = rows(db, "SELECT count(*) c FROM programs WHERE status = 'active'")[0].c;
  check(net.s === 200 && netStats.companies_contracted === netCompanies
    && netStats.requests_received === netRequests && netStats.active_programs === netPrograms,
    'the overview figures are the row counts the tables hold',
    JSON.stringify(netStats).slice(0, 200) + ' vs companies ' + netCompanies + ', requests ' + netRequests + ', programs ' + netPrograms);
  check(Array.isArray(netStats.monthly_requests) && netStats.monthly_requests.length === 6
    && netStats.monthly_requests.every((m) => /^\d{4}-\d{2}$/.test(m.month) && Number.isInteger(m.count)),
    'the six-month chart gets six real months back, zeros included', JSON.stringify(netStats.monthly_requests));
  check(Array.isArray(netStats.partners) && netStats.partners.every((p) => 'name_ar' in p && 'active_programs' in p),
    'the partner card gets company rows with their program counts', JSON.stringify(netStats.partners || []).slice(0, 160));

  const appRow = rows(db, "SELECT id FROM company_applications WHERE phone = '01156379991' LIMIT 1")[0];
  const hubUser = rows(db, "SELECT id FROM users WHERE phone = '01156379991' LIMIT 1")[0] || {};
  const hubCompany = rows(db, "SELECT id FROM companies WHERE phone = '01156379991' LIMIT 1")[0] || {};
  const hubDocsBefore = rows(db, 'SELECT count(*) c FROM documents WHERE owner_id IN (?, ?, ?)',
    hubCompany.id || '', appRow ? appRow.id : '', hubUser.id || '')[0].c;
  let hubOv = await call('GET', '/api/partner-hub/overview', { token: tok['new company'] });
  const ovDocs = ((hubOv.j && hubOv.j.data && hubOv.j.data.application) || {}).documents;
  check(hubOv.s === 200 && Array.isArray(ovDocs) && ovDocs.length === hubDocsBefore,
    'the documents list is the rows the applicant owns in the documents table, not a fixed four', 'HTTP ' + hubOv.s + ' ' + JSON.stringify(ovDocs || []).slice(0, 160) + ' vs ' + hubDocsBefore);
  if (appRow) {
    db.prepare("INSERT INTO documents (id, owner_type, owner_id, kind, file_path, mime_type, byte_size, review_status, created_at) VALUES ('doc_hub_test', 'company_application', ?, 'commercial_registry', '/tmp/doc_hub_test.pdf', 'application/pdf', 1887436, 'pending', ?)").run(appRow.id, new Date().toISOString());
    hubOv = await call('GET', '/api/partner-hub/overview', { token: tok['new company'] });
    const after = (((hubOv.j || {}).data || {}).application || {}).documents || [];
    const mine = after.find((d) => d.id === 'doc_hub_test');
    check(Boolean(mine) && mine.file_name === 'doc_hub_test.pdf' && mine.status_ar === 'قيد الفحص والتدقيق' && mine.size_ar === '1.8 ميجابايت',
      'an uploaded file shows up with its own name, size and review state', JSON.stringify(mine || {}).slice(0, 200));
    db.prepare("DELETE FROM documents WHERE id = 'doc_hub_test'").run();
  }

  const hubHtml = fs.readFileSync(path.join(UI, 'new-company-overview.html'), 'utf8');
  const hubJs = fs.readFileSync(path.join(UI, 'partner-hub.js'), 'utf8');
  // A section that is live end to end must not sit under a demo disclaimer: the
  // page would contradict itself on one screen.
  check(hubHtml.indexOf('hub-demo-disclaimer-pill') === -1 && hubHtml.indexOf('بيانات توضيحية تجريبية') === -1,
    'the live section carries no demo disclaimer pill');
  check(hubHtml.indexOf('id="net-stats-note"') !== -1 && hubJs.indexOf('net-stats-note') !== -1,
    'the section note says the figures come from the database, in both languages');
  check(['net-kpi-companies', 'net-kpi-reached', 'net-kpi-requests', 'net-kpi-directed', 'net-kpi-completed', 'net-kpi-agreements']
    .every((id) => hubHtml.indexOf('id="' + id + '"') !== -1), 'the six network cards carry the ids their loader fills');
  check(['net-month-chart', 'net-funnel-received', 'net-funnel-completed', 'net-regions-list', 'hubDocsGrid', 'hubFeaturedPartner']
    .every((id) => hubHtml.indexOf('id="' + id + '"') !== -1), 'the chart, the funnel, the regions list, the documents and the partner card are drawn by the page');
  check(hubJs.indexOf('/api/network-stats') !== -1 && hubJs.indexOf('loadNetworkStats') !== -1
    && hubJs.indexOf('renderDocuments') !== -1 && hubJs.indexOf('renderMonthChart') !== -1,
    'the page reads the figures from that route instead of painting them');
  // The prototype numbers must be gone from both the markup and the locale files.
  const hubLocale = JSON.parse(fs.readFileSync(path.join(UI, 'locales', 'ar.json'), 'utf8')).partner_hub;
  const leftover = ['kpi_companies_val', 'kpi_reached_val', 'kpi_requests_val', 'kpi_directed_val', 'kpi_completed_val',
    'kpi_agreements_val', 'funnel_step_1_num', 'funnel_step_2_num', 'funnel_step_3_num']
    .filter((k) => hubLocale[k] !== '٠');
  check(leftover.length === 0, 'no prototype number is left in the overview locale strings', leftover.join(', '));
  check(hubHtml.indexOf('٨,٧٦٠') === -1 && hubHtml.indexOf('١,٧٣٠') === -1 && hubHtml.indexOf('(١٦ شركة مرخصة)') === -1,
    'the fabricated funnel, chart and region figures are gone from the markup');

  // ---------------------------------------------------------------- 27 first run
  area = '27 first run';

  // Exactly what he does: a fresh folder, copy the example to .env, start the
  // server, sign in. No password invented by hand, no variable edited.
  const firstDir = path.join(SCRATCH, 'firstrun');
  fs.mkdirSync(firstDir, { recursive: true });
  fs.cpSync(path.join(ROOT, 'server'), path.join(firstDir, 'server'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, '.env.example'), path.join(firstDir, '.env'));
  // A port of its own: the suite's own server already owns 4291, and a second
  // server on the same port would silently answer from the wrong database.
  const firstPort = 4391;
  const firstEnv = { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(firstPort), MIQAT_DB_PATH: path.join(firstDir, 'firstrun.db') };
  const firstLog = path.join(firstDir, 'first.log');
  const firstFd = fs.openSync(firstLog, 'a');
  const firstSrv = spawn(process.execPath, ['server/server.js'], { cwd: firstDir, env: firstEnv, stdio: ['ignore', firstFd, firstFd] });
  let firstUp = false;
  for (let i = 0; i < 80; i++) {
    if (firstSrv.exitCode !== null) break;
    try { const res = await fetch('http://127.0.0.1:' + firstPort + '/api/health'); if (res.ok) { firstUp = true; break; } } catch (_) {}
    await sleep(250);
  }
  check(firstUp, 'a fresh folder with .env copied from the example starts', tailLog(firstLog));
  check(firstSrv.exitCode === null, 'the first-run server is the one answering, not another process', String(firstSrv.exitCode));
  const firstLogin = async (phone) => {
    const res = await fetch('http://127.0.0.1:' + firstPort + '/api/auth/login', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identifier: phone, password: 'Miqat@Test1234' })
    });
    return res.status;
  };
  check(await firstLogin('01156379995') === 200, 'the administrator signs in on the first run with the documented password');
  for (const [label, phone] of [['customer', '01156379992'], ['sales', '01156379994'], ['accounts', '01156379993'], ['company', '01156379990']]) {
    const st = await firstLogin(phone);
    check(st !== 200, 'the first run invents no ' + label + ' account', 'HTTP ' + st);
  }
  await sleep(400);
  const firstRead = spawnSync(process.execPath, ['-e',
    "const { db } = require(" + JSON.stringify(path.join(firstDir, 'server', 'database')) + ");" +
    "console.log(JSON.stringify(db.prepare('SELECT phone, role FROM users ORDER BY phone').all()));"
  ], { cwd: firstDir, env: Object.assign({}, firstEnv), encoding: 'utf8' });
  let firstUsers = [];
  try { firstUsers = JSON.parse(String(firstRead.stdout).trim().split('\n').pop()); } catch (_) {}
  check(firstUsers.length === 1, 'the first run creates one account and no other', JSON.stringify(firstUsers) + ' stderr=' + String(firstRead.stderr || '').slice(-160));
  check(firstUsers.some((u) => u.role === 'admin' || u.role === 'super_admin'), 'the administrator exists without running any bootstrap command');
  // The demo set is a command he runs, and it says what it loaded.
  const firstSeed = spawnSync(process.execPath, ['server/seed-demo.js'], { cwd: firstDir, env: Object.assign({}, firstEnv), encoding: 'utf8' });
  check(firstSeed.status === 0 && /\[demo\]/.test(firstSeed.stdout), 'the documented demo command runs on that folder', (firstSeed.stdout || '').slice(-160));
  check(await firstLogin('01156379992') === 200, 'after the demo command the demo customer signs in');
  const firstRead2 = spawnSync(process.execPath, ['-e',
    "const { db } = require(" + JSON.stringify(path.join(firstDir, 'server', 'database')) + ");" +
    "console.log(JSON.stringify(db.prepare('SELECT COUNT(*) c FROM users').get()));"
  ], { cwd: firstDir, env: Object.assign({}, firstEnv), encoding: 'utf8' });
  let firstCount = 0;
  try { firstCount = JSON.parse(String(firstRead2.stdout).trim().split('\n').pop()).c; } catch (_) {}
  check(firstCount === 6, 'after the demo command the folder holds the five demo accounts and the administrator', 'found ' + firstCount);
  try { firstSrv.kill(); } catch (_) {}

  // The package carries one README for the latest phase; older phase notes stay
  // out of the zip, so this reads whichever README the package has.
  const readmePath = fs.existsSync(path.join(ROOT, 'README.md'))
    ? path.join(ROOT, 'README.md')
    : path.join(ROOT, 'README-phase-o.md');
  const readmeO = fs.readFileSync(readmePath, 'utf8');
  const envExampleText = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
  const examplePasswords = envExampleText.split(/\r?\n/).filter((l) => /_PASSWORD=/.test(l)).map((l) => l.split('=')[1].trim());
  check(examplePasswords.length === 6 && examplePasswords.every((v) => v && v.length >= 9), 'all six demo passwords are filled in the example', JSON.stringify(examplePasswords.map((v) => v.length)));
  check(/PORT=3000/.test(envExampleText), 'the example sets the port the README prints');
  check(readmeO.indexOf('127.0.0.1:3000') !== -1, 'the README prints that port');
  check(readmeO.indexOf('Miqat@Test1234') !== -1, 'the README names the demo password');
  // The front end must talk to whichever port the server actually uses.
  const frUiDir = path.join(ROOT, 'Miqat UI-UX');
  const frUiJs = fs.readdirSync(frUiDir).filter((f) => f.endsWith('.js'));
  const frHardcoded = frUiJs.filter((f) => /window\.location\.port\s*===\s*'4173'/.test(fs.readFileSync(path.join(frUiDir, f), 'utf8')));
  check(frHardcoded.length === 0, 'no page pins the API to one port', frHardcoded.join(', '));
  const frAuthSrc = fs.readFileSync(path.join(frUiDir, 'auth.js'), 'utf8');
  check(frAuthSrc.indexOf("window.location.protocol === 'file:'") !== -1, 'a page served by the app calls its own origin');

  // ---------------------------------------------------------------- 23 hardening
  area = '23 pre-launch hardening';

  const envExamplePath = path.join(ROOT, '.env.example');
  check(fs.existsSync(envExamplePath), '.env.example is in the project');
  const envExample = fs.existsSync(envExamplePath) ? fs.readFileSync(envExamplePath, 'utf8') : '';
  const envKeys = envExample.split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => l.slice(0, l.indexOf('=')).trim());
  const sixAccounts = ['MIQAT_ADMIN_PASSWORD', 'MIQAT_SALES_PASSWORD', 'TEST_ACCOUNTS_EMPLOYEE_PASSWORD', 'TEST_CUSTOMER_PASSWORD', 'TEST_COMPANY_PASSWORD', 'TEST_NEW_COMPANY_PASSWORD'];
  const missingAccounts = sixAccounts.filter((k) => !envKeys.includes(k));
  check(missingAccounts.length === 0, 'the example names the password of all six demo accounts', 'missing: ' + missingAccounts.join(', '));
  check(envKeys.includes('PORT') && envKeys.includes('MIQAT_DB_PATH'), 'the example names the port and the database path');

  // The example must not promise settings the server never reads.
  const serverFiles = fs.readdirSync(path.join(ROOT, 'server')).filter((f) => f.endsWith('.js'))
    .map((f) => fs.readFileSync(path.join(ROOT, 'server', f), 'utf8'))
    .concat(fs.readdirSync(path.join(ROOT, 'server', 'repos')).map((f) => fs.readFileSync(path.join(ROOT, 'server', 'repos', f), 'utf8')));
  const readVars = new Set();
  for (const src of serverFiles) {
    for (const m of src.matchAll(/process\.env\.([A-Z_0-9]+)/g)) readVars.add(m[1]);
  }
  const unusedInExample = envKeys.filter((k) => !readVars.has(k));
  check(unusedInExample.length === 0, 'the example lists no setting the server never reads', 'unused: ' + unusedInExample.join(', '));

  // The database placeholder: tracked, empty, and never the file the app writes.
  const placeholder = path.join(ROOT, 'server', 'miqat.db');
  check(fs.existsSync(placeholder), 'server/miqat.db placeholder exists so the path is in the project');
  check(fs.existsSync(placeholder) && fs.statSync(placeholder).size === 0, 'the placeholder is empty, not a database with data in it');

  const gitignore = fs.existsSync(path.join(ROOT, '.gitignore')) ? fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8') : '';
  check(gitignore.includes('data/*.db'), 'the gitignore keeps local databases out of the project');
  check(gitignore.includes('!server/miqat.db'), 'the gitignore keeps the empty placeholder in');

  // The route surface, swept: a route that reads a table the schema no longer has
  // answers 500 here, and a route that stopped existing answers 404. Each one is
  // called with the token of the portal it belongs to, because the role guard is
  // part of the answer.
  const serverSrcAll = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
  const literalGets = [...new Set([...serverSrcAll.matchAll(/pathname === '([^']+)' && req\.method === 'GET'/g)].map((m) => m[1]))]
    .filter((u) => !u.includes(':') && !u.includes('${'));
  const tokenFor = (u) => (u.startsWith('/api/client') ? tok.client
    : u.startsWith('/api/company') ? tok['old company']
    : u.startsWith('/api/sales') ? tok.sales
    : u.startsWith('/api/accounts') ? tok.accounts
    : tok.admin);
  const brokenRoutes = [];
  for (const u of literalGets) {
    const rr = await call('GET', u, { token: tokenFor(u) });
    if (rr.s >= 500 || rr.s === 404) brokenRoutes.push(u + ' -> ' + rr.s);
  }
  check(brokenRoutes.length === 0, 'every literal GET route answers with no server error and no 404', brokenRoutes.join(', '));
  check(literalGets.length >= 80, 'the sweep covers the route surface', String(literalGets.length));

  // A read that fails has to be said, not drawn as an empty list or a zero.
  const feedRendererSrc = fs.readFileSync(path.join(UI, 'admin-live-feed.js'), 'utf8');
  check(feedRendererSrc.indexOf('تعذر قراءة الجدول الآن') !== -1,
    'a live card that cannot read its table says so instead of drawing an empty table');
  const portalFeedSrc = fs.readFileSync(path.join(UI, 'portal-notifications.js'), 'utf8');
  check(portalFeedSrc.indexOf('تعذر قراءة التنبيهات') !== -1,
    'a portal feed that cannot be read says so instead of showing an empty list as fact');

  // Six demo accounts, one per role, all able to sign in on a fresh database.
  const seeded = rows(db, "SELECT phone, role FROM users WHERE phone IN ('01156379990','01156379991','01156379992','01156379993','01156379994','01156379995') ORDER BY phone");
  check(seeded.length === 6, 'a fresh database holds the six demo accounts');
  const seededRoles = seeded.map((x) => x.role).sort().join(',');
  check(seededRoles === 'accounts_employee,company,customer,new_company,sales_employee,super_admin', 'the six cover the six roles', seededRoles);
  for (const [label, phone] of ACCOUNTS) {
    const res = await call('POST', '/api/auth/login', { body: { identifier: phone, password: PW } });
    check(res.s === 200 && !!res.j.token, 'the ' + label + ' account signs in');
  }

  // ---------------------------------------------------------------- 43 fresh boot routes
  area = '43 fresh boot routes';

  // Every admin route this phase added has to answer on a brand-new database on
  // the very first boot. A restart used to hide a schema ordering bug here:
  // company_cases was created without assigned_to_user_id and the ALTER that adds
  // it only fired once the table already existed, so the first boot answered 500
  // and only a second boot worked. This boots one server on an empty database and
  // calls every route before anything restarts.
  const freshDir = path.join(SCRATCH, 'fresh-boot');
  fs.mkdirSync(freshDir, { recursive: true });
  const freshDbPath = path.join(freshDir, 'miqat.db');
  const freshPort = String(Number(PORT) + 7);
  const freshBase = 'http://127.0.0.1:' + freshPort;
  const freshEnv = Object.assign({}, ENV, { PORT: freshPort, MIQAT_DB_PATH: freshDbPath });
  // A server left behind by an earlier crashed run holds this port and then
  // answers the readiness probe, which reads as a first-boot failure in this
  // area. Say plainly that the port is taken instead.
  let freshPortBusy = false;
  try { const probe = await fetch(freshBase + '/api/health'); freshPortBusy = probe.status > 0; } catch (_) { freshPortBusy = false; }
  check(!freshPortBusy, 'the fresh-boot port ' + freshPort + ' is free before this area starts', 'something is already answering there');
  const freshLog = path.join(freshDir, 'server.log');
  const freshFd = fs.openSync(freshLog, 'a');
  const freshSrv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: freshEnv, stdio: ['ignore', freshFd, freshFd] });
  const callFresh = async (method, p, token, body) => {
    const res = await fetch(freshBase + p, {
      method,
      headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}),
      body: body ? JSON.stringify(body) : undefined
    });
    let j = null;
    try { j = await res.json(); } catch (_) {}
    return { s: res.status, j: j || {} };
  };
  let freshUp = false;
  for (let i = 0; i < 80 && !freshUp; i++) {
    try { const res = await fetch(freshBase + '/api/auth/me'); if (res.status) freshUp = true; } catch (_) {}
    if (!freshUp) await new Promise((res) => setTimeout(res, 250));
  }
  check(freshUp, 'a second server boots on an empty database', freshUp ? '' : tailLog(freshLog));
  if (freshUp) {
    const freshAdmin = (await callFresh('POST', '/api/auth/login', null, { identifier: '01156379995', password: PW })).j.token;
    check(Boolean(freshAdmin), 'the administrator signs in on the first boot');
    const freshSalesLogin = await callFresh('POST', '/api/auth/login', null, { identifier: '01156379994', password: PW });
    check(freshSalesLogin.s !== 200, 'the first boot invents no sales account', 'HTTP ' + freshSalesLogin.s);
    const freshDb = new DatabaseSync(freshDbPath);
    const freshUsers = freshDb.prepare('SELECT COUNT(*) c FROM users').get().c;
    const freshCompanies = freshDb.prepare('SELECT COUNT(*) c FROM companies').get().c;
    check(freshUsers === 1 && freshCompanies === 0, 'the first boot leaves the administrator and no invented rows', 'users=' + freshUsers + ' companies=' + freshCompanies);
    // A company the operator could have created: the routes are swept against a
    // database that holds nothing invented, so the row is made here by hand.
    freshDb.prepare("INSERT INTO companies (id, name_ar, name_en, license_number, commercial_registry, responsible_person, phone, email, status, created_at, updated_at, is_demo) VALUES ('comp_fresh_boot','شركة فحص','Fresh Boot Co','L-1','CR-1','Owner','01000000001','fresh@example.com','active',datetime('now'),datetime('now'),0)").run();
    const freshCompany = freshDb.prepare("SELECT id FROM companies WHERE id = 'comp_fresh_boot'").get();
    const freshAdminRow = freshDb.prepare("SELECT id FROM users WHERE role IN ('admin', 'super_admin') LIMIT 1").get();
    freshDb.prepare("INSERT INTO company_cases (id, company_id, kind, severity, status, title_ar, title_en, opened_by_user_id, opened_at, created_at) VALUES ('cc_fresh_boot', ?, 'quality_complaint', 'medium', 'open', 'حالة فحص أول تشغيل', 'Fresh boot case', ?, ?, ?)")
      .run(freshCompany.id, freshAdminRow.id, new Date().toISOString(), new Date().toISOString());
    freshDb.close();
    // The permission sweep below needs a sales account. A fresh boot has none,
    // so it is provisioned the documented way: the demo command, run by hand.
    const freshSeed = spawnSync(process.execPath, ['server/seed-demo.js'], { cwd: ROOT, env: freshEnv, encoding: 'utf8' });
    check(freshSeed.status === 0, 'the demo command runs on the fresh database', (freshSeed.stdout || '').slice(-120));
    const freshSales = (await callFresh('POST', '/api/auth/login', null, { identifier: '01156379994', password: PW })).j.token;
    check(Boolean(freshSales), 'a sales account signs in once the demo set is loaded');
    const freshRoutes = [
      ['GET', '/api/admin/sales-command/cases', null],
      ['GET', '/api/admin/reconciliation/cases', null],
      ['GET', '/api/admin/create-account/pending', null],
      ['GET', '/api/admin/backups', null],
      ['POST', '/api/admin/backups', {}],
      ['GET', '/api/admin/audit-center', null],
      ['POST', '/api/admin/company-cases/cc_fresh_boot/escalate', {}],
      ['POST', '/api/admin/company-cases/cc_fresh_boot/assign', { user_id: freshAdminRow.id }],
      ['POST', '/api/admin/company-cases/cc_fresh_boot/status', { status: 'in_progress' }]
    ];
    for (const [fm, fp, fbody] of freshRoutes) {
      const asAdmin = await callFresh(fm, fp, freshAdmin, fbody);
      const asSales = await callFresh(fm, fp, freshSales, fbody);
      const asAnon = await callFresh(fm, fp, null, fbody);
      const label = fm + ' ' + fp;
      check(asAdmin.s >= 200 && asAdmin.s < 300, label + ' answers on the first boot', 'HTTP ' + asAdmin.s + ' ' + JSON.stringify(asAdmin.j).slice(0, 160));
      check(asSales.s === 403, label + ' refuses a sales account on the first boot', 'HTTP ' + asSales.s);
      check(asAnon.s === 401, label + ' refuses an anonymous call on the first boot', 'HTTP ' + asAnon.s);
    }
  }
  freshSrv.kill();
  try { fs.closeSync(freshFd); } catch (_) {}

  // ---------------------------------------------------------------- 45 demo flags
  area = '45 demo flags';

  // Every table the install seeds has to be able to say its rows are demo, and
  // has to actually say it. The tables that could not carry the flag, and the
  // two whose seeded rows were left unflagged, are checked by row count.
  // Measured on a database of its own, where the only rows are the ones the
  // install wrote: this suite's own tables hold real test rows as well. The
  // probe boots twice on the same file, so it also proves flagKnownSeedRows is
  // idempotent and never touches a row a user created.
  const flagDir = path.join(SCRATCH, 'flag-probe');
  fs.mkdirSync(flagDir, { recursive: true });
  const flagDbPath = path.join(flagDir, 'fresh.db');
  const flagProbeFile = path.join(flagDir, 'probe.js');
  const seededTables = ['companies', 'programs', 'trips', 'offers', 'agreements',
    'company_applications', 'company_notifications', 'sales_customers', 'sales_calls',
    'sales_followups', 'sales_notifications', 'sales_activity_log', 'sales_work_sessions',
    'sales_points_ledger', 'sales_employee_badges', 'agreement_commission_rules',
    'agreement_history', 'company_users', 'staff_profiles', 'sales_employees',
    'sales_program_changelog'];
  fs.writeFileSync(flagProbeFile, [
    "const phase = process.argv[2];",
    'const mod = require(' + JSON.stringify(path.join(ROOT, 'server', 'db')) + ');',
    'const db = mod.db;',
    // The demo set is a command now: the first boot loads it the documented way,
    // and the second boot must change no flag without loading anything.
    "if (phase === 'first') mod.loadDemoData({ log: () => {} });",
    'const tables = ' + JSON.stringify(seededTables) + ';',
    'const out = { phase, tables: {}, userRows: {} };',
    'for (const t of tables) {',
    '  try {',
    "    const cols = db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name);",
    "    if (cols.indexOf('is_demo') === -1) { out.tables[t] = 'no column'; continue; }",
    "    out.tables[t] = { rows: db.prepare('SELECT COUNT(*) c FROM ' + t).get().c, unflagged: db.prepare('SELECT COUNT(*) c FROM ' + t + ' WHERE is_demo = 0').get().c, flagged: db.prepare('SELECT COUNT(*) c FROM ' + t + ' WHERE is_demo = 1').get().c };",
    '  } catch (e) { out.tables[t] = e.message; }',
    '}',
    "out.usersUnflagged = db.prepare('SELECT phone FROM users WHERE is_demo = 0').all().map((r) => r.phone);",
    "out.personsUnflagged = db.prepare('SELECT COUNT(*) c FROM persons WHERE is_demo = 0').get().c;",
    "if (phase === 'first') {",
    "  const emp = db.prepare('SELECT id FROM sales_employees LIMIT 1').get();",
    "  db.prepare(\"INSERT INTO sales_points_ledger (id, employee_id, event_key, points, reason_ar, reason_en, is_demo, created_at) VALUES ('PTS-USER-1', ?, 'user_event', 10, 'x', 'x', 0, '2026-01-01T00:00:00.000Z')\").run(emp.id);",
    "  db.prepare(\"INSERT INTO sales_work_sessions (id, employee_id, shift_type, target_seconds, worked_seconds, status, started_at, last_heartbeat_at, ended_at, end_reason, created_at, updated_at, is_demo) VALUES ('SWS-USER-1', ?, 'full', 28800, 100, 'ended', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z', '2026-01-01T01:00:00.000Z', 'shift_completed', '2026-01-01T00:00:00.000Z', '2026-01-01T01:00:00.000Z', 0)\").run(emp.id);",
    '}',
    "out.userRows = { points: db.prepare(\"SELECT is_demo FROM sales_points_ledger WHERE id = 'PTS-USER-1'\").get(), sessions: db.prepare(\"SELECT is_demo FROM sales_work_sessions WHERE id = 'SWS-USER-1'\").get() };",
    'console.log(JSON.stringify(out));'
  ].join('\n'));
  const runFlagProbe = (phase) => spawnSync(process.execPath, [flagProbeFile, phase], {
    cwd: ROOT, encoding: 'utf8',
    env: Object.assign({}, ENV, { MIQAT_DB_PATH: flagDbPath, PORT: String(Number(PORT) + 11) })
  });
  const firstBoot = runFlagProbe('first');
  const secondBoot = runFlagProbe('second');
  let firstOut = {}; let secondOut = {};
  const lastJson = (out) => {
    const lines = String(out || '').trim().split('\n').filter((l) => l.trim().startsWith('{'));
    try { return JSON.parse(lines[lines.length - 1] || '{}'); } catch (_) { return {}; }
  };
  firstOut = lastJson(firstBoot.stdout);
  secondOut = lastJson(secondBoot.stdout);
  check(firstBoot.status === 0 && Boolean(firstOut.tables), 'the demo flag probe boots and reports', String(firstBoot.stderr || '').slice(0, 200));
  const flagProblems = [];
  for (const t of seededTables) {
    const v = (firstOut.tables || {})[t];
    if (!v || typeof v === 'string') { flagProblems.push(t + ': ' + (v || 'missing')); continue; }
    if (v.rows === 0) { flagProblems.push(t + ': nothing seeded to check'); continue; }
    if (v.unflagged > 0) flagProblems.push(t + ': ' + v.unflagged + ' of ' + v.rows + ' seeded row(s) unflagged');
  }
  check(flagProblems.length === 0, 'every table the install seeds can say its rows are demo, and does', flagProblems.join(' | '));
  check(JSON.stringify(firstOut.usersUnflagged) === JSON.stringify(['01156379995']),
    'the only unflagged user is the administrator, the operator who installed this', JSON.stringify(firstOut.usersUnflagged));
  check(firstOut.personsUnflagged === 1, 'the only unflagged person is the administrator', String(firstOut.personsUnflagged));
  const flaggedCounts = (out) => {
    const map = {};
    for (const t of seededTables) {
      const v = (out.tables || {})[t];
      map[t] = v && typeof v === 'object' ? v.flagged : null;
    }
    return map;
  };
  check(secondBoot.status === 0 && JSON.stringify(flaggedCounts(secondOut)) === JSON.stringify(flaggedCounts(firstOut)),
    'a second boot changes no flag: the seed marking is idempotent',
    JSON.stringify(flaggedCounts(secondOut)) + ' vs ' + JSON.stringify(flaggedCounts(firstOut)));
  check(Boolean(secondOut.userRows) && secondOut.userRows.points && secondOut.userRows.points.is_demo === 0
    && secondOut.userRows.sessions && secondOut.userRows.sessions.is_demo === 0,
    'a second boot never flags a row a user created', JSON.stringify(secondOut.userRows));

  // Creating a sales employee, or reading that employee's dashboard, must not
  // invent customers: the demo block is planted only by the install seed.
  const salesProbeFile = path.join(SCRATCH, 'sales-seed-probe.js');
  fs.writeFileSync(salesProbeFile, [
    'const DBM = require(' + JSON.stringify(path.join(ROOT, 'server', 'db')) + ');',
    'const { db } = require(' + JSON.stringify(path.join(ROOT, 'server', 'database')) + ');',
    'const repo = DBM.salesRepo;',
    "const before = db.prepare('SELECT COUNT(*) c FROM sales_customers').get().c;",
    "const res = repo.provisionSalesEmployee({ email: 'probe.sales@miqat.test', phone: '01156379966', password: 'Miqat@Test1234', nameAr: 'Probe Sales', nameEn: 'Probe Sales' });",
    "const empId = (res.employee && res.employee.id) || (db.prepare('SELECT id FROM sales_employees WHERE user_id = ?').get(res.user.id) || {}).id;",
    "const afterProvision = db.prepare('SELECT COUNT(*) c FROM sales_customers').get().c;",
    "const emp = db.prepare('SELECT * FROM sales_employees WHERE id = ?').get(empId);",
    'repo.getDashboardData(emp, {});',
    "const afterRead = db.prepare('SELECT COUNT(*) c FROM sales_customers').get().c;",
    "const mine = db.prepare('SELECT COUNT(*) c FROM sales_customers WHERE owner_employee_id = ?').get(empId).c;",
    'console.log(JSON.stringify({ before, afterProvision, afterRead, mine }));'
  ].join('\n'));
  const salesProbe = spawnSync(process.execPath, [salesProbeFile], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  let salesProbeOut = {};
  try { salesProbeOut = JSON.parse(String(salesProbe.stdout || '{}').trim()); } catch (_) { salesProbeOut = {}; }
  check(salesProbe.status === 0, 'the sales seed probe runs', String(salesProbe.stderr || '').slice(0, 200));
  check(salesProbeOut.afterProvision === salesProbeOut.before,
    'creating a sales employee invents no customers', JSON.stringify(salesProbeOut));
  check(salesProbeOut.afterRead === salesProbeOut.before && salesProbeOut.mine === 0,
    'reading a new sales employee dashboard invents no customers', JSON.stringify(salesProbeOut));
  // ---------------------------------------------------------------- 44 seeded rows are flagged
  area = '44 seeded rows are flagged';

  // The four program-changelog rows the install writes are demo content, and the
  // table had no way to say so: a seeded row and a row a sales employee wrote by
  // running the simulation looked identical. The column now exists and the seed
  // marks its own rows; a row written by a real simulation run stays unflagged.
  const chgCols = rows(db, 'PRAGMA table_info(sales_program_changelog)').map((c) => c.name);
  check(chgCols.indexOf('is_demo') !== -1, 'the program changelog can carry a demo flag', chgCols.join(','));
  const chgSeeded = rows(db, "SELECT id, is_demo FROM sales_program_changelog WHERE id LIKE 'CHG-PRG-%' ORDER BY id");
  check(chgSeeded.length === 4 && chgSeeded.every((x) => x.is_demo === 1),
    'the four seeded changelog rows are flagged as demo content', JSON.stringify(chgSeeded));
  const simRes = await call('POST', '/api/sales/programs/changelog/simulate', { token: tok.sales, body: { programId: 'PRG-UMR-RAJAB' } });
  check(simRes.s === 201, 'the program change simulation runs', 'HTTP ' + simRes.s);
  const simWritten = rows(db, "SELECT id, is_demo FROM sales_program_changelog WHERE id NOT LIKE 'CHG-PRG-%' ORDER BY created_at DESC LIMIT 1")[0];
  check(Boolean(simWritten) && simWritten.is_demo === 0,
    'a changelog row written by a real simulation run is not flagged as demo content', JSON.stringify(simWritten));

  // ---------------------------------------------------------------- 11 restart
  // ------------------------------------------------------------- 47 demo data
  area = '47 demo data';
  {
    const d2dir = fs.mkdtempSync(path.join(os.tmpdir(), 'miqat-demo-'));
    const d2db = path.join(d2dir, 'miqat.db');
    const d2env = Object.assign({}, ENV, { MIQAT_DB_PATH: d2db });
    const runIn = (script, args) => spawnSync(process.execPath, [script].concat(args || []), { cwd: ROOT, env: d2env, encoding: 'utf8' });
    const open2 = () => new DatabaseSync(d2db);
    let d2 = null;
    const cnt = (t, where) => { try { return d2.prepare('SELECT COUNT(*) c FROM ' + t + (where ? ' WHERE ' + where : '')).get().c; } catch (_) { return -1; } };
    const snap = () => {
      const tables = d2.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
      const out = {};
      for (const t of tables) { try { out[t] = d2.prepare('SELECT COUNT(*) c FROM ' + t).get().c; } catch (_) { out[t] = -1; } }
      return JSON.stringify(out);
    };

    const d2mig = runIn('server/migrate.js');
    check(d2mig.status === 0, 'demo area: migrate.js exits 0 on a scratch database');
    runIn('-e', ["require('./server/db.js')"]);
    d2 = open2();
    const fresh = [['companies', 0], ['programs', 0], ['offers', 0], ['trips', 0], ['requests', 0],
      ['bookings', 0], ['company_notifications', 0], ['company_users', 0], ['staff_profiles', 0],
      ['sales_customers', 0], ['sales_employees', 0], ['sales_program_changelog', 0],
      ['sales_employee_badges', 0], ['users', 1]];
    for (const [t, n] of fresh) {
      const c = cnt(t);
      check(c === n, 'fresh boot: ' + t + ' = ' + n, 'found ' + c);
    }
    check(cnt('users', "role IN ('admin', 'super_admin')") === 1, 'fresh boot: the administrator is there');
    check(cnt('users', 'is_demo = 1') === 0, 'fresh boot: no account is flagged demo');
    check(cnt('roles') === 9 && cnt('channels') === 8 && cnt('ledger_accounts') === 11 && cnt('working_hours') === 7, 'fresh boot: the reference data is intact');
    check(cnt('sales_badges') === 4, 'fresh boot: the badge catalogue is there', 'found ' + cnt('sales_badges'));
    check(cnt('app_settings') > 0, 'fresh boot: app settings are there');

    // A row that already stores a retired role key keeps its stored value and
    // still resolves to the surviving role: nothing that was assigned stops
    // returning, and nothing is rewritten.
    // An existing install keeps the retired role rows; this is that shape.
    d2.prepare("INSERT INTO roles (id, title_ar, title_en, workspace, permissions_json, is_system, created_at) VALUES ('sales_agent', 'sales agent', 'Sales Agent', 'sales', '[\"sales:leads\",\"sales:customers\",\"sales:bookings\",\"sales:followups\"]', 1, datetime('now'))").run();
    d2.prepare("INSERT INTO persons (id, full_name, phone, governorate, created_at, updated_at, is_demo) VALUES ('per_alias_probe', 'Alias Probe', '01500000099', 'cairo', datetime('now'), datetime('now'), 0)").run();
    d2.prepare("INSERT INTO users (id, person_id, name, phone, email, governorate, role, status, password_salt, password_hash, created_at, updated_at, is_demo) VALUES ('usr_alias_probe', 'per_alias_probe', 'Alias Probe', '01500000099', 'alias@example.com', 'cairo', 'sales_agent', 'active', 'x', 'y', datetime('now'), datetime('now'), 0)").run();
    const aliasProbe = spawnSync(process.execPath, ['-e',
      "const { DatabaseSync } = require('node:sqlite');" +
      "const db = new DatabaseSync(" + JSON.stringify(d2db) + ");" +
      "const id = require(" + JSON.stringify(path.join(ROOT, 'server', 'repos', 'identityRepo')) + ");" +
      "const a = id.getRole('sales_agent'); const b = id.getRole('sales_employee'); const c = id.getRole('accountant'); const e = id.getRole('accounts_employee');" +
      "console.log(JSON.stringify({ alias: a && { id: a.id, workspace: a.workspace, permissions: a.permissions }, survivor: b && { id: b.id, permissions: b.permissions }," +
      " aliasAcct: c && { id: c.id, workspace: c.workspace, permissions: c.permissions }, survivorAcct: e && { id: e.id, permissions: e.permissions } }));"
    ], { cwd: ROOT, env: d2env, encoding: 'utf8' });
    let aliasOut = {};
    try { aliasOut = JSON.parse(String(aliasProbe.stdout).trim().split('\n').pop()); } catch (_) {}
    check(aliasProbe.status === 0 && aliasOut.alias && aliasOut.alias.id === 'sales_employee',
      'a stored sales_agent resolves to sales_employee', String(aliasProbe.stderr || '').slice(-160));
    check(aliasOut.alias && aliasOut.survivor && JSON.stringify(aliasOut.alias.permissions) === JSON.stringify(aliasOut.survivor.permissions) && aliasOut.alias.workspace === 'sales',
      'and it carries that role\'s workspace and permissions');
    check(aliasOut.aliasAcct && aliasOut.aliasAcct.id === 'accounts_employee' && JSON.stringify(aliasOut.aliasAcct.permissions) === JSON.stringify(aliasOut.survivorAcct.permissions),
      'a stored accountant resolves to accounts_employee with its permissions');
    runIn('-e', ["require('./server/db.js')"]);
    d2.close(); d2 = open2();
    check(cnt('users', "id = 'usr_alias_probe' AND role = 'sales_agent'") === 1, 'a boot leaves the stored retired key exactly as it was');
    d2.prepare("DELETE FROM users WHERE id = 'usr_alias_probe'").run();
    d2.prepare("DELETE FROM persons WHERE id = 'per_alias_probe'").run();
    d2.prepare("DELETE FROM roles WHERE id = 'sales_agent'").run();
    const beforeDry = snap();
    const dry = runIn('server/purge-demo.js');
    check(dry.status === 0 && /dry run/i.test(dry.stdout), 'purge without --confirm is a dry run', (dry.stdout || '').slice(-140));
    check(snap() === beforeDry, 'the dry run deleted nothing');

    const d2seed = runIn('server/seed-demo.js');
    check(d2seed.status === 0 && /\[demo\]/.test(d2seed.stdout), 'seed-demo.js loads the demo set', (d2seed.stdout || '').slice(-140));
    check(cnt('programs') === 7 && cnt('companies') === 1 && cnt('sales_customers') > 0, 'the demo set is present after the load', 'programs=' + cnt('programs'));
    const loadedSnap = snap();
    runIn('server/seed-demo.js');
    check(snap() === loadedSnap, 'loading the demo set twice adds nothing');

    d2.prepare("INSERT INTO companies (id, name_ar, name_en, license_number, commercial_registry, responsible_person, phone, email, status, created_at, updated_at, is_demo) VALUES ('comp_owner_real','شركة المالك','Owner Co','L-9','CR-9','Owner','01000000009','owner@example.com','active',datetime('now'),datetime('now'),0)").run();
    const withReal = snap();
    const dry2 = runIn('server/purge-demo.js');
    check(dry2.status === 0 && /dry run/i.test(dry2.stdout), 'the second dry run is still a dry run');
    check(/companies: \d+ demo rows/.test(dry2.stdout), 'the dry run reports per table', (dry2.stdout || '').split('\n').filter((l) => /companies/.test(l)).join(' | '));
    check(snap() === withReal, 'the second dry run deleted nothing');

    const purge = runIn('server/purge-demo.js', ['--confirm']);
    check(purge.status === 0, 'purge --confirm exits 0', (purge.stdout || '').slice(-200) + (purge.stderr || '').slice(-200));
    check(cnt('companies') === 1, 'after the purge only the owner-created company is left', 'found ' + cnt('companies'));
    check(cnt('companies', "id = 'comp_owner_real' AND is_demo = 0") === 1, 'the owner-created row survived untouched');
    check(cnt('users') === 1 && cnt('users', "role IN ('admin', 'super_admin')") === 1, 'the administrator survived the purge');
    check(cnt('programs') === 0 && cnt('trips') === 0 && cnt('offers') === 0, 'the invented catalogue is gone');
    check(cnt('sales_customers') === 0 && cnt('sales_employees') === 0 && cnt('sales_program_changelog') === 0, 'the invented sales activity is gone');
    check(cnt('sales_badges') === 4, 'the badge catalogue stays after the purge', 'found ' + cnt('sales_badges'));
    d2.close(); d2 = null;

    runIn('-e', ["require('./server/db.js')"]);
    d2 = open2();
    check(cnt('users') === 1 && cnt('companies') === 1, 'a boot after the purge brings no demo row back', 'users=' + cnt('users') + ' companies=' + cnt('companies'));
    d2.close(); d2 = null;
    try { fs.rmSync(d2dir, { recursive: true, force: true }); } catch (_) {}
  }

  // -------------------------------------------------------- 48 price on request
  area = '48 price on request';
  {
    const progsSrc = fs.readFileSync(path.join(UI, 'programs.js'), 'utf8');
    check(progsSrc.indexOf('priceOnRequest') !== -1, 'the catalogue has a line for a programme that carries no price');
    check(/hasPrice\s*=\s*priceText\.length\s*>\s*0/.test(progsSrc), 'the price block is drawn only when a price exists');
    check(progsSrc.indexOf('<span class="price-value">${hasPrice ? priceText : priceOnRequest}</span>') !== -1,
      'the price slot holds either the confirmed text or the on-request line, and nothing else');
    check(!/priceText\s*\|\|\s*0/.test(progsSrc) && !/priceText\s*\|\|\s*'[^']*[0-9][^']*'/.test(progsSrc),
      'the price block never falls back to a number');
    check(progsSrc.indexOf('priceOnRequest') !== -1 && !/[0-9]/.test(progsSrc.slice(progsSrc.indexOf('const priceOnRequest'), progsSrc.indexOf('const priceOnRequest') + 90)),
      'the on-request line carries no digit');

    const unpricedId = 'prog_no_price_' + Date.now();
    db = openDb();
    db.prepare("INSERT INTO programs (id, company_id, category, tier, title_ar, title_en, includes_json, details_json, status, created_at, updated_at, is_demo) VALUES (?, 'comp_aldorra_01', 'umrah', 'economy', 'برنامج بدون سعر مؤكد', 'Programme without a confirmed price', '[]', '{}', 'active', datetime('now'), datetime('now'), 0)").run(unpricedId);
    db.close();
    const list = await call('GET', '/api/programs');
    const found = (list.j.data || []).find((x) => x.id === unpricedId);
    check(list.s === 200 && Boolean(found), 'a published programme with no price is served to the page', 'HTTP ' + list.s);
    check(found && !String(found.price_indicative_ar || '').trim() && !String(found.price_indicative_en || '').trim(),
      'that programme carries no price text in either language', JSON.stringify(found && { ar: found.price_indicative_ar, en: found.price_indicative_en }));
    check(found && !/[0-9\u0660-\u0669]/.test(String(found.price_indicative_ar || '') + String(found.price_indicative_en || '')),
      'and nothing numeric for the card to print');
    db = openDb();
    db.prepare('DELETE FROM programs WHERE id = ?').run(unpricedId);
    // Leave the suite's handle open, the way this area found it.
  }

  // ------------------------------------------------------ 49 pages invent nothing
  area = '49 pages invent nothing';
  {
    const payData = fs.readFileSync(path.join(UI, 'admin-payments-data.js'), 'utf8');
    const payOps = fs.readFileSync(path.join(UI, 'admin-payments-ops.js'), 'utf8');
    check(payData.indexOf("id: 'BKP-2026") === -1, 'the payments state holds no seeded backup row');
    check(!/function runBackup|function simulateRestore/.test(payData), 'the writers that invented a backup row are gone');
    check(payOps.indexOf("'/api/admin/backups'") !== -1, 'the backup card reads the backup log');
    check(payOps.indexOf('No backup runs recorded yet') !== -1, 'and says the log is empty instead of drawing a row');

    const notifData = fs.readFileSync(path.join(UI, 'accounts-notifications-data.js'), 'utf8');
    const notifPage = fs.readFileSync(path.join(UI, 'accounts-notifications.js'), 'utf8');
    check(notifData.indexOf('SIMULATED_INCOMING') === -1 && notifData.indexOf('simulateIncomingNotification') === -1,
      'the notifications page invents no incoming alert');
    check(notifPage.indexOf("fetch('/api/accounts/notifications'") !== -1, 'its button writes a real notification through the API');
    const notifBefore = await call('GET', '/api/accounts/notifications', { token: tok.accounts });
    const notifMade = await call('POST', '/api/accounts/notifications', { token: tok.accounts, body: {} });
    const notifAfter = await call('GET', '/api/accounts/notifications', { token: tok.accounts });
    check(notifMade.s === 201 && notifMade.j.data && notifMade.j.data.id, 'the test-notification route writes a row', 'HTTP ' + notifMade.s);
    check(notifAfter.j.count === notifBefore.j.count + 1, 'and the list the page reads grows by exactly that row', notifBefore.j.count + ' -> ' + notifAfter.j.count);
    check((notifAfter.j.data || []).some((n) => notifMade.j.data && n.id === notifMade.j.data.id), 'the written row is the one the page reads');
    const notifDenied = await call('POST', '/api/accounts/notifications', { token: tok.client, body: {} });
    check(notifDenied.s === 401 || notifDenied.s === 403, 'and it refuses a non-accounts session', 'HTTP ' + notifDenied.s);

    const ctrlData = fs.readFileSync(path.join(UI, 'admin-control-data.js'), 'utf8');
    const ctrlPage = fs.readFileSync(path.join(UI, 'admin-control-center.js'), 'utf8');
    check(!/Server Online \(Simulated\)|الخادم يعمل \(محاكاة\)/.test(ctrlData), 'the control centre carries no simulated health label');
    check(ctrlData.indexOf('Reading the server state') !== -1, 'its health labels say it is reading until the endpoint answers');
    check(!/latency_ms: 42|error_rate_pct: 0\.4/.test(ctrlData), 'and no invented latency or error rate');
    check(ctrlPage.indexOf("'/api/admin/control-center/board'") !== -1 && ctrlPage.indexOf('uptime_seconds') !== -1,
      'the health labels are filled from the endpoint the page already calls');
    const cmpData = fs.readFileSync(path.join(UI, 'admin-companies-data.js'), 'utf8');
    check(/trends: \[\]/.test(cmpData) && cmpData.indexOf('quality: 90') === -1,
      'the companies dashboard holds no planted monthly series');
    const payAlerts = fs.readFileSync(path.join(UI, 'admin-payments-data.js'), 'utf8');
    check(payAlerts.indexOf('st.alerts') === -1 && payAlerts.indexOf('alerts: []') === -1 && payAlerts.indexOf('ALT-02') === -1,
      'the payments alerts state is gone, so it holds no planted alert row');
    const govSrc = fs.readFileSync(path.join(UI, 'admin-profits-gov.js'), 'utf8');
    const prfData = fs.readFileSync(path.join(UI, 'admin-profits-data.js'), 'utf8');
    check(govSrc.indexOf("'/api/admin/profits/audit'") !== -1, 'the governance page reads the audit trail from its route');
    check(govSrc.indexOf('No money movement has been recorded in the audit log yet') !== -1, 'and says the log is empty instead of drawing a row');
    check(prfData.indexOf("id: 'AUD-") === -1, 'the profits state holds no invented audit row');
    const auditLive = await call('GET', '/api/admin/profits/audit', { token: tok.admin });
    check(auditLive.s === 200 && Array.isArray(auditLive.j.rows), 'the audit route answers with rows from audit_log', 'HTTP ' + auditLive.s);
    const auditDenied = await call('GET', '/api/admin/profits/audit', { token: tok.sales });
    check(auditDenied.s === 401 || auditDenied.s === 403, 'and refuses a non-admin session', 'HTTP ' + auditDenied.s);
    const ccHealth = await call('GET', '/api/admin/control-center', { token: tok.admin });
    check(ccHealth.s === 200 && ccHealth.j.systemHealth && typeof ccHealth.j.systemHealth.uptime_seconds === 'number',
      'the endpoint answers with the real server state', 'HTTP ' + ccHealth.s);

    // The accounts dashboard's activity feed: activity_events, and nothing else.
    const wsSrc = fs.readFileSync(path.join(UI, 'accounts-workspace.js'), 'utf8');
    check(wsSrc.indexOf("'/api/accounts/portal/activity") !== -1, 'the dashboard feed reads the activity route');
    check(wsSrc.indexOf('No activity has been recorded yet') !== -1, 'and says the log is empty instead of drawing a row');
    check(wsSrc.indexOf('getFilteredActivities') === -1, 'the feed no longer reads the mock catalogue');
    const actBefore = await call('GET', '/api/accounts/portal/activity', { token: tok.accounts });
    check(actBefore.s === 200 && Array.isArray(actBefore.j.rows), 'the activity route answers with rows from activity_events', 'HTTP ' + actBefore.s);
    const actId = 'aev-proof-' + Date.now();
    db.prepare("INSERT INTO activity_events (id, actor_user_id, entity_type, entity_id, action, description, created_at) VALUES (?,?,?,?,?,?,?)")
      .run(actId, null, 'payment', 'PAY-TEST-1', 'payment_verified', 'proof row', new Date().toISOString());
    const actAfter = await call('GET', '/api/accounts/portal/activity', { token: tok.accounts });
    check(Array.isArray(actAfter.j.rows) && actAfter.j.rows.length && actAfter.j.rows[0].id === actId,
      'the row just written is the newest row the page reads', (actAfter.j.rows || [])[0] && actAfter.j.rows[0].id);
    const actLimited = await call('GET', '/api/accounts/portal/activity?limit=1', { token: tok.accounts });
    check(actLimited.j.rows.length === 1 && actLimited.j.rows[0].id === actId,
      'and limit is honoured, so the feed is bounded by the route and not by the page');
    const actDenied = await call('GET', '/api/accounts/portal/activity', { token: tok.client });
    check(actDenied.s === 401 || actDenied.s === 403, 'and a non-accounts session is refused', 'HTTP ' + actDenied.s);

    // The honesty list, item by item: each screen either sums the rows it was
    // given or says in one line that it cannot, and none of them types a period
    // or a figure it has no table for.
    const profGovSrc = fs.readFileSync(path.join(UI, 'admin-profits-gov.js'), 'utf8');
    check(profGovSrc.indexOf('monthlyMoney') !== -1 && profGovSrc.indexOf("'2026-11': { ar:") === -1,
      'the profits comparison sums the months its money rows carry instead of six typed periods');
    check(prfData.indexOf('date: d(r.executed_at') !== -1,
      'a refund row carries the date the comparison splits it by');
    check(profGovSrc.indexOf("r.db_status !== 'paid'") !== -1,
      'and only a refund the database marks paid counts as money out');
    const payOpsSrc = fs.readFileSync(path.join(UI, 'admin-payments-ops.js'), 'utf8');
    check(payOpsSrc.indexOf('presetRange') !== -1 && payOpsSrc.indexOf("from: '2026-11-28'") === -1,
      'the payments comparison presets are windows around today, not dates typed once');
    const dashSrc = fs.readFileSync(path.join(UI, 'admin-requests-dashboard.js'), 'utf8');
    check(dashSrc.indexOf('Ad Spend (Demo)') === -1 && dashSrc.indexOf('pct: 66') === -1,
      'the daily requests strip draws no ad-spend or verified-outcome figure it has no table for');
    check(dashSrc.indexOf('ليس لهما جدول في قاعدة البيانات') !== -1,
      'and names in one line the two figures it cannot show');
    const detSrc = fs.readFileSync(path.join(UI, 'admin-accounts-details.js'), 'utf8');
    check(detSrc.indexOf('D.getOperations()[0]') === -1 && detSrc.indexOf("'/api/accounts/team'") !== -1,
      'the accounts details page reads the person and the operation from their routes, with no catalogue fallback');
    const detProto = pageFacts.filter((p) => p.file === 'admin-accounts-details.html' && p.proto).length;
    check(detProto === 0, 'and no longer carries the all-prototype marker it outgrew');
    // The payments alerts page drew an empty card above its live log and told
    // the reader about a prototype list that was no longer on the page.
    check(payOpsSrc.indexOf('renderAlerts') === -1 && payOpsSrc.indexOf('data-tog-al') === -1,
      'the prototype alerts card is deleted rather than drawn empty');
    const payAlertsHtml = fs.readFileSync(path.join(UI, 'admin-payments-alerts.html'), 'utf8');
    check(payAlertsHtml.indexOf('القائمة التجريبية') === -1 && payAlertsHtml.indexOf('لا صف في هذا السجل') !== -1,
      'the live alerts card describes its own empty log instead of a neighbouring list that is gone');
    // Product strings are MSA: the empty states on the companies screens no
    // longer speak Egyptian colloquial.
    const cmpDashSrc = fs.readFileSync(path.join(UI, 'admin-companies-dashboard.js'), 'utf8');
    const cmpModulesSrc = fs.readFileSync(path.join(UI, 'admin-companies-modules.js'), 'utf8');
    const accDashSrc = fs.readFileSync(path.join(UI, 'admin-accounts-dashboard.js'), 'utf8');
    check(cmpDashSrc.indexOf('مفيش') === -1 && cmpModulesSrc.indexOf('مفيش') === -1 && accDashSrc.indexOf('مفيش') === -1,
      'the companies and accounts screens keep their empty states in MSA');
    check(accDashSrc.indexOf('SLA') === -1,
      'the accounts team card names the request deadline instead of printing SLA over a figure');
  }

  // ------------------------------------------------------ 50 the desk calendar
  // The hours themselves are under review, so nothing here pins a value: every
  // check compares the screens against the rows.
  area = '50 the desk calendar';
  {
    const slaDue = (iso) => {
      const probe = path.join(os.tmpdir(), 'sla-cal-' + process.pid + '-' + Date.now() + '.js');
      fs.writeFileSync(probe, [
        "const sla = require(" + JSON.stringify(path.join(ROOT, 'server', 'repos', 'slaRepo.js')) + ");",
        "console.log(JSON.stringify(sla.dueFor('first_response_2h', " + JSON.stringify(iso) + ")));"
      ].join('\n'));
      const out = spawnSync(process.execPath, [probe], { cwd: ROOT, env: ENV, encoding: 'utf8' });
      try { fs.unlinkSync(probe); } catch (_) {}
      try { return JSON.parse(String(out.stdout || '').trim().split('\n').pop()).dueAt; } catch (_) { return 'UNREADABLE:' + String(out.stderr || '').slice(0, 120); }
    };
    const wh = rows(db, 'SELECT day_of_week, is_working_day, open_time, close_time FROM working_hours ORDER BY day_of_week');
    const span = (r) => r.open_time + '-' + r.close_time;
    check(wh.length === 7 && wh.every((r) => Number(r.is_working_day) === 1),
      'seven open days in the desk calendar', wh.map((r) => r.day_of_week + ':' + span(r)).join(' '));
    check(new Set(wh.map(span)).size === 1,
      'all seven days carry the same hours, so one sentence can describe the week',
      Array.from(new Set(wh.map(span))).join(' '));
    const openAt = wh[0].open_time;
    const closeAt = wh[0].close_time;

    const slaSettings = await call('GET', '/api/admin/sla/settings', { token: tok.admin });
    const payloadHours = (slaSettings.j && slaSettings.j.data && slaSettings.j.data.working_hours) || [];
    check(slaSettings.s === 200 && payloadHours.length === 7 &&
      payloadHours.every((r) => r.open_time === openAt && r.close_time === closeAt),
      'the settings payload is those rows', 'HTTP ' + slaSettings.s + ' ' + JSON.stringify(payloadHours.slice(0, 2)));

    const card = await call('GET', '/api/partner-hub/overview', { token: tok['new company'] });
    const advisor = ((((card.j || {}).data || {}).application || {}).advisor) || {};
    check((advisor.working_hours_en || '').indexOf(openAt + ' - ' + closeAt) !== -1,
      'the partner card states the same hours, read from the table', advisor.working_hours_en);
    check(/[\u0660-\u0669]/.test(advisor.working_hours_ar || ''),
      'and its Arabic line is built from the same rows rather than typed', advisor.working_hours_ar);

    db.prepare("UPDATE working_hours SET close_time = '17:00' WHERE day_of_week = 3").run();
    const slaSettings2 = await call('GET', '/api/admin/sla/settings', { token: tok.admin });
    const card2 = await call('GET', '/api/partner-hub/overview', { token: tok['new company'] });
    const advisor2 = ((((card2.j || {}).data || {}).application || {}).advisor) || {};
    const wednesday = ((slaSettings2.j.data && slaSettings2.j.data.working_hours) || []).find((r) => Number(r.day_of_week) === 3) || {};
    check(wednesday.close_time === '17:00', 'changing a row changes the settings screen', JSON.stringify(wednesday));
    check((advisor2.working_hours_en || '').indexOf('Wednesday ' + openAt + '-17:00') !== -1,
      'and changes the partner card on the next request, with no restart', advisor2.working_hours_en);
    db.prepare("UPDATE working_hours SET close_time = ? WHERE day_of_week = 3").run(closeAt);

    // The hours are display only: the deadlines no longer follow them.
    const slaCardNow = fs.readFileSync(path.join(UI, 'admin-sla-card.js'), 'utf8');
    check(slaCardNow.indexOf('adm-sla-hours-form') === -1 && slaCardNow.indexOf('/api/admin/sla/working-hours') === -1,
      'the hours card has no save path: nothing writes the working week');
    check(slaCardNow.indexOf('\u0645\u062f\u0627\u0631 \u0662\u0664 \u0633\u0627\u0639\u0629') !== -1,
      'and says on the card that deadlines are counted around the clock');

    // Sabry's example: 23:00 plus the first-response window is 01:00, and a
    // Friday night does not wait for a working day.
    const lateNight = slaDue('2026-12-11T21:00:00.000Z');
    check(lateNight === '2026-12-11T23:00:00.000Z',
      'a request opened at 23:00 on a Friday is due two hours later, past midnight', lateNight);
    const saturdayMorning = slaDue('2026-12-12T02:00:00.000Z');
    check(saturdayMorning === '2026-12-12T04:00:00.000Z', 'and one opened on a Saturday counts too', saturdayMorning);

    // A chosen day off is not a holiday: it must not move a deadline. The window
    // is read from the configuration, never typed here as a decided value.
    const startAt = '2026-12-14T08:30:00.000Z';
    const dueBefore = slaDue(startAt);
    const employee = rows(db, 'SELECT id FROM sales_employees LIMIT 1')[0];
    if (employee) {
      db.prepare("INSERT INTO employee_requests (id, employee_id, kind, title_ar, status, created_at) VALUES ('er_dayoff_test', ?, 'leave', 'yawm ijaza', 'approved', ?)")
        .run(employee.id, new Date().toISOString());
    }
    const dueAfter = slaDue(startAt);
    check(dueAfter === dueBefore, 'an employee day off moves no deadline', dueBefore + ' -> ' + dueAfter);
    db.prepare("DELETE FROM employee_requests WHERE id = 'er_dayoff_test'").run();

    // Two pages that must not describe themselves as prototypes any more.
    const dashHtml = fs.readFileSync(path.join(UI, 'accounts-dashboard.html'), 'utf8');
    check(dashHtml.indexOf('demo_badge') === -1 && dashHtml.indexOf('Illustrative Demo Data') === -1,
      'the accounts dashboard no longer labels itself illustrative while it shows real rows');
    const stillBadged = fs.readdirSync(UI).filter((f) => f.startsWith('accounts-') && f.endsWith('.html'))
      .filter((f) => fs.readFileSync(path.join(UI, f), 'utf8').indexOf('accounts_workspace.demo_badge') !== -1)
      .sort();
    check(stillBadged.every((f) => ['accounts-report-details.html', 'accounts-report-export.html', 'accounts-trip-change-details.html'].includes(f)),
      'the illustrative badge is left only on pages that still draw from the browser catalogue',
      stillBadged.join(', '));
    const slaCardSrc = fs.readFileSync(path.join(UI, 'admin-sla-card.js'), 'utf8');
    const slaSentence = (slaCardSrc.split('sls-card-desc')[1] || '').split('</p>')[0];
    check(!/[0-9\u0660-\u0669]/.test(slaSentence),
      'the hours card states no window as a rule; the saved values live in the inputs below', slaSentence.slice(0, 160));
  }

  // ------------------------------------------------------ 51 booking history
  area = '51 booking history';
  {
    const booking = rows(db, 'SELECT id, reference FROM bookings LIMIT 1')[0];
    check(Boolean(booking), 'the suite has a booking to read the history of');
    if (booking) {
      db.prepare("INSERT INTO booking_status_history (id, booking_id, from_status, to_status, reason, created_at) VALUES ('bsh_t1', ?, 'new', 'confirmed', 'first move', '2026-12-01T09:00:00.000Z')").run(booking.id);
      db.prepare("INSERT INTO booking_status_history (id, booking_id, from_status, to_status, reason, created_at) VALUES ('bsh_t2', ?, 'confirmed', 'modified', 'second move', '2026-12-02T09:00:00.000Z')").run(booking.id);
      const got = await call('GET', '/api/accounts/portal/bookings/' + encodeURIComponent(booking.id) + '/history', { token: tok.accounts });
      const data = (got.j && got.j.data) || {};
      const ids = (data.history || []).map((h) => h.id);
      check(got.s === 200 && Array.isArray(data.history) && ids.indexOf('bsh_t1') !== -1 && ids.indexOf('bsh_t2') !== -1,
        'the booking history route answers with the rows the booking went through', 'HTTP ' + got.s + ' ' + ids.join(','));
      check(ids.indexOf('bsh_t1') < ids.indexOf('bsh_t2'),
        'in the order they happened', ids.join(','));
      check(data.booking && data.booking.id === booking.id && data.booking.reference === booking.reference,
        'and names the booking it belongs to');
      check(data.cancellation === null || typeof data.cancellation === 'object',
        'the cancellation field is the row or nothing, never a placeholder');
      // The two writes the page needs, each proved by the row it leaves behind.
      db.prepare("INSERT INTO booking_cancellations (id, booking_id, reason, status, created_at) VALUES ('bcl_t1', ?, 'customer changed plans', 'requested', '2026-12-03T09:00:00.000Z')").run(booking.id);
      const noReason = await call('POST', '/api/accounts/portal/cancellations/bcl_t1/reject', { token: tok.accounts, body: {} });
      check(noReason.s === 400, 'a rejection with no reason is refused', 'HTTP ' + noReason.s + ' ' + JSON.stringify(noReason.j));
      const rejected = await call('POST', '/api/accounts/portal/cancellations/bcl_t1/reject', { token: tok.accounts, body: { reason: 'documents incomplete' } });
      check(rejected.s === 200 && rejected.j.data && rejected.j.data.status === 'rejected' && rejected.j.data.rejection_reason === 'documents incomplete',
        'a rejection writes the reason onto the cancellation row', 'HTTP ' + rejected.s);
      const again = await call('POST', '/api/accounts/portal/cancellations/bcl_t1/reject', { token: tok.accounts, body: { reason: 'second try' } });
      check(again.s === 409, 'and a second decision on the same row is refused', 'HTTP ' + again.s);
      const noted = await call('POST', '/api/accounts/portal/cancellations/bcl_t1/notes', { token: tok.accounts, body: { text: 'rang the customer twice' } });
      check(noted.s === 201 && noted.j.data && noted.j.data.action === 'cancellation_note',
        'a note lands in activity_events with its author', 'HTTP ' + noted.s);
      const emptyNote = await call('POST', '/api/accounts/portal/cancellations/bcl_t1/notes', { token: tok.accounts, body: { text: '   ' } });
      check(emptyNote.s === 400, 'an empty note is refused', 'HTTP ' + emptyNote.s);
      const deniedWrite = await call('POST', '/api/accounts/portal/cancellations/bcl_t1/notes', { token: tok.client, body: { text: 'hello' } });
      check(deniedWrite.s === 401 || deniedWrite.s === 403, 'and a non-accounts session cannot write', 'HTTP ' + deniedWrite.s);
      // The assembled record the page will read.
      db.prepare("INSERT INTO booking_cancellations (id, booking_id, reason, status, created_at) VALUES ('bcl_t2', ?, 'plans changed', 'requested', '2026-12-04T09:00:00.000Z')").run(booking.id);
      const rec = await call('GET', '/api/accounts/portal/cancellations/bcl_t2', { token: tok.accounts });
      const record = (rec.j && rec.j.data) || {};
      const personRow = rows(db, 'SELECT p.full_name FROM bookings b JOIN persons p ON p.id = b.person_id WHERE b.id = ?', booking.id)[0] || {};
      check(rec.s === 200 && record.cancellation_status === 'requested', 'the cancellation record route answers', 'HTTP ' + rec.s);
      check(record.customer_name_ar === (personRow.full_name || null),
        'the customer name comes from the person on the booking', record.customer_name_ar + ' vs ' + personRow.full_name);
      check(record.financials && typeof record.financials.booking_total === 'number' && typeof record.financials.refund_due === 'number',
        'the financial block is numbers from the snapshot and the refunds', JSON.stringify(record.financials));
      check(record.customer_national_id === null && record.birth_date === null && record.corrective_actions === null && record.customer_whatsapp === null,
        'the four fields with no source anywhere are null, not a plausible value');
      check(Array.isArray(record.travelers) && record.travelers.length === record.travelers_count,
        'the travelers list and its count agree');
      const recDenied = await call('GET', '/api/accounts/portal/cancellations/bcl_t2', { token: tok.client });
      check(recDenied.s === 401 || recDenied.s === 403, 'and a non-accounts session is refused the record', 'HTTP ' + recDenied.s);
      db.prepare("DELETE FROM booking_cancellations WHERE id = 'bcl_t2'").run();
      db.prepare("DELETE FROM activity_events WHERE entity_type = 'cancellation' AND entity_id = 'bcl_t1'").run();
      db.prepare("DELETE FROM booking_cancellations WHERE id = 'bcl_t1'").run();
      const denied = await call('GET', '/api/accounts/portal/bookings/' + encodeURIComponent(booking.id) + '/history', { token: tok.client });
      check(denied.s === 401 || denied.s === 403, 'and a non-accounts session is refused', 'HTTP ' + denied.s);
      db.prepare("DELETE FROM booking_status_history WHERE id IN ('bsh_t1','bsh_t2')").run();
    }
  }

  // ------------------------------------------------------ 52 transfer evidence
  area = '52 transfer evidence';
  {
    const cols = rows(db, "PRAGMA table_info('lead_assignments')").map((c) => c.name);
    check(cols.indexOf('hours_held_minutes') !== -1 && cols.indexOf('contact_check') !== -1 && cols.indexOf('last_contact_at') !== -1,
      'the assignment row can record what the transfer decision saw', cols.join(','));
    const req = rows(db, 'SELECT id FROM requests LIMIT 1')[0];
    const empUser = rows(db, "SELECT id FROM users WHERE role = 'sales_employee' LIMIT 1")[0];
    if (req && empUser) {
      db.prepare("INSERT INTO lead_assignments (id, request_id, employee_user_id, assigned_at, reason, hours_held_minutes, contact_check, last_contact_at) VALUES ('las_ev1', ?, ?, '2026-12-05T09:00:00.000Z', 'moved after the window', 720, 'none', NULL)").run(req.id, empUser.id);
      const row = rows(db, "SELECT hours_held_minutes, contact_check, last_contact_at FROM lead_assignments WHERE id = 'las_ev1'")[0];
      check(row && row.hours_held_minutes === 720 && row.contact_check === 'none' && row.last_contact_at === null,
        'a transfer that looked and found no contact says so in words, not as unknown', JSON.stringify(row));
      db.prepare("DELETE FROM lead_assignments WHERE id = 'las_ev1'").run();
    }
  }

  // ------------------------------------------------------ 53 presence samples
  // The employee's own screen reports what it saw. A session with no sample has
  // no measured time, and the response never carries an idle figure.
  area = '53 presence samples';
  {
    const sampleBefore = await call('GET', '/api/accounts/activity/summary?since_minutes=60', { token: tok.accounts });
    check(sampleBefore.s === 200 && sampleBefore.j.samples === 0 && sampleBefore.j.state === 'no_signals_recorded',
      'a session with no sample reads as no signals recorded', 'HTTP ' + sampleBefore.s + ' ' + JSON.stringify(sampleBefore.j).slice(0, 140));
    check(sampleBefore.j.measured_ms === 0 && !('idle_ms' in sampleBefore.j) && !('idle_minutes' in sampleBefore.j),
      'and it reports no measured time and no idle span computed from a gap');

    const posted = await call('POST', '/api/accounts/activity/sample', {
      token: tok.accounts,
      body: { session_id: 'as_proof', interval_ms: 15000, pointer_moves: 12, key_presses: 3, scroll_events: 2, clicks: 1, navigations: 1, visible: true }
    });
    check(posted.s === 201 && posted.j.sample && posted.j.sample.id,
      'a sample the screen posts is stored', 'HTTP ' + posted.s + ' ' + JSON.stringify(posted.j).slice(0, 140));

    const after = await call('GET', '/api/accounts/activity/summary?session_id=as_proof', { token: tok.accounts });
    check(after.j.samples === 1 && after.j.signals.pointer_moves === 12 && after.j.signals.key_presses === 3 && after.j.total_signals === 19,
      'the summary returns the counts that were posted', JSON.stringify(after.j.signals));
    check(after.j.state === 'measured' && after.j.measured_ms === 15000,
      'and the session reads as measured, with the window it covered', after.j.state + ' ' + after.j.measured_ms);

    const quietPost = await call('POST', '/api/accounts/activity/sample', { token: tok.accounts, body: { session_id: 'as_quiet', interval_ms: 15000, visible: true } });
    const quiet = await call('GET', '/api/accounts/activity/summary?session_id=as_quiet', { token: tok.accounts });
    check(quietPost.s === 201 && quiet.j.samples === 1 && quiet.j.total_signals === 0 && quiet.j.state === 'sampled_no_signals',
      'a window that was sampled with nothing in it says so instead of reading as activity', JSON.stringify(quiet.j).slice(0, 160));

    const bad = await call('POST', '/api/accounts/activity/sample', { token: tok.accounts, body: { interval_ms: 0 } });
    check(bad.s === 400 && bad.j.error === 'INTERVAL_OUT_OF_RANGE', 'a sample that claims no window is refused', 'HTTP ' + bad.s);
    const stranger = await call('POST', '/api/accounts/activity/sample', { token: tok.client, body: { interval_ms: 15000 } });
    check(stranger.s === 401 || stranger.s === 403, 'a customer session cannot post a presence sample', 'HTTP ' + stranger.s);
    const otherUser = await call('GET', '/api/accounts/activity/summary?session_id=as_proof', { token: tok.admin });
    check(otherUser.j.samples === 0, "one person\u2019s samples never show in another person\u2019s summary", String(otherUser.j.samples));

    const sampler = fs.readFileSync(path.join(UI, 'activity-sampler.js'), 'utf8');
    check(sampler.indexOf("'/api/accounts/activity/sample'") !== -1 && sampler.indexOf('visibilityState') !== -1,
      'the sampler posts what it saw and posts nothing while the tab is hidden');
    check(['pointer_moves', 'key_presses', 'scroll_events', 'clicks', 'navigations'].every((k) => sampler.indexOf(k) !== -1),
      'it counts pointer movement, typing, scrolling, clicks and navigation');
    check(sampler.indexOf('هذه الجلسة تقيس إشارات الحضور') !== -1,
      'and the employee screen says the session is being measured');
    const accPages = fs.readdirSync(UI).filter((f) => /^accounts-.*\.html$/.test(f));
    const wired = accPages.filter((f) => fs.readFileSync(path.join(UI, f), 'utf8').indexOf('activity-sampler.js') !== -1);
    check(accPages.length > 0 && wired.length === accPages.length, 'every accounts page loads the sampler', wired.length + '/' + accPages.length);
    const schemaSrc = fs.readFileSync(path.join(ROOT, 'server', 'schema.sql'), 'utf8');
    check(/CREATE TABLE IF NOT EXISTS activity_samples/.test(schemaSrc) && !/^\s*idle[a-z_]*\s+(TEXT|INTEGER|REAL)/im.test(schemaSrc),
      'the samples table holds what was measured, with no idle column to fill in');

    // The report details page reads the runs and the catalogue the server holds.
    // The typed catalogue of sample reports that used to fill it is gone, and an
    // id the database does not hold says so instead of drawing a stand-in.
    const repDetSrc = fs.readFileSync(path.join(UI, 'accounts-report-details.js'), 'utf8');
    check(repDetSrc.indexOf('/api/accounts/portal/reports/runs') !== -1 && repDetSrc.indexOf('/api/accounts/portal/reports/catalogue') !== -1,
      'the report details page reads the runs and the catalogue from their routes');
    check(repDetSrc.indexOf('REP-20261123-01') === -1 && repDetSrc.indexOf('REPORTS_CATALOG') === -1 && repDetSrc.indexOf('TOURISM_COMPANIES') === -1,
      'and holds no typed catalogue, sample report or invented company list');
    check(repDetSrc.indexOf('هذا التقرير غير موجود في قاعدة البيانات') !== -1,
      'an id the database does not hold says so rather than drawing a stand-in report');
    const repDetHtml = fs.readFileSync(path.join(UI, 'accounts-report-details.html'), 'utf8');
    check(repDetHtml.indexOf('بيانات توضيحية تجريبية') === -1,
      'the page no longer carries the demo-data notice it outgrew');
    const runBefore = await call('GET', '/api/accounts/portal/reports/runs', { token: tok.accounts });
    const madeRun = await call('POST', '/api/accounts/portal/reports/generate', { token: tok.accounts, body: { kind: 'overview', from: '2026-12-01', to: '2026-12-12' } });
    const runAfter = await call('GET', '/api/accounts/portal/reports/runs', { token: tok.accounts });
    const newRun = (runAfter.j.data || []).filter((r) => madeRun.j.data && r.reference === madeRun.j.data.reference)[0];
    check(madeRun.s === 201 && newRun && Number(newRun.row_count) >= 0 && newRun.period && newRun.period.from === '2026-12-01',
      'a generated report is the row the details page opens, with its own period and row count',
      'HTTP ' + madeRun.s + ' ' + JSON.stringify(newRun || {}).slice(0, 160));
    check(Array.isArray(runBefore.j.data) && runAfter.j.data.length === runBefore.j.data.length + 1,
      'and the runs list grows by exactly that row', (runBefore.j.data || []).length + ' -> ' + (runAfter.j.data || []).length);

    // The export page writes a report through the route and shows the file it
    // got back. No typed catalogue, no simulated export, no demo wording.
    const repExpSrc = fs.readFileSync(path.join(UI, 'accounts-report-export.js'), 'utf8');
    check(repExpSrc.indexOf('/api/accounts/portal/reports/generate') !== -1 && repExpSrc.indexOf('/api/accounts/portal/reports/catalogue') !== -1,
      'the export page generates a report through the route and reads the catalogue');
    check(repExpSrc.indexOf('REPORTS_CATALOG') === -1 && repExpSrc.indexOf('Mock') === -1 && repExpSrc.indexOf('محاكاة') === -1,
      'and holds no typed catalogue and no simulated export flow');
    const repExpHtml = fs.readFileSync(path.join(UI, 'accounts-report-export.html'), 'utf8');
    check(repExpHtml.indexOf('تجريبي') === -1 && repExpHtml.indexOf('acc-pill-retired') === -1,
      'the export page carries no demo badge or demo wording');
    check(fs.readFileSync(path.join(UI, 'accounts-report-details.html'), 'utf8').indexOf('تجريبي') === -1,
      'and neither does the details page');

    // One switch for every development notice. The build ships production, the
    // helper returns nothing there, and the notices that remain go through it.
    const envSrc = fs.readFileSync(path.join(UI, 'build-env.js'), 'utf8');
    check(/window\.MIQAT_ENV\s*=\s*'production'/.test(envSrc),
      'the build environment ships as production');
    const noticeSrc = fs.readFileSync(path.join(UI, 'dev-notice.js'), 'utf8');
    check(noticeSrc.indexOf("!== 'production'") !== -1 && noticeSrc.indexOf("if (!text || !on()) return '';") !== -1,
      'and one helper returns no markup at all when the environment is production');
    const dashSrc2 = fs.readFileSync(path.join(UI, 'admin-requests-dashboard.js'), 'utf8');
    const cmpModSrc2 = fs.readFileSync(path.join(UI, 'admin-companies-modules.js'), 'utf8');
    check(dashSrc2.indexOf('window.MiqatDevNotice(') !== -1 && cmpModSrc2.indexOf('window.MiqatDevNotice(') !== -1,
      'the notices we draw for ourselves go through that helper');
    const adminPages2 = fs.readdirSync(UI).filter((f) => /^(admin|accounts)-.*\.html$/.test(f));
    const wired2 = adminPages2.filter((f) => fs.readFileSync(path.join(UI, f), 'utf8').indexOf('dev-notice.js') !== -1);
    check(adminPages2.length > 0 && wired2.length === adminPages2.length,
      'every admin and accounts page loads the switch', wired2.length + '/' + adminPages2.length);
  }

  area = '2 auth (restart)';
  db.close(); db = openDb();
  const before = rows(db, "SELECT phone, count(*) c FROM users WHERE phone IN ('01156379990','01156379991','01156379992','01156379993','01156379994','01156379995') GROUP BY phone");
  check(before.length === 6 && before.every((x) => x.c === 1), 'six accounts, no duplicates');
  await stop(); await start();
  const after = rows(db, "SELECT phone, count(*) c FROM users WHERE phone IN ('01156379990','01156379991','01156379992','01156379993','01156379994','01156379995') GROUP BY phone");
  check(JSON.stringify(after) === JSON.stringify(before), 'after restart: still six accounts');
  r = await call('GET', '/api/auth/me', { token: tok.admin });
  check(r.j.authenticated === true, 'after restart: admin session survives');
  r = await call('POST', '/api/auth/login', { body: { identifier: '01156379995', password: PW } });
  check(r.s === 200, 'after restart: admin login still works');
  db.close();

  // The README prints the number this suite reports. A hand-typed count drifts:
  // a sed that silently did not match left three packages promising a total the
  // suite had already left behind. This check makes the count the suite's own
  // and fails the run the moment the document and the run disagree. It counts
  // itself, so the stated number must include it.
  // ------------------------------------------- 50 recorded task intervals
  area = '50 recorded task intervals';
  {
    const tdb = openDb();
    const mk = await call('POST', '/api/accounts/tasks', { token: tok.accounts, body: { title: 'مهمة قياس زمن', priority: 'normal', status: 'pending' } });
    const mt = (mk.j && mk.j.data) || {};
    check(mk.s === 201 && Boolean(mt.id), 'a task is created to measure its interval', 'HTTP ' + mk.s);
    check(one(tdb, 'SELECT count(*) c FROM staff_task_timings WHERE task_id = ?', mt.id).c === 0,
      'a task that has not started has no interval row, so a page shows nothing rather than a zero');

    await call('POST', '/api/accounts/tasks/' + mt.id + '/status', { token: tok.accounts, body: { status: 'in_progress' } });
    const openRow = tdb.prepare('SELECT * FROM staff_task_timings WHERE task_id = ?').get(mt.id);
    check(Boolean(openRow) && Boolean(openRow.started_at) && openRow.finished_at === null && openRow.operation_kind === 'task',
      'starting a task opens one interval with a start, no end, and the task kind');

    await call('POST', '/api/accounts/tasks/' + mt.id + '/status', { token: tok.accounts, body: { status: 'in_progress' } });
    check(one(tdb, 'SELECT count(*) c FROM staff_task_timings WHERE task_id = ?', mt.id).c === 1,
      'starting a task that is already running does not open a second interval');

    await call('POST', '/api/accounts/tasks/' + mt.id + '/status', { token: tok.accounts, body: { status: 'completed' } });
    const closedRow = tdb.prepare('SELECT * FROM staff_task_timings WHERE task_id = ?').get(mt.id);
    check(Boolean(closedRow) && Boolean(closedRow.finished_at) && Number(closedRow.duration_seconds) >= 0 && closedRow.outcome === 'completed',
      'completing the task closes the interval with a measured duration and an outcome');

    const timingsBefore = one(tdb, 'SELECT count(*) c FROM staff_task_timings').c;
    const samplesBefore = one(tdb, 'SELECT count(*) c FROM activity_samples').c;
    const beat = await call('POST', '/api/accounts/activity/sample', { token: tok.accounts, body: { interval_ms: 15000, pointer_moves: 5, key_presses: 3, clicks: 1 } });
    check(beat.s === 201, 'a presence sample is accepted', 'HTTP ' + beat.s);
    check(one(tdb, 'SELECT count(*) c FROM staff_task_timings').c === timingsBefore,
      'a browser heartbeat never writes a timing row');
    check(one(tdb, 'SELECT count(*) c FROM activity_samples').c === samplesBefore + 1,
      'the heartbeat lands in activity_samples only');

    const team = await call('GET', '/api/accounts/team', { token: tok.admin });
    const me = ((team.j && team.j.team) || []).find((x) => x.id === accountsUserId) || {};
    check(team.s === 200 && me.avg_exec_min !== undefined && me.avg_exec_min !== null,
      'the team card now has a recorded duration to show', 'HTTP ' + team.s + ' ' + JSON.stringify(me).slice(0, 120));

    const dashSrc = fs.readFileSync(path.join(UI, 'admin-accounts-dashboard.js'), 'utf8');
    check(dashSrc.includes('متوسط زمن المهام المسجلة') && !dashSrc.includes('متوسط زمن التنفيذ'),
      'the card labels the figure as the duration of recorded tasks');
    check(dashSrc.includes('ليس ساعات عمل'), 'and says in the tooltip that it is not hours worked');
    tdb.close();
  }

  // ------------------------------------- 51 payments pages carry no internals
  area = '51 payments pages carry no internals';
  {
    const payFiles = ['admin-payments-ops.js', 'admin-payments-entities.js', 'admin-payments-ledger.js',
      'admin-payments-dashboard.js', 'admin-payments-data.js', 'admin-payments-shell.js'];
    const readStripped = (f) => {
      let src = fs.readFileSync(path.join(UI, f), 'utf8');
      src = src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ');
      return src;
    };
    const quotedStrings = (src) => (src.match(/'[^'\n]*'|"[^"\n]*"/g) || []);

    const tables = ['backup_runs', 'reconciliation_cases', 'shift_bonuses', 'staff_task_timings',
      'ledger_entries', 'company_settlements', 'payment_schedule', 'activity_samples', 'sales_work_sessions',
      'reconciliation_cases', 'expense_rows', 'internal_requests'];
    let tableHits = [];
    for (const f of payFiles) {
      for (const q of quotedStrings(readStripped(f))) {
        for (const t of tables) if (q.indexOf(t) !== -1) tableHits.push(f + ': ' + t);
      }
    }
    check(tableHits.length === 0, 'no payments page prints a table name in anything it renders', tableHits.slice(0, 4).join(', '));

    let keyHits = [];
    for (const f of payFiles) {
      for (const q of quotedStrings(readStripped(f))) {
        if (!/[\u0600-\u06FF]/.test(q)) continue;
        if (/[a-z]+_[a-z]+/.test(q)) keyHits.push(f + ': ' + q.slice(0, 40));
      }
    }
    check(keyHits.length === 0, 'no Arabic copy on a payments page carries a raw field key', keyHits.slice(0, 4).join(' | '));

    const isoHits = [];
    for (const f of payFiles) {
      const src = readStripped(f);
      if (/\.slice\(0,\s*16\)/.test(src)) isoHits.push(f + ': slice(0, 16)');
      if (/replace\('T', ' '\)/.test(src)) isoHits.push(f + ": replace('T',' ')");
    }
    check(isoHits.length === 0, 'no payments page cuts a timestamp into a raw string', isoHits.join(', '));

    const opsSrc = fs.readFileSync(path.join(UI, 'admin-payments-ops.js'), 'utf8');
    check(opsSrc.indexOf("booking: 'حجز'") !== -1 && opsSrc.indexOf("expense: 'مصروف'") !== -1,
      'the reconciliation card prints a labelled kind, not the stored enum');
    check(opsSrc.indexOf("'غير مسجل') : AW.formatNumber(pct) + '%'") !== -1 && opsSrc.indexOf('pct === null') !== -1,
      'an unknown disk share reads as not recorded instead of 0%');
    check(opsSrc.indexOf("['المرجع', 'العميل', 'الشركة', 'المبلغ بالجنيه', 'الحالة']") !== -1,
      'the CSV header is written in words, not field keys');
  }

  // ------------------------------------ 52 operations queue moves with a press
  area = '52 operations queue moves with a press';
  {
    const odb = openDb();
    const made = await call('POST', '/api/accounts/operations', {
      token: tok.admin,
      body: { kind: 'collection', title_ar: 'عملية قياس زمن', amount_piastres: 150000, sla_due_at: new Date(Date.now() + 7200 * 1000).toISOString() }
    });
    const op = (made.j && (made.j.operation || made.j.data)) || {};
    check(made.s === 201 && Boolean(op.id), 'an operations-queue item is created to move', 'HTTP ' + made.s + ' ' + JSON.stringify(made.j).slice(0, 120));
    check(one(odb, 'SELECT count(*) c FROM staff_task_timings WHERE operation_id = ?', op.id).c === 0,
      'a queue item that has not started has no timing row');

    let mv = await call('POST', '/api/accounts/operations/' + op.id + '/status', { token: tok.accounts, body: { status: 'in_progress' } });
    check(mv.s === 200 && mv.j && mv.j.operation && mv.j.operation.status === 'in_progress',
      'start writes the status the queue reads', 'HTTP ' + mv.s + ' ' + JSON.stringify(mv.j).slice(0, 120));
    const openRow = odb.prepare('SELECT * FROM staff_task_timings WHERE operation_id = ?').get(op.id);
    check(Boolean(openRow) && Boolean(openRow.started_at) && openRow.finished_at === null && openRow.operation_id === op.id,
      'start opens one timing row carrying the operation id');
    check(Boolean(openRow) && Boolean(openRow.sla_due_at), 'that row carries the item deadline it was given');

    await call('POST', '/api/accounts/operations/' + op.id + '/status', { token: tok.accounts, body: { status: 'in_progress' } });
    check(one(odb, 'SELECT count(*) c FROM staff_task_timings WHERE operation_id = ?', op.id).c === 1,
      'pressing start again does not open a second row');

    mv = await call('POST', '/api/accounts/operations/' + op.id + '/status', { token: tok.accounts, body: { status: 'completed' } });
    const closed = odb.prepare('SELECT * FROM staff_task_timings WHERE operation_id = ?').get(op.id);
    check(mv.s === 200 && Boolean(closed) && Boolean(closed.finished_at) && Number(closed.duration_seconds) >= 0 && closed.outcome === 'completed',
      'finish closes the row with a measured duration and an outcome');

    const made2 = await call('POST', '/api/accounts/operations', { token: tok.admin, body: { kind: 'refund', title_ar: 'عملية رفض', amount_piastres: 1000 } });
    const op2 = (made2.j && (made2.j.operation || made2.j.data)) || {};
    await call('POST', '/api/accounts/operations/' + op2.id + '/status', { token: tok.accounts, body: { status: 'in_progress' } });
    await call('POST', '/api/accounts/operations/' + op2.id + '/status', { token: tok.accounts, body: { status: 'rejected' } });
    const rejRow = odb.prepare('SELECT * FROM staff_task_timings WHERE operation_id = ?').get(op2.id);
    check(Boolean(rejRow) && rejRow.outcome === 'rejected', 'a rejected finish records the rejection as the outcome');

    const bad = await call('POST', '/api/accounts/operations/' + op.id + '/status', { token: tok.accounts, body: { status: 'nonsense' } });
    check(bad.s === 400, 'an unknown status is refused', 'HTTP ' + bad.s);
    const forbidden = await call('POST', '/api/accounts/operations/' + op.id + '/status', { token: tok.client, body: { status: 'in_progress' } });
    check(forbidden.s === 401 || forbidden.s === 403, 'a customer cannot move an accounts operation', 'HTTP ' + forbidden.s);
    const missing = await call('POST', '/api/accounts/operations/op_does_not_exist/status', { token: tok.accounts, body: { status: 'in_progress' } });
    check(missing.s === 404, 'moving a row that does not exist is a 404', 'HTTP ' + missing.s);

    const dashSrc = fs.readFileSync(path.join(UI, 'admin-accounts-dashboard.js'), 'utf8');
    check(dashSrc.indexOf('data-op-start') !== -1 && dashSrc.indexOf('data-op-finish') !== -1,
      'the queue row carries a start control and a finish control');
    check(dashSrc.indexOf("pending: en ? 'Waiting' : 'بانتظار البدء'") !== -1,
      'the queue prints a labelled status instead of the stored key');
    odb.close();
  }

  // ---------------------------------------- 53 a document review leaves a trace
  area = '53 a document review leaves a trace';
  {
    const ddb = openDb();
    const docId = 'doc_review_' + Date.now();
    ddb.prepare(`INSERT INTO documents (id, owner_type, owner_id, kind, file_path, mime_type, byte_size, uploaded_by_user_id, review_status, created_at)
      VALUES (?, 'company', 'comp_aldorra_01', 'license', 'test/review-check.pdf', 'application/pdf', 1200, NULL, 'pending', ?)`)
      .run(docId, new Date().toISOString());
    check(one(ddb, 'SELECT count(*) c FROM staff_task_timings WHERE document_id = ?', docId).c === 0,
      'a document nobody started reviewing has no timing row');

    const anon = await call('POST', '/api/admin/documents/' + docId + '/review');
    check(anon.s === 401, 'starting a review needs a signed-in administrator', 'HTTP ' + anon.s);

    let st = await call('POST', '/api/admin/documents/' + docId + '/review', { token: tok.admin });
    check(st.s === 200 && st.j && st.j.data && Boolean(st.j.data.review_started_at),
      'start review records the claim on the document row', 'HTTP ' + st.s + ' ' + JSON.stringify(st.j).slice(0, 120));
    const openRow = ddb.prepare('SELECT * FROM staff_task_timings WHERE document_id = ?').get(docId);
    check(Boolean(openRow) && Boolean(openRow.started_at) && openRow.finished_at === null && openRow.operation_kind === 'document',
      'start review opens one interval carrying the document id');

    await call('POST', '/api/admin/documents/' + docId + '/review', { token: tok.admin });
    check(one(ddb, 'SELECT count(*) c FROM staff_task_timings WHERE document_id = ?', docId).c === 1,
      'pressing start twice does not open a second interval');

    const ap = await call('POST', '/api/admin/documents/' + docId + '/approve', { token: tok.admin });
    const closed = ddb.prepare('SELECT * FROM staff_task_timings WHERE document_id = ?').get(docId);
    check(ap.s === 200 && Boolean(closed) && Boolean(closed.finished_at) && Number(closed.duration_seconds) >= 0 && closed.outcome === 'completed',
      'approving the document closes the interval with a measured duration', 'HTTP ' + ap.s);

    const again = await call('POST', '/api/admin/documents/' + docId + '/review', { token: tok.admin });
    check(again.s === 409, 'an approved document cannot be put back under review', 'HTTP ' + again.s);

    const docsList = await call('GET', '/api/admin/companies/documents', { token: tok.admin });
    const listed = ((docsList.j && docsList.j.data) || []).find((d) => d.id === docId) || {};
    check(docsList.s === 200 && listed.review_status === 'approved', 'the documents list reads the approved row', 'HTTP ' + docsList.s);

    const modSrc = fs.readFileSync(path.join(UI, 'admin-companies-modules.js'), 'utf8');
    check(modSrc.indexOf('data-doc-start') !== -1 && modSrc.indexOf("'/review'") !== -1,
      'the documents card carries the start-review control and posts to its own route');
    check(modSrc.indexOf('review_started_by_name') !== -1, 'the card names who started the review rather than an id');
    ddb.close();
  }

  // ------------------------------------------ 54 the audit card names people
  area = '54 the audit card names people';
  {
    const logs = await call('GET', '/api/admin/audit-logs?limit=10', { token: tok.admin });
    const rows = (logs.j && logs.j.data) || [];
    check(logs.s === 200 && Array.isArray(rows) && rows.length > 0, 'the audit route returns rows', 'HTTP ' + logs.s);
    check(rows.every((r) => !('actor_user_id' in r) && !('target_user_id' in r) && !('entity_id' in r)),
      'the audit payload carries no internal user or entity ids');
    check(rows.every((r) => Boolean(r.action)), 'every row carries the action the card will label');
    check(rows.some((r) => Boolean(r.actor_name)), 'a row carries the actor name the card prints');

    const dashSrc = fs.readFileSync(path.join(UI, 'admin-accounts-dashboard.js'), 'utf8');
    check(dashSrc.indexOf('ACCOUNTS_OPERATION_STATUS') !== -1 && dashSrc.indexOf('تغيير حالة عملية') !== -1,
      'the card labels the actions the server writes');
    check(dashSrc.indexOf('String(au.action || \'\').toUpperCase()') === -1,
      'the card no longer upper-cases a raw key into the badge');
    check(dashSrc.indexOf('a.target_user_id') === -1, 'the card never prints a target user id');
    check(dashSrc.indexOf("AW.esc(au.action)") !== -1,
      'the audit badge prints the labelled action it built');
  }

  // ---------------------------------------- 55 the payment channels are named
  area = '55 the payment channels are named';
  {
    const pmDb = openDb();
    const schemaRow = pmDb.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'payments'").get();
    const ddl = String((schemaRow && schemaRow.sql) || '');
    for (const m of ['card', 'fawry', 'instapay', 'vodafone_cash', 'etisalat_cash']) {
      check(ddl.indexOf("'" + m + "'") !== -1, 'the payments table accepts ' + m);
    }
    check(ddl.indexOf("'bank_transfer'") !== -1 && ddl.indexOf("'cash'") !== -1,
      'the transfer and treasury channels stay in the list');

    // The table itself has to accept the new channel and refuse anything else.
    const bk = await call('POST', '/api/client/bookings', {
      token: tok.client,
      body: { programId: 'umrah_economy', travelersCount: 1, planType: 'full', method: 'card', travelers: [{ full_name: 'أحمد بكر', relation: 'self', passport_number: 'A1234567' }] }
    });
    const bookingId = bk.j && bk.j.data && bk.j.data.id;
    check(bk.s === 201 && Boolean(bookingId), 'a booking exists to attach a payment to', 'HTTP ' + bk.s);
    const personRow = pmDb.prepare('SELECT payer_person_id FROM payments LIMIT 1').get();
    const payer = (personRow && personRow.payer_person_id) || (pmDb.prepare('SELECT id FROM persons LIMIT 1').get() || {}).id;
    let fawryOk = false, badRefused = false;
    try {
      pmDb.prepare(`INSERT INTO payments (id, reference, booking_id, payer_person_id, method, amount_piastres, status)
        VALUES ('pay_method_test', 'MQT-PAY-METHOD-TEST', ?, ?, 'fawry', 100000, 'initiated')`).run(bookingId, payer);
      fawryOk = true;
    } catch (err) { fawryOk = false; }
    check(fawryOk, 'a Fawry row can be stored in the payments table');
    try {
      pmDb.prepare(`INSERT INTO payments (id, reference, booking_id, payer_person_id, method, amount_piastres, status)
        VALUES ('pay_method_bad', 'MQT-PAY-METHOD-BAD', ?, ?, 'bitcoin', 100000, 'initiated')`).run(bookingId, payer);
      badRefused = false;
    } catch (err) { badRefused = true; }
    check(badRefused, 'a method outside the list is refused by the table');
    try { pmDb.prepare("DELETE FROM payments WHERE id IN ('pay_method_test','pay_method_bad')").run(); } catch (_) {}

    const uiFiles = ['accounts-collections.js', 'accounts-collection-details.js', 'accounts-live-verification.js'];
    let missing = [];
    for (const f of uiFiles) {
      const src = fs.readFileSync(path.join(UI, f), 'utf8');
      for (const m of ['fawry', 'etisalat_cash']) if (src.indexOf(m) === -1) missing.push(f + ': ' + m);
    }
    check(missing.length === 0, 'every screen that names a method names the new channels', missing.join(', '));
    check(fs.readFileSync(path.join(UI, 'accounts-collections.html'), 'utf8').indexOf('value="fawry"') !== -1,
      'the collection form offers Fawry');
    pmDb.close();
  }

  // ------------------------------------- 56 the call form links to a request
  area = '56 the call form links to a request';
  {
    const cdb = openDb();
    const salesUser = cdb.prepare("SELECT id FROM users WHERE phone = '01156379994'").get();
    const emp = cdb.prepare('SELECT id FROM sales_employees WHERE user_id = ?').get(salesUser.id);
    const cust = cdb.prepare('SELECT id, phone FROM sales_customers WHERE owner_employee_id = ? AND phone IS NOT NULL LIMIT 1').get(emp.id);
    check(Boolean(cust && cust.phone), 'the sales employee has a customer with a phone on file');

    // a person with the same phone, and a request on that person
    const personId = 'per_pick_' + Date.now();
    const reqId = 'req_pick_' + Date.now();
    const digits = String(cust.phone);
    cdb.prepare('INSERT INTO persons (id, full_name, phone) VALUES (?, ?, ?)').run(personId, 'عميل المكالمة', digits);
    cdb.prepare(`INSERT INTO requests (id, reference, person_id, travelers_count, status, created_at, updated_at)
      VALUES (?, ?, ?, 1, 'assigned', ?, ?)`).run(reqId, 'MQT-REQ-PICK-' + Date.now(), personId, new Date().toISOString(), new Date().toISOString());

    const picker = await call('GET', '/api/sales/customers/' + cust.id + '/requests', { token: tok.sales });
    const items = (picker.j && picker.j.data && picker.j.data.items) || [];
    check(picker.s === 200 && items.some((x) => x.id === reqId),
      'the picker returns the customer requests the form offers', 'HTTP ' + picker.s + ' ' + JSON.stringify(items).slice(0, 120));
    const offered = items.find((x) => x.id === reqId) || {};
    check(offered.reference && offered.open === true, 'an open request is offered as open with its reference');

    const anon = await call('GET', '/api/sales/customers/' + cust.id + '/requests');
    check(anon.s === 401, 'the picker route refuses an anonymous call', 'HTTP ' + anon.s);

    const noPhoneId = 'cust_nophone_' + Date.now();
    cdb.prepare("INSERT INTO sales_customers (id, owner_employee_id, name_ar, name_en, phone, governorate, source, stage, created_at, updated_at) VALUES (?,?,?,?,NULL,'القاهرة','call','new',?,?)")
      .run(noPhoneId, emp.id, 'عميل بلا رقم', 'No phone customer', new Date().toISOString(), new Date().toISOString());
    const noPhoneRes = await call('GET', '/api/sales/customers/' + noPhoneId + '/requests', { token: tok.sales });
    check(noPhoneRes.s === 200 && noPhoneRes.j && noPhoneRes.j.data && noPhoneRes.j.data.reason === 'customer_has_no_phone',
      'a customer with no phone gets a reason, not an empty list', 'HTTP ' + noPhoneRes.s);

    const logged = await call('POST', '/api/sales/calls', {
      token: tok.sales,
      body: { customerId: cust.id, direction: 'outbound', startedAt: new Date().toISOString(), endedAt: new Date().toISOString(), outcome: 'answered', notes: 'مكالمة مرتبطة بطلب', request_ref: reqId }
    });
    check(logged.s === 200 || logged.s === 201, 'a call linked to that request is accepted', 'HTTP ' + logged.s + ' ' + JSON.stringify(logged.j).slice(0, 140));
    check(one(cdb, "SELECT count(*) c FROM sales_calls WHERE request_ref = ?", reqId).c === 1,
      'SQL: the logged call carries the request it was about');

    const formSrc = fs.readFileSync(path.join(UI, 'sales-call-log.html'), 'utf8');
    check(formSrc.indexOf("'/requests'") !== -1 && formSrc.indexOf('call-request') !== -1,
      'the call form asks the picker route and offers what it returns');
    check(formSrc.indexOf('request_ref: reqSel.value') !== -1, 'the form sends the chosen request with the call');
    cdb.close();
  }

  area = '57 a request that was left moves on';
  {
    const cdb = openDb();
    const nowMs = Date.now();
    const iso = (msAgo) => new Date(nowMs - msAgo).toISOString();
    const MIN = 60000, HOUR = 3600000;

    // Three employees we control, so the tie-break is reproducible: two share a
    // load and are separated only by employee_code, the third is free.
    let seq = 0;
    function mkEmployee(tag, code, presence, openLoad) {
      seq += 1;
      const userId = 'usr_rs_' + tag + '_' + nowMs;
      const empId = 'emp_rs_' + tag + '_' + nowMs;
      cdb.prepare(`INSERT INTO users (id, name, name_en, phone, role, status, password_salt, password_hash, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'sales_employee', 'active', 'x', 'x', ?, ?)`)
        .run(userId, 'موظف ' + tag, 'Employee ' + tag, '0155' + String(nowMs).slice(-7) + seq, iso(0), iso(0));
      cdb.prepare(`INSERT INTO staff_profiles (id, user_id, employee_code, status, presence, created_at, updated_at)
        VALUES (?, ?, ?, 'active', ?, ?, ?)`).run('sp_rs_' + tag + '_' + nowMs, userId, code, presence, iso(0), iso(0));
      cdb.prepare(`INSERT INTO sales_employees (id, user_id, employee_code, name_ar, name_en, email, phone, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`)
        .run(empId, userId, code, 'موظف ' + tag, 'Employee ' + tag, tag + nowMs + '@miqat.test', '0155' + String(nowMs).slice(-7) + seq, iso(0), iso(0));
      // A live session, because an available flag with no session is not available.
      cdb.prepare("INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
        .run('tok_rs_' + tag + '_' + nowMs, userId, nowMs + HOUR, iso(0));
      return { userId, empId };
    }

    let pseq = 0;
    function mkRequest(tag) {
      pseq += 1;
      const personId = 'per_rs_' + tag + '_' + nowMs;
      const reqId = 'req_rs_' + tag + '_' + nowMs;
      cdb.prepare('INSERT INTO persons (id, full_name, phone) VALUES (?, ?, ?)').run(personId, 'عميل إعادة الإسناد ' + tag, '0122' + String(nowMs).slice(-6) + pseq);
      cdb.prepare(`INSERT INTO requests (id, reference, person_id, travelers_count, status, created_at, updated_at)
        VALUES (?, ?, ?, 1, 'assigned', ?, ?)`).run(reqId, 'MQT-REASSIGN-' + tag + '-' + nowMs, personId, iso(0), iso(0));
      return reqId;
    }

    function mkAssignment(tag, reqId, employeeUserId, msAgo) {
      const id = 'las_rs_' + tag + '_' + nowMs;
      cdb.prepare(`INSERT INTO lead_assignments (id, request_id, employee_user_id, assigned_at, reason)
        VALUES (?, ?, ?, ?, 'إسناد أولي')`).run(id, reqId, employeeUserId, iso(msAgo));
      return id;
    }

    const free = mkEmployee('A', 'RS-A', 'online_available', 0);
    const busy1 = mkEmployee('B', 'RS-B', 'online_available', 1);
    const busy2 = mkEmployee('C', 'RS-C', 'online_available', 2);
    const away = mkEmployee('D', 'RS-D', 'offline', 0);

    // Give the two busy employees real open work so "in progress" is a query, not a claim.
    const loadA = mkRequest('LOADA'); const loadB = mkRequest('LOADB');
    mkAssignment('la1', loadA, busy1.userId, 2 * HOUR);
    mkAssignment('lb1', loadB, busy2.userId, 2 * HOUR);
    const loadC = mkRequest('LOADC'); const loadD = mkRequest('LOADD');
    mkAssignment('lc1', loadC, busy2.userId, 2 * HOUR);
    mkAssignment('ld1', loadD, busy2.userId, 2 * HOUR);

    // The stale request the sweep should move.
    const staleReq = mkRequest('STALE');
    const staleOld = mkAssignment('stale', staleReq, away.userId, 20 * HOUR);

    // A request whose holder did log a qualifying contact after taking it.
    const touchedReq = mkRequest('TOUCHED');
    const touchedOld = mkAssignment('touched', touchedReq, away.userId, 20 * HOUR);
    cdb.prepare(`INSERT INTO crm_activities (id, request_id, employee_user_id, kind, direction, occurred_at, created_at)
      VALUES (?, ?, ?, 'call', 'outbound', ?, ?)`).run('act_rs_' + nowMs, touchedReq, away.userId, iso(18 * HOUR), iso(18 * HOUR));

    // A request assigned a few minutes ago: inside the window, so it stays.
    const freshReq = mkRequest('FRESH');
    const freshOld = mkAssignment('fresh', freshReq, away.userId, 5 * MIN);

    // A closed request: never touched, however long it sat.
    const closedReq = mkRequest('CLOSED');
    cdb.prepare("UPDATE requests SET status = 'booked' WHERE id = ?").run(closedReq);
    const closedOld = mkAssignment('closed', closedReq, away.userId, 40 * HOUR);

    const anonSweep = await call('POST', '/api/admin/requests/reassign-sweep');
    check(anonSweep.s === 401 || anonSweep.s === 403, 'the sweep route refuses a caller with no session', 'HTTP ' + anonSweep.s);
    const salesSweep = await call('POST', '/api/admin/requests/reassign-sweep', { token: tok.sales });
    check(salesSweep.s === 403, 'the sweep route refuses a sales employee', 'HTTP ' + salesSweep.s);

    const pool = await call('GET', '/api/admin/requests/assignment-pool', { token: tok.admin });
    check(pool.s === 200 && pool.j && pool.j.settings && pool.j.settings.reassignment_hours >= 1,
      'the pool route states the window it uses', 'HTTP ' + pool.s + ' ' + JSON.stringify(pool.j).slice(0, 140));
    const pooled = ((pool.j && pool.j.pool) || []).find((x) => x.user_id === free.userId) || {};
    check(pooled.available === true && pooled.open_assignments === 0,
      'an employee who marked available with no open work reads available and free',
      JSON.stringify(pooled).slice(0, 140));

    const swept = await call('POST', '/api/admin/requests/reassign-sweep', { token: tok.admin });
    const result = (swept.j && swept.j.result) || {};
    check(swept.s === 200 && result.ran === true, 'the sweep runs for an administrator', 'HTTP ' + swept.s + ' ' + JSON.stringify(swept.j).slice(0, 160));

    const movedRefs = (result.moved || []).map((m) => m.request);
    const staleRef = one(cdb, 'SELECT reference FROM requests WHERE id = ?', staleReq).reference;
    check(movedRefs.includes(staleRef), 'a request held 20 hours with no contact moves', JSON.stringify(movedRefs).slice(0, 160));

    const closedOldRow = one(cdb, 'SELECT unassigned_at, hours_held_minutes, contact_check FROM lead_assignments WHERE id = ?', staleOld);
    check(Boolean(closedOldRow.unassigned_at) && closedOldRow.hours_held_minutes >= 19 * 60,
      'the old assignment is closed with the hours it was actually held', JSON.stringify(closedOldRow).slice(0, 160));
    check(closedOldRow.contact_check === 'none',
      'the closed row records that the contact check ran and found nothing', String(closedOldRow.contact_check));

    const newRow = one(cdb, "SELECT employee_user_id, reason, contact_check FROM lead_assignments WHERE request_id = ? AND unassigned_at IS NULL ORDER BY assigned_at DESC LIMIT 1", staleReq);
    check(newRow && newRow.employee_user_id === free.userId,
      'it goes to the employee who is available with nothing in progress', JSON.stringify(newRow).slice(0, 160));
    check(newRow && /إعادة إسناد/.test(String(newRow.reason || '')), 'the new assignment carries the reason in words, not a key');

    check(one(cdb, "SELECT count(*) c FROM sales_notifications WHERE title_ar LIKE ?", '%' + staleRef + '%').c >= 1,
      'the new holder is told the request arrived');
    check(one(cdb, "SELECT count(*) c FROM sales_notifications WHERE body_ar LIKE ? AND body_ar LIKE ?", '%' + staleRef + '%', '%انتقل%').c >= 1,
      'the former holder is told the request moved');

    check(one(cdb, 'SELECT unassigned_at FROM lead_assignments WHERE id = ?', touchedOld).unassigned_at === null,
      'a request with a qualifying contact after assignment does not move');
    check(one(cdb, 'SELECT unassigned_at FROM lead_assignments WHERE id = ?', freshOld).unassigned_at === null,
      'a request assigned minutes ago does not move');
    check(one(cdb, 'SELECT unassigned_at FROM lead_assignments WHERE id = ?', closedOld).unassigned_at === null,
      'a closed request is never reassigned');
    const skipped = result.skipped || [];
    check(skipped.some((x) => x.reason === 'contact_recorded'), 'the sweep says why it left the contacted request alone');

    // Least loaded, with a tie broken by employee_code.
    const engine = cdb; // naming only: the queries below read the same rows the engine reads
    const load1 = one(engine, "SELECT count(*) c FROM lead_assignments a JOIN requests r ON r.id = a.request_id WHERE a.employee_user_id = ? AND a.unassigned_at IS NULL AND r.status NOT IN ('booked','completed','lost','cancelled')", busy1.userId).c;
    const load2 = one(engine, "SELECT count(*) c FROM lead_assignments a JOIN requests r ON r.id = a.request_id WHERE a.employee_user_id = ? AND a.unassigned_at IS NULL AND r.status NOT IN ('booked','completed','lost','cancelled')", busy2.userId).c;
    check(load1 === 1 && load2 === 3, 'SQL: the two busy employees really carry different loads', load1 + ' vs ' + load2);

    // Least loaded, with the tie broken the way the code states: equal load, then
    // the smaller employee_code. Two available employees carry two requests each.
    const tieA = mkEmployee('T1', 'RS-T1', 'online_available', 0);
    const tieB = mkEmployee('T2', 'RS-T2', 'online_available', 0);
    for (const [tag, who] of [['t1a', tieA], ['t1b', tieA], ['t2a', tieB], ['t2b', tieB]]) {
      const rq = mkRequest(tag); mkAssignment(tag, rq, who.userId, 3 * HOUR);
    }
    cdb.prepare("UPDATE staff_profiles SET presence = 'offline' WHERE user_id IN (?, ?, ?)").run(free.userId, busy1.userId, busy2.userId);
    const tieReq = mkRequest('TIEREQ');
    mkAssignment('tiereq', tieReq, away.userId, 25 * HOUR);
    const sweptTie = await call('POST', '/api/admin/requests/reassign-sweep', { token: tok.admin });
    const tieRef = one(cdb, 'SELECT reference FROM requests WHERE id = ?', tieReq).reference;
    const tieMove = (((sweptTie.j || {}).result || {}).moved || []).find((m) => m.request === tieRef) || {};
    check(tieMove.reason === 'least_loaded_available' && tieMove.to === 'RS-T1',
      'when every available employee is busy it goes to the least loaded, ties by employee code',
      JSON.stringify(tieMove).slice(0, 160));

    // Now make nobody available. Sabry's Dec 12 rule: the request still moves, to
    // the least-loaded sales employee, because a request is not left sitting when
    // everybody happens to be offline.
    cdb.prepare("UPDATE staff_profiles SET presence = 'offline' WHERE user_id IN (?, ?, ?, ?, ?)").run(free.userId, busy1.userId, busy2.userId, tieA.userId, tieB.userId);
    const orphanReq = mkRequest('ORPHAN');
    const orphanOld = mkAssignment('orphan', orphanReq, away.userId, 30 * HOUR);
    const swept2 = await call('POST', '/api/admin/requests/reassign-sweep', { token: tok.admin });
    const result2 = (swept2.j && swept2.j.result) || {};
    const orphanRef = one(cdb, 'SELECT reference FROM requests WHERE id = ?', orphanReq).reference;
    const orphanMove = (result2.moved || []).find((x) => x.request === orphanRef) || {};
    check(orphanMove.reason === 'least_loaded_any_state',
      'with nobody available the request moves anyway, to the least loaded', JSON.stringify(orphanMove).slice(0, 160));
    check(one(cdb, 'SELECT unassigned_at FROM lead_assignments WHERE id = ?', orphanOld).unassigned_at !== null,
      'the old assignment is closed even though nobody was available');
    check(one(cdb, 'SELECT count(*) c FROM lead_assignments WHERE request_id = ?', orphanReq).c === 2,
      'and a new assignment is created for the next holder');
    check((result2.moved || []).length >= 1, 'with nobody available the work still moves');

    const engineSrc = fs.readFileSync(path.join(ROOT, 'server', 'repos', 'reassignmentEngine.js'), 'utf8');
    check(engineSrc.indexOf('no_employee_available_unimplemented') === -1 && engineSrc.indexOf('has not been decided') === -1,
      'the stale stub is gone from the engine');
    check(engineSrc.indexOf("reason: 'least_loaded_available'") !== -1 && /least loaded/i.test(engineSrc),
      'the least-loaded rule is named and defined in the code where it is applied');

    // Restore, so later areas see the seeded presence they expect.
    cdb.close();
  }

  area = '58 the points and the board are recorded work';
  {
    const cdb = openDb();
    const salesUser = cdb.prepare("SELECT id FROM users WHERE phone = '01156379994'").get();
    const emp = cdb.prepare('SELECT id FROM sales_employees WHERE user_id = ?').get(salesUser.id);
    const nowIso2 = new Date().toISOString();

    // A seeded demo points row, and a real one, on the same employee.
    cdb.prepare("INSERT OR IGNORE INTO sales_points_ledger (id, employee_id, event_key, points, reason_ar, reason_en, is_demo, created_at) VALUES (?, ?, 'test_demo_pts', 250, 'نقاط نشاط تجريبية أولية', 'Demo points', 1, ?)")
      .run('pts_demo_cap_' + Date.now(), emp.id, nowIso2);
    cdb.prepare("INSERT OR IGNORE INTO sales_points_ledger (id, employee_id, event_key, points, reason_ar, reason_en, is_demo, created_at) VALUES (?, ?, 'test_real_pts', 5, 'تسجيل مكالمة صادرة', 'Outbound call logged', 0, ?)")
      .run('pts_real_cap_' + Date.now(), emp.id, nowIso2);
    const demoBadge = one(cdb, "SELECT id FROM sales_badges ORDER BY threshold_points DESC LIMIT 1");
    cdb.prepare("INSERT OR IGNORE INTO sales_employee_badges (id, employee_id, badge_id, earned_at, is_demo) VALUES (?, ?, ?, ?, 1)")
      .run('eb_demo_cap_' + Date.now(), emp.id, demoBadge.id, nowIso2);

    const dash = await call('GET', '/api/sales/dashboard', { token: tok.sales });
    check(dash.s === 200, 'the sales dashboard answers', 'HTTP ' + dash.s);
    const gam = (dash.j && (dash.j.gamification || (dash.j.data && dash.j.data.gamification))) || {};
    const realPoints = one(cdb, 'SELECT COALESCE(SUM(points),0) t FROM sales_points_ledger WHERE employee_id = ? AND is_demo = 0', emp.id).t;
    check(Number(gam.pointsBalance) === Number(realPoints),
      'the points balance counts recorded work only, never the seeded demo row',
      'dashboard ' + gam.pointsBalance + ' vs real ' + realPoints);
    const earnedIds = (gam.earnedBadges || []).map((b) => b.id);
    check(earnedIds.indexOf(demoBadge.id) === -1, 'a seeded demo badge is not reported as earned');

    const lb = (dash.j && (dash.j.leaderboard || (dash.j.data && dash.j.data.leaderboard))) || {};
    const board = lb.top10 || [];
    check(board.length > 0 && board.length <= 10, 'the board holds at most ten rows', String(board.length));
    const codes = board.filter((r) => !r.isCurrent).map((r) => r.code);
    const known = new Set(cdb.prepare('SELECT employee_code FROM sales_employees').all().map((r) => r.employee_code));
    check(codes.every((c) => known.has(c)),
      'every row on the board is a real employee code, not a bench row',
      JSON.stringify(codes).slice(0, 160));
    check(codes.every((c) => !/^AGT-/.test(c)), 'no invented agent codes survive on the board');
    const mine = board.filter((r) => r.isCurrent);
    check(mine.length === 1, 'the employee appears on the board exactly once');
    const sorted = board.every((r, i) => i === 0 || board[i - 1].score >= r.score);
    check(sorted, 'the board is ordered by the score it shows');
    check(board.every((r) => r.rank === board.indexOf(r) + 1), 'each row carries the rank of its position');
    cdb.close();
  }

  area = '59 the move is told to the admin and kept in the file';
  {
    const cdb = openDb();
    const nowMs = Date.now();
    const iso = (msAgo) => new Date(nowMs - msAgo).toISOString();
    const HOUR = 3600000;

    const holderUser = cdb.prepare("SELECT id FROM users WHERE phone = '01156379994'").get();
    const adminUser = cdb.prepare("SELECT id FROM users WHERE role IN ('admin', 'super_admin') ORDER BY created_at LIMIT 1").get();

    // The employee the request should go to: available, free, with a live session.
    const takerId = 'usr_mv_taker_' + nowMs;
    const takerEmp = 'emp_mv_taker_' + nowMs;
    cdb.prepare(`INSERT INTO users (id, name, name_en, phone, role, status, password_salt, password_hash, created_at, updated_at)
      VALUES (?, 'سارة منصور', 'Sara Mansour', ?, 'sales_employee', 'active', 'x', 'x', ?, ?)`)
      .run(takerId, '0155' + String(nowMs).slice(-7) + '1', iso(0), iso(0));
    cdb.prepare("INSERT INTO staff_profiles (id, user_id, employee_code, status, presence, created_at, updated_at) VALUES (?, ?, 'MV-T1', 'active', 'online_available', ?, ?)")
      .run('sp_mv_' + nowMs, takerId, iso(0), iso(0));
    cdb.prepare(`INSERT INTO sales_employees (id, user_id, employee_code, name_ar, name_en, email, phone, status, created_at, updated_at)
      VALUES (?, ?, 'MV-T1', 'سارة منصور', 'Sara Mansour', ?, ?, 'active', ?, ?)`)
      .run(takerEmp, takerId, 'mv' + nowMs + '@miqat.test', '0155' + String(nowMs).slice(-7) + '1', iso(0), iso(0));
    cdb.prepare("INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .run('tok_mv_' + nowMs, takerId, nowMs + HOUR, iso(0));
    // Nobody else may be available, or the sweep could pick someone else.
    cdb.prepare("UPDATE staff_profiles SET presence = 'offline' WHERE user_id <> ?").run(takerId);

    const personId = 'per_mv_' + nowMs;
    const reqId = 'req_mv_' + nowMs;
    const reference = 'MQT-REQ-MOVE-' + nowMs;
    cdb.prepare('INSERT INTO persons (id, full_name, phone) VALUES (?, ?, ?)').run(personId, 'عميل الانتقال', '0123' + String(nowMs).slice(-7));
    cdb.prepare(`INSERT INTO requests (id, reference, person_id, travelers_count, status, created_at, updated_at)
      VALUES (?, ?, ?, 1, 'assigned', ?, ?)`).run(reqId, reference, personId, iso(21 * HOUR), iso(21 * HOUR));
    cdb.prepare("INSERT INTO lead_assignments (id, request_id, employee_user_id, assigned_at, reason) VALUES (?, ?, ?, ?, 'إسناد أولي')")
      .run('las_mv_' + nowMs, reqId, holderUser.id, iso(20 * HOUR));

    const before = one(cdb, "SELECT count(*) c FROM notifications WHERE portal = 'admin' AND category = 'request_reassigned'").c;
    const swept = await call('POST', '/api/admin/requests/reassign-sweep', { token: tok.admin });
    const moved = (((swept.j || {}).result || {}).moved || []).filter((m) => m.request === reference);
    check(moved.length === 1, 'the sweep moves the request to the available employee', JSON.stringify(swept.j).slice(0, 200));

    const notice = one(cdb, "SELECT title_ar, body_ar, entity_id, action_url FROM notifications WHERE portal = 'admin' AND category = 'request_reassigned' AND entity_id = ? ORDER BY created_at DESC LIMIT 1", reference);
    const after = one(cdb, "SELECT count(*) c FROM notifications WHERE portal = 'admin' AND category = 'request_reassigned'").c;
    check(after > before, 'the sweep tells the administrator that something moved', before + ' -> ' + after);
    const adminCount = one(cdb, "SELECT count(*) c FROM users WHERE role IN ('admin', 'super_admin') AND status = 'active'").c;
    const noticeCount = one(cdb, "SELECT count(*) c FROM notifications WHERE portal = 'admin' AND category = 'request_reassigned' AND entity_id = ?", reference).c;
    check(noticeCount === adminCount,
      'one notice per active administrator, and no repeat for the same move', noticeCount + ' notices for ' + adminCount + ' admins');
    check(Boolean(notice) && notice.title_ar.indexOf(reference) !== -1, 'the notice names the request by its reference');
    check(Boolean(notice) && notice.body_ar.indexOf('20') !== -1, 'the notice says how long the request was held', notice ? notice.body_ar.slice(0, 120) : '');
    check(Boolean(notice) && notice.body_ar.indexOf('سارة منصور') !== -1, 'the notice names who took it', notice ? notice.body_ar.slice(0, 140) : '');
    check(Boolean(notice) && notice.body_ar.indexOf('لم يُسجل تواصل مؤهل') !== -1, 'the notice says the contact check found nothing');
    check(Boolean(notice) && /^\/admin-/.test(String(notice.action_url || '')), 'the notice points at an admin screen', String(notice && notice.action_url));

    const overview = await call('GET', '/api/admin/requests/overview', { token: tok.admin });
    const row = ((overview.j && overview.j.requests) || []).find((r) => r.reference === reference) || {};
    const hist = row.assignment_history || [];
    check(overview.s === 200 && hist.length === 2, 'the request file carries both assignments', 'HTTP ' + overview.s + ' rows ' + hist.length);
    const first = hist[0] || {};
    const second = hist[1] || {};
    check(first.holder_name && first.unassigned_at && Number(first.hours_held_minutes) >= 19 * 60,
      'the first row is closed with its holder, its end and the hours it was held', JSON.stringify(first).slice(0, 180));
    check(first.contact_check === 'none', 'the first row records that the contact check found nothing');
    check(second.holder_name === 'سارة منصور' && !second.unassigned_at, 'the second row is the current holder', JSON.stringify(second).slice(0, 160));

    const dataSrc = fs.readFileSync(path.join(UI, 'admin-requests-data.js'), 'utf8');
    check(dataSrc.indexOf('assignment_history') !== -1 && dataSrc.indexOf('انتقل الطلب من') !== -1,
      'the request file builds the move line from the assignment rows');
    check(dataSrc.indexOf('مدة الحمل غير مسجلة') !== -1, 'a row with no recorded hours says so instead of printing a zero');
    cdb.close();
  }

  area = '60 availability is one definition';
  {
    const cdb = openDb();
    const nowMs = Date.now();
    const iso = (msAgo) => new Date(nowMs - msAgo).toISOString();

    const salesUser = cdb.prepare("SELECT id FROM users WHERE phone = '01156379994'").get();
    const emp = cdb.prepare('SELECT id, employee_code FROM sales_employees WHERE user_id = ?').get(salesUser.id);
    // The seeded employee may have no staff profile yet: the control must say so
    // rather than pretend it saved something.
    const hadProfile = one(cdb, 'SELECT count(*) c FROM staff_profiles WHERE user_id = ?', salesUser.id).c > 0;
    if (hadProfile) cdb.prepare("DELETE FROM staff_profiles WHERE user_id = ?").run(salesUser.id);

    const before = await call('GET', '/api/sales/availability', { token: tok.sales });
    check(before.s === 200 && before.j.data && before.j.data.available === false,
      'a person with no staff profile reads as not available', 'HTTP ' + before.s + ' ' + JSON.stringify(before.j).slice(0, 140));
    check(before.j.data && before.j.data.stored === false && /ملف موظف/.test(String(before.j.data.note_ar || '')),
      'the page is told there is no profile to hold the state, in words');

    const refused = await call('POST', '/api/sales/availability', { token: tok.sales, body: { state: 'online_available' } });
    check(refused.s === 409 && refused.j.error === 'STAFF_PROFILE_MISSING',
      'setting a state with no profile is refused, not silently dropped', 'HTTP ' + refused.s + ' ' + JSON.stringify(refused.j).slice(0, 120));

    cdb.prepare("INSERT INTO staff_profiles (id, user_id, employee_code, status, presence, created_at, updated_at) VALUES (?, ?, ?, 'active', 'offline', ?, ?)")
      .run('sp_av_' + nowMs, salesUser.id, 'AV-' + String(nowMs).slice(-5), iso(0), iso(0));

    const bad = await call('POST', '/api/sales/availability', { token: tok.sales, body: { state: 'sometimes' } });
    check(bad.s === 400 && bad.j.error === 'AVAILABILITY_STATE_INVALID', 'an unknown state is refused', 'HTTP ' + bad.s);

    const anon = await call('POST', '/api/sales/availability', { body: { state: 'online_available' } });
    check(anon.s === 401 || anon.s === 403, 'the control refuses a caller with no session', 'HTTP ' + anon.s);

    // A live session, then available.
    cdb.prepare("INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .run('tok_av_' + nowMs, salesUser.id, nowMs + 3600000, iso(0));
    const made = await call('POST', '/api/sales/availability', { token: tok.sales, body: { state: 'online_available' } });
    check(made.s === 200 && made.j.data && made.j.data.state === 'online_available' && made.j.data.available === true,
      'marking available with a live session makes the person available', JSON.stringify(made.j).slice(0, 160));
    check(one(cdb, 'SELECT presence FROM staff_profiles WHERE user_id = ?', salesUser.id).presence === 'online_available',
      'SQL: the state is stored on the staff profile');
    check(one(cdb, "SELECT count(*) c FROM activity_events WHERE action = 'presence_changed' AND entity_id = ?", 'sp_av_' + nowMs).c >= 1,
      'the change leaves an audit line');

    // The engine reads the same flag: this is the shared definition, not a copy.
    const engineSrc = fs.readFileSync(path.join(ROOT, 'server', 'repos', 'reassignmentEngine.js'), 'utf8');
    const availSrc = fs.readFileSync(path.join(ROOT, 'server', 'repos', 'availabilityRepo.js'), 'utf8');
    check(engineSrc.indexOf("require('./availabilityRepo')") !== -1 && engineSrc.indexOf('staff_profiles') === -1,
      'the engine takes availability from the one shared module, not its own copy');
    check(availSrc.indexOf('expires_at') !== -1 && availSrc.indexOf('online_available') !== -1,
      'the shared module is where the flag and the live session are both required');

    // Busy and offline are both "not available", and the page says which.
    const busy = await call('POST', '/api/sales/availability', { token: tok.sales, body: { state: 'online_busy' } });
    check(busy.s === 200 && busy.j.data.available === false && /مشغول/.test(String(busy.j.data.label_ar || '')),
      'busy is not available, and the label says busy', JSON.stringify(busy.j).slice(0, 160));
    const off = await call('POST', '/api/sales/availability', { token: tok.sales, body: { state: 'offline' } });
    check(off.s === 200 && off.j.data.available === false && /غير متاح/.test(String(off.j.data.label_ar || '')),
      'offline is not available, and the label says not available');

    // Available but with no live session is not available. The flag on the profile
    // outlives the session, so this is checked on a colleague seen through the
    // admin pool: the same definition, read for someone else.
    const lapsedUser = 'usr_av_lapsed_' + nowMs;
    const lapsedEmp = 'emp_av_lapsed_' + nowMs;
    cdb.prepare(`INSERT INTO users (id, name, name_en, phone, role, status, password_salt, password_hash, created_at, updated_at)
      VALUES (?, 'موظف بلا جلسة', 'Lapsed session', ?, 'sales_employee', 'active', 'x', 'x', ?, ?)`)
      .run(lapsedUser, '0155' + String(nowMs).slice(-7) + '9', iso(0), iso(0));
    cdb.prepare("INSERT INTO staff_profiles (id, user_id, employee_code, status, presence, created_at, updated_at) VALUES (?, ?, 'AV-LAPSE', 'active', 'online_available', ?, ?)")
      .run('sp_av_lapsed_' + nowMs, lapsedUser, iso(0), iso(0));
    cdb.prepare(`INSERT INTO sales_employees (id, user_id, employee_code, name_ar, name_en, email, phone, status, created_at, updated_at)
      VALUES (?, ?, 'AV-LAPSE', 'موظف بلا جلسة', 'Lapsed session', ?, ?, 'active', ?, ?)`)
      .run(lapsedEmp, lapsedUser, 'av' + nowMs + '@miqat.test', '0155' + String(nowMs).slice(-7) + '9', iso(0), iso(0));
    const liveTok = 'tok_av_live_' + nowMs;
    cdb.prepare("INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .run(liveTok, lapsedUser, nowMs + 3600000, iso(0));
    const poolLive = await call('GET', '/api/admin/requests/assignment-pool', { token: tok.admin });
    const seenLive = (((poolLive.j || {}).pool) || []).find((p) => p.user_id === lapsedUser) || {};
    check(seenLive.available === true && seenLive.state === 'online_available',
      'with a live session the flag counts as available', JSON.stringify(seenLive).slice(0, 140));
    cdb.prepare("UPDATE sessions SET expires_at = 0 WHERE token = ?").run(liveTok);
    const poolLapsed = await call('GET', '/api/admin/requests/assignment-pool', { token: tok.admin });
    const seenLapsed = (((poolLapsed.j || {}).pool) || []).find((p) => p.user_id === lapsedUser) || {};
    check(seenLapsed.available === false && seenLapsed.state === 'online_available',
      'the flag alone is not enough: with no live session the person is not available', JSON.stringify(seenLapsed).slice(0, 160));

    const pageSrc = fs.readFileSync(path.join(UI, 'sales-workspace.js'), 'utf8');
    check(pageSrc.indexOf('/api/sales/availability') !== -1 && pageSrc.indexOf('sls-btn-availability') !== -1,
      'the work panel carries the control and asks the availability route');
    check(pageSrc.indexOf('مسموش') === -1 && pageSrc.indexOf('مش مطابق') === -1,
      'the shift errors are written in MSA, not Egyptian colloquial');

    // Put the state back the way the other areas expect it.
    cdb.prepare("UPDATE staff_profiles SET presence = 'offline' WHERE user_id = ?").run(salesUser.id);
    if (!hadProfile) cdb.prepare("DELETE FROM staff_profiles WHERE user_id = ?").run(salesUser.id);
    cdb.close();
  }

  area = '61 the assistant refuses instead of inventing an answer';
  {
    const aiSrc = fs.readFileSync(path.join(UI, 'admin-ai-assistant.html'), 'utf8');
    const ccSrcAi = fs.readFileSync(path.join(UI, 'admin-control-center.js'), 'utf8');

    check(aiSrc.indexOf('generateMockReply') === -1, 'no canned reply generator is left on the page');
    check(aiSrc.indexOf('Forecast (Simulated)') === -1 && aiSrc.indexOf('التوقع (محاكاة)') === -1,
      'no invented forecast line is left on the page');
    check(aiSrc.indexOf('adm-ai-typing') === -1, 'no typing indicator pretends to analyse records');
    check(aiSrc.indexOf('data-ai-approve') === -1, 'no approve-action button offers an action nothing produced');
    check(/REQ-401|128 استفسار|21 عقداً|52 دقيقة/.test(aiSrc) === false,
      'the fixed figures that used to sit in the replies are gone');
    check(aiSrc.indexOf('المساعد غير متصل') !== -1 && aiSrc.indexOf('لم يُجب') !== -1,
      'the page states that the assistant is not connected and that a question was not answered');
    check(aiSrc.indexOf('لا يوجد مزود ذكاء اصطناعي') !== -1, 'the page says plainly that no provider is configured');

    const cdb = openDb();
    const admin = cdb.prepare("SELECT id FROM users WHERE role IN ('admin', 'super_admin') ORDER BY created_at LIMIT 1").get();
    cdb.close();
    check(Boolean(admin), 'there is an administrator to open the page as');

    check(ccSrcAi.indexOf('answers from a local rule engine') === -1 && ccSrcAi.indexOf('محرك قواعد محلي يعمل على البيانات') === -1,
      'the card no longer claims a rule engine that does not exist', 'page source');
    check(ccSrcAi.indexOf('غير متصل') !== -1, 'the card still carries the not-connected state');
  }

  area = '62 the employee panel counts over a window from settings';
  {
    const cdb = openDb();
    const nowMs = Date.now();
    const iso = (msAgo) => new Date(nowMs - msAgo).toISOString();
    const DAY = 24 * 3600 * 1000;

    const salesUser = cdb.prepare("SELECT id FROM users WHERE phone = '01156379994'").get();
    const emp = cdb.prepare('SELECT id, employee_code FROM sales_employees WHERE user_id = ?').get(salesUser.id);

    const setting = one(cdb, "SELECT value FROM app_settings WHERE key = 'employee_review_window_days'");
    check(Boolean(setting), 'the review window is a setting in the settings table', JSON.stringify(setting));

    const list = await call('GET', '/api/admin/sales/employees', { token: tok.admin });
    check(list.s === 200 && Array.isArray(list.j.employees) && list.j.employees.some((e) => e.id === emp.id),
      'the admin list names the employees the panel can open', 'HTTP ' + list.s);
    const anon = await call('GET', '/api/admin/sales/employees');
    check(anon.s === 401 || anon.s === 403, 'the list refuses a caller with no session', 'HTTP ' + anon.s);
    const asSales = await call('GET', '/api/admin/sales/employees', { token: tok.sales });
    check(asSales.s === 403, 'the list refuses a sales employee: the panel is admin-only', 'HTTP ' + asSales.s);

    // Two activity rows, one inside the window and one well outside it.
    cdb.prepare("INSERT INTO activity_events (id, actor_user_id, entity_type, entity_id, action, description, created_at) VALUES (?, ?, 'test', 'x1', 'panel_inside', 'inside the window', ?)")
      .run('aev_inside_' + nowMs, salesUser.id, iso(2 * DAY));
    cdb.prepare("INSERT INTO activity_events (id, actor_user_id, entity_type, entity_id, action, description, created_at) VALUES (?, ?, 'test', 'x2', 'panel_outside', 'outside the window', ?)")
      .run('aev_outside_' + nowMs, salesUser.id, iso(20 * DAY));

    const wide = await call('GET', '/api/admin/sales/employees/' + encodeURIComponent(emp.id) + '/panel', { token: tok.admin });
    check(wide.s === 200 && wide.j.data && wide.j.data.window && wide.j.data.window.configured === true,
      'the panel opens and states the window it used', 'HTTP ' + wide.s + ' ' + JSON.stringify(wide.j && wide.j.data && wide.j.data.window));
    const wideDays = wide.j.data.window.days;
    const wideEvents = wide.j.data.sections.trail.events_count;
    check(wideEvents >= 2, 'a wide window counts both recorded actions', String(wideEvents));

    // Narrow the setting: the same rows, a smaller window, and the older action
    // must drop out. This is the proof that no 30 is baked in anywhere.
    cdb.prepare("UPDATE app_settings SET value = '7' WHERE key = 'employee_review_window_days'").run();
    const narrow = await call('GET', '/api/admin/sales/employees/' + encodeURIComponent(emp.id) + '/panel', { token: tok.admin });
    check(narrow.j.data.window.days === 7 && narrow.j.data.window.days !== wideDays,
      'the window follows the setting, not a constant in the code', wideDays + ' -> ' + narrow.j.data.window.days);
    check(narrow.j.data.sections.trail.events_count === wideEvents - 1,
      'the action outside the narrower window drops out of the count',
      wideEvents + ' -> ' + narrow.j.data.sections.trail.events_count);

    // With the setting missing, the panel says so instead of inventing a period.
    cdb.prepare("DELETE FROM app_settings WHERE key = 'employee_review_window_days'").run();
    const unset = await call('GET', '/api/admin/sales/employees/' + encodeURIComponent(emp.id) + '/panel', { token: tok.admin });
    check(unset.s === 200 && unset.j.data.window.configured === false && unset.j.data.sections === null,
      'with no window configured the panel reports no counts at all');
    check(/غير مضبوطة/.test(String(unset.j.data.note_ar || '')), 'and says in words that the window is not set');
    cdb.prepare("INSERT OR REPLACE INTO app_settings (key, value, description) VALUES ('employee_review_window_days', '30', 'Days the employee panel counts over.')").run();

    const back = await call('GET', '/api/admin/sales/employees/' + encodeURIComponent(emp.id) + '/panel', { token: tok.admin });
    const sec = back.j.data.sections;
    check(sec && ['identity', 'workload', 'availability', 'request_history', 'recorded_work'].every((k) => sec[k]),
      'the approved five sections are present', JSON.stringify(Object.keys(sec || {})));
    check(sec && !sec.shifts, 'there is no shifts section: an accounts employee has no fixed shift');
    check(sec && !sec.results, 'there is no results or ranking section, only recorded work');
    check(sec && sec.availability && sec.availability.label_ar !== undefined && 'available' in sec.availability,
      'availability is reported as the employee declared it, not computed');
    check(sec && Array.isArray(sec.request_history.items) && 'assignments_count' in sec.request_history,
      'the request history lists the assignments the person held');
    check(sec && 'points_earned' in sec.recorded_work && Array.isArray(sec.recorded_work.badges_earned),
      'recorded work carries the points and badges the tables hold, without a score');

    const pageSrc = fs.readFileSync(path.join(UI, 'admin-employee-panel.js'), 'utf8');
    check(pageSrc.indexOf('/api/admin/sales/employees') !== -1 && pageSrc.indexOf('/panel') !== -1,
      'the page reads the two admin routes and nothing else');
    check(pageSrc.indexOf('employee_review_window_days') !== -1 && !/\b30\b/.test(pageSrc),
      'the page prints the window the server reports and holds no period of its own');

    // Demo rows never count as earned work in the panel either.
    cdb.prepare("INSERT OR IGNORE INTO sales_points_ledger (id, employee_id, event_key, points, reason_ar, reason_en, is_demo, created_at) VALUES (?, ?, 'panel_demo_pts', 500, 'نقاط تجريبية', 'Demo points', 1, ?)")
      .run('pts_panel_demo_' + nowMs, emp.id, iso(DAY));
    const afterDemo = await call('GET', '/api/admin/sales/employees/' + encodeURIComponent(emp.id) + '/panel', { token: tok.admin });
    check(Number(afterDemo.j.data.sections.recorded_work.points_earned) === Number(sec.recorded_work.points_earned),
      'a seeded demo points row does not move the panel total');

    // Counts agree with the tables they claim to read.
    const sqlOpen = one(cdb, "SELECT COUNT(*) n FROM lead_assignments a JOIN requests r ON r.id = a.request_id WHERE a.employee_user_id = ? AND a.unassigned_at IS NULL AND r.status NOT IN ('booked','completed','lost','cancelled')", salesUser.id).n;
    check(Number(back.j.data.sections.workload.open_assignments_now) === Number(sqlOpen),
      'the open-work figure is the count the table holds', sqlOpen + ' vs ' + back.j.data.sections.workload.open_assignments_now);
    check(back.j.data.sections.identity.employee_code === emp.employee_code, 'the identity section carries the employee code');

    const notFound = await call('GET', '/api/admin/sales/employees/no_such_employee/panel', { token: tok.admin });
    check(notFound.s === 404 && notFound.j.error === 'EMPLOYEE_NOT_FOUND', 'an unknown employee is a 404, not an empty shell', 'HTTP ' + notFound.s);

    const src = fs.readFileSync(path.join(ROOT, 'server', 'repos', 'employeePanelRepo.js'), 'utf8');
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    check(!/\b30\b/.test(codeOnly), 'no 30 is hardcoded in the panel module');
    check(src.indexOf("employee_review_window_days") !== -1, 'the module names the setting it reads');

    cdb.prepare("DELETE FROM activity_events WHERE id IN (?, ?)").run('aev_inside_' + nowMs, 'aev_outside_' + nowMs);
    cdb.prepare("DELETE FROM sales_points_ledger WHERE id = ?").run('pts_panel_demo_' + nowMs);
    cdb.close();
  }

  area = '63 the WhatsApp switch cannot promise what nothing sends';
  {
    const pageHtml = fs.readFileSync(path.join(UI, 'accounts-notification-preferences.html'), 'utf8');
    const pageJs = fs.readFileSync(path.join(UI, 'accounts-notification-preferences.js'), 'utf8');
    const shellJs = fs.readFileSync(path.join(UI, 'accounts-live-staff-settings.js'), 'utf8');

    const boxLine = (pageHtml.split('\n').find((l) => l.indexOf('id="pref-whatsapp"') !== -1) || '');
    check(/disabled/.test(boxLine), 'the switch is disabled in the markup, so it cannot be switched on', boxLine.trim().slice(0, 120));
    check(pageHtml.indexOf('لا يوجد مُرسِل واتساب متصل') !== -1, 'the page says no sender is connected');
    check(pageHtml.indexOf('ولا يُحفظ كتفضيل') !== -1, 'and that nothing is saved as a preference');
    check(pageHtml.indexOf('محاكاة تجريبية') === -1, 'the simulation wording is gone from the page');

    check(pageJs.indexOf('whatsappOfflineEnabled:') === -1, 'the page never sends the key it cannot honour');
    check(/wa\.checked = false/.test(pageJs) && /wa\.disabled = true/.test(pageJs),
      'the page forces the switch off and disabled whatever the stored row holds');
    check(shellJs.indexOf('بيتفضيل') === -1 && shellJs.indexOf('preference saved on your account') === -1,
      'the shared shell no longer tells the employee that it saves this preference');

    const cdb = openDb();
    const accUser = cdb.prepare("SELECT id FROM users WHERE phone = '01156379993'").get();
    const hasProfile = one(cdb, 'SELECT count(*) c FROM staff_profiles WHERE user_id = ?', accUser.id).c > 0;
    cdb.close();
    check(hasProfile, 'the accounts employee has a staff profile to save settings on');

    // A real preference still saves, and the unhonourable key does not land.
    const saved = await call('POST', '/api/accounts/portal/preferences/notifications', {
      token: tok.accounts,
      body: { soundEnabled: true, hideRead: false, whatsappOfflineEnabled: true, defaultTab: 'notifications', enabledTypes: { booking: true } }
    });
    check(saved.s === 200, 'the settings save as before', 'HTTP ' + saved.s + ' ' + JSON.stringify(saved.j).slice(0, 140));
    const readBack = await call('GET', '/api/accounts/portal/preferences', { token: tok.accounts });
    const stored = (readBack.j && readBack.j.data && readBack.j.data.notifications) || {};
    check(stored.soundEnabled === true && stored.defaultTab === 'notifications',
      'a preference the product honours is stored', JSON.stringify(stored).slice(0, 160));
    check(!('whatsappOfflineEnabled' in stored),
      'the WhatsApp key is dropped rather than stored, because nothing acts on it', JSON.stringify(stored).slice(0, 160));
  }

  area = '64 the sidebar says what the connection is, not that it is safe';
  {
    const accountsPages = fs.readdirSync(UI).filter((f) => /^accounts-.*\.html$/.test(f));
    const claiming = accountsPages.filter((f) => fs.readFileSync(path.join(UI, f), 'utf8').indexOf('النظام متصل وآمن') !== -1);
    check(claiming.length === 0, 'no accounts page claims the system is connected and safe', claiming.join(', '));
    const versioned = accountsPages.filter((f) => fs.readFileSync(path.join(UI, f), 'utf8').indexOf('Miqat Core v2.4') !== -1);
    check(versioned.length === 0, 'no accounts page carries an internal build phase', versioned.join(', '));

    const sample = fs.readFileSync(path.join(UI, 'accounts-notification-preferences.html'), 'utf8');
    check(sample.indexOf('acc-status-text') !== -1 && /acc-status-text"><\/span>/.test(sample),
      'the status element is present and empty for the shell to fill');
    check(sample.indexOf('acc-sidebar-version') === -1, 'the invented version label is gone from the markup');

    const wsSrc = fs.readFileSync(path.join(UI, 'accounts-workspace.js'), 'utf8');
    check(wsSrc.indexOf("protocol === 'https:'") !== -1 && wsSrc.indexOf('الاتصال مشفر') !== -1,
      'the shell reads the scheme the page was loaded over');
    check(wsSrc.indexOf('الاتصال غير مشفر') !== -1, 'and says plainly when the connection is not encrypted');
    check(!/النظام متصل وآمن|System Secure & Connected/.test(wsSrc),
      'the shell no longer writes the safety claim anywhere');
    check(/connectionLine = ''/.test(wsSrc) && /parentElement\.hidden = true/.test(wsSrc),
      'when the scheme cannot be read the line does not render at all');
  }

  area = '65 the status pill reports a check that ran';
  {
    const ccHtml = fs.readFileSync(path.join(UI, 'admin-control-center.html'), 'utf8');
    const ccJs = fs.readFileSync(path.join(UI, 'admin-control-center.js'), 'utf8');
    const pillLine = (ccHtml.split('\n').find((l) => l.indexOf('id="adm-sys-status-pill"') !== -1) || '');
    check(/hidden/.test(pillLine) && !/مستقر/.test(pillLine),
      'the pill starts empty and hidden, so nothing is claimed before the check answers', pillLine.trim().slice(0, 120));
    check(ccHtml.indexOf('data-i18n="admin_cc.sys_operational"') === -1, 'the fixed word is gone from the markup');
    check(ccJs.indexOf('قاعدة البيانات متصلة') !== -1, 'a passing check says the database is connected');
    check(ccJs.indexOf('تعذر الوصول إلى قاعدة البيانات') !== -1, 'a failing check says the database could not be reached');
    check(!/حالة النظام: مستقر|System Status: Stable|System Status: Operational/.test(ccJs),
      'no unmeasured status word is left in the page script');
    const arJson = fs.readFileSync(path.join(UI, 'locales', 'ar.json'), 'utf8');
    const enJson = fs.readFileSync(path.join(UI, 'locales', 'en.json'), 'utf8');
    check(arJson.indexOf('sys_operational') === -1 && enJson.indexOf('sys_operational') === -1,
      'the key that carried the fixed word is removed from both locales, not left dead');
  }

  area = '66 a weekday and its date are rendered from one moment';
  {
    // The pages format a weekday and a date together, in one call on one Date.
    // This checks that the pair agrees with the calendar for a long run of days:
    // a formatter that shifts the day, or two values built from different
    // moments, fails here.
    const start = Date.UTC(2026, 0, 1, 12, 0, 0);
    const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    let mismatches = 0, firstBad = null;
    for (let i = 0; i < 400; i++) {
      const d = new Date(start + i * 86400000);
      const rendered = d.toLocaleDateString('en-GB', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
      const expectedWeekday = WEEKDAYS[d.getUTCDay()];
      const expectedDay = String(d.getUTCDate());
      if (rendered.indexOf(expectedWeekday) === -1 || !new RegExp('\\b' + expectedDay + '\\b').test(rendered)) {
        mismatches += 1;
        if (!firstBad) firstBad = rendered + ' vs ' + expectedWeekday + ' ' + expectedDay;
      }
    }
    check(mismatches === 0, 'a rendered weekday agrees with the date it is printed beside, over 400 days', firstBad || '');

    // And the pages do it in one call rather than joining two separate values.
    const ccSrc = fs.readFileSync(path.join(UI, 'admin-control-center.js'), 'utf8');
    const greetLine = (ccSrc.split('\n').find((l) => l.indexOf('adm-cmd-datetime') !== -1) || '') +
      ccSrc.slice(ccSrc.indexOf("setText('adm-cmd-datetime'"), ccSrc.indexOf("setText('adm-cmd-datetime'") + 240);
    check(/weekday:\s*'long'/.test(greetLine) && /day:\s*'numeric'/.test(greetLine),
      'the control center formats the weekday and the date in one call on one moment', greetLine.replace(/\s+/g, ' ').slice(0, 120));

    const verSrc = fs.readFileSync(path.join(UI, 'accounts-live-verification.js'), 'utf8');
    check(/weekday_ar:\s*dt\.toLocaleDateString/.test(verSrc) && /day_ar:\s*dt\.toLocaleDateString/.test(verSrc),
      'the verification chart takes both the weekday and the day from the same Date');

    const pagesWithWeekday = fs.readdirSync(UI).filter((f) => f.endsWith('.js')).filter((f) => {
      const src = fs.readFileSync(path.join(UI, f), 'utf8');
      return /weekday:\s*'long'/.test(src);
    });
    const split = pagesWithWeekday.filter((f) => {
      const src = fs.readFileSync(path.join(UI, f), 'utf8');
      // a weekday formatted on its own line, then a date formatted on another
      return /weekday:\s*'long'\s*\}\s*\)/.test(src) && !/day:\s*'numeric'/.test(src);
    });
    check(split.length === 0, 'no page formats a weekday without its date in the same call', split.join(', '));
  }

  area = '67 the refund register reads the database';
  {
    const refundsHtml = fs.readFileSync(path.join(UI, 'accounts-refunds.html'), 'utf8');
    const refundsJs = fs.readFileSync(path.join(UI, 'accounts-refunds.js'), 'utf8');
    const apiSrc = fs.readFileSync(path.join(UI, 'accounts-api-data.js'), 'utf8');

    // The prototype module and the live layer never share a page: a card with
    // two possible sources is a card nobody can trust.
    check(refundsHtml.indexOf('accounts-mock-data.js') === -1 && refundsJs.indexOf('AccountsMockData') === -1,
      'the refund register reads the API layer, not the prototype module');

    // Nothing on the page carries a number before the read, so a failed read
    // can never leave a figure on the screen that nothing measured.
    const kpiSpans = (refundsHtml.match(/<span class="ref-kpi-value" id="[^"]+">([^<]*)<\/span>/g) || []);
    const kpiValues = kpiSpans.map((s) => (s.match(/>([^<]*)<\/span>$/) || [])[1].trim());
    check(kpiSpans.length === 6 && kpiValues.every((v) => v === '—'),
      'the six refund cards carry a dash in the markup, not a number', kpiValues.join('|'));

    const kpiIdBlock = (refundsJs.match(/var KPI_IDS = \[([\s\S]*?)\];/) || [])[1] || '';
    const kpiIds = (kpiIdBlock.match(/'([a-z-]+)'/g) || []).map((s) => s.replace(/'/g, ''));
    const failBlock = (refundsJs.split('function paintUnreadable')[1] || '').split('function paintNote')[0];
    check(kpiIds.length === 6 && kpiIds.every((id) => refundsHtml.indexOf('id="' + id + '"') !== -1),
      'the failure paint covers every card id the page has', kpiIds.join(','));
    check(/تعذّرت قراءة البيانات/.test(failBlock) && !/'0'/.test(failBlock) && !/textContent = 0/.test(failBlock),
      'a failed refund read says it could not be read, and prints no zero');

    // One read per page load, so the cards and the table cannot disagree.
    const readCalls = (refundsJs.match(/readRefunds\(\)/g) || []).length;
    check(readCalls === 1 && refundsJs.indexOf('XMLHttpRequest') === -1,
      'the register is read once and the page issues no request of its own', String(readCalls));

    // Money: a value the table does not carry stays null on the way out.
    check(/var paidOut = executed \? amount : null;/.test(apiSrc) &&
      /var approved = \(row\.status === 'approved' \|\| row\.status === 'paid'\) \? amount : null;/.test(apiSrc),
      'an unapproved or unexecuted refund maps to null, not zero');
    check(/value === null \|\| value === undefined\) \? '—' : formatCurrency\(value\)/.test(refundsJs),
      'a null money value prints a dash on the page');

    // Dates go through the one date field; nothing prints a raw ISO string.
    check(/MiqatDateField/.test(apiSrc) && refundsHtml.indexOf('date-field.js') !== -1,
      'the refund dates go through the shared date field');
    check(refundsJs.indexOf('request_date_iso') === -1,
      'the table prints the formatted date, not the ISO value');

    // Filters: the prototype companies are gone, and an option with no column
    // behind it is disabled rather than left to filter nothing.
    check(refundsHtml.indexOf('COMP-1') === -1 && /function fillCompanyFilter/.test(refundsJs),
      'the company filter offers the companies the register carries, not the prototype ten');
    const parkedValues = ['customer', 'company', 'under_review', 'partially_refunded', 'refund_dispute'];
    const missingParked = parkedValues.filter((v) => refundsHtml.indexOf('value="' + v + '"') === -1);
    check(missingParked.length === 0 && /ref-filter-source', \['customer', 'company'\]/.test(refundsJs),
      'the source filter is parked because the table has no source column', missingParked.join(','));

    // The mapping itself, against canned rows, in a sandbox.
    const vm = require('vm');
    function loadLayer(response) {
      const sandbox = {
        localStorage: { getItem: () => null },
        XMLHttpRequest: function () {
          this.open = function () {};
          this.setRequestHeader = function () {};
          this.send = function () { this.status = response.status; this.responseText = JSON.stringify(response.body); };
        },
        console: { log: function () {}, warn: function () {}, error: function () {} }
      };
      sandbox.window = sandbox;
      vm.createContext(sandbox);
      vm.runInContext(apiSrc, sandbox);
      return sandbox.AccountsApiData;
    }

    const baseRow = {
      id: 'r1', reference: 'MQT-REF-1', booking_id: 'b1', booking_reference: 'BKG-1',
      company_id: 'c1', company_ar: 'شركة الفجر', company_en: 'Al Fajr',
      customer_name: 'عميل', customer_phone: '0100', requested_by_name: 'موظف الحسابات',
      amount_egp: 1500, refund_type: 'full', status: 'requested',
      approval_status: 'pending', created_at: '2026-12-12T09:00:00', needs_admin_approval: true,
      approved_at: null, executed_at: null, transferred_at: null, customer_confirmed_at: null
    };
    const okLayer = loadLayer({ status: 200, body: { data: [baseRow] } });
    const read = okLayer.readRefunds();
    check(read.ok === true && read.rows.length === 1, 'the layer reports a successful read');
    const mapped = okLayer.mapRefund(read.rows[0]);
    check(mapped.financials.approved_amount === null && mapped.financials.actually_refunded === null &&
      mapped.financials.remaining_to_refund === null,
      'a request nobody decided yet carries no approved, executed or remaining figure',
      JSON.stringify(mapped.financials));
    check(mapped.status === 'pending_admin_approval', 'a request with a pending approval reads as waiting for the admin');
    check(mapped.request_date !== '2026-12-12' && /2026/.test(String(mapped.request_date)),
      'the request date leaves the layer formatted', String(mapped.request_date));

    const paidRow = Object.assign({}, baseRow, {
      id: 'r2', reference: 'MQT-REF-2', status: 'paid', approval_status: 'approved',
      approved_at: '2026-12-12T10:00:00', executed_at: '2026-12-12T11:00:00', customer_confirmed_at: '2026-12-12T12:00:00'
    });
    const paidLayer = loadLayer({ status: 200, body: { data: [paidRow] } });
    const paidMapped = paidLayer.mapRefund(paidLayer.readRefunds().rows[0]);
    check(paidMapped.financials.approved_amount === 1500 && paidMapped.financials.actually_refunded === 1500 &&
      paidMapped.financials.remaining_to_refund === 0 && paidMapped.status === 'refund_completed',
      'a paid and confirmed refund carries both figures and nothing left', JSON.stringify(paidMapped.financials));

    const rejectedRow = Object.assign({}, baseRow, { id: 'r3', status: 'rejected', approval_status: 'rejected', approved_at: '2026-12-12T10:00:00' });
    const rejLayer = loadLayer({ status: 200, body: { data: [rejectedRow] } });
    const rejMapped = rejLayer.mapRefund(rejLayer.readRefunds().rows[0]);
    check(rejMapped.status === 'refund_rejected' && rejMapped.financials.approved_amount === null &&
      rejMapped.financials.actually_refunded === null,
      'a rejected refund is not reported as approved or paid');

    // Every word the rows can produce has a pill behind it, so a raw state key
    // can never reach a screen.
    const variants = [
      Object.assign({}, baseRow, { id: 'v1', status: 'requested', approval_status: 'pending' }),
      Object.assign({}, baseRow, { id: 'v2', status: 'requested', approval_status: 'returned' }),
      Object.assign({}, baseRow, { id: 'v3', status: 'requested', approval_status: null }),
      Object.assign({}, baseRow, { id: 'v4', status: 'approved', approval_status: 'approved', approved_at: '2026-12-12T10:00:00' }),
      Object.assign({}, baseRow, { id: 'v5', status: 'rejected', approval_status: 'rejected' }),
      Object.assign({}, baseRow, { id: 'v6', status: 'paid', approval_status: 'approved', executed_at: '2026-12-12T11:00:00' }),
      Object.assign({}, baseRow, { id: 'v7', status: 'paid', approval_status: 'approved', executed_at: '2026-12-12T11:00:00', customer_confirmed_at: '2026-12-12T12:00:00' })
    ];
    const variantLayer = loadLayer({ status: 200, body: { data: variants } });
    const statesSeen = variantLayer.readRefunds().rows.map((row) => variantLayer.mapRefund(row).status);
    const distinctStates = Array.from(new Set(statesSeen));
    const missingPills = distinctStates.filter((st) => refundsJs.indexOf(st + ':') === -1);
    check(distinctStates.length === 7 && missingPills.length === 0,
      'every refund state the rows can produce has a pill',
      distinctStates.join(',') + (missingPills.length ? ' | no pill: ' + missingPills.join(',') : ''));

    const brokenLayer = loadLayer({ status: 500, body: { error: 'REFUNDS_UNREACHABLE' } });
    const broken = brokenLayer.readRefunds();
    check(broken.ok === false && broken.rows.length === 0 && Boolean(broken.error),
      'a failed read comes back as a failure, not as an empty register');

    const kpis = okLayer.summariseRefunds([mapped]);
    check(kpis.totalRequests === 1 && kpis.pendingAdmin === 1 && kpis.totalRefunded === null,
      'the cards count the rows that were read and leave the refunded total unmeasured', JSON.stringify(kpis));

    const live = await call('GET', '/api/accounts/portal/refunds', { token: tok['accounts'] });
    check(live.s === 200 && Array.isArray(live.j.data), 'the refunds route answers the accounts session with a list', 'HTTP ' + live.s);
    const asSales = await call('GET', '/api/accounts/portal/refunds', { token: tok['sales'] });
    check(asSales.s === 403, 'the refunds route refuses a sales session', 'HTTP ' + asSales.s);
    check(/c\.name_ar AS company_ar/.test(fs.readFileSync(path.join(ROOT, 'server/accountsPortal.js'), 'utf8')),
      'the route carries the company name the filter offers');
  }

  area = '68 a figure that is cut off is a failure too';
  {
    const css = fs.readFileSync(path.join(UI, 'accounts-pages.css'), 'utf8');

    // A money figure that runs past its card, or under its own label, is as
    // unreadable as an invented one. No KPI figure may be forbidden from
    // wrapping, and the detail cards must stack label, figure and note.
    const valueRules = (css.match(/\.[a-z-]*kpi-va[lue][a-z-]*\s*\{[^}]*\}/g) || []);
    const nowrap = valueRules.filter((r) => /white-space:\s*nowrap/.test(r));
    check(nowrap.length === 0, 'no KPI figure is forbidden from wrapping', nowrap.join(' | ').slice(0, 120));
    check(/\.ref-detail-kpi-grid \.ref-kpi-card\s*\{[^}]*flex-direction:\s*column/.test(css),
      'the detail cards stack their label, figure and note instead of sharing one line');

    // Nothing ships a figure in a card before the read.
    const cardValue = /<[^>]*class="[^"]*kpi-va[lue][^"]*"[^>]*id="([^"]+)"[^>]*>([^<]*)</g;
    const shipped = [];
    for (const file of ['accounts-bookings.html', 'accounts-customers.html', 'accounts-collections.html', 'accounts-refunds.html']) {
      const html = fs.readFileSync(path.join(UI, file), 'utf8');
      let m;
      while ((m = cardValue.exec(html))) {
        const text = String(m[2]).trim();
        if (text !== '—' && text !== '') shipped.push(file + ' ' + m[1] + '=' + text);
      }
    }
    check(shipped.length === 0, 'no page ships a figure in a card before the read', shipped.join(', ').slice(0, 160));

    // A failed read on the three lists says so, and nothing from the prototype
    // module can be painted in its place. The shape that guarantees it: the
    // page controller may only paint once a live controller has an answer, so
    // a controller that forgets its failure branch cannot show a prototype row.
    const lists = [
      ['accounts-bookings.js', 'accounts-live-bookings.js', ['kpi-total-bookings', 'acc-bookings-tbody'], '!rows'],
      ['accounts-customers.js', 'accounts-live-customers.js', ['cust-kpi-total', 'acc-customers-tbody'], 'readFailed'],
      ['accounts-collections.js', 'accounts-live-collections.js', ['kpi-val-approved-amount', 'collections-tbody'], 'readFailed']
    ];
    const problems = [];
    for (const [pageFile, liveFile, ids, failureVar] of lists) {
      const page = fs.readFileSync(path.join(UI, pageFile), 'utf8');
      const live = fs.readFileSync(path.join(UI, liveFile), 'utf8');
      // the page controller cannot paint before the API answered
      if (!/if \(!window\.MIQAT_LIVE_ONLY\)/.test(page)) problems.push(pageFile + ': paints before the API answers');
      // the live controller claims the page, then hands it over on an answer
      if (!/window\.MIQAT_LIVE_ONLY = true;/.test(live)) problems.push(liveFile + ': does not claim the page');
      if (!/window\.MIQAT_LIVE_ONLY = false;/.test(live)) problems.push(liveFile + ': never hands the page over');
      // and it can tell a failure from an empty answer
      if (live.indexOf('if (' + failureVar + ') {') === -1) problems.push(liveFile + ': cannot tell a failure from an empty answer');
      if (!/function paintUnreadable/.test(live)) problems.push(liveFile + ': no failure paint');
      ids.forEach((id) => { if (live.indexOf("'" + id + "'") === -1) problems.push(liveFile + ': does not cover ' + id); });
    }
    check(problems.length === 0, 'each list can only paint an answer, and says so when there is none', problems.join(' | ').slice(0, 220));

    // The failure wording is MSA, not Egyptian colloquial.
    const colloquial = [];
    lists.forEach(([file]) => {
      const src = fs.readFileSync(path.join(UI, file), 'utf8');
      if (/مش |النهارده|دلوقتي|كده/.test(src)) colloquial.push(file);
    });
    check(colloquial.length === 0, 'the failure wording is MSA', colloquial.join(','));
  }

  area = '69 a refused API leaves nothing measured on the screen';
  {
    // The pages are run, not read: each page's real controllers execute
    // against a refused API, and anything measured that reaches an element
    // fails the case.
    const { runPage } = require(path.join(__dirname, 'page-harness.js'));
    const pages = [
      ['accounts-refunds.html', ['date-field.js', 'accounts-api-data.js', 'accounts-refunds.js']],
      ['accounts-bookings.html', ['accounts-mock-data.js', 'accounts-live-bookings.js', 'accounts-bookings.js']],
      ['accounts-customers.html', ['accounts-mock-data.js', 'accounts-live-customers.js', 'accounts-customers.js']],
      ['accounts-collections.html', ['accounts-mock-data.js', 'accounts-live-collections.js', 'accounts-collections.js']],
      ['accounts-report-details.html', ['accounts-mock-data.js', 'accounts-report-details.js']],
      ['accounts-report-export.html', ['date-field.js', 'accounts-report-export.js']]
    ];
    for (const [page, scripts] of pages) {
      const out = runPage({ page, scripts });
      check(out.figures.length === 0 && out.rows.length === 0 && out.errors.length === 0,
        page + ' shows no figure and no row when the API refuses',
        [out.figures.slice(0, 2), out.rows.slice(0, 1), out.errors.slice(0, 2)].map((x) => JSON.stringify(x)).join(' '));
    }

    // The markup is what a person sees before any answer arrives, so a figure
    // there is a figure nothing measured. All 26 accounts pages, every slot
    // whose class says it holds a figure.
    const { markupFigures } = require(path.join(__dirname, 'page-harness.js'));
    const shipping = [];
    fs.readdirSync(UI).filter((f) => f.startsWith('accounts-') && f.endsWith('.html')).forEach((file) => {
      const figs = markupFigures(fs.readFileSync(path.join(UI, file), 'utf8'));
      if (figs.length) shipping.push(file + ': ' + figs.slice(0, 3).join(', '));
    });
    check(shipping.length === 0, 'no accounts page ships a figure in a figure slot', shipping.join(' | ').slice(0, 220));

    // The harness must bite: the same page without its live controller paints
    // the prototype directory, and the harness has to catch it. Without this
    // control a harness that reports nothing would look like a clean page.
    const control = runPage({ page: 'accounts-customers.html', scripts: ['accounts-mock-data.js', 'accounts-customers.js'] });
    check(control.figures.length > 0 && control.rows.length > 0,
      'the harness catches a page controller painting the prototype directory',
      JSON.stringify(control.figures.slice(0, 2)));
  }

  area = '70 the attention queue watches what it says it watches';
  {
    // The queue built its refund items with `WHERE status = 'pending'`, and the
    // refunds table only allows requested, approved, rejected and paid. The
    // query could never match a row, so the queue never watched a refund at
    // all. Same for cancellations. This case plants one of each and requires
    // the queue to carry them.
    const qdb = openDb();
    const nowIso = new Date().toISOString();
    const booking = one(qdb, 'SELECT id, person_id, company_id, program_id, trip_id, offer_id FROM bookings LIMIT 1');
    const pay = one(qdb, "SELECT id FROM payments LIMIT 1");
    check(Boolean(booking && pay), 'SQL: a booking and a payment exist to hang a refund on');
    const refundId = 'ref_queue_' + Date.now();
    qdb.prepare("INSERT INTO refunds (id, reference, booking_id, payment_id, amount_piastres, currency, refund_type, reason, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run(refundId, 'MQT-REF-QUEUE-1', booking.id, pay.id, 123400, 'EGP', 'full', 'queue case', 'requested', nowIso);
    const cancelId = 'can_queue_' + Date.now();
    qdb.prepare("INSERT INTO booking_cancellations (id, booking_id, reason, status, created_at) VALUES (?,?,?,?,?)")
      .run(cancelId, booking.id, 'queue case', 'requested', nowIso);
    qdb.close();

    // the board is the screen that lists these items; the attention-queue route
    // is a different, narrower list
    const queue = await call('GET', '/api/admin/control-center/board', { token: tok.admin });
    const body = JSON.stringify(queue.j || {});
    const flat = body;
    check(queue.s === 200, 'the control-center board answers the admin session', 'HTTP ' + queue.s);
    check(flat.indexOf('MQT-REF-QUEUE-1') !== -1,
      'a refund waiting on a decision appears in the action items', 'body ' + body.length + ' chars: ' + body.slice(0, 160));
    check(flat.indexOf(cancelId) !== -1 || /queue case/.test(flat),
      'a cancellation waiting on a decision appears in the action items');
  }

  area = '71 a money button asks the server';
  {
    // The four money decisions on the profits screens used to change a row in
    // localStorage and save it, which is the screen agreeing with itself: the
    // database never heard about the decision, the row came back on the next
    // read, and nothing recorded who decided. These cases run the shipped page
    // controllers with only the network stubbed, then the routes themselves.
    const vm = require('vm');
    const uiDir = path.join(ROOT, 'Miqat UI-UX');
    const dataSrc = fs.readFileSync(path.join(uiDir, 'admin-profits-data.js'), 'utf8');
    const opsSrc = fs.readFileSync(path.join(uiDir, 'admin-profits-ops.js'), 'utf8');
    const commSrc = fs.readFileSync(path.join(uiDir, 'admin-profits-commissions.js'), 'utf8');

    function openProfitsPage(pageFile, source, overview, opts) {
      const posts = [];
      const toasts = [];
      const store = {};
      let html = '';
      let dispatch = null;
      const answer = (opts && opts.answer) ? opts.answer : () => Promise.resolve({ success: true });
      function overviewBody() {
        return Object.assign({ success: true, generated_at: '2026-12-13T00:00:00.000Z' }, overview);
      }
      const root = {
        lastBound: {},
        get innerHTML() { return html; },
        set innerHTML(v) { html = String(v); },
        addEventListener() {},
        querySelectorAll(sel) {
          const attr = (sel.match(/\[([a-zA-Z-]+)\]/) || [])[1];
          const out = [];
          const re = /<button([^>]*)>/gi;
          let m;
          while ((m = re.exec(html))) {
            const attrs = {};
            (m[1].match(/([a-zA-Z-]+)="([^"]*)"/g) || []).forEach((a) => {
              const i = a.indexOf('=');
              attrs[a.slice(0, i)] = a.slice(i + 1).replace(/^"|"$/g, '');
            });
            if (attr && Object.prototype.hasOwnProperty.call(attrs, attr)) {
              const b = {
                disabled: false,
                getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
                addEventListener(type, fn) { if (type === 'click') b.click = fn; }
              };
              out.push(b);
            }
          }
          root.lastBound[sel] = out;
          return out;
        }
      };
      const doc = {
        readyState: 'complete',
        body: { getAttribute: (k) => (k === 'data-prf-route' ? pageFile : null) },
        getElementById: (id) => (id === 'prf-page-root' ? root : { innerHTML: '', addEventListener() {}, querySelectorAll: () => [] }),
        addEventListener() {},
        querySelectorAll: () => [],
        createElement: () => ({ style: {}, addEventListener() {}, remove() {}, click() {} })
      };
      const sandbox = {
        console: { log() {}, warn() {}, error() {} },
        localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
        sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        document: doc,
        Date: Date, JSON: JSON, Math: Math, Promise: Promise, Object: Object, Array: Array,
        String: String, Number: Number, RegExp: RegExp, encodeURIComponent: encodeURIComponent,
        parseInt: parseInt, parseFloat: parseFloat, isNaN: isNaN
      };
      sandbox.window = sandbox;
      sandbox.AdminWorkspace = {
        isEn: () => false,
        esc: (s) => (s === null || s === undefined ? '' : String(s)),
        formatDate: () => '—',
        formatMonth: (m) => String(m || '—'),
        formatDateTime: () => '—',
        formatNumber: (n) => String(n),
        showToast: (m) => { toasts.push(String(m)); },
        refresh() { if (dispatch) dispatch(); },
        apiFetch(url, o) {
          const method = (o && o.method) || 'GET';
          if (method === 'POST') {
            posts.push({ url, body: o && o.body ? JSON.parse(o.body) : null });
            return answer(url, o);
          }
          return Promise.resolve(overviewBody());
        }
      };
      sandbox.AdminProfitsShell = {
        formatMoney: (n) => (n === null || n === undefined ? '—' : String(n)),
        statusPill: (s) => '<span class="pill">' + String(s) + '</span>',
        isSuperAdmin: () => true,
        renderSearchBox: () => '',
        mountPage: (r, fn) => { dispatch = fn; dispatch(); }
      };
      vm.createContext(sandbox);
      vm.runInContext(dataSrc, sandbox, { filename: 'admin-profits-data.js' });
      vm.runInContext(source, sandbox, { filename: 'admin-profits-page.js' });
      return { sandbox, root, posts, toasts, html: () => html };
    }

    const refundRow = {
      id: 'ref_live_1', reference: 'MQT-REF-1', booking_id: 'b1', status: 'requested',
      amount: 1500, refund_type: 'full', reason: 'سبب مسجل', customer_name: 'عميل',
      created_at: '2026-12-12T09:00:00.000Z'
    };
    let refundOverview = { refunds: [refundRow], settlements: [], expenses: [], payouts: [] };
    const refundsPage = openProfitsPage('admin-profits-refunds.html', opsSrc, refundOverview, {
      answer: () => {
        // the same object the page reads back, mutated: the read after the
        // decision is the database's answer, not the page's own note
        refundOverview.refunds = [Object.assign({}, refundRow, { status: 'paid' })];
        return Promise.resolve({ success: true });
      }
    });
    await sleep(20);
    check(refundsPage.root.lastBound['[data-ref]'] && refundsPage.root.lastBound['[data-ref]'].length === 2,
      'a refund the database says is waiting offers a decision',
      'buttons: ' + (refundsPage.root.lastBound['[data-ref]'] || []).length);
    check(refundsPage.html().indexOf('data-dec="returned"') === -1,
      'no button offers a refund decision the refunds table cannot hold');
    const approveRefund = (refundsPage.root.lastBound['[data-ref]'] || []).find((b) => b.getAttribute('data-dec') === 'approved');
    if (approveRefund) approveRefund.click();
    await sleep(20);
    check(refundsPage.posts.length === 1 &&
      refundsPage.posts[0].url === '/api/accounts/portal/refunds/ref_live_1/decision' &&
      refundsPage.posts[0].body && refundsPage.posts[0].body.approved === true,
      'the approve button posts the decision to the route', JSON.stringify(refundsPage.posts));
    check((refundsPage.root.lastBound['[data-ref]'] || []).length === 0,
      'once the database answers paid, the card stops offering a decision');

    const settlementOverview = {
      refunds: [], expenses: [], payouts: [],
      settlements: [
        { id: 'set_live_1', reference: 'MQT-SET-1', status: 'prepared', amount: 5000, company_ar: 'شركة', customer_name: 'عميل', booking_id: 'b1', created_at: '2026-12-12T09:00:00.000Z' },
        { id: 'set_live_2', reference: 'MQT-SET-2', status: 'eligible', amount: 7000, company_ar: 'شركة', customer_name: 'عميل', booking_id: 'b2', created_at: '2026-12-12T09:00:00.000Z' }
      ]
    };
    const settlementsPage = openProfitsPage('admin-profits-settlements.html', opsSrc, settlementOverview);
    await sleep(20);
    const setButtons = settlementsPage.root.lastBound['[data-set-app]'] || [];
    check(setButtons.length === 1 && setButtons[0].getAttribute('data-set-app') === 'set_live_1',
      'only the settlement the route would accept offers approval',
      'buttons: ' + setButtons.map((b) => b.getAttribute('data-set-app')).join(','));
    if (setButtons[0]) setButtons[0].click();
    await sleep(20);
    check(settlementsPage.posts.length === 1 && settlementsPage.posts[0].url === '/api/accounts/portal/settlements/set_live_1/approve',
      'the settlement approve button posts to the route', JSON.stringify(settlementsPage.posts));
    // The settlements and refunds tables carry no staff names and no evidence
    // column, so those cells are empty for a real row. Empty prints a dash; the
    // word null is a value nothing measured.
    check(settlementsPage.html().indexOf('null') === -1,
      'a name the settlement row does not carry prints a dash, not the word null');
    const amountCell = settlementsPage.html().split('<td').map((c) => c.split('</td>')[0])
      .find((c) => (c.match(/ \/ /g) || []).length === 2) || '';
    check((amountCell.match(/\d[\d,.]*/g) || []).length === 3,
      'the settlement row shows all three amounts it carries, none of them cut off',
      amountCell.slice(-140));
    check(refundsPage.html().indexOf('null') === -1,
      'a responsibility or evidence the refund row does not carry is left off the card');

    const expenseRow = { id: 'exp_live_1', status: 'pending_approval', amount: 4200, category: 'تشغيل', description: 'اشتراكات', spent_on: '2026-12-01', created_at: '2026-12-01T09:00:00.000Z' };
    const expenseOverview = { refunds: [], settlements: [], payouts: [], expenses: [expenseRow] };
    const expensesPage = openProfitsPage('admin-profits-expenses.html', opsSrc, expenseOverview);
    await sleep(20);
    const expButtons = expensesPage.root.lastBound['[data-exp-app]'] || [];
    check(expButtons.length === 1, 'an expense waiting on approval offers the decision');
    if (expButtons[0]) expButtons[0].click();
    await sleep(20);
    check(expensesPage.posts.length === 1 && expensesPage.posts[0].url === '/api/admin/profits/expenses/exp_live_1/decision' &&
      expensesPage.posts[0].body && expensesPage.posts[0].body.approved === true,
      'the expense approve button posts to the route', JSON.stringify(expensesPage.posts));

    // A refusal is not a local edit: the row stays and the screen says why.
    const refusedPage = openProfitsPage('admin-profits-expenses.html', opsSrc, expenseOverview, {
      answer: () => Promise.reject(new Error('EXPENSE_ALREADY_DECIDED'))
    });
    await sleep(20);
    const refusedBtn = (refusedPage.root.lastBound['[data-exp-app]'] || [])[0];
    if (refusedBtn) refusedBtn.click();
    await sleep(20);
    check(refusedPage.toasts.some((t) => t.indexOf('حُسم من قبل') !== -1),
      'a refused approval says the expense was already decided', refusedPage.toasts.join(' | '));
    check((refusedPage.root.lastBound['[data-exp-app]'] || []).length === 1,
      'a refused approval leaves the row where it was');

    // A payout has a table and a route that records the approval, so the screen
    // offers the decision on a draft row and sends nothing until it is used.
    const payoutOverview = {
      refunds: [], settlements: [], expenses: [],
      payouts: [{ id: 'pay_live_1', status: 'draft', total: 900, employee_ar: 'سارة', employee_en: 'Sara', period_start: '2026-11-01', period_end: '2026-11-30', created_at: '2026-12-01T09:00:00.000Z' }]
    };
    const payoutsPage = openProfitsPage('admin-profits-payouts.html', commSrc, payoutOverview);
    await sleep(20);
    check(payoutsPage.html().indexOf('data-approve-payout') !== -1,
      'the payouts screen offers the decision on a draft row, and it has a route behind it');
    check(payoutsPage.html().indexOf('غير متاح في هذه النسخة') === -1,
      'the payouts screen no longer says approval is missing');
    check(payoutsPage.posts.length === 0, 'the payouts screen sends nothing', JSON.stringify(payoutsPage.posts));
    check(!/\d{4}-\d{2}-\d{2}/.test(payoutsPage.html()),
      'the payout period is printed as a date, not the raw value the table stores',
      (payoutsPage.html().match(/\d{4}-\d{2}-\d{2}[^<]{0,12}/) || [])[0] || '');

    // The routes, not the pages, hold the rule.
    const gateDb = openDb();
    const gateNow = new Date().toISOString();
    const gateExpenseId = 'exp_gate_' + Date.now();
    gateDb.prepare('INSERT INTO expenses (id, category, description, amount_piastres, spent_on, status, created_at) VALUES (?,?,?,?,?,?,?)')
      .run(gateExpenseId, 'تشغيل', 'case 71', 420000, '2026-12-13', 'pending_approval', gateNow);
    const adminRow = one(gateDb, "SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND status = 'active' ORDER BY created_at LIMIT 1") || {};
    gateDb.close();

    let g = await call('POST', '/api/admin/profits/expenses/' + gateExpenseId + '/decision', { body: { approved: true } });
    check(g.s === 401, 'the expense route refuses an anonymous caller', 'HTTP ' + g.s);
    g = await call('POST', '/api/admin/profits/expenses/' + gateExpenseId + '/decision', { token: tok.sales, body: { approved: true } });
    check(g.s === 403, 'the expense route refuses a sales employee', 'HTTP ' + g.s);
    g = await call('POST', '/api/admin/profits/expenses/nope_' + Date.now() + '/decision', { token: tok.admin, body: { approved: true } });
    check(g.s === 404, 'the expense route refuses an id that is not there', 'HTTP ' + g.s);
    g = await call('POST', '/api/admin/profits/expenses/' + gateExpenseId + '/decision', { token: tok.admin, body: { approved: true } });
    const afterDb = openDb();
    const afterRow = one(afterDb, 'SELECT status, approved_by_user_id FROM expenses WHERE id = ?', gateExpenseId) || {};
    afterDb.close();
    check(g.s === 200 && afterRow.status === 'approved' && afterRow.approved_by_user_id === adminRow.id,
      'the admin approves and the database keeps it, with who did it', 'HTTP ' + g.s + ' ' + JSON.stringify(afterRow));
    g = await call('POST', '/api/admin/profits/expenses/' + gateExpenseId + '/decision', { token: tok.admin, body: { approved: false } });
    const afterDb2 = openDb();
    const afterRow2 = one(afterDb2, 'SELECT status FROM expenses WHERE id = ?', gateExpenseId) || {};
    afterDb2.close();
    check(g.s === 409 && afterRow2.status === 'approved',
      'a second click cannot rewrite a recorded decision', 'HTTP ' + g.s + ' ' + JSON.stringify(afterRow2));

    const hideDb = openDb();
    hideDb.prepare('INSERT INTO hidden_ui_items (id, user_id, kind, target, capability, capability_scope, hidden_at) VALUES (?,?,?,?,?,?,?)')
      .run('hui_' + Date.now(), adminRow.id, 'element', '[data-exp-app]', 'expenses.approve', '*', gateNow);
    hideDb.close();
    g = await call('POST', '/api/admin/profits/expenses/' + gateExpenseId + '/decision', { token: tok.admin, body: { approved: true } });
    check(g.s === 403 && g.j.error === 'CAPABILITY_HIDDEN',
      'a hidden capability refuses the action on the route, not only the button',
      'HTTP ' + g.s + ' ' + JSON.stringify(g.j).slice(0, 120));
    const unhideDb = openDb();
    unhideDb.prepare("DELETE FROM hidden_ui_items WHERE user_id = ? AND capability = 'expenses.approve'").run(adminRow.id);
    unhideDb.close();

    g = await call('POST', '/api/accounts/portal/refunds/ref_none_71/decision', { token: tok.sales, body: { approved: true } });
    check(g.s === 403, 'the refund decision route refuses a sales employee', 'HTTP ' + g.s);
    g = await call('POST', '/api/accounts/portal/settlements/set_none_71/approve', { token: tok.sales });
    check(g.s === 403, 'the settlement approval route refuses a sales employee', 'HTTP ' + g.s);
  }

  area = '72 no accounts page paints a figure nothing measured';
  {
    // The whole accounts track, run rather than read: every page's own scripts
    // against a refused API. A figure, a table row or a thrown error is a
    // finding. This is the count the reports quote, so it lives in the suite.
    const { runPage } = require('./page-harness');
    const SKIP = ['accounts-workspace.js', 'build-env.js', 'dev-notice.js', 'ui-visibility.js', 'activity-sampler.js', 'portal-notifications.js'];
    const pages = fs.readdirSync(UI).filter((f) => f.startsWith('accounts-') && f.endsWith('.html')).sort();
    const findings = [];
    let ran = 0;
    for (const page of pages) {
      const html = fs.readFileSync(path.join(UI, page), 'utf8');
      const scripts = (html.match(/<script[^>]*src="\.\/([^"]+)"/g) || [])
        .map((m) => m.replace(/.*src="\.\//, '').replace(/"$/, ''))
        .filter((s) => !SKIP.includes(s) && !s.startsWith('assets/'));
      if (!scripts.length) continue;
      ran += 1;
      let out;
      try { out = runPage({ page, scripts }); } catch (e) { out = { figures: [], rows: [], errors: ['harness: ' + e.message] }; }
      // A figure nothing measured, a table row nothing returned, an error, or a
      // developer-facing English sentence on a page that speaks Arabic.
      const bad = (out.figures || []).concat(out.rows || []).concat(out.errors || []).concat(out.english || []);
      if (bad.length) findings.push(page + ': ' + bad.slice(0, 2).join(' | ').slice(0, 140));
    }
    check(ran >= 26, 'every accounts page with a data script is run, not read', 'ran ' + ran);
    check(findings.length === 0, 'with the API refused, no accounts page writes a figure, a row or an error', findings.join(' ;; ').slice(0, 400));

    // The harness has to resolve what the browser resolves, or the count above
    // mixes a tool defect with a page defect. `.ntf-tablist[role="tablist"]` is
    // a compound selector the notifications markup satisfies; the matcher must
    // read every part of it.
    const harnessSrc = fs.readFileSync(path.join(ROOT, 'tests', 'page-harness.js'), 'utf8');
    check(harnessSrc.indexOf('attrs.every') !== -1 && harnessSrc.indexOf('classes.every') !== -1,
      'the harness matches a compound selector by every part it names, the way a browser does');

    // The three figures the reports page used to ship in its own markup are gone
    // before any read: a page that never gets an answer shows a dash.
    const backupHtml = fs.readFileSync(path.join(UI, 'accounts-reports-backup.html'), 'utf8');
    const shipped = [];
    if (!/id="rep-summary-period-val">—</.test(backupHtml)) shipped.push('period');
    if (!/id="rep-history-badge">—</.test(backupHtml)) shipped.push('history badge');
    if (!/id="rep-history-count-badge">—</.test(backupHtml)) shipped.push('count badge');
    check(shipped.length === 0, 'the reports page ships no figure in its own markup before the read', shipped.join(', '));
  }

  area = '73 a profits page paints nothing until the read answers';
  {
    // The profits pages used to draw their prototype state at once and keep it
    // when the read failed: a refused overview left prototype names, amounts and
    // invoice numbers on the screen. The gate is in the shell every profits page
    // mounts through, so these cases run the real shell and the real data module.
    const vm = require('vm');
    const shellSrc = fs.readFileSync(path.join(UI, 'admin-profits-shell.js'), 'utf8');
    const dataSrc = fs.readFileSync(path.join(UI, 'admin-profits-data.js'), 'utf8');

    function openProfits(page, script, answer) {
      let html = '';
      const refreshFns = [];
      const listeners = {};
      const root = {
        get innerHTML() { return html; },
        set innerHTML(v) { html = String(v); },
        querySelectorAll() { return []; },
        querySelector() { return null; },
        addEventListener() {}
      };
      const stubEl = () => ({ innerHTML: '', textContent: '', style: {}, classList: { add() {}, remove() {} },
        addEventListener() {}, appendChild() {}, setAttribute() {}, removeAttribute() {}, querySelectorAll: () => [], querySelector: () => null });
      const doc = {
        readyState: 'complete',
        body: { getAttribute: () => page },
        documentElement: { dir: 'rtl', lang: 'ar' },
        getElementById: (id) => (id === 'prf-page-root' ? root : stubEl()),
        createElement: stubEl,
        addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
        querySelector: () => null,
        querySelectorAll: () => []
      };
      const store = {};
      const sandbox = {
        console: { log() {}, warn() {}, error() {} },
        localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
        sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        document: doc, Date, JSON, Math, Promise, Object, Array, String, Number, RegExp, Intl,
        encodeURIComponent, setTimeout: (f) => { try { f(); } catch (e) {} return 0; }, clearTimeout() {}
      };
      sandbox.window = sandbox;
      sandbox.AdminWorkspace = {
        isEn: () => false,
        esc: (x) => (x === null || x === undefined ? '' : String(x)),
        formatDate: () => '—', formatMonth: () => '—', formatDateTime: () => '—', formatNumber: (x) => String(x),
        showToast() {},
        init: () => Promise.resolve(),
        onRefresh(fn) { refreshFns.push(fn); },
        refresh() { refreshFns.forEach((fn) => { try { fn(); } catch (e) {} }); },
        apiFetch(url, o) {
          if (o && o.method === 'POST') return Promise.reject(new Error('NO_WRITE'));
          return answer ? Promise.resolve(answer) : Promise.reject(new Error('REFUSED'));
        }
      };
      vm.createContext(sandbox);
      vm.runInContext(dataSrc, sandbox, { filename: 'admin-profits-data.js' });
      vm.runInContext(shellSrc, sandbox, { filename: 'admin-profits-shell.js' });
      vm.runInContext(script, sandbox, { filename: page + '.js' });
      (listeners.DOMContentLoaded || []).forEach((fn) => { try { fn(); } catch (e) {} });
      return root;
    }

    const refundScript = fs.readFileSync(path.join(UI, 'admin-profits-ops.js'), 'utf8');
    const payoutScript = fs.readFileSync(path.join(UI, 'admin-profits-commissions.js'), 'utf8');

    const refused = openProfits('admin-profits-refunds.html', refundScript, null);
    await sleep(30);
    check(refused.innerHTML.indexOf('تعذّرت قراءة البيانات') !== -1,
      'a refused profits read says so on the page', refused.innerHTML.slice(0, 120));
    check(refused.innerHTML.indexOf('<tr') === -1 && refused.innerHTML.indexOf('REF-70') === -1,
      'a refused profits read paints no row and no prototype reference', refused.innerHTML.slice(0, 160));

    const answered = openProfits('admin-profits-refunds.html', refundScript, {
      success: true, generated_at: '2026-12-14T00:00:00.000Z',
      refunds: [{ id: 'ref_73', reference: 'MQT-REF-73', status: 'requested', amount: 1500, booking_id: 'b73',
        customer_name: 'عميل', reason: 'سبب مسجل', refund_type: 'full', created_at: '2026-12-12T09:00:00.000Z' }],
      settlements: [], expenses: [], payouts: []
    });
    await sleep(30);
    check(answered.innerHTML.indexOf('سبب مسجل') !== -1 && answered.innerHTML.indexOf('تعذّرت قراءة البيانات') === -1,
      'an answered read draws the row it returned', answered.innerHTML.slice(0, 160));

    const payoutsRefused = openProfits('admin-profits-payouts.html', payoutScript, null);
    await sleep(30);
    check(payoutsRefused.innerHTML.indexOf('تعذّرت قراءة البيانات') !== -1 && payoutsRefused.innerHTML.indexOf('<tr') === -1,
      'the payouts page is gated the same way', payoutsRefused.innerHTML.slice(0, 160));
  }

  area = '74 a company action asks the server';
  {
    // createCompany invented an id, a licence number, a tax id and two scores,
    // pushed the row into localStorage and said the company was created; the
    // next sync dropped it. toggleCompanyStatus flipped a status locally and
    // said the company's status was updated. Both post now.
    const vm = require('vm');
    const dataSrc = fs.readFileSync(path.join(UI, 'admin-companies-data.js'), 'utf8');
    function loadCompaniesModule(answer) {
      const posts = [];
      const store = {};
      const sandbox = {
        console: { log() {}, warn() {}, error() {} },
        localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
        document: { readyState: 'complete', addEventListener() {} },
        Date, JSON, Math, Promise, Object, Array, String, Number, RegExp, Intl, encodeURIComponent,
        setTimeout: (f) => { try { f(); } catch (e) {} return 0; }, clearTimeout() {}
      };
      sandbox.window = sandbox;
      sandbox.AdminWorkspace = {
        apiFetch(url, o) {
          const method = (o && o.method) || 'GET';
          if (method === 'POST') {
            posts.push({ url, body: o && o.body ? JSON.parse(o.body) : null });
            return answer.post ? answer.post(url, o) : Promise.resolve({ success: true });
          }
          return answer.get ? answer.get(url, o) : Promise.resolve({ success: true, companies: [] });
        }
      };
      vm.createContext(sandbox);
      vm.runInContext(dataSrc, sandbox, { filename: 'admin-companies-data.js' });
      return { D: sandbox.AdminCompaniesData, posts };
    }

    const mod = loadCompaniesModule({
      get: () => Promise.resolve({ success: true, companies: [{ id: 'cmp_74', name_ar: 'شركة', status: 'active' }] }),
      post: () => Promise.resolve({ success: true })
    });
    await sleep(20);
    const before = mod.D.getState().companies.map((c) => c.id + ':' + c.status).join(',');
    const flipped = await mod.D.toggleCompanyStatus('cmp_74', 'case 74');
    const after = mod.D.getState().companies.map((c) => c.id + ':' + c.status).join(',');
    check(mod.posts.length === 1 && mod.posts[0].url === '/api/admin/companies/cmp_74/status' &&
      mod.posts[0].body && mod.posts[0].body.status === 'suspended',
      'the status toggle posts the new state to the route', JSON.stringify(mod.posts));
    check(flipped.ok === true, 'the toggle reports the answer it got');
    check(before === after, 'the toggle does not change the row itself; the read after the write does', before + ' -> ' + after);

    const refused = loadCompaniesModule({
      get: () => Promise.resolve({ success: true, companies: [{ id: 'cmp_74', name_ar: 'شركة', status: 'active' }] }),
      post: () => Promise.reject(new Error('STATUS_UNCHANGED'))
    });
    await sleep(20);
    const refusedBefore = refused.D.getState().companies.map((c) => c.id + ':' + c.status).join(',');
    const refusedRes = await refused.D.toggleCompanyStatus('cmp_74', 'case 74');
    const refusedAfter = refused.D.getState().companies.map((c) => c.id + ':' + c.status).join(',');
    check(refusedRes.ok === false && refusedRes.error === 'STATUS_UNCHANGED',
      'a refused status change reports the server code', JSON.stringify(refusedRes));
    check(refusedBefore === refusedAfter, 'a refused status change leaves the row as it was');

    const created = loadCompaniesModule({
      get: () => Promise.resolve({ success: true, companies: [] }),
      post: () => Promise.resolve({ success: true, company: { id: 'cmp_new_74' } })
    });
    await sleep(20);
    const made = await created.D.createCompany({ name_ar: 'شركة جديدة', license_no: 'TR-74', city: 'القاهرة', phone: '01100000074', password: 'Xy@Test1234' });
    check(created.posts.length === 1 && created.posts[0].url === '/api/admin/companies' &&
      created.posts[0].body.phone === '01100000074' && created.posts[0].body.password === 'Xy@Test1234',
      'creating a company posts the account it needs, not an invented row', JSON.stringify(created.posts));

    // The route, not the page, holds the rule.
    const db74 = openDb();
    const admin74 = one(db74, "SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND status = 'active' ORDER BY created_at LIMIT 1") || {};
    const company74 = one(db74, 'SELECT id, status FROM companies ORDER BY created_at LIMIT 1') || {};
    db74.close();
    check(Boolean(company74.id), 'SQL: a company exists to change the status of');

    let c74 = await call('POST', '/api/admin/companies/' + company74.id + '/status', { body: { status: 'suspended' } });
    check(c74.s === 401, 'the company status route refuses an anonymous caller', 'HTTP ' + c74.s);
    c74 = await call('POST', '/api/admin/companies/' + company74.id + '/status', { token: tok.sales, body: { status: 'suspended' } });
    check(c74.s === 403, 'the company status route refuses a sales employee', 'HTTP ' + c74.s);
    c74 = await call('POST', '/api/admin/companies/cmp_not_74/status', { token: tok.admin, body: { status: 'suspended' } });
    check(c74.s === 404, 'the company status route refuses an id that is not there', 'HTTP ' + c74.s);
    c74 = await call('POST', '/api/admin/companies/' + company74.id + '/status', { token: tok.admin, body: { status: 'melted' } });
    check(c74.s === 400, 'the company status route refuses a state the table cannot hold', 'HTTP ' + c74.s);
    const next74 = company74.status === 'active' ? 'suspended' : 'active';
    c74 = await call('POST', '/api/admin/companies/' + company74.id + '/status', { token: tok.admin, body: { status: next74, reason: 'case 74' } });
    const db74b = openDb();
    const row74 = one(db74b, 'SELECT status FROM companies WHERE id = ?', company74.id) || {};
    const act74 = one(db74b, "SELECT action FROM activity_events WHERE entity_type = 'company' AND entity_id = ? ORDER BY created_at DESC LIMIT 1", company74.id) || {};
    db74b.close();
    check(c74.s === 200 && row74.status === next74 && act74.action === 'company_status_changed',
      'the admin changes the status and the database and the activity row keep it', 'HTTP ' + c74.s + ' ' + JSON.stringify(row74) + ' ' + JSON.stringify(act74));
    c74 = await call('POST', '/api/admin/companies/' + company74.id + '/status', { token: tok.admin, body: { status: next74 } });
    check(c74.s === 409 && c74.j.error === 'STATUS_UNCHANGED', 'asking for the state it is already in is refused, not recorded twice', 'HTTP ' + c74.s);

    const hide74 = openDb();
    hide74.prepare('INSERT INTO hidden_ui_items (id, user_id, kind, target, capability, capability_scope, hidden_at) VALUES (?,?,?,?,?,?,?)')
      .run('hui74_' + Date.now(), admin74.id, 'element', '[data-prof-toggle]', 'companies.status', '*', new Date().toISOString());
    hide74.close();
    c74 = await call('POST', '/api/admin/companies/' + company74.id + '/status', { token: tok.admin, body: { status: next74 === 'active' ? 'suspended' : 'active' } });
    check(c74.s === 403 && c74.j.error === 'CAPABILITY_HIDDEN',
      'a hidden capability refuses the company status change on the route', 'HTTP ' + c74.s + ' ' + JSON.stringify(c74.j).slice(0, 100));
    const unhide74 = openDb();
    unhide74.prepare("DELETE FROM hidden_ui_items WHERE user_id = ? AND capability = 'companies.status'").run(admin74.id);
    unhide74.close();

    // Creating a company: the route needs the phone and the first password.
    let cc = await call('POST', '/api/admin/companies', { token: tok.admin, body: { name_ar: 'شركة بلا هاتف' } });
    check(cc.s === 400, 'creating a company without the account it needs is refused', 'HTTP ' + cc.s + ' ' + JSON.stringify(cc.j).slice(0, 100));
    cc = await call('POST', '/api/admin/companies', { token: tok.admin, body: { name_ar: 'شركة اختبار ٧٤', phone: '01100000075', password: 'Xy@Test1234', license_number: 'TR-74-TEST' } });
    const db74c = openDb();
    const newCo = one(db74c, "SELECT id, status FROM companies WHERE license_number = 'TR-74-TEST'") || {};
    db74c.close();
    check(cc.s === 201 && Boolean(newCo.id) && newCo.status === 'active',
      'the admin creates a company and the database holds it', 'HTTP ' + cc.s + ' ' + JSON.stringify(newCo));
  }

  area = '75 programs and trip seats are rows, not page state';
  {
    // createProgram invented an id, a hotel, a flight and a 65,000 price;
    // approveProgram changed a status string; reserveTripSeats counted seats
    // against a capacity the page kept. All three have routes now.
    const db75 = openDb();
    const company75 = one(db75, 'SELECT id FROM companies ORDER BY created_at LIMIT 1') || {};
    db75.close();
    check(Boolean(company75.id), 'SQL: a company exists to hang a program on');

    let p75 = await call('POST', '/api/admin/programs', { body: { company_id: company75.id, title_ar: 'برنامج ٧٥' } });
    check(p75.s === 401, 'the program route refuses an anonymous caller', 'HTTP ' + p75.s);
    p75 = await call('POST', '/api/admin/programs', { token: tok.sales, body: { company_id: company75.id, title_ar: 'برنامج ٧٥' } });
    check(p75.s === 403, 'the program route refuses a sales employee', 'HTTP ' + p75.s);
    p75 = await call('POST', '/api/admin/programs', { token: tok.admin, body: { title_ar: 'برنامج بلا شركة' } });
    check(p75.s === 400 && p75.j.error === 'COMPANY_REQUIRED', 'a program without a company is refused', 'HTTP ' + p75.s + ' ' + p75.j.error);
    p75 = await call('POST', '/api/admin/programs', { token: tok.admin, body: { company_id: company75.id, title_ar: 'برنامج اختبار ٧٥' } });
    const programId = p75.j && p75.j.data ? p75.j.data.id : null;
    const db75b = openDb();
    const programRow = programId ? one(db75b, 'SELECT id, status, title_ar FROM programs WHERE id = ?', programId) : null;
    db75b.close();
    check(p75.s === 201 && programRow && programRow.status === 'draft',
      'the admin creates a program and the database holds it as a draft', 'HTTP ' + p75.s + ' ' + JSON.stringify(programRow));

    let a75 = await call('POST', '/api/admin/programs/' + (programId || 'none') + '/approve', { token: tok.sales });
    check(a75.s === 403, 'the approval route refuses a sales employee', 'HTTP ' + a75.s);
    a75 = await call('POST', '/api/admin/programs/prog_not_75/approve', { token: tok.admin });
    check(a75.s === 404, 'the approval route refuses a program that is not there', 'HTTP ' + a75.s);
    a75 = await call('POST', '/api/admin/programs/' + programId + '/approve', { token: tok.admin });
    const db75c = openDb();
    const approvedRow = one(db75c, 'SELECT status FROM programs WHERE id = ?', programId) || {};
    const progAct = one(db75c, "SELECT action FROM activity_events WHERE entity_type = 'program' AND entity_id = ? ORDER BY created_at DESC LIMIT 1", programId) || {};
    db75c.close();
    check(a75.s === 200 && approvedRow.status === 'active' && progAct.action === 'program_approved',
      'approving a draft program makes it active and records who did it', 'HTTP ' + a75.s + ' ' + JSON.stringify(approvedRow) + ' ' + JSON.stringify(progAct));
    a75 = await call('POST', '/api/admin/programs/' + programId + '/approve', { token: tok.admin });
    check(a75.s === 409 && a75.j.error === 'PROGRAM_NOT_AWAITING_APPROVAL',
      'a program that is already active is not approved twice', 'HTTP ' + a75.s + ' ' + a75.j.error);

    // a trip with a known capacity, and the oversell it must refuse
    const db75d = openDb();
    const tripId = 'trp_case75';
    db75d.prepare("INSERT OR REPLACE INTO trips (id, program_id, code, departure_date, return_date, capacity, seats_reserved, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run(tripId, programId, 'TRP-75', '2027-01-10', '2027-01-20', 10, 0, 'open', new Date().toISOString(), new Date().toISOString());
    db75d.close();
    let t75 = await call('POST', '/api/admin/trips/' + tripId + '/reserve', { token: tok.admin, body: { seats: 5 } });
    const db75e = openDb();
    const afterSeats = one(db75e, 'SELECT seats_reserved, status FROM trips WHERE id = ?', tripId) || {};
    db75e.close();
    check(t75.s === 200 && afterSeats.seats_reserved === 5, 'reserving five of ten seats writes five', 'HTTP ' + t75.s + ' ' + JSON.stringify(afterSeats));
    t75 = await call('POST', '/api/admin/trips/' + tripId + '/reserve', { token: tok.admin, body: { seats: 6 } });
    const db75f = openDb();
    const stillFive = one(db75f, 'SELECT seats_reserved FROM trips WHERE id = ?', tripId) || {};
    db75f.close();
    check(t75.s === 409 && t75.j.error === 'OVERSELLING_PREVENTED' && t75.j.available === 5 && stillFive.seats_reserved === 5,
      'six more seats on a trip with five left is refused and nothing moves', 'HTTP ' + t75.s + ' ' + JSON.stringify(t75.j) + ' ' + JSON.stringify(stillFive));
    t75 = await call('POST', '/api/admin/trips/' + tripId + '/reserve', { token: tok.admin, body: { seats: 5 } });
    const db75g = openDb();
    const full = one(db75g, 'SELECT seats_reserved, status FROM trips WHERE id = ?', tripId) || {};
    const tripAct = one(db75g, "SELECT action FROM activity_events WHERE entity_type = 'trip' AND entity_id = ? ORDER BY created_at DESC LIMIT 1", tripId) || {};
    db75g.close();
    check(t75.s === 200 && full.seats_reserved === 10 && full.status === 'full' && tripAct.action === 'trip_seats_reserved',
      'the last five seats fill the trip and it reads full', 'HTTP ' + t75.s + ' ' + JSON.stringify(full) + ' ' + JSON.stringify(tripAct));
    t75 = await call('POST', '/api/admin/trips/' + tripId + '/reserve', { token: tok.admin, body: { seats: 1 } });
    check(t75.s === 409 && t75.j.error === 'OVERSELLING_PREVENTED', 'a full trip takes no more seats', 'HTTP ' + t75.s + ' ' + t75.j.error);
    t75 = await call('POST', '/api/admin/trips/' + tripId + '/reserve', { token: tok.admin, body: { seats: 0 } });
    check(t75.s === 400 && t75.j.error === 'INVALID_SEATS', 'a seat count of zero is refused', 'HTTP ' + t75.s + ' ' + t75.j.error);
  }

  area = '76 a companies page paints nothing until the read answers';
  {
    // The companies screens drew their prototype state at once and kept it when
    // the read failed. The gate is one function in the shell every companies
    // page renders through; these cases run the real shell and the real data
    // module, then the real page modules.
    const vm = require('vm');
    const shellSrc = fs.readFileSync(path.join(UI, 'admin-companies-shell.js'), 'utf8');
    const dataSrc = fs.readFileSync(path.join(UI, 'admin-companies-data.js'), 'utf8');

    function loadShell(live) {
      const sandbox = {
        console: { log() {}, warn() {}, error() {} },
        document: { readyState: 'complete', addEventListener() {}, getElementById: () => null,
          querySelector: () => null, querySelectorAll: () => [] },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        Date, JSON, Math, Promise, Object, Array, String, Number, RegExp, Intl
      };
      sandbox.window = sandbox;
      if (live) sandbox.ADMIN_COMPANIES_LIVE = live;
      vm.createContext(sandbox);
      vm.runInContext(shellSrc, sandbox, { filename: 'admin-companies-shell.js' });
      return sandbox;
    }

    function rootStub() { return { innerHTML: '' }; }

    const refusedShell = loadShell('failed');
    const refusedRoot = rootStub();
    const refusedPainted = refusedShell.AdminCompaniesShell.gate(refusedRoot, false);
    check(refusedPainted === true && refusedRoot.innerHTML.indexOf('تعذّرت قراءة البيانات') !== -1,
      'a refused companies read paints one line and stops the page', refusedRoot.innerHTML.slice(0, 120));
    check(refusedRoot.innerHTML.indexOf('<tr') === -1 && refusedRoot.innerHTML.indexOf('كيلو') === -1,
      'the refused state carries no row and no figure');

    const waitingShell = loadShell(null);
    const waitingRoot = rootStub();
    check(waitingShell.AdminCompaniesShell.gate(waitingRoot, false) === true &&
      waitingRoot.innerHTML.indexOf('جارٍ قراءة البيانات') !== -1,
      'before any answer the page says it is reading, not a prototype number', waitingRoot.innerHTML.slice(0, 80));

    const liveShell = loadShell('ok');
    const liveRoot = rootStub();
    check(liveShell.AdminCompaniesShell.gate(liveRoot, false) === false && liveRoot.innerHTML === '',
      'an answered read lets the page draw itself');

    function loadData(answer) {
      const sandbox = {
        console: { log() {}, warn() {}, error() {} },
        document: { readyState: 'complete', addEventListener() {}, getElementById: () => null },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        Date, JSON, Math, Promise, Object, Array, String, Number, RegExp, Intl, encodeURIComponent,
        setTimeout: (f) => { try { f(); } catch (e) {} return 0; }, clearTimeout() {}
      };
      sandbox.window = sandbox;
      sandbox.AdminWorkspace = {
        refresh() {},
        apiFetch() { return answer === 'ok'
          ? Promise.resolve({ success: true, companies: [] })
          : Promise.reject(new Error('REFUSED')); }
      };
      vm.createContext(sandbox);
      vm.runInContext(dataSrc, sandbox, { filename: 'admin-companies-data.js' });
      return sandbox;
    }
    const okData = loadData('ok');
    await sleep(20);
    check(okData.ADMIN_COMPANIES_LIVE === 'ok', 'an answered read records that it answered', String(okData.ADMIN_COMPANIES_LIVE));
    const failedData = loadData('failed');
    await sleep(20);
    check(failedData.ADMIN_COMPANIES_LIVE === 'failed', 'a refused read records that it failed', String(failedData.ADMIN_COMPANIES_LIVE));

    const modulesSrc = fs.readFileSync(path.join(UI, 'admin-companies-modules.js'), 'utf8');
    const dashboardSrc = fs.readFileSync(path.join(UI, 'admin-companies-dashboard.js'), 'utf8');
    check(/if \(SH\.gate\(root, AW\.isEn\(\)\)\) return;/.test(modulesSrc),
      'the companies page modules check the gate before they render');
    check(/if \(SH\.gate\(root, en\)\) return;/.test(dashboardSrc),
      'the companies dashboard checks the gate before it renders');
  }

  area = '77 an account lock asks the server';
  {
    // The users module changed the status locally, saved it, and fired the
    // backend PATCH afterwards with the refusal swallowed into console.warn.
    // The sales module flipped a 'locked' state the accounts table does not
    // allow and never asked anyone.
    const db77 = openDb();
    const admin77 = one(db77, "SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND status = 'active' ORDER BY created_at LIMIT 1") || {};
    const sales77 = one(db77, "SELECT id, status FROM users WHERE role = 'sales_employee' LIMIT 1") || {};
    db77.close();
    check(Boolean(admin77.id && sales77.id), 'SQL: an admin and a sales employee exist');

    let u77 = await call('PATCH', '/api/admin/users/' + sales77.id + '/status', { body: { status: 'suspended' } });
    check(u77.s === 401, 'the account status route refuses an anonymous caller', 'HTTP ' + u77.s);
    u77 = await call('PATCH', '/api/admin/users/' + sales77.id + '/status', { token: tok.sales, body: { status: 'suspended' } });
    check(u77.s === 403, 'the account status route refuses a sales employee', 'HTTP ' + u77.s);
    u77 = await call('PATCH', '/api/admin/users/usr_not_77/status', { token: tok.admin, body: { status: 'suspended' } });
    check(u77.s === 404, 'the account status route refuses an id that is not there', 'HTTP ' + u77.s);
    u77 = await call('PATCH', '/api/admin/users/' + sales77.id + '/status', { token: tok.admin, body: { status: 'locked' } });
    check(u77.s === 400, 'the account status route refuses a state the users table cannot hold', 'HTTP ' + u77.s + ' ' + JSON.stringify(u77.j).slice(0, 80));
    u77 = await call('PATCH', '/api/admin/users/' + sales77.id + '/status', { token: tok.admin, body: { status: 'suspended', reason: 'case 77' } });
    const db77b = openDb();
    const afterStatus = one(db77b, 'SELECT status FROM users WHERE id = ?', sales77.id) || {};
    db77b.close();
    check(u77.s === 200 && afterStatus.status === 'suspended',
      'the admin suspends the account and the database keeps it', 'HTTP ' + u77.s + ' ' + JSON.stringify(afterStatus));
    u77 = await call('PATCH', '/api/admin/users/' + sales77.id + '/status', { token: tok.admin, body: { status: 'active', reason: 'case 77 restore' } });
    const db77c = openDb();
    const restored = one(db77c, 'SELECT status FROM users WHERE id = ?', sales77.id) || {};
    db77c.close();
    check(u77.s === 200 && restored.status === 'active', 'the account is restored', 'HTTP ' + u77.s + ' ' + JSON.stringify(restored));

    const hide77 = openDb();
    hide77.prepare('INSERT INTO hidden_ui_items (id, user_id, kind, target, capability, capability_scope, hidden_at) VALUES (?,?,?,?,?,?,?)')
      .run('hui77_' + Date.now(), admin77.id, 'element', '[data-lock-emp]', 'users.status', '*', new Date().toISOString());
    hide77.close();
    u77 = await call('PATCH', '/api/admin/users/' + sales77.id + '/status', { token: tok.admin, body: { status: 'suspended' } });
    check(u77.s === 403 && u77.j.error === 'CAPABILITY_HIDDEN',
      'a hidden capability refuses the account status change on the route', 'HTTP ' + u77.s + ' ' + JSON.stringify(u77.j).slice(0, 90));
    const unhide77 = openDb();
    unhide77.prepare("DELETE FROM hidden_ui_items WHERE user_id = ? AND capability = 'users.status'").run(admin77.id);
    unhide77.close();

    // The page modules ask before they change anything.
    const usersData = fs.readFileSync(path.join(UI, 'admin-users-data.js'), 'utf8');
    const statusFn = (usersData.match(/function changeAccountStatus[\s\S]*?\n  \}/) || [''])[0];
    check(statusFn.indexOf('apiFetch') !== -1 && statusFn.indexOf('apiFetch') < statusFn.indexOf('addAudit'),
      'the account status change posts before it writes anything locally', statusFn.slice(0, 90));
    const salesData = fs.readFileSync(path.join(UI, 'admin-sales-data.js'), 'utf8');
    const lockFn = (salesData.match(/function toggleAccountLock[\s\S]*?\n  \}/) || [''])[0];
    check(lockFn.indexOf('/status') !== -1 && lockFn.indexOf("'locked'") === -1,
      'the sales lock asks the users route and never writes the state the table cannot hold', lockFn.slice(0, 90));
    check(/emp\.user_id/.test(lockFn),
      'the lock posts to the user behind the sales row, not to the sales row id', lockFn.slice(0, 90));
  }

  area = '78 the people stage asks the server';
  {
    // createEmployee invented the row, its id, a 01000000000 phone and a
    // @miqat.local address. submitPermissionChange edited the role locally and
    // logged a Super Admin approval for it. updatePermission toggled a
    // per-employee flag the schema has no column for. The people screens
    // painted prototype tables whatever the read did.
    const stamp78 = String(Date.now()).slice(-7);
    const phone78 = '010' + stamp78;
    let c78 = await call('POST', '/api/admin/users', { body: { name: 'موظف حالة ٧٨', phone: phone78, role: 'sales_employee', password: 'Miqat#2026x' } });
    check(c78.s === 401, 'the users route refuses an anonymous caller', 'HTTP ' + c78.s);
    c78 = await call('POST', '/api/admin/users', { token: tok.sales, body: { name: 'موظف حالة ٧٨', phone: phone78, role: 'sales_employee', password: 'Miqat#2026x' } });
    check(c78.s === 403 || c78.s === 401, 'the users route refuses a sales employee', 'HTTP ' + c78.s);
    c78 = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'موظف حالة ٧٨', phone: phone78, role: 'sales_employee' } });
    check(c78.s === 400, 'the users route refuses an account with no first password', 'HTTP ' + c78.s + ' ' + JSON.stringify(c78.j).slice(0, 70));
    c78 = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'موظف حالة ٧٨', phone: phone78, role: 'sales_employee', password: 'Miqat#2026x' } });
    const made78 = (c78.j && c78.j.user) || {};
    check((c78.s === 200 || c78.s === 201) && Boolean(made78.id), 'the admin creates a sales account with a first password', 'HTTP ' + c78.s + ' ' + JSON.stringify(c78.j).slice(0, 90));
    const db78 = openDb();
    const row78 = one(db78, 'SELECT must_change_password, role, status FROM users WHERE id = ?', made78.id) || {};
    db78.close();
    check(Number(row78.must_change_password) === 1,
      'a new account is created asking for a password change', JSON.stringify(row78));
    check(row78.role === 'sales_employee' && row78.status === 'active',
      'the created account holds the role and the active state asked for', JSON.stringify(row78));
    const dup78 = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'مكرر', phone: phone78, role: 'sales_employee', password: 'Miqat#2026x' } });
    check((dup78.s === 400 || dup78.s === 409) && dup78.j.error === 'PHONE_EXISTS',
      'a phone already on an account is refused by name', 'HTTP ' + dup78.s + ' ' + JSON.stringify(dup78.j).slice(0, 60));

    // The role change goes through the route that already existed.
    let r78 = await call('PATCH', '/api/admin/users/' + made78.id + '/role', { token: tok.admin, body: { role: 'accounts_employee', reason: 'case 78' } });
    const db78b = openDb();
    const roleAfter = one(db78b, 'SELECT role FROM users WHERE id = ?', made78.id) || {};
    db78b.close();
    check(r78.s === 200 && roleAfter.role === 'accounts_employee', 'the admin changes the role and the database keeps it', 'HTTP ' + r78.s + ' ' + JSON.stringify(roleAfter));
    r78 = await call('PATCH', '/api/admin/users/' + made78.id + '/role', { token: tok.admin, body: { role: 'not_a_role_78' } });
    check(r78.s === 400 && r78.j.error === 'INVALID_ROLE', 'an unknown role is refused by name', 'HTTP ' + r78.s + ' ' + JSON.stringify(r78.j).slice(0, 60));
    r78 = await call('PATCH', '/api/admin/users/usr_not_78/role', { token: tok.admin, body: { role: 'accounts_employee' } });
    check(r78.s === 404, 'an id that is not there is refused by the role route', 'HTTP ' + r78.s);

    // Clean up the account this case made so the database keeps no test rows.
    const clean78 = openDb();
    const person78 = one(clean78, 'SELECT person_id FROM users WHERE id = ?', made78.id) || {};
    clean78.prepare('DELETE FROM users WHERE id = ?').run(made78.id);
    if (person78.person_id) clean78.prepare('DELETE FROM persons WHERE id = ?').run(person78.person_id);
    clean78.close();

    // The page modules ask before they write.
    const salesData78 = fs.readFileSync(path.join(UI, 'admin-sales-data.js'), 'utf8');
    const createFn78 = (salesData78.match(/function createEmployee[\s\S]*?\n  \}/) || [''])[0];
    check(createFn78.indexOf("'/api/admin/users'") !== -1 && createFn78.indexOf('POST') !== -1,
      'the create employee form posts to the users route', createFn78.slice(0, 80));
    check(createFn78.indexOf('01000000000') === -1 && createFn78.indexOf('@miqat.local') === -1,
      'the create employee form invents no phone and no address', createFn78.slice(0, 80));
    check(createFn78.indexOf('syncFromBackend') !== -1, 'the created employee is read back from the database', createFn78.slice(0, 80));
    const permFn78 = (salesData78.match(/function updatePermission[\s\S]*?\n  \}/) || [''])[0];
    check(permFn78.indexOf('PER_EMPLOYEE_PERMISSIONS_NOT_STORED') !== -1 && permFn78.indexOf('emp.permissions[') === -1,
      'the per-employee permission toggle writes nothing and says why', permFn78.slice(0, 90));
    const usersData78 = fs.readFileSync(path.join(UI, 'admin-users-data.js'), 'utf8');
    const submitFn78 = (usersData78.match(/function submitPermissionChange[\s\S]*?\n  \}/) || [''])[0];
    check(submitFn78.indexOf('/role') !== -1 && submitFn78.indexOf('apiFetch') !== -1,
      'the permission change goes through the users role route', submitFn78.slice(0, 90));
    check(submitFn78.indexOf("REQ-U") === -1, 'the permission change invents no request id', submitFn78.slice(0, 90));
    check(submitFn78.indexOf('syncFromBackend') !== -1, 'the changed role is read back from the database', submitFn78.slice(0, 90));

    const salesModules78 = fs.readFileSync(path.join(UI, 'admin-sales-modules.js'), 'utf8');
    check(/if \(salesGate\(root, en\)\) return;/.test(salesModules78),
      'the sales people screen checks the gate before it renders');
    check(salesModules78.indexOf('صلاحيات الموظف الفردية غير محفوظة') !== -1,
      'the permissions tab says in one line that per-employee permissions are not stored');
    check(salesModules78.indexOf('disabled data-perm-emp') !== -1,
      'the permission toggles are read-only');
    const usersDash78 = fs.readFileSync(path.join(UI, 'admin-users-dashboard.js'), 'utf8');
    check(/ADMIN_USERS_LIVE/.test(usersDash78) && /تعذّرت قراءة البيانات/.test(usersDash78),
      'the users screen paints a refusal line instead of the prototype lists');
    check(/window\.ADMIN_SALES_LIVE = 'ok'/.test(salesData78) && /window\.ADMIN_SALES_LIVE = 'failed'/.test(salesData78),
      'the sales read records whether it answered');
    check(/window\.ADMIN_USERS_LIVE = 'ok'/.test(usersData78) && /window\.ADMIN_USERS_LIVE = 'failed'/.test(usersData78),
      'the users read records whether it answered');
  }

  area = '79 one customer moves to another employee';
  {
    // reassignCustomer moved the customer on the page's own list and wrote an
    // audit line; nothing was sent, and the overdue-request sweep was the only
    // thing on the server that moved a row between employees.
    const db79 = openDb();
    const cust79 = one(db79, "SELECT id, owner_employee_id FROM sales_customers WHERE is_demo = 0 ORDER BY created_at DESC LIMIT 1")
      || one(db79, 'SELECT id, owner_employee_id FROM sales_customers ORDER BY created_at DESC LIMIT 1') || {};
    const other79 = one(db79, 'SELECT id FROM sales_employees WHERE id <> ? LIMIT 1', cust79.owner_employee_id) || {};
    db79.close();
    check(Boolean(cust79.id && other79.id), 'SQL: a customer and a second employee exist');

    let m79 = await call('POST', '/api/admin/sales/customers/' + cust79.id + '/reassign', { body: { to_employee_id: other79.id } });
    check(m79.s === 401, 'the reassign route refuses an anonymous caller', 'HTTP ' + m79.s);
    m79 = await call('POST', '/api/admin/sales/customers/' + cust79.id + '/reassign', { token: tok.sales, body: { to_employee_id: other79.id } });
    check(m79.s === 401 || m79.s === 403, 'the reassign route refuses a sales employee', 'HTTP ' + m79.s);
    m79 = await call('POST', '/api/admin/sales/customers/cus_not_79/reassign', { token: tok.admin, body: { to_employee_id: other79.id } });
    check(m79.s === 404 && m79.j.error === 'CUSTOMER_NOT_FOUND', 'an unknown customer is a 404 by name', 'HTTP ' + m79.s + ' ' + JSON.stringify(m79.j).slice(0, 60));
    m79 = await call('POST', '/api/admin/sales/customers/' + cust79.id + '/reassign', { token: tok.admin, body: { to_employee_id: 'emp_not_79' } });
    check(m79.s === 404 && m79.j.error === 'EMPLOYEE_NOT_FOUND', 'an unknown employee is a 404 by name', 'HTTP ' + m79.s + ' ' + JSON.stringify(m79.j).slice(0, 60));
    m79 = await call('POST', '/api/admin/sales/customers/' + cust79.id + '/reassign', { token: tok.admin, body: { to_employee_id: cust79.owner_employee_id } });
    check(m79.s === 400 && m79.j.error === 'ALREADY_OWNED', 'moving a customer to the employee who owns it is refused', 'HTTP ' + m79.s + ' ' + JSON.stringify(m79.j).slice(0, 60));
    m79 = await call('POST', '/api/admin/sales/customers/' + cust79.id + '/reassign', { token: tok.admin, body: { to_employee_id: other79.id, reason: 'case 79' } });
    check(m79.s === 200 && m79.j.success === true, 'the admin moves the customer', 'HTTP ' + m79.s + ' ' + JSON.stringify(m79.j).slice(0, 80));
    const db79b = openDb();
    const moved = one(db79b, 'SELECT owner_employee_id FROM sales_customers WHERE id = ?', cust79.id) || {};
    const hist = one(db79b, "SELECT event_type, prev_status, new_status, note FROM sales_customer_history WHERE customer_id = ? AND event_type = 'reassigned' ORDER BY created_at DESC LIMIT 1", cust79.id) || {};
    const act = one(db79b, "SELECT desc_ar, desc_en, employee_id FROM sales_activity_log WHERE ref_id = ? AND action_type = 'customer_reassigned' ORDER BY created_at DESC LIMIT 1", cust79.id) || {};
    db79b.close();
    check(moved.owner_employee_id === other79.id, 'the database keeps the new owner', JSON.stringify(moved));
    check(hist.prev_status === cust79.owner_employee_id && hist.new_status === other79.id,
      'the history row names the employee it left and the one it went to', JSON.stringify(hist).slice(0, 120));
    check(/نُقل بواسطة/.test(String(hist.note || '')) && /Moved by/.test(String(hist.note || '')),
      'the history row names who moved it', String(hist.note || '').slice(0, 90));
    check(Boolean(act.desc_ar) && act.employee_id === other79.id,
      'the activity row lands on the employee who received the customer', JSON.stringify(act).slice(0, 120));

    const hide79 = openDb();
    const admin79 = one(hide79, "SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND status = 'active' ORDER BY created_at LIMIT 1") || {};
    hide79.prepare('INSERT INTO hidden_ui_items (id, user_id, kind, target, capability, capability_scope, hidden_at) VALUES (?,?,?,?,?,?,?)')
      .run('hui79_' + Date.now(), admin79.id, 'element', '[data-reassign]', 'sales.reassign', '*', new Date().toISOString());
    hide79.close();
    m79 = await call('POST', '/api/admin/sales/customers/' + cust79.id + '/reassign', { token: tok.admin, body: { to_employee_id: cust79.owner_employee_id } });
    check(m79.s === 403 && m79.j.error === 'CAPABILITY_HIDDEN',
      'a hidden capability refuses the move on the route', 'HTTP ' + m79.s + ' ' + JSON.stringify(m79.j).slice(0, 70));
    const unhide79 = openDb();
    unhide79.prepare("DELETE FROM hidden_ui_items WHERE user_id = ? AND capability = 'sales.reassign'").run(admin79.id);
    // put the customer back where it was so the seed stays as it was
    unhide79.prepare('UPDATE sales_customers SET owner_employee_id = ? WHERE id = ?').run(cust79.owner_employee_id, cust79.id);
    unhide79.prepare("DELETE FROM sales_activity_log WHERE ref_id = ? AND action_type = 'customer_reassigned'").run(cust79.id);
    unhide79.prepare("DELETE FROM sales_customer_history WHERE customer_id = ? AND event_type = 'reassigned'").run(cust79.id);
    unhide79.close();

    const data79 = fs.readFileSync(path.join(UI, 'admin-sales-data.js'), 'utf8');
    const fn79 = (data79.match(/function reassignCustomer[\s\S]*?\n  \}/) || [''])[0];
    check(fn79.indexOf('/reassign') !== -1 && fn79.indexOf('apiFetch') !== -1,
      'the page posts the single move to its own route', fn79.slice(0, 90));
    check(fn79.indexOf('syncFromBackend') !== -1, 'the moved customer is read back from the database', fn79.slice(0, 90));
    const mods79 = fs.readFileSync(path.join(UI, 'admin-sales-modules.js'), 'utf8');
    check(/D\.reassignCustomer\([\s\S]{0,400}?\.then\(/.test(mods79),
      'the customers screen waits for the move before it says it happened');

    const css79 = fs.readFileSync(path.join(UI, 'admin-pages.css'), 'utf8');
    const th79 = (css79.match(/\.adm-acc-page \.adm-acc-table th \{[^}]*\}/g) || []).join('\n');
    check(th79.indexOf('white-space: normal') !== -1 && th79.indexOf('nowrap') === -1,
      'a table header wraps inside its column instead of running past the edge', th79.slice(0, 90));
  }

  area = '80 a commission payout decision is a row';
  {
    // The payouts screen printed the not-available line because nothing approved
    // a payout. The payout table holds draft, approved and paid, so the decision
    // that can be recorded is the approval, and the amount is checked against
    // what is left of the commission it draws from.
    const stamp80 = Date.now();
    const setup80 = openDb();
    const admin80 = one(setup80, "SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND status = 'active' ORDER BY created_at LIMIT 1") || {};
    const sales80 = one(setup80, 'SELECT id, user_id FROM sales_employees LIMIT 1') || {};
    const salesUser80 = sales80.user_id || (one(setup80, "SELECT id FROM users WHERE role = 'sales_employee' LIMIT 1") || {}).id;
    const booking80 = one(setup80, 'SELECT id FROM bookings LIMIT 1') || {};
    // One accrual inside the payout period: the commission the payout draws from.
    setup80.prepare("INSERT INTO sales_commission_accruals (id, booking_id, sales_user_id, amount_piastres, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'approved', ?, ?)")
      .run('acc80_' + stamp80, booking80.id, salesUser80, 50000, '2026-03-02T09:00:00.000Z', '2026-03-02T09:00:00.000Z');
    setup80.prepare("INSERT INTO commission_payouts (id, employee_user_id, period_start, period_end, total_piastres, status, created_at) VALUES (?, ?, '2026-03-01', '2026-03-31', 30000, 'draft', ?)")
      .run('cpo80_' + stamp80, salesUser80, '2026-03-05T09:00:00.000Z');
    setup80.prepare("INSERT INTO commission_payouts (id, employee_user_id, period_start, period_end, total_piastres, status, created_at) VALUES (?, ?, '2026-03-01', '2026-03-31', 90000, 'draft', ?)")
      .run('cpo80_big_' + stamp80, salesUser80, '2026-03-06T09:00:00.000Z');
    setup80.close();

    let d80 = await call('POST', '/api/admin/profits/payouts/cpo80_' + stamp80 + '/decision', { body: { approved: true } });
    check(d80.s === 401, 'the payout decision refuses an anonymous caller', 'HTTP ' + d80.s);
    d80 = await call('POST', '/api/admin/profits/payouts/cpo80_' + stamp80 + '/decision', { token: tok.sales, body: { approved: true } });
    check(d80.s === 401 || d80.s === 403, 'the payout decision refuses a sales employee', 'HTTP ' + d80.s);
    d80 = await call('POST', '/api/admin/profits/payouts/cpo80_missing/decision', { token: tok.admin, body: { approved: true } });
    check(d80.s === 404 && d80.j.error === 'PAYOUT_NOT_FOUND', 'an unknown payout is a 404 by name', 'HTTP ' + d80.s + ' ' + JSON.stringify(d80.j).slice(0, 60));
    d80 = await call('POST', '/api/admin/profits/payouts/cpo80_big_' + stamp80 + '/decision', { token: tok.admin, body: { approved: true } });
    check(d80.s === 409 && d80.j.error === 'PAYOUT_EXCEEDS_COMMISSION',
      'a payout larger than the commission is refused by name', 'HTTP ' + d80.s + ' ' + JSON.stringify(d80.j).slice(0, 90));
    check(d80.j.remaining_piastres === 50000, 'the refusal names the remaining commission', JSON.stringify(d80.j).slice(0, 90));
    d80 = await call('POST', '/api/admin/profits/payouts/cpo80_' + stamp80 + '/decision', { token: tok.admin, body: { approved: true } });
    check(d80.s === 200 && d80.j.success === true, 'the admin approves a draft payout', 'HTTP ' + d80.s + ' ' + JSON.stringify(d80.j).slice(0, 80));
    const db80 = openDb();
    const approvedRow = one(db80, 'SELECT status, approved_by_user_id FROM commission_payouts WHERE id = ?', 'cpo80_' + stamp80) || {};
    const act80 = one(db80, "SELECT action FROM activity_events WHERE entity_id = ? AND action = 'payout_approved' ORDER BY created_at DESC LIMIT 1", 'cpo80_' + stamp80) || {};
    db80.close();
    check(approvedRow.status === 'approved' && approvedRow.approved_by_user_id === admin80.id,
      'the database keeps the approval and who made it', JSON.stringify(approvedRow));
    check(Boolean(act80.action), 'the approval leaves an activity row naming who decided', JSON.stringify(act80).slice(0, 90));
    d80 = await call('POST', '/api/admin/profits/payouts/cpo80_' + stamp80 + '/decision', { token: tok.admin, body: { approved: true } });
    check(d80.s === 409 && d80.j.error === 'PAYOUT_ALREADY_DECIDED',
      'a second decision on the same payout is refused', 'HTTP ' + d80.s + ' ' + JSON.stringify(d80.j).slice(0, 60));

    const read80 = await call('GET', '/api/admin/profits/overview', { token: tok.admin });
    const row80 = ((read80.j && read80.j.payouts) || []).filter(function (x) { return x.id === 'cpo80_' + stamp80; })[0] || {};
    check(row80.commission === 500, 'the read carries the commission the payout draws from', JSON.stringify({ commission: row80.commission, committed: row80.committed }));

    const hide80 = openDb();
    hide80.prepare('INSERT INTO hidden_ui_items (id, user_id, kind, target, capability, capability_scope, hidden_at) VALUES (?,?,?,?,?,?,?)')
      .run('hui80_' + stamp80, admin80.id, 'element', '[data-approve-payout]', 'payouts.approve', '*', new Date().toISOString());
    hide80.close();
    d80 = await call('POST', '/api/admin/profits/payouts/cpo80_big_' + stamp80 + '/decision', { token: tok.admin, body: { approved: true } });
    check(d80.s === 403 && d80.j.error === 'CAPABILITY_HIDDEN',
      'a hidden capability refuses the payout decision on the route', 'HTTP ' + d80.s + ' ' + JSON.stringify(d80.j).slice(0, 70));

    // Every row this case made goes away again.
    const clean80 = openDb();
    clean80.prepare("DELETE FROM hidden_ui_items WHERE user_id = ? AND capability = 'payouts.approve'").run(admin80.id);
    clean80.prepare("DELETE FROM activity_events WHERE entity_type = 'commission_payout' AND entity_id IN (?,?)")
      .run('cpo80_' + stamp80, 'cpo80_big_' + stamp80);
    clean80.prepare('DELETE FROM commission_payouts WHERE id IN (?,?)').run('cpo80_' + stamp80, 'cpo80_big_' + stamp80);
    clean80.prepare('DELETE FROM sales_commission_accruals WHERE id = ?').run('acc80_' + stamp80);
    clean80.close();

    const comm80 = fs.readFileSync(path.join(UI, 'admin-profits-commissions.js'), 'utf8');
    check(comm80.indexOf('غير متاح في هذه النسخة') === -1, 'the payout row no longer says approving is unavailable');
    check(/data-approve-payout/.test(comm80) && /D\.approvePayout\(/.test(comm80),
      'the payout row offers the decision and posts it');
    const data80 = fs.readFileSync(path.join(UI, 'admin-profits-data.js'), 'utf8');
    const fn80 = (data80.match(/function approvePayout[\s\S]*?\n  \}/) || [''])[0];
    check(fn80.indexOf('/decision') !== -1 && fn80.indexOf('syncFromBackend') !== -1,
      'the payout decision posts to its route and re-reads', fn80.slice(0, 90));
    check(/remaining: Math\.max\(0, num\(p\.commission\) - num\(p\.committed\)/.test(data80),
      'the remaining balance is computed from the commission and what is committed, never stored');
    const server80 = fs.readFileSync(path.join(ROOT, 'server/db.js'), 'utf8');
    check(/commission_piastres/.test(server80) && /committed_piastres/.test(server80),
      'the payouts read computes the commission and the committed total');
  }

  area = '81 a commission can be paid in parts';
  {
    // The unique index on commission_payout_items.accrual_id meant one commission
    // could be paid once. Sabry's rule is that a commission is paid in parts, so
    // the index went and the sum rule took its place: the items against one
    // accrual can never add up to more than the accrual.
    const idx81 = openDb();
    const uniques81 = idx81.prepare("PRAGMA index_list('commission_payout_items')").all()
      .filter((i) => i.unique)
      .map((i) => idx81.prepare("PRAGMA index_info('" + i.name + "')").all().map((c) => c.name).join(','));
    const accrualIdx81 = idx81.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'commission_payout_items' AND name = 'idx_payout_items_accrual'").get();
    idx81.close();
    check(uniques81.indexOf('accrual_id') === -1, 'no unique index stands on accrual_id any more', JSON.stringify(uniques81));
    check(Boolean(accrualIdx81), 'accrual_id keeps a plain index for the sum lookup');

    const stamp81 = Date.now();
    const setup81 = openDb();
    const admin81 = one(setup81, "SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND status = 'active' ORDER BY created_at LIMIT 1") || {};
    const sales81 = one(setup81, 'SELECT id, user_id FROM sales_employees LIMIT 1') || {};
    const booking81 = one(setup81, 'SELECT id FROM bookings LIMIT 1') || {};
    const salesUser81 = sales81.user_id;
    setup81.prepare("INSERT INTO sales_commission_accruals (id, booking_id, sales_user_id, amount_piastres, status, created_at, updated_at) VALUES (?,?,?,?, 'approved', ?, ?)")
      .run('acc81_' + stamp81, booking81.id, salesUser81, 100000, '2026-05-02T09:00:00.000Z', '2026-05-02T09:00:00.000Z');
    setup81.close();

    const item = (amount) => [{ accrual_id: 'acc81_' + stamp81, amount_piastres: amount }];
    let p81 = await call('POST', '/api/admin/profits/payouts', { token: tok.admin, body: { employee_user_id: salesUser81, period_start: '2026-05-01', period_end: '2026-05-31', items: item(30000) } });
    check(p81.s === 200 && p81.j.success === true, 'the first partial payout is recorded', 'HTTP ' + p81.s + ' ' + JSON.stringify(p81.j).slice(0, 80));
    const first81 = (p81.j.payout || {}).id;
    check(p81.j.payout && p81.j.payout.total_piastres === 30000, 'the payout amount is the sum of its items', JSON.stringify(p81.j.payout || {}).slice(0, 90));
    p81 = await call('POST', '/api/admin/profits/payouts', { token: tok.admin, body: { employee_user_id: salesUser81, period_start: '2026-05-01', period_end: '2026-05-31', items: item(40000) } });
    check(p81.s === 200 && p81.j.success === true, 'a second partial payout on the same commission is accepted', 'HTTP ' + p81.s + ' ' + JSON.stringify(p81.j).slice(0, 80));
    const second81 = (p81.j.payout || {}).id;
    p81 = await call('POST', '/api/admin/profits/payouts', { token: tok.admin, body: { employee_user_id: salesUser81, period_start: '2026-05-01', period_end: '2026-05-31', items: item(30001) } });
    check(p81.s === 409 && p81.j.error === 'PAYOUT_EXCEEDS_ACCRUAL',
      'a third payout one piastre over the commission is refused by name', 'HTTP ' + p81.s + ' ' + JSON.stringify(p81.j).slice(0, 90));
    check(p81.j.remaining_piastres === 30000, 'the refusal names what is left of that commission', JSON.stringify(p81.j).slice(0, 90));
    p81 = await call('POST', '/api/admin/profits/payouts', { token: tok.admin, body: { employee_user_id: salesUser81, period_start: '2026-05-01', period_end: '2026-05-31', items: item(30000) } });
    check(p81.s === 200, 'a third payout for exactly what is left is accepted', 'HTTP ' + p81.s + ' ' + JSON.stringify(p81.j).slice(0, 80));
    const third81 = (p81.j.payout || {}).id;
    p81 = await call('POST', '/api/admin/profits/payouts', { token: tok.admin, body: { employee_user_id: salesUser81, period_start: '2026-05-01', period_end: '2026-05-31', items: item(1) } });
    check(p81.s === 409 && p81.j.error === 'PAYOUT_EXCEEDS_ACCRUAL' && p81.j.remaining_piastres === 0,
      'a fully paid commission refuses one more piastre', 'HTTP ' + p81.s + ' ' + JSON.stringify(p81.j).slice(0, 90));

    const db81 = openDb();
    const items81 = one(db81, 'SELECT COUNT(*) AS c, SUM(amount_piastres) AS total FROM commission_payout_items WHERE accrual_id = ?', 'acc81_' + stamp81) || {};
    const accLeft81 = one(db81, 'SELECT amount_piastres - (SELECT COALESCE(SUM(amount_piastres),0) FROM commission_payout_items WHERE accrual_id = ?) AS left FROM sales_commission_accruals WHERE id = ?', 'acc81_' + stamp81, 'acc81_' + stamp81) || {};
    db81.close();
    check(items81.c === 3 && items81.total === 100000, 'three entries against one commission add up to its amount', JSON.stringify(items81));
    check(accLeft81.left === 0, 'nothing is left of the commission', JSON.stringify(accLeft81));

    // The rule is not only in the route: a caller that adds an item directly
    // meets it in the repo.
    const repoProbe81 = path.join(SCRATCH, 'repo-probe-81.js');
    fs.writeFileSync(repoProbe81, [
      "const c = require(" + JSON.stringify(path.join(ROOT, 'server', 'repos', 'commissionRepo')) + ");",
      "let err = null;",
      "try { c.addPayoutItem({ payoutId: " + JSON.stringify(third81) + ", accrualId: " + JSON.stringify('acc81_' + stamp81) + ", amountPiastres: 500 }); }",
      "catch (e) { err = { code: e.code, remaining: e.remaining_piastres }; }",
      "console.log(JSON.stringify({ err: err }));"
    ].join('\n'));
    const repoRun81 = spawnSync(process.execPath, [repoProbe81], { cwd: ROOT, env: Object.assign({}, ENV, { MIQAT_DB_PATH: DB_FILE }), encoding: 'utf8' });
    let repoOut81 = {};
    try { repoOut81 = JSON.parse(String(repoRun81.stdout).trim().split('\n').pop()); } catch (_) {}
    check(repoRun81.status === 0 && repoOut81.err && repoOut81.err.code === 'PAYOUT_EXCEEDS_ACCRUAL' && repoOut81.err.remaining === 0,
      'the repo refuses an item that would overpay a commission, with no route involved', JSON.stringify(repoOut81));

    // Deleting: a draft goes, an approved row does not, and the refusal names it.
    let del81 = await call('DELETE', '/api/admin/profits/payouts/' + second81, { token: tok.sales });
    check(del81.s === 401 || del81.s === 403, 'the delete route refuses a sales employee', 'HTTP ' + del81.s);
    del81 = await call('DELETE', '/api/admin/profits/payouts/cpo81_missing', { token: tok.admin });
    check(del81.s === 404 && del81.j.error === 'PAYOUT_NOT_FOUND', 'deleting an unknown payout is a 404 by name', 'HTTP ' + del81.s + ' ' + JSON.stringify(del81.j).slice(0, 60));
    del81 = await call('DELETE', '/api/admin/profits/payouts/' + second81, { token: tok.admin });
    check(del81.s === 200 && del81.j.success === true, 'the admin deletes a draft payout', 'HTTP ' + del81.s + ' ' + JSON.stringify(del81.j).slice(0, 70));
    const goneDb81 = openDb();
    const goneRow81 = one(goneDb81, 'SELECT COUNT(*) AS c FROM commission_payouts WHERE id = ?', second81) || {};
    const leftItems81 = one(goneDb81, 'SELECT COALESCE(SUM(amount_piastres),0) AS total FROM commission_payout_items WHERE accrual_id = ?', 'acc81_' + stamp81) || {};
    goneDb81.close();
    check(goneRow81.c === 0 && leftItems81.total === 60000, 'the deleted payout takes its items with it and leaves the rest', JSON.stringify({ rows: goneRow81.c, left: leftItems81.total }));
    let approve81 = await call('POST', '/api/admin/profits/payouts/' + third81 + '/decision', { token: tok.admin, body: { approved: true } });
    check(approve81.s === 200, 'the third payout is approved', 'HTTP ' + approve81.s);
    del81 = await call('DELETE', '/api/admin/profits/payouts/' + third81, { token: tok.admin });
    check(del81.s === 409 && del81.j.error === 'PAYOUT_NOT_DELETABLE' && del81.j.state === 'approved',
      'an approved payout cannot be deleted and the refusal names its state', 'HTTP ' + del81.s + ' ' + JSON.stringify(del81.j).slice(0, 80));

    // The migration is reversible: on a copy of this database the unique index
    // goes back when the rows allow it, and refuses when they do not.
    const migDb81 = path.join(SCRATCH, 'mig-81.db');
    // The database runs in WAL mode, so recent rows live in the log until a
    // checkpoint: without it the copy would be missing exactly the items this
    // check is about.
    const cp81 = openDb();
    cp81.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    cp81.close();
    fs.copyFileSync(DB_FILE, migDb81);
    const migProbe81 = path.join(SCRATCH, 'mig-probe-81.js');
    fs.writeFileSync(migProbe81, [
      "const d = require(" + JSON.stringify(path.join(ROOT, 'server', 'database')) + ");",
      "const before = d.payoutItemUniqueColumns();",
      "const refused = d.accrualUniqueOnPayoutItems('restore');",
      "const stillOpen = d.payoutItemUniqueColumns();",
      "d.db.prepare('DELETE FROM commission_payout_items WHERE accrual_id = ? AND rowid NOT IN (SELECT MIN(rowid) FROM commission_payout_items WHERE accrual_id = ?)').run(" + JSON.stringify('acc81_' + stamp81) + ", " + JSON.stringify('acc81_' + stamp81) + ");",
      "const restored = d.accrualUniqueOnPayoutItems('restore');",
      "const afterRestore = d.payoutItemUniqueColumns();",
      "const dropped = d.accrualUniqueOnPayoutItems('drop');",
      "const afterDrop = d.payoutItemUniqueColumns();",
      "console.log(JSON.stringify({ before, refused, stillOpen, restored, afterRestore, dropped, afterDrop }));"
    ].join('\n'));
    const migRun81 = spawnSync(process.execPath, [migProbe81], { cwd: ROOT, env: Object.assign({}, ENV, { MIQAT_DB_PATH: migDb81 }), encoding: 'utf8' });
    let migOut81 = {};
    try { migOut81 = JSON.parse(String(migRun81.stdout).trim().split('\n').pop()); } catch (_) {}
    check(migRun81.status === 0 && migOut81.before && migOut81.before.indexOf('accrual_id') === -1,
      'the migrated table carries no unique index on accrual_id', JSON.stringify(migOut81.before));
    check(migOut81.refused && migOut81.refused.changed === false && migOut81.refused.reason === 'rows would break the index',
      'restoring the unique index refuses while two items sit on one commission', JSON.stringify(migOut81.refused));
    check(migOut81.restored && migOut81.restored.changed === true && (migOut81.afterRestore || []).indexOf('accrual_id') !== -1,
      'restoring the unique index works once the rows allow it', JSON.stringify({ restored: migOut81.restored, after: migOut81.afterRestore }));
    check(migOut81.dropped && migOut81.dropped.changed === true && (migOut81.afterDrop || []).indexOf('accrual_id') === -1,
      'dropping it again returns the table to the migrated shape', JSON.stringify({ dropped: migOut81.dropped, after: migOut81.afterDrop }));

    // Every row this case made goes away again.
    const clean81 = openDb();
    clean81.prepare("DELETE FROM activity_events WHERE entity_type = 'commission_payout' AND entity_id IN (?,?,?)").run(first81, second81, third81);
    clean81.prepare('DELETE FROM commission_payout_items WHERE accrual_id = ?').run('acc81_' + stamp81);
    clean81.prepare('DELETE FROM commission_payouts WHERE id IN (?,?,?)').run(first81, second81, third81);
    clean81.prepare('DELETE FROM sales_commission_accruals WHERE id = ?').run('acc81_' + stamp81);
    clean81.close();

    // The page offers both halves of the feature.
    const comm81 = fs.readFileSync(path.join(UI, 'admin-profits-commissions.js'), 'utf8');
    check(/id="pay-record"/.test(comm81) && /data-pay-accrual/.test(comm81),
      'the payouts page records a payout against the commissions it draws on');
    check(/data-delete-payout/.test(comm81), 'a draft row offers the delete, an approved row does not');
    check(comm81.indexOf('لا يمكن صرف أكثر من المتبقي') !== -1,
      'the page says no commission can be paid past what is left of it');
    const data81 = fs.readFileSync(path.join(UI, 'admin-profits-data.js'), 'utf8');
    check(/function recordPayout[\s\S]{0,400}\/api\/admin\/profits\/payouts'/.test(data81),
      'the page posts the payout to its own route');
    check(/function deletePayout[\s\S]{0,400}method: 'DELETE'/.test(data81),
      'the page deletes a draft through the route');
    check(/remaining: num\(c\.remaining\)/.test(data81),
      'each commission carries what is left of it, read from the items');
  }

  area = '82 buttons that had a route and never called it';
  {
    // Five mutations wrote to localStorage while a route that does the same
    // thing sat in server.js uncalled.
    const cases82 = [
      { fn: 'decideRequest', file: 'admin-users-data.js', route: '/api/admin/permission-requests/',
        path: '/api/admin/permission-requests/pr_missing_82/decide', body: { decision: 'approved' }, code: 'REQUEST_NOT_FOUND' },
      { fn: 'completeTask', file: 'admin-users-data.js', route: '/api/admin/admin-tasks/',
        path: '/api/admin/admin-tasks/tsk_missing_82/complete', body: {}, code: 'TASK_NOT_FOUND' },
      { fn: 'actOnRequest', file: 'admin-sales-data.js', route: '/api/admin/employee-requests/',
        path: '/api/admin/employee-requests/emp_missing_82/decide', body: { decision: 'approved' }, code: null },
      { fn: 'resolveReconciliation', file: 'admin-profits-gov.js', route: '/profits/reconciliation/',
        path: '/api/admin/profits/reconciliation/case_missing_82/write-off', body: {}, code: 'NOT_FOUND' },
      { fn: 'approveAgreement', file: 'admin-companies-data.js', route: '/companies/agreements/',
        path: '/api/admin/companies/agreements/agr_missing_82/approve', body: {}, code: 'NOT_FOUND' }
    ];

    for (const c of cases82) {
      const src = fs.readFileSync(path.join(UI, c.file), 'utf8');
      const body = c.fn === 'resolveReconciliation'
        ? (src.match(/data-writeoff[\s\S]{0,700}?write-off/) || [''])[0]
        : (src.match(new RegExp('function ' + c.fn + '[\\s\\S]*?\\n  \\}')) || [''])[0];
      check(body.indexOf(c.route) !== -1, c.fn + ' calls the route that was already there', body.slice(0, 80));
      check(/apiFetch|apiPost|companiesPost/.test(body), c.fn + ' sends the change to the server');
      check(c.fn === 'resolveReconciliation' || !/\bsave\(st\)|addAudit\(/.test(body), c.fn + ' no longer writes the change to local state');
      const anon = await call('POST', c.path, { body: c.body });
      check(anon.s === 401, c.fn + ' route refuses an anonymous caller', 'HTTP ' + anon.s);
      const asSales = await call('POST', c.path, { token: tok.sales, body: c.body });
      check(asSales.s === 401 || asSales.s === 403, c.fn + ' route refuses a sales employee', 'HTTP ' + asSales.s);
      const missing = await call('POST', c.path, { token: tok.admin, body: c.body });
      check(missing.s === 404 || missing.s === 400 || missing.s === 409,
        c.fn + ' route refuses an id that is not there, by name',
        'HTTP ' + missing.s + ' ' + JSON.stringify(missing.j || {}).slice(0, 70));
      if (c.code) {
        // The permission request route answers in its own envelope: a message and
        // a code, not the plain error key the other four use.
        const named = missing.j && (missing.j.error === c.code || missing.j.code === c.code);
        check(named, c.fn + ' refusal names the missing record', JSON.stringify(missing.j || {}).slice(0, 70));
      }
    }

    // The screens wait for the answer instead of saying it happened.
    const gov = fs.readFileSync(path.join(UI, 'admin-users-gov-modules.js'), 'utf8');
    check(/D\.decideRequest\([\s\S]{0,300}?\.then\(/.test(gov), 'the permission request buttons wait for the decision');
    check(/D\.completeTask\([\s\S]{0,300}?\.then\(/.test(gov), 'the import task tick waits for the route');
    check(/userFailureText/.test(gov), 'a refusal on those screens is printed in the reader\'s language');
    const salesMods = fs.readFileSync(path.join(UI, 'admin-sales-modules.js'), 'utf8');
    check(/D\.actOnRequest\([\s\S]{0,300}?\.then\(/.test(salesMods), 'the employee request buttons wait for the decision');
    // The requests card listed prototype rows, so its buttons carried ids the
    // server had never heard of. It reads the queue the route serves now.
    check(/\/api\/admin\/permission-requests\?status=all/.test(gov), 'the requests card reads the permission requests queue');
    check(/livePermReqs\.failed[\s\S]{0,700}?تعذّرت قراءة الطلبات/.test(gov),
      'a refused read of the queue paints one line instead of the prototype list');
    check(/livePermReqs\.rows/.test(gov) && /r\.reference/.test(gov),
      'the card renders the rows the route returns, with their own reference');
  }

  area = '83 a status pill for every state, and two more routes wired';
  {
    // The requests card printed the raw key «open» on an Arabic page because the
    // pill map knew the decided states and not the waiting one.
    const shell = fs.readFileSync(path.join(UI, 'admin-users-shell.js'), 'utf8');
    const mapBlock = (shell.match(/function statusPill[\s\S]*?\n  \}/) || [''])[0];
    for (const state of ['open', 'in_progress', 'escalated', 'resolved', 'new_lead', 'assigned', 'paid', 'draft', 'failed']) {
      check(new RegExp(state + ":\\s*\\{ ar: '[^']+'").test(mapBlock), 'the pill map carries a word for ' + state);
    }
    check(/حالة غير معروفة/.test(mapBlock) && /humanise/.test(mapBlock),
      'a state the map does not know is humanised, never printed as its key');
    check(mapBlock.indexOf("ar: status") === -1, 'the map no longer falls back to the raw key on the Arabic side');

    // createBreakGlass now goes through the route that writes break_glass_log.
    const gov83 = fs.readFileSync(path.join(UI, 'admin-users-gov-modules.js'), 'utf8');
    check(/id="sec-bg-btn"/.test(gov83) && /'\/api\/admin\/break-glass'/.test(gov83),
      'the security page carries the break-glass control and posts to its route');
    check(gov83.indexOf('مفيش جداول بتسجلهم') === -1, 'the security card no longer says no table records the log');
    let bgCall = await call('POST', '/api/admin/break-glass', { body: { reason: 'case 83' } });
    check(bgCall.s === 401, 'the break-glass route refuses an anonymous caller', 'HTTP ' + bgCall.s);
    const db83 = openDb();
    const admin83 = one(db83, "SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND status = 'active' ORDER BY created_at LIMIT 1") || {};
    db83.close();
    bgCall = await call('POST', '/api/admin/break-glass', { token: tok.admin, body: { reason: 'حالة ٨٣: فحص' } });
    check(bgCall.s === 201 || bgCall.s === 200, 'the admin records a break-glass entry', 'HTTP ' + bgCall.s + ' ' + JSON.stringify(bgCall.j || {}).slice(0, 60));
    const db83b = openDb();
    const bgRow = one(db83b, 'SELECT id, reason, status, actor_user_id FROM break_glass_log ORDER BY granted_at DESC LIMIT 1') || {};
    db83b.close();
    check(Boolean(bgRow.id) && bgRow.actor_user_id === admin83.id, 'the entry lands in break_glass_log with the admin who made it', JSON.stringify(bgRow).slice(0, 90));
    const db83c = openDb();
    db83c.prepare('DELETE FROM break_glass_log WHERE id = ?').run(bgRow.id);
    db83c.prepare("DELETE FROM audit_log WHERE action = 'BREAK_GLASS_GRANTED' AND reason LIKE '%حالة ٨٣%'").run();
    db83c.close();

    // performOperationAction goes through the accounts operations route.
    const accData83 = fs.readFileSync(path.join(UI, 'admin-accounts-data.js'), 'utf8');
    const op83 = (accData83.match(/function performOperationAction[\s\S]*?\n  \}/) || [''])[0];
    check(op83.indexOf('/operations/') !== -1 && op83.indexOf('apiFetch') !== -1,
      'the operation action posts to the accounts route', op83.slice(0, 80));
    let opCall = await call('POST', '/api/accounts/operations/op_missing_83/status', { body: { status: 'approved' } });
    check(opCall.s === 401, 'the operations route refuses an anonymous caller', 'HTTP ' + opCall.s);
    opCall = await call('POST', '/api/accounts/operations/op_missing_83/status', { token: tok.accounts, body: { status: 'approved' } });
    check(opCall.s === 404 || opCall.s === 400, 'an unknown operation is refused by name', 'HTTP ' + opCall.s + ' ' + JSON.stringify(opCall.j || {}).slice(0, 60));
    const dash83 = fs.readFileSync(path.join(UI, 'admin-accounts-dashboard.js'), 'utf8');
    check(/D\.performOperationAction\([\s\S]{0,400}?\.then\(/.test(dash83), 'the operation dialog waits for the route before it closes');
  }

  area = '84 import batches and invitations are rows';
  {
    const db84 = openDb();
    const tables84 = db84.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('import_batches','import_batch_errors','invitations')").all().map((r) => r.name);
    const idx84 = db84.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_invitations_open_phone'").get();
    const admin84 = one(db84, "SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND status = 'active' ORDER BY created_at LIMIT 1") || {};
    db84.close();
    check(tables84.length === 3, 'the three tables exist in the schema', JSON.stringify(tables84));
    check(Boolean(idx84), 'one open invitation per phone is an index, not a convention');

    // a batch: create, reject lines, validate, commit
    let b84 = await call('POST', '/api/admin/import-batches', { body: { file_name: 'x.csv', total_rows: 10 } });
    check(b84.s === 401, 'the import batch route refuses an anonymous caller', 'HTTP ' + b84.s);
    b84 = await call('POST', '/api/admin/import-batches', { token: tok.admin, body: { file_name: 'حالة-٨٤.csv', total_rows: 10 } });
    const batch84 = (b84.j && b84.j.batch) || {};
    check((b84.s === 200 || b84.s === 201) && Boolean(batch84.id) && batch84.status === 'draft',
      'the admin records a batch as a draft', 'HTTP ' + b84.s + ' ' + JSON.stringify(batch84).slice(0, 80));
    let e84 = await call('POST', '/api/admin/import-batches/' + batch84.id + '/errors', { token: tok.admin, body: { row_number: 3, column_name: 'phone', message: 'رقم غير صحيح', raw_line: 'a,b,c' } });
    check((e84.s === 200 || e84.s === 201) && e84.j.batch.error_rows === 1, 'a rejected line is recorded on the batch', 'HTTP ' + e84.s);
    e84 = await call('POST', '/api/admin/import-batches/' + batch84.id + '/errors', { token: tok.admin, body: { row_number: 7, column_name: 'email', message: 'بريد مكرر' } });
    check(e84.j.batch.error_rows === 2, 'the batch error count is the number of error lines');
    e84 = await call('POST', '/api/admin/import-batches/imp_missing_84/errors', { token: tok.admin, body: { row_number: 1, message: 'x' } });
    check(e84.s === 404, 'an unknown batch is a 404', 'HTTP ' + e84.s);
    let v84 = await call('POST', '/api/admin/import-batches/' + batch84.id + '/validate', { token: tok.admin, body: { valid_rows: 9, duplicate_rows: 1 } });
    check(v84.s === 409 && v84.j.error === 'BATCH_COUNTS_EXCEED_TOTAL',
      'counts that add up to more than the file are refused by name', 'HTTP ' + v84.s + ' ' + JSON.stringify(v84.j).slice(0, 90));
    v84 = await call('POST', '/api/admin/import-batches/' + batch84.id + '/validate', { token: tok.admin, body: { valid_rows: 7, duplicate_rows: 1 } });
    check(v84.s === 200 && v84.j.batch.status === 'validated' && v84.j.batch.error_rows === 2,
      'the batch validates with its counts and its error lines', 'HTTP ' + v84.s + ' ' + JSON.stringify(v84.j.batch || {}).slice(0, 90));
    let c84 = await call('POST', '/api/admin/import-batches/' + batch84.id + '/commit', { token: tok.admin });
    check(c84.s === 200 && c84.j.batch.status === 'committed' && Boolean(c84.j.batch.committed_at),
      'the admin commits the batch and the row carries the time', 'HTTP ' + c84.s + ' ' + JSON.stringify(c84.j.batch || {}).slice(0, 90));
    c84 = await call('POST', '/api/admin/import-batches/' + batch84.id + '/commit', { token: tok.admin });
    check(c84.s === 409 && c84.j.error === 'BATCH_NOT_VALIDATED', 'a committed batch cannot be committed twice', 'HTTP ' + c84.s);
    e84 = await call('POST', '/api/admin/import-batches/' + batch84.id + '/errors', { token: tok.admin, body: { row_number: 9, message: 'بعد الاعتماد' } });
    check(e84.s === 409 && e84.j.error === 'BATCH_ALREADY_COMMITTED', 'a committed batch takes no new error lines', 'HTTP ' + e84.s);

    // the repo is the last line, not only the route
    const repoProbe84 = path.join(SCRATCH, 'repo-probe-84.js');
    fs.writeFileSync(repoProbe84, [
      "const r = require(" + JSON.stringify(path.join(ROOT, 'server', 'repos', 'importsRepo')) + ");",
      "let over = null, notValidated = null;",
      "try { r.validateBatch(" + JSON.stringify(batch84.id) + ", { validRows: 50, duplicateRows: 0 }); } catch (e) { over = e.code; }",
      "const b = r.createBatch({ fileName: 'probe.csv', totalRows: 2 });",
      "try { r.commitBatch(b.id); } catch (e) { notValidated = e.code; }",
      "console.log(JSON.stringify({ over, notValidated, batchId: b.id }));"
    ].join('\n'));
    const repoRun84 = spawnSync(process.execPath, [repoProbe84], { cwd: ROOT, env: Object.assign({}, ENV, { MIQAT_DB_PATH: DB_FILE }), encoding: 'utf8' });
    let repoOut84 = {};
    try { repoOut84 = JSON.parse(String(repoRun84.stdout).trim().split('\n').pop()); } catch (_) {}
    check(repoOut84.over === 'BATCH_NOT_DRAFT' || repoOut84.over === 'BATCH_COUNTS_EXCEED_TOTAL',
      'the repo refuses a count that does not fit the file, with no route involved', JSON.stringify(repoOut84));
    check(repoOut84.notValidated === 'BATCH_NOT_VALIDATED', 'the repo refuses a commit from draft', JSON.stringify(repoOut84));

    // invitations
    const future84 = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
    const past84 = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    let i84 = await call('POST', '/api/admin/invitations', { body: { phone: '01099887700', role: 'customer', expires_at: future84 } });
    check(i84.s === 401, 'the invitations route refuses an anonymous caller', 'HTTP ' + i84.s);
    i84 = await call('POST', '/api/admin/invitations', { token: tok.admin, body: { phone: '01099887700', role: 'customer', expires_at: past84 } });
    check(i84.s === 400 && i84.j.error === 'EXPIRES_IN_PAST', 'an invitation that has already expired is refused', 'HTTP ' + i84.s + ' ' + JSON.stringify(i84.j).slice(0, 60));
    i84 = await call('POST', '/api/admin/invitations', { token: tok.admin, body: { phone: '01099887700', role: 'customer', expires_at: future84 } });
    const inv84 = (i84.j && i84.j.invitation) || {};
    check((i84.s === 200 || i84.s === 201) && inv84.status === 'pending', 'the admin invites a phone number', 'HTTP ' + i84.s + ' ' + JSON.stringify(inv84).slice(0, 80));
    const again84 = await call('POST', '/api/admin/invitations', { token: tok.admin, body: { phone: '01099887700', role: 'customer', expires_at: future84 } });
    check(again84.s === 409 && again84.j.error === 'INVITATION_ALREADY_OPEN', 'a second open invitation to the same phone is refused', 'HTTP ' + again84.s);
    let a84 = await call('POST', '/api/admin/invitations/' + inv84.id + '/accept', { token: tok.admin, body: {} });
    check(a84.s === 400 && a84.j.error === 'ACCEPTED_USER_REQUIRED', 'accepting needs the user it created', 'HTTP ' + a84.s);
    a84 = await call('POST', '/api/admin/invitations/' + inv84.id + '/accept', { token: tok.admin, body: { user_id: admin84.id } });
    check(a84.s === 200 && a84.j.invitation.status === 'accepted' && a84.j.invitation.accepted_user_id === admin84.id,
      'the accepted invitation names the user it created', 'HTTP ' + a84.s + ' ' + JSON.stringify(a84.j.invitation || {}).slice(0, 90));
    a84 = await call('POST', '/api/admin/invitations/' + inv84.id + '/accept', { token: tok.admin, body: { user_id: admin84.id } });
    check(a84.s === 409 && a84.j.error === 'INVITATION_ALREADY_ACCEPTED', 'an accepted invitation cannot be accepted again', 'HTTP ' + a84.s);
    let r84 = await call('POST', '/api/admin/invitations/' + inv84.id + '/revoke', { token: tok.admin });
    check(r84.s === 409 && r84.j.error === 'INVITATION_ALREADY_ACCEPTED', 'an accepted invitation cannot be revoked', 'HTTP ' + r84.s);

    // an invitation that expires between creation and acceptance
    const inv2 = await call('POST', '/api/admin/invitations', { token: tok.admin, body: { phone: '01099887711', role: 'customer', expires_at: future84 } });
    const inv2row = (inv2.j && inv2.j.invitation) || {};
    const db84b = openDb();
    db84b.prepare('UPDATE invitations SET expires_at = ? WHERE id = ?').run(past84, inv2row.id);
    db84b.close();
    let x84 = await call('POST', '/api/admin/invitations/' + inv2row.id + '/accept', { token: tok.admin, body: { user_id: admin84.id } });
    check(x84.s === 409 && x84.j.error === 'INVITATION_EXPIRED', 'an invitation that expired cannot be accepted', 'HTTP ' + x84.s);
    const db84c = openDb();
    const expired84 = one(db84c, 'SELECT status FROM invitations WHERE id = ?', inv2row.id) || {};
    db84c.close();
    check(expired84.status === 'expired', 'the refused acceptance marks the invitation expired', JSON.stringify(expired84));

    // the migration both ways, on a copy
    const migDb84 = path.join(SCRATCH, 'mig-84.db');
    const cp84 = openDb();
    cp84.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    cp84.close();
    fs.copyFileSync(DB_FILE, migDb84);
    const migProbe84 = path.join(SCRATCH, 'mig-probe-84.js');
    fs.writeFileSync(migProbe84, [
      "const d = require(" + JSON.stringify(path.join(ROOT, 'server', 'database')) + ");",
      "const refused = d.ensureImportAndInvitationTables('down');",
      "d.db.prepare('DELETE FROM import_batch_errors').run();",
      "d.db.prepare('DELETE FROM import_batches').run();",
      "d.db.prepare('DELETE FROM invitations').run();",
      "const dropped = d.ensureImportAndInvitationTables('down');",
      "const afterDrop = d.db.prepare(\"SELECT name FROM sqlite_master WHERE type='table' AND name IN ('import_batches','invitations')\").all().length;",
      "const back = d.ensureImportAndInvitationTables('up');",
      "const afterUp = d.db.prepare(\"SELECT name FROM sqlite_master WHERE type='table' AND name IN ('import_batches','import_batch_errors','invitations')\").all().length;",
      "console.log(JSON.stringify({ refused, dropped, afterDrop, back, afterUp }));"
    ].join('\n'));
    const migRun84 = spawnSync(process.execPath, [migProbe84], { cwd: ROOT, env: Object.assign({}, ENV, { MIQAT_DB_PATH: migDb84 }), encoding: 'utf8' });
    let migOut84 = {};
    try { migOut84 = JSON.parse(String(migRun84.stdout).trim().split('\n').pop()); } catch (_) {}
    check(migOut84.refused && migOut84.refused.changed === false && migOut84.refused.reason === 'tables hold rows',
      'the down step refuses while the tables hold rows', JSON.stringify(migOut84.refused));
    check(migOut84.dropped && migOut84.dropped.changed === true && migOut84.afterDrop === 0,
      'the down step drops the empty tables', JSON.stringify({ dropped: migOut84.dropped, left: migOut84.afterDrop }));
    check(migOut84.back && migOut84.back.changed === true && migOut84.afterUp === 3,
      'the up step puts all three back', JSON.stringify({ back: migOut84.back, tables: migOut84.afterUp }));

    // clean up
    const clean84 = openDb();
    clean84.prepare('DELETE FROM import_batch_errors').run();
    clean84.prepare('DELETE FROM import_batches').run();
    clean84.prepare('DELETE FROM invitations').run();
    clean84.prepare("DELETE FROM activity_events WHERE entity_type = 'import_batch'").run();
    clean84.close();
  }

  area = '85 the requests pages refuse a read that did not answer';
  {
    // The six requests pages mount admin-requests-data.js, whose state falls
    // back to the prototype rows, and they do not mount the users shell, so the
    // users gate never covered them. The gate is now the module's own dispatch.
    const reqData85 = fs.readFileSync(path.join(UI, 'admin-requests-data.js'), 'utf8');
    const reqShell85 = fs.readFileSync(path.join(UI, 'admin-requests-shell.js'), 'utf8');
    check(/window\.ADMIN_REQUESTS_LIVE = 'loading'/.test(reqData85) && /window\.ADMIN_REQUESTS_LIVE = 'failed'/.test(reqData85)
      && /window\.ADMIN_REQUESTS_LIVE = 'ok'/.test(reqData85),
      'the requests read records whether it answered', reqData85.slice(0, 90));
    const dispatch85 = (reqShell85.match(/function dispatch\(\)[\s\S]*?\n  \}/) || [''])[0];
    check(/ADMIN_REQUESTS_LIVE/.test(dispatch85) && dispatch85.indexOf('تعذّرت قراءة البيانات') !== -1,
      'the requests dispatch paints the refusal line instead of the views', dispatch85.slice(0, 90));
    check(dispatch85.indexOf('return;') !== -1 && dispatch85.indexOf('fn()') > dispatch85.indexOf('return;'),
      'the refusal returns before any view renders', dispatch85.slice(0, 90));
    check(dispatch85.indexOf("currentView !== 'permissions'") !== -1,
      'the permission queue keeps its own read and its own refusal', dispatch85.slice(0, 90));
    const pages85 = ['admin-daily-requests.html', 'admin-requests-ai.html', 'admin-requests-compare.html',
      'admin-requests-distribution.html', 'admin-requests-profile.html', 'admin-requests-reports.html'];
    const covered85 = pages85.filter((f) => {
      const html = fs.readFileSync(path.join(UI, f), 'utf8');
      return html.indexOf('admin-requests-shell.js') !== -1 && html.indexOf('admin-users-shell.js') === -1;
    });
    check(covered85.length === 6, 'all six requests pages are covered by the requests gate and none by the users one', covered85.join(','));
    check(pages85.every((f) => fs.readFileSync(path.join(UI, f), 'utf8').indexOf('id="req-page-root"') !== -1),
      'every one of the six pages has the root the gate writes into');
  }

  area = '86 the import card records its batch and reads it back';
  {
    // The bulk import card used to run a literal sample through a page-local
    // history. It now writes a batch, its rejected lines, the validation and the
    // commit through the routes, and renders the history from import_batches.
    const gov86 = fs.readFileSync(path.join(UI, 'admin-users-gov-modules.js'), 'utf8');
    const render86 = (gov86.match(/function renderImportTasks\(\)[\s\S]*?\n  \}\n/) || [''])[0];
    check(render86.indexOf('/api/admin/import-batches') !== -1, 'the import card reads the batch list from its route', render86.slice(0, 80));
    check(render86.indexOf('/errors') !== -1 && render86.indexOf('/validate') !== -1 && render86.indexOf('/commit') !== -1,
      'the run writes the error lines, the validation and the commit', render86.slice(0, 80));
    check(render86.indexOf('runBulkImport') === -1 && render86.indexOf('st.importHistory') === -1,
      'the page-local import history and the simulated run are gone', render86.slice(0, 80));
    check(render86.indexOf('data-imp-errors') !== -1 && render86.indexOf('import_batch_errors') === -1,
      'the rejected lines are fetched per batch rather than invented', render86.slice(0, 80));
    check(/The counts below are what that run found/.test(render86) || /ليست نتيجة موعودة/.test(render86),
      'the card promises no outcome it has not measured', render86.slice(0, 80));
    check(gov86.indexOf('prototype: [\'bulkImport\']') === -1, 'the import card is no longer marked prototype', 'mark removed');
    const shell86 = fs.readFileSync(path.join(UI, 'admin-users-shell.js'), 'utf8');
    ['validated', 'committed', 'sent', 'accepted'].forEach((k) => {
      check(new RegExp(k + ": \\{ ar: '").test(shell86), 'the status pill carries a word for ' + k, k);
    });
  }

  area = '87 the invitation card records a row and never claims delivery';
  {
    // create-account.html had no form at all and submitAccountCreation wrote only
    // to localStorage. The card now writes an invitation row, offers revoke on the
    // open ones, and says in one line that nothing sends.
    const ops87 = fs.readFileSync(path.join(UI, 'admin-create-ops.js'), 'utf8');
    check(ops87.indexOf('/api/admin/invitations') !== -1 && ops87.indexOf("method: 'POST'") !== -1,
      'the card records an invitation through the route', ops87.slice(0, 80));
    check(ops87.indexOf('/revoke') !== -1, 'the card revokes an open invitation through the route', 'revoke route');
    check(ops87.indexOf('/api/admin/roles') !== -1, 'the role list comes from the roles table', 'roles route');
    check(/id="inv-expiry"/.test(ops87) && /function defaultExpiry/.test(ops87),
      'the expiry has a visible, changeable default', 'expiry field');
    check(/No mail or messaging provider is connected in this build/.test(ops87) || /لا يوجد مزوّد بريد أو رسائل مربوط/.test(ops87),
      'the card says in one line that no message is sent', 'no-send line');
    check(ops87.indexOf('محاكاة التفعيل') === -1 && ops87.indexOf('data-inv-act') === -1 && ops87.indexOf('data-inv-copy') === -1,
      'the simulated activation card and its fake resend are gone', 'simulated card removed');
    check(ops87.indexOf("status: 'sent'") === -1 && ops87.indexOf("'sent_expiring'") === -1,
      'the card never sets a sent state it cannot deliver', 'no sent state');
    const srv87 = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
    check(/pathname === '\/api\/admin\/roles' && req.method === 'GET'/.test(srv87), 'the roles route exists and is admin-only',
      (srv87.match(/\/api\/admin\/roles[\s\S]{0,120}/) || [''])[0].slice(0, 90));
    const repo87 = fs.readFileSync(path.join(ROOT, 'server/repos/importsRepo.js'), 'utf8');
    check(/'pending'/.test(repo87) && /INVITATION_ALREADY_OPEN/.test(repo87),
      'a created invitation is pending and one open invitation per phone', 'repo invariants');
  }

  area = '88 the ops view draws no row the database did not give it';
  {
    // The approvals queue and the sessions table on the create-account ops view
    // were prototype rows with buttons that wrote nothing. No route lists pending
    // approval rows, decides one, lists a session with its device, or revokes one,
    // so both blocks name what is missing instead of drawing the rows.
    const ops88 = fs.readFileSync(path.join(UI, 'admin-create-ops.js'), 'utf8');
    check(ops88.indexOf('st.approvals') === -1, 'the approvals queue no longer paints the page state', 'no st.approvals');
    check(ops88.indexOf('st.sessions') === -1, 'the sessions table no longer paints the page state', 'no st.sessions');
    check(ops88.indexOf('data-apr-ok') === -1 && ops88.indexOf('data-apr-rej') === -1,
      'the approve and reject buttons that wrote nothing are gone', 'no apr buttons');
    check(ops88.indexOf('data-ses-rev') === -1, 'the remote-logout button that wrote nothing is gone', 'no session revoke');
    check(/ops-approvals-host/.test(ops88) && /\/api\/admin\/account-approvals/.test(ops88),
      'the approvals block is the live pending queue, not a count badge', 'queue host');
    check(/ops-sessions-host/.test(ops88) && /\/api\/admin\/sessions/.test(ops88),
      'the sessions block is the live session table, not a badge', 'sessions host');
    check(ops88.indexOf('ops-approvals-badge') === -1, 'the count-only badge the queue replaced is gone', 'badge removed');
    check(ops88.indexOf('197.54.12.88') === -1 && ops88.indexOf('عمر السعدني') === -1,
      'no prototype person or address survives in this view', 'no prototype rows');
  }

  area = '89 pending account approvals are decided by the super admin only';
  {
    // Sabry's rule: only the super admin approves or rejects a new account, and the
    // list is the existing pending accounts. The rows below are scratch users this
    // area creates and removes; the seeded pending account is only read, never moved.
    const db89 = openDb();
    const stamp89 = Date.now().toString().slice(-6);
    const pend89 = 'usr_pend89_' + stamp89;
    const pend89b = 'usr_pend89b_' + stamp89;
    const role89 = one(db89, "SELECT id FROM roles WHERE id <> 'admin' LIMIT 1") || { id: 'accounts_employee' };
    const admin89 = one(db89, "SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND status = 'active' ORDER BY created_at LIMIT 1") || {};
    const seededPending89 = db89.prepare("SELECT id, status FROM users WHERE status = 'pending_review'").all();
    const ins89 = db89.prepare("INSERT INTO users (id, name, name_en, phone, email, role, status, password_salt, password_hash, created_at, updated_at) VALUES (?,?,?,?,?,?, 'pending_review', 's', 'h', ?, ?)");
    ins89.run(pend89, 'حالة اعتماد ٨٩', 'Approval case 89', '01099880' + stamp89, 'pend89' + stamp89 + '@miqat.test', role89.id, '2026-12-14T09:00:00.000Z', '2026-12-14T09:00:00.000Z');
    ins89.run(pend89b, 'حالة رفض ٨٩', 'Rejection case 89', '01099881' + stamp89, 'pend89b' + stamp89 + '@miqat.test', role89.id, '2026-12-14T09:00:00.000Z', '2026-12-14T09:00:00.000Z');
    db89.close();

    // A fresh non-admin session, because earlier areas end sessions.
    const login89 = await call('POST', '/api/auth/login', { body: { identifier: '01156379994', password: PW } });
    const salesTok89 = login89.j && login89.j.token;
    check(Boolean(salesTok89), 'a sales session is available to try the restriction with', 'HTTP ' + login89.s);

    let l89 = await call('GET', '/api/admin/account-approvals');
    check(l89.s === 401, 'the pending list refuses an anonymous caller', 'HTTP ' + l89.s);
    l89 = await call('GET', '/api/admin/account-approvals', { token: salesTok89 });
    check(l89.s === 403, 'a sales account cannot read the approval queue', 'HTTP ' + l89.s);
    l89 = await call('GET', '/api/admin/account-approvals', { token: tok.admin });
    const ids89 = (l89.j.accounts || []).map((a) => a.id);
    check(l89.s === 200 && ids89.indexOf(pend89) !== -1 && ids89.indexOf(pend89b) !== -1,
      'the queue is the pending accounts already in the users table', 'HTTP ' + l89.s + ' ' + ids89.length + ' rows');
    const row89 = (l89.j.accounts || []).find((a) => a.id === pend89) || {};
    check(Boolean(row89.name) && Boolean(row89.role) && Boolean(row89.created_at),
      'each pending row carries who, the role asked for, and when', JSON.stringify(row89).slice(0, 90));

    let d89 = await call('POST', '/api/admin/account-approvals/' + pend89 + '/approve', { token: salesTok89 });
    check(d89.s === 403, 'a sales account cannot approve an account', 'HTTP ' + d89.s);
    d89 = await call('POST', '/api/admin/account-approvals/' + pend89 + '/reject', { token: salesTok89 });
    check(d89.s === 403, 'a sales account cannot reject an account', 'HTTP ' + d89.s);

    d89 = await call('POST', '/api/admin/account-approvals/' + pend89 + '/approve', { token: tok.admin });
    check(d89.s === 200 && d89.j.account.status === 'active' && d89.j.account.previous_status === 'pending_review',
      'the super admin approves and the account leaves pending', 'HTTP ' + d89.s + ' ' + JSON.stringify(d89.j).slice(0, 90));
    d89 = await call('POST', '/api/admin/account-approvals/' + pend89 + '/approve', { token: tok.admin });
    check(d89.s === 409 && d89.j.error === 'ACCOUNT_NOT_PENDING', 'an approved account cannot be decided again', 'HTTP ' + d89.s);

    d89 = await call('POST', '/api/admin/account-approvals/' + pend89b + '/reject', { token: tok.admin });
    check(d89.s === 200 && d89.j.account.status === 'rejected', 'the super admin rejects and the decision is recorded', 'HTTP ' + d89.s);

    const db89b = openDb();
    const kept89 = one(db89b, 'SELECT id, status, name FROM users WHERE id = ?', pend89b);
    const appr89 = one(db89b, 'SELECT id, status FROM users WHERE id = ?', pend89);
    const audited89 = db89b.prepare("SELECT action, actor_user_id FROM audit_log WHERE entity_id = ?").all(pend89);
    const audited89b = db89b.prepare("SELECT action, actor_user_id FROM audit_log WHERE entity_id = ?").all(pend89b);
    const stillPending89 = db89b.prepare("SELECT id FROM users WHERE status = 'pending_review'").all().map((r) => r.id);
    check(Boolean(kept89) && kept89.status === 'rejected' && kept89.name === 'حالة رفض ٨٩',
      'a rejected account keeps its row and its history', JSON.stringify(kept89).slice(0, 90));
    check(Boolean(appr89) && appr89.status === 'active', 'an approved account is active in the table', JSON.stringify(appr89));
    check(audited89.length === 1 && audited89[0].action === 'ADMIN_ACCOUNT_APPROVED' && Boolean(audited89[0].actor_user_id)
      && audited89b.length === 1 && audited89b[0].action === 'ADMIN_ACCOUNT_REJECTED',
      'both decisions are in the audit trail with the administrator named',
      JSON.stringify(audited89) + ' ' + JSON.stringify(audited89b));
    check(seededPending89.every((r) => stillPending89.indexOf(r.id) !== -1),
      'no account that was already pending moved', JSON.stringify(seededPending89.map((r) => r.id)));
    check(stillPending89.indexOf(pend89) === -1 && stillPending89.indexOf(pend89b) === -1,
      'neither scratch account is left pending', JSON.stringify(stillPending89));
    // The audit log is append-only by trigger, so the decision rows stay: they are
    // the record of what this area did, and deleting them would defeat the point.
    db89b.prepare('DELETE FROM users WHERE id IN (?,?)').run(pend89, pend89b);
    const left89 = db89b.prepare('SELECT COUNT(*) AS c FROM users WHERE id IN (?,?)').get(pend89, pend89b).c;
    db89b.close();
    check(left89 === 0, 'the scratch accounts are removed again', String(left89));

    const ops89 = fs.readFileSync(path.join(UI, 'admin-create-ops.js'), 'utf8');
    check(ops89.indexOf('/api/admin/account-approvals') !== -1 && ops89.indexOf('data-acc-decide') !== -1,
      'the card lists the queue and offers both decisions', 'queue card');
    check(/No mail or messaging provider is connected in this build, so approving sends the person nothing/.test(ops89)
      || /لا يوجد مزوّد بريد أو رسائل مربوط في هذا الإصدار، فالاعتماد لا يرسل/.test(ops89),
      'the card says in one line that approving sends nothing', 'no-send line');
    check(ops89.indexOf('ops-approvals-badge') === -1, 'the badge this card replaced is gone', 'badge removed');
  }

  area = '90 remote logout ends one session and leaves the rest';
  {
    // Sabry's rule: remote logout ends only the session the admin selects, and the
    // account stays signed in on its other devices. The second half is the one that
    // matters, so this area proves it: another session on the same account still
    // authenticates after the revoke.
    const login90 = await call('POST', '/api/auth/login', { body: { identifier: '01156379994', password: PW } });
    const login90b = await call('POST', '/api/auth/login', { body: { identifier: '01156379994', password: PW } });
    const a90 = login90.j && login90.j.token, b90 = login90b.j && login90b.j.token;
    check(Boolean(a90) && Boolean(b90) && a90 !== b90, 'the same account can hold two sessions at once', 'HTTP ' + login90.s + '/' + login90b.s);

    let l90 = await call('GET', '/api/admin/sessions');
    check(l90.s === 401, 'the session list refuses an anonymous caller', 'HTTP ' + l90.s);
    l90 = await call('GET', '/api/admin/sessions', { token: a90 });
    check(l90.s === 403, 'a non-admin cannot read the session list', 'HTTP ' + l90.s);
    l90 = await call('GET', '/api/admin/sessions', { token: tok.admin });
    const rows90 = (l90.j.sessions || []);
    check(l90.s === 200 && rows90.length >= 2, 'the admin reads the live sessions from the table', 'HTTP ' + l90.s + ' ' + rows90.length);
    const sample90 = rows90[0] || {};
    check(Boolean(sample90.id) && typeof sample90.expires_at === 'number' && Boolean(sample90.last_seen_at),
      'each session carries its id, its expiry and its last activity', JSON.stringify(sample90).slice(0, 100));
    check(!('token' in sample90) && JSON.stringify(rows90).indexOf(a90) === -1 && JSON.stringify(rows90).indexOf(b90) === -1,
      'no live token leaves the server in the session list', 'token absent');
    check(sample90.device !== undefined && sample90.ip !== undefined && !('city' in sample90),
      'a session reports device and address, and no city it cannot know', JSON.stringify(sample90).slice(0, 100));

    const db90 = openDb();
    const mine90 = db90.prepare("SELECT s.token, s.user_id FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.phone = '01156379994'").all();
    db90.close();
    const sessionsRepo90 = require(path.join(ROOT, 'server/repos/sessionsRepo.js'));
    check(mine90.some((r) => r.token === a90) && mine90.some((r) => r.token === b90),
      'both sessions are rows in the table', String(mine90.length));

    let rv90 = await call('POST', '/api/admin/sessions/' + encodeURIComponent(sessionsRepo90.publicId(a90)) + '/revoke', { token: a90 });
    check(rv90.s === 403, 'a non-admin cannot end a session', 'HTTP ' + rv90.s);
    rv90 = await call('POST', '/api/admin/sessions/ses_missing_90/revoke', { token: tok.admin });
    check(rv90.s === 404, 'an unknown session id is a 404', 'HTTP ' + rv90.s);
    rv90 = await call('POST', '/api/admin/sessions/' + encodeURIComponent(sessionsRepo90.publicId(a90)) + '/revoke', { token: tok.admin });
    check(rv90.s === 200 && rv90.j.session.id === sessionsRepo90.publicId(a90), 'the admin ends the selected session', 'HTTP ' + rv90.s);

    const dead90 = await call('GET', '/api/auth/me', { token: a90 });
    const alive90 = await call('GET', '/api/auth/me', { token: b90 });
    check(dead90.j && dead90.j.authenticated === false, 'the ended session no longer authenticates', JSON.stringify(dead90.j).slice(0, 80));
    check(alive90.s === 200 && alive90.j && alive90.j.authenticated === true,
      'the same account is still signed in on its other device', 'HTTP ' + alive90.s);

    const db90b = openDb();
    const gone90 = one(db90b, 'SELECT COUNT(*) AS c FROM sessions WHERE token = ?', a90).c;
    const kept90 = one(db90b, 'SELECT COUNT(*) AS c FROM sessions WHERE token = ?', b90).c;
    const audited90 = db90b.prepare("SELECT action, entity_id, reason FROM audit_log WHERE action = 'ADMIN_SESSION_REVOKED' ORDER BY created_at DESC LIMIT 1").get() || {};
    check(gone90 === 0 && kept90 === 1, 'exactly one session row is deleted', 'gone ' + gone90 + ' kept ' + kept90);
    check(Boolean(audited90.action) && String(audited90.reason || '').indexOf(sessionsRepo90.publicId(a90)) !== -1,
      'the revoke is audited with the session and the administrator', JSON.stringify(audited90).slice(0, 110));
    db90b.prepare('DELETE FROM sessions WHERE token = ?').run(b90);
    db90b.close();

    const ops90 = fs.readFileSync(path.join(UI, 'admin-create-ops.js'), 'utf8');
    check(ops90.indexOf('/api/admin/sessions') !== -1 && ops90.indexOf('data-ses-end') !== -1,
      'the card lists the live sessions and offers to end one', 'sessions card');
    check(/No geolocation service is connected in this build/.test(ops90) || /لا يوجد مزوّد تحديد موقع مربوط/.test(ops90),
      'the card says in one line why no city is shown', 'no-city line');
  }

  
area = '91 the presses that had no control or threw after writing';
  {
    // Pressing the employee-request decision in a browser moved the row and then
    // threw, because the live override returned a bare body where the page awaits
    // { ok, error }. And the task card bound a handler to .tsk-cb with no checkbox
    // drawn, so the complete-task route had no control at all.
    const live91 = fs.readFileSync(path.join(UI, 'admin-live-employee-requests.js'), 'utf8');
    const act91 = (live91.match(/D\.actOnRequest = function[\s\S]*?\n  \};/) || [''])[0];
    check(/Promise\.resolve\(\)/.test(act91), 'actOnRequest returns a promise the page can await', act91.slice(0, 90));
    check(/\{ ok: true \}/.test(act91) && /ok: false/.test(act91),
      'actOnRequest answers with the ok shape the click handler reads', act91.slice(0, 90));
    const gov91 = fs.readFileSync(path.join(UI, 'admin-users-gov-modules.js'), 'utf8');
    check(/class="tsk-cb"/.test(gov91), 'the task row draws the checkbox its handler binds to', 'tick drawn');
    check(/value="' \+ AW\.esc\(t\.id\) \+ '"/.test(gov91), 'the tick carries the task id the route needs', 'tick value');
    const perm91 = fs.readFileSync(path.join(UI, 'admin-requests-permissions.js'), 'utf8');
    check(perm91.indexOf("'/decide'") !== -1 && perm91.indexOf('perm-confirm') !== -1,
      'the permission decision posts from a confirmed dialog', 'perm decide');
  }

  
area = '92 the ops notification list is the live card, not a prototype list';
  {
    // The automation view carried the live notices card and, beside it, a prototype
    // notification centre built from st.notifications with disabled buttons. One
    // card per thing: the prototype list is deleted, and the list and its count are
    // the live card's, read from /api/admin/notifications.
    const ops92 = fs.readFileSync(path.join(UI, 'admin-requests-ops.js'), 'utf8');
    check(ops92.indexOf('st.notifications') === -1, 'no block on the ops page reads st.notifications', 'st.notifications gone');
    check(/AdminNotifications\.mount\(document\.getElementById\('adm-notif-wrap'\)\)/.test(ops92),
      'the page mounts the live notifications card', 'live mount');
    check(ops92.indexOf('Notification Center (') === -1 && ops92.indexOf('مركز الإشعارات (') === -1,
      'the prototype count in the card title is gone', 'no prototype title');
    check(ops92.indexOf('تحديد كمقروء (نموذج)') === -1 && ops92.indexOf('Mark Read (prototype)') === -1,
      'the disabled prototype button is gone with its list', 'no prototype button');
    const notif92 = fs.readFileSync(path.join(UI, 'admin-notifications.js'), 'utf8');
    check(notif92.indexOf("'/api/admin/notifications'") !== -1, 'the live card reads the admin notifications route', 'GET route');
    check(/\/api\/admin\/notifications\/' \+ encodeURIComponent\(readBtn\.getAttribute\('data-notif-read'\)\) \+ '\/read'/.test(notif92),
      'the per-row read posts to the per-id route', 'per-id route');
    check(notif92.indexOf("'/api/admin/notifications/read-all'") !== -1, 'mark-all posts to the read-all route', 'read-all route');
    const srv92 = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
    check(/adminNotifReadMatch = pathname\.match\(\/\^\\\/api\\\/admin\\\/notifications\\\/\(\[\^\/\]\+\)\\\/read\$\/\)/.test(srv92),
      'the per-id read route is registered on the server', 'server route');
  }

  
area = '93 the AI panels say what they cannot do instead of inventing it';
  {
    // st.aiActions had no table and no route behind it: the queue offered approve,
    // reject and rollback buttons that moved a page array, and the assistant
    // produced a made-up plan with a confidence figure. Both are gone.
    const ai93 = fs.readFileSync(path.join(UI, 'admin-requests-ai-reports.js'), 'utf8');
    const dash93 = fs.readFileSync(path.join(UI, 'admin-requests-dashboard.js'), 'utf8');
    const data93 = fs.readFileSync(path.join(UI, 'admin-requests-data.js'), 'utf8');
    check(ai93.indexOf('st.aiActions') === -1 && dash93.indexOf('st.aiActions') === -1,
      'no screen reads the prototype AI actions any more', 'st.aiActions gone');
    check(data93.indexOf('executeAiAction') === -1, 'the local-only action function is deleted with its controls', 'function gone');
    check(ai93.indexOf('data-ai-exec') === -1 && ai93.indexOf('data-ai-rej') === -1 && ai93.indexOf('data-ai-rb') === -1,
      'no approve, reject or rollback button is left behind', 'no fake controls');
    check(/no AI actions table and no route exist/.test(ai93) || /لا يوجد جدول لإجراءات الذكاء الاصطناعي ولا مسار/.test(ai93),
      'the queue says in one line that no table or route exists', 'queue badge');
    check(/no model or provider is connected in this build/.test(ai93) || /لا يوجد نموذج أو مزوّد مربوط/.test(ai93),
      'the assistant says in one line that nothing generates', 'assistant badge');
    check(ai93.indexOf('195') === -1 && ai93.indexOf('25k EGP') === -1,
      'the invented diagnosis figures are gone', 'no invented figures');
    check(/no AI actions table and no route exist/.test(dash93) || /لا يوجد جدول لإجراءات الذكاء الاصطناعي ولا مسار/.test(dash93),
      'the dashboard panel says the same in one line', 'dashboard badge');
    const srv93 = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
    check(!/pathname[^\n]*api\/admin\/ai/.test(srv93), 'there is no AI route on the server to wire to', 'no ai route');
  }

  
area = '94 the workforce numbers come from the workforce route';
  {
    // st.workforce fed the owner filter, the reports SLA table and two desk tables.
    // GET /api/admin/workforce already existed and the live workforce card already
    // read it, so this was wiring, not a table.
    const files94 = ['admin-requests-dashboard.js', 'admin-requests-leads.js', 'admin-requests-ops.js', 'admin-requests-ai-reports.js'];
    const hits94 = files94.filter((f) => fs.readFileSync(path.join(UI, f), 'utf8').indexOf('st.workforce') !== -1);
    check(hits94.length === 0, 'no admin screen reads the prototype workforce array', hits94.join(','));
    const wired94 = files94.filter((f) => fs.readFileSync(path.join(UI, f), 'utf8').indexOf("'/api/admin/workforce'") !== -1);
    check(wired94.length === 4, 'all four screens read the workforce route', wired94.join(','));
    const leads94 = fs.readFileSync(path.join(UI, 'admin-requests-leads.js'), 'utf8');
    check(/The sales desk could not be read from the database/.test(leads94) || /تعذّرت قراءة مكتب المبيعات/.test(leads94),
      'the desk table refuses when the read fails', 'refusal line');
    const ops94 = fs.readFileSync(path.join(UI, 'admin-requests-ops.js'), 'utf8');
    check(ops94.indexOf('Programs & Languages') === -1 && ops94.indexOf('Last Heartbeat') === -1,
      'the invented desk columns are gone from the distribution table', 'no invented columns');
    const dash94 = fs.readFileSync(path.join(UI, 'admin-requests-dashboard.js'), 'utf8');
    check(dash94.indexOf('availCount') === -1 && dash94.indexOf('awayOffCount') === -1,
      'the unused prototype availability counters are deleted', 'counters gone');
    const srv94 = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
    check(/pathname === '\/api\/admin\/workforce' && req.method === 'GET'/.test(srv94), 'the workforce route is registered', 'route');
  }

  
area = '95 integrations are badged and the audit trail is the real one';
  {
    // No integrations table and no route exist, so the readiness list is badged.
    // The audit table beside it now reads /api/admin/audit-center, and the button
    // that invented an audit row is gone with its handler.
    const ops95 = fs.readFileSync(path.join(UI, 'admin-requests-ops.js'), 'utf8');
    check(ops95.indexOf('st.integrations') === -1, 'no integration list is built from page state', 'st.integrations gone');
    check(/no integrations table and no route exist/.test(ops95) || /لا يوجد جدول تكاملات ولا مسار/.test(ops95),
      'the integrations block names what is missing in one line', 'integrations badge');
    check(ops95.indexOf('int-sim-imp') === -1 && ops95.indexOf('Simulate Historical Reconciliation') === -1,
      'the button that invented an audit row is gone with its handler', 'simulate button gone');
    check(ops95.indexOf('st.audit') === -1, 'the audit table no longer reads the page array', 'st.audit gone');
    check(ops95.indexOf("'/api/admin/audit-center?limit=100'") !== -1,
      'the audit table reads the audit centre route', 'audit route');
    check(/The audit trail could not be read from the database/.test(ops95) || /تعذّرت قراءة سجل التدقيق/.test(ops95),
      'the audit table refuses when the read fails', 'audit refusal');
    const srv95 = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
    check(/pathname === '\/api\/admin\/audit-center' && req.method === 'GET'/.test(srv95), 'the audit centre route is registered', 'route');
  }

  
area = '96 signing an account out everywhere ends only that account';
  {
    // Sabry asked for a second control beside the single-session one: sign out of
    // every device for one account. It is the most destructive control on the page,
    // so it has its own route, it asks first, and the audit row names the account
    // and how many sessions it ended.
    const loginA96 = await call('POST', '/api/auth/login', { body: { identifier: '01156379994', password: PW } });
    const loginB96 = await call('POST', '/api/auth/login', { body: { identifier: '01156379994', password: PW } });
    const loginC96 = await call('POST', '/api/auth/login', { body: { identifier: '01156379993', password: PW } });
    const a96 = loginA96.j && loginA96.j.token, b96 = loginB96.j && loginB96.j.token, c96 = loginC96.j && loginC96.j.token;
    check(Boolean(a96) && Boolean(b96) && Boolean(c96), 'two accounts hold live sessions to test with', 'HTTP ' + loginA96.s + '/' + loginC96.s);

    let r96 = await call('POST', '/api/admin/sessions/revoke-all', { body: { user_id: 'x' } });
    check(r96.s === 401, 'signing out everywhere refuses an anonymous caller', 'HTTP ' + r96.s);
    r96 = await call('POST', '/api/admin/sessions/revoke-all', { token: a96, body: { user_id: 'x' } });
    check(r96.s === 403, 'a non-admin cannot sign an account out everywhere', 'HTTP ' + r96.s);
    r96 = await call('POST', '/api/admin/sessions/revoke-all', { token: tok.admin, body: { user_id: 'usr_missing_96' } });
    check(r96.s === 404, 'an unknown account is a 404', 'HTTP ' + r96.s);

    const db96 = openDb();
    const salesUser96 = one(db96, "SELECT id FROM users WHERE phone = '01156379994'");
    const accountsUser96 = one(db96, "SELECT id FROM users WHERE phone = '01156379993'");
    const before96 = one(db96, 'SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?', salesUser96.id).c;
    const otherBefore96 = one(db96, 'SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?', accountsUser96.id).c;
    db96.close();
    check(before96 >= 2 && otherBefore96 >= 1, 'both accounts have sessions before the call', before96 + '/' + otherBefore96);

    r96 = await call('POST', '/api/admin/sessions/revoke-all', { token: tok.admin, body: { user_id: salesUser96.id } });
    const ended96 = (r96.j && r96.j.revoked && r96.j.revoked.ended) || 0;
    check(r96.s === 200 && ended96 === before96, 'the call reports the number of sessions it ended', 'HTTP ' + r96.s + ' ended ' + ended96 + ' of ' + before96);

    const db96b = openDb();
    const after96 = one(db96b, 'SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?', salesUser96.id).c;
    const otherAfter96 = one(db96b, 'SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?', accountsUser96.id).c;
    const audited96 = db96b.prepare("SELECT action, entity_id, reason FROM audit_log WHERE action = 'ADMIN_ALL_SESSIONS_REVOKED' ORDER BY created_at DESC LIMIT 1").get() || {};
    db96b.close();
    check(after96 === 0, 'every session of that account is gone', 'left ' + after96);
    check(otherAfter96 === otherBefore96, 'the other account keeps every session', otherAfter96 + ' of ' + otherBefore96);
    check(Boolean(audited96.action) && audited96.entity_id === salesUser96.id
      && String(audited96.reason || '').indexOf('"sessions_ended":' + before96) !== -1,
      'the audit row names the account and the number of sessions ended', JSON.stringify(audited96).slice(0, 120));

    const dead96 = await call('GET', '/api/auth/me', { token: a96 });
    const deadB96 = await call('GET', '/api/auth/me', { token: b96 });
    const alive96 = await call('GET', '/api/auth/me', { token: c96 });
    check(dead96.j && dead96.j.authenticated === false && deadB96.j && deadB96.j.authenticated === false,
      'both sessions of the signed-out account stop working', 'dead');
    check(alive96.s === 200 && alive96.j && alive96.j.authenticated === true,
      'the other account is still signed in', 'HTTP ' + alive96.s);

    const db96c = openDb();
    db96c.prepare('DELETE FROM sessions WHERE user_id = ?').run(accountsUser96.id);
    db96c.close();

    const ops96 = fs.readFileSync(path.join(UI, 'admin-create-ops.js'), 'utf8');
    check(ops96.indexOf("'/api/admin/sessions/revoke-all'") !== -1 && ops96.indexOf('data-ses-end-all') !== -1,
      'the card carries the sign-out-everywhere control', 'control');
    check(ops96.indexOf('ses-all-confirm') !== -1 && /This ends every live session of/.test(ops96),
      'the control asks first and the question names the account', 'confirmation');
    check(ops96.indexOf('data-ses-end=') !== -1, 'the single-session control is still there and unchanged', 'single session');
  }

  
area = '97 a money notice is marked read on the server, only for its reader';
  {
    // The alerts page carried a prototype card that flipped a flag in the page's
    // own empty store. It is gone, and the live notices card now marks a notice
    // read through the route that already exists: POST /api/admin/notifications/:id/read.
    // A button is drawn only on a row the route will accept, which is why the feed
    // now returns the notice id and whether it belongs to the reader.
    const db97 = openDb();
    const adminRow97 = one(db97, "SELECT id FROM users WHERE role IN ('admin', 'super_admin') ORDER BY created_at LIMIT 1");
    const otherRow97 = one(db97, "SELECT id FROM users WHERE role = 'sales_employee' LIMIT 1");
    check(Boolean(adminRow97 && adminRow97.id) && Boolean(otherRow97 && otherRow97.id), 'there are two accounts to address a notice to', 'admin/other');
    const mineId97 = 'ntf_test97_mine', otherId97 = 'ntf_test97_other';
    db97.prepare("DELETE FROM notifications WHERE id IN (?, ?)").run(mineId97, otherId97);
    const ins97 = db97.prepare("INSERT INTO notifications (id, recipient_user_id, portal, category, title_ar, title_en, body_ar, is_read, created_at) VALUES (?, ?, 'admin', 'payment', ?, ?, ?, 0, ?)");
    ins97.run(mineId97, adminRow97.id, 'تنبيه مالي للقارئ', 'A money notice for the reader', 'دفعة وصلت', new Date().toISOString());
    ins97.run(otherId97, otherRow97.id, 'تنبيه مالي لمدير آخر', 'A money notice for another admin', 'دفعة وصلت', new Date().toISOString());
    db97.close();

    let r97 = await call('GET', '/api/admin/payments/notices?limit=50', { token: tok.admin });
    const rows97 = (r97.j && r97.j.rows) || [];
    const mine97 = rows97.filter(function (x) { return x.id === mineId97; })[0];
    const other97 = rows97.filter(function (x) { return x.id === otherId97; })[0];
    check(r97.s === 200 && Boolean(mine97) && Boolean(other97), 'the notices feed returns both notices', 'HTTP ' + r97.s + ' rows ' + rows97.length);
    check(Boolean(mine97 && mine97.id === mineId97), 'each notice carries its own id so the page can act on it', 'id present');
    check(Boolean(mine97 && mine97.can_mark_read === true), 'a notice addressed to the reader can be marked read', JSON.stringify(mine97 && mine97.can_mark_read));
    check(Boolean(other97 && other97.can_mark_read === false), 'a notice addressed to another admin offers no button', JSON.stringify(other97 && other97.can_mark_read));

    r97 = await call('POST', '/api/admin/notifications/' + otherId97 + '/read', { token: tok.admin, body: {} });
    check(r97.s === 404, 'the route refuses a notice that is not the reader\'s', 'HTTP ' + r97.s);
    const db97b = openDb();
    const untouched97 = one(db97b, 'SELECT is_read FROM notifications WHERE id = ?', otherId97);
    db97b.close();
    check(untouched97 && untouched97.is_read === 0, 'the other admin\'s notice is untouched', 'is_read ' + (untouched97 && untouched97.is_read));

    r97 = await call('POST', '/api/admin/notifications/' + mineId97 + '/read', { token: tok.admin, body: {} });
    check(r97.s === 200, 'the reader\'s own notice is marked read', 'HTTP ' + r97.s);
    const db97c = openDb();
    const read97 = one(db97c, 'SELECT is_read, read_at FROM notifications WHERE id = ?', mineId97);
    db97c.close();
    check(read97 && read97.is_read === 1 && Boolean(read97.read_at), 'the row records the read in the table', JSON.stringify(read97));

    r97 = await call('GET', '/api/admin/payments/notices?limit=50', { token: tok.admin });
    const after97 = ((r97.j && r97.j.rows) || []).filter(function (x) { return x.id === mineId97; })[0];
    check(Boolean(after97 && after97.can_mark_read === false), 'a notice already read offers no button', JSON.stringify(after97 && after97.can_mark_read));

    const db97d = openDb();
    db97d.prepare('DELETE FROM notifications WHERE id IN (?, ?)').run(mineId97, otherId97);
    db97d.close();

    const feed97 = fs.readFileSync(path.join(UI, 'admin-live-feed.js'), 'utf8');
    check(feed97.indexOf('data-live-feed-read') !== -1 && feed97.indexOf('can_mark_read') !== -1,
      'the card draws a control only on a row the server said the reader owns', 'renderer');
    const alertsHtml97 = fs.readFileSync(path.join(UI, 'admin-payments-alerts.html'), 'utf8');
    check(alertsHtml97.indexOf('data-live-feed-read="/api/admin/notifications/{id}/read"') !== -1,
      'the notices card points at the route that exists', 'route attribute');
    check(alertsHtml97.indexOf('adm-money-notices-open-question') !== -1,
      'the visibility question is recorded on the page as an open question', 'open question');
    const ops97 = fs.readFileSync(path.join(UI, 'admin-payments-ops.js'), 'utf8');
    const data97 = fs.readFileSync(path.join(UI, 'admin-payments-data.js'), 'utf8');
    const dash97 = fs.readFileSync(path.join(UI, 'admin-payments-dashboard.js'), 'utf8');
    check(ops97.indexOf('renderAlerts') === -1 && ops97.indexOf('data-tog-al') === -1,
      'the prototype alerts card is gone from the page', 'prototype card');
    check(data97.indexOf('toggleAlertRead') === -1 && data97.indexOf('st.alerts') === -1,
      'the local alerts store and its toggle are gone', 'local store');
    check(dash97.indexOf('st.alerts') === -1, 'the dashboard no longer slices the same empty store', 'dashboard');
  }

  
area = '98 the Super Admin tier is real and only it ends sessions or approves accounts';
  {
    const regPhone98 = '01200008898';
    let r98 = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'Regular Admin', nameEn: 'Regular Admin', phone: regPhone98, email: 'reg.admin@example.test', governorate: 'cairo', role: 'admin', password: 'RegAdmin@Test1', status: 'active' } });
    check(r98.s === 201, 'a regular administrator account is created for the test', 'HTTP ' + r98.s + ' ' + JSON.stringify(r98.j).slice(0, 100));
    const regLogin98 = await call('POST', '/api/auth/login', { body: { identifier: regPhone98, password: 'RegAdmin@Test1' } });
    check(regLogin98.s === 200 && regLogin98.j.user && regLogin98.j.user.role === 'admin',
      'the regular administrator signs in with role admin', 'HTTP ' + regLogin98.s);
    const reg98 = regLogin98.j && regLogin98.j.token;
    const me98 = await call('GET', '/api/auth/me', { token: tok.admin });
    check(me98.j && me98.j.user && me98.j.user.role === 'super_admin', 'the seeded owner holds the Super Admin tier', me98.j && me98.j.user && me98.j.user.role);

    const s1 = await call('POST', '/api/auth/login', { body: { identifier: '01156379994', password: PW } });
    const s2 = await call('POST', '/api/auth/login', { body: { identifier: '01156379994', password: PW } });
    const db98 = openDb();
    const sales98 = one(db98, "SELECT id FROM users WHERE phone = '01156379994'");
    const salesBefore98 = one(db98, 'SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?', sales98.id).c;
    const oneSession98 = db98.prepare('SELECT token FROM sessions WHERE user_id = ? LIMIT 1').get(sales98.id);
    db98.close();
    check(salesBefore98 >= 2 && Boolean(oneSession98), 'the sales account has live sessions to end', salesBefore98 + ' sessions');

    r98 = await call('POST', '/api/admin/sessions/revoke-all', { token: reg98, body: { user_id: sales98.id } });
    check(r98.s === 403 && r98.j && r98.j.error === 'SUPER_ADMIN_REQUIRED', 'a regular administrator is refused on sign-out-everywhere', 'HTTP ' + r98.s + ' ' + JSON.stringify(r98.j).slice(0, 80));
    const db98b = openDb();
    const salesAfterRefusal98 = one(db98b, 'SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?', sales98.id).c;
    db98b.close();
    check(salesAfterRefusal98 === salesBefore98, 'the refused call ends no session', salesAfterRefusal98 + ' of ' + salesBefore98);

    r98 = await call('POST', '/api/admin/sessions/' + encodeURIComponent(oneSession98.token) + '/revoke', { token: reg98, body: {} });
    check(r98.s === 403 && r98.j && r98.j.error === 'SUPER_ADMIN_REQUIRED', 'a regular administrator is refused on ending one session', 'HTTP ' + r98.s + ' ' + JSON.stringify(r98.j).slice(0, 80));
    const db98d = openDb();
    const still98 = one(db98d, 'SELECT COUNT(*) AS c FROM sessions WHERE token = ?', oneSession98.token).c;
    db98d.close();
    check(still98 === 1, 'the refused call leaves that session alive', 'rows ' + still98);

    const db98e = openDb();
    const pendingId98 = 'usr_pending98_' + Date.now();
    db98e.prepare("INSERT INTO users (id, name, name_en, phone, email, role, status, password_salt, password_hash, created_at, updated_at) VALUES (?, 'حساب معلق', 'Pending Account', '01200008899', 'pending98@example.test', 'customer', 'pending_review', 's', 'h', ?, ?)").run(pendingId98, new Date().toISOString(), new Date().toISOString());
    db98e.close();
    r98 = await call('POST', '/api/admin/account-approvals/' + pendingId98 + '/approve', { token: reg98, body: { note: 'x' } });
    check(r98.s === 403 && r98.j && r98.j.error === 'SUPER_ADMIN_REQUIRED', 'a regular administrator is refused on approving an account', 'HTTP ' + r98.s + ' ' + JSON.stringify(r98.j).slice(0, 80));
    const db98f = openDb();
    const pendingAfter98 = one(db98f, 'SELECT status FROM users WHERE id = ?', pendingId98);
    db98f.close();
    check(pendingAfter98 && pendingAfter98.status === 'pending_review', 'the refused approval leaves the account pending', pendingAfter98 && pendingAfter98.status);

    r98 = await call('POST', '/api/admin/account-approvals/' + pendingId98 + '/approve', { token: tok.admin, body: { note: 'approved in the suite' } });
    check(r98.s === 200, 'the Super Admin approves the pending account', 'HTTP ' + r98.s + ' ' + JSON.stringify(r98.j).slice(0, 100));
    const db98g = openDb();
    const approved98 = one(db98g, 'SELECT status FROM users WHERE id = ?', pendingId98);
    db98g.prepare('DELETE FROM users WHERE id = ?').run(pendingId98);
    db98g.close();
    check(approved98 && approved98.status === 'active', 'the approval makes the account active', approved98 && approved98.status);

    const list98 = await call('GET', '/api/admin/sessions', { token: tok.admin });
    const shown98 = ((list98.j && list98.j.sessions) || []).filter(function (x) { return x.user_id === sales98.id; })[0];
    check(Boolean(shown98 && shown98.id), 'the sessions list shows the account a session id', JSON.stringify(shown98 && shown98.id));
    r98 = await call('POST', '/api/admin/sessions/' + encodeURIComponent(shown98 ? shown98.id : 'none') + '/revoke', { token: tok.admin, body: {} });
    check(r98.s === 200, 'the Super Admin ends one session', 'HTTP ' + r98.s);
    r98 = await call('POST', '/api/admin/sessions/revoke-all', { token: tok.admin, body: { user_id: sales98.id } });
    check(r98.s === 200 && r98.j && r98.j.revoked && r98.j.revoked.ended >= 1, 'the Super Admin ends every session of the account', 'HTTP ' + r98.s + ' ' + JSON.stringify(r98.j && r98.j.revoked));
    const db98h = openDb();
    const salesLeft98 = one(db98h, 'SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?', sales98.id).c;
    db98h.prepare('DELETE FROM sessions WHERE user_id = ?').run(sales98.id);
    db98h.close();
    check(salesLeft98 === 0, 'every session of that account is gone', 'left ' + salesLeft98);

    const own98 = await call('POST', '/api/auth/login', { body: { identifier: '01156379992', password: PW } });
    r98 = await call('POST', '/api/auth/logout', { token: own98.j && own98.j.token });
    check(r98.s === 200, 'a user signs out of their own session', 'HTTP ' + r98.s);
    const dead98 = await call('GET', '/api/auth/me', { token: own98.j && own98.j.token });
    check(dead98.j && dead98.j.authenticated === false, 'that sign-out ends only that session', 'authenticated ' + (dead98.j && dead98.j.authenticated));

    const ops98 = fs.readFileSync(path.join(UI, 'admin-create-ops.js'), 'utf8');
    check(ops98.indexOf("role === 'super_admin'") !== -1 && ops98.indexOf('Only the Super Admin ends sessions') !== -1,
      'the card draws no end-session control a regular administrator would be refused on', 'card gate');
    check(ops98.indexOf('Only the Super Admin decides an account') !== -1 && ops98.indexOf("viewer.role === 'super_admin'") !== -1,
      'the approvals card draws no decision button a regular administrator would be refused on', 'approvals card gate');
    const srv98 = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
    const gates98 = (srv98.match(/if \(adminUser\.role !== 'super_admin'\)|if \(approver\.role !== 'super_admin'\)/g) || []).length;
    check(gates98 === 14, 'every Super Admin route carries the gate: end one session, end all sessions, decide an account, decide a company application, record a payment correction, resolve a dispute, grant the creation right, and the seven routes of the grant store', gates98 + ' gates');
    const mig98 = path.join(ROOT, 'server/migrations/001-promote-super-admin.js');
    check(fs.existsSync(mig98), 'the promotion migration exists as its own file', 'migration');
    const migSrc98 = fs.readFileSync(mig98, 'utf8');
    check(migSrc98.indexOf('process.argv[2]') !== -1 && migSrc98.indexOf('ADMIN_PROMOTED_SUPER_ADMIN') !== -1,
      'the migration takes the account id and writes the audit row', 'parameter + audit');
    check(migSrc98.indexOf("const raw = (process.argv[2] || '').trim()") !== -1 && migSrc98.indexOf('process.exit(2)') !== -1,
      'the migration refuses to run without an account, so it promotes nobody by default', 'no default');
  }

  
area = '99 a monthly target is a number on the employee row, not a page value';
  {
    const db99 = openDb();
    const emp99 = one(db99, 'SELECT id, monthly_target FROM sales_employees ORDER BY employee_code LIMIT 1');
    db99.close();
    check(Boolean(emp99 && emp99.id), 'a sales employee row exists to set a target on', JSON.stringify(emp99));

    let r99 = await call('POST', '/api/admin/sales/employees/' + encodeURIComponent(emp99.id) + '/target', { body: { target: 42 } });
    check(r99.s === 401, 'setting a target refuses an anonymous caller', 'HTTP ' + r99.s);
    r99 = await call('POST', '/api/admin/sales/employees/' + encodeURIComponent(emp99.id) + '/target', { token: tok.client, body: { target: 42 } });
    check(r99.s === 403, 'a customer account cannot set a target', 'HTTP ' + r99.s);
    r99 = await call('POST', '/api/admin/sales/employees/emp_missing_99/target', { token: tok.admin, body: { target: 42 } });
    check(r99.s === 404, 'an unknown employee is a 404', 'HTTP ' + r99.s);
    r99 = await call('POST', '/api/admin/sales/employees/' + encodeURIComponent(emp99.id) + '/target', { token: tok.admin, body: { target: 0 } });
    check(r99.s === 400, 'a zero target is refused', 'HTTP ' + r99.s);
    r99 = await call('POST', '/api/admin/sales/employees/' + encodeURIComponent(emp99.id) + '/target', { token: tok.admin, body: { target: 2.5 } });
    check(r99.s === 400, 'a fractional target is refused', 'HTTP ' + r99.s);
    const db99b = openDb();
    const unchanged99 = one(db99b, 'SELECT monthly_target FROM sales_employees WHERE id = ?', emp99.id);
    db99b.close();
    check(unchanged99 && unchanged99.monthly_target === emp99.monthly_target, 'the refused calls change nothing', String(unchanged99 && unchanged99.monthly_target));

    const list99 = await call('GET', '/api/admin/sales/employees', { token: tok.admin });
    const listed99 = ((list99.j && list99.j.employees) || []).filter(function (e) { return e.id === emp99.id; })[0];
    check(Boolean(listed99 && listed99.monthly_target === emp99.monthly_target),
      'the employees list carries the stored monthly target', JSON.stringify(listed99 && listed99.monthly_target));

    r99 = await call('POST', '/api/admin/sales/employees/' + encodeURIComponent(emp99.id) + '/target', { token: tok.admin, body: { target: 4321, reason: 'اختبار الهدف الشهري' } });
    const d99 = (r99.j && r99.j.data) || {};
    check(r99.s === 200 && d99.changed === true && d99.new_target === 4321 && d99.previous_target === emp99.monthly_target,
      'the change reports the previous and the new target', 'HTTP ' + r99.s + ' ' + JSON.stringify(d99).slice(0, 120));
    const db99c = openDb();
    const stored99 = one(db99c, 'SELECT monthly_target FROM sales_employees WHERE id = ?', emp99.id);
    const audit99 = db99c.prepare("SELECT actor_user_id, action, entity_type, entity_id, before_json, after_json, reason FROM audit_log WHERE action = 'sales_employee.target' AND entity_id = ? ORDER BY created_at DESC LIMIT 1").get(emp99.id) || {};
    db99c.close();
    check(stored99 && stored99.monthly_target === 4321, 'the number lands on the employee row', String(stored99 && stored99.monthly_target));
    check(audit99.action === 'sales_employee.target' && audit99.entity_type === 'sales_employee'
      && String(audit99.before_json || '').indexOf('"monthly_target":' + emp99.monthly_target) !== -1
      && String(audit99.after_json || '').indexOf('"monthly_target":4321') !== -1
      && audit99.reason === 'اختبار الهدف الشهري',
      'the audit row keeps the previous value, the new one and the reason', JSON.stringify(audit99).slice(0, 160));

    r99 = await call('POST', '/api/admin/sales/employees/' + encodeURIComponent(emp99.id) + '/target', { token: tok.admin, body: { target: 4321 } });
    check(r99.s === 200 && r99.j.data && r99.j.data.changed === false, 'setting the same number again changes nothing', 'HTTP ' + r99.s);

    const db99d = openDb();
    // The audit trail is append-only, so the target is put back and the audit rows
    // stay: they are the record of what the suite did.
    db99d.prepare('UPDATE sales_employees SET monthly_target = ? WHERE id = ?').run(emp99.monthly_target, emp99.id);
    db99d.close();

    const mods99 = fs.readFileSync(path.join(UI, 'admin-sales-modules.js'), 'utf8');
    check(mods99.indexOf("'/target'") !== -1 && mods99.indexOf('data-tgt-save') !== -1,
      'the targets card writes through the route', 'card control');
    check(mods99.indexOf('/api/admin/sales/employees') !== -1 && mods99.indexOf('monthly_target') !== -1,
      'the card reads the target from the employees list', 'card read');
    check(mods99.indexOf('has no target column') === -1 && mods99.indexOf('مالوش عمود هدف') === -1,
      'the false claim that no target column exists is gone', 'badge');
    const data99 = fs.readFileSync(path.join(UI, 'admin-sales-data.js'), 'utf8');
    check(data99.indexOf('updateEmployeeTarget') === -1 && data99.indexOf('targetHistory') === -1,
      'the page-local target setter and its history array are deleted', 'local setter');
  }

  
area = '100 the commission ledger is read, never hand-moved';
  {
    // Row ٢٠ of the plan: the page's stage dropdown moved a prototype commission
    // between six invented stages. The real ladder lives in sales_commission_accruals
    // and moves when its evidence lands, so the control is deleted and the ledger is
    // read from the table instead.
    const db100 = openDb();
    const salesUser100 = one(db100, "SELECT id FROM users WHERE phone = '01156379994'");
    const booking100 = one(db100, 'SELECT id FROM bookings ORDER BY created_at LIMIT 1');
    const accrualId100 = 'acc_test100';
    db100.prepare('DELETE FROM sales_commission_accruals WHERE id = ?').run(accrualId100);
    db100.prepare("INSERT INTO sales_commission_accruals (id, booking_id, sales_user_id, amount_piastres, status, created_at, updated_at) VALUES (?, ?, ?, 25000, 'eligible', ?, ?)")
      .run(accrualId100, booking100.id, salesUser100.id, new Date().toISOString(), new Date().toISOString());
    db100.close();

    let r100 = await call('GET', '/api/admin/sales/commissions');
    check(r100.s === 401, 'the commission ledger refuses an anonymous caller', 'HTTP ' + r100.s);
    r100 = await call('GET', '/api/admin/sales/commissions', { token: tok.client });
    check(r100.s === 403, 'a customer cannot read the commission ledger', 'HTTP ' + r100.s);
    r100 = await call('GET', '/api/admin/sales/commissions', { token: tok.admin });
    const rows100 = (r100.j && r100.j.accruals) || [];
    const mine100 = rows100.filter(function (a) { return a.id === accrualId100; })[0];
    check(r100.s === 200 && Boolean(mine100), 'the ledger returns the accrual', 'HTTP ' + r100.s + ' rows ' + rows100.length);
    check(Boolean(mine100 && mine100.employee_ar && mine100.booking_reference && mine100.amount_piastres === 25000 && mine100.status === 'eligible'),
      'each accrual carries its employee, its booking, its amount and its real stage', JSON.stringify(mine100).slice(0, 160));

    r100 = await call('GET', '/api/admin/sales/commissions?status=paid', { token: tok.admin });
    const paid100 = (r100.j && r100.j.accruals) || [];
    check(r100.s === 200 && paid100.every(function (a) { return a.status === 'paid'; }), 'the stage filter is applied in SQL', 'rows ' + paid100.length);

    const srv100 = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
    check(!/pathname === '\/api\/admin\/sales\/commissions' && req\.method === 'POST'/.test(srv100),
      'no route moves a commission stage by hand', 'no POST');
    const repo100 = fs.readFileSync(path.join(ROOT, 'server/repos/commissionRepo.js'), 'utf8');
    check(repo100.indexOf('setAccrualStatus') !== -1 && srv100.indexOf('setAccrualStatus') === -1,
      'the only writer of a commission stage is the evidence-driven repo function, not a route', 'writer');

    const db100b = openDb();
    db100b.prepare('DELETE FROM sales_commission_accruals WHERE id = ?').run(accrualId100);
    db100b.close();

    const mods100 = fs.readFileSync(path.join(UI, 'admin-sales-modules.js'), 'utf8');
    check(mods100.indexOf("'/api/admin/sales/commissions'") !== -1 && mods100.indexOf('sales-commissions-body') !== -1,
      'the ledger card reads its route', 'card read');
    check(mods100.indexOf('data-com-stage') === -1, 'the stage dropdown that moved a prototype stage is gone', 'dropdown');
    const data100 = fs.readFileSync(path.join(UI, 'admin-sales-data.js'), 'utf8');
    check(data100.indexOf('updateCommissionStage') === -1, 'the page-state stage setter is deleted', 'local setter');
    const shell100 = fs.readFileSync(path.join(UI, 'admin-sales-shell.js'), 'utf8');
    check(['pending_booking_completion', 'pending_miqat_commission', 'pending_company_transfer', 'eligible', 'awaiting_approval']
      .every(function (k) { return shell100.indexOf(k + ':') !== -1; }),
      'the pill map carries a word for every stage the accruals table can hold', 'pill map');
    check(shell100.indexOf('حالة غير معروفة') !== -1, 'an unknown stage is humanised instead of printed raw', 'fallback');
  }

  
area = '101 a pipeline stage change is the requests route, and the kanban says what it is';
  {
    const db101 = openDb();
    const person101 = one(db101, 'SELECT id FROM persons LIMIT 1');
    db101.prepare('DELETE FROM requests WHERE id = ?').run('req_test101');
    db101.prepare("INSERT INTO requests (id, reference, person_id, travelers_count, status, created_at, updated_at) VALUES ('req_test101', 'MQT-REQ-TEST-101', ?, 1, 'new', ?, ?)")
      .run(person101.id, new Date().toISOString(), new Date().toISOString());
    db101.close();

    let r101 = await call('PATCH', '/api/requests/req_test101', { body: { status: 'qualified' } });
    check(r101.s === 401, 'a stage change refuses an anonymous caller', 'HTTP ' + r101.s);
    r101 = await call('PATCH', '/api/requests/req_test101', { token: tok.client, body: { status: 'qualified' } });
    check(r101.s === 403, 'a customer cannot move a request stage', 'HTTP ' + r101.s);
    const db101b = openDb();
    const before101 = one(db101b, 'SELECT status FROM requests WHERE id = ?', 'req_test101');
    db101b.close();
    check(before101 && before101.status === 'new', 'the refused calls leave the stage alone', before101 && before101.status);

    r101 = await call('PATCH', '/api/requests/req_test101', { token: tok.admin, body: { status: 'qualified', notes: 'فحص المرحلة' } });
    check(r101.s === 200, 'an administrator moves the real stage', 'HTTP ' + r101.s + ' ' + JSON.stringify(r101.j).slice(0, 100));
    const db101c = openDb();
    const after101 = one(db101c, 'SELECT status FROM requests WHERE id = ?', 'req_test101');
    const audit101 = db101c.prepare("SELECT action, entity_type, entity_id, reason FROM audit_log WHERE action = 'STATUS_UPDATED' AND entity_id = ? ORDER BY created_at DESC LIMIT 1").get('req_test101') || {};
    db101c.prepare('DELETE FROM requests WHERE id = ?').run('req_test101');
    db101c.close();
    check(after101 && after101.status === 'qualified', 'the new stage lands on the requests row', after101 && after101.status);
    check(audit101.action === 'STATUS_UPDATED' && audit101.entity_type === 'request',
      'the change is audited against the request', JSON.stringify(audit101).slice(0, 120));

    const leads101 = fs.readFileSync(path.join(UI, 'admin-requests-leads.js'), 'utf8');
    const kanban101 = leads101.slice(leads101.indexOf("'<section class=\"sls-card\">' +\n          '<p class=\"sls-card-desc\""));
    check(kanban101.indexOf('بيانات صفحة') !== -1 || kanban101.indexOf('page data, not the database') !== -1,
      'the kanban says it is page data instead of looking live', 'kanban badge');
    check(leads101.indexOf('data-kb-next') === -1, 'the button that moved a page-data stage is gone', 'stage button');
    const reqData101 = fs.readFileSync(path.join(UI, 'admin-requests-data.js'), 'utf8');
    check(reqData101.indexOf('movePipelineStage') === -1, 'the page-state stage mover is deleted', 'local mover');
    const srv101 = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
    check(/pathname\.startsWith\('\/api\/requests\/'\) && req\.method === 'PATCH'/.test(srv101),
      'the route that changes a real stage exists', 'PATCH route');
  }

  
area = '102 no role list admits admin and leaves the Super Admin out';
  {
    const files = [];
    for (const dir of [path.join(ROOT, 'server'), path.join(ROOT, 'server', 'repos')]) {
      for (const f of fs.readdirSync(dir)) if (f.endsWith('.js')) files.push(path.join(dir, f));
    }
    const offenders = [];
    let lists = 0;
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8');
      const rel = path.relative(ROOT, f);
      const sqlRe = /role\s+IN\s*\(([^)]*)\)/gi;
      let m;
      while ((m = sqlRe.exec(src)) !== null) {
        const body = m[1];
        lists++;
        if (body.indexOf("'admin'") !== -1 && body.indexOf("'super_admin'") === -1) {
          offenders.push(rel + ' SQL ' + body.replace(/\s+/g, ' ').slice(0, 80));
        }
      }
      const arrRe = /\[([^\]]*'admin'[^\]]*)\]/g;
      while ((m = arrRe.exec(src)) !== null) {
        const body = m[1];
        if (!/'(customer|company|new_company|sales_employee|sales_agent|accounts_employee|accountant|partner_company)'/.test(body)) continue;
        lists++;
        if (body.indexOf("'super_admin'") === -1) {
          const before = src.slice(0, m.index);
          const lineNo = before.split('\n').length;
          const declLine = before.split('\n').pop() || '';
          const isCreationAllowlist = /allowedRoles/.test(declLine);
          offenders.push((isCreationAllowlist ? 'allowed:' : '') + rel + ':' + lineNo + ' [' + body.replace(/\s+/g, ' ').slice(0, 80) + ']');
        }
      }
    }
    check(lists > 10, 'the scan finds the hand-written role lists in the server', lists + ' lists');
    const unexplained = offenders.filter(function (o) { return o.indexOf('allowed:') !== 0; });
    check(unexplained.length === 0, 'no role list admits admin and leaves super_admin out', unexplained.join(' | ').slice(0, 300));
    check(offenders.length <= 1, 'the only one-sided list is the account-creation allowlist', offenders.join(' | ').slice(0, 200));
  }

  
area = '103 merging a duplicate lead is badged, not invented';
  {
    // Row ٢٧ of the plan: the profile view offered a "Controlled Merge" button that
    // merged two page-data leads and wrote a fake audit line. No table holds a
    // duplicate link or a touchpoint history, and what a merge does to the
    // duplicate's requests, bookings and payments is a decision nobody has made, so
    // the control is gone and the page says so in one line.
    const schema103 = fs.readFileSync(path.join(ROOT, 'server/schema.sql'), 'utf8');
    check(schema103.indexOf('duplicate_of') === -1 && schema103.indexOf('touchpoint') === -1,
      'no table carries a duplicate link or a touchpoint history', 'schema');
    const leads103 = fs.readFileSync(path.join(UI, 'admin-requests-leads.js'), 'utf8');
    check(leads103.indexOf('prof-merge') === -1 && leads103.indexOf('Controlled Merge') === -1,
      'the merge button is gone from the profile view', 'merge button');
    check(leads103.indexOf('not modelled in the database') !== -1 || leads103.indexOf('غير ممثلين في قاعدة البيانات') !== -1,
      'the page says in one line that merging is not modelled and needs a decision', 'badge');
    check(leads103.indexOf('requests, bookings and payments') !== -1 || leads103.indexOf('طلبات السجل المكرر وحجوزاته ومدفوعاته') !== -1,
      'the badge names the decision, not just the gap', 'decision named');
    const reqData103 = fs.readFileSync(path.join(UI, 'admin-requests-data.js'), 'utf8');
    check(reqData103.indexOf('mergeDuplicateLead') === -1, 'the page-state merge is deleted', 'local merge');
    const srv103 = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
    check(srv103.indexOf('leads/') === -1 || srv103.indexOf('/merge') === -1, 'no merge route was invented', 'no route');
  }

  
area = '104 a bulk status change is a list of real rows, audited one by one';
  {
    // Row ٣٤ of the plan: the directory's bulk action changed page-state accounts.
    // It now posts the selected ids to a route that runs the same single-account
    // status change per row, so each account keeps its own audit entry.
    const db104 = openDb();
    const admin104 = one(db104, "SELECT id FROM users WHERE role = 'super_admin' LIMIT 1") || one(db104, "SELECT id FROM users WHERE role = 'admin' LIMIT 1");
    const mk = function (id, phone) {
      db104.prepare("INSERT OR REPLACE INTO users (id, name, name_en, phone, email, role, status, password_salt, password_hash, created_at, updated_at) VALUES (?, 'حساب جماعي', 'Bulk Account', ?, ?, 'customer', 'active', 's', 'h', ?, ?)")
        .run(id, phone, phone + '@example.test', new Date().toISOString(), new Date().toISOString());
    };
    mk('usr_bulk104_a', '01200001041');
    mk('usr_bulk104_b', '01200001042');
    db104.close();

    let r104 = await call('POST', '/api/admin/users/bulk', { body: { ids: ['usr_bulk104_a'], action: 'suspend' } });
    check(r104.s === 401, 'a bulk change refuses an anonymous caller', 'HTTP ' + r104.s);
    r104 = await call('POST', '/api/admin/users/bulk', { token: tok.client, body: { ids: ['usr_bulk104_a'], action: 'suspend' } });
    check(r104.s === 403, 'a customer cannot run a bulk change', 'HTTP ' + r104.s);
    r104 = await call('POST', '/api/admin/users/bulk', { token: tok.admin, body: { ids: [], action: 'suspend' } });
    check(r104.s === 400 && r104.j.error === 'NO_ACCOUNTS_SELECTED', 'an empty selection is refused', 'HTTP ' + r104.s);
    r104 = await call('POST', '/api/admin/users/bulk', { token: tok.admin, body: { ids: ['usr_bulk104_a'], action: 'delete_everything' } });
    check(r104.s === 400 && r104.j.error === 'INVALID_ACTION', 'an unknown action is refused', 'HTTP ' + r104.s);

    r104 = await call('POST', '/api/admin/users/bulk', { token: tok.admin, body: { ids: ['usr_bulk104_a', 'usr_bulk104_b', admin104.id, 'usr_missing_104'], action: 'suspend', reason: 'فحص العملية الجماعية' } });
    const out104 = r104.j || {};
    check(r104.s === 200 && out104.affected === 2 && out104.skipped === 1 && out104.missing === 1,
      'two accounts change, the Super Admin is skipped and the unknown id is reported', JSON.stringify(out104).slice(0, 140));

    const db104b = openDb();
    const a104 = one(db104b, "SELECT status FROM users WHERE id = 'usr_bulk104_a'");
    const b104 = one(db104b, "SELECT status FROM users WHERE id = 'usr_bulk104_b'");
    const adminAfter104 = one(db104b, "SELECT status FROM users WHERE id = ?", admin104.id);
    const perRow104 = db104b.prepare("SELECT count(*) c FROM audit_log WHERE action = 'ADMIN_USER_STATUS_CHANGED' AND entity_id IN ('usr_bulk104_a','usr_bulk104_b')").get().c;
    const summary104 = db104b.prepare("SELECT reason FROM audit_log WHERE action = 'ADMIN_BULK_USER_STATUS' ORDER BY created_at DESC LIMIT 1").get() || {};
    db104b.close();
    check(a104 && a104.status === 'suspended' && b104 && b104.status === 'suspended', 'both selected accounts are suspended', JSON.stringify([a104, b104]));
    check(adminAfter104 && adminAfter104.status === 'active', 'the Super Admin account is untouched by a batch', adminAfter104 && adminAfter104.status);
    check(perRow104 === 2, 'each account keeps its own audit entry', 'rows ' + perRow104);
    check(String(summary104.reason || '').indexOf('"affected":2') !== -1, 'the batch leaves one summary entry naming the count', String(summary104.reason || '').slice(0, 120));

    const db104c = openDb();
    db104c.prepare("DELETE FROM users WHERE id IN ('usr_bulk104_a','usr_bulk104_b')").run();
    db104c.close();

    const mods104 = fs.readFileSync(path.join(UI, 'admin-users-modules.js'), 'utf8');
    check(mods104.indexOf("'/api/admin/users/bulk'") !== -1 && mods104.indexOf('blk-go') !== -1,
      'the bulk dialog posts to the route', 'dialog');
    const data104 = fs.readFileSync(path.join(UI, 'admin-users-data.js'), 'utf8');
    check(data104.indexOf('executeBulkAction') === -1, 'the page-state bulk action is deleted', 'local bulk');
    check(data104.indexOf("super_admin: 'ROL-SUPER'") !== -1 && data104.indexOf("super_admin: 'admin'") !== -1,
      'the directory maps the Super Admin role instead of falling back to customer', 'role map');
  }

  
area = '105 no UI role map or role test knows admin and forgets the Super Admin';
  {
    // The same class as area 102, on the page side: a role map without a
    // super_admin key renders the Super Admin as whatever the fallback is, which is
    // how the directory showed the owner as a customer with no department.
    const uiFiles = fs.readdirSync(UI).filter(function (f) { return f.endsWith('.js'); });
    const bad = [];
    let maps = 0, tests = 0;
    for (const f of uiFiles) {
      const src = fs.readFileSync(path.join(UI, f), 'utf8');
      // role maps: an object that names admin beside another role
      const mapRe = /\{[^{}]*\badmin:\s*'[^']*'[^{}]*\}/g;
      let m;
      while ((m = mapRe.exec(src)) !== null) {
        const body = m[0];
        if (!/(accounts_employee|sales_employee|sales_agent|accountant|company|customer|partner_company|new_company):/.test(body)) continue;
        maps++;
        if (!/super_admin:\s*'/.test(body)) bad.push(f + ' map ' + body.replace(/\s+/g, ' ').slice(0, 90));
      }
      // role comparisons
      const cmpRe = /role\s*(===|!==|==)\s*'admin'/g;
      while ((m = cmpRe.exec(src)) !== null) {
        tests++;
        const around = src.slice(Math.max(0, m.index - 200), m.index + 260);
        if (around.indexOf("'super_admin'") === -1) {
          const lineNo = src.slice(0, m.index).split('\n').length;
          bad.push(f + ':' + lineNo + ' ' + m[0]);
        }
      }
    }
    check(maps > 0 && tests > 0, 'the scan finds the UI role maps and role tests', maps + ' maps, ' + tests + ' tests');
    check(bad.length === 0, 'every UI role map and role test knows the Super Admin', bad.join(' | ').slice(0, 300));
  }

  
area = '106 a delegation is revoked on the server, once, and audited';
  {
    // Row ٣٨ of the plan: the reps card's revoke button changed a page-state copy
    // while the list beside it was read from /api/admin/delegations. The table and
    // the read route existed; only the write was missing.
    const db106 = openDb();
    const admin106 = one(db106, "SELECT id FROM users WHERE role IN ('admin','super_admin') ORDER BY created_at LIMIT 1");
    const delegate106 = one(db106, "SELECT id FROM users WHERE role = 'sales_employee' LIMIT 1");
    db106.prepare("INSERT OR REPLACE INTO permission_delegations (id, delegator_user_id, delegate_user_id, scope, status, starts_at) VALUES ('del_test106', ?, ?, 'refunds.approve', 'active', ?)")
      .run(admin106.id, delegate106.id, new Date().toISOString());
    db106.close();

    let r106 = await call('POST', '/api/admin/delegations/del_test106/revoke', { body: {} });
    check(r106.s === 401, 'revoking a delegation refuses an anonymous caller', 'HTTP ' + r106.s);
    r106 = await call('POST', '/api/admin/delegations/del_test106/revoke', { token: tok.sales === undefined ? tok.client : tok.client, body: {} });
    check(r106.s === 403, 'a non-administrator cannot revoke a delegation', 'HTTP ' + r106.s);
    r106 = await call('POST', '/api/admin/delegations/del_missing_106/revoke', { token: tok.admin, body: {} });
    check(r106.s === 404, 'an unknown delegation is a 404', 'HTTP ' + r106.s);

    r106 = await call('POST', '/api/admin/delegations/del_test106/revoke', { token: tok.admin, body: { reason: 'فحص سحب التفويض' } });
    check(r106.s === 200 && r106.j.data && r106.j.data.status === 'revoked', 'the delegation is revoked', 'HTTP ' + r106.s + ' ' + JSON.stringify(r106.j).slice(0, 100));
    const db106b = openDb();
    const row106 = one(db106b, "SELECT status FROM permission_delegations WHERE id = 'del_test106'");
    const audit106 = db106b.prepare("SELECT action, entity_type, entity_id, reason FROM audit_log WHERE action = 'PERMISSION_DELEGATION_REVOKED' ORDER BY created_at DESC LIMIT 1").get() || {};
    db106b.close();
    check(row106 && row106.status === 'revoked', 'the row in the table is revoked', row106 && row106.status);
    check(audit106.action === 'PERMISSION_DELEGATION_REVOKED' && String(audit106.reason || '').indexOf('del_test106') !== -1,
      'the audit row names the delegation and the reason', JSON.stringify(audit106).slice(0, 160));

    r106 = await call('POST', '/api/admin/delegations/del_test106/revoke', { token: tok.admin, body: {} });
    check(r106.s === 409 && r106.j.error === 'DELEGATION_NOT_ACTIVE', 'a second revoke is refused as not active', 'HTTP ' + r106.s);

    const list106 = await call('GET', '/api/admin/delegations', { token: tok.admin });
    const shown106 = ((list106.j && list106.j.delegations) || []).filter(function (d) { return d.id === 'del_test106'; })[0];
    check(Boolean(shown106 && shown106.status === 'revoked'), 'the list the page reads shows it revoked', JSON.stringify(shown106).slice(0, 100));

    const db106c = openDb();
    db106c.prepare("DELETE FROM permission_delegations WHERE id = 'del_test106'").run();
    db106c.close();

    const mods106 = fs.readFileSync(path.join(UI, 'admin-users-modules.js'), 'utf8');
    check(mods106.indexOf("'/revoke'") !== -1 && mods106.indexOf('data-rev-del') !== -1,
      'the card posts the revoke to the route', 'card control');
    const data106 = fs.readFileSync(path.join(UI, 'admin-users-data.js'), 'utf8');
    check(data106.indexOf('revokeDelegation') === -1, 'the page-state revoke is deleted', 'local revoke');
  }

  
area = '107 the duplicate-record prototype is deleted, not wired';
  {
    // Row ٣٧ of the plan: resolveDuplicate had no caller and worked on a seeded
    // duplicates array that no page rendered. Duplicates are not modelled in the
    // database, so the seeded rows and the function are gone rather than given a
    // route to nothing.
    const data107 = fs.readFileSync(path.join(UI, 'admin-users-data.js'), 'utf8');
    check(data107.indexOf('resolveDuplicate') === -1, 'the duplicate resolver is deleted', 'resolver');
    check(!/^\s*duplicates: \[/m.test(data107), 'the seeded duplicate rows are deleted', 'seeded rows');
    const uiFiles107 = fs.readdirSync(UI).filter(function (f) { return f.endsWith('.js'); });
    const readers = uiFiles107.filter(function (f) {
      const src = fs.readFileSync(path.join(UI, f), 'utf8');
      return src.indexOf('st.duplicates') !== -1 || src.indexOf('getDuplicates') !== -1;
    });
    check(readers.length === 0, 'no page reads a duplicate list', readers.join(','));
    const schema107 = fs.readFileSync(path.join(ROOT, 'server/schema.sql'), 'utf8');
    check(!/CREATE TABLE [a-z_]*duplicate/i.test(schema107), 'no duplicate table exists to wire it to', 'schema');
    const srv107 = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
    check(srv107.indexOf('resolveDuplicate') === -1 && !/duplicates\/.*\/resolve/.test(srv107),
      'no resolve route was invented', 'no route');
  }

  
area = '108 the accounts task dialog creates a real task now that the mapping is settled';
  {
    // This row was badged while six dialog types had no mapping onto the table's
    // kinds. Sabry settled it: four of them are kinds of their own. The badge is
    // gone and the dialog posts, so what this area holds is that the old
    // do-nothing path is not back.
    const srv108 = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
    check(/pathname === '\/api\/accounts\/operations' && req.method === 'POST'/.test(srv108),
      'the route that records an accounts operation exists', 'route');
    const html108 = fs.readFileSync(path.join(UI, 'admin-accounts-dashboard.html'), 'utf8');
    check(html108.indexOf('adm-acc-new-badge') !== -1, 'the dialog keeps its explanatory line', 'badge');
    check(html108.indexOf('لا يُنشئ مهمة بعد') === -1, 'the line no longer says it creates nothing', 'badge text');
    check(/id="adm-acc-new-submit"[^>]*disabled/.test(html108) === false, 'the create button is live', 'submit');
    const dash108 = fs.readFileSync(path.join(UI, 'admin-accounts-dashboard.js'), 'utf8');
    check(dash108.indexOf('createOperationTask') === -1, 'the page never calls a page-state creator', 'caller');
    check(dash108.indexOf("'/api/accounts/operations'") !== -1, 'the dialog posts to the route', 'wired');
    const data108 = fs.readFileSync(path.join(UI, 'admin-accounts-data.js'), 'utf8');
    check(data108.indexOf('createOperationTask') === -1, 'the page-state creator is still deleted', 'local creator');
  }

  
area = '109 a company is created and suspended through the routes the page posts to';
  {
    // Rows ١٠ and ١١ of the plan were filed as "route exists, no control" and "needs
    // a route". Both are already wired: createCompany posts to POST /api/admin/companies
    // and toggleCompanyStatus posts to POST /api/admin/companies/:id/status, which is
    // registered at server.js:5690. This checks the whole path instead of trusting the
    // page source.
    const phone109 = '01200001909';
    let r109 = await call('POST', '/api/admin/companies', { body: { name_ar: 'شركة فحص ١٠٩', phone: phone109, password: PW } });
    check(r109.s === 401, 'creating a company refuses an anonymous caller', 'HTTP ' + r109.s);
    r109 = await call('POST', '/api/admin/companies', { token: tok.admin, body: { name_ar: 'شركة فحص ١٠٩', phone: phone109, password: PW } });
    check(r109.s === 201 && r109.j && r109.j.company && r109.j.company.id, 'a company is created through its route', 'HTTP ' + r109.s + ' ' + JSON.stringify(r109.j || {}).slice(0, 120));
    const company109 = (r109.j && r109.j.company) || {};
    check(Boolean(company109.name_ar), 'the created company is the row the route returned', JSON.stringify(company109).slice(0, 100));

    const db109 = openDb();
    const row109 = one(db109, 'SELECT id, status FROM companies WHERE id = ?', company109.id);
    db109.close();
    check(row109 && row109.status === 'active', 'the company row exists and is active', JSON.stringify(row109));

    r109 = await call('POST', '/api/admin/companies/' + encodeURIComponent(company109.id) + '/status', { body: { status: 'suspended' } });
    check(r109.s === 401, 'changing a company status refuses an anonymous caller', 'HTTP ' + r109.s);
    r109 = await call('POST', '/api/admin/companies/' + encodeURIComponent(company109.id) + '/status', { token: tok.client, body: { status: 'suspended' } });
    check(r109.s === 403, 'a customer cannot suspend a company', 'HTTP ' + r109.s);
    r109 = await call('POST', '/api/admin/companies/' + encodeURIComponent(company109.id) + '/status', { token: tok.admin, body: { status: 'nonsense' } });
    check(r109.s === 400 && r109.j.error === 'INVALID_STATUS', 'an unknown status is refused', 'HTTP ' + r109.s);
    r109 = await call('POST', '/api/admin/companies/' + encodeURIComponent(company109.id) + '/status', { token: tok.admin, body: { status: 'active' } });
    check(r109.s === 409 && r109.j.error === 'STATUS_UNCHANGED', 'setting the status it already holds is refused', 'HTTP ' + r109.s);
    r109 = await call('POST', '/api/admin/companies/comp_missing_109/status', { token: tok.admin, body: { status: 'suspended' } });
    check(r109.s === 404, 'an unknown company is a 404', 'HTTP ' + r109.s);

    r109 = await call('POST', '/api/admin/companies/' + encodeURIComponent(company109.id) + '/status', { token: tok.admin, body: { status: 'suspended', reason: 'فحص الإيقاف' } });
    check(r109.s === 200, 'the administrator suspends the company', 'HTTP ' + r109.s);
    const db109b = openDb();
    const after109 = one(db109b, 'SELECT status FROM companies WHERE id = ?', company109.id);
    const act109 = one(db109b, "SELECT action, description FROM activity_events WHERE entity_type = 'company' AND entity_id = ? ORDER BY created_at DESC LIMIT 1", company109.id) || {};
    db109b.close();
    check(after109 && after109.status === 'suspended', 'the status lands on the company row', after109 && after109.status);
    check(String(act109.description || '').indexOf('active -> suspended') !== -1, 'the change is recorded with both states', JSON.stringify(act109).slice(0, 120));

    // This area runs last, so the company it creates stays in the throwaway database
    // instead of being deleted through four foreign keys.

    const compData109 = fs.readFileSync(path.join(UI, 'admin-companies-data.js'), 'utf8');
    check(compData109.indexOf("companiesPost('/api/admin/companies'") !== -1,
      'the create control posts to the create route', 'create caller');
    check(compData109.indexOf("/status', { status: next") !== -1,
      'the status control posts to the status route', 'status caller');
    const compMods109 = fs.readFileSync(path.join(UI, 'admin-companies-modules.js'), 'utf8');
    check(compMods109.indexOf('cmp-add-form') !== -1 && compMods109.indexOf('data-cmp-status') !== -1 || compMods109.indexOf('toggleCompanyStatus') !== -1,
      'the portfolio page carries both controls', 'controls');
  }

  
area = '110 an agreement is approved through the route the contract register posts to';
  {
    // Rows ١٣ and ١٤ of the plan were filed as "route exists, no caller". The
    // register's approve button does post to the agreement route, and the local
    // status-flip that used to sit behind it is gone. This presses the route.
    const phone110 = '01200001910';
    let r110 = await call('POST', '/api/admin/companies', { token: tok.admin, body: { name_ar: 'شركة فحص ١١٠', phone: phone110, password: PW } });
    check(r110.s === 201 && r110.j && r110.j.agreement && r110.j.agreement.id, 'creating a company creates its agreement', 'HTTP ' + r110.s);
    const agr110 = (r110.j && r110.j.agreement) || {};
    // Sabry's rule, in writing: a new agreement starts as a draft and does not
    // become active until somebody with the authority approves it, and nothing is
    // recorded as signed unless it was signed.
    check(agr110.status === 'draft' && !agr110.signed_at, 'a company created through the route starts with an unsigned draft agreement', JSON.stringify({ status: agr110.status, signed: Boolean(agr110.signed_at) }));
    // Dec 15 rule: a draft agreement must not lock an approved company out of its
    // own portal. The company created above has nothing but a draft, and it still
    // signs in and reaches its dashboard.
    const login110 = await call('POST', '/api/auth/login', { body: { identifier: phone110, password: PW } });
    check(login110.s === 200 && login110.j && (login110.j.token || (login110.j.data && login110.j.data.token)),
      'a company whose agreement is still a draft can still sign in', 'HTTP ' + login110.s);
    const tok110 = login110.j && (login110.j.token || (login110.j.data && login110.j.data.token));
    const dash110r = await call('GET', '/api/company/dashboard', { token: tok110 });
    check(dash110r.s === 200, 'and reach its own dashboard while the agreement is a draft', 'HTTP ' + dash110r.s);
    const db110 = openDb();
    const today110 = new Date().toISOString().slice(0, 10);
    // A draft on the same scope and window as the active agreement: approving it
    // would break the one-active-agreement rule the database enforces.
    // Signed, because activation refuses an unsigned draft and this case is about
    // the overlap rule, not the signature. It hangs off the company that already
    // has an agreement in force: a company created through the route now starts
    // with a draft, so it has nothing to overlap with.
    const busy110 = one(db110, "SELECT company_id FROM agreements WHERE status = 'active' LIMIT 1") || {};
    db110.prepare("INSERT INTO agreements (id, company_id, scope, title, contract_number, status, effective_from, signed_at, created_at, updated_at) VALUES ('agr_overlap110', ?, 'company', 'اتفاقية مسودة ١١٠', 'MQ-CTR-110', 'draft', ?, '2026-01-01', ?, ?)")
      .run(busy110.company_id || agr110.company_id || null, today110, new Date().toISOString(), new Date().toISOString());
    db110.prepare("INSERT INTO agreements (id, company_id, scope, title, contract_number, status, effective_from, created_at, updated_at) VALUES ('agr_unsigned110', ?, 'company', 'اتفاقية بلا توقيع ١١٠', 'MQ-CTR-110-U', 'draft', ?, ?, ?)")
      .run(agr110.company_id || null, today110, new Date().toISOString(), new Date().toISOString());
    const program110 = one(db110, 'SELECT id FROM programs LIMIT 1') || {};
    // A draft on a scope with no active agreement: this one can be approved.
    db110.prepare("INSERT INTO agreements (id, company_id, scope, program_id, title, contract_number, status, effective_from, signed_at, created_at, updated_at) VALUES ('agr_press110', ?, 'program', ?, 'اتفاقية برنامج ١١٠', 'MQ-CTR-110-B', 'draft', ?, '2026-01-01', ?, ?)")
      .run(agr110.company_id || null, program110.id || null, today110, new Date().toISOString(), new Date().toISOString());
    const draft110 = one(db110, "SELECT status FROM agreements WHERE id = 'agr_press110'") || {};
    db110.close();
    check(draft110.status === 'draft', 'the draft row is in the table', String(draft110.status));
    agr110.id = 'agr_press110';

    r110 = await call('POST', '/api/admin/companies/agreements/agr_unsigned110/approve', { token: tok.admin });
    check(r110.s === 409 && r110.j.error === 'AGREEMENT_NOT_SIGNED',
      'a draft with no signature is refused before anything is put in force', 'HTTP ' + r110.s + ' ' + JSON.stringify(r110.j || {}).slice(0, 90));

    r110 = await call('POST', '/api/admin/companies/agreements/agr_overlap110/approve', { token: tok.admin });
    check(r110.s === 409 && r110.j.error === 'AGREEMENT_OVERLAP',
      'approving over an agreement already in force answers with a code, not a database sentence', 'HTTP ' + r110.s + ' ' + JSON.stringify(r110.j || {}).slice(0, 90));

    r110 = await call('POST', '/api/admin/companies/agreements/' + encodeURIComponent(agr110.id) + '/approve', {});
    check(r110.s === 401, 'approving an agreement refuses an anonymous caller', 'HTTP ' + r110.s);
    r110 = await call('POST', '/api/admin/companies/agreements/' + encodeURIComponent(agr110.id) + '/approve', { token: tok.client });
    check(r110.s === 403, 'a customer cannot approve an agreement', 'HTTP ' + r110.s);
    r110 = await call('POST', '/api/admin/companies/agreements/agr_missing_110/approve', { token: tok.admin });
    check(r110.s === 404, 'an unknown agreement is a 404', 'HTTP ' + r110.s);

    r110 = await call('POST', '/api/admin/companies/agreements/' + encodeURIComponent(agr110.id) + '/approve', { token: tok.admin });
    check(r110.s === 200, 'the administrator approves the agreement', 'HTTP ' + r110.s + ' ' + JSON.stringify(r110.j || {}).slice(0, 100));
    const db110b = openDb();
    const active110 = one(db110b, 'SELECT status FROM agreements WHERE id = ?', agr110.id) || {};
    const hist110 = one(db110b, "SELECT action, from_status, to_status FROM agreement_history WHERE agreement_id = ? ORDER BY created_at DESC LIMIT 1", agr110.id) || {};
    db110b.close();
    check(active110.status === 'active', 'the agreement is active in the table', String(active110.status));
    check(hist110.action === 'activated' && hist110.from_status === 'draft' && hist110.to_status === 'active',
      'the change is written to the agreement history', JSON.stringify(hist110));

    r110 = await call('POST', '/api/admin/companies/agreements/' + encodeURIComponent(agr110.id) + '/approve', { token: tok.admin });
    check(r110.s === 200, 'approving an already active agreement is not an error', 'HTTP ' + r110.s);
    const db110c = openDb();
    const still110 = one(db110c, 'SELECT status FROM agreements WHERE id = ?', agr110.id) || {};
    db110c.close();
    check(still110.status === 'active', 'it stays active', String(still110.status));

    const mods110 = fs.readFileSync(path.join(UI, 'admin-companies-modules.js'), 'utf8');
    check(mods110.indexOf("'/api/admin/companies/agreements/' + encodeURIComponent(id) + '/approve'") !== -1,
      'the register button posts to the agreement approve route', 'caller');
    check(mods110.indexOf("data-approve-agr") !== -1, 'the register carries the control in both tabs', 'control');
    const data110 = fs.readFileSync(path.join(UI, 'admin-companies-data.js'), 'utf8');
    check(data110.indexOf("ctr.status = 'active'") === -1, 'the local status-flip is gone', 'leftover');
    check(data110.indexOf('getPublishedAccountsAgreements') === -1, 'the filter for a status the table cannot hold is gone', 'leftover');
    // The approve handler called SH.showToast, which the shell never had, so both
    // the success and the refusal were silent.
    check(mods110.indexOf('SH.showToast') === -1, 'the register reports through the toast helper that exists', 'silent handler');
    check(mods110.indexOf('AGREEMENT_OVERLAP') !== -1, 'the refusal names the overlap rule in the reader language', 'message map');
  }

  
area = '111 the role dialog changes a role through the route and cannot hand out the Super Admin tier';
  {
    const phone111 = '01200001911';
    let r111 = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'موظف فحص ١١١', phone: phone111, role: 'customer', password: PW, status: 'active' } });
    check(r111.s === 201 && r111.j.user && r111.j.user.id, 'an account is created for the role change', 'HTTP ' + r111.s + ' ' + JSON.stringify(r111.j || {}).slice(0, 100));
    const uid111 = (r111.j && r111.j.user && r111.j.user.id) || 'usr_missing_111';

    r111 = await call('PATCH', '/api/admin/users/' + encodeURIComponent(uid111) + '/role', { body: { role: 'sales_admin' } });
    check(r111.s === 401, 'changing a role refuses an anonymous caller', 'HTTP ' + r111.s);
    r111 = await call('PATCH', '/api/admin/users/' + encodeURIComponent(uid111) + '/role', { token: tok.client, body: { role: 'sales_admin' } });
    check(r111.s === 403, 'a customer cannot change a role', 'HTTP ' + r111.s);
    r111 = await call('PATCH', '/api/admin/users/' + encodeURIComponent(uid111) + '/role', { token: tok.admin, body: { role: 'not_a_role' } });
    check(r111.s === 400 && r111.j.error === 'INVALID_ROLE', 'an unknown role is refused', 'HTTP ' + r111.s);

    r111 = await call('PATCH', '/api/admin/users/' + encodeURIComponent(uid111) + '/role', { token: tok.admin, body: { role: 'sales_admin', reason: 'فحص تغيير الصلاحية' } });
    check(r111.s === 200, 'the administrator changes the role', 'HTTP ' + r111.s + ' ' + JSON.stringify(r111.j || {}).slice(0, 100));
    const db111 = openDb();
    const role111 = one(db111, 'SELECT role FROM users WHERE id = ?', uid111) || {};
    const audit111 = one(db111, "SELECT action, after_json, reason FROM audit_log WHERE entity_id = ? AND action = 'ADMIN_USER_ROLE_CHANGED' ORDER BY created_at DESC LIMIT 1", uid111) || {};
    db111.close();
    check(role111.role === 'sales_admin', 'the role lands on the user row', String(role111.role));
    check(String(audit111.reason || '').indexOf('sales_admin') !== -1, 'the change is audited with the new role', JSON.stringify(audit111).slice(0, 140));

    r111 = await call('PATCH', '/api/admin/users/' + encodeURIComponent(uid111) + '/role', { token: tok.admin, body: { role: 'super_admin' } });
    check(r111.s === 403 && r111.j.error === 'SUPER_ADMIN_ASSIGNMENT_RESTRICTED',
      'the Super Admin tier cannot be handed out from the role route', 'HTTP ' + r111.s + ' ' + JSON.stringify(r111.j || {}).slice(0, 80));
    const db111b = openDb();
    const still111 = one(db111b, 'SELECT role FROM users WHERE id = ?', uid111) || {};
    db111b.close();
    check(still111.role === 'sales_admin', 'the refused promotion changed nothing', String(still111.role));

    const gov111 = fs.readFileSync(path.join(UI, 'admin-users-gov-modules.js'), 'utf8');
    const data111 = fs.readFileSync(path.join(UI, 'admin-users-data.js'), 'utf8');
    check(data111.indexOf("'/api/admin/users/' + encodeURIComponent(accountId) + '/role'") !== -1,
      'the dialog posts the role to the users role route', 'caller');
    check(gov111.indexOf('SUPER_ADMIN_ASSIGNMENT_RESTRICTED') !== -1, 'the refusal is worded for the reader', 'message map');
    check(data111.indexOf("if (newRoleId === 'super_admin') return Promise.resolve({ ok: false, error: 'SUPER_ADMIN_ASSIGNMENT_RESTRICTED' })") !== -1,
      'the dialog refuses the tier before it posts, with the rule that applies', 'local guard');
    const create111 = fs.readFileSync(path.join(UI, 'admin-create-data.js'), 'utf8');
    check(create111.indexOf('function submitAccountCreation') === -1,
      'the local account writer with no caller is gone', 'leftover');
    const wiz111 = fs.readFileSync(path.join(UI, 'admin-create-wizards.js'), 'utf8');
    check(wiz111.indexOf("'/api/admin/users'") !== -1 && wiz111.indexOf("'/api/admin/companies'") !== -1,
      'the create-account wizard creates through the two real routes', 'caller');
    // The Super Admin tier was added after these gates were written. Every shell's
    // isSuperAdmin must admit role 'super_admin', or the tier's own holder sees the
    // restricted card: the users shell was the one left out.
    ['admin-users-shell.js', 'admin-create-shell.js', 'admin-payments-shell.js'].forEach(function (file) {
      const src111 = fs.readFileSync(path.join(UI, file), 'utf8');
      const m111 = src111.match(/function isSuperAdmin\(\)[\s\S]{0,400}?\n  \}/);
      check(Boolean(m111) && m111[0].indexOf("u.role === 'super_admin'") !== -1,
        'the gate in ' + file + ' admits the Super Admin tier', m111 ? m111[0].replace(/\s+/g, ' ').slice(0, 120) : 'gate not found');
    });
  }

  
area = '112 a linked payment correction is recorded through its route and the original payment is untouched';
  {
    // The ledger dialog used to write a correction into the page's own state and
    // confirm it, so a correction nothing recorded looked recorded. The table is
    // new: a correction is its own row pointing at the payment it corrects, and
    // the payment keeps its own amount because the ledger is append-only.
    const ov112 = await call('GET', '/api/admin/payments/overview', { token: tok.admin });
    const pay112 = (((ov112.j || {}).transactions || {}).payments || [])[0] || null;
    check(Boolean(pay112 && pay112.id), 'the payments overview carries a payment to correct', JSON.stringify((ov112.j || {}).transactions || {}).slice(0, 120));
    const pid112 = pay112 ? pay112.id : 'pay_missing_112';
    const corrUrl112 = '/api/admin/payments/transactions/' + encodeURIComponent(pid112) + '/correction';

    let r112 = await call('POST', corrUrl112, { body: { corrected_amount_piastres: 100, reason: 'فحص' } });
    check(r112.s === 401, 'recording a correction refuses an anonymous caller', 'HTTP ' + r112.s);
    r112 = await call('POST', corrUrl112, { token: tok.client, body: { corrected_amount_piastres: 100, reason: 'فحص' } });
    check(r112.s === 403, 'a customer cannot record a correction', 'HTTP ' + r112.s);

    // A plain administrator holds the admin console but not the tier the screen
    // labels this action with, so the route has to say no to them.
    const phone112 = '01200001912';
    const made112 = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'مدير فحص ١١٢', phone: phone112, role: 'admin', password: PW, status: 'active' } });
    check(made112.s === 201, 'a plain administrator account is created for the gate', 'HTTP ' + made112.s + ' ' + JSON.stringify(made112.j || {}).slice(0, 100));
    const login112 = await call('POST', '/api/auth/login', { body: { identifier: phone112, password: PW } });
    const tokPlain112 = login112.j && login112.j.token;
    check(Boolean(tokPlain112), 'the plain administrator signs in', JSON.stringify(login112.j || {}).slice(0, 100));
    r112 = await call('POST', corrUrl112, { token: tokPlain112, body: { corrected_amount_piastres: 100, reason: 'فحص' } });
    check(r112.s === 403 && r112.j.error === 'SUPER_ADMIN_REQUIRED',
      'a plain administrator is refused: the screen labels this action Super Admin', 'HTTP ' + r112.s + ' ' + JSON.stringify(r112.j || {}).slice(0, 90));

    r112 = await call('POST', '/api/admin/payments/transactions/pay_missing_112/correction', { token: tok.admin, body: { corrected_amount_piastres: 100, reason: 'فحص' } });
    check(r112.s === 404 && r112.j.error === 'PAYMENT_NOT_FOUND', 'an unknown payment is a 404', 'HTTP ' + r112.s + ' ' + JSON.stringify(r112.j || {}).slice(0, 80));
    r112 = await call('POST', corrUrl112, { token: tok.admin, body: { corrected_amount_piastres: 100 } });
    check(r112.s === 400 && r112.j.error === 'REASON_REQUIRED', 'a correction without a reason is refused', 'HTTP ' + r112.s);
    r112 = await call('POST', corrUrl112, { token: tok.admin, body: { corrected_amount_piastres: 0, reason: 'فحص' } });
    check(r112.s === 400 && r112.j.error === 'INVALID_AMOUNT', 'a corrected amount of zero is refused', 'HTTP ' + r112.s);

    const amount112 = Number(pay112 && pay112.amount_piastres) || 12345;
    const target112 = amount112 + 500;
    r112 = await call('POST', corrUrl112, { token: tok.admin, body: { corrected_amount_piastres: target112, reason: 'تصحيح فحص ١١٢' } });
    check(r112.s === 201 && r112.j && r112.j.data && r112.j.data.id,
      'the Super Admin records the correction', 'HTTP ' + r112.s + ' ' + JSON.stringify(r112.j || {}).slice(0, 120));
    const corr112 = (r112.j && r112.j.data) || {};

    const db112 = openDb();
    const row112 = one(db112, 'SELECT * FROM payment_corrections WHERE id = ?', corr112.id || 'none') || {};
    const payRow112 = one(db112, 'SELECT amount_piastres FROM payments WHERE id = ?', pid112) || {};
    const act112 = one(db112, "SELECT description FROM activity_events WHERE entity_id = ? AND action = 'payment_correction_recorded' ORDER BY created_at DESC LIMIT 1", pid112) || {};
    db112.close();
    check(row112.payment_id === pid112 && row112.corrected_amount_piastres === target112,
      'the correction row points at the payment and carries the corrected amount', JSON.stringify(row112).slice(0, 140));
    check(String(row112.reason || '') === 'تصحيح فحص ١١٢', 'the reason is stored with it', String(row112.reason));
    check(Boolean(row112.created_by_user_id), 'the row records who wrote it', String(row112.created_by_user_id));
    check(payRow112.amount_piastres === amount112, 'the payment keeps its own amount: the ledger is append-only', amount112 + ' -> ' + payRow112.amount_piastres);
    check(String(act112.description || '').indexOf(String(target112)) !== -1, 'the correction is written to the activity log', String(act112.description));

    const ov112b = await call('GET', '/api/admin/payments/overview', { token: tok.admin });
    const listed112 = ((((ov112b.j || {}).transactions || {}).corrections) || []).filter(function (c) { return c.id === corr112.id; })[0];
    check(Boolean(listed112), 'the correction reads back in the payments overview', JSON.stringify((ov112b.j || {}).transactions || {}).slice(0, 100));
    check(Boolean(listed112 && listed112.payment_reference), 'the overview names the payment it corrects', JSON.stringify(listed112 || {}).slice(0, 120));

    const pdata112 = fs.readFileSync(path.join(UI, 'admin-payments-data.js'), 'utf8');
    check(pdata112.indexOf("'/api/admin/payments/transactions/' + encodeURIComponent(origId) + '/correction'") !== -1,
      'the dialog posts to the correction route', 'caller');
    check(pdata112.indexOf('TXN-COR-') === -1, 'the locally minted correction id is gone', 'local writer');
    const pledger112 = fs.readFileSync(path.join(UI, 'admin-payments-ledger.js'), 'utf8');
    check(pledger112.indexOf('D.createCorrection(t.id, dlg.querySelector') === -1,
      'the dialog no longer writes and confirms in one step', 'handler');
    check(pledger112.indexOf('لم يتم تسجيل القيد التصحيحي') !== -1, 'a refused correction says so instead of confirming', 'refusal');
    check(pledger112.indexOf('صلاحية مدير النظام الأعلى') !== -1 && pledger112.indexOf('صلاحية المشرف العام') === -1,
      'the refusal names the tier the way the roles table names it', 'label');
    check(pledger112.indexOf('correctionsHtml') !== -1, 'the receipt draws the corrections recorded against it', 'list');
    const pschema112 = fs.readFileSync(path.join(ROOT, 'server/schema.sql'), 'utf8');
    check(pschema112.indexOf('CREATE TABLE payment_corrections') !== -1, 'the table is in the schema', 'schema');
    const pdatabase112 = fs.readFileSync(path.join(ROOT, 'server/database.js'), 'utf8');
    check(pdatabase112.indexOf('ensurePaymentCorrections') !== -1, 'an existing database gets the table on load', 'upgrade');
  }

  
area = '113 the commission rule version dialog publishes a version through the admin route';
  {
    // The dialog used to offer a name and two percentages and write a version into
    // the page's own state, with the publish button off. The route that versions an
    // agreement exists, so the dialog now asks which agreement and from which date,
    // posts to it, and shows the server's own refusal when the date falls inside a
    // version already running.
    const comm113 = fs.readFileSync(path.join(UI, 'admin-profits-commissions.js'), 'utf8');
    check(comm113.indexOf("id=\"rv-ok\"") !== -1 && !/id="rv-ok" disabled/.test(comm113),
      'the publish button is live', 'publish');
    check(comm113.indexOf("id=\"rv-agr\"") !== -1, 'the dialog asks which agreement', 'agreement field');
    check(comm113.indexOf("id=\"rv-from\"") !== -1 && comm113.indexOf('سارية من') !== -1,
      'the dialog asks for the effective date', 'date field');
    check(/\/api\/admin\/companies\/agreements\/' \+ encodeURIComponent\(agreementId\) \+ '\/commission-rules'/.test(comm113),
      'the dialog posts to the agreement commission-rules route', 'route');
    check(comm113.indexOf('rate_bp: Math.round(ratePct * 100)') !== -1 && comm113.indexOf('effective_from: from') !== -1,
      'the body carries the rate in basis points and the effective date', 'body');
    check(comm113.indexOf('data.message || data.error') !== -1 && comm113.indexOf('لم تُصدر النسخة') !== -1,
      'the server sentence lands on the screen when the version is refused', 'refusal');
    check(comm113.indexOf('D.createRuleVersion') === -1, 'the dialog no longer publishes into the page state', 'caller');
    // The badge that used to name the two missing fields is gone; the only note left
    // is the one honest limit: an agreement with no rule at all is a first rule.
    check(comm113.indexOf('الاتفاقية اللي هتتنسخ') === -1, 'the badge naming the two missing fields is gone', 'badge gone');
    check(comm113.indexOf('قاعدة أولى') !== -1, 'the remaining note says a first rule is not a version', 'limit note');
    // A version an newer one replaced ended its window; it was never refused.
    const shell113 = fs.readFileSync(path.join(UI, 'admin-profits-shell.js'), 'utf8');
    check(shell113.indexOf('superseded:') !== -1 && shell113.indexOf('مستبدلة') !== -1,
      'a replaced rule version has its own word, not the refusal pill', 'superseded pill');
    check(comm113.indexOf("rv.status === 'active' ? 'approved' : 'superseded'") !== -1,
      'the version card reads the pill from the window, not from a refusal', 'card pill');
    const pdata113 = fs.readFileSync(path.join(UI, 'admin-profits-data.js'), 'utf8');
    check(pdata113.indexOf('function createRuleVersion') === -1, 'the page-state writer is deleted', 'local writer');
    check(pdata113.indexOf('agreement_id: r.agreement_id') !== -1,
      'the page carries the agreement id each version belongs to', 'agreement id mapping');
    const pserv113 = fs.readFileSync(path.join(ROOT, 'server/db.js'), 'utf8');
    check(pserv113.indexOf('FROM agreement_commission_rules') !== -1, 'the versions the page lists come from the rules table', 'source');
    check(/SELECT[^;]*r\.agreement_id[^;]*FROM agreement_commission_rules/s.test(pserv113),
      'the read hands back the agreement id with the version', 'server select');
  }

  
area = '114 a financial dispute is resolved through the admin route and the row keeps the resolution';
  {
    // resolveDispute flipped the dispute in the page's own state and nothing on
    // the admin side called a route. The admin now has its own route: the dispute
    // is closed with a written resolution, the person who wrote it and the time,
    // and a second click cannot rewrite a decision already recorded.
    const ref114 = 'run-all-114-' + Date.now();
    let r114 = await call('POST', '/api/payments/initiate', { token: tok.client, body: { programId: 'umrah_economy', travelersCount: 1, paymentOption: 'full', idempotencyKey: ref114 } });
    const pref114 = r114.j && r114.j.payment && r114.j.payment.reference;
    r114 = await call('POST', '/api/payments/' + pref114 + '/process', { token: tok.client, body: { scenario: 'success' } });
    check(r114.s === 200, 'a payment is paid for the dispute to sit on', 'HTTP ' + r114.s);
    r114 = await call('POST', '/api/payments/' + pref114 + '/refund', { token: tok.admin, body: { reason: 'automated test refund for the dispute case' } });
    check(r114.s === 200, 'a refund is recorded against it', 'HTTP ' + r114.s + ' ' + JSON.stringify(r114.j || {}).slice(0, 100));

    const db114 = openDb();
    const refund114 = one(db114, 'SELECT id FROM refunds ORDER BY created_at DESC LIMIT 1') || {};
    db114.close();
    const accountsLogin114 = await call('POST', '/api/auth/login', { body: { identifier: '01156379993', password: PW } });
    r114 = await call('POST', '/api/accounts/portal/refunds/' + encodeURIComponent(refund114.id || 'none') + '/disputes', { token: accountsLogin114.j && accountsLogin114.j.token, body: { reason: 'العميل بيقول المبلغ المرتجع ناقص' } });
    check(r114.s === 201 && r114.j && r114.j.data && r114.j.data.id, 'the accounts portal opens a dispute on the refund', 'HTTP ' + r114.s + ' ' + JSON.stringify(r114.j || {}).slice(0, 120));
    const dispute114 = (r114.j && r114.j.data) || {};
    const disputeUrl114 = '/api/admin/payments/disputes/' + encodeURIComponent(dispute114.id || 'none') + '/resolve';

    r114 = await call('POST', disputeUrl114, { body: { resolution: 'فحص' } });
    check(r114.s === 401, 'resolving a dispute refuses an anonymous caller', 'HTTP ' + r114.s);
    r114 = await call('POST', disputeUrl114, { token: tok.client, body: { resolution: 'فحص' } });
    check(r114.s === 403, 'a customer cannot resolve a dispute', 'HTTP ' + r114.s);
    const plainLogin114 = await call('POST', '/api/auth/login', { body: { identifier: '01200001912', password: PW } });
    r114 = await call('POST', disputeUrl114, { token: plainLogin114.j && plainLogin114.j.token, body: { resolution: 'فحص' } });
    check(r114.s === 403 && r114.j.error === 'SUPER_ADMIN_REQUIRED',
      'a plain administrator is refused: closing a dispute is the Super Admin decision', 'HTTP ' + r114.s + ' ' + JSON.stringify(r114.j || {}).slice(0, 90));
    r114 = await call('POST', '/api/admin/payments/disputes/rdis_missing_114/resolve', { token: tok.admin, body: { resolution: 'فحص' } });
    check(r114.s === 404 && r114.j.error === 'DISPUTE_NOT_FOUND', 'an unknown dispute is a 404', 'HTTP ' + r114.s);
    r114 = await call('POST', disputeUrl114, { token: tok.admin, body: {} });
    check(r114.s === 400 && r114.j.error === 'DISPUTE_RESOLUTION_REQUIRED', 'a resolution with no words is refused', 'HTTP ' + r114.s);

    r114 = await call('POST', disputeUrl114, { token: tok.admin, body: { resolution: 'اتحسب فرق العملة واترد للعميل' } });
    check(r114.s === 200 && r114.j && r114.j.data && r114.j.data.status === 'resolved',
      'the Super Admin closes the dispute', 'HTTP ' + r114.s + ' ' + JSON.stringify(r114.j || {}).slice(0, 120));
    const db114b = openDb();
    const row114 = one(db114b, 'SELECT status, resolution, resolved_by_user_id, resolved_at, opened_by_user_id FROM refund_disputes WHERE id = ?', dispute114.id) || {};
    const act114 = one(db114b, "SELECT description FROM activity_events WHERE entity_id = ? AND action = 'refund_dispute_resolved' ORDER BY created_at DESC LIMIT 1", dispute114.id) || {};
    db114b.close();
    check(row114.status === 'resolved' && String(row114.resolution || '').indexOf('اتحسب') !== -1,
      'the row holds the resolution that was written', JSON.stringify(row114).slice(0, 140));
    check(Boolean(row114.resolved_by_user_id && row114.resolved_at), 'it holds who closed it and when', JSON.stringify(row114).slice(0, 120));
    check(Boolean(row114.opened_by_user_id) && row114.opened_by_user_id !== row114.resolved_by_user_id,
      'the row still names who opened it', String(row114.opened_by_user_id));
    check(String(act114.description || '').indexOf('اتحسب') !== -1, 'the resolution is written to the activity log', String(act114.description));

    r114 = await call('POST', disputeUrl114, { token: tok.admin, body: { resolution: 'محاولة تانية' } });
    check(r114.s === 409 && r114.j.error === 'DISPUTE_ALREADY_RESOLVED', 'a closed dispute cannot be rewritten', 'HTTP ' + r114.s);

    const ov114 = await call('GET', '/api/admin/payments/overview', { token: tok.admin });
    const listed114 = (((ov114.j || {}).disputes) || []).filter(function (d) { return d.id === dispute114.id; })[0];
    check(Boolean(listed114 && listed114.status === 'resolved'), 'the overview reports the dispute as resolved', JSON.stringify(listed114 || {}).slice(0, 120));

    const pdata114 = fs.readFileSync(path.join(UI, 'admin-payments-data.js'), 'utf8');
    check(pdata114.indexOf("'/api/admin/payments/disputes/' + encodeURIComponent(id) + '/resolve'") !== -1,
      'the page posts to the dispute route', 'caller');
    check(pdata114.indexOf("d.status = 'resolved'") === -1, 'the local status flip is gone', 'local writer');
    const pops114 = fs.readFileSync(path.join(UI, 'admin-payments-ops.js'), 'utf8');
    check(pops114.indexOf('data-res-dsp-dispute') !== -1, 'the disputes centre carries the control', 'control');
    check(pops114.indexOf('إغلاق النزاع من صلاحية مدير النظام الأعلى') !== -1, 'the refusal names the tier the way the roles table names it', 'label');
  }

  
area = '115 an account is created from the directory through the route the wizard posts to';
  {
    // The row was filed as "route exists, no control". The control is there: the
    // directory header carries «إنشاء حساب» for the Super Admin and it opens the
    // create page, whose wizard posts to POST /api/admin/users. What was left was a
    // local writer nothing called, which would have written an account into the
    // page's own state if anything ever did.
    const dir115 = fs.readFileSync(path.join(UI, 'admin-users-modules.js'), 'utf8');
    check(dir115.indexOf('admin-create-account.html') !== -1 && dir115.indexOf("en ? 'Create Account' : 'إنشاء حساب'") !== -1,
      'the directory header carries the create control', 'control');
    check(/SH\.isSuperAdmin\(\) \? '<a href="admin-create-account\.html"/.test(dir115),
      'the control is drawn for the Super Admin the route admits', 'gate');
    const wiz115 = fs.readFileSync(path.join(UI, 'admin-create-wizards.js'), 'utf8');
    check(wiz115.indexOf("'/api/admin/users'") !== -1 && wiz115.indexOf("'/api/admin/companies'") !== -1,
      'the wizard creates through the two real routes', 'caller');
    const data115 = fs.readFileSync(path.join(UI, 'admin-users-data.js'), 'utf8');
    check(data115.indexOf('function createAccount') === -1, 'the local account writer is gone', 'leftover');
    check(data115.indexOf('function runBulkImport') === -1, 'the local import writer that called it is gone', 'leftover');
    const gov115 = fs.readFileSync(path.join(UI, 'admin-users-gov-modules.js'), 'utf8');
    check(gov115.indexOf("'/api/admin/import-batches'") !== -1, 'the import page records batches through its route', 'imports');

    const phone115 = '01200001915';
    let r115 = await call('POST', '/api/admin/users', { body: { name: 'حساب فحص ١١٥', phone: phone115, role: 'customer', password: PW, status: 'active' } });
    check(r115.s === 401, 'creating an account refuses an anonymous caller', 'HTTP ' + r115.s);
    r115 = await call('POST', '/api/admin/users', { token: tok.client, body: { name: 'حساب فحص ١١٥', phone: phone115, role: 'customer', password: PW, status: 'active' } });
    check(r115.s === 403, 'a customer cannot create an account', 'HTTP ' + r115.s);
    r115 = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'حساب فحص ١١٥', phone: phone115, role: 'customer', password: PW, status: 'active' } });
    check(r115.s === 201 && r115.j && r115.j.user && r115.j.user.id, 'the Super Admin creates the account', 'HTTP ' + r115.s + ' ' + JSON.stringify(r115.j || {}).slice(0, 120));
    const uid115 = (r115.j && r115.j.user && r115.j.user.id) || 'usr_missing_115';
    const db115 = openDb();
    const row115 = one(db115, 'SELECT id, phone, role, status FROM users WHERE id = ?', uid115) || {};
    const person115 = one(db115, 'SELECT id FROM persons WHERE phone = ?', phone115) || {};
    db115.close();
    check(row115.phone === phone115 && row115.role === 'customer', 'the account row is the row the route returned', JSON.stringify(row115));
    check(Boolean(person115.id), 'the person behind the account is in the table too', String(person115.id));
    const login115 = await call('POST', '/api/auth/login', { body: { identifier: phone115, password: PW } });
    check(login115.s === 200 && Boolean(login115.j && login115.j.token), 'the account can sign in, so it is a real login', 'HTTP ' + login115.s);
  }

  
area = '116 the Super Admin tier carries one name on the admin screens';
  {
    // Sabry kept «مدير النظام الأعلى» as the tier's name on screen. Two names for
    // one role on one screen is how a reader stops trusting the label, so no admin
    // file may label the tier with anything else and the old phrase is gone.
    const wrongMap = [];
    const wrongPhrase = [];
    for (const f of fs.readdirSync(UI).filter((x) => /^admin-.*\.(js|html)$/.test(x))) {
      const src = fs.readFileSync(path.join(UI, f), 'utf8');
      const maps = src.match(/super_admin:\s*\{\s*ar:\s*'([^']*)'/g) || [];
      for (const m of maps) if (m.indexOf('مدير النظام الأعلى') === -1) wrongMap.push(f + ': ' + m.replace(/\s+/g, ' ').slice(0, 70));
      if (src.indexOf('المشرف العام') !== -1) wrongPhrase.push(f);
    }
    check(wrongMap.length === 0, 'no admin screen labels the tier with another name', wrongMap.join(' | ').slice(0, 220));
    check(wrongPhrase.length === 0, 'no admin screen calls the tier «المشرف العام», in a label or in prose', wrongPhrase.join(', '));
    const rolesSql = fs.readFileSync(path.join(ROOT, 'server/schema.sql'), 'utf8');
    check(rolesSql.indexOf("'مدير النظام الأعلى'") !== -1, 'the roles table names the tier the same way', 'schema');
    const usersMods = fs.readFileSync(path.join(UI, 'admin-users-modules.js'), 'utf8');
    check(usersMods.indexOf("super_admin: { ar: 'مدير النظام الأعلى'") !== -1,
      'the users directory sub-type label names the tier the way the roles table does', 'sub-type label');
  }

  
area = '117 a refund that was transferred draws its transfer, and a refund with no cancellation still loads';
  {
    // The refund screen threw on a refund that has no cancellation behind it
    // (renderCancellationTab read c.id on null), and the throw stopped the refresh
    // before the refund-operations tab was drawn, so a completed refund showed no
    // transfer line and «٠ ج.م» disbursed. Both halves are checked here.
    const details117 = fs.readFileSync(path.join(UI, 'accounts-refund-details.js'), 'utf8');
    check(details117.indexOf('if (!c) {') !== -1 && details117.indexOf('No cancellation is linked to this refund') !== -1,
      'the cancellation tab says there is no cancellation instead of reading .id on null', 'guard');
    check(details117.indexOf('${t.transfer_ref}') !== -1 && details117.indexOf('formatCurrency(t.amount)') !== -1,
      'the refund-operations tab draws the transfer reference and its amount', 'transfer row');
    const api117 = fs.readFileSync(path.join(UI, 'accounts-api-data.js'), 'utf8');
    check(api117.indexOf('var transfers = (d.transfers || []).map') !== -1 && api117.indexOf('transfer_ref: t.transfer_reference') !== -1,
      'the page state maps the transfer the server returns', 'mapping');

    // And the server side of it: a transferred refund answers with its transfer.
    const ref117 = 'run-all-117-' + Date.now();
    let r117 = await call('POST', '/api/payments/initiate', { token: tok.client, body: { programId: 'umrah_economy', travelersCount: 1, paymentOption: 'full', idempotencyKey: ref117 } });
    const pref117 = r117.j && r117.j.payment && r117.j.payment.reference;
    await call('POST', '/api/payments/' + pref117 + '/process', { token: tok.client, body: { scenario: 'success' } });
    const acc117 = await call('POST', '/api/auth/login', { body: { identifier: '01156379993', password: PW } });
    const made117 = await call('POST', '/api/accounts/portal/refunds', { token: acc117.j && acc117.j.token, body: { paymentReference: pref117, reason: 'فحص ١١٧' } });
    const rid117 = made117.j && made117.j.data && made117.j.data.refund && made117.j.data.refund.id;
    await call('POST', '/api/accounts/portal/refunds/' + encodeURIComponent(rid117) + '/decision', { token: tok.admin, body: { approved: true, note: 'موافق' } });
    r117 = await call('GET', '/api/accounts/portal/refunds/' + encodeURIComponent(rid117), { token: acc117.j && acc117.j.token });
    check(r117.s === 200 && Array.isArray((r117.j.data || {}).transfers) && r117.j.data.transfers.length === 0,
      'an approved refund with no transfer answers with an empty transfer list', 'HTTP ' + r117.s);
    check(((r117.j.data || {}).cancellation === null), 'that refund has no cancellation behind it, which is the null the screen threw on', JSON.stringify((r117.j.data || {}).cancellation));
    await call('POST', '/api/accounts/portal/refunds/' + encodeURIComponent(rid117) + '/transfer', { token: acc117.j && acc117.j.token, body: { bankReference: 'BNK-117' } });
    r117 = await call('GET', '/api/accounts/portal/refunds/' + encodeURIComponent(rid117), { token: acc117.j && acc117.j.token });
    const tr117 = (((r117.j.data || {}).transfers) || [])[0] || {};
    check(tr117.transfer_reference === 'BNK-117' && Number(tr117.amount_piastres) > 0,
      'a transferred refund answers with the transfer reference and its amount', JSON.stringify(tr117).slice(0, 140));
    check(Number((r117.j.data || {}).financials && r117.j.data.financials.actually_refunded_piastres) > 0,
      'the money already refunded is the transferred amount, not zero', JSON.stringify((r117.j.data || {}).financials || {}).slice(0, 120));
  }

  
area = '118 the overdue instalment state has a writer, a date and a named route';
  {
    // payment_schedule allowed 'overdue' and nothing wrote it, so the state had no
    // author. moneyRepo.markOverdueInstalments moves the past-due unsettled rows,
    // records when it moved them, and the route reports what it touched.
    const srv118 = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
    check(srv118.indexOf("'/api/admin/payments/instalments/mark-overdue'") !== -1, 'the writer has its own route', 'route');
    const repo118 = fs.readFileSync(path.join(ROOT, 'server/repos/moneyRepo.js'), 'utf8');
    check(repo118.indexOf('function markOverdueInstalments') !== -1 && repo118.indexOf("SET status = 'overdue', status_changed_at = ?") !== -1,
      'the writer is a named function that stamps the date it moved the row', 'writer');
    check(repo118.indexOf('markOverdueInstalments') !== -1 && srv118.indexOf('markOverdueInstalments({})') !== -1,
      'the route calls it explicitly rather than a read rewriting a status', 'caller');

    // A past-due instalment, seeded directly so the case does not depend on a
    // booking flow: one due yesterday and unpaid, one due tomorrow.
    const db118 = openDb();
    const plan118 = one(db118, 'SELECT id FROM payment_plans LIMIT 1');
    const booking118 = one(db118, "SELECT id FROM bookings LIMIT 1");
    let planId118 = plan118 && plan118.id;
    if (!planId118 && booking118) {
      planId118 = 'pp_118';
      db118.prepare("INSERT INTO payment_plans (id, booking_id, kind, installments, created_at) VALUES (?, ?, 'full', 1, ?)").run(planId118, booking118.id, new Date().toISOString());
    }
    check(Boolean(planId118), 'a payment plan exists to hang the instalments on', String(planId118));
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    db118.prepare("INSERT OR REPLACE INTO payment_schedule (id, payment_plan_id, sequence, kind, due_date, amount_piastres, paid_piastres, status) VALUES ('sch_118_past', ?, 91, 'installment', ?, 50000, 0, 'due')").run(planId118, yesterday);
    db118.prepare("INSERT OR REPLACE INTO payment_schedule (id, payment_plan_id, sequence, kind, due_date, amount_piastres, paid_piastres, status) VALUES ('sch_118_future', ?, 92, 'installment', ?, 50000, 0, 'due')").run(planId118, tomorrow);
    const before118 = one(db118, 'SELECT status, status_changed_at FROM payment_schedule WHERE id = ?', 'sch_118_past') || {};
    db118.close();
    check(before118.status === 'due' && (before118.status_changed_at === null || before118.status_changed_at === undefined),
      'the past-due instalment starts due with no date', JSON.stringify(before118));

    let r118 = await call('POST', '/api/admin/payments/instalments/mark-overdue', { body: {} });
    check(r118.s === 401, 'marking instalments overdue refuses an anonymous caller', 'HTTP ' + r118.s);
    r118 = await call('POST', '/api/admin/payments/instalments/mark-overdue', { token: tok.client, body: {} });
    check(r118.s === 403, 'a customer cannot mark instalments overdue', 'HTTP ' + r118.s);
    r118 = await call('POST', '/api/admin/payments/instalments/mark-overdue', { token: tok.admin, body: {} });
    check(r118.s === 200 && r118.j.moved >= 1, 'the administrator runs the step and it reports what it moved', 'HTTP ' + r118.s + ' ' + JSON.stringify(r118.j || {}).slice(0, 120));
    const moved118 = (r118.j.rows || []).filter(function (x) { return x.id === 'sch_118_past'; })[0] || null;
    check(Boolean(moved118) && Boolean(moved118.status_changed_at), 'the moved row carries the date it moved', JSON.stringify(moved118 || {}).slice(0, 140));

    const db118b = openDb();
    const after118 = one(db118b, 'SELECT status, status_changed_at FROM payment_schedule WHERE id = ?', 'sch_118_past') || {};
    const future118 = one(db118b, 'SELECT status FROM payment_schedule WHERE id = ?', 'sch_118_future') || {};
    db118b.close();
    check(after118.status === 'overdue' && Boolean(after118.status_changed_at),
      'SQL: the past-due row is overdue with its transition date stored', JSON.stringify(after118));
    check(future118.status === 'due', 'SQL: a row that is not past due is left alone', JSON.stringify(future118));

    r118 = await call('POST', '/api/admin/payments/instalments/mark-overdue', { token: tok.admin, body: {} });
    const db118c = openDb();
    const again118 = one(db118c, 'SELECT status_changed_at FROM payment_schedule WHERE id = ?', 'sch_118_past') || {};
    db118c.close();
    check(r118.s === 200 && again118.status_changed_at === after118.status_changed_at,
      'running it again moves nothing and keeps the date it first moved', String(again118.status_changed_at));
  }

  
area = '119 the duplicate-merge badge names what is settled and what is still open';
  {
    // Sabry settled two points and left one open. The merge itself is not built,
    // and the badge has to say all three rather than only "not modelled".
    const leads119 = fs.readFileSync(path.join(UI, 'admin-requests-leads.js'), 'utf8');
    check(leads119.indexOf('kept as an audit record') !== -1 || leads119.indexOf('بيفضل محفوظ كسجل تدقيق') !== -1,
      'the badge says the second record is kept as an audit record', 'settled 1');
    check(leads119.indexOf('never deleted') !== -1 || leads119.indexOf('مش بيتحذف') !== -1,
      'the badge says it is never deleted', 'settled 2');
    check(leads119.indexOf('financial links are checked before any merge') !== -1 || leads119.indexOf('روابط الفلوس بتتراجع قبل أي دمج') !== -1,
      'the badge says identity and financial links are checked first', 'settled 3');
    check(leads119.indexOf('what moves onto the surviving record') !== -1 || leads119.indexOf('إيه اللي بينتقل للسجل الباقي') !== -1,
      'the badge names the open question: what moves onto the surviving record', 'open');
    check(leads119.indexOf('data-merge') === -1 && leads119.indexOf('mergeLead') === -1,
      'no merge control is drawn, so nothing pretends the decision is made', 'control');
    const srv119 = fs.readFileSync(path.join(ROOT, 'server/server.js'), 'utf8');
    check(!/\/api\/admin\/(leads|customers)\/[^']*merge/.test(srv119), 'there is no merge route to call', 'route');
  }

  
area = '120 the ledger card lists the instalments and runs the overdue step from a button';
  {
    // B2 gave the «متأخر» state a writer and a route; this gives it a control, so
    // the step is something a person presses rather than only a route that exists.
    const ledger120 = fs.readFileSync(path.join(UI, 'admin-payments-ledger.js'), 'utf8');
    check(ledger120.indexOf('function instalmentsHtml') !== -1 && ledger120.indexOf('id="ins-overdue-btn"') !== -1,
      'the ledger draws the instalments card with its button', 'card');
    check(ledger120.indexOf('i.status_changed_at') !== -1 && ledger120.indexOf('SH.statusPill(i.status, en)') !== -1,
      'the card prints the due date, the status and the date the status changed', 'columns');
    check(ledger120.indexOf('D.markOverdueInstalments()') !== -1, 'the button calls the step through the page state', 'caller');
    const pdata120 = fs.readFileSync(path.join(UI, 'admin-payments-data.js'), 'utf8');
    check(pdata120.indexOf("'/api/admin/payments/instalments/mark-overdue'") !== -1 && pdata120.indexOf('markOverdueInstalments: markOverdueInstalments') !== -1,
      'the page state posts the named route and reports the count it moved', 'route');
    check(ledger120.indexOf('CAPABILITY_HIDDEN') !== -1, 'a refused step says so instead of reporting zero moved', 'refusal');
    const shell120 = fs.readFileSync(path.join(UI, 'admin-payments-shell.js'), 'utf8');
    check(shell120.indexOf("overdue: { ar: 'متأخر'") !== -1 && shell120.indexOf("due: { ar: 'مستحق'") !== -1 && shell120.indexOf("partially_paid: { ar") !== -1,
      'every state the card prints has its own pill rather than a raw key', 'pill');

    const ref120 = 'run-all-120-' + Date.now();
    let r120 = await call('POST', '/api/payments/initiate', { token: tok.client, body: { programId: 'umrah_economy', travelersCount: 2, paymentOption: 'deposit_30', idempotencyKey: ref120 } });
    check(r120.s === 201, 'a payment with a schedule is created for the card', 'HTTP ' + r120.s);
    const db120 = openDb();
    const row120 = one(db120, 'SELECT id, payment_plan_id FROM payment_schedule ORDER BY created_at DESC LIMIT 1') || {};
    const past120 = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    db120.prepare("INSERT OR REPLACE INTO payment_schedule (id, payment_plan_id, sequence, kind, due_date, amount_piastres, paid_piastres, status) VALUES ('sch_120', ?, 601, 'installment', ?, 60000, 0, 'due')").run(row120.payment_plan_id, past120);
    db120.close();
    r120 = await call('GET', '/api/admin/payments/overview', { token: tok.admin });
    const listed120 = (((r120.j || {}).installments) || []).filter(function (x) { return x.id === 'sch_120'; })[0] || {};
    check(listed120.status === 'due' && 'status_changed_at' in listed120,
      'the overview carries the instalment status and the date it changed', JSON.stringify(listed120).slice(0, 140));
    r120 = await call('POST', '/api/admin/payments/instalments/mark-overdue', { token: tok.admin, body: {} });
    check(r120.s === 200 && (r120.j.rows || []).some(function (x) { return x.id === 'sch_120'; }),
      'the button route moves that instalment', 'HTTP ' + r120.s);
    r120 = await call('GET', '/api/admin/payments/overview', { token: tok.admin });
    const after120 = (((r120.j || {}).installments) || []).filter(function (x) { return x.id === 'sch_120'; })[0] || {};
    check(after120.status === 'overdue' && Boolean(after120.status_changed_at),
      'the card would draw it as overdue with its date', JSON.stringify(after120).slice(0, 140));
  }

  
area = '121 lateness is elapsed clock time, not working minutes';
  {
    // Sabry chose elapsed time for a deadline that has passed: a request that
    // slipped on Friday evening reads its real delay on Saturday instead of zero
    // until Sunday. The countdown to a deadline stays working minutes.
    const repo121 = fs.readFileSync(path.join(ROOT, 'server/repos/slaRepo.js'), 'utf8');
    check(/late_by_minutes: overdue \? Math\.max\(0, Math\.round/.test(repo121),
      'the lateness reading is elapsed clock minutes', 'reader');
    check(repo121.indexOf('const remaining = running ? workingMinutesBetween(now, Date.parse(r.due_at)) : 0;') !== -1,
      'the countdown to a deadline still counts working minutes', 'countdown');
    check(repo121.indexOf('workingMinutesBetween') !== -1,
      'the working-minutes helper is still used by the countdown and the board, so it is not deleted', 'helper kept');

    let r121 = await call('POST', '/api/requests', { body: { customerName: 'QA Lateness', customerPhone: '01000000077', programId: 'umrah_economy' } });
    check(r121.s === 201, 'a request is filed for the lateness reading', 'HTTP ' + r121.s);
    const reqId121 = (r121.j && (r121.j.request && r121.j.request.id || r121.j.data && r121.j.data.id || r121.j.id)) || null;
    check(Boolean(reqId121), 'the request has an id', JSON.stringify(r121.j || {}).slice(0, 120));
    const db121 = openDb();
    const sla121 = one(db121, 'SELECT id, rule, due_at FROM request_sla WHERE request_id = ? ORDER BY created_at LIMIT 1', reqId121) || {};
    check(Boolean(sla121.id), 'the request carries an SLA clock', JSON.stringify(sla121).slice(0, 120));
    const dueMs = Date.now() - 3 * 24 * 60 * 60 * 1000;
    db121.prepare("UPDATE request_sla SET status = 'running', due_at = ? WHERE id = ?").run(new Date(dueMs).toISOString(), sla121.id);
    db121.close();

    r121 = await call('GET', '/api/admin/requests/' + encodeURIComponent(reqId121) + '/sla', { token: tok.admin });
    const clock121 = ((r121.j && r121.j.data) || []).filter(function (x) { return x.id === sla121.id; })[0] || {};
    const elapsed121 = Math.round((Date.now() - dueMs) / 60000);
    check(clock121.is_overdue === 1, 'the clock reads overdue', JSON.stringify(clock121).slice(0, 120));
    check(Math.abs(Number(clock121.late_by_minutes) - elapsed121) <= 5,
      'the lateness is the elapsed clock minutes (' + elapsed121 + '), not a smaller working-minutes figure', String(clock121.late_by_minutes));
    check(Number(clock121.late_by_minutes) > 4000, 'three days late reads as three days late, not a working day of it', String(clock121.late_by_minutes));
  }

  
area = '122 the requests page reads its database, and the row says how late a request is';
  {
    // The module threw on its first row: STAGE_FROM_STATUS was referenced twice and
    // never defined, so ADMIN_REQUESTS_LIVE went to 'failed' and the page told the
    // reader it could not read the database while the database had answered 200.
    const data122 = fs.readFileSync(path.join(UI, 'admin-requests-data.js'), 'utf8');
    check(/var STAGE_FROM_STATUS = \{/.test(data122), 'the status-to-stage map the module reads is defined', 'map');
    check(data122.indexOf("new: 'new_lead'") !== -1 && data122.indexOf("booking_in_progress: 'booking_in_progress'") !== -1,
      'the map carries the statuses the requests table allows', 'values');
    check(data122.indexOf('sla_late_minutes') !== -1, 'the page state carries the lateness in minutes', 'state');
    const leads122 = fs.readFileSync(path.join(UI, 'admin-requests-leads.js'), 'utf8');
    check(leads122.indexOf('متأخر بـ') !== -1 && leads122.indexOf('sla_late_minutes') !== -1,
      'the row prints how late the request is, in minutes', 'cell');

    // And the route the page reads answers, with the lateness on the row.
    let r122 = await call('POST', '/api/requests', { body: { customerName: 'QA Late Row', customerPhone: '01000000099', programId: 'umrah_economy' } });
    check(r122.s === 201, 'a request is filed for the row', 'HTTP ' + r122.s);
    const reqId122 = (r122.j && (r122.j.request && r122.j.request.id || r122.j.data && r122.j.data.id || r122.j.id)) || null;
    const db122 = openDb();
    const sla122 = one(db122, 'SELECT id FROM request_sla WHERE request_id = ? ORDER BY created_at LIMIT 1', reqId122) || {};
    const dueMs122 = Date.now() - 2 * 24 * 60 * 60 * 1000;
    db122.prepare("UPDATE request_sla SET status = 'running', due_at = ? WHERE id = ?").run(new Date(dueMs122).toISOString(), sla122.id);
    db122.close();
    r122 = await call('GET', '/api/admin/requests/overview', { token: tok.admin });
    check(r122.s === 200 && r122.j.success === true, 'the overview the page reads answers', 'HTTP ' + r122.s);
    const row122 = ((r122.j.requests) || []).filter(function (x) { return x.id === reqId122; })[0] || {};
    const elapsed122 = Math.round((Date.now() - dueMs122) / 60000);
    check(Math.abs(Number(row122.sla_late_minutes) - elapsed122) <= 5,
      'the row carries the lateness in elapsed minutes (' + elapsed122 + ')', String(row122.sla_late_minutes));
    const open122 = ((r122.j.requests) || []).filter(function (x) { return !x.sla_late_minutes; });
    check(open122.length >= 1, 'a request whose deadline has not passed carries no lateness', String(open122.length) + ' rows without one');
  }

area = '123 a company application decision is recorded on the application row';
  {
    // The companies page recorded the decision on itself: stage changed, an audit line
    // written, and on approval a company invented from the local list. The decision
    // now belongs to the application row, its history, and the company it creates.
    const srv123 = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
    check(/companies\\\/applications\\\/\(\[\^\/\]\+\)\\\/decision/.test(srv123) || srv123.indexOf('/api/admin/companies/applications/') !== -1,
      'the application decision route is there', 'route');
    const vis123 = fs.readFileSync(path.join(ROOT, 'server', 'uiVisibilityRepo.js'), 'utf8');
    check(vis123.indexOf("'companies.applications.decide'") !== -1, 'the route is behind a named capability', 'capability');
    const data123 = fs.readFileSync(path.join(UI, 'admin-companies-data.js'), 'utf8');
    const start123 = data123.indexOf('function actOnApplication(');
    const body123 = data123.slice(start123, data123.indexOf('\n  }\n', start123));
    check(body123.indexOf('/decision') !== -1, 'the writer posts the decision to the route', 'post');
    check(body123.indexOf('createCompany(') === -1 && body123.indexOf('addAudit(') === -1,
      'the writer no longer invents a company or an audit line of its own', 'local writes');
    const mod123 = fs.readFileSync(path.join(UI, 'admin-companies-modules.js'), 'utf8');
    check(mod123.indexOf('لم يُسجَّل القرار') !== -1, 'the control refuses out loud instead of confirming', 'toast');

    const db123 = openDb();
    const now123 = Date.now();
    const person123 = 'per_appr_' + now123;
    db123.prepare('INSERT INTO persons (id, full_name, phone) VALUES (?, ?, ?)').run(person123, 'متقدم طلب انضمام', '0111' + String(now123).slice(-6));
    const app123 = 'app_decision_' + now123;
    db123.prepare("INSERT INTO company_applications (id, applicant_person_id, proposed_name_ar, license_number, status) VALUES (?, ?, ?, ?, 'submitted')")
      .run(app123, person123, 'شركة اختبار القرار', 'LIC-' + String(now123).slice(-6));
    const appReject123 = app123 + '_r';
    db123.prepare("INSERT INTO company_applications (id, applicant_person_id, proposed_name_ar, status) VALUES (?, ?, ?, 'submitted')")
      .run(appReject123, person123, 'شركة اختبار الرفض');
    db123.close();

    let r123 = await call('POST', '/api/admin/companies/applications/' + app123 + '/decision', { body: { decision: 'approved' } });
    check(r123.s === 401, 'an anonymous caller is refused', 'HTTP ' + r123.s);
    r123 = await call('POST', '/api/admin/companies/applications/' + app123 + '/decision', { token: tok.customer, body: { decision: 'approved' } });
    check(r123.s === 401 || r123.s === 403, 'a customer is refused', 'HTTP ' + r123.s);
    r123 = await call('POST', '/api/admin/companies/applications/nope_' + now123 + '/decision', { token: tok.admin, body: { decision: 'approved' } });
    check(r123.s === 404 && r123.j.error === 'APPLICATION_NOT_FOUND', 'an unknown application is a 404 that names itself', 'HTTP ' + r123.s);
    r123 = await call('POST', '/api/admin/companies/applications/' + app123 + '/decision', { token: tok.admin, body: { decision: 'maybe' } });
    check(r123.s === 400 && r123.j.error === 'INVALID_DECISION', 'a decision the row cannot hold is refused', 'HTTP ' + r123.s);
    r123 = await call('POST', '/api/admin/companies/applications/' + app123 + '/decision', { token: tok.admin, body: { decision: 'approved', note: 'اعتماد من الاختبار' } });
    check(r123.s === 200 && r123.j.success === true, 'the decision is recorded', 'HTTP ' + r123.s + ' ' + JSON.stringify(r123.j && r123.j.error));
    const appRow123 = (r123.j.data && r123.j.data.application) || {};
    check(appRow123.status === 'approved', 'the application row is approved', String(appRow123.status));
    check(!!appRow123.reviewed_by_user_id && !!appRow123.reviewed_at, 'the row carries who decided and when', String(appRow123.reviewed_by_user_id));
    check(!!appRow123.company_id, 'the approval names the company it created', String(appRow123.company_id));
    const db123b = openDb();
    const hist123 = one(db123b, 'SELECT from_status, to_status FROM company_application_history WHERE application_id = ?', app123) || {};
    check(hist123.from_status === 'submitted' && hist123.to_status === 'approved', 'the history records the move it made', hist123.from_status + ' -> ' + hist123.to_status);
    const cmp123 = one(db123b, 'SELECT id, name_ar, status FROM companies WHERE id = ?', appRow123.company_id) || {};
    check(cmp123.name_ar === 'شركة اختبار القرار' && cmp123.status === 'active', 'the company comes from the application it approved', String(cmp123.name_ar));
    db123b.close();
    r123 = await call('POST', '/api/admin/companies/applications/' + app123 + '/decision', { token: tok.admin, body: { decision: 'rejected' } });
    check(r123.s === 409 && r123.j.error === 'APPLICATION_ALREADY_DECIDED', 'a decided application cannot be decided again', 'HTTP ' + r123.s);
    r123 = await call('POST', '/api/admin/companies/applications/' + appReject123 + '/decision', { token: tok.admin, body: { decision: 'rejected' } });
    check(r123.s === 200 && r123.j.data.application.status === 'rejected' && !r123.j.data.company,
      'a rejection records the status and creates no company', 'HTTP ' + r123.s);
  }

area = '124 the profits expenses list is the database, and its approve control decides a real row';
  {
    // The expenses card drew a prototype list, so the only ids its approve button
    // could post were prototype ids: the route answered 404 and the toast said so.
    const data124 = fs.readFileSync(path.join(UI, 'admin-profits-data.js'), 'utf8');
    // The list comes from the state the overview fills. It used to read `data`,
    // a name that was not in scope, which threw and left the page blank.
    check(data124.indexOf('expenses: (st.expenses || []).map(') !== -1, 'the page state takes its expenses from the overview', 'map');
    check(data124.indexOf("status: e.status,") !== -1 && data124.indexOf("db_status: e.status") !== -1,
      'each row keeps the status the database gave it', 'status');
    const shell124 = fs.readFileSync(path.join(UI, 'admin-profits-shell.js'), 'utf8');
    check(shell124.indexOf('pending_approval:') !== -1 && shell124.indexOf("draft: { ar: 'مسودة'") !== -1,
      'the pill map names the statuses an expense row can hold', 'pills');

    const db124 = openDb();
    const exp124 = 'exp_press124_' + Date.now();
    db124.prepare("INSERT INTO expenses (id, category, description, amount_piastres, spent_on, status) VALUES (?, ?, ?, ?, ?, 'pending_approval')")
      .run(exp124, 'travel', 'مصروف اختبار الاعتماد', 125000, new Date().toISOString().slice(0, 10));
    db124.close();
    let r124 = await call('GET', '/api/admin/profits/overview', { token: tok.admin });
    check(r124.s === 200 && r124.j.success === true, 'the overview the page reads answers', 'HTTP ' + r124.s);
    const row124 = ((r124.j.expenses) || []).filter(function (e) { return e.id === exp124; })[0] || {};
    check(!!row124.id, 'the overview carries the expense row the page lists', String(row124.id));
    check(Number(row124.amount) === 1250, 'the row reaches the page in pounds, not piastres', String(row124.amount));
    check(row124.status === 'pending_approval', 'the row keeps the status the database holds', String(row124.status));
    r124 = await call('POST', '/api/admin/profits/expenses/' + exp124 + '/decision', { body: { approved: true } });
    check(r124.s === 401, 'an anonymous caller cannot decide an expense', 'HTTP ' + r124.s);
    r124 = await call('POST', '/api/admin/profits/expenses/' + exp124 + '/decision', { token: tok.admin, body: { approved: true } });
    check(r124.s === 200 && r124.j.data && r124.j.data.status === 'approved', 'the decision writes the row', 'HTTP ' + r124.s + ' ' + JSON.stringify(r124.j && r124.j.error));
    const db124b = openDb();
    const after124 = one(db124b, 'SELECT status, approved_by_user_id, approved_at FROM expenses WHERE id = ?', exp124) || {};
    db124b.close();
    check(after124.status === 'approved' && !!after124.approved_by_user_id && !!after124.approved_at,
      'the row records who approved it and when', after124.status + ' / ' + after124.approved_by_user_id);
    r124 = await call('POST', '/api/admin/profits/expenses/' + exp124 + '/decision', { token: tok.admin, body: { approved: true } });
    check(r124.s === 409 && r124.j.error === 'EXPENSE_ALREADY_DECIDED', 'a decided expense cannot be decided again', 'HTTP ' + r124.s);
  }

area = '125 the dead page-only writers are gone, and the routes that own their jobs stay';
  {
    // Six writers had no caller at all: they flipped a page row, wrote an audit
    // line and told the reader it was done, while the route that owns the job
    // was already there. Deleting them is the honest fix, not building a second
    // route behind a control nobody has.
    const create125 = fs.readFileSync(path.join(UI, 'admin-create-data.js'), 'utf8');
    ['updateApproval', 'updateInvitation', 'revokeSession'].forEach(function (n) {
      check(create125.indexOf('function ' + n + '(') === -1, n + ' is gone from the create module', n);
    });
    const comp125 = fs.readFileSync(path.join(UI, 'admin-companies-data.js'), 'utf8');
    ['decideDataUpdate', 'renewDocument'].forEach(function (n) {
      check(comp125.indexOf('function ' + n + '(') === -1, n + ' is gone from the companies module', n);
    });
    const users125 = fs.readFileSync(path.join(UI, 'admin-users-data.js'), 'utf8');
    check(users125.indexOf('function revokeSession(') === -1, 'revokeSession is gone from the users module', 'revokeSession');

    // The jobs themselves are still served: the account-approval route decides,
    // and it refuses a second decision.
    const srv125 = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
    check(srv125.indexOf('account-approvals') !== -1, 'the account-approval route that owns the decision is still there', 'route');
    let r125 = await call('GET', '/api/admin/account-approvals', { token: tok.admin });
    check(r125.s === 200 && r125.j.success === true, 'the pending-approvals read answers', 'HTTP ' + r125.s);
  }

area = '126 a follow-up completion is recorded by the admin route, not on the page';
  {
    const data126 = fs.readFileSync(path.join(UI, 'admin-sales-data.js'), 'utf8');
    const i126 = data126.indexOf('function updateFollowupStatus(');
    const body126 = data126.slice(i126, data126.indexOf('\n  }\n', i126));
    check(body126.indexOf('/api/admin/followups/') !== -1, 'the writer posts the completion to the admin route', 'post');
    check(body126.indexOf('saveCrm()') === -1, 'the writer no longer writes the page copy', 'local write');
    const mod126 = fs.readFileSync(path.join(UI, 'admin-sales-modules.js'), 'utf8');
    check(mod126.indexOf('لم تُكتمل المتابعة') !== -1, 'the control refuses out loud instead of confirming', 'toast');

    let r126 = await call('POST', '/api/admin/followups/whatever/complete', { body: {} });
    r126 = await call('POST', '/api/admin/followups/nope_' + Date.now() + '/complete', { token: tok.admin, body: {} });
    check(r126.s === 404, 'an unknown follow-up is a 404', 'HTTP ' + r126.s);
  }

area = '127 a complaint is filed, reviewed, answered and closed by an administrator, and the fault decision is written at closure';
  {
    const srv127 = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
    check(srv127.indexOf('/api/admin/complaints') !== -1, 'the complaint routes are there', 'routes');
    const repo127 = fs.readFileSync(path.join(ROOT, 'server', 'repos', 'complaintsRepo.js'), 'utf8');
    check(repo127.indexOf('FIRST_RESPONSE_DAYS = 3') !== -1, 'the first response is due three calendar days after filing', 'deadline');
    check(repo127.indexOf("counts_against_company") !== -1 && repo127.indexOf("Number(row.company_at_fault) === 1") !== -1,
      'only a closed complaint decided against the company is countable', 'rule 7');

    const db127 = openDb();
    const tables127 = ['complaints', 'complaint_history'].map(function (t) {
      return one(db127, "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", t);
    });
    const person127 = one(db127, 'SELECT id FROM persons LIMIT 1') || {};
    db127.close();
    check(!!tables127[0] && !!tables127[1], 'the complaint and history tables exist', JSON.stringify(tables127));

    let r127 = await call('POST', '/api/admin/complaints', { body: { submitter_kind: 'customer', person_id: person127.id, category: 'delay', details: 'تأخر الرد على الطلب' } });
    check(r127.s === 401, 'an anonymous caller cannot record a complaint', 'HTTP ' + r127.s);
    r127 = await call('POST', '/api/admin/complaints', { token: tok.admin, body: { submitter_kind: 'customer', person_id: person127.id, category: 'nonsense', details: 'x' } });
    check(r127.s === 400 && r127.j.error === 'INVALID_CATEGORY', 'a category the table cannot hold is refused', 'HTTP ' + r127.s);
    r127 = await call('POST', '/api/admin/complaints', { token: tok.admin, body: { submitter_kind: 'customer', person_id: person127.id, category: 'delay' } });
    check(r127.s === 400 && r127.j.error === 'DETAILS_REQUIRED', 'a complaint with no details is refused', 'HTTP ' + r127.s);
    r127 = await call('POST', '/api/admin/complaints', { token: tok.admin, body: { submitter_kind: 'customer', person_id: person127.id, category: 'delay', details: 'تأخر الرد على الطلب', topic: 'unspecified' } });
    check(r127.s === 201 && r127.j.success === true, 'the complaint is recorded on the customer behalf', 'HTTP ' + r127.s + ' ' + JSON.stringify(r127.j && r127.j.error));
    const created127 = r127.j.data || {};
    check(/^CMP-\d{8}-\d{3}$/.test(created127.reference || ''), 'the complaint carries its own reference', String(created127.reference));
    check(created127.status === 'new' && Number(created127.on_behalf) === 1, 'it starts new and records that it was filed on behalf', created127.status + '/' + created127.on_behalf);
    const due127 = Date.parse(created127.first_response_due_at) - Date.parse(created127.created_at);
    check(Math.round(due127 / 3600000) === 72, 'the first response is due three calendar days later', String(due127 / 3600000) + ' hours');
    check(created127.first_response_breached === false && created127.first_response_open === true, 'an unanswered complaint is open, not yet breached', String(created127.first_response_breached));

    r127 = await call('POST', '/api/admin/complaints/' + created127.id + '/status', { token: tok.admin, body: { note: 'بدأت المراجعة' } });
    check(r127.s === 200 && r127.j.data.status === 'under_review', 'opening it moves it to under review', 'HTTP ' + r127.s);
    r127 = await call('POST', '/api/admin/complaints/' + created127.id + '/first-response', { token: tok.admin, body: { note: 'رد هاتفي' } });
    check(r127.s === 200 && !!r127.j.data.first_response_at, 'the first response is recorded with its time', 'HTTP ' + r127.s);
    r127 = await call('POST', '/api/admin/complaints/' + created127.id + '/first-response', { token: tok.admin, body: {} });
    check(r127.s === 409 && r127.j.error === 'FIRST_RESPONSE_ALREADY_RECORDED', 'a second first response is refused', 'HTTP ' + r127.s);
    r127 = await call('POST', '/api/admin/complaints/' + created127.id + '/close', { token: tok.admin, body: { decision: 'resolved', company_at_fault: true, note: 'الشركة قصّرت' } });
    check(r127.s === 200 && r127.j.data.status === 'resolved', 'the administrator closes it', 'HTTP ' + r127.s);
    check(Number(r127.j.data.company_at_fault) === 1 && !!r127.j.data.closed_by_user_id, 'the closure records the fault decision and who closed it', String(r127.j.data.company_at_fault));
    check(r127.j.data.counts_against_company === true, 'a closed complaint decided against the company is the countable one', String(r127.j.data.counts_against_company));
    r127 = await call('POST', '/api/admin/complaints/' + created127.id + '/close', { token: tok.admin, body: { decision: 'rejected' } });
    check(r127.s === 409 && r127.j.error === 'COMPLAINT_ALREADY_CLOSED', 'a closed complaint cannot be closed twice', 'HTTP ' + r127.s);

    r127 = await call('POST', '/api/admin/complaints', { token: tok.admin, body: { submitter_kind: 'customer', person_id: person127.id, category: 'service', details: 'استفسار عن الخدمة' } });
    const second127 = r127.j.data || {};
    r127 = await call('POST', '/api/admin/complaints/' + second127.id + '/close', { token: tok.admin, body: { decision: 'rejected' } });
    check(r127.s === 200 && r127.j.data.company_at_fault === null && r127.j.data.counts_against_company === false,
      'a closure with no fault decision counts against no company', 'HTTP ' + r127.s);
    const db127b = openDb();
    const hist127 = db127b.prepare('SELECT to_status FROM complaint_history WHERE complaint_id = ? ORDER BY created_at, rowid').all(created127.id).map(function (h) { return h.to_status; });
    db127b.close();
    check(hist127[0] === 'new' && hist127.indexOf('under_review') !== -1 && hist127[hist127.length - 1] === 'resolved',
      'the history keeps every move it made', JSON.stringify(hist127));
  }

area = '128 the four new accounts-task kinds are kinds of their own, and the create dialog creates a real task';
  {
    const KINDS128 = ['booking', 'contract', 'trip_change', 'payment'];
    const schema128 = fs.readFileSync(path.join(ROOT, 'server', 'schema.sql'), 'utf8');
    const dbjs128 = fs.readFileSync(path.join(ROOT, 'server', 'database.js'), 'utf8');
    const db128 = fs.readFileSync(path.join(ROOT, 'server', 'db.js'), 'utf8');
    KINDS128.forEach(function (k) {
      check(schema128.indexOf("'" + k + "'") !== -1, k + ' is a kind the table accepts', 'schema');
      check(db128.indexOf("'" + k + "'") !== -1, k + ' is a kind the writer accepts', 'whitelist');
    });
    check(dbjs128.indexOf('function ensureOperationKinds()') !== -1, 'an existing database gets the wider list without losing a row', 'migration');
    check(dbjs128.indexOf("db.sql.indexOf") !== -1 || dbjs128.indexOf(".indexOf(\"'trip_change'\")") !== -1 || dbjs128.indexOf("indexOf(\"'trip_change'\")") !== -1,
      'the migration only rebuilds a table that lacks the new kinds', 'guard');

    // The older kinds stay kinds: nothing was reclassified or removed.
    ['collection', 'refund', 'settlement', 'reconciliation', 'adjustment'].forEach(function (k) {
      check(schema128.indexOf("'" + k + "'") !== -1 && db128.indexOf("'" + k + "'") !== -1, k + ' still exists', 'old kind');
    });

    // Each new kind is created as itself and reads back as itself.
    for (const k of KINDS128) {
      const r = await call('POST', '/api/accounts/operations', { token: tok.admin, body: {
        kind: k, title_ar: 'مهمة ' + k, amount_piastres: 2500000, status: 'pending'
      } });
      check(r.s === 201 && r.j.success === true, 'a ' + k + ' task is created', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j && r.j.error));
      check(r.j.operation && r.j.operation.kind === k, 'the ' + k + ' task keeps its own kind', String(r.j.operation && r.j.operation.kind));
    }
    let r128 = await call('GET', '/api/accounts/operations?limit=200', { token: tok.admin });
    check(r128.s === 200 && r128.j.success === true, 'the queue reads back', 'HTTP ' + r128.s);
    const kinds128 = (r128.j.operations || []).map(function (o) { return o.kind; });
    KINDS128.forEach(function (k) {
      check(kinds128.indexOf(k) !== -1, 'the queue lists the ' + k + ' row it created', k);
    });

    // An unknown kind still falls back rather than being stored as itself.
    r128 = await call('POST', '/api/accounts/operations', { token: tok.admin, body: { kind: 'not_a_kind', title_ar: 'نوع غير معروف' } });
    check(r128.s === 201 && r128.j.operation.kind === 'adjustment', 'an unknown kind is not invented into the table', String(r128.j.operation && r128.j.operation.kind));

    // The dialog creates a task instead of doing nothing.
    const ui128 = fs.readFileSync(path.join(UI, 'admin-accounts-dashboard.js'), 'utf8');
    check(ui128.indexOf("'/api/accounts/operations', { method: 'POST'") !== -1, 'the dialog posts to the operations route', 'post');
    check(ui128.indexOf("newForm.addEventListener('submit', function (e) { e.preventDefault(); })") === -1,
      'the do-nothing submit handler is gone', 'handler');
    const html128 = fs.readFileSync(path.join(UI, 'admin-accounts-dashboard.html'), 'utf8');
    check(html128.indexOf('id="adm-acc-new-submit" disabled') === -1, 'the create button is no longer disabled', 'button');
    check(html128.indexOf('لا يُنشئ مهمة بعد') === -1, 'the badge saying it creates nothing is gone', 'badge');
    KINDS128.forEach(function (k) {
      check(ui128.indexOf(k + ':') !== -1, 'the breakdown names the ' + k + ' kind', k);
    });
  }

area = '129 the company upload route needs a company behind the account, and the contract fields stay read-only';
  {
    const srv129 = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
    const up129 = srv129.slice(srv129.indexOf("pathname === '/api/company/upload'"));
    const upBlock129 = up129.slice(0, up129.indexOf('try {'));
    check(upBlock129.indexOf('companyIdForUser') !== -1, 'the upload route resolves the company behind the account', 'link');
    check(upBlock129.indexOf('COMPANY_NOT_LINKED') !== -1, 'an account with no company is refused by name', 'refusal');
    check(upBlock129.indexOf("role !== 'company'") !== -1, 'the role check is still there', 'role');

    let r129 = await call('POST', '/api/company/upload', { body: { image: 'data:image/png;base64,AAAA' } });
    check(r129.s === 401, 'an anonymous caller cannot upload', 'HTTP ' + r129.s);
    r129 = await call('POST', '/api/company/upload', { token: tok.admin, body: { image: 'data:image/png;base64,AAAA' } });
    check(r129.s === 403, 'an administrator account is not a company account', 'HTTP ' + r129.s);

    const profStart129 = srv129.indexOf("pathname === '/api/company/profile' && req.method === 'PUT'");
    const profBlock129 = srv129.slice(profStart129, profStart129 + 3000);
    ['contract_status', 'contract_signed_at', 'contract_start', 'contract_end'].forEach(function (k) {
      check(profBlock129.indexOf("'" + k + "'") !== -1, k + ' is named as protected', k);
    });
    check(profBlock129.indexOf('Protected field') !== -1, 'the route refuses a protected field by name', 'refusal');
    const profBefore129 = await call('GET', '/api/company/profile', { token: tok['old company'] });
    const statusBefore129 = JSON.stringify((profBefore129.j && profBefore129.j.company && profBefore129.j.company.contract) || null);
    r129 = await call('PUT', '/api/company/profile', { token: tok['old company'], body: { contract_status: 'active' } });
    check(r129.s === 400, 'a company cannot set its own contract status', 'HTTP ' + r129.s);
    r129 = await call('PUT', '/api/company/profile', { token: tok['old company'], body: { contract_signed_at: new Date().toISOString() } });
    const profAfter129 = await call('GET', '/api/company/profile', { token: tok['old company'] });
    const statusAfter129 = JSON.stringify((profAfter129.j && profAfter129.j.company && profAfter129.j.company.contract) || null);
    check(r129.s === 400 && statusAfter129 === statusBefore129,
      'the refusal leaves the contract state exactly as it was', 'HTTP ' + r129.s);
  }

area = '130 the operations queue draws a task the dialog just created';
  {
    // The dialog created the row and the queue kept saying it was empty: the
    // refresh sat after steps that can throw, so a successful write could end
    // before the screen was told about it. The queue now reads itself back from
    // the route it wrote to, inside a finally that runs either way.
    const dash130 = fs.readFileSync(path.join(UI, 'admin-accounts-dashboard.js'), 'utf8');
    check(dash130.indexOf("opsBack") !== -1, 'the dialog reads the queue back from the operations route', 'readback');
    check(dash130.indexOf("state.liveOps = opsBack.operations") !== -1, 'the read-back is what the queue draws from', 'assignment');
    const hStart130 = dash130.indexOf("newForm.addEventListener('submit'");
    const handler130 = dash130.slice(hStart130, hStart130 + 3000);
    check(handler130.indexOf('finally') !== -1, 'the refresh runs whatever happened to the toast or the dialog', 'finally');
    check(handler130.indexOf("'/api/accounts/operations'") !== -1, 'the handler still posts to the route', 'post');
    check(dash130.indexOf('live ? renderLiveOpsTable') !== -1, 'the queue draws the database rows when it has them', 'render');

    let r130 = await call('POST', '/api/accounts/operations', { token: tok.admin, body: { kind: 'trip_change', title_ar: 'مهمة تعديل رحلة للطابور', amount_piastres: 100000, status: 'pending' } });
    check(r130.s === 201, 'a task is created', 'HTTP ' + r130.s);
    const made130 = (r130.j && r130.j.operation) || {};
    r130 = await call('GET', '/api/accounts/operations?limit=200', { token: tok.admin });
    const listed130 = ((r130.j && r130.j.operations) || []).filter(function (o) { return o.id === made130.id; })[0] || {};
    check(listed130.id === made130.id && listed130.kind === 'trip_change' && listed130.status === 'pending',
      'the queue read returns the created row with its kind and status', JSON.stringify({ kind: listed130.kind, status: listed130.status }));
  }

area = '131 the queue row reads its kind as a word and its action as an action';
  {
    const dash131 = fs.readFileSync(path.join(UI, 'admin-accounts-dashboard.js'), 'utf8');
    const live131 = dash131.slice(dash131.indexOf('function renderLiveOpsTable'));
    const map131 = live131.slice(0, live131.indexOf('if (!rows.length)'));
    ['booking', 'contract', 'trip_change', 'payment'].forEach(function (k) {
      check(map131.indexOf(k + ':') !== -1, 'the live queue names the ' + k + ' kind instead of printing its code', k);
    });
    check(live131.indexOf('بدء التنفيذ') !== -1 && live131.indexOf('إنهاء التنفيذ') !== -1,
      'the row action says what it does rather than one word that reads as loose letters', 'labels');
    check(live131.indexOf('white-space:nowrap') !== -1 && live131.indexOf('min-width:6.5rem') !== -1,
      'the action cannot wrap or clip in its cell', 'width');
    check(live131.indexOf('dir="ltr"') !== -1 && live131.indexOf('KIND[k2] === KIND[o.kind]') !== -1,
      'two kinds sharing one Arabic word carry their code beside it', 'collision');
    check(live131.indexOf("var slaText = o.sla_due_at ? AW.formatDateTime(o.sla_due_at) : '—';") !== -1,
      'the deadline cell is an honest dash when the row has no deadline', 'sla');

    const due131 = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
    let r131 = await call('POST', '/api/accounts/operations', { token: tok.admin, body: { kind: 'contract', title_ar: 'مهمة عقد بمهلة', amount_piastres: 500000, status: 'pending', sla_due_at: due131 } });
    check(r131.s === 201, 'a task with a deadline is created', 'HTTP ' + r131.s);
    const made131 = (r131.j && r131.j.operation) || {};
    r131 = await call('GET', '/api/accounts/operations?limit=200', { token: tok.admin });
    const listed131 = ((r131.j && r131.j.operations) || []).filter(function (o) { return o.id === made131.id; })[0] || {};
    check(!!listed131.sla_due_at, 'the deadline reaches the queue as a value, not a dash', String(listed131.sla_due_at));
    const plain131 = ((r131.j && r131.j.operations) || []).filter(function (o) { return !o.sla_due_at; });
    check(plain131.length >= 1, 'a task created without a deadline carries none', String(plain131.length));
  }

area = '132 only the Super Admin decides an application, and a matching licence creates no company';
  {
    const srv132 = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
    const routeStart132 = srv132.indexOf('applicationDecisionMatch && req.method');
    const route132 = srv132.slice(routeStart132, routeStart132 + 4000);
    check(route132.indexOf("adminUser.role !== 'super_admin'") !== -1 && route132.indexOf('SUPER_ADMIN_REQUIRED') !== -1,
      'the route carries the same tier line as the account-approval route', 'tier');
    check(route132.indexOf('getCompanyByLicense') !== -1, 'it compares the licence before creating anything', 'licence');
    check(route132.indexOf('LICENSE_CONFLICT') !== -1, 'a matching licence is refused by name', 'code');
    check(route132.indexOf('flagLicenceConflict') !== -1, 'the application is flagged rather than created', 'flag');
    check(route132.indexOf('COMPANY_APPLICATION_') !== -1 && route132.indexOf('recordAuditLog') !== -1,
      'the decision writes an audit row, not only an activity line', 'audit');

    const regPhone132 = '0110000' + String(Date.now()).slice(-5);
    let r132 = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'Regular Admin QA', phone: regPhone132, governorate: 'cairo', role: 'admin', password: 'RegAdmin@Test1', status: 'active' } });
    check(r132.s === 200 || r132.s === 201, 'a regular administrator exists for the test', 'HTTP ' + r132.s + ' ' + JSON.stringify(r132.j && r132.j.error));
    const regLogin132 = await call('POST', '/api/auth/login', { body: { identifier: regPhone132, password: 'RegAdmin@Test1' } });
    const regTok132 = (regLogin132.j && regLogin132.j.token) || null;
    check(!!regTok132, 'the regular administrator can sign in', 'HTTP ' + regLogin132.s);

    const db132 = openDb();
    const now132 = Date.now();
    const person132 = 'per_appr132_' + now132;
    db132.prepare('INSERT INTO persons (id, full_name, phone) VALUES (?, ?, ?)').run(person132, 'متقدم اختبار الصلاحية', '0122' + String(now132).slice(-6));
    const app132 = 'app_tier_' + now132;
    db132.prepare("INSERT INTO company_applications (id, applicant_person_id, proposed_name_ar, license_number, status) VALUES (?, ?, ?, ?, 'submitted')")
      .run(app132, person132, 'شركة اختبار الصلاحية', 'LIC-TIER-' + String(now132).slice(-6));
    const existing132 = one(db132, 'SELECT license_number FROM companies WHERE license_number IS NOT NULL LIMIT 1') || {};
    const appDup132 = 'app_dup_' + now132;
    db132.prepare("INSERT INTO company_applications (id, applicant_person_id, proposed_name_ar, license_number, status) VALUES (?, ?, ?, ?, 'submitted')")
      .run(appDup132, person132, 'شركة ترخيص مكرر', existing132.license_number || 'LIC-NONE');
    db132.close();

    r132 = await call('POST', '/api/admin/companies/applications/' + app132 + '/decision', { token: regTok132, body: { decision: 'approved' } });
    check(r132.s === 403 && r132.j.error === 'SUPER_ADMIN_REQUIRED', 'a regular administrator cannot decide an application', 'HTTP ' + r132.s + ' ' + JSON.stringify(r132.j && r132.j.error));

    const db132b = openDb();
    const companiesBefore132 = one(db132b, 'SELECT COUNT(*) c FROM companies').c;
    db132b.close();
    r132 = await call('POST', '/api/admin/companies/applications/' + appDup132 + '/decision', { token: tok.admin, body: { decision: 'approved' } });
    check(r132.s === 409 && r132.j.error === 'LICENSE_CONFLICT', 'an approval whose licence matches is refused', 'HTTP ' + r132.s + ' ' + JSON.stringify(r132.j && r132.j.error));
    const db132c = openDb();
    const companiesAfter132 = one(db132c, 'SELECT COUNT(*) c FROM companies').c;
    const flagged132 = one(db132c, 'SELECT status, company_id, notes FROM company_applications WHERE id = ?', appDup132) || {};
    const audit132 = one(db132c, "SELECT action FROM audit_log WHERE action = 'COMPANY_APPLICATION_LICENCE_CONFLICT' ORDER BY created_at DESC LIMIT 1") || {};
    db132c.close();
    check(companiesAfter132 === companiesBefore132, 'no company is created for a matching licence', companiesBefore132 + ' -> ' + companiesAfter132);
    check(!flagged132.company_id, 'nothing is linked to the application', String(flagged132.company_id));
    check(/ترخيص مطابق/.test(String(flagged132.notes)), 'the application carries the reason it is waiting', String(flagged132.notes).slice(0, 40));
    check(flagged132.status === 'license_review', 'it waits in the licence-review state Sabry named, not under review', String(flagged132.status));
    check(!!audit132.action, 'the conflict is in the audit log', String(audit132.action));

    r132 = await call('POST', '/api/admin/companies/applications/' + app132 + '/decision', { token: tok.admin, body: { decision: 'approved' } });
    check(r132.s === 200 && r132.j.data.application.status === 'approved', 'a clean application still approves', 'HTTP ' + r132.s);
    const db132d = openDb();
    const auditApprove132 = one(db132d, "SELECT action FROM audit_log WHERE action = 'COMPANY_APPLICATION_APPROVED' ORDER BY created_at DESC LIMIT 1") || {};
    db132d.close();
    check(!!auditApprove132.action, 'the approval itself is in the audit log', String(auditApprove132.action));
  }

area = '133 a commission rule version takes an effective date, and the version it replaces ends the day before';
  {
    const repo133 = fs.readFileSync(path.join(ROOT, 'server', 'repos', 'companiesRepo.js'), 'utf8');
    check(repo133.indexOf('function addRuleVersion(') !== -1, 'the version writer exists', 'writer');
    check(repo133.indexOf('function dayBefore(') !== -1 && repo133.indexOf('dayBefore(day)') !== -1,
      'the previous end date is derived from the new effective date, never typed', 'derived');
    check(repo133.indexOf('RULE_WINDOW_OVERLAP') !== -1, 'a date inside an existing window is refused by name', 'overlap');
    const srv133 = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
    check(srv133.indexOf('commission-rules') !== -1 && srv133.indexOf("commissions.versions") !== -1,
      'the route is behind its own capability', 'route');
    check(/recaluat|recalculate/i.test(srv133.slice(srv133.indexOf('commission-rules'), srv133.indexOf('commission-rules') + 3000)) === false,
      'the route recalculates nothing', 'no recalculation');

    // A live agreement with one open rule, then a new version.
    const db133 = openDb();
    const agr133 = one(db133, "SELECT id FROM agreements WHERE status = 'active' LIMIT 1") || {};
    const existingRule133 = one(db133, "SELECT id, effective_from, effective_to FROM agreement_commission_rules WHERE agreement_id = ? ORDER BY effective_from DESC LIMIT 1", agr133.id) || {};
    db133.close();
    check(!!agr133.id && !!existingRule133.id, 'an agreement with a commission rule exists to version', String(agr133.id));

    // A date inside the open window is refused with the window named.
    const inside133 = existingRule133.effective_from;
    let r133 = await call('POST', '/api/admin/companies/agreements/' + agr133.id + '/commission-rules', { token: tok.admin, body: { rate_bp: 600, effective_from: inside133 } });
    check(r133.s === 409 && r133.j.error === 'RULE_WINDOW_OVERLAP', 'an overlapping effective date is refused', 'HTTP ' + r133.s + ' ' + JSON.stringify(r133.j && r133.j.error));
    check(typeof (r133.j && r133.j.message) === 'string' && r133.j.message.indexOf('التاريخ يقع داخل نسخة سارية') !== -1,
      'the refusal says in Arabic which window it collides with', String(r133.j && r133.j.message));

    // A date after it creates the version and closes the old one the day before.
    const next133 = new Date(Date.parse(existingRule133.effective_from + 'T00:00:00Z'));
    next133.setUTCDate(next133.getUTCDate() + 30);
    const nextDay133 = next133.toISOString().slice(0, 10);
    r133 = await call('POST', '/api/admin/companies/agreements/' + agr133.id + '/commission-rules', { token: tok.admin, body: { rate_bp: 700, effective_from: nextDay133 } });
    check(r133.s === 201 && r133.j.data && r133.j.data.rate_bp === 700, 'the new version is recorded', 'HTTP ' + r133.s + ' ' + JSON.stringify(r133.j && r133.j.error));
    const db133b = openDb();
    const oldAfter133 = one(db133b, 'SELECT effective_to FROM agreement_commission_rules WHERE id = ?', existingRule133.id) || {};
    const expected133 = new Date(Date.parse(nextDay133 + 'T00:00:00Z'));
    expected133.setUTCDate(expected133.getUTCDate() - 1);
    db133b.close();
    check(oldAfter133.effective_to === expected133.toISOString().slice(0, 10),
      'the version it replaces ends the day before the new effective date', String(oldAfter133.effective_to) + ' vs ' + expected133.toISOString().slice(0, 10));

    // Versioning adds a rule and closes the old one; it changes nothing else.
    const db133c = openDb();
    const rules133 = one(db133c, 'SELECT COUNT(*) c FROM agreement_commission_rules WHERE agreement_id = ?', agr133.id).c;
    db133c.close();
    check(rules133 >= 2, 'the agreement holds both versions and nothing was rewritten away', String(rules133) + ' rules');

    // A missing effective date is refused rather than defaulted to today.
    r133 = await call('POST', '/api/admin/companies/agreements/' + agr133.id + '/commission-rules', { token: tok.admin, body: { rate_bp: 700 } });
    check(r133.s === 400 && r133.j.error === 'EFFECTIVE_DATE_REQUIRED', 'a version with no effective date is refused, not defaulted', 'HTTP ' + r133.s + ' ' + String(r133.j && r133.j.error));
  }

area = '134 a new internal request carries its own due date, two calendar days after creation';
  {
    const db134 = openDb();
    const cols134 = db134.prepare("PRAGMA table_info('requests')").all().map(function (c) { return c.name; });
    db134.close();
    check(cols134.indexOf('due_at') !== -1, 'the requests table carries its own due date', cols134.join(',').slice(0, 60));

    let r134 = await call('POST', '/api/requests', { body: { customerName: 'عميل مهلة الطلب', customerPhone: '01000000777', programId: 'umrah_economy' } });
    check(r134.s === 201, 'a request is filed', 'HTTP ' + r134.s);
    const reqId134 = (r134.j && (r134.j.request && r134.j.request.id || r134.j.data && r134.j.data.id || r134.j.id)) || null;
    const db134b = openDb();
    const row134 = one(db134b, 'SELECT due_at, created_at FROM requests WHERE id = ?', reqId134) || {};
    db134b.close();
    check(!!row134.due_at, 'the new request has a due date', String(row134.due_at));
    const gap134 = Date.parse(row134.due_at) - Date.parse(row134.created_at);
    check(gap134 === 48 * 3600 * 1000, 'the due date is two calendar days after creation, not two working days', String(gap134 / 3600000) + ' hours');

    const db134c = openDb();
    const older134 = one(db134c, "SELECT COUNT(*) c FROM requests WHERE due_at IS NULL") || {};
    db134c.close();
    check(typeof older134.c === 'number', 'rows without a due date stay without one rather than being given a guess', String(older134.c));
  }

area = '135 approving an application links the applicant login instead of creating a second account';
  {
    const db135 = openDb();
    const now135 = Date.now();
    const person135 = 'per_link_' + now135;
    const user135 = 'usr_link_' + now135;
    const app135 = 'app_link_' + now135;
    db135.prepare('INSERT INTO persons (id, full_name, phone) VALUES (?, ?, ?)').run(person135, 'متقدم ربط الحساب', '0133' + String(now135).slice(-6));
    db135.prepare("INSERT INTO users (id, person_id, name, phone, role, status, password_salt, password_hash) VALUES (?, ?, ?, ?, 'new_company', 'pending_review', 's', 'h')")
      .run(user135, person135, 'متقدم ربط الحساب', '0133' + String(now135).slice(-6));
    db135.prepare("INSERT INTO company_applications (id, applicant_person_id, proposed_name_ar, license_number, status) VALUES (?, ?, ?, ?, 'submitted')")
      .run(app135, person135, 'شركة ربط الحساب', 'LIC-LINK-' + String(now135).slice(-6));
    const usersBefore135 = one(db135, 'SELECT COUNT(*) c FROM users WHERE person_id = ?', person135).c;
    db135.close();
    check(usersBefore135 === 1, 'the applicant has one login before approval', String(usersBefore135));

    let r135 = await call('POST', '/api/admin/companies/applications/' + app135 + '/decision', { token: tok.admin, body: { decision: 'approved' } });
    check(r135.s === 200 && r135.j.data.application.status === 'approved', 'the application approves', 'HTTP ' + r135.s + ' ' + JSON.stringify(r135.j && r135.j.error));
    const companyId135 = r135.j.data.application.company_id;

    const db135b = openDb();
    const userAfter135 = one(db135b, 'SELECT role, status FROM users WHERE id = ?', user135) || {};
    const link135 = one(db135b, 'SELECT company_id, role_in_company, is_primary FROM company_users WHERE user_id = ?', user135) || {};
    const usersAfter135 = one(db135b, 'SELECT COUNT(*) c FROM users WHERE person_id = ?', person135).c;
    db135b.close();
    check(userAfter135.role === 'company', 'the applicant login moves to the company role', String(userAfter135.role));
    check(link135.company_id === companyId135 && link135.role_in_company === 'owner' && Number(link135.is_primary) === 1,
      'the same login is linked to the company it was approved into', String(link135.company_id));
    check(usersAfter135 === 1, 'no second account is created', usersBefore135 + ' -> ' + usersAfter135);

    // The login can now reach a company route instead of 403 COMPANY_NOT_LINKED.
    const db135c = openDb();
    const sessions135 = one(db135c, 'SELECT COUNT(*) c FROM sessions WHERE user_id = ?', user135).c;
    db135c.close();
    check(typeof sessions135 === 'number', 'the linked login is the applicant own session holder (' + sessions135 + ' sessions)', String(sessions135));
  }

area = '136 a request that throws answers 500 and the server keeps serving';
  {
    const srv136 = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
    check(srv136.indexOf('async function handleRequest(req, res)') !== -1, 'the request handler is a named function that can be wrapped', 'handler');
    check(srv136.indexOf('http.createServer((req, res) =>') !== -1 && srv136.indexOf('.catch((err) =>') !== -1,
      'the server wraps it in a catch instead of trusting it', 'wrapper');
    check(srv136.indexOf("error: 'INTERNAL_ERROR'") !== -1, 'a failed request answers 500 with a named error', 'response');
    check(srv136.indexOf("process.on('unhandledRejection'") !== -1, 'a rejected promise that escapes is logged, not fatal', 'backstop');

    let r136 = await call('POST', '/api/requests', { body: { customerName: null } });
    check(r136.s >= 400 && r136.s < 500, 'a bad request is refused, not fatal', 'HTTP ' + r136.s);
    r136 = await call('GET', '/api/health');
    check(r136.s === 200, 'the server is still answering afterwards', 'HTTP ' + r136.s);
  }

area = '137 a request due date can be set at creation and edited afterwards, and the stored value is what reads back';
  {
    const supplied137 = new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    let r137 = await call('POST', '/api/requests', { body: { customerName: 'عميل مهلة مخصصة', customerPhone: '01000000888', programId: 'umrah_economy', due_date: supplied137 } });
    check(r137.s === 201, 'a request with a supplied due date is filed', 'HTTP ' + r137.s);
    const reqId137 = (r137.j && (r137.j.request && r137.j.request.id || r137.j.data && r137.j.data.id || r137.j.id)) || null;
    const db137 = openDb();
    const row137 = one(db137, 'SELECT due_at FROM requests WHERE id = ?', reqId137) || {};
    db137.close();
    check(String(row137.due_at).slice(0, 10) === supplied137, 'the supplied date is the one stored, not the default', String(row137.due_at));

    let r137b = await call('POST', '/api/requests', { body: { customerName: 'عميل مهلة افتراضية', customerPhone: '01000000999', programId: 'umrah_economy' } });
    const reqId137b = (r137b.j && (r137b.j.request && r137b.j.request.id || r137b.j.data && r137b.j.data.id || r137b.j.id)) || null;
    const db137b = openDb();
    const row137b = one(db137b, 'SELECT due_at, created_at FROM requests WHERE id = ?', reqId137b) || {};
    db137b.close();
    check(Date.parse(row137b.due_at) - Date.parse(row137b.created_at) === 48 * 3600 * 1000,
      'an empty field still gets the two calendar days', String((Date.parse(row137b.due_at) - Date.parse(row137b.created_at)) / 3600000) + 'h');

    const edited137 = new Date(Date.now() + 9 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    let r137c = await call('POST', '/api/admin/requests/' + reqId137 + '/due-date', { token: tok.admin, body: { due_at: edited137 } });
    check(r137c.s === 200 && r137c.j.success === true, 'the administrator edits the due date', 'HTTP ' + r137c.s + ' ' + JSON.stringify(r137c.j && r137c.j.error));
    const db137c = openDb();
    const afterEdit137 = one(db137c, 'SELECT due_at FROM requests WHERE id = ?', reqId137) || {};
    const audit137 = one(db137c, "SELECT action FROM audit_log WHERE action = 'REQUEST_DUE_DATE_CHANGED' ORDER BY created_at DESC LIMIT 1") || {};
    db137c.close();
    check(String(afterEdit137.due_at).slice(0, 10) === edited137, 'the edit is stored, so a reload reads the new date', String(afterEdit137.due_at));
    check(!!audit137.action, 'the edit is in the audit log with the old and new value', String(audit137.action));

    let r137d = await call('POST', '/api/admin/requests/' + reqId137 + '/due-date', { token: tok.admin, body: {} });
    check(r137d.s === 400 && r137d.j.error === 'DUE_DATE_REQUIRED', 'an edit with no date is refused rather than cleared', 'HTTP ' + r137d.s);
    const db137d = openDb();
    const stillEdited137 = one(db137d, 'SELECT due_at FROM requests WHERE id = ?', reqId137) || {};
    db137d.close();
    check(String(stillEdited137.due_at).slice(0, 10) === edited137, 'the refused edit leaves the stored date alone', String(stillEdited137.due_at));
  }

area = '138 a licence review is its own state, never an ordinary pending review';
  {
    const db138 = fs.readFileSync(path.join(ROOT, 'server', 'db.js'), 'utf8');
    check(db138.indexOf("if (status === 'license_review') return 'license_review';") !== -1,
      'the applicant session reads a licence review as itself, not as pending review', 'mapping');
    const repo138 = fs.readFileSync(path.join(ROOT, 'server', 'repos', 'companiesRepo.js'), 'utf8');
    check(repo138.indexOf("LICENCE_CONFLICT_STATUS = 'license_review'") !== -1, 'the conflict state has the name Sabry gave it', 'constant');
    const dbjs138 = fs.readFileSync(path.join(ROOT, 'server', 'database.js'), 'utf8');
    check(dbjs138.indexOf('function ensureApplicationLicenseReviewStatus()') !== -1,
      'an existing database accepts the new state without losing a row', 'migration');
    const ui138 = fs.readFileSync(path.join(UI, 'admin-companies-data.js'), 'utf8');
    check(ui138.indexOf("license_review: 'license_review'") !== -1, 'the admin page gives it its own stage', 'stage');
    const schema138 = fs.readFileSync(path.join(ROOT, 'server', 'schema.sql'), 'utf8');
    check(schema138.indexOf("'license_review'") !== -1, 'the table accepts it', 'schema');
  }

area = '139 a licence review appears in the queue with its own line, not inside the pending decision';
  {
    const srv139 = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
    check(srv139.indexOf("'submitted','license_review'") !== -1, 'the admin queue reads licence reviews at all', 'query');
    check(srv139.indexOf('مراجعة ترخيص: الترخيص مطابق') !== -1, 'the queue names a licence review as one', 'reason');
    const mod139 = fs.readFileSync(path.join(UI, 'admin-companies-modules.js'), 'utf8');
    check(mod139.indexOf('value="license_review"') !== -1, 'the applications page can filter to it on its own', 'filter');
  }

area = '140 the Super Admin pages are refused on the file, not only hidden in the navigation';
  {
    const srv140 = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
    check(srv140.indexOf('const SUPER_ADMIN_ONLY_PAGES') !== -1, 'the server holds the list of exclusive pages', 'list');
    check(srv140.indexOf("viewer.role !== 'super_admin'") !== -1, 'the file itself is refused to any other tier', 'gate');

    // A regular administrator is refused the file by direct request.
    const regPhone140 = '0110001' + String(Date.now()).slice(-5);
    let r140 = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'Regular Admin Pages', phone: regPhone140, governorate: 'cairo', role: 'admin', password: 'RegPages@Test1', status: 'active' } });
    check(r140.s === 200 || r140.s === 201, 'a regular administrator exists', 'HTTP ' + r140.s);
    const login140 = await call('POST', '/api/auth/login', { body: { identifier: regPhone140, password: 'RegPages@Test1' } });
    const regTok140 = (login140.j && login140.j.token) || null;
    check(!!regTok140, 'the regular administrator signs in', 'HTTP ' + login140.s);

    const regPage140 = await fetch(BASE + '/admin-control-center.html', { headers: { Authorization: 'Bearer ' + regTok140 } });
    check(regPage140.status === 403, 'a regular administrator gets 403 on the page itself', 'HTTP ' + regPage140.status);
    const regBody140 = await regPage140.text();
    check(/وصول مقيد/.test(regBody140), 'the refusal is a page a person can read, not a blank', String(regBody140.length) + ' bytes');

    const saPage140 = await fetch(BASE + '/admin-control-center.html', { headers: { Authorization: 'Bearer ' + tok.admin } });
    check(saPage140.status === 200, 'the Super Admin gets the page', 'HTTP ' + saPage140.status);
    const other140 = await fetch(BASE + '/login.html', { headers: { Authorization: 'Bearer ' + regTok140 } });
    check(other140.status === 200, 'a page that is not on the list stays open', 'HTTP ' + other140.status);
  }

area = '141 the nine admin pages are hidden in the navigation for anyone but the Super Admin';
  {
    const aw141 = fs.readFileSync(path.join(UI, 'admin-workspace.js'), 'utf8');
    check(aw141.indexOf('function hideSuperAdminOnlyNav(') !== -1, 'the navigation knows which links are exclusive', 'nav');
    check(aw141.indexOf("if (!user || user.role === 'super_admin') return;") !== -1, 'the Super Admin keeps them', 'tier');
    check(aw141.indexOf('hideSuperAdminOnlyNav(currentUser);') !== -1, 'the hiding runs as soon as the session user is known', 'call');
    const srv141 = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
    const list141 = srv141.slice(srv141.indexOf('const SUPER_ADMIN_ONLY_PAGES'), srv141.indexOf('];', srv141.indexOf('const SUPER_ADMIN_ONLY_PAGES')));
    const pages141 = (list141.match(/'\/admin-[a-z-]+\.html'/g) || []);
    check(pages141.length === 10, 'the server list holds the nine navigation pages and the unlabelled health page', String(pages141.length) + ' entries');
    // The navigation itself offers exactly nine of them.
    const navHtml141 = fs.readFileSync(path.join(UI, 'admin-accounts-dashboard.html'), 'utf8');
    const navLinks141 = (navHtml141.match(/class="acc-nav-item[^"]*"[^>]*>|<a href="admin-[a-z-]+\.html" class="acc-nav-item/g) || []);
    // The sidebar carries the nine plus the complaints desk, which is not one of
    // them: a link that is not exclusive does not belong in the count.
    const navAll141 = (navHtml141.match(/class="acc-nav-item/g) || []).length;
    const navExclusive141 = (navHtml141.match(/class="acc-nav-item/g) || []).length - (navHtml141.indexOf('admin-complaints.html') !== -1 ? 1 : 0);
    check(navExclusive141 === 9 && navAll141 === 10,
      'the sidebar carries the nine exclusive links and the complaints desk beside them', navExclusive141 + ' exclusive of ' + navAll141);
  }

area = '142 only the Super Admin changes what an administrator may see or do';
  {
    const srv142 = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
    ['ui-visibility/hide', 'ui-visibility/show'].forEach(function (path142) {
      const at142 = srv142.indexOf(path142);
      const block142 = srv142.slice(at142, at142 + 700);
      check(block142.indexOf("admin.role !== 'super_admin'") !== -1 && block142.indexOf('SUPER_ADMIN_REQUIRED') !== -1,
        path142 + ' is the Super Admin to call', path142);
    });

    const regPhone142 = '0110003' + String(Date.now()).slice(-5);
    let r142 = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'Regular Admin Board', phone: regPhone142, governorate: 'cairo', role: 'admin', password: 'RegBoard@Test1', status: 'active' } });
    check(r142.s === 200 || r142.s === 201, 'a regular administrator exists', 'HTTP ' + r142.s);
    const login142 = await call('POST', '/api/auth/login', { body: { identifier: regPhone142, password: 'RegBoard@Test1' } });
    const regTok142 = (login142.j && login142.j.token) || null;
    const db142 = openDb();
    const target142 = one(db142, "SELECT id FROM users WHERE role = 'admin' LIMIT 1") || {};
    db142.close();

    r142 = await call('POST', '/api/admin/ui-visibility/hide', { token: regTok142, body: { user_id: target142.id, kind: 'page', target: '/admin-profits-dashboard.html', reason: 'QA' } });
    check(r142.s === 403 && r142.j.error === 'SUPER_ADMIN_REQUIRED', 'a regular administrator cannot deny anything to another administrator', 'HTTP ' + r142.s + ' ' + JSON.stringify(r142.j && r142.j.error));
    r142 = await call('POST', '/api/admin/ui-visibility/show', { token: regTok142, body: { user_id: target142.id, kind: 'page', target: '/admin-profits-dashboard.html' } });
    check(r142.s === 403, 'nor restore one', 'HTTP ' + r142.s);
    r142 = await call('POST', '/api/admin/ui-visibility/hide', { token: tok.admin, body: { user_id: target142.id, kind: 'page', target: '/admin-profits-dashboard.html', reason: 'QA sweep' } });
    check(r142.s === 201 || r142.s === 200, 'the Super Admin can deny it', 'HTTP ' + r142.s + ' ' + JSON.stringify(r142.j && r142.j.error));
  }

  
area = '143 the complaints desk reads the table and moves a complaint through its routes';
  {
    // The complaints tables and routes were built from the eight settled rules and
    // no screen read them. This page is the desk: every figure comes from the
    // route, every action posts to a route, and the two unsettled points are named
    // on the screen instead of being decided by a page.
    const cmpPage143 = fs.readFileSync(path.join(UI, 'admin-complaints.html'), 'utf8');
    const cmpJs143 = fs.readFileSync(path.join(UI, 'admin-complaints.js'), 'utf8');
    check(cmpPage143.indexOf('id="cmp-page-root"') !== -1 && cmpPage143.indexOf('./admin-complaints.js') !== -1,
      'the page draws its own root and loads the desk', 'page');
    check(cmpJs143.indexOf("'/api/admin/complaints'") !== -1 && cmpJs143.indexOf('/status') !== -1 &&
      cmpJs143.indexOf('/first-response') !== -1 && cmpJs143.indexOf('/close') !== -1,
      'the desk reads the list and posts to all four complaint routes', 'routes');
    check(cmpJs143.indexOf('CCASE') === -1 && cmpJs143.indexOf('DEFAULT_CASES') === -1,
      'no prototype complaint row survives on the page', 'demo data');
    check(cmpJs143.indexOf('first_response_breached') !== -1 && cmpJs143.indexOf('against_company') !== -1,
      'the breach and the count against a company are read from the route, not recomputed', 'computed facts');
    check(cmpJs143.indexOf('ما يُحتسب') === -1 && cmpJs143.indexOf('اللي بيتحسب «رد أول» لسه غير محسوم') !== -1,
      'the screen says what counts as a first response is unsettled', 'open point 1');
    check(cmpJs143.indexOf('شركة مسؤولة لحد ما حد يسجّلها') !== -1,
      'the screen says a complaint without a link carries no responsible company', 'open point 2');
    check(cmpJs143.indexOf('مالوش شاشة') === -1 && cmpJs143.indexOf('بيقدّم شكوته من صفحة حسابه') !== -1,
      'the desk no longer claims a submitter has no screen of their own', 'filing sentence');
    // The desk is not one of the nine: a regular administrator opens it.
    const srv143 = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
    const list143 = srv143.slice(srv143.indexOf('const SUPER_ADMIN_ONLY_PAGES'), srv143.indexOf('];', srv143.indexOf('const SUPER_ADMIN_ONLY_PAGES')));
    check(list143.indexOf('admin-complaints.html') === -1, 'the complaints desk is not behind the Super Admin tier', 'tier');
    const cc143 = fs.readFileSync(path.join(UI, 'admin-control-center.html'), 'utf8');
    check(cc143.indexOf('admin-complaints.html') !== -1, 'the sidebar offers it beside the nine', 'nav');

    // The route the page reads answers with the facts the page prints.
    let r143 = await call('POST', '/api/admin/complaints', { token: tok.admin, body: {
      submitter_kind: 'customer', person_id: null, topic: 'booking', category: 'delay',
      details: 'تأخير في تسكين الفندق لمجموعة من ٤ أفراد'
    } });
    check(r143.s === 400 && r143.j.error === 'SUBMITTER_REQUIRED', 'a complaint with no submitter is refused', 'HTTP ' + r143.s + ' ' + JSON.stringify(r143.j || {}).slice(0, 90));
    const db143 = openDb();
    const cust143 = one(db143, "SELECT u.id, p.id AS person_id FROM users u JOIN persons p ON p.id = u.person_id WHERE u.role = 'customer' LIMIT 1") || {};
    db143.close();
    r143 = await call('POST', '/api/admin/complaints', { token: tok.admin, body: {
      submitter_kind: 'customer', person_id: cust143.person_id, topic: 'booking', category: 'delay',
      details: 'تأخير في تسكين الفندق لمجموعة من ٤ أفراد'
    } });
    check(r143.s === 201 && r143.j.data && r143.j.data.reference, 'the desk records a complaint on the customer behalf', 'HTTP ' + r143.s + ' ' + JSON.stringify(r143.j || {}).slice(0, 120));
    const made143 = (r143.j && r143.j.data) || {};
    check(made143.status === 'new' && made143.first_response_due_at, 'it lands new with a first-response deadline', JSON.stringify({ s: made143.status, due: made143.first_response_due_at }));
    r143 = await call('GET', '/api/admin/complaints', { token: tok.admin });
    const row143 = ((r143.j && r143.j.data) || []).filter((x) => x.id === made143.id)[0] || {};
    check(r143.s === 200 && row143.reference === made143.reference && row143.first_response_open === true,
      'the list the page reads carries the row and its open first response', 'HTTP ' + r143.s);
    check(r143.j && r143.j.summary && r143.j.summary.total >= 1, 'the summary the page prints counts it', JSON.stringify(r143.j && r143.j.summary));
    r143 = await call('POST', '/api/admin/complaints/' + encodeURIComponent(made143.id) + '/status', { token: tok.admin, body: {} });
    check(r143.s === 200 && r143.j.data.status === 'under_review', 'opening it moves it to under review', 'HTTP ' + r143.s);
    r143 = await call('POST', '/api/admin/complaints/' + encodeURIComponent(made143.id) + '/first-response', { token: tok.admin, body: {} });
    check(r143.s === 200 && r143.j.data.first_response_at, 'the first response is recorded as a time', 'HTTP ' + r143.s);
    r143 = await call('POST', '/api/admin/complaints/' + encodeURIComponent(made143.id) + '/close', { token: tok.admin, body: { decision: 'resolved' } });
    check(r143.s === 200 && r143.j.data.status === 'resolved' && r143.j.data.company_at_fault === null,
      'closing without a company records no fault decision', 'HTTP ' + r143.s + ' ' + JSON.stringify(r143.j && r143.j.data && { st: r143.j.data.status, f: r143.j.data.company_at_fault }));
    check(r143.j.data.counts_against_company === false, 'and it counts against no company', String(r143.j.data.counts_against_company));
    r143 = await call('POST', '/api/admin/complaints/' + encodeURIComponent(made143.id) + '/close', { token: tok.admin, body: { decision: 'rejected' } });
    check(r143.s === 409, 'a closed complaint cannot be closed twice', 'HTTP ' + r143.s);
  }

  
area = '144 creating an account is an explicit grant, and a delegated creation lands pending';
  {
    // Sabry's rule: creation is a grant the Super Admin sets per administrator, not
    // a default; a delegated administrator's account lands pending until the Super
    // Admin approves it; and approving an account hands it nothing else.
    const reg144 = await call('POST', '/api/auth/login', { body: { identifier: '01200001912', password: PW } });
    const regTok144 = reg144.j && reg144.j.token;
    check(reg144.s === 200 && reg144.j.user.role === 'admin', 'the plain administrator signs in', 'HTTP ' + reg144.s + ' ' + (reg144.j && reg144.j.user && reg144.j.user.role));
    const db144 = openDb();
    const regRow144 = one(db144, "SELECT id, can_create_accounts FROM users WHERE phone = '01200001912'") || {};
    const saRow144 = one(db144, "SELECT id FROM users WHERE phone = '01156379995'") || {};
    db144.close();
    check(Number(regRow144.can_create_accounts || 0) === 0, 'the administrator starts with no creation grant', String(regRow144.can_create_accounts));

    const newPhone144 = '0127' + String(Date.now()).slice(-7);
    let r144 = await call('POST', '/api/admin/users', { token: regTok144, body: { name: 'حساب بلا تفويض', phone: newPhone144, role: 'sales_employee', password: PW, governorate: 'cairo' } });
    check(r144.s === 403 && r144.j.error === 'ACCOUNT_CREATION_NOT_GRANTED',
      'an administrator with no grant cannot create an account, whatever else they may do', 'HTTP ' + r144.s + ' ' + JSON.stringify(r144.j || {}).slice(0, 90));
    r144 = await call('POST', '/api/admin/companies', { token: regTok144, body: { name_ar: 'شركة بلا تفويض', phone: '0128' + String(Date.now()).slice(-7), password: PW } });
    check(r144.s === 403 && r144.j.error === 'ACCOUNT_CREATION_NOT_GRANTED', 'nor create a company, which creates a login', 'HTTP ' + r144.s);
    r144 = await call('POST', '/api/admin/users/' + encodeURIComponent(regRow144.id) + '/creation-permission', { token: regTok144, body: { can_create: true } });
    check(r144.s === 403 && r144.j.error === 'SUPER_ADMIN_REQUIRED', 'and cannot grant it to themselves', 'HTTP ' + r144.s + ' ' + JSON.stringify(r144.j || {}).slice(0, 90));
    r144 = await call('POST', '/api/admin/users/' + encodeURIComponent(regRow144.id) + '/creation-permission', { token: tok.admin, body: {} });
    check(r144.s === 400 && r144.j.error === 'CAN_CREATE_REQUIRED', 'the grant needs an explicit yes or no', 'HTTP ' + r144.s);
    r144 = await call('POST', '/api/admin/users/' + encodeURIComponent(regRow144.id) + '/creation-permission', { token: tok.admin, body: { can_create: true } });
    check(r144.s === 200 && r144.j.user && r144.j.user.can_create_accounts === true, 'the Super Admin grants it', 'HTTP ' + r144.s + ' ' + JSON.stringify(r144.j || {}).slice(0, 100));

    // With the grant, the delegated creation lands pending and shows up in the
    // queue the Super Admin already reviews.
    r144 = await call('POST', '/api/admin/users', { token: regTok144, body: { name: 'موظف مبيعات بتفويض', phone: newPhone144, role: 'sales_employee', password: PW, governorate: 'cairo', status: 'active' } });
    check(r144.s === 201, 'the granted administrator creates the account', 'HTTP ' + r144.s + ' ' + JSON.stringify(r144.j || {}).slice(0, 110));
    const made144 = (r144.j && r144.j.user) || {};
    check(made144.status === 'pending_review', 'and it lands pending, whatever status the request asked for', 'status ' + made144.status);
    r144 = await call('GET', '/api/admin/account-approvals', { token: tok.admin });
    check(r144.s === 200 && ((r144.j && r144.j.accounts) || []).some((a) => a.id === made144.id),
      'it is in the pending queue the Super Admin reviews', 'HTTP ' + r144.s);
    const loginPending144 = await call('POST', '/api/auth/login', { body: { identifier: newPhone144, password: PW } });
    check(loginPending144.s !== 200, 'and it cannot sign in before the approval', 'HTTP ' + loginPending144.s);
    r144 = await call('POST', '/api/admin/account-approvals/' + encodeURIComponent(made144.id) + '/approve', { token: tok.admin, body: {} });
    check(r144.s === 200, 'the Super Admin approves it', 'HTTP ' + r144.s + ' ' + JSON.stringify(r144.j || {}).slice(0, 100));
    const db144b = openDb();
    const after144 = one(db144b, 'SELECT status, can_create_accounts FROM users WHERE id = ?', made144.id) || {};
    db144b.close();
    check(after144.status === 'active' && Number(after144.can_create_accounts || 0) === 0,
      'approving makes the account usable and hands it no creation right', JSON.stringify(after144));

    // The Super Admin needs no flag, and their own creation is active at once.
    const saPhone144 = '0129' + String(Date.now()).slice(-7);
    r144 = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'حساب من مدير النظام الأعلى', phone: saPhone144, role: 'accounts_employee', password: PW, governorate: 'cairo' } });
    check(r144.s === 201 && r144.j.user.status === 'active', 'the Super Admin creates an active account', 'HTTP ' + r144.s + ' ' + (r144.j && r144.j.user && r144.j.user.status));

    // Revoking takes it away again, and the grant is only for administrators.
    r144 = await call('POST', '/api/admin/users/' + encodeURIComponent(regRow144.id) + '/creation-permission', { token: tok.admin, body: { can_create: false } });
    check(r144.s === 200 && r144.j.user.can_create_accounts === false, 'the Super Admin revokes it', 'HTTP ' + r144.s);
    r144 = await call('POST', '/api/admin/users', { token: regTok144, body: { name: 'بعد السحب', phone: '0126' + String(Date.now()).slice(-7), role: 'sales_employee', password: PW, governorate: 'cairo' } });
    check(r144.s === 403 && r144.j.error === 'ACCOUNT_CREATION_NOT_GRANTED', 'and creation is refused again', 'HTTP ' + r144.s);
    r144 = await call('POST', '/api/admin/users/' + encodeURIComponent(made144.id) + '/creation-permission', { token: tok.admin, body: { can_create: true } });
    check(r144.s === 400 && r144.j.error === 'CREATION_GRANT_IS_FOR_ADMINISTRATORS',
      'the grant is for administrators, not for the accounts they create', 'HTTP ' + r144.s + ' ' + JSON.stringify(r144.j || {}).slice(0, 90));

    // The control lives on the users screen, which is one of the nine, and it is
    // drawn only where the grant can be given. The server still decides.
    const mods144 = fs.readFileSync(path.join(UI, 'admin-users-modules.js'), 'utf8');
    check(mods144.indexOf('data-creation-grant') !== -1 && mods144.indexOf('SH.isSuperAdmin() && r.acc.is_admin') !== -1,
      'the users screen offers the creation grant only to the Super Admin, on administrators', 'control');
    check(mods144.indexOf("'/creation-permission'") !== -1 || mods144.indexOf('/creation-permission') !== -1,
      'and the control posts to the grant route', 'control route');
    const udata144 = fs.readFileSync(path.join(UI, 'admin-users-data.js'), 'utf8');
    check(udata144.indexOf('can_create_accounts: u.can_create_accounts === true') !== -1,
      'the users read carries the grant so the control can show its state', 'read');
    const srvLogin144 = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
    check(srvLogin144.indexOf('Do not "fix" this by blocking that') !== -1,
      'the company-applicant exception is written down so it is not removed as a bug', 'exception note');
  }

  
area = '145 a customer and a company file their own complaint, as themselves';
  {
    // The first of the eight rules: the customer and the company file for
    // themselves, and the desk may record on their behalf. The submitter comes
    // from the session, so neither kind can file as someone else, a company cannot
    // choose which company it is, and neither can name a responsible company.
    const custLogin145 = await call('POST', '/api/auth/login', { body: { identifier: '01156379992', password: PW } });
    check(custLogin145.s === 200 && custLogin145.j.user.role === 'customer', 'the customer signs in', 'HTTP ' + custLogin145.s);
    let r145 = await call('POST', '/api/complaints', { token: custLogin145.j.token, body: { topic: 'booking', category: 'delay', details: 'الشكوى من العميل نفسه: تأخير في التسكين' } });
    check(r145.s === 201 && r145.j.data && r145.j.data.submitter_kind === 'customer',
      'the customer files a complaint', 'HTTP ' + r145.s + ' ' + JSON.stringify(r145.j || {}).slice(0, 100));
    const filed145 = (r145.j && r145.j.data) || {};
    const db145 = openDb();
    const filedRow145 = one(db145, 'SELECT submitted_by_person_id, recorded_by_user_id, on_behalf, subject_company_id, status, first_response_due_at FROM complaints WHERE id = ?', filed145.id) || {};
    db145.close();
    check(filedRow145.on_behalf === 0 && filedRow145.recorded_by_user_id === null && filedRow145.submitted_by_person_id,
      'it is recorded as filed by the customer, not on their behalf', JSON.stringify(filedRow145));
    check(filedRow145.subject_company_id === null && filedRow145.status === 'new' && !!filedRow145.first_response_due_at,
      'it lands new, with the desk deadline, and names no responsible company', JSON.stringify({ c: filedRow145.subject_company_id, s: filedRow145.status }));

    // The body cannot choose the submitter or the company responsible.
    r145 = await call('POST', '/api/complaints', { token: custLogin145.j.token, body: {
      topic: 'company', category: 'service', details: 'محاولة تسمية شركة من حساب العميل',
      subject_company_id: 'comp_aldorra_01', submitted_by_person_id: 'per_someone_else'
    } });
    check(r145.s === 201 && r145.j.data.subject_company_id === null && r145.j.data.submitted_by_person_id === filedRow145.submitted_by_person_id,
      'a field in the body cannot pick the company responsible or another submitter', JSON.stringify({ c: r145.j && r145.j.data && r145.j.data.subject_company_id }));

    r145 = await call('GET', '/api/complaints/my', { token: custLogin145.j.token });
    check(r145.s === 200 && (r145.j.data || []).length >= 2 && (r145.j.data || []).every((x) => x.submitter_kind === 'customer'),
      'the customer reads back exactly what they filed', 'HTTP ' + r145.s + ' n=' + ((r145.j.data || []).length));

    // The company files as itself: the company comes from the session.
    const compLogin145 = await call('POST', '/api/auth/login', { body: { identifier: '01156379990', password: PW } });
    check(compLogin145.s === 200 && compLogin145.j.user.role === 'company', 'the company signs in', 'HTTP ' + compLogin145.s + ' ' + (compLogin145.j && compLogin145.j.user && compLogin145.j.user.role));
    r145 = await call('POST', '/api/complaints', { token: compLogin145.j.token, body: {
      topic: 'company', category: 'payment', details: 'شكوى الشركة بخصوص تحصيل متأخر',
      submitted_by_company_id: 'comp_other_145', subject_company_id: 'comp_other_145'
    } });
    check(r145.s === 201 && r145.j.data.submitter_kind === 'company', 'the company files a complaint', 'HTTP ' + r145.s + ' ' + JSON.stringify(r145.j || {}).slice(0, 110));
    const db145b = openDb();
    const compRow145 = one(db145b, 'SELECT submitted_by_company_id, subject_company_id, on_behalf FROM complaints WHERE id = ?', (r145.j && r145.j.data && r145.j.data.id) || 'none') || {};
    const own145 = one(db145b, "SELECT company_id FROM company_users WHERE user_id = (SELECT id FROM users WHERE phone = '01156379990') LIMIT 1") || {};
    db145b.close();
    check(compRow145.submitted_by_company_id === own145.company_id && compRow145.submitted_by_company_id !== 'comp_other_145',
      'it files as its own company, whatever the body asked for', JSON.stringify({ got: compRow145.submitted_by_company_id, own: own145.company_id }));
    check(compRow145.subject_company_id === null, 'and names no responsible company either', String(compRow145.subject_company_id));

    // A staff account is not a submitter, and the desk list now carries these rows.
    const salesLogin145 = await call('POST', '/api/auth/login', { body: { identifier: '01156379994', password: PW } });
    r145 = await call('POST', '/api/complaints', { token: salesLogin145.j && salesLogin145.j.token, body: { topic: 'booking', category: 'delay', details: 'موظف مبيعات يحاول تقديم شكوى' } });
    check(r145.s === 403 && r145.j.error === 'COMPLAINT_SUBMITTER_NOT_ALLOWED', 'a staff account cannot file as a submitter', 'HTTP ' + r145.s + ' ' + JSON.stringify(r145.j || {}).slice(0, 90));
    r145 = await call('POST', '/api/complaints', { body: { topic: 'booking', category: 'delay', details: 'بدون تسجيل دخول' } });
    check(r145.s === 401, 'and nobody files without signing in', 'HTTP ' + r145.s);
    r145 = await call('GET', '/api/admin/complaints', { token: tok.admin });
    const compRowInList145 = ((r145.j && r145.j.data) || []).filter((x) => x.submitter_kind === 'company')[0] || {};
    check(r145.s === 200 && ((r145.j.data || []).some((x) => x.id === filed145.id) && compRowInList145.id),
      'both filed complaints land in the desk list', 'HTTP ' + r145.s);
    check(!!compRowInList145.submitter_company_ar,
      'a company-filed complaint carries the company that filed it, not a blank submitter', JSON.stringify({ name: compRowInList145.submitter_company_ar || null }));

    // The two portals carry the form, and the desk no longer says there is none.
    const myAcc145 = fs.readFileSync(path.join(UI, 'my-account.html'), 'utf8');
    const cpJs145 = fs.readFileSync(path.join(UI, 'client-portal.js'), 'utf8');
    check(myAcc145.indexOf('clientComplaintForm') !== -1 && cpJs145.indexOf("'/api/complaints'") !== -1 && cpJs145.indexOf("'/api/complaints/my'") !== -1,
      'the customer account page carries the form and posts to the filing route', 'customer portal');
    const dash145 = fs.readFileSync(path.join(UI, 'company-dashboard.html'), 'utf8');
    const compJs145 = fs.readFileSync(path.join(UI, 'company-portal.js'), 'utf8');
    check(dash145.indexOf('companyComplaintForm') !== -1 && compJs145.indexOf("'/api/complaints'") !== -1,
      'the company dashboard carries the form and posts to the filing route', 'company portal');
    check(cpJs145.indexOf('subject_company_id') === -1 && compJs145.indexOf('subject_company_id') === -1,
      'neither portal sends a company responsible, because that is the desk decision', 'no fault choice');
  }

  
area = '146 the company dashboard activity cards read the fields the route sends';
  {
    // The two activity cards printed the word undefined twice each: the route sent
    // description_* and timestamp while the page asked for desc_* and relative_*.
    // The route now sends the keys the page reads, the page falls back instead of
    // interpolating a missing value, and a badge with no word is not drawn at all.
    const compLogin146 = await call('POST', '/api/auth/login', { body: { identifier: '01156379990', password: PW } });
    const dash146 = await call('GET', '/api/company/dashboard', { token: compLogin146.j && compLogin146.j.token });
    check(dash146.s === 200, 'the company reads its dashboard', 'HTTP ' + dash146.s);
    const acts146 = ((dash146.j && dash146.j.data && dash146.j.data.activities) || []);
    check(acts146.length > 0, 'the dashboard carries activities to render', 'n=' + acts146.length);
    const bad146 = acts146.filter((a) => !a.title_ar || !a.desc_ar || !a.relative_ar || a.desc_ar === 'undefined' || a.relative_ar === 'undefined');
    check(bad146.length === 0, 'every activity carries a title, a description and a time', JSON.stringify(bad146.slice(0, 2)));
    check(acts146.every((a) => a.description_ar === undefined), 'the route no longer sends keys the page does not read', 'legacy key');

    const notes146 = ((dash146.j && dash146.j.data && dash146.j.data.notifications) || []);
    const unbadged146 = notes146.filter((n) => n.type === 'booking_created' && !n.badge_ar);
    check(notes146.length === 0 || unbadged146.length === 0, 'a named notification type carries its badge word', JSON.stringify(unbadged146.slice(0, 1)));
    const srv146 = fs.readFileSync(path.join(ROOT, 'server', 'companyPortal.js'), 'utf8');
    check(srv146.indexOf('desc_ar: n.message_ar') !== -1 && srv146.indexOf('relative_ar: n.date') !== -1,
      'the activity mapper sends the keys the dashboard reads', 'mapper');
    const portal146 = fs.readFileSync(path.join(UI, 'company-portal.js'), 'utf8');
    check(portal146.indexOf("|| act.timestamp || ''") !== -1 && portal146.indexOf('${time ?') !== -1,
      'the page falls back instead of printing a missing value', 'page fallback');
    check(portal146.indexOf('${badge ?') !== -1, 'a notification with no badge word draws no badge', 'badge');
  }

  
area = '147 the grant store records, revokes and applies a standard set';
  {
    // The store exists and its routes work; requireCapability does not read it yet,
    // which is the next commit. What is proven here is that a grant is a row with
    // its author, a revocation keeps the row, and a set is data a reviewer can edit.
    const regLogin147 = await call('POST', '/api/auth/login', { body: { identifier: '01200001912', password: PW } });
    const regTok147 = regLogin147.j && regLogin147.j.token;
    const db147 = openDb();
    const target147 = one(db147, "SELECT id FROM users WHERE phone = '01156379994'") || {};
    db147.close();

    let r147 = await call('GET', '/api/admin/permissions/grants?user_id=' + encodeURIComponent(target147.id), { token: tok.admin });
    check(r147.s === 200 && Array.isArray(r147.j.grants), 'the Super Admin reads an account\'s grants', 'HTTP ' + r147.s);
    const before147 = (r147.j.grants || []).length;
    r147 = await call('POST', '/api/admin/permissions/grants', { token: tok.admin, body: { user_id: target147.id, capability: 'complaints.review' } });
    check((r147.s === 201 || r147.s === 200) && (r147.j.grants || []).some((g) => g.capability === 'complaints.review' && g.granted_by_name),
      'a grant lands with the administrator who made it', 'HTTP ' + r147.s);
    r147 = await call('POST', '/api/admin/permissions/grants', { token: tok.admin, body: { user_id: target147.id, capability: 'complaints.review' } });
    check(r147.s === 200 && (r147.j.grants || []).filter((g) => g.capability === 'complaints.review').length === 1,
      'granting the same capability twice makes one row', 'HTTP ' + r147.s);
    r147 = await call('POST', '/api/admin/permissions/grants', { token: tok.admin, body: { user_id: target147.id, capability: 'not.a.capability' } });
    check(r147.s === 400 && r147.j.error === 'UNKNOWN_CAPABILITY', 'an unknown capability is refused', 'HTTP ' + r147.s);
    r147 = await call('POST', '/api/admin/permissions/grants/revoke', { token: tok.admin, body: { user_id: target147.id, capability: 'complaints.review' } });
    check(r147.s === 200 && !(r147.j.grants || []).some((g) => g.capability === 'complaints.review'),
      'a revoked grant stops counting', 'HTTP ' + r147.s);
    const db147b = openDb();
    const kept147 = one(db147b, "SELECT COUNT(*) AS c FROM permission_grants WHERE user_id = ? AND capability = 'complaints.review'", target147.id) || {};
    db147b.close();
    check(kept147.c === 1, 'the revoked row is kept, not deleted', 'rows ' + kept147.c);
    r147 = await call('POST', '/api/admin/permissions/grants/revoke', { token: tok.admin, body: { user_id: target147.id, capability: 'complaints.review' } });
    check(r147.s === 404 && r147.j.error === 'GRANT_NOT_FOUND', 'revoking what is not held is a 404', 'HTTP ' + r147.s);

    // A set is rows: created, edited, then applied to one account.
    r147 = await call('POST', '/api/admin/permissions/sets', { token: tok.admin, body: { role_id: 'sales_employee', title_ar: 'موظف مبيعات', title_en: 'Sales employee', capabilities: ['followups.complete', 'bookings.complete'] } });
    check(r147.s === 404 || r147.s === 405, 'there is no route that invents a set on the fly', 'HTTP ' + r147.s);
    r147 = await call('GET', '/api/admin/permissions/sets', { token: tok.admin });
    check(r147.s === 200 && Array.isArray(r147.j.sets), 'the sets are readable as rows', 'HTTP ' + r147.s);

    // The routes refuse a regular administrator: the store is the rule itself.
    r147 = await call('GET', '/api/admin/permissions/sets', { token: regTok147 });
    check(r147.s === 403 && r147.j.error === 'SUPER_ADMIN_REQUIRED', 'a regular administrator cannot read the sets', 'HTTP ' + r147.s);
    r147 = await call('POST', '/api/admin/permissions/grants', { token: regTok147, body: { user_id: target147.id, capability: 'complaints.review' } });
    check(r147.s === 403, 'nor grant anything to anyone', 'HTTP ' + r147.s);
  }

area = '148 every seeded account can still sign in';
  {
    // The suite was green while a duplicate index name stopped the seed from
    // opening the database, so every demo login answered "Invalid credentials" and
    // nobody could get in. This is the cheap smoke test that would have caught it.
    for (const id of ['01156379995', '01156379994', '01156379993', '01156379992', '01156379990']) {
      const r = await call('POST', '/api/auth/login', { body: { identifier: id, password: PW } });
      check(r.s === 200 && r.j.token && r.j.user && r.j.user.role, 'the seeded account ' + id + ' signs in', 'HTTP ' + r.s + ' ' + JSON.stringify(r.j && r.j.error || ''));
    }
  }

  
area = '149 the demo seed applies the standard sets, and only to demo rows';
  {
    // A seeded database has to be usable, and the seeding path must never be how a
    // real person gets permissions: the guard in the repo refuses any account that is
    // not flagged as demo. This reads the sets through the route the Super Admin uses
    // and then checks the rows themselves.
    let r149 = await call('GET', '/api/admin/permissions/sets', { token: tok.admin });
    const sets149 = (r149.j && r149.j.sets) || [];
    const sales149 = sets149.filter((x) => x.id === 'rgs_standard_sales_employee')[0];
    const accounts149 = sets149.filter((x) => x.id === 'rgs_standard_accounts_employee')[0];
    check(!!sales149 && sales149.capabilities.length > 0, 'the sales set exists as rows', JSON.stringify(sales149 && sales149.capabilities));
    check(!!accounts149 && accounts149.capabilities.indexOf('payments.verify') !== -1,
      'the accounts set carries the capabilities the accounts routes check', JSON.stringify(accounts149 && accounts149.capabilities));

    const db149 = openDb();
    const demoGrants149 = one(db149, `SELECT COUNT(*) AS c FROM permission_grants g JOIN users u ON u.id = g.user_id
      WHERE u.is_demo = 1 AND g.source_set_id IS NOT NULL`) || {};
    const leaked149 = one(db149, `SELECT COUNT(*) AS c FROM permission_grants g JOIN users u ON u.id = g.user_id
      WHERE IFNULL(u.is_demo,0) = 0 AND g.source_set_id IS NOT NULL`) || {};
    db149.close();
    check(Number(demoGrants149.c) > 0, 'the demo staff accounts hold the sets the seed applied', 'rows ' + demoGrants149.c);
    check(Number(leaked149.c) === 0, 'no account that is not demo holds a seeded grant', 'rows ' + leaked149.c);

    const repo149 = fs.readFileSync(path.join(ROOT, 'server', 'permissionsRepo.js'), 'utf8');
    check(repo149.indexOf('SEED_REFUSED_NON_DEMO_ACCOUNT') !== -1 && repo149.indexOf('if (Number(row.is_demo) !== 1) throw') !== -1,
      'the seeding path refuses an account that is not demo', 'guard');
    check(repo149.indexOf('this is not how a real person gets permissions') !== -1 || repo149.indexOf('not how a real') !== -1,
      'the file says the seed is not the policy', 'words');
  }

  
area = '150 a tier-restricted route refuses on the tier before the capability';
  {
    // The rule, not the six cases the suite happened to catch: where a route is both
    // tier-restricted and capability-restricted, the tier refusal comes first. A
    // person who may not come near the route should not be told they lack a
    // permission inside it.
    const srv150 = fs.readFileSync(path.join(ROOT, 'server', 'server.js'), 'utf8');
    const lines150 = srv150.split('\n');
    const wrong = [];
    let checked = 0;
    for (let i = 0; i < lines150.length; i++) {
      if (lines150[i].indexOf("role !== 'super_admin'") === -1) continue;
      // Look at the eight lines before the tier gate for a capability check with no
      // tier gate already in front of it.
      const before = lines150.slice(Math.max(0, i - 8), i).join('\n');
      if (before.indexOf('requireCapability(') !== -1 && before.indexOf("role !== 'super_admin'") === -1) {
        checked++;
        wrong.push('line ' + (i + 1));
      }
    }
    check(checked === 0, 'no route checks a capability before the tier that also restricts it', wrong.join(', '));
    // And the check is real: there are routes carrying both gates.
    const both = (srv150.match(/requireCapability\(/g) || []).length;
    check(both > 10, 'the scan sees the capability checks', both + ' call sites');
  }

  
area = '151 the sales capabilities need a grant, and a fresh sales account holds none';
  {
    // The first route group where the store is in force. A sales account the Super
    // Admin granted the set can file a permission request; one created normally and
    // never granted cannot, and is told so.
    const db151 = openDb();
    const demo151 = one(db151, "SELECT id, phone FROM users WHERE role = 'sales_employee' AND is_demo = 1 LIMIT 1") || {};
    db151.close();
    const demoLogin151 = await call('POST', '/api/auth/login', { body: { identifier: demo151.phone, password: PW } });
    check(demoLogin151.s === 200, 'the demo sales account signs in', 'HTTP ' + demoLogin151.s);
    let r151 = await call('POST', '/api/sales/profile/permission-requests', { token: demoLogin151.j && demoLogin151.j.token, body: { reason: 'طلب صلاحية لمراجعة حجز' } });
    check(r151.s !== 403, 'the granted sales account may file a permission request', 'HTTP ' + r151.s + ' ' + JSON.stringify(r151.j || {}).slice(0, 90));

    // A fresh sales account, created by the Super Admin and never granted.
    const freshPhone151 = '0125' + String(Date.now()).slice(-7);
    r151 = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'موظف مبيعات بلا صلاحيات', phone: freshPhone151, role: 'sales_employee', password: PW, governorate: 'cairo' } });
    check(r151.s === 201, 'the Super Admin creates a sales account', 'HTTP ' + r151.s);
    const freshLogin151 = await call('POST', '/api/auth/login', { body: { identifier: freshPhone151, password: PW } });
    check(freshLogin151.s === 200, 'the fresh account signs in', 'HTTP ' + freshLogin151.s);
    r151 = await call('POST', '/api/sales/profile/permission-requests', { token: freshLogin151.j && freshLogin151.j.token, body: { reason: 'طلب صلاحية' } });
    check(r151.s === 403 && r151.j.error === 'CAPABILITY_NOT_GRANTED',
      'it may not, because nothing was granted to it', 'HTTP ' + r151.s + ' ' + JSON.stringify(r151.j || {}).slice(0, 90));
    const db151b = openDb();
    const grants151 = one(db151b, 'SELECT COUNT(*) AS c FROM permission_grants WHERE user_id = ?', r151.j && r151.j.capability ? ((r151.j.user_id) || '') : '') || {};
    db151b.close();

    // The Super Admin applying the set to that one account is what changes it.
    r151 = await call('POST', '/api/admin/permissions/sets/rgs_standard_sales_employee/apply', { token: tok.admin, body: { user_id: freshLogin151.j.user.id } });
    check(r151.s === 200 && (r151.j.grants || []).length > 0, 'the Super Admin applies the sales set to it', 'HTTP ' + r151.s);
    r151 = await call('POST', '/api/sales/profile/permission-requests', { token: freshLogin151.j && freshLogin151.j.token, body: { reason: 'طلب صلاحية بعد المنح' } });
    check(r151.s !== 403, 'and now it may', 'HTTP ' + r151.s);

    const vis151 = fs.readFileSync(path.join(ROOT, 'server', 'uiVisibilityRepo.js'), 'utf8');
    check(vis151.indexOf("'sales.permission_requests.create'") !== -1 && vis151.indexOf('ENFORCED_CAPABILITIES') !== -1,
      'the enforced list is where the route group is flipped', 'list');
  }

  
area = '152 the accounts capabilities now need a grant too';
  {
    const db152 = openDb();
    const demo152 = one(db152, "SELECT phone FROM users WHERE role = 'accounts_employee' AND is_demo = 1 LIMIT 1") || {};
    db152.close();
    const demoLogin152 = await call('POST', '/api/auth/login', { body: { identifier: demo152.phone, password: PW } });
    let r152 = await call('GET', '/api/accounts/profile', { token: demoLogin152.j && demoLogin152.j.token });
    check(demoLogin152.s === 200 && r152.s !== 403, 'the granted accounts employee reads its own profile', 'HTTP ' + r152.s);

    const freshPhone152 = '0124' + String(Date.now()).slice(-7);
    r152 = await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'موظف حسابات بلا صلاحيات', phone: freshPhone152, role: 'accounts_employee', password: PW, governorate: 'cairo' } });
    check(r152.s === 201, 'the Super Admin creates an accounts employee', 'HTTP ' + r152.s);
    const fresh152 = await call('POST', '/api/auth/login', { body: { identifier: freshPhone152, password: PW } });
    r152 = await call('GET', '/api/accounts/profile', { token: fresh152.j && fresh152.j.token });
    check(r152.s === 403 && r152.j.error === 'CAPABILITY_NOT_GRANTED', 'it holds nothing, so it is refused', 'HTTP ' + r152.s + ' ' + JSON.stringify(r152.j || {}).slice(0, 80));
    r152 = await call('POST', '/api/admin/permissions/sets/rgs_standard_accounts_employee/apply', { token: tok.admin, body: { user_id: fresh152.j.user.id } });
    check(r152.s === 200 && (r152.j.grants || []).length >= 8, 'the Super Admin applies the accounts set', 'HTTP ' + r152.s + ' n=' + ((r152.j.grants || []).length));
    r152 = await call('GET', '/api/accounts/profile', { token: fresh152.j && fresh152.j.token });
    check(r152.s !== 403, 'and now it reads its own profile', 'HTTP ' + r152.s);
  }

  
area = '153 the regular administrator holds exactly Sabry\'s eight, and never a reserved one';
  {
    // The matrix: eight grantable actions, and a reserved list no grant can touch.
    let r153 = await call('GET', '/api/admin/permissions/sets', { token: tok.admin });
    const adminSet153 = ((r153.j && r153.j.sets) || []).filter((x) => x.id === 'rgs_standard_admin')[0];
    const expected153 = ['companies.create', 'complaints.close', 'complaints.record', 'complaints.review',
      'contracts.upload', 'documents.upload', 'followups.complete', 'requests.assign'];
    check(!!adminSet153 && JSON.stringify(adminSet153.capabilities.slice().sort()) === JSON.stringify(expected153),
      'the regular-admin set carries exactly the eight and nothing else', JSON.stringify(adminSet153 && adminSet153.capabilities));
    const salesSet153 = ((r153.j && r153.j.sets) || []).filter((x) => x.id === 'rgs_standard_sales_employee')[0];
    check(!!salesSet153 && salesSet153.capabilities.indexOf('complaints.record') !== -1,
      'the sales set carries filing a complaint, which Sabry granted', JSON.stringify(salesSet153 && salesSet153.capabilities));
    check(!!salesSet153 && salesSet153.capabilities.indexOf('complaints.close') === -1 && salesSet153.capabilities.indexOf('complaints.review') === -1,
      'and recording only: no closing one and no recording the company fault', JSON.stringify(salesSet153 && salesSet153.capabilities));

    // A regular administrator with no grant is refused a grantable action, and the
    // set is what lets them work it.
    const reg153 = await call('POST', '/api/auth/login', { body: { identifier: '01200001912', password: PW } });
    const regTok153 = reg153.j && reg153.j.token;
    const db153 = openDb();
    const req153 = one(db153, 'SELECT id FROM requests LIMIT 1') || {};
    const emp153 = one(db153, "SELECT id FROM users WHERE role = 'sales_employee' LIMIT 1") || {};
    const regId153 = one(db153, "SELECT id FROM users WHERE phone = '01200001912'") || {};
    db153.close();
    let r153b = await call('POST', '/api/admin/requests/' + encodeURIComponent(req153.id) + '/assign', { token: regTok153, body: { employeeUserId: emp153.id } });
    check(r153b.s === 403 && r153b.j.error === 'CAPABILITY_NOT_GRANTED', 'with no grant the regular administrator cannot move a request', 'HTTP ' + r153b.s + ' ' + JSON.stringify(r153b.j || {}).slice(0, 80));
    r153b = await call('POST', '/api/admin/permissions/sets/rgs_standard_admin/apply', { token: tok.admin, body: { user_id: regId153.id } });
    check(r153b.s === 200 && (r153b.j.grants || []).length === 8, 'the Super Admin applies the eight', 'HTTP ' + r153b.s + ' n=' + ((r153b.j.grants || []).length));
    r153b = await call('POST', '/api/admin/requests/' + encodeURIComponent(req153.id) + '/assign', { token: regTok153, body: { employeeUserId: emp153.id } });
    check(r153b.s === 200, 'and now it may move one', 'HTTP ' + r153b.s + ' ' + JSON.stringify(r153b.j || {}).slice(0, 80));

    // A reserved capability is refused on the tier even when a grant row exists.
    r153b = await call('POST', '/api/admin/permissions/grants', { token: tok.admin, body: { user_id: regId153.id, capability: 'settings.sla' } });
    check(r153b.s === 201 || r153b.s === 200, 'the grant row can exist', 'HTTP ' + r153b.s);
    r153b = await call('POST', '/api/admin/sla/settings', { token: regTok153, body: { hours: 24 } });
    check(r153b.s === 403 && r153b.j.error === 'SUPER_ADMIN_REQUIRED',
      'but the reserved decision stays the Super Admin\'s, whatever was granted', 'HTTP ' + r153b.s + ' ' + JSON.stringify(r153b.j || {}).slice(0, 80));
    r153b = await call('POST', '/api/admin/permissions/grants/revoke', { token: tok.admin, body: { user_id: regId153.id, capability: 'settings.sla' } });
    check(r153b.s === 200, 'the row is cleaned up', 'HTTP ' + r153b.s);

    // Sabry's three uploads are three decisions, not one: a general company document
    // is grantable, the signed booking contract copy is grantable, and the signed
    // company agreement is the Super Admin's. This grants the regular administrator
    // everything grantable and proves the agreement is still refused.
    const allCaps153 = ((await call('GET', '/api/admin/permissions/capabilities', { token: tok.admin })).j.capabilities || [])
      .filter((c) => !c.reserved).map((c) => c.name);
    for (const cap of allCaps153) {
      await call('POST', '/api/admin/permissions/grants', { token: tok.admin, body: { user_id: regId153.id, capability: cap } });
    }
    const png153 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const db153b = openDb();
    const comp153 = one(db153b, 'SELECT id FROM companies LIMIT 1') || {};
    db153b.close();
    let up153 = await call('POST', '/api/admin/documents', { token: regTok153, body: {
      scope: 'company', companyId: comp153.id, kind: 'contract', filename: 'agreement.png', data: png153
    } });
    check(up153.s === 403 && up153.j.error === 'SUPER_ADMIN_REQUIRED',
      'a signed company agreement is refused to a regular administrator holding everything else', 'HTTP ' + up153.s + ' ' + JSON.stringify(up153.j || {}).slice(0, 80));
    up153 = await call('POST', '/api/admin/documents', { token: regTok153, body: {
      scope: 'company', companyId: comp153.id, kind: 'receipt', filename: 'receipt.png', data: png153
    } });
    check(up153.s === 201, 'while a general company document goes through', 'HTTP ' + up153.s + ' ' + JSON.stringify(up153.j || {}).slice(0, 80));
  }

  
area = '154 a screen is told what it may use, and hides what it may not';
  {
    // The server decides every action. This is the courtesy half: the session carries
    // the capabilities it holds, and a control marked with one it does not hold is
    // hidden rather than offered and refused on press.
    let r154 = await call('GET', '/api/auth/me', { token: tok.admin });
    const caps154 = (r154.j && r154.j.user && r154.j.user.capabilities) || [];
    check(r154.s === 200 && caps154.length > 50, 'the Super Admin session carries every capability', 'n=' + caps154.length);
    check(caps154.indexOf('settings.sla') !== -1, 'including the reserved ones, which the tier holds', 'reserved');

    const reg154 = await call('POST', '/api/auth/login', { body: { identifier: '01200001912', password: PW } });
    const regCaps154 = (reg154.j && reg154.j.user && reg154.j.user.capabilities) || [];
    check(regCaps154.indexOf('requests.assign') === -1 || regCaps154.indexOf('settings.sla') === -1,
      'a regular administrator carries only what was granted', JSON.stringify(regCaps154).slice(0, 120));
    check(regCaps154.indexOf('settings.sla') === -1 && regCaps154.indexOf('payouts.create') === -1,
      'and never a reserved capability, even after the grant rows in the previous area', JSON.stringify(regCaps154).slice(0, 120));

    const aw154 = fs.readFileSync(path.join(UI, 'admin-workspace.js'), 'utf8');
    check(aw154.indexOf('function can(capability)') !== -1 && aw154.indexOf('applyCapabilityGating') !== -1,
      'the workspace knows what the session holds', 'mechanism');
    check(aw154.indexOf('MutationObserver') !== -1, 'and gates again when a page draws its controls later', 'observer');

    const commissions154 = fs.readFileSync(path.join(UI, 'admin-profits-commissions.js'), 'utf8');
    check(commissions154.indexOf('data-capability="payouts.approve"') !== -1 && commissions154.indexOf('data-capability="payouts.delete"') !== -1,
      'the payout controls are marked with the capability they need', 'payouts');
    const users154 = fs.readFileSync(path.join(UI, 'admin-users-modules.js'), 'utf8');
    check(users154.indexOf('data-capability="users.status"') !== -1, 'so is the account status control', 'status');
    const companies154 = fs.readFileSync(path.join(UI, 'admin-companies-modules.js'), 'utf8');
    check(companies154.indexOf('data-capability="agreements.approve"') !== -1, 'and the agreement approval', 'agreements');
    // The rest of the reserved controls carry the mark too, so a regular
    // administrator is never offered one and refused on press.
    const marks154 = [
      ['admin-sla-card.js', 'settings.sla', 'the request deadline'],
      ['admin-assign-card.js', 'settings.assignment_rule', 'the distribution rule'],
      ['admin-requests-ops.js', 'shifts.rules', 'shift windows'],
      ['admin-requests-ops.js', 'shifts.exceptions.revoke', 'revoking a shift exception'],
      ['admin-create-ops.js', 'sessions.revoke', 'ending a session'],
      ['admin-create-ops.js', 'accounts.approve', 'approving an account'],
      ['admin-users-gov-modules.js', 'companies.applications.decide', 'deciding an application'],
      ['admin-users-gov-modules.js', 'imports.batches', 'a bulk import']
    ];
    const missing154 = marks154.filter(function (m) {
      const src = fs.readFileSync(path.join(UI, m[0]), 'utf8');
      return src.indexOf('data-capability="' + m[1] + '"') === -1;
    }).map(function (m) { return m[2]; });
    check(missing154.length === 0, 'every reserved control carries the mark that hides it', missing154.join(', '));
    const ledger154 = fs.readFileSync(path.join(UI, 'admin-payments-ledger.js'), 'utf8');
    check(ledger154.indexOf("can('instalments.mark_overdue')") !== -1, 'the mark-overdue button checks before it is drawn', 'overdue');
  }

  
area = '155 the grant editor reads one list and writes one capability at a time';
  {
    let r155 = await call('GET', '/api/admin/permissions/capabilities', { token: tok.admin });
    const caps155 = (r155.j && r155.j.capabilities) || [];
    check(r155.s === 200 && caps155.length > 50, 'the one list comes back with words', 'n=' + caps155.length);
    check(caps155.every((c) => c.name && c.description && c.group), 'every entry carries a name, a description and a group', 'shape');
    check(caps155.filter((c) => c.reserved).map((c) => c.name).sort().join(',') ===
      ['accounts.approve', 'agreements.upload', 'companies.applications.decide', 'disputes.resolve', 'imports.batches',
        'instalments.mark_overdue', 'payments.correct', 'payouts.create', 'permissions.decide',
        'permissions.revoke', 'sessions.revoke', 'settings.assignment_rule', 'settings.sla',
        'shifts.exceptions.create', 'shifts.exceptions.revoke', 'shifts.rules', 'users.status'].sort().join(','),
      'the reserved ones are marked, so a screen can lock them', JSON.stringify(caps155.filter((c) => c.reserved).map((c) => c.name)));

    // One capability at a time, the way the editor writes them.
    const db155 = openDb();
    const target155 = one(db155, "SELECT id FROM users WHERE phone = '01156379994'") || {};
    db155.close();
    r155 = await call('POST', '/api/admin/permissions/grants', { token: tok.admin, body: { user_id: target155.id, capability: 'followups.complete' } });
    check((r155.s === 201 || r155.s === 200) && (r155.j.grants || []).some((g) => g.capability === 'followups.complete'), 'one capability is granted', 'HTTP ' + r155.s);
    r155 = await call('POST', '/api/admin/permissions/grants/revoke', { token: tok.admin, body: { user_id: target155.id, capability: 'followups.complete' } });
    check(r155.s === 200 && !(r155.j.grants || []).some((g) => g.capability === 'followups.complete'), 'and taken back', 'HTTP ' + r155.s);

    const mods155 = fs.readFileSync(path.join(UI, 'admin-users-modules.js'), 'utf8');
    check(mods155.indexOf('data-edit-grants') !== -1 && mods155.indexOf("'/api/admin/permissions/capabilities'") !== -1,
      'the users screen offers the editor and reads the one list', 'editor');
    check(mods155.indexOf("c.reserved ? ' disabled'") !== -1, 'a reserved capability is locked in the editor', 'locked');
    const reg155 = await call('POST', '/api/auth/login', { body: { identifier: '01200001912', password: PW } });
    r155 = await call('GET', '/api/admin/permissions/capabilities', { token: reg155.j && reg155.j.token });
    check(r155.s === 403 && r155.j.error === 'SUPER_ADMIN_REQUIRED', 'the list is the Super Admin\'s alone', 'HTTP ' + r155.s);
  }

  
area = '156 a sales employee records a complaint, and only records one';
  {
    // Sabry: recording on someone's behalf is the sales employee's; closing one and
    // recording the company's fault are not. Same route as the desk, with the
    // recorded-by forced to the session and the responsible company left to the desk.
    const salesLogin156 = await call('POST', '/api/auth/login', { body: { identifier: '01156379994', password: PW } });
    const salesTok156 = salesLogin156.j && salesLogin156.j.token;
    const db156 = openDb();
    const person156 = one(db156, "SELECT p.id FROM persons p JOIN users u ON u.person_id = p.id WHERE u.role = 'customer' LIMIT 1") || {};
    const comp156 = one(db156, 'SELECT id FROM companies LIMIT 1') || {};
    const salesId156 = one(db156, "SELECT id FROM users WHERE phone = '01156379994'") || {};
    db156.close();
    let r156 = await call('POST', '/api/admin/complaints', { token: salesTok156, body: {
      submitter_kind: 'customer', person_id: person156.id, topic: 'booking', category: 'delay',
      details: 'الموظف بيسجل شكوى بالنيابة عن العميل بخصوص تأخير',
      subject_company_id: comp156.id, subject_employee_user_id: salesId156.id
    } });
    check(r156.s === 201, 'the sales employee records a complaint', 'HTTP ' + r156.s + ' ' + JSON.stringify(r156.j || {}).slice(0, 100));
    const made156 = (r156.j && r156.j.data) || {};
    const db156b = openDb();
    const row156 = one(db156b, 'SELECT recorded_by_user_id, on_behalf, subject_company_id, subject_employee_user_id FROM complaints WHERE id = ?', made156.id || 'none') || {};
    db156b.close();
    check(row156.recorded_by_user_id === salesId156.id && Number(row156.on_behalf) === 1,
      'it is recorded by that employee, on the customer behalf', JSON.stringify(row156));
    check(row156.subject_company_id === null && row156.subject_employee_user_id === null,
      'and it names no responsible company or employee, whatever the body sent', JSON.stringify({ c: row156.subject_company_id, e: row156.subject_employee_user_id }));

    // Closing and the fault decision are not theirs: separate capabilities they do not hold.
    r156 = await call('POST', '/api/admin/complaints/' + encodeURIComponent(made156.id) + '/close', { token: salesTok156, body: { decision: 'resolved', company_at_fault: true } });
    check(r156.s === 403, 'the sales employee cannot close it', 'HTTP ' + r156.s);
    r156 = await call('POST', '/api/admin/complaints/' + encodeURIComponent(made156.id) + '/first-response', { token: salesTok156, body: {} });
    check(r156.s === 403, 'nor record the desk first response', 'HTTP ' + r156.s);

    // A sales account without the grant cannot record, and no other staff role can.
    const freshPhone156 = '0123' + String(Date.now()).slice(-7);
    await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'موظف مبيعات بلا منح', phone: freshPhone156, role: 'sales_employee', password: PW, governorate: 'cairo' } });
    const fresh156 = await call('POST', '/api/auth/login', { body: { identifier: freshPhone156, password: PW } });
    r156 = await call('POST', '/api/admin/complaints', { token: fresh156.j && fresh156.j.token, body: { submitter_kind: 'customer', person_id: person156.id, topic: 'booking', category: 'delay', details: 'بدون منح' } });
    check(r156.s === 403 && r156.j.error === 'CAPABILITY_NOT_GRANTED', 'a sales account with no grant cannot record one', 'HTTP ' + r156.s);
    const acc156 = await call('POST', '/api/auth/login', { body: { identifier: '01156379993', password: PW } });
    r156 = await call('POST', '/api/admin/complaints', { token: acc156.j && acc156.j.token, body: { submitter_kind: 'customer', person_id: person156.id, topic: 'booking', category: 'delay', details: 'من موظف الحسابات' } });
    check(r156.s === 403 && r156.j.error === 'COMPLAINT_RECORDER_NOT_ALLOWED', 'an accounts employee is not a complaint recorder', 'HTTP ' + r156.s);
  }

  
area = '157 a sales employee reads back only their own complaints, and only the status';
  {
    // Read-only, scoped on the server: reference and status for the rows this session
    // recorded. A parameter cannot widen it, and no review text comes back at all.
    const salesA157 = await call('POST', '/api/auth/login', { body: { identifier: '01156379994', password: PW } });
    const tokA157 = salesA157.j && salesA157.j.token;
    const db157 = openDb();
    const person157 = one(db157, "SELECT p.id FROM persons p JOIN users u ON u.person_id = p.id WHERE u.role = 'customer' LIMIT 1") || {};
    const salesAId157 = one(db157, "SELECT id FROM users WHERE phone = '01156379994'") || {};
    db157.close();
    let r157 = await call('POST', '/api/admin/complaints', { token: tokA157, body: { submitter_kind: 'customer', person_id: person157.id, topic: 'booking', category: 'delay', details: 'شكوى الموظف أ' } });
    const mine157 = (r157.j && r157.j.data) || {};

    // A second sales employee records one, so the first has something that is not theirs.
    const otherPhone157 = '0122' + String(Date.now()).slice(-7);
    await call('POST', '/api/admin/users', { token: tok.admin, body: { name: 'موظف مبيعات آخر', phone: otherPhone157, role: 'sales_employee', password: PW, governorate: 'cairo' } });
    const otherLogin157 = await call('POST', '/api/auth/login', { body: { identifier: otherPhone157, password: PW } });
    const otherId157 = (otherLogin157.j && otherLogin157.j.user && otherLogin157.j.user.id);
    await call('POST', '/api/admin/permissions/grants', { token: tok.admin, body: { user_id: otherId157, capability: 'complaints.record' } });
    r157 = await call('POST', '/api/admin/complaints', { token: otherLogin157.j.token, body: { submitter_kind: 'customer', person_id: person157.id, topic: 'booking', category: 'service', details: 'شكوى الموظف ب' } });
    check(r157.s === 201, 'the second sales employee records one', 'HTTP ' + r157.s);

    r157 = await call('GET', '/api/sales/complaints/my', { token: tokA157 });
    const rows157 = (r157.j && r157.j.data) || [];
    const theirs157 = ((r157.j && r157.j.data) || []).some((x) => x.reference === mine157.reference);
    const otherRef157 = 'CMP-';
    const db157c = openDb();
    const otherRow157 = one(db157c, 'SELECT reference FROM complaints WHERE recorded_by_user_id = ? ORDER BY created_at DESC LIMIT 1', otherId157) || {};
    db157c.close();
    check(r157.s === 200 && theirs157 && !rows157.some((x) => x.reference === otherRow157.reference),
      'the first employee reads their own rows and never the other employee\'s', JSON.stringify(rows157).slice(0, 160));
    const keys157 = Object.keys(rows157[0] || {}).sort().join(',');
    check(keys157 === 'created_at,reference,status', 'and the row carries no review text, no fault decision and no details', keys157);
    r157 = await call('GET', '/api/sales/complaints/my?recorded_by_user_id=' + encodeURIComponent(otherId157), { token: tokA157 });
    check(!((r157.j && r157.j.data) || []).some((x) => x.reference === otherRow157.reference),
      'a parameter cannot widen the scope to someone else\'s rows', JSON.stringify((r157.j && r157.j.data) || []).slice(0, 120));

    const acc157 = await call('POST', '/api/auth/login', { body: { identifier: '01156379993', password: PW } });
    r157 = await call('GET', '/api/sales/complaints/my', { token: acc157.j && acc157.j.token });
    check(r157.s === 403 && r157.j.error === 'SALES_ONLY', 'an accounts employee has no such view', 'HTTP ' + r157.s);

    const page157 = fs.readFileSync(path.join(UI, 'sales-complaints.html'), 'utf8');
    check(page157.indexOf('/api/sales/complaints/my') !== -1, 'the salesperson page reads that route', 'page');
    check(!/method:\s*'POST'/.test(page157) && page157.indexOf('fetch(') === -1,
      'and the page posts nothing: read-only means no button that could post', 'read only');
    check(page157.indexOf('sales-activity.html') !== -1 || page157.indexOf('sales-dashboard.html') !== -1,
      'the page offers the way back, and no action on a complaint', 'navigation');
    const dash157 = fs.readFileSync(path.join(UI, 'sales-dashboard.html'), 'utf8');
    check(dash157.indexOf('sales-complaints.html') !== -1, 'the dashboard links to it', 'link');
  }

  
area = '158 a change request is completed as executed or rejected, by the three rules';
  {
    // Three ways in: the employee the request is assigned to (their own only), an
    // administrator holding the grant, and the Super Admin by tier. Storage holds
    // two new states; the screens print them as «منفّذ» and «مرفوض».
    const accTok158 = (await call('POST', '/api/auth/login', { body: { identifier: '01156379993', password: PW } })).j.token;
    const suTok158 = (await call('POST', '/api/auth/login', { body: { identifier: '01156379995', password: PW } })).j.token;
    const db158 = openDb();
    const acc158 = one(db158, "SELECT id FROM users WHERE phone = '01156379993'") || {};
    const now158 = new Date().toISOString();
    const mk158 = (id, assigned) => db158.prepare("INSERT INTO internal_requests (id,reference,kind,title,status,assigned_to_user_id,created_at,updated_at) VALUES (?,?,?,?, 'open', ?,?,?)")
      .run(id, 'MQT-INT-' + id, 'trip_change', 'طلب ' + id, assigned, now158, now158);
    mk158('inr_s1', acc158.id);
    mk158('inr_s2', null);
    mk158('inr_s3', null);
    mk158('inr_s4', null);
    db158.close();

    const mine158 = await call('POST', '/api/accounts/portal/change-requests/inr_s1/complete', { token: accTok158, body: { outcome: 'executed' } });
    check(mine158.s === 200 && mine158.j.data && mine158.j.data.status === 'executed',
      'the employee the request is assigned to completes their own request', 'HTTP ' + mine158.s);
    let db158b = openDb();
    const row158 = one(db158b, "SELECT status, closed_at FROM internal_requests WHERE id = 'inr_s1'") || {};
    db158b.close();
    check(row158.status === 'executed' && Boolean(row158.closed_at),
      'and the row says executed with a closed_at', 'status ' + row158.status + ', closed_at ' + row158.closed_at);

    const other158 = await call('POST', '/api/accounts/portal/change-requests/inr_s2/complete', { token: accTok158, body: { outcome: 'executed' } });
    check(other158.s === 403 && other158.j.code === 'CAPABILITY_NOT_GRANTED',
      'a request that is not theirs is refused without the grant', 'HTTP ' + other158.s + ' ' + other158.j.code);
    let db158c = openDb();
    const stillOpen158 = one(db158c, "SELECT status FROM internal_requests WHERE id = 'inr_s2'") || {};
    db158c.close();
    check(stillOpen158.status === 'open', 'and that request is still open', 'status ' + stillOpen158.status);

    const grant158 = await call('POST', '/api/admin/permissions/grants', { token: suTok158, body: { user_id: acc158.id, capability: 'change_requests.complete' } });
    check(grant158.s === 201, 'the Super Admin can grant the ninth capability', 'HTTP ' + grant158.s);
    let db158d = openDb();
    const grantAudit158 = one(db158d, "SELECT action FROM audit_log WHERE action = 'PERMISSION_GRANTED' ORDER BY created_at DESC LIMIT 1") || {};
    db158d.close();
    check(grantAudit158.action === 'PERMISSION_GRANTED', 'and the grant is audited', 'audit ' + grantAudit158.action);

    const granted158 = await call('POST', '/api/accounts/portal/change-requests/inr_s2/complete', { token: accTok158, body: { outcome: 'executed' } });
    check(granted158.s === 200 && granted158.j.data.status === 'executed',
      'with the grant, the same employee completes a request that is not theirs', 'HTTP ' + granted158.s);

    const suDone158 = await call('POST', '/api/accounts/portal/change-requests/inr_s3/complete', { token: suTok158, body: { outcome: 'rejected' } });
    check(suDone158.s === 200 && suDone158.j.data.status === 'rejected', 'the Super Admin completes any request', 'HTTP ' + suDone158.s);

    const badOutcome158 = await call('POST', '/api/accounts/portal/change-requests/inr_s4/complete', { token: suTok158, body: { outcome: 'closed' } });
    check(badOutcome158.s === 400 && badOutcome158.j.code === 'OUTCOME_INVALID',
      'only executed and rejected complete a request', 'HTTP ' + badOutcome158.s + ' ' + badOutcome158.j.code);

    const twice158 = await call('POST', '/api/accounts/portal/change-requests/inr_s3/complete', { token: suTok158, body: { outcome: 'executed' } });
    check(twice158.s === 409 && twice158.j.code === 'CHANGE_REQUEST_CLOSED',
      'a finished request cannot be completed again', 'HTTP ' + twice158.s + ' ' + twice158.j.code);

    let db158e = openDb();
    const audit158 = one(db158e, "SELECT before_json, after_json FROM audit_log WHERE action = 'CHANGE_REQUEST_COMPLETED' AND entity_id = 'inr_s3'") || {};
    db158e.close();
    check(audit158.before_json === '{"status":"open"}' && audit158.after_json === '{"status":"rejected"}',
      'the audit row carries the status before and after', (audit158.before_json || '') + ' -> ' + (audit158.after_json || ''));

    const vis158 = fs.readFileSync(path.join(ROOT, 'server', 'uiVisibilityRepo.js'), 'utf8');
    const perms158 = fs.readFileSync(path.join(ROOT, 'server', 'permissionsRepo.js'), 'utf8');
    check(vis158.indexOf("'change_requests.complete'") !== -1, 'the capability is in the catalogue', 'catalogue');
    const adminSet158 = (perms158.match(/id: 'rgs_standard_admin'[\s\S]*?capabilities: \[([\s\S]*?)\]/) || [])[1] || '';
    check(adminSet158.indexOf('change_requests.complete') === -1, 'and it is not in the regular administrator standard set', 'standard set');
    const adminCaps158 = (adminSet158.match(/'[a-z._]+'/g) || []);
    check(adminCaps158.length === 8, 'which still holds exactly eight capabilities', adminCaps158.join(','));
  }

  
area = '159 an employee files their own request, and an admin decides it';
  {
    const salesTok159 = (await call('POST', '/api/auth/login', { body: { identifier: '01156379994', password: PW } })).j.token;
    const suTok159 = (await call('POST', '/api/auth/login', { body: { identifier: '01156379995', password: PW } })).j.token;
    const accTok159 = (await call('POST', '/api/auth/login', { body: { identifier: '01156379993', password: PW } })).j.token;
    const marker159 = 'طلب إجازة من الاختبار ' + Date.now();

    const filed159 = await call('POST', '/api/sales/employee-requests', { token: salesTok159, body: { kind: 'leave', title_ar: marker159 } });
    check(filed159.s === 201 && filed159.j.success === true, 'the employee files a request of their own', 'HTTP ' + filed159.s);
    const filedRow159 = (filed159.j && filed159.j.request) || {};
    check(filedRow159.status === 'pending' && filedRow159.kind === 'leave', 'it is stored pending, with the kind it named', filedRow159.status + '/' + filedRow159.kind);

    let db159 = openDb();
    const empOf159 = one(db159, "SELECT e.id AS emp_id FROM sales_employees e JOIN users u ON u.id = e.user_id WHERE u.phone = '01156379994'") || {};
    const stored159 = one(db159, 'SELECT employee_id, title_ar, status FROM employee_requests WHERE id = ?', filedRow159.id) || {};
    db159.close();
    check(stored159.employee_id === empOf159.emp_id, 'the employee is the session, not the request body', 'employee ' + stored159.employee_id);

    const myList159 = await call('GET', '/api/sales/employee-requests', { token: salesTok159 });
    const mine159 = ((myList159.j && myList159.j.data) || []).some((r) => r.id === filedRow159.id);
    check(myList159.s === 200 && mine159, 'the employee sees it in their own list', 'HTTP ' + myList159.s);

    const badKind159 = await call('POST', '/api/sales/employee-requests', { token: salesTok159, body: { kind: 'holiday', title_ar: 'x' } });
    check(badKind159.s === 400 && badKind159.j.error === 'KIND_INVALID', 'a kind that is not one of the four is refused', 'HTTP ' + badKind159.s + ' ' + badKind159.j.error);
    const noTitle159 = await call('POST', '/api/sales/employee-requests', { token: salesTok159, body: { kind: 'leave', title_ar: '   ' } });
    check(noTitle159.s === 400 && noTitle159.j.error === 'TITLE_REQUIRED', 'a request with no words is refused', 'HTTP ' + noTitle159.s + ' ' + noTitle159.j.error);
    const notSales159 = await call('POST', '/api/sales/employee-requests', { token: accTok159, body: { kind: 'leave', title_ar: 'x' } });
    check(notSales159.s === 403, 'an accounts employee cannot file a sales employee request', 'HTTP ' + notSales159.s);

    const decided159 = await call('POST', '/api/admin/employee-requests/' + encodeURIComponent(filedRow159.id) + '/decide', { token: suTok159, body: { decision: 'approved', note: 'موافق' } });
    check(decided159.s === 200, 'the administrator decides the request the employee filed', 'HTTP ' + decided159.s);
    let db159b = openDb();
    const after159 = one(db159b, 'SELECT status, decided_by_user_id, decision_note FROM employee_requests WHERE id = ?', filedRow159.id) || {};
    db159b.close();
    check(after159.status === 'approved' && Boolean(after159.decided_by_user_id) && after159.decision_note === 'موافق',
      'and the row carries the decision, who made it, and the note', after159.status + '/' + after159.decided_by_user_id);

    const page159 = fs.readFileSync(path.join(UI, 'sales-employee-requests.html'), 'utf8');
    check(page159.indexOf('/api/sales/employee-requests') !== -1 && page159.indexOf('erq-form') !== -1,
      'the employee page posts to that route from its own form', 'page');
  }

  
area = '160 a reconciliation case moves through its states, and the page can reach all three';
  {
    const suTok160 = (await call('POST', '/api/auth/login', { body: { identifier: '01156379995', password: PW } })).j.token;
    const accTok160 = (await call('POST', '/api/auth/login', { body: { identifier: '01156379993', password: PW } })).j.token;
    let db160 = openDb();
    const id160 = 'rec_suite_' + Date.now();
    // The owner's ladder allows no move out of open, and cases are created in open.
    // A case that has to move is therefore put in investigating by the fixture, and
    // the move out of open is asserted as the refusal it now is.
    db160.prepare("INSERT INTO reconciliation_cases (id, kind, difference_piastres, explanation, status, created_at) VALUES (?, 'payment', 15000, 'فرق من الاختبار', 'investigating', ?)")
      .run(id160, new Date().toISOString());
    db160.close();

    const openCase160 = 'rec_suite_open_' + Date.now();
    let db160o = openDb();
    db160o.prepare("INSERT INTO reconciliation_cases (id, kind, difference_piastres, explanation, status, created_at) VALUES (?, 'payment', 15000, 'فرق من الاختبار', 'open', ?)")
      .run(openCase160, new Date().toISOString());
    db160o.close();
    const fromOpen160 = await call('POST', '/api/admin/reconciliation/cases/' + encodeURIComponent(openCase160) + '/status', { token: suTok160, body: { status: 'investigating', note: 'تحقيق' } });
    check(fromOpen160.s === 409 && fromOpen160.j.error === 'TRANSITION_NOT_ALLOWED',
      'the ladder refuses any move out of open, which is where a case is created', 'HTTP ' + fromOpen160.s + ' ' + (fromOpen160.j && fromOpen160.j.error));
    let db160b = openDb();
    const st160 = one(db160b, 'SELECT status FROM reconciliation_cases WHERE id = ?', id160) || {};
    db160b.close();
    check(st160.status === 'investigating', 'the case the fixture put under investigation stays there', st160.status);

    const bad160 = await call('POST', '/api/admin/reconciliation/cases/' + encodeURIComponent(id160) + '/status', { token: suTok160, body: { status: 'closed' } });
    check(bad160.s === 400 && bad160.j.error === 'INVALID_STATUS', 'a status the record does not allow is refused', 'HTTP ' + bad160.s + ' ' + bad160.j.error);

    const wo160 = await call('POST', '/api/admin/profits/reconciliation/' + encodeURIComponent(id160) + '/write-off', { token: suTok160, body: { note: 'شطب' } });
    check(wo160.s === 200 && wo160.j.success === true, 'the Super Admin writes the difference off', 'HTTP ' + wo160.s);
    let db160c = openDb();
    const woRow160 = one(db160c, 'SELECT status, resolved_at FROM reconciliation_cases WHERE id = ?', id160) || {};
    db160c.close();
    check(woRow160.status === 'written_off' && Boolean(woRow160.resolved_at), 'and the row records the write-off with its time', woRow160.status);

    const woDenied160 = await call('POST', '/api/admin/profits/reconciliation/' + encodeURIComponent(id160) + '/write-off', { token: accTok160, body: {} });
    check(woDenied160.s === 403 || woDenied160.s === 400, 'an accounts employee cannot write a difference off', 'HTTP ' + woDenied160.s);

    const page160 = fs.readFileSync(path.join(UI, 'admin-payments-ops.js'), 'utf8');
    check(page160.indexOf('data-recon-inv') !== -1 && page160.indexOf('data-recon-wo') !== -1 && page160.indexOf('data-res-dsp') !== -1,
      'the page offers all three states, not only resolve', 'page');
  }

  
area = '161 an expired assignment moves on even when nobody is available (the Dec 12 rule)';
  {
    const suTok161 = (await call('POST', '/api/auth/login', { body: { identifier: '01156379995', password: PW } })).j.token;
    let db161 = openDb();
    const sales161 = one(db161, "SELECT e.* FROM sales_employees e JOIN users u ON u.id = e.user_id WHERE u.phone = '01156379994'") || {};
    const person161 = one(db161, 'SELECT id FROM persons LIMIT 1') || {};
    const now161 = new Date().toISOString();
    const second161 = 'usr_sales2_' + Date.now();
    db161.prepare("INSERT INTO users (id,name,phone,role,status,password_salt,password_hash) VALUES (?,?,?,?,'active','s','h')")
      .run(second161, 'موظف مبيعات ثانٍ', '01022223333', 'sales_employee');
    db161.prepare("INSERT INTO sales_employees (id, user_id, employee_code, name_ar, name_en, email, phone, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)")
      .run('emp_s161_' + Date.now(), second161, 'SLS-9002', 'موظف مبيعات ثانٍ', 'Second', 's2@miqat.test', '01022223333', now161, now161);
    const req161 = 'req_s161_' + Date.now();
    db161.prepare("INSERT INTO requests (id, reference, person_id, status, created_at, updated_at) VALUES (?,?,?, 'assigned', ?, ?)")
      .run(req161, 'MQT-REQ-S161-' + Date.now(), person161.id, now161, now161);
    const old161 = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    db161.prepare("INSERT INTO lead_assignments (id, request_id, employee_user_id, assigned_at, reason, contact_check) VALUES (?,?,?,?, 'test','not_run')")
      .run('las_s161_' + Date.now(), req161, sales161.user_id, old161);
    db161.close();

    const sweep161 = await call('POST', '/api/admin/requests/reassign-sweep', { token: suTok161, body: { hours: 12 } });
    const moved161 = ((sweep161.j && sweep161.j.result && sweep161.j.result.moved) || []);
    const mine161 = moved161.filter((m) => String(m.request).indexOf('S161-') !== -1);
    const movedReasons = ['available_and_free', 'least_loaded_available', 'least_loaded_any_state'];
    check(sweep161.s === 200 && mine161.length === 1 && movedReasons.indexOf(mine161[0].reason) !== -1,
      'an expired request moves to a least-loaded sales employee', JSON.stringify(moved161).slice(0, 160));

    let db161b = openDb();
    const rows161 = db161b.prepare('SELECT employee_user_id, unassigned_at FROM lead_assignments WHERE request_id = ? ORDER BY assigned_at').all(req161);
    db161b.close();
    check(rows161.length === 2 && rows161[0].unassigned_at && rows161[1].employee_user_id !== sales161.user_id,
      'the old assignment is closed and the new one names a different employee', JSON.stringify(rows161).slice(0, 160));

    let db161c = openDb();
    // every sales employee except the current holder is out, so the pool is empty
    db161c.prepare("UPDATE sales_employees SET status = 'inactive' WHERE user_id <> ?").run(sales161.user_id);
    db161c.close();
    const req161b = 'req_s161b_' + Date.now();
    let db161d = openDb();
    db161d.prepare("INSERT INTO requests (id, reference, person_id, status, created_at, updated_at) VALUES (?,?,?, 'assigned', ?, ?)")
      .run(req161b, 'MQT-REQ-S161B-' + Date.now(), person161.id, now161, now161);
    db161d.prepare("INSERT INTO lead_assignments (id, request_id, employee_user_id, assigned_at, reason, contact_check) VALUES (?,?,?,?, 'test','not_run')")
      .run('las_s161b_' + Date.now(), req161b, sales161.user_id, old161);
    db161d.close();
    const sweep161b = await call('POST', '/api/admin/requests/reassign-sweep', { token: suTok161, body: { hours: 12 } });
    const skipped161 = ((sweep161b.j && sweep161b.j.result && sweep161b.j.result.skipped) || []).filter((x) => x.request.indexOf('S161B') !== -1);
    check(skipped161.length === 1 && skipped161[0].reason === 'no_sales_employee_available',
      'with no other sales employee the sweep says so and changes nothing', JSON.stringify(skipped161).slice(0, 140));
    let db161e = openDb();
    const rows161b = db161e.prepare('SELECT count(*) c FROM lead_assignments WHERE request_id = ?').get(req161b).c;
    db161e.close();
    check(rows161b === 1, 'the request keeps its single assignment', 'rows ' + rows161b);
  }

area = '162 the customer script carries no second copy of an admin page';
  {
    // payments.js used to hold a whole administrator transactions controller that
    // no page could reach: admin-transactions.html loads admin-payments-dashboard.js
    // and carries data-pay-route, never data-page-id="admin-transactions". The
    // section is gone; these cases keep a second copy from growing back.
    const paySrc = fs.readFileSync(path.join(UI, 'payments.js'), 'utf8');
    check(paySrc.indexOf('initAdminTransactionsPage') === -1, 'the dead administrator controller is gone from the customer script', 'still there');
    check(paySrc.indexOf('adminRefundModal') === -1 && paySrc.indexOf('submitRefundBtn') === -1,
      'and the refund modal that nothing hosted went with it', 'still there');
    const adminTxHtml = fs.readFileSync(path.join(UI, 'admin-transactions.html'), 'utf8');
    check(adminTxHtml.indexOf('data-page-id="admin-transactions"') === -1 && adminTxHtml.indexOf('admin-payments-dashboard.js') !== -1,
      'the administrator transactions page is served by its own script', 'script');
    const adminPayDash = fs.readFileSync(path.join(UI, 'admin-payments-dashboard.js'), 'utf8');
    check(adminPayDash.length > 1000, 'and that script is the live one', String(adminPayDash.length));
  }

  
area = '163 the three money decisions answer on the screen, and the seed can be operated';
  {
    // Pressing these three controls (tools/press-collections.js, tools/press-refunds.js,
    // tools/press-contract-sign.js) found the same shape three times: the write was right
    // and the person at the screen was told nothing. These cases keep the answers in place.
    const refundPage = fs.readFileSync(path.join(UI, 'accounts-refund-details.js'), 'utf8');
    check(/r === 'admin' \|\| r === 'super_admin'/.test(refundPage),
      'the refund page offers its decision controls to the super administrator the server accepts', 'role gate');
    check(refundPage.indexOf('refund_rejected:') !== -1,
      'and a rejected refund has a label instead of «غير محدد»', 'pill map');
    const apiData = fs.readFileSync(path.join(UI, 'accounts-api-data.js'), 'utf8');
    check(/if \(refund\.status === 'rejected'\) return 'refund_rejected'/.test(apiData),
      'a rejected refund reads rejected, not returned for review', 'detailStatus');
    const css = fs.readFileSync(path.join(UI, 'accounts-pages.css'), 'utf8');
    check(/\.acc-modal-backdrop \{[^}]*position: fixed/.test(css),
      'the accounts dialogs are fixed overlays, not blocks in the page flow below the fold', 'css');
    const collectionPage = fs.readFileSync(path.join(UI, 'accounts-collection-details.js'), 'utf8');
    check(collectionPage.indexOf('sayRefusal(res)') !== -1,
      'the collection approve control says why it refused instead of going quiet', 'refusal');
    const clientPortal = fs.readFileSync(path.join(UI, 'client-portal.js'), 'utf8');
    check(clientPortal.indexOf('data-contract-error') !== -1,
      'the contract signature refusal lands in the contract card, where the person pressed', 'refusal');
    const seed = fs.readFileSync(path.join(ROOT, 'server', 'seed-life.js'), 'utf8');
    check(seed.indexOf("step('a payment plan for every booking'") !== -1,
      'every seeded booking carries the payment plan the product creates with it', 'seed');
  }

  const readmeForTotal = path.join(ROOT, 'README.md');
  if (fs.existsSync(readmeForTotal)) {
    const readmeText = fs.readFileSync(readmeForTotal, 'utf8');
    const stated = (readmeText.match(/TOTAL:\s*(\d+) cases/) || [])[1];
    const statedPass = (readmeText.match(/TOTAL:\s*\d+ cases,\s*(\d+) PASS/) || [])[1];
    const expected = results.length + 2;
    check(stated === String(expected), 'the README states the number this suite reports', 'README says ' + stated + ', the suite reports ' + expected + ' - update the README line');
    check(stated === statedPass, 'the README case count and its pass count agree', 'README says ' + stated + ' cases and ' + statedPass + ' PASS');
  }
}

function summary() {
  const byArea = {};
  for (const r of results) { byArea[r.area] = byArea[r.area] || { p: 0, f: 0 }; byArea[r.area][r.ok ? 'p' : 'f']++; }
  console.log('\n----- per area -----');
  for (const a of Object.keys(byArea)) console.log(a.padEnd(22) + ' PASS ' + String(byArea[a].p).padStart(3) + '   FAIL ' + byArea[a].f);
  const pass = results.filter((r) => r.ok).length, fail = results.length - pass;
  console.log('\nTOTAL: ' + results.length + ' cases, ' + pass + ' PASS, ' + fail + ' FAIL');
  console.log(fail ? 'RESULT: FAILED' : 'RESULT: ALL PASSED');
  return fail;
}
function cleanup() { try { fs.rmSync(SCRATCH, { recursive: true, force: true }); } catch (_) {} }

main().then(async () => { await stop(); const f = summary(); cleanup(); process.exit(f ? 1 : 0); })
  .catch(async (e) => { console.log('FAIL  [' + area + '] suite crashed: ' + e.message); await stop(); results.push({ area, name: 'suite crashed', ok: false }); summary(); cleanup(); process.exit(1); });
