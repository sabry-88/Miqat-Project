// WHAT THIS PROVES: the company profile saves a change it was given, and a document
// uploaded from the page lands in the database and in the company's file store, then
// comes back in the list the page draws.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'cp-'));
const DB = path.join(SCRATCH, 'life.db');
const DOCS = path.join(SCRATCH, 'docs');
const PORT = String(20000 + Math.floor(Math.random() * 20000));
const BASE = 'http://127.0.0.1:' + PORT;
const PW = 'Miqat@Test1234';
const ENV = Object.assign({}, process.env, {
  MIQAT_DB_PATH: DB, PORT, MIQAT_REASSIGN_SWEEP: 'off',
  TEST_CUSTOMER_PASSWORD: PW, TEST_COMPANY_PASSWORD: PW, TEST_NEW_COMPANY_PASSWORD: PW,
  TEST_ACCOUNTS_EMPLOYEE_PASSWORD: PW, MIQAT_SALES_PASSWORD: PW, MIQAT_ADMIN_PASSWORD: PW,
  MIQAT_DOCUMENTS_DIR: DOCS, MIQAT_BACKUPS_DIR: path.join(SCRATCH, 'b'), MIQAT_REPORTS_DIR: path.join(SCRATCH, 'r'),
  MIQAT_ADMIN_PHONE: '01156379995', MIQAT_SALES_PHONE: '01156379994', MIQAT_SALES_EMAIL: 'sales-test@miqat.test'
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (ok, msg, extra) => { if (ok) { pass++; console.log('PASS ' + msg); } else { fail++; console.log('FAIL ' + msg + (extra ? '  -> ' + extra : '')); } };
const q = (sql, args = []) => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(DB); const r = d.prepare(sql).all(...args); d.close(); return r; };

(async () => {
  const seed = spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (seed.status !== 0) { console.log('SEED FAILED ' + (seed.stderr || '').slice(-400)); process.exit(1); }
  const companyBefore = q("SELECT id, responsible_person, phone FROM companies ORDER BY rowid LIMIT 1")[0];
  const docsBefore = q('SELECT count(*) c FROM documents')[0].c;
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let ok = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { ok = true; break; } } catch (_) {} await sleep(250); }
  if (!ok) { console.log('NO HEALTH'); srv.kill('SIGKILL'); process.exit(1); }
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 1400, height: 1300 });
  const calls = [];
  p.on('response', async (r) => {
    if (!r.url().includes('/api/company/')) return;
    let b = ''; try { b = JSON.stringify(await r.json()).slice(0, 180); } catch (_) {}
    calls.push(r.request().method() + ' ' + r.url().replace(BASE, '').split('?')[0] + ' ' + r.status() + ' ' + b);
  });
  await p.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
  await p.evaluate(async (ph, pw) => {
    const r = await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: ph, password: pw }) });
    const j = await r.json(); localStorage.setItem('miqat_token', j.token || (j.data && j.data.token)); localStorage.setItem('miqat_lang', 'ar');
  }, '01156379990', PW);
  await p.goto(BASE + '/company-profile.html', { waitUntil: 'domcontentloaded' });
  await sleep(3200);

  // ---- edit: put the page in edit mode, change the responsible person, save
  const editPressed = await p.evaluate(() => {
    const btn = Array.from(document.querySelectorAll('button')).find((b) => /تعديل البيانات|Edit/i.test(b.innerText));
    if (!btn) return false;
    btn.click(); return true;
  });
  check(editPressed, 'the profile has an edit control that opens the form');
  await sleep(800);
  const typed = await p.evaluate(() => {
    const inp = document.querySelector('#companyResponsiblePerson, [name="responsible_person"], input[id*="esponsible"]');
    if (!inp) return null;
    inp.value = 'مسؤول ملف الشركة التجريبي';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    return inp.value;
  });
  check(Boolean(typed), 'the responsible person field can be typed into', String(typed));
  const saved = await p.evaluate(() => {
    const btn = document.getElementById('companyProfileSaveBtn') || Array.from(document.querySelectorAll('button')).find((b) => /حفظ|Save/i.test(b.innerText));
    if (!btn) return false;
    btn.click(); return true;
  });
  check(saved, 'the profile has a save control');
  await sleep(2500);
  const companyAfter = q('SELECT id, responsible_person FROM companies ORDER BY rowid LIMIT 1')[0];
  check(companyAfter.responsible_person === 'مسؤول ملف الشركة التجريبي',
    'saving writes the typed value to the companies row', companyBefore.responsible_person + ' -> ' + companyAfter.responsible_person);

  // ---- upload: a small text file through the page's own form
  const tmp = path.join(SCRATCH, 'licence.txt');
  fs.writeFileSync(tmp, 'MIQAT TEST LICENCE\n');
  await p.goto(BASE + '/company-profile.html', { waitUntil: 'domcontentloaded' });
  await sleep(2600);
  const input = await p.$('#companyDocFile');
  check(Boolean(input), 'the documents card has a file input', input ? '' : 'no #companyDocFile');
  if (input) {
    await input.uploadFile(tmp);
    await p.evaluate(() => {
      const kind = document.getElementById('companyDocKind');
      if (kind && !kind.value) kind.value = 'other';
      const form = document.getElementById('companyDocUploadForm');
      if (form) form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await sleep(3000);
  }
  const docsAfter = q('SELECT count(*) c FROM documents')[0].c;
  const uploaded = q("SELECT id, kind, file_path FROM documents ORDER BY rowid DESC LIMIT 1")[0];
  const msg = await p.evaluate(() => { const m = document.getElementById('companyDocMsg'); return m ? m.textContent.trim() : ''; });
  check(docsAfter === docsBefore + 1, 'the upload writes one documents row', docsBefore + ' -> ' + docsAfter + ' | ' + JSON.stringify(uploaded) + ' | msg: ' + msg);
  check(Boolean(uploaded && uploaded.file_path && fs.existsSync(path.join(DOCS, uploaded.file_path))), 'the file itself is on disk in the documents store', uploaded ? uploaded.file_path : 'none');
  const listedOnScreen = await p.evaluate(() => /licence\.txt/.test(document.body.innerText));
  check(listedOnScreen, 'the uploaded file appears in the list the page draws', String(listedOnScreen));

  // ---- download: the button fetches the stored bytes and hands them to the browser
  const fileHits = [];
  p.on('response', async (r) => {
    if (!/\/api\/company\/documents\/[^/]+\/file$/.test(r.url())) return;
    let len = 0; try { len = (await r.buffer()).length; } catch (_) {}
    fileHits.push(r.status() + ' bytes=' + len);
  });
  const clickedDl = await p.evaluate(() => {
    const b = document.querySelector('[data-company-doc-dl]');
    if (!b) return false;
    b.click(); return true;
  });
  await sleep(2500);
  check(clickedDl && fileHits.length === 1 && /^200/.test(fileHits[0]), 'the download control fetches the stored file and gets it back', JSON.stringify(fileHits));
  check(fileHits.length && Number((fileHits[0].split('bytes=')[1] || '0')) > 0, 'the file it returns has bytes in it', JSON.stringify(fileHits));
  console.log('  api calls:\n    ' + calls.join('\n    '));
  console.log('TOTAL ' + (pass + fail) + ' cases, ' + pass + ' PASS, ' + fail + ' FAIL');
  await browser.close(); srv.kill('SIGKILL');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
