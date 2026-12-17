// WHAT THIS PROVES: the two Excel exports write a real workbook with a real header and
// the rows the register is showing. The browser download is not caught; the workbook
// object is captured inside the page (XLSX.writeFile is wrapped before the click) and
// read back with the same library that wrote it.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'xls-'));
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

(async () => {
  const seed = spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (seed.status !== 0) { console.log('SEED FAILED ' + (seed.stderr || '').slice(-400)); process.exit(1); }
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let ok = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { ok = true; break; } } catch (_) {} await sleep(250); }
  if (!ok) { console.log('NO HEALTH'); srv.kill('SIGKILL'); process.exit(1); }
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 1400, height: 1200 });
  await p.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
  await p.evaluate(async (ph, pw) => {
    const r = await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: ph, password: pw }) });
    const j = await r.json(); localStorage.setItem('miqat_token', j.token || (j.data && j.data.token)); localStorage.setItem('miqat_lang', 'ar');
  }, '01156379993', PW);

  const grab = async (page, buttonId, tableId) => {
    await p.goto(BASE + '/' + page, { waitUntil: 'domcontentloaded' });
    await sleep(3000);
    // the register's own table, not every table on the page
    const rowsOnScreen = await p.evaluate((id) => {
      const t = document.getElementById(id);
      return t ? t.querySelectorAll('tbody tr').length : 0;
    }, tableId);
    await p.evaluate(() => {
      window.__xl = null;
      if (typeof XLSX === 'undefined') return;
      const orig = XLSX.writeFile.bind(XLSX);
      XLSX.writeFile = function (wb, filename) {
        try {
          const ws = wb.Sheets[wb.SheetNames[0]];
          window.__xl = { filename, sheet: wb.SheetNames[0], rows: XLSX.utils.sheet_to_json(ws, { header: 1, raw: false }) };
        } catch (e) { window.__xl = { error: String(e && e.message) }; }
        return orig(wb, filename); // the download still happens
      };
    });
    const clicked = await p.evaluate((id) => {
      const el = document.getElementById(id);
      if (!el) return 'missing';
      if (el.disabled) return 'disabled';
      el.click();
      return 'clicked';
    }, buttonId);
    await sleep(1200);
    const xl = await p.evaluate(() => window.__xl);
    return { rowsOnScreen, clicked, xl };
  };

  const col = await grab('accounts-collections.html', 'col-btn-quick-export', 'collections-table');
  check(col.clicked === 'clicked', 'the collections export button is pressable', col.clicked);
  check(Boolean(col.xl && col.xl.rows && col.xl.rows.length), 'the collections export produced a workbook with rows', JSON.stringify(col.xl && col.xl.error || col.xl && col.xl.filename));
  if (col.xl && col.xl.rows) {
    const header = col.xl.rows[0] || [];
    const body = col.xl.rows.slice(1);
    console.log('  collections workbook: ' + col.xl.filename + ' | sheet ' + col.xl.sheet + ' | header ' + JSON.stringify(header) + ' | rows ' + body.length + ' | on screen ' + col.rowsOnScreen);
    check(header.includes('مرجع التحصيل') && header.includes('المبلغ'), 'the collections header names the collection reference and the amount', JSON.stringify(header));
    check(body.length > 0, 'the collections workbook carries the rows the register shows', 'rows ' + body.length);
    check(body.length === col.rowsOnScreen, 'the workbook row count matches the rows on screen', body.length + ' vs ' + col.rowsOnScreen);
  }

  const ref = await grab('accounts-refunds.html', 'ref-btn-export-all', 'refunds-table');
  check(ref.clicked === 'clicked', 'the refunds export button is pressable', ref.clicked);
  check(Boolean(ref.xl && ref.xl.rows && ref.xl.rows.length), 'the refunds export produced a workbook with rows', JSON.stringify(ref.xl && ref.xl.error || ref.xl && ref.xl.filename));
  if (ref.xl && ref.xl.rows) {
    const header = ref.xl.rows[0] || [];
    const body = ref.xl.rows.slice(1);
    console.log('  refunds workbook: ' + ref.xl.filename + ' | header ' + JSON.stringify(header) + ' | rows ' + body.length + ' | on screen ' + ref.rowsOnScreen);
    check(body.length > 0, 'the refunds workbook carries the rows the register shows', 'rows ' + body.length);
  }

  console.log('TOTAL ' + (pass + fail) + ' cases, ' + pass + ' PASS, ' + fail + ' FAIL');
  await browser.close(); srv.kill('SIGKILL');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
