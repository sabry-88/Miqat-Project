// WHAT THIS CHECKS: every table and every column the server code names in SQL, against a
// database built the way a clean install builds one - schema.sql plus the app's own column
// migrations, no seed, no demo data, no database from an older build. It also reports the
// reverse: tables the seed creates that a clean install does not have, because that is how a
// missing table stayed invisible for a week.
//
//   node tools/audit-schema-vs-code.js
//
// Writes nothing but a temp database in the system temp folder.
'use strict';
const { spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.resolve(__dirname, '..');
const SERVER = path.join(ROOT, 'server');

// 1. a clean database, built by the app's own boot path and nothing else
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'schema-audit-'));
const cleanDb = path.join(tmp, 'clean.db');
const boot = spawnSync(process.execPath, ['-e', `
  process.env.MIQAT_DB_PATH = ${JSON.stringify(cleanDb)};
  require(${JSON.stringify(path.join(SERVER, 'database.js'))});
  process.exit(0);
`], { cwd: ROOT, encoding: 'utf8' });
if (!fs.existsSync(cleanDb)) {
  console.log('Could not build a clean database.\n' + (boot.stderr || '').slice(-800));
  process.exit(2);
}

const db = new DatabaseSync(cleanDb, { readOnly: true });
const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type IN ('table','view')").all().map((r) => r.name));
const columns = {};
for (const t of tables) {
  try { columns[t] = new Set(db.prepare('PRAGMA table_info("' + t + '")').all().map((c) => c.name)); } catch (_) { columns[t] = new Set(); }
}

// 2. every SQL name the server code uses
const files = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p);
    else if (f.endsWith('.js')) files.push(p);
  }
})(SERVER);

const SYSTEM = new Set(['sqlite_master', 'sqlite_schema', 'sqlite_sequence', 'pragma_table_info', 'pragma_index_list', 'pragma_table_xinfo']);
const SQL_WORDS = new Set(['writes', 'select', 'where', 'set', 'values', 'from', 'join', 'on', 'and', 'or', 'as', 'not', 'null', 'case', 'when', 'then', 'else', 'end', 'group', 'order', 'by', 'limit', 'offset', 'insert', 'update', 'delete', 'into', 'left', 'inner', 'outer', 'having', 'union', 'all', 'distinct', 'coalesce', 'count', 'sum', 'max', 'min', 'avg', 'if', 'exists', 'in', 'is', 'like', 'between', 'desc', 'asc', 'default', 'primary', 'key', 'foreign', 'references', 'table', 'create', 'index', 'unique', 'check', 'constraint', 'cascade', 'restrict', 'strftime', 'cast', 'integer', 'text', 'real', 'blob', 'numeric', 'true', 'false', 'with', 'recursive', 'over', 'partition', 'row_number', 'rank', 'dense_rank', 'round', 'abs', 'lower', 'upper', 'substr', 'length', 'replace', 'trim', 'nullif', 'typeof', 'json', 'json_extract', 'group_concat', 'total', 'random', 'date', 'datetime', 'now', 'julianday', 'rowid']);

const missingTables = new Map();   // table -> Set(file:line)
const missingColumns = new Map();  // table.column -> Set(file:line)
const seedOnly = new Map();        // table -> file

function note(map, key, where) {
  if (!map.has(key)) map.set(key, new Set());
  map.get(key).add(where);
}

for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  const rel = path.relative(ROOT, file);
  const lineOf = (idx) => src.slice(0, idx).split('\n').length;

  // table names after FROM / JOIN / INTO / UPDATE / DELETE FROM
  const tableRe = /\b(?:FROM|JOIN|INTO|UPDATE)\s+([A-Za-z_][A-Za-z0-9_]*)/g;
  let m;
  while ((m = tableRe.exec(src))) {
    const t = m[1];
    if (SQL_WORDS.has(t.toLowerCase()) || SYSTEM.has(t.toLowerCase())) continue;
    if (!tables.has(t)) note(missingTables, t, rel + ':' + lineOf(m.index));
  }
  // INSERT INTO t (a, b, c)
  const insRe = /INSERT\s+(?:OR\s+\w+\s+)?INTO\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)/g;
  while ((m = insRe.exec(src))) {
    const t = m[1];
    if (!tables.has(t)) continue;
    for (const raw of m[2].split(',')) {
      const c = raw.trim().replace(/["'`]/g, '');
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(c)) continue;
      if (!columns[t].has(c)) note(missingColumns, t + '.' + c, rel + ':' + lineOf(m.index));
    }
  }
  // UPDATE t SET a = ?, b = ?
  const updRe = /UPDATE\s+([A-Za-z_][A-Za-z0-9_]*)\s+SET\s+([\s\S]*?)(?:\bWHERE\b|`|"|'|$)/g;
  while ((m = updRe.exec(src))) {
    const t = m[1];
    if (!tables.has(t)) continue;
    for (const part of m[2].split(',')) {
      const c = (part.split('=')[0] || '').trim().replace(/["'`]/g, '');
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(c)) continue;
      if (SQL_WORDS.has(c.toLowerCase())) continue;
      if (!columns[t].has(c)) note(missingColumns, t + '.' + c, rel + ':' + lineOf(m.index));
    }
  }
}

// Tables the code creates itself, lazily, instead of the schema owning them. They work, but a
// clean install's schema is then not the whole story, so they are reported apart from gaps.
const createdInCode = new Map();
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  const rel = path.relative(ROOT, file);
  for (const m of src.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_][A-Za-z0-9_]*)/g)) {
    if (!tables.has(m[1])) createdInCode.set(m[1], rel);
  }
}

// 3. the reverse: tables the seeds create that a clean install does not
for (const seed of ['seed-life.js', 'seed-demo.js']) {
  const p = path.join(SERVER, seed);
  if (!fs.existsSync(p)) continue;
  const src = fs.readFileSync(p, 'utf8');
  for (const m of src.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_][A-Za-z0-9_]*)/g)) {
    if (!tables.has(m[1])) seedOnly.set(m[1], seed);
  }
}

const out = {
  clean_database: cleanDb,
  tables_in_a_clean_install: tables.size,
  missing_tables: [...missingTables.entries()]
    .filter(([t]) => !createdInCode.has(t))
    .map(([t, w]) => ({ table: t, used_by: [...w].slice(0, 4) })),
  created_outside_the_schema: [...createdInCode.entries()].map(([t, f]) => ({ table: t, created_by: f })),
  missing_columns: [...missingColumns.entries()].map(([c, w]) => ({ column: c, used_by: [...w].slice(0, 4) })),
  created_by_the_seed_only: [...seedOnly.entries()].map(([t, s]) => ({ table: t, seed: s }))
};
console.log(JSON.stringify(out, null, 1));
db.close();
process.exit(out.missing_tables.length || out.missing_columns.length || out.created_by_the_seed_only.length ? 1 : 0);
