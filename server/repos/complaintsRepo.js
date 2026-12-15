/**
 * COMPLAINTS
 *
 * A complaint is filed by a customer or a company, or recorded on their behalf
 * by an administrator or a sales employee. Eight rules were settled for it:
 * the submitter kinds, the topics, the four categories, the four statuses (only
 * an administrator closes one), the optional booking and payment links, the
 * fault decision recorded at closure, the fact that only closed complaints
 * decided against the company may ever feed a compliance score, and a first
 * response due three calendar days after filing that counts against the desk
 * and never against the company.
 *
 * Two points are not settled and are not guessed here: how the responsible
 * company is identified when there is no booking or payment link, and what
 * counts as the first response. The first response is therefore recorded as a
 * timestamp with no claim about what produced it, and a complaint with no
 * booking or payment link simply carries no subject company until someone
 * records one.
 */
const { db, nowIso, newId } = require('../database');

const CATEGORIES = ['service', 'payment', 'delay', 'conduct', 'other'];
const TOPICS = ['booking', 'company', 'employee', 'unspecified'];
const STATUSES = ['new', 'under_review', 'resolved', 'rejected'];
const CLOSING = ['resolved', 'rejected'];
const FIRST_RESPONSE_DAYS = 3;

function addCalendarDays(iso, days) {
  const d = new Date(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

function nextReference(at) {
  const day = String(at).slice(0, 10).replace(/-/g, '');
  const n = db.prepare("SELECT COUNT(*) AS n FROM complaints WHERE reference LIKE ?").get('CMP-' + day + '-%').n || 0;
  return 'CMP-' + day + '-' + String(n + 1).padStart(3, '0');
}

function rowById(id) {
  return db.prepare(`
    SELECT c.*, p.full_name AS submitter_name, p.phone AS submitter_phone,
           co.name_ar AS submitter_company_ar, co.name_en AS submitter_company_en,
           sc.name_ar AS subject_company_ar, sc.name_en AS subject_company_en,
           u.name AS recorded_by_name, cu.name AS closed_by_name,
           b.reference AS booking_reference, pay.reference AS payment_reference
    FROM complaints c
    LEFT JOIN persons p ON p.id = c.submitted_by_person_id
    LEFT JOIN companies co ON co.id = c.submitted_by_company_id
    LEFT JOIN companies sc ON sc.id = c.subject_company_id
    LEFT JOIN users u ON u.id = c.recorded_by_user_id
    LEFT JOIN users cu ON cu.id = c.closed_by_user_id
    LEFT JOIN bookings b ON b.id = c.booking_id
    LEFT JOIN payments pay ON pay.id = c.payment_id
    WHERE c.id = ?
  `).get(id) || null;
}

/** A complaint as the desk reads it, with the two computed facts it needs. */
function decorate(row, at) {
  if (!row) return null;
  const now = at || nowIso();
  const answered = !!row.first_response_at;
  const dueMs = Date.parse(row.first_response_due_at);
  return Object.assign({}, row, {
    // A breach is measured against the desk's deadline, never the company's.
    first_response_breached: answered ? Date.parse(row.first_response_at) > dueMs : Date.parse(now) > dueMs,
    first_response_open: !answered,
    closed: row.status === 'resolved' || row.status === 'rejected',
    // Rule 7: only a closed complaint decided against the company is countable.
    counts_against_company: (row.status === 'resolved' || row.status === 'rejected') && Number(row.company_at_fault) === 1
  });
}

function getComplaint(id) {
  return decorate(rowById(id));
}

/**
 * What one recorder sees of their own work: the reference and the status, and no
 * review text, no fault decision and no details. The scope is here, on the server,
 * so a request cannot widen it by asking for another recorder's rows.
 */
function listRecordedBy(userId) {
  if (!userId) return [];
  return db.prepare(`
    SELECT reference, status, created_at FROM complaints
     WHERE recorded_by_user_id = ? ORDER BY created_at DESC LIMIT 100
  `).all(userId);
}

function listComplaints({ status = null, companyId = null, submittedByPersonId = null, submittedByCompanyId = null, limit = 200 } = {}) {
  const where = [];
  const params = [];
  if (status) { where.push('c.status = ?'); params.push(status); }
  if (companyId) { where.push('c.subject_company_id = ?'); params.push(companyId); }
  // The submitter's own view: what this person or this company filed, and nothing
  // else. The desk's list is the whole table.
  if (submittedByPersonId) { where.push('c.submitted_by_person_id = ?'); params.push(submittedByPersonId); }
  if (submittedByCompanyId) { where.push('c.submitted_by_company_id = ?'); params.push(submittedByCompanyId); }
  const sql = `
    SELECT c.*, p.full_name AS submitter_name,
           sco.name_ar AS submitter_company_ar, sco.name_en AS submitter_company_en,
           sc.name_ar AS subject_company_ar, sc.name_en AS subject_company_en,
           b.reference AS booking_reference
    FROM complaints c
    LEFT JOIN persons p ON p.id = c.submitted_by_person_id
    LEFT JOIN companies sco ON sco.id = c.submitted_by_company_id
    LEFT JOIN companies sc ON sc.id = c.subject_company_id
    LEFT JOIN bookings b ON b.id = c.booking_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY c.created_at DESC
    LIMIT ?
  `;
  params.push(limit);
  return db.prepare(sql).all(...params).map((r) => decorate(r));
}

function summary(rows) {
  const open = rows.filter((r) => !r.closed);
  return {
    total: rows.length,
    open: open.length,
    new: rows.filter((r) => r.status === 'new').length,
    under_review: rows.filter((r) => r.status === 'under_review').length,
    resolved: rows.filter((r) => r.status === 'resolved').length,
    rejected: rows.filter((r) => r.status === 'rejected').length,
    breaches: open.filter((r) => r.first_response_breached).length,
    against_company: rows.filter((r) => r.counts_against_company).length
  };
}

function historyFor(id) {
  return db.prepare(`
    SELECT h.*, u.name AS actor_name
    FROM complaint_history h LEFT JOIN users u ON u.id = h.actor_user_id
    WHERE h.complaint_id = ? ORDER BY h.created_at, h.rowid
  `).all(id);
}

function fail(code) { const e = new Error(code); e.code = code; return e; }

function createComplaint(input = {}) {
  const submitterKind = input.submitterKind;
  if (['customer', 'company'].indexOf(submitterKind) === -1) throw fail('INVALID_SUBMITTER_KIND');
  const topic = input.topic || 'unspecified';
  if (TOPICS.indexOf(topic) === -1) throw fail('INVALID_TOPIC');
  if (CATEGORIES.indexOf(input.category) === -1) throw fail('INVALID_CATEGORY');
  const details = typeof input.details === 'string' ? input.details.trim() : '';
  if (!details) throw fail('DETAILS_REQUIRED');
  if (submitterKind === 'customer' && !input.submittedByPersonId) throw fail('SUBMITTER_REQUIRED');
  if (submitterKind === 'company' && !input.submittedByCompanyId) throw fail('SUBMITTER_REQUIRED');
  // The links are optional; a link that is given has to be a row that exists.
  if (input.bookingId && !db.prepare('SELECT id FROM bookings WHERE id = ?').get(input.bookingId)) throw fail('BOOKING_NOT_FOUND');
  if (input.paymentId && !db.prepare('SELECT id FROM payments WHERE id = ?').get(input.paymentId)) throw fail('PAYMENT_NOT_FOUND');
  if (input.subjectCompanyId && !db.prepare('SELECT id FROM companies WHERE id = ?').get(input.subjectCompanyId)) throw fail('COMPANY_NOT_FOUND');
  if (input.subjectEmployeeUserId && !db.prepare('SELECT id FROM users WHERE id = ?').get(input.subjectEmployeeUserId)) throw fail('EMPLOYEE_NOT_FOUND');

  const at = nowIso();
  const id = newId('cmp');
  const reference = nextReference(at);
  db.prepare(`
    INSERT INTO complaints (id, reference, submitter_kind, submitted_by_person_id, submitted_by_company_id,
                            recorded_by_user_id, on_behalf, topic, category, details, booking_id, payment_id,
                            subject_company_id, subject_employee_user_id, status, first_response_due_at,
                            created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?)
  `).run(id, reference, submitterKind, input.submittedByPersonId || null, input.submittedByCompanyId || null,
         input.recordedByUserId || null, input.onBehalf ? 1 : 0, topic, input.category, details,
         input.bookingId || null, input.paymentId || null, input.subjectCompanyId || null,
         input.subjectEmployeeUserId || null, addCalendarDays(at, FIRST_RESPONSE_DAYS), at, at);
  db.prepare(`
    INSERT INTO complaint_history (id, complaint_id, from_status, to_status, company_at_fault, actor_user_id, note, created_at)
    VALUES (?, ?, NULL, 'new', NULL, ?, ?, ?)
  `).run(newId('cmh'), id, input.recordedByUserId || null, input.note || null, at);
  return getComplaint(id);
}

/** Opening a complaint moves it to under review. Nothing here closes one. */
function moveToUnderReview(id, { actorUserId = null, note = null } = {}) {
  const before = rowById(id);
  if (!before) return null;
  if (before.status !== 'new') throw fail('COMPLAINT_NOT_NEW');
  const at = nowIso();
  db.prepare('UPDATE complaints SET status = ?, updated_at = ? WHERE id = ?').run('under_review', at, id);
  db.prepare(`
    INSERT INTO complaint_history (id, complaint_id, from_status, to_status, company_at_fault, actor_user_id, note, created_at)
    VALUES (?, ?, ?, ?, NULL, ?, ?, ?)
  `).run(newId('cmh'), id, before.status, 'under_review', actorUserId, note, at);
  return getComplaint(id);
}

/** Recording that the desk answered. What counts as an answer is still open. */
function recordFirstResponse(id, { actorUserId = null, note = null } = {}) {
  const before = rowById(id);
  if (!before) return null;
  if (before.first_response_at) throw fail('FIRST_RESPONSE_ALREADY_RECORDED');
  const at = nowIso();
  db.prepare('UPDATE complaints SET first_response_at = ?, updated_at = ? WHERE id = ?').run(at, at, id);
  db.prepare(`
    INSERT INTO complaint_history (id, complaint_id, from_status, to_status, company_at_fault, actor_user_id, note, created_at)
    VALUES (?, ?, ?, ?, NULL, ?, ?, ?)
  `).run(newId('cmh'), id, before.status, before.status, actorUserId, note || 'first response recorded', at);
  return getComplaint(id);
}

/**
 * Closing a complaint. Only an administrator closes one, and the closure is the
 * only place the fault decision against the company is written.
 */
function closeComplaint(id, { decision, companyAtFault = null, actorUserId = null, note = null } = {}) {
  const before = rowById(id);
  if (!before) return null;
  if (CLOSING.indexOf(decision) === -1) throw fail('INVALID_CLOSING_DECISION');
  if (before.status === 'resolved' || before.status === 'rejected') throw fail('COMPLAINT_ALREADY_CLOSED');
  if (companyAtFault !== null && typeof companyAtFault !== 'boolean') throw fail('INVALID_FAULT_DECISION');
  const at = nowIso();
  const fault = companyAtFault === null ? null : (companyAtFault ? 1 : 0);
  db.prepare(`
    UPDATE complaints SET status = ?, company_at_fault = ?, fault_recorded_by_user_id = ?, fault_recorded_at = ?,
                          closed_by_user_id = ?, closed_at = ?, updated_at = ?
    WHERE id = ?
  `).run(decision, fault, fault === null ? null : actorUserId, fault === null ? null : at,
         actorUserId, at, at, id);
  db.prepare(`
    INSERT INTO complaint_history (id, complaint_id, from_status, to_status, company_at_fault, actor_user_id, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(newId('cmh'), id, before.status, decision, fault, actorUserId, note, at);
  return getComplaint(id);
}

module.exports = {
  CATEGORIES, TOPICS, STATUSES, FIRST_RESPONSE_DAYS,
  createComplaint, getComplaint, listComplaints, listRecordedBy, summary, historyFor,
  moveToUnderReview, recordFirstResponse, closeComplaint,
  addCalendarDays
};
