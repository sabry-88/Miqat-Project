// WHAT THIS IS: a read-only check an approved operator can run on their own copy.
// It reads the database and reports every reconciliation case whose current status, or
// whose recorded transition history, the owner's rule would not allow. It writes nothing:
// the database is opened read-only, no migration runs, no row is touched.
//
//   node tools/check-reconciliation-rule.js --db /path/to/miqat.db
//   node tools/check-reconciliation-rule.js --db /path/to/miqat.db --json
//
// Without --db it reads data/miqat.db beside the repository root, which is where the
// server keeps its database by default. If that file is not there, nothing is created:
// it says so and exits 2.
//
// Exit codes: 0 the data obeys the rule (or there are no reconciliation cases yet),
//             1 the run finished and found rows that break the rule,
//             2 the database could not be opened read-only (missing, wrong path, not a db).
'use strict';
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const RULE = {
  open: ['investigating'],
  investigating: ['resolved', 'written_off'],
  resolved: [],
  written_off: []
};
const STATUSES = Object.keys(RULE);
const RULE_LINE = 'open -> investigating; investigating -> resolved or written_off; resolved and written_off are final';

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const asJson = process.argv.includes('--json');
const dbPath = arg('db', path.resolve(__dirname, '..', 'data', 'miqat.db'));

let db;
try {
  // readOnly: the connection itself refuses every write; there is no code path here that
  // tries one, and this makes that a property of the connection rather than a promise.
  db = new DatabaseSync(dbPath, { readOnly: true });
} catch (e) {
  console.log('Cannot open ' + dbPath + ' read-only: ' + e.message);
  console.log('Pass the database path with --db /path/to/miqat.db. Nothing was created or changed.');
  process.exit(2);
}

function hasTable(name) {
  try { return Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(name)); }
  catch (_) { return false; }
}

if (!hasTable('reconciliation_cases')) {
  db.close();
  console.log('No reconciliation_cases table in ' + dbPath + '. This database has no reconciliation cases to check.');
  process.exit(0);
}

const cases = db.prepare('SELECT id, status, difference_piastres, explanation, created_at, resolved_at FROM reconciliation_cases ORDER BY created_at').all();
const byCaseId = new Map(cases.map((c) => [c.id, c]));
const findings = [];

for (const c of cases) {
  if (!STATUSES.includes(c.status)) {
    findings.push({ kind: 'status the rule does not know', case_id: c.id, status: c.status });
  }
}

// The recorded history: every status change and every write-off leaves an audit row.
let historyRows = 0;
const hasAudit = hasTable('audit_log');
if (hasAudit) {
  const rows = db.prepare(`SELECT id, entity_id, action, before_json, after_json, created_at
                             FROM audit_log
                            WHERE entity_type = 'reconciliation_case'
                            ORDER BY created_at`).all();
  historyRows = rows.length;
  const grouped = {};
  for (const r of rows) (grouped[r.entity_id] = grouped[r.entity_id] || []).push(r);
  for (const [caseId, list] of Object.entries(grouped)) {
    let previous = null;
    for (const r of list) {
      let before = null, after = null;
      try { before = r.before_json ? JSON.parse(r.before_json) : null; } catch (_) {}
      try { after = r.after_json ? JSON.parse(r.after_json) : null; } catch (_) {}
      const from = (before && before.status) || previous;
      const to = after && after.status;
      if (!to) continue;
      if (!STATUSES.includes(to)) {
        findings.push({ kind: 'history names a status the rule does not know', case_id: caseId, status: to, action: r.action, at: r.created_at });
      } else if (from && from !== to && !(RULE[from] || []).includes(to)) {
        findings.push({ kind: 'history has a transition the rule refuses', case_id: caseId, from, to, action: r.action, at: r.created_at });
      }
      previous = to;
    }
  }
}

const by_status = STATUSES.reduce((acc, s) => Object.assign(acc, { [s]: cases.filter((c) => c.status === s).length }), {});
db.close();

if (asJson) {
  console.log(JSON.stringify({
    database: dbPath,
    checked_at: new Date().toISOString(),
    rule: RULE,
    cases: cases.length,
    by_status,
    history_rows: historyRows,
    findings
  }, null, 1));
  process.exit(findings.length ? 1 : 0);
}

// One line per finding, and the line carries what a reader needs to act on it without
// looking anything up: the case, the status it is in now, the money, and the move itself.
function describe(f) {
  const c = byCaseId.get(f.case_id);
  const now = c ? c.status : 'case row not found in reconciliation_cases';
  const money = c ? ' | difference ' + c.difference_piastres + ' piastres' : '';
  let what;
  if (f.kind === 'status the rule does not know') {
    what = 'current status «' + f.status + '» is not one of ' + STATUSES.join(', ');
  } else if (f.kind === 'history names a status the rule does not know') {
    what = 'history wrote «' + f.status + '» (' + f.action + ' at ' + f.at + '), which is not one of ' + STATUSES.join(', ');
  } else {
    what = 'history moved ' + f.from + ' -> ' + f.to + ' (' + f.action + ' at ' + f.at + '), which the rule refuses';
  }
  return '  ' + f.case_id + ' | now: ' + now + money + ' | ' + what;
}

const counts = STATUSES.map((s) => s + ' ' + by_status[s]).join(', ');
console.log('miqat reconciliation rule check - read only');
console.log('database : ' + dbPath);
console.log('rule     : ' + RULE_LINE);
console.log('cases    : ' + cases.length + ' (' + counts + ')');
console.log('history  : ' + historyRows + ' audit rows for reconciliation cases');
console.log('findings : ' + findings.length);
if (findings.length) {
  console.log('');
  for (const f of findings) console.log(describe(f));
  console.log('');
  console.log('result   : ' + findings.length + (findings.length === 1 ? ' row breaks' : ' rows break') + ' the rule. Nothing was changed. Exit 1.');
} else {
  console.log('result   : every case and every recorded transition obeys the rule. Nothing was changed. Exit 0.');
}
process.exit(findings.length ? 1 : 0);
