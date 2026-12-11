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

const DEFAULT_FEE_BPS = {
  card: 250,
  instapay: 100,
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

const METHODS = Object.keys(DEFAULT_FEE_BPS);

function isMethod(method) {
  return METHODS.includes(String(method || ''));
}

function rateBps(method) {
  const key = 'gateway_fee_bps.' + method;
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  if (row && row.value !== null && row.value !== '' && !Number.isNaN(Number(row.value))) {
    return Math.max(0, Math.round(Number(row.value)));
  }
  return DEFAULT_FEE_BPS[method] != null ? DEFAULT_FEE_BPS[method] : 0;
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
  const fee = Math.round((base * bps) / 10000);
  const labels = METHOD_LABELS[clean] || METHOD_LABELS.card;
  return {
    method: clean,
    method_ar: labels.ar,
    method_en: labels.en,
    fee_bps: bps,
    fee_percent: bps / 100,
    amount_piastres: base,
    fee_piastres: fee,
    total_piastres: base + fee,
    charged_to: 'customer',
    is_separate_line: true
  };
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
    insert.run('gateway_fee_bps.' + method, String(DEFAULT_FEE_BPS[method]),
      'Payment gateway fee for ' + method + ', in basis points (100 = 1%). Paid by the customer on top of the amount.');
  });
}

module.exports = { METHODS, DEFAULT_FEE_BPS, METHOD_LABELS, isMethod, rateBps, feeFor, listFees, seedDefaultRates };
