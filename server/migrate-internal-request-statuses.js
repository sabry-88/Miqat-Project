#!/usr/bin/env node
/**
 * migrate-internal-request-statuses.js
 *
 * Adds two stored statuses to internal_requests: `executed` and `rejected`.
 * They are the two states that mean a change request is finished; the screens
 * print them as «منفّذ» and «مرفوض».
 *
 * SQLite cannot alter a CHECK constraint, so this rebuilds the table: it creates
 * the table again with the wider list, copies every row unchanged, drops the old
 * table and renames the new one into its place.
 *
 * What it does to the tables that point at internal_requests:
 *   - booking_cancellations.internal_request_id -> internal_requests(id).
 *     That is the only reference in the schema. The rebuild leaves the reference
 *     text alone: legacy_alter_table stops SQLite rewriting it during the rename,
 *     so it still names `internal_requests` and finds the rebuilt table. With
 *     foreign keys off during the swap nothing is checked mid-way, and the
 *     script runs PRAGMA foreign_key_check afterwards and refuses to commit if
 *     anything dangles.
 *
 * Safety:
 *   - Runs inside one transaction; any mismatch rolls everything back.
 *   - Prints a per-status count before and after and refuses to commit unless
 *     they are identical: this migration adds values, it never moves a row.
 *   - Re-runnable. If the table already accepts `executed`, it prints that and
 *     exits without touching anything.
 *
 * Usage:
 *   node migrate-internal-request-statuses.js --db <path to miqat.db> [--dry-run]
 */
'use strict';

const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

function arg(name) {
  const i = process.argv.indexOf('--' + name);
  if (i === -1) return null;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : null;
}
const say = (line) => process.stdout.write(line + '\n');
const dbPath = arg('db');
const dryRun = process.argv.includes('--dry-run');

if (!dbPath) { say('Refused: --db is required.'); process.exit(2); }
if (!fs.existsSync(dbPath)) { say('Refused: no database at ' + dbPath); process.exit(2); }

const db = new DatabaseSync(dbPath);

// The full column list, copied from the table as it exists now, so the rebuild
// cannot quietly drop a column added since this script was written.
const columns = db.prepare("SELECT name FROM pragma_table_info('internal_requests') ORDER BY cid").all().map((c) => c.name);
if (!columns.length) { say('Refused: no internal_requests table in that database.'); process.exit(2); }

const tableSql = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='internal_requests'").get();
if (!tableSql || !tableSql.sql) { say('Refused: could not read the table definition.'); process.exit(2); }

const alreadyWide = /'executed'/.test(tableSql.sql) && /'rejected'/.test(tableSql.sql);
if (alreadyWide) {
  say('Nothing to do: this table already accepts executed and rejected.');
  process.exit(0);
}
if (!/'closed'/.test(tableSql.sql)) {
  say('Refused: this does not look like the internal_requests table this script was written for.');
  process.exit(2);
}

const counts = () => db.prepare('SELECT status, count(*) c FROM internal_requests GROUP BY status ORDER BY status').all();
const before = counts();
say('Rows by status before: ' + (before.length ? before.map((r) => r.status + '=' + r.c).join(', ') : 'none'));

// The new table: the same definition with two more allowed values in the CHECK.
const newSql = tableSql.sql
  .replace(/CREATE TABLE\s+(IF NOT EXISTS\s+)?["'`]?internal_requests["'`]?/i, 'CREATE TABLE internal_requests_new')
  .replace(/CHECK\s*\(\s*status\s+IN\s*\(([^)]*)\)\s*\)/i, (m, inner) => {
    if (inner.includes("'executed'")) return m;
    return 'CHECK (status IN (' + inner.trim().replace(/\s*\)$/, '') + ", 'executed', 'rejected'))";
  });

if (!/'executed'/.test(newSql)) { say('Refused: could not widen the status list; the table definition is not the shape this script expects.'); process.exit(2); }
if (dryRun) {
  say('Dry run: would rebuild the table with executed and rejected added to the allowed statuses. Nothing changed.');
  process.exit(0);
}

const indexSql = db.prepare("SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name='internal_requests' AND sql IS NOT NULL").all();
const columnList = columns.join(', ');

db.exec('PRAGMA foreign_keys = OFF');
db.exec('PRAGMA legacy_alter_table = ON');
db.exec('BEGIN IMMEDIATE');
try {
  db.exec(newSql);
  db.exec('INSERT INTO internal_requests_new (' + columnList + ') SELECT ' + columnList + ' FROM internal_requests');
  const afterCopy = db.prepare('SELECT status, count(*) c FROM internal_requests_new GROUP BY status ORDER BY status').all();
  const same = JSON.stringify(before) === JSON.stringify(afterCopy);
  if (!same) throw new Error('row counts by status changed during the copy: ' + JSON.stringify(afterCopy));
  db.exec('DROP TABLE internal_requests');
  db.exec('ALTER TABLE internal_requests_new RENAME TO internal_requests');
  indexSql.forEach((ix) => { if (ix.sql) db.exec(ix.sql); });
  const dangling = db.prepare('PRAGMA foreign_key_check').all();
  if (dangling.length) throw new Error('foreign_key_check found ' + dangling.length + ' dangling reference(s)');
  db.exec('COMMIT');
} catch (err) {
  db.exec('ROLLBACK');
  say('Failed and rolled back: ' + err.message);
  process.exit(1);
}

const after = counts();
say('Rows by status after:  ' + (after.length ? after.map((r) => r.status + '=' + r.c).join(', ') : 'none'));
say('References checked: PRAGMA foreign_key_check reported nothing dangling.');
say('Done: executed and rejected are now allowed statuses. No row was changed.');
