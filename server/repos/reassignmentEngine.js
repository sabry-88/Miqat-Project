/**
 * REASSIGNMENT ENGINE
 *
 * A sales request that was handed to an employee and then left untouched moves
 * on by itself. The rule, as decided:
 *
 *   - It runs only for requests that are still open, were assigned more than
 *     `reassignment_hours` ago (app_settings, default 12), and have no
 *     qualifying logged contact since the moment they were assigned.
 *   - A qualifying contact is a logged call or a logged activity on that
 *     request, recorded at or after the assignment time. Nothing else counts,
 *     and silence is never treated as evidence about the person: it only means
 *     no contact was recorded.
 *   - The new holder is an online sales employee who has explicitly marked
 *     themselves Available and has no work in progress. If every available
 *     employee has work in progress, the request goes to the least-loaded of
 *     those available employees. "Least loaded" is defined here, once, so an
 *     auditor can reproduce it: the smallest count of open request assignments
 *     (lead_assignments rows with unassigned_at NULL on requests that are not
 *     closed), and on a tie the employee with the smallest employee_code, then
 *     the smallest user id. That ordering is deterministic and stable.
 *   - If NO sales employee is marked Available at all, the request still moves:
 *     to the least-loaded employee across the whole Sales team, availability
 *     ignored. That is Sabry's rule of Dec 12, in writing: a request whose window
 *     expired is not left sitting because everybody happens to be offline. The
 *     only case with no holder is a pool with nobody in it, meaning no other
 *     active sales employee holds an account; the sweep then reports that and
 *     changes nothing.
 *
 * What it writes: the old assignment row is closed with the hours it was held
 * and what the contact check saw; a new assignment row is opened with the
 * reason; the new holder gets an in-app notification; the former holder gets a
 * notice that the request moved, without naming who took it.
 */
const { db, nowIso, newId } = require('../database');
const opsRepo = require('./opsRepo');
const availability = require('./availabilityRepo');

const CLOSED_REQUEST_STATUSES = availability.CLOSED_REQUEST_STATUSES;

function readSetting(key, fallback) {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function settings() {
  return {
    reassignment_hours: Number(readSetting('reassignment_hours', '12')) || 12,
    sweep_minutes: Number(readSetting('reassignment_sweep_minutes', '15')) || 15,
    enabled: String(readSetting('reassignment_enabled', '1')) !== '0'
  };
}

/** The name the notice should use for a holder, falling back to the account name. */
function formerName(userId) {
  const emp = salesEmployeeFor(userId);
  if (emp && (emp.name_ar || emp.name_en)) return emp.name_ar || emp.name_en;
  const user = db.prepare('SELECT name FROM users WHERE id = ?').get(userId);
  return (user && user.name) || 'موظف سابق';
}

/** The sales employee behind a user id, when there is one. */
function salesEmployeeFor(userId) {
  return db.prepare("SELECT * FROM sales_employees WHERE user_id = ? AND status = 'active'").get(userId) || null;
}

// Availability, the open-work count and the candidate pool all come from
// availabilityRepo: one definition shared with every screen that shows a
// person's state. Nothing here re-implements the rule, so a screen and this
// engine cannot disagree about who is available.
const isAvailable = availability.isAvailable;
const hasWorkInProgress = availability.hasWorkInProgress;
const openAssignmentCount = availability.openAssignmentCount;

function candidatePool(options) {
  return availability.pool(options);
}

/** Least loaded first: open assignments, then employee code, then user id. */
function byLoad(a, b) {
  return (a.open_assignments - b.open_assignments)
    || String(a.employee_code).localeCompare(String(b.employee_code))
    || String(a.user_id).localeCompare(String(b.user_id));
}

/**
 * The next holder for a request whose window expired.
 *
 * Sabry's rule (Dec 12, in writing): an already-assigned sales request whose
 * window expired goes to an available employee, and when nobody is online and
 * marked available it goes to the least-loaded Sales employee anyway. A request
 * is not left sitting because everybody is busy or offline; that was the old
 * behaviour and it is not the decision.
 *
 * The only case with no holder is a pool with nobody in it: no other active
 * sales employee with an account. Nothing here filters by company or booking, so
 * there is no narrower exclusion to apply.
 */
function pickNextHolder({ excludeUserId = null } = {}) {
  const pool = candidatePool({ excludeUserId });
  const available = pool.filter((p) => p.available);
  if (available.length) {
    const free = available.filter((p) => p.open_assignments === 0);
    if (free.length) return { pick: free[0], reason: 'available_and_free' };
    return { pick: available.slice().sort(byLoad)[0], reason: 'least_loaded_available' };
  }
  if (pool.length) {
    // Nobody is available: the least loaded of the whole Sales team takes it.
    return { pick: pool.slice().sort(byLoad)[0], reason: 'least_loaded_any_state' };
  }
  return { pick: null, reason: 'no_sales_employee' };
}

/** The last qualifying contact on a request at or after a moment, or null. */
function lastQualifyingContact(requestId, sinceIso) {
  const call = db.prepare(`
    SELECT started_at FROM sales_calls
     WHERE request_ref = ? AND started_at >= ?
     ORDER BY started_at DESC LIMIT 1
  `).get(requestId, sinceIso);
  const act = db.prepare(`
    SELECT occurred_at FROM crm_activities
     WHERE request_id = ? AND occurred_at >= ? AND kind IN ('call','message','whatsapp','meeting')
     ORDER BY occurred_at DESC LIMIT 1
  `).get(requestId, sinceIso);
  const times = [call && call.started_at, act && act.occurred_at].filter(Boolean).sort();
  return times.length ? times[times.length - 1] : null;
}

function notifyUser(userId, { titleAr, titleEn, bodyAr, bodyEn, href }) {
  try {
    const emp = salesEmployeeFor(userId);
    if (!emp) return;
    db.prepare(`
      INSERT INTO sales_notifications (id, employee_id, title_ar, title_en, body_ar, body_en, target_url, is_read, is_deleted, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?)
    `).run(newId('sntf'), emp.id, titleAr, titleEn, bodyAr, bodyEn, href || '/sales-dashboard.html', nowIso());
  } catch (_) { /* a notice must never fail the move */ }
}

/**
 * The administrator's copy of a move. It cites what the transfer saw: who held
 * the request, how long, and whether the contact check found anything. A notice
 * that cannot be written must never fail the move.
 */
function notifyAdmins({ requestReference, fromName, toName, heldMinutes, contactAt, reason }) {
  try {
    const heldHours = Math.max(0, Math.round(heldMinutes / 60));
    const contactLine = contactAt
      ? 'آخر تواصل مسجل: ' + String(contactAt).slice(0, 16).replace('T', ' ')
      : 'لم يُسجل تواصل مؤهل على الطلب';
    opsRepo.notifyUsers(opsRepo.adminUserIds(), {
      portal: 'admin',
      category: 'request_reassigned',
      titleAr: 'طلب أُعيد إسناده: ' + requestReference,
      titleEn: 'Request reassigned: ' + requestReference,
      bodyAr: 'انتقل الطلب من ' + fromName + ' إلى ' + toName + ' بعد ' + heldHours + ' ساعة. ' + contactLine + '.',
      bodyEn: 'Moved from ' + fromName + ' to ' + toName + ' after ' + heldHours + ' hours. ' + (contactAt ? 'Last recorded contact: ' + contactAt : 'No qualifying contact was recorded.'),
      entityType: 'request',
      entityId: requestReference,
      actionUrl: '/admin-requests-dashboard.html',
      priority: 'normal'
    });
  } catch (_) { /* the move already happened; a notice must not undo it */ }
}

/**
 * One sweep. Returns what it did, so a caller can show it rather than guess.
 */
function sweep({ now = new Date(), hours = null } = {}) {
  const cfg = settings();
  if (!cfg.enabled) return { ran: false, reason: 'disabled', moved: [], skipped: [] };
  const windowHours = hours === null ? cfg.reassignment_hours : Number(hours);
  const cutoff = new Date(now.getTime() - windowHours * 3600 * 1000).toISOString();

  const openAssignments = db.prepare(`
    SELECT a.id AS assignment_id, a.request_id, a.employee_user_id, a.assigned_at,
           r.reference, r.status
      FROM lead_assignments a JOIN requests r ON r.id = a.request_id
     WHERE a.unassigned_at IS NULL
       AND a.assigned_at <= ?
       AND r.status NOT IN (${CLOSED_REQUEST_STATUSES.map(() => '?').join(',')})
     ORDER BY a.assigned_at ASC
  `).all(cutoff, ...CLOSED_REQUEST_STATUSES);

  const moved = [];
  const skipped = [];

  for (const row of openAssignments) {
    const contactAt = lastQualifyingContact(row.request_id, row.assigned_at);
    if (contactAt) {
      skipped.push({ request: row.reference, reason: 'contact_recorded', contact_at: contactAt });
      continue;
    }
    const { pick, reason } = pickNextHolder({ excludeUserId: row.employee_user_id });
    if (!pick) {
      // The only empty case: nobody else on the Sales team holds an account.
      // There is no one to hand it to, so it stays and the sweep says why.
      skipped.push({ request: row.reference, reason: 'no_sales_employee_available' });
      continue;
    }
    const at = now.toISOString();
    const heldMinutes = Math.max(0, Math.round((Date.parse(at) - Date.parse(row.assigned_at)) / 60000));

    db.prepare('UPDATE lead_assignments SET unassigned_at = ?, hours_held_minutes = ?, contact_check = ?, last_contact_at = ? WHERE id = ?')
      .run(at, heldMinutes, contactAt ? 'found' : 'none', contactAt || null, row.assignment_id);
    db.prepare(`
      INSERT INTO lead_assignments (id, request_id, employee_user_id, assigned_at, assigned_by_user_id, reason,
                                    hours_held_minutes, contact_check, last_contact_at)
      VALUES (?, ?, ?, ?, NULL, ?, NULL, 'not_run', NULL)
    `).run(newId('las'), row.request_id, pick.user_id, at,
      reason === 'least_loaded_any_state'
        ? 'إعادة إسناد: لا يوجد موظف متاح الآن، فأُسند إلى الأقل تحميلاً من موظفي المبيعات'
        : (reason === 'least_loaded_available'
          ? 'إعادة إسناد: لا يوجد موظف متاح بلا عمل جارٍ، فأُسند إلى الأقل تحميلاً من المتاحين'
          : 'إعادة إسناد: لم يُسجل تواصل مؤهل خلال المدة المحددة'));

    notifyUser(pick.user_id, {
      titleAr: 'طلب أُعيد إسناده إليك: ' + row.reference,
      titleEn: 'A request was reassigned to you: ' + row.reference,
      bodyAr: 'الطلب ' + row.reference + ' أصبح تحت مسؤوليتك بعد أن لم يُسجل عليه تواصل مؤهل.',
      bodyEn: 'Request ' + row.reference + ' is now yours: no qualifying contact had been recorded on it.',
      href: '/sales-dashboard.html'
    });
    notifyUser(row.employee_user_id, {
      titleAr: 'طلب انتقل منك: ' + row.reference,
      titleEn: 'A request moved on: ' + row.reference,
      bodyAr: 'الطلب ' + row.reference + ' انتقل إلى موظف آخر بعد ' + Math.round(heldMinutes / 60) + ' ساعة دون تسجيل تواصل مؤهل.',
      bodyEn: 'Request ' + row.reference + ' moved to another employee after ' + Math.round(heldMinutes / 60) + ' hours with no qualifying contact recorded.',
      href: '/sales-dashboard.html'
    });

    notifyAdmins({
      requestReference: row.reference,
      fromName: formerName(row.employee_user_id),
      toName: pick.name_ar || pick.name_en || pick.employee_code,
      heldMinutes,
      contactAt,
      reason
    });

    moved.push({ request: row.reference, to: pick.employee_code, reason, held_minutes: heldMinutes });
  }

  return { ran: true, window_hours: windowHours, moved, skipped };
}

module.exports = {
  settings, isAvailable, hasWorkInProgress, openAssignmentCount,
  candidatePool, pickNextHolder, lastQualifyingContact, sweep
};
