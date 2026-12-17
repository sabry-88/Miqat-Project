// WHAT THIS PROVES: pressing the client contract signature control.
//  1. an empty name sends nothing and the refusal is readable on the screen, where the person is looking
//  2. an unticked terms box sends nothing and the refusal names the terms
//  3. signing for real changes the contract row (status, signed_at, signature_method), writes a
//     contract version, and says on the screen that it is signed
//  4. whether the signature is attributable in the append-only ledger (audit_log) or only on the row
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'sig2-'));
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

(async () => {
  console.log('  port ' + PORT + ', db ' + DB);
  const seed = spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (seed.status !== 0) { console.log('SEED FAILED ' + (seed.stderr || '').slice(-400)); process.exit(1); }
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let ok = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { ok = true; break; } } catch (_) {} await sleep(250); }
  if (!ok) { console.log('NO HEALTH on ' + PORT); srv.kill('SIGKILL'); process.exit(1); }
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 1400, height: 900 });
  const posts = [];
  p.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/sign')) posts.push(r.url().replace(BASE, '')); });
  await p.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
  const login = await p.evaluate(async (ph, pw) => {
    const r = await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: ph, password: pw }) });
    const j = await r.json();
    if (j.token || (j.data && j.data.token)) localStorage.setItem('miqat_token', j.token || j.data.token);
    localStorage.setItem('miqat_lang', 'ar');
    return r.status;
  }, '01156379992', PW);
  console.log('  login status ' + login);
  await p.goto(BASE + '/my-account.html', { waitUntil: 'domcontentloaded' });
  await sleep(4000);

  const form = await p.evaluate(() => {
    const btn = document.querySelector('[data-contract-sign]');
    if (!btn) return null;
    const id = btn.getAttribute('data-contract-sign');
    return { id, hasName: Boolean(document.querySelector('[data-contract-name="' + id + '"]')), hasTerms: Boolean(document.querySelector('[data-contract-terms="' + id + '"]')) };
  });
  check(Boolean(form), 'the client portal shows a contract with a sign control', form ? '' : 'no [data-contract-sign] on the page');
  if (!form) { console.log('TOTAL ' + (pass + fail) + ' cases, ' + pass + ' PASS, ' + fail + ' FAIL'); await browser.close(); srv.kill('SIGKILL'); process.exit(1); }
  console.log('  contract under test: ' + form.id + ' name input ' + form.hasName + ' terms box ' + form.hasTerms);
  const before = q('SELECT id, status, signed_at, signature_method FROM contracts WHERE id = ?', [form.id])[0];
  console.log('  before row: ' + JSON.stringify(before));
  const versionsBefore = q('SELECT count(*) AS n FROM contract_versions WHERE contract_id = ?', [form.id])[0].n;

  // Read the message the guard writes, in the element the page actually uses, and say whether
  // it is on the screen while the person is looking at the sign button.
  const readRefusal = async (contractId) => p.evaluate((id) => {
    const btn = document.querySelector('[data-contract-sign="' + id + '"]');
    const section = document.getElementById('clientBookingsError');
    const inline = document.querySelector('[data-contract-error="' + id + '"]');
    const shown = (el) => el && getComputedStyle(el).display !== 'none' && (el.innerText || '').trim().length > 0;
    const el = shown(inline) ? inline : (shown(section) ? section : (inline || section));
    const btnRect = btn ? btn.getBoundingClientRect() : null;
    if (!el) return { found: false };
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return {
      found: true, id: el.id || el.getAttribute('data-contract-error'), where: el === inline ? 'in the contract card' : 'section error line', text: (el.innerText || '').trim().slice(0, 160),
      display: cs.display,
      visible: cs.display !== 'none' && cs.visibility !== 'hidden' && rect.width > 0 && rect.height > 0,
      errorTop: Math.round(rect.top), errorBottom: Math.round(rect.bottom),
      buttonTop: btnRect ? Math.round(btnRect.top) : null,
      inViewport: rect.top >= 0 && rect.bottom <= window.innerHeight,
      viewportH: window.innerHeight
    };
  }, contractId);

  // The person is looking at the contract when they press the button.
  await p.evaluate((id) => { const b = document.querySelector('[data-contract-sign="' + id + '"]'); b.scrollIntoView({ block: 'center' }); }, form.id);
  await sleep(400);

  // 1. empty name
  await p.evaluate((id) => { document.querySelector('[data-contract-sign="' + id + '"]').click(); }, form.id);
  await sleep(800);
  const r1 = await readRefusal(form.id);
  console.log('  refusal (no name): ' + JSON.stringify(r1));
  check(posts.length === 0, 'an empty name sends no signing request', posts.join(','));
  check(r1.found && r1.visible && r1.text.length > 0, 'the empty-name refusal is on the screen, not only in the console', JSON.stringify(r1));
  check(r1.inViewport === true, 'the empty-name refusal is where the person is looking, not scrolled off', 'errorTop ' + r1.errorTop + ' buttonTop ' + r1.buttonTop + ' viewport ' + r1.viewportH);
  check(/اسم/.test(r1.text || ''), 'the empty-name refusal says what is missing', r1.text);
  fs.writeFileSync('/downloads/press-contract-refusal-name.png', await p.screenshot({ fullPage: false }));

  // 2. name typed, terms unticked
  await p.evaluate((id) => {
    const inp = document.querySelector('[data-contract-name="' + id + '"]');
    inp.value = 'أحمد محمود الشريف';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('[data-contract-sign="' + id + '"]').click();
  }, form.id);
  await sleep(800);
  const r2 = await readRefusal(form.id);
  console.log('  refusal (terms unticked): ' + JSON.stringify(r2));
  check(posts.length === 0, 'an unticked terms box sends no signing request', posts.join(','));
  check(r2.found && r2.visible && /شروط/.test(r2.text || ''), 'the terms refusal is on the screen and names the terms', JSON.stringify(r2));
  check(r2.inViewport === true, 'the terms refusal is where the person is looking', 'errorTop ' + r2.errorTop + ' buttonTop ' + r2.buttonTop);
  fs.writeFileSync('/downloads/press-contract-refusal-terms.png', await p.screenshot({ fullPage: false }));

  // 3. sign for real
  await p.evaluate((id) => {
    const box = document.querySelector('[data-contract-terms="' + id + '"]');
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('[data-contract-sign="' + id + '"]').click();
  }, form.id);
  await sleep(4000);
  const after = q('SELECT id, status, signed_at, signature_method, terms_json FROM contracts WHERE id = ?', [form.id])[0];
  console.log('  after row: ' + JSON.stringify(after));
  check(posts.length === 1, 'signing sends exactly one request', posts.join(','));
  check(after && after.status === 'signed', 'the contract row is signed', after ? after.status : 'none');
  check(after && Boolean(after.signed_at), 'the row carries a signed_at time', after ? String(after.signed_at) : 'none');
  check(after && after.signature_method === 'electronic', 'the row records how it was signed', after ? String(after.signature_method) : 'none');
  const versionsAfter = q('SELECT version, note, created_at FROM contract_versions WHERE contract_id = ? ORDER BY version DESC', [form.id]);
  console.log('  versions: ' + JSON.stringify(versionsAfter));
  check(versionsAfter.length === versionsBefore + 1, 'signing writes one contract version', versionsBefore + ' -> ' + versionsAfter.length);
  const audit = q("SELECT action, actor_user_id, actor_role, created_at FROM audit_log WHERE entity_type = 'contract' AND entity_id = ?", [form.id]);
  console.log('  audit rows for this contract: ' + JSON.stringify(audit));
  const signedBy = q('SELECT signed_by_user_id FROM contracts WHERE id = ?', [form.id])[0];
  const customerUser = q("SELECT id FROM users WHERE phone = '01156379992'")[0];
  check(audit.length === 1 && audit[0].action === 'contract.signed', 'signing writes one audit entry', JSON.stringify(audit));
  check(audit.length === 1 && audit[0].actor_user_id === customerUser.id, 'the audit entry names the account that signed', JSON.stringify(audit));
  check(signedBy && signedBy.signed_by_user_id === customerUser.id, 'the contract row names the account that signed, beside the typed name', JSON.stringify(signedBy));
  const actorOnRow = (() => { try { const t = JSON.parse(after.terms_json || '{}'); return t.signed_by || null; } catch (_) { return null; } })();
  console.log('  signed_by on the row (typed name only): ' + JSON.stringify(actorOnRow));
  const screenSaysSigned = await p.evaluate((id) => {
    const card = document.querySelector('[data-contract-slot]');
    const signedNow = !document.querySelector('[data-contract-sign="' + id + '"]');
    return { signedNow, text: document.body.innerText.match(/تم توقيع العقد|موقّع|تاريخ التوقيع/gi) };
  }, form.id);
  console.log('  screen after signing: ' + JSON.stringify(screenSaysSigned));
  check(screenSaysSigned.signedNow, 'the sign control is gone once the contract is signed', JSON.stringify(screenSaysSigned));
  fs.writeFileSync('/downloads/press-contract-signed.png', await p.screenshot({ fullPage: false }));

  console.log('TOTAL ' + (pass + fail) + ' cases, ' + pass + ' PASS, ' + fail + ' FAIL');
  console.log('AUDIT_ROWS=' + audit.length);
  await browser.close(); srv.kill('SIGKILL');
  process.exit(0);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
