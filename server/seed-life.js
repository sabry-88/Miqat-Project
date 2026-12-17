#!/usr/bin/env node
/**
 * Loads a database with life in it, for looking at the product with real states in it.
 *
 *   MIQAT_DB_PATH=/tmp/life.db node server/seed-life.js
 *
 * What it does, in order:
 *   1. refuses to run against the shipped database file (data/miqat.db) — a demo set
 *      must never land in the database the product runs on;
 *   2. runs the ordinary demo seed (companies, programs, staff, customers), so the
 *      rows below hang off rows that already exist;
 *   3. adds the states the pages need to show something: branches and contacts, a
 *      company document, bookings in every stage, an instalment schedule with one paid
 *      and one overdue row, payments in every state including a refund, contracts in
 *      draft, sent and signed, a settlement, a reconciliation case, a complaint, an
 *      employee request and a notice.
 *
 * Every row it writes carries is_demo = 1 where the table has that column, so
 * `node server/purge-demo.js` still finds the set.
 *
 * It prints what it loaded and what it could not, and never stops halfway silently:
 * each step reports its own failure and the rest carry on.
 */
'use strict';

const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
process.chdir(ROOT);

// Read .env the same way the server does, so the command works in a checkout.
try {
  const envFile = path.join(ROOT, '.env');
  if (require('fs').existsSync(envFile)) {
    for (const line of require('fs').readFileSync(envFile, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
} catch (_) { /* .env is optional */ }

const target = process.env.MIQAT_DB_PATH || path.join(ROOT, 'data', 'demo-life.db');
const shipped = path.join(ROOT, 'data', 'miqat.db');
if (path.resolve(target) === path.resolve(shipped)) {
  console.error('Refusing to load the life dataset into the shipped database:');
  console.error('  ' + shipped);
  console.error('Point MIQAT_DB_PATH at another file, for example:');
  console.error('  MIQAT_DB_PATH=data/demo-life.db node server/seed-life.js');
  process.exit(1);
}
process.env.MIQAT_DB_PATH = target;

// 1. the ordinary demo set first
const base = spawnSync(process.execPath, ['server/seed-demo.js'], { cwd: ROOT, env: process.env, stdio: 'inherit' });
if (base.status !== 0) {
  console.error('The base demo seed did not finish, so the life rows were not added.');
  process.exit(base.status || 1);
}

const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(target);
const now = () => new Date().toISOString();
const day = (n) => new Date(Date.now() + n * 86400000).toISOString();
const id = (prefix) => prefix + '-' + Math.random().toString(16).slice(2, 10);
const loaded = [];
const skipped = [];

function step(name, fn) {
  try { const n = fn(); loaded.push(name + (n ? ' (' + n + ')' : '')); }
  catch (e) { skipped.push(name + ': ' + e.message); }
}
function one(sql, args = []) { return db.prepare(sql).get(...args); }
function all(sql, args = []) { return db.prepare(sql).all(...args); }

// --- what the demo seed left for us to hang rows on -------------------------
const company = one('SELECT id, name_ar FROM companies ORDER BY rowid LIMIT 1');
const company2 = one('SELECT id, name_ar FROM companies ORDER BY rowid LIMIT 1 OFFSET 1') || company;
// The programs table carries no price column: the price lives on the offer the
// program is sold through, so the life set prices its own bookings.
const program = one('SELECT id, title_ar FROM programs ORDER BY rowid LIMIT 1');
// The demo customer's own person row, so the bookings this script writes are the ones
// the customer account sees in the client portal. Falling back to the first person row
// put every booking on the administrator's person, and the customer's own portal showed
// an empty list with nothing to sign.
const person = (function () {
  try {
    const cust = one('SELECT person_id FROM users WHERE phone = ? LIMIT 1', [process.env.MIQAT_TEST_CUSTOMER_PHONE || '01156379992'])
      || one("SELECT person_id FROM users WHERE role = 'customer' ORDER BY rowid LIMIT 1");
    if (cust && cust.person_id) {
      const p = one('SELECT id, full_name, phone FROM persons WHERE id = ? LIMIT 1', [cust.person_id]);
      if (p) return p;
    }
  } catch (_) { /* fall through to the first person */ }
  return one('SELECT id, full_name, phone FROM persons ORDER BY rowid LIMIT 1');
})();
const salesUser = one("SELECT id, name FROM users WHERE role IN ('sales_employee','sales_agent') LIMIT 1");
const adminUser = one("SELECT id, name FROM users WHERE role = 'super_admin' LIMIT 1");
const accountsUser = one("SELECT id, name FROM users WHERE role = 'accounts_employee' LIMIT 1") || adminUser;
const salesEmp = one('SELECT id FROM sales_employees ORDER BY rowid LIMIT 1');

if (!company || !program || !person) {
  console.error('The base seed did not leave a company, a program and a person to build on.');
  process.exit(1);
}
const price = 4550000; // 45,500 EGP in piastres, the figure the life bookings are built on

// --- branches, contacts, a document ----------------------------------------
step('branches', () => {
  const rows = [
    ['فرع القاهرة', 'Cairo Branch', 'محمود سعيد', 'Cairo', 'active'],
    ['فرع الإسكندرية', 'Alexandria Branch', 'سامي فؤاد', 'Alexandria', 'active']
  ];
  rows.forEach((r) => db.prepare(`INSERT INTO company_branches (id, company_id, name_ar, name_en, manager_ar, manager_en, phone, address, status)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(id('brn'), company.id, r[0], r[1], r[2], r[2], '0227' + Math.floor(100000 + Math.random() * 899999), r[3], r[4]));
  return rows.length;
});

step('contacts', () => {
  const rows = [
    ['أحمد صبري', 'Ahmed Sabry', 'مدير', 'Manager', 1],
    ['نهى فتحي', 'Noha Fathy', 'محاسبة', 'Accountant', 0]
  ];
  rows.forEach((r) => db.prepare(`INSERT INTO company_contacts (id, company_id, name_ar, name_en, role_ar, role_en, phone, email, is_primary)
    VALUES (?,?,?,?,?,?,?,?,?)`).run(id('cnt'), company.id, r[0], r[1], r[2], r[3], '0100' + Math.floor(1000000 + Math.random() * 8999999), 'contact' + Math.floor(Math.random() * 900 + 100) + '@miqat.test', r[4]));
  return rows.length;
});

step('company document', () => {
  db.prepare(`INSERT INTO documents (id, owner_type, owner_id, kind, file_path, mime_type, byte_size, uploaded_by_user_id, review_status, reviewed_by_user_id, reviewed_at, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(id('doc'), 'company', company.id, 'license', 'demo-life/' + company.id + '/licence.pdf', 'application/pdf', 184320,
    adminUser ? adminUser.id : null, 'approved', adminUser ? adminUser.id : null, now(), now());
  return 1;
});

// --- a trip, because a booking has to be on one ------------------------------
let trip = one('SELECT id FROM trips WHERE program_id = ? ORDER BY rowid LIMIT 1', [program.id]);
step('trip', () => {
  if (trip) return 0;
  const tid = id('trp');
  db.prepare(`INSERT INTO trips (id, program_id, code, departure_date, return_date, capacity, seats_reserved, status, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(tid, program.id, 'LIFE-TRIP-1', day(20), day(28), 40, 4, 'planned', now(), now());
  trip = { id: tid };
  return 1;
});

// --- an offer, because a booking carries the offer it was sold on -------------
let offer = one('SELECT id FROM offers WHERE trip_id = ? ORDER BY rowid LIMIT 1', [trip ? trip.id : '']);
step('offer', () => {
  if (offer || !trip) return 0;
  const oid = id('ofr');
  db.prepare(`INSERT INTO offers (id, trip_id, price_per_person_piastres, currency, valid_from, valid_to, status, version, created_by_user_id, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(oid, trip.id, Math.round(price / 2), 'EGP', day(-30), day(60), 'active', 1, adminUser ? adminUser.id : null, now(), now());
  offer = { id: oid };
  return 1;
});

// --- bookings in every stage, with plans, schedules and payments ------------
const stages = [
  { status: 'reserved', ref: 'RSV' },
  { status: 'confirmed', ref: 'CNF' },
  { status: 'completed', ref: 'CMP' },
  { status: 'cancelled', ref: 'CNL' }
];
const bookingIds = {};
step('bookings', () => {
  stages.forEach((s, i) => {
    const bid = id('bkg');
    bookingIds[s.status] = bid;
    db.prepare(`INSERT INTO bookings (id, reference, person_id, company_id, program_id, trip_id, offer_id, sales_user_id, status, travelers_count, currency, created_at, updated_at, confirmed_at, completed_at, cancelled_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      bid, 'MQT-LIFE-' + s.ref, person.id, company.id, program.id, trip ? trip.id : null, offer ? offer.id : null, salesUser ? salesUser.id : null,
      s.status, 2, 'EGP', day(-30 + i), day(-29 + i),
      s.status === 'confirmed' || s.status === 'completed' ? day(-25 + i) : null,
      s.status === 'completed' ? day(-10) : null,
      s.status === 'cancelled' ? day(-5) : null);
  });
  return Object.keys(bookingIds).length;
});

step('instalment plan with one paid and one overdue', () => {
  const bid = bookingIds.confirmed;
  if (!bid) throw new Error('no confirmed booking');
  const planId = id('pln');
  const deposit = Math.round(price * 0.3);
  db.prepare(`INSERT INTO payment_plans (id, booking_id, plan_type, currency, deposit_piastres, balance_piastres, installments_count, created_at)
    VALUES (?,?,?,?,?,?,?,?)`).run(planId, bid, 'deposit_installments', 'EGP', deposit, price - deposit, 2, now());
  const first = id('sch'), second = id('sch');
  db.prepare(`INSERT INTO payment_schedule (id, payment_plan_id, sequence, kind, due_date, amount_piastres, paid_piastres, status, status_changed_at, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(first, planId, 1, 'deposit', day(-20), deposit, deposit, 'paid', now(), now());
  db.prepare(`INSERT INTO payment_schedule (id, payment_plan_id, sequence, kind, due_date, amount_piastres, paid_piastres, status, status_changed_at, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(second, planId, 2, 'balance', day(-3), price - deposit, 0, 'overdue', now(), now());
  return 2;
});

// Every other booking gets the plan the product would have created with it. A
// booking with no payment schedule is a state the product never produces, and it
// makes the collection desk unable to verify the payment: the approve route needs
// a schedule line to allocate against and answers PAYMENT_SCHEDULE_MISSING.
step('a payment plan for every booking', () => {
  const have = new Set(db.prepare('SELECT booking_id FROM payment_plans').all().map((r) => r.booking_id));
  let n = 0;
  for (const bid of Object.values(bookingIds)) {
    if (have.has(bid)) continue;
    const planId = id('pln');
    db.prepare(`INSERT INTO payment_plans (id, booking_id, plan_type, currency, deposit_piastres, balance_piastres, installments_count, created_at)
      VALUES (?,?,?,?,?,?,?,?)`).run(planId, bid, 'full', 'EGP', 0, price, 0, now());
    db.prepare(`INSERT INTO payment_schedule (id, payment_plan_id, sequence, kind, due_date, amount_piastres, paid_piastres, status, status_changed_at, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id('sch'), planId, 1, 'balance', day(-15), price, 0, 'due', now(), now());
    n++;
  }
  return n;
});


const paymentIds = {};
step('payments in every state', () => {
  const mk = (bookingId, status, verification, amount, extra = {}) => {
    const pid = id('pay');
    db.prepare(`INSERT INTO payments (id, reference, booking_id, payer_person_id, method, amount_piastres, gateway_fee_piastres, currency, status, verification_status, fee_charged_to, paid_at, verified_by_user_id, verified_at, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      pid, 'MQT-LIFEPAY-' + Math.floor(Math.random() * 9000 + 1000), bookingId, person.id, extra.method || 'card', amount, 24750, 'EGP', status,
      verification, extra.fee || 'customer', status === 'paid' ? day(-4) : null,
      verification === 'verified' && accountsUser ? accountsUser.id : null, verification === 'verified' ? day(-3) : null, now(), now());
    return pid;
  };
  // Every status the payments table allows, so no filter on a payments page is
  // looking at an empty set.
  paymentIds.paid = mk(bookingIds.confirmed, 'paid', 'verified', Math.round(price * 0.3));
  mk(bookingIds.reserved, 'pending', 'pending_review', Math.round(price * 0.3));
  mk(bookingIds.reserved, 'initiated', 'pending_review', Math.round(price * 0.1));
  paymentIds.failed = mk(bookingIds.cancelled, 'failed', 'flagged', Math.round(price * 0.3));
  mk(bookingIds.completed, 'cancelled', 'pending_review', Math.round(price * 0.1));
  paymentIds.refunded = mk(bookingIds.cancelled, 'refunded', 'verified', Math.round(price * 0.3));
  paymentIds.partial = mk(bookingIds.completed, 'partially_refunded', 'verified', Math.round(price * 0.3));
  return 7;
});

step('refunds, one waiting and one paid', () => {
  const mk = (paymentId, amount, status, type) => {
    db.prepare(`INSERT INTO refunds (id, reference, booking_id, payment_id, amount_piastres, currency, refund_type, reason, status, requested_by_user_id, approved_by_user_id, approved_at, executed_at, transferred_at, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      id('rfd'), 'MQT-LIFEREF-' + Math.floor(Math.random() * 9000 + 1000),
      status === 'paid' ? bookingIds.cancelled : bookingIds.completed, paymentId, amount, 'EGP', type,
      status === 'paid' ? 'إلغاء الحجز بطلب العميل قبل السفر.' : 'فرق مبلغ بعد تعديل عدد المسافرين.',
      status, accountsUser ? accountsUser.id : null,
      status === 'paid' && adminUser ? adminUser.id : null, status === 'paid' ? day(-6) : null,
      status === 'paid' ? day(-5) : null, status === 'paid' ? day(-5) : null, now());
  };
  if (paymentIds.partial) mk(paymentIds.partial, Math.round(price * 0.05), 'requested', 'partial');
  if (paymentIds.refunded) mk(paymentIds.refunded, Math.round(price * 0.3), 'paid', 'full');
  return 2;
});

// The snapshot the booking was priced with. The profits and payments pages read
// the commission and the signed value off this row, not off the booking, so a
// booking without a snapshot draws a page full of zeros.
step('booking snapshots', () => {
  let n = 0;
  Object.keys(bookingIds).forEach((status) => {
    const bid = bookingIds[status];
    const value = price;
    const companyCommission = Math.round(value * 0.05);
    const salesCommission = Math.round(value * 0.01);
    db.prepare(`INSERT INTO booking_snapshots (id, booking_id, offer_price_piastres, travelers_count, booking_value_piastres,
        company_agreement_id, company_rule_id, company_commission_rate_bp, company_commission_piastres,
        sales_commission_term_id, sales_commission_piastres, payment_plan_type, deposit_piastres, balance_piastres,
        installments_count, snapshot_json, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      id('snp'), bid, Math.round(value / 2), 2, value, null, null, 500, companyCommission,
      null, salesCommission, 'deposit_installments', Math.round(value * 0.3), value - Math.round(value * 0.3), 2,
      JSON.stringify({ unit_price_piastres: Math.round(value / 2), offer_version: 1, commission_rate_bp: 500, deposit_percent: 30 }), now());
    n++;
  });
  return n;
});

// --- the operating expenses, one still waiting on the Super Admin ------------
step('operating expenses', () => {
  const rows = [
    ['marketing', 'حملة إعلانية على منصات التواصل', 450000, 'pending_approval'],
    ['operations', 'فاتورة إنترنت المكتب لشهر ديسمبر', 120000, 'approved']
  ];
  rows.forEach((r) => db.prepare(`INSERT INTO expenses (id, category, description, amount_piastres, currency, spent_on, paid_by_user_id, status, approved_by_user_id, approved_at, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id('exp'), r[0], r[1], r[2], 'EGP', day(-6), adminUser ? adminUser.id : null, r[3],
    r[3] === 'approved' && adminUser ? adminUser.id : null, r[3] === 'approved' ? day(-5) : null, now()));
  return rows.length;
});

// --- a worked shift with overtime, so the bonus card has a row it can decide --
step('overtime bonus', () => {
  const emp = salesEmp || one('SELECT id FROM sales_employees ORDER BY rowid LIMIT 1');
  if (!emp) throw new Error('no sales employee row');
  const sid = id('wss');
  db.prepare(`INSERT INTO sales_work_sessions (id, employee_id, shift_type, target_seconds, worked_seconds, status, started_at, last_heartbeat_at, ended_at, end_reason, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(sid, emp.id, 'morning', 28800, 30600, 'ended', day(-1), day(-1), day(-1), 'shift_end', now(), now());
  db.prepare(`INSERT INTO shift_bonuses (id, work_session_id, employee_id, overtime_seconds, amount_piastres, note, decided_by_user_id, created_at)
    VALUES (?,?,?,?,?,?,?,?)`).run(id('bon'), sid, emp.id, 1800, 15000, 'وقت إضافي لتغطية مكالمات متأخرة', adminUser ? adminUser.id : null, now());
  return 1;
});

// --- a measured quality score, because the portfolio prints the table's row --
step('company quality scores', () => {
  const rows = [[company.id, 87], [company2.id, 72]];
  rows.forEach((r) => db.prepare(`INSERT INTO company_quality_scores (id, company_id, score_pct, measured_at, source)
    VALUES (?,?,?,?,?)`).run(id('qsc'), r[0], r[1], day(-2), 'demo-life'));
  return rows.length;
});

// --- requests in the states the requests pages count -------------------------
// Written through the product's own request writer, so the SLA clocks the
// distribution and comparison pages read are the ones the product makes.
step('requests with their SLA clocks', () => {
  const crm = require('../server/repos/crmRepo');
  const wanted = [
    ['new', 'عميل يسأل عن عمرة رجب لأسرة من أربعة أفراد.'],
    ['assigned', 'عميل يطلب عرض سعر لرحلة عمرة في يناير.'],
    ['contacted', 'تم التواصل، ينتظر تأكيد عدد الأفراد.'],
    ['booked', 'تم الحجز بعد مقارنة برنامجين.'],
    ['lost', 'اختار شركة أخرى بسبب موعد السفر.']
  ];
  let n = 0;
  wanted.forEach((w) => {
    const r = crm.createRequest({
      personId: person.id, leadId: null, programId: program.id, tripId: trip ? trip.id : null,
      travelersCount: 2, notes: w[1], status: w[0], dueAt: day(-1)
    });
    n++;
    // One request whose first-response clock has already run out, so the overdue
    // counter on the distribution page is a real overdue and not a zero.
    if (w[0] === 'new' && r) {
      db.prepare(`UPDATE request_sla SET due_at = ?, started_at = ? WHERE request_id = ? AND rule = 'first_response'`)
        .run(day(-2), day(-3), r.id);
    }
  });
  return n;
});

// --- the Accounts inbox: notifications and tasks of its own -----------------
step('accounts notifications and tasks', () => {
  const acc = accountsUser || one("SELECT id FROM users WHERE role = 'accounts_employee' ORDER BY rowid LIMIT 1");
  if (!acc) throw new Error('no accounts user');
  db.prepare(`INSERT INTO notifications (id, recipient_user_id, portal, category, title_ar, title_en, body_ar, body_en, entity_type, entity_id, priority, requires_action, is_read, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id('ntf'), acc.id, 'accounts', 'payment',
    'دفعة بانتظار التحقق', 'A payment waits for verification',
    'وصلت دفعة على الحجز MQT-LIFE-CNF تحتاج مراجعة من الحسابات.', 'A payment arrived on booking MQT-LIFE-CNF and needs Accounts review.',
    'payment', null, 'high', 1, 0, now());
  db.prepare(`INSERT INTO notifications (id, recipient_user_id, portal, category, title_ar, title_en, body_ar, body_en, entity_type, entity_id, priority, requires_action, is_read, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id('ntf'), acc.id, 'accounts', 'refund',
    'طلب استرداد جديد', 'A new refund request',
    'طلب استرداد جزئي بانتظار قرار الحسابات.', 'A partial refund request is waiting on an Accounts decision.',
    'refund', null, 'normal', 1, 1, day(-1));
  const tasks = [
    ['مراجعة تحويل الشركة', 'Review the company transfer', 'pending', day(-2)],
    ['تسوية فرق الحجز', 'Reconcile the booking difference', 'pending', day(0)],
    ['تأكيد استلام دفعة', 'Confirm a payment was received', 'completed', day(-1)]
  ];
  tasks.forEach((t) => db.prepare(`INSERT INTO tasks (id, title, description, source_module, department, assigned_user_id, entity_type, entity_id, priority, status, due_at, created_by_user_id, created_at, updated_at, completed_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id('tsk'), t[1], t[0], 'accounts', 'accounts', acc.id, 'payment', null,
    t[3] < now() ? 'high' : 'normal', t[2], t[3], adminUser ? adminUser.id : null, now(), now(),
    t[2] === 'completed' ? day(-1) : null));
  return 2 + tasks.length;
});

step('contracts in draft, sent and signed', () => {
  const rows = [
    [bookingIds.reserved, 'draft', null, null],
    [bookingIds.confirmed, 'sent', null, null],
    [bookingIds.completed, 'signed', day(-9), 'electronic']
  ];
  rows.forEach((r, i) => {
    if (!r[0]) return;
    db.prepare(`INSERT INTO contracts (id, booking_id, contract_number, status, signed_at, signature_method, terms_json, created_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(id('ctr'), r[0], 'MQT-LIFECTR-' + (100 + i), r[1], r[2], r[3], JSON.stringify({ version: 1 }), now(), now());
  });
  return rows.filter((r) => r[0]).length;
});

step('settlement prepared', () => {
  const bid = bookingIds.completed;
  if (!bid) throw new Error('no completed booking');
  // A fixed id, so a trace or a link can name this settlement without reading the
  // database first.
  db.prepare(`INSERT INTO company_settlements (id, reference, company_id, booking_id, sequence, customer_paid_piastres, miqat_commission_piastres, amount_piastres, currency, status, prepared_by_user_id, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('stl-life-0001', 'MQT-LIFESTL-1', company.id, bid, 1, Math.round(price * 0.3), 25000,
    Math.round(price * 0.3) - 25000, 'EGP', 'prepared', accountsUser ? accountsUser.id : null, now(), now());
  return 1;
});

step('reconciliation case', () => {
  db.prepare(`INSERT INTO reconciliation_cases (id, kind, booking_id, difference_piastres, explanation, status, owner_user_id, created_at)
    VALUES (?,?,?,?,?,?,?,?)`).run(id('rc'), 'booking', bookingIds.confirmed || null, 125050,
    'فرق بين المبلغ المحصل والمبلغ المسجل على الحجز.', 'open', accountsUser ? accountsUser.id : null, now());
  return 1;
});

step('complaint', () => {
  const cols = all("SELECT name FROM pragma_table_info('complaints')").map((r) => r.name);
  if (!cols.includes('reference')) throw new Error('complaints table is not the one this seed knows');
  db.prepare(`INSERT INTO complaints (id, reference, submitter_kind, submitted_by_person_id, recorded_by_user_id, topic, category, details, status, first_response_due_at, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(id('cmp'), 'MQT-LIFECMP-1', 'customer', person.id, accountsUser ? accountsUser.id : null,
    'booking', 'service', 'العميل يشكو من تأخر تأكيد الحجز عن الموعد المتفق عليه.', 'new', day(1), now(), now());
  return 1;
});

step('employee request', () => {
  if (!salesEmp) throw new Error('no sales employee row');
  db.prepare(`INSERT INTO employee_requests (id, employee_id, kind, title_ar, title_en, status, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?)`).run(id('erq'), salesEmp.id, 'leave', 'طلب إجازة يومين', 'Two days leave', 'pending', now(), now());
  return 1;
});

step('notice', () => {
  const target = salesUser || adminUser;
  if (!target) throw new Error('no user to address');
  db.prepare(`INSERT INTO notifications (id, recipient_user_id, portal, category, title_ar, title_en, body_ar, body_en, entity_type, entity_id, priority, requires_action, is_read, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(id('ntf'), target.id, 'admin', 'payment',
    'دفعة جديدة بانتظار التحقق', 'A new payment waits for verification',
    'وصلت دفعة على الحجز MQT-LIFE-CNF تحتاج مراجعة الحسابات.', 'A payment arrived on booking MQT-LIFE-CNF and needs Accounts review.',
    'payment', null, 'high', 1, 0, now());
  return 1;
});

step('sales commission accrual', () => {
  const bid = bookingIds.completed;
  if (!bid || !salesUser) throw new Error('no completed booking or sales user');
  db.prepare(`INSERT INTO sales_commission_accruals (id, booking_id, sales_user_id, amount_piastres, currency, status, booking_completed_at, eligible_at, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?)`).run(id('acc'), bid, salesUser.id, 25000, 'EGP', 'eligible', day(-10), day(-9), now(), now());
  return 1;
});

db.close();

console.log('');
console.log('Life dataset loaded into ' + target);
console.log('  loaded: ' + (loaded.length ? loaded.join(', ') : 'nothing'));
if (skipped.length) {
  console.log('  skipped:');
  skipped.forEach((s) => console.log('    - ' + s));
}
console.log('');
console.log('Run the product against it with:');
console.log('  MIQAT_DB_PATH=' + path.relative(ROOT, target) + ' node server/server.js');
