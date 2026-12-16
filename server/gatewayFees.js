/**
 * MIQAT PLATFORM - PAYMENT GATEWAY FEES
 *
 * The gateway fee is paid BY THE CUSTOMER, on top of the amount, and it is
 * always its own line: it is never folded into the package price and it never
 * changes what the company or Miqat is owed for the trip.
 *
 * Rates live in app_settings under `gateway_fee_bps.<method>` (basis points,
 * 100 bps = 1%). The defaults below are only the starting point: change the
 * row in app_settings and every preview and payment uses the new rate.
 */
'use strict';

const { db } = require('./database');

// InstaPay has no default on purpose: its fee comes from the written provider
// terms, and a default here would put a number on a screen that nobody agreed
// to. Until the rate is recorded, the fee is reported as waiting on terms.
const DEFAULT_FEE_BPS = {
  card: 250,
  vodafone_cash: 100,
  wallet: 150,
  bank_transfer: 0,
  cash: 0
};

const METHOD_LABELS = {
  card: { ar: 'بطاقة بنكية', en: 'Bank card' },
  instapay: { ar: 'إنستاباي', en: 'InstaPay' },
  vodafone_cash: { ar: 'فودافون كاش', en: 'Vodafone Cash' },
  wallet: { ar: 'محفظة إلكترونية', en: 'Digital wallet' },
  bank_transfer: { ar: 'تحويل بنكي', en: 'Bank transfer' },
  cash: { ar: 'نقداً بمقر ميقات', en: 'Cash at Miqat office' }
};

// The method list is the product's, not the defaults' keys: a method can exist
// without a default rate (its rate comes from recorded terms).
const METHODS = ['card', 'instapay', 'vodafone_cash', 'wallet', 'bank_transfer', 'cash'];

function isMethod(method) {
  return METHODS.includes(String(method || ''));
}

function rateBps(method) {
  const key = 'gateway_fee_bps.' + method;
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  if (row && row.value !== null && row.value !== '' && !Number.isNaN(Number(row.value))) {
    return Math.max(0, Math.round(Number(row.value)));
  }
  return Object.prototype.hasOwnProperty.call(DEFAULT_FEE_BPS, method) ? DEFAULT_FEE_BPS[method] : null;
}

/** True when this method's rate has to come from recorded terms. */
function needsRecordedRate(method) {
  return rateBps(method) === null;
}

/**
 * The fee for one amount, as its own line.
 * amount_piastres is what the package owes; total_piastres is what the
 * customer's card is charged: amount + fee.
 */
function feeFor(method, amountPiastres) {
  const clean = isMethod(method) ? method : 'card';
  const base = Math.max(0, Math.round(Number(amountPiastres) || 0));
  const bps = rateBps(clean);
  const labels = METHOD_LABELS[clean] || METHOD_LABELS.card;
  if (bps === null) {
    // No recorded rate: report the fee as pending rather than as a number. The
    // caller shows this, and the payment path refuses to charge on it.
    return {
      method: clean,
      method_ar: labels.ar,
      method_en: labels.en,
      fee_bps: null,
      fee_percent: null,
      amount_piastres: base,
      fee_piastres: null,
      total_piastres: null,
      pending_terms: true,
      charged_to: 'customer',
      is_separate_line: true
    };
  }
  const fee = Math.round((base * bps) / 10000);
  return {
    method: clean,
    method_ar: labels.ar,
    method_en: labels.en,
    fee_bps: bps,
    fee_percent: bps / 100,
    amount_piastres: base,
    fee_piastres: fee,
    total_piastres: base + fee,
    pending_terms: false,
    charged_to: 'customer',
    is_separate_line: true
  };
}

/**
 * Refuse to charge a fee that is waiting on terms. A payment that cannot state
 * its fee is not a payment, so the caller stops here with a reason instead of
 * charging the amount alone.
 */
function assertChargeable(fee) {
  if (fee && fee.pending_terms) {
    const err = new Error('FEE_TERMS_PENDING');
    err.code = 'FEE_TERMS_PENDING';
    err.status = 409;
    err.method = fee.method;
    throw err;
  }
  return fee;
}

/** Every method with its fee for this amount, for the checkout page. */
function listFees(amountPiastres) {
  return METHODS.map((method) => feeFor(method, amountPiastres));
}

/** Write the default rates once, so they are visible and editable. */
function seedDefaultRates() {
  const insert = db.prepare(`
    INSERT INTO app_settings (key, value, description)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO NOTHING
  `);
  METHODS.forEach((method) => {
    // A method with no default gets no seeded row: its rate is recorded terms.
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_FEE_BPS, method)) return;
    insert.run('gateway_fee_bps.' + method, String(DEFAULT_FEE_BPS[method]),
      'Payment gateway fee for ' + method + ', in basis points (100 = 1%). Paid by the customer on top of the amount.');
  });
}

module.exports = { METHODS, DEFAULT_FEE_BPS, METHOD_LABELS, isMethod, rateBps, needsRecordedRate, feeFor, assertChargeable, listFees, seedDefaultRates };
