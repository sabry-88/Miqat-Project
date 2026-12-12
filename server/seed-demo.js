#!/usr/bin/env node
/**
 * Loads the demo set.
 *
 *   node server/seed-demo.js
 *
 * This is the only thing that writes demo rows. A fresh install holds the
 * administrator account and the schema's reference data and nothing else; the
 * invented companies, programs, requests and sales activity in this set appear
 * only when this command is run by hand, and it prints what it loaded.
 *
 * Every row it writes carries is_demo = 1, which is what
 * `node server/purge-demo.js` looks for.
 */
'use strict';

const path = require('path');

process.chdir(path.resolve(__dirname, '..'));
// Read .env the same way the server and migrate.js do, so the command works in
// a folder where the operator has only copied .env.example.
try { require('./env').loadEnv(); } catch (_) {}

let mod;
try {
  mod = require('./db');
} catch (err) {
  console.error('[demo] the database could not be opened: ' + err.message);
  process.exit(1);
}

const dbFile = process.env.MIQAT_DB_PATH || path.join(__dirname, '..', 'data', 'miqat.db');
console.log('[demo] database: ' + dbFile);

const result = mod.loadDemoData();
if (!result || !result.total) {
  console.error('[demo] nothing was loaded.');
  process.exit(1);
}
console.log('[demo] loaded. Remove it again with: node server/purge-demo.js --confirm');
