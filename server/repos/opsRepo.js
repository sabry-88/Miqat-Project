/**
 * OPS REPOSITORY - internal requests with the 2-hour SLA, notifications
 * (per user and per company), tasks and the activity feed.
 */
const { db, nowIso, newId } = require('../database');

function internalReference() {
  const d = new Date();
  const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  return 'MQT-INT-' + stamp + '-' + Math.floor(1000 + Math.random() * 9000);
}

function createInternalRequest({ kind, companyId = null, bookingId = null, programId = null, tripId = null,
                                 requestedByUserId = null, assignedToUserId = null, title, details = null,
                                 payload = null, slaDueAt = null }) {
  const id = newId('inr');
  db.prepare(`
    INSERT INTO internal_requests (id, reference, kind, company_id, booking_id, program_id, trip_id,
                                   requested_by_user_id, assigned_to_user_id, title, details, payload_json,
                                   status, sla_due_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)
  `).run(id, internalReference(), kind, companyId, bookingId, programId, tripId, requestedByUserId,
         assignedToUserId, title, details, payload ? JSON.stringify(payload) : null, slaDueAt, nowIso(), nowIso());
  return getInternalRequest(id);
}

function getInternalRequest(id) {
  return db.prepare('SELECT * FROM internal_requests WHERE id = ?').get(id) || null;
}

function listInternalRequests({ status = null, companyId = null, limit = 100 } = {}) {
  let sql = 'SELECT * FROM internal_requests WHERE 1=1';
  const params = [];
  if (status && status !== 'all') { sql += ' AND status = ?'; params.push(status); }
  if (companyId) { sql += ' AND company_id = ?'; params.push(companyId); }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(limit);
  return db.prepare(sql).all(...params);
}

function updateInternalRequest(id, { status, firstResponseAt = null, closedAt = null }) {
  db.prepare(`
    UPDATE internal_requests SET status = COALESCE(?, status),
      first_response_at = COALESCE(?, first_response_at),
      closed_at = COALESCE(?, closed_at), updated_at = ?
    WHERE id = ?
  `).run(status, firstResponseAt, closedAt, nowIso(), id);
  return getInternalRequest(id);
}

// --- notifications ---------------------------------------------------------
function notifyUser({ recipientUserId, portal, category, titleAr, titleEn = null, bodyAr = null, bodyEn = null,
                      entityType = null, entityId = null, actionUrl = null, priority = 'normal', requiresAction = 0 }) {
  const id = newId('ntf');
  db.prepare(`
    INSERT INTO notifications (id, recipient_user_id, portal, category, title_ar, title_en, body_ar, body_en,
                               entity_type, entity_id, action_url, priority, requires_action, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, recipientUserId, portal, category, titleAr, titleEn, bodyAr, bodyEn, entityType, entityId,
         actionUrl, priority, requiresAction ? 1 : 0, nowIso());
  return db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
}

/** The active login accounts behind a person (a person can hold more than one). */
function userIdsForPerson(personId) {
  if (!personId) return [];
  return db.prepare("SELECT id FROM users WHERE person_id = ? AND status = 'active'").all(personId).map((r) => r.id);
}

/** The accounts team, for the notices about money that has to be reconciled. */
function accountsUserIds() {
  return db.prepare("SELECT id FROM users WHERE role IN ('accounts_employee','accountant') AND status = 'active'").all().map((r) => r.id);
}

/** Every active administrator, for the notices only the admin side should see. */
function adminUserIds() {
  return db.prepare("SELECT id FROM users WHERE role IN ('admin', 'super_admin') AND status = 'active'").all().map((r) => r.id);
}

/** One row per recipient, so the same notice can reach a person's accounts and the admins. */
function notifyUsers(recipientUserIds, payload) {
  const rows = [];
  for (const uid of recipientUserIds || []) {
    rows.push(notifyUser(Object.assign({}, payload, { recipientUserId: uid })));
  }
  return rows;
}

// Counters are a measurement of what the system raised for this person. A row
// written by the desk's test button is real in the table and is shown in the
// list, marked as a test, but it is not system activity and is not counted here:
// a number a report or a compliance figure could pick up must not include it.
function userNotificationSummary(userId) {
  const row = db.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN is_read = 0 THEN 1 ELSE 0 END), 0) AS unread FROM notifications WHERE recipient_user_id = ? AND category <> 'test'").get(userId);
  return { total: row.total, unread: row.unread };
}

function markAllUserNotificationsRead(userId) {
  const info = db.prepare('UPDATE notifications SET is_read = 1, read_at = ? WHERE recipient_user_id = ? AND is_read = 0').run(nowIso(), userId);
  return { marked: Number(info.changes || 0) };
}

function listUserNotifications(userId, { limit = 50, unreadOnly = false } = {}) {
  let sql = 'SELECT * FROM notifications WHERE recipient_user_id = ?';
  if (unreadOnly) sql += ' AND is_read = 0';
  sql += ' ORDER BY created_at DESC LIMIT ?';
  return db.prepare(sql).all(userId, limit);
}

function getNotification(id) {
  return db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
}

function markNotificationRead(id, isRead = true) {
  db.prepare('UPDATE notifications SET is_read = ?, read_at = ? WHERE id = ?').run(isRead ? 1 : 0, isRead ? nowIso() : null, id);
  return db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
}

// --- company notifications -------------------------------------------------
function notifyCompany({ companyId, type, titleAr, titleEn = null, messageAr, messageEn = null, bookingId = null,
                         bookingReference = null, customerNameAr = null, customerNameEn = null,
                         programTitleAr = null, programTitleEn = null, amountPiastres = null,
                         adminNotice = null, actionUrl = null, id = null, unread = 1, createdAt = null }) {
  const nid = id || newId('cnt');
  db.prepare(`
    INSERT INTO company_notifications (id, company_id, type, title_ar, title_en, message_ar, message_en, unread,
                                       booking_id, booking_reference, customer_name_ar, customer_name_en,
                                       program_title_ar, program_title_en, amount_piastres, admin_notice_json,
                                       action_url, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(nid, companyId, type, titleAr, titleEn, messageAr, messageEn, unread ? 1 : 0, bookingId, bookingReference,
         customerNameAr, customerNameEn, programTitleAr, programTitleEn, amountPiastres,
         adminNotice ? JSON.stringify(adminNotice) : null, actionUrl, createdAt || nowIso());
  return db.prepare('SELECT * FROM company_notifications WHERE id = ?').get(nid);
}

function listCompanyNotifications(companyId, { type = null, unreadOnly = false, limit = 100 } = {}) {
  let sql = 'SELECT * FROM company_notifications WHERE company_id = ?';
  const params = [companyId];
  if (type) { sql += ' AND type = ?'; params.push(type); }
  if (unreadOnly) sql += ' AND unread = 1';
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(limit);
  return db.prepare(sql).all(...params);
}

function companyNotificationSummary(companyId) {
  const row = db.prepare(`
    SELECT COUNT(*) AS total, COALESCE(SUM(unread), 0) AS unread FROM company_notifications WHERE company_id = ?
  `).get(companyId);
  return { total: row.total, unread: row.unread };
}

function markCompanyNotificationRead(id, unread = false) {
  db.prepare('UPDATE company_notifications SET unread = ? WHERE id = ?').run(unread ? 1 : 0, id);
  return db.prepare('SELECT * FROM company_notifications WHERE id = ?').get(id);
}

function markAllCompanyNotificationsRead(companyId) {
  const res = db.prepare('UPDATE company_notifications SET unread = 0 WHERE company_id = ?').run(companyId);
  return res.changes || 0;
}

// --- tasks and activity ----------------------------------------------------
function createTask({ title, description = null, sourceModule, department, assignedUserId = null,
                     entityType = null, entityId = null, priority = 'normal', dueAt = null, createdByUserId = null }) {
  const id = newId('tsk');
  db.prepare(`
    INSERT INTO tasks (id, title, description, source_module, department, assigned_user_id, entity_type,
                       entity_id, priority, status, due_at, created_by_user_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?, ?)
  `).run(id, title, description, sourceModule, department, assignedUserId, entityType, entityId, priority,
         dueAt, createdByUserId, nowIso(), nowIso());
  return db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
}

function listTasks({ assignedUserId = null, department = null, status = null, limit = 100 } = {}) {
  let sql = 'SELECT * FROM tasks WHERE 1=1';
  const params = [];
  if (assignedUserId) { sql += ' AND assigned_user_id = ?'; params.push(assignedUserId); }
  if (department) { sql += ' AND department = ?'; params.push(department); }
  if (status && status !== 'all') { sql += ' AND status = ?'; params.push(status); }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(limit);
  return db.prepare(sql).all(...params);
}

// ---------------------------------------------------------------------------
// Recorded task intervals
//
// A row is written only while a task is actually being worked on: it opens when
// the task enters in_progress and closes when it leaves it, with the measured
// duration. A task that never entered in_progress has no row at all, and a page
// reading this shows nothing for it rather than a zero.
//
// What this measures is the duration of recorded tasks. It is not hours worked:
// nothing here sees work done away from the task board, and the browser
// heartbeats in activity_samples never feed it.
// ---------------------------------------------------------------------------
function recordTaskInterval(before, after, actorUserId = null) {
  if (!after || !after.id) return null;
  const wasOpen = Boolean(before && before.status === 'in_progress');
  const isOpen = after.status === 'in_progress';

  if (!wasOpen && isOpen) {
    const open = db.prepare('SELECT id FROM staff_task_timings WHERE task_id = ? AND finished_at IS NULL').get(after.id);
    if (open) return null;
    const userId = after.assigned_user_id || actorUserId;
    if (!userId) return null;
    const id = newId('stt');
    db.prepare(`INSERT INTO staff_task_timings
      (id, user_id, operation_id, operation_kind, task_id, started_at, finished_at, duration_seconds, sla_due_at, outcome, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(
      id, userId, null, 'task', after.id, nowIso(), null, null, after.due_at || null, null, nowIso()
    );
    return id;
  }

  if (wasOpen && !isOpen) {
    const open = db.prepare('SELECT * FROM staff_task_timings WHERE task_id = ? AND finished_at IS NULL ORDER BY started_at DESC LIMIT 1').get(after.id);
    if (!open) return null;
    const finishedAt = nowIso();
    const seconds = Math.max(0, Math.round((Date.parse(finishedAt) - Date.parse(open.started_at)) / 1000));
    const outcome = after.status === 'completed' ? 'completed' : (after.status === 'cancelled' ? 'rejected' : null);
    db.prepare('UPDATE staff_task_timings SET finished_at = ?, duration_seconds = ?, outcome = ?, sla_due_at = ? WHERE id = ?')
      .run(finishedAt, seconds, outcome, open.sla_due_at || after.due_at || null, open.id);
    return open.id;
  }
  return null;
}

function updateTaskStatus(id, status, { actorUserId = null, note = null } = {}) {
  const before = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!before) return null;
  db.prepare('UPDATE tasks SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?')
    .run(status, status === 'completed' ? nowIso() : before.completed_at, nowIso(), id);
  db.prepare(`
    INSERT INTO task_status_history (id, task_id, from_status, to_status, actor_user_id, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(newId('tsh'), id, before.status, status, actorUserId, note, nowIso());
  const after = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  recordTaskInterval(before, after, actorUserId);
  return after;
}

function recordActivity({ actorUserId = null, entityType, entityId = null, action, description = null }) {
  const id = newId('aev');
  db.prepare(`
    INSERT INTO activity_events (id, actor_user_id, entity_type, entity_id, action, description, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, actorUserId, entityType, entityId, action, description, nowIso());
  return id;
}

// The same feed with the actor's name attached, for the desk dashboard.
function listActivityWithActor({ limit = 100 } = {}) {
  return db.prepare(`
    SELECT a.id, a.entity_type, a.entity_id, a.action, a.description, a.created_at,
           u.name AS actor_name, u.name_en AS actor_name_en
    FROM activity_events a
    LEFT JOIN users u ON u.id = a.actor_user_id
    ORDER BY a.created_at DESC
    LIMIT ?
  `).all(limit);
}

function listActivity({ entityType = null, limit = 100 } = {}) {
  if (entityType) {
    return db.prepare('SELECT * FROM activity_events WHERE entity_type = ? ORDER BY created_at DESC LIMIT ?')
      .all(entityType, limit);
  }
  return db.prepare('SELECT * FROM activity_events ORDER BY created_at DESC LIMIT ?').all(limit);
}

module.exports = {
  createInternalRequest, getInternalRequest, listInternalRequests, updateInternalRequest,
  notifyUser, listUserNotifications, getNotification, markNotificationRead,
  userIdsForPerson, adminUserIds, accountsUserIds, notifyUsers, userNotificationSummary, markAllUserNotificationsRead,
  notifyCompany, listCompanyNotifications, companyNotificationSummary,
  markCompanyNotificationRead, markAllCompanyNotificationsRead,
  createTask, listTasks, updateTaskStatus, recordTaskInterval,
  recordActivity, listActivity, listActivityWithActor
};
