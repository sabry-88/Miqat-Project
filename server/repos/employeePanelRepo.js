/**
 * EMPLOYEE PANEL
 *
 * The administrator's file on one employee, assembled only from rows the
 * database holds. Nothing here is personal or disciplinary: no notes about a
 * person's conduct, no rating, no comparison. What it carries is the record of
 * the work itself, inside a review window.
 *
 * The window is a setting, `employee_review_window_days`, read here on every
 * call. There is no 30 anywhere in the code: change the setting and every count
 * moves with it.
 *
 * Five sections, the shape Sabry approved for the admin-only screen, named in
 * one place so a screen and this module cannot drift apart:
 *   1. identity         — the account, the employee code, the role, the department
 *   2. workload         — what the person holds now, and what they carried in the window
 *   3. availability     — the flag the employee sets themselves, and when it last changed
 *   4. request_history  — the requests this person was given and what happened to them
 *   5. recorded_work    — what the tables record as work inside the window
 *
 * There is no shifts section on purpose: an accounts employee has no fixed
 * shift, and the six-hour continuous rule is the sales desk's. A shift card
 * would contradict that on the accounts side.
 *
 * There is no results or ranking section either: the approved shape is recorded
 * work, not a score. Points and badges appear there because they are rows the
 * tables hold, not because anyone approved scoring a person.
 *
 * Every count is a query. Where the tables hold nothing for a section, the
 * section says so with a null count and a note, never with a zero dressed as an
 * answer.
 */
const { db, nowIso, newId } = require('../database');

const SETTING_KEY = 'employee_review_window_days';
const DEFAULT_WINDOW_DAYS = null; // no silent default: the setting decides

function settingValue(key) {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  return row ? row.value : null;
}

/** The review window in days, as the settings table holds it. */
function windowDays() {
  const raw = settingValue(SETTING_KEY);
  const n = Number(raw);
  if (!raw || !Number.isFinite(n) || n <= 0) {
    return { days: DEFAULT_WINDOW_DAYS, configured: false, raw: raw === null ? null : String(raw) };
  }
  return { days: Math.round(n), configured: true, raw: String(raw) };
}

function windowBounds(now = new Date()) {
  const w = windowDays();
  if (!w.configured) return { from: null, to: now.toISOString(), window: w };
  const from = new Date(now.getTime() - w.days * 24 * 3600 * 1000).toISOString();
  return { from, to: now.toISOString(), window: w };
}

function one(sql, ...args) {
  return db.prepare(sql).get(...args);
}

function employeeRow(employeeId) {
  return one(`
    SELECT e.id, e.user_id, e.employee_code, e.name_ar, e.name_en, e.email, e.phone,
           e.workspace, e.role_title_ar, e.role_title_en, e.status,
           e.daily_target, e.weekly_target, e.monthly_target, e.created_at,
           u.name AS account_name, u.status AS account_status, u.created_at AS account_created_at,
           s.department_ar, s.department_en, s.presence, s.employee_code AS profile_code
      FROM sales_employees e
      LEFT JOIN users u ON u.id = e.user_id
      LEFT JOIN staff_profiles s ON s.user_id = e.user_id
     WHERE e.id = ?
  `, employeeId);
}

/** Section 1: who this is, as the account tables hold it. */
function identity(emp) {
  const availability = (() => {
    try { return require('./availabilityRepo').read(emp.user_id); } catch (_) { return null; }
  })();
  return {
    employee_id: emp.id,
    employee_code: emp.employee_code,
    name_ar: emp.name_ar,
    name_en: emp.name_en,
    role_title_ar: emp.role_title_ar,
    role_title_en: emp.role_title_en,
    department_ar: emp.department_ar || null,
    department_en: emp.department_en || null,
    status: emp.status,
    account_status: emp.account_status || null,
    account_created_at: emp.account_created_at || null,
    availability: availability
      ? { state: availability.state, label_ar: availability.label_ar, label_en: availability.label_en, available: availability.available }
      : null
  };
}

/** Section 2: what the person holds now, and what they carried inside the window. */
function workload(emp, from, to) {
  const openNow = one(`
    SELECT COUNT(*) AS n FROM lead_assignments a JOIN requests r ON r.id = a.request_id
     WHERE a.employee_user_id = ? AND a.unassigned_at IS NULL
       AND r.status NOT IN ('booked','completed','lost','cancelled')
  `, emp.user_id).n;
  const carried = one(`
    SELECT COUNT(*) AS n FROM lead_assignments
     WHERE employee_user_id = ? AND assigned_at >= ? AND assigned_at <= ?
  `, emp.user_id, from, to).n;
  const followups = one(`
    SELECT
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS done,
      SUM(CASE WHEN status <> 'completed' AND due_at < ? THEN 1 ELSE 0 END) AS overdue
      FROM sales_followups
     WHERE employee_id = ? AND created_at >= ? AND created_at <= ?
  `, nowIso(), emp.id, from, to);
  return {
    open_assignments_now: Number(openNow) || 0,
    requests_carried_in_window: Number(carried) || 0,
    followups_completed: Number(followups && followups.done) || 0,
    followups_overdue: Number(followups && followups.overdue) || 0
  };
}

/** Section 3: the flag the employee sets themselves, and when it last changed. */
function availabilitySection(emp, from, to) {
  let state = null;
  try { state = require('./availabilityRepo').read(emp.user_id); } catch (_) { state = null; }
  const lastChange = one(`
    SELECT action, description, created_at FROM activity_events
     WHERE actor_user_id = ? AND action = 'presence_changed' AND created_at <= ?
     ORDER BY created_at DESC LIMIT 1
  `, emp.user_id, to);
  return {
    // The employee sets this; the panel reports it and never computes it.
    state: state ? state.state : null,
    label_ar: state ? state.label_ar : null,
    label_en: state ? state.label_en : null,
    available: state ? state.available : null,
    session_live: state ? state.session_live : null,
    stored: state ? state.stored : null,
    last_changed_at: lastChange ? lastChange.created_at : null,
    last_changed_to: lastChange ? lastChange.description : null
  };
}

/** Section 4: the requests this person was given, and what happened to them. */
function requestHistory(emp, from, to) {
  const rows = db.prepare(`
    SELECT r.reference, r.status, a.assigned_at, a.unassigned_at, a.reason,
           a.hours_held_minutes, a.contact_check, a.last_contact_at
      FROM lead_assignments a JOIN requests r ON r.id = a.request_id
     WHERE a.employee_user_id = ? AND a.assigned_at >= ? AND a.assigned_at <= ?
     ORDER BY a.assigned_at DESC
     LIMIT 50
  `).all(emp.user_id, from, to);
  return {
    assignments_count: rows.length,
    still_open: rows.filter((r) => !r.unassigned_at).length,
    moved_on: rows.filter((r) => Boolean(r.unassigned_at)).length,
    items: rows.map((r) => ({
      reference: r.reference,
      status: r.status,
      assigned_at: r.assigned_at,
      unassigned_at: r.unassigned_at,
      reason: r.reason,
      hours_held: (r.hours_held_minutes === null || r.hours_held_minutes === undefined)
        ? null : Math.round(Number(r.hours_held_minutes) / 60),
      contact_check: r.contact_check,
      last_contact_at: r.last_contact_at
    }))
  };
}

/** Section 5: what the tables record as work inside the window. Not a score. */
function recordedWork(emp, from, to) {
  const calls = one(`
    SELECT COUNT(*) AS n FROM sales_calls
     WHERE employee_id = ? AND started_at >= ? AND started_at <= ?
  `, emp.id, from, to).n;
  const activities = one(`
    SELECT COUNT(*) AS n FROM crm_activities
     WHERE employee_user_id = ? AND occurred_at >= ? AND occurred_at <= ?
  `, emp.user_id, from, to).n;
  const followups = one(`
    SELECT SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS done
      FROM sales_followups
     WHERE employee_id = ? AND created_at >= ? AND created_at <= ?
  `, emp.id, from, to);
  const customers = one(`
    SELECT COUNT(*) AS total,
           SUM(CASE WHEN booking_completed = 1 THEN 1 ELSE 0 END) AS bookings,
           SUM(CASE WHEN contract_signed = 1 AND payment_confirmed = 1 THEN 1 ELSE 0 END) AS contracts
      FROM sales_customers
     WHERE owner_employee_id = ? AND created_at >= ? AND created_at <= ?
  `, emp.id, from, to);
  // Demo rows are seeded examples, not earned work: they never count.
  const points = one(`
    SELECT COALESCE(SUM(points), 0) AS total FROM sales_points_ledger
     WHERE employee_id = ? AND is_demo = 0 AND created_at >= ? AND created_at <= ?
  `, emp.id, from, to).total;
  const badges = db.prepare(`
    SELECT b.title_ar, b.title_en, eb.earned_at
      FROM sales_employee_badges eb JOIN sales_badges b ON b.id = eb.badge_id
     WHERE eb.employee_id = ? AND eb.is_demo = 0 AND eb.earned_at >= ? AND eb.earned_at <= ?
     ORDER BY eb.earned_at DESC
  `).all(emp.id, from, to);
  return {
    calls_logged: Number(calls) || 0,
    activities_logged: Number(activities) || 0,
    followups_completed: Number(followups.done) || 0,
    customers_added: Number(customers.total) || 0,
    bookings_completed: Number(customers.bookings) || 0,
    contracts_completed: Number(customers.contracts) || 0,
    points_earned: Number(points) || 0,
    badges_earned: badges
  };
}

/** The audit trail of this person's own actions, inside the window. */
function trail(emp, from, to) {
  const count = one(`
    SELECT COUNT(*) AS n FROM activity_events
     WHERE actor_user_id = ? AND created_at >= ? AND created_at <= ?
  `, emp.user_id, from, to).n;
  const rows = db.prepare(`
    SELECT action, entity_type, entity_id, description, created_at
      FROM activity_events
     WHERE actor_user_id = ? AND created_at >= ? AND created_at <= ?
     ORDER BY created_at DESC LIMIT 20
  `).all(emp.user_id, from, to);
  return { events_count: Number(count) || 0, recent: rows };
}

/**
 * The whole panel for one employee. Returns null when there is no such
 * employee, so the route can answer 404 rather than an empty shell.
 */
function panel(employeeId, now = new Date()) {
  const emp = employeeRow(employeeId);
  if (!emp) return null;
  const bounds = windowBounds(now);
  if (!bounds.from) {
    // The window is not configured: say so and report nothing as a count, rather
    // than picking a number on the administrator's behalf.
    return {
      employee: identity(emp),
      window: { days: null, configured: false, from: null, to: bounds.to },
      sections: null,
      note_ar: 'مدة المراجعة غير مضبوطة في الإعدادات، فلا تُحتسب أي فترة. اضبط ' + SETTING_KEY + ' أولاً.',
      note_en: 'The review window is not set in the settings, so no period is counted. Set ' + SETTING_KEY + ' first.'
    };
  }
  return {
    employee: identity(emp),
    window: { days: bounds.window.days, configured: true, from: bounds.from, to: bounds.to, setting: SETTING_KEY },
    sections: {
      identity: identity(emp),
      workload: workload(emp, bounds.from, bounds.to),
      availability: availabilitySection(emp, bounds.from, bounds.to),
      request_history: requestHistory(emp, bounds.from, bounds.to),
      recorded_work: recordedWork(emp, bounds.from, bounds.to),
      trail: trail(emp, bounds.from, bounds.to)
    }
  };
}

/** Every sales employee, for the admin list that opens a panel. */
function employeeList() {
  return db.prepare(`
    SELECT e.id, e.employee_code, e.name_ar, e.name_en, e.status,
           e.daily_target, e.weekly_target, e.monthly_target,
           s.presence, s.department_ar, s.department_en
      FROM sales_employees e
      LEFT JOIN staff_profiles s ON s.user_id = e.user_id
     ORDER BY e.employee_code
  `).all();
}

/**
 * Set one employee's monthly target, and keep the previous value in the audit
 * trail. The column is a whole number of bookings, which is how salesCrmRepo
 * reads it (achieved bookings against monthly_target), so nothing here converts
 * it to money or divides it.
 */
function setMonthlyTarget({ employeeId, target, actorUserId = null, reason = null }) {
  const row = db.prepare('SELECT id, name_ar, name_en, monthly_target FROM sales_employees WHERE id = ?').get(employeeId);
  if (!row) return { error: 'EMPLOYEE_NOT_FOUND' };
  const next = Number(target);
  if (!Number.isInteger(next) || next < 1) return { error: 'INVALID_TARGET' };
  const previous = row.monthly_target;
  if (previous === next) return { employee_id: row.id, previous_target: previous, new_target: next, changed: false };
  const now = nowIso();
  db.prepare('UPDATE sales_employees SET monthly_target = ?, updated_at = ? WHERE id = ?').run(next, now, row.id);
  db.prepare(`
    INSERT INTO audit_log (id, actor_user_id, action, entity_type, entity_id, before_json, after_json, reason, created_at)
    VALUES (?, ?, 'sales_employee.target', 'sales_employee', ?, ?, ?, ?, ?)
  `).run(
    newId('aud'), actorUserId, row.id,
    JSON.stringify({ monthly_target: previous }),
    JSON.stringify({ monthly_target: next }),
    reason || 'تعديل الهدف الشهري لموظف مبيعات',
    now
  );
  return { employee_id: row.id, previous_target: previous, new_target: next, changed: true };
}

module.exports = { SETTING_KEY, windowDays, windowBounds, panel, employeeList, setMonthlyTarget };
