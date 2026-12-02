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
    backups: [
      { id: 'BKP-20261202-01', ref: 'MIQ-BKP-1202-AM', scope: 'comprehensive', scope_ar: 'بيانات منصة ميقات الشاملة (محاكاة)', scope_en: 'Comprehensive Miqat Prototype Data', mode: 'auto_12h', size_mb: 412, status: 'success', integrity: 'verified', by_ar: 'الجدولة التلقائية (كل ١٢ ساعة)', by_en: 'Auto Schedule (12h)', at: '2026-12-02T06:00:00.000Z' },
      { id: 'BKP-20261201-02', ref: 'MIQ-BKP-1201-PRE', scope: 'financial', scope_ar: 'البيانات المالية فقط (محاكاة)', scope_en: 'Financial Data Only', mode: 'pre_deploy', size_mb: 184, status: 'success', integrity: 'verified', by_ar: 'المشرف العام للنظام', by_en: 'Super Admin', at: '2026-12-01T18:10:00.000Z' },
      { id: 'BKP-20261130-03', ref: 'MIQ-BKP-1130-ERR', scope: 'page7', scope_ar: 'بيانات الصفحة السابعة فقط', scope_en: 'Page 7 Only', mode: 'manual', size_mb: 0, status: 'failed', integrity: 'unverified', by_ar: 'المشرف العام للنظام', by_en: 'Super Admin', at: '2026-11-30T22:00:00.000Z' }
    ],
    alerts: [
      { id: 'ALT-01', priority: 'high', title_ar: 'تجاوز سعة تخزين النسخ الاحتياطي ٧٠٪', title_en: 'Backup Storage Exceeded 70% Threshold', entity: 'BKP-STORAGE', owner_ar: 'المشرف العام للنظام', owner_en: 'Super Admin', href: 'admin-payments-backup.html', read: false, date: '2026-12-02' },
      { id: 'ALT-02', priority: 'high', title_ar: 'دفعة نقدية غير موثقة (٩٠,٠٠٠ ج.م)', title_en: 'Unverified Cash Receipt (90,000 EGP)', entity: 'TXN-9004', owner_ar: 'محمود الشاذلي', owner_en: 'Mahmoud El-Shazly', href: 'admin-payments-transaction.html?id=TXN-9004', read: false, date: '2026-11-21' },
      { id: 'ALT-03', priority: 'medium', title_ar: 'عمولة مبيعات مستحقة للصرف (أحمد صبري)', title_en: 'Sales Commission Payout-Eligible (Ahmed Sabry)', entity: 'PCOM-03', owner_ar: 'سارة منصور', owner_en: 'Sara Mansour', href: 'admin-payments-commissions.html', read: false, date: '2026-11-29' },
      { id: 'ALT-04', priority: 'medium', title_ar: 'مكافأة معتمدة غير مصروفة (محمود الشاذلي)', title_en: 'Approved Unpaid Bonus (Mahmoud El-Shazly)', entity: 'BON-01', owner_ar: 'المشرف العام للنظام', owner_en: 'Super Admin', href: 'admin-payments-bonuses.html', read: true, date: '2026-11-30' }
    ],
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
        if (p && Array.isArray(p.transactions) && Array.isArray(p.backups)) return p;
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

  function matchPeriod(dateStr, f) {
    if (!dateStr || !f.period || f.period === 'all') return true;
    var p = f.period;
    if (p === 'specific_day' && f.specific_day) return dateStr === f.specific_day;
    if (p === 'today') return dateStr === '2026-12-02';
    if (p === 'yesterday') return dateStr === '2026-12-01';
    if (p === 'week') return dateStr >= '2026-11-25' && dateStr <= '2026-12-02';
    if (p === 'month') return dateStr >= '2026-11-01' && dateStr <= '2026-11-30';
    if (p === 'quarter') return dateStr >= '2026-10-01' && dateStr <= '2026-12-31';
    if (p === 'half_year') return dateStr >= '2026-07-01' && dateStr <= '2026-12-31';
    if (p === 'year') return dateStr >= '2026-01-01' && dateStr <= '2026-12-31';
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
    var ratio = st.transactions.length ? (txns.length / st.transactions.length) : 1;
    var accountsBreakdown = st.accounts.map(function (a) {
      var scaled = Math.round(a.costs_period * (txns.length ? Math.max(0.25, ratio) : 0));
      return Object.assign({}, a, { filtered_costs: scaled });
    });
    var totalCosts = accountsBreakdown.reduce(function (s, a) { return s + a.filtered_costs; }, 0);
    var prevCosts = st.accounts.reduce(function (s, a) { return s + a.prev_costs; }, 0);
    var opProfit = incoming - outgoing - totalCosts;
    var grossMargin = incoming > 0 ? Math.round(((incoming - outgoing) / incoming) * 100) : 0;
    var opMargin = incoming > 0 ? Math.round((opProfit / incoming) * 100) : 0;

    return {
      txns: txns,
      incoming: incoming,
      outgoing: outgoing,
      totalCosts: totalCosts,
      prevCosts: prevCosts,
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

  function runBackup(scope, mode) {
    var st = load();
    var scopeMap = {
      page7: { ar: 'بيانات الصفحة السابعة فقط (محاكاة)', en: 'Page 7 Data Only (Simulated)', mb: 64 },
      financial: { ar: 'البيانات المالية فقط (محاكاة)', en: 'Financial Data Only (Simulated)', mb: 185 },
      comprehensive: { ar: 'بيانات منصة ميقات الشاملة (محاكاة)', en: 'Comprehensive Miqat Data (Simulated)', mb: 410 }
    };
    var m = scopeMap[scope] || scopeMap.financial;
    var id = 'BKP-' + Date.now().toString().slice(-6);
    st.backups.unshift({
      id: id, ref: 'MIQ-BKP-' + id.slice(-4),
      scope: scope, scope_ar: m.ar, scope_en: m.en,
      mode: mode || 'manual', size_mb: m.mb, status: 'success', integrity: 'verified',
      by_ar: 'المشرف العام للنظام', by_en: 'Super Admin', at: new Date().toISOString()
    });
    st.storageUsedMb = Math.min(st.storageQuotaMb, st.storageUsedMb + m.mb);
    addAudit(st, 'المشرف العام للنظام', 'Super Admin', 'تنفيذ نسخة احتياطية محاكاة ' + id, 'Executed simulated backup ' + id, '-', id, m.ar, m.en);
    save(st);
    return { ok: true, id: id };
  }

  function simulateRestore(backupId, isSuperAdmin) {
    if (!isSuperAdmin) return { ok: false, error: 'SUPER_ADMIN_REQUIRED' };
    var st = load();
    addAudit(st, 'المشرف العام للنظام', 'Super Admin', 'محاكاة استعادة النسخة ' + backupId + ' (لا يغير قاعدة بيانات فعلية)', 'Simulated restore of ' + backupId + ' (prototype simulation)', '-', backupId, 'استعادة محاكاة', 'Simulated restore');
    save(st);
    return { ok: true };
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

  window.AdminPaymentsData = {
    getState: load,
    resetState: function () { var d = clone(DEFAULT_DATA); save(d); return d; },
    isCommissionEligible: isCommissionEligible,
    computeDashboard: computeDashboard,
    computePeriodMetrics: computePeriodMetrics,
    getSavedFilters: getSavedFilters,
    saveFilterConfig: saveFilterConfig,
    getDashboardPrefs: getDashboardPrefs,
    saveDashboardPrefs: saveDashboardPrefs,
    createCorrection: createCorrection,
    runBackup: runBackup,
    simulateRestore: simulateRestore,
    toggleAlertRead: toggleAlertRead,
    resolveDispute: resolveDispute
  };
})();
