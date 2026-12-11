/**
 * OVERDUE INSTALMENTS
 *
 * What the schedule says is late: a payment_schedule row whose due date has
 * passed and whose amount is not fully paid. The list is the alert; raising one
 * writes a notification to the booking's owner and an audit entry, so a nudge
 * is a recorded act rather than a page state.
 */
const { db, nowIso, newId } = require('../database');

const OPEN_STATUSES = "('due','partially_paid','overdue')";

function selectRows(extraWhere, params, limit) {
  return db.prepare(`
    SELECT s.id, s.payment_plan_id, s.sequence, s.kind, s.due_date, s.amount_piastres,
           s.paid_piastres, s.status,
           (s.amount_piastres - s.paid_piastres) AS remaining_piastres,
           p.plan_type, b.id AS booking_id, b.reference AS booking_reference, b.sales_user_id,
           per.full_name AS customer_name, per.phone AS customer_phone,
           u.name AS owner_name, u.name_en AS owner_name_en
    FROM payment_schedule s
    JOIN payment_plans p ON p.id = s.payment_plan_id
    JOIN bookings b ON b.id = p.booking_id
    JOIN persons per ON per.id = b.person_id
    LEFT JOIN users u ON u.id = b.sales_user_id
    WHERE s.status IN ${OPEN_STATUSES}
      AND s.due_date IS NOT NULL AND s.due_date < ?
      AND s.amount_piastres > s.paid_piastres
      ${extraWhere}
    ORDER BY s.due_date ASC
    LIMIT ?`).all(nowIso().slice(0, 10), ...params, limit);
}

function listOverdue(limit = 200) {
  return selectRows('', [], limit);
}

function getInstalment(id) {
  return selectRows('AND s.id = ?', [id], 1)[0] || null;
}

function summary(rows) {
  return {
    count: rows.length,
    total_due_piastres: rows.reduce((s, r) => s + (r.remaining_piastres || 0), 0),
    customers: new Set(rows.map((r) => r.customer_name)).size
  };
}

function raiseAlert({ id, actorUserId = null, actorRole = null }) {
  const row = getInstalment(id);
  if (!row) return null;
  const now = nowIso();
  const recipient = row.sales_user_id || actorUserId;
  const amount = (row.remaining_piastres / 100).toLocaleString('ar-EG');
  const ntfId = newId('ntf');
  db.prepare(`
    INSERT INTO notifications (id, recipient_user_id, portal, category, title_ar, title_en,
                               body_ar, body_en, entity_type, entity_id, priority, requires_action, created_at)
    VALUES (?, ?, 'admin', 'instalment_overdue', ?, ?, ?, ?, 'payment_schedule', ?, 'high', 1, ?)
  `).run(ntfId, recipient,
         'قسط متأخر: ' + row.customer_name,
         'Overdue instalment: ' + row.customer_name,
         'قسط ' + amount + ' ج.م مستحق منذ ' + row.due_date + ' على الحجز ' + row.booking_reference + '.',
         'An instalment of ' + amount + ' EGP has been due since ' + row.due_date + ' on booking ' + row.booking_reference + '.',
         id, now);
  db.prepare(`
    INSERT INTO audit_log (id, actor_user_id, actor_role, action, entity_type, entity_id,
                           before_json, after_json, reason, created_at)
    VALUES (?, ?, ?, 'instalment.alert', 'payment_schedule', ?, ?, ?, ?, ?)
  `).run(newId('aud'), actorUserId, actorRole, id,
         JSON.stringify({ status: row.status, remaining_piastres: row.remaining_piastres }),
         JSON.stringify({ notification_id: ntfId, recipient_user_id: recipient }),
         'تنبيه على قسط متأخر', now);
  return { instalment: row, notification_id: ntfId, recipient_user_id: recipient };
}

module.exports = { listOverdue, summary, getInstalment, raiseAlert };
