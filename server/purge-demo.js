#!/usr/bin/env node
/**
 * Counts the demo set, and removes it only when told to.
 *
 *   node server/purge-demo.js            count only, deletes nothing
 *   node server/purge-demo.js --confirm   delete every row with is_demo = 1
 *
 * It reports per table. The WHERE clause is always `is_demo = 1`, so a row a
 * person created (is_demo = 0) is never counted and never deleted, and the
 * administrator account is is_demo = 0 by construction.
 */
'use strict';

const path = require('path');

process.chdir(path.resolve(__dirname, '..'));
// Read .env the same way the server and migrate.js do, so the command works in
// a folder where the operator has only copied .env.example.
try { require('./env').loadEnv(); } catch (_) {}

const confirm = process.argv.includes('--confirm');
const args = process.argv.slice(2).filter((a) => a !== '--confirm' && a !== '--dry-run');
if (args.length) {
  console.error('Usage: node server/purge-demo.js [--confirm]');
  process.exit(2);
}

let mod;
try {
  mod = require('./db');
} catch (err) {
  console.error('[purge] the database could not be opened: ' + err.message);
  process.exit(1);
}

const dbFile = process.env.MIQAT_DB_PATH || path.join(__dirname, '..', 'data', 'miqat.db');
console.log('[purge] database: ' + dbFile);

const result = mod.purgeDemoData({ confirm });

if (result.dryRun) {
  console.log('[purge] dry run. Nothing was deleted. Re-run with --confirm to remove the ' + result.total + ' demo rows above.');
  process.exit(0);
}

if (result.failed && result.failed.length) {
  console.error('[purge] finished with errors: ' + result.failed.length + ' table(s) could not be cleared.');
  process.exit(1);
}

console.log('[purge] done. ' + result.deleted + ' demo rows deleted. Your own rows and the administrator were not touched.');
