/**
 * BULK IMPORT BATCHES AND INVITATIONS.
 *
 * Two rules live here rather than only in the routes, because a route can be
 * bypassed by the next caller and this file cannot:
 *   - a batch's counts can never add up to more than the rows in the file, and a
 *     batch can only be committed from validated;
 *   - one open invitation per phone number, an accepted invitation must name the
 *     user it created, and a revoked or expired one can never be accepted.
 */
const { db, nowIso, newId } = require('../database');

function fail(code, extra) {
  const err = new Error(code);
  err.code = code;
  Object.assign(err, extra || {});
  return err;
}

// --- import batches --------------------------------------------------------

function nextReference(prefix) {
  const day = nowIso().slice(0, 10).replace(/-/g, '');
  const n = db.prepare('SELECT COUNT(*) AS c FROM import_batches WHERE reference LIKE ?').get(prefix + '-' + day + '-%').c;
  return prefix + '-' + day + '-' + String(n + 1).padStart(4, '0');
}

function createBatch({ fileName, totalRows = 0, createdByUserId = null }) {
  const name = String(fileName || '').trim();
  if (!name) throw fail('FILE_NAME_REQUIRED');
  const total = Number(totalRows);
  if (!Number.isInteger(total) || total < 0) throw fail('TOTAL_ROWS_INVALID');
  const id = newId('imp');
  db.prepare(`INSERT INTO import_batches (id, reference, file_name, total_rows, status, created_by_user_id, created_at)
              VALUES (?, ?, ?, ?, 'draft', ?, ?)`)
    .run(id, nextReference('IMP'), name, total, createdByUserId, nowIso());
  return getBatch(id);
}

function getBatch(id) {
  return db.prepare('SELECT * FROM import_batches WHERE id = ?').get(id) || null;
}

function listBatches(limit = 50) {
  return db.prepare(`SELECT b.*, (SELECT COUNT(*) FROM import_batch_errors e WHERE e.batch_id = b.id) AS error_lines
                     FROM import_batches b ORDER BY b.created_at DESC LIMIT ?`).all(limit);
}

function listErrors(batchId) {
  return db.prepare('SELECT * FROM import_batch_errors WHERE batch_id = ? ORDER BY row_number LIMIT 500').all(batchId);
}

function addError({ batchId, rowNumber, columnName = null, message, rawLine = null }) {
  const batch = getBatch(batchId);
  if (!batch) throw fail('BATCH_NOT_FOUND');
  if (batch.status === 'committed') throw fail('BATCH_ALREADY_COMMITTED');
  const row = Number(rowNumber);
  if (!Number.isInteger(row) || row < 1) throw fail('ROW_NUMBER_INVALID');
  const text = String(message || '').trim();
  if (!text) throw fail('MESSAGE_REQUIRED');
  db.prepare(`INSERT INTO import_batch_errors (id, batch_id, row_number, column_name, message, raw_line, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(newId('ibe'), batchId, row, columnName ? String(columnName) : null, text, rawLine ? String(rawLine) : null, nowIso());
  db.prepare('UPDATE import_batches SET error_rows = (SELECT COUNT(*) FROM import_batch_errors WHERE batch_id = ?) WHERE id = ?')
    .run(batchId, batchId);
  return getBatch(batchId);
}

/**
 * The counts are checked against the file, not trusted from the caller: valid +
 * duplicate + the error lines recorded can never be more than the file held, and
 * the error count on the batch is the number of error lines, not a separate
 * figure that could drift from them.
 */
function validateBatch(batchId, { validRows = 0, duplicateRows = 0 } = {}) {
  const batch = getBatch(batchId);
  if (!batch) throw fail('BATCH_NOT_FOUND');
  if (batch.status !== 'draft') throw fail('BATCH_NOT_DRAFT', { status: batch.status });
  const valid = Number(validRows), dup = Number(duplicateRows);
  if (!Number.isInteger(valid) || valid < 0) throw fail('VALID_ROWS_INVALID');
  if (!Number.isInteger(dup) || dup < 0) throw fail('DUPLICATE_ROWS_INVALID');
  const errors = db.prepare('SELECT COUNT(*) AS c FROM import_batch_errors WHERE batch_id = ?').get(batchId).c;
  const sum = valid + dup + errors;
  if (sum > Number(batch.total_rows)) {
    throw fail('BATCH_COUNTS_EXCEED_TOTAL', { total_rows: Number(batch.total_rows), counted: sum });
  }
  db.prepare(`UPDATE import_batches SET valid_rows = ?, duplicate_rows = ?, error_rows = ?, status = 'validated' WHERE id = ?`)
    .run(valid, dup, errors, batchId);
  return getBatch(batchId);
}

function commitBatch(batchId) {
  const batch = getBatch(batchId);
  if (!batch) throw fail('BATCH_NOT_FOUND');
  if (batch.status !== 'validated') throw fail('BATCH_NOT_VALIDATED', { status: batch.status });
  db.prepare("UPDATE import_batches SET status = 'committed', committed_at = ? WHERE id = ?").run(nowIso(), batchId);
  return getBatch(batchId);
}

// --- invitations -----------------------------------------------------------

function openInvitationFor(phone) {
  return db.prepare("SELECT * FROM invitations WHERE phone = ? AND status IN ('pending','sent') LIMIT 1").get(phone) || null;
}

function createInvitation({ phone, email = null, role, invitedByUserId = null, expiresAt }) {
  const cleanPhone = String(phone || '').trim();
  const cleanRole = String(role || '').trim();
  if (!cleanPhone) throw fail('PHONE_REQUIRED');
  if (!cleanRole) throw fail('ROLE_REQUIRED');
  const roleRow = db.prepare('SELECT id FROM roles WHERE id = ?').get(cleanRole);
  if (!roleRow) throw fail('INVALID_ROLE');
  const expiry = String(expiresAt || '').trim();
  if (!expiry) throw fail('EXPIRES_AT_REQUIRED');
  if (new Date(expiry).getTime() <= Date.now()) throw fail('EXPIRES_IN_PAST');
  if (openInvitationFor(cleanPhone)) throw fail('INVITATION_ALREADY_OPEN');
  const id = newId('inv');
  const day = nowIso().slice(0, 10).replace(/-/g, '');
  const n = db.prepare('SELECT COUNT(*) AS c FROM invitations WHERE reference LIKE ?').get('INV-' + day + '-%').c;
  db.prepare(`INSERT INTO invitations (id, reference, phone, email, role, status, invited_by_user_id, expires_at, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`)
    .run(id, 'INV-' + day + '-' + String(n + 1).padStart(4, '0'), cleanPhone, email ? String(email) : null,
         cleanRole, invitedByUserId, expiry, nowIso(), nowIso());
  return getInvitation(id);
}

function getInvitation(id) {
  return db.prepare('SELECT * FROM invitations WHERE id = ?').get(id) || null;
}

function listInvitations(limit = 50) {
  return db.prepare('SELECT * FROM invitations ORDER BY created_at DESC LIMIT ?').all(limit);
}

function isExpired(inv) {
  return Boolean(inv && inv.expires_at && new Date(inv.expires_at).getTime() <= Date.now());
}

/**
 * Accepting an invitation names the user it created, refuses an invitation that
 * is not open, and marks an expired one expired rather than accepting it.
 */
function acceptInvitation(id, acceptedUserId) {
  const inv = getInvitation(id);
  if (!inv) throw fail('INVITATION_NOT_FOUND');
  if (inv.status === 'accepted') throw fail('INVITATION_ALREADY_ACCEPTED');
  if (inv.status === 'revoked') throw fail('INVITATION_REVOKED');
  if (inv.status === 'expired' || isExpired(inv)) {
    db.prepare("UPDATE invitations SET status = 'expired', updated_at = ? WHERE id = ?").run(nowIso(), id);
    throw fail('INVITATION_EXPIRED');
  }
  if (!acceptedUserId) throw fail('ACCEPTED_USER_REQUIRED');
  const user = db.prepare('SELECT id FROM users WHERE id = ?').get(acceptedUserId);
  if (!user) throw fail('USER_NOT_FOUND');
  db.prepare("UPDATE invitations SET status = 'accepted', accepted_user_id = ?, updated_at = ? WHERE id = ?")
    .run(acceptedUserId, nowIso(), id);
  return getInvitation(id);
}

function revokeInvitation(id) {
  const inv = getInvitation(id);
  if (!inv) throw fail('INVITATION_NOT_FOUND');
  if (inv.status === 'accepted') throw fail('INVITATION_ALREADY_ACCEPTED');
  if (inv.status === 'revoked') throw fail('INVITATION_ALREADY_REVOKED');
  db.prepare("UPDATE invitations SET status = 'revoked', updated_at = ? WHERE id = ?").run(nowIso(), id);
  return getInvitation(id);
}

module.exports = {
  createBatch, getBatch, listBatches, listErrors, addError, validateBatch, commitBatch,
  createInvitation, getInvitation, listInvitations, acceptInvitation, revokeInvitation
};
