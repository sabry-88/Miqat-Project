// WHAT THIS PROVES: Differential block audit: compares what a page renders against what the database holds, block by block.
// HOW TO RUN: node tools/audit2.js
// Needs puppeteer-core (npm i puppeteer-core, or set PUPPETEER_MODULE) and a Chrome (set CHROME_PATH).
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require(process.env.PUPPETEER_MODULE || 'puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project', UI = path.join(ROOT, 'Miqat UI-UX');
const START = parseInt(process.argv[2] || '0', 10), MAX = parseInt(process.argv[3] || '999', 10);
const PORT = '4872', BASE = 'http://127.0.0.1:' + PORT;
const OUT = '/tmp/audit2.json';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'audit2-'));
const PW = 'Miqat@Test1234';
const ENV = Object.assign({}, process.env, {
  MIQAT_DB_PATH: path.join(SCRATCH, 'miqat.db'), PORT, MIQAT_REASSIGN_SWEEP: 'off',
  TEST_CUSTOMER_PASSWORD: PW, TEST_COMPANY_PASSWORD: PW, TEST_NEW_COMPANY_PASSWORD: PW,
  TEST_ACCOUNTS_EMPLOYEE_PASSWORD: PW, MIQAT_SALES_PASSWORD: PW, MIQAT_ADMIN_PASSWORD: PW,
  MIQAT_DOCUMENTS_DIR: path.join(SCRATCH, 'd'), MIQAT_BACKUPS_DIR: path.join(SCRATCH, 'b'),
  MIQAT_REPORTS_DIR: path.join(SCRATCH, 'r'),
  MIQAT_ADMIN_PHONE: '01156379995', MIQAT_SALES_PHONE: '01156379994', MIQAT_SALES_EMAIL: 'sales-test@miqat.test'
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (m) => { try { fs.appendFileSync('/tmp/audit2.log', m + '\n'); } catch (e) {} };
const KEEP = /^\/api\/(auth|health|ui)\//;

const BLOCK_FN = `(() => {
  const CARDISH = /(^|[-_ ])(card|panel|widget|tile)([-_ ]|$)|^(sec|card|panel|widget|sum|stats?|metric)-/;
  const EXCLUDE = /(filter|modal|toast|nav|sidebar|drawer|hamburger|overlay|tooltip|form|employee-card|auth-|footer|header|backdrop|picker|calendar-pop|search|tab-|cookie|dev-notice|empty-state|skeleton|icon|cnf-|dialog|toolbar)/i;
  const all = Array.from(document.querySelectorAll('body *')).filter((el) => {
    // A hidden element is not a rendered block: an action box that is hidden
    // because there is no action is the honest state, not an empty block.
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
    const id = el.id || ''; const cls = (el.className && el.className.toString) ? el.className.toString() : '';
    return (el.tagName === 'TABLE' || el.tagName === 'CANVAS' || CARDISH.test(cls) || CARDISH.test(id)) && !EXCLUDE.test(id) && !EXCLUDE.test(cls);
  });
  const top = all.filter((el) => !all.some((o) => o !== el && o.contains(el)));
  const seen = {};
  return top.map((el) => {
    const cls = (el.className && el.className.toString) ? el.className.toString().trim().split(/\\s+/)[0] : '';
    let key = el.id ? ('#' + el.id) : (el.tagName.toLowerCase() + (cls ? '.' + cls : ''));
    seen[key] = (seen[key] || 0) + 1; if (!el.id) key = key + '#' + seen[key];
    const txt = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
    return { key, tag: el.tagName, id: el.id || '', cls, text: txt.slice(0, 320), len: txt.length,
      hasTable: !!el.querySelector('table'), hasCanvas: !!el.querySelector('canvas'),
      hasData: !!el.querySelector('table,canvas,[id*="val"],[id*="count"],[id*="amount"],[id*="total"],[id*="stat"],[id*="kpi"],[class*="kpi"],[class*="value"],[class*="metric"]') };
  });
})()`;

(async () => {
  spawnSync(process.execPath, ['server/seed-demo.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  const fd = fs.openSync(path.join(SCRATCH, 'log'), 'a');
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: ['ignore', fd, fd] });
  for (let i = 0; i < 120; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) break; } catch (_) {} await sleep(300); }
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const ROLES = { admin: '01156379995', accounts: '01156379993', sales: '01156379994', company: '01156379990', customer: '01156379992', newcompany: '01156379991' };
  const ctxs = {};
  for (const [role, id] of Object.entries(ROLES)) {
    const ctx = await browser.createBrowserContext();
    const pg = await ctx.newPage();
    await pg.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
    const r = await pg.evaluate(async (phone, pw) => {
      const res = await fetch('/api/auth/login', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: phone, password: pw }) });
      const j = await res.json(); const tok = (j.data && j.data.token) || j.token || null;
      if (tok) { localStorage.setItem('miqat_token', tok); localStorage.setItem('miqat_lang', 'ar'); }
      return { status: res.status, tok: !!tok, role: (j.user && j.user.role) || (j.data && j.data.user && j.data.user.role) };
    }, id, PW);
    log('LOGIN ' + role + ' ' + JSON.stringify(r));
    ctxs[role] = ctx;
  }
  const T0 = Date.now();
  const pages = fs.readdirSync(UI).filter((f) => f.endsWith('.html')).sort();
  const done = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
  let n = 0;
  for (let i = START; i < pages.length && n < MAX; i++) {
    const f = pages[i];
    if (done[f]) continue;
    if (Date.now() - T0 > 82000) { log('BUDGET STOP at ' + f); break; }
    const role = f.startsWith('admin-') ? 'admin' : f.startsWith('accounts-') ? 'accounts' : f.startsWith('sales-') ? 'sales' : f.startsWith('company-') ? 'company' : f.startsWith('new-company') ? 'newcompany' : 'customer';
    const ctx = ctxs[role];
    const run = async (blank) => {
      const calls = [], bad = [];
      const page = await ctx.newPage();
      await page.setViewport({ width: 1400, height: 950 });
      await page.setRequestInterception(true);
      page.on('request', (r) => {
        const u = r.url();
        if (!u.includes('/api/')) { r.continue().catch(() => {}); return; }
        const p = u.replace(BASE, '').split('?')[0];
        calls.push(p + (u.includes('?') ? '?' + u.split('?')[1].slice(0, 40) : ''));
        if (blank && !KEEP.test(p)) { r.respond({ status: 200, contentType: 'application/json', body: '{"data":{}}' }).catch(() => {}); return; }
        r.continue().catch(() => {});
      });
      page.on('response', (r) => { const u = r.url(); if (u.includes('/api/') && r.status() >= 400) bad.push(r.status() + ' ' + u.replace(BASE, '')); });
      let out = null;
      try {
        await page.goto(BASE + '/' + encodeURIComponent(f), { waitUntil: 'domcontentloaded', timeout: 12000 });
        await sleep(blank ? 550 : 750);
        out = await page.evaluate(BLOCK_FN);
      } catch (e) { out = { err: e.message.slice(0, 120) }; }
      let meta = null;
      try { meta = await page.evaluate(() => ({ title: document.title, rows: document.querySelectorAll('table tbody tr').length, path: location.pathname, liveOnly: !!window.MIQAT_LIVE_ONLY })); } catch (e) {}
      await page.close().catch(() => {});
      return { calls: [...new Set(calls)], bad, blocks: out, meta };
    };
    const cap = (pr, ms) => Promise.race([pr, new Promise((res) => setTimeout(() => res('TIMEOUT'), ms))]);
    try {
      const t0 = Date.now();
      const a = await cap(run(false), 20000);
      const b = a === 'TIMEOUT' ? 'TIMEOUT' : await cap(run(true), 20000);
      const ta = Date.now() - t0;
      if (a === 'TIMEOUT' || b === 'TIMEOUT') { done[f] = { role, timedOut: true }; log('PAGE ' + f + ' TIMEOUT'); n++; fs.writeFileSync(OUT, JSON.stringify(done)); continue; }
      done[f] = { role, title: (a.meta || {}).title || '', path: (a.meta || {}).path || '', rows: (a.meta || {}).rows || 0, calls: a.calls, bad: a.bad, blocks: a.blocks };
      const bmap = {}; for (const x of (b.blocks || [])) bmap[x.key] = x;
      done[f].blankBlocks = bmap;
      log('PAGE ' + f + ' ' + ta + 'ms calls=' + a.calls.length + ' blocks=' + (a.blocks || []).length);
    } catch (e) { done[f] = { role, error: e.message.slice(0, 160) }; log('ERR ' + f + ' ' + e.message.slice(0, 100)); }
    n++; fs.writeFileSync(OUT, JSON.stringify(done));
  }
  log('DONE n=' + n + ' total=' + Object.keys(done).length + '/' + pages.length);
  await browser.close(); srv.kill('SIGKILL');
})().catch((e) => { log('AUDIT2 FAILED ' + e.stack.slice(0, 400)); process.exit(1); });
