/**
 * COMPANY CASES
 *
 * The operational cases the sales command centre shows, read from
 * company_cases joined to the company they belong to. Resolving or closing
 * one writes the row, stamps closed_at, and appends an audit entry naming the
 * administrator who decided it, in one transaction. Nothing here is computed
 * from page state.
 */
const { db, nowIso, newId, tx } = require('../database');

const OPEN_STATUSES = ['open', 'in_progress'];
const ALL_STATUSES = ['open', 'in_progress', 'resolved', 'closed'];
const SEVERITIES = ['low', 'medium', 'high'];

function rowById(id) {
  return db.prepare(`
    SELECT cc.id, cc.company_id, c.name_ar AS company_name_ar, c.name_en AS company_name_en,
           cc.kind, cc.severity, cc.status, cc.title_ar, cc.title_en,
           cc.opened_by_user_id, cc.assigned_to_user_id, u.name AS assignee_name, u.name_en AS assignee_name_en,
           cc.opened_at, cc.closed_at, cc.created_at
      FROM company_cases cc
      JOIN companies c ON c.id = cc.company_id
      LEFT JOIN users u ON u.id = cc.assigned_to_user_id
     WHERE cc.id = ?
  `).get(id) || null;
}

// The administrators a case can be handed to. Read from users, so the picker
// never offers a name the database does not hold.
function listAssignableAdmins() {
  return db.prepare(`
    SELECT id, name, name_en FROM users
     WHERE role IN ('admin', 'super_admin') AND COALESCE(status, 'active') = 'active'
     ORDER BY name
  `).all();
}

function listOpenCases({ severity = null, limit = 50 } = {}) {
  const params = [];
  let where = "cc.status IN ('open','in_progress')";
  if (severity && SEVERITIES.includes(severity)) { where += ' AND cc.severity = ?'; params.push(severity); }
  const cap = Math.min(200, Math.max(1, Number(limit) || 50));
  params.push(cap);
  return db.prepare(`
    SELECT cc.id, cc.company_id, c.name_ar AS company_name_ar, c.name_en AS company_name_en,
           cc.kind, cc.severity, cc.status, cc.title_ar, cc.title_en, cc.opened_at,
           cc.assigned_to_user_id, u.name AS assignee_name, u.name_en AS assignee_name_en
      FROM company_cases cc
      JOIN companies c ON c.id = cc.company_id
      LEFT JOIN users u ON u.id = cc.assigned_to_user_id
     WHERE ${where}
     ORDER BY CASE cc.severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, cc.opened_at DESC
     LIMIT ?
  `).all(...params);
}

/**
 * Move a case to another status and record the decision.
 * Returns { case } on success, or { error } with a code the route can map.
 */
function setStatus({ id, status, actorUserId = null, note = null }) {
  const before = rowById(id);
  if (!before) return { error: 'CASE_NOT_FOUND' };
  if (!ALL_STATUSES.includes(status)) return { error: 'INVALID_STATUS' };
  if (before.status === status) return { case: before, changed: false };

  const now = nowIso();
  const closedAt = OPEN_STATUSES.includes(status) ? null : now;
  tx(() => {
    db.prepare('UPDATE company_cases SET status = ?, closed_at = ? WHERE id = ?')
      .run(status, closedAt, id);
    db.prepare(`
      INSERT INTO audit_log (id, actor_user_id, action, entity_type, entity_id, before_json, after_json, reason, created_at)
      VALUES (?, ?, 'company_case.status', 'company_case', ?, ?, ?, ?, ?)
    `).run(
      newId('aud'), actorUserId, id,
      JSON.stringify({ status: before.status, closed_at: before.closed_at }),
      JSON.stringify({ status, closed_at: closedAt }),
      note || 'تحديث حالة قضية شركة من مركز قيادة المبيعات',
      now
    );
  });
  return { case: rowById(id), changed: true };
}


/**
 * Raise a case to high severity. Escalation is a write on the severity column
 * plus an audit entry, not a re-render: a case already at high is left alone
 * and says so with changed: false.
 */
function escalate({ id, actorUserId = null, note = null }) {
  const before = rowById(id);
  if (!before) return { error: 'CASE_NOT_FOUND' };
  if (OPEN_STATUSES.indexOf(before.status) === -1) return { error: 'CASE_CLOSED' };
  if (before.severity === 'high') return { case: before, changed: false };
  const now = nowIso();
  tx(() => {
    db.prepare("UPDATE company_cases SET severity = 'high' WHERE id = ?").run(id);
    db.prepare(`
      INSERT INTO audit_log (id, actor_user_id, action, entity_type, entity_id, before_json, after_json, reason, created_at)
      VALUES (?, ?, 'company_case.escalate', 'company_case', ?, ?, ?, ?, ?)
    `).run(newId('aud'), actorUserId, id,
      JSON.stringify({ severity: before.severity }),
      JSON.stringify({ severity: 'high' }),
      note || 'تصعيد قضية شركة إلى خطورة عالية من مركز قيادة المبيعات',
      now);
  });
  return { case: rowById(id), changed: true };
}

/**
 * Hand a case to an administrator. The owner is written to
 * company_cases.assigned_to_user_id and the move is audited.
 */
function assign({ id, userId, actorUserId = null, note = null }) {
  const before = rowById(id);
  if (!before) return { error: 'CASE_NOT_FOUND' };
  const owner = db.prepare("SELECT id, name, name_en FROM users WHERE id = ? AND COALESCE(status, 'active') = 'active'").get(userId);
  if (!owner) return { error: 'UNKNOWN_ASSIGNEE' };
  if (before.assigned_to_user_id === owner.id) return { case: before, changed: false };
  const now = nowIso();
  tx(() => {
    db.prepare('UPDATE company_cases SET assigned_to_user_id = ? WHERE id = ?').run(owner.id, id);
    db.prepare(`
      INSERT INTO audit_log (id, actor_user_id, action, entity_type, entity_id, before_json, after_json, reason, created_at)
      VALUES (?, ?, 'company_case.assign', 'company_case', ?, ?, ?, ?, ?)
    `).run(newId('aud'), actorUserId, id,
      JSON.stringify({ assigned_to_user_id: before.assigned_to_user_id }),
      JSON.stringify({ assigned_to_user_id: owner.id }),
      note || 'إعادة إسناد قضية شركة من مركز قيادة المبيعات',
      now);
  });
  return { case: rowById(id), changed: true };
}

module.exports = { listOpenCases, setStatus, escalate, assign, listAssignableAdmins, rowById, OPEN_STATUSES, ALL_STATUSES, SEVERITIES };
