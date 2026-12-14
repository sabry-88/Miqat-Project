/**
 * PENDING ACCOUNT APPROVALS.
 *
 * Sabry's rule, verbatim: only the super admin approves or rejects new accounts,
 * and the list is the existing pending-accounts list. So this file adds no table:
 * it reads the users already in the database whose status is pending_review, and
 * moves exactly that one row.
 *
 *   approve -> status active, the account can sign in;
 *   reject  -> status rejected, the row stays with its history, nothing is deleted.
 *
 * Both refuse any other current status, so a decision can never be replayed and a
 * second call cannot flip an approved account to rejected.
 */
const { db, nowIso } = require('../database');

function fail(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

function listPending() {
  return db.prepare(`
    SELECT u.id, u.name, u.name_en, u.phone, u.email, u.role, u.status, u.created_at,
           r.title_ar AS role_title_ar, r.title_en AS role_title_en
      FROM users u
      LEFT JOIN roles r ON r.id = u.role
     WHERE u.status = 'pending_review'
     ORDER BY u.created_at ASC
  `).all();
}

function decide(id, decision, { actorUserId = null, note = null } = {}) {
  if (decision !== 'approve' && decision !== 'reject') throw fail('DECISION_INVALID');
  const row = db.prepare('SELECT id, status FROM users WHERE id = ?').get(id);
  if (!row) throw fail('ACCOUNT_NOT_FOUND');
  if (row.status !== 'pending_review') throw fail('ACCOUNT_NOT_PENDING');
  const next = decision === 'approve' ? 'active' : 'rejected';
  db.prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ?').run(next, nowIso(), id);
  return {
    id,
    previous_status: row.status,
    status: next,
    decided_by_user_id: actorUserId,
    note: note ? String(note) : null
  };
}

module.exports = { listPending, decide };
