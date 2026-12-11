/**
 * BOOKINGS REPOSITORY - the booking, its frozen terms, its travelers, its
 * contract, its payment plan and its status history.
 *
 * The frozen snapshot is the important part: the price, the company commission
 * rate and the sales commission amount are copied here when the booking is
 * created, so later price or rate changes never rewrite history.
 */
const { db, nowIso, newId } = require('../database');
const catalog = require('./catalogRepo');
const companies = require('./companiesRepo');
const identity = require('./identityRepo');
const opsRepo = require('./opsRepo');
const commission = require('./commissionRepo');

/**
 * A reference nobody else holds. Four random digits collide on a busy day, and
 * the insert used to throw away the whole booking (or the contract that a
 * booking creates with it), so the number is checked against the table it will
 * live in and the suffix widens when the day is crowded.
 */
function reference(prefix, date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const base = prefix + '-' + y + m + d + '-';
  const target = prefix === 'MQT-CTR' ? { table: 'contracts', column: 'contract_number' }
    : prefix === 'MQT-BKG' ? { table: 'bookings', column: 'reference' } : null;
  const free = (ref) => {
    if (!target) return true;
    try { return !db.prepare('SELECT 1 AS x FROM ' + target.table + ' WHERE ' + target.column + ' = ?').get(ref); }
    catch (_) { return true; }
  };
  for (let attempt = 0; attempt < 50; attempt++) {
    const ref = base + Math.floor(1000 + Math.random() * 9000);
    if (free(ref)) return ref;
  }
  for (let attempt = 0; attempt < 50; attempt++) {
    const ref = base + Math.floor(100000 + Math.random() * 900000);
    if (free(ref)) return ref;
  }
  return base + Date.now().toString().slice(-7);
}

function splitBalance(balancePiastres, count) {
  if (count <= 0) return [];
  const each = Math.floor(balancePiastres / count);
  const rows = new Array(count).fill(each);
  rows[count - 1] = balancePiastres - each * (count - 1);
  return rows;
}

function addMonths(isoDate, months) {
  const d = new Date(isoDate);
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < day) d.setDate(0);
  return d.toISOString().slice(0, 10);
}

/**
 * Create a booking with its snapshot, payment plan and payment schedule.
 * All of it happens inside one transaction.
 */
const TRAVELER_RELATIONS = ['self', 'spouse', 'child', 'parent', 'sibling', 'other'];

function createBooking({ personId, companyId, programId, tripId = null, offerId = null, requestId = null,
                         opportunityId = null, salesUserId = null, travelersCount = 1,
                         planType = 'full', installmentsCount = 0, currency = 'EGP',
                         travelers = null, withContract = true }) {
  const program = catalog.getProgram(programId);
  if (!program) throw new Error('PROGRAM_NOT_FOUND');

  let trip = tripId ? catalog.getTrip(tripId) : null;
  let offer = offerId ? catalog.getOffer(offerId) : null;
  if (!trip || !offer) {
    const pricing = catalog.getCurrentPricing(programId);
    if (!pricing) throw new Error('NO_ACTIVE_OFFER');
    trip = trip || pricing.trip;
    offer = offer || pricing.offer;
  }

  const company = companies.getCompany(companyId || program.company_id);
  if (!company) throw new Error('COMPANY_NOT_FOUND');

  const count = Math.max(1, Number(travelersCount) || 1);
  const travelerList = (Array.isArray(travelers) ? travelers : [])
    .filter((t) => t && String(t.full_name || t.fullName || '').trim())
    .slice(0, count);
  const unitPrice = offer.price_per_person_piastres;
  const bookingValue = unitPrice * count;

  const agreement = companies.getCompanyAgreement(company.id);
  const rule = agreement ? companies.getRuleForAgreementAt(agreement.id, nowIso()) : null;
  const rateBp = rule ? rule.rate_bp : 0;
  const companyCommission = Math.round((bookingValue * rateBp) / 10000);

  const term = salesUserId ? commission.getTermForEmployeeAt(salesUserId, nowIso()) : null;
  const salesAmount = term ? term.amount_piastres : 0;

  const depositPercent = Number(company.default_deposit_percent || 30);
  let deposit = 0;
  let installments = 0;
  if (planType === 'deposit_balance' || planType === 'deposit_installments') {
    deposit = Math.round((bookingValue * depositPercent) / 100);
  }
  if (planType === 'deposit_installments') installments = Math.max(1, Number(installmentsCount) || 1);
  const balance = bookingValue - deposit;

  return (function () {
    db.exec('BEGIN IMMEDIATE;');
    try {
      const bookingId = newId('bkg');
      // A reference is 4 random digits, so two bookings can draw the same one.
      // Pick a free one inside the transaction instead of failing on the unique index.
      let bookingRef = reference('MQT-BKG');
      for (let attempt = 0; attempt < 25; attempt++) {
        if (!db.prepare('SELECT 1 AS x FROM bookings WHERE reference = ?').get(bookingRef)) break;
        bookingRef = reference('MQT-BKG');
      }
      db.prepare(`
        INSERT INTO bookings (id, reference, person_id, request_id, opportunity_id, company_id, program_id,
                              trip_id, offer_id, sales_user_id, status, travelers_count, currency, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'reserved', ?, ?, ?, ?)
      `).run(bookingId, bookingRef, personId, requestId, opportunityId, company.id, program.id, trip.id,
             offer.id, salesUserId, count, currency, nowIso(), nowIso());

      db.prepare(`
        INSERT INTO booking_snapshots (id, booking_id, offer_price_piastres, travelers_count, booking_value_piastres,
                                       company_agreement_id, company_rule_id, company_commission_rate_bp,
                                       company_commission_piastres, sales_commission_term_id, sales_commission_piastres,
                                       payment_plan_type, deposit_piastres, balance_piastres, installments_count,
                                       snapshot_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(newId('snp'), bookingId, unitPrice, count, bookingValue,
             agreement ? agreement.id : null, rule ? rule.id : null, rateBp, companyCommission,
             term ? term.id : null, salesAmount, planType, deposit, balance, installments,
             JSON.stringify({ unit_price_piastres: unitPrice, offer_version: offer.version,
                              company_agreement_scope: agreement ? agreement.scope : null,
                              commission_rate_bp: rateBp, deposit_percent: depositPercent }),
             nowIso());

      const planId = newId('ppl');
      db.prepare(`
        INSERT INTO payment_plans (id, booking_id, plan_type, currency, deposit_piastres, balance_piastres,
                                   installments_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(planId, bookingId, planType, currency, deposit, balance, installments, nowIso());

      let seq = 1;
      const today = nowIso().slice(0, 10);
      if (planType === 'full') {
        db.prepare(`
          INSERT INTO payment_schedule (id, payment_plan_id, sequence, kind, due_date, amount_piastres, created_at)
          VALUES (?, ?, ?, 'balance', ?, ?, ?)
        `).run(newId('sch'), planId, seq, today, bookingValue, nowIso());
      } else {
        db.prepare(`
          INSERT INTO payment_schedule (id, payment_plan_id, sequence, kind, due_date, amount_piastres, created_at)
          VALUES (?, ?, ?, 'deposit', ?, ?, ?)
        `).run(newId('sch'), planId, seq, today, deposit, nowIso());
        seq += 1;
        if (planType === 'deposit_balance') {
          db.prepare(`
            INSERT INTO payment_schedule (id, payment_plan_id, sequence, kind, due_date, amount_piastres, created_at)
            VALUES (?, ?, ?, 'balance', ?, ?, ?)
          `).run(newId('sch'), planId, seq, addMonths(today, 1), balance, nowIso());
        } else {
          const parts = splitBalance(balance, installments);
          for (let i = 0; i < parts.length; i++) {
            db.prepare(`
              INSERT INTO payment_schedule (id, payment_plan_id, sequence, kind, due_date, amount_piastres, created_at)
              VALUES (?, ?, ?, 'installment', ?, ?, ?)
            `).run(newId('sch'), planId, seq, addMonths(today, i + 1), parts[i], nowIso());
            seq += 1;
          }
        }
      }

      // The travelers on this booking, and the contract that prints their names.
      travelerList.forEach((t, index) => {
        db.prepare(`
          INSERT INTO booking_travelers (id, booking_id, full_name, relation, birth_date, passport_number,
                                         passport_country, visa_status, is_primary, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'not_required', ?, ?)
        `).run(newId('trv'), bookingId, String(t.full_name || t.fullName).trim(),
               TRAVELER_RELATIONS.includes(t.relation) ? t.relation : (index === 0 ? 'self' : 'other'),
               t.birth_date || t.birthDate || null,
               t.passport_number || t.passportNumber || null,
               t.passport_country || t.passportCountry || null,
               index === 0 ? 1 : 0, nowIso());
      });

      let contractId = null;
      if (withContract) {
        contractId = newId('ctr');
        db.prepare(`
          INSERT INTO contracts (id, booking_id, contract_number, status, terms_json, created_at, updated_at)
          VALUES (?, ?, ?, 'draft', ?, ?, ?)
        `).run(contractId, bookingId, reference('MQT-CTR'), JSON.stringify({
          booking_reference: bookingRef,
          program: program.title_ar,
          travelers_count: count,
          unit_price_piastres: unitPrice,
          booking_value_piastres: bookingValue,
          plan_type: planType,
          deposit_piastres: deposit,
          balance_piastres: balance,
          currency
        }), nowIso(), nowIso());
        travelerList.forEach((t, index) => {
          db.prepare(`
            INSERT INTO contract_travelers (id, contract_id, full_name, passport_number, position)
            VALUES (?, ?, ?, ?, ?)
          `).run(newId('ctv'), contractId, String(t.full_name || t.fullName).trim(),
                 t.passport_number || t.passportNumber || null, index + 1);
        });
      }

      db.prepare(`
        INSERT INTO booking_status_history (id, booking_id, from_status, to_status, reason, created_at)
        VALUES (?, ?, NULL, 'reserved', 'booking created', ?)
      `).run(newId('bsh'), bookingId, nowIso());

      db.exec('COMMIT;');
      return getBooking(bookingId);
    } catch (err) {
      try { db.exec('ROLLBACK;'); } catch (_) {}
      throw err;
    }
  })();
}

function getBooking(id) {
  if (!id) return null;
  return db.prepare(`
    SELECT b.*, s.offer_price_piastres, s.booking_value_piastres, s.company_commission_rate_bp,
           s.company_commission_piastres, s.sales_commission_piastres, s.payment_plan_type,
           s.deposit_piastres, s.balance_piastres, s.installments_count
    FROM bookings b JOIN booking_snapshots s ON s.booking_id = b.id
    WHERE b.id = ? OR b.reference = ?
  `).get(id, id) || null;
}

function listBookings({ companyId = null, personId = null, salesUserId = null, status = null, limit = 100, offset = 0 } = {}) {
  let sql = `SELECT b.*, s.booking_value_piastres, s.company_commission_piastres, s.payment_plan_type
             FROM bookings b JOIN booking_snapshots s ON s.booking_id = b.id WHERE 1=1`;
  const params = [];
  if (companyId) { sql += ' AND b.company_id = ?'; params.push(companyId); }
  if (personId) { sql += ' AND b.person_id = ?'; params.push(personId); }
  if (salesUserId) { sql += ' AND b.sales_user_id = ?'; params.push(salesUserId); }
  if (status && status !== 'all') { sql += ' AND b.status = ?'; params.push(status); }
  sql += ' ORDER BY b.created_at DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);
  return db.prepare(sql).all(...params);
}

function updateBookingStatus(bookingId, status, { actorUserId = null, reason = null } = {}) {
  const booking = getBooking(bookingId);
  if (!booking) return null;
  const at = nowIso();
  const extra = {};
  if (status === 'confirmed') extra.confirmed_at = at;
  if (status === 'completed') extra.completed_at = at;
  if (status === 'cancelled') extra.cancelled_at = at;
  const keys = Object.keys(extra);
  db.prepare('UPDATE bookings SET status = ?, updated_at = ?' + (keys.length ? ', ' + keys.map(k => k + ' = ?').join(', ') : '') + ' WHERE id = ?')
    .run(status, at, ...keys.map(k => extra[k]), booking.id);
  db.prepare(`
    INSERT INTO booking_status_history (id, booking_id, from_status, to_status, actor_user_id, reason, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(newId('bsh'), booking.id, booking.status, status, actorUserId, reason, at);
  return getBooking(booking.id);
}

// --- travelers -------------------------------------------------------------
function addTraveler({ bookingId, fullName, relation = 'self', passportNumber = null, passportCountry = null,
                       passportExpiry = null, birthDate = null, visaStatus = 'not_required', isPrimary = 0 }) {
  const id = newId('trv');
  db.prepare(`
    INSERT INTO booking_travelers (id, booking_id, full_name, relation, birth_date, passport_number,
                                   passport_country, passport_expiry, visa_status, is_primary, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, bookingId, fullName, relation, birthDate, passportNumber, passportCountry, passportExpiry,
         visaStatus, isPrimary ? 1 : 0, nowIso());
  return db.prepare('SELECT * FROM booking_travelers WHERE id = ?').get(id);
}

function listTravelers(bookingId) {
  return db.prepare('SELECT * FROM booking_travelers WHERE booking_id = ? ORDER BY is_primary DESC, created_at ASC').all(bookingId);
}

// --- contracts -------------------------------------------------------------
function createContract({ bookingId, contractNumber = null, signatureMethod = null, documentPath = null, terms = null }) {
  const id = newId('ctr');
  const number = contractNumber || reference('MQT-CTR');
  db.prepare(`
    INSERT INTO contracts (id, booking_id, contract_number, status, signature_method, document_path, terms_json, created_at, updated_at)
    VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?)
  `).run(id, bookingId, number, signatureMethod, documentPath, terms ? JSON.stringify(terms) : null, nowIso(), nowIso());
  const travelers = listTravelers(bookingId);
  let position = 1;
  for (const traveler of travelers) {
    db.prepare('INSERT INTO contract_travelers (id, contract_id, full_name, passport_number, position) VALUES (?, ?, ?, ?, ?)')
      .run(newId('ctv'), id, traveler.full_name, traveler.passport_number, position++);
  }
  return getContract(bookingId);
}

function getContract(bookingId) {
  return db.prepare('SELECT * FROM contracts WHERE booking_id = ?').get(bookingId) || null;
}

// --- payment plan ----------------------------------------------------------
function getPlan(bookingId) {
  return db.prepare('SELECT * FROM payment_plans WHERE booking_id = ?').get(bookingId) || null;
}

function listSchedule(planId) {
  return db.prepare('SELECT * FROM payment_schedule WHERE payment_plan_id = ? ORDER BY sequence').all(planId);
}

function getBookingMoney(bookingId) {
  return db.prepare('SELECT * FROM v_booking_money WHERE booking_id = ?').get(bookingId) || null;
}


// --- closing a booking ------------------------------------------------------
//
// The owner's rule: when all the money owed on a booking has been received and
// the contract file is back signed, the platform tells the administrator the
// booking is finished and paid in full, and the administrator is the one who
// moves it to completed. Nothing here closes a booking by itself, and no new
// lifecycle status is invented: "paid" is derived from the money on every path
// that takes money, and "completed" stays the administrator's decision.
const DUE_SQL = `SELECT COALESCE(SUM(s.amount_piastres),0) AS s FROM payment_schedule s
                    JOIN payment_plans pp ON pp.id = s.payment_plan_id WHERE pp.booking_id = ?`;
const PAID_SQL = "SELECT COALESCE(SUM(amount_piastres),0) AS s FROM payments WHERE booking_id = ? AND status = 'paid'";
const VERIFIED_SQL = "SELECT COALESCE(SUM(amount_piastres),0) AS s FROM payments WHERE booking_id = ? AND status = 'paid' AND verification_status = 'verified'";

/** Everything the closing decision needs, derived from the money and the contract. */
function completionState(bookingId) {
  const booking = getBooking(bookingId);
  if (!booking) return null;
  const due = Number(db.prepare(DUE_SQL).get(booking.id).s) || 0;
  const paid = Number(db.prepare(PAID_SQL).get(booking.id).s) || 0;
  const verified = Number(db.prepare(VERIFIED_SQL).get(booking.id).s) || 0;
  const contract = db.prepare('SELECT id, contract_number, status, signed_at FROM contracts WHERE booking_id = ? ORDER BY created_at DESC LIMIT 1').get(booking.id) || null;
  const contractSigned = Boolean(contract && contract.status === 'signed');
  const fullyPaid = due > 0 && paid >= due;
  return {
    booking_id: booking.id,
    reference: booking.reference,
    status: booking.status,
    due_piastres: due,
    paid_piastres: paid,
    verified_piastres: verified,
    remaining_piastres: Math.max(0, due - paid),
    payment_state: paid <= 0 ? 'unpaid' : (paid >= due ? 'paid' : 'partial'),
    needs_verification: paid > verified,
    fully_paid: fullyPaid,
    contract_id: contract ? contract.id : null,
    contract_number: contract ? contract.contract_number : null,
    contract_signed: contractSigned,
    contract_signed_at: contract ? contract.signed_at : null,
    ready_to_close: fullyPaid && contractSigned && booking.status !== 'completed',
    completed_at: booking.completed_at || null
  };
}

/** The bookings the administrator may close, the ones already closed, and the rest. */
function closingQueue(limit = 200) {
  const rows = db.prepare(`
    SELECT b.id, b.reference, b.status, b.completed_at, b.currency,
           COALESCE(p.full_name, '') AS customer_name, COALESCE(p.phone, '') AS customer_phone,
           COALESCE(pr.title_ar, '') AS program_title_ar, COALESCE(pr.title_en, '') AS program_title_en
      FROM bookings b
      LEFT JOIN persons p ON p.id = b.person_id
      LEFT JOIN programs pr ON pr.id = b.program_id
     WHERE b.status NOT IN ('cancelled', 'refunded')
     ORDER BY b.created_at DESC LIMIT ?
  `).all(limit);
  const ready = [], completed = [], waiting = [];
  for (const row of rows) {
    const state = completionState(row.id);
    if (!state) continue;
    const item = Object.assign({}, row, state);
    if (state.status === 'completed') completed.push(item);
    else if (state.ready_to_close) ready.push(item);
    else waiting.push(item);
  }
  return {
    ready: ready, completed: completed.slice(0, 50),
    ready_count: ready.length, completed_count: completed.length, waiting_count: waiting.length
  };
}

/**
 * Tell the administrators a booking is finished and paid in full. One notice per
 * booking, written only when both conditions hold, so a second payment or a
 * second signature never repeats it.
 */
function notifyReadyToClose(bookingId) {
  try {
    const state = completionState(bookingId);
    if (!state || !state.ready_to_close) return null;
    const already = db.prepare("SELECT id FROM notifications WHERE category = 'booking_ready_to_close' AND entity_type = 'booking' AND entity_id = ? LIMIT 1").get(state.booking_id);
    if (already) return null;
    const amount = (state.paid_piastres / 100).toLocaleString('en-US');
    return opsRepo.notifyUsers(opsRepo.adminUserIds(), {
      portal: 'admin',
      category: 'booking_ready_to_close',
      priority: 'high',
      requiresAction: 1,
      titleAr: 'حجز جاهز للإقفال: ' + state.reference,
      titleEn: 'Booking ready to close: ' + state.reference,
      bodyAr: 'الفلوس كلها اتدفعت (' + amount + ' ج.م) وملف التعاقد اتمضى' +
        (state.contract_number ? ' (' + state.contract_number + ')' : '') + '. الإقفال قرارك انت من صفحة مركز التحكم.',
      bodyEn: 'The booking is paid in full (' + amount + ' EGP) and its contract is signed' +
        (state.contract_number ? ' (' + state.contract_number + ')' : '') + '. Closing it is your decision, from the control center.',
      entityType: 'booking',
      entityId: state.booking_id,
      actionUrl: 'admin-control-center.html'
    });
  } catch (_) { return null; }
}

/**
 * The administrator closes a booking. Both conditions are checked here, at the
 * repository, so no route and no page can close a booking that is not paid in
 * full with a signed contract, and the decision lands in the audit trail.
 */
function completeBooking(bookingId, actor, reason) {
  const state = completionState(bookingId);
  if (!state) { const e = new Error('BOOKING_NOT_FOUND'); e.code = 'BOOKING_NOT_FOUND'; e.status = 404; throw e; }
  if (state.status === 'completed') { const e = new Error('BOOKING_ALREADY_COMPLETED'); e.code = 'BOOKING_ALREADY_COMPLETED'; e.status = 409; e.state = state; throw e; }
  if (!state.fully_paid) { const e = new Error('BOOKING_NOT_FULLY_PAID'); e.code = 'BOOKING_NOT_FULLY_PAID'; e.status = 409; e.state = state; throw e; }
  if (!state.contract_signed) { const e = new Error('CONTRACT_NOT_SIGNED'); e.code = 'CONTRACT_NOT_SIGNED'; e.status = 409; e.state = state; throw e; }
  const updated = updateBookingStatus(bookingId, 'completed', {
    actorUserId: (actor && actor.id) || null,
    reason: reason || 'admin closed a fully paid booking whose contract is signed'
  });
  identity.recordAudit({
    actorUserId: (actor && actor.id) || null,
    actorRole: (actor && actor.role) || null,
    action: 'booking.complete',
    entityType: 'booking',
    entityId: bookingId,
    reason: reason || null,
    after: {
      reference: state.reference,
      paid_piastres: state.paid_piastres,
      due_piastres: state.due_piastres,
      contract_number: state.contract_number
    }
  });
  return { booking: updated, state: completionState(bookingId) };
}

module.exports = {
  reference, createBooking, getBooking, listBookings, updateBookingStatus,
  completionState, closingQueue, notifyReadyToClose, completeBooking,
  addTraveler, listTravelers, createContract, getContract,
  getPlan, listSchedule, getBookingMoney, splitBalance, addMonths
};
