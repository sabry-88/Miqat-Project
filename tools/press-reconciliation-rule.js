// WHAT THIS PROVES: what the reconciliation ladder actually does today, pressed over HTTP
// rather than read off the code. Eight presses, each on a fresh case in the state the rule
// talks about, plus a correction attempt after a terminal state. Records the request, the
// response, the row afterwards and the audit rows written. Writes only to a scratch database.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = '/home/sandbox/Miqat-Project';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-'));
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
const { DatabaseSync } = require('node:sqlite');
const q = (sql, args = []) => { const d = new DatabaseSync(DB); const r = d.prepare(sql).all(...args); d.close(); return r; };
const run = (sql, args = []) => { const d = new DatabaseSync(DB); d.prepare(sql).run(...args); d.close(); };

const RULE = {
  'open -> investigating': { from: 'open', to: 'investigating', expect: 'allowed' },
  'investigating -> resolved': { from: 'investigating', to: 'resolved', expect: 'allowed' },
  'investigating -> written_off (write-off route)': { from: 'investigating', to: 'written_off', expect: 'allowed', route: 'write-off' },
  'open -> resolved': { from: 'open', to: 'resolved', expect: 'refused' },
  'open -> written_off (write-off route)': { from: 'open', to: 'written_off', expect: 'refused', route: 'write-off' },
  'resolved -> investigating': { from: 'resolved', to: 'investigating', expect: 'refused' },
  'resolved -> open': { from: 'resolved', to: 'open', expect: 'refused' },
  'written_off -> investigating': { from: 'written_off', to: 'investigating', expect: 'refused' },
  'written_off -> resolved': { from: 'written_off', to: 'resolved', expect: 'refused' }
};

(async () => {
  console.log('  port ' + PORT + ', db ' + DB);
  const seed = spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (seed.status !== 0) { console.log('SEED FAILED ' + (seed.stderr || '').slice(-300)); process.exit(1); }
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { up = true; break; } } catch (_) {} await sleep(250); }
  if (!up) { console.log('NO HEALTH'); srv.kill('SIGKILL'); process.exit(1); }

  const login = await (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: '01156379995', password: PW }) })).json();
  const tok = login.token || (login.data && login.data.token);
  const admin = q("SELECT id FROM users WHERE phone = '01156379995'")[0];

  let pass = 0, fail = 0;
  const check = (ok, msg, extra) => { if (ok) { pass++; console.log('PASS ' + msg); } else { fail++; console.log('FAIL ' + msg + (extra ? '  -> ' + extra : '')); } };
  const results = [];
  let n = 0;
  for (const [label, spec] of Object.entries(RULE)) {
    const id = 'rc-press-' + (++n);
    run(`INSERT INTO reconciliation_cases (id, kind, booking_id, difference_piastres, explanation, status, owner_user_id, created_at)
         VALUES (?, 'booking', NULL, 125050, 'press fixture', ?, ?, ?)`, [id, spec.from, admin.id, new Date().toISOString()]);
    const url = spec.route === 'write-off'
      ? BASE + '/api/admin/profits/reconciliation/' + id + '/write-off'
      : BASE + '/api/admin/reconciliation/cases/' + id + '/status';
    const body = spec.route === 'write-off' ? { note: 'press write-off' } : { status: spec.to, note: 'press transition' };
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify(body) });
    let j = null; try { j = await r.json(); } catch (_) {}
    const row = q('SELECT status, resolved_at FROM reconciliation_cases WHERE id = ?', [id])[0];
    const audit = q("SELECT action, before_json, after_json FROM audit_log WHERE entity_type = 'reconciliation_case' AND entity_id = ?", [id]);
    const allowed = r.status === 200;
    const expected = spec.expect === 'allowed';
    results.push({ label, request: 'POST ' + url.replace(BASE, '') + ' ' + JSON.stringify(body), http: r.status, response: j && (j.error || 'ok'), after: row.status, audit: audit.length, expect: spec.expect });
    console.log('  ' + label + ': HTTP ' + r.status + ' ' + JSON.stringify(j && (j.error || j.success)) + ' | row now ' + row.status + ' | audit rows ' + audit.length);
    check(allowed === expected, label + ' is ' + spec.expect, 'HTTP ' + r.status + ' ' + JSON.stringify(j));
    check(row.status === (expected ? spec.to : spec.from), label + ' leaves the row ' + (expected ? 'in ' + spec.to : 'in ' + spec.from), row.status);
    if (!expected) check(audit.length === 0, label + ' writes no audit row when refused', String(audit.length));
  }

  // A correction after a terminal state: it must be a new audit entry, never a status rewrite.
  const termId = 'rc-press-term';
  run(`INSERT INTO reconciliation_cases (id, kind, booking_id, difference_piastres, explanation, status, owner_user_id, created_at)
       VALUES (?, 'booking', NULL, 90000, 'terminal fixture', 'written_off', ?, ?)`, [termId, admin.id, new Date().toISOString()]);
  const r2 = await fetch(BASE + '/api/admin/reconciliation/cases/' + termId + '/status', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ status: 'investigating', note: 'correction attempt' }) });
  const termRow = q('SELECT status FROM reconciliation_cases WHERE id = ?', [termId])[0];
  console.log('  correction after written_off: HTTP ' + r2.status + ' | row now ' + termRow.status);
  check(termRow.status === 'written_off', 'a correction after a terminal state does not rewrite the status', termRow.status);

  const OUT = process.env.RC_OUT || '/downloads/reconciliation-rule-press.json';
  fs.writeFileSync(OUT, JSON.stringify({ tip: process.env.RC_TIP || null, results }, null, 1));
  console.log('TOTAL ' + (pass + fail) + ' cases, ' + pass + ' PASS, ' + fail + ' FAIL  -> ' + OUT);
  await srv.kill('SIGKILL');
  process.exit(0);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
