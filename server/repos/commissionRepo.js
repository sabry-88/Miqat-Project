/**
 * COMMISSION REPOSITORY - what a sales employee earns per booking, and the
 * three-condition ladder that decides when it can be paid.
 */
const { db, nowIso, newId } = require('../database');

function addTerm({ id = null, employeeUserId, amountPiastres, currency = 'EGP', effectiveFrom,
                   effectiveTo = null, note = null, createdByUserId = null }) {
  const tid = id || newId('sct');
  db.prepare(`
    INSERT INTO sales_commission_terms (id, employee_user_id, amount_piastres, currency, effective_from,
                                        effective_to, note, created_by_user_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(tid, employeeUserId, amountPiastres, currency, effectiveFrom, effectiveTo, note, createdByUserId, nowIso());
  return db.prepare('SELECT * FROM sales_commission_terms WHERE id = ?').get(tid);
}

function getTermForEmployeeAt(employeeUserId, isoDate = null) {
  const day = String(isoDate || nowIso()).slice(0, 10);
  return db.prepare(`
    SELECT * FROM sales_commission_terms
    WHERE employee_user_id = ? AND effective_from <= ?
      AND (effective_to IS NULL OR effective_to >= ?)
    ORDER BY effective_from DESC LIMIT 1
  `).get(employeeUserId, day, day) || null;
}

function listTerms(employeeUserId) {
  return db.prepare('SELECT * FROM sales_commission_terms WHERE employee_user_id = ? ORDER BY effective_from DESC')
    .all(employeeUserId);
}

function createAccrual({ bookingId, salesUserId, termId = null, amountPiastres }) {
  const existing = db.prepare('SELECT * FROM sales_commission_accruals WHERE booking_id = ? AND sales_user_id = ?')
    .get(bookingId, salesUserId);
  if (existing) return existing;
  const id = newId('acc');
  db.prepare(`
    INSERT INTO sales_commission_accruals (id, booking_id, sales_user_id, term_id, amount_piastres, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'pending_booking_completion', ?, ?)
  `).run(id, bookingId, salesUserId, termId, amountPiastres, nowIso(), nowIso());
  return getAccrual(id);
}

function getAccrual(id) {
  return db.prepare('SELECT * FROM sales_commission_accruals WHERE id = ?').get(id) || null;
}

function getAccrualForBooking(bookingId) {
  return db.prepare('SELECT * FROM sales_commission_accruals WHERE booking_id = ?').get(bookingId) || null;
}

/** The admin ledger: every accrual with the employee and booking it is about. */
function listAccrualsForAdmin({ status = null, limit = 200 } = {}) {
  let sql = `
    SELECT a.id, a.booking_id, a.sales_user_id, a.amount_piastres, a.currency, a.status,
           a.booking_completed_at, a.miqat_commission_received_at, a.company_transfer_completed_at,
           a.eligible_at, a.approved_at, a.paid_at, a.created_at,
           u.name AS employee_ar, u.name_en AS employee_en, u.phone AS employee_phone,
           b.reference AS booking_reference
      FROM sales_commission_accruals a
      LEFT JOIN users u ON u.id = a.sales_user_id
      LEFT JOIN bookings b ON b.id = a.booking_id
     WHERE 1=1`;
  const params = [];
  if (status && status !== 'all') { sql += ' AND a.status = ?'; params.push(status); }
  sql += ' ORDER BY a.created_at DESC LIMIT ?';
  params.push(Math.min(Math.max(Number(limit) || 200, 1), 500));
  return db.prepare(sql).all(...params);
}

function listAccruals({ salesUserId = null, status = null } = {}) {
  let sql = 'SELECT * FROM sales_commission_accruals WHERE 1=1';
  const params = [];
  if (salesUserId) { sql += ' AND sales_user_id = ?'; params.push(salesUserId); }
  if (status && status !== 'all') { sql += ' AND status = ?'; params.push(status); }
  sql += ' ORDER BY created_at DESC';
  return db.prepare(sql).all(...params);
}

/**
 * Recompute the ladder from real records. The three conditions are:
 *   1. the booking is completed
 *   2. Miqat has received its own commission (the ledger says so)
 *   3. the balance has been transferred to the company (settlement executed)
 */
function refreshAccrual(bookingId) {
  const accrual = getAccrualForBooking(bookingId);
  if (!accrual) return null;
  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId);
  const settlement = db.prepare(`
    SELECT * FROM company_settlements WHERE booking_id = ? AND status IN ('executed','confirmed')
    ORDER BY created_at DESC LIMIT 1
  `).get(bookingId);
  const commissionReceived = db.prepare(`
    SELECT COUNT(*) AS c FROM ledger_entries
    WHERE booking_id = ? AND account_code = 'miqat_commission_income' AND direction = 'credit'
  `).get(bookingId).c > 0;

  const bookingCompletedAt = booking && booking.completed_at ? booking.completed_at : null;
  const commissionAt = commissionReceived ? nowIso() : null;
  const transferAt = settlement && settlement.executed_at ? settlement.executed_at : null;

  let status = 'pending_booking_completion';
  if (bookingCompletedAt) status = 'pending_miqat_commission';
  if (bookingCompletedAt && commissionAt) status = 'pending_company_transfer';
  if (bookingCompletedAt && commissionAt && transferAt) status = 'eligible';

  db.prepare(`
    UPDATE sales_commission_accruals
    SET status = ?, booking_completed_at = ?, miqat_commission_received_at = ?,
        company_transfer_completed_at = ?, eligible_at = CASE WHEN ? = 'eligible' THEN COALESCE(eligible_at, ?) ELSE eligible_at END,
        updated_at = ?
    WHERE id = ?
  `).run(status, bookingCompletedAt, commissionAt, transferAt, status, nowIso(), nowIso(), accrual.id);
  return getAccrual(accrual.id);
}

function setAccrualStatus(id, status, { approvedByUserId = null, paidAt = null } = {}) {
  db.prepare(`
    UPDATE sales_commission_accruals
    SET status = ?, approved_by_user_id = COALESCE(?, approved_by_user_id),
        approved_at = CASE WHEN ? = 'approved' THEN COALESCE(approved_at, ?) ELSE approved_at END,
        paid_at = COALESCE(?, paid_at), updated_at = ?
    WHERE id = ?
  `).run(status, approvedByUserId, status, nowIso(), paidAt, nowIso(), id);
  return getAccrual(id);
}

function createPayout({ employeeUserId, periodStart, periodEnd }) {
  const id = newId('cpo');
  db.prepare(`
    INSERT INTO commission_payouts (id, employee_user_id, period_start, period_end, total_piastres, status, created_at)
    VALUES (?, ?, ?, ?, 0, 'draft', ?)
  `).run(id, employeeUserId, periodStart, periodEnd, nowIso());
  return db.prepare('SELECT * FROM commission_payouts WHERE id = ?').get(id);
}

/**
 * What is left of one commission. A commission can be paid in more than one
 * entry, so the remaining amount is the accrual's amount minus the sum of every
 * item against it, across every payout. Nothing is stored: it is read from the
 * rows that make it, so it cannot drift.
 */
function accrualRemaining(accrualId) {
  const accrual = getAccrual(accrualId);
  if (!accrual) return null;
  const paid = db.prepare('SELECT COALESCE(SUM(amount_piastres), 0) AS total FROM commission_payout_items WHERE accrual_id = ?')
    .get(accrualId).total;
  return { amount_piastres: accrual.amount_piastres, paid_piastres: paid,
           remaining_piastres: Math.max(0, accrual.amount_piastres - paid) };
}

function payoutItemError(code, extra) {
  const err = new Error(code);
  err.code = code;
  Object.assign(err, extra || {});
  return err;
}

/**
 * The invariant that protects the money, in the last place every writer goes
 * through: the sum of the item amounts against one accrual can never exceed that
 * accrual's amount. A route can check first and say it nicely; this refuses
 * anyway, so a caller that adds an item directly still cannot overpay.
 */
function addPayoutItem({ payoutId, accrualId, amountPiastres }) {
  const amount = Number(amountPiastres);
  if (!Number.isInteger(amount) || amount <= 0) throw payoutItemError('PAYOUT_AMOUNT_INVALID');
  const left = accrualRemaining(accrualId);
  if (!left) throw payoutItemError('ACCRUAL_NOT_FOUND');
  if (amount > left.remaining_piastres) {
    throw payoutItemError('PAYOUT_EXCEEDS_ACCRUAL', { remaining_piastres: left.remaining_piastres });
  }
  db.prepare('INSERT INTO commission_payout_items (id, payout_id, accrual_id, amount_piastres) VALUES (?, ?, ?, ?)')
    .run(newId('cpi'), payoutId, accrualId, amount);
  db.prepare('UPDATE commission_payouts SET total_piastres = total_piastres + ? WHERE id = ?').run(amount, payoutId);
  return accrualRemaining(accrualId);
}

/**
 * Record a payout against the commissions it draws on. The amount is the sum of
 * the chosen items and is never taken from the caller: a typed amount and the
 * items would disagree the moment one of them changed.
 */
function recordPayout({ employeeUserId, periodStart, periodEnd, items, createdByUserId = null }) {
  const chosen = Array.isArray(items) ? items.filter((i) => i && i.accrual_id) : [];
  if (!chosen.length) throw payoutItemError('PAYOUT_ITEMS_REQUIRED');
  if (!employeeUserId) throw payoutItemError('EMPLOYEE_REQUIRED');
  for (const item of chosen) {
    const accrual = getAccrual(item.accrual_id);
    if (!accrual) throw payoutItemError('ACCRUAL_NOT_FOUND');
    if (accrual.sales_user_id !== employeeUserId) throw payoutItemError('ACCRUAL_NOT_THIS_EMPLOYEE');
    if (accrual.status !== 'approved' && accrual.status !== 'eligible') {
      throw payoutItemError('ACCRUAL_NOT_PAYABLE', { status: accrual.status });
    }
  }
  const payout = createPayout({ employeeUserId, periodStart, periodEnd });
  try {
    for (const item of chosen) addPayoutItem({ payoutId: payout.id, accrualId: item.accrual_id, amountPiastres: item.amount_piastres });
  } catch (err) {
    // A payout that could not take all its items leaves nothing behind.
    db.prepare('DELETE FROM commission_payout_items WHERE payout_id = ?').run(payout.id);
    db.prepare('DELETE FROM commission_payouts WHERE id = ?').run(payout.id);
    throw err;
  }
  return getPayout(payout.id);
}

/**
 * A draft that was not approved can be deleted. An approved or paid row cannot:
 * the decision and the money are already recorded, and the refusal names the
 * state the row is in.
 */
function deleteDraftPayout(id) {
  const payout = getPayout(id);
  if (!payout) throw payoutItemError('PAYOUT_NOT_FOUND');
  if (payout.status !== 'draft') throw payoutItemError('PAYOUT_NOT_DELETABLE', { status: payout.status });
  db.prepare('DELETE FROM commission_payout_items WHERE payout_id = ?').run(id);
  db.prepare('DELETE FROM commission_payouts WHERE id = ?').run(id);
  return payout;
}

function getPayout(id) {
  return db.prepare('SELECT * FROM commission_payouts WHERE id = ?').get(id) || null;
}

/**
 * The commission a payout draws from, and what is left of it. Nothing here is
 * stored: the commission is the sum of the employee's accruals in the payout's
 * own period, and what is already committed is the sum of the other approved or
 * paid payouts over the same period. The remaining balance is the difference.
 */
function payoutBalance(payout) {
  if (!payout) return null;
  const commission = db.prepare(`
    SELECT COALESCE(SUM(amount_piastres), 0) AS total
    FROM sales_commission_accruals
    WHERE sales_user_id = ? AND date(created_at) BETWEEN date(?) AND date(?)
  `).get(payout.employee_user_id, payout.period_start, payout.period_end).total;
  const committed = db.prepare(`
    SELECT COALESCE(SUM(total_piastres), 0) AS total
    FROM commission_payouts
    WHERE employee_user_id = ? AND id <> ? AND status IN ('approved','paid')
      AND period_start = ? AND period_end = ?
  `).get(payout.employee_user_id, payout.id, payout.period_start, payout.period_end).total;
  return { commission_piastres: commission, committed_piastres: committed,
           remaining_piastres: Math.max(0, commission - committed) };
}

// One decision on a draft payout. The table has no rejected state, so the only
// decision it can hold is the approval; a second call is refused by the route.
function approvePayout(id, approverUserId) {
  db.prepare(`
    UPDATE commission_payouts SET status = 'approved', approved_by_user_id = ? WHERE id = ? AND status = 'draft'
  `).run(approverUserId, id);
  return getPayout(id);
}

function listPayouts(employeeUserId = null) {
  if (employeeUserId) return db.prepare('SELECT * FROM commission_payouts WHERE employee_user_id = ? ORDER BY created_at DESC').all(employeeUserId);
  return db.prepare('SELECT * FROM commission_payouts ORDER BY created_at DESC').all();
}

// --- salaries --------------------------------------------------------------
function setSalary({ userId, monthlySalaryPiastres, effectiveFrom, effectiveTo = null, createdByUserId = null }) {
  const id = newId('slr');
  db.prepare(`
    INSERT INTO employee_compensation (id, user_id, monthly_salary_piastres, effective_from, effective_to, created_by_user_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, userId, monthlySalaryPiastres, effectiveFrom, effectiveTo, createdByUserId, nowIso());
  return db.prepare('SELECT * FROM employee_compensation WHERE id = ?').get(id);
}

function getSalaryAt(userId, isoDate = null) {
  const day = String(isoDate || nowIso()).slice(0, 10);
  return db.prepare(`
    SELECT * FROM employee_compensation WHERE user_id = ? AND effective_from <= ?
      AND (effective_to IS NULL OR effective_to >= ?) ORDER BY effective_from DESC LIMIT 1
  `).get(userId, day, day) || null;
}

function createPayroll({ userId, year, month, salaryPiastres, bonusPiastres = 0, deductionsPiastres = 0 }) {
  const id = newId('prl');
  const net = salaryPiastres + bonusPiastres - deductionsPiastres;
  db.prepare(`
    INSERT INTO payroll_records (id, user_id, period_year, period_month, salary_piastres, bonus_piastres,
                                 deductions_piastres, net_piastres, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)
  `).run(id, userId, year, month, salaryPiastres, bonusPiastres, deductionsPiastres, net, nowIso());
  return db.prepare('SELECT * FROM payroll_records WHERE id = ?').get(id);
}

function listPayroll({ userId = null, year = null, month = null } = {}) {
  let sql = 'SELECT * FROM payroll_records WHERE 1=1';
  const params = [];
  if (userId) { sql += ' AND user_id = ?'; params.push(userId); }
  if (year) { sql += ' AND period_year = ?'; params.push(year); }
  if (month) { sql += ' AND period_month = ?'; params.push(month); }
  sql += ' ORDER BY period_year DESC, period_month DESC';
  return db.prepare(sql).all(...params);
}

module.exports = {
  getPayout,
  payoutBalance,
  approvePayout,
  addTerm, getTermForEmployeeAt, listTerms,
  createAccrual, getAccrual, getAccrualForBooking, listAccruals, listAccrualsForAdmin, refreshAccrual, setAccrualStatus,
  createPayout, addPayoutItem, listPayouts,
  accrualRemaining, recordPayout, deleteDraftPayout,
  setSalary, getSalaryAt, createPayroll, listPayroll
};
