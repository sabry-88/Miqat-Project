// HOW TO RUN: node tools/press-reconciliation-door.js   (puppeteer-core + Chrome, like the
// other harnesses here; set CHROME_PATH if Chrome is elsewhere)
// WHAT THIS DOES: opens the accounts centre as the accounts desk (01156379993, not a Super
// Admin) on a database with life in it, clicks the reconciliation tab, opens a case from the
// new control, reads the row back from the database, then revokes the permission and presses
// the same control again to see the refusal the desk would actually read. Screenshots land in
// /downloads. Nothing here is a claim about a run that did not happen: every line printed is
// read from the database or from the screen in this same run.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const { DatabaseSync } = require('node:sqlite');

const ROOT = '/home/sandbox/Miqat-Project';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'door-'));
const DB = path.join(SCRATCH, 'life.db');
const PORT = String(20000 + Math.floor(Math.random() * 20000));
const BASE = 'http://127.0.0.1:' + PORT;
const PW = 'Miqat@Test1234';
const OUTDIR = '/downloads';
const ENV = Object.assign({}, process.env, {
  MIQAT_DB_PATH: DB, PORT,
  TEST_CUSTOMER_PASSWORD: PW, TEST_COMPANY_PASSWORD: PW, TEST_NEW_COMPANY_PASSWORD: PW,
  TEST_ACCOUNTS_EMPLOYEE_PASSWORD: PW, MIQAT_SALES_PASSWORD: PW, MIQAT_ADMIN_PASSWORD: PW,
  MIQAT_DOCUMENTS_DIR: path.join(SCRATCH, 'docs'), MIQAT_BACKUPS_DIR: path.join(SCRATCH, 'bk'),
  MIQAT_REPORTS_DIR: path.join(SCRATCH, 'rp'),
  MIQAT_ADMIN_PHONE: '01156379995', MIQAT_SALES_PHONE: '01156379994', MIQAT_SALES_EMAIL: 'sales-test@miqat.test'
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (o) => console.log(JSON.stringify(o));

(async () => {
  const seeded = spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (seeded.status !== 0) { console.log('SEED FAILED ' + (seeded.stderr || '').slice(-600)); process.exit(1); }
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { up = true; break; } } catch (_) {} await sleep(250); }
  if (!up) { console.log('NO HEALTH'); srv.kill('SIGKILL'); process.exit(1); }

  const db = new DatabaseSync(DB);
  const acc = db.prepare("SELECT id, phone, role FROM users WHERE phone = '01156379993'").get();
  const admin = db.prepare("SELECT id FROM users WHERE phone = '01156379995'").get();
  const grant = () => db.prepare(`INSERT INTO permission_grants (id, user_id, capability, granted_by_user_id, granted_at)
                                 VALUES (?, ?, 'reconciliation.create', ?, ?)`)
    .run('pg_press_door', acc.id, admin.id, new Date().toISOString());
  const revoke = () => db.prepare("UPDATE permission_grants SET revoked_at = ? WHERE capability = 'reconciliation.create' AND revoked_at IS NULL").run(new Date().toISOString());
  revoke(); grant();
  say({ step: 'grant', account: acc.phone, role: acc.role, capability: 'reconciliation.create', note: 'live grant for a non-Super-Admin account' });

  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1300 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  await page.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
  const loginStatus = await page.evaluate(async (ph, pw) => {
    const r = await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: ph, password: pw }) });
    const j = await r.json(); const t = j.token || (j.data && j.data.token);
    if (t) { localStorage.setItem('miqat_token', t); localStorage.setItem('miqat_lang', 'ar'); }
    return r.status;
  }, acc.phone, PW);
  say({ step: 'login', status: loginStatus });

  await page.goto(BASE + '/accounts-collections.html', { waitUntil: 'domcontentloaded', timeout: 25000 });
  await sleep(1500);
  await page.click('#tab-btn-reconciliation');
  await sleep(1200);
  const before = await page.evaluate(() => ({
    count: (document.getElementById('recon-cases-count-line') || {}).textContent || '',
    empty: (document.getElementById('recon-cases-empty') || {}).style.display,
    rows: document.querySelectorAll('#recon-cases-tbody tr').length,
    visible: !!(document.getElementById('recon-cases-card') && document.getElementById('recon-cases-card').offsetParent)
  }));
  say({ step: 'before', ...before });
  await page.screenshot({ path: path.join(OUTDIR, 'door-before.png'), fullPage: false });

  await page.click('#recon-open-case-btn');
  await sleep(600);
  await page.screenshot({ path: path.join(OUTDIR, 'door-dialog.png'), fullPage: false });
  await page.select('#recon-kind', 'booking');
  await page.type('#recon-difference', '1250.50');
  await page.type('#recon-explanation', 'فرق بين المحصل والمسجل على كشف البنك — راجعه مكتب الحسابات');
  await page.click('#recon-case-submit');
  await sleep(1800);
  const after = await page.evaluate(() => ({
    result: (document.getElementById('recon-case-result') || {}).textContent || '',
    count: (document.getElementById('recon-cases-count-line') || {}).textContent || '',
    rows: Array.from(document.querySelectorAll('#recon-cases-tbody tr')).map((tr) => Array.from(tr.children).map((td) => td.textContent)),
    error: (document.getElementById('recon-case-error') || {}).textContent || '',
    dialogOpen: (document.getElementById('recon-case-modal') || {}).style.display
  }));
  say({ step: 'after-submit', ...after });
  await page.screenshot({ path: path.join(OUTDIR, 'door-after.png'), fullPage: false });

  // Read the row back in a separate process. A handle inside this script sees the database
  // through its own snapshot, and a row that is committed can read as missing there; a fresh
  // process opens the file as it is on disk.
  const createdId = (after.result || '').replace(/^[^:]*:\s*/, '').trim();
  const readBack = (id) => JSON.parse(spawnSync(process.execPath, ['-e', `
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(process.argv[1]);
    const row = process.argv[2] ? db.prepare('SELECT id, kind, difference_piastres, status, created_by_user_id, created_at FROM reconciliation_cases WHERE id = ?').get(process.argv[2]) : null;
    const audit = process.argv[2] ? db.prepare("SELECT count(*) n FROM audit_log WHERE entity_type = 'reconciliation_case' AND entity_id = ? AND action = 'reconciliation_case.created'").get(process.argv[2]).n : -1;
    const total = db.prepare('SELECT count(*) n FROM reconciliation_cases').get().n;
    db.close();
    process.stdout.write(JSON.stringify({ row: row || null, auditRows: audit, casesInDatabase: total }));
  `, DB, id || ''], { encoding: 'utf8' }).stdout || '{}');
  const back = readBack(createdId);
  const row = back.row, audit = back.auditRows;
  say({ step: 'database', row: row || null, auditRows: audit, createdByIsTheDeskAccount: !!(row && row.created_by_user_id === acc.id) });

  // The same control, without the permission: what the desk actually reads.
  revoke();
  await page.click('#recon-open-case-btn');
  await sleep(400);
  await page.type('#recon-difference', '99');
  await page.type('#recon-explanation', 'محاولة بدون صلاحية');
  await page.click('#recon-case-submit');
  await sleep(1200);
  const refused = await page.evaluate(() => ({
    error: (document.getElementById('recon-case-error') || {}).textContent || '',
    shown: (document.getElementById('recon-case-error') || {}).style.display,
    dialogOpen: (document.getElementById('recon-case-modal') || {}).style.display
  }));
  const countAfterRefusal = readBack('').casesInDatabase;
  say({ step: 'refused', ...refused, casesInDatabase: countAfterRefusal });
  await page.screenshot({ path: path.join(OUTDIR, 'door-refused.png'), fullPage: false });

  say({ step: 'page-errors', errors });
  await browser.close();
  srv.kill('SIGKILL');
  db.close();
})().catch((e) => { console.log('PRESS FAILED ' + e.message); process.exit(1); });
