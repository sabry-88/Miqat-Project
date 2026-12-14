/**
 * MIQAT - THE INTERNAL REQUEST CLOCK
 *
 * Every request gets two clocks the moment it is created, and both are counted
 * in Cairo working minutes, not in wall clock: a request that arrives at 14:00
 * on Thursday does not lose its evening, its Friday, or a holiday.
 *
 *   first_response_2h   the team answers the customer (app_settings.internal_request_sla_minutes, 120)
 *   reassignment_12h    an unclaimed request is handed on (app_settings.internal_reassignment_sla_minutes, 720)
 *
 * Working days and hours come from `working_hours` (per weekday), holidays from
 * `holidays`, and both are read at the moment the clock is computed so a change
 * in the settings panel moves the next clock, not the past ones.
 */
const { db, nowIso, newId } = require('../database');

const TZ = 'Africa/Cairo';
const RULES = {
  first_response_2h: { setting: 'internal_request_sla_minutes', minutes: 120 },
  reassignment_12h: { setting: 'internal_reassignment_sla_minutes', minutes: 720 }
};

function pad(n) { return String(n).padStart(2, '0'); }

/** The Cairo wall-clock reading of an instant. */
function tzParts(ms) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  });
  const p = {};
  for (const part of fmt.formatToParts(new Date(ms))) if (part.type !== 'literal') p[part.type] = part.value;
  return { y: +p.year, mo: +p.month, d: +p.day, h: (+p.hour) % 24, mi: +p.minute, s: +p.second };
}

function offsetMs(ms) {
  const p = tzParts(ms);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000;
}

/** A Cairo wall-clock reading turned back into a real instant. */
function toUtc(y, mo, d, h, mi) {
  const wall = Date.UTC(y, mo - 1, d, h, mi, 0);
  let guess = wall;
  for (let i = 0; i < 3; i++) guess = wall - offsetMs(guess);
  return guess;
}

function dayKey(p) { return p.y + '-' + pad(p.mo) + '-' + pad(p.d); }
function nextMidnight(p) { return toUtc(p.y, p.mo, p.d + 1, 0, 0); }
function hm(text) { const [h, m] = String(text || '09:00').split(':'); return { h: +h, mi: +m }; }

function rules() {
  const hours = {};
  for (const r of db.prepare('SELECT day_of_week, is_working_day, open_time, close_time FROM working_hours').all()) {
    hours[r.day_of_week] = r;
  }
  const holidays = new Set(db.prepare('SELECT holiday_date FROM holidays').all().map((r) => r.holiday_date));
  return { hours, holidays };
}

function settingMinutes(key, fallback) {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  const n = row ? Number(row.value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * Add working minutes to an instant and return the resulting instant.
 * Days that are not working days, and holidays, contribute nothing.
 */
function addWorkingMinutes(startMs, minutes, given) {
  const { hours, holidays } = given || rules();
  let remaining = Number(minutes) || 0;
  let cursor = startMs;
  for (let guard = 0; guard < 4000 && remaining > 0; guard++) {
    const p = tzParts(cursor);
    const dow = new Date(Date.UTC(p.y, p.mo - 1, p.d)).getUTCDay();
    const day = hours[dow];
    if (!day || !day.is_working_day || holidays.has(dayKey(p))) { cursor = nextMidnight(p); continue; }
    const open = hm(day.open_time), close = hm(day.close_time);
    const openMs = toUtc(p.y, p.mo, p.d, open.h, open.mi);
    const closeMs = toUtc(p.y, p.mo, p.d, close.h, close.mi);
    if (cursor < openMs) cursor = openMs;
    if (cursor >= closeMs) { cursor = nextMidnight(p); continue; }
    const available = (closeMs - cursor) / 60000;
    if (available >= remaining) return cursor + remaining * 60000;
    remaining -= available;
    cursor = nextMidnight(p);
  }
  return cursor;
}

/** How many working minutes lie between two instants (the clock's own reading). */
function workingMinutesBetween(fromMs, toMs, given) {
  if (toMs <= fromMs) return 0;
  const { hours, holidays } = given || rules();
  let total = 0;
  let cursor = fromMs;
  for (let guard = 0; guard < 4000 && cursor < toMs; guard++) {
    const p = tzParts(cursor);
    const dow = new Date(Date.UTC(p.y, p.mo - 1, p.d)).getUTCDay();
    const day = hours[dow];
    if (!day || !day.is_working_day || holidays.has(dayKey(p))) { cursor = nextMidnight(p); continue; }
    const open = hm(day.open_time), close = hm(day.close_time);
    const openMs = toUtc(p.y, p.mo, p.d, open.h, open.mi);
    const closeMs = toUtc(p.y, p.mo, p.d, close.h, close.mi);
    const from = Math.max(cursor, openMs);
    const to = Math.min(toMs, closeMs);
    if (to > from) total += (to - from) / 60000;
    cursor = nextMidnight(p);
  }
  return Math.round(total);
}

function dueFor(rule, startedAt) {
  const cfg = RULES[rule];
  if (!cfg) throw new Error('unknown SLA rule: ' + rule);
  const minutes = settingMinutes(cfg.setting, cfg.minutes);
  const startMs = Date.parse(startedAt);
  // Deadlines count elapsed time around the clock: no overnight pause, no
  // weekend, no holiday. The working-week tables still describe when the desk
  // opens, and no longer move these two clocks.
  const due = startMs + minutes * 60000;
  return { minutes, dueAt: new Date(due).toISOString() };
}

/** Create the clock for one rule if the request does not have it yet. */
function ensureRule(requestId, rule, startedAt) {
  const existing = db.prepare('SELECT * FROM request_sla WHERE request_id = ? AND rule = ?').get(requestId, rule);
  if (existing) return existing;
  const start = startedAt || nowIso();
  const { dueAt } = dueFor(rule, start);
  db.prepare(`
    INSERT INTO request_sla (id, request_id, rule, started_at, due_at, paused_seconds, status, created_at)
    VALUES (?, ?, ?, ?, ?, 0, 'running', ?)
  `).run(newId('sla'), requestId, rule, start, dueAt, nowIso());
  return db.prepare('SELECT * FROM request_sla WHERE request_id = ? AND rule = ?').get(requestId, rule);
}

/** Both clocks start together, when the request is created. */
function ensureRequestSla(requestId, startedAt) {
  const start = startedAt || nowIso();
  return Object.keys(RULES).map((rule) => ensureRule(requestId, rule, start));
}

/**
 * Close a clock. Met when it is answered inside the due time, breached after
 * it; the row keeps the moment it was answered either way.
 */
function completeRule(requestId, rule, at) {
  const row = db.prepare('SELECT * FROM request_sla WHERE request_id = ? AND rule = ?').get(requestId, rule);
  if (!row) return null;
  if (row.completed_at) return row;
  const when = at || nowIso();
  const status = Date.parse(when) <= Date.parse(row.due_at) ? 'met' : 'breached';
  db.prepare('UPDATE request_sla SET completed_at = ?, status = ? WHERE id = ?').run(when, status, row.id);
  return db.prepare('SELECT * FROM request_sla WHERE id = ?').get(row.id);
}

function cancelForRequest(requestId, reason) {
  const rows = db.prepare("SELECT * FROM request_sla WHERE request_id = ? AND status IN ('running','paused')").all(requestId);
  for (const r of rows) db.prepare("UPDATE request_sla SET status = 'cancelled', completed_at = ? WHERE id = ?").run(nowIso(), r.id);
  return rows.length;
}

/** The clocks as they stand, with the reading the board shows. */
function listForRequest(requestId) {
  const now = Date.now();
  return db.prepare('SELECT * FROM request_sla WHERE request_id = ? ORDER BY created_at').all(requestId).map((r) => {
    const running = r.status === 'running';
    const remaining = running ? workingMinutesBetween(now, Date.parse(r.due_at)) : 0;
    const overdue = running && Date.parse(r.due_at) < now;
    return Object.assign({}, r, {
      minutes_remaining: remaining,
      is_overdue: overdue ? 1 : 0,
      // How late a request is, is elapsed clock time, not working minutes. The
      // deadline itself is two hours of the team's day, but once it has passed the
      // delay keeps running through the night and the weekend: a request that
      // slipped on Friday evening reads its real delay on Saturday instead of
      // zero until Sunday morning. The countdown to a deadline still counts
      // working minutes, because that is the time the team has to act.
      late_by_minutes: overdue ? Math.max(0, Math.round((now - Date.parse(r.due_at)) / 60000)) : 0
    });
  });
}

/** The board: how the team is doing against both clocks right now. */
function boardSummary() {
  const now = Date.now();
  const rows = db.prepare("SELECT * FROM request_sla WHERE status IN ('running','paused')").all();
  let overdue = 0, dueSoon = 0;
  for (const r of rows) {
    const due = Date.parse(r.due_at);
    if (due < now) overdue++;
    else if (workingMinutesBetween(now, due) <= 30) dueSoon++;
  }
  const closed = db.prepare("SELECT rule, status, count(*) c FROM request_sla WHERE status IN ('met','breached') GROUP BY rule, status").all();
  const byRule = {};
  for (const c of closed) {
    byRule[c.rule] = byRule[c.rule] || { met: 0, breached: 0 };
    byRule[c.rule][c.status] = c.c;
  }
  const totalClosed = Object.values(byRule).reduce((s, x) => s + x.met + x.breached, 0);
  const totalMet = Object.values(byRule).reduce((s, x) => s + x.met, 0);
  return {
    running: rows.length,
    overdue,
    due_soon: dueSoon,
    by_rule: byRule,
    met: totalMet,
    breached: totalClosed - totalMet,
    compliance_percent: totalClosed ? Math.round((totalMet / totalClosed) * 1000) / 10 : null,
    first_response_minutes: settingMinutes(RULES.first_response_2h.setting, RULES.first_response_2h.minutes),
    reassignment_minutes: settingMinutes(RULES.reassignment_12h.setting, RULES.reassignment_12h.minutes)
  };
}

const DAY_NAMES = {
  0: ['الأحد', 'Sunday'], 1: ['الاثنين', 'Monday'], 2: ['الثلاثاء', 'Tuesday'],
  3: ['الأربعاء', 'Wednesday'], 4: ['الخميس', 'Thursday'], 5: ['الجمعة', 'Friday'], 6: ['السبت', 'Saturday']
};

function arabicDigits(text) {
  return String(text).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

/**
 * The hours the desk runs on, as one sentence built from the working_hours rows.
 * The partner-onboarding card and the SLA settings panel both read this, so the
 * two screens cannot disagree about the calendar.
 */
function workingHoursSummary() {
  const rows = db.prepare('SELECT day_of_week, is_working_day, open_time, close_time FROM working_hours ORDER BY day_of_week').all();
  const open = rows.filter((r) => Number(r.is_working_day) === 1);
  if (!open.length) return { all_days_same: false, ar: null, en: null };
  const same = open.length === 7 && open.every((r) => r.open_time === open[0].open_time && r.close_time === open[0].close_time);
  if (same) {
    return {
      all_days_same: true,
      ar: 'يومياً من ' + arabicDigits(open[0].open_time) + ' حتى ' + arabicDigits(open[0].close_time) + ' (بتوقيت القاهرة)',
      en: 'Daily ' + open[0].open_time + ' - ' + open[0].close_time + ' (' + TZ + ')'
    };
  }
  const ar = [];
  const en = [];
  for (const r of open) {
    const names = DAY_NAMES[r.day_of_week] || ['', ''];
    ar.push(names[0] + ' ' + arabicDigits(r.open_time) + '-' + arabicDigits(r.close_time));
    en.push(names[1] + ' ' + r.open_time + '-' + r.close_time);
  }
  return { all_days_same: false, ar: ar.join('، '), en: en.join(', ') };
}

/** The settings panel reads and writes these two numbers. */
function getSettings() {
  const hours = db.prepare('SELECT day_of_week, is_working_day, open_time, close_time FROM working_hours ORDER BY day_of_week').all();
  const holidays = db.prepare('SELECT holiday_date, name_ar, name_en FROM holidays ORDER BY holiday_date').all();
  return {
    first_response_minutes: settingMinutes(RULES.first_response_2h.setting, RULES.first_response_2h.minutes),
    reassignment_minutes: settingMinutes(RULES.reassignment_12h.setting, RULES.reassignment_12h.minutes),
    timezone: TZ,
    working_hours: hours,
    holidays
  };
}

function saveSetting(key, value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new Error('SLA minutes must be a positive number');
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(key, String(Math.round(n)), nowIso());
  return settingMinutes(key, 0);
}

module.exports = {
  TZ, RULES,
  addWorkingMinutes, workingMinutesBetween, dueFor,
  ensureRule, ensureRequestSla, completeRule, cancelForRequest,
  listForRequest, boardSummary, getSettings, saveSetting, workingHoursSummary
};
