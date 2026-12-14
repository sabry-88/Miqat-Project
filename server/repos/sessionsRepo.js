/**
 * LIVE SESSIONS, FOR THE ADMIN WHO ENDS ONE.
 *
 * Sabry's rule: remote logout ends only the session the admin selects on that
 * device, and the account stays signed in everywhere else. So a revoke deletes
 * exactly one row of `sessions`, keyed by the token, and touches nothing else.
 *
 * The token is a live credential, so it never leaves this file: the route and the
 * page carry an opaque id derived from it, and the lookup happens here.
 *
 * There is no geolocation service behind this build, so a session reports the
 * address the request came from and nothing about a city. The page says so in one
 * line rather than showing a guessed place.
 */
const crypto = require('crypto');
const { db } = require('../database');

function fail(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

function publicId(token) {
  return 'ses_' + crypto.createHash('sha256').update(String(token)).digest('hex').slice(0, 24);
}

function listSessions({ limit = 100 } = {}) {
  const cap = Math.min(500, Math.max(1, Number(limit) || 100));
  return db.prepare(`
    SELECT s.token, s.user_id, s.expires_at, s.ip_address, s.user_agent, s.last_seen_at, s.created_at,
           u.name, u.name_en, u.phone, u.role
      FROM sessions s
      JOIN users u ON u.id = s.user_id
     ORDER BY COALESCE(s.last_seen_at, s.created_at) DESC
     LIMIT ?
  `).all(cap).map((r) => ({
    id: publicId(r.token),
    user_id: r.user_id,
    name: r.name,
    name_en: r.name_en,
    phone: r.phone,
    role: r.role,
    device: r.user_agent || null,
    ip: r.ip_address || null,
    last_seen_at: r.last_seen_at || r.created_at,
    expires_at: r.expires_at
  }));
}

/** Ends exactly one session. Every other session of the same account stays. */
function revokeSession(id) {
  const wanted = String(id || '');
  if (!wanted) throw fail('SESSION_ID_REQUIRED');
  const rows = db.prepare('SELECT token, user_id, ip_address, user_agent FROM sessions').all();
  const hit = rows.find((r) => publicId(r.token) === wanted);
  if (!hit) throw fail('SESSION_NOT_FOUND');
  db.prepare('DELETE FROM sessions WHERE token = ?').run(hit.token);
  return { id: wanted, user_id: hit.user_id, ip: hit.ip_address || null, device: hit.user_agent || null };
}

/**
 * Ends every session of one account. Returns how many rows it ended, and the
 * account, so the route can audit both. Nothing else is touched: another
 * account's sessions are not in the predicate.
 */
function revokeAllFor(userId) {
  const id = String(userId || '');
  if (!id) throw fail('USER_ID_REQUIRED');
  const user = db.prepare('SELECT id FROM users WHERE id = ?').get(id);
  if (!user) throw fail('USER_NOT_FOUND');
  const before = db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?').get(id).c;
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  const after = db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id = ?').get(id).c;
  return { user_id: id, ended: before - after, remaining: after };
}

module.exports = { listSessions, revokeSession, revokeAllFor, publicId };
