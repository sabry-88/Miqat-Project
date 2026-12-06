// Integration test: boots the real server against data/miqat.db and exercises auth over HTTP.
// Passwords come only from env (see .env.example); never printed.
const { spawn } = require('child_process');
const crypto = require('crypto');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const PORT = process.env.TEST_PORT || 4199;
const BASE = `http://127.0.0.1:${PORT}`;
const root = path.resolve(__dirname, '..');
const A = [
  ['client', '01156379992', 'TEST_CUSTOMER_PASSWORD', 'customer', 'programs.html'],
  ['old company', '01156379990', 'TEST_COMPANY_PASSWORD', 'company', 'company-dashboard.html'],
  ['new company', '01156379991', 'TEST_NEW_COMPANY_PASSWORD', 'new_company', 'new-company-overview.html'],
  ['accounts', '01156379993', 'TEST_ACCOUNTS_EMPLOYEE_PASSWORD', 'accounts_employee', 'accounts-dashboard.html'],
  ['sales', '01156379994', 'MIQAT_SALES_PASSWORD', 'sales_employee', 'sales-dashboard.html'],
  ['admin', '01156379995', 'MIQAT_ADMIN_PASSWORD', 'admin', 'admin-control-center.html'],
];
let fails = 0, srv;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function call(method, p, { token, body } = {}) {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch (_) {}
  return { s: r.status, j };
}
async function start() {
  srv = spawn(process.execPath, ['server/server.js'], { cwd: root, env: { ...process.env, PORT }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + '/api/health')).ok) return; } catch (_) {} await sleep(250); }
  throw new Error('server did not start');
}
const stop = async () => { srv.kill(); await sleep(500); };
(async () => {
  await start();
  const tok = {};
  for (const [n, phone, env, role, dest] of A) {
    const r = await call('POST', '/api/auth/login', { body: { identifier: phone, password: process.env[env] } });
    ok(r.s === 200 && r.j.user.role === role && r.j.redirect_url === dest, `login ${n}: HTTP ${r.s} role=${r.j.user && r.j.user.role} redirect=${r.j.redirect_url}`);
    ok(r.j.user && !('password_hash' in r.j.user) && !JSON.stringify(r.j).includes(process.env[env]), `login ${n}: no password material in response`);
    tok[n] = r.j.token;
    const me = await call('GET', '/api/auth/me', { token: r.j.token });
    ok(me.s === 200 && me.j.authenticated && me.j.user.phone === phone, `me ${n}: HTTP ${me.s}`);
  }
  // negatives
  let r = await call('POST', '/api/auth/login', { body: { identifier: '01156379992', password: 'wrong-pass-x' } });
  ok(r.s === 401, `wrong password: HTTP ${r.s}`);
  r = await call('POST', '/api/auth/login', { body: { identifier: '01000000099', password: 'whatever1' } });
  ok(r.s === 401, `unknown phone: HTTP ${r.s}`);
  r = await call('POST', '/api/auth/login', { body: { identifier: '01156379992' } });
  ok(r.s === 400, `missing password: HTTP ${r.s}`);
  // suspended: temp user inserted straight into DB
  const d = new DatabaseSync(path.join(root, 'data', 'miqat.db'));
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync('TmpSuspended#1', salt, 64).toString('hex');
  d.prepare('DELETE FROM users WHERE phone=?').run('01000000077');
  d.prepare("INSERT INTO users (id,name,phone,email,governorate,role,status,password_salt,password_hash,created_at,updated_at) VALUES ('usr_tmp_susp','tmp','01000000077','tmp-susp@miqat.test','cairo','customer','active',?,?,?,?)").run(salt, hash, 'x', 'x');
  r = await call('POST', '/api/auth/login', { body: { identifier: '01000000077', password: 'TmpSuspended#1' } });
  const tmpTok = r.j && r.j.token; ok(r.s === 200, `temp user login before suspension: HTTP ${r.s}`);
  d.prepare("UPDATE users SET status='suspended' WHERE id='usr_tmp_susp'").run();
  r = await call('POST', '/api/auth/login', { body: { identifier: '01000000077', password: 'TmpSuspended#1' } });
  ok(r.s === 403 && r.j.error === 'ACCOUNT_SUSPENDED', `suspended login: HTTP ${r.s}`);
  r = await call('GET', '/api/auth/me', { token: tmpTok });
  ok(r.s === 200 && r.j.authenticated === false, `existing session of suspended user rejected: authenticated=${r.j.authenticated}`);
  d.prepare("DELETE FROM sessions WHERE user_id='usr_tmp_susp'").run(); d.prepare("DELETE FROM users WHERE id='usr_tmp_susp'").run();
  // pending company: logs in to review page, but is refused company/admin APIs
  r = await call('GET', '/api/company/dashboard', { token: tok['new company'] });
  ok(r.s === 403, `pending company -> /api/company/dashboard: HTTP ${r.s}`);
  r = await call('GET', '/api/company/dashboard', { token: tok['old company'] });
  ok(r.s === 200, `old company -> /api/company/dashboard: HTTP ${r.s}`);
  // role matrix
  const m = [
    ['GET', '/api/admin/control-center', 'admin'],
    ['GET', '/api/payments/admin', 'admin'],
    ['GET', '/api/sales/dashboard', 'sales'],
    ['GET', '/api/company/profile', 'old company'],
  ];
  for (const [meth, p, allowed] of m) {
    const anon = await call(meth, p);
    ok(anon.s === 401, `${meth} ${p} anonymous: HTTP ${anon.s}`);
    for (const [n] of A) {
      const x = await call(meth, p, { token: tok[n] });
      if (n === allowed) ok(x.s === 200, `${meth} ${p} as ${n}: HTTP ${x.s}`);
      else ok(x.s === 403, `${meth} ${p} as ${n}: HTTP ${x.s}`);
    }
  }
  r = await call('GET', '/api/requests', { token: 'mqt_sess_invalid' });
  ok(r.s === 401, `invalid token: HTTP ${r.s}`);
  // expired token
  d.prepare("INSERT INTO sessions (token,user_id,expires_at,created_at) SELECT 'mqt_sess_expiredtest',id,?,'x' FROM users WHERE phone='01156379995'").run(Date.now() - 1000);
  r = await call('GET', '/api/requests', { token: 'mqt_sess_expiredtest' });
  ok(r.s === 401, `expired token: HTTP ${r.s}`);
  // PATCH /api/requests/:id
  const pr = await call('GET', '/api/programs');
  const pid = pr.j.data[0].id;
  const cr = await call('POST', '/api/requests', { body: { customerName: 'Test', customerPhone: '01000000055', programId: pid } });
  ok(cr.s === 201, `anonymous request submission still works (frontend caller): HTTP ${cr.s}`);
  const rid = cr.j.request.id;
  r = await call('PATCH', '/api/requests/' + rid, { body: { status: 'contacted' } });
  ok(r.s === 401, `PATCH request anonymous: HTTP ${r.s}`);
  r = await call('PATCH', '/api/requests/' + rid, { token: tok.client, body: { status: 'contacted' } });
  ok(r.s === 403, `PATCH request as client: HTTP ${r.s}`);
  r = await call('PATCH', '/api/requests/' + rid, { token: tok.admin, body: { notes: 'ok' } });
  ok(r.s === 200, `PATCH request as admin: HTTP ${r.s}`);
  r = await call('POST', `/api/requests/${rid}/whatsapp-dispatched`);
  ok(r.s === 200, `whatsapp-dispatched (frontend caller): HTTP ${r.s}`);

  // GET /api/requests: staff see every request, a customer only their own
  const ownReq = await call('POST', '/api/requests', { body: { customerName: 'Own', customerPhone: '01156379992', programId: pid } });
  const otherReq = await call('POST', '/api/requests', { body: { customerName: 'Other', customerPhone: '01000000077', programId: pid } });
  ok(ownReq.s === 201 && otherReq.s === 201, 'seeded two requests for the scoping test');
  r = await call('GET', '/api/requests');
  ok(r.s === 401, `GET /api/requests anonymous: HTTP ${r.s}`);
  r = await call('GET', '/api/requests', { token: tok.client });
  const rows = r.j.data || [];
  ok(r.s === 200 && rows.length >= 1 && rows.every(x => x.customer_phone === '01156379992' || x.customer_id === 'usr_cust_01156379992'), `client sees only own requests (${rows.length})`);
  for (const n of ['admin', 'accounts', 'sales']) {
    r = await call('GET', '/api/requests', { token: tok[n] });
    ok(r.s === 200, `GET /api/requests as ${n}: HTTP ${r.s}`);
  }
  for (const n of ['old company', 'new company']) {
    r = await call('GET', '/api/requests', { token: tok[n] });
    ok(r.s === 403, `GET /api/requests as ${n}: HTTP ${r.s}`);
  }
  // rate limit (own phone key, never a real account)
  let last; for (let i = 0; i < 12; i++) last = await call('POST', '/api/auth/login', { body: { identifier: '01000000088', password: 'bad-guess-1' } });
  ok(last.s === 429, `rate limit after repeated failures: HTTP ${last.s}`);
  // logout: cookie-based
  const lr = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: '01156379992', password: process.env.TEST_CUSTOMER_PASSWORD }) });
  const cookie = lr.headers.get('set-cookie').split(';')[0];
  const lo = await fetch(BASE + '/api/auth/logout', { method: 'POST', headers: { cookie } });
  const me2 = await (await fetch(BASE + '/api/auth/me', { headers: { cookie } })).json();
  ok(lo.status === 200 && me2.authenticated === false, `logout: HTTP ${lo.status}, authenticated afterwards=${me2.authenticated}`);
  // duplicates + persistence across restart
  const count = () => d.prepare("SELECT phone, count(*) c FROM users WHERE phone IN ('01156379990','01156379991','01156379992','01156379993','01156379994','01156379995') GROUP BY phone").all();
  const before = count();
  ok(before.length === 6 && before.every(x => x.c === 1), `six accounts, no duplicates (${before.length} phones)`);
  const reqBefore = d.prepare('SELECT count(*) c FROM requests').get().c;
  await stop(); await start();
  const after = count(); ok(JSON.stringify(after) === JSON.stringify(before), 'after restart: still six accounts, no duplicates');
  ok(d.prepare('SELECT count(*) c FROM requests').get().c === reqBefore, 'after restart: request records persisted');
  r = await call('GET', '/api/auth/me', { token: tok.admin });
  ok(r.j.authenticated === true, 'after restart: pre-restart admin session still valid');
  r = await call('POST', '/api/auth/login', { body: { identifier: '01156379995', password: process.env.MIQAT_ADMIN_PASSWORD } });
  ok(r.s === 200, `after restart: admin login HTTP ${r.s} (password not reset by boot)`);
  await stop();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch(async e => { console.error(e.message); try { await stop(); } catch (_) {} process.exit(2); });
