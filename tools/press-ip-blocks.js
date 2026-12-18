// HOW TO RUN: node tools/press-ip-blocks.js  (puppeteer-core + Chrome, like the other harnesses)
// WHAT THIS DOES: opens the system-health page as the administrator on a database with life in
// it, reads the IP card's own statement about enforcement, records a block through the form,
// reads the row back from the database, lifts it through the control, and reads the lift back.
// Screenshots land in /downloads. Nothing here configures the address source, so what the run
// must show is the honest state: a recorded decision, and enforcement off.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'ipb-'));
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
  if (seeded.status !== 0) { console.log('SEED FAILED ' + (seeded.stderr || '').slice(-500)); process.exit(1); }
  const srvLog = fs.openSync(path.join('/tmp', 'ipb-server.log'), 'w');
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: ['ignore', srvLog, srvLog] });
  let up = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { up = true; break; } } catch (_) {} await sleep(250); }
  if (!up) { console.log('NO HEALTH'); srv.kill('SIGKILL'); process.exit(1); }

  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1200 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
  page.on('dialog', async (d) => { try { await d.accept('اتضح أنه عميلنا — راجعناه'); } catch (_) {} });
  await page.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
  const loginStatus = await page.evaluate(async (ph, pw) => {
    const r = await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: ph, password: pw }) });
    const j = await r.json(); const t = j.token || (j.data && j.data.token);
    if (t) { localStorage.setItem('miqat_token', t); localStorage.setItem('miqat_lang', 'ar'); }
    return r.status;
  }, '01156379995', PW);
  say({ step: 'login', status: loginStatus });

  await page.goto(BASE + '/admin-system-health.html', { waitUntil: 'domcontentloaded', timeout: 25000 });
  await sleep(2500);
  const before = await page.evaluate(() => ({
    status: (document.getElementById('sh-ip-status') || {}).textContent || '',
    rows: document.querySelectorAll('#sh-ip-policy-card tbody tr').length,
    hasForm: !!document.getElementById('sh-ip-form')
  }));
  say({ step: 'before', ...before });
  await page.evaluate(() => { const c = document.getElementById('sh-ip-policy-card'); if (c) c.scrollIntoView({ block: 'center' }); });
  await sleep(400);
  await page.screenshot({ path: path.join(OUTDIR, 'ip-blocks-before.png') });

  await page.type('#sh-ip-address', '198.51.100.7');
  await page.type('#sh-ip-reason', 'محاولات دخول متكررة على حساب موظف — راجعها مكتب الأمن');
  await page.click('#sh-ip-form button[type="submit"]');
  await sleep(2000);
  const after = await page.evaluate(() => ({
    status: (document.getElementById('sh-ip-status') || {}).textContent || '',
    message: (document.getElementById('sh-ip-message') || {}).textContent || '',
    rows: Array.from(document.querySelectorAll('#sh-ip-policy-card tbody tr')).map((tr) => Array.from(tr.children).map((td) => td.textContent.trim()))
  }));
  say({ step: 'after-block', ...after });
  await page.evaluate(() => { const c = document.getElementById('sh-ip-policy-card'); if (c) c.scrollIntoView({ block: 'center' }); });
  await sleep(400);
  await page.screenshot({ path: path.join(OUTDIR, 'ip-blocks-after.png') });

  const liftBtn = await page.$('[data-lift]');
  if (liftBtn) { await liftBtn.click(); await sleep(2200); }
  const lifted = await page.evaluate(() => ({
    message: (document.getElementById('sh-ip-message') || {}).textContent || '',
    rows: Array.from(document.querySelectorAll('#sh-ip-policy-card tbody tr')).map((tr) => Array.from(tr.children).map((td) => td.textContent.trim()))
  }));
  say({ step: 'after-lift', ...lifted });
  await page.evaluate(() => { const c = document.getElementById('sh-ip-policy-card'); if (c) c.scrollIntoView({ block: 'center' }); });
  await sleep(400);
  await page.screenshot({ path: path.join(OUTDIR, 'ip-blocks-lifted.png') });

  const back = JSON.parse(require('child_process').spawnSync(process.execPath, ['-e', `
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(process.argv[1]);
    const rows = db.prepare('SELECT id, address, family, reason, blocked_by_user_id, blocked_at, lifted_by_user_id, lifted_at, lift_reason FROM ip_blocks').all();
    const audit = db.prepare("SELECT action, count(*) n FROM audit_log WHERE entity_type = 'ip_block' GROUP BY action").all();
    db.close();
    process.stdout.write(JSON.stringify({ rows, audit }));
  `, DB], { encoding: 'utf8' }).stdout || '{}');
  say({ step: 'database', ...back });
  say({ step: 'page-errors', errors });
  try { const log = fs.readFileSync('/tmp/ipb-server.log', 'utf8').split('\n').filter((l) => /ip-block|ip_blocks|TypeError|Error/i.test(l)).slice(-6); say({ step: 'server-log', log }); } catch (_) {}
  await browser.close();
  srv.kill('SIGKILL');
})().catch((e) => { console.log('PRESS FAILED ' + e.message); process.exit(1); });
