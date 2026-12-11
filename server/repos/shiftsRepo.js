/**
 * SHIFTS
 *
 * The owner's model: two kinds, morning and evening. The employee starts his
 * own shift; it counts six continuous hours from that moment, with no break
 * subtracted, and there is no fixed start or end time to schedule.
 *
 * The rules around that, as he decided them:
 *   - nothing closes at six hours. Time past six hours keeps accruing as
 *     overtime hours. The administrator sees that overtime and may record a
 *     bonus decision on it. This is not payroll: a sales person has no fixed
 *     salary here, he earns commission on the customers who book and close.
 *   - an employee cannot start a shift kind that does not match the time of
 *     day. The boundary between morning and evening is one named value in
 *     app_settings (shift_kind_boundary_hour). Until it is set the rule is not
 *     active: the code never guesses a boundary.
 *   - a second shift in the same day is refused, unless the administrator has
 *     approved an exception for that employee and that day.
 */
const crypto = require('crypto');
const { db, nowIso } = require('../database');

const SHIFT_SECONDS = 6 * 3600;
const KIND_AR = { morning: 'صباحي', evening: 'مسائي' };

function fail(code, message, status) {
  const err = new Error(message || code);
  err.code = code;
  err.status = status || 400;
  return err;
}

function audit(actor, action, entityType, entityId, payload, reason) {
  db.prepare(`
    INSERT INTO audit_log (id, actor_user_id, actor_role, action, entity_type, entity_id, after_json, reason, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('aud_' + crypto.randomBytes(8).toString('hex'), (actor && actor.id) || null, (actor && actor.role) || null,
    action, entityType, entityId || null, payload ? JSON.stringify(payload) : null, reason || null, nowIso());
}

function cairoDayRange(now = new Date()) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const tz = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', timeZoneName: 'longOffset' }).format(now);
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(tz);
  const offMin = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  const startMs = Date.parse(day + 'T00:00:00Z') - offMin * 60000;
  return { day, startIso: new Date(startMs).toISOString(), endIso: new Date(startMs + 86400000).toISOString() };
}

function cairoHour(now = new Date()) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false }).format(now));
}

// --- the window each shift kind belongs to ---------------------------------
//
// The owner's words: the morning shift runs from 06:00 to 18:00, and the
// evening shift covers the rest (18:00 to 06:00). The morning window is one
// named value in app_settings; everything outside it is evening. Nothing here
// guesses a window, and a window may cross midnight.

const WINDOW_KEY = 'shift_morning_window';

function parseClock(text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(text || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function formatClock(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

/** The morning window, or null when it is not set. */
function getWindow() {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(WINDOW_KEY);
  if (!row || !row.value) return null;
  const parts = String(row.value).split('-');
  if (parts.length !== 2) return null;
  const start = parseClock(parts[0]);
  const end = parseClock(parts[1]);
  if (start === null || end === null || start === end) return null;
  return { start_min: start, end_min: end, from: formatClock(start), to: formatClock(end), wraps: end < start };
}

function setWindow(input, actor) {
  const from = String((input && (input.morningFrom || input.from)) || '').trim();
  const to = String((input && (input.morningTo || input.to)) || '').trim();
  if (!from && !to) {
    db.prepare('UPDATE app_settings SET value = ?, updated_at = ? WHERE key = ?').run('', nowIso(), WINDOW_KEY);
    audit(actor, 'settings.shift_window', 'app_settings', WINDOW_KEY, { morning_window: null }, 'the shift window was cleared, so the rule is not active');
    return { window: null, active: false };
  }
  const start = parseClock(from);
  const end = parseClock(to);
  if (start === null || end === null) {
    throw fail('INVALID_WINDOW', 'الوقت لازم يكون بالشكل HH:MM، مثال 06:00');
  }
  if (start === end) throw fail('INVALID_WINDOW', 'بداية الشيفت الصباحي ونهايته مش ممكن يكونوا نفس الوقت');
  const value = formatClock(start) + '-' + formatClock(end);
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(WINDOW_KEY, value, nowIso());
  audit(actor, 'settings.shift_window', 'app_settings', WINDOW_KEY, { morning_window: value }, 'the shift window was set');
  return { window: value, active: true };
}

/** Minutes since midnight in Cairo. */
function cairoMinuteOfDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
  const m = /^(\d{2}):(\d{2})$/.exec(parts);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

/** Which kind a moment belongs to, once the window is set. */
function kindForMinute(minute, window) {
  const win = window === undefined ? getWindow() : window;
  if (!win) return null;
  const inside = win.wraps
    ? (minute >= win.start_min || minute < win.end_min)
    : (minute >= win.start_min && minute < win.end_min);
  return inside ? 'morning' : 'evening';
}

function rules() {
  const win = getWindow();
  if (!win) {
    return {
      active: false, morning_from: null, morning_to: null,
      evening_from: null, evening_to: null,
      note_ar: 'نافذة الشيفت الصباحي لسه مش متحددة، فقاعدة مطابقة نوع الشيفت للوقت مش مفعّلة.'
    };
  }
  return {
    active: true,
    morning_from: win.from,
    morning_to: win.to,
    evening_from: win.to,
    evening_to: win.from,
    wraps: win.wraps,
    note_ar: 'الشيفت الصباحي من ' + win.from + ' لـ ' + win.to + '، وأي وقت تاني شيفت مسائي.'
  };
}

// --- the second shift of the day --------------------------------------------

// A session that the idle timeout cut off is not a second shift: the owner's
// answer is that starting again after being cut off is the same day's work, so
// it needs no exception. Only a shift that ended on purpose counts against the
// one-shift-a-day rule.
function sessionsForDay(employeeId, range) {
  return db.prepare(
    `SELECT count(*) AS c FROM sales_work_sessions
      WHERE employee_id = ? AND started_at >= ? AND started_at < ?
        AND COALESCE(end_reason, '') <> 'offline_timeout'`
  ).get(employeeId, range.startIso, range.endIso).c;
}

function activeException(employeeId, workDate) {
  return db.prepare(`
    SELECT x.id, x.employee_id, x.work_date, x.reason, x.granted_at, x.revoked_at,
           COALESCE(u.name, u.name_en, x.granted_by_user_id) AS granted_by_name
      FROM shift_exceptions x
      LEFT JOIN users u ON u.id = x.granted_by_user_id
     WHERE x.employee_id = ? AND x.work_date = ? AND x.revoked_at IS NULL
     ORDER BY x.granted_at DESC LIMIT 1
  `).get(employeeId, workDate);
}

function listExceptions(workDate, limit = 100) {
  const day = workDate || cairoDayRange().day;
  return db.prepare(`
    SELECT x.id, x.employee_id, x.work_date, x.reason, x.granted_at, x.revoked_at,
           COALESCE(se.name_ar, se.name_en, x.employee_id) AS employee_name,
           COALESCE(u.name, u.name_en, x.granted_by_user_id) AS granted_by_name
      FROM shift_exceptions x
      LEFT JOIN sales_employees se ON se.id = x.employee_id
      LEFT JOIN users u ON u.id = x.granted_by_user_id
     WHERE x.work_date = ?
     ORDER BY x.granted_at DESC
     LIMIT ?
  `).all(day, limit);
}

function grantException(input, actor) {
  const employeeId = String((input && input.employeeId) || '');
  const employee = employeeId ? db.prepare('SELECT id, name_ar FROM sales_employees WHERE id = ?').get(employeeId) : null;
  if (!employee) throw fail('EMPLOYEE_NOT_FOUND', 'الموظف غير موجود', 404);
  const workDate = String((input && input.workDate) || cairoDayRange().day);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate)) throw fail('INVALID_DATE', 'التاريخ لازم يكون بالشكل YYYY-MM-DD');
  const existing = activeException(employeeId, workDate);
  if (existing) throw fail('EXCEPTION_ALREADY_ACTIVE', 'فيه استثناء سارٍ بالفعل للموظف في اليوم ده', 409);
  const id = 'shexc_' + Date.now().toString(36) + '_' + crypto.randomBytes(3).toString('hex');
  const reason = (input && input.reason) ? String(input.reason).slice(0, 300) : null;
  db.prepare(`
    INSERT INTO shift_exceptions (id, employee_id, work_date, reason, granted_by_user_id, granted_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, employeeId, workDate, reason, (actor && actor.id) || null, nowIso());
  audit(actor, 'shift.exception.grant', 'shift_exception', id,
    { employee_id: employeeId, work_date: workDate, reason: reason }, 'a second shift in the same day was approved');
  return db.prepare('SELECT * FROM shift_exceptions WHERE id = ?').get(id);
}

function revokeException(id, actor) {
  const row = db.prepare('SELECT * FROM shift_exceptions WHERE id = ?').get(String(id || ''));
  if (!row) throw fail('EXCEPTION_NOT_FOUND', 'الاستثناء غير موجود', 404);
  if (row.revoked_at) throw fail('EXCEPTION_ALREADY_REVOKED', 'الاستثناء ملغي بالفعل', 409);
  db.prepare('UPDATE shift_exceptions SET revoked_at = ?, revoked_by_user_id = ? WHERE id = ?')
    .run(nowIso(), (actor && actor.id) || null, row.id);
  audit(actor, 'shift.exception.revoke', 'shift_exception', row.id,
    { employee_id: row.employee_id, work_date: row.work_date }, 'the exception was revoked');
  return db.prepare('SELECT * FROM shift_exceptions WHERE id = ?').get(row.id);
}

/**
 * Everything a shift start must respect. Called by the sales repository before
 * it writes a session, so the rule holds at the API, not only on a page.
 */
function checkStartAllowed(employeeId, kind, now = new Date()) {
  const range = cairoDayRange(now);
  const exception = activeException(employeeId, range.day);
  const sameDay = sessionsForDay(employeeId, range);
  if (sameDay > 0 && !exception) {
    throw fail('SHIFT_ALREADY_STARTED_TODAY',
      'مسموش تبدأ شيفت تاني في نفس اليوم من غير موافقة الأدمن. اطلب استثناء لليوم ده.', 409);
  }
  const win = getWindow();
  let expected = null;
  if (win) {
    expected = kindForMinute(cairoMinuteOfDay(now), win);
    if (kind !== expected) {
      const err = fail('SHIFT_KIND_TIME_MISMATCH',
        'الشيفت الصباحي من ' + win.from + ' لـ ' + win.to + '، وأي وقت تاني شيفت مسائي. الوقت الحالي مش في نافذة الشيفت اللي اخترته.', 409);
      err.expected = expected;
      err.window = win;
      throw err;
    }
  }
  return { exception: exception || null, same_day_sessions: sameDay, window: win, expected_kind: expected };
}

/** Record that a shift was started on an approved exception, in the audit trail. */
function noteExceptionUsed(sessionId, employeeId, exception, actor) {
  audit(actor, 'shift.start.under_exception', 'sales_work_session', sessionId,
    { employee_id: employeeId, exception_id: exception && exception.id, work_date: exception && exception.work_date },
    'a second shift in the same day was started on an approved exception');
}

// --- overtime and the bonus decision on it ----------------------------------

function overtimeSeconds(session, now = new Date()) {
  const startedMs = Date.parse(session.started_at);
  const target = session.target_seconds || SHIFT_SECONDS;
  const endMs = session.ended_at ? Date.parse(session.ended_at) : now.getTime();
  const elapsed = Math.max(0, Math.floor((endMs - startedMs) / 1000));
  return { elapsed, overtime: Math.max(0, elapsed - target) };
}

function recordBonus(input, actor) {
  const sessionId = String((input && input.sessionId) || '');
  const session = sessionId ? db.prepare('SELECT * FROM sales_work_sessions WHERE id = ?').get(sessionId) : null;
  if (!session) throw fail('SESSION_NOT_FOUND', 'الشيفت غير موجود', 404);
  const { overtime } = overtimeSeconds(session);
  if (overtime <= 0) throw fail('NO_OVERTIME', 'الشيفت ده مفيش فيه وقت إضافي يتقيّم', 400);
  const amount = Number(input && input.amountPiastres);
  if (!Number.isInteger(amount) || amount <= 0) throw fail('INVALID_AMOUNT', 'المبلغ لازم يكون رقماً صحيحاً أكبر من صفر', 400);
  const note = (input && input.note) ? String(input.note).slice(0, 300) : null;
  const id = 'shbon_' + Date.now().toString(36) + '_' + crypto.randomBytes(3).toString('hex');
  db.prepare(`
    INSERT INTO shift_bonuses (id, work_session_id, employee_id, overtime_seconds, amount_piastres, note, decided_by_user_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, session.id, session.employee_id, overtime, amount, note, (actor && actor.id) || null, nowIso());
  audit(actor, 'shift.bonus', 'sales_work_session', session.id,
    { employee_id: session.employee_id, overtime_seconds: overtime, amount_piastres: amount, note: note },
    'a bonus decision was recorded on the overtime hours of this shift');
  return db.prepare('SELECT * FROM shift_bonuses WHERE id = ?').get(id);
}

// --- who is working today ---------------------------------------------------

// `dayAt` picks which Cairo day to list; `now` is still the moment the elapsed
// time and the overtime are measured at, so a past day reports the hours that
// were actually worked rather than the hours up to noon of that day.
function today(now = new Date(), dayAt = null) {
  const range = cairoDayRange(dayAt || now);
  const rows = db.prepare(`
    SELECT w.id, w.employee_id, w.shift_type, w.target_seconds, w.worked_seconds, w.status,
           w.started_at, w.ended_at, w.end_reason,
           COALESCE(e.name_ar, u.name, w.employee_id) AS employee_name,
           COALESCE(e.name_en, u.name_en) AS employee_name_en
    FROM sales_work_sessions w
    LEFT JOIN sales_employees e ON e.id = w.employee_id
    LEFT JOIN users u ON u.id = e.user_id
    WHERE w.started_at >= ? AND w.started_at < ?
    ORDER BY w.started_at DESC
  `).all(range.startIso, range.endIso);

  const bonuses = db.prepare(`
    SELECT work_session_id, SUM(amount_piastres) AS total, COUNT(*) AS decisions
      FROM shift_bonuses GROUP BY work_session_id
  `).all();
  const bonusBy = {};
  for (const b of bonuses) bonusBy[b.work_session_id] = b;

  const sessions = rows.map((r) => {
    const { elapsed, overtime } = overtimeSeconds(r, now);
    const target = r.target_seconds || SHIFT_SECONDS;
    const running = r.status !== 'ended';
    const bonus = bonusBy[r.id] || null;
    return Object.assign({}, r, {
      shift_kind: r.shift_type,
      shift_seconds: target,
      elapsed_seconds: Math.min(elapsed, target),
      remaining_seconds: Math.max(0, target - elapsed),
      is_running: running,
      six_hours_done: elapsed >= target,
      overtime_seconds: overtime,
      overtime_hours: Math.floor(overtime / 3600),
      overtime_remainder_minutes: Math.floor((overtime % 3600) / 60),
      bonus_total_piastres: bonus ? bonus.total : 0,
      bonus_decisions: bonus ? bonus.decisions : 0
    });
  });

  const exceptions = listExceptions(range.day);

  return {
    day: range.day,
    sessions,
    exceptions,
    rules: rules(),
    summary: {
      sessions: sessions.length,
      running: sessions.filter((s) => s.is_running).length,
      morning: sessions.filter((s) => s.shift_kind === 'morning').length,
      evening: sessions.filter((s) => s.shift_kind === 'evening').length,
      employees: new Set(sessions.map((s) => s.employee_id)).size,
      overtime_seconds: sessions.reduce((sum, s) => sum + s.overtime_seconds, 0),
      bonus_piastres: sessions.reduce((sum, s) => sum + s.bonus_total_piastres, 0)
    }
  };
}

module.exports = {
  today, cairoDayRange, cairoHour, cairoMinuteOfDay, KIND_AR, SHIFT_SECONDS, WINDOW_KEY,
  rules, getWindow, setWindow, kindForMinute, parseClock, formatClock,
  sessionsForDay, activeException, listExceptions, grantException, revokeException,
  checkStartAllowed, noteExceptionUsed, overtimeSeconds, recordBonus
};
