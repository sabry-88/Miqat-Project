/**
 * MIQAT PLATFORM - ACCOUNTS PORTAL
 *
 * Everything an accounts employee can see and do, and nothing else. Six areas,
 * all read from the database (there is no prototype data file behind them):
 *   payments awaiting verification, refund requests, company settlements,
 *   ledger entries, payroll records, reconciliation cases.
 *
 * The money rules enforced here:
 *   - verifying a payment allocates it against its schedule line and writes a
 *     balanced ledger entry group; rejecting it writes the reason and notifies
 *     the customer;
 *   - a refund is full by default, partial only for a large amount, and only an
 *     administrator can approve one - accounts prepares, never approves;
 *   - a company settlement exists only after the customer's booking is closed
 *     and paid, for exactly what the customer paid minus Miqat's commission;
 *   - the ledger is append-only (the schema triggers refuse UPDATE and DELETE);
 *   - payroll is the monthly salary from employee_compensation plus the sales
 *     commissions that are eligible and still unpaid.
 */
'use strict';

const { db, nowIso, newId } = require('./database');
const moneyRepo = require('./repos/moneyRepo');
const opsRepo = require('./repos/opsRepo');

const ACCOUNTS_ROLES = ['accounts_employee', 'accountant'];

/**
 * A partial refund is only allowed when the customer paid at least this much.
 * The number is the owner's, not the code's: it lives in
 * app_settings.partial_refund_min_piastres and can be changed from the admin
 * screens without touching this file. 1,000,000 piastres = 10,000 EGP.
 */
const PARTIAL_REFUND_DEFAULT_MIN_PIASTRES = 1000000;

function partialRefundMinPiastres() {
  const row = db.prepare("SELECT value FROM app_settings WHERE key = 'partial_refund_min_piastres'").get();
  const n = row ? Number(row.value) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : PARTIAL_REFUND_DEFAULT_MIN_PIASTRES;
}

/** Kept for callers that only want the default; the live rule is the function above. */
const PARTIAL_REFUND_MIN_PIASTRES = PARTIAL_REFUND_DEFAULT_MIN_PIASTRES;

class AccountsError extends Error {
  constructor(code, message, status = 400, details = null) {
    super(message || code);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

const egp = (piastres) => Math.round(Number(piastres) || 0) / 100;

function staffFor(user) {
  if (!user || !user.id) throw new AccountsError('AUTH_REQUIRED', 'Sign in first.', 401);
  if ((user.status || 'active') !== 'active') throw new AccountsError('ACCOUNT_INACTIVE', 'This account is not active.', 403);
  if (!ACCOUNTS_ROLES.includes(user.role) && user.role !== 'admin' && user.role !== 'super_admin') {
    throw new AccountsError('FORBIDDEN_ROLE', 'The accounts portal is for the accounts role.', 403);
  }
  return user;
}

function adminOnly(user, what) {
  if (!user || (user.role !== 'admin' && user.role !== 'super_admin')) {
    throw new AccountsError('ADMIN_ONLY', 'Only an administrator can ' + what + '.', 403);
  }
  return user;
}

function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch (_) {}
    throw err;
  }
}

/* ------------------------------------------------------------------ reads */

const VERIFICATION_QUEUE = `
  SELECT p.id, p.reference, p.booking_id, p.schedule_id, p.method, p.amount_piastres,
         p.gateway_fee_piastres, p.currency, p.status, p.verification_status, p.external_reference,
         p.fee_charged_to, p.created_at, p.paid_at,
         b.reference AS booking_reference, b.status AS booking_status, b.company_id,
         c.name_ar AS company_name_ar, c.name_en AS company_name_en,
         per.full_name AS customer_name, per.phone AS customer_phone,
         (SELECT COALESCE(SUM(s.amount_piastres),0) FROM payment_schedule s JOIN payment_plans pp ON pp.id = s.payment_plan_id WHERE pp.booking_id = p.booking_id) AS booking_due_piastres
    FROM payments p
    JOIN bookings b ON b.id = p.booking_id
    LEFT JOIN companies c ON c.id = b.company_id
    LEFT JOIN persons per ON per.id = p.payer_person_id
   WHERE p.verification_status = 'pending_review'
   ORDER BY p.created_at ASC
   LIMIT 200`;

function listVerificationQueue(user) {
  staffFor(user);
  return db.prepare(VERIFICATION_QUEUE).all().map((row) => Object.assign({}, row, {
    amount_egp: egp(row.amount_piastres),
    gateway_fee_egp: egp(row.gateway_fee_piastres),
    booking_due_egp: egp(row.booking_due_piastres)
  }));
}

const REFUND_LIST = `
  SELECT r.*, b.reference AS booking_reference, b.status AS booking_status, b.company_id,
         p.reference AS payment_reference, p.method AS payment_method,
         per.full_name AS customer_name, per.phone AS customer_phone,
         a.id AS approval_id, a.status AS approval_status,
         requester.name AS requested_by_name, approver.name AS approved_by_name,
         c.name_ar AS company_ar, c.name_en AS company_en
    FROM refunds r
    JOIN bookings b ON b.id = r.booking_id
    JOIN payments p ON p.id = r.payment_id
    LEFT JOIN companies c ON c.id = b.company_id
    LEFT JOIN persons per ON per.id = b.person_id
    LEFT JOIN approvals a ON a.target_type = 'refund' AND a.target_id = r.id
    LEFT JOIN users requester ON requester.id = r.requested_by_user_id
    LEFT JOIN users approver ON approver.id = r.approved_by_user_id
   ORDER BY r.created_at DESC
   LIMIT 200`;

function listRefunds(user) {
  staffFor(user);
  return db.prepare(REFUND_LIST).all().map((row) => Object.assign({}, row, {
    amount_egp: egp(row.amount_piastres),
    needs_admin_approval: row.status === 'requested'
  }));
}

const SETTLEMENT_LIST = `
  SELECT s.*, b.reference AS booking_reference, b.status AS booking_status,
         b.person_id AS customer_id,
         p.full_name AS customer_name, p.phone AS customer_phone,
         c.name_ar AS company_name_ar, c.name_en AS company_name_en,
         pr.title_ar AS program_ar, pr.title_en AS program_en,
         snap.booking_value_piastres AS booking_value_piastres,
         preparer.name AS prepared_by_name, approver.name AS approved_by_name
    FROM company_settlements s
    JOIN bookings b ON b.id = s.booking_id
    LEFT JOIN persons p ON p.id = b.person_id
    LEFT JOIN companies c ON c.id = s.company_id
    LEFT JOIN programs pr ON pr.id = b.program_id
    LEFT JOIN booking_snapshots snap ON snap.booking_id = b.id
    LEFT JOIN users preparer ON preparer.id = s.prepared_by_user_id
    LEFT JOIN users approver ON approver.id = s.approved_by_user_id
   ORDER BY s.created_at DESC
   LIMIT 200`;

/**
 * A settlement as the register table reads it. Every figure is a stored one:
 * what the customer paid Miqat, the commission taken out of it and the net
 * payable. The part of the program value the customer settled with the company
 * directly is the remainder, so it is subtracted here rather than invented.
 * The company's own confirmation of that remainder has no column, so it is
 * reported as null and the screen says so instead of showing a state.
 */
function settlementRow(row) {
  const value = Number(row.booking_value_piastres) || 0;
  const paid = Number(row.customer_paid_piastres) || 0;
  return Object.assign({}, row, {
    amount_egp: egp(row.amount_piastres),
    customer_paid_egp: egp(row.customer_paid_piastres),
    miqat_commission_egp: egp(row.miqat_commission_piastres),
    booking_value_egp: egp(value),
    direct_paid_piastres: Math.max(0, value - paid),
    direct_paid_egp: egp(Math.max(0, value - paid)),
    company_confirmation: null
  });
}

function listSettlements(user) {
  staffFor(user);
  return db.prepare(SETTLEMENT_LIST).all().map(settlementRow);
}

function getSettlement(user, id) {
  staffFor(user);
  const row = db.prepare(`
    SELECT s.*, b.reference AS booking_reference, b.status AS booking_status,
           b.person_id AS customer_id,
           p.full_name AS customer_name, p.phone AS customer_phone,
           c.name_ar AS company_name_ar, c.name_en AS company_name_en,
           pr.title_ar AS program_ar, pr.title_en AS program_en,
           snap.booking_value_piastres AS booking_value_piastres,
           preparer.name AS prepared_by_name, approver.name AS approved_by_name,
           confirmer.name AS confirmed_by_name
      FROM company_settlements s
      JOIN bookings b ON b.id = s.booking_id
      LEFT JOIN persons p ON p.id = b.person_id
      LEFT JOIN companies c ON c.id = s.company_id
      LEFT JOIN programs pr ON pr.id = b.program_id
      LEFT JOIN booking_snapshots snap ON snap.booking_id = b.id
      LEFT JOIN users preparer ON preparer.id = s.prepared_by_user_id
      LEFT JOIN users confirmer ON confirmer.id = s.confirmed_by_user_id
      LEFT JOIN users approver ON approver.id = s.approved_by_user_id
     WHERE s.id = ? OR s.reference = ?`).get(id, id);
  if (!row) throw new AccountsError('SETTLEMENT_NOT_FOUND', 'No such settlement.', 404);
  return settlementRow(row);
}

function listLedger(user, filters = {}) {
  staffFor(user);
  const limit = Math.min(Number(filters.limit) || 200, 1000);
  const entries = moneyRepo.listLedger({
    bookingId: filters.bookingId || null,
    accountCode: filters.accountCode || null,
    limit
  });
  return entries.map((e) => Object.assign({}, e, { amount_egp: egp(e.amount_piastres) }));
}

/** Per-account net balance plus the proof that every group is balanced. */
function ledgerBalances(user) {
  staffFor(user);
  const accounts = db.prepare('SELECT code, name_ar, name_en, kind FROM ledger_accounts ORDER BY code').all();
  const balances = accounts.map((a) => Object.assign({}, a, {
    net_piastres: moneyRepo.accountBalance(a.code),
    net_egp: egp(moneyRepo.accountBalance(a.code))
  }));
  const totals = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount_piastres ELSE 0 END),0) AS debit,
           COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount_piastres ELSE 0 END),0) AS credit
      FROM ledger_entries`).get();
  const unbalanced = db.prepare(`
    SELECT entry_group_id,
           SUM(CASE WHEN direction = 'debit' THEN amount_piastres ELSE -amount_piastres END) AS net
      FROM ledger_entries GROUP BY entry_group_id
    HAVING net <> 0`).all();
  return {
    accounts: balances,
    debit_total_piastres: totals.debit,
    credit_total_piastres: totals.credit,
    balanced: totals.debit === totals.credit && unbalanced.length === 0,
    unbalanced_groups: unbalanced
  };
}

function listReconciliation(user) {
  staffFor(user);
  return db.prepare(`
    SELECT r.*, b.reference AS booking_reference, p.reference AS payment_reference,
           s.reference AS settlement_reference, u.name AS owner_name
      FROM reconciliation_cases r
      LEFT JOIN bookings b ON b.id = r.booking_id
      LEFT JOIN payments p ON p.id = r.payment_id
      LEFT JOIN company_settlements s ON s.id = r.settlement_id
      LEFT JOIN users u ON u.id = r.owner_user_id
     ORDER BY CASE r.status WHEN 'open' THEN 0 WHEN 'investigating' THEN 1 ELSE 2 END, r.created_at DESC
     LIMIT 200`).all().map((row) => Object.assign({}, row, {
      difference_egp: egp(row.difference_piastres)
    }));
}

/* --------------------------------------------------------------- payroll */

function periodBounds(year, month) {
  const y = Number(year), m = Number(month);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new AccountsError('BAD_PERIOD', 'A payroll year between 2000 and 2100 is required.');
  if (!Number.isInteger(m) || m < 1 || m > 12) throw new AccountsError('BAD_PERIOD', 'A payroll month between 1 and 12 is required.');
  const start = y + '-' + String(m).padStart(2, '0') + '-01';
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  const end = nextY + '-' + String(nextM).padStart(2, '0') + '-01';
  return { year: y, month: m, start, end, label: y + '-' + String(m).padStart(2, '0') };
}

/** The salary in force for that month, from employee_compensation. */
function salaryFor(userId, bounds) {
  const row = db.prepare(`
    SELECT monthly_salary_piastres, currency, effective_from, effective_to
      FROM employee_compensation
     WHERE user_id = ?
       AND effective_from < ?
       AND (effective_to IS NULL OR effective_to >= ?)
     ORDER BY effective_from DESC LIMIT 1`).get(userId, bounds.end, bounds.start);
  return row || null;
}

/** Sales commissions that are eligible (or already approved) and not yet paid. */
function eligibleCommissionsFor(userId) {
  return db.prepare(`
    SELECT COALESCE(SUM(amount_piastres),0) AS total, COUNT(*) AS n
      FROM sales_commission_accruals
     WHERE sales_user_id = ?
       AND status IN ('eligible','approved')
       AND paid_at IS NULL`).get(userId);
}

function payrollLines(bounds) {
  const users = db.prepare(`
    SELECT DISTINCT u.id, u.name AS full_name, u.role, sp.employee_code
      FROM users u
      JOIN employee_compensation ec ON ec.user_id = u.id
      LEFT JOIN staff_profiles sp ON sp.user_id = u.id
     WHERE u.status = 'active'
       AND ec.effective_from < ?
       AND (ec.effective_to IS NULL OR ec.effective_to >= ?)
     ORDER BY u.name`).all(bounds.end, bounds.start);
  return users.map((u) => {
    const salary = salaryFor(u.id, bounds);
    const commissions = eligibleCommissionsFor(u.id);
    const salaryPiastres = salary ? salary.monthly_salary_piastres : 0;
    const bonusPiastres = commissions.total;
    const deductionsPiastres = 0;
    return {
      user_id: u.id,
      full_name: u.full_name,
      role: u.role,
      employee_code: u.employee_code,
      salary_piastres: salaryPiastres,
      bonus_piastres: bonusPiastres,
      deductions_piastres: deductionsPiastres,
      net_piastres: salaryPiastres + bonusPiastres - deductionsPiastres,
      salary_egp: egp(salaryPiastres),
      bonus_egp: egp(bonusPiastres),
      net_egp: egp(salaryPiastres + bonusPiastres - deductionsPiastres),
      commission_count: commissions.n,
      effective_from: salary ? salary.effective_from : null
    };
  });
}

function listPayroll(user, filters = {}) {
  staffFor(user);
  const now = new Date();
  const bounds = periodBounds(filters.year || now.getFullYear(), filters.month || now.getMonth() + 1);
  const records = db.prepare(`
    SELECT pr.*, u.name AS full_name, u.role, sp.employee_code, approver.name AS approved_by_name
      FROM payroll_records pr
      JOIN users u ON u.id = pr.user_id
      LEFT JOIN staff_profiles sp ON sp.user_id = u.id
      LEFT JOIN users approver ON approver.id = pr.approved_by_user_id
     WHERE pr.period_year = ? AND pr.period_month = ?
     ORDER BY u.name`).all(bounds.year, bounds.month);
  return {
    period: bounds.label,
    records: records.map((r) => Object.assign({}, r, {
      salary_egp: egp(r.salary_piastres),
      bonus_egp: egp(r.bonus_piastres),
      deductions_egp: egp(r.deductions_piastres),
      net_egp: egp(r.net_piastres)
    })),
    preview: payrollLines(bounds)
  };
}

function runPayroll(user, body = {}) {
  staffFor(user);
  const bounds = periodBounds(body.year, body.month);
  const lines = payrollLines(bounds);
  const written = tx(() => {
    const out = [];
    for (const line of lines) {
      const existing = db.prepare('SELECT * FROM payroll_records WHERE user_id = ? AND period_year = ? AND period_month = ?')
        .get(line.user_id, bounds.year, bounds.month);
      if (existing) {
        if (existing.status !== 'draft') { out.push(existing); continue; }
        db.prepare(`UPDATE payroll_records SET salary_piastres = ?, bonus_piastres = ?, deductions_piastres = ?, net_piastres = ?
                     WHERE id = ?`).run(line.salary_piastres, line.bonus_piastres, line.deductions_piastres, line.net_piastres, existing.id);
        out.push(db.prepare('SELECT * FROM payroll_records WHERE id = ?').get(existing.id));
      } else {
        const id = newId('pay');
        db.prepare(`INSERT INTO payroll_records (id, user_id, period_year, period_month, salary_piastres, bonus_piastres,
                     deductions_piastres, net_piastres, status, created_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)`)
          .run(id, line.user_id, bounds.year, bounds.month, line.salary_piastres, line.bonus_piastres,
               line.deductions_piastres, line.net_piastres, nowIso());
        out.push(db.prepare('SELECT * FROM payroll_records WHERE id = ?').get(id));
      }
    }
    return out;
  });
  const total = written.reduce((sum, r) => sum + r.net_piastres, 0);
  return { period: bounds.label, records: written, total_net_piastres: total, total_net_egp: egp(total) };
}

/** Only an administrator approves a payroll run; approving posts the expense. */
function approvePayroll(user, payrollId) {
  staffFor(user);
  adminOnly(user, 'approve a payroll record');
  const record = db.prepare('SELECT * FROM payroll_records WHERE id = ?').get(payrollId);
  if (!record) throw new AccountsError('PAYROLL_NOT_FOUND', 'No such payroll record.', 404);
  if (record.status !== 'draft') throw new AccountsError('PAYROLL_ALREADY_DECIDED', 'This payroll record is already ' + record.status + '.');
  return tx(() => {
    db.prepare(`UPDATE payroll_records SET status = 'approved', approved_by_user_id = ? WHERE id = ?`).run(user.id, payrollId);
    const entries = [];
    if (record.salary_piastres > 0) {
      entries.push({ accountCode: 'salary_expense', direction: 'debit', amountPiastres: record.salary_piastres, payrollId, description: 'Payroll salary ' + record.period_year + '-' + record.period_month });
    }
    if (record.bonus_piastres > 0) {
      entries.push({ accountCode: 'sales_commission_expense', direction: 'debit', amountPiastres: record.bonus_piastres, payrollId, description: 'Payroll sales commission ' + record.period_year + '-' + record.period_month });
    }
    const total = record.salary_piastres + record.bonus_piastres - record.deductions_piastres;
    entries.push({ accountCode: 'cash_miqat', direction: 'credit', amountPiastres: total, payrollId, description: 'Payroll net ' + record.period_year + '-' + record.period_month });
    const groupId = moneyRepo.postGroup(entries);
    opsRepo.recordActivity({ actorUserId: user.id, entityType: 'payroll_record', entityId: payrollId, action: 'payroll_approved', description: 'Payroll approved for ' + record.period_year + '-' + record.period_month });
    return { record: db.prepare('SELECT * FROM payroll_records WHERE id = ?').get(payrollId), ledger_group_id: groupId };
  });
}

/* ------------------------------------------------- payment verification */

function cashAccountFor(method) {
  if (method === 'cash') return 'cash_miqat';
  if (method === 'bank_transfer') return 'bank_miqat';
  return 'gateway_clearing';
}

function nextScheduleLine(payment) {
  if (payment.schedule_id) {
    const line = db.prepare('SELECT * FROM payment_schedule WHERE id = ?').get(payment.schedule_id);
    if (line) return line;
  }
  const lineFor = (onlyUnpaid) => db.prepare(`
    SELECT s.* FROM payment_schedule s JOIN payment_plans pp ON pp.id = s.payment_plan_id
     WHERE pp.booking_id = ?` + (onlyUnpaid ? " AND s.status <> 'paid'" : '') + `
     ORDER BY s.sequence ` + (onlyUnpaid ? 'ASC' : 'DESC') + ' LIMIT 1').get(payment.booking_id);
  return lineFor(true) || lineFor(false);
}

function verifyPayment(user, reference, body = {}) {
  staffFor(user);
  const payment = db.prepare('SELECT * FROM payments WHERE reference = ? OR id = ?').get(reference, reference);
  if (!payment) throw new AccountsError('PAYMENT_NOT_FOUND', 'No such payment.', 404);
  if (payment.verification_status === 'verified') throw new AccountsError('PAYMENT_ALREADY_VERIFIED', 'This payment is already verified.');
  if (payment.verification_status === 'flagged') throw new AccountsError('PAYMENT_FLAGGED', 'This payment was rejected; it cannot be verified.');
  const line = nextScheduleLine(payment);
  if (!line) throw new AccountsError('PAYMENT_SCHEDULE_MISSING', 'This booking has no payment schedule line to allocate against.');
  const note = body.note ? String(body.note).slice(0, 500) : null;
  const amount = payment.amount_piastres;
  const fee = payment.fee_charged_to === 'customer' ? payment.gateway_fee_piastres : 0;
  const cashAccount = cashAccountFor(payment.method);

  return tx(() => {
    moneyRepo.updatePayment(payment.id, {
      status: 'paid',
      verification_status: 'verified',
      verification_notes: note,
      verified_by_user_id: user.id,
      verified_at: nowIso(),
      paid_at: nowIso()
    });
    moneyRepo.allocate({ paymentId: payment.id, scheduleId: line.id, amountPiastres: amount });
    const entries = [
      { accountCode: cashAccount, direction: 'debit', amountPiastres: amount + fee, bookingId: payment.booking_id, paymentId: payment.id, description: 'Payment ' + payment.reference + ' verified' },
      { accountCode: 'company_payable', direction: 'credit', amountPiastres: amount, bookingId: payment.booking_id, paymentId: payment.id, description: 'Payable to company for ' + payment.reference }
    ];
    if (fee > 0) {
      entries.push({ accountCode: 'gateway_clearing', direction: 'credit', amountPiastres: fee, bookingId: payment.booking_id, paymentId: payment.id, description: 'Gateway fee charged to customer on ' + payment.reference });
    }
    const groupId = moneyRepo.postGroup(entries);
    opsRepo.recordActivity({ actorUserId: user.id, entityType: 'payment', entityId: payment.id, action: 'payment_verified', description: 'Payment ' + payment.reference + ' verified and allocated' });
    const scheduleAfter = db.prepare('SELECT * FROM payment_schedule WHERE id = ?').get(line.id);
    // The money arriving here is the same money as a gateway confirmation, so the
    // administrator hears about a booking that is now finished and paid in full.
    try { require('./repos/bookingsRepo').notifyReadyToClose(payment.booking_id); } catch (_) {}
    return {
      payment: db.prepare('SELECT * FROM payments WHERE id = ?').get(payment.id),
      allocation: { schedule_id: line.id, schedule_sequence: line.sequence, amount_piastres: amount, schedule_status: scheduleAfter ? scheduleAfter.status : null, schedule_paid_piastres: scheduleAfter ? scheduleAfter.paid_piastres : null },
      ledger_group_id: groupId
    };
  });
}

function rejectPayment(user, reference, body = {}) {
  staffFor(user);
  const payment = db.prepare('SELECT * FROM payments WHERE reference = ? OR id = ?').get(reference, reference);
  if (!payment) throw new AccountsError('PAYMENT_NOT_FOUND', 'No such payment.', 404);
  if (payment.verification_status === 'verified') throw new AccountsError('PAYMENT_ALREADY_VERIFIED', 'A verified payment cannot be rejected.');
  const reason = (body.note || body.reason || '').toString().trim();
  if (!reason) throw new AccountsError('REJECTION_REASON_REQUIRED', 'A rejection needs a written reason.');
  return tx(() => {
    moneyRepo.updatePayment(payment.id, {
      verification_status: 'flagged',
      verification_notes: reason.slice(0, 500),
      verified_by_user_id: user.id,
      verified_at: nowIso()
    });
    const booking = db.prepare('SELECT person_id, reference FROM bookings WHERE id = ?').get(payment.booking_id);
    const person = booking ? db.prepare('SELECT id AS user_id FROM users WHERE person_id = ?').get(booking.person_id) : null;
    let notified = false;
    if (person && person.user_id) {
      opsRepo.notifyUser({
        recipientUserId: person.user_id,
        portal: 'customer',
        category: 'payment_rejected',
        titleAr: 'لم نتمكن من تأكيد الدفعة',
        titleEn: 'We could not confirm your payment',
        bodyAr: 'السبب: ' + reason,
        bodyEn: 'Reason: ' + reason,
        entityType: 'payment',
        entityId: payment.id,
        priority: 'high',
        requiresAction: true
      });
      notified = true;
    }
    opsRepo.recordActivity({ actorUserId: user.id, entityType: 'payment', entityId: payment.id, action: 'payment_rejected', description: 'Payment ' + payment.reference + ' rejected: ' + reason });
    return { payment: db.prepare('SELECT * FROM payments WHERE id = ?').get(payment.id), reason, customer_notified: notified };
  });
}

/* ------------------------------------------------------------- refunds */

function prepareRefund(user, body = {}) {
  staffFor(user);
  const reference = body.paymentReference || body.paymentId;
  if (!reference) throw new AccountsError('PAYMENT_REQUIRED', 'Say which payment is being refunded.');
  const payment = db.prepare('SELECT * FROM payments WHERE reference = ? OR id = ?').get(reference, reference);
  if (!payment) throw new AccountsError('PAYMENT_NOT_FOUND', 'No such payment.', 404);
  if (payment.status !== 'paid') throw new AccountsError('PAYMENT_NOT_PAID', 'Only a paid payment can be refunded.');
  const fee = payment.fee_charged_to === 'customer' ? payment.gateway_fee_piastres : 0;
  const fullAmount = payment.amount_piastres + fee;
  const refundType = body.refundType === 'partial' ? 'partial' : 'full';
  let amount = fullAmount;
  if (refundType === 'partial') {
    const floor = partialRefundMinPiastres();
    if (fullAmount < floor) {
      throw new AccountsError('PARTIAL_ONLY_FOR_LARGE_AMOUNT',
        'A partial refund is only allowed when the customer paid at least ' + egp(floor) + ' EGP; this payment is ' + egp(fullAmount) + ' EGP. Refund it in full.',
        400, { partial_refund_min_piastres: floor });
    }
    amount = Math.round(Number(body.amountPiastres) || 0);
    if (!(amount > 0) || amount >= fullAmount) {
      throw new AccountsError('PARTIAL_AMOUNT_INVALID', 'A partial refund needs an amount above zero and below the ' + egp(fullAmount) + ' EGP the customer paid.');
    }
  }
  const reason = (body.reason || '').toString().trim();
  if (!reason) throw new AccountsError('REFUND_REASON_REQUIRED', 'A refund needs a written reason.');
  const existing = db.prepare("SELECT * FROM refunds WHERE payment_id = ? AND status IN ('requested','approved')").get(payment.id);
  if (existing) throw new AccountsError('REFUND_ALREADY_OPEN', 'This payment already has a refund in progress (' + existing.reference + ').');

  return tx(() => {
    const refund = moneyRepo.createRefund({
      reference: 'MQT-REF-' + Date.now() + '-' + String(Math.floor(Math.random() * 9000) + 1000),
      bookingId: payment.booking_id,
      paymentId: payment.id,
      amountPiastres: amount,
      reason: reason.slice(0, 500),
      refundType,
      requestedByUserId: user.id,
      currency: payment.currency
    });
    const approval = moneyRepo.createApproval({ targetType: 'refund', targetId: refund.id, requestedByUserId: user.id });
    db.prepare('UPDATE approvals SET note = ? WHERE id = ?').run((refundType === 'partial' ? 'Partial refund ' : 'Full refund ') + egp(amount) + ' EGP: ' + reason.slice(0, 200), approval.id);
    opsRepo.recordActivity({ actorUserId: user.id, entityType: 'refund', entityId: refund.id, action: 'refund_prepared', description: 'Refund prepared for payment ' + payment.reference });
    return {
      refund: moneyRepo.getRefund(refund.id),
      approval: db.prepare('SELECT * FROM approvals WHERE id = ?').get(approval.id),
      amount_egp: egp(amount),
      needs_admin_approval: true
    };
  });
}

function decideRefund(user, refundId, body = {}) {
  staffFor(user);
  adminOnly(user, 'approve or reject a refund');
  // Resolve the way every other refund route does: by id or by the reference the
  // screens show. This route was the only one that accepted the id alone, so the
  // approve button on the refund page answered 404 for the refund it was showing.
  const refund = refundRow(refundId);
  if (refund.status !== 'requested') throw new AccountsError('REFUND_ALREADY_DECIDED', 'This refund is already ' + refund.status + '.');
  const openDispute = db.prepare("SELECT * FROM refund_disputes WHERE refund_id = ? AND status = 'open' LIMIT 1").get(refund.id);
  if (openDispute) {
    throw new AccountsError('REFUND_DISPUTE_OPEN', 'This refund has an open dispute. Resolve it before approving or rejecting.', 409, { dispute_id: openDispute.id });
  }
  const approval = db.prepare("SELECT * FROM approvals WHERE target_type = 'refund' AND target_id = ? ORDER BY created_at DESC LIMIT 1").get(refund.id);
  if (approval && approval.requested_by_user_id === user.id) {
    throw new AccountsError('SELF_APPROVAL_FORBIDDEN', 'The employee who prepared this refund cannot approve it.');
  }
  const approved = body.approved === true || body.decision === 'approve';
  const note = body.note ? String(body.note).slice(0, 500) : null;
  const amount = refund.amount_piastres;

  if (!approved) {
    return tx(() => {
      moneyRepo.decideRefund(refund.id, { approved: false, approvedByUserId: user.id, note });
      if (approval) moneyRepo.decideApproval(approval.id, { approved: false, approvedByUserId: user.id, note });
      opsRepo.recordActivity({ actorUserId: user.id, entityType: 'refund', entityId: refund.id, action: 'refund_rejected', description: 'Refund rejected' });
      return { refund: moneyRepo.getRefund(refund.id), ledger_group_id: null };
    });
  }

  const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(refund.payment_id);
  const cashAccount = payment ? cashAccountFor(payment.method) : 'cash_miqat';
  return tx(() => {
    moneyRepo.decideRefund(refund.id, { approved: true, approvedByUserId: user.id, note });
    if (approval) moneyRepo.decideApproval(approval.id, { approved: true, approvedByUserId: user.id, note });
    const groupId = moneyRepo.postGroup([
      { accountCode: 'customer_refund_payable', direction: 'debit', amountPiastres: amount, bookingId: refund.booking_id, paymentId: refund.payment_id, refundId: refund.id, description: 'Refund ' + refund.reference + ' approved' },
      { accountCode: cashAccount, direction: 'credit', amountPiastres: amount, bookingId: refund.booking_id, paymentId: refund.payment_id, refundId: refund.id, description: 'Refund ' + refund.reference + ' paid out' }
    ]);
    // Approving a refund is not paying it: the refund stays approved until a
    // transfer is recorded, and only the transfer may write executed_at and move
    // the payment and the booking. What the approval does is tell the customer.
    if (payment) {
      const person = db.prepare('SELECT u.id AS user_id FROM bookings b JOIN users u ON u.person_id = b.person_id WHERE b.id = ?').get(refund.booking_id);
      if (person && person.user_id) {
        opsRepo.notifyUser({
          recipientUserId: person.user_id,
          portal: 'customer',
          category: 'refund_approved',
          titleAr: 'تمت الموافقة على استرداد المبلغ',
          titleEn: 'Your refund was approved',
          bodyAr: 'سيتم إرجاع ' + egp(amount) + ' جنيه إلى وسيلة الدفع الأصلية.',
          bodyEn: egp(amount) + ' EGP will return to the original payment method.',
          entityType: 'refund',
          entityId: refund.id,
          priority: 'normal'
        });
      }
    }
    opsRepo.recordActivity({ actorUserId: user.id, entityType: 'refund', entityId: refund.id, action: 'refund_approved', description: 'Refund approved for ' + egp(amount) + ' EGP' });
    return { refund: moneyRepo.getRefund(refund.id), ledger_group_id: groupId, amount_egp: egp(amount) };
  });
}

/* --------------------------------------------------------- settlements */

function settlementEligibility(bookingId) {
  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId);
  if (!booking) throw new AccountsError('BOOKING_NOT_FOUND', 'No such booking.', 404);
  const due = db.prepare('SELECT COALESCE(SUM(s.amount_piastres),0) AS s FROM payment_schedule s JOIN payment_plans pp ON pp.id = s.payment_plan_id WHERE pp.booking_id = ?').get(bookingId).s;
  const paid = db.prepare("SELECT COALESCE(SUM(amount_piastres),0) AS s FROM payments WHERE booking_id = ? AND status = 'paid' AND verification_status = 'verified'").get(bookingId).s;
  const closed = booking.status === 'completed';
  return { booking, due, paid, closed, fullyPaid: due > 0 && paid >= due };
}

function prepareSettlement(user, body = {}) {
  staffFor(user);
  const bookingId = body.bookingId;
  if (!bookingId) throw new AccountsError('BOOKING_REQUIRED', 'Say which booking is being settled.');
  const state = settlementEligibility(bookingId);
  if (!state.closed) {
    throw new AccountsError('SETTLEMENT_BOOKING_NOT_CLOSED',
      'The booking is ' + state.booking.status + '. A settlement exists only after the customer has closed the booking.', 409,
      { booking_status: state.booking.status });
  }
  if (!state.fullyPaid) {
    throw new AccountsError('SETTLEMENT_BOOKING_NOT_PAID',
      'The customer has paid ' + egp(state.paid) + ' of ' + egp(state.due) + ' EGP. A settlement needs the booking paid in full.', 409,
      { paid_piastres: state.paid, due_piastres: state.due });
  }
  const existing = db.prepare("SELECT * FROM company_settlements WHERE booking_id = ? AND status IN ('prepared','approved','executed','confirmed')").get(bookingId);
  if (existing) throw new AccountsError('SETTLEMENT_ALREADY_EXISTS', 'This booking already has settlement ' + existing.reference + '.', 409, { settlement_id: existing.id });

  return tx(() => {
    let settlement;
    try {
      settlement = moneyRepo.prepareSettlement({ bookingId, preparedByUserId: user.id });
    } catch (err) {
      if (/CHECK constraint/i.test(String(err && err.message))) {
        throw new AccountsError('SETTLEMENT_AMOUNT_MISMATCH', 'The settlement amount does not equal what the customer paid minus Miqat commission; the database refused it.', 409);
      }
      throw err;
    }
    const expected = settlement.customer_paid_piastres - settlement.miqat_commission_piastres;
    if (settlement.amount_piastres !== expected) {
      throw new AccountsError('SETTLEMENT_AMOUNT_MISMATCH', 'Settlement amount ' + settlement.amount_piastres + ' does not equal customer paid minus commission (' + expected + ').', 409);
    }
    opsRepo.recordActivity({ actorUserId: user.id, entityType: 'company_settlement', entityId: settlement.id, action: 'settlement_prepared', description: 'Settlement prepared for booking ' + state.booking.reference });
    return {
      settlement,
      amount_egp: egp(settlement.amount_piastres),
      customer_paid_egp: egp(settlement.customer_paid_piastres),
      miqat_commission_egp: egp(settlement.miqat_commission_piastres)
    };
  });
}

function approveSettlement(user, settlementId) {
  staffFor(user);
  adminOnly(user, 'approve a company settlement');
  const settlement = moneyRepo.getSettlement(settlementId);
  if (!settlement) throw new AccountsError('SETTLEMENT_NOT_FOUND', 'No such settlement.', 404);
  if (settlement.status !== 'prepared') throw new AccountsError('SETTLEMENT_NOT_PREPARED', 'This settlement is ' + settlement.status + '.');
  return tx(() => {
    const updated = moneyRepo.approveSettlement(settlementId, { approvedByUserId: user.id });
    const groupId = moneyRepo.postGroup([
      { accountCode: 'company_payable', direction: 'debit', amountPiastres: settlement.amount_piastres, bookingId: settlement.booking_id, settlementId, description: 'Settlement ' + settlement.reference + ' approved' },
      { accountCode: 'bank_miqat', direction: 'credit', amountPiastres: settlement.amount_piastres, bookingId: settlement.booking_id, settlementId, description: 'Settlement ' + settlement.reference + ' to be transferred' }
    ]);
    return { settlement: updated, ledger_group_id: groupId };
  });
}

function executeSettlement(user, settlementId, body = {}) {
  staffFor(user);
  adminOnly(user, 'execute a company settlement');
  const settlement = moneyRepo.getSettlement(settlementId);
  if (!settlement) throw new AccountsError('SETTLEMENT_NOT_FOUND', 'No such settlement.', 404);
  if (settlement.status !== 'approved') throw new AccountsError('SETTLEMENT_NOT_APPROVED', 'Only an approved settlement can be executed.');
  return tx(() => {
    const updated = moneyRepo.executeSettlement(settlementId, { bankReference: body.bankReference || null });
    const company = db.prepare('SELECT user_id FROM company_users WHERE company_id = ? ORDER BY is_primary DESC LIMIT 1').get(settlement.company_id);
    if (company && company.user_id) {
      opsRepo.notifyUser({
        recipientUserId: company.user_id,
        portal: 'company',
        category: 'settlement_executed',
        titleAr: 'تم تحويل مستحقات الحجز',
        titleEn: 'Your booking settlement was transferred',
        bodyAr: 'المبلغ: ' + egp(settlement.amount_piastres) + ' جنيه.',
        bodyEn: 'Amount: ' + egp(settlement.amount_piastres) + ' EGP.',
        entityType: 'company_settlement',
        entityId: settlementId,
        priority: 'normal'
      });
    }
    return { settlement: updated };
  });
}

/**
 * The ladder's last rung: the company confirming it received the settlement.
 * Only an executed settlement can be confirmed, the confirmation is terminal,
 * and it writes one entry naming who recorded it and when. Nothing else moves:
 * the transfer happened at execution, so this records a receipt and closes the
 * settlement rather than sending anything.
 */
function confirmSettlement(user, id, body = {}) {
  staffFor(user);
  const row = getSettlement(user, id);
  if (!row) throw new AccountsError('SETTLEMENT_NOT_FOUND', 'No such settlement.', 404);
  if (row.status === 'confirmed') throw new AccountsError('SETTLEMENT_ALREADY_CONFIRMED', 'This settlement is already confirmed.', 409);
  if (row.status !== 'executed') {
    throw new AccountsError('SETTLEMENT_NOT_EXECUTED', 'Only an executed settlement can be confirmed; this one is ' + row.status + '.', 409, { status: row.status });
  }
  const note = String(body.note || body.reference || '').trim().slice(0, 500) || null;
  const now = nowIso();
  return tx(() => {
    const updated = moneyRepo.confirmSettlement(row.id, { confirmedByUserId: user.id, note });
    opsRepo.recordActivity({
      actorUserId: user.id,
      entityType: 'company_settlement',
      entityId: row.id,
      action: 'settlement_confirmed',
      description: 'Company confirmed receipt of settlement ' + row.reference + ' at ' + now + ', recorded by ' + (user.name || user.id) + '.'
    });
    return { settlement: settlementDetail(user, row.id), confirmed_at: updated.confirmed_at };
  });
}

/* ------------------------------------------ opening a reconciliation case
 *
 * The owner's rule: the accounts desk opens a case by hand, from the centre, and the
 * permission to do it is one a person holds deliberately (reconciliation.create). Nothing
 * creates a case on its own: no import, no detector, no seed inside the product.
 */

function createReconciliationCase(user, body = {}) {
  staffFor(user);
  const kind = String(body.kind || '').trim();
  const KINDS = ['booking', 'payment', 'transfer', 'refund', 'expense', 'payroll'];
  if (KINDS.indexOf(kind) === -1) {
    throw new AccountsError('CASE_KIND_REQUIRED', 'Say what the difference is against: ' + KINDS.join(', ') + '.');
  }
  const difference = Number(body.differencePiastres !== undefined ? body.differencePiastres : body.difference_piastres);
  if (!Number.isFinite(difference) || Math.round(difference) === 0) {
    throw new AccountsError('CASE_DIFFERENCE_REQUIRED', 'A reconciliation case needs a difference that is not zero.');
  }
  const explanation = String(body.explanation || body.reason || '').trim();
  if (!explanation) {
    throw new AccountsError('CASE_EXPLANATION_REQUIRED', 'A reconciliation case needs a written explanation.');
  }
  const bookingId = body.bookingId || body.booking_id || null;
  if (bookingId && !db.prepare('SELECT id FROM bookings WHERE id = ?').get(bookingId)) {
    throw new AccountsError('BOOKING_NOT_FOUND', 'No booking with that id.', 404);
  }
  const paymentId = body.paymentId || body.payment_id || null;
  if (paymentId && !db.prepare('SELECT id FROM payments WHERE id = ?').get(paymentId)) {
    throw new AccountsError('PAYMENT_NOT_FOUND', 'No payment with that id.', 404);
  }
  const settlementId = body.settlementId || body.settlement_id || null;
  if (settlementId && !db.prepare('SELECT id FROM company_settlements WHERE id = ?').get(settlementId)) {
    throw new AccountsError('SETTLEMENT_NOT_FOUND', 'No settlement with that id.', 404);
  }

  return tx(() => {
    const id = newId('rc');
    const now = nowIso();
    db.prepare(`INSERT INTO reconciliation_cases
        (id, kind, booking_id, payment_id, settlement_id, difference_piastres, explanation,
         status, owner_user_id, created_by_user_id, created_at)
      VALUES (?,?,?,?,?,?,?,'open',?,?,?)`).run(
      id, kind, bookingId, paymentId, settlementId, Math.round(difference), explanation.slice(0, 2000),
      user.id, user.id, now);
    // The append-only ledger, the same one the status writer writes to: opening a case is an
    // act, and who opened it has to be answerable from the ledger and not only from a column.
    db.prepare(`INSERT INTO audit_log (id, actor_user_id, actor_role, action, entity_type, entity_id,
                                        before_json, after_json, reason, created_at)
      VALUES (?, ?, ?, 'reconciliation_case.created', 'reconciliation_case', ?, NULL, ?, ?, ?)`).run(
      newId('aud'), user.id, user.role || null, id,
      JSON.stringify({ status: 'open', kind, difference_piastres: Math.round(difference), booking_id: bookingId, payment_id: paymentId, settlement_id: settlementId, created_by_user_id: user.id }),
      explanation.slice(0, 500), now);
    opsRepo.recordActivity({
      actorUserId: user.id, entityType: 'reconciliation_case', entityId: id,
      action: 'reconciliation_case.created',
      description: 'Case opened by hand: ' + kind + ' difference ' + Math.round(difference) + ' piastres — ' + explanation.slice(0, 200)
    });
    return { case: db.prepare('SELECT * FROM reconciliation_cases WHERE id = ?').get(id) };
  });
}

/* ------------------------------------------ the refund workflow, step by step
 *
 * The detail page offers ten actions. Each one is a real rule here, not a UI
 * gesture:
 *   - notes are append-only rows with the author and the time;
 *   - changing the amount a customer is owed goes through the admin approval
 *     path and the previous amount stays on the adjustment row;
 *   - a dispute is a state on the refund, and no refund is approved while one
 *     is open;
 *   - "we sent the money" and "the customer confirmed receiving it" are two
 *     facts with their own timestamps;
 *   - a reminder is a stored due date plus who it is waiting on;
 *   - approve and return stay admin-only.
 */

function refundRow(refundId) {
  const refund = db.prepare('SELECT * FROM refunds WHERE id = ? OR reference = ?').get(refundId, refundId);
  if (!refund) throw new AccountsError('REFUND_NOT_FOUND', 'No such refund.', 404);
  return refund;
}

function getRefundDetail(user, refundId) {
  staffFor(user);
  const refund = refundRow(refundId);
  const booking = db.prepare('SELECT b.*, p.full_name AS customer_name, p.phone AS customer_phone, p.email AS customer_email FROM bookings b LEFT JOIN persons p ON p.id = b.person_id WHERE b.id = ?').get(refund.booking_id);
  const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(refund.payment_id);
  const approvals = db.prepare("SELECT a.*, u.name AS requested_by_name, d.name AS approved_by_name FROM approvals a LEFT JOIN users u ON u.id = a.requested_by_user_id LEFT JOIN users d ON d.id = a.approved_by_user_id WHERE a.target_type = 'refund' AND a.target_id = ? ORDER BY a.created_at").all(refund.id);
  const notes = db.prepare('SELECT n.*, u.name AS author_name FROM refund_notes n LEFT JOIN users u ON u.id = n.author_user_id WHERE n.refund_id = ? ORDER BY n.created_at').all(refund.id);
  const adjustments = db.prepare('SELECT a.*, u.name AS requested_by_name FROM refund_adjustments a LEFT JOIN users u ON u.id = a.requested_by_user_id WHERE a.refund_id = ? ORDER BY a.created_at').all(refund.id);
  const disputes = db.prepare('SELECT * FROM refund_disputes WHERE refund_id = ? ORDER BY opened_at').all(refund.id);
  const ledger = db.prepare('SELECT * FROM ledger_entries WHERE refund_id = ? ORDER BY occurred_at').all(refund.id);
  const activity = db.prepare("SELECT e.*, u.name AS actor_name FROM activity_events e LEFT JOIN users u ON u.id = e.actor_user_id WHERE e.entity_type = 'refund' AND e.entity_id = ? ORDER BY e.created_at").all(refund.id);
  const openDispute = disputes.find((d) => d.status === 'open') || null;
  const requester = refund.requested_by_user_id
    ? db.prepare('SELECT name FROM users WHERE id = ?').get(refund.requested_by_user_id)
    : null;
  // The booking's own payments, so the audit table lists rows the table holds
  // instead of two fixed rows with invented references and methods.
  const bookingPayments = booking ? db.prepare(`SELECT id, reference, method, amount_piastres, status, verification_status, created_at, paid_at
      FROM payments WHERE booking_id = ? ORDER BY created_at`).all(booking.id).map((p) => Object.assign({}, p, {
        amount_egp: egp(p.amount_piastres)
      })) : [];

  // The commercial context of the booking the money came from. These are the
  // numbers the accounts employee has to check the refund against, so they are
  // read from the booking, its frozen snapshot and its payments - never guessed.
  const context = booking ? db.prepare(`SELECT pr.title_ar AS program_ar, pr.title_en AS program_en, t.departure_date, t.return_date,
      (SELECT booking_value_piastres FROM booking_snapshots WHERE booking_id = b.id) AS booking_value_piastres
    FROM bookings b LEFT JOIN programs pr ON pr.id = b.program_id LEFT JOIN trips t ON t.id = b.trip_id WHERE b.id = ?`).get(booking.id) : null;
  const company = booking ? db.prepare('SELECT id, name_ar, name_en FROM companies WHERE id = ?').get(booking.company_id) : null;
  const cancellation = booking ? db.prepare('SELECT id, reason, status, created_at FROM booking_cancellations WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1').get(booking.id) : null;
  const money = booking ? db.prepare(`SELECT
      COALESCE(SUM(CASE WHEN status IN ('paid','partially_refunded') THEN amount_piastres ELSE 0 END), 0) AS paid_piastres,
      COALESCE(SUM(CASE WHEN verification_status = 'verified' THEN amount_piastres ELSE 0 END), 0) AS verified_piastres,
      COALESCE(SUM(CASE WHEN verification_status = 'pending_review' THEN amount_piastres ELSE 0 END), 0) AS pending_piastres
    FROM payments WHERE booking_id = ?`).get(booking.id) : { paid_piastres: 0, verified_piastres: 0, pending_piastres: 0 };
  const earlier = db.prepare("SELECT COALESCE(SUM(amount_piastres), 0) AS s FROM refunds WHERE booking_id = ? AND id <> ? AND status = 'paid'").get(refund.booking_id, refund.id);
  // Everything that actually left on this request, from its own executions.
  const executions = moneyRepo.executionsFor(refund.id);
  const executedPiastres = moneyRepo.executedTotal(refund.id);
  const approvedAdjustment = adjustments.filter((a) => a.status === 'approved').slice(-1)[0] || null;
  const maxRefundable = Math.max(0, money.verified_piastres - earlier.s);

  return {
    refund: Object.assign({}, refund, {
      amount_egp: egp(refund.amount_piastres),
      requested_by_name: requester ? requester.name : null,
      can_be_approved: refund.status === 'requested' && !openDispute,
      blocked_by_dispute: Boolean(openDispute)
    }),
    payments: bookingPayments,
    booking: booking ? {
      id: booking.id, reference: booking.reference, status: booking.status,
      customer_name: booking.customer_name, customer_phone: booking.customer_phone,
      customer_email: booking.customer_email,
      company_id: booking.company_id,
      program_ar: context ? context.program_ar : null,
      program_en: context ? context.program_en : null,
      departure_date: context ? context.departure_date : null,
      return_date: context ? context.return_date : null,
      travelers_count: booking.travelers_count,
      booking_value_piastres: context ? (context.booking_value_piastres || 0) : 0
    } : null,
    company: company ? { id: company.id, name_ar: company.name_ar, name_en: company.name_en } : null,
    cancellation: cancellation ? {
      id: cancellation.id, reason: cancellation.reason, status: cancellation.status, created_at: cancellation.created_at
    } : null,
    payment: payment ? {
      id: payment.id, reference: payment.reference, method: payment.method, status: payment.status,
      amount_piastres: payment.amount_piastres, gateway_fee_piastres: payment.gateway_fee_piastres,
      amount_egp: egp(payment.amount_piastres), gateway_fee_egp: egp(payment.gateway_fee_piastres)
    } : null,
    financials: {
      booking_total_piastres: context ? (context.booking_value_piastres || 0) : 0,
      total_paid_piastres: money.paid_piastres,
      eligible_approved_piastres: money.verified_piastres,
      pending_payments_piastres: money.pending_piastres,
      previous_refunds_piastres: earlier.s,
      policy_deduction_piastres: 0,
      max_refundable_piastres: maxRefundable,
      requested_piastres: refund.amount_piastres,
      // A figure the row does not hold stays null: the page prints a dash. A
      // zero here would read as "measured: nothing", which is a different claim.
      approved_piastres: (refund.status === 'approved' || refund.status === 'paid') ? refund.amount_piastres : null,
      // What actually left, and what is left to leave: the executions, not the row's
      // own amount. A split payment shows the part that has gone, not the whole request.
      actually_refunded_piastres: executedPiastres > 0 ? executedPiastres : null,
      remaining_piastres: (refund.status === 'approved' || refund.status === 'paid')
        ? Math.max(0, refund.amount_piastres - executedPiastres)
        : null,
      requested_exceeds_limit: refund.amount_piastres > maxRefundable,
      adjustment: approvedAdjustment ? {
        previous_amount_piastres: approvedAdjustment.previous_amount_piastres,
        new_amount_piastres: approvedAdjustment.new_amount_piastres,
        reason: approvedAdjustment.reason,
        approved_at: approvedAdjustment.decided_at
      } : null
    },
    approvals,
    notes,
    adjustments: adjustments.map((a) => Object.assign({}, a, {
      previous_amount_egp: egp(a.previous_amount_piastres),
      new_amount_egp: egp(a.new_amount_piastres)
    })),
    disputes,
    ledger: ledger.map((e) => Object.assign({}, e, { amount_egp: egp(e.amount_piastres) })),
    activity,
    // "sent" is any recorded execution; the timestamp is the last one. Reading the
    // single legacy column made a split payment look unsent until it closed.
    transfer: {
      transferred_at: executions.length ? executions[executions.length - 1].executed_at : null,
      transfer_reference: executions.length ? (executions[executions.length - 1].bank_reference || null) : null,
      customer_confirmed_at: refund.customer_confirmed_at || null,
      sent: executions.length > 0,
      confirmed: Boolean(refund.customer_confirmed_at),
      executions: executions.length,
      executed_piastres: executedPiastres,
      remaining_piastres: Math.max(0, refund.amount_piastres - executedPiastres)
    },
    // Every actual transfer, in order. The old shape was one pair of columns on the
    // refund row, so a split payment could only ever show one line.
    // Why this account cannot record a transfer on this request, in words, on the
    // request itself. It names the rule and what is needed; it never lists who holds
    // the permission, and it changes nothing.
    separation_of_duties: (refund.approved_by_user_id && refund.approved_by_user_id === user.id
      && refund.status === 'approved')
      ? {
        blocked: true,
        code: 'SEPARATION_OF_DUTIES',
        message_ar: 'أنت اللي اعتمدت الطلب ده، فمش مسموح لك تسجل تحويله. لازم حساب تاني معاه صلاحية تسجيل التحويل (refunds.transfer) يسجله.',
        message_en: 'You approved this request, so you cannot record its transfer. A different account holding the transfer permission (refunds.transfer) has to record it.'
      }
      : null,
    transfers: executions.map((e) => ({
      id: e.id,
      transfer_reference: e.bank_reference || null,
      transferred_at: e.executed_at,
      amount_piastres: e.amount_piastres,
      amount_egp: egp(e.amount_piastres),
      method: e.method || null,
      recorded_by: e.executed_by_user_id || null,
      recorded_by_name: (e.executed_by_user_id
        ? (db.prepare('SELECT name FROM users WHERE id = ?').get(e.executed_by_user_id) || {}).name || null
        : null),
      failed_at: e.failed_at || null,
      failure_reason: e.failure_reason || null,
      source: e.source,
      customer_confirmed_at: refund.customer_confirmed_at || null
    })),
    executions: moneyRepo.executionsFor(refund.id),
    request_totals: refundRequestTotals(refund.id),
    reminder: { due_at: refund.reminder_due_at || null, waiting_on: refund.reminder_waiting_on || null }
  };
}

function addRefundNote(user, refundId, body = {}) {
  staffFor(user);
  const refund = refundRow(refundId);
  const text = String(body.body || body.note || '').trim();
  if (!text) throw new AccountsError('NOTE_REQUIRED', 'A note needs text.');
  const id = newId('rnt');
  db.prepare('INSERT INTO refund_notes (id, refund_id, author_user_id, body, created_at) VALUES (?,?,?,?,?)')
    .run(id, refund.id, user.id, text.slice(0, 2000), nowIso());
  opsRepo.recordActivity({ actorUserId: user.id, entityType: 'refund', entityId: refund.id, action: 'refund_note_added', description: 'Internal note added to ' + refund.reference });
  return db.prepare('SELECT n.*, u.name AS author_name FROM refund_notes n LEFT JOIN users u ON u.id = n.author_user_id WHERE n.id = ?').get(id);
}

function requestRefundAdjustment(user, refundId, body = {}) {
  staffFor(user);
  const refund = refundRow(refundId);
  if (refund.status === 'paid') throw new AccountsError('REFUND_ALREADY_PAID', 'A paid refund cannot be adjusted.');
  const amount = Math.round(Number(body.amountPiastres) || 0);
  const reason = String(body.reason || '').trim();
  if (!(amount > 0)) throw new AccountsError('ADJUSTMENT_AMOUNT_REQUIRED', 'An adjustment needs a new amount in piastres.');
  if (!reason) throw new AccountsError('ADJUSTMENT_REASON_REQUIRED', 'An adjustment needs a written reason.');
  if (amount === refund.amount_piastres) throw new AccountsError('ADJUSTMENT_NO_CHANGE', 'The new amount is the same as the current one.');
  return tx(() => {
    db.prepare("UPDATE refund_adjustments SET status = 'superseded', decided_at = ? WHERE refund_id = ? AND status = 'pending'")
      .run(nowIso(), refund.id);
    const approval = moneyRepo.createApproval({ targetType: 'refund', targetId: refund.id, requestedByUserId: user.id });
    db.prepare('UPDATE approvals SET note = ? WHERE id = ?')
      .run('Refund adjustment ' + egp(refund.amount_piastres) + ' -> ' + egp(amount) + ' EGP: ' + reason.slice(0, 200), approval.id);
    const id = newId('radj');
    db.prepare(`INSERT INTO refund_adjustments (id, refund_id, previous_amount_piastres, new_amount_piastres, reason, status,
                 requested_by_user_id, approval_id, created_at) VALUES (?,?,?,?,?,'pending',?,?,?)`)
      .run(id, refund.id, refund.amount_piastres, amount, reason.slice(0, 500), user.id, approval.id, nowIso());
    opsRepo.recordActivity({ actorUserId: user.id, entityType: 'refund', entityId: refund.id, action: 'refund_adjustment_requested', description: 'Refund ' + refund.reference + ' adjustment requested' });
    return {
      adjustment: db.prepare('SELECT * FROM refund_adjustments WHERE id = ?').get(id),
      approval: db.prepare('SELECT * FROM approvals WHERE id = ?').get(approval.id),
      previous_amount_egp: egp(refund.amount_piastres),
      new_amount_egp: egp(amount),
      needs_admin_approval: true
    };
  });
}

function decideRefundAdjustment(user, adjustmentId, body = {}) {
  staffFor(user);
  adminOnly(user, 'approve a refund adjustment');
  const adjustment = db.prepare('SELECT * FROM refund_adjustments WHERE id = ?').get(adjustmentId);
  if (!adjustment) throw new AccountsError('ADJUSTMENT_NOT_FOUND', 'No such adjustment.', 404);
  if (adjustment.status !== 'pending') throw new AccountsError('ADJUSTMENT_ALREADY_DECIDED', 'This adjustment is already ' + adjustment.status + '.');
  const approved = body.approved === true || body.decision === 'approve';
  const note = body.note ? String(body.note).slice(0, 500) : null;
  return tx(() => {
    db.prepare('UPDATE refund_adjustments SET status = ?, approved_by_user_id = ?, decided_at = ? WHERE id = ?')
      .run(approved ? 'approved' : 'rejected', user.id, nowIso(), adjustmentId);
    if (adjustment.approval_id) {
      moneyRepo.decideApproval(adjustment.approval_id, { approved, approvedByUserId: user.id, note: note || adjustment.reason });
    }
    if (approved) {
      const refund = db.prepare('SELECT * FROM refunds WHERE id = ?').get(adjustment.refund_id);
      if (refund && refund.status !== 'paid') {
        db.prepare('UPDATE refunds SET amount_piastres = ? WHERE id = ?').run(adjustment.new_amount_piastres, refund.id);
      }
    }
    opsRepo.recordActivity({ actorUserId: user.id, entityType: 'refund', entityId: adjustment.refund_id, action: approved ? 'refund_adjustment_approved' : 'refund_adjustment_rejected', description: 'Adjustment ' + (approved ? 'approved' : 'rejected') });
    return {
      adjustment: db.prepare('SELECT * FROM refund_adjustments WHERE id = ?').get(adjustmentId),
      refund: db.prepare('SELECT * FROM refunds WHERE id = ?').get(adjustment.refund_id)
    };
  });
}

function openRefundDispute(user, refundId, body = {}) {
  staffFor(user);
  const refund = refundRow(refundId);
  const reason = String(body.reason || '').trim();
  if (!reason) throw new AccountsError('DISPUTE_REASON_REQUIRED', 'A dispute needs a written reason.');
  const open = db.prepare("SELECT id FROM refund_disputes WHERE refund_id = ? AND status = 'open'").get(refund.id);
  if (open) throw new AccountsError('DISPUTE_ALREADY_OPEN', 'This refund already has an open dispute.');
  const id = newId('rdis');
  db.prepare('INSERT INTO refund_disputes (id, refund_id, reason, status, opened_by_user_id, opened_at) VALUES (?,?,?,?,?,?)')
    .run(id, refund.id, reason.slice(0, 1000), 'open', user.id, nowIso());
  opsRepo.recordActivity({ actorUserId: user.id, entityType: 'refund', entityId: refund.id, action: 'refund_dispute_opened', description: 'Dispute opened on ' + refund.reference });
  return db.prepare('SELECT * FROM refund_disputes WHERE id = ?').get(id);
}

function resolveRefundDispute(user, refundId, body = {}) {
  staffFor(user);
  adminOnly(user, 'resolve a refund dispute');
  const refund = refundRow(refundId);
  const resolution = String(body.resolution || '').trim();
  if (!resolution) throw new AccountsError('DISPUTE_RESOLUTION_REQUIRED', 'A resolution needs a written explanation.');
  const dispute = db.prepare("SELECT * FROM refund_disputes WHERE refund_id = ? AND status = 'open' ORDER BY opened_at DESC LIMIT 1").get(refund.id);
  if (!dispute) throw new AccountsError('DISPUTE_NOT_OPEN', 'This refund has no open dispute.');
  db.prepare("UPDATE refund_disputes SET status = 'resolved', resolution = ?, resolved_by_user_id = ?, resolved_at = ? WHERE id = ?")
    .run(resolution.slice(0, 1000), user.id, nowIso(), dispute.id);
  opsRepo.recordActivity({ actorUserId: user.id, entityType: 'refund', entityId: refund.id, action: 'refund_dispute_resolved', description: 'Dispute resolved on ' + refund.reference });
  return db.prepare('SELECT * FROM refund_disputes WHERE id = ?').get(dispute.id);
}

/**
 * The owner's rule for when a booking closes: when the refunds actually executed
 * against it reach the amount its approved refund request approved. The sum, not
 * the number of instalments and not the number of transfers.
 *   - approved partial (less than the customer paid) and fully executed: closes.
 *   - approved full and only part executed: the booking stays where it is until
 *     the rest is executed.
 *   - a transfer that failed counts as nothing, so it can hold a booking open and
 *     can take back a closure it caused.
 * It changes no amount, no fee and no permission: it only decides the booking's
 * status, and it never sends money.
 */
const REFUND_CLOSED_REASON = 'approved refund executed in full';

/**
 * A request's own numbers: the amount it approved, and the sum of its executions
 * that were not marked failed. The closure test is per request, never against
 * another request on the same booking.
 */
function refundRequestTotals(refundId) {
  const row = db.prepare('SELECT id, amount_piastres, status FROM refunds WHERE id = ?').get(refundId);
  if (!row) return null;
  const executed = moneyRepo.executedTotal(refundId);
  return {
    refund_id: row.id,
    status: row.status,
    approved: Number(row.amount_piastres) || 0,
    executed,
    remaining: Math.max(0, (Number(row.amount_piastres) || 0) - executed),
    closed: executed >= (Number(row.amount_piastres) || 0)
  };
}

/**
 * A booking's own picture, built from its requests: every request that was
 * approved or paid, and whether each one has been executed in full. The booking
 * closes when it has at least one such request and every one of them is closed.
 * A rejected request is not counted at all.
 */
function refundTotalsForBooking(bookingId) {
  const reqs = db.prepare("SELECT id FROM refunds WHERE booking_id = ? AND status IN ('approved','paid') ORDER BY created_at").all(bookingId);
  const requests = reqs.map((r) => refundRequestTotals(r.id)).filter(Boolean);
  return {
    requests,
    approved: requests.reduce((n, r) => n + r.approved, 0),
    executed: requests.reduce((n, r) => n + r.executed, 0),
    all_closed: requests.length > 0 && requests.every((r) => r.closed)
  };
}

function applyRefundClosure(bookingId, actorUserId = null) {
  const totals = refundTotalsForBooking(bookingId);
  const booking = db.prepare('SELECT id, status FROM bookings WHERE id = ?').get(bookingId);
  if (!booking) return totals;
  const reached = totals.all_closed;
  const now = nowIso();
  if (reached && ['cancelled', 'refunded', 'disputed'].indexOf(booking.status) === -1) {
    db.prepare('UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?').run('refunded', now, bookingId);
    db.prepare('INSERT INTO booking_status_history (id, booking_id, from_status, to_status, actor_user_id, reason, created_at) VALUES (?,?,?,?,?,?,?)')
      .run(newId('bsh'), bookingId, booking.status, 'refunded', actorUserId, REFUND_CLOSED_REASON, now);
  } else if (!reached && booking.status === 'refunded') {
    // A closure this rule made is taken back when the money behind it bounces.
    // The status it came from is read off the row that closed it, so nothing is
    // guessed; a closure some other writer made is left alone.
    const last = db.prepare("SELECT from_status FROM booking_status_history WHERE booking_id = ? AND to_status = 'refunded' AND reason = ? ORDER BY created_at DESC LIMIT 1")
      .get(bookingId, REFUND_CLOSED_REASON);
    if (last) {
      const back = last.from_status || 'confirmed';
      db.prepare('UPDATE bookings SET status = ?, updated_at = ? WHERE id = ?').run(back, now, bookingId);
      db.prepare('INSERT INTO booking_status_history (id, booking_id, from_status, to_status, actor_user_id, reason, created_at) VALUES (?,?,?,?,?,?,?)')
        .run(newId('bsh'), bookingId, 'refunded', back, actorUserId, 'refund transfer failed; executed refunds no longer reach the approved amount', now);
    }
  }
  return totals;
}

/**
 * Separation of duties, per request: the account that approved this refund request
 * cannot record or execute a transfer for that same request, even holding both
 * refunds.decide and refunds.transfer. It is a guard on one request, not a change
 * to anyone's grants, and it authorises no payout. The rule that the preparer
 * cannot approve is separate and stays as it is.
 */
function assertNotOwnApproval(user, refund, what) {
  if (refund && refund.approved_by_user_id && refund.approved_by_user_id === user.id) {
    throw new AccountsError('SEPARATION_OF_DUTIES',
      'The account that approved this refund cannot ' + what + ' it. A second account has to record the transfer.',
      403, { refund_id: refund.id, approved_by_user_id: refund.approved_by_user_id });
  }
}

/**
 * Record one actual transfer against an approved refund request. The amount the
 * operator entered is the amount that is written; it is never replaced by the
 * request's own amount. Zero, negative, or more than what is left on the request
 * is refused before anything is written, and the request closes only when the sum
 * of its non-failed executions reaches the amount it approved.
 *
 * The same press twice: with an idempotencyKey the second press returns the first
 * execution instead of writing a second one; without it the remaining-balance
 * check refuses the duplicate when it would overrun, and the whole read-check-write
 * runs inside one transaction so two presses cannot both pass the check.
 */
function recordRefundTransfer(user, refundId, body = {}) {
  staffFor(user);
  const refund = refundRow(refundId);
  assertNotOwnApproval(user, refund, 'record the transfer of');
  if (refund.status === 'rejected') throw new AccountsError('REFUND_REJECTED', 'A rejected refund cannot be transferred.');
  if (refund.status !== 'approved') {
    throw new AccountsError('REFUND_NOT_APPROVED', 'Only an approved refund request can be executed; this one is ' + refund.status + '.', 409, { status: refund.status });
  }
  const raw = body.amountPiastres !== undefined && body.amountPiastres !== null
    ? Number(body.amountPiastres)
    : (body.amount !== undefined && body.amount !== null ? Math.round(Number(body.amount) * 100) : null);
  if (raw === null || !Number.isFinite(raw) || Math.round(raw) <= 0) {
    throw new AccountsError('EXECUTION_AMOUNT_REQUIRED', 'A transfer needs the amount that was actually sent, above zero.', 400);
  }
  const amount = Math.round(raw);
  const idempotencyKey = body.idempotencyKey ? String(body.idempotencyKey).slice(0, 120) : null;
  const bankReference = body.bankReference ? String(body.bankReference).slice(0, 120) : null;
  const method = body.method ? String(body.method).slice(0, 40) : null;

  return tx(() => {
    // Read again inside the transaction: the balance check has to see the other press.
    const fresh = refundRow(refund.id);
    if (idempotencyKey) {
      const already = moneyRepo.executionByIdempotencyKey(fresh.id, idempotencyKey);
      if (already) {
        return { refund: fresh, execution: already, executions: moneyRepo.executionsFor(fresh.id), idempotent: true, request: refundRequestTotals(fresh.id) };
      }
    }
    const before = refundRequestTotals(fresh.id);
    if (amount > before.remaining) {
      throw new AccountsError('EXECUTION_EXCEEDS_REMAINING',
        'That is more than what is left on this request: ' + egp(before.remaining) + ' EGP of ' + egp(before.approved) + ' EGP approved.',
        409, { approved_piastres: before.approved, executed_piastres: before.executed, remaining_piastres: before.remaining });
    }
    if (fresh.failed_at) db.prepare('UPDATE refunds SET failed_at = NULL, failure_reason = NULL WHERE id = ?').run(fresh.id);
    const execution = moneyRepo.recordExecution({
      refundId: fresh.id, amountPiastres: amount, executedByUserId: user.id,
      bankReference, method, idempotencyKey,
      note: body.note ? String(body.note).slice(0, 500) : null
    });
    const after = refundRequestTotals(fresh.id);
    if (after.closed) {
      // The request is now paid in full: keep the legacy pair on the row honest by
      // naming the last transfer, then let markRefundPaid move the request, the
      // payment and (through the closure rule) the booking.
      moneyRepo.recordRefundTransfer(fresh.id, { reference: bankReference });
      moneyRepo.markRefundPaid(fresh.id, { executedAt: nowIso() });
      const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(fresh.payment_id);
      if (payment) {
        const paidSoFar = db.prepare("SELECT COALESCE(SUM(amount_piastres),0) AS s FROM refunds WHERE payment_id = ? AND status = 'paid'").get(payment.id).s;
        const fullPaid = payment.amount_piastres + (payment.fee_charged_to === 'customer' ? payment.gateway_fee_piastres : 0);
        db.prepare('UPDATE payments SET status = ?, updated_at = ? WHERE id = ?')
          .run(paidSoFar >= fullPaid ? 'refunded' : 'partially_refunded', nowIso(), payment.id);
      }
    }
    const bookingTotals = applyRefundClosure(fresh.booking_id, user.id);
    opsRepo.recordActivity({
      actorUserId: user.id, entityType: 'refund', entityId: fresh.id,
      action: 'refund_transfer_recorded',
      description: 'Transfer of ' + egp(amount) + ' EGP recorded for ' + fresh.reference +
        ' (execution ' + execution.id + '). Executed ' + egp(after.executed) + ' of ' + egp(after.approved) + ' EGP approved' +
        (after.closed ? '; the request is closed.' : '; the request stays open.')
    });
    // The refund's own fields stay at the top level so every existing reader of this
    // response keeps working, and the execution detail sits beside them.
    return Object.assign({}, db.prepare('SELECT * FROM refunds WHERE id = ?').get(fresh.id), {
      refund: db.prepare('SELECT * FROM refunds WHERE id = ?').get(fresh.id),
      execution,
      executions: moneyRepo.executionsFor(fresh.id),
      request: after,
      booking_requests: bookingTotals
    });
  });
}

function confirmRefundReceipt(user, refundId, body = {}) {
  staffFor(user);
  const refund = refundRow(refundId);
  if (moneyRepo.executionsFor(refund.id).length === 0) throw new AccountsError('TRANSFER_NOT_RECORDED', 'Record the transfer before the customer can confirm receiving it.');
  if (refund.customer_confirmed_at) throw new AccountsError('RECEIPT_ALREADY_CONFIRMED', 'The customer already confirmed receiving this refund.');
  db.prepare('UPDATE refunds SET customer_confirmed_at = ? WHERE id = ?').run(nowIso(), refund.id);
  opsRepo.recordActivity({ actorUserId: user.id, entityType: 'refund', entityId: refund.id, action: 'refund_receipt_confirmed', description: 'Customer confirmed receipt of ' + refund.reference });
  return db.prepare('SELECT * FROM refunds WHERE id = ?').get(refund.id);
}

function scheduleRefundReminder(user, refundId, body = {}) {
  staffFor(user);
  const refund = refundRow(refundId);
  const dueAt = String(body.dueAt || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(dueAt)) throw new AccountsError('REMINDER_DATE_REQUIRED', 'A reminder needs a due date (YYYY-MM-DD).');
  const waitingOn = String(body.waitingOn || '').trim();
  if (!waitingOn) throw new AccountsError('REMINDER_TARGET_REQUIRED', 'A reminder has to say who it is waiting on.');
  db.prepare('UPDATE refunds SET reminder_due_at = ?, reminder_waiting_on = ? WHERE id = ?').run(dueAt.slice(0, 10), waitingOn.slice(0, 200), refund.id);
  opsRepo.recordActivity({ actorUserId: user.id, entityType: 'refund', entityId: refund.id, action: 'refund_reminder_scheduled', description: 'Reminder for ' + refund.reference + ' due ' + dueAt.slice(0, 10) });
  return { refund_id: refund.id, due_at: dueAt.slice(0, 10), waiting_on: waitingOn.slice(0, 200) };
}

/* --------------------------------------------------------------- summary */

function summary(user) {
  staffFor(user);
  const pending = db.prepare("SELECT count(*) AS c, COALESCE(SUM(amount_piastres + gateway_fee_piastres),0) AS s FROM payments WHERE verification_status = 'pending_review'").get();
  const refunds = db.prepare("SELECT count(*) AS c, COALESCE(SUM(amount_piastres),0) AS s FROM refunds WHERE status = 'requested'").get();
  const settlements = db.prepare("SELECT count(*) AS c, COALESCE(SUM(amount_piastres),0) AS s FROM company_settlements WHERE status = 'prepared'").get();
  const reconciliation = db.prepare("SELECT count(*) AS c FROM reconciliation_cases WHERE status IN ('open','investigating')").get();
  const ledger = db.prepare('SELECT count(*) AS c FROM ledger_entries').get();
  const payroll = db.prepare('SELECT count(*) AS c FROM payroll_records WHERE status = ?').get('draft');
  const recorded = db.prepare("SELECT COALESCE(SUM(amount_piastres),0) AS s, count(*) AS c FROM payments WHERE status = 'paid'").get();
  const verified = db.prepare("SELECT COALESCE(SUM(amount_piastres),0) AS s, count(*) AS c FROM payments WHERE status = 'paid' AND verification_status = 'verified'").get();
  return {
    recorded_collections: { count: recorded.c, amount_piastres: recorded.s, amount_egp: egp(recorded.s) },
    verified_collections: { count: verified.c, amount_piastres: verified.s, amount_egp: egp(verified.s) },
    pending_verification: { count: pending.c, amount_piastres: pending.s, amount_egp: egp(pending.s) },
    refunds_awaiting_admin: { count: refunds.c, amount_piastres: refunds.s, amount_egp: egp(refunds.s) },
    settlements_prepared: { count: settlements.c, amount_piastres: settlements.s, amount_egp: egp(settlements.s) },
    reconciliation_open: { count: reconciliation.c },
    ledger_entries: { count: ledger.c },
    payroll_drafts: { count: payroll.c }
  };
}

/* ------------------------------------------------------- dashboard reads */

// The accounts dashboard used to draw its customer, booking, collection and
// activity cards from a prototype file in the page. These reads replace that
// with the tables: a card shows a number only when a table holds the rows
// behind it, and a card with no rows says so instead of drawing a zero.
function cairoParts(date) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).formatToParts(date);
  const get = (t) => Number((f.find((p) => p.type === t) || {}).value);
  return { y: get('year'), mo: get('month'), d: get('day'), h: get('hour'), mi: get('minute'), s: get('second') };
}

// The instant Cairo's clock reads 00:00 on the given calendar day.
function cairoMidnight(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  let guess = Date.UTC(y, m - 1, d, 0, 0, 0);
  for (let i = 0; i < 4; i++) {
    const p = cairoParts(new Date(guess));
    const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
    if (asUtc === guess) break;
    guess -= (asUtc - guess);
  }
  return new Date(guess);
}

function cairoToday(now) {
  const p = cairoParts(now || new Date());
  const day = String(p.d).padStart(2, '0');
  const month = String(p.mo).padStart(2, '0');
  return p.y + '-' + month + '-' + day;
}

function dayWindow(dateStr) {
  const from = cairoMidnight(dateStr);
  const next = new Date(from.getTime() + 24 * 3600 * 1000);
  const nextStr = cairoToday(next);
  const to = nextStr === dateStr ? new Date(from.getTime() + 24 * 3600 * 1000) : cairoMidnight(nextStr);
  return { from: from.toISOString(), to: to.toISOString() };
}

const METHOD_LABELS = {
  cash: { ar: 'تحصيل نقدي', en: 'Cash' },
  bank_transfer: { ar: 'تحويل بنكي', en: 'Bank transfer' },
  card: { ar: 'بطاقة إلكترونية', en: 'Card' },
  visa: { ar: 'بطاقة إلكترونية', en: 'Card' },
  instapay: { ar: 'إنستاباي', en: 'InstaPay' },
  ewallet: { ar: 'محفظة إلكترونية', en: 'E-wallet' },
  wallet: { ar: 'محفظة إلكترونية', en: 'E-wallet' }
};

function methodLabel(method) {
  const key = String(method || '').toLowerCase();
  return METHOD_LABELS[key] || { ar: String(method || 'غير مسجل'), en: String(method || 'Not recorded') };
}

// Every payment the desk has taken, with the booking, the customer and the
// program it belongs to. This is the collections tab: money in, not money owed.
function collections(user) {
  staffFor(user);
  const rows = db.prepare(
    "SELECT p.id, p.reference, p.method, p.amount_piastres, p.gateway_fee_piastres, p.status, " +
    "  p.verification_status, p.paid_at, p.created_at, p.external_reference, " +
    "  b.reference AS booking_reference, b.status AS booking_status, " +
    "  pe.full_name AS customer_name, pe.phone AS customer_phone, " +
    "  pr.title_ar AS program_ar, pr.title_en AS program_en, " +
    "  co.name_ar AS company_ar, co.name_en AS company_en " +
    "FROM payments p " +
    "LEFT JOIN bookings b ON b.id = p.booking_id " +
    "LEFT JOIN persons pe ON pe.id = p.payer_person_id " +
    "LEFT JOIN programs pr ON pr.id = b.program_id " +
    "LEFT JOIN companies co ON co.id = b.company_id " +
    "ORDER BY COALESCE(p.paid_at, p.created_at) DESC LIMIT 200"
  ).all();
  return rows.map((r) => ({
    id: r.id,
    reference: r.reference,
    method: r.method,
    method_ar: methodLabel(r.method).ar,
    method_en: methodLabel(r.method).en,
    amount_egp: egp(r.amount_piastres),
    gateway_fee_egp: egp(r.gateway_fee_piastres),
    status: r.status,
    verification_status: r.verification_status,
    external_reference: r.external_reference || null,
    booking_reference: r.booking_reference || null,
    booking_status: r.booking_status || null,
    customer_name: r.customer_name || null,
    customer_phone: r.customer_phone || null,
    program_ar: r.program_ar || null,
    program_en: r.program_en || null,
    company_ar: r.company_ar || null,
    company_en: r.company_en || null,
    at: r.paid_at || r.created_at
  }));
}

// The customers directory: the people who hold a customer login, with what the
// tables know about them. A person with no booking says so; nothing here is
// guessed.
/* ------------------------------------------------ one booking, in full */

/**
 * The booking detail page. Everything on it that the database holds is read
 * here: the booking and its snapshot value, the customer, the company, the
 * program and the trip, every payment with its verification state, the refunds
 * raised on it, the status history, and the internal notes the desk wrote.
 *
 * Two things the tables have no column for are reported as null rather than
 * filled in: the season of the program, and the company's own booking
 * reference. The page says so instead of printing a state.
 */
const PAYMENT_METHOD_AR = {
  bank_transfer: 'تحويل بنكي', instapay: 'إنستاباي', vodafone_cash: 'فودافون كاش',
  wallet: 'محفظة إلكترونية', card: 'بطاقة بنكية', cash: 'نقداً'
};
const PAYMENT_METHOD_EN = {
  bank_transfer: 'Bank Transfer', instapay: 'InstaPay', vodafone_cash: 'Vodafone Cash',
  wallet: 'E-Wallet', card: 'Card', cash: 'Cash'
};

function bookingRow(id) {
  const row = db.prepare(`
    SELECT b.*,
           p.full_name AS customer_name, p.phone AS customer_phone, p.email AS customer_email,
           p.governorate AS customer_governorate,
           co.name_ar AS company_ar, co.name_en AS company_en, co.phone AS company_phone,
           co.email AS company_email, co.responsible_person AS company_contact,
           co.license_number AS company_license, co.whatsapp AS company_whatsapp,
           pr.title_ar AS program_ar, pr.title_en AS program_en, pr.tier AS program_tier,
           t.code AS trip_code, t.departure_date AS travel_date,
           s.booking_value_piastres AS value_piastres
      FROM bookings b
      LEFT JOIN persons p ON p.id = b.person_id
      LEFT JOIN companies co ON co.id = b.company_id
      LEFT JOIN programs pr ON pr.id = b.program_id
      LEFT JOIN trips t ON t.id = b.trip_id
      LEFT JOIN booking_snapshots s ON s.booking_id = b.id
     WHERE b.id = ? OR b.reference = ?`).get(id, id);
  if (!row) throw new AccountsError('BOOKING_NOT_FOUND', 'No such booking.', 404);
  return row;
}

/**
 * One booking's own history: the status changes it went through, the
 * cancellation filed against it if there is one, and the booking itself. The
 * cancellation detail page and the trip-change detail page both need this, and
 * both read the same rows, so they read one answer.
 */
/**
 * The two writes the cancellation page needs before it can be wired: turning a
 * request down with a reason, and leaving an internal note. The reason goes on
 * the cancellation row, which is why that column exists; the note goes to
 * activity_events, the same trail every other portal note uses, so it carries an
 * author and a time and nothing needs a new table.
 */
function rejectCancellation(user, id, reason) {
  staffFor(user);
  const text = String(reason || '').trim();
  if (!text) throw new AccountsError('REJECTION_REASON_REQUIRED', 'A rejection needs a reason.', 400);
  const row = db.prepare('SELECT * FROM booking_cancellations WHERE id = ?').get(id);
  if (!row) throw new AccountsError('CANCELLATION_NOT_FOUND', 'No such cancellation.', 404);
  if (row.status !== 'requested') throw new AccountsError('CANCELLATION_ALREADY_DECIDED', 'This cancellation was already decided.', 409);
  const now = nowIso();
  db.prepare("UPDATE booking_cancellations SET status = 'rejected', rejection_reason = ?, reviewed_by_user_id = ?, reviewed_at = ?, updated_at = ? WHERE id = ?")
    .run(text, user.id, now, now, id);
  opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'cancellation', entityId: id,
    action: 'cancellation_rejected', description: 'Cancellation rejected: ' + text
  });
  return db.prepare('SELECT * FROM booking_cancellations WHERE id = ?').get(id);
}

/**
 * The owner's rule: approving a cancellation is a decision, not a payment.
 * It creates one pending refund request per payment the customer actually paid,
 * each entering the existing refund flow with its own approval waiting, and it
 * moves the cancellation out of requested. The booking does not move, and no
 * money leaves: nothing here approves a refund, records a transfer or pays out.
 * If the refund flow then needs its own approval and execution, that is exactly
 * as it was.
 */
function approveCancellation(user, id) {
  staffFor(user);
  adminOnly(user, 'approve a cancellation');
  const row = db.prepare('SELECT * FROM booking_cancellations WHERE id = ?').get(id);
  if (!row) throw new AccountsError('CANCELLATION_NOT_FOUND', 'No such cancellation.', 404);
  if (row.status !== 'requested') throw new AccountsError('CANCELLATION_ALREADY_DECIDED', 'This cancellation is ' + row.status + '.', 409);
  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(row.booking_id);
  if (!booking) throw new AccountsError('BOOKING_NOT_FOUND', 'No such booking.', 404);
  const payments = db.prepare("SELECT * FROM payments WHERE booking_id = ? AND status = 'paid' ORDER BY created_at").all(booking.id);
  // The owner's rule for a booking with nothing paid: approving the cancellation
  // closes the booking and creates no refund, and the record says so. No refusal,
  // and no zero-value refund row pretending money moved.
  const nothingPaid = payments.length === 0;
  return tx(() => {
    const made = [];
    for (const payment of payments) {
      const open = db.prepare("SELECT * FROM refunds WHERE payment_id = ? AND status IN ('requested','approved') ORDER BY created_at DESC LIMIT 1").get(payment.id);
      if (open) { made.push({ payment_id: payment.id, refund: open, created: false }); continue; }
      const fee = payment.fee_charged_to === 'customer' ? Number(payment.gateway_fee_piastres || 0) : 0;
      const amount = Number(payment.amount_piastres) + fee;
      const refund = moneyRepo.createRefund({
        reference: 'MQT-REF-' + Date.now() + '-' + String(Math.floor(Math.random() * 9000) + 1000),
        bookingId: booking.id,
        paymentId: payment.id,
        amountPiastres: amount,
        reason: ('إلغاء حجز ' + booking.reference + ': ' + row.reason).slice(0, 500),
        refundType: 'full',
        requestedByUserId: user.id,
        currency: payment.currency
      });
      const approval = moneyRepo.createApproval({ targetType: 'refund', targetId: refund.id, requestedByUserId: user.id });
      db.prepare('UPDATE approvals SET note = ? WHERE id = ?')
        .run(('Full refund ' + egp(amount) + ' EGP from approved cancellation ' + row.id + ': ' + row.reason).slice(0, 200), approval.id);
      made.push({ payment_id: payment.id, refund, created: true });
    }
    const now = nowIso();
    db.prepare("UPDATE booking_cancellations SET status = 'approved', reviewed_by_user_id = ?, reviewed_at = ?, refund_id = ?, updated_at = ? WHERE id = ?")
      .run(user.id, now, made.length ? made[0].refund.id : null, now, id);
    // Nothing paid: the approval closes the booking itself. The history row names the
    // reason so the closure is not a silent status change, and the trail entry says
    // in words that no money was involved.
    let closedBooking = null;
    if (nothingPaid && ['cancelled', 'refunded'].indexOf(booking.status) === -1) {
      db.prepare('UPDATE bookings SET status = ?, cancelled_at = ?, updated_at = ? WHERE id = ?').run('cancelled', now, now, booking.id);
      db.prepare('INSERT INTO booking_status_history (id, booking_id, from_status, to_status, actor_user_id, reason, created_at) VALUES (?,?,?,?,?,?,?)')
        .run(newId('bsh'), booking.id, booking.status, 'cancelled', user.id,
          'cancellation approved; nothing was paid on this booking, so there is no refund to make', now);
      closedBooking = 'cancelled';
    }
    // One entry for the approval, naming the actor and the time, and saying out
    // loud what did not happen.
    opsRepo.recordActivity({
      actorUserId: user.id,
      entityType: 'cancellation',
      entityId: id,
      action: 'cancellation_approved',
      description: nothingPaid
        ? 'Cancellation approved by ' + (user.name || user.id) + ' at ' + now + '. Nothing was paid on this booking, so it is closed as cancelled and no refund was created.'
        : 'Cancellation approved by ' + (user.name || user.id) + ' at ' + now + '. Refund request(s) ' +
          made.map((m) => m.refund.reference).join(', ') + ' are pending in the refund flow. No money moved and the booking stays ' +
          booking.status + ' until a refund is executed.'
    });
    return {
      cancellation: db.prepare('SELECT * FROM booking_cancellations WHERE id = ?').get(id),
      refunds: made.map((m) => ({ refund: moneyRepo.getRefund(m.refund.id), created: m.created })),
      booking_status: closedBooking || booking.status,
      nothing_paid: nothingPaid,
      money_moved: false
    };
  });
}

function addCancellationNote(user, id, text) {
  staffFor(user);
  const note = String(text || '').trim();
  if (!note) throw new AccountsError('NOTE_REQUIRED', 'A note needs text.', 400);
  const row = db.prepare('SELECT id FROM booking_cancellations WHERE id = ?').get(id);
  if (!row) throw new AccountsError('CANCELLATION_NOT_FOUND', 'No such cancellation.', 404);
  const made = opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'cancellation', entityId: id,
    action: 'cancellation_note', description: note
  });
  return db.prepare('SELECT * FROM activity_events WHERE id = ?').get(made);
}

/**
 * The cancellation page's record, assembled from the rows that own each part of
 * it. The page reads about forty fields off one object; every one of them is
 * named here with the table it comes from, and the four with no source anywhere
 * are null rather than a plausible value: national id, birth date, corrective
 * actions, and WhatsApp as a channel separate from the phone.
 */
function cancellationRecord(user, id) {
  staffFor(user);
  const c = db.prepare('SELECT * FROM booking_cancellations WHERE id = ?').get(id);
  if (!c) throw new AccountsError('CANCELLATION_NOT_FOUND', 'No such cancellation.', 404);
  const b = bookingRow(c.booking_id);
  const snapshot = db.prepare('SELECT * FROM booking_snapshots WHERE booking_id = ?').get(b.id) || {};
  const person = db.prepare('SELECT * FROM persons WHERE id = ?').get(b.person_id) || {};
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(b.company_id) || {};
  const program = db.prepare('SELECT * FROM programs WHERE id = ?').get(b.program_id) || {};
  const travelers = db.prepare('SELECT * FROM booking_travelers WHERE booking_id = ? ORDER BY is_primary DESC, created_at').all(b.id);
  const payments = db.prepare('SELECT * FROM payments WHERE booking_id = ? ORDER BY created_at').all(b.id);
  const refunds = db.prepare('SELECT * FROM refunds WHERE booking_id = ? ORDER BY created_at').all(b.id);
  const notes = db.prepare("SELECT a.id, a.description, a.created_at, u.name AS author FROM activity_events a " +
    "LEFT JOIN users u ON u.id = a.actor_user_id WHERE a.entity_type = 'cancellation' AND a.entity_id = ? " +
    "AND a.action = 'cancellation_note' ORDER BY a.created_at").all(c.id);
  const trail = db.prepare("SELECT a.id, a.action, a.description, a.created_at, u.name AS actor FROM activity_events a " +
    "LEFT JOIN users u ON u.id = a.actor_user_id WHERE a.entity_type = 'cancellation' AND a.entity_id = ? " +
    "ORDER BY a.created_at").all(c.id);
  const history = db.prepare('SELECT id, from_status, to_status, reason, created_at FROM booking_status_history ' +
    'WHERE booking_id = ? ORDER BY created_at').all(b.id);
  const documents = db.prepare("SELECT id, kind, file_path, byte_size, created_at FROM documents WHERE owner_type = 'booking' AND owner_id = ?").all(b.id);

  const paid = (status) => payments.filter((p) => p.status === status).reduce((n, p) => n + Number(p.amount_piastres || 0), 0);
  const refundOf = (statuses) => refunds.filter((r) => statuses.indexOf(r.status) !== -1).reduce((n, r) => n + Number(r.amount_piastres || 0), 0);
  const bookingTotal = Number(snapshot.booking_value_piastres || 0);
  const refundDue = refunds.reduce((n, r) => n + Number(r.amount_piastres || 0), 0);
  const executed = refundOf(['executed', 'completed']);

  return {
    id: c.id,
    booking_id: b.id,
    booking_reference: b.reference,
    cancellation_status: c.status,
    cancellation_reason_ar: c.reason,
    cancellation_reason_en: c.reason,
    rejection_reason_ar: c.rejection_reason || null,
    rejection_reason_en: c.rejection_reason || null,
    created_at: c.created_at,
    updated_at: c.updated_at,
    reviewed_at: c.reviewed_at || null,
    customer_name_ar: person.full_name || null,
    customer_name_en: person.full_name || null,
    customer_phone: person.phone || null,
    customer_whatsapp: null,
    customer_email: person.email || null,
    customer_governorate_ar: person.governorate || null,
    customer_governorate_en: person.governorate || null,
    customer_national_id: null,
    birth_date: null,
    company_name_ar: company.name_ar || null,
    company_name_en: company.name_en || null,
    company_license: company.license_number || null,
    company_contact: {
      name_ar: company.responsible_person || null,
      name_en: company.responsible_person || null,
      phone: company.phone || null
    },
    program_ar: program.title_ar || null,
    program_en: program.title_en || null,
    travelers_count: travelers.length,
    travelers: travelers.map((t) => ({
      id: t.id,
      name_ar: t.full_name,
      name_en: t.full_name,
      relation_ar: t.relation || null,
      relation_en: t.relation || null,
      passport: t.passport_number || null,
      birth_date: null
    })),
    financials: {
      booking_total: bookingTotal,
      approved_paid: paid('paid'),
      pending_paid: paid('pending'),
      refund_due: refundDue,
      executed_refund: executed,
      remaining_refund: Math.max(0, refundDue - executed)
    },
    refund_status: refunds.length ? refunds[refunds.length - 1].status : null,
    refund_operations: refunds,
    payments_breakdown: payments,
    internal_notes: notes,
    activity_log: trail,
    booking_history: history,
    attachments: documents,
    corrective_actions: null
  };
}

function bookingHistory(user, id) {
  staffFor(user);
  const b = bookingRow(id);
  const history = db.prepare(
    'SELECT h.id, h.from_status, h.to_status, h.reason, h.created_at, u.name AS actor_name ' +
    'FROM booking_status_history h LEFT JOIN users u ON u.id = h.actor_user_id ' +
    'WHERE h.booking_id = ? ORDER BY h.created_at'
  ).all(b.id);
  const cancellation = db.prepare(
    'SELECT c.id, c.reason, c.status, c.created_at, c.reviewed_at, c.refund_id, u.name AS requested_by_name ' +
    'FROM booking_cancellations c LEFT JOIN users u ON u.id = c.requested_by_user_id ' +
    'WHERE c.booking_id = ? ORDER BY c.created_at DESC LIMIT 1'
  ).get(b.id) || null;
  return {
    booking: {
      id: b.id,
      reference: b.reference,
      status: b.status,
      value_piastres: b.value_piastres,
      company_name: b.company_name || null,
      customer_name: b.customer_name || null
    },
    history,
    cancellation
  };
}

function activityFor(entityType, entityId, action) {
  const sql = 'SELECT a.*, u.name AS actor_name FROM activity_events a ' +
    'LEFT JOIN users u ON u.id = a.actor_user_id ' +
    'WHERE a.entity_type = ? AND a.entity_id = ?' +
    (action ? ' AND a.action = ?' : '') + ' ORDER BY a.created_at ASC';
  return action ? db.prepare(sql).all(entityType, entityId, action) : db.prepare(sql).all(entityType, entityId);
}

function bookingDetail(user, id) {
  staffFor(user);
  const b = bookingRow(id);
  const value = Number(b.value_piastres) || 0;

  const payments = db.prepare(
    'SELECT pay.*, u.name AS verified_by_name FROM payments pay ' +
    'LEFT JOIN users u ON u.id = pay.verified_by_user_id ' +
    'WHERE pay.booking_id = ? ORDER BY pay.created_at DESC'
  ).all(b.id);
  const paid = payments.filter((p) => p.status === 'paid').reduce((n, p) => n + Number(p.amount_piastres || 0), 0);
  const pending = payments.filter((p) => p.status !== 'paid' && p.verification_status === 'pending_review')
    .reduce((n, p) => n + Number(p.amount_piastres || 0), 0);

  const payIds = payments.map((p) => p.id);
  const payActivity = payIds.length
    ? db.prepare('SELECT a.*, u.name AS actor_name FROM activity_events a LEFT JOIN users u ON u.id = a.actor_user_id ' +
      'WHERE a.entity_type = \'payment\' AND a.entity_id IN (' + payIds.map(() => '?').join(',') + ') ORDER BY a.created_at ASC')
      .all(...payIds)
    : [];

  const paymentRows = payments.map((p) => {
    const comments = payActivity.filter((a) => a.entity_id === p.id && a.action === 'payment_comment')
      .map((a) => ({ id: a.id, author: a.actor_name || '—', text: a.description || '', at: a.created_at }));
    const trail = payActivity.filter((a) => a.entity_id === p.id)
      .map((a) => ({ action: a.action, details: a.description || '', actor: a.actor_name || '—', date: a.created_at }));
    return {
      id: p.id,
      reference: p.reference,
      amount: egp(p.amount_piastres),
      amount_piastres: p.amount_piastres,
      gateway_fee: egp(p.gateway_fee_piastres),
      payment_method: p.method,
      payment_method_ar: PAYMENT_METHOD_AR[p.method] || p.method,
      payment_method_en: PAYMENT_METHOD_EN[p.method] || p.method,
      transaction_type_ar: p.amount_piastres >= value && value > 0 ? 'سداد كامل' : 'دفعة حجز',
      status: p.status,
      verification_status: p.verification_status,
      verification_notes: p.verification_notes,
      external_reference: p.external_reference,
      verified_by_name: p.verified_by_name,
      verified_at: p.verified_at,
      paid_at: p.paid_at,
      created_at: p.created_at,
      date: String(p.created_at || '').replace('T', ' ').slice(0, 16),
      discussion: comments,
      internal_comments: comments,
      audit_trail: trail
    };
  });

  const refunds = db.prepare(
    'SELECT r.*, u.name AS requested_by_name FROM refunds r LEFT JOIN users u ON u.id = r.requested_by_user_id ' +
    'WHERE r.booking_id = ? ORDER BY r.created_at DESC'
  ).all(b.id).map((r) => Object.assign({}, r, { amount: egp(r.amount_piastres), amount_piastres: r.amount_piastres }));

  const statusHistory = db.prepare(
    'SELECT h.*, u.name AS actor_name FROM booking_status_history h LEFT JOIN users u ON u.id = h.actor_user_id ' +
    'WHERE h.booking_id = ? ORDER BY h.created_at ASC'
  ).all(b.id);

  const bookingActivity = activityFor('booking', b.id);
  const notes = bookingActivity.filter((a) => a.action === 'internal_note')
    .map((a) => ({ id: a.id, author: a.actor_name || '—', text: a.description || '', at: a.created_at }));

  return {
    id: b.id,
    reference: b.reference,
    booking_status: b.status,
    created_at: b.created_at,
    created_date: b.created_at ? String(b.created_at).slice(0, 10) : null,
    confirmed_at: b.confirmed_at,
    completed_at: b.completed_at,
    cancelled_at: b.cancelled_at,

    customer_id: b.person_id,
    customer_name: b.customer_name || null,
    customer_name_ar: b.customer_name || null,
    customer_name_en: b.customer_name || null,
    customer_phone: b.customer_phone || null,
    customer_whatsapp: b.customer_phone || null,
    customer_email: b.customer_email || null,
    customer_governorate_ar: b.customer_governorate || null,
    customer_governorate_en: b.customer_governorate || null,

    company_id: b.company_id,
    company_ar: b.company_ar || null,
    company_en: b.company_en || null,
    company_name: b.company_ar || b.company_en || null,
    company_contact: b.company_contact || null,
    company_phone: b.company_phone || null,
    company_whatsapp: b.company_whatsapp || null,
    company_email: b.company_email || null,
    company_license: b.company_license || null,
    // No column stores the tourism company's own booking number.
    company_booking_ref: null,

    program_ar: b.program_ar || null,
    program_en: b.program_en || null,
    program_type_ar: b.program_tier || null,
    program_type_en: b.program_tier || null,
    // Neither the trip nor the program carries a season.
    season_ar: null,
    season_en: null,

    trip_code: b.trip_code || null,
    travel_date: b.travel_date ? String(b.travel_date).slice(0, 10) : null,
    travelers: db.prepare(
      'SELECT id, full_name, relation, passport_number, visa_status, is_primary FROM booking_travelers ' +
      'WHERE booking_id = ? ORDER BY is_primary DESC, created_at ASC'
    ).all(b.id).map((t) => ({
      id: t.id,
      name_ar: t.full_name,
      name_en: t.full_name,
      relationship_ar: t.relation,
      relationship_en: t.relation,
      passport_number: t.passport_number || null,
      visa_status: t.visa_status,
      is_primary: Boolean(t.is_primary)
    })),
    travelers_count: b.travelers_count,

    total_price: egp(value),
    paid_amount: egp(paid),
    remaining_balance: egp(Math.max(0, value - paid)),
    pending_amount: egp(pending),
    pending_review_amount: egp(pending),
    payment_status: bookingPaymentStatus(paid, value),

    payments: paymentRows,
    payments_audit_trail: payActivity.map((a) => ({
      action: a.action, details: a.description || '', actor: a.actor_name || '—', date: a.created_at
    })),
    refunds,
    refund_requests: refunds,
    status_history: statusHistory,
    internal_notes: notes,
    activities: bookingActivity.map((a) => ({
      action: a.action, description: a.description || '', actor: a.actor_name || '—', at: a.created_at
    })),
    activity_log: bookingActivity.map((a) => ({
      action: a.action, description: a.description || '', actor: a.actor_name || '—', at: a.created_at
    }))
  };
}

/**
 * The full activity log of one booking: what the desk did to it, what happened
 * to its payments and its refunds, and every status change, newest first. Each
 * entry carries the category the page filters by, so the chips on that page
 * filter real rows instead of a prototype list.
 */
const ACTIVITY_TITLES = {
  internal_note: ['ملاحظة داخلية', 'Internal note'],
  payment_verified: ['اعتماد دفعة', 'Payment verified'],
  payment_rejected: ['رفض دفعة', 'Payment rejected'],
  payment_comment: ['تعليق على دفعة', 'Comment on a payment'],
  refund_note_added: ['ملاحظة على استرداد', 'Note on a refund'],
  refund_prepared: ['طلب استرداد', 'Refund requested'],
  refund_approved: ['اعتماد استرداد', 'Refund approved'],
  refund_paid: ['صرف استرداد', 'Refund paid'],
  refund_rejected: ['رفض استرداد', 'Refund rejected'],
  settlement_prepared: ['إعداد تسوية', 'Settlement prepared'],
  settlement_approved: ['اعتماد تسوية', 'Settlement approved'],
  settlement_executed: ['تنفيذ تحويل تسوية', 'Settlement transferred']
};

function activityCategory(action, entityType) {
  if (/^payment/.test(action)) return action === 'payment_comment' ? 'note' : 'payment';
  if (/^refund/.test(action)) return action === 'refund_note_added' ? 'note' : 'refund';
  if (action === 'internal_note') return 'note';
  if (/status/.test(action)) return 'status';
  return 'system';
}

function bookingActivityLog(user, bookingId) {
  staffFor(user);
  const b = bookingRow(bookingId);
  const entries = [];

  const push = (a, entityType) => {
    const titles = ACTIVITY_TITLES[a.action] || [a.action, a.action];
    entries.push({
      id: a.id,
      at: a.created_at,
      date: String(a.created_at || '').replace('T', ' ').slice(0, 16),
      title_ar: titles[0],
      title_en: titles[1],
      desc_ar: a.description || '',
      desc_en: a.description || '',
      actor_ar: a.actor_name || '—',
      actor_en: a.actor_name || '—',
      type: activityCategory(a.action, entityType),
      action: a.action
    });
  };

  entries.push({
    id: 'created_' + b.id, at: b.created_at,
    date: String(b.created_at || '').replace('T', ' ').slice(0, 16),
    title_ar: 'إنشاء الحجز', title_en: 'Booking created',
    desc_ar: 'الحجز ' + b.reference + ' اتسجل على البرنامج',
    desc_en: 'Booking ' + b.reference + ' was recorded',
    actor_ar: '—', actor_en: '—', type: 'system', action: 'booking_created'
  });

  activityFor('booking', b.id).forEach((a) => push(a, 'booking'));

  const payIds = db.prepare('SELECT id FROM payments WHERE booking_id = ?').all(b.id).map((r) => r.id);
  if (payIds.length) {
    db.prepare('SELECT a.*, u.name AS actor_name FROM activity_events a LEFT JOIN users u ON u.id = a.actor_user_id ' +
      'WHERE a.entity_type = \'payment\' AND a.entity_id IN (' + payIds.map(() => '?').join(',') + ')')
      .all(...payIds).forEach((a) => push(a, 'payment'));
  }
  const refundIds = db.prepare('SELECT id FROM refunds WHERE booking_id = ?').all(b.id).map((r) => r.id);
  if (refundIds.length) {
    db.prepare('SELECT a.*, u.name AS actor_name FROM activity_events a LEFT JOIN users u ON u.id = a.actor_user_id ' +
      'WHERE a.entity_type = \'refund\' AND a.entity_id IN (' + refundIds.map(() => '?').join(',') + ')')
      .all(...refundIds).forEach((a) => push(a, 'refund'));
  }

  db.prepare('SELECT h.*, u.name AS actor_name FROM booking_status_history h LEFT JOIN users u ON u.id = h.actor_user_id ' +
    'WHERE h.booking_id = ?').all(b.id).forEach((h) => {
    entries.push({
      id: h.id, at: h.created_at,
      date: String(h.created_at || '').replace('T', ' ').slice(0, 16),
      title_ar: 'تغيير حالة الحجز', title_en: 'Booking status changed',
      desc_ar: 'من ' + (h.from_status || '—') + ' إلى ' + (h.to_status || '—') + (h.reason ? ' — ' + h.reason : ''),
      desc_en: (h.from_status || '—') + ' -> ' + (h.to_status || '—') + (h.reason ? ' — ' + h.reason : ''),
      actor_ar: h.actor_name || '—', actor_en: h.actor_name || '—', type: 'status', action: 'status_changed'
    });
  });

  entries.sort((x, y) => String(y.at || '').localeCompare(String(x.at || '')));
  return { booking: { id: b.id, reference: b.reference }, entries };
}

function addBookingNote(user, bookingId, body = {}) {
  staffFor(user);
  const booking = bookingRow(bookingId);
  const text = String(body.text || body.body || body.note || '').trim();
  if (!text) throw new AccountsError('NOTE_REQUIRED', 'A note needs text.');
  const id = opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'booking', entityId: booking.id,
    action: 'internal_note', description: text.slice(0, 2000)
  });
  return { id, booking_id: booking.id, text: text.slice(0, 2000), author: user.name || null };
}

function addPaymentComment(user, paymentId, body = {}) {
  staffFor(user);
  const payment = db.prepare('SELECT * FROM payments WHERE id = ? OR reference = ?').get(paymentId, paymentId);
  if (!payment) throw new AccountsError('PAYMENT_NOT_FOUND', 'No such payment.', 404);
  const text = String(body.text || body.body || body.comment || body.note || '').trim();
  if (!text) throw new AccountsError('NOTE_REQUIRED', 'A comment needs text.');
  const id = opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'payment', entityId: payment.id,
    action: 'payment_comment', description: text.slice(0, 2000)
  });
  return { id, payment_id: payment.id, text: text.slice(0, 2000), author: user.name || null };
}

/** Approving a payment from the booking page is the same act as verifying it
 * from the verification queue, so it goes through the same function. */
function approveBookingPayment(user, paymentId, body = {}) {
  staffFor(user);
  const payment = db.prepare('SELECT * FROM payments WHERE id = ? OR reference = ?').get(paymentId, paymentId);
  if (!payment) throw new AccountsError('PAYMENT_NOT_FOUND', 'No such payment.', 404);
  return verifyPayment(user, payment.id, { note: body.note || null });
}

/* ------------------------------------------ one settlement, in full */

/**
 * The settlement detail page, on the ladder the owner described and the card
 * mapping he confirmed:
 *   eligible (مؤهلة للمراجعة) --submit--> prepared (بانتظار اعتماد الإدارة)
 *   --admin approve--> approved --execute--> executed --> confirmed,
 * with returned (معادة للتعديل) as the bounce back to the preparer, who
 * re-prepares it (eligible) and submits it again. prepared has to be the
 * awaiting-admin step because that is what the card above the register counts.
 * Each step is one stored status change plus an event.
 */
const SETTLEMENT_DISPLAY_STATUS = {
  eligible: 'eligible', prepared: 'awaiting_admin', returned: 'returned',
  approved: 'approved', executed: 'awaiting_conf', confirmed: 'completed', cancelled: 'cancelled'
};

function settlementDetail(user, id) {
  staffFor(user);
  const s = getSettlement(user, id);
  const value = Number(s.booking_value_piastres) || 0;
  const paid = Number(s.customer_paid_piastres) || 0;
  const events = activityFor('company_settlement', s.id);
  return Object.assign({}, s, {
    booking_id: s.booking_reference,
    customer_name_ar: s.customer_name || '—',
    customer_name_en: s.customer_name || '—',
    tourism_company_ar: s.company_name_ar || '—',
    tourism_company_en: s.company_name_en || s.company_name_ar || '—',
    program_name_ar: s.program_ar || '—',
    program_name_en: s.program_en || s.program_ar || '—',
    program_total: egp(value),
    deposit_paid: egp(paid),
    direct_paid: egp(Math.max(0, value - paid)),
    commission_amount: egp(s.miqat_commission_piastres),
    commission_rate: value > 0 ? Math.round((Number(s.miqat_commission_piastres) / paid) * 10000) / 10000 : null,
    net_settlement: egp(s.amount_piastres),
    net_direction: 'payable_to_company',
    // The company's own confirmation of the remainder: recorded on the row when
    // the desk hears from the company, and null until then so the screen shows
    // "not confirmed yet" rather than a state that was never written.
    company_confirmation: s.confirmed_at ? {
      status: 'confirmed',
      confirmed_at: s.confirmed_at,
      confirmed_by: s.confirmed_by_name || s.confirmed_by_user_id || null,
      confirmed_amount: Math.round(Number(s.amount_piastres || 0)) / 100,
      company_ref: s.bank_reference || null,
      notes_ar: s.confirmation_note || null,
      notes_en: s.confirmation_note || null
    } : null,
    can_confirm: s.status === 'executed',
    status: SETTLEMENT_DISPLAY_STATUS[s.status] || s.status,
    display_status: SETTLEMENT_DISPLAY_STATUS[s.status] || s.status,
    raw_status: s.status,
    transfer_details: s.bank_reference ? { bank_reference: s.bank_reference, executed_at: s.executed_at } : null,
    version: s.sequence,
    admin_return_reason: (events.filter((e) => e.action === 'settlement_returned').slice(-1)[0] || {}).description || null,
    history: events.map((e) => ({
      action: e.action, date: e.created_at, actor: e.actor_name || '—', details: e.description || ''
    })),
    notes: events.filter((e) => e.action === 'settlement_note').map((e) => ({
      author_ar: e.actor_name || '—', author_en: e.actor_name || '—', date: e.created_at, text: e.description || ''
    }))
  });
}

function settlementMove(user, id, from, to, action, description) {
  const row = getSettlement(user, id);
  if (!from.includes(row.status)) {
    throw new AccountsError('SETTLEMENT_BAD_STATE',
      'This settlement is ' + row.status + '; that step needs ' + from.join(' or ') + '.', 409);
  }
  db.prepare('UPDATE company_settlements SET status = ?, updated_at = ? WHERE id = ?').run(to, nowIso(), row.id);
  opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'company_settlement', entityId: row.id,
    action: action, description: description || null
  });
  return { success: true, settlement: settlementDetail(user, row.id) };
}

/** The preparer's second pass after a return: back to prepared. */
function prepareSettlementAgain(user, id) {
  staffFor(user);
  return settlementMove(user, id, ['returned'], 'eligible', 'settlement_prepared_again',
    'Settlement ' + getSettlement(user, id).reference + ' re-prepared after a return');
}

/** Handing it to the administration: prepared (or a re-submitted return) -> eligible. */
function submitSettlementForApproval(user, id) {
  staffFor(user);
  return settlementMove(user, id, ['eligible', 'returned'], 'prepared', 'settlement_submitted',
    'Settlement ' + getSettlement(user, id).reference + ' submitted for admin review');
}

/** The administration's bounce: eligible -> returned, with a written reason. */
function returnSettlement(user, id, body = {}) {
  staffFor(user);
  adminOnly(user, 'return a company settlement');
  const reason = String(body.reason || body.note || '').trim();
  if (!reason) throw new AccountsError('RETURN_REASON_REQUIRED', 'A return needs a written reason.');
  return settlementMove(user, id, ['prepared', 'eligible'], 'returned', 'settlement_returned', reason.slice(0, 500));
}

function addSettlementNote(user, id, body = {}) {
  staffFor(user);
  const row = getSettlement(user, id);
  const text = String(body.text || body.body || body.note || '').trim();
  if (!text) throw new AccountsError('NOTE_REQUIRED', 'A note needs text.');
  opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'company_settlement', entityId: row.id,
    action: 'settlement_note', description: text.slice(0, 2000)
  });
  return { success: true, settlement: settlementDetail(user, row.id) };
}

/* ------------------------------------------- settlements board and counters */

/**
 * The four settlement cards on the collections page, mapped onto the stored
 * vocabulary by the owner:
 *   بانتظار تأكيد الشركة      -> executed
 *   بانتظار اعتماد الإدارة    -> prepared
 *   معتمدة بانتظار التحويل    -> approved
 *   مكتملة ومحولة             -> confirmed
 * Cancelled has no card of its own; it is counted here only so the number is
 * never invisible.
 */
const SETTLEMENT_CARD_STATUS = {
  awaiting_company: 'executed',
  awaiting_admin: 'prepared',
  approved: 'approved',
  completed: 'confirmed'
};

function settlementCounts(user) {
  staffFor(user);
  const rows = db.prepare(
    'SELECT status, COUNT(*) AS n, COALESCE(SUM(amount_piastres), 0) AS total ' +
    'FROM company_settlements GROUP BY status'
  ).all();
  const byStatus = {};
  rows.forEach((r) => {
    byStatus[r.status] = { status: r.status, count: Number(r.n) || 0, amount_egp: egp(r.total) };
  });
  const pick = (status) => byStatus[status] || { status, count: 0, amount_egp: 0 };

  const cards = {};
  Object.keys(SETTLEMENT_CARD_STATUS).forEach((card) => {
    cards[card] = pick(SETTLEMENT_CARD_STATUS[card]);
  });
  const total = rows.reduce((n, r) => n + (Number(r.n) || 0), 0);

  return {
    generated_at: nowIso(),
    mapping: Object.assign({}, SETTLEMENT_CARD_STATUS),
    cards,
    cancelled: pick('cancelled'),
    by_status: byStatus,
    total,
    // What a page prints when the table has no rows at all, instead of a zero.
    empty: total === 0
  };
}

/**
 * The four task counters on the notifications page, from the tasks table.
 *
 * The rules are the owner's:
 *   - unread notifications are the accounts portal's own rows with is_read = 0;
 *   - due today is an open task whose due date falls inside today in Cairo;
 *   - overdue is an open task whose due date has already passed;
 *   - completed is a task with status 'completed'.
 * A cancelled task is neither due nor overdue, but it is still counted (and the
 * task list's own cancelled filter still shows it).
 *
 * A task due earlier today is overdue rather than due today, which is how the
 * page's own due filter already splits the two buckets, so the cards and the
 * list never disagree.
 */
const CLOSED_TASK_STATUSES = ['completed', 'cancelled'];

function taskCounters(user, now) {
  staffFor(user);
  const at = now instanceof Date ? now : new Date();
  const window = dayWindow(cairoToday(at));
  const nowIsoText = at.toISOString();

  const row = db.prepare(
    'SELECT ' +
    "  COALESCE(SUM(CASE WHEN status NOT IN ('completed','cancelled') AND due_at IS NOT NULL " +
    '    AND due_at >= ? AND due_at < ? AND due_at >= ? THEN 1 ELSE 0 END), 0) AS due_today, ' +
    "  COALESCE(SUM(CASE WHEN status NOT IN ('completed','cancelled') AND due_at IS NOT NULL " +
    '    AND due_at < ? THEN 1 ELSE 0 END), 0) AS overdue, ' +
    "  COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed, " +
    "  COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled, " +
    '  COUNT(*) AS total ' +
    "FROM tasks WHERE department = 'accounts'"
  ).get(window.from, window.to, nowIsoText, nowIsoText);

  const unread = db.prepare(
    "SELECT COUNT(*) AS c FROM notifications WHERE recipient_user_id = ? AND portal = 'accounts' AND is_read = 0"
  ).get(user.id);

  const completed = Number(row.completed) || 0;
  const cancelled = Number(row.cancelled) || 0;
  const total = Number(row.total) || 0;

  return {
    generated_at: nowIso(),
    department: 'accounts',
    unread: Number(unread.c) || 0,
    due_today: Number(row.due_today) || 0,
    overdue: Number(row.overdue) || 0,
    completed,
    cancelled,
    open: Math.max(0, total - completed - cancelled),
    total,
    day: { from: window.from, to: window.to, timezone: 'Africa/Cairo' },
    closed_statuses: CLOSED_TASK_STATUSES.slice(),
    // What a page prints when the table has no rows at all, instead of a zero.
    empty: total === 0
  };
}

/* -------------------------------------------------------- bookings register */

/**
 * The bookings register: every booking with its customer, company, program,
 * travel date, stored status, the frozen booking value and what has actually
 * been paid against it.
 *
 * The page's own status and payment vocabularies do not match the table in two
 * places, and neither is invented here:
 *   - booking status: the screen offers «عربون مسدد» and «قيد المراجعة» and
 *     «طلب جديد», and the table stores none of those words. Only confirmed,
 *     completed and cancelled are answered; the rest stay parked.
 *   - payment status: paid_full / partial / pending_clearance are arithmetic on
 *     the payments table, not a stored column, so they are computed from what
 *     the customer actually paid against the frozen booking value. «مسترد» is
 *     not computed: a booking is not marked refunded by this page.
 *
 * What is still owed on a booking (the user's rule, December 2026):
 *   - a cancelled booking is owed nothing, whatever it was valued at;
 *   - on any other booking the money a customer paid and then had refunded is
 *     not in the till, so it counts as unpaid: owed = value - paid + refunded.
 * A refund counts once it has been paid out (refunds.status = 'paid'); a
 * requested or approved refund has not left the till yet.
 */
const BOOKING_CONFIRMED_STATUSES = ['confirmed', 'completed'];

const BOOKING_CANCELLED_STATUS = 'cancelled';

/**
 * What is still owed on one booking, in piastres.
 *
 * The clamp at zero only stops an overpayment from reading as a negative debt;
 * a refunded amount above what was paid still cannot make the booking owed a
 * negative figure.
 */
function bookingOwedPiastres(status, valuePiastres, paidPiastres, refundedPiastres) {
  if (status === BOOKING_CANCELLED_STATUS) return 0;
  const owed = (Number(valuePiastres) || 0) - (Number(paidPiastres) || 0) + (Number(refundedPiastres) || 0);
  return Math.max(0, owed);
}

function bookingPaymentStatus(paidPiastres, valuePiastres) {
  if (!valuePiastres || valuePiastres <= 0) return paidPiastres > 0 ? 'paid_full' : 'pending_clearance';
  if (paidPiastres <= 0) return 'pending_clearance';
  return paidPiastres >= valuePiastres ? 'paid_full' : 'partial';
}

function bookingsRegister(user) {
  staffFor(user);
  const rows = db.prepare(
    'SELECT b.id, b.reference, b.status, b.created_at, b.person_id, b.company_id, b.program_id, b.trip_id, ' +
    '  p.full_name AS customer_name, p.phone AS customer_phone, ' +
    '  co.name_ar AS company_ar, co.name_en AS company_en, ' +
    '  pr.title_ar AS program_ar, pr.title_en AS program_en, pr.tier AS program_tier, ' +
    '  t.departure_date AS travel_date, t.code AS trip_code, ' +
    '  s.booking_value_piastres AS value_piastres, ' +
    '  (SELECT COALESCE(SUM(pay.amount_piastres), 0) FROM payments pay WHERE pay.booking_id = b.id AND pay.status = \'paid\') AS paid_piastres, ' +
    '  (SELECT COALESCE(SUM(rf.amount_piastres), 0) FROM refunds rf WHERE rf.booking_id = b.id AND rf.status = \'paid\') AS refunded_piastres ' +
    'FROM bookings b ' +
    'LEFT JOIN persons p ON p.id = b.person_id ' +
    'LEFT JOIN companies co ON co.id = b.company_id ' +
    'LEFT JOIN programs pr ON pr.id = b.program_id ' +
    'LEFT JOIN trips t ON t.id = b.trip_id ' +
    'LEFT JOIN booking_snapshots s ON s.booking_id = b.id ' +
    'ORDER BY b.created_at DESC LIMIT 500'
  ).all();

  const list = rows.map((r) => {
    const value = Number(r.value_piastres) || 0;
    const paid = Number(r.paid_piastres) || 0;
    const refunded = Number(r.refunded_piastres) || 0;
    const owed = bookingOwedPiastres(r.status, value, paid, refunded);
    return {
      id: r.id,
      reference: r.reference,
      booking_status: r.status,
      payment_status: bookingPaymentStatus(paid, value),
      customer_id: r.person_id,
      customer_name: r.customer_name || null,
      customer_phone: r.customer_phone || null,
      company_id: r.company_id,
      company_ar: r.company_ar || null,
      company_en: r.company_en || null,
      program_ar: r.program_ar || null,
      program_en: r.program_en || null,
      program_tier: r.program_tier || null,
      trip_code: r.trip_code || null,
      travel_date: r.travel_date ? String(r.travel_date).slice(0, 10) : null,
      created_date: r.created_at ? String(r.created_at).slice(0, 10) : null,
      created_at: r.created_at,
      value_egp: egp(value),
      paid_egp: egp(paid),
      refunded_egp: egp(refunded),
      remaining_egp: egp(owed),
      remaining_piastres: owed
    };
  });

  const summary = {
    total_bookings: list.length,
    confirmed_bookings: list.filter((b) => BOOKING_CONFIRMED_STATUSES.includes(b.booking_status)).length,
    total_collected_egp: egp(list.reduce((n, b) => n + Math.round(b.paid_egp * 100), 0)),
    // Summed from the same rows the list shows, on the rule above.
    total_remaining_egp: egp(list.reduce((n, b) => n + b.remaining_piastres, 0)),
    cancelled_bookings: list.filter((b) => b.booking_status === BOOKING_CANCELLED_STATUS).length
  };

  // What the two review tiles count: real queue rows, not a second opinion.
  const pendingCollections = db.prepare(
    "SELECT pay.id, pay.reference, pay.amount_piastres, pay.gateway_fee_piastres, pay.method, " +
    "  b.reference AS booking_reference, p.full_name AS customer_name, p.phone AS customer_phone " +
    "FROM payments pay " +
    "LEFT JOIN bookings b ON b.id = pay.booking_id " +
    "LEFT JOIN persons p ON p.id = pay.payer_person_id " +
    "WHERE pay.verification_status = 'pending_review' ORDER BY pay.created_at DESC LIMIT 100"
  ).all().map((r) => ({
    id: r.id,
    reference: r.reference,
    booking_reference: r.booking_reference || null,
    customer_name: r.customer_name || null,
    customer_phone: r.customer_phone || null,
    amount_egp: egp(Number(r.amount_piastres) + Number(r.gateway_fee_piastres)),
    method: r.method
  }));

  const pendingRefunds = db.prepare(
    "SELECT r.id, r.reference, r.amount_piastres, r.status, b.reference AS booking_reference, p.full_name AS customer_name " +
    "FROM refunds r LEFT JOIN bookings b ON b.id = r.booking_id LEFT JOIN persons p ON p.id = b.person_id " +
    "WHERE r.status IN ('requested','under_review') ORDER BY r.created_at DESC LIMIT 100"
  ).all().map((r) => ({
    id: r.id,
    reference: r.reference,
    booking_reference: r.booking_reference || null,
    customer_name: r.customer_name || null,
    amount_egp: egp(r.amount_piastres),
    status: r.status
  }));

  return {
    generated_at: nowIso(),
    summary,
    review: { pending_collections: pendingCollections, pending_refunds: pendingRefunds },
    bookings: list,
    empty: list.length === 0,
    // The filters this register cannot answer yet, named so the page can say so.
    parked_filters: {
      booking_status: ['deposit_paid', 'under_review', 'new'],
      payment_status: ['refunded'],
      program_tier: ['deluxe', 'five_star'],
      season: true
    }
  };
}

/* ------------------------------------------------------------ task list */

/**
 * The task list on the notifications page: the accounts desk's own tasks, the
 * same department the counters read, so the list and the counters can never
 * disagree about what is open.
 *
 * The page's filter vocabulary is four statuses (pending, in_progress,
 * completed, cancelled) while the table stores eight. The stored value is what
 * the list and the writes use; the mapping below only decides which of the
 * page's four buckets a stored status renders in, so nothing in the table is
 * renamed or invented:
 *   new, reopened      -> pending
 *   waiting_information, waiting_approval -> in_progress
 *   pending, in_progress, completed, cancelled -> themselves
 */
const TASK_STATUS_BUCKET = {
  new: 'pending',
  reopened: 'pending',
  pending: 'pending',
  in_progress: 'in_progress',
  waiting_information: 'in_progress',
  waiting_approval: 'in_progress',
  completed: 'completed',
  cancelled: 'cancelled'
};

const TASK_WRITABLE_STATUSES = ['new', 'pending', 'in_progress', 'waiting_information', 'waiting_approval', 'completed', 'cancelled', 'reopened'];
const TASK_PRIORITIES = ['low', 'normal', 'high', 'urgent'];

function taskRow(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description || null,
    notes: row.notes || null,
    status: row.status,
    status_bucket: TASK_STATUS_BUCKET[row.status] || row.status,
    priority: row.priority,
    due_at: row.due_at || null,
    completed_at: row.completed_at || null,
    assigned_user_id: row.assigned_user_id || null,
    assignee_name: row.assignee_name || null,
    entity_type: row.entity_type || null,
    entity_id: row.entity_id || null,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

const TASK_SELECT =
  'SELECT t.*, u.name AS assignee_name FROM tasks t LEFT JOIN users u ON u.id = t.assigned_user_id ' +
  "WHERE t.department = 'accounts'";

/**
 * Who a task can be given to: the accounts desk's own people. The form's
 * assignee box used to be free text, which is how a task ended up unassigned
 * because a name was typed differently; it is a list of real users now.
 */
const TASK_ASSIGNEE_ROLES = ['accounts_employee', 'accountant', 'admin', 'super_admin'];

function taskAssignees(user) {
  staffFor(user);
  const rows = db.prepare(
    "SELECT id, name, role FROM users WHERE role IN ('accounts_employee','accountant','admin','super_admin') " +
    "AND COALESCE(status,'active') = 'active' ORDER BY name COLLATE NOCASE"
  ).all();
  return {
    assignees: rows.map((r) => ({ id: r.id, name: r.name, role: r.role })),
    default_assignee_id: user.id,
    roles: TASK_ASSIGNEE_ROLES.slice(),
    empty: rows.length === 0
  };
}

function listTasksForDesk(user) {
  staffFor(user);
  const rows = db.prepare(TASK_SELECT + ' ORDER BY COALESCE(t.due_at, t.created_at) ASC, t.created_at DESC LIMIT 500').all();
  return rows.map(taskRow);
}

function getTaskForDesk(user, id) {
  staffFor(user);
  const row = db.prepare(TASK_SELECT + ' AND t.id = ?').get(id);
  if (!row) throw new AccountsError('TASK_NOT_FOUND', 'No such task.', 404);
  return taskRow(row);
}

/**
 * A typed name becomes a user only when it is exactly that user's name. The
 * acting employee wins a tie, because the form's default is the person filling
 * it in, and several accounts share a display name.
 */
function resolveAssignee(text, actingUser) {
  const name = String(text || '').trim();
  if (!name) return null;
  if (actingUser && String(actingUser.name || '').trim().toLowerCase() === name.toLowerCase()) return actingUser.id;
  const row = db.prepare("SELECT id FROM users WHERE lower(trim(name)) = lower(?) ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END, id LIMIT 1").get(name, actingUser ? actingUser.id : '');
  return row ? row.id : null;
}

function dueAtFromBody(body) {
  const raw = body.due_at || body.dueAt || null;
  if (!raw) return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) throw new AccountsError('DUE_INVALID', 'The due date is not a date.', 400);
  return d.toISOString();
}

function createTaskForDesk(user, body = {}) {
  staffFor(user);
  const title = String(body.title || '').trim();
  if (!title) throw new AccountsError('TITLE_REQUIRED', 'A task needs a title.', 400);
  const status = String(body.status || 'pending');
  if (!TASK_WRITABLE_STATUSES.includes(status)) throw new AccountsError('STATUS_INVALID', 'Unknown task status.', 400);
  const priority = String(body.priority || 'normal');
  if (!TASK_PRIORITIES.includes(priority)) throw new AccountsError('PRIORITY_INVALID', 'Unknown priority.', 400);

  let created;
  try {
    created = opsRepo.createTask({
      title,
      description: body.description ? String(body.description) : null,
      sourceModule: 'accounts_portal',
      department: 'accounts',
      assignedUserId: body.assigned_user_id || resolveAssignee(body.assignee, user),
      entityType: body.entity_type || null,
      entityId: body.entity_id || null,
      priority,
      dueAt: dueAtFromBody(body),
      createdByUserId: user.id
    });
    if (status !== 'new') {
      db.prepare('UPDATE tasks SET status = ?, notes = ?, updated_at = ? WHERE id = ?')
        .run(status, body.notes ? String(body.notes) : null, nowIso(), created.id);
      db.prepare("INSERT INTO task_status_history (id, task_id, from_status, to_status, actor_user_id, note, created_at) VALUES (?, ?, 'new', ?, ?, ?, ?)")
        .run(newId('tsh'), created.id, status, user.id, 'created as ' + status, nowIso());
      // A task created already in progress opens a recorded interval, the same
      // as one that is started later from the board.
      opsRepo.recordTaskInterval({ status: 'new' }, db.prepare('SELECT * FROM tasks WHERE id = ?').get(created.id), user.id);
    } else if (body.notes) {
      db.prepare('UPDATE tasks SET notes = ?, updated_at = ? WHERE id = ?').run(String(body.notes), nowIso(), created.id);
    }
  } catch (err) {
    throw new AccountsError('TASK_CREATE_FAILED', err.message, 400);
  }

  opsRepo.recordActivity({
    actorUserId: user.id,
    entityType: 'task',
    entityId: created.id,
    action: 'task_created',
    description: 'Task created: ' + title
  });
  return getTaskForDesk(user, created.id);
}

function updateTaskForDesk(user, id, body = {}) {
  staffFor(user);
  const before = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!before || before.department !== 'accounts') throw new AccountsError('TASK_NOT_FOUND', 'No such task.', 404);

  const fields = [];
  const params = [];
  if (body.title !== undefined) {
    const title = String(body.title || '').trim();
    if (!title) throw new AccountsError('TITLE_REQUIRED', 'A task needs a title.', 400);
    fields.push('title = ?'); params.push(title);
  }
  if (body.description !== undefined) { fields.push('description = ?'); params.push(body.description ? String(body.description) : null); }
  if (body.notes !== undefined) { fields.push('notes = ?'); params.push(body.notes ? String(body.notes) : null); }
  if (body.priority !== undefined) {
    if (!TASK_PRIORITIES.includes(String(body.priority))) throw new AccountsError('PRIORITY_INVALID', 'Unknown priority.', 400);
    fields.push('priority = ?'); params.push(String(body.priority));
  }
  if (body.due_at !== undefined || body.dueAt !== undefined) { fields.push('due_at = ?'); params.push(dueAtFromBody(body)); }
  if (body.entity_type !== undefined) { fields.push('entity_type = ?'); params.push(body.entity_type || null); }
  if (body.entity_id !== undefined) { fields.push('entity_id = ?'); params.push(body.entity_id || null); }
  if (body.assigned_user_id !== undefined || body.assignee !== undefined) {
    fields.push('assigned_user_id = ?');
    params.push(body.assigned_user_id || resolveAssignee(body.assignee, user));
  }

  if (fields.length) {
    fields.push('updated_at = ?'); params.push(nowIso());
    params.push(id);
    db.prepare('UPDATE tasks SET ' + fields.join(', ') + ' WHERE id = ?').run(...params);
  }
  if (body.status !== undefined) setTaskStatusForDesk(user, id, body.status, body.status_note || null);

  opsRepo.recordActivity({
    actorUserId: user.id,
    entityType: 'task',
    entityId: id,
    action: 'task_updated',
    description: 'Task updated: ' + before.title
  });
  return getTaskForDesk(user, id);
}

function setTaskStatusForDesk(user, id, status, note) {
  staffFor(user);
  const next = String(status || '');
  if (!TASK_WRITABLE_STATUSES.includes(next)) throw new AccountsError('STATUS_INVALID', 'Unknown task status.', 400);
  const before = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!before || before.department !== 'accounts') throw new AccountsError('TASK_NOT_FOUND', 'No such task.', 404);
  const updated = opsRepo.updateTaskStatus(id, next, { actorUserId: user.id, note: note || null });
  opsRepo.recordActivity({
    actorUserId: user.id,
    entityType: 'task',
    entityId: id,
    action: 'task_status_' + next,
    description: 'Task "' + before.title + '": ' + before.status + ' -> ' + next
  });
  return taskRow(Object.assign({}, updated, { assignee_name: null }));
}

function customers(user) {
  staffFor(user);
  const rows = db.prepare(
    "SELECT p.id, p.full_name, p.phone, p.governorate, p.created_at, " +
    "  (SELECT count(*) FROM bookings b WHERE b.person_id = p.id) AS bookings_count, " +
    "  (SELECT count(*) FROM contracts c JOIN bookings b2 ON b2.id = c.booking_id WHERE b2.person_id = p.id) AS contracts_count, " +
    "  (SELECT count(*) FROM contracts c2 JOIN bookings b3 ON b3.id = c2.booking_id WHERE b3.person_id = p.id AND c2.status = 'signed') AS contracts_signed, " +
    "  (SELECT COALESCE(SUM(amount_piastres), 0) FROM payments WHERE payer_person_id = p.id AND status = 'paid') AS paid_piastres, " +
    "  (SELECT b4.reference FROM bookings b4 WHERE b4.person_id = p.id ORDER BY b4.created_at DESC LIMIT 1) AS booking_ref, " +
    "  (SELECT b5.status FROM bookings b5 WHERE b5.person_id = p.id ORDER BY b5.created_at DESC LIMIT 1) AS booking_status " +
    "FROM persons p JOIN users u ON u.person_id = p.id WHERE u.role = 'customer' ORDER BY p.created_at DESC"
  ).all();
  return rows.map((r) => ({
    id: r.id,
    full_name: r.full_name,
    phone: r.phone,
    governorate: r.governorate,
    registered_at: r.created_at,
    bookings_count: r.bookings_count,
    contracts_count: r.contracts_count,
    contracts_signed: r.contracts_signed,
    paid_egp: egp(r.paid_piastres),
    booking_ref: r.booking_ref || null,
    booking_status: r.booking_status || null
  }));
}

/* ------------------------------------- program changes and desk presence */

/**
 * The program-and-trip change pages. A change request is an internal request
 * with a modification kind, so the counts here are counts of stored rows; when
 * nothing has been requested the page says so instead of listing a prototype.
 */
const MODIFICATION_KINDS = ['program_change', 'trip_change'];
const MODIFICATION_STATUS_MAP = { open: 'new', in_progress: 'in_progress', closed: 'completed', cancelled: 'cancelled' };

function modificationRows(companyId) {
  const placeholders = MODIFICATION_KINDS.map(() => '?').join(',');
  const sql = 'SELECT r.*, p.full_name AS requested_by_name FROM internal_requests r ' +
    'LEFT JOIN users u ON u.id = r.requested_by_user_id ' +
    'LEFT JOIN persons p ON p.id = u.person_id ' +
    'WHERE r.kind IN (' + placeholders + ')' + (companyId ? ' AND r.company_id = ?' : '') +
    ' ORDER BY r.created_at DESC';
  return companyId ? db.prepare(sql).all(...MODIFICATION_KINDS, companyId) : db.prepare(sql).all(...MODIFICATION_KINDS);
}

/**
 * One program or trip change, for its detail page: the internal request itself,
 * the change it carries (original and requested programme in payload_json), the
 * company and the person behind it, the payments on the booking, and the trail
 * of what happened to the request.
 */
function tripChangeRecord(user, id) {
  staffFor(user);
  const r = db.prepare('SELECT * FROM internal_requests WHERE id = ?').get(id);
  if (!r || MODIFICATION_KINDS.indexOf(r.kind) === -1) throw new AccountsError('TRIP_CHANGE_NOT_FOUND', 'No such change request.', 404);
  const payload = (() => { try { return JSON.parse(r.payload_json || '{}'); } catch (_) { return {}; } })();
  const company = r.company_id ? db.prepare('SELECT * FROM companies WHERE id = ?').get(r.company_id) || {} : {};
  const requester = r.requested_by_user_id ? db.prepare('SELECT u.*, p.full_name, p.phone, p.email FROM users u LEFT JOIN persons p ON p.id = u.person_id WHERE u.id = ?').get(r.requested_by_user_id) || {} : {};
  const booking = r.booking_id ? db.prepare('SELECT b.*, p.full_name, p.phone FROM bookings b LEFT JOIN persons p ON p.id = b.person_id WHERE b.id = ?').get(r.booking_id) || {} : {};
  const payments = r.booking_id ? db.prepare('SELECT id, reference, amount_piastres, status, verification_status, method, created_at FROM payments WHERE booking_id = ? ORDER BY created_at').all(r.booking_id) : [];
  const activity = db.prepare("SELECT a.id, a.action, a.description, a.created_at, u.name AS actor FROM activity_events a " +
    "LEFT JOIN users u ON u.id = a.actor_user_id WHERE a.entity_type = 'internal_request' AND a.entity_id = ? ORDER BY a.created_at").all(r.id);
  const history = db.prepare('SELECT from_status, to_status, note, created_at FROM request_status_history WHERE request_id = ? ORDER BY created_at').all(r.id);
  return {
    id: r.id,
    reference: r.reference,
    kind: r.kind,
    status: r.status,
    title: r.title,
    details: r.details,
    created_at: r.created_at,
    updated_at: r.updated_at,
    closed_at: r.closed_at || null,
    sla_due_at: r.sla_due_at || null,
    payload: payload,
    company: { id: company.id || null, name_ar: company.name_ar || null, name_en: company.name_en || null, license: company.license_number || null, phone: company.phone || null, responsible_person: company.responsible_person || null },
    requester: { name: requester.full_name || requester.name || null, phone: requester.phone || null, email: requester.email || null },
    booking: { id: booking.id || null, reference: booking.reference || null, status: booking.status || null, customer_name: booking.full_name || null, customer_phone: booking.phone || null },
    payments: payments,
    activity: activity,
    history: history
  };
}

function tripChangeCompanies(user) {
  staffFor(user);
  const rows = db.prepare('SELECT id, name_ar, name_en, license_number, phone, responsible_person FROM companies ORDER BY name_ar').all();
  const companies = rows.map((c) => {
    const reqs = modificationRows(c.id);
    const last = reqs[0] || null;
    return {
      id: c.id,
      name_ar: c.name_ar,
      name_en: c.name_en || c.name_ar,
      license: c.license_number || '—',
      license_en: c.license_number || '—',
      phone: c.phone || '—',
      contact_person_ar: c.responsible_person || '—',
      contact_person_en: c.responsible_person || '—',
      contact_phone: c.phone || '—',
      totalRequests: reqs.length,
      newRequests: reqs.filter((r) => r.status === 'open').length,
      inProgressRequests: reqs.filter((r) => r.status === 'in_progress').length,
      completedRequests: reqs.filter((r) => r.status === 'closed').length,
      lastRequestDate: last ? String(last.created_at).replace('T', ' ').slice(0, 16) : null
    };
  });
  return {
    companies,
    summary: {
      companies: companies.length,
      totalRequests: companies.reduce((n, c) => n + c.totalRequests, 0),
      newRequests: companies.reduce((n, c) => n + c.newRequests, 0),
      inProgressRequests: companies.reduce((n, c) => n + c.inProgressRequests, 0),
      completedRequests: companies.reduce((n, c) => n + c.completedRequests, 0)
    }
  };
}

function tripChangeCompany(user, companyId) {
  staffFor(user);
  const company = db.prepare('SELECT * FROM companies WHERE id = ?').get(companyId);
  if (!company) throw new AccountsError('COMPANY_NOT_FOUND', 'No such company.', 404);
  const requests = modificationRows(companyId).map((r) => ({
    id: r.reference,
    raw_id: r.id,
    booking_id: r.booking_id || null,
    title: r.title,
    details: r.details || '',
    status: r.status,
    display_status: MODIFICATION_STATUS_MAP[r.status] || r.status,
    sla_due_at: r.sla_due_at,
    created_at: r.created_at,
    request_date: String(r.created_at || '').replace('T', ' ').slice(0, 16),
    payload: r.payload_json ? JSON.parse(r.payload_json) : null
  }));
  return {
    company: {
      id: company.id,
      name_ar: company.name_ar,
      name_en: company.name_en || company.name_ar,
      license: company.license_number || '—',
      license_en: company.license_number || '—',
      phone: company.phone || '—',
      email: company.email || null,
      whatsapp: company.whatsapp || null,
      contact_person_ar: company.responsible_person || '—',
      contact_person_en: company.responsible_person || '—',
      contact_phone: company.phone || '—'
    },
    requests,
    summary: {
      total: requests.length,
      new: requests.filter((r) => r.display_status === 'new').length,
      in_progress: requests.filter((r) => r.display_status === 'in_progress').length,
      completed: requests.filter((r) => r.display_status === 'completed').length
    }
  };
}

/** The desk's own availability flag, stored on the employee's staff profile. */
function presenceState(user) {
  staffFor(user);
  const row = db.prepare('SELECT presence FROM staff_profiles WHERE user_id = ?').get(user.id);
  return { state: (row && row.presence) || 'offline', stored: Boolean(row) };
}

function setPresenceState(user, state) {
  staffFor(user);
  const allowed = ['online_available', 'online_busy', 'offline'];
  if (!allowed.includes(state)) throw new AccountsError('PRESENCE_INVALID', 'Unknown availability state.', 400);
  const profile = db.prepare('SELECT id FROM staff_profiles WHERE user_id = ?').get(user.id);
  if (!profile) throw new AccountsError('STAFF_PROFILE_MISSING', 'This account has no staff profile to hold its availability.', 409);
  db.prepare('UPDATE staff_profiles SET presence = ?, updated_at = ? WHERE id = ?').run(state, nowIso(), profile.id);
  opsRepo.recordActivity({ actorUserId: user.id, entityType: 'staff_profile', entityId: profile.id, action: 'presence_changed', description: state });
  return { state, stored: true };
}

/* ------------------------------------------------ one collection, in full */

/**
 * The collection detail page: the payment the desk took, with the customer, the
 * booking, the program, the evidence that came with it and its audit trail.
 *
 * Approving and rejecting go through the same functions as the verification
 * queue, so the ledger, the schedule allocation and the customer notification
 * are the same act. Requesting a re-upload has no stored state of its own: it
 * is recorded as an event on the payment and leaves the verification state
 * where it is, rather than moving the payment into a state the database does
 * not define.
 */
function collectionDetail(user, id) {
  staffFor(user);
  const p = db.prepare(
    'SELECT pay.*, b.reference AS booking_reference, b.person_id, pr.title_ar AS program_ar, pr.title_en AS program_en, ' +
    '  s.booking_value_piastres AS value_piastres, per.full_name AS customer_name, per.phone AS customer_phone, ' +
    '  u.name AS verified_by_name ' +
    'FROM payments pay ' +
    'LEFT JOIN bookings b ON b.id = pay.booking_id ' +
    'LEFT JOIN persons per ON per.id = b.person_id ' +
    'LEFT JOIN programs pr ON pr.id = b.program_id ' +
    'LEFT JOIN booking_snapshots s ON s.booking_id = b.id ' +
    'LEFT JOIN users u ON u.id = pay.verified_by_user_id ' +
    'WHERE pay.id = ? OR pay.reference = ?'
  ).get(id, id);
  if (!p) throw new AccountsError('PAYMENT_NOT_FOUND', 'No such collection.', 404);

  const approved = p.status === 'paid' && p.verification_status === 'verified';
  const displayStatus = approved ? 'approved'
    : (p.verification_status === 'flagged' ? 'rejected' : 'under_review');

  const events = db.prepare(
    'SELECT a.*, u.name AS actor_name FROM activity_events a LEFT JOIN users u ON u.id = a.actor_user_id ' +
    'WHERE a.entity_type = \'payment\' AND a.entity_id = ? ORDER BY a.created_at ASC'
  ).all(p.id);

  const proof = db.prepare(
    "SELECT id, file_path, mime_type, byte_size, uploaded_by_user_id, created_at FROM documents " +
    "WHERE owner_type = 'payment' AND owner_id = ? ORDER BY created_at DESC LIMIT 1"
  ).get(p.id);

  return {
    id: p.reference,
    raw_id: p.id,
    booking_id: p.booking_reference || null,
    customer_name_ar: p.customer_name || '—',
    customer_name_en: p.customer_name || '—',
    customer_phone: p.customer_phone || null,
    program_name_ar: p.program_ar || '—',
    program_name_en: p.program_en || p.program_ar || '—',
    program_total: egp(p.value_piastres),
    amount: egp(p.amount_piastres),
    gateway_fee: egp(p.gateway_fee_piastres),
    payment_method: p.method,
    payment_method_ar: PAYMENT_METHOD_AR[p.method] || p.method,
    payment_method_en: PAYMENT_METHOD_EN[p.method] || p.method,
    transaction_date: String(p.created_at || '').replace('T', ' ').slice(0, 16),
    status: displayStatus,
    provider_status: p.verification_status,
    provider_name: p.external_reference || '—',
    rrn: p.external_reference || '—',
    // The payer's own account and Miqat's receiving account are not recorded.
    sender_account: '—',
    beneficiary_account: '—',
    proof_file: proof ? proof.file_path : null,
    assigned_emp_ar: p.verified_by_name || '—',
    assigned_emp_en: p.verified_by_name || '—',
    verification_notes: p.verification_notes || null,
    history: events.map((e) => ({
      action: e.action,
      date: String(e.created_at || '').replace('T', ' ').slice(0, 16),
      actor_ar: e.actor_name || '—',
      actor_en: e.actor_name || '—',
      details_ar: e.description || '',
      details_en: e.description || ''
    })),
    notes: events.filter((e) => e.action === 'payment_comment').map((e) => ({
      author_ar: e.actor_name || '—', author_en: e.actor_name || '—',
      date: String(e.created_at || '').replace('T', ' ').slice(0, 16),
      text: e.description || ''
    }))
  };
}

function approveCollection(user, id, body = {}) {
  staffFor(user);
  const result = approveBookingPayment(user, id, body);
  return { success: true, collection: collectionDetail(user, id), payment: result.payment };
}

function rejectCollection(user, id, body = {}) {
  staffFor(user);
  const result = rejectPayment(user, id, body);
  return { success: true, collection: collectionDetail(user, id), payment: result && result.payment ? result.payment : null };
}

function requestCollectionReupload(user, id, body = {}) {
  staffFor(user);
  const payment = db.prepare('SELECT * FROM payments WHERE id = ? OR reference = ?').get(id, id);
  if (!payment) throw new AccountsError('PAYMENT_NOT_FOUND', 'No such collection.', 404);
  if (payment.verification_status === 'verified') {
    throw new AccountsError('PAYMENT_ALREADY_VERIFIED', 'A verified payment does not need another proof.');
  }
  const reason = String(body.reason || body.note || body.text || '').trim();
  if (!reason) throw new AccountsError('REUPLOAD_REASON_REQUIRED', 'Say what the customer has to re-upload.');
  opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'payment', entityId: payment.id,
    action: 'reupload_requested', description: reason.slice(0, 500)
  });
  return { success: true, collection: collectionDetail(user, id) };
}

/* ------------------------------------------------- one customer, in full */

/**
 * The customer detail page: the person, their bookings, the payments made
 * against those bookings, the refunds raised on them and a timeline of what
 * happened. Two of the page's sections have no table behind them: a separate
 * receipt register (the payments table is the record of money received) and
 * program-modification requests. They come back empty with a flag, and the page
 * says so instead of showing a prototype list.
 */
function customerDetail(user, customerId) {
  staffFor(user);
  const person = db.prepare('SELECT * FROM persons WHERE id = ?').get(customerId);
  if (!person) throw new AccountsError('CUSTOMER_NOT_FOUND', 'No such customer.', 404);

  const bookingRows = db.prepare(
    'SELECT b.*, co.name_ar AS company_ar, co.name_en AS company_en, ' +
    '  pr.title_ar AS program_ar, pr.title_en AS program_en, ' +
    '  s.booking_value_piastres AS value_piastres, ' +
    '  (SELECT COALESCE(SUM(pay.amount_piastres),0) FROM payments pay WHERE pay.booking_id = b.id AND pay.status = \'paid\') AS paid_piastres ' +
    'FROM bookings b ' +
    'LEFT JOIN companies co ON co.id = b.company_id ' +
    'LEFT JOIN programs pr ON pr.id = b.program_id ' +
    'LEFT JOIN booking_snapshots s ON s.booking_id = b.id ' +
    'WHERE b.person_id = ? ORDER BY b.created_at DESC'
  ).all(customerId);

  const bookings = bookingRows.map((b) => {
    const value = Number(b.value_piastres) || 0;
    const paid = Number(b.paid_piastres) || 0;
    return {
      id: b.reference,
      raw_id: b.id,
      program_ar: b.program_ar || '—',
      program_en: b.program_en || b.program_ar || '—',
      company_ar: b.company_ar || '—',
      company_en: b.company_en || b.company_ar || '—',
      // No season is recorded on the trip or the program.
      travel_season_ar: '—',
      travel_season_en: '—',
      travelers_count: b.travelers_count,
      total_price: egp(value),
      paid_amount: egp(paid),
      remaining: egp(Math.max(0, value - paid)),
      booking_status: b.status,
      payment_status: bookingPaymentStatus(paid, value),
      booking_date: b.created_at ? String(b.created_at).slice(0, 10) : null
    };
  });

  const ids = bookingRows.map((b) => b.id);
  const payments = ids.length ? db.prepare(
    'SELECT pay.*, b.reference AS booking_reference FROM payments pay LEFT JOIN bookings b ON b.id = pay.booking_id ' +
    'WHERE pay.booking_id IN (' + ids.map(() => '?').join(',') + ') ORDER BY pay.created_at DESC'
  ).all(...ids).map((p) => ({
    id: p.reference,
    raw_id: p.id,
    booking_id: p.booking_reference,
    amount: egp(p.amount_piastres),
    method_ar: PAYMENT_METHOD_AR[p.method] || p.method,
    method_en: PAYMENT_METHOD_EN[p.method] || p.method,
    status: p.status,
    verification_state: p.verification_status,
    receipt_ref: p.external_reference || '—',
    date: String(p.created_at || '').replace('T', ' ').slice(0, 16)
  })) : [];

  const refunds = ids.length ? db.prepare(
    'SELECT r.*, b.reference AS booking_reference FROM refunds r LEFT JOIN bookings b ON b.id = r.booking_id ' +
    'WHERE r.booking_id IN (' + ids.map(() => '?').join(',') + ') ORDER BY r.created_at DESC'
  ).all(...ids).map((r) => ({
    id: r.reference,
    refund_id: r.reference,
    booking_id: r.booking_reference,
    amount: egp(r.amount_piastres),
    reason_ar: r.reason || '—',
    reason_en: r.reason || '—',
    status: r.status,
    request_date: String(r.created_at || '').replace('T', ' ').slice(0, 16)
  })) : [];

  const timeline = [];
  ids.forEach((bookingId) => {
    const log = bookingActivityLog(user, bookingId);
    log.entries.forEach((e) => timeline.push({
      title_ar: e.title_ar, title_en: e.title_en,
      desc_ar: e.desc_ar + ' (' + log.booking.reference + ')',
      desc_en: e.desc_en + ' (' + log.booking.reference + ')',
      category: e.type, date: e.date
    }));
  });
  timeline.sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')));

  const totalAmount = bookings.reduce((n, b) => n + Math.round(b.total_price * 100), 0);
  const totalPaid = bookings.reduce((n, b) => n + Math.round(b.paid_amount * 100), 0);
  const outstanding = bookings.reduce((n, b) => n + Math.round(b.remaining * 100), 0);
  const pendingReceipts = payments.filter((p) => p.verification_state === 'pending_review').length;
  const pendingRefunds = refunds.filter((r) => r.status === 'requested' || r.status === 'approved').length;

  return {
    id: person.id,
    name_ar: person.full_name,
    name_en: person.full_name,
    phone: person.phone,
    whatsapp: person.phone,
    email: person.email || null,
    governorate_ar: person.governorate || null,
    governorate_en: person.governorate || null,
    registered_date: person.created_at ? String(person.created_at).slice(0, 10) : null,
    summary: {
      totalBookings: bookings.length,
      activeBookings: bookingRows.filter((b) => ['confirmed', 'completed', 'travelling'].includes(b.status)).length,
      totalAmount: egp(totalAmount),
      totalPaid: egp(totalPaid),
      outstandingBalance: egp(outstanding),
      pendingItemsCount: pendingReceipts + pendingRefunds,
      pendingReceipts,
      pendingRefunds,
      pendingChanges: 0
    },
    bookings,
    payments,
    // No separate receipt register exists: the payments table is the record.
    receipts: [],
    receipts_recorded: false,
    refunds,
    // No table records program-modification requests.
    tripChanges: [],
    trip_changes_recorded: false,
    timeline
  };
}

/* ------------------------------------------ staff settings and requests */

/**
 * The employee's own settings and their permission requests.
 *
 * Notification and display preferences live as JSON on staff_profiles, one row
 * per employee, so they follow the account rather than the browser. When nothing
 * is stored the read says so (recorded: false) instead of pretending a default
 * was the employee's choice.
 */
function staffProfileRow(user) {
  return db.prepare('SELECT * FROM staff_profiles WHERE user_id = ?').get(user.id) || null;
}

function parseJson(text) {
  if (!text) return null;
  try { return JSON.parse(text); } catch (err) { return null; }
}

function preferencesState(user) {
  staffFor(user);
  const row = staffProfileRow(user);
  const notifications = parseJson(row && row.notification_prefs);
  const display = parseJson(row && row.display_prefs);
  return {
    notifications: notifications || null,
    display: display || null,
    recorded: { notifications: Boolean(notifications), display: Boolean(display) }
  };
}

function savePreferences(user, kind, payload) {
  staffFor(user);
  const row = staffProfileRow(user);
  if (!row) throw new AccountsError('STAFF_PROFILE_MISSING', 'This account has no staff profile to save settings on.', 409);
  const column = kind === 'display' ? 'display_prefs' : 'notification_prefs';
  if (!payload || typeof payload !== 'object') throw new AccountsError('PREFERENCES_REQUIRED', 'Send the settings as an object.');
  // No WhatsApp sender exists in this build. The switch cannot be honoured, so the
  // key is dropped here rather than stored: a saved preference that nothing acts
  // on reads as a promise the product does not keep.
  if (kind === 'notifications') {
    payload = Object.assign({}, payload);
    delete payload.whatsappOfflineEnabled;
  }
  db.prepare('UPDATE staff_profiles SET ' + column + ' = ? WHERE user_id = ?').run(JSON.stringify(payload).slice(0, 4000), user.id);
  opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'staff_profile', entityId: row.id,
    action: kind === 'display' ? 'display_prefs_saved' : 'notification_prefs_saved',
    description: 'Settings saved for ' + (row.employee_code || user.id)
  });
  return preferencesState(user);
}

/* ------------------------------------------- permission grants (per person) */

/**
 * The permissions one employee holds: the role's own list plus the grants made
 * to that person. A grant is the record of an approved permission request, and
 * revoking it leaves the row with revoked_at set.
 */
function activeGrants(userId) {
  return db.prepare(
    `SELECT g.*, u.name AS granted_by_name, r.reference AS request_reference
       FROM employee_permission_grants g
       LEFT JOIN users u ON u.id = g.granted_by_user_id
       LEFT JOIN permission_requests r ON r.id = g.request_id
      WHERE g.user_id = ? AND g.revoked_at IS NULL
      ORDER BY g.granted_at DESC`
  ).all(userId);
}

function rolePermissionKeys(roleId) {
  const role = db.prepare('SELECT permissions_json FROM roles WHERE id = ?').get(roleId);
  return parseJson(role && role.permissions_json) || [];
}

/** The union the app reads wherever it asks what an employee may do. */
function effectivePermissions(userId, roleId) {
  const roleKeys = rolePermissionKeys(roleId);
  const grants = activeGrants(userId);
  const grantedKeys = grants.map((g) => g.permission_key);
  const keys = roleKeys.slice();
  grantedKeys.forEach((k) => { if (keys.indexOf(k) === -1) keys.push(k); });
  return {
    role_keys: roleKeys,
    granted_keys: grantedKeys,
    keys,
    grants: grants.map((g) => ({
      id: g.id,
      permission_key: g.permission_key,
      request_reference: g.request_reference || null,
      granted_by_name: g.granted_by_name || null,
      granted_at: g.granted_at ? String(g.granted_at).replace('T', ' ').slice(0, 16) : null
    }))
  };
}

/** One row per grant for the administration, including the revoked ones. */
function permissionGrantsBoard(user, filters = {}) {
  staffFor(user);
  adminOnly(user, 'read the permission grants');
  const userId = String(filters.user_id || '').trim();
  const rows = db.prepare(
    `SELECT g.*, COALESCE(p.full_name, u.name) AS employee_name, u.phone AS employee_phone,
            gb.name AS granted_by_name, rb.name AS revoked_by_name, r.reference AS request_reference
       FROM employee_permission_grants g
       LEFT JOIN users u ON u.id = g.user_id
       LEFT JOIN persons p ON p.id = u.person_id
       LEFT JOIN users gb ON gb.id = g.granted_by_user_id
       LEFT JOIN users rb ON rb.id = g.revoked_by_user_id
       LEFT JOIN permission_requests r ON r.id = g.request_id
      ${userId ? 'WHERE g.user_id = ?' : ''}
      ORDER BY g.granted_at DESC LIMIT 200`
  ).all(...(userId ? [userId] : []));
  return {
    rows: rows.map((g) => ({
      id: g.id,
      user_id: g.user_id,
      employee_name: g.employee_name || null,
      employee_phone: g.employee_phone || null,
      permission_key: g.permission_key,
      request_reference: g.request_reference || null,
      granted_by_name: g.granted_by_name || null,
      granted_at: g.granted_at ? String(g.granted_at).replace('T', ' ').slice(0, 16) : null,
      revoked_at: g.revoked_at ? String(g.revoked_at).replace('T', ' ').slice(0, 16) : null,
      revoked_by_name: g.revoked_by_name || null,
      revoke_note: g.revoke_note || null,
      active: !g.revoked_at
    })),
    active_count: rows.filter((g) => !g.revoked_at).length,
    revoked_count: rows.filter((g) => g.revoked_at).length
  };
}

/** Taking a granted permission back off one employee. */
function revokePermissionGrant(user, grantId, body = {}) {
  staffFor(user);
  adminOnly(user, 'revoke a permission grant');
  const note = String(body.note || body.reason || '').trim();
  const grant = db.prepare('SELECT * FROM employee_permission_grants WHERE id = ?').get(grantId);
  if (!grant) throw new AccountsError('GRANT_NOT_FOUND', 'No such permission grant.', 404);
  if (grant.revoked_at) throw new AccountsError('GRANT_ALREADY_REVOKED', 'That grant is already revoked.', 409);
  db.prepare('UPDATE employee_permission_grants SET revoked_by_user_id = ?, revoked_at = ?, revoke_note = ? WHERE id = ?')
    .run(user.id, nowIso(), note ? note.slice(0, 500) : null, grant.id);
  opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'permission_grant', entityId: grant.id,
    action: 'permission_grant_revoked',
    description: grant.permission_key + (note ? ' — ' + note.slice(0, 200) : '')
  });
  const after = db.prepare('SELECT * FROM employee_permission_grants WHERE id = ?').get(grant.id);
  return {
    id: after.id,
    user_id: after.user_id,
    permission_key: after.permission_key,
    revoked_at: after.revoked_at,
    revoke_note: after.revoke_note,
    active: false
  };
}

/** What this employee's role allows, read from roles.permissions_json. */
function permissionCatalogue(user) {
  staffFor(user);
  const role = db.prepare('SELECT id, title_ar, title_en, permissions_json FROM roles WHERE id = ?').get(user.role);
  const keys = parseJson(role && role.permissions_json) || [];
  const requests = db.prepare(
    `SELECT r.*, u.name AS decided_by_name FROM permission_requests r
       LEFT JOIN users u ON u.id = r.decided_by_user_id
      WHERE r.user_id = ? ORDER BY r.created_at DESC LIMIT 50`
  ).all(user.id).map((r) => ({
    id: r.reference,
    raw_id: r.id,
    permission_key: r.permission_key,
    reason: r.reason,
    status: r.status,
    decision_note: r.decision_note || null,
    decided_at: r.decided_at ? String(r.decided_at).replace('T', ' ').slice(0, 16) : null,
    decided_by_name: r.decided_by_name || null,
    created_at: String(r.created_at).replace('T', ' ').slice(0, 16)
  }));
  const effective = effectivePermissions(user.id, user.role);
  const permissions = effective.keys.map((key) => ({
    key,
    name_ar: key,
    name_en: key,
    // Where the key comes from: the role itself, or a grant made to this person.
    from_role: effective.role_keys.indexOf(key) !== -1,
    granted_individually: effective.role_keys.indexOf(key) === -1 && effective.granted_keys.indexOf(key) !== -1
  }));
  return {
    role: role ? { id: role.id, title_ar: role.title_ar, title_en: role.title_en } : null,
    permissions,
    keys: effective.keys,
    role_keys: effective.role_keys,
    granted_keys: effective.granted_keys,
    grants: effective.grants,
    recorded: Boolean(role),
    requests
  };
}

function requestPermissionChange(user, body = {}) {
  staffFor(user);
  const permissionKey = String(body.permissionKey || body.key || '').trim();
  const reason = String(body.reason || '').trim();
  if (!permissionKey) throw new AccountsError('PERMISSION_REQUIRED', 'Pick the permission you are asking for.');
  if (reason.length < 10) throw new AccountsError('REASON_TOO_SHORT', 'Say why, in at least ten characters.');
  const role = db.prepare('SELECT permissions_json FROM roles WHERE id = ?').get(user.role);
  const keys = parseJson(role && role.permissions_json) || [];
  if (keys.length && !keys.includes(permissionKey) && permissionKey.indexOf(':') === -1) {
    throw new AccountsError('PERMISSION_UNKNOWN', 'That permission is not part of your role.');
  }
  const id = newId('prq');
  const count = db.prepare('SELECT count(*) AS c FROM permission_requests').get().c;
  const reference = 'MQT-PRM-' + String(count + 1).padStart(4, '0');
  db.prepare(`INSERT INTO permission_requests (id, reference, user_id, permission_key, reason, status, created_at, updated_at)
              VALUES (?,?,?,?,?, 'open', ?, ?)`)
    .run(id, reference, user.id, permissionKey, reason.slice(0, 1000), nowIso(), nowIso());
  opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'permission_request', entityId: id,
    action: 'permission_requested', description: 'Permission requested: ' + permissionKey
  });
  return { id: reference, raw_id: id, permission_key: permissionKey, reason: reason.slice(0, 1000), status: 'open', created_at: String(nowIso()).replace('T', ' ').slice(0, 16) };
}

/** The signed-in employee as the profile page reads them. */
function staffProfile(user) {
  staffFor(user);
  const row = db.prepare(`SELECT u.id, u.phone, u.email, u.role, u.status, u.created_at,
                                 p.full_name, p.email AS person_email, p.governorate,
                                 s.employee_code, s.department_ar, s.department_en, s.role_title_ar, s.role_title_en,
                                 s.whatsapp, s.status AS staff_status, s.presence
                            FROM users u
                            LEFT JOIN persons p ON p.id = u.person_id
                            LEFT JOIN staff_profiles s ON s.user_id = u.id
                           WHERE u.id = ?`).get(user.id);
  if (!row) throw new AccountsError('PROFILE_NOT_FOUND', 'No profile for this account.', 404);
  return {
    name: row.full_name || null,
    phone: row.phone || null,
    email: row.email || row.person_email || null,
    governorate: row.governorate || null,
    role: row.role,
    employee_code: row.employee_code || null,
    department_ar: row.department_ar || null,
    department_en: row.department_en || null,
    role_title_ar: row.role_title_ar || null,
    role_title_en: row.role_title_en || null,
    whatsapp: row.whatsapp || null,
    presence: row.presence || null,
    account_status: row.status || null,
    created_at: row.created_at ? String(row.created_at).replace('T', ' ').slice(0, 16) : null
  };
}

/**
 * The queue the administration reads: permission requests filed by employees,
 * with who asked, what for, why, and where each one stands. The counts come from
 * the same rows the list shows.
 */
function permissionRequestsQueue(user, filters = {}) {
  staffFor(user);
  adminOnly(user, 'read the permission requests queue');
  const status = ['open', 'approved', 'rejected'].includes(filters.status) ? filters.status : 'all';
  const source = ['accounts', 'sales'].includes(filters.source) ? filters.source : 'all';
  const q = String(filters.q || '').trim();
  const limit = Math.min(Math.max(Number(filters.limit) || 10, 1), 100);
  const page = Math.max(Number(filters.page) || 1, 1);
  const where = [];
  const params = [];
  if (status !== 'all') { where.push('r.status = ?'); params.push(status); }
  if (source !== 'all') { where.push("COALESCE(r.source,'accounts') = ?"); params.push(source); }
  if (q) {
    where.push("(r.reference LIKE ? OR r.permission_key LIKE ? OR r.reason LIKE ? OR COALESCE(p.full_name, u.name, '') LIKE ?)");
    const like = '%' + q + '%';
    params.push(like, like, like, like);
  }
  const whereSql = where.length ? ' WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(
    `SELECT count(*) AS c FROM permission_requests r
       LEFT JOIN users u ON u.id = r.user_id
       LEFT JOIN persons p ON p.id = u.person_id` + whereSql
  ).get(...params).c;
  const rows = db.prepare(
    `SELECT r.*, COALESCE(p.full_name, u.name) AS requester_name, u.phone AS requester_phone,
            u.role AS requester_role, s.employee_code, s.department_ar, s.department_en,
            se.name_ar AS sales_name_ar, se.name_en AS sales_name_en, se.employee_code AS sales_employee_code,
            g.id AS grant_id, g.granted_at AS grant_granted_at,
            (SELECT gg.revoked_at FROM employee_permission_grants gg
              WHERE gg.request_id = r.id AND gg.revoked_at IS NOT NULL
              ORDER BY gg.revoked_at DESC LIMIT 1) AS grant_revoked_at,
            (SELECT rb.name FROM employee_permission_grants gg
               LEFT JOIN users rb ON rb.id = gg.revoked_by_user_id
              WHERE gg.request_id = r.id AND gg.revoked_at IS NOT NULL
              ORDER BY gg.revoked_at DESC LIMIT 1) AS grant_revoked_by_name,
            (SELECT gg.revoke_note FROM employee_permission_grants gg
              WHERE gg.request_id = r.id AND gg.revoked_at IS NOT NULL
              ORDER BY gg.revoked_at DESC LIMIT 1) AS grant_revoke_note,
            d.name AS decided_by_name
       FROM permission_requests r
       LEFT JOIN users u ON u.id = r.user_id
       LEFT JOIN persons p ON p.id = u.person_id
       LEFT JOIN staff_profiles s ON s.user_id = u.id
       LEFT JOIN sales_employees se ON se.id = r.sales_employee_id
       LEFT JOIN employee_permission_grants g ON g.request_id = r.id AND g.revoked_at IS NULL
       LEFT JOIN users d ON d.id = r.decided_by_user_id` + whereSql +
    " ORDER BY CASE r.status WHEN 'open' THEN 0 ELSE 1 END, r.created_at DESC LIMIT ? OFFSET ?"
  ).all(...params, limit, (page - 1) * limit);
  const counts = db.prepare(
    "SELECT SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open_count, " +
    "       SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved_count, " +
    "       SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected_count, " +
    '       count(*) AS total FROM permission_requests'
  ).get();
  return {
    rows: rows.map((r) => ({
      id: r.reference,
      raw_id: r.id,
      source: r.source || 'accounts',
      requester_name: r.requester_name || (r.sales_name_ar || r.sales_name_en || null),
      permission_label_ar: r.permission_label_ar || null,
      permission_label_en: r.permission_label_en || null,
      sales_employee_code: r.sales_employee_code || null,
      requester_phone: r.requester_phone || null,
      requester_role: r.requester_role || null,
      employee_code: r.employee_code || null,
      department_ar: r.department_ar || null,
      department_en: r.department_en || null,
      permission_key: r.permission_key,
      reason: r.reason,
      status: r.status,
      decision_note: r.decision_note || null,
      decided_by_name: r.decided_by_name || null,
      decided_at: r.decided_at ? String(r.decided_at).replace('T', ' ').slice(0, 16) : null,
      grant_id: r.grant_id || null,
      granted_at: r.grant_granted_at ? String(r.grant_granted_at).replace('T', ' ').slice(0, 16) : null,
      grant_revoked_at: r.grant_revoked_at ? String(r.grant_revoked_at).replace('T', ' ').slice(0, 16) : null,
      grant_revoked_by_name: r.grant_revoked_by_name || null,
      grant_revoke_note: r.grant_revoke_note || null,
      created_at: String(r.created_at).replace('T', ' ').slice(0, 16)
    })),
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
    counts: {
      open: Number(counts.open_count || 0),
      approved: Number(counts.approved_count || 0),
      rejected: Number(counts.rejected_count || 0),
      total: Number(counts.total || 0)
    },
    filter: { status, source, q }
  };
}

/**
 * Recording the administration's decision on a permission request.
 *
 * An approval records the decision and grants that one permission to that one
 * employee in `employee_permission_grants`; a rejection records the decision
 * and grants nothing. Both are written in the same transaction, so a grant that
 * cannot be written leaves no decision behind. `roles.permissions_json` is
 * never touched: the grant sits on the person, on top of their role.
 * `decision_note` holds the reason, and a rejection requires one.
 */
function decidePermissionRequest(user, id, body = {}) {
  staffFor(user);
  adminOnly(user, 'decide a permission request');
  const decision = body.decision;
  if (decision !== 'approved' && decision !== 'rejected') {
    throw new AccountsError('DECISION_INVALID', 'The decision is approved or rejected.', 400);
  }
  const note = String(body.note || body.reason || '').trim();
  if (decision === 'rejected' && note.length < 3) {
    throw new AccountsError('REJECTION_REASON_REQUIRED', 'A rejection needs a written reason.', 400);
  }
  const row = db.prepare('SELECT * FROM permission_requests WHERE id = ? OR reference = ?').get(id, id);
  if (!row) throw new AccountsError('REQUEST_NOT_FOUND', 'No such permission request.', 404);
  if (row.status !== 'open') {
    throw new AccountsError('REQUEST_ALREADY_DECIDED', 'This request is already ' + row.status + '.', 409);
  }
  // The decision and the grant are one write: if the grant cannot be made, the
  // decision does not land either.
  const granted = tx(() => {
    db.prepare(`UPDATE permission_requests
                   SET status = ?, decided_by_user_id = ?, decided_at = ?, decision_note = ?, updated_at = ?
                 WHERE id = ?`)
      .run(decision, user.id, nowIso(), note ? note.slice(0, 1000) : null, nowIso(), row.id);
    if (decision !== 'approved') return null;
    // A permission the role already carries needs no grant, and a permission
    // already granted to this person is not granted twice.
    const roleRow = db.prepare('SELECT permissions_json FROM roles WHERE id = (SELECT role FROM users WHERE id = ?)').get(row.user_id);
    const roleKeys = parseJson(roleRow && roleRow.permissions_json) || [];
    if (roleKeys.indexOf(row.permission_key) !== -1) return { existing: { reason: 'ALREADY_IN_ROLE' } };
    const existing = db.prepare(
      'SELECT * FROM employee_permission_grants WHERE user_id = ? AND permission_key = ? AND revoked_at IS NULL'
    ).get(row.user_id, row.permission_key);
    if (existing) return { existing: { reason: 'ALREADY_ACTIVE' } };
    const grantId = newId('pg');
    db.prepare(`INSERT INTO employee_permission_grants (id, user_id, permission_key, request_id, granted_by_user_id, granted_at, created_at)
                VALUES (?,?,?,?,?,?,?)`)
      .run(grantId, row.user_id, row.permission_key, row.id, user.id, nowIso(), nowIso());
    return { grantId };
  });
  opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'permission_request', entityId: row.id,
    action: 'permission_request_' + decision,
    description: row.reference + ' ' + row.permission_key + (note ? ' — ' + note.slice(0, 200) : '')
  });
  opsRepo.notifyUser({
    recipientUserId: row.user_id,
    portal: 'accounts',
    category: 'permission_request_' + decision,
    titleAr: decision === 'approved' ? 'تم اعتماد طلب الصلاحية' : 'تم رفض طلب الصلاحية',
    titleEn: decision === 'approved' ? 'Your permission request was approved' : 'Your permission request was rejected',
    bodyAr: row.permission_key + (note ? ' — ' + note : ''),
    bodyEn: row.permission_key + (note ? ' — ' + note : ''),
    entityType: 'permission_request',
    entityId: row.id
  });
  const updated = db.prepare('SELECT * FROM permission_requests WHERE id = ?').get(row.id);
  const effective = effectivePermissions(row.user_id, db.prepare('SELECT role FROM users WHERE id = ?').get(row.user_id).role);
  return {
    id: updated.reference,
    raw_id: updated.id,
    source: updated.source || 'accounts',
    status: updated.status,
    decided_by_user_id: updated.decided_by_user_id,
    decided_at: updated.decided_at,
    decision_note: updated.decision_note,
    // What the approval actually did: the grant it wrote, or why nothing changed.
    grant: decision !== 'approved'
      ? null
      : (granted && granted.existing
        ? { created: false, reason: granted.existing.reason, permission_key: row.permission_key }
        : { created: true, permission_key: row.permission_key, id: granted && granted.grantId }),
    effective_keys: effective.keys
  };
}

/* ---------------------------------------------- cancellations register */

/**
 * Every cancellation request with the booking it belongs to, the customer, the
 * company, what was actually paid and the latest refund on that booking.
 *
 * The screen's five refund states are derived, not stored twice:
 *   failed      the bank refused the wire (refunds.failed_at)
 *   completed   the customer confirmed receipt (customer_confirmed_at), or paid
 *   processing  the transfer was recorded and the receipt is still unconfirmed
 *   pending     the refund exists and was approved, nothing sent yet
 *   none        no refund on the booking, or the refund was rejected
 */
const CANCELLATION_LIST = `
  SELECT bc.id, bc.booking_id, bc.reason, bc.status AS cancellation_status,
         bc.created_at, bc.updated_at, bc.requested_by_user_id,
         ru.role AS requester_role, ru.name AS requester_name,
         b.reference AS booking_reference, b.person_id AS customer_id, b.company_id,
         p.full_name AS customer_name, p.phone AS customer_phone,
         c.name_ar AS company_name_ar, c.name_en AS company_name_en,
         snap.booking_value_piastres,
         (SELECT COALESCE(SUM(amount_piastres), 0) FROM payments
           WHERE booking_id = b.id AND status = 'paid' AND verification_status = 'verified') AS approved_paid_piastres,
         (SELECT COALESCE(SUM(amount_piastres), 0) FROM payments
           WHERE booking_id = b.id AND NOT (status = 'paid' AND verification_status = 'verified')) AS pending_paid_piastres,
         (SELECT COALESCE(SUM(amount_piastres), 0) FROM refunds
           WHERE booking_id = b.id AND (customer_confirmed_at IS NOT NULL OR status = 'paid')) AS executed_piastres,
         r.id AS refund_id, r.reference AS refund_reference, r.status AS refund_status,
         r.amount_piastres AS refund_amount_piastres, r.transferred_at, r.transfer_reference,
         r.customer_confirmed_at, r.failed_at, r.failure_reason,
         (SELECT COUNT(*) FROM refund_executions e WHERE e.refund_id = r.id AND e.failed_at IS NULL) AS executions_count,
         (SELECT COALESCE(SUM(e.amount_piastres), 0) FROM refund_executions e WHERE e.refund_id = r.id AND e.failed_at IS NULL) AS executed_piastres
    FROM booking_cancellations bc
    JOIN bookings b ON b.id = bc.booking_id
    LEFT JOIN persons p ON p.id = b.person_id
    LEFT JOIN companies c ON c.id = b.company_id
    LEFT JOIN booking_snapshots snap ON snap.booking_id = b.id
    LEFT JOIN users ru ON ru.id = bc.requested_by_user_id
    LEFT JOIN refunds r ON r.id = (SELECT id FROM refunds WHERE booking_id = b.id ORDER BY created_at DESC LIMIT 1)
   ORDER BY bc.created_at DESC
   LIMIT 500`;

function cancellationDisplayStatus(status) {
  if (status === 'requested') return 'under_review';
  if (status === 'approved' || status === 'refunded') return 'cancelled';
  if (status === 'rejected') return 'rejected';
  return status;
}

function cancellationRefundState(row) {
  if (row.failed_at) return 'failed';
  if (row.customer_confirmed_at || row.refund_status === 'paid') return 'completed';
  // Any execution on the request means money has moved, even if the request is not
  // closed yet: that is "processing", and it no longer depends on the single legacy
  // column that only fills when the request closes.
  if (row.executions_count > 0) return 'processing';
  if (row.refund_status === 'requested' || row.refund_status === 'approved') return 'pending';
  return 'none';
}

function cancellationStamp(value) {
  return value ? String(value).replace('T', ' ').slice(0, 16) : null;
}

/** The source of the request is who asked: the customer, or the company side. */
function cancellationSource(row) {
  if (!row.requester_role) return 'unrecorded';
  return row.requester_role === 'customer' ? 'customer' : 'company';
}

function cancellationRow(row) {
  const approved = Number(row.approved_paid_piastres) || 0;
  const pending = Number(row.pending_paid_piastres) || 0;
  const executed = Number(row.executed_piastres) || 0;
  const value = Number(row.booking_value_piastres) || 0;
  const due = Math.max(0, approved - executed);
  const source = cancellationSource(row);
  return {
    id: row.id,
    booking_id: row.booking_reference || row.booking_id,
    raw_booking_id: row.booking_id,
    customer_id: row.customer_id,
    customer_name_ar: row.customer_name || null,
    customer_name_en: row.customer_name || null,
    customer_phone: row.customer_phone || null,
    company_id: row.company_id || null,
    company_name_ar: row.company_name_ar || null,
    company_name_en: row.company_name_en || null,
    source,
    source_recorded: source !== 'unrecorded',
    requester_name: row.requester_name || null,
    requester_role: row.requester_role || null,
    cancellation_status: cancellationDisplayStatus(row.cancellation_status),
    stored_cancellation_status: row.cancellation_status,
    refund_status: cancellationRefundState(row),
    created_at: cancellationStamp(row.created_at),
    updated_at: cancellationStamp(row.updated_at || row.created_at),
    cancellation_reason_ar: row.reason || null,
    cancellation_reason_en: row.reason || null,
    rejection_reason_ar: null,
    rejection_reason_en: null,
    financials: {
      booking_total: egp(value),
      approved_paid: egp(approved),
      pending_paid: egp(pending),
      refund_due: egp(due),
      executed_refund: egp(executed),
      remaining_refund: egp(due)
    },
    refund: row.refund_id ? {
      id: row.refund_id,
      reference: row.refund_reference,
      status: row.refund_status,
      amount_egp: egp(row.refund_amount_piastres),
      transferred_at: cancellationStamp(row.transferred_at),
      transfer_reference: row.transfer_reference || null,
      customer_confirmed_at: cancellationStamp(row.customer_confirmed_at),
      failed_at: cancellationStamp(row.failed_at),
      failure_reason: row.failure_reason || null
    } : null
  };
}

function cancellationRows() {
  return db.prepare(CANCELLATION_LIST).all().map(cancellationRow);
}

function filterCancellationRows(rows, filters = {}) {
  let list = rows.slice();
  const section = filters.section || 'all';
  if (section === 'current') {
    list = list.filter((r) => r.cancellation_status === 'under_review' ||
      (r.cancellation_status === 'cancelled' && r.refund_status !== 'completed'));
  } else if (section === 'archive') {
    list = list.filter((r) => r.cancellation_status === 'cancelled' && r.refund_status === 'completed');
  }
  const q = String(filters.query || '').trim().toLowerCase();
  if (q) {
    list = list.filter((r) => [r.id, r.booking_id, r.customer_name_ar, r.customer_phone, r.company_name_ar]
      .some((v) => v && String(v).toLowerCase().includes(q)));
  }
  if (filters.source && filters.source !== 'all') list = list.filter((r) => r.source === filters.source);
  if (filters.cancellation_status && filters.cancellation_status !== 'all') {
    list = list.filter((r) => r.cancellation_status === filters.cancellation_status);
  }
  if (filters.refund_status && filters.refund_status !== 'all') {
    list = list.filter((r) => r.refund_status === filters.refund_status);
  }
  if (filters.dateFrom) list = list.filter((r) => String(r.created_at || '').slice(0, 10) >= filters.dateFrom);
  if (filters.dateTo) list = list.filter((r) => String(r.created_at || '').slice(0, 10) <= filters.dateTo);
  if (filters.hasPendingPayments === true) list = list.filter((r) => r.financials.pending_paid > 0);
  return list;
}

/** Cards count the whole register; the table below them is the filtered view. */
function cancellationSummaryFrom(rows) {
  const cancelled = rows.filter((r) => r.cancellation_status === 'cancelled');
  const pendingRows = cancelled.filter((r) => r.refund_status === 'pending' || r.refund_status === 'processing');
  const completedRows = cancelled.filter((r) => r.refund_status === 'completed');
  const failedRows = rows.filter((r) => r.refund_status === 'failed');
  const sum = (list, pick) => list.reduce((n, r) => n + (Number(pick(r)) || 0), 0);
  return {
    totalRequests: rows.length,
    awaitingReview: rows.filter((r) => r.cancellation_status === 'under_review').length,
    pendingRefunds: pendingRows.length,
    completedRefunds: completedRows.length,
    failedOperations: failedRows.length,
    totalRefundDuePending: sum(pendingRows.concat(failedRows), (r) => r.financials.refund_due),
    totalRefundExecuted: sum(completedRows, (r) => r.financials.executed_refund),
    unrecordedSource: rows.filter((r) => !r.source_recorded).length
  };
}

function cancellationRegister(user, filters = {}) {
  staffFor(user);
  const rows = cancellationRows();
  return {
    rows: filterCancellationRows(rows, filters),
    summary: cancellationSummaryFrom(rows),
    counts: {
      current: filterCancellationRows(rows, { section: 'current' }).length,
      archive: filterCancellationRows(rows, { section: 'archive' }).length,
      all: rows.length
    }
  };
}

function cancellationSummary(user) {
  staffFor(user);
  return cancellationSummaryFrom(cancellationRows());
}

/** The bank refused the wire: record it, keep the approval that sent it. */
/**
 * A bank can refuse a transfer. The execution keeps its row and gains failed_at, so
 * the history of the attempt survives, and it stops counting toward the request's
 * executed total. If that leaves the request short of its approved amount, the
 * request goes back to approved rather than staying paid.
 */
function markRefundTransferFailed(user, refundId, body = {}) {
  staffFor(user);
  const refund = refundRow(refundId);
  if (refund.status === 'rejected') throw new AccountsError('REFUND_REJECTED', 'A rejected refund cannot fail a transfer.');
  if (refund.customer_confirmed_at) throw new AccountsError('REFUND_ALREADY_CONFIRMED', 'The customer already confirmed receiving this refund.');
  const reason = String(body.reason || '').trim();
  if (!reason) throw new AccountsError('FAILURE_REASON_REQUIRED', 'Say why the transfer failed.');
  const open = moneyRepo.executionsFor(refund.id).filter((e) => !e.failed_at);
  const target = body.executionId
    ? open.filter((e) => e.id === body.executionId)[0]
    : open.slice(-1)[0];
  if (!target) throw new AccountsError('NO_TRANSFER_TO_FAIL', 'There is no recorded transfer on this request to mark as failed.', 409);
  return tx(() => {
    moneyRepo.failExecution(target.id, { reason: reason.slice(0, 300) });
    // The refund pages read the request row for the "متعثر" state, so the failure is
    // mirrored there. The execution row stays the record of what happened; this pair
    // is the request's own flag and is cleared when a new transfer is recorded.
    db.prepare('UPDATE refunds SET failed_at = ?, failure_reason = ? WHERE id = ?').run(nowIso(), reason.slice(0, 300), refund.id);
    const totals = refundRequestTotals(refund.id);
    if (!totals.closed && refund.status === 'paid') {
      db.prepare("UPDATE refunds SET status = 'approved', executed_at = NULL, transferred_at = NULL WHERE id = ?").run(refund.id);
    }
    // A failed transfer is not money that reached the customer, so it stops counting
    // toward the executed total and the booking may no longer be closed.
    const bookingTotals = applyRefundClosure(refund.booking_id, user.id);
    opsRepo.recordActivity({
      actorUserId: user.id, entityType: 'refund', entityId: refund.id,
      action: 'refund_transfer_failed',
      description: 'Transfer of ' + egp(target.amount_piastres) + ' EGP on ' + refund.reference + ' failed: ' + reason.slice(0, 300) +
        '. Executed ' + egp(totals.executed) + ' of ' + egp(totals.approved) + ' EGP approved.'
    });
    return {
      refund: db.prepare('SELECT * FROM refunds WHERE id = ?').get(refund.id),
      execution: moneyRepo.executionsFor(refund.id).filter((e) => e.id === target.id)[0],
      request: refundRequestTotals(refund.id),
      booking_requests: bookingTotals
    };
  });
  opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'refund', entityId: refund.id,
    action: 'refund_transfer_failed', description: 'Transfer of ' + refund.reference + ' failed: ' + reason.slice(0, 300)
  });
  return db.prepare('SELECT * FROM refunds WHERE id = ?').get(refund.id);
}

/** Send it again: the failure and the old transfer reference are cleared. */
function retryRefundTransfer(user, refundId) {
  staffFor(user);
  const refund = refundRow(refundId);
  assertNotOwnApproval(user, refund, 'retry the transfer of');
  if (!refund.failed_at) throw new AccountsError('REFUND_NOT_FAILED', 'Only a failed transfer can be retried.');
  if (refund.customer_confirmed_at) throw new AccountsError('REFUND_ALREADY_CONFIRMED', 'The customer already confirmed receiving this refund.');
  // A retry clears the request's failure flag so a new transfer can be recorded.
  // The failed execution keeps its own row: the attempt stays in the history, and
  // only the flag on the request is cleared.
  db.prepare('UPDATE refunds SET failed_at = NULL, failure_reason = NULL WHERE id = ?').run(refund.id);
  applyRefundClosure(refund.booking_id, user.id);
  opsRepo.recordActivity({
    actorUserId: user.id, entityType: 'refund', entityId: refund.id,
    action: 'refund_transfer_retry',
    description: 'Retry opened for ' + refund.reference + '; the failed execution stays on the record and a new transfer needs its own amount.'
  });
  return {
    refund: db.prepare('SELECT * FROM refunds WHERE id = ?').get(refund.id),
    executions: moneyRepo.executionsFor(refund.id)
  };
  return db.prepare('SELECT * FROM refunds WHERE id = ?').get(refund.id);
}

function dashboard(user) {
  staffFor(user);
  const now = new Date();
  const today = cairoToday(now);
  const todayWindow = dayWindow(today);

  const customerCount = db.prepare("SELECT count(*) AS c FROM users WHERE role = 'customer'").get().c;
  const customerToday = db.prepare("SELECT count(*) AS c FROM users WHERE role = 'customer' AND created_at >= ? AND created_at < ?").get(todayWindow.from, todayWindow.to).c;
  const bookingCount = db.prepare('SELECT count(*) AS c FROM bookings').get().c;
  const bookingToday = db.prepare('SELECT count(*) AS c FROM bookings WHERE created_at >= ? AND created_at < ?').get(todayWindow.from, todayWindow.to).c;
  const contractSigned = db.prepare("SELECT count(*) AS c FROM contracts WHERE status = 'signed'").get().c;
  const contractTotal = db.prepare('SELECT count(*) AS c FROM contracts').get().c;
  const paymentCount = db.prepare('SELECT count(*) AS c FROM payments').get().c;

  const byMethod = db.prepare(
    "SELECT method, count(*) AS c, COALESCE(SUM(amount_piastres),0) AS s FROM payments WHERE status = 'paid' GROUP BY method ORDER BY s DESC"
  ).all().map((r) => ({
    method: r.method || 'unrecorded',
    label_ar: methodLabel(r.method).ar,
    label_en: methodLabel(r.method).en,
    count: r.c,
    amount_piastres: r.s,
    amount_egp: egp(r.s)
  }));

  // Seven Cairo days, oldest first, collected against verified.
  const series = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(cairoMidnight(today).getTime() - i * 24 * 3600 * 1000);
    const dateStr = cairoToday(d);
    const w = dayWindow(dateStr);
    const paid = db.prepare("SELECT COALESCE(SUM(amount_piastres),0) AS s FROM payments WHERE status = 'paid' AND paid_at >= ? AND paid_at < ?").get(w.from, w.to).s;
    const verified = db.prepare("SELECT COALESCE(SUM(amount_piastres),0) AS s FROM payments WHERE status = 'paid' AND verification_status = 'verified' AND paid_at >= ? AND paid_at < ?").get(w.from, w.to).s;
    series.push({ date: dateStr, collected_egp: egp(paid), verified_egp: egp(verified) });
  }

  const recentCustomers = db.prepare(
    "SELECT p.id, p.full_name, p.phone, p.governorate, p.created_at, " +
    "  (SELECT pr.title_ar FROM bookings b JOIN programs pr ON pr.id = b.program_id WHERE b.person_id = p.id ORDER BY b.created_at DESC LIMIT 1) AS program_ar, " +
    "  (SELECT pr.title_en FROM bookings b JOIN programs pr ON pr.id = b.program_id WHERE b.person_id = p.id ORDER BY b.created_at DESC LIMIT 1) AS program_en, " +
    "  (SELECT COALESCE(SUM(amount_piastres), 0) FROM payments WHERE payer_person_id = p.id AND status = 'paid') AS paid_piastres " +
    "FROM persons p JOIN users u ON u.person_id = p.id WHERE u.role = 'customer' ORDER BY p.created_at DESC LIMIT 6"
  ).all().map((r) => ({
    id: r.id, full_name: r.full_name, phone: r.phone, governorate: r.governorate, created_at: r.created_at,
    program_ar: r.program_ar || null, program_en: r.program_en || null, paid_egp: egp(r.paid_piastres)
  }));

  const recentTransactions = db.prepare(
    "SELECT p.id, p.reference, p.method, p.amount_piastres, p.gateway_fee_piastres, p.status, p.verification_status, p.paid_at, p.created_at, b.reference AS booking_reference, pe.full_name AS payer_name FROM payments p LEFT JOIN bookings b ON b.id = p.booking_id LEFT JOIN persons pe ON pe.id = p.payer_person_id ORDER BY p.created_at DESC LIMIT 8"
  ).all().map((r) => ({
    id: r.id,
    reference: r.reference,
    method: r.method,
    method_ar: methodLabel(r.method).ar,
    method_en: methodLabel(r.method).en,
    amount_egp: egp(r.amount_piastres),
    gateway_fee_egp: egp(r.gateway_fee_piastres),
    status: r.status,
    verification_status: r.verification_status,
    booking_reference: r.booking_reference,
    payer_name: r.payer_name,
    at: r.paid_at || r.created_at
  }));

  const activity = db.prepare(
    "SELECT a.id, a.action, a.entity_type, a.entity_id, a.created_at, u.name AS actor_name, a.actor_role FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id ORDER BY a.created_at DESC LIMIT 8"
  ).all().map((r) => ({
    id: r.id, action: r.action, entity_type: r.entity_type, entity_id: r.entity_id,
    at: r.created_at, actor_name: r.actor_name, actor_role: r.actor_role
  }));

  return {
    generated_at: nowIso(),
    customers: { total: customerCount, today: customerToday },
    bookings: { total: bookingCount, today: bookingToday },
    contracts: { signed: contractSigned, total: contractTotal },
    payments: { total: paymentCount },
    collections_by_method: byMethod,
    daily_series: series,
    recent_customers: recentCustomers,
    recent_transactions: recentTransactions,
    activity,
    // What a page should print when a list is empty rather than draw a zero.
    empty: {
      collections_by_method: byMethod.length === 0,
      recent_customers: recentCustomers.length === 0,
      recent_transactions: recentTransactions.length === 0,
      activity: activity.length === 0
    }
  };
}

/* ---------------------------------- change requests: completion */

// The two states that mean a change request is finished. Everything else, including
// answered and overdue, is still open work. The screens print these as «منفّذ» and
// «مرفوض»; the stored values stay English like every other status in the schema.
const CHANGE_REQUEST_OUTCOMES = ['executed', 'rejected'];

/**
 * Complete one trip or program change request.
 *
 * Who may do it:
 *   - the Super Admin, always;
 *   - an administrator holding the change_requests.complete grant;
 *   - the employee the request is assigned to, on their own request only.
 * Completion closes the request and nothing else: the conversation has its own
 * closure, and the record keeps who completed it and when.
 */
function completeChangeRequest(user, id, body = {}) {
  if (!user || !user.id) throw new AccountsError('AUTH_REQUIRED', 'Sign in first.', 401);
  const outcome = String((body && body.outcome) || '').trim();
  if (CHANGE_REQUEST_OUTCOMES.indexOf(outcome) === -1) {
    throw new AccountsError('OUTCOME_INVALID', 'A change request is completed as executed or rejected, nothing else.', 400);
  }
  const row = db.prepare('SELECT * FROM internal_requests WHERE id = ? OR reference = ?').get(id, id);
  if (!row || MODIFICATION_KINDS.indexOf(row.kind) === -1) {
    throw new AccountsError('CHANGE_REQUEST_NOT_FOUND', 'No such change request.', 404);
  }
  if (CHANGE_REQUEST_OUTCOMES.indexOf(row.status) !== -1) {
    throw new AccountsError('CHANGE_REQUEST_CLOSED', 'This request is already ' + row.status + '.', 409);
  }
  const assignedToMe = Boolean(row.assigned_to_user_id) && row.assigned_to_user_id === user.id;
  // Everyone else needs the grant: the tier rule, the grant and any denial are all
  // decided inside requireCapability, so this route does not re-implement them.
  if (!assignedToMe) {
    require('./uiVisibilityRepo').requireCapability(user, 'change_requests.complete', null, 'complete a change request');
  }
  const at = nowIso();
  return tx(() => {
    db.prepare('UPDATE internal_requests SET status = ?, closed_at = ?, updated_at = ? WHERE id = ?').run(outcome, at, at, row.id);
    opsRepo.recordActivity({
      actorUserId: user.id,
      entityType: 'internal_request',
      entityId: row.id,
      action: outcome === 'executed' ? 'change_request_executed' : 'change_request_rejected',
      description: (outcome === 'executed' ? 'Change request executed' : 'Change request rejected') + ' (' + row.reference + ')'
    });
    // The audit row carries the status it had and the status it now holds: a status
    // change with no before is not an audit trail.
    require('./repos/identityRepo').recordAudit({
      actorUserId: user.id, actorRole: user.role, action: 'CHANGE_REQUEST_COMPLETED',
      entityType: 'internal_request', entityId: row.id,
      before: { status: row.status }, after: { status: outcome },
      reason: (body && body.note) ? String(body.note).slice(0, 500) : null
    });
    return db.prepare('SELECT * FROM internal_requests WHERE id = ?').get(row.id);
  });
}

module.exports = {
  bookingHistory, tripChangeRecord, completeChangeRequest, cancellationRecord, rejectCancellation, approveCancellation, addCancellationNote,
  AccountsError,
  PARTIAL_REFUND_MIN_PIASTRES,
  partialRefundMinPiastres,
  staffFor,
  listVerificationQueue, verifyPayment, rejectPayment,
  createReconciliationCase,
  listRefunds, prepareRefund, decideRefund,
  getRefundDetail, addRefundNote, requestRefundAdjustment, decideRefundAdjustment,
  openRefundDispute, resolveRefundDispute, recordRefundTransfer, confirmRefundReceipt, scheduleRefundReminder,
  listSettlements, getSettlement, prepareSettlement, approveSettlement, executeSettlement, confirmSettlement,
  settlementDetail, prepareSettlementAgain, submitSettlementForApproval, returnSettlement, addSettlementNote,
  listLedger, ledgerBalances, listReconciliation,
  listPayroll, runPayroll, approvePayroll, periodBounds,
  summary,
  dashboard,
  customers,
  customerDetail,
  collectionDetail,
  approveCollection,
  rejectCollection,
  requestCollectionReupload,
  collections,
  settlementCounts,
  taskCounters,
  bookingsRegister,
  bookingDetail,
  addBookingNote,
  bookingActivityLog,
  addPaymentComment,
  approveBookingPayment,
  preferencesState,
  savePreferences,
  permissionCatalogue,
  permissionRequestsQueue,
  decidePermissionRequest,
  permissionGrantsBoard,
  revokePermissionGrant,
  effectivePermissions,
  requestPermissionChange,
  staffProfile,
  cancellationRegister,
  cancellationSummary,
  markRefundTransferFailed,
  retryRefundTransfer,
  tripChangeCompanies,
  tripChangeCompany,
  presenceState,
  setPresenceState,
  taskAssignees,
  listTasksForDesk,
  getTaskForDesk,
  createTaskForDesk,
  updateTaskForDesk,
  setTaskStatusForDesk,
  SETTLEMENT_CARD_STATUS,
  TASK_STATUS_BUCKET
};
