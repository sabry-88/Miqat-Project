/**
 * MIQAT PLATFORM - CLIENT PORTAL
 *
 * Everything a logged-in customer can do, and nothing else. Every read is
 * filtered by the person behind the session: a row that belongs to somebody
 * else comes back as not found, never as forbidden-with-details.
 *
 * Money is integer piastres at this boundary. `_egp` fields are a display
 * convenience for the existing pages, never the stored value.
 */
'use strict';

const { db, nowIso, newId } = require('./database');
const bookingsRepo = require('./repos/bookingsRepo');
const catalogRepo = require('./repos/catalogRepo');
const companiesRepo = require('./repos/companiesRepo');
const moneyRepo = require('./repos/moneyRepo');
const opsRepo = require('./repos/opsRepo');
const contractsRepo = require('./repos/contractsRepo');
const fees = require('./gatewayFees');

const PLANS = ['full', 'deposit_balance', 'deposit_installments'];

class PortalError extends Error {
  constructor(code, message, status = 400, details = null) {
    super(message || code);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

const egp = (piastres) => Math.round(Number(piastres) || 0) / 100;

function personIdForUser(user) {
  if (!user || !user.id) return null;
  const row = db.prepare('SELECT person_id FROM users WHERE id = ?').get(user.id);
  return row ? row.person_id : null;
}

/**
 * The traveler ceiling is a platform setting, not a number in the page.
 * server.js and the checkout dropdown both read it from here.
 */
function maxTravelers() {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get('max_travelers_per_booking');
  const n = row ? Math.round(Number(row.value)) : 0;
  return n >= 1 ? n : 10;
}

/**
 * A real event happened: tell the person it happened to, and tell the admins.
 * A notification that cannot be written must never fail the operation itself.
 */
function notifyCustomerAndAdmin(personId, customer, admin) {
  try {
    opsRepo.notifyUsers(opsRepo.userIdsForPerson(personId), Object.assign({ portal: 'customer' }, customer));
    opsRepo.notifyUsers(opsRepo.adminUserIds(), Object.assign({ portal: 'admin' }, admin));
  } catch (_) {}
}

function requirePerson(user) {
  const personId = personIdForUser(user);
  if (!personId) throw new PortalError('NO_CUSTOMER_PROFILE', 'This account is not linked to a customer profile.', 403);
  return personId;
}

/** 'deposit_30' (the old page's name), 'installments', 'deposit' all land on a real plan. */
function normalizePlan(planType) {
  const raw = String(planType || 'full').trim();
  if (PLANS.includes(raw)) return raw;
  if (raw === 'deposit_30' || raw === 'deposit' || raw === 'deposit_only') return 'deposit_balance';
  if (raw === 'installments' || raw === 'installment') return 'deposit_installments';
  if (raw === 'pay_full' || raw === 'full_payment') return 'full';
  throw new PortalError('INVALID_PLAN', 'Unknown payment plan: ' + raw, 400);
}

function addMonths(isoDate, months) {
  const d = new Date(isoDate + 'T00:00:00Z');
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d.toISOString().slice(0, 10);
}

/** Split a balance into whole-piastre installments that add up exactly. */
function splitBalance(balance, count) {
  const n = Math.max(1, Number(count) || 1);
  const base = Math.floor(balance / n);
  const parts = new Array(n).fill(base);
  parts[n - 1] = balance - base * (n - 1);
  return parts;
}

/** The schedule a booking with this plan will get. One source of truth for preview and write. */
function buildSchedule({ planType, bookingValue, deposit, balance, installments, today }) {
  const rows = [];
  if (planType === 'full') {
    rows.push({ sequence: 1, kind: 'balance', due_date: today, amount_piastres: bookingValue });
    return rows;
  }
  rows.push({ sequence: 1, kind: 'deposit', due_date: today, amount_piastres: deposit });
  if (planType === 'deposit_balance') {
    rows.push({ sequence: 2, kind: 'balance', due_date: addMonths(today, 1), amount_piastres: balance });
  } else {
    const parts = splitBalance(balance, installments);
    parts.forEach((amount, i) => {
      rows.push({ sequence: rows.length + 1, kind: 'installment', due_date: addMonths(today, i + 1), amount_piastres: amount });
    });
  }
  return rows;
}

function planTerms(company, planType, bookingValue) {
  const depositPercent = Number(company && company.default_deposit_percent != null ? company.default_deposit_percent : 30);
  const maxInstallments = Math.max(1, Number(company && company.max_installments ? company.max_installments : 3));
  const deposit = planType === 'full' ? 0 : Math.round((bookingValue * depositPercent) / 100);
  return { depositPercent, maxInstallments, deposit, balance: bookingValue - deposit };
}

function clampInstallments(requested, maxInstallments) {
  const n = Math.round(Number(requested) || 0);
  if (!n) return Math.min(2, maxInstallments);
  return Math.max(1, Math.min(maxInstallments, n));
}

// ---------------------------------------------------------------- preview

/**
 * What this booking would cost, and when, before anything is written.
 * The gateway fee is a separate line on the amount payable today.
 */
function previewPlan({ programId, travelersCount = 1, planType = 'full', installmentsCount = null, method = 'card' } = {}) {
  const program = catalogRepo.getProgram(programId);
  if (!program) throw new PortalError('PROGRAM_NOT_FOUND', 'Program not found.', 404);
  const pricing = catalogRepo.getCurrentPricing(program.id);
  if (!pricing) throw new PortalError('NO_ACTIVE_OFFER', 'This program has no active price right now.', 409);

  const company = companiesRepo.getCompany(program.company_id);
  if (!company) throw new PortalError('COMPANY_NOT_FOUND', 'Company not found.', 404);

  const plan = normalizePlan(planType);
  const maxTravelersPerBooking = maxTravelers();
  const count = Math.max(1, Math.min(maxTravelersPerBooking, Number(travelersCount) || 1));
  const unitPrice = pricing.offer.price_per_person_piastres;
  const bookingValue = unitPrice * count;
  const terms = planTerms(company, plan, bookingValue);
  const installments = plan === 'deposit_installments' ? clampInstallments(installmentsCount, terms.maxInstallments) : 0;
  const today = nowIso().slice(0, 10);
  const schedule = buildSchedule({
    planType: plan, bookingValue, deposit: terms.deposit, balance: terms.balance, installments, today
  });

  const payableNow = schedule[0].amount_piastres;
  const fee = fees.feeFor(method, payableNow);

  return {
    program: { id: program.id, title_ar: program.title_ar, title_en: program.title_en, category: program.category },
    company: { id: company.id, name_ar: company.name_ar, name_en: company.name_en },
    trip_id: pricing.trip.id,
    offer_id: pricing.offer.id,
    currency: program.currency || 'EGP',
    travelers_count: count,
    max_travelers: maxTravelersPerBooking,
    unit_price_piastres: unitPrice,
    unit_price_egp: egp(unitPrice),
    booking_value_piastres: bookingValue,
    booking_value_egp: egp(bookingValue),
    plan: {
      type: plan,
      deposit_percent: terms.depositPercent,
      max_installments: terms.maxInstallments,
      installments_count: installments,
      deposit_piastres: terms.deposit,
      deposit_egp: egp(terms.deposit),
      balance_piastres: terms.balance,
      balance_egp: egp(terms.balance)
    },
    schedule: schedule.map((row) => ({ ...row, amount_egp: egp(row.amount_piastres) })),
    payable_now_piastres: payableNow,
    payable_now_egp: egp(payableNow),
    gateway_fee: fee,
    total_charged_piastres: fee.total_piastres,
    total_charged_egp: egp(fee.total_piastres),
    plans: PLANS.map((type) => {
      const t = planTerms(company, type, bookingValue);
      return {
        type,
        deposit_piastres: t.deposit,
        balance_piastres: t.balance,
        installments_count: type === 'deposit_installments' ? clampInstallments(installmentsCount, t.maxInstallments) : 0,
        max_installments: t.maxInstallments,
        deposit_percent: t.depositPercent,
        payable_now_piastres: type === 'full' ? bookingValue : t.deposit
      };
    })
  };
}

// ---------------------------------------------------------------- booking shape

const BOOKING_SELECT = `
  SELECT b.*, p.title_ar AS program_title_ar, p.title_en AS program_title_en, p.category AS program_category,
         c.name_ar AS company_name_ar, c.name_en AS company_name_en,
         s.offer_price_piastres, s.booking_value_piastres, s.deposit_piastres, s.balance_piastres,
         s.payment_plan_type, s.installments_count, s.travelers_count AS snapshot_travelers_count,
         s.snapshot_json, s.created_at AS snapshot_created_at
  FROM bookings b
  JOIN programs p ON p.id = b.program_id
  JOIN companies c ON c.id = b.company_id
  LEFT JOIN booking_snapshots s ON s.booking_id = b.id
`;

function scheduleRows(bookingId) {
  return db.prepare(`
    SELECT sch.id, sch.sequence, sch.kind, sch.due_date, sch.amount_piastres, sch.paid_piastres, sch.status
    FROM payment_schedule sch
    JOIN payment_plans pp ON pp.id = sch.payment_plan_id
    WHERE pp.booking_id = ?
    ORDER BY sch.sequence ASC
  `).all(bookingId);
}

function paymentRows(bookingId) {
  return db.prepare(`
    SELECT id, reference, schedule_id, method, amount_piastres, gateway_fee_piastres, fee_charged_to,
           currency, status, external_reference, paid_at, created_at
    FROM payments WHERE booking_id = ? ORDER BY created_at ASC
  `).all(bookingId);
}

function shapePayment(row) {
  const amount = Number(row.amount_piastres) || 0;
  const fee = Number(row.gateway_fee_piastres) || 0;
  return {
    id: row.id,
    reference: row.reference,
    schedule_id: row.schedule_id,
    method: row.method,
    method_label_ar: (fees.METHOD_LABELS[row.method] || {}).ar || row.method,
    method_label_en: (fees.METHOD_LABELS[row.method] || {}).en || row.method,
    amount_piastres: amount,
    amount_egp: egp(amount),
    gateway_fee_piastres: fee,
    gateway_fee_egp: egp(fee),
    fee_charged_to: row.fee_charged_to || 'customer',
    total_charged_piastres: amount + fee,
    total_charged_egp: egp(amount + fee),
    currency: row.currency,
    status: row.status,
    external_reference: row.external_reference,
    paid_at: row.paid_at,
    created_at: row.created_at
  };
}

function shapeBooking(row, { detail = false } = {}) {
  const schedule = scheduleRows(row.id);
  const payments = paymentRows(row.id).map(shapePayment);
  const paidPiastres = schedule.reduce((sum, s) => sum + (Number(s.paid_piastres) || 0), 0);
  const duePiastres = schedule.reduce((sum, s) => sum + (Number(s.amount_piastres) || 0), 0);
  // Paid is the money, not a lifecycle step: it reads the same whether the payment
  // came through the gateway or was verified at the accounts desk.
  const paymentState = paidPiastres <= 0 ? 'unpaid' : (duePiastres > 0 && paidPiastres >= duePiastres ? 'paid' : 'partial');
  const snapshot = row.snapshot_json ? JSON.parse(row.snapshot_json) : {};
  const valuePiastres = Number(row.booking_value_piastres != null ? row.booking_value_piastres : 0);

  const booking = {
    id: row.id,
    reference: row.reference,
    status: row.status,
    created_at: row.created_at,
    currency: row.currency,
    travelers_count: row.travelers_count,
    program: { id: row.program_id, title_ar: row.program_title_ar, title_en: row.program_title_en, category: row.program_category },
    company: { id: row.company_id, name_ar: row.company_name_ar, name_en: row.company_name_en },
    snapshot: {
      unit_price_piastres: Number(row.offer_price_piastres) || 0,
      unit_price_egp: egp(row.offer_price_piastres),
      booking_value_piastres: valuePiastres,
      booking_value_egp: egp(valuePiastres),
      deposit_piastres: Number(row.deposit_piastres) || 0,
      balance_piastres: Number(row.balance_piastres) || 0,
      plan_type: row.payment_plan_type,
      installments_count: Number(row.installments_count) || 0,
      frozen_at: row.snapshot_created_at,
      offer_version: snapshot.offer_version != null ? snapshot.offer_version : null
    },
    plan: {
      type: row.payment_plan_type,
      deposit_piastres: Number(row.deposit_piastres) || 0,
      balance_piastres: Number(row.balance_piastres) || 0,
      installments_count: Number(row.installments_count) || 0
    },
    schedule: schedule.map((s) => ({
      id: s.id,
      sequence: s.sequence,
      kind: s.kind,
      due_date: s.due_date,
      amount_piastres: Number(s.amount_piastres) || 0,
      amount_egp: egp(s.amount_piastres),
      paid_piastres: Number(s.paid_piastres) || 0,
      status: s.status
    })),
    payments,
    due_piastres: duePiastres,
    payment_state: paymentState,
    is_paid: paymentState === 'paid',
    paid_piastres: paidPiastres,
    paid_egp: egp(paidPiastres),
    remaining_piastres: Math.max(0, valuePiastres - paidPiastres),
    remaining_egp: egp(Math.max(0, valuePiastres - paidPiastres)),
    total_fees_piastres: payments.reduce((sum, p) => sum + p.gateway_fee_piastres, 0),
    cancellation: db.prepare(`
      SELECT id, reason, status, created_at, reviewed_at FROM booking_cancellations
      WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1
    `).get(row.id) || null
  };

  if (detail) {
    booking.travelers = db.prepare(`
      SELECT id, full_name, relation, birth_date, passport_number, passport_country, visa_status, is_primary
      FROM booking_travelers WHERE booking_id = ? ORDER BY is_primary DESC, created_at ASC
    `).all(row.id);
    const contract = db.prepare(`
      SELECT id, contract_number, status, created_at FROM contracts WHERE booking_id = ?
    `).get(row.id);
    booking.contract = contract ? {
      ...contract,
      travelers: db.prepare('SELECT full_name, passport_number, position FROM contract_travelers WHERE contract_id = ? ORDER BY position ASC').all(contract.id)
    } : null;
    const current = catalogRepo.getCurrentPricing(row.program_id);
    booking.current_offer_price_piastres = current ? current.offer.price_per_person_piastres : null;
    booking.status_history = db.prepare(`
      SELECT from_status, to_status, reason, created_at FROM booking_status_history
      WHERE booking_id = ? ORDER BY created_at ASC
    `).all(row.id);
  }
  return booking;
}

// ---------------------------------------------------------------- reads

function listRequests(user) {
  const personId = requirePerson(user);
  const rows = db.prepare(`
    SELECT r.id, r.reference, r.status, r.travelers_count, r.preferred_departure, r.notes, r.created_at,
           p.title_ar AS program_title_ar, p.title_en AS program_title_en, p.category AS program_category
    FROM requests r LEFT JOIN programs p ON p.id = r.program_id
    WHERE r.person_id = ? ORDER BY r.created_at DESC
  `).all(personId);
  return rows.map((r) => ({
    ...r,
    program: r.program_title_ar ? { title_ar: r.program_title_ar, title_en: r.program_title_en, category: r.program_category } : null
  }));
}

function listBookings(user) {
  const personId = requirePerson(user);
  return db.prepare(BOOKING_SELECT + ' WHERE b.person_id = ? ORDER BY b.created_at DESC').all(personId)
    .map((row) => shapeBooking(row));
}

/** Own booking or nothing: another customer's id is a 404, not a 403 with a hint. */
function getBooking(user, bookingId) {
  const personId = requirePerson(user);
  const row = db.prepare(BOOKING_SELECT + ' WHERE b.id = ? AND b.person_id = ?').get(bookingId, personId);
  if (!row) throw new PortalError('BOOKING_NOT_FOUND', 'Booking not found.', 404);
  return shapeBooking(row, { detail: true });
}

function listPayments(user) {
  const personId = requirePerson(user);
  return moneyRepo.listPayments({ personId, limit: 200 }).map((row) => {
    const booking = db.prepare('SELECT reference FROM bookings WHERE id = ?').get(row.booking_id);
    return { ...shapePayment(row), booking_reference: booking ? booking.reference : null };
  });
}

function getPayment(user, paymentReference) {
  const personId = requirePerson(user);
  const row = db.prepare('SELECT * FROM payments WHERE reference = ? AND payer_person_id = ?').get(paymentReference, personId);
  if (!row) throw new PortalError('PAYMENT_NOT_FOUND', 'Payment not found.', 404);
  const booking = db.prepare('SELECT reference FROM bookings WHERE id = ?').get(row.booking_id);
  return { ...shapePayment(row), booking_reference: booking ? booking.reference : null };
}

function listCancellations(user) {
  const personId = requirePerson(user);
  return db.prepare(`
    SELECT bc.id, bc.reason, bc.status, bc.created_at, bc.reviewed_at,
           b.reference AS booking_reference, b.id AS booking_id
    FROM booking_cancellations bc
    JOIN bookings b ON b.id = bc.booking_id
    WHERE b.person_id = ? ORDER BY bc.created_at DESC
  `).all(personId);
}

function summary(user) {
  const personId = requirePerson(user);
  const bookings = listBookings(user);
  const paid = bookings.reduce((sum, b) => sum + b.paid_piastres, 0);
  const owed = bookings.reduce((sum, b) => sum + b.remaining_piastres, 0);
  const feesTotal = bookings.reduce((sum, b) => sum + b.total_fees_piastres, 0);
  return {
    person_id: personId,
    requests_open: db.prepare(`
      SELECT COUNT(*) AS n FROM requests WHERE person_id = ?
        AND status NOT IN ('booked','completed','lost','cancelled')
    `).get(personId).n,
    bookings_total: bookings.length,
    bookings_upcoming: bookings.filter((b) => ['reserved', 'confirmed', 'in_progress'].includes(b.status)).length,
    paid_piastres: paid,
    paid_egp: egp(paid),
    outstanding_piastres: owed,
    outstanding_egp: egp(owed),
    gateway_fees_piastres: feesTotal,
    gateway_fees_egp: egp(feesTotal),
    next_due: bookings.flatMap((b) => b.schedule
      .filter((s) => s.status !== 'paid' && s.paid_piastres < s.amount_piastres)
      .map((s) => ({ booking_reference: b.reference, kind: s.kind, due_date: s.due_date, amount_piastres: s.amount_piastres })))
      .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))[0] || null
  };
}

// ---------------------------------------------------------------- writes

/**
 * Create a booking as the customer. The price comes from the program's active
 * offer at this moment and is frozen into the snapshot: a later company price
 * change never touches what this customer owes.
 */
function createBooking(user, body = {}) {
  const personId = requirePerson(user);
  const programId = body.programId || body.program_id;
  if (!programId) throw new PortalError('PROGRAM_REQUIRED', 'programId is required.', 400);
  const program = catalogRepo.getProgram(programId);
  if (!program) throw new PortalError('PROGRAM_NOT_FOUND', 'Program not found.', 404);
  const pricing = catalogRepo.getCurrentPricing(program.id);
  if (!pricing) throw new PortalError('NO_ACTIVE_OFFER', 'This program has no active price right now.', 409);

  const company = companiesRepo.getCompany(program.company_id);
  if (!company) throw new PortalError('COMPANY_NOT_FOUND', 'Company not found.', 404);

  const plan = normalizePlan(body.planType || body.plan_type || body.paymentOption);
  const count = Math.max(1, Math.min(maxTravelers(), Number(body.travelersCount || body.travelers_count) || 1));
  const terms = planTerms(company, plan, pricing.offer.price_per_person_piastres * count);
  const installments = plan === 'deposit_installments'
    ? clampInstallments(body.installmentsCount != null ? body.installmentsCount : body.installments_count, terms.maxInstallments)
    : 0;

  let requestId = body.requestId || body.request_id || null;
  if (requestId) {
    const own = db.prepare('SELECT id FROM requests WHERE id = ? AND person_id = ?').get(requestId, personId);
    if (!own) throw new PortalError('REQUEST_NOT_FOUND', 'Request not found.', 404);
  }

  const travelers = Array.isArray(body.travelers) && body.travelers.length
    ? body.travelers
    : [{ full_name: (user && (user.name_ar || user.name || user.full_name)) || 'العميل', relation: 'self' }];

  const booking = bookingsRepo.createBooking({
    personId,
    companyId: company.id,
    programId: program.id,
    tripId: pricing.trip.id,
    offerId: pricing.offer.id,
    requestId,
    travelersCount: count,
    planType: plan,
    installmentsCount: installments,
    travelers,
    currency: program.currency || 'EGP'
  });

  if (requestId) {
    db.prepare(`UPDATE requests SET status = 'booked', updated_at = ? WHERE id = ? AND person_id = ?`)
      .run(nowIso(), requestId, personId);
  }

  try {
    opsRepo.notifyCompany({
      companyId: company.id,
      type: 'booking_created',
      titleAr: 'حجز جديد من العميل',
      titleEn: 'New booking from a customer',
      messageAr: 'تم إنشاء حجز جديد بمرجع ' + booking.reference,
      messageEn: 'A new booking was created with reference ' + booking.reference,
      bookingId: booking.id,
      bookingReference: booking.reference,
      programTitleAr: program.title_ar,
      programTitleEn: program.title_en,
      amountPiastres: booking.booking_value_piastres,
      actionUrl: '/company/bookings'
    });
    notifyCustomerAndAdmin(personId, {
      category: 'booking',
      titleAr: 'تم استلام حجزك',
      titleEn: 'Your booking was received',
      bodyAr: 'حجز ' + booking.reference + ' — ' + (program.title_ar || ''),
      bodyEn: 'Booking ' + booking.reference + ' — ' + (program.title_en || ''),
      entityType: 'booking',
      entityId: booking.id,
      actionUrl: '/my-account.html'
    }, {
      category: 'booking',
      titleAr: 'حجز جديد بانتظار المتابعة',
      titleEn: 'New booking to follow up',
      bodyAr: 'حجز جديد ' + booking.reference + ' بقيمة ' + (Math.round(Number(booking.booking_value_piastres || 0)) / 100) + ' ج.م',
      bodyEn: 'New booking ' + booking.reference,
      entityType: 'booking',
      entityId: booking.id,
      actionUrl: '/admin-requests-dashboard.html',
      priority: 'high',
      requiresAction: 1
    });
    opsRepo.recordActivity({
      actorUserId: user.id,
      entityType: 'booking',
      entityId: booking.id,
      action: 'client_booking_created',
      description: 'Customer created booking ' + booking.reference + ' on plan ' + plan
    });
  } catch (_) { /* notifications never block a booking */ }

  return getBooking(user, booking.id);
}

/**
 * Pay one row of the schedule. The amount owed on that row is the payment;
 * the gateway fee rides on top as its own line and is never added to what the
 * trip itself costs.
 */
function paySchedule(user, bookingId, { scheduleId = null, method = 'card' } = {}) {
  const personId = requirePerson(user);
  const row = db.prepare('SELECT * FROM bookings WHERE id = ? AND person_id = ?').get(bookingId, personId);
  if (!row) throw new PortalError('BOOKING_NOT_FOUND', 'Booking not found.', 404);
  if (['cancelled', 'refunded'].includes(row.status)) {
    throw new PortalError('BOOKING_CLOSED', 'This booking is closed.', 409);
  }
  const schedule = scheduleRows(bookingId);
  const target = scheduleId
    ? schedule.find((s) => s.id === scheduleId)
    : schedule.find((s) => Number(s.paid_piastres) < Number(s.amount_piastres));
  if (!target) throw new PortalError('NOTHING_DUE', 'Nothing left to pay on this booking.', 409);
  const owed = Number(target.amount_piastres) - Number(target.paid_piastres);
  if (owed <= 0) throw new PortalError('SCHEDULE_ALREADY_PAID', 'This part of the plan is already paid.', 409);

  const fee = fees.assertChargeable(fees.feeFor(method, owed));
  const stamp = new Date();
  const ymd = stamp.toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.random().toString(16).slice(2, 8).toUpperCase();
  const payment = moneyRepo.createPayment({
    reference: 'MQT-PAY-' + ymd + '-' + rand,
    bookingId: row.id,
    scheduleId: target.id,
    payerPersonId: personId,
    method: fee.method,
    amountPiastres: owed,
    gatewayFeePiastres: fee.fee_piastres,
    currency: row.currency,
    status: 'initiated'
  });

  return {
    booking_reference: row.reference,
    schedule: { id: target.id, kind: target.kind, sequence: target.sequence, due_date: target.due_date, amount_piastres: Number(target.amount_piastres) },
    payment: shapePayment(payment),
    amount_piastres: owed,
    amount_egp: egp(owed),
    gateway_fee: fee,
    total_charged_piastres: owed + fee.fee_piastres,
    total_charged_egp: egp(owed + fee.fee_piastres)
  };
}

/**
 * The gateway's answer for one of the customer's payments.
 * 'success' marks it paid and settles that row of the schedule.
 */
function confirmPayment(user, paymentReference, outcome = 'success') {
  const personId = requirePerson(user);
  const payment = db.prepare('SELECT * FROM payments WHERE reference = ? AND payer_person_id = ?').get(paymentReference, personId);
  if (!payment) throw new PortalError('PAYMENT_NOT_FOUND', 'Payment not found.', 404);
  if (payment.status === 'paid') return { ...shapePayment(payment), already_paid: true };

  const clean = String(outcome || 'success').toLowerCase();
  if (clean === 'fail' || clean === 'cancel') {
    moneyRepo.updatePayment(payment.id, {
      status: clean === 'fail' ? 'failed' : 'cancelled',
      failure_reason: clean === 'fail' ? 'Simulated gateway decline' : 'Cancelled by the customer'
    });
    return { ...shapePayment(db.prepare('SELECT * FROM payments WHERE id = ?').get(payment.id)), already_paid: false };
  }

  moneyRepo.updatePayment(payment.id, { status: 'paid', paid_at: nowIso() });
  if (payment.schedule_id) {
    try { moneyRepo.allocate({ paymentId: payment.id, scheduleId: payment.schedule_id, amountPiastres: payment.amount_piastres }); }
    catch (err) { /* an over-allocation is not a payment failure */ }
  }
  try { bookingsRepo.updateBookingStatus(payment.booking_id, 'confirmed', { reason: 'payment received' }); } catch (_) {}
  try { bookingsRepo.notifyReadyToClose(payment.booking_id); } catch (_) {}
  notifyCustomerAndAdmin(payment.payer_person_id, {
    category: 'payment',
    titleAr: 'تم استلام دفعتك',
    titleEn: 'Your payment was received',
    bodyAr: 'الدفعة ' + payment.reference + ' بمبلغ ' + (Math.round(Number(payment.amount_piastres || 0)) / 100) + ' ج.م',
    bodyEn: 'Payment ' + payment.reference,
    entityType: 'payment',
    entityId: payment.id,
    actionUrl: '/my-account.html'
  }, {
    category: 'payment',
    titleAr: 'دفعة جديدة',
    titleEn: 'New payment received',
    bodyAr: 'الدفعة ' + payment.reference + ' بمبلغ ' + (Math.round(Number(payment.amount_piastres || 0)) / 100) + ' ج.م',
    entityType: 'payment',
    entityId: payment.id,
    actionUrl: '/admin-payments-dashboard.html',
    priority: 'high'
  });
  try {
    opsRepo.notifyUsers(opsRepo.accountsUserIds(), {
      portal: 'accounts',
      category: 'payment',
      titleAr: 'دفعة وصلت تحتاج مطابقة',
      titleEn: 'A payment landed and needs reconciling',
      bodyAr: 'الدفعة ' + payment.reference + ' بمبلغ ' + (Math.round(Number(payment.amount_piastres || 0)) / 100) + ' ج.م',
      entityType: 'payment',
      entityId: payment.id,
      actionUrl: '/accounts-payments.html',
      priority: 'high',
      requiresAction: 1
    });
  } catch (_) {}
  const fresh = db.prepare('SELECT * FROM payments WHERE id = ?').get(payment.id);
  return { ...shapePayment(fresh), already_paid: false };
}

/**
 * A cancellation is a REFUND REQUEST. The customer only asks; the admin decides.
 * There is no penalty line anywhere in this flow.
 */
function requestCancellation(user, bookingId, reason) {
  const personId = requirePerson(user);
  const row = db.prepare('SELECT * FROM bookings WHERE id = ? AND person_id = ?').get(bookingId, personId);
  if (!row) throw new PortalError('BOOKING_NOT_FOUND', 'Booking not found.', 404);
  if (['cancelled', 'refunded', 'completed'].includes(row.status)) {
    throw new PortalError('BOOKING_CLOSED', 'This booking can no longer be cancelled.', 409);
  }
  const open = db.prepare(`
    SELECT id, status FROM booking_cancellations WHERE booking_id = ? AND status IN ('requested','approved')
  `).get(bookingId);
  if (open) {
    return {
      created: false,
      already_requested: true,
      cancellation: db.prepare('SELECT id, status, reason, created_at FROM booking_cancellations WHERE id = ?').get(open.id)
    };
  }

  const cleanReason = String(reason || '').trim() || 'طلب إلغاء من العميل';
  const internal = opsRepo.createInternalRequest({
    kind: 'booking_cancellation',
    companyId: row.company_id,
    bookingId: row.id,
    programId: row.program_id,
    requestedByUserId: user.id,
    title: 'طلب إلغاء حجز ' + row.reference,
    details: cleanReason,
    payload: { booking_reference: row.reference, reason: cleanReason, requested_by: 'customer', penalty_piastres: 0 }
  });

  const id = newId('cnl');
  db.prepare(`
    INSERT INTO booking_cancellations (id, booking_id, internal_request_id, reason, requested_by_user_id, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 'requested', ?, ?)
  `).run(id, row.id, internal.id, cleanReason, user.id, nowIso(), nowIso());

  try {
    opsRepo.notifyCompany({
      companyId: row.company_id,
      type: 'booking_cancellation',
      titleAr: 'طلب إلغاء من العميل',
      titleEn: 'Cancellation request from a customer',
      messageAr: 'العميل طلب إلغاء الحجز ' + row.reference + '. القرار لدى إدارة ميقات.',
      messageEn: 'The customer asked to cancel booking ' + row.reference + '. Miqat admin decides.',
      bookingId: row.id,
      bookingReference: row.reference,
      actionUrl: '/company/bookings'
    });
    notifyCustomerAndAdmin(personId, {
      category: 'cancellation',
      titleAr: 'تم إرسال طلب الإلغاء',
      titleEn: 'Your cancellation request was sent',
      bodyAr: 'طلب إلغاء الحجز ' + row.reference + ' بانتظار قرار الإدارة. لا توجد غرامة إلغاء.',
      bodyEn: 'Cancellation request for ' + row.reference + ' is with the admin.',
      entityType: 'booking',
      entityId: row.id,
      actionUrl: '/my-account.html'
    }, {
      category: 'cancellation',
      titleAr: 'طلب إلغاء يحتاج قراراً',
      titleEn: 'A cancellation needs a decision',
      bodyAr: 'طلب إلغاء الحجز ' + row.reference + ' — القرار والاسترداد لدى الإدارة.',
      entityType: 'booking',
      entityId: row.id,
      actionUrl: '/admin-requests-dashboard.html',
      priority: 'urgent',
      requiresAction: 1
    });
    opsRepo.recordActivity({
      actorUserId: user.id,
      entityType: 'booking',
      entityId: row.id,
      action: 'client_cancellation_requested',
      description: 'Customer requested cancellation of ' + row.reference + ' (refund request only, no penalty)'
    });
  } catch (_) {}

  return {
    created: true,
    already_requested: false,
    cancellation: db.prepare('SELECT id, status, reason, created_at FROM booking_cancellations WHERE id = ?').get(id),
    internal_request_reference: internal.reference,
    note: 'Refund requests are reviewed by Miqat admin. No cancellation penalty applies.'
  };
}

// ---------------------------------------------------------------- contracts

/**
 * The contract of one of this customer's bookings. A booking that belongs to
 * somebody else answers 404, never 403, so an id cannot be probed.
 */
function getContractForBooking(user, bookingId) {
  const personId = requirePerson(user);
  const booking = db.prepare('SELECT id FROM bookings WHERE id = ? AND person_id = ?').get(bookingId, personId);
  if (!booking) throw new PortalError('BOOKING_NOT_FOUND', 'No booking with that id on this account.', 404);
  return contractsRepo.getContractByBooking(bookingId);
}

/** The customer signs in the app: name, terms and time are recorded on the contract. */
function signContractAsClient(user, contractId, payload = {}) {
  const personId = requirePerson(user);
  const row = db.prepare(
    'SELECT ct.id FROM contracts ct JOIN bookings b ON b.id = ct.booking_id WHERE ct.id = ? AND b.person_id = ?'
  ).get(contractId, personId);
  if (!row) throw new PortalError('CONTRACT_NOT_FOUND', 'No contract with that id on this account.', 404);
  const name = String(payload.signature_name || payload.signatureName || '').trim();
  if (!name) throw new PortalError('SIGNATURE_NAME_REQUIRED', 'Type your full name to sign.', 400);
  if (payload.terms_accepted === false) throw new PortalError('TERMS_NOT_ACCEPTED', 'The terms must be accepted before signing.', 400);
  const signed = contractsRepo.signContract(contractId, {
    method: 'electronic',
    signature_name: name,
    terms_accepted: true,
    document_path: payload.document_path || null,
    // The account that signed, so the contract row and the audit row both name it.
    actorUserId: user.id,
    actorRole: user.role || null
  });
  // The contract is the second half of the closing condition: with the money in,
  // the administrator hears about it as soon as this lands.
  try { if (signed && signed.booking_id) bookingsRepo.notifyReadyToClose(signed.booking_id); } catch (_) {}
  return signed;
}

module.exports = {
  PortalError,
  PLANS,
  normalizePlan,
  buildSchedule,
  splitBalance,
  addMonths,
  personIdForUser,
  maxTravelers,
  previewPlan,
  listRequests,
  listBookings,
  getBooking,
  listPayments,
  getPayment,
  listCancellations,
  summary,
  createBooking,
  paySchedule,
  confirmPayment,
  requestCancellation,
  getContractForBooking,
  signContractAsClient,
  listFees: fees.listFees,
  shapeBooking
};
