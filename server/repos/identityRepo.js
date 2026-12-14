/**
 * IDENTITY REPOSITORY - persons, login accounts, sessions, roles, audit trail.
 * Only this file writes SQL for these tables.
 */
const { db, nowIso, newId } = require('../database');

const USER_SELECT = `
  SELECT u.id, u.person_id, u.name, u.name_en, u.phone, u.email, u.governorate, u.role,
         u.status, u.password_salt, u.password_hash, u.must_change_password,
         u.can_create_accounts,
         u.last_login_at, u.created_at, u.updated_at,
         p.full_name, p.email AS person_email, p.governorate AS person_governorate,
         p.phone AS person_phone
  FROM users u
  LEFT JOIN persons p ON p.id = u.person_id
`;

function findByPhoneOrEmail(identifier) {
  if (!identifier) return null;
  const value = String(identifier).trim();
  return db.prepare(USER_SELECT + ' WHERE u.phone = ? OR LOWER(u.email) = LOWER(?) LIMIT 1').get(value, value) || null;
}

function findByPhone(phone) {
  if (!phone) return null;
  return db.prepare(USER_SELECT + ' WHERE u.phone = ? LIMIT 1').get(phone) || null;
}

function getById(id) {
  if (!id) return null;
  return db.prepare(USER_SELECT + ' WHERE u.id = ? LIMIT 1').get(id) || null;
}

function getByPersonId(personId) {
  if (!personId) return null;
  return db.prepare(USER_SELECT + ' WHERE u.person_id = ? ORDER BY u.created_at LIMIT 1').get(personId) || null;
}

function listUsers() {
  return db.prepare(USER_SELECT + ' ORDER BY u.created_at DESC').all();
}

function listUsersByRole(roles) {
  const marks = roles.map(() => '?').join(',');
  return db.prepare(USER_SELECT + ' WHERE u.role IN (' + marks + ') ORDER BY u.created_at DESC').all(...roles);
}

function getPersonByPhone(phone) {
  if (!phone) return null;
  return db.prepare('SELECT * FROM persons WHERE phone = ?').get(phone) || null;
}

function getPerson(id) {
  if (!id) return null;
  return db.prepare('SELECT * FROM persons WHERE id = ?').get(id) || null;
}

/** One person per phone. Returns the existing person when the phone is known. */
function ensurePerson({ fullName, phone, email = null, governorate = null }) {
  const existing = getPersonByPhone(phone);
  if (existing) {
    const patch = {};
    if (fullName && !existing.full_name) patch.full_name = fullName;
    if (email && !existing.email) patch.email = email;
    if (governorate && !existing.governorate) patch.governorate = governorate;
    if (Object.keys(patch).length) updatePerson(existing.id, patch);
    return getPerson(existing.id);
  }
  const id = newId('per');
  db.prepare(`
    INSERT INTO persons (id, full_name, phone, email, governorate, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, fullName || phone, phone, email, governorate, nowIso(), nowIso());
  return getPerson(id);
}

function updatePerson(personId, fields = {}) {
  const allowed = ['full_name', 'phone', 'email', 'governorate', 'notes'];
  const sets = [];
  const values = [];
  for (const key of allowed) {
    if (fields[key] !== undefined) { sets.push(key + ' = ?'); values.push(fields[key]); }
  }
  if (!sets.length) return;
  sets.push('updated_at = ?');
  values.push(nowIso());
  values.push(personId);
  db.prepare('UPDATE persons SET ' + sets.join(', ') + ' WHERE id = ?').run(...values);
}

function createUser({ id, personId = null, name, nameEn = null, phone, email = null, governorate = null,
                      role = 'customer', status = 'active', salt, hash, mustChangePassword = 0, createdAt = null }) {
  const uid = id || newId('usr');
  const at = createdAt || nowIso();
  db.prepare(`
    INSERT INTO users (id, person_id, name, name_en, phone, email, governorate, role, status,
                       password_salt, password_hash, must_change_password, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(uid, personId, name, nameEn, phone, email, governorate, role, status, salt, hash, mustChangePassword ? 1 : 0, at, at);
  return getById(uid);
}

function updateUser(userId, fields = {}) {
  const allowed = ['person_id', 'name', 'name_en', 'phone', 'email', 'governorate', 'role', 'status',
                   'password_salt', 'password_hash', 'must_change_password', 'last_login_at'];
  const sets = [];
  const values = [];
  for (const key of allowed) {
    if (fields[key] !== undefined) { sets.push(key + ' = ?'); values.push(fields[key]); }
  }
  if (!sets.length) return;
  sets.push('updated_at = ?');
  values.push(nowIso());
  values.push(userId);
  db.prepare('UPDATE users SET ' + sets.join(', ') + ' WHERE id = ?').run(...values);
}

function phoneExists(phone, excludeUserId = null) {
  const row = db.prepare('SELECT id FROM users WHERE phone = ? AND id != ?').get(phone, excludeUserId || '');
  return Boolean(row);
}

function emailExists(email, excludeUserId = null) {
  if (!email) return false;
  const row = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id != ?').get(email, excludeUserId || '');
  return Boolean(row);
}

// --- roles -----------------------------------------------------------------
// Keys that were folded into another role. A user row that already stores one
// of these keeps its stored value; it resolves to the surviving role here, so
// nothing that was already assigned starts returning nothing.
const ROLE_ALIASES = {
  sales_agent: 'sales_employee',
  accountant: 'accounts_employee'
};

function canonicalRoleId(roleId) {
  if (!roleId) return roleId;
  return ROLE_ALIASES[roleId] || roleId;
}

function getRole(roleId) {
  if (!roleId) return null;
  const row = db.prepare('SELECT * FROM roles WHERE id = ?').get(canonicalRoleId(roleId));
  if (!row) return null;
  let permissions = [];
  try { permissions = JSON.parse(row.permissions_json || '[]'); } catch (_) {}
  return Object.assign({}, row, { permissions });
}

function listRoles() {
  return db.prepare('SELECT * FROM roles ORDER BY id').all().map(r => {
    let permissions = [];
    try { permissions = JSON.parse(r.permissions_json || '[]'); } catch (_) {}
    return Object.assign({}, r, { permissions });
  });
}

// --- sessions --------------------------------------------------------------
function createSession(userId, { token, expiresAt, ipAddress = null, userAgent = null }) {
  const at = nowIso();
  db.prepare(`
    INSERT INTO sessions (token, user_id, expires_at, ip_address, user_agent, last_seen_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(token, userId, expiresAt, ipAddress, userAgent ? String(userAgent).slice(0, 255) : null, at, at);
  updateUser(userId, { last_login_at: at });
}

function getSession(token) {
  if (!token) return null;
  return db.prepare('SELECT * FROM sessions WHERE token = ?').get(token) || null;
}

function deleteSession(token) {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

function deleteUserSessions(userId) {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

function touchSession(token) {
  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token = ?').run(nowIso(), token);
}

function listSessions(userId) {
  return db.prepare('SELECT * FROM sessions WHERE user_id = ? ORDER BY created_at DESC').all(userId);
}

function deleteOtherSessions(userId, keepToken) {
  const res = db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(userId, keepToken || '');
  return res.changes || 0;
}

function countActiveSessions(userId) {
  return db.prepare('SELECT COUNT(*) AS c FROM sessions WHERE user_id = ? AND expires_at > ?').get(userId, Date.now()).c;
}

// --- password resets -------------------------------------------------------
function createPasswordReset({ userId, tokenHash, channel = 'internal', expiresAt }) {
  const id = newId('prt');
  db.prepare(`
    INSERT INTO password_resets (id, user_id, token_hash, channel, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, userId, tokenHash, channel, expiresAt, nowIso());
  return id;
}

function getPasswordResetByHash(tokenHash) {
  return db.prepare('SELECT * FROM password_resets WHERE token_hash = ?').get(tokenHash) || null;
}

function consumePasswordReset(id) {
  db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(nowIso(), id);
}

// --- audit trail -----------------------------------------------------------
function recordAudit({ actorUserId = null, actorRole = null, action, entityType = 'account', entityId = null,
                       reason = null, before = null, after = null, ipAddress = null, userAgent = null,
                       targetUserId = null }) {
  if (!action) return null;
  const id = newId('aud');
  db.prepare(`
    INSERT INTO audit_log (id, actor_user_id, actor_role, action, entity_type, entity_id,
                           before_json, after_json, reason, ip_address, user_agent, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, actorUserId, actorRole, action, entityType,
    entityId || targetUserId || null,
    before ? JSON.stringify(before) : null,
    after ? JSON.stringify(after) : null,
    reason || null,
    ipAddress || null,
    userAgent ? String(userAgent).slice(0, 255) : null,
    nowIso()
  );
  return id;
}

/** Audit rows for one entity, oldest first, shaped for the UI timeline. */
function listAuditForEntity(entityType, entityId, limit = 200) {
  return db.prepare(`
    SELECT * FROM audit_log WHERE entity_type = ? AND entity_id = ? ORDER BY created_at ASC LIMIT ?
  `).all(entityType, entityId, limit);
}

function listAudit({ limit = 50, action = null, actorUserId = null } = {}) {
  let sql = 'SELECT * FROM audit_log WHERE 1=1';
  const params = [];
  if (action) { sql += ' AND action = ?'; params.push(action); }
  if (actorUserId) { sql += ' AND (actor_user_id = ? OR entity_id = ?)'; params.push(actorUserId, actorUserId); }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(limit);
  return db.prepare(sql).all(...params);
}

module.exports = {
  findByPhoneOrEmail, findByPhone, getById, getByPersonId, listUsers, listUsersByRole,
  getPerson, getPersonByPhone, ensurePerson, updatePerson,
  createUser, updateUser, phoneExists, emailExists,
  getRole, listRoles, canonicalRoleId, ROLE_ALIASES,
  createSession, getSession, deleteSession, deleteUserSessions, touchSession, listSessions,
  deleteOtherSessions, countActiveSessions,
  createPasswordReset, getPasswordResetByHash, consumePasswordReset,
  recordAudit, listAuditForEntity, listAudit
};
