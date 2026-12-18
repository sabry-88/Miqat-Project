/**
 * IP BLOCKS
 *
 * A block is a recorded decision about one address: why it was blocked, who blocked
 * it and when, who lifted it and when. The row is never deleted - lifting writes the
 * lift onto the same row - so the record answers "was this address ever blocked" and
 * "who decided that" without a second table.
 *
 * Two things this module deliberately does not do:
 *   - it does not decide whether an address can be trusted. That is
 *     server/clientAddress.js, which refuses to produce an address unless a source
 *     was configured explicitly. Enforcement only acts when the resolver says the
 *     address is trusted.
 *   - it does not block anything by itself. Creating a row records a decision; whether
 *     that decision is enforced depends on the resolver's configuration, and the API
 *     says which of the two is true in its answer.
 */
'use strict';

const { db, nowIso, newId, tx } = require('../database');
const clientAddress = require('../clientAddress');

class IpBlockError extends Error {
  constructor(code, message, status) {
    super(message || code);
    this.code = code;
    this.status = status || 400;
  }
}

function addressOf(raw) {
  const parsed = clientAddress.normalize(raw);
  if (!parsed) throw new IpBlockError('IP_INVALID', 'That is not an IPv4 or IPv6 address.', 400);
  return parsed;
}

function rowWithNames(row) {
  if (!row) return null;
  return {
    id: row.id,
    address: row.address,
    family: row.family,
    reason: row.reason,
    blocked_by_user_id: row.blocked_by_user_id,
    blocked_by: row.blocked_by_name || null,
    blocked_at: row.blocked_at,
    lifted_by_user_id: row.lifted_by_user_id,
    lifted_by: row.lifted_by_name || null,
    lifted_at: row.lifted_at,
    lift_reason: row.lift_reason,
    active: !row.lifted_at
  };
}

function getBlock(id) {
  const row = db.prepare(`SELECT b.*, ub.name AS blocked_by_name, ul.name AS lifted_by_name
                            FROM ip_blocks b
                            LEFT JOIN users ub ON ub.id = b.blocked_by_user_id
                            LEFT JOIN users ul ON ul.id = b.lifted_by_user_id
                           WHERE b.id = ?`).get(id);
  return rowWithNames(row);
}

function listBlocks({ limit = 200, includeLifted = true } = {}) {
  const rows = db.prepare(`SELECT b.*, ub.name AS blocked_by_name, ul.name AS lifted_by_name
                             FROM ip_blocks b
                             LEFT JOIN users ub ON ub.id = b.blocked_by_user_id
                             LEFT JOIN users ul ON ul.id = b.lifted_by_user_id
                            ${includeLifted ? '' : 'WHERE b.lifted_at IS NULL'}
                            ORDER BY b.blocked_at DESC
                            LIMIT ?`).all(Math.max(1, Math.min(500, Number(limit) || 200)));
  return rows.map(rowWithNames);
}

/** The active block for an address, or null. Used by enforcement on every request. */
function activeBlockFor(address) {
  const parsed = clientAddress.normalize(address);
  if (!parsed) return null;
  const row = db.prepare(`SELECT * FROM ip_blocks WHERE address = ? AND lifted_at IS NULL ORDER BY blocked_at DESC LIMIT 1`).get(parsed.address);
  return rowWithNames(row);
}

function audit(user, action, entityId, before, after, reason) {
  db.prepare(`INSERT INTO audit_log (id, actor_user_id, actor_role, action, entity_type, entity_id,
                                     before_json, after_json, reason, created_at)
              VALUES (?, ?, ?, ?, 'ip_block', ?, ?, ?, ?, ?)`).run(
    newId('aud'), user.id, user.role || null, action, entityId,
    before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null,
    reason || null, nowIso());
}

function createBlock(user, body = {}) {
  const parsed = addressOf(body.address || body.ip);
  const reason = String(body.reason || '').trim();
  if (!reason) throw new IpBlockError('REASON_REQUIRED', 'A block needs a written reason.', 400);
  const existing = db.prepare('SELECT id FROM ip_blocks WHERE address = ? AND lifted_at IS NULL').get(parsed.address);
  if (existing) throw new IpBlockError('ALREADY_BLOCKED', 'That address already has an active block.', 409);

  return tx(() => {
    const id = newId('ipb');
    const at = nowIso();
    db.prepare(`INSERT INTO ip_blocks (id, address, family, reason, blocked_by_user_id, blocked_at)
                VALUES (?, ?, ?, ?, ?, ?)`).run(id, parsed.address, parsed.family, reason.slice(0, 500), user.id, at);
    audit(user, 'ip_block.created', id, null,
      { address: parsed.address, family: parsed.family, active: true, blocked_by_user_id: user.id, blocked_at: at },
      reason.slice(0, 500));
    return { block: getBlock(id), enforcement: clientAddress.status() };
  });
}

function liftBlock(user, id, body = {}) {
  const current = getBlock(id);
  if (!current) throw new IpBlockError('NOT_FOUND', 'No block with that id.', 404);
  if (!current.active) throw new IpBlockError('ALREADY_LIFTED', 'That block was already lifted.', 409);
  const reason = String(body.reason || body.liftReason || '').trim();
  if (!reason) throw new IpBlockError('LIFT_REASON_REQUIRED', 'Lifting a block needs a written reason.', 400);

  return tx(() => {
    const at = nowIso();
    db.prepare('UPDATE ip_blocks SET lifted_by_user_id = ?, lifted_at = ?, lift_reason = ? WHERE id = ?')
      .run(user.id, at, reason.slice(0, 500), id);
    audit(user, 'ip_block.lifted', id,
      { address: current.address, active: true },
      { address: current.address, active: false, lifted_by_user_id: user.id, lifted_at: at },
      reason.slice(0, 500));
    return { block: getBlock(id), enforcement: clientAddress.status() };
  });
}

module.exports = { IpBlockError, createBlock, liftBlock, listBlocks, getBlock, activeBlockFor, addressOf };
