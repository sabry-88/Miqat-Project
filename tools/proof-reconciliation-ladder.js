// WHAT THIS PROVES: the reconciliation ladder the owner set is refused by the route
// and not only hidden on the page. From investigating the only moves are resolved and
// written off; written off is terminal; everything else is a 409 that names both ends.
// HOW TO RUN: node tools/proof-reconciliation-ladder.js
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'recon-'));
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
const STATES = ['open', 'investigating', 'resolved', 'written_off'];
const ALLOWED = { open: [], investigating: ['resolved', 'written_off'], resolved: [], written_off: [] };

(async () => {
  const seed = spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (seed.status !== 0) { console.log('SEED FAILED ' + (seed.stderr || '').slice(-500)); process.exit(1); }
  const { DatabaseSync } = require('node:sqlite');
  const raw = new DatabaseSync(DB);
  // One case per starting state. A fixture inserted here on purpose: the rule has to
  // hold for every state the table can already be in, not only for new rows.
  const ids = {};
  STATES.forEach((st) => {
    const id = 'rec-proof-' + st;
    raw.prepare(`INSERT INTO reconciliation_cases (id, kind, booking_id, difference_piastres, explanation, status, created_at)
      VALUES (?, 'booking', NULL, 1000, 'proof fixture', ?, ?)`).run(id, st, new Date().toISOString());
    ids[st] = id;
  });
  raw.close();
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let ok = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { ok = true; break; } } catch (_) {} await sleep(250); }
  if (!ok) { console.log('NO HEALTH'); srv.kill('SIGKILL'); process.exit(1); }
  const login = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: '01156379995', password: PW }) });
  const token = (await login.json()).token;
  const post = async (u, body) => {
    const r = await fetch(BASE + u, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  let pass = 0, fail = 0;
  const line = (ok2, msg) => { if (ok2) { pass++; console.log('PASS ' + msg); } else { fail++; console.log('FAIL ' + msg); } };

  for (const from of STATES) {
    for (const to of STATES) {
      if (from === to) continue;
      // a fresh case in the starting state for every attempt, so one success does not
      // change the state the next attempt starts from
      const id = 'rec-' + from + '-' + to;
      const r0 = new DatabaseSync(DB);
      r0.prepare(`INSERT INTO reconciliation_cases (id, kind, booking_id, difference_piastres, explanation, status, created_at) VALUES (?, 'booking', NULL, 1000, 'proof', ?, ?)`).run(id, from, new Date().toISOString());
      r0.close();
      const res = await post('/api/admin/reconciliation/cases/' + encodeURIComponent(id) + '/status', { status: to, note: 'proof' });
      const shouldAllow = (ALLOWED[from] || []).includes(to);
      if (shouldAllow) line(res.status === 200, `${from} -> ${to} allowed (got ${res.status})`);
      else line(res.status === 409 && res.json && res.json.error === 'TRANSITION_NOT_ALLOWED', `${from} -> ${to} refused with 409 TRANSITION_NOT_ALLOWED (got ${res.status} ${res.json && res.json.error})`);
    }
  }

  // the second writer: the write-off route, from each state
  for (const from of STATES) {
    const id = 'wo-' + from;
    const r0 = new DatabaseSync(DB);
    r0.prepare(`INSERT INTO reconciliation_cases (id, kind, booking_id, difference_piastres, explanation, status, created_at) VALUES (?, 'booking', NULL, 1000, 'proof', ?, ?)`).run(id, from, new Date().toISOString());
    r0.close();
    const res = await post('/api/admin/profits/reconciliation/' + encodeURIComponent(id) + '/write-off', { note: 'proof' });
    const shouldAllow = from === 'investigating' || from === 'written_off';
    line(shouldAllow ? res.status === 200 : res.status === 409,
      `write-off from ${from} ${shouldAllow ? 'allowed' : 'refused'} (got ${res.status}${res.json && res.json.error ? ' ' + res.json.error : ''})`);
  }

  // terminal: a resolved case cannot be written off, and a written-off case cannot be resolved
  const t1 = await post('/api/admin/profits/reconciliation/wo-resolved/write-off', { note: 'x' });
  line(t1.status === 409, 'resolved -> written off refused on the write-off route (got ' + t1.status + ')');
  const t2 = await post('/api/admin/reconciliation/cases/rec-written_off-resolved/status', { status: 'resolved' });
  line(t2.status === 409, 'written off -> resolved refused (got ' + t2.status + ')');

  console.log('TOTAL ' + (pass + fail) + ' cases, ' + pass + ' PASS, ' + fail + ' FAIL');
  srv.kill('SIGKILL');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
