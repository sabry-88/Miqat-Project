/**
 * MIQAT - database migration and seed runner.
 *
 * Run it once:   node server/migrate.js
 *
 * It creates the database (or upgrades an old one, which it first copies to
 * data/miqat-legacy-<date>.db), applies server/schema.sql, seeds the rows the
 * pages need, and prints a count for every table so you can see it worked.
 */
// .env must be loaded BEFORE ./db, because the seed functions read the test
// account passwords from it. Without this line every seed silently skipped.
require('./env').loadEnv();

const database = require('./database');
const db = require('./db');

function main() {
  console.log('Database file : ' + database.DB_PATH);
  console.log('Schema file   : ' + database.SCHEMA_PATH);
  console.log('Initialised   : ' + (database.isInitialised() ? 'yes' : 'no'));

  const tables = db.db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  ).all().map(r => r.name);
  const views = db.db.prepare("SELECT name FROM sqlite_master WHERE type = 'view' ORDER BY name").all().map(r => r.name);

  console.log('');
  console.log('TABLES (' + tables.length + ')');
  for (const name of tables) {
    const count = db.db.prepare('SELECT COUNT(*) AS c FROM "' + name + '"').get().c;
    console.log('  ' + name.padEnd(34, '.') + ' ' + count);
  }
  console.log('');
  console.log('VIEWS (' + views.length + '): ' + views.join(', '));

  const check = db.db.prepare('PRAGMA foreign_key_check').all();
  console.log('');
  console.log('Foreign key check: ' + (check.length === 0 ? 'clean' : check.length + ' problem row(s)'));

  const users = db.db.prepare('SELECT role, COUNT(*) AS c FROM users GROUP BY role ORDER BY role').all();
  const userCount = users.reduce((sum, u) => sum + u.c, 0);
  console.log('Accounts: ' + (users.length ? users.map(u => u.role + '=' + u.c).join(', ') : 'none'));
  console.log('Programs: ' + db.getAllPrograms().length);

  if (userCount === 0) {
    const needed = [
      ['TEST_CUSTOMER_PASSWORD', 'customer account 01156379992'],
      ['TEST_COMPANY_PASSWORD', 'company account 01156379990'],
      ['TEST_NEW_COMPANY_PASSWORD', 'new company account 01156379991'],
      ['TEST_ACCOUNTS_EMPLOYEE_PASSWORD', 'accounts account 01156379993'],
      ['MIQAT_SALES_PASSWORD', 'sales account 01156379994']
    ];
    const missing = needed.filter(n => !process.env[n[0]]);
    console.log('');
    console.log('!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!');
    console.log('  WARNING: NO USER ACCOUNTS WERE CREATED.');
    console.log('  The six accounts are seeded from .env, and .env was not read.');
    console.log('  Create a file named .env in the Miqat-Project folder and add:');
    for (const [key, who] of needed) console.log('    ' + key.padEnd(32) + '=  (' + who + ')');
    console.log('  Then run this command again:  node server/migrate.js');
    console.log('  The admin account is separate:  node server/bootstrap-admin.js');
    if (missing.length && missing.length < needed.length) {
      console.log('  Still missing right now: ' + missing.map(m => m[0]).join(', '));
    }
    console.log('!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!');
  }

  console.log('Done.');
}

main();
