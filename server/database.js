/**
 * MIQAT PLATFORM - DATABASE CONNECTION
 *
 * One connection for the whole app, one place that sets the pragmas.
 *
 * On start:
 *   - if data/miqat.db is a pre-v2 database (it has users but no persons), it is
 *     moved aside to data/miqat-legacy-YYYYMMDD.db, never deleted
 *   - if the database is empty, server/schema.sql is applied
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.resolve(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = process.env.MIQAT_DB_PATH || path.join(DATA_DIR, 'miqat.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

function inspect(file) {
  if (!fs.existsSync(file)) return { exists: false };
  let probe = null;
  try {
    probe = new DatabaseSync(file);
    const tables = probe.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(r => r.name);
    return { exists: true, tables, legacy: tables.includes('users') && !tables.includes('persons') };
  } catch (err) {
    return { exists: true, tables: [], legacy: false, error: err.message };
  } finally {
    if (probe) { try { probe.close(); } catch (_) {} }
  }
}

function archive(file) {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const target = file.replace(/\.db$/, '-legacy-' + stamp + '.db');
  for (const suffix of ['', '-wal', '-shm']) {
    const from = file + suffix;
    if (!fs.existsSync(from)) continue;
    const to = target + suffix;
    if (fs.existsSync(to)) fs.unlinkSync(to);
    fs.renameSync(from, to);
  }
  console.warn('[database] pre-v2 database archived as ' + path.basename(target));
  return target;
}

const before = inspect(DB_PATH);
if (before.legacy) archive(DB_PATH);

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA synchronous = NORMAL;');

function tableExists(name) {
  return Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
}

function isInitialised() {
  return tableExists('persons') && tableExists('bookings') && tableExists('ledger_entries');
}

function applySchema() {
  db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
}

if (!isInitialised()) {
  applySchema();
  console.log('[database] schema applied, tables: ' + tableCount());
}

/**
 * Columns added after the first release. A database created by an earlier
 * version is upgraded in place, so nobody has to throw their data away to get
 * a new field.
 */
function columnExists(table, column) {
  if (!tableExists(table)) return false;
  return db.prepare('PRAGMA table_info("' + table + '")').all().some((c) => c.name === column);
}

/**
 * The linked payment corrections. A database created before this table existed
 * gets it on load, so nobody has to delete their data to record a correction.
 * A correction is a new row pointing at the payment it corrects: the payments
 * row is never rewritten, and the original amount stays readable beside it.
 */
function ensurePaymentCorrections() {
  if (!tableExists('payments')) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS payment_corrections (
      id                        TEXT PRIMARY KEY,
      payment_id                TEXT NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
      corrected_amount_piastres INTEGER NOT NULL CHECK (corrected_amount_piastres > 0),
      reason                    TEXT NOT NULL,
      created_by_user_id        TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS idx_payment_corrections_payment ON payment_corrections(payment_id, created_at);
  `);
}

/**
 * payment_schedule.status_changed_at: the date an instalment moved to «متأخر».
 * The state existed in the table's status list with nothing writing it and no
 * record of when it was written; an older database gets the column on load.
 */
function ensureInstalmentStatusDate() {
  if (!tableExists('payment_schedule')) return;
  if (!columnExists('payment_schedule', 'status_changed_at')) {
    db.exec('ALTER TABLE payment_schedule ADD COLUMN status_changed_at TEXT;');
    console.log('[database] payment_schedule.status_changed_at added');
  }
}

function ensureColumns() {
  // is_demo: which rows the installer planted. A row is demo only when the code
  // that wrote it said so - the seeding functions set the flag on the rows they
  // create, and no API route ever sets it. A build with seeding off has no
  // flagged rows, so nothing is labelled as demo.
  const demoFlagTables = ['companies', 'programs', 'trips', 'offers', 'agreements',
    'agreement_commission_rules', 'users', 'persons', 'notifications', 'sales_employees',
    'staff_profiles', 'employee_requests', 'requests', 'bookings', 'contracts',
    'company_notifications', 'company_applications', 'sales_employees'];
  for (const t of demoFlagTables) {
    if (tableExists(t) && !columnExists(t, 'is_demo')) {
      db.exec('ALTER TABLE ' + t + ' ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;');
      console.log('[database] ' + t + '.is_demo added');
    }
  }
  // company_cases.assigned_to_user_id: the administrator a case is assigned to.
  // The command centre's reassign control writes it. A case with no owner reads
  // as unassigned rather than showing a made-up name.
  // company_users and agreement_history carry demo flags now: the seeded company
  // login link and the seeded agreement history row could not be told apart from
  // real ones.
  // users.can_create_accounts: the explicit creation grant. A column rather than a
  // row in the denial list, because a capability allowed by default cannot say
  // "you may not create accounts".
  if (tableExists('users') && !columnExists('users', 'can_create_accounts')) {
    db.exec('ALTER TABLE users ADD COLUMN can_create_accounts INTEGER NOT NULL DEFAULT 0;');
    console.log('[database] users.can_create_accounts added');
  }
  if (tableExists('company_users') && !columnExists('company_users', 'is_demo')) {
    db.exec('ALTER TABLE company_users ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;');
    console.log('[database] company_users.is_demo added');
  }
  if (tableExists('agreement_history') && !columnExists('agreement_history', 'is_demo')) {
    db.exec('ALTER TABLE agreement_history ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0;');
    console.log('[database] agreement_history.is_demo added');
  }
  // permission_grants: the grants requireCapability reads. The table was never in the
  // schema and nothing created it, so on a database built without the demo seed every
  // capability-gated route threw "no such table: permission_grants" - the refunds decision,
  // the settlements steps, payroll, the write-off. The seeded database only had it because
  // an older build made it. Created here so a fresh product database has it.
  if (tableExists('users') && !tableExists('permission_grants')) {
    db.exec(`CREATE TABLE IF NOT EXISTS permission_grants (
      id                   TEXT PRIMARY KEY,
      user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      capability           TEXT NOT NULL,
      capability_scope     TEXT,
      granted_by_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
      granted_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      revoked_by_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
      revoked_at           TEXT,
      source_set_id        TEXT
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS idx_pgrants_user ON permission_grants(user_id, capability)');
    console.log('[database] permission_grants created');
  }
  // reconciliation_cases.created_by_user_id: who opened the case, beside who owns it.
  if (tableExists('reconciliation_cases') && !columnExists('reconciliation_cases', 'created_by_user_id')) {
    db.exec('ALTER TABLE reconciliation_cases ADD COLUMN created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;');
    console.log('[database] reconciliation_cases.created_by_user_id added');
  }
  // refund_executions: one row per actual transfer against a refund request, so a
  // request can be paid in parts. The table is created here for databases that
  // already exist; schema.sql has it for a clean install.
  //
  // Backfill, and exactly what it leaves unknown: every refund already marked paid
  // gets one execution carrying its amount and the bank reference and date the row
  // holds. executed_by_user_id stays NULL because nothing on the row records who
  // recorded that transfer (there is no such column, and the activity trail only
  // has it for transfers recorded after the trail existed). method stays NULL for
  // the same reason. Those two nulls are the honest answer, not a gap to fill in
  // by guessing. Reversal: DROP TABLE refund_executions - the refund rows are not
  // touched by this migration, so dropping the table restores the old shape
  // exactly.
  if (tableExists('refunds')) {
    db.exec(`CREATE TABLE IF NOT EXISTS refund_executions (
      id                  TEXT PRIMARY KEY,
      refund_id           TEXT NOT NULL REFERENCES refunds(id) ON DELETE CASCADE,
      amount_piastres     INTEGER NOT NULL CHECK (amount_piastres > 0),
      executed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      executed_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      bank_reference      TEXT,
      method              TEXT,
      idempotency_key     TEXT,
      failed_at           TEXT,
      failure_reason      TEXT,
      source              TEXT NOT NULL DEFAULT 'operator',
      note                TEXT,
      UNIQUE (refund_id, idempotency_key)
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS idx_refund_executions_refund ON refund_executions(refund_id, executed_at)');
    const missing = db.prepare(`SELECT r.* FROM refunds r
                                 WHERE r.status = 'paid'
                                   AND NOT EXISTS (SELECT 1 FROM refund_executions e WHERE e.refund_id = r.id)`).all();
    let backfilled = 0;
    for (const r of missing) {
      db.prepare(`INSERT INTO refund_executions
          (id, refund_id, amount_piastres, executed_by_user_id, executed_at, bank_reference, method, source, note)
          VALUES (?,?,?,?,?,?,?, 'backfill', ?)`)
        .run('rexe-bf-' + r.id, r.id, r.amount_piastres, null,
          r.executed_at || r.transferred_at || r.created_at, r.transfer_reference || null, null,
          'backfilled from a refund already marked paid; the actor and method were never recorded');
      backfilled += 1;
    }
    if (backfilled) console.log('[database] refund_executions backfilled for ' + backfilled + ' paid refund(s)');
  }
  // company_settlements: the company's own confirmation of the settlement. Three
  // columns, added to a database that already exists so the ladder's last rung has
  // somewhere to write instead of reading as "not recorded in any field".
  if (tableExists('company_settlements') && !columnExists('company_settlements', 'confirmed_at')) {
    db.exec('ALTER TABLE company_settlements ADD COLUMN confirmed_at TEXT;');
    console.log('[database] company_settlements.confirmed_at added');
  }
  if (tableExists('company_settlements') && !columnExists('company_settlements', 'confirmed_by_user_id')) {
    db.exec('ALTER TABLE company_settlements ADD COLUMN confirmed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;');
    console.log('[database] company_settlements.confirmed_by_user_id added');
  }
  if (tableExists('company_settlements') && !columnExists('company_settlements', 'confirmation_note')) {
    db.exec('ALTER TABLE company_settlements ADD COLUMN confirmation_note TEXT;');
    console.log('[database] company_settlements.confirmation_note added');
  }
  // contracts.signed_by_user_id: which account signed, beside the name that was typed.
  // The audit row written with the signature names the same account.
  if (tableExists('contracts') && !columnExists('contracts', 'signed_by_user_id')) {
    db.exec('ALTER TABLE contracts ADD COLUMN signed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;');
    console.log('[database] contracts.signed_by_user_id added');
  }
  if (tableExists('company_cases') && !columnExists('company_cases', 'assigned_to_user_id')) {
    db.exec('ALTER TABLE company_cases ADD COLUMN assigned_to_user_id TEXT REFERENCES users(id) ON DELETE SET NULL;');
    console.log('[database] company_cases.assigned_to_user_id added');
  }
  if (tableExists('companies') && !columnExists('companies', 'max_installments')) {
    db.exec('ALTER TABLE companies ADD COLUMN max_installments INTEGER NOT NULL DEFAULT 3;');
    console.log('[database] companies.max_installments added');
  }
  // The task form on the accounts portal shows a notes box; the column behind it.
  if (tableExists('tasks') && !columnExists('tasks', 'notes')) {
    db.exec('ALTER TABLE tasks ADD COLUMN notes TEXT;');
    console.log('[database] tasks.notes added');
  }
  // A recorded task interval is tied to the task it measures, so the timing
  // rows written from the task board point at a task as well as an operation.
  if (tableExists('staff_task_timings') && !columnExists('staff_task_timings', 'task_id')) {
    db.exec('ALTER TABLE staff_task_timings ADD COLUMN task_id TEXT;');
    console.log('[database] staff_task_timings.task_id added');
  }
  // A recorded document review is measured the same way, and a document that is
  // being read says so on its own row instead of only at approval time.
  if (tableExists('staff_task_timings') && !columnExists('staff_task_timings', 'document_id')) {
    db.exec('ALTER TABLE staff_task_timings ADD COLUMN document_id TEXT;');
    console.log('[database] staff_task_timings.document_id added');
  }
  if (tableExists('documents') && !columnExists('documents', 'review_started_at')) {
    db.exec('ALTER TABLE documents ADD COLUMN review_started_at TEXT;');
    console.log('[database] documents.review_started_at added');
  }
  if (tableExists('documents') && !columnExists('documents', 'review_started_by_user_id')) {
    db.exec('ALTER TABLE documents ADD COLUMN review_started_by_user_id TEXT;');
    console.log('[database] documents.review_started_by_user_id added');
  }
}

/**
 * The refund workflow tables and columns. A database created before this zip
 * gets them on load, so nobody has to delete their database to upgrade.
 */
function ensureRefundWorkflow() {
  if (!tableExists('refunds')) return;
  const add = (name, sql) => {
    if (columnExists('refunds', name)) return;
    db.exec('ALTER TABLE refunds ADD COLUMN ' + sql + ';');
    console.log('[database] refunds.' + name + ' added');
  };
  add('transferred_at', 'transferred_at TEXT');
  add('transfer_reference', 'transfer_reference TEXT');
  add('customer_confirmed_at', 'customer_confirmed_at TEXT');
  add('reminder_due_at', 'reminder_due_at TEXT');
  add('reminder_waiting_on', 'reminder_waiting_on TEXT');
  db.exec(`
    CREATE TABLE IF NOT EXISTS refund_notes (
      id             TEXT PRIMARY KEY,
      refund_id      TEXT NOT NULL REFERENCES refunds(id) ON DELETE CASCADE,
      author_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      body           TEXT NOT NULL,
      created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS refund_adjustments (
      id                       TEXT PRIMARY KEY,
      refund_id                TEXT NOT NULL REFERENCES refunds(id) ON DELETE CASCADE,
      previous_amount_piastres INTEGER NOT NULL CHECK (previous_amount_piastres > 0),
      new_amount_piastres      INTEGER NOT NULL CHECK (new_amount_piastres > 0),
      reason                   TEXT NOT NULL,
      status                   TEXT NOT NULL DEFAULT 'pending'
                               CHECK (status IN ('pending','approved','rejected','superseded')),
      requested_by_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
      approved_by_user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
      approval_id              TEXT REFERENCES approvals(id) ON DELETE SET NULL,
      created_at               TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      decided_at               TEXT
    ) STRICT;
    CREATE TABLE IF NOT EXISTS refund_disputes (
      id                  TEXT PRIMARY KEY,
      refund_id           TEXT NOT NULL REFERENCES refunds(id) ON DELETE CASCADE,
      reason              TEXT NOT NULL,
      status              TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
      resolution          TEXT,
      opened_by_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
      resolved_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      opened_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      resolved_at         TEXT
    ) STRICT;
  `);
}

/**
 * Document approval and the two shift rule tables. A database created by an
 * earlier delivery gets them on load; a fresh one gets them from schema.sql.
 * Rows that existed before the approval rule are treated as approved: they were
 * uploaded by the administrator, who is the one who approves.
 */
function ensureDocumentReview() {
  if (!tableExists('documents')) return;
  const add = (name, sql) => {
    if (columnExists('documents', name)) return;
    db.exec('ALTER TABLE documents ADD COLUMN ' + sql + ';');
    console.log('[database] documents.' + name + ' added');
  };
  add('review_status', "review_status TEXT NOT NULL DEFAULT 'approved'");
  add('reviewed_by_user_id', 'reviewed_by_user_id TEXT');
  add('reviewed_at', 'reviewed_at TEXT');
}

/**
 * The cancellation's own rejection reason. A database made by an earlier
 * delivery has no column for it, and schema.sql only runs on an empty database,
 * so it is added here. The column is written by the rejection route; until a
 * reviewer rejects something it stays null and the page says not recorded.
 */
function ensureCancellationRejectionReason() {
  if (!tableExists('booking_cancellations')) return;
  if (columnExists('booking_cancellations', 'rejection_reason')) return;
  db.exec('ALTER TABLE booking_cancellations ADD COLUMN rejection_reason TEXT;');
  console.log('[database] booking_cancellations.rejection_reason added');
}

/**
 * The transfer decision's inputs. A database made by an earlier delivery has no
 * columns for them, so the notice it produces could only assert a reason. These
 * let the row cite what it saw: how long the request was held, whether the
 * contact check ran, and the last qualifying contact it found (null with the
 * check set means there was none).
 */
function ensureAssignmentEvidence() {
  if (!tableExists('lead_assignments')) return;
  const add = (name, sql) => {
    if (columnExists('lead_assignments', name)) return;
    db.exec('ALTER TABLE lead_assignments ADD COLUMN ' + sql + ';');
    console.log('[database] lead_assignments.' + name + ' added');
  };
  add('hours_held_minutes', 'hours_held_minutes INTEGER');
  add('contact_check', "contact_check TEXT NOT NULL DEFAULT 'not_run'");
  add('last_contact_at', 'last_contact_at TEXT');
}

function ensureShiftRules() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS shift_bonuses (
      id                 TEXT PRIMARY KEY,
      work_session_id    TEXT NOT NULL REFERENCES sales_work_sessions(id) ON DELETE CASCADE,
      employee_id        TEXT NOT NULL REFERENCES sales_employees(id) ON DELETE CASCADE,
      overtime_seconds   INTEGER NOT NULL CHECK (overtime_seconds > 0),
      amount_piastres    INTEGER NOT NULL CHECK (amount_piastres > 0),
      note               TEXT,
      decided_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS idx_shift_bonuses_session ON shift_bonuses(work_session_id);
    CREATE TABLE IF NOT EXISTS shift_exceptions (
      id                 TEXT PRIMARY KEY,
      employee_id        TEXT NOT NULL REFERENCES sales_employees(id) ON DELETE CASCADE,
      work_date          TEXT NOT NULL,
      reason             TEXT,
      granted_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      granted_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      revoked_at         TEXT,
      revoked_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS idx_shift_exceptions_day ON shift_exceptions(employee_id, work_date);
  `);
  if (tableExists('app_settings')) {
    db.exec(`INSERT OR IGNORE INTO app_settings (key, value, description)
             VALUES ('shift_morning_window', '06:00-18:00', 'The morning shift window as HH:MM-HH:MM. Everything outside it is evening. Empty = the rule is not active.')`);
  }
}

/**
 * The employee requests queue the sales workspace shows. A database created by
 * an earlier delivery gets the table on load; a fresh one gets it from
 * schema.sql.
 */
function ensureEmployeeRequests() {
  if (!tableExists('sales_employees')) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS employee_requests (
      id                 TEXT PRIMARY KEY,
      employee_id        TEXT NOT NULL REFERENCES sales_employees(id) ON DELETE RESTRICT,
      kind               TEXT NOT NULL CHECK (kind IN ('leave','shift_swap','commission_objection','data_update')),
      title_ar           TEXT NOT NULL,
      title_en           TEXT,
      status             TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
      decided_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      decided_at         TEXT,
      decision_note      TEXT,
      created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS idx_employee_requests_queue ON employee_requests(status, created_at);
  `);
}

/**
 * The settlements ladder gained two states the screen already offered:
 * eligible (مؤهلة للمراجعة) and returned (معادة للتعديل). SQLite cannot widen a
 * CHECK in place, so an older database gets the table rebuilt with its rows
 * carried over. The four cards still count prepared / approved / executed /
 * confirmed, so their numbers do not move.
 */
/**
 * staff_profiles.presence: the availability flag the program-changes page sets.
 * Added to databases created before it existed.
 */
/**
 * A bounced refund transfer. Older databases get the two columns on load so a
 * refund can record that the bank refused the wire without losing the approval.
 */
function ensureRefundFailure() {
  if (!tableExists('refunds')) return;
  const add = (name, sql) => {
    if (columnExists('refunds', name)) return;
    db.exec('ALTER TABLE refunds ADD COLUMN ' + sql + ';');
    console.log('[database] refunds.' + name + ' added');
  };
  add('failed_at', 'failed_at TEXT');
  add('failure_reason', 'failure_reason TEXT');
}

/**
 * Reports and backups. A database created by an earlier delivery has neither
 * table, and schema.sql is only applied to an empty database, so they are
 * created here on load. Same DDL as schema.sql.
 */
function ensurePermissionRequests() {
  db.exec(`CREATE TABLE IF NOT EXISTS permission_requests (
    id             TEXT PRIMARY KEY,
    reference      TEXT NOT NULL UNIQUE,
    user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    permission_key TEXT NOT NULL,
    reason         TEXT NOT NULL,
    status         TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','approved','rejected')),
    decided_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    decided_at     TEXT,
    decision_note  TEXT,
    created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  ) STRICT`);
}

function ensurePermissionGrants() {
  const cols = db.prepare("PRAGMA table_info('permission_requests')").all().map((c) => c.name);
  if (cols.length) {
    if (!cols.includes('source')) {
      db.exec("ALTER TABLE permission_requests ADD COLUMN source TEXT NOT NULL DEFAULT 'accounts'");
      console.log('[database] permission_requests.source added');
    }
    if (!cols.includes('sales_employee_id')) {
      db.exec('ALTER TABLE permission_requests ADD COLUMN sales_employee_id TEXT');
      console.log('[database] permission_requests.sales_employee_id added');
    }
    if (!cols.includes('permission_label_ar')) {
      db.exec('ALTER TABLE permission_requests ADD COLUMN permission_label_ar TEXT');
      db.exec('ALTER TABLE permission_requests ADD COLUMN permission_label_en TEXT');
      console.log('[database] permission_requests.permission_label_* added');
    }
  }
  db.exec(`CREATE TABLE IF NOT EXISTS employee_permission_grants (
    id                 TEXT PRIMARY KEY,
    user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    permission_key     TEXT NOT NULL,
    request_id         TEXT,
    granted_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    granted_at         TEXT NOT NULL,
    revoked_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    revoked_at         TEXT,
    revoke_note        TEXT,
    created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  ) STRICT`);
  db.exec('CREATE INDEX IF NOT EXISTS idx_permission_grants_user ON employee_permission_grants(user_id, permission_key)');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_permission_grants_active ON employee_permission_grants(user_id, permission_key) WHERE revoked_at IS NULL');
}

function ensurePermissionRequestDecisionNote() {
  const cols = db.prepare("PRAGMA table_info('permission_requests')").all().map((c) => c.name);
  if (cols.length && !cols.includes('decision_note')) {
    db.exec('ALTER TABLE permission_requests ADD COLUMN decision_note TEXT');
    console.log('[database] permission_requests.decision_note added');
  }
}

function ensureStaffPreferences() {
  const cols = db.prepare("PRAGMA table_info('staff_profiles')").all().map((c) => c.name);
  if (!cols.length) return;
  if (!cols.includes('notification_prefs')) {
    db.exec('ALTER TABLE staff_profiles ADD COLUMN notification_prefs TEXT');
    console.log('[database] staff_profiles.notification_prefs added');
  }
  if (!cols.includes('display_prefs')) {
    db.exec('ALTER TABLE staff_profiles ADD COLUMN display_prefs TEXT');
    console.log('[database] staff_profiles.display_prefs added');
  }
}

function ensureReportsAndBackups() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS report_templates (
      id                 TEXT PRIMARY KEY,
      reference          TEXT NOT NULL UNIQUE,
      kind               TEXT NOT NULL,
      title_ar           TEXT NOT NULL,
      title_en           TEXT,
      frequency          TEXT NOT NULL CHECK (frequency IN ('daily','weekly','monthly')),
      recipients         TEXT NOT NULL,
      format             TEXT NOT NULL DEFAULT 'xlsx',
      status             TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused')),
      next_run_at        TEXT,
      created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS report_runs (
      id                 TEXT PRIMARY KEY,
      reference          TEXT NOT NULL UNIQUE,
      kind               TEXT NOT NULL,
      title_ar           TEXT NOT NULL,
      title_en           TEXT,
      period_from        TEXT,
      period_to          TEXT,
      scope              TEXT NOT NULL DEFAULT 'internal',
      row_count          INTEGER NOT NULL DEFAULT 0 CHECK (row_count >= 0),
      size_bytes         INTEGER NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
      format             TEXT NOT NULL DEFAULT 'xlsx',
      file_path          TEXT,
      status             TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('ready','failed')),
      failure_reason     TEXT,
      template_id        TEXT REFERENCES report_templates(id) ON DELETE SET NULL,
      generated_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS idx_report_runs_kind ON report_runs(kind, created_at);
    CREATE TABLE IF NOT EXISTS backup_runs (
      id                 TEXT PRIMARY KEY,
      reference          TEXT NOT NULL UNIQUE,
      kind               TEXT NOT NULL CHECK (kind IN ('backup','restore')),
      trigger_source     TEXT NOT NULL DEFAULT 'manual' CHECK (trigger_source IN ('manual','scheduled')),
      scope              TEXT NOT NULL DEFAULT 'full',
      file_path          TEXT,
      size_bytes         INTEGER NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
      sha256             TEXT,
      integrity          TEXT NOT NULL DEFAULT 'pending' CHECK (integrity IN ('verified','mismatch','pending')),
      status             TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','success','failed')),
      failure_reason     TEXT,
      restored_from_id   TEXT REFERENCES backup_runs(id) ON DELETE SET NULL,
      live_swap          INTEGER NOT NULL DEFAULT 0 CHECK (live_swap IN (0,1)),
      note               TEXT,
      started_at         TEXT NOT NULL,
      finished_at        TEXT,
      duration_ms        INTEGER,
      actor_user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS idx_backup_runs_kind ON backup_runs(kind, created_at);
  `);
}

// The payment channels Miqat offers. A database created before Fawry and
// Etisalat Cash were named still carries the old CHECK, and SQLite cannot widen
// a CHECK in place, so the table is rebuilt the way company_settlements was:
// views and triggers step aside, rows are copied across, and everything comes
// back exactly as it was.
function ensurePaymentMethods() {
  if (!tableExists('payments')) return;
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'payments'").get();
  if (row && String(row.sql || '').includes("'fawry'")) return;
  const dependents = db.prepare(
    "SELECT type, name, sql FROM sqlite_master WHERE type IN ('view','trigger') AND sql LIKE '%payments%'"
  ).all();
  db.exec('PRAGMA foreign_keys = OFF;');
  dependents.forEach((d) => db.exec('DROP ' + (d.type === 'view' ? 'VIEW' : 'TRIGGER') + ' IF EXISTS ' + d.name + ';'));
  db.exec(`
    BEGIN;
    CREATE TABLE payments_upgrade (
      id                  TEXT PRIMARY KEY,
      reference           TEXT NOT NULL UNIQUE,
      booking_id          TEXT NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
      schedule_id         TEXT REFERENCES payment_schedule(id) ON DELETE SET NULL,
      payer_person_id     TEXT NOT NULL REFERENCES persons(id) ON DELETE RESTRICT,
      method              TEXT NOT NULL CHECK (method IN
                          ('card','fawry','instapay','vodafone_cash','etisalat_cash',
                           'bank_transfer','cash','wallet')),
      amount_piastres     INTEGER NOT NULL CHECK (amount_piastres > 0),
      gateway_fee_piastres INTEGER NOT NULL DEFAULT 0 CHECK (gateway_fee_piastres >= 0),
      currency            TEXT NOT NULL DEFAULT 'EGP',
      status              TEXT NOT NULL DEFAULT 'initiated'
                          CHECK (status IN ('initiated','pending','paid','failed','cancelled',
                                            'refunded','partially_refunded')),
      external_reference  TEXT,
      idempotency_key     TEXT UNIQUE,
      fee_charged_to      TEXT NOT NULL DEFAULT 'customer'
                          CHECK (fee_charged_to IN ('customer','miqat')),
      verification_status TEXT NOT NULL DEFAULT 'pending_review'
                          CHECK (verification_status IN ('pending_review','verified','flagged')),
      verification_notes  TEXT,
      received_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      verified_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      verified_at         TEXT,
      paid_at             TEXT,
      failure_reason      TEXT,
      created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    ) STRICT;
    INSERT INTO payments_upgrade
      SELECT id, reference, booking_id, schedule_id, payer_person_id, method, amount_piastres,
             gateway_fee_piastres, currency, status, external_reference, idempotency_key,
             fee_charged_to, verification_status, verification_notes, received_by_user_id,
             verified_by_user_id, verified_at, paid_at, failure_reason, created_at, updated_at
      FROM payments;
    DROP TABLE payments;
    ALTER TABLE payments_upgrade RENAME TO payments;
    CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments(booking_id, status);
    CREATE INDEX IF NOT EXISTS idx_payments_status  ON payments(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_payments_payer   ON payments(payer_person_id);
    COMMIT;
  `);
  db.exec('PRAGMA foreign_keys = ON;');
  dependents.forEach((d) => db.exec(d.sql + ';'));
  console.log('[database] payments method set widened to card/fawry/instapay/wallets');
}

function ensureStaffPresence() {
  const cols = db.prepare("PRAGMA table_info('staff_profiles')").all().map((c) => c.name);
  if (!cols.length || cols.includes('presence')) return;
  db.exec("ALTER TABLE staff_profiles ADD COLUMN presence TEXT NOT NULL DEFAULT 'offline'");
  console.log('[database] staff_profiles.presence added');
}

function ensureSettlementStates() {
  if (!tableExists('company_settlements')) return;
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'company_settlements'").get();
  if (row && String(row.sql || '').includes("'eligible'")) return;
  // Views and triggers that name the table have to step aside for the rebuild
  // and are put back exactly as they were.
  const dependents = db.prepare(
    "SELECT type, name, sql FROM sqlite_master WHERE type IN ('view','trigger') AND sql LIKE '%company_settlements%'"
  ).all();
  db.exec('PRAGMA foreign_keys = OFF;');
  dependents.forEach((d) => db.exec('DROP ' + (d.type === 'view' ? 'VIEW' : 'TRIGGER') + ' IF EXISTS ' + d.name + ';'));
  db.exec(`
    BEGIN;
    CREATE TABLE company_settlements_upgrade (
      id                      TEXT PRIMARY KEY,
      reference               TEXT NOT NULL UNIQUE,
      company_id              TEXT NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
      booking_id              TEXT NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
      sequence                INTEGER NOT NULL DEFAULT 1 CHECK (sequence >= 1),
      customer_paid_piastres  INTEGER NOT NULL CHECK (customer_paid_piastres >= 0),
      miqat_commission_piastres INTEGER NOT NULL CHECK (miqat_commission_piastres >= 0),
      amount_piastres         INTEGER NOT NULL CHECK (amount_piastres >= 0),
      currency                TEXT NOT NULL DEFAULT 'EGP',
      status                  TEXT NOT NULL DEFAULT 'prepared'
                              CHECK (status IN ('eligible','prepared','returned','approved','executed','confirmed','cancelled')),
      prepared_by_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
      approved_by_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
      executed_at             TEXT,
      bank_reference          TEXT,
      notes                   TEXT,
      created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      UNIQUE (booking_id, sequence),
      CHECK (amount_piastres = customer_paid_piastres - miqat_commission_piastres)
    ) STRICT;
    INSERT INTO company_settlements_upgrade
      SELECT id, reference, company_id, booking_id, sequence, customer_paid_piastres, miqat_commission_piastres,
             amount_piastres, currency, status, prepared_by_user_id, approved_by_user_id, executed_at,
             bank_reference, notes, created_at, updated_at
      FROM company_settlements;
    DROP TABLE company_settlements;
    ALTER TABLE company_settlements_upgrade RENAME TO company_settlements;
    CREATE INDEX IF NOT EXISTS idx_settlements_company ON company_settlements(company_id, status);
    CREATE INDEX IF NOT EXISTS idx_settlements_booking ON company_settlements(booking_id);
    COMMIT;
  `);
  db.exec('PRAGMA foreign_keys = ON;');
  dependents.forEach((d) => db.exec(d.sql + ';'));
  console.log('[database] company_settlements status widened to eligible/returned');
}

ensureColumns();
/**
 * COMPLAINTS: the complaint row, its history, and the first-response deadline.
 * A fresh database gets both tables from schema.sql; an older one gets them here,
 * so the complaint routes never write into a table that is not there.
 */
function ensureComplaints() {
  if (!tableExists('persons') || !tableExists('users')) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS complaints (
      id                      TEXT PRIMARY KEY,
      reference               TEXT NOT NULL UNIQUE,
      submitter_kind          TEXT NOT NULL CHECK (submitter_kind IN ('customer','company')),
      submitted_by_person_id  TEXT REFERENCES persons(id) ON DELETE SET NULL,
      submitted_by_company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
      recorded_by_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
      on_behalf               INTEGER NOT NULL DEFAULT 0 CHECK (on_behalf IN (0,1)),
      topic                   TEXT NOT NULL DEFAULT 'unspecified'
                              CHECK (topic IN ('booking','company','employee','unspecified')),
      category                TEXT NOT NULL
                              CHECK (category IN ('service','payment','delay','conduct','other')),
      details                 TEXT NOT NULL,
      booking_id              TEXT REFERENCES bookings(id) ON DELETE SET NULL,
      payment_id              TEXT REFERENCES payments(id) ON DELETE SET NULL,
      subject_company_id      TEXT REFERENCES companies(id) ON DELETE SET NULL,
      subject_employee_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      status                  TEXT NOT NULL DEFAULT 'new'
                              CHECK (status IN ('new','under_review','resolved','rejected')),
      first_response_due_at   TEXT NOT NULL,
      first_response_at       TEXT,
      company_at_fault        INTEGER CHECK (company_at_fault IS NULL OR company_at_fault IN (0,1)),
      fault_recorded_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      fault_recorded_at       TEXT,
      closed_by_user_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
      closed_at               TEXT,
      created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_complaints_company ON complaints(subject_company_id, status);
    CREATE INDEX IF NOT EXISTS idx_complaints_due ON complaints(first_response_due_at);
    CREATE TABLE IF NOT EXISTS complaint_history (
      id             TEXT PRIMARY KEY,
      complaint_id   TEXT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      from_status    TEXT,
      to_status      TEXT NOT NULL,
      company_at_fault INTEGER,
      actor_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
      note           TEXT,
      created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    ) STRICT;
    CREATE INDEX IF NOT EXISTS idx_complaint_history_complaint ON complaint_history(complaint_id, created_at);
  `);
}

/**
 * requests.due_at: the request's own due date, two calendar days after creation.
 * An existing database gets the column empty - no row is backfilled, because a
 * date written by a migration is a date nobody decided.
 */
function ensureRequestDueDate() {
  if (!tableExists('requests')) return;
  if (columnExists('requests', 'due_at')) return;
  db.exec('ALTER TABLE requests ADD COLUMN due_at TEXT');
  console.log('[database] requests.due_at added (empty: no backfill)');
}

/**
 * company_applications.status gains 'license_review': Sabry named the state a
 * licence conflict waits in - «مراجعة ترخيص», a line of its own in the Super
 * Admin's queue, not the ordinary under-review state. A CHECK cannot be altered
 * in place, so an older database gets the table rebuilt with the wider list and
 * every row copied across unchanged.
 */
function ensureApplicationLicenseReviewStatus() {
  if (!tableExists('company_applications')) return;
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'company_applications'").get() || {};
  if (!row.sql || row.sql.indexOf("'license_review'") !== -1) return;
  const hadFk = db.prepare('PRAGMA foreign_keys').get();
  try {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    db.exec(`
      CREATE TABLE company_applications_new (
        id                 TEXT PRIMARY KEY,
        applicant_person_id TEXT NOT NULL REFERENCES persons(id) ON DELETE RESTRICT,
        company_id         TEXT REFERENCES companies(id) ON DELETE RESTRICT,
        proposed_name_ar   TEXT NOT NULL,
        proposed_name_en   TEXT,
        license_number     TEXT,
        commercial_registry TEXT,
        responsible_person TEXT,
        phone              TEXT,
        email              TEXT,
        status             TEXT NOT NULL DEFAULT 'draft'
                           CHECK (status IN ('draft','submitted','under_review','needs_information',
                                             'resubmitted','approved','rejected','withdrawn','license_review')),
        submitted_at       TEXT,
        reviewed_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        reviewed_at        TEXT,
        notes              TEXT,
        created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      INSERT INTO company_applications_new
        SELECT id, applicant_person_id, company_id, proposed_name_ar, proposed_name_en, license_number,
               commercial_registry, responsible_person, phone, email, status, submitted_at,
               reviewed_by_user_id, reviewed_at, notes, created_at, updated_at
        FROM company_applications;
      DROP TABLE company_applications;
      ALTER TABLE company_applications_new RENAME TO company_applications;
      CREATE INDEX IF NOT EXISTS idx_company_app_status ON company_applications(status);
    `);
    db.exec('COMMIT;');
    console.log('[database] company_applications accepts license_review; existing rows copied unchanged');
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch (_) {}
    console.log('[database] company_applications status migration failed: ' + err.message);
  } finally {
    try { db.exec('PRAGMA foreign_keys = ' + (hadFk && hadFk.foreign_keys ? 'ON' : 'OFF') + ';'); } catch (_) {}
  }
}

ensureApplicationLicenseReviewStatus();
ensureRequestDueDate();
ensureComplaints();
ensurePaymentCorrections();
ensureInstalmentStatusDate();
ensureRefundWorkflow();
ensureIpBlocks();

// ip_blocks: the block table for the address work. A new table only - no existing row is
// touched and no address is blocked by creating it. Reversal: DROP TABLE ip_blocks.
function ensureIpBlocks() {
  db.exec(`CREATE TABLE IF NOT EXISTS ip_blocks (
    id                 TEXT PRIMARY KEY,
    address            TEXT NOT NULL,
    family             TEXT NOT NULL CHECK (family IN ('v4','v6')),
    reason             TEXT NOT NULL,
    blocked_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    blocked_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    lifted_by_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
    lifted_at          TEXT,
    lift_reason        TEXT
  ) STRICT`);
  db.exec('CREATE INDEX IF NOT EXISTS idx_ip_blocks_active ON ip_blocks(address, lifted_at)');
}
ensureDocumentReview();
ensureShiftRules();
ensureAssignmentEvidence();
ensureCancellationRejectionReason();
ensureEmployeeRequests();
ensureRefundFailure();
ensureReportsAndBackups();
ensurePermissionRequests();
/**
 * The new-login alert switch, added to staff_profiles after the table shipped.
 * NULL means the employee never touched it, which is what the profile page
 * reports instead of showing a default as a choice.
 */
function ensureSecurityAlertColumn() {
  const cols = db.prepare("PRAGMA table_info('staff_profiles')").all().map((c) => c.name);
  if (cols.length && !cols.includes('security_alerts')) {
    db.exec('ALTER TABLE staff_profiles ADD COLUMN security_alerts INTEGER');
    console.log('[database] staff_profiles.security_alerts added');
  }
}

ensurePermissionGrants();
ensureSecurityAlertColumn();

/** The per-person hidden page/element store, created on databases that predate it. */
function ensureHiddenUiItems() {
  db.exec(`CREATE TABLE IF NOT EXISTS hidden_ui_items (
    id                TEXT PRIMARY KEY,
    user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind              TEXT NOT NULL CHECK (kind IN ('page','element')),
    target            TEXT NOT NULL,
    page_route        TEXT,
    reason            TEXT,
    hidden_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    hidden_at         TEXT NOT NULL,
    shown_by_user_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
    shown_at          TEXT
  )`);
  const cols = db.prepare("PRAGMA table_info('hidden_ui_items')").all().map((c) => c.name);
  if (cols.length && !cols.includes('capability')) {
    db.exec('ALTER TABLE hidden_ui_items ADD COLUMN capability TEXT');
    console.log('[database] hidden_ui_items.capability added');
  }
  if (cols.length && !cols.includes('capability_scope')) {
    db.exec('ALTER TABLE hidden_ui_items ADD COLUMN capability_scope TEXT');
    console.log('[database] hidden_ui_items.capability_scope added');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_hidden_ui_user ON hidden_ui_items(user_id, kind)');
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_hidden_ui_active ON hidden_ui_items(user_id, kind, target, COALESCE(page_route,'')) WHERE shown_at IS NULL");
}
ensureHiddenUiItems();
ensurePermissionRequestDecisionNote();
ensureStaffPreferences();
ensureStaffPresence();
ensureSettlementStates();
ensurePaymentMethods();
/**
 * ACCOUNTS OPERATION KINDS
 *
 * The screen offers six kinds of accounts task: booking, contract, refund,
 * trip_change, payment and settlement. Four of them had no kind of their own, so
 * the create dialog was badged and did nothing. Sabry settled it: they are four
 * kinds in their own right, not aliases of the older five. A CHECK constraint
 * cannot be altered in place, so a database built before this gets the table
 * rebuilt with the wider list and every existing row copied across unchanged -
 * nothing is reclassified, and the older kinds stay.
 */
function ensureOperationKinds() {
  if (!tableExists('accounts_operations')) return;
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'accounts_operations'").get() || {};
  if (!row.sql || row.sql.indexOf("'trip_change'") !== -1) return;
  const hadFk = db.prepare('PRAGMA foreign_keys').get();
  try {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    db.exec(`
      CREATE TABLE accounts_operations_new (
        id              TEXT PRIMARY KEY,
        reference       TEXT NOT NULL UNIQUE,
        kind            TEXT NOT NULL CHECK (kind IN ('collection','refund','settlement','reconciliation','adjustment','booking','contract','trip_change','payment')),
        title_ar        TEXT NOT NULL,
        title_en        TEXT,
        customer_name   TEXT,
        company_id      TEXT REFERENCES companies(id) ON DELETE SET NULL,
        amount_piastres INTEGER NOT NULL DEFAULT 0,
        status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','approved','rejected','completed')),
        assigned_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        sla_due_at      TEXT,
        created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      INSERT INTO accounts_operations_new
        SELECT id, reference, kind, title_ar, title_en, customer_name, company_id, amount_piastres,
               status, assigned_user_id, sla_due_at, created_at, updated_at
        FROM accounts_operations;
      DROP TABLE accounts_operations;
      ALTER TABLE accounts_operations_new RENAME TO accounts_operations;
      CREATE INDEX IF NOT EXISTS idx_accounts_ops_queue ON accounts_operations(status, created_at);
      CREATE INDEX IF NOT EXISTS idx_accounts_ops_assignee ON accounts_operations(assigned_user_id, status);
    `);
    db.exec('COMMIT;');
    console.log('[database] accounts_operations accepts the four new kinds; existing rows copied unchanged');
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch (_) {}
    console.log('[database] accounts_operations kind migration failed: ' + err.message);
  } finally {
    try { db.exec('PRAGMA foreign_keys = ' + (hadFk && hadFk.foreign_keys ? 'ON' : 'OFF') + ';'); } catch (_) {}
  }
}

ensureAccountsOpsTables();
ensureOperationKinds();
ensureActivitySampleTable();
ensureGovernanceTables();

function nowIso() {
  return new Date().toISOString();
}

function newId(prefix) {
  return prefix + '_' + Date.now().toString(36) + '_' + crypto.randomBytes(4).toString('hex');
}

function tx(fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch (_) {}
    throw err;
  }
}


/**
 * The three tables the accounts team card and the operations queue need:
 * scheduled shift windows, one timing row per finished piece of work, and the
 * operations queue itself. They are created on load so an existing database
 * gets them without being thrown away. Nothing is seeded into them: an empty
 * table is an honest zero on the card, not a reason to invent a row.
 */
function ensureAccountsOpsTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS staff_shift_windows (
      id         TEXT PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      weekday    INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
      start_time TEXT NOT NULL,
      end_time   TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      UNIQUE (user_id, weekday)
    );
    CREATE INDEX IF NOT EXISTS idx_shift_windows_user ON staff_shift_windows(user_id, weekday);

    CREATE TABLE IF NOT EXISTS accounts_operations (
      id              TEXT PRIMARY KEY,
      reference       TEXT NOT NULL UNIQUE,
      kind            TEXT NOT NULL CHECK (kind IN ('collection','refund','settlement','reconciliation','adjustment','booking','contract','trip_change','payment')),
      title_ar        TEXT NOT NULL,
      title_en        TEXT,
      customer_name   TEXT,
      company_id      TEXT REFERENCES companies(id) ON DELETE SET NULL,
      amount_piastres INTEGER NOT NULL DEFAULT 0,
      status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','approved','rejected','completed')),
      assigned_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      sla_due_at      TEXT,
      created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_accounts_ops_queue ON accounts_operations(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_accounts_ops_assignee ON accounts_operations(assigned_user_id, status);

    CREATE TABLE IF NOT EXISTS staff_task_timings (
      id               TEXT PRIMARY KEY,
      user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      operation_id     TEXT REFERENCES accounts_operations(id) ON DELETE SET NULL,
      operation_kind   TEXT NOT NULL,
      started_at       TEXT NOT NULL,
      finished_at      TEXT,
      duration_seconds INTEGER,
      sla_due_at       TEXT,
      outcome          TEXT CHECK (outcome IN ('completed','rejected','error')),
      created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_task_timings_user ON staff_task_timings(user_id, finished_at);
  `);
}

/**
 * Presence samples: what the employee's own screen saw while they were there.
 * One row per sample window, carrying the counts of the signals that fired in
 * that window. A session with no rows has no measured time at all, which is why
 * nothing here derives idle minutes from the gap between business events.
 */
function ensureActivitySampleTable() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS activity_samples (
      id            TEXT PRIMARY KEY,
      user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      session_id    TEXT,
      sampled_at    TEXT NOT NULL,
      interval_ms   INTEGER NOT NULL CHECK (interval_ms BETWEEN 1000 AND 600000),
      pointer_moves INTEGER NOT NULL DEFAULT 0 CHECK (pointer_moves >= 0),
      key_presses   INTEGER NOT NULL DEFAULT 0 CHECK (key_presses >= 0),
      scroll_events INTEGER NOT NULL DEFAULT 0 CHECK (scroll_events >= 0),
      clicks        INTEGER NOT NULL DEFAULT 0 CHECK (clicks >= 0),
      navigations   INTEGER NOT NULL DEFAULT 0 CHECK (navigations >= 0),
      visible       INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0,1)),
      created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_activity_samples_user ON activity_samples(user_id, sampled_at);
  `);
}


/**
 * The tables behind the pages that were kept as prototype: access review
 * campaigns, the break-glass log, employee evaluations and development plans.
 * Created on load, seeded with nothing.
 */
function ensureGovernanceTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS access_review_campaigns (
      id            TEXT PRIMARY KEY,
      title_ar      TEXT NOT NULL,
      title_en      TEXT,
      status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
      owner_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      due_at        TEXT,
      created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE IF NOT EXISTS access_review_items (
      id           TEXT PRIMARY KEY,
      campaign_id  TEXT NOT NULL REFERENCES access_review_campaigns(id) ON DELETE CASCADE,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      decision     TEXT CHECK (decision IN ('keep','revoke','pending')),
      decided_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
      decided_at   TEXT,
      created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_access_review_items ON access_review_items(campaign_id, decision);

    CREATE TABLE IF NOT EXISTS break_glass_log (
      id             TEXT PRIMARY KEY,
      actor_user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      reason         TEXT NOT NULL,
      granted_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      expires_at     TEXT,
      revoked_at     TEXT,
      status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','revoked'))
    );
    CREATE INDEX IF NOT EXISTS idx_break_glass_actor ON break_glass_log(actor_user_id, granted_at);

    CREATE TABLE IF NOT EXISTS company_risk_ratings (
      company_id        TEXT PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
      window_days       INTEGER NOT NULL DEFAULT 30,
      denied_count      INTEGER NOT NULL DEFAULT 0,
      injection_db_count INTEGER NOT NULL DEFAULT 0,
      injection_js_count INTEGER NOT NULL DEFAULT 0,
      volume_count      INTEGER NOT NULL DEFAULT 0,
      rating            TEXT NOT NULL DEFAULT 'low' CHECK (rating IN ('low','medium','high')),
      computed_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );

    CREATE TABLE IF NOT EXISTS security_signal_events (
      id          TEXT PRIMARY KEY,
      kind        TEXT NOT NULL CHECK (kind IN ('denied_access','injection_db','injection_js','volume_spike')),
      company_id  TEXT REFERENCES companies(id) ON DELETE SET NULL,
      user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
      path        TEXT,
      method      TEXT,
      detail      TEXT,
      ip          TEXT,
      created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_security_signals ON security_signal_events(kind, created_at);

    -- Company cases: the intervention queue the companies dashboard reads. A
    -- case is opened against a company by an administrator and closed when it is
    -- dealt with; nothing else writes here, so an empty table means no cases.
    CREATE TABLE IF NOT EXISTS company_cases (
      id          TEXT PRIMARY KEY,
      company_id  TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      kind        TEXT NOT NULL,
      severity    TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low','medium','high')),
      status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
      title_ar    TEXT NOT NULL,
      title_en    TEXT,
      opened_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      assigned_to_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      opened_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      closed_at   TEXT,
      created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_company_cases_status ON company_cases(company_id, status);

    -- Company branches: one row per office a company operates. Empty until a
    -- branch is entered, so the branches card reads zero rather than a list of
    -- invented offices.
    CREATE TABLE IF NOT EXISTS company_branches (
      id          TEXT PRIMARY KEY,
      company_id  TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      name_ar     TEXT NOT NULL,
      name_en     TEXT,
      manager_ar  TEXT,
      manager_en  TEXT,
      phone       TEXT,
      address     TEXT,
      status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','closed')),
      created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_company_branches ON company_branches(company_id, status);

    -- The people a company is reached through, primary and backup.
    CREATE TABLE IF NOT EXISTS company_contacts (
      id          TEXT PRIMARY KEY,
      company_id  TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      name_ar     TEXT NOT NULL,
      name_en     TEXT,
      role_ar     TEXT,
      role_en     TEXT,
      phone       TEXT,
      email       TEXT,
      is_primary  INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_company_contacts ON company_contacts(company_id);

    -- A company asking Miqat to change a field on its file, and the decision on
    -- that request. Nothing writes here until a request is made.
    CREATE TABLE IF NOT EXISTS company_data_update_requests (
      id           TEXT PRIMARY KEY,
      company_id   TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      field_name   TEXT NOT NULL,
      field_label_ar TEXT,
      field_label_en TEXT,
      old_value    TEXT,
      new_value    TEXT,
      status       TEXT NOT NULL DEFAULT 'pending_approval' CHECK (status IN ('pending_approval','approved','rejected')),
      requested_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      decided_by_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
      decided_at   TEXT,
      created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_company_data_updates ON company_data_update_requests(status, company_id);

    CREATE INDEX IF NOT EXISTS idx_security_signals_company ON security_signal_events(company_id, created_at);

    CREATE TABLE IF NOT EXISTS departments (
      id         TEXT PRIMARY KEY,
      name_ar    TEXT NOT NULL,
      name_en    TEXT,
      parent_id  TEXT REFERENCES departments(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );

    CREATE TABLE IF NOT EXISTS sod_rules (
      id            TEXT PRIMARY KEY,
      permission_a  TEXT NOT NULL,
      permission_b  TEXT NOT NULL,
      note_ar       TEXT,
      note_en       TEXT,
      active        INTEGER NOT NULL DEFAULT 1,
      created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );

    CREATE TABLE IF NOT EXISTS saved_report_definitions (
      id           TEXT PRIMARY KEY,
      title_ar     TEXT NOT NULL,
      title_en     TEXT,
      dataset      TEXT NOT NULL,
      filters_json TEXT,
      created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );

    CREATE TABLE IF NOT EXISTS security_incidents (
      id           TEXT PRIMARY KEY,
      title_ar     TEXT NOT NULL,
      title_en     TEXT,
      severity     TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low','medium','high','critical')),
      status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','investigating','closed')),
      user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      closed_at    TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_security_incidents ON security_incidents(status, created_at);

    CREATE TABLE IF NOT EXISTS permission_delegations (
      id               TEXT PRIMARY KEY,
      delegator_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      delegate_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      scope            TEXT,
      status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','revoked')),
      starts_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      expires_at       TEXT,
      created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_delegations_expiry ON permission_delegations(status, expires_at);

    CREATE TABLE IF NOT EXISTS company_quality_scores (
      id          TEXT PRIMARY KEY,
      company_id  TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
      score_pct   INTEGER NOT NULL CHECK (score_pct BETWEEN 0 AND 100),
      measured_at TEXT NOT NULL,
      source      TEXT,
      created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_company_quality ON company_quality_scores(company_id, measured_at);

    CREATE TABLE IF NOT EXISTS employee_evaluations (
      id               TEXT PRIMARY KEY,
      user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      period_start     TEXT NOT NULL,
      period_end       TEXT NOT NULL,
      score_pct        INTEGER NOT NULL CHECK (score_pct BETWEEN 0 AND 100),
      reviewer_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      notes            TEXT,
      created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_employee_evaluations ON employee_evaluations(user_id, period_end);

    CREATE TABLE IF NOT EXISTS employee_development_plans (
      id           TEXT PRIMARY KEY,
      user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title_ar     TEXT NOT NULL,
      title_en     TEXT,
      status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','done','dropped')),
      target_date  TEXT,
      created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_dev_plans_user ON employee_development_plans(user_id, status);
  `);
}

/**
 * commission_payout_items.accrual_id carried a UNIQUE constraint, so one
 * commission could be paid exactly once. A commission can be paid in parts, so
 * the constraint goes and the invariant that protects the money takes its
 * place: the sum of the item amounts against one accrual never exceeds that
 * accrual's amount_piastres. That rule lives in commissionRepo, which every
 * writer goes through, so a caller that inserts an item directly still meets it.
 *
 * The change is a table rebuild, which is how SQLite drops a constraint. It runs
 * on a database that already holds rows, keeps them all, and is reversible:
 * accrualUniqueOnPayoutItems('restore') puts the unique index back, and refuses
 * to do it when the rows would break the index (two items on one accrual).
 */
function payoutItemUniqueColumns() {
  if (!tableExists('commission_payout_items')) return [];
  const found = [];
  for (const idx of db.prepare("PRAGMA index_list('commission_payout_items')").all()) {
    if (!idx.unique) continue;
    const cols = db.prepare("PRAGMA index_info('" + idx.name + "')").all().map((c) => c.name);
    found.push(cols.join(','));
  }
  return found;
}

function accrualUniqueOnPayoutItems(direction = 'drop') {
  if (!tableExists('commission_payout_items')) return { changed: false, reason: 'no table' };
  const hasUnique = payoutItemUniqueColumns().indexOf('accrual_id') !== -1;
  if (direction === 'drop') {
    if (!hasUnique) return { changed: false, reason: 'already dropped' };
    const rows = db.prepare('SELECT COUNT(*) AS c FROM commission_payout_items').get().c;
    db.exec('BEGIN');
    try {
      db.exec(`
        CREATE TABLE commission_payout_items_new (
          id              TEXT PRIMARY KEY,
          payout_id       TEXT NOT NULL REFERENCES commission_payouts(id) ON DELETE CASCADE,
          accrual_id      TEXT NOT NULL REFERENCES sales_commission_accruals(id) ON DELETE RESTRICT,
          amount_piastres INTEGER NOT NULL CHECK (amount_piastres > 0)
        ) STRICT;
        INSERT INTO commission_payout_items_new (id, payout_id, accrual_id, amount_piastres)
          SELECT id, payout_id, accrual_id, amount_piastres FROM commission_payout_items;
        DROP TABLE commission_payout_items;
        ALTER TABLE commission_payout_items_new RENAME TO commission_payout_items;
        CREATE INDEX IF NOT EXISTS idx_payout_items_accrual ON commission_payout_items(accrual_id);
      `);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    const after = db.prepare('SELECT COUNT(*) AS c FROM commission_payout_items').get().c;
    if (after !== rows) throw new Error('PAYOUT_ITEM_MIGRATION_LOST_ROWS');
    console.log('[database] commission_payout_items.accrual_id unique dropped, rows kept: ' + after);
    return { changed: true, rows };
  }
  if (direction === 'restore') {
    if (hasUnique) return { changed: false, reason: 'already unique' };
    const dupes = db.prepare(`SELECT accrual_id, COUNT(*) AS c FROM commission_payout_items
                              GROUP BY accrual_id HAVING c > 1 LIMIT 1`).get();
    if (dupes) return { changed: false, reason: 'rows would break the index', accrual_id: dupes.accrual_id };
    db.exec('BEGIN');
    try {
      db.exec(`
        CREATE TABLE commission_payout_items_old (
          id              TEXT PRIMARY KEY,
          payout_id       TEXT NOT NULL REFERENCES commission_payouts(id) ON DELETE CASCADE,
          accrual_id      TEXT NOT NULL UNIQUE REFERENCES sales_commission_accruals(id) ON DELETE RESTRICT,
          amount_piastres INTEGER NOT NULL CHECK (amount_piastres > 0)
        ) STRICT;
        INSERT INTO commission_payout_items_old (id, payout_id, accrual_id, amount_piastres)
          SELECT id, payout_id, accrual_id, amount_piastres FROM commission_payout_items;
        DROP TABLE commission_payout_items;
        ALTER TABLE commission_payout_items_old RENAME TO commission_payout_items;
      `);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    console.log('[database] commission_payout_items.accrual_id unique restored');
    return { changed: true };
  }
  return { changed: false, reason: 'unknown direction' };
}

accrualUniqueOnPayoutItems('drop');

/**
 * The bulk import tables and the invitations table are additive. A database
 * created before them gets them here, and the counts of the tables around them
 * are checked before and after so a migration can never quietly move a row.
 * The down step drops them only when they are empty: a table holding rows is a
 * record, and dropping it would be losing one.
 */
function ensureImportAndInvitationTables(direction = 'up') {
  const watched = ['tasks', 'users', 'sales_employees'];
  const before = {};
  for (const t of watched) {
    if (tableExists(t)) before[t] = db.prepare('SELECT COUNT(*) AS c FROM "' + t + '"').get().c;
  }
  if (direction === 'up') {
    db.exec(`
      CREATE TABLE IF NOT EXISTS import_batches (
        id                TEXT PRIMARY KEY,
        reference         TEXT NOT NULL UNIQUE,
        file_name         TEXT NOT NULL,
        total_rows        INTEGER NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
        valid_rows        INTEGER NOT NULL DEFAULT 0 CHECK (valid_rows >= 0),
        duplicate_rows    INTEGER NOT NULL DEFAULT 0 CHECK (duplicate_rows >= 0),
        error_rows        INTEGER NOT NULL DEFAULT 0 CHECK (error_rows >= 0),
        status            TEXT NOT NULL DEFAULT 'draft'
                          CHECK (status IN ('draft','validated','committed','failed')),
        created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        committed_at      TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_import_batches_status ON import_batches(status, created_at);
      CREATE TABLE IF NOT EXISTS import_batch_errors (
        id           TEXT PRIMARY KEY,
        batch_id     TEXT NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
        row_number   INTEGER NOT NULL CHECK (row_number >= 1),
        column_name  TEXT,
        message      TEXT NOT NULL,
        raw_line     TEXT,
        created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE INDEX IF NOT EXISTS idx_import_batch_errors ON import_batch_errors(batch_id, row_number);
      CREATE TABLE IF NOT EXISTS invitations (
        id                 TEXT PRIMARY KEY,
        reference          TEXT NOT NULL UNIQUE,
        phone              TEXT NOT NULL,
        email              TEXT,
        role               TEXT NOT NULL,
        status             TEXT NOT NULL DEFAULT 'pending'
                           CHECK (status IN ('pending','sent','accepted','expired','revoked')),
        invited_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        accepted_user_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
        expires_at         TEXT NOT NULL,
        created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_invitations_open_phone ON invitations(phone)
        WHERE status IN ('pending','sent');
      CREATE INDEX IF NOT EXISTS idx_invitations_status ON invitations(status, expires_at);
    `);
  } else if (direction === 'down') {
    const held = ['import_batch_errors', 'import_batches', 'invitations']
      .filter((t) => tableExists(t))
      .map((t) => ({ t, c: db.prepare('SELECT COUNT(*) AS c FROM "' + t + '"').get().c }))
      .filter((x) => x.c > 0);
    if (held.length) return { changed: false, reason: 'tables hold rows', held };
    db.exec(`
      DROP INDEX IF EXISTS idx_import_batch_errors;
      DROP TABLE IF EXISTS import_batch_errors;
      DROP INDEX IF EXISTS idx_import_batches_status;
      DROP TABLE IF EXISTS import_batches;
      DROP INDEX IF EXISTS idx_invitations_open_phone;
      DROP INDEX IF EXISTS idx_invitations_status;
      DROP TABLE IF EXISTS invitations;
    `);
  }
  for (const t of watched) {
    if (!tableExists(t)) continue;
    const after = db.prepare('SELECT COUNT(*) AS c FROM "' + t + '"').get().c;
    if (before[t] !== after) throw new Error('IMPORT_INVITATION_MIGRATION_MOVED_ROWS:' + t);
  }
  return { changed: true };
}

ensureImportAndInvitationTables('up');



function tableCount() {
  return db.prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").get().c;
}

module.exports = {
  db, DB_PATH, DATA_DIR, SCHEMA_PATH, columnExists, ensureColumns, ensureRefundWorkflow, ensurePaymentCorrections,
  ensureInstalmentStatusDate, ensureDocumentReview, ensureShiftRules, ensureAccountsOpsTables, ensureGovernanceTables, ensureActivitySampleTable,
  applySchema, isInitialised, tableExists, nowIso, newId, tx, tableCount, archive, inspect,
  accrualUniqueOnPayoutItems, payoutItemUniqueColumns, ensureImportAndInvitationTables
};
