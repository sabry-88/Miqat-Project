// WHAT THIS IS: a read-only check an approved operator can run on their own copy.
// It reads the database and reports every reconciliation case whose current status, or
// whose recorded transition history, the owner's rule would not allow. It writes nothing:
// the database is opened read-only, no migration runs, no row is touched.
//
//   node tools/check-reconciliation-rule.js --db /path/to/miqat.db
//
// Exit code 0 means the data obeys the rule, 1 means it found rows that do not.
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

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const dbPath = arg('db', path.resolve(__dirname, '..', 'data', 'miqat.db'));
let db;
try {
  db = new DatabaseSync(dbPath, { readOnly: true });
} catch (e) {
  console.log('Cannot open ' + dbPath + ' read-only: ' + e.message);
  process.exit(2);
}

function hasTable(name) {
  try { return Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(name)); }
  catch (_) { return false; }
}

if (!hasTable('reconciliation_cases')) {
  console.log('No reconciliation_cases table in ' + dbPath + '. Nothing to check.');
  process.exit(0);
}

const cases = db.prepare('SELECT id, status, difference_piastres, explanation, created_at, resolved_at FROM reconciliation_cases ORDER BY created_at').all();
const findings = [];

for (const c of cases) {
  if (!STATUSES.includes(c.status)) {
    findings.push({ kind: 'status not in the rule', id: c.id, detail: 'status is «' + c.status + '», the rule knows ' + STATUSES.join(', ') });
  }
}

// The recorded history: every status change and every write-off leaves an audit row.
const hasAudit = hasTable('audit_log');
if (hasAudit) {
  const rows = db.prepare(`SELECT id, entity_id, action, before_json, after_json, created_at
                             FROM audit_log
                            WHERE entity_type = 'reconciliation_case'
                            ORDER BY created_at`).all();
  const byCase = {};
  for (const r of rows) (byCase[r.entity_id] = byCase[r.entity_id] || []).push(r);
  for (const [caseId, list] of Object.entries(byCase)) {
    let previous = null;
    for (const r of list) {
      let before = null, after = null;
      try { before = r.before_json ? JSON.parse(r.before_json) : null; } catch (_) {}
      try { after = r.after_json ? JSON.parse(r.after_json) : null; } catch (_) {}
      const from = (before && before.status) || previous;
      const to = after && after.status;
      if (!to) continue;
      if (!STATUSES.includes(to)) {
        findings.push({ kind: 'history names a status the rule does not know', id: caseId, detail: r.action + ' wrote «' + to + '» at ' + r.created_at });
      } else if (from && from !== to && !(RULE[from] || []).includes(to)) {
        findings.push({ kind: 'history has a transition the rule refuses', id: caseId, detail: from + ' -> ' + to + ' (' + r.action + ' at ' + r.created_at + ')' });
      }
      previous = to;
    }
  }
}

const out = {
  database: dbPath,
  checked_at: new Date().toISOString(),
  rule: RULE,
  cases: cases.length,
  by_status: STATUSES.reduce((acc, s) => Object.assign(acc, { [s]: cases.filter((c) => c.status === s).length }), {}),
  findings
};
console.log(JSON.stringify(out, null, 1));
db.close();
process.exit(findings.length ? 1 : 0);
