// WHAT THIS FINDS: which of the double-bind candidates are real. A candidate is a defect only
// when the page ends up with two listeners on the same element for the same event, and one
// press then sends two requests. Anything else is reported as not reproducible and left alone.
//
// Method: the listener counter is installed before any page script runs, so it sees every
// addEventListener the page makes. Then the page is re-rendered the way a person makes it
// re-render (its own refresh hook, or a filter change), the counts are read, and for any
// element carrying two listeners of the same type a single press is measured against the
// requests that leave the page.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project';
const UI = path.join(ROOT, 'Miqat UI-UX');
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'db-'));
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
const ROLES = { admin: '01156379995', accounts: '01156379993', sales: '01156379994', company: '01156379990', client: '01156379992' };

function roleFor(file) {
  if (/^admin-/.test(file)) return ROLES.admin;
  if (/^accounts-/.test(file)) return ROLES.accounts;
  if (/^sales-/.test(file)) return ROLES.sales;
  if (/^company-/.test(file)) return ROLES.company;
  if (/^payments/.test(file)) return ROLES.client;
  return null;
}

function pagesLoading(file) {
  return fs.readdirSync(UI).filter((h) => h.endsWith('.html'))
    .filter((h) => new RegExp('<script[^>]+src="\\./' + file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"').test(fs.readFileSync(path.join(UI, h), 'utf8')));
}

(async () => {
  const candidates = JSON.parse(fs.readFileSync('/tmp/double-bind.json', 'utf8'));
  const from = Number(process.env.TR_FROM || 0), to = Number(process.env.TR_TO || candidates.length);
  console.log('  port ' + PORT + ', candidates ' + from + '..' + to + ' of ' + candidates.length);
  spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV });
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { up = true; break; } } catch (_) {} await sleep(250); }
  if (!up) { console.log('NO HEALTH'); srv.kill('SIGKILL'); process.exit(1); }

  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const sessions = {};
  const session = async (phone, fresh) => {
    if (sessions[phone] && !fresh) return sessions[phone];
    if (sessions[phone] && fresh) { try { await sessions[phone].ctx.close(); } catch (_) {} delete sessions[phone]; }
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport({ width: 1400, height: 1000 });
    await p.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
    await p.type('#loginIdentifier', phone);
    await p.type('#loginPassword', PW);
    await Promise.all([p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {}), p.click('#submitBtn')]);
    await sleep(900);
    sessions[phone] = { ctx, p };
    return sessions[phone];
  };

  const results = [];
  for (let i = from; i < to; i++) {
    const c = candidates[i];
    const phone = roleFor(c.file);
    const pages = pagesLoading(c.file);
    if (!phone || !pages.length) { results.push({ ...c, verdict: 'not reachable from a page' }); console.log('-- ' + c.file + ' :: ' + c.fn + ' -> not reachable'); continue; }
    const page = pages[0];
    // A page that dies takes its browser context with it, so every candidate gets a clean one.
    let { p } = await session(phone, true);
    if (p.isClosed()) { delete sessions[phone]; ({ p } = await session(phone)); }
    try {
      await p.evaluateOnNewDocument(() => {
      window.__binds = {};
      const orig = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (type, fn, opts) {
        try {
          const el = this;
          const id = el && el.id ? el.id : null;
          if (id) {
            const k = id + '|' + type;
            window.__binds[k] = (window.__binds[k] || 0) + 1;
          }
        } catch (_) {}
        return orig.call(this, type, fn, opts);
      };
      });
    } catch (e) { console.log('-- ' + c.file + ' :: ' + c.fn + ' -> page lost: ' + e.message.slice(0, 60)); delete sessions[phone]; continue; }
    const posts = [];
    const onReq = (r) => { if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(r.method())) posts.push(r.url().replace(BASE, '')); };
    p.on('request', onReq);
    await p.goto(BASE + '/' + page, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await sleep(2500);
    const firstCounts = await p.evaluate(() => Object.assign({}, window.__binds));
    // Make the page re-render the way a person does: its own refresh hook if it has one,
    // otherwise a filter change.
    await p.evaluate(() => {
      try { if (window.SalesWorkspace && window.SalesWorkspace.refresh) window.SalesWorkspace.refresh(); } catch (_) {}
      const sel = document.querySelector('select');
      if (sel && sel.options && sel.options.length > 1) { sel.selectedIndex = 1; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    }).catch(() => {});
    await sleep(1800);
    const secondCounts = await p.evaluate(() => Object.assign({}, window.__binds));
    const doubled = Object.keys(secondCounts).filter((k) => secondCounts[k] > 1);
    const relevant = c.ids.map((id) => doubled.filter((k) => k.indexOf(id + '|') === 0)).flat();
    let verdict = 'not reproducible';
    if (relevant.length) {
      // A press on the element with two listeners: how many requests leave?
      const id = relevant[0].split('|')[0];
      const before = posts.length;
      await p.evaluate((elId) => { const el = document.getElementById(elId); if (el) el.click(); }, id).catch(() => {});
      await sleep(1500);
      verdict = (posts.length - before) >= 2 ? 'DEFECT: one press, two requests' : 'two listeners, one request (needs a human look)';
    }
    p.off('request', onReq);
    results.push({ ...c, page, doubled: relevant, firstCounts, secondCounts, verdict });
    console.log('-- ' + c.file + ' :: ' + c.fn + ' on ' + page + ' -> ' + verdict + (relevant.length ? ' [' + relevant.join(', ') + ']' : ''));
  }
  const OUT = process.env.TR_OUT || '/downloads/double-bind-triage-' + from + '.json';
  fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
  const defects = results.filter((r) => /DEFECT/.test(r.verdict));
  console.log('\nDEFECTS: ' + defects.length + ' of ' + results.length + ' checked  -> ' + OUT);
  await browser.close(); srv.kill('SIGKILL');
  process.exit(0);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
