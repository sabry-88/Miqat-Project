// WHAT THIS IS: a read-only check an approved operator can run on their own copy.
// It reads the database and reports every reconciliation case whose current status, or
// whose recorded transition history, the owner's rule would not allow. It writes nothing:
// the database is opened read-only, no migration runs, no row is touched.
//
//   node tools/check-reconciliation-rule.js --db /path/to/miqat.db
//   node tools/check-reconciliation-rule.js --db /path/to/miqat.db --summary
//   node tools/check-reconciliation-rule.js --db /path/to/miqat.db --json
//
// Without --db it reads data/miqat.db beside the repository root, which is where the
// server keeps its database by default.
//
// --summary prints aggregate counts only: how many cases, the status distribution, how many
// conflicts, and which checks ran. No case ids, no amounts, no dates, no login numbers and no
// database path, including in its exit-2 messages. That is the form to paste into a report. The default output is the detailed one, for the operator's own screen.
//
// A clean result only ever means "checked and found nothing". If the check could not be
// completed - no database, no reconciliation_cases table, no audit_log table, or history rows
// that cannot be read - the tool says so and exits 2. It never reports a pass for a check it
// did not run.
//
// Exit codes: 0 a completed check that found nothing,
//             1 a completed check that found rows breaking the rule,
//             2 the check could not be completed. Nothing is created or changed either way.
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
const asSummary = process.argv.includes('--summary');
const dbPath = arg('db', path.resolve(__dirname, '..', 'data', 'miqat.db'));

// One exit-2 path, so every "could not check" answer looks the same and carries why.
function cannotCheck(reason, checks, summaryReason) {
  // In summary mode the reason is the aggregate one: no path, no case id, no audit row id, no
  // OS message that could quote a path. The detailed reason stays for the operator's screen.
  const shown = asSummary ? (summaryReason || 'the check could not be completed.') : reason;
  if (asJson) {
    console.log(JSON.stringify({ database: asSummary ? null : dbPath, completed: false, exit_code: 2, reason: shown, checks: checks || {} }, null, 1));
    process.exit(2);
  }
  console.log('miqat reconciliation rule check - read only' + (asSummary ? ' (summary, aggregate counts only)' : ''));
  // In summary mode the "checked" block below already says whether the database opened, and the
  // path is withheld there, so the standalone line is dropped rather than printed twice.
  if (!asSummary) console.log('database : ' + dbPath);
  console.log('rule     : ' + RULE_LINE);
  console.log('');
  console.log('checked  :');
  const c = checks || {};
  console.log('  database                   : ' + (c.database_opened ? 'opened read-only' : 'NOT OPENED'));
  console.log('  reconciliation_cases table : ' + (c.table_present ? 'present' : 'NOT FOUND'));
  console.log('  cases read                 : ' + (c.cases_read === undefined ? '0' : c.cases_read));
  console.log('  audit_log table            : ' + (c.audit_present === undefined ? 'not reached' : (c.audit_present ? 'present' : 'NOT FOUND')));
  console.log('  history rows read          : ' + (c.history_rows === undefined ? 'not reached' : c.history_rows));
  if (c.history_unreadable_rows) console.log('  history rows not readable  : ' + c.history_unreadable_rows);
  console.log('  status-in-rule             : ' + (c.status_check_ran ? 'ran' : 'did not run'));
  console.log('  history-in-rule            : ' + (c.history_check_ran ? 'ran' : 'did not run'));
  console.log('');
  console.log('result   : the check could not be completed: ' + shown + ' Nothing was changed. Exit 2.');
  process.exit(2);
}

let db;
try {
  // readOnly: the connection itself refuses every write; there is no code path here that
  // tries one, and this makes that a property of the connection rather than a promise.
  db = new DatabaseSync(dbPath, { readOnly: true });
} catch (e) {
  cannotCheck('cannot open the database read-only (' + e.message + '). Pass the path with --db /path/to/miqat.db.', { database_opened: false },
    'the database could not be opened read-only, so nothing was checked. Pass the path with --db /path/to/miqat.db.');
}

function hasTable(name) {
  try { return Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?").get(name)); }
  catch (_) { return false; }
}

const checks = { database_opened: true, table_present: false, cases_read: 0, audit_present: false, history_rows: 0, history_unreadable_rows: 0, status_check_ran: false, history_check_ran: false };

checks.table_present = hasTable('reconciliation_cases');
if (!checks.table_present) {
  db.close();
  cannotCheck('this database has no reconciliation_cases table, so no case and no transition was checked.', checks,
    'this database has no reconciliation_cases table, so no case and no transition was checked.');
}

let cases;
try {
  cases = db.prepare('SELECT id, status, difference_piastres, explanation, created_at, resolved_at FROM reconciliation_cases ORDER BY created_at').all();
} catch (e) {
  db.close();
  cannotCheck('the reconciliation_cases table could not be read (' + e.message + ').', checks,
    'the reconciliation_cases table could not be read, so no case was checked.');
}
checks.cases_read = cases.length;
checks.status_check_ran = true;

const byCaseId = new Map(cases.map((c) => [c.id, c]));
const findings = [];

for (const c of cases) {
  if (!STATUSES.includes(c.status)) {
    findings.push({ kind: 'status the rule does not know', case_id: c.id, status: c.status });
  }
}

// The recorded history: every status change and every write-off leaves an audit row. Without
// this table the transitions cannot be checked at all, which is a failed check, not a pass.
checks.audit_present = hasTable('audit_log');
if (!checks.audit_present) {
  db.close();
  cannotCheck('this database has no audit_log table, so no transition history could be read. ' + cases.length + ' cases were read but their history was not verified.', checks,
    'this database has no audit_log table, so no transition history could be read. ' + cases.length + ' cases were read but their history was not verified.');
}

let rows;
try {
  rows = db.prepare(`SELECT id, entity_id, action, before_json, after_json, created_at,
                            actor_user_id, actor_role
                       FROM audit_log
                      WHERE entity_type = 'reconciliation_case'
                      ORDER BY created_at`).all();
} catch (e) {
  db.close();
  cannotCheck('the audit_log rows for reconciliation cases could not be read (' + e.message + ').', checks,
    'the audit_log rows for reconciliation cases could not be read, so no transition was checked.');
}
checks.history_rows = rows.length;
checks.history_check_ran = true;

// Who wrote each row. The audit row records the actor's id; the name and phone live in users.
// A row whose actor was deleted keeps the id and is reported as such rather than as anonymous:
// "no actor recorded" and "actor 0123" mean different things to a reviewer.
const actors = new Map();
if (hasTable('users')) {
  const ids = [...new Set(rows.map((r) => r.actor_user_id).filter(Boolean))];
  if (ids.length) {
    try {
      const found = db.prepare('SELECT id, name, phone FROM users WHERE id IN (' + ids.map(() => '?').join(',') + ')').all(...ids);
      for (const u of found) actors.set(u.id, u);
    } catch (_) { /* the name is a convenience; a missing one does not stop the check */ }
  }
}
const who = (r) => {
  if (!r.actor_user_id) return 'no actor recorded on the audit row';
  const u = actors.get(r.actor_user_id);
  if (!u) return 'actor ' + r.actor_user_id + ' (user row not found)';
  return (u.name || u.id) + ' (' + (u.phone || 'no phone') + ')';
};

const unreadable = [];
const grouped = {};
for (const r of rows) (grouped[r.entity_id] = grouped[r.entity_id] || []).push(r);
for (const [caseId, list] of Object.entries(grouped)) {
  let previous = null;
  for (const r of list) {
    let before = null, after = null, parsed = true;
    try { before = r.before_json ? JSON.parse(r.before_json) : null; } catch (_) { parsed = false; }
    try { after = r.after_json ? JSON.parse(r.after_json) : null; } catch (_) { parsed = false; }
    const to = after && after.status;
    // A row this tool cannot read as a status change is history it cannot verify. Counting it
    // as fine is the silent zero that makes a clean result meaningless.
    if (!parsed || !to) { unreadable.push({ id: r.id, case_id: caseId, action: r.action, at: r.created_at }); continue; }
    const from = (before && before.status) || previous;
    if (!STATUSES.includes(to)) {
      findings.push({ kind: 'history names a status the rule does not know', case_id: caseId, status: to, action: r.action, at: r.created_at, actor: who(r), actor_user_id: r.actor_user_id || null });
    } else if (from && from !== to && !(RULE[from] || []).includes(to)) {
      findings.push({ kind: 'history has a transition the rule refuses', case_id: caseId, from, to, action: r.action, at: r.created_at, actor: who(r), actor_user_id: r.actor_user_id || null });
    }
    previous = to;
  }
}
checks.history_unreadable_rows = unreadable.length;

const by_status = STATUSES.reduce((acc, s) => Object.assign(acc, { [s]: cases.filter((c) => c.status === s).length }), {});
const unknown_statuses = cases.filter((c) => !STATUSES.includes(c.status)).length;
db.close();

if (unreadable.length) {
  const detail = unreadable.map((u) => u.id + ' on ' + u.case_id + ' (' + u.action + ' at ' + u.at + ')').join('; ');
  cannotCheck(unreadable.length + (unreadable.length === 1 ? ' audit row' : ' audit rows') + ' for reconciliation cases could not be read as a status change (' + detail + '), so the history is not verified.', checks,
    unreadable.length + (unreadable.length === 1 ? ' audit row' : ' audit rows') + ' for reconciliation cases could not be read as a status change, so the history is not verified.');
}

const kinds = findings.reduce((acc, f) => Object.assign(acc, { [f.kind]: (acc[f.kind] || 0) + 1 }), {});

if (asJson) {
  const base = {
    database: asSummary ? null : dbPath,
    completed: true,
    rule: RULE,
    checks,
    cases: cases.length,
    by_status,
    findings_count: findings.length
  };
  console.log(JSON.stringify(asSummary ? base : Object.assign({}, base, { checked_at: new Date().toISOString(), history_rows: rows.length, findings_by_kind: kinds, findings }), null, 1));
  process.exit(findings.length ? 1 : 0);
}

if (asSummary) {
  // Aggregates only: what a report can carry without moving a case id or an amount out.
  console.log('miqat reconciliation rule check - read only (summary, aggregate counts only)');
  console.log('database : opened read-only (path withheld: this mode carries no path, id, amount or date)');
  console.log('checks   : reconciliation_cases present, audit_log present, status-in-rule ran, history-in-rule ran');
  console.log('cases    : ' + cases.length + (unknown_statuses ? ' (' + unknown_statuses + ' in a status the rule does not know)' : ''));
  console.log('by status: ' + STATUSES.map((s) => s + ' ' + by_status[s]).join(', '));
  console.log('findings : ' + findings.length + (findings.length ? ' (' + Object.entries(kinds).map(([k, n]) => k + ' ' + n).join(', ') + ')' : ''));
  console.log('result   : completed check, ' + (findings.length ? findings.length + (findings.length === 1 ? ' conflict' : ' conflicts') + ' found' : 'no conflicts') + '. Nothing was changed. Exit ' + (findings.length ? 1 : 0) + '.');
  process.exit(findings.length ? 1 : 0);
}

// One line per finding, and the line carries what a reader needs to act on it without
// looking anything up: the case, the status it is in now, the money, and the move itself
// with its time and the person the audit row names as having made it.
function describe(f) {
  const c = byCaseId.get(f.case_id);
  const now = c ? c.status : 'case row not found in reconciliation_cases';
  const money = c ? ' | difference ' + c.difference_piastres + ' piastres' : '';
  let what;
  if (f.kind === 'status the rule does not know') {
    what = 'current status «' + f.status + '» is not one of ' + STATUSES.join(', ');
  } else if (f.kind === 'history names a status the rule does not know') {
    what = 'history wrote «' + f.status + '» (' + f.action + ' at ' + f.at + ', by ' + f.actor + '), which is not one of ' + STATUSES.join(', ');
  } else {
    what = 'history moved ' + f.from + ' -> ' + f.to + ', which the rule refuses (' + f.action + ' at ' + f.at + ', by ' + f.actor + ')';
  }
  return '  ' + f.case_id + ' | now: ' + now + money + ' | ' + what;
}

console.log('miqat reconciliation rule check - read only');
console.log('database : ' + dbPath);
console.log('rule     : ' + RULE_LINE);
console.log('');
console.log('checked  :');
console.log('  database                   : opened read-only');
console.log('  reconciliation_cases table : present');
console.log('  cases read                 : ' + cases.length);
console.log('  audit_log table            : present');
console.log('  history rows read          : ' + rows.length + ' (entity_type = \'reconciliation_case\')');
console.log('  status-in-rule             : ran');
console.log('  history-in-rule            : ran');
console.log('');
console.log('findings : ' + findings.length);
if (findings.length) {
  console.log('');
  for (const f of findings) console.log(describe(f));
  console.log('');
  console.log('result   : completed check, ' + findings.length + (findings.length === 1 ? ' row breaks' : ' rows break') + ' the rule. Nothing was changed. Exit 1.');
} else {
  console.log('result   : completed check. ' + (cases.length === 0
    ? 'The table exists and holds 0 cases; both checks ran and there was nothing to check.'
    : 'Every case and every recorded transition obeys the rule.') + ' Nothing was changed. Exit 0.');
}
process.exit(findings.length ? 1 : 0);
