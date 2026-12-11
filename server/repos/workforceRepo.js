/**
 * MIQAT - WHO IS ACTUALLY WORKING THE REQUESTS
 *
 * The workforce board asks four questions and this answers them from the
 * tables that hold the answer: who is on the sales desk, who has a live
 * session right now, how many requests each person is carrying, and how their
 * request clocks are going. Nothing here is estimated.
 */
const { db } = require('../database');
const sla = require('./slaRepo');

const ONLINE_WINDOW_MINUTES = 15;

// A few of these tables are created by the sales repository on boot, so a bare
// require (a script, a probe) can reach this module before they exist. A board
// that cannot read one table shows zero for that line rather than throwing.
function safe(fn, fallback) {
  try { return fn(); } catch (_) { return fallback; }
}

function activeEmployees() {
  return db.prepare(`
    SELECT se.id AS employee_id, se.user_id, se.name_ar, se.name_en, se.status AS employee_status,
           se.daily_target, u.status AS user_status, u.phone, u.email
    FROM sales_employees se JOIN users u ON u.id = se.user_id
    WHERE se.status = 'active'
    ORDER BY se.name_ar
  `).all();
}

function onlineUserIds() {
  const cutoff = new Date(Date.now() - ONLINE_WINDOW_MINUTES * 60000).toISOString();
  const rows = db.prepare('SELECT DISTINCT user_id FROM sessions WHERE last_seen_at >= ? AND expires_at > ?')
    .all(cutoff, Date.now());
  return new Set(rows.map((r) => r.user_id));
}

function openAssignments() {
  const map = {};
  for (const row of db.prepare(`
    SELECT employee_user_id, count(*) open_count, max(assigned_at) last_assigned_at
    FROM lead_assignments WHERE unassigned_at IS NULL GROUP BY employee_user_id
  `).all()) {
    map[row.employee_user_id] = { open: row.open_count, last_assigned_at: row.last_assigned_at };
  }
  return map;
}

function assignedToday() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const map = {};
  for (const row of db.prepare(`
    SELECT employee_user_id, count(*) c FROM lead_assignments WHERE assigned_at >= ? GROUP BY employee_user_id
  `).all(start.toISOString())) {
    map[row.employee_user_id] = row.c;
  }
  return map;
}

/**
 * The clocks of the requests each person is carrying right now.
 *
 * The clock itself lives in request_sla: it is created there, paused there and
 * closed there as met or breached, and the requests overview and the SLA board
 * both count it from that table. This board used to count only the clocks whose
 * request happened to be assigned to somebody, so a request waiting unassigned
 * with a late clock was on the clock card and missing here, and the two cards on
 * the same screen disagreed. Now every clock is counted, and the ones with no
 * owner are held in their own bucket so the split is visible instead of lost.
 */
function clocksByEmployee() {
  const map = {};
  const unassigned = { running: 0, overdue: 0, met: 0, breached: 0 };
  const rows = db.prepare(`
    SELECT a.employee_user_id, s.rule, s.status, s.due_at
    FROM request_sla s
    LEFT JOIN lead_assignments a ON a.request_id = s.request_id AND a.unassigned_at IS NULL
  `).all();
  const now = Date.now();
  for (const row of rows) {
    const bucket = row.employee_user_id
      ? (map[row.employee_user_id] || (map[row.employee_user_id] = { running: 0, overdue: 0, met: 0, breached: 0 }))
      : unassigned;
    if (row.status === 'met') bucket.met++;
    else if (row.status === 'breached') bucket.breached++;
    else if (row.status === 'running' || row.status === 'paused') {
      bucket.running++;
      if (Date.parse(row.due_at) < now) bucket.overdue++;
    }
  }
  return { map, unassigned };
}

function followups() {
  const map = {};
  const now = new Date().toISOString();
  for (const row of db.prepare(`
    SELECT employee_user_id,
           count(*) open_count,
           sum(CASE WHEN due_at < ? THEN 1 ELSE 0 END) overdue
    FROM crm_followups WHERE status IN ('pending','overdue') GROUP BY employee_user_id
  `).all(now)) {
    map[row.employee_user_id] = { open: row.open_count, overdue: row.overdue || 0 };
  }
  return map;
}

function activityToday() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const map = {};
  for (const row of db.prepare(`
    SELECT employee_user_id,
           sum(CASE WHEN kind = 'call' THEN 1 ELSE 0 END) calls,
           coalesce(sum(duration_seconds), 0) seconds
    FROM crm_activities WHERE occurred_at >= ? GROUP BY employee_user_id
  `).all(start.toISOString())) {
    map[row.employee_user_id] = { calls: row.calls || 0, minutes: Math.round((row.seconds || 0) / 60) };
  }
  return map;
}

/** Bookings and signed contracts credited to whoever holds the request. */
function sales() {
  const map = {};
  for (const row of db.prepare(`
    SELECT a.employee_user_id,
           count(DISTINCT b.id) bookings,
           count(DISTINCT CASE WHEN c.status = 'signed' THEN c.id END) contracts
    FROM bookings b
    JOIN lead_assignments a ON a.request_id = b.request_id
    LEFT JOIN contracts c ON c.booking_id = b.id
    GROUP BY a.employee_user_id
  `).all()) {
    map[row.employee_user_id] = { bookings: row.bookings || 0, contracts: row.contracts || 0 };
  }
  return map;
}

function assignedRequests() {
  const map = {};
  for (const row of db.prepare('SELECT employee_user_id, count(DISTINCT request_id) c FROM lead_assignments GROUP BY employee_user_id').all()) {
    map[row.employee_user_id] = row.c;
  }
  return map;
}

/** How many of the follow-ups this person finished were finished on time. */
function followupPunctuality() {
  const map = {};
  for (const row of db.prepare(`
    SELECT employee_user_id, count(*) done,
           sum(CASE WHEN completed_at IS NOT NULL AND completed_at <= due_at THEN 1 ELSE 0 END) on_time
    FROM crm_followups WHERE status = 'completed' GROUP BY employee_user_id
  `).all()) {
    map[row.employee_user_id] = row.done ? Math.round((row.on_time / row.done) * 1000) / 10 : null;
  }
  return map;
}

/** The average first answer, measured on the same Cairo working clock as the SLA. */
function firstResponseMinutes() {
  const rows = db.prepare(`
    SELECT a.employee_user_id, s.started_at, s.completed_at
    FROM request_sla s JOIN lead_assignments a ON a.request_id = s.request_id
    WHERE s.rule = 'first_response_2h' AND s.completed_at IS NOT NULL
  `).all();
  const sums = {};
  for (const row of rows) {
    const minutes = sla.workingMinutesBetween(Date.parse(row.started_at), Date.parse(row.completed_at));
    const bucket = sums[row.employee_user_id] || (sums[row.employee_user_id] = { total: 0, count: 0 });
    bucket.total += minutes;
    bucket.count++;
  }
  const map = {};
  for (const id of Object.keys(sums)) map[id] = Math.round(sums[id].total / sums[id].count);
  return map;
}

/**
 * The accounts desk. The money the team is responsible for is spread over
 * tasks, payments waiting for confirmation, reconciliation cases and approvals,
 * so the desk card reads those four tables rather than a prototype list.
 */
function accountsDesk() {
  const nowIso = new Date().toISOString();
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const startIso = start.toISOString();
  const cutoff = new Date(Date.now() - ONLINE_WINDOW_MINUTES * 60000).toISOString();
  const openTask = "status NOT IN ('completed','cancelled')";

  const staff = db.prepare("SELECT id FROM users WHERE role IN ('accounts_employee','accountant') AND status = 'active'").all();
  const online = db.prepare(`SELECT DISTINCT user_id FROM sessions WHERE last_seen_at >= ? AND expires_at > ?`).all(cutoff, Date.now());
  const onlineSet = new Set(online.map((r) => r.user_id));

  const tasksOpen = db.prepare(`SELECT count(*) c FROM tasks WHERE department = 'accounts' AND ${openTask}`).get().c;
  const tasksOverdue = db.prepare(`SELECT count(*) c FROM tasks WHERE department = 'accounts' AND ${openTask} AND due_at IS NOT NULL AND due_at < ?`).get(nowIso).c;
  const paymentsPending = db.prepare("SELECT count(*) c FROM payments WHERE status IN ('initiated','pending')").get().c;
  const reconciliationOpen = db.prepare("SELECT count(*) c FROM reconciliation_cases WHERE status IN ('open','investigating')").get().c;
  const approvalsPending = db.prepare("SELECT count(*) c FROM approvals WHERE status = 'pending'").get().c;
  const decided = db.prepare("SELECT status, count(*) c FROM approvals WHERE decided_at >= ? GROUP BY status").all(startIso);
  const approvedToday = (decided.find((d) => d.status === 'approved') || {}).c || 0;
  const rejectedToday = (decided.find((d) => d.status === 'rejected') || {}).c || 0;
  const paidToday = db.prepare("SELECT count(*) c, coalesce(sum(amount_piastres),0) total FROM payments WHERE status = 'paid' AND paid_at >= ?").get(startIso);
  const confirmMinutes = db.prepare(`
    SELECT avg((julianday(paid_at) - julianday(created_at)) * 24 * 60) m
    FROM payments WHERE status = 'paid' AND paid_at IS NOT NULL AND paid_at >= ?
  `).get(startIso).m;
  const operationsToday = db.prepare(`
    SELECT count(*) c FROM crm_activities WHERE occurred_at >= ?
      AND employee_user_id IN (SELECT id FROM users WHERE role IN ('accounts_employee','accountant'))
  `).get(startIso).c;

  // Today's shift, in Cairo.
  const now = new Date();
  const dow = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short' }).format(now) === 'Sun' ? 0
    : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short' }).format(now)) + 1);
  const hours = db.prepare('SELECT open_time, close_time, is_working_day FROM working_hours WHERE day_of_week = ?').get(dow);

  return {
    online_staff: staff.filter((u) => onlineSet.has(u.id)).length,
    staff_total: staff.length,
    shift_window: hours && hours.is_working_day ? hours.open_time + ' – ' + hours.close_time : '—',
    tasks_open: tasksOpen,
    tasks_overdue: tasksOverdue,
    payments_pending: paymentsPending,
    payments_paid_today: paidToday.c,
    payments_paid_today_piastres: paidToday.total,
    reconciliation_open: reconciliationOpen,
    approvals_pending: approvalsPending,
    approved_today: approvedToday,
    rejected_today: rejectedToday,
    avg_confirmation_minutes: confirmMinutes == null ? null : Math.round(confirmMinutes),
    operations_today: operationsToday
  };
}

/** The board. */
function snapshot() {
  const online = safe(onlineUserIds, new Set());
  const open = safe(openAssignments, {});
  const today = safe(assignedToday, {});
  const clocksRaw = safe(clocksByEmployee, { map: {}, unassigned: { running: 0, overdue: 0, met: 0, breached: 0 } });
  const clocks = clocksRaw.map || {};
  const unassignedClocks = clocksRaw.unassigned || { running: 0, overdue: 0, met: 0, breached: 0 };
  const follow = safe(followups, {});
  const activity = safe(activityToday, {});
  const sold = safe(sales, {});
  const assigned = safe(assignedRequests, {});
  const speed = safe(firstResponseMinutes, {});
  const punctual = safe(followupPunctuality, {});
  const employees = safe(activeEmployees, []).map((e) => {
    const c = clocks[e.user_id] || { running: 0, overdue: 0, met: 0, breached: 0 };
    return {
      employee_id: e.employee_id,
      user_id: e.user_id,
      name_ar: e.name_ar,
      name_en: e.name_en,
      is_online: online.has(e.user_id) ? 1 : 0,
      open_assignments: (open[e.user_id] && open[e.user_id].open) || 0,
      assigned_today: today[e.user_id] || 0,
      last_assigned_at: (open[e.user_id] && open[e.user_id].last_assigned_at) || null,
      clocks_running: c.running,
      clocks_overdue: c.overdue,
      clocks_met: c.met,
      clocks_breached: c.breached,
      daily_target: e.daily_target,
      followups_open: (follow[e.user_id] && follow[e.user_id].open) || 0,
      followups_overdue: (follow[e.user_id] && follow[e.user_id].overdue) || 0,
      calls_today: (activity[e.user_id] && activity[e.user_id].calls) || 0,
      worked_minutes_today: (activity[e.user_id] && activity[e.user_id].minutes) || 0,
      bookings: (sold[e.user_id] && sold[e.user_id].bookings) || 0,
      contracts_signed: (sold[e.user_id] && sold[e.user_id].contracts) || 0,
      requests_assigned_total: assigned[e.user_id] || 0,
      conversion_percent: assigned[e.user_id] ? Math.round((((sold[e.user_id] && sold[e.user_id].bookings) || 0) / assigned[e.user_id]) * 1000) / 10 : null,
      avg_first_response_minutes: speed[e.user_id] == null ? null : speed[e.user_id],
      followup_punctuality_percent: punctual[e.user_id] == null ? null : punctual[e.user_id]
    };
  });
  return {
    online_window_minutes: ONLINE_WINDOW_MINUTES,
    accounts: safe(accountsDesk, null),
    employees,
    totals: {
      employees: employees.length,
      online: employees.filter((e) => e.is_online).length,
      open_assignments: employees.reduce((s, e) => s + e.open_assignments, 0),
      assigned_today: employees.reduce((s, e) => s + e.assigned_today, 0),
      // The clock numbers the requests clock card shows: every running clock,
      // assigned or not, so the two cards on the control centre agree.
      clocks_running: employees.reduce((s, e) => s + e.clocks_running, 0) + unassignedClocks.running,
      clocks_overdue: employees.reduce((s, e) => s + e.clocks_overdue, 0) + unassignedClocks.overdue,
      clocks_breached: employees.reduce((s, e) => s + e.clocks_breached, 0) + unassignedClocks.breached,
      clocks_unassigned_running: unassignedClocks.running,
      clocks_unassigned_overdue: unassignedClocks.overdue,
      clocks_assigned_running: employees.reduce((s, e) => s + e.clocks_running, 0),
      clocks_assigned_overdue: employees.reduce((s, e) => s + e.clocks_overdue, 0),
      followups_overdue: employees.reduce((s, e) => s + e.followups_overdue, 0),
      // Every call logged today, not only the ones credited to a sales employee:
      // a call the admin logs from a request file is still a call in the table.
      calls_today: Object.keys(activity).reduce((s, k) => s + ((activity[k] && activity[k].calls) || 0), 0),
      bookings: employees.reduce((s, e) => s + e.bookings, 0),
      contracts_signed: employees.reduce((s, e) => s + e.contracts_signed, 0)
    }
  };
}

module.exports = { snapshot, ONLINE_WINDOW_MINUTES };
