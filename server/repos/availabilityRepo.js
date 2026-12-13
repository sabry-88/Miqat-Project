/**
 * AVAILABILITY
 *
 * One definition of "this person is available to receive work", used by every
 * screen and by the reassignment engine, so a screen and the engine can never
 * disagree about who is available.
 *
 * Available means both:
 *   - the person marked themselves available (staff_profiles.presence =
 *     'online_available'), and
 *   - they have a live login session right now.
 *
 * The second half is not decoration: a flag left on when someone closed their
 * laptop would hand work to a person who is not there. A person who marked
 * themselves busy, or offline, is not available, whatever the session says.
 *
 * The states are the ones the desk's own program-changes page already writes,
 * so both workspaces speak the same three words.
 */
const { db, nowIso, newId } = require('../database');
const opsRepo = require('./opsRepo');

const STATES = ['online_available', 'online_busy', 'offline'];

const STATE_LABELS = {
  online_available: { ar: 'متاح لاستقبال الطلبات', en: 'Available to receive requests' },
  online_busy: { ar: 'متاح لكن مشغول', en: 'Available but busy' },
  offline: { ar: 'غير متاح', en: 'Not available' }
};

/** The request statuses that count as closed: they never count as open work. */
const CLOSED_REQUEST_STATUSES = ['booked', 'completed', 'lost', 'cancelled'];

function hasLiveSession(userId, now = Date.now()) {
  if (!userId) return false;
  const row = db.prepare('SELECT 1 AS live FROM sessions WHERE user_id = ? AND expires_at > ? LIMIT 1').get(userId, now);
  return Boolean(row);
}

/** The stored flag alone, with whether a profile exists to hold it. */
function storedState(userId) {
  const row = db.prepare('SELECT presence FROM staff_profiles WHERE user_id = ?').get(userId);
  return { state: (row && row.presence) || 'offline', stored: Boolean(row) };
}

/** Everything a screen needs to state this person's availability honestly. */
function read(userId, now = Date.now()) {
  const stored = storedState(userId);
  const sessionLive = hasLiveSession(userId, now);
  return {
    state: stored.state,
    label_ar: (STATE_LABELS[stored.state] || STATE_LABELS.offline).ar,
    label_en: (STATE_LABELS[stored.state] || STATE_LABELS.offline).en,
    stored: stored.stored,
    session_live: sessionLive,
    available: stored.state === 'online_available' && sessionLive,
    // Why it is not available, in the product's words rather than a code.
    note_ar: !stored.stored
      ? 'لا يوجد ملف موظف يحمل حالة التوفر'
      : (stored.state !== 'online_available'
        ? 'الحالة المختارة هي ' + (STATE_LABELS[stored.state] || STATE_LABELS.offline).ar
        : (sessionLive ? null : 'لا توجد جلسة دخول حية، فلا تُحتسب الحالة متاحة')),
    note_en: !stored.stored
      ? 'This account has no staff profile to hold its availability'
      : (stored.state !== 'online_available'
        ? 'The chosen state is ' + (STATE_LABELS[stored.state] || STATE_LABELS.offline).en
        : (sessionLive ? null : 'There is no live login session, so the state does not count as available'))
  };
}

/** True when the person is available to receive work. The engine's own test. */
function isAvailable(userId, now = Date.now()) {
  return read(userId, now).available;
}

/**
 * Set the person's own availability. Returns the state as stored, so the caller
 * shows what the database holds instead of what it hoped for.
 */
function set(userId, state, { actorUserId = null } = {}) {
  const wanted = String(state || '').trim();
  if (STATES.indexOf(wanted) === -1) {
    const err = new Error('AVAILABILITY_STATE_INVALID');
    err.code = 'AVAILABILITY_STATE_INVALID';
    err.status = 400;
    throw err;
  }
  const profile = db.prepare('SELECT id FROM staff_profiles WHERE user_id = ?').get(userId);
  if (!profile) {
    const err = new Error('STAFF_PROFILE_MISSING');
    err.code = 'STAFF_PROFILE_MISSING';
    err.status = 409;
    throw err;
  }
  db.prepare('UPDATE staff_profiles SET presence = ?, updated_at = ? WHERE id = ?').run(wanted, nowIso(), profile.id);
  try {
    opsRepo.recordActivity({
      actorUserId: actorUserId || userId,
      entityType: 'staff_profile',
      entityId: profile.id,
      action: 'presence_changed',
      description: wanted
    });
  } catch (_) { /* the state is already saved; a missing audit line must not undo it */ }
  return read(userId);
}

/** Open request assignments this person holds right now. */
function openAssignmentCount(userId) {
  const marks = CLOSED_REQUEST_STATUSES.map(() => '?').join(',');
  return db.prepare(`
    SELECT COUNT(*) AS n
      FROM lead_assignments a JOIN requests r ON r.id = a.request_id
     WHERE a.employee_user_id = ? AND a.unassigned_at IS NULL AND r.status NOT IN (${marks})
  `).get(userId, ...CLOSED_REQUEST_STATUSES).n;
}

function hasWorkInProgress(userId) {
  return openAssignmentCount(userId) > 0;
}

/**
 * Every active sales employee with the facts the distribution rule needs, in
 * one place: whether they are available, and how much open work they hold.
 */
function pool({ excludeUserId = null } = {}) {
  const rows = db.prepare(`
    SELECT e.id AS employee_id, e.user_id, e.employee_code, e.name_ar, e.name_en
      FROM sales_employees e
     WHERE e.status = 'active'
     ORDER BY e.employee_code ASC, e.user_id ASC
  `).all();
  return rows
    .filter((r) => r.user_id && r.user_id !== excludeUserId)
    .map((r) => {
      const state = read(r.user_id);
      return {
        employee_id: r.employee_id,
        user_id: r.user_id,
        employee_code: r.employee_code,
        name_ar: r.name_ar,
        name_en: r.name_en,
        available: state.available,
        state: state.state,
        open_assignments: openAssignmentCount(r.user_id)
      };
    });
}

module.exports = {
  STATES, STATE_LABELS, CLOSED_REQUEST_STATUSES,
  read, isAvailable, set, storedState, hasLiveSession,
  openAssignmentCount, hasWorkInProgress, pool
};
