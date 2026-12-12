/* ==========================================================================
   Miqat Admin Workspace — Page 7: Centralized Payment Records & Backup Data
   NOTE: Interconnected simulated prototype data persisted in localStorage.
   Enforces: 3-condition Sales commission eligibility, Accounts zero-commission,
   multi-currency EGP equivalents, non-destructive corrections, & backup archive.
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'miqat_adm_pay_state_v1';

  var DEFAULT_DATA = {
    lastUpdated: '2026-12-02T11:30:00.000Z',
    storageQuotaMb: 2048,
    storageUsedMb: 1510, // ~73.7% -> triggers 70% warning threshold cleanly
    autoBackupSchedule: '12h',
    companies: [
      { id: 'CMP-NOUR', name_ar: 'شركة النور للسياحة الدينية', name_en: 'Al-Nour Religious Travel', city_ar: 'القاهرة', city_en: 'Cairo', status: 'verified', customer_paid: 330000, expected_dues: 333000, transferred: 204000, miqat_comm_due: 57000, miqat_comm_received: 36000, refunds: 0, disputes_count: 0 },
      { id: 'CMP-RAHMA', name_ar: 'شركة الرحمة للحج والعمرة', name_en: 'Al-Rahma Hajj & Umrah', city_ar: 'الجيزة', city_en: 'Giza', status: 'discrepancy', customer_paid: 180000, expected_dues: 154800, transferred: 100000, miqat_comm_due: 25200, miqat_comm_received: 25200, refunds: 0, disputes_count: 1 },
      { id: 'CMP-MARWA', name_ar: 'شركة المروة للسياحة', name_en: 'Al-Marwa Travel', city_ar: 'الإسكندرية', city_en: 'Alexandria', status: 'verified', customer_paid: 210000, expected_dues: 180600, transferred: 180600, miqat_comm_due: 29400, miqat_comm_received: 29400, refunds: 15000, disputes_count: 0 },
      { id: 'CMP-SAFWA', name_ar: 'شركة الصفوة لكبار الشخصيات', name_en: 'Al-Safwa VIP Tours', city_ar: 'القاهرة', city_en: 'Cairo', status: 'overdue', customer_paid: 95000, expected_dues: 80750, transferred: 40000, miqat_comm_due: 14250, miqat_comm_received: 0, refunds: 10000, disputes_count: 1 }
    ],
    accounts: [
      { id: 'FA-BANK-CIB', name_ar: 'الحساب البنكي الرئيسي (CIB)', name_en: 'Primary Bank Account (CIB)', type: 'bank', balance: 685000, costs_period: 32500, prev_costs: 29800 },
      { id: 'FA-CASH-HQ', name_ar: 'الخزينة النقدية — المقر الرئيسي', name_en: 'HQ Cash Vault', type: 'cash', balance: 142000, costs_period: 6800, prev_costs: 7200 },
      { id: 'FA-INSTAPAY', name_ar: 'حساب إنستا باي التجاري', name_en: 'InstaPay Business Account', type: 'instapay', balance: 94500, costs_period: 4200, prev_costs: 3900 },
      { id: 'FA-WALLET', name_ar: 'محفظة إلكترونية (فودافون كاش)', name_en: 'E-Wallet (Vodafone Cash)', type: 'ewallet', balance: 38500, costs_period: 1500, prev_costs: 1400 }
    ],
    transactions: [
      { id: 'TXN-9001', ref: 'TRX-CIB-8841', type: 'collection', direction: 'incoming', orig_currency: 'EGP', orig_amount: 240000, fx_rate: 1, fx_date: '2026-10-15', amount_egp: 240000, method: 'bank_transfer', account_id: 'FA-BANK-CIB', company_id: 'CMP-NOUR', company_ar: 'شركة النور للسياحة الدينية', company_en: 'Al-Nour Religious Travel', customer_ar: 'طارق العتيبي', customer_en: 'Tariq Al-Otaibi', employee_id: 'EMP-SLS-02', employee_ar: 'سارة منصور', employee_en: 'Sara Mansour', booking_id: 'BKG-901', contract_id: 'CNT-501', program_ar: 'عمرة النخبة ٥ نجوم', program_en: 'VIP 5-Star Umrah', status: 'verified', approval: 'approved', date: '2026-10-15', proof: 'DOC-8841', notes_ar: 'سداد كامل لعقد عمرة النخبة.', notes_en: 'Full settlement for VIP Umrah contract.', corrected_from: null },
      { id: 'TXN-9002', ref: 'WIRE-601', type: 'company_transfer', direction: 'outgoing', orig_currency: 'EGP', orig_amount: 204000, fx_rate: 1, fx_date: '2026-10-20', amount_egp: 204000, method: 'bank_transfer', account_id: 'FA-BANK-CIB', company_id: 'CMP-NOUR', company_ar: 'شركة النور للسياحة الدينية', company_en: 'Al-Nour Religious Travel', customer_ar: 'طارق العتيبي', customer_en: 'Tariq Al-Otaibi', employee_id: 'ACC-EMP-1', employee_ar: 'محمود الشاذلي', employee_en: 'Mahmoud El-Shazly', booking_id: 'BKG-901', contract_id: 'CNT-501', program_ar: 'عمرة النخبة ٥ نجوم', program_en: 'VIP 5-Star Umrah', status: 'completed', approval: 'approved', date: '2026-10-20', proof: 'WIRE-601', notes_ar: 'تحويل مستحقات شركة النور بالكامل.', notes_en: 'Full transfer of Al-Nour dues.', corrected_from: null },
      { id: 'TXN-9003', ref: 'IPN-44109', type: 'collection', direction: 'incoming', orig_currency: 'SAR', orig_amount: 13846, fx_rate: 13.0, fx_date: '2026-11-06', amount_egp: 180000, method: 'instapay', account_id: 'FA-INSTAPAY', company_id: 'CMP-RAHMA', company_ar: 'شركة الرحمة للحج والعمرة', company_en: 'Al-Rahma Hajj & Umrah', customer_ar: 'محمود عبد الفتاح', customer_en: 'Mahmoud Abdel Fattah', employee_id: 'EMP-SLS-01', employee_ar: 'أحمد صبري', employee_en: 'Ahmed Sabry', booking_id: 'BKG-902', contract_id: 'CNT-502', program_ar: 'عمرة رجب العائلية', program_en: 'Rajab Family Umrah', status: 'verified', approval: 'approved', date: '2026-11-06', proof: 'IPN-44109', notes_ar: 'تحصيل بعملة الريال مع حفظ المعادل بالجنيه.', notes_en: 'Collected in SAR with EGP equivalent preserved.', corrected_from: null },
      { id: 'TXN-9004', ref: 'RCPT-3012', type: 'collection', direction: 'incoming', orig_currency: 'EGP', orig_amount: 90000, fx_rate: 1, fx_date: '2026-11-21', amount_egp: 90000, method: 'cash', account_id: 'FA-CASH-HQ', company_id: 'CMP-NOUR', company_ar: 'شركة النور للسياحة الدينية', company_en: 'Al-Nour Religious Travel', customer_ar: 'فاطمة الزهراء حسن', customer_en: 'Fatima Hassan', employee_id: 'EMP-SLS-02', employee_ar: 'سارة منصور', employee_en: 'Sara Mansour', booking_id: 'BKG-903', contract_id: 'CNT-503', program_ar: 'عمرة رمضان الاقتصادية', program_en: 'Ramadan Economy Umrah', status: 'unverified', approval: 'pending', date: '2026-11-21', proof: 'RCPT-3012', notes_ar: 'دفعة أولى نقدية بانتظار توثيق الخزينة.', notes_en: 'Cash deposit awaiting vault verification.', corrected_from: null },
      { id: 'TXN-9005', ref: 'REF-TRX-701', type: 'refund', direction: 'outgoing', orig_currency: 'EGP', orig_amount: 15000, fx_rate: 1, fx_date: '2026-11-12', amount_egp: 15000, method: 'bank_transfer', account_id: 'FA-BANK-CIB', company_id: 'CMP-MARWA', company_ar: 'شركة المروة للسياحة', company_en: 'Al-Marwa Travel', customer_ar: 'خالد عبد الرحمن', customer_en: 'Khalid Abdelrahman', employee_id: 'EMP-SLS-01', employee_ar: 'أحمد صبري', employee_en: 'Ahmed Sabry', booking_id: 'BKG-904', contract_id: 'CNT-504', program_ar: 'برنامج الحج الميسر', program_en: 'Economy Hajj Program', status: 'paid', approval: 'approved', date: '2026-11-12', proof: 'REF-TRX-701', notes_ar: 'رد جزئي للعميل بعد تعديل مواصفات الفندق.', notes_en: 'Partial refund after hotel spec modification.', corrected_from: null }
    ],
    installments: [
      { id: 'INS-01', booking_id: 'BKG-903', contract_id: 'CNT-503', customer_ar: 'فاطمة الزهراء حسن', customer_en: 'Fatima Hassan', total: 150000, paid: 90000, remaining: 60000, due_date: '2026-12-05', status: 'partial' },
      { id: 'INS-02', booking_id: 'BKG-905', contract_id: 'CNT-505', customer_ar: 'هشام السعيد', customer_en: 'Hisham El-Said', total: 95000, paid: 45000, remaining: 50000, due_date: '2026-11-25', status: 'overdue' }
    ],
    modifications: [
      { id: 'MOD-01', booking_id: 'BKG-904', company_ar: 'شركة المروة للسياحة', company_en: 'Al-Marwa Travel', customer_ar: 'خالد عبد الرحمن', customer_en: 'Khalid Abdelrahman', orig_prog_ar: 'حج فاخر', orig_prog_en: 'Luxury Hajj', final_prog_ar: 'الحج الميسر', final_prog_en: 'Economy Hajj', price_diff: -15000, miqat_comm_impact: -2100, sales_comm_impact: -600, reason_ar: 'تعديل البرنامج بناءً على طلب العميل', reason_en: 'Customer requested program downgrade' }
    ],
    commissions: [
      { id: 'PCOM-01', employee_id: 'EMP-SLS-02', employee_ar: 'سارة منصور', employee_en: 'Sara Mansour', booking_id: 'BKG-901', company_ar: 'شركة النور للسياحة الدينية', company_en: 'Al-Nour Religious Travel', amount: 9600, booking_completed: true, miqat_commission_received: true, company_balance_transferred: true, status: 'paid', date: '2026-11-18' },
      { id: 'PCOM-02', employee_id: 'EMP-SLS-01', employee_ar: 'أحمد صبري', employee_en: 'Ahmed Sabry', booking_id: 'BKG-902', company_ar: 'شركة الرحمة للحج والعمرة', company_en: 'Al-Rahma Hajj & Umrah', amount: 7200, booking_completed: true, miqat_commission_received: true, company_balance_transferred: false, status: 'not_eligible', date: '2026-11-28' },
      { id: 'PCOM-03', employee_id: 'EMP-SLS-01', employee_ar: 'أحمد صبري', employee_en: 'Ahmed Sabry', booking_id: 'BKG-904', company_ar: 'شركة المروة للسياحة', company_en: 'Al-Marwa Travel', amount: 8400, booking_completed: true, miqat_commission_received: true, company_balance_transferred: true, status: 'payout_eligible', date: '2026-11-29' }
    ],
    bonuses: [
      { id: 'BON-01', employee_id: 'ACC-EMP-1', employee_ar: 'محمود الشاذلي', employee_en: 'Mahmoud El-Shazly', dept_ar: 'الحسابات', dept_en: 'Accounts', type_ar: 'مكافأة أداء وانضباط', type_en: 'Performance Bonus', amount: 1500, reason_ar: 'إغلاق تسويات الربع الرابع بدقة عالية', reason_en: 'Accurate Q4 reconciliation closure', status: 'approved', paid: false, date: '2026-11-30' },
      { id: 'BON-02', employee_id: 'EMP-SLS-02', employee_ar: 'سارة منصور', employee_en: 'Sara Mansour', dept_ar: 'المبيعات', dept_en: 'Sales', type_ar: 'مكافأة تقديرية', type_en: 'Discretionary Bonus', amount: 2500, reason_ar: 'أعلى معدل رضا عملاء VIP', reason_en: 'Top VIP customer satisfaction', status: 'paid', paid: true, date: '2026-11-25' }
    ],
    disputes: [
      { id: 'DSP-01', company_ar: 'شركة الرحمة للحج والعمرة', company_en: 'Al-Rahma Hajj & Umrah', booking_id: 'BKG-902', amount: 54800, reason_ar: 'تأخر تأكيد استلام الدفعة الثانية من التحويل', reason_en: 'Delayed confirmation of second transfer tranche', owner_ar: 'نورهان طارق', owner_en: 'Nourhan Tarek', status: 'open', date: '2026-11-29' },
      { id: 'DSP-02', company_ar: 'شركة الصفوة لكبار الشخصيات', company_en: 'Al-Safwa VIP Tours', booking_id: 'BKG-905', amount: 10000, reason_ar: 'نزاع على خصم إلغاء برنامج VIP', reason_en: 'Dispute over VIP cancellation deduction', owner_ar: 'محمود الشاذلي', owner_en: 'Mahmoud El-Shazly', status: 'pending', date: '2026-11-26' }
    ],
    alerts: [],
    auditLogs: [
      { id: 'AUD-701', actor_ar: 'المشرف العام للنظام', actor_en: 'Super Admin', action_ar: 'اعتماد تحويل شركة النور ٢٠٤,٠٠٠ ج.م', action_en: 'Approved Al-Nour transfer 204,000 EGP', old_val: 'pending', new_val: 'completed', reason_ar: 'مطابقة إشعار البنك', reason_en: 'Bank wire matched', at: '2026-10-20T15:00:00.000Z', simulated: true }
    ]
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        // A saved state from before the backup rows were deleted still carries
        // a backups list; it is no longer part of the shape, so a state is
        // accepted on its transactions alone rather than thrown away.
        if (p && Array.isArray(p.transactions)) return p;
      }
    } catch (_) {}
    var d = clone(DEFAULT_DATA);
    save(d);
    return d;
  }

  function save(st) {
    st.lastUpdated = new Date().toISOString();
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(st)); } catch (_) {}
  }

  function addAudit(st, actorAr, actorEn, actAr, actEn, oldV, newV, rsnAr, rsnEn) {
    st.auditLogs.unshift({
      id: 'AUD-7' + String(st.auditLogs.length + 10),
      actor_ar: actorAr, actor_en: actorEn, action_ar: actAr, action_en: actEn,
      old_val: oldV || '-', new_val: newV || '-', reason_ar: rsnAr || '-', reason_en: rsnEn || '-',
      at: new Date().toISOString(), simulated: true
    });
  }

  function isCommissionEligible(c) {
    return !!(c.booking_completed && c.miqat_commission_received && c.company_balance_transferred);
  }

  function dayStr(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function shiftDays(n) {
    var d = new Date();
    d.setDate(d.getDate() + n);
    return dayStr(d);
  }

  // The period filter runs on the day the page is opened, not on a date frozen
  // into the file: a payment recorded this morning has to fall inside "today".
  function matchPeriod(dateStr, f) {
    if (!dateStr || !f.period || f.period === 'all') return true;
    var p = f.period;
    var today = shiftDays(0);
    if (p === 'specific_day' && f.specific_day) return dateStr === f.specific_day;
    if (p === 'today') return dateStr === today;
    if (p === 'yesterday') return dateStr === shiftDays(-1);
    if (p === 'week') return dateStr >= shiftDays(-7) && dateStr <= today;
    if (p === 'month') return dateStr >= shiftDays(-30) && dateStr <= today;
    if (p === 'quarter') return dateStr >= shiftDays(-90) && dateStr <= today;
    if (p === 'half_year') return dateStr >= shiftDays(-180) && dateStr <= today;
    if (p === 'year') return dateStr >= shiftDays(-365) && dateStr <= today;
    if (p === 'custom') {
      if (f.date_from && dateStr < f.date_from) return false;
      if (f.date_to && dateStr > f.date_to) return false;
    }
    return true;
  }

  function computeDashboard(filters) {
    var st = load();
    var f = filters || {};
    var txns = st.transactions.filter(function (t) {
      if (f.company_id && f.company_id !== 'all' && t.company_id !== f.company_id) return false;
      if (f.employee_id && f.employee_id !== 'all' && t.employee_id !== f.employee_id) return false;
      if (f.department && f.department !== 'all') {
        var isAccEmp = t.employee_id && t.employee_id.indexOf('ACC-') === 0;
        if (f.department === 'accounts' && !isAccEmp) return false;
        if (f.department === 'sales' && isAccEmp) return false;
      }
      if (f.customer && f.customer !== 'all' && t.customer_ar !== f.customer) return false;
      if (f.booking_id && f.booking_id !== 'all' && t.booking_id !== f.booking_id) return false;
      if (f.contract_id && f.contract_id !== 'all' && t.contract_id !== f.contract_id) return false;
      if (f.program && f.program !== 'all' && t.program_ar !== f.program) return false;
      if (f.method && f.method !== 'all' && t.method !== f.method) return false;
      if (f.type && f.type !== 'all' && t.type !== f.type) return false;
      if (f.direction && f.direction !== 'all' && t.direction !== f.direction) return false;
      if (f.currency && f.currency !== 'all' && t.orig_currency !== f.currency) return false;
      if (f.status && f.status !== 'all' && t.status !== f.status) return false;
      if (f.verification && f.verification !== 'all') {
        var ver = t.status === 'verified' || t.status === 'completed' ? 'verified' : 'unverified';
        if (ver !== f.verification) return false;
      }
      if (f.approval && f.approval !== 'all' && t.approval !== f.approval) return false;
      if (!matchPeriod(t.date, f)) return false;
      return true;
    });

    var incoming = txns.filter(function (t) { return t.direction === 'incoming'; }).reduce(function (s, t) { return s + t.amount_egp; }, 0);
    var outgoing = txns.filter(function (t) { return t.direction === 'outgoing'; }).reduce(function (s, t) { return s + t.amount_egp; }, 0);
    // Costs are the expenses the database holds for this period plus the
    // gateway fees actually charged on the filtered payments. An expense still
    // waiting for approval is not a cost yet, so it is counted separately and
    // said out loud on the card rather than folded into the total.
    var expenseRows = (st.expenses || []).filter(function (x) {
      if (f.company_id && f.company_id !== 'all') return false;
      if (x.status !== 'approved' && x.status !== 'paid') return false;
      return matchPeriod(x.date, f);
    });
    var pendingRows = (st.expenses || []).filter(function (x) {
      if (f.company_id && f.company_id !== 'all') return false;
      return x.status === 'pending_approval' && matchPeriod(x.date, f);
    });
    var byCategory = {};
    expenseRows.forEach(function (x) {
      var k = x.category || '—';
      byCategory[k] = (byCategory[k] || 0) + x.amount_egp;
    });
    var accountsBreakdown = Object.keys(byCategory).map(function (k, i) {
      return { id: 'exp_cat_' + i, name_ar: k, name_en: k, filtered_costs: byCategory[k], prev_costs: 0 };
    });
    var gatewayCosts = txns.reduce(function (s, t) { return s + (t.gateway_fee_egp || 0); }, 0);
    if (gatewayCosts) {
      accountsBreakdown.push({ id: 'gateway_fees', name_ar: 'رسوم بوابة الدفع', name_en: 'Gateway fees', filtered_costs: gatewayCosts, prev_costs: 0 });
    }
    var totalCosts = accountsBreakdown.reduce(function (s, a) { return s + a.filtered_costs; }, 0);
    var prevCosts = 0;
    var opProfit = incoming - outgoing - totalCosts;
    var grossMargin = incoming > 0 ? Math.round(((incoming - outgoing) / incoming) * 100) : 0;
    var opMargin = incoming > 0 ? Math.round((opProfit / incoming) * 100) : 0;

    return {
      txns: txns,
      incoming: incoming,
      outgoing: outgoing,
      totalCosts: totalCosts,
      prevCosts: prevCosts,
      expensesPending: pendingRows.length,
      expensesPendingAmount: pendingRows.reduce(function (s, x) { return s + x.amount_egp; }, 0),
      accountsBreakdown: accountsBreakdown,
      opProfit: opProfit,
      grossMargin: grossMargin,
      opMargin: opMargin,
      storagePct: Math.round((st.storageUsedMb / st.storageQuotaMb) * 100),
      unreadAlerts: st.alerts.filter(function (a) { return !a.read; }).length
    };
  }

  function computePeriodMetrics(spec) {
    var st = load();
    var from = spec.from || '2026-01-01';
    var to = spec.to || '2026-12-31';
    var txns = st.transactions.filter(function (t) { return t.date >= from && t.date <= to; });
    var rev = txns.filter(function (t) { return t.direction === 'incoming'; }).reduce(function (s, t) { return s + t.amount_egp; }, 0);
    var transfers = txns.filter(function (t) { return t.type === 'company_transfer'; }).reduce(function (s, t) { return s + t.amount_egp; }, 0);
    var refunds = txns.filter(function (t) { return t.type === 'refund'; }).reduce(function (s, t) { return s + t.amount_egp; }, 0);
    var comms = st.commissions.filter(function (c) { return c.date >= from && c.date <= to; }).reduce(function (s, c) { return s + c.amount; }, 0);
    var bonuses = st.bonuses.filter(function (b) { return b.date >= from && b.date <= to; }).reduce(function (s, b) { return s + b.amount; }, 0);
    var costs = transfers + refunds + comms + bonuses;
    var opProfit = rev - costs;
    var opMargin = rev > 0 ? Math.round((opProfit / rev) * 100) : 0;
    return {
      count: txns.length,
      revenue: rev,
      costs: costs,
      op_profit: opProfit,
      op_margin: opMargin,
      refunds: refunds,
      transfers: transfers,
      commissions: comms,
      bonuses: bonuses
    };
  }

  // ------------------------------------------------------------------
  // The payments area as the database holds it. Every list below is mapped
  // from /api/admin/payments/overview: payments, refunds and settlements as
  // transactions, the commission rows, the companies with their balances, the
  // expenses, and the ledger accounts. A value the tables do not carry stays
  // null so the page prints a dash instead of a number it made up.
  // ------------------------------------------------------------------
  function piastresToEgp(v) { return Math.round(Number(v || 0)) / 100; }
  function dayOf(iso) { return iso ? String(iso).slice(0, 10) : null; }

  function mapPaymentsOverview(data) {
    var en = false;
    var pay = ((data.transactions || {}).payments || []).map(function (p) {
      var verified = p.verification_status === 'verified';
      return {
        id: p.id,
        ref: p.reference || p.id,
        type: 'collection',
        direction: 'incoming',
        orig_currency: p.currency || 'EGP',
        orig_amount: piastresToEgp(p.amount_piastres),
        fx_rate: 1,
        fx_date: dayOf(p.paid_at || p.created_at),
        amount_egp: piastresToEgp(p.amount_piastres),
        gateway_fee_egp: null,
        method: p.method || null,
        account_id: null,
        company_id: p.company_id || null,
        company_ar: p.company_name_ar || null,
        company_en: p.company_name_en || null,
        customer_ar: p.payer_name || null,
        customer_en: p.payer_name || null,
        employee_id: null,
        employee_ar: null,
        employee_en: null,
        booking_id: p.booking_id || null,
        contract_id: null,
        program_ar: null,
        program_en: null,
        status: verified ? 'verified' : (p.status || 'pending'),
        approval: verified ? 'approved' : 'pending',
        date: dayOf(p.paid_at || p.created_at),
        proof: p.reference || null,
        notes_ar: null,
        notes_en: null,
        corrected_from: null
      };
    });

    var refunds = ((data.transactions || {}).refunds || []).map(function (r) {
      return {
        id: r.id,
        ref: r.reference || r.id,
        type: 'refund',
        direction: 'outgoing',
        orig_currency: r.currency || 'EGP',
        orig_amount: piastresToEgp(r.amount_piastres),
        fx_rate: 1,
        fx_date: dayOf(r.executed_at || r.created_at),
        amount_egp: piastresToEgp(r.amount_piastres),
        gateway_fee_egp: null,
        method: null,
        account_id: null,
        company_id: r.company_id || null,
        company_ar: r.company_name_ar || null,
        company_en: r.company_name_en || null,
        customer_ar: null,
        customer_en: null,
        employee_id: null,
        employee_ar: null,
        employee_en: null,
        booking_id: r.booking_id || null,
        contract_id: null,
        program_ar: null,
        program_en: null,
        status: r.status || 'pending',
        approval: r.status === 'approved' || r.status === 'paid' ? 'approved' : 'pending',
        date: dayOf(r.executed_at || r.created_at),
        proof: r.reference || null,
        notes_ar: r.reason || null,
        notes_en: r.reason || null,
        corrected_from: null
      };
    });

    var settlements = ((data.transactions || {}).settlements || []).map(function (x) {
      return {
        id: x.id,
        ref: x.reference || x.id,
        type: 'company_transfer',
        direction: 'outgoing',
        orig_currency: x.currency || 'EGP',
        orig_amount: piastresToEgp(x.amount_piastres),
        fx_rate: 1,
        fx_date: dayOf(x.executed_at || x.created_at),
        amount_egp: piastresToEgp(x.amount_piastres),
        gateway_fee_egp: null,
        method: null,
        account_id: null,
        company_id: x.company_id || null,
        company_ar: x.company_name_ar || null,
        company_en: x.company_name_en || null,
        customer_ar: x.customer_name || null,
        customer_en: x.customer_name || null,
        employee_id: null,
        employee_ar: null,
        employee_en: null,
        booking_id: x.booking_id || null,
        contract_id: null,
        program_ar: x.program_ar || null,
        program_en: x.program_en || null,
        status: x.status || 'pending',
        approval: x.status === 'executed' || x.status === 'confirmed' ? 'approved' : 'pending',
        date: dayOf(x.executed_at || x.created_at),
        proof: x.bank_reference || null,
        notes_ar: null,
        notes_en: null,
        corrected_from: null
      };
    });

    var commissions = (data.commissions || []).map(function (c) {
      return {
        id: c.booking_id,
        booking_id: c.booking_id,
        booking_reference: c.booking_reference || null,
        employee_id: c.sales_user_id || null,
        employee_ar: c.employee_name || null,
        employee_en: c.employee_name || null,
        company_ar: c.company_ar || null,
        company_en: c.company_en || null,
        amount: piastresToEgp(c.sales_commission_piastres),
        miqat_commission: piastresToEgp(c.company_commission_piastres),
        date: null,
        status: c.booking_status === 'completed' ? 'eligible' : 'accrued'
      };
    });

    var companies = (data.companies || []).map(function (c) {
      return {
        id: c.id,
        name_ar: c.name_ar,
        name_en: c.name_en || c.name_ar,
        city_ar: c.city_ar,
        city_en: c.city_en,
        status: c.status,
        customer_paid: piastresToEgp(c.customer_paid_piastres),
        payments_count: Number(c.payments_count || 0),
        expected_dues: piastresToEgp(c.expected_dues_piastres),
        miqat_comm_due: piastresToEgp(c.miqat_comm_due_piastres),
        transferred: piastresToEgp(c.transferred_piastres),
        refunds: piastresToEgp(c.refunds_piastres),
        disputes_count: Number(c.disputes_count || 0)
      };
    });

    var expenses = (data.expenses || []).map(function (e) {
      return {
        id: e.id,
        category: e.category || null,
        description: e.description || null,
        amount: piastresToEgp(e.amount_piastres),
        date: dayOf(e.spent_on),
        status: e.status === 'approved' || e.status === 'paid' ? 'approved' : 'pending'
      };
    });

    var accounts = (data.accounts || []).map(function (a) {
      return {
        id: a.code,
        code: a.code,
        name_ar: a.name_ar,
        name_en: a.name_en,
        kind: a.kind,
        balance: piastresToEgp(a.balance_piastres)
      };
    });

    return {
      transactions: pay.concat(refunds).concat(settlements).sort(function (a, b) {
        return String(b.date || '').localeCompare(String(a.date || ''));
      }),
      commissions: commissions,
      companies: companies,
      expenses: expenses,
      accounts: accounts,
      live: { transactions: true, commissions: true, companies: true, expenses: true, accounts: true }
    };
  }

  async function syncFromBackend() {
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return false;
    try {
      var data = await window.AdminWorkspace.apiFetch('/api/admin/payments/overview', { method: 'GET' });
      if (!data) return false;
      var payload = data.data !== undefined ? data.data : data;
      var mapped = mapPaymentsOverview(payload);
      var st = load();
      Object.keys(mapped).forEach(function (k) { st[k] = mapped[k]; });
      st.lastUpdated = new Date().toISOString();
      save(st);
      if (window.AdminWorkspace.refresh) window.AdminWorkspace.refresh();
      return true;
    } catch (err) {
      console.warn('[AdminPaymentsData] syncFromBackend:', err && err.message);
      return false;
    }
  }

  function getSavedFilters() {
    var st = load();
    return st.savedFilters || [
      { id: 'SF-VERIFIED', name_ar: 'المعاملات الموثقة فقط', name_en: 'Verified Only', filters: { verification: 'verified' } },
      { id: 'SF-BANK', name_ar: 'التحويلات البنكية', name_en: 'Bank Transfers', filters: { method: 'bank_transfer' } }
    ];
  }

  function saveFilterConfig(name, filtersObj) {
    var st = load();
    var list = getSavedFilters();
    list.push({ id: 'SF-' + Date.now().toString().slice(-4), name_ar: name, name_en: name, filters: clone(filtersObj) });
    st.savedFilters = list;
    save(st);
    return list;
  }

  function getDashboardPrefs() {
    var st = load();
    return st.dashboardPrefs || {
      activeLayout: 'التنفيذي الافتراضي',
      layouts: [
        { name: 'التنفيذي الافتراضي', hiddenKpis: [], hiddenComponents: [] },
        { name: 'التركيز على التدفقات والتكاليف', hiddenKpis: ['storage'], hiddenComponents: ['B'] }
      ]
    };
  }

  function saveDashboardPrefs(prefs) {
    var st = load();
    st.dashboardPrefs = prefs;
    save(st);
    return prefs;
  }

  function createCorrection(origId, newAmountEgp, reason, isSuperAdmin) {
    if (!isSuperAdmin) return { ok: false, error: 'SUPER_ADMIN_REQUIRED' };
    var st = load();
    var orig = st.transactions.find(function (t) { return t.id === origId; });
    if (!orig) return { ok: false };
    var corrId = 'TXN-COR-' + String(st.transactions.length + 10);
    st.transactions.unshift(Object.assign({}, orig, {
      id: corrId,
      ref: 'COR-' + orig.ref,
      type: 'correction',
      orig_amount: Number(newAmountEgp),
      amount_egp: Number(newAmountEgp),
      date: new Date().toISOString().slice(0, 10),
      notes_ar: 'تصحيح مرتبط بالسجل الأصلي ' + orig.id + ' — ' + reason,
      notes_en: 'Correction linked to original ' + orig.id + ' — ' + reason,
      corrected_from: orig.id
    }));
    addAudit(st, 'المشرف العام للنظام', 'Super Admin', 'إنشاء قيد تصحيحي ' + corrId + ' مرتبط بالأصل ' + orig.id, 'Created correction ' + corrId + ' linked to ' + orig.id, String(orig.amount_egp), String(newAmountEgp), reason, reason);
    save(st);
    return { ok: true, id: corrId };
  }



  function toggleAlertRead(id) {
    var st = load();
    var a = st.alerts.find(function (x) { return x.id === id; });
    if (a) { a.read = !a.read; save(st); }
  }

  function resolveDispute(id, isSuperAdmin) {
    if (!isSuperAdmin) return { ok: false, error: 'SUPER_ADMIN_REQUIRED' };
    var st = load();
    var d = st.disputes.find(function (x) { return x.id === id; });
    if (d) {
      d.status = 'resolved';
      addAudit(st, 'المشرف العام للنظام', 'Super Admin', 'إغلاق النزاع المالي ' + id, 'Resolved financial dispute ' + id, 'open', 'resolved', 'اعتماد المشرف العام', 'Super Admin approval');
      save(st);
    }
    return { ok: true };
  }

  // ------------------------------------------------------------------------
  // Reading the real money
  //
  // GET /api/admin/payments/overview returns the transactions (customer
  // payments, refunds, company settlements), the per-company money position,
  // the ledger accounts with their balances, the unpaid schedule rows, the
  // sales commission frozen on each booking and the refund disputes.
  // `state.live` records which lists are real. Bonuses, the correction archive
  // and the alert list have no table behind them and stay prototype. Backups are
  // not in this state at all: the backup cards read backup_runs.
  // ------------------------------------------------------------------------
  function egpFromPiastres(v) {
    return Math.round(Number(v) || 0) / 100;
  }

  var TX_STATUS = {
    paid: 'verified', partially_refunded: 'verified', refunded: 'verified',
    pending: 'unverified', initiated: 'unverified', failed: 'rejected', cancelled: 'rejected'
  };
  var TX_METHOD = {
    instapay: 'instapay', vodafone_cash: 'wallet', card: 'card', bank_transfer: 'bank_transfer',
    cash: 'cash', wallet: 'wallet'
  };

  async function syncFromBackend() {
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return false;
    try {
      var data = await window.AdminWorkspace.apiFetch('/api/admin/payments/overview', { method: 'GET' });
      if (!data || !data.success || !data.transactions) return false;

      var st = load();
      var pay = (data.transactions.payments || []);
      var refs = (data.transactions.refunds || []);
      var sets = (data.transactions.settlements || []);

      var rows = [];
      pay.forEach(function (p) {
        rows.push({
          id: p.id,
          ref: p.reference,
          type: 'collection',
          direction: 'incoming',
          orig_currency: p.currency || 'EGP',
          orig_amount: egpFromPiastres(p.amount_piastres),
          fx_rate: 1,
          fx_date: (p.paid_at || p.created_at || '').slice(0, 10),
          amount_egp: egpFromPiastres(p.amount_piastres),
          gateway_fee_egp: egpFromPiastres(p.gateway_fee_piastres),
          fee_charged_to: p.fee_charged_to || 'customer',
          method: TX_METHOD[p.method] || p.method,
          account_id: null,
          company_id: p.company_id || null,
          company_ar: p.company_name_ar || '—',
          company_en: p.company_name_en || '—',
          customer_ar: p.payer_name || '—',
          customer_en: p.payer_name || '—',
          employee_id: null,
          employee_ar: null,
          employee_en: null,
          booking_id: p.booking_id,
          booking_reference: p.booking_reference || null,
          contract_id: null,
          program_ar: null,
          program_en: null,
          status: TX_STATUS[p.status] || p.status,
          db_status: p.status,
          approval: p.status === 'paid' ? 'approved' : 'pending',
          date: (p.paid_at || p.created_at || '').slice(0, 10),
          proof: p.external_reference || null,
          notes_ar: null,
          notes_en: null,
          corrected_from: null
        });
      });
      refs.forEach(function (r) {
        rows.push({
          id: r.id,
          ref: r.reference,
          type: 'refund',
          direction: 'outgoing',
          orig_currency: r.currency || 'EGP',
          orig_amount: egpFromPiastres(r.amount_piastres),
          fx_rate: 1,
          fx_date: (r.executed_at || r.created_at || '').slice(0, 10),
          amount_egp: egpFromPiastres(r.amount_piastres),
          method: 'bank_transfer',
          account_id: null,
          company_id: r.company_id || null,
          company_ar: r.company_name_ar || '—',
          company_en: r.company_name_en || '—',
          customer_ar: null,
          customer_en: null,
          employee_id: null,
          employee_ar: null,
          employee_en: null,
          booking_id: r.booking_id,
          booking_reference: r.booking_reference || null,
          contract_id: null,
          program_ar: null,
          program_en: null,
          status: r.status === 'paid' ? 'paid' : (r.status === 'rejected' ? 'rejected' : 'pending'),
          db_status: r.status,
          approval: r.status === 'requested' ? 'pending' : (r.status === 'rejected' ? 'rejected' : 'approved'),
          date: (r.executed_at || r.created_at || '').slice(0, 10),
          proof: r.transfer_reference || null,
          notes_ar: r.reason || null,
          notes_en: r.reason || null,
          corrected_from: null
        });
      });
      sets.forEach(function (s) {
        rows.push({
          id: s.id,
          ref: s.reference,
          type: 'company_transfer',
          direction: 'outgoing',
          orig_currency: s.currency || 'EGP',
          orig_amount: egpFromPiastres(s.amount_piastres),
          fx_rate: 1,
          fx_date: (s.executed_at || s.created_at || '').slice(0, 10),
          amount_egp: egpFromPiastres(s.amount_piastres),
          method: 'bank_transfer',
          account_id: null,
          company_id: s.company_id || null,
          company_ar: s.company_name_ar || '—',
          company_en: s.company_name_en || '—',
          customer_ar: null,
          customer_en: null,
          employee_id: null,
          employee_ar: null,
          employee_en: null,
          booking_id: s.booking_id,
          booking_reference: s.booking_reference || null,
          contract_id: null,
          program_ar: null,
          program_en: null,
          status: s.status === 'executed' || s.status === 'confirmed' ? 'completed' : (s.status === 'cancelled' ? 'rejected' : 'pending'),
          db_status: s.status,
          approval: s.status === 'prepared' ? 'pending' : 'approved',
          date: (s.executed_at || s.created_at || '').slice(0, 10),
          proof: s.bank_reference || null,
          notes_ar: s.notes || null,
          notes_en: s.notes || null,
          corrected_from: null
        });
      });

      // One fallback for every name printed in a row: a page stamped as real
      // data must never print "null".
      var NAME_FIELDS = ['company_ar', 'company_en', 'customer_ar', 'customer_en',
                         'employee_ar', 'employee_en', 'program_ar', 'program_en'];
      rows.forEach(function (row) {
        NAME_FIELDS.forEach(function (f) {
          if (row[f] === null || row[f] === undefined || row[f] === '') row[f] = '—';
        });
      });
      st.transactions = rows;
      st.companies = (data.companies || []).map(function (c) {
        return {
          id: c.id, name_ar: c.name_ar, name_en: c.name_en, city_ar: c.city_ar, city_en: c.city_en,
          status: c.status,
          customer_paid: egpFromPiastres(c.customer_paid_piastres),
          payments_count: c.payments_count,
          expected_dues: egpFromPiastres(c.expected_dues_piastres),
          transferred: egpFromPiastres(c.transferred_piastres),
          miqat_comm_due: egpFromPiastres(c.miqat_comm_due_piastres),
          refunds: egpFromPiastres(c.refunds_piastres),
          disputes_count: c.disputes_count,
          miqat_comm_received: 0
        };
      });
      st.expenses = (data.expenses || []).map(function (x) {
        return {
          id: x.id, category: x.category, description: x.description || null,
          amount_egp: egpFromPiastres(x.amount_piastres),
          amount_piastres: x.amount_piastres,
          date: x.spent_on, status: x.status, db_status: x.status
        };
      });
      st.accounts = (data.accounts || []).map(function (a) {
        return {
          id: a.code, code: a.code, name_ar: a.name_ar, name_en: a.name_en || a.name_ar,
          type: a.kind, balance: egpFromPiastres(a.balance_piastres), costs_period: 0, prev_costs: 0
        };
      });
      st.installments = (data.installments || []).map(function (i) {
        return {
          id: i.id, booking_id: i.booking_id, booking_reference: i.booking_reference,
          customer_ar: i.customer_ar, customer_en: i.customer_en || i.customer_ar,
          total: egpFromPiastres(i.amount_piastres), paid: egpFromPiastres(i.paid_piastres),
          remaining: egpFromPiastres(i.amount_piastres - i.paid_piastres),
          due_date: i.due_date, status: i.status
        };
      });
      st.commissions = (data.commissions || []).map(function (c) {
        return {
          id: 'PCOM-' + c.booking_id,
          employee_id: c.sales_user_id || null,
          employee_ar: c.employee_name || null,
          employee_en: c.employee_name || null,
          booking_id: c.booking_id,
          booking_reference: c.booking_reference,
          booking_status: c.booking_status,
          company_ar: c.company_ar, company_en: c.company_en,
          amount: egpFromPiastres(c.sales_commission_piastres),
          miqat_commission: egpFromPiastres(c.company_commission_piastres),
          booking_completed: c.booking_status === 'completed',
          miqat_commission_received: false,
          company_balance_transferred: false,
          status: 'not_eligible',
          date: null
        };
      });
      st.disputes = (data.disputes || []).map(function (d) {
        return {
          id: d.id, refund_id: d.refund_id, refund_reference: d.refund_reference,
          booking_id: d.booking_reference,
          amount: egpFromPiastres(d.amount_piastres),
          reason_ar: d.reason, reason_en: d.reason,
          resolution_ar: d.resolution || null, resolution_en: d.resolution || null,
          status: d.status, date: (d.opened_at || '').slice(0, 10),
          owner_ar: null, owner_en: null
        };
      });

      if (window.AdminWorkspace && window.AdminWorkspace.dashRows) {
        Object.keys(st).forEach(function (k) {
          if (Array.isArray(st[k])) window.AdminWorkspace.dashRows(st[k]);
        });
      }
      st.live = {
        companies: true, accounts: true, transactions: true, installments: true,
        commissions: true, disputes: true, expenses: true
      };
      save(st);
      if (window.AdminWorkspace.refresh) window.AdminWorkspace.refresh();
      return true;
    } catch (err) {
      console.warn('[AdminPaymentsData] syncFromBackend fallback:', err && err.message);
      return false;
    }
  }

  window.AdminPaymentsData = {
    syncFromBackend: syncFromBackend,
    getState: load,
    resetState: function () { var d = clone(DEFAULT_DATA); save(d); return d; },
    isCommissionEligible: isCommissionEligible,
    computeDashboard: computeDashboard,
    computePeriodMetrics: computePeriodMetrics,
    syncFromBackend: syncFromBackend,
    mapPaymentsOverview: mapPaymentsOverview,
    getSavedFilters: getSavedFilters,
    saveFilterConfig: saveFilterConfig,
    getDashboardPrefs: getDashboardPrefs,
    saveDashboardPrefs: saveDashboardPrefs,
    createCorrection: createCorrection,
    toggleAlertRead: toggleAlertRead,
    resolveDispute: resolveDispute
  };

  // Read the database as soon as the page is ready; the shell redraws on refresh.
  function bootSync() { try { syncFromBackend(); } catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootSync);
  else bootSync();
})();
