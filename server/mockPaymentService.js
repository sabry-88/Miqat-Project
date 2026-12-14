/**
 * MIQAT JOURNEYHUB — MOCK PAYMENT ENGINE & STATE MACHINE
 * 
 * Production-oriented simulated payments engine:
 * 1. Authoritative backend pricing validation (Zero trust for frontend prices)
 * 2. Strict state machine transitions (Pending -> Paid | Failed | Cancelled; Paid -> Refunded)
 * 3. Idempotent initiation and duplicate submission prevention
 * 4. Atomic database-level refund execution with uniqueness protection
 * 5. Complete isolation between customer accounts
 */

const crypto = require('crypto');
const db = require('./db');
const catalogRepo = require('./repos/catalogRepo');
const companiesRepo = require('./repos/companiesRepo');
const gatewayFees = require('./gatewayFees');
const clientPortal = require('./clientPortal');

/**
 * Program prices are NOT kept in this file.
 * The authoritative price is the active offer row in the database
 * (offers.price_per_person_piastres), read through the program record.
 */

/**
 * Generate Unique Payment Transaction Reference
 * Format: MQT-PAY-YYYYMMDD-XXXXX (e.g. MQT-PAY-20261029-7B8A2)
 */
function generatePaymentReference() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `MQT-PAY-${y}${m}${d}-${rand}`;
}

/**
 * Check Authoritative Program Pricing
 * Strictly enforces that unverified programs cannot be paid for until officially confirmed.
 */
function getProgramPricing(programId) {
  if (!programId) {
    return { isEligible: false, reason: 'PROGRAM_ID_REQUIRED' };
  }

  const program = db.getProgramById(programId);
  if (!program) {
    return { isEligible: false, reason: 'PROGRAM_NOT_FOUND' };
  }

  // Check the database price: an active offer must exist for one of the program's trips
  if (program.price_verified !== 1 || program.price_piastres == null) {
    return {
      isEligible: false,
      isPriceUnverified: true,
      programId: program.id,
      programTitleAr: program.title_ar,
      programTitleEn: program.title_en,
      category: program.category,
      reason: 'PRICING_UNVERIFIED',
      messageAr: 'هذا البرنامج يتطلب تأكيد السعر الرسمي من إدارة ميقات قبل إتمام الدفع.',
      messageEn: 'This program requires official price confirmation from Miqat administration before payment.'
    };
  }

  // offers.price_per_person_piastres is stored in integer piastres; the payment
  // engine and the pages speak EGP pounds.
  const unitPrice = Math.round(program.price_piastres) / 100;
  return {
    isEligible: true,
    isPriceUnverified: false,
    programId: program.id,
    programTitleAr: program.title_ar,
    programTitleEn: program.title_en,
    category: program.category,
    currency: 'EGP',
    unitPrice
  };
}

/**
 * Preview Payment Calculation
 */
function planFromOption(paymentOption) {
  const raw = String(paymentOption || 'full').toLowerCase().trim();
  if (raw === 'deposit_installments' || raw === 'installments' || raw === 'installment') return 'deposit_installments';
  if (raw === 'deposit_30' || raw === 'deposit' || raw === 'deposit_balance') return 'deposit_balance';
  return 'full';
}

function previewPayment({ programId, travelersCount = 1, paymentOption = 'full', method = 'card', installmentsCount = null }) {
  const count = parseInt(travelersCount, 10);
  if (isNaN(count) || count < 1 || count > clientPortal.maxTravelers()) {
    throw new Error('TRAVELERS_COUNT_INVALID');
  }

  const maxTravelers = clientPortal.maxTravelers();
  const pricing = getProgramPricing(programId);
  if (!pricing.isEligible) {
    return pricing;
  }

  // The deposit percentage and the installment ceiling belong to the company,
  // not to this file: read them from the company that owns the program.
  const program = catalogRepo.getProgram(programId);
  const company = program ? companiesRepo.getCompany(program.company_id) : null;
  const depositPercent = Number(company && company.default_deposit_percent != null ? company.default_deposit_percent : 30);
  const maxInstallments = Math.max(1, Number(company && company.max_installments ? company.max_installments : 3));
  const planType = planFromOption(paymentOption);

  const packageTotal = pricing.unitPrice * count;
  const isDeposit = planType !== 'full';
  const depositAmount = Math.round((packageTotal * depositPercent) / 100);
  const remainingAmount = isDeposit ? (packageTotal - depositAmount) : 0;
  const totalAmount = isDeposit ? depositAmount : packageTotal;
  const installments = planType === 'deposit_installments'
    ? Math.max(1, Math.min(maxInstallments, Math.round(Number(installmentsCount) || maxInstallments)))
    : 0;
  const installmentAmount = installments ? Math.floor((remainingAmount / installments) * 100) / 100 : 0;

  // The gateway fee is the customer's, on top of the amount, as its own line.
  const fee = gatewayFees.feeFor(method, Math.round(totalAmount * 100));

  return {
    isEligible: true,
    programId: pricing.programId,
    programTitleAr: pricing.programTitleAr,
    programTitleEn: pricing.programTitleEn,
    category: pricing.category,
    travelersCount: count,
    maxTravelers,
    currency: pricing.currency,
    unitPrice: pricing.unitPrice,
    packageTotal,
    paymentOption: planType === 'full' ? 'full' : planType,
    planType,
    depositPercent,
    maxInstallments,
    installmentsCount: installments,
    installmentAmount,
    depositAmount,
    remainingAmount,
    totalAmount,
    gatewayFee: {
      method: fee.method,
      method_ar: fee.method_ar,
      method_en: fee.method_en,
      fee_bps: fee.fee_bps,
      fee_percent: fee.fee_percent,
      fee_piastres: fee.fee_piastres,
      fee_egp: fee.fee_piastres / 100,
      charged_to: 'customer',
      is_separate_line: true
    },
    amountDue: totalAmount + fee.fee_piastres / 100,
    isSimulated: true,
    noticeAr: 'عملية دفع تجريبية — لا يتم خصم أي أموال حقيقية',
    noticeEn: 'Simulated Test Payment — No real money will be charged'
  };
}

/**
 * Initiate Payment Attempt (Pending)
 */
function initiatePayment({
  customerUser,
  programId,
  travelersCount = 1,
  paymentOption = 'full',
  requestId = null,
  idempotencyKey = null,
  method = null,
  tripId = null,
  offerId = null,
  installmentsCount = null
}) {
  if (!customerUser || !customerUser.id) {
    throw new Error('AUTHENTICATION_REQUIRED');
  }

  // Check Idempotency Key
  if (idempotencyKey) {
    const existing = db.getPaymentByIdempotencyKey(idempotencyKey);
    if (existing) {
      if (existing.customer_id !== customerUser.id) {
        throw new Error('IDEMPOTENCY_KEY_COLLISION');
      }
      return existing;
    }
  }

  const count = parseInt(travelersCount, 10);
  if (isNaN(count) || count < 1 || count > clientPortal.maxTravelers()) {
    throw new Error('TRAVELERS_COUNT_INVALID');
  }

  // Authoritative Pricing check
  const pricing = getProgramPricing(programId);
  if (!pricing.isEligible) {
    const err = new Error(pricing.messageAr || 'PRICING_UNVERIFIED');
    err.code = 'PRICING_UNVERIFIED';
    err.details = pricing;
    throw err;
  }

  // Validate optional Request ID
  let validRequestId = null;
  if (requestId) {
    const reqRecord = db.getRequestById(requestId);
    if (reqRecord) {
      validRequestId = reqRecord.id;
    }
  }

  const program = catalogRepo.getProgram(programId);
  const company = program ? companiesRepo.getCompany(program.company_id) : null;
  const depositPercent = Number(company && company.default_deposit_percent != null ? company.default_deposit_percent : 30);
  const planType = planFromOption(paymentOption);

  const packageTotal = pricing.unitPrice * count;
  const isDeposit = planType !== 'full';
  const depositAmount = Math.round((packageTotal * depositPercent) / 100);
  const remainingAmount = isDeposit ? (packageTotal - depositAmount) : 0;
  const totalAmount = isDeposit ? depositAmount : packageTotal;

  const paymentId = `pay_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const reference = generatePaymentReference();

  return db.createPaymentRecord({
    id: paymentId,
    reference,
    customerId: customerUser.id,
    customerName: customerUser.name,
    customerPhone: customerUser.phone,
    customerEmail: customerUser.email || null,
    requestId: validRequestId,
    programId: pricing.programId,
    programTitleAr: pricing.programTitleAr,
    programTitleEn: pricing.programTitleEn,
    travelersCount: count,
    currency: pricing.currency,
    unitPrice: pricing.unitPrice,
    packageTotal,
    paymentOption: planType,
    remainingAmount,
    totalAmount,
    status: 'Pending',
    simulatedMethod: 'mock_card',
    method: method && gatewayFees.isMethod(method) ? method : null,
    tripId: tripId || null,
    offerId: offerId || null,
    installmentsCount: installmentsCount,
    idempotencyKey: idempotencyKey || null
  });
}

/**
 * Process Simulated Payment Scenario
 * Allowed outcomes: 'success' | 'fail' | 'cancel'
 */
function processPaymentSimulation({ paymentReference, customerId, scenario = 'success' }) {
  if (!paymentReference) {
    throw new Error('PAYMENT_REFERENCE_REQUIRED');
  }

  const payment = db.getPaymentByReference(paymentReference);
  if (!payment) {
    const err = new Error('PAYMENT_NOT_FOUND');
    err.code = 'NOT_FOUND';
    throw err;
  }

  // Enforce customer ownership
  if (payment.customer_id !== customerId) {
    const err = new Error('PAYMENT_ACCESS_DENIED');
    err.code = 'FORBIDDEN';
    throw err;
  }

  // Idempotency check: If already paid and success is requested again, return existing
  if (payment.status === 'Paid') {
    if (scenario === 'success') {
      return payment;
    }
    const err = new Error('PAID_PAYMENT_CANNOT_CHANGE');
    err.code = 'CONFLICT';
    throw err;
  }

  // Terminal state check
  if (payment.status === 'Refunded') {
    const err = new Error('PAYMENT_ALREADY_REFUNDED');
    err.code = 'CONFLICT';
    throw err;
  }

  // Only 'Pending' payments can be processed
  if (payment.status !== 'Pending') {
    const err = new Error(`CANNOT_PROCESS_STATUS_${payment.status}`);
    err.code = 'CONFLICT';
    throw err;
  }

  const cleanScenario = String(scenario).toLowerCase().trim();
  const now = new Date().toISOString();

  if (cleanScenario === 'success') {
    return db.updatePaymentStatus(paymentReference, {
      status: 'Paid',
      paidAt: now,
      actor: payment.customer_name,
      details: `Simulated payment of ${payment.total_amount} ${payment.currency} succeeded. Auth code: MOCK-AUTH-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
    });
  } else if (cleanScenario === 'fail') {
    return db.updatePaymentStatus(paymentReference, {
      status: 'Failed',
      failureReason: 'Simulated card authorization decline (Insufficient test balance or bank decline)',
      actor: payment.customer_name,
      details: 'Customer initiated test payment simulation with failure scenario.'
    });
  } else if (cleanScenario === 'cancel') {
    return db.updatePaymentStatus(paymentReference, {
      status: 'Cancelled',
      failureReason: 'Transaction cancelled by customer before completion',
      actor: payment.customer_name,
      details: 'Customer manually aborted simulated checkout.'
    });
  } else {
    const err = new Error('INVALID_SIMULATION_SCENARIO');
    err.code = 'BAD_REQUEST';
    throw err;
  }
}

/**
 * Execute Mock Refund (Administrator Only)
 */
function executeMockRefund({ paymentReference, reason, adminUser }) {
  if (!adminUser || (adminUser.role !== 'admin' && adminUser.role !== 'super_admin')) {
    const err = new Error('ADMIN_AUTHORIZATION_REQUIRED');
    err.code = 'FORBIDDEN';
    throw err;
  }

  const cleanReason = (reason || '').trim();
  if (!cleanReason || cleanReason.length < 5 || cleanReason.length > 500) {
    const err = new Error('REFUND_REASON_INVALID');
    err.code = 'BAD_REQUEST';
    throw err;
  }

  return db.executeRefundAtomic({
    paymentReference,
    reason: cleanReason,
    adminId: adminUser.id,
    adminName: adminUser.name
  });
}

module.exports = {
  planFromOption,
  generatePaymentReference,
  getProgramPricing,
  previewPayment,
  initiatePayment,
  processPaymentSimulation,
  executeMockRefund
};

