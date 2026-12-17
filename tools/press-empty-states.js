// WHAT THIS PROVES: for each candidate the sweep flagged, what the page actually is.
// It logs in as the role that reaches the page, opens it, and records: what the API returned,
// whether an empty sentence is DRAWN (visible, not merely present in the HTML) while the
// endpoint returned rows, whether any table rows were drawn, console errors and failed calls.
// Press and record only: this harness writes nothing to the database.
'use strict';
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const puppeteer = require('/home/sandbox/harness/node_modules/puppeteer-core');
const ROOT = '/home/sandbox/Miqat-Project';
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'es-'));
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
const ADMIN = '01156379995', SALES = '01156379994', ACC = '01156379993', CUST = '01156379992';

const CANDIDATES = [
  ['accounts-notification-preferences.html', ACC],
  ['accounts-profile.html', ACC],
  ['accounts-trip-changes-company.html', ACC],
  ['accounts-trip-changes.html', ACC],
  ['my-account.html', CUST],
  ['sales-call-log.html', SALES],
  ['sales-company-sync.html', SALES],
  ['admin-payments-backup.html', ADMIN],
  ['admin-payments-employee-profile.html', ADMIN],
  ['admin-payments-reconciliation.html', ADMIN],
  ['admin-profits-compensation.html', ADMIN],
  ['admin-profits-dashboard.html', ADMIN],
  ['admin-profits-governance.html', ADMIN],
  ['admin-accounts-dashboard.html', ADMIN],
  ['admin-accounts-details.html', ADMIN],
  ['admin-companies-dashboard.html', ADMIN],
  ['admin-employee-panel.html', ADMIN],
  ['admin-requests-ai.html', ADMIN],
  ['admin-sales-command.html', ADMIN],
  ['admin-sales-governance.html', ADMIN],
  ['admin-system-health.html', ADMIN],
  ['admin-user-profile.html', ADMIN],
  ['admin-users-companies-reps.html', ADMIN],
  ['admin-users-employees.html', ADMIN],
  ['admin-users-identity.html', ADMIN],
  ['admin-users-import-tasks.html', ADMIN],
  ['admin-users-requests.html', ADMIN],
  ['admin-users-roles.html', ADMIN],
  // sanity: the three pages whose live adapter was just wired
  ['accounts-manual-backup.html', ACC],
  ['accounts-report-details.html', ACC],
  ['accounts-report-export.html', ACC]
];

(async () => {
  console.log('  port ' + PORT + ', db ' + DB);
  const seed = spawnSync(process.execPath, ['server/seed-life.js'], { cwd: ROOT, env: ENV, encoding: 'utf8' });
  if (seed.status !== 0) { console.log('SEED FAILED ' + (seed.stderr || '').slice(-300)); process.exit(1); }
  const srv = spawn(process.execPath, ['server/server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 200; i++) { try { const r = await fetch(BASE + '/api/health'); if (r.ok) { up = true; break; } } catch (_) {} await sleep(250); }
  if (!up) { console.log('NO HEALTH on ' + PORT); srv.kill('SIGKILL'); process.exit(1); }

  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const sessions = {};
  const login = async (phone) => {
    if (sessions[phone]) return sessions[phone];
    const ctx = await browser.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport({ width: 1400, height: 1000 });
    await p.goto(BASE + '/login.html', { waitUntil: 'domcontentloaded' });
    await p.type('#loginIdentifier', phone);
    await p.type('#loginPassword', PW);
    await Promise.all([p.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {}), p.click('#submitBtn')]);
    await sleep(1000);
    sessions[phone] = { ctx, p };
    return sessions[phone];
  };

  const out = [];
  const from = Number(process.env.ES_FROM || 0), to = Number(process.env.ES_TO || CANDIDATES.length);
  console.log('  slice ' + from + '..' + to + ' of ' + CANDIDATES.length);
  for (const [page, phone] of CANDIDATES.slice(from, to)) {
    const { p } = await login(phone);
    const calls = [], errors = [];
    const onResp = async (r) => {
      const u = r.url();
      if (!u.includes('/api/')) return;
      const entry = { url: u.replace(BASE, ''), status: r.status(), req: r.request().method(), rows: null };
      calls.push(entry);
      if (r.request().method() !== 'GET' || r.status() !== 200) return;
      try {
        const j = await r.json();
        const counts = {};
        const walk = (o, prefix) => {
          if (!o || typeof o !== 'object') return;
          for (const k of Object.keys(o)) {
            const v = o[k];
            if (Array.isArray(v)) counts[(prefix ? prefix + '.' : '') + k] = v.length;
            else if (v && typeof v === 'object' && prefix.length < 24) walk(v, (prefix ? prefix + '.' : '') + k);
          }
        };
        walk(j, '');
        entry.rows = counts;
      } catch (_) {}
    };
    const onErr = (e) => errors.push(String(e.message || e).slice(0, 120));
    p.on('response', onResp);
    p.on('pageerror', onErr);
    await p.goto(BASE + '/' + page, { waitUntil: 'domcontentloaded' }).catch((e) => errors.push('goto: ' + e.message.slice(0, 80)));
    await sleep(2200);
    const facts = await p.evaluate(() => {
      const visible = (el) => {
        if (!el) return false;
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
      };
      const EMPTY_RE = /لا توجد|لا يوجد|مفيش|مفيش بيانات|لا نتائج|لا توجد نتائج|no data|no results|nothing (here|yet)|empty/i;
      const empties = Array.from(document.querySelectorAll('p,div,span,td,li,h3,h4'))
        .filter((el) => el.children.length === 0 && EMPTY_RE.test(el.textContent || '') && (el.textContent || '').trim().length < 160)
        .map((el) => ({ text: (el.textContent || '').trim().slice(0, 90), shown: visible(el), cls: (el.className || '').toString().slice(0, 40) }));
      const main = document.querySelector('main') || document.body;
      return {
        title: (document.title || '').slice(0, 70),
        textLen: (main.innerText || '').replace(/\s+/g, ' ').trim().length,
        tableRows: main.querySelectorAll('table tbody tr').length,
        cards: main.querySelectorAll('.acc-card, .adm-card, .card, .ref-card, .acc-kpi, .adm-usr-kpi').length,
        shownEmpties: empties.filter((e) => e.shown),
        hiddenEmpties: empties.filter((e) => !e.shown).length,
        body: (main.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 220)
      };
    });
    p.off('response', onResp);
    p.off('pageerror', onErr);
    const rows = calls.map((c) => {
      const rc = c.rows && Object.keys(c.rows).length
        ? ' {' + Object.keys(c.rows).filter((k) => c.rows[k] > 0).map((k) => k + ':' + c.rows[k]).slice(0, 6).join(', ') + '}'
        : '';
      return c.status + ' ' + c.req + ' ' + c.url + rc;
    });
    const bad = calls.filter((c) => c.status >= 400);
    out.push({ page, role: phone, ...facts, calls: rows, bad: bad.length, errors });
    console.log('\n== ' + page + '  (' + phone + ')');
    console.log('   title: ' + facts.title + ' | text ' + facts.textLen + ' | table rows ' + facts.tableRows + ' | cards ' + facts.cards);
    console.log('   calls: ' + (rows.length ? rows.join(' ; ') : 'none'));
    console.log('   visible empty sentence: ' + (facts.shownEmpties.length ? JSON.stringify(facts.shownEmpties) : 'none') + (facts.hiddenEmpties ? '  (hidden: ' + facts.hiddenEmpties + ')' : ''));
    if (bad.length) console.log('   FAILED CALLS: ' + JSON.stringify(bad.map((b) => b.status + ' ' + b.url)));
    if (errors.length) console.log('   PAGE ERRORS: ' + JSON.stringify(errors.slice(0, 3)));
    console.log('   text: ' + facts.body);
  }
  const OUT = process.env.ES_OUT || '/downloads/empty-state-candidates-' + from + '.json';
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
  console.log('\nwrote ' + OUT + ' with ' + out.length + ' pages');
  await browser.close(); srv.kill('SIGKILL');
  process.exit(0);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
