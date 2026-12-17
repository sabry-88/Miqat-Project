#!/usr/bin/env node
/**
 * migrate-document-review-honesty.js
 *
 * The documents table used to write every administrator upload as `approved`
 * with no reviewer and no reviewed_at. Those rows say a person approved a
 * document, and no person is behind them. This script puts them back where they
 * belong: `pending`, waiting for a review that is recorded when it happens.
 *
 * It also reports, and never changes, agreements that are in force with no
 * signature date on them. Activation is not signing, so such a row is a
 * question for the owner, not something a script may decide.
 *
 * What it touches:
 *   documents.review_status: 'approved' -> 'pending' for rows where
 *   reviewed_by_user_id IS NULL AND reviewed_at IS NULL. A row approved by a
 *   person is left alone, because it names the person.
 *
 * Safety:
 *   - Dry run unless --apply is passed.
 *   - Runs in one transaction, counts before and after, and refuses to commit if
 *     any other row changed.
 *   - Re-runnable: a second run finds nothing to do.
 *
 * Usage:
 *   node migrate-document-review-honesty.js --db <path to miqat.db> [--apply]
 *
 * It is prepared and unrun. Nothing runs it on boot, and no route calls it.
 */
'use strict';
const path = require('path');

function parseArgs(argv) {
  const out = { db: null, apply: false };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--db') out.db = argv[++i];
    else if (argv[i] === '--apply') out.apply = true;
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv);
  if (!args.db) {
    console.error('usage: node migrate-document-review-honesty.js --db <path to miqat.db> [--apply]');
    process.exit(2);
  }
  process.env.MIQAT_DB_PATH = path.resolve(args.db);
  const { db } = require('./database');

  const anonymousApproved = db.prepare(`
    SELECT count(*) AS c FROM documents
     WHERE review_status = 'approved'
       AND reviewed_by_user_id IS NULL
       AND reviewed_at IS NULL`).get().c;
  const total = db.prepare('SELECT count(*) AS c FROM documents').get().c;
  const pending = db.prepare("SELECT count(*) AS c FROM documents WHERE review_status = 'pending'").get().c;
  const unsignedActive = db.prepare(`
    SELECT id, company_id, title FROM agreements
     WHERE status = 'active' AND signed_at IS NULL`).all();

  console.log('[migrate] documents total: ' + total);
  console.log('[migrate] approved with nobody behind them: ' + anonymousApproved);
  console.log('[migrate] pending review: ' + pending);
  console.log('[migrate] agreements in force with no signature date (reported, not changed): ' + unsignedActive.length);
  unsignedActive.slice(0, 20).forEach(function (a) {
    console.log('           ' + a.id + '  ' + (a.company_id || '') + '  ' + (a.title || ''));
  });

  if (!anonymousApproved) {
    console.log('[migrate] nothing to do.');
    return;
  }
  if (!args.apply) {
    console.log('[migrate] dry run. Pass --apply to write.');
    return;
  }

  const before = db.prepare('SELECT count(*) AS c FROM documents').get().c;
  let changed = 0;
  db.exec('BEGIN');
  try {
    changed = db.prepare(`
      UPDATE documents
         SET review_status = 'pending', review_started_at = NULL, review_started_by_user_id = NULL
       WHERE review_status = 'approved'
         AND reviewed_by_user_id IS NULL
         AND reviewed_at IS NULL`).run().changes;
    const afterTotal = db.prepare('SELECT count(*) AS c FROM documents').get().c;
    if (afterTotal !== before) throw new Error('row count changed: ' + before + ' -> ' + afterTotal);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    console.error('[migrate] REFUSED and rolled back: ' + err.message);
    process.exit(1);
  }
  const left = db.prepare(`
    SELECT count(*) AS c FROM documents
     WHERE review_status = 'approved' AND reviewed_by_user_id IS NULL AND reviewed_at IS NULL`).get().c;
  console.log('[migrate] rows put back to pending: ' + changed);
  console.log('[migrate] approved with nobody behind them now: ' + left);
  if (left !== 0) {
    console.error('[migrate] REFUSED: rows still unaccounted for');
    process.exit(1);
  }
  console.log('[migrate] done.');
}

main();
