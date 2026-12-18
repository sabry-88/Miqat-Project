// HOW TO RUN: node tools/press-empty-hints.js   (puppeteer-core + Chrome, like the other
// harnesses here; CHROME_PATH if Chrome is elsewhere)
// WHAT THIS DOES: opens the three pages the 31-candidate empty-state press could not see into,
// as the role that reaches each one, on a database with life in it, and records for every
// empty-state sentence on the page: its exact text, the element that carries it, whether it is
// visible, and where it sits. Alongside it, every /api/ answer the page received, with how many
// rows came back, so the sentence can be checked against the answer instead of against a memory.
// Screenshots land in /downloads. Nothing here decides whether a hint is accurate; it records
// what the page says and what the server returned, side by side.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'hints-'));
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
const PHONE = { accounts: '01156379993', customer: '01156379992' };
const PAGES = [
  { page: 'accounts-profile.html', role: 'accounts' },
  { page: 'accounts-trip-changes.html', role: 'accounts' },
  { page: 'my-account.html', role: 'customer' }
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const seeded = spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (seeded.status !== 0) { console.log('SEED FAILED ' + (seeded.stderr || '').slice(-600)); process.exit(1); }
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { up = true; break; } } catch (_) {} await sleep(250); }
  if (!up) { console.log('NO HEALTH'); srv.kill('SIGKILL'); process.exit(1); }

  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });

  for (const target of PAGES) {
    const ctx = await browser.createBrowserContext();
    const page = await ctx.newPage();
    await page.setViewport({ width: 1440, height: 1400 });
    const api = [];
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 200)));
    page.on('response', async (r) => {
      const u = r.url();
      if (!u.includes('/api/')) return;
      const route = u.replace(BASE, '').split('?')[0];
      if (r.status() >= 400) { api.push({ route, status: r.status() }); return; }
      let rows = null, sample = null;
      try {
        const j = await r.json();
        const d = j && (j.data !== undefined ? j.data : (j.tasks !== undefined ? j.tasks : j.items));
        if (Array.isArray(d)) { rows = d.length; sample = d[0] ? Object.keys(d[0]).slice(0, 12) : null; }
        else if (d && typeof d === 'object') { rows = Object.keys(d).length; sample = Object.keys(d).slice(0, 12); }
      } catch (_) {}
      api.push({ route, status: r.status(), rows, keys: sample });
    });
    await page.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
    await page.evaluate(async (ph, pw) => {
      const r = await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: ph, password: pw }) });
      const j = await r.json(); const t = j.token || (j.data && j.data.token);
      if (t) { localStorage.setItem('miqat_token', t); localStorage.setItem('miqat_lang', 'ar'); }
    }, PHONE[target.role], PW);
    await page.goto(BASE + '/' + target.page, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await sleep(2600);
    const found = await page.evaluate(() => {
      const RE = /لا توجد|لا يوجد|لا توجد بيانات|لم يُسجّل|لم يتم|غير مسجّل|لا شيء|مفيش|No data|Nothing here|not recorded/i;
      const out = [];
      const walk = (node) => {
        if (node.nodeType === 3) return;
        if (!(node instanceof HTMLElement)) return;
        // a hint is an element whose own text matches and that has no element child with the same text
        const own = Array.from(node.childNodes).filter((c) => c.nodeType === 3).map((c) => c.textContent).join(' ').replace(/\s+/g, ' ').trim();
        const text = (node.innerText || '').replace(/\s+/g, ' ').trim();
        const src = own.length >= 12 ? own : (node.children.length === 0 ? text : '');
        if (src && RE.test(src) && src.length < 400) {
          const rect = node.getBoundingClientRect();
          const style = window.getComputedStyle(node);
          out.push({
            tag: node.tagName.toLowerCase(),
            id: node.id || null,
            cls: node.className && typeof node.className === 'string' ? node.className.slice(0, 80) : null,
            text: src.slice(0, 300),
            visible: !!(rect.width && rect.height) && style.display !== 'none' && style.visibility !== 'hidden',
            y: Math.round(rect.top + window.scrollY)
          });
        }
        Array.from(node.children).forEach(walk);
      };
      walk(document.body);
      // de-duplicate nested repeats, keep the innermost per text
      const seen = new Map();
      out.forEach((h) => { if (!seen.has(h.text) || (!seen.get(h.text).visible && h.visible)) seen.set(h.text, h); });
      return Array.from(seen.values());
    });
    const shot = path.join(OUTDIR, 'hint-' + target.page.replace('.html', '') + '.png');
    await page.screenshot({ path: shot, fullPage: true });
    console.log(JSON.stringify({ page: target.page, role: target.role, hints: found, api, errors, screenshot: shot }));
    await ctx.close();
  }
  await browser.close();
  srv.kill('SIGKILL');
})().catch((e) => { console.log('PRESS FAILED ' + e.message); process.exit(1); });
