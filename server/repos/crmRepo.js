/**
 * CRM REPOSITORY - leads, requests (customer inquiries), assignment history,
 * the two time rules, sales activities and opportunities.
 */
const { db, nowIso, newId } = require('../database');
const sla = require('./slaRepo');

/**
 * A request reference nobody else holds. Four digits collide once a busy day
 * passes a few hundred requests, and a collision used to throw away the whole
 * request, so the number is checked against the table and the suffix widens
 * when the day is crowded instead of failing the customer.
 */
function requestReference(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const prefix = 'MQT-REQ-' + y + m + d + '-';
  for (let attempt = 0; attempt < 50; attempt++) {
    const ref = prefix + Math.floor(1000 + Math.random() * 9000);
    if (!db.prepare('SELECT 1 FROM requests WHERE reference = ?').get(ref)) return ref;
  }
  for (let attempt = 0; attempt < 50; attempt++) {
    const ref = prefix + Math.floor(100000 + Math.random() * 900000);
    if (!db.prepare('SELECT 1 FROM requests WHERE reference = ?').get(ref)) return ref;
  }
  return prefix + Date.now().toString().slice(-7);
}

function ensureLead({ personId = null, fullName = null, phone = null, email = null, channelId = null, campaignId = null }) {
  if (phone) {
    const existing = db.prepare('SELECT * FROM leads WHERE phone = ?').get(phone);
    if (existing) {
      if (personId && !existing.person_id) {
        db.prepare('UPDATE leads SET person_id = ?, updated_at = ? WHERE id = ?').run(personId, nowIso(), existing.id);
        return db.prepare('SELECT * FROM leads WHERE id = ?').get(existing.id);
      }
      return existing;
    }
  }
  const id = newId('led');
  db.prepare(`
    INSERT INTO leads (id, person_id, full_name, phone, email, channel_id, campaign_id, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)
  `).run(id, personId, fullName, phone, email, channelId, campaignId, nowIso(), nowIso());
  if (channelId) {
    db.prepare(`
      INSERT INTO lead_attribution (id, lead_id, channel_id, campaign_id, touch_type, touched_at)
      VALUES (?, ?, ?, ?, 'first', ?)
    `).run(newId('lat'), id, channelId, campaignId, nowIso());
  }
  return db.prepare('SELECT * FROM leads WHERE id = ?').get(id);
}

function createRequest({ id = null, reference = null, personId, leadId = null, programId = null, tripId = null,
                         travelersCount = 1, preferredDeparture = null, notes = null, status = 'new', dueAt = null }) {
  const rid = id || requestReference();
  // The request's own due date: two CALENDAR days after creation, so a request
  // filed Friday evening is due Sunday evening. Not working days, and separate
  // from the first-response and reassignment clocks.
  const createdAt = nowIso();
  // A date the caller supplies wins; the two-calendar-day default fills only an
  // empty field. Nothing is written for a request that already exists.
  const suppliedDue = dueAt && String(dueAt).trim() ? String(dueAt).trim() : null;
  const dueAtValue = suppliedDue || new Date(Date.parse(createdAt) + 2 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(`
    INSERT INTO requests (id, reference, person_id, lead_id, program_id, trip_id, travelers_count,
                          preferred_departure, notes, status, due_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(rid, reference || rid, personId, leadId, programId, tripId, travelersCount, preferredDeparture,
         notes, status, dueAtValue, createdAt, createdAt);
  try { sla.ensureRequestSla(rid); } catch (_) { /* a clock must never block a request */ }
  try { if (assignmentSettings().auto_assign_on_create) autoAssign(rid, { reason: 'توزيع آلي عند الإنشاء' }); }
  catch (_) { /* a rule must never block a request */ }
  return getRequest(rid);
}

function getRequest(id) {
  if (!id) return null;
  return db.prepare('SELECT * FROM requests WHERE id = ? OR reference = ?').get(id, id) || null;
}

function listRequests({ status = null, programId = null, personId = null, limit = 100, offset = 0 } = {}) {
  let sql = 'SELECT * FROM requests WHERE 1=1';
  const params = [];
  if (status) { sql += ' AND status = ?'; params.push(status); }
  if (programId) { sql += ' AND program_id = ?'; params.push(programId); }
  if (personId) { sql += ' AND person_id = ?'; params.push(personId); }
  sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);
  return db.prepare(sql).all(...params);
}

function updateRequest(id, fields = {}, { actorUserId = null, note = null } = {}) {
  const before = getRequest(id);
  if (!before) return null;
  const map = { status: 'status', notes: 'notes', programId: 'program_id', tripId: 'trip_id',
                travelersCount: 'travelers_count', whatsappStatus: 'whatsapp_status',
                whatsappRecipient: 'whatsapp_recipient', preferredDeparture: 'preferred_departure',
                // The request's own due date is editable and stored; the overdue
                // display reads this value, never creation plus two.
                dueAt: 'due_at' };
  const sets = [];
  const values = [];
  for (const key of Object.keys(map)) {
    if (fields[key] !== undefined) { sets.push(map[key] + ' = ?'); values.push(fields[key]); }
  }
  if (!sets.length) return before;
  sets.push('updated_at = ?');
  values.push(nowIso());
  values.push(before.id);
  db.prepare('UPDATE requests SET ' + sets.join(', ') + ' WHERE id = ?').run(...values);
  if (fields.status && fields.status !== before.status) {
    db.prepare(`
      INSERT INTO request_status_history (id, request_id, from_status, to_status, actor_user_id, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(newId('rsh'), before.id, before.status, fields.status, actorUserId, note, nowIso());
  }
  return getRequest(before.id);
}

/**
 * AUTO-ASSIGNMENT
 *
 * A request that arrives without an owner goes to the active sales employee
 * carrying the fewest open assignments; ties go to the employee with the lowest
 * id, so the order is stable and repeatable. A daily capacity of 0 means no cap.
 * The rule only runs on creation when `auto_assign_on_create` is on, and it
 * never takes a request that already has an open assignment.
 */
function assignmentSettings() {
  const read = (key, fallback) => {
    const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
    return row ? row.value : fallback;
  };
  return {
    auto_assign_on_create: String(read('auto_assign_on_create', '0')) === '1',
    daily_capacity: Number(read('assignment_daily_capacity', '0')) || 0
  };
}

function openAssignmentCounts() {
  const map = {};
  for (const row of db.prepare('SELECT employee_user_id, count(*) c FROM lead_assignments WHERE unassigned_at IS NULL GROUP BY employee_user_id').all()) {
    map[row.employee_user_id] = row.c;
  }
  return map;
}

/** The employee the rule would pick right now, or null when nobody can take it. */
function pickAssignee() {
  const employees = db.prepare(`
    SELECT se.user_id, se.id, se.name_ar, se.name_en
    FROM sales_employees se JOIN users u ON u.id = se.user_id
    WHERE se.status = 'active' AND u.status = 'active'
    ORDER BY se.id
  `).all();
  if (!employees.length) return null;
  const counts = openAssignmentCounts();
  const capacity = assignmentSettings().daily_capacity;
  let best = null;
  for (const employee of employees) {
    const open = counts[employee.user_id] || 0;
    if (capacity > 0 && open >= capacity) continue;
    if (!best || open < best.open) best = { user_id: employee.user_id, employee_id: employee.id, name_ar: employee.name_ar, name_en: employee.name_en, open };
  }
  return best;
}

/** Every employee the rule may choose from, with the load it sees right now. */
function assignmentCandidates() {
  const employees = db.prepare(`
    SELECT se.user_id, se.id, se.name_ar, se.name_en
    FROM sales_employees se JOIN users u ON u.id = se.user_id
    WHERE se.status = 'active' AND u.status = 'active'
    ORDER BY se.id
  `).all();
  const counts = openAssignmentCounts();
  const capacity = assignmentSettings().daily_capacity;
  return employees.map(function (e) {
    const open = counts[e.user_id] || 0;
    return {
      user_id: e.user_id, employee_id: e.id, name_ar: e.name_ar, name_en: e.name_en,
      open: open, at_capacity: capacity > 0 && open >= capacity
    };
  });
}

/**
 * Save one of the two rule settings. Nothing else is accepted: the keys are the
 * only ones the rule reads, and a bad value is refused rather than stored.
 */
function saveAssignmentSetting(key, value) {
  if (key === 'auto_assign_on_create') {
    db.prepare(`
      INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `).run('auto_assign_on_create', value ? '1' : '0', nowIso());
    return assignmentSettings();
  }
  if (key === 'assignment_daily_capacity') {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || Math.round(n) !== n) throw new Error('daily capacity must be a whole number, zero or more');
    db.prepare(`
      INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `).run('assignment_daily_capacity', String(n), nowIso());
    return assignmentSettings();
  }
  throw new Error('unknown assignment setting: ' + key);
}

/** Assign a request by the rule. Returns the assignment, or null when nobody can take it. */
function autoAssign(requestId, { assignedByUserId = null, reason = null } = {}) {
  const request = getRequest(requestId);
  if (!request) return null;
  const open = db.prepare('SELECT * FROM lead_assignments WHERE request_id = ? AND unassigned_at IS NULL').get(request.id);
  if (open) return open;
  const pick = pickAssignee();
  if (!pick) return null;
  return assignRequest({
    requestId: request.id,
    employeeUserId: pick.user_id,
    assignedByUserId,
    reason: reason || 'توزيع آلي: الأقل تحميلاً'
  });
}

function assignRequest({ requestId, employeeUserId, assignedByUserId = null, reason = null }) {
  const open = db.prepare('SELECT * FROM lead_assignments WHERE request_id = ? AND unassigned_at IS NULL')
    .get(requestId);
  if (open) {
    db.prepare('UPDATE lead_assignments SET unassigned_at = ? WHERE id = ?').run(nowIso(), open.id);
  }
  const id = newId('las');
  db.prepare(`
    INSERT INTO lead_assignments (id, request_id, employee_user_id, assigned_at, assigned_by_user_id, reason)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, requestId, employeeUserId, nowIso(), assignedByUserId, reason);
  try {
    // The sales portal reads its own feed (sales_notifications), so the notice
    // the employee sees when a request lands on them is written there.
    const emp = db.prepare("SELECT id, name_ar, name_en FROM sales_employees WHERE user_id = ? AND status = 'active'").get(employeeUserId);
    if (emp) {
      const req = db.prepare('SELECT reference FROM requests WHERE id = ?').get(requestId) || {};
      const ref = req.reference || requestId;
      db.prepare(`
        INSERT INTO sales_notifications (id, employee_id, title_ar, title_en, body_ar, body_en, target_url, is_read, is_deleted, is_demo, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?)
      `).run(
        newId('sntf'),
        emp.id,
        'طلب جديد مُسند إليك: ' + ref,
        'A request was assigned to you: ' + ref,
        'الطلب ' + ref + ' أصبح تحت مسؤوليتك' + (reason ? ' — ' + reason : '') + '.',
        'Request ' + ref + ' is now yours' + (reason ? ' — ' + reason : '') + '.',
        // The notice opens the request it is about. A notice that names a request
        // and leads nowhere is a dead end for the employee who has to work it.
        '/sales-request.html?id=' + encodeURIComponent(requestId),
        nowIso()
      );
    }
  } catch (_) { /* a notice must never fail the assignment */ }
  return db.prepare('SELECT * FROM lead_assignments WHERE id = ?').get(id);
}

function getAssignee(requestId) {
  return db.prepare(`
    SELECT a.*, u.name AS employee_name FROM lead_assignments a
    JOIN users u ON u.id = a.employee_user_id
    WHERE a.request_id = ? AND a.unassigned_at IS NULL ORDER BY a.assigned_at DESC LIMIT 1
  `).get(requestId) || null;
}

function setSla({ requestId, rule, startedAt = null, dueAt }) {
  const existing = db.prepare('SELECT * FROM request_sla WHERE request_id = ? AND rule = ?').get(requestId, rule);
  if (existing) {
    db.prepare('UPDATE request_sla SET due_at = ?, status = ? WHERE id = ?').run(dueAt, 'running', existing.id);
    return db.prepare('SELECT * FROM request_sla WHERE id = ?').get(existing.id);
  }
  const id = newId('sla');
  db.prepare(`
    INSERT INTO request_sla (id, request_id, rule, started_at, due_at, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'running', ?)
  `).run(id, requestId, rule, startedAt || nowIso(), dueAt, nowIso());
  return db.prepare('SELECT * FROM request_sla WHERE id = ?').get(id);
}

function getSla(requestId) {
  return db.prepare('SELECT * FROM request_sla WHERE request_id = ? ORDER BY created_at DESC').all(requestId);
}

function completeSla(requestId, rule) {
  db.prepare("UPDATE request_sla SET status = 'met', completed_at = ? WHERE request_id = ? AND rule = ? AND status = 'running'")
    .run(nowIso(), requestId, rule);
}

function logActivity({ requestId = null, opportunityId = null, employeeUserId, kind = 'note',
                       direction = 'outbound', durationSeconds = 0, outcome = null, notes = null, occurredAt = null }) {
  const id = newId('act');
  db.prepare(`
    INSERT INTO crm_activities (id, request_id, opportunity_id, employee_user_id, kind, direction,
                                duration_seconds, outcome, notes, occurred_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, requestId, opportunityId, employeeUserId, kind, direction, durationSeconds, outcome, notes,
         occurredAt || nowIso(), nowIso());
  return db.prepare('SELECT * FROM crm_activities WHERE id = ?').get(id);
}

function listActivities({ requestId = null, employeeUserId = null, limit = 100 } = {}) {
  let sql = 'SELECT * FROM crm_activities WHERE 1=1';
  const params = [];
  if (requestId) { sql += ' AND request_id = ?'; params.push(requestId); }
  if (employeeUserId) { sql += ' AND employee_user_id = ?'; params.push(employeeUserId); }
  sql += ' ORDER BY occurred_at DESC LIMIT ?';
  params.push(limit);
  return db.prepare(sql).all(...params);
}

function createOpportunity({ requestId, ownerUserId, stage = 'qualified', valuePiastres = null }) {
  const existing = db.prepare('SELECT * FROM opportunities WHERE request_id = ?').get(requestId);
  if (existing) return existing;
  const id = newId('opp');
  db.prepare(`
    INSERT INTO opportunities (id, request_id, owner_user_id, stage, value_piastres, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, requestId, ownerUserId, stage, valuePiastres, nowIso(), nowIso());
  return db.prepare('SELECT * FROM opportunities WHERE id = ?').get(id);
}

function getOpportunityForRequest(requestId) {
  return db.prepare('SELECT * FROM opportunities WHERE request_id = ?').get(requestId) || null;
}

module.exports = {
  requestReference, ensureLead, createRequest, getRequest, listRequests, updateRequest,
  assignRequest, autoAssign, pickAssignee, assignmentSettings, assignmentCandidates, saveAssignmentSetting, getAssignee, setSla, getSla, completeSla,
  logActivity, listActivities, createOpportunity, getOpportunityForRequest
};
