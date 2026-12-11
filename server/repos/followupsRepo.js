/**
 * FOLLOW-UP TASKS
 *
 * The follow-up tasks the sales desk actually owes, read from crm_followups.
 * A task is overdue when it is still pending past its due time; nothing here
 * is computed from page state, and completing one writes the row and an audit
 * entry naming who closed it.
 */
const { db, nowIso, newId } = require('../database');

function rowById(id) {
  return db.prepare(`
    SELECT f.*, u.name AS owner_name, u.name_en AS owner_name_en,
           o.request_id AS request_id, r.reference AS request_reference,
           p.full_name AS customer_name, pr.title_ar AS program_ar, pr.title_en AS program_en
    FROM crm_followups f
    JOIN users u ON u.id = f.employee_user_id
    LEFT JOIN opportunities o ON o.id = f.opportunity_id
    LEFT JOIN requests r ON r.id = o.request_id
    LEFT JOIN persons p ON p.id = r.person_id
    LEFT JOIN programs pr ON pr.id = r.program_id
    WHERE f.id = ?
  `).get(id) || null;
}

function listFollowups({ status = null, limit = 200 } = {}) {
  const params = [];
  let sql = `
    SELECT f.*, u.name AS owner_name, u.name_en AS owner_name_en,
           o.request_id AS request_id, r.reference AS request_reference,
           p.full_name AS customer_name, pr.title_ar AS program_ar, pr.title_en AS program_en
    FROM crm_followups f
    JOIN users u ON u.id = f.employee_user_id
    LEFT JOIN opportunities o ON o.id = f.opportunity_id
    LEFT JOIN requests r ON r.id = o.request_id
    LEFT JOIN persons p ON p.id = r.person_id
    LEFT JOIN programs pr ON pr.id = r.program_id
    WHERE 1=1`;
  if (status && status !== 'all') { sql += ' AND f.status = ?'; params.push(status); }
  sql += ' ORDER BY CASE f.status WHEN \'pending\' THEN 0 WHEN \'overdue\' THEN 0 ELSE 1 END, f.due_at ASC LIMIT ?';
  params.push(limit);
  const now = nowIso();
  return db.prepare(sql).all(...params).map((r) => Object.assign({}, r, {
    is_overdue: (r.status === 'pending' || r.status === 'overdue') && r.due_at < now
  }));
}

function summary(rows) {
  const open = rows.filter((r) => r.status === 'pending' || r.status === 'overdue');
  return {
    total: rows.length,
    open: open.length,
    overdue: open.filter((r) => r.is_overdue).length,
    completed: rows.filter((r) => r.status === 'completed').length
  };
}

function completeFollowup({ id, actorUserId = null, note = null }) {
  const row = rowById(id);
  if (!row) return null;
  if (row.status === 'completed' || row.status === 'cancelled') return row;
  const now = nowIso();
  db.prepare("UPDATE crm_followups SET status = 'completed', completed_at = ?, updated_at = ? WHERE id = ?")
    .run(now, now, id);
  db.prepare(`
    INSERT INTO audit_log (id, actor_user_id, action, entity_type, entity_id, before_json, after_json, reason, created_at)
    VALUES (?, ?, 'followup.complete', 'crm_followup', ?, ?, ?, ?, ?)
  `).run(newId('aud'), actorUserId, id,
         JSON.stringify({ status: row.status, due_at: row.due_at }),
         JSON.stringify({ status: 'completed', completed_at: now }),
         note || 'إتمام مهمة متابعة من لوحة الطلبات', now);
  return rowById(id);
}

module.exports = { listFollowups, summary, completeFollowup, rowById };
