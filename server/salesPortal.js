/**
 * MIQAT PLATFORM - SALES PORTAL
 *
 * Everything a logged-in sales employee can see and do, and nothing else.
 * Every read is scoped to the employee behind the session: a request, booking,
 * opportunity or follow-up that belongs to another employee is a 404, never a
 * 403 that confirms the row exists.
 *
 * Two money rules live here:
 *   - the sales commission is a FIXED amount per booking, taken from the
 *     employee's commission term at routing time and frozen on the accrual;
 *   - a booking with no sales employee accrues nothing.
 */
'use strict';

const { db, nowIso, newId } = require('./database');
const bookingsRepo = require('./repos/bookingsRepo');
const companiesRepo = require('./repos/companiesRepo');
const catalogRepo = require('./repos/catalogRepo');
const commissionRepo = require('./repos/commissionRepo');
const crmRepo = require('./repos/crmRepo');
const opsRepo = require('./repos/opsRepo');

class SalesError extends Error {
  constructor(code, message, status = 400, details = null) {
    super(message || code);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

const egp = (piastres) => Math.round(Number(piastres) || 0) / 100;

function employeeFor(user) {
  if (!user || !user.id) throw new SalesError('AUTH_REQUIRED', 'Sign in first.', 401);
  const employee = db.prepare('SELECT * FROM sales_employees WHERE user_id = ?').get(user.id);
  if (!employee) throw new SalesError('EMPLOYEE_PROFILE_NOT_FOUND', 'This account has no sales employee profile.', 403);
  return employee;
}

/** The requests this employee owns: assigned to them now, or their own opportunity. */
const MY_REQUESTS = `
  SELECT r.id, r.reference, r.status, r.travelers_count, r.notes, r.preferred_departure, r.created_at,
         p.full_name AS customer_name, p.phone AS customer_phone,
         pr.id AS program_id, pr.title_ar AS program_title_ar, pr.title_en AS program_title_en,
         o.stage AS opportunity_stage, o.owner_user_id AS opportunity_owner
  FROM requests r
  LEFT JOIN persons p ON p.id = r.person_id
  LEFT JOIN programs pr ON pr.id = r.program_id
  LEFT JOIN opportunities o ON o.request_id = r.id
  WHERE r.id IN (
    SELECT a.request_id FROM lead_assignments a WHERE a.employee_user_id = ? AND a.unassigned_at IS NULL
    UNION
    SELECT o2.request_id FROM opportunities o2 WHERE o2.owner_user_id = ?
  )
`;

function listRequests(user) {
  const employee = employeeFor(user);
  return db.prepare(MY_REQUESTS + ' ORDER BY r.created_at DESC').all(employee.user_id, employee.user_id);
}

function getRequest(user, requestId) {
  const employee = employeeFor(user);
  const row = db.prepare(MY_REQUESTS + ' AND r.id = ?').get(employee.user_id, employee.user_id, requestId);
  if (!row) throw new SalesError('REQUEST_NOT_FOUND', 'Request not found.', 404);
  return row;
}

function listOpportunities(user) {
  const employee = employeeFor(user);
  return db.prepare(`
    SELECT o.id, o.request_id, o.stage, o.value_piastres, o.lost_reason, o.created_at, o.updated_at,
           r.reference AS request_reference, pr.title_ar AS program_title_ar
    FROM opportunities o
    JOIN requests r ON r.id = o.request_id
    LEFT JOIN programs pr ON pr.id = r.program_id
    WHERE o.owner_user_id = ? ORDER BY o.updated_at DESC
  `).all(employee.user_id).map((row) => ({ ...row, value_egp: egp(row.value_piastres) }));
}

function listLeads(user) {
  const employee = employeeFor(user);
  return db.prepare(`
    SELECT l.id, l.full_name, l.phone, l.email, l.status, l.notes, l.created_at,
           r.id AS request_id, r.reference AS request_reference
    FROM leads l
    JOIN requests r ON r.lead_id = l.id
    WHERE r.id IN (
      SELECT a.request_id FROM lead_assignments a WHERE a.employee_user_id = ? AND a.unassigned_at IS NULL
      UNION
      SELECT o.request_id FROM opportunities o WHERE o.owner_user_id = ?
    )
    ORDER BY l.created_at DESC
  `).all(employee.user_id, employee.user_id);
}

function listCustomers(user) {
  const employee = employeeFor(user);
  return db.prepare(`
    SELECT DISTINCT p.id, p.full_name, p.phone, p.email, p.governorate, p.created_at
    FROM persons p
    JOIN requests r ON r.person_id = p.id
    WHERE r.id IN (
      SELECT a.request_id FROM lead_assignments a WHERE a.employee_user_id = ? AND a.unassigned_at IS NULL
      UNION
      SELECT o.request_id FROM opportunities o WHERE o.owner_user_id = ?
    )
    ORDER BY p.created_at DESC
  `).all(employee.user_id, employee.user_id);
}

function listFollowups(user) {
  const employee = employeeFor(user);
  return db.prepare(`
    SELECT f.id, f.opportunity_id, f.due_at, f.status, f.purpose, f.notes, f.created_at,
           o.request_id, r.reference AS request_reference
    FROM crm_followups f
    JOIN opportunities o ON o.id = f.opportunity_id
    JOIN requests r ON r.id = o.request_id
    WHERE f.employee_user_id = ? ORDER BY f.due_at ASC
  `).all(employee.user_id);
}

function listBookings(user) {
  const employee = employeeFor(user);
  return db.prepare(`
    SELECT b.id, b.reference, b.status, b.travelers_count, b.created_at,
           c.name_ar AS company_name_ar, c.name_en AS company_name_en,
           pr.title_ar AS program_title_ar, s.booking_value_piastres, s.sales_commission_piastres
    FROM bookings b
    LEFT JOIN companies c ON c.id = b.company_id
    LEFT JOIN programs pr ON pr.id = b.program_id
    LEFT JOIN booking_snapshots s ON s.booking_id = b.id
    WHERE b.sales_user_id = ? ORDER BY b.created_at DESC
  `).all(employee.user_id);
}

function getBooking(user, bookingId) {
  const employee = employeeFor(user);
  const row = db.prepare(`
    SELECT b.*, c.name_ar AS company_name_ar, pr.title_ar AS program_title_ar,
           s.booking_value_piastres, s.sales_commission_piastres, s.offer_price_piastres
    FROM bookings b
    LEFT JOIN companies c ON c.id = b.company_id
    LEFT JOIN programs pr ON pr.id = b.program_id
    LEFT JOIN booking_snapshots s ON s.booking_id = b.id
    WHERE b.id = ?
  `).get(bookingId);
  if (!row || row.sales_user_id !== employee.user_id) {
    throw new SalesError('BOOKING_NOT_FOUND', 'Booking not found.', 404);
  }
  return {
    ...row,
    history: db.prepare(`
      SELECT from_status, to_status, reason, created_at FROM booking_status_history
      WHERE booking_id = ? ORDER BY created_at ASC
    `).all(row.id)
  };
}

/** The employee's fixed amount per booking, as of today. */
function currentTerm(user) {
  const employee = employeeFor(user);
  return commissionRepo.getTermForEmployeeAt(employee.user_id, nowIso());
}

function listAccruals(user) {
  const employee = employeeFor(user);
  return db.prepare(`
    SELECT a.id, a.booking_id, a.term_id, a.amount_piastres, a.currency, a.status,
           a.booking_completed_at, a.miqat_commission_received_at, a.company_transfer_completed_at,
           a.eligible_at, a.created_at, b.reference AS booking_reference
    FROM sales_commission_accruals a
    JOIN bookings b ON b.id = a.booking_id
    WHERE a.sales_user_id = ? ORDER BY a.created_at DESC
  `).all(employee.user_id).map((row) => ({ ...row, amount_egp: egp(row.amount_piastres) }));
}

function history(bookingId, fromStatus, toStatus, reason, actorUserId) {
  db.prepare(`
    INSERT INTO booking_status_history (id, booking_id, from_status, to_status, reason, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(newId('bsh'), bookingId, fromStatus || null, toStatus, reason, nowIso());
  if (actorUserId) {
    try {
      opsRepo.recordActivity({
        actorUserId, entityType: 'booking', entityId: bookingId,
        action: 'sales_routing', description: (fromStatus || 'new') + ' -> ' + toStatus + ': ' + reason
      });
    } catch (_) {}
  }
}

function setStatus(bookingId, next, reason) {
  const current = db.prepare('SELECT status FROM bookings WHERE id = ?').get(bookingId);
  db.prepare('UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?').run(next, nowIso(), bookingId);
  history(bookingId, current ? current.status : null, next, reason);
}

/**
 * Route a customer's request to a company.
 *
 * - no booking yet: one is created for that company, with its snapshot, its
 *   travelers, its contract and its schedule;
 * - a booking exists and is still open: it moves to the new company;
 * - the previous company rejected it (status cancelled): a fresh booking is
 *   created for the new company and the old one keeps its own history, so the
 *   rejection is not erased.
 *
 * Either way the commission is the employee's fixed amount for today, frozen
 * on the accrual, and the accrual is idempotent per booking and employee.
 */
function routeBooking(user, body = {}) {
  const employee = employeeFor(user);
  const companyId = body.companyId || body.company_id;
  if (!companyId) throw new SalesError('COMPANY_REQUIRED', 'companyId is required.', 400);
  const company = companiesRepo.getCompany(companyId);
  if (!company) throw new SalesError('COMPANY_NOT_FOUND', 'Company not found.', 404);

  const bookingId = body.bookingId || body.booking_id || null;
  const requestId = body.requestId || body.request_id || null;
  if (!bookingId && !requestId) throw new SalesError('REQUEST_REQUIRED', 'requestId or bookingId is required.', 400);

  let request = null;
  if (requestId) request = getRequest(user, requestId);

  let booking = bookingId ? db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId) : null;
  if (bookingId && (!booking || booking.sales_user_id !== employee.user_id)) {
    throw new SalesError('BOOKING_NOT_FOUND', 'Booking not found.', 404);
  }
  let previous = null;
  if (!booking && request) {
    const existing = db.prepare(`
      SELECT * FROM bookings WHERE request_id = ? AND status NOT IN ('cancelled','refunded') ORDER BY created_at DESC LIMIT 1
    `).get(request.id);
    booking = existing || null;
    if (!booking) {
      // A company rejection leaves the booking cancelled: that one is the source
      // we copy the travelers and the plan from when sales routes it again.
      previous = db.prepare(`
        SELECT * FROM bookings WHERE request_id = ? ORDER BY created_at DESC LIMIT 1
      `).get(request.id) || null;
    }
  }

  let target;
  let action;

  if (booking && !['cancelled', 'refunded'].includes(booking.status)) {
    const fromStatus = booking.status;
    db.prepare('UPDATE bookings SET company_id = ?, sales_user_id = ?, status = ?, updated_at = ? WHERE id = ?')
      .run(company.id, employee.user_id, 'pending_company', nowIso(), booking.id);
    history(booking.id, fromStatus, 'pending_company', 'routed_to_company:' + company.id, user.id);
    target = booking;
    action = 'moved';
  } else {
    const programId = body.programId || body.program_id
      || (booking ? booking.program_id : (request ? request.program_id : null));
    if (!programId) throw new SalesError('PROGRAM_REQUIRED', 'programId is required.', 400);
    const program = catalogRepo.getProgram(programId);
    if (!program) throw new SalesError('PROGRAM_NOT_FOUND', 'Program not found.', 404);

    const source = booking || previous || null;
    const travelersCount = Number(body.travelersCount || body.travelers_count
      || (source ? source.travelers_count : (request ? request.travelers_count : 1))) || 1;
    const planType = body.planType || body.plan_type
      || (source && source.payment_plan_type ? source.payment_plan_type : 'deposit_balance');
    const travelers = source
      ? db.prepare('SELECT full_name, relation, birth_date, passport_number, passport_country FROM booking_travelers WHERE booking_id = ? ORDER BY is_primary DESC, created_at ASC').all(source.id)
      : [];

    target = bookingsRepo.createBooking({
      personId: request ? request.person_id || db.prepare('SELECT person_id FROM requests WHERE id = ?').get(request.id).person_id : null,
      companyId: company.id,
      programId: program.id,
      requestId: request ? request.id : (source ? source.request_id : null),
      travelersCount,
      planType,
      salesUserId: employee.user_id,
      travelers
    });
    setStatus(target.id, 'pending_company', 'routed_to_company:' + company.id + (source ? ' (re-routed after ' + source.reference + ')' : ''));
    if (source) {
      history(source.id, source.status, source.status, 'superseded_by:' + target.reference, user.id);
    }
    action = source ? 're_routed' : 'created';
  }

  // The request and the opportunity move with the booking.
  const linkedRequestId = request ? request.id : target.request_id;
  if (linkedRequestId) {
    db.prepare(`UPDATE requests SET status = 'booking_in_progress', updated_at = ? WHERE id = ?`).run(nowIso(), linkedRequestId);
    const opp = db.prepare('SELECT * FROM opportunities WHERE request_id = ?').get(linkedRequestId);
    if (opp) {
      db.prepare('UPDATE opportunities SET stage = ?, owner_user_id = ?, updated_at = ? WHERE id = ?')
        .run('booking_in_progress', employee.user_id, nowIso(), opp.id);
    } else {
      db.prepare(`
        INSERT INTO opportunities (id, request_id, owner_user_id, stage, value_piastres, created_at, updated_at)
        VALUES (?, ?, ?, 'booking_in_progress', NULL, ?, ?)
      `).run(newId('opp'), linkedRequestId, employee.user_id, nowIso(), nowIso());
    }
  }

  // The commission: the employee's fixed amount today, frozen on the accrual.
  const term = commissionRepo.getTermForEmployeeAt(employee.user_id, nowIso());
  let accrual = null;
  if (term && Number(term.amount_piastres) > 0) {
    accrual = commissionRepo.createAccrual({
      bookingId: target.id,
      salesUserId: employee.user_id,
      termId: term.id,
      amountPiastres: Number(term.amount_piastres)
    });
  }

  try {
    opsRepo.notifyCompany({
      companyId: company.id,
      type: 'booking_routed',
      titleAr: 'حجز جديد موجّه إليكم',
      titleEn: 'A new booking routed to you',
      messageAr: 'تم توجيه الحجز ' + target.reference + ' إليكم. يرجى التأكيد أو التعديل أو الرفض.',
      messageEn: 'Booking ' + target.reference + ' was routed to you. Please confirm, amend or reject it.',
      bookingId: target.id,
      bookingReference: target.reference,
      programTitleAr: target.program_title_ar || null,
      amountPiastres: target.booking_value_piastres || null,
      actionUrl: '/company/bookings'
    });
  } catch (_) {}

  return {
    action,
    booking: getBooking(user, target.id),
    accrual: accrual ? {
      id: accrual.id,
      amount_piastres: accrual.amount_piastres,
      amount_egp: egp(accrual.amount_piastres),
      term_id: accrual.term_id,
      status: accrual.status
    } : null,
    note: accrual ? 'Commission is a fixed amount, frozen on this accrual.' : 'No commission term for this employee: nothing accrued.'
  };
}

/** The three conditions, each with the timestamp that proves it. */
function markAccrualCondition(user, bookingId, condition) {
  const employee = employeeFor(user);
  const accrual = db.prepare('SELECT * FROM sales_commission_accruals WHERE booking_id = ? AND sales_user_id = ?')
    .get(bookingId, employee.user_id);
  if (!accrual) throw new SalesError('ACCRUAL_NOT_FOUND', 'No accrual for this booking.', 404);
  const now = nowIso();
  const map = {
    booking_completed: ['booking_completed_at', 'pending_miqat_commission'],
    miqat_commission_received: ['miqat_commission_received_at', 'pending_company_transfer'],
    company_transfer_completed: ['company_transfer_completed_at', 'eligible']
  };
  const entry = map[condition];
  if (!entry) throw new SalesError('UNKNOWN_CONDITION', 'Unknown condition: ' + condition, 400);
  db.prepare(`
    UPDATE sales_commission_accruals
    SET ${entry[0]} = COALESCE(${entry[0]}, ?), status = ?, eligible_at = CASE WHEN ? = 'eligible' THEN COALESCE(eligible_at, ?) ELSE eligible_at END, updated_at = ?
    WHERE id = ?
  `).run(now, entry[1], entry[1], now, now, accrual.id);
  return db.prepare('SELECT * FROM sales_commission_accruals WHERE id = ?').get(accrual.id);
}

module.exports = {
  SalesError,
  employeeFor,
  currentTerm,
  listRequests,
  getRequest,
  listOpportunities,
  listLeads,
  listCustomers,
  listFollowups,
  listBookings,
  getBooking,
  listAccruals,
  routeBooking,
  markAccrualCondition
};
