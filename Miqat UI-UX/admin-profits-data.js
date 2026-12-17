/* ==========================================================================
   Miqat Admin Workspace — Page 6: My Profits Connected Financial Data Engine
   NOTE: Interconnected simulated/prototype data persisted in localStorage.
   Enforces: 3-condition Sales payout eligibility, 4x5000 Accounts fixed salary,
   zero Accounts commission, historical rule versions, and Super Admin approvals.
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'miqat_adm_prf_state_v1';

  var DEFAULT_DATA = {
    lastUpdated: '2026-12-01T20:00:00.000Z',
    recognitionPolicy: 'completed_and_verified',
    accountsCompConfig: {
      headcount: 4,
      fixed_salary_egp: 5000,
      total_monthly_fixed: 20000,
      commission_allowed: false,
      effective_from: '2026-01-01',
      version: 'COMP-V2026.1'
    },
    financialAccounts: [
      { id: 'FA-BANK-CIB', name_ar: 'الحساب البنكي الرئيسي (CIB)', name_en: 'Primary Bank Account (CIB)', type: 'bank', balance: 685000, currency: 'EGP' },
      { id: 'FA-CASH-HQ', name_ar: 'الخزينة النقدية — المقر الرئيسي', name_en: 'HQ Cash Vault', type: 'cash', balance: 142000, currency: 'EGP' },
      { id: 'FA-INSTAPAY', name_ar: 'حساب إنستا باي التجاري', name_en: 'InstaPay Business Account', type: 'instapay', balance: 94500, currency: 'EGP' },
      { id: 'FA-WALLET', name_ar: 'محفظة إلكترونية (فودافون كاش)', name_en: 'E-Wallet (Vodafone Cash)', type: 'ewallet', balance: 38500, currency: 'EGP' }
    ],
    contracts: [
      { id: 'CNT-501', booking_id: 'BKG-901', customer_ar: 'طارق العتيبي', customer_en: 'Tariq Al-Otaibi', company_id: 'CMP-NOUR', company_ar: 'شركة النور للسياحة الدينية', company_en: 'Al-Nour Religious Travel', program_ar: 'عمرة النخبة ٥ نجوم', program_en: 'VIP 5-Star Umrah', offer_ar: 'عرض شعبان المبكر', offer_en: 'Early Shaban Offer', employee_id: 'EMP-SLS-02', employee_ar: 'سارة منصور', employee_en: 'Sara Mansour', signed_value: 240000, collected_amount: 240000, miqat_commission: 36000, miqat_commission_received: true, company_dues: 204000, company_transferred: 204000, sales_commission: 9600, expenses: 1200, refunds: 0, adjustments: 0, execution_status: 'completed', closure_status: 'closed', signed_at: '2026-10-12' },
      { id: 'CNT-502', booking_id: 'BKG-902', customer_ar: 'محمود عبد الفتاح', customer_en: 'Mahmoud Abdel Fattah', company_id: 'CMP-RAHMA', company_ar: 'شركة الرحمة للحج والعمرة', company_en: 'Al-Rahma Hajj & Umrah', program_ar: 'عمرة رجب العائلية', program_en: 'Rajab Family Umrah', offer_ar: 'باقة العائلة ٣+١', offer_en: 'Family 3+1 Offer', employee_id: 'EMP-SLS-01', employee_ar: 'أحمد صبري', employee_en: 'Ahmed Sabry', signed_value: 180000, collected_amount: 180000, miqat_commission: 25200, miqat_commission_received: true, company_dues: 154800, company_transferred: 100000, sales_commission: 7200, expenses: 800, refunds: 0, adjustments: 0, execution_status: 'completed', closure_status: 'open', signed_at: '2026-11-04' },
      { id: 'CNT-503', booking_id: 'BKG-903', customer_ar: 'فاطمة الزهراء حسن', customer_en: 'Fatima Hassan', company_id: 'CMP-NOUR', company_ar: 'شركة النور للسياحة الدينية', company_en: 'Al-Nour Religious Travel', program_ar: 'عمرة رمضان الاقتصادية', program_en: 'Ramadan Economy Umrah', offer_ar: 'خصم الحجز المبكر', offer_en: 'Early Bird Discount', employee_id: 'EMP-SLS-02', employee_ar: 'سارة منصور', employee_en: 'Sara Mansour', signed_value: 150000, collected_amount: 90000, miqat_commission: 21000, miqat_commission_received: false, company_dues: 129000, company_transferred: 0, sales_commission: 6000, expenses: 500, refunds: 0, adjustments: 0, execution_status: 'confirmed', closure_status: 'open', signed_at: '2026-11-20' },
      { id: 'CNT-504', booking_id: 'BKG-904', customer_ar: 'خالد عبد الرحمن', customer_en: 'Khalid Abdelrahman', company_id: 'CMP-MARWA', company_ar: 'شركة المروة للسياحة', company_en: 'Al-Marwa Travel', program_ar: 'برنامج الحج الميسر', program_en: 'Economy Hajj Program', offer_ar: 'عرض المجموعات', offer_en: 'Group Offer', employee_id: 'EMP-SLS-01', employee_ar: 'أحمد صبري', employee_en: 'Ahmed Sabry', signed_value: 210000, collected_amount: 210000, miqat_commission: 29400, miqat_commission_received: true, company_dues: 180600, company_transferred: 180600, sales_commission: 8400, expenses: 900, refunds: 15000, adjustments: -2000, execution_status: 'completed', closure_status: 'closed', signed_at: '2026-10-25' }
    ],
    revenues: [
      { id: 'REV-1001', contract_id: 'CNT-501', booking_id: 'BKG-901', customer_ar: 'طارق العتيبي', customer_en: 'Tariq Al-Otaibi', company_ar: 'شركة النور للسياحة الدينية', company_en: 'Al-Nour Religious Travel', program_ar: 'عمرة النخبة ٥ نجوم', program_en: 'VIP 5-Star Umrah', employee_ar: 'سارة منصور', employee_en: 'Sara Mansour', method: 'bank_transfer', account_id: 'FA-BANK-CIB', amount: 240000, received_at: '2026-10-15T11:30:00.000Z', status: 'verified', proof: 'TRX-CIB-8841' },
      { id: 'REV-1002', contract_id: 'CNT-502', booking_id: 'BKG-902', customer_ar: 'محمود عبد الفتاح', customer_en: 'Mahmoud Abdel Fattah', company_ar: 'شركة الرحمة للحج والعمرة', company_en: 'Al-Rahma Hajj & Umrah', program_ar: 'عمرة رجب العائلية', program_en: 'Rajab Family Umrah', employee_ar: 'أحمد صبري', employee_en: 'Ahmed Sabry', method: 'instapay', account_id: 'FA-INSTAPAY', amount: 180000, received_at: '2026-11-06T14:10:00.000Z', status: 'verified', proof: 'IPN-44109' },
      { id: 'REV-1003', contract_id: 'CNT-503', booking_id: 'BKG-903', customer_ar: 'فاطمة الزهراء حسن', customer_en: 'Fatima Hassan', company_ar: 'شركة النور للسياحة الدينية', company_en: 'Al-Nour Religious Travel', program_ar: 'عمرة رمضان الاقتصادية', program_en: 'Ramadan Economy Umrah', employee_ar: 'سارة منصور', employee_en: 'Sara Mansour', method: 'cash', account_id: 'FA-CASH-HQ', amount: 90000, received_at: '2026-11-21T10:00:00.000Z', status: 'pending', proof: 'RCPT-3012' },
      { id: 'REV-1004', contract_id: 'CNT-504', booking_id: 'BKG-904', customer_ar: 'خالد عبد الرحمن', customer_en: 'Khalid Abdelrahman', company_ar: 'شركة المروة للسياحة', company_en: 'Al-Marwa Travel', program_ar: 'برنامج الحج الميسر', program_en: 'Economy Hajj Program', employee_ar: 'أحمد صبري', employee_en: 'Ahmed Sabry', method: 'ewallet', account_id: 'FA-WALLET', amount: 210000, received_at: '2026-10-27T16:20:00.000Z', status: 'verified', proof: 'VFC-99201' }
    ],
    ruleVersions: [
      { id: 'RV-2026-Q3', name_ar: 'لائحة العمولات القياسية Q3', name_en: 'Standard Commission Rule Q3', scope_ar: 'جميع الشركات — برامج العمرة', scope_en: 'All Companies — Umrah', miqat_pct: 14, sales_pct: 4, effective_from: '2026-07-01', effective_to: '2026-09-30', status: 'archived' },
      { id: 'RV-2026-Q4', name_ar: 'لائحة العمولات النشطة Q4', name_en: 'Active Commission Rule Q4', scope_ar: 'شركة النور والرحمة — باقات 5 نجوم', scope_en: 'Al-Nour & Al-Rahma — 5-Star', miqat_pct: 15, sales_pct: 4, effective_from: '2026-10-01', effective_to: null, status: 'active' }
    ],
    commissions: [
      { id: 'COM-301', contract_id: 'CNT-501', booking_id: 'BKG-901', employee_id: 'EMP-SLS-02', employee_ar: 'سارة منصور', employee_en: 'Sara Mansour', source_ar: 'حملة رقمية + إحالة', source_en: 'Digital Campaign + Referral', closing_ar: 'سارة منصور (٨٠٪) + مساعد (٢٠٪)', closing_en: 'Sara Mansour (80%) + Assistant (20%)', rule_version: 'RV-2026-Q4', basis_ar: '٤٪ من قيمة العقد المحصل', basis_en: '4% of collected contract', miqat_comm: 36000, sales_comm: 9600, booking_completed: true, miqat_commission_received: true, company_balance_transferred: true, state: 'paid' },
      { id: 'COM-302', contract_id: 'CNT-502', booking_id: 'BKG-902', employee_id: 'EMP-SLS-01', employee_ar: 'أحمد صبري', employee_en: 'Ahmed Sabry', source_ar: 'استفسار مباشر', source_en: 'Direct Inquiry', closing_ar: 'أحمد صبري (١٠٠٪)', closing_en: 'Ahmed Sabry (100%)', rule_version: 'RV-2026-Q4', basis_ar: '٤٪ من قيمة العقد', basis_en: '4% of contract value', miqat_comm: 25200, sales_comm: 7200, booking_completed: true, miqat_commission_received: true, company_balance_transferred: false, state: 'not_eligible' },
      { id: 'COM-303', contract_id: 'CNT-503', booking_id: 'BKG-903', employee_id: 'EMP-SLS-02', employee_ar: 'سارة منصور', employee_en: 'Sara Mansour', source_ar: 'عميل متكرر', source_en: 'Repeat Customer', closing_ar: 'سارة منصور (١٠٠٪)', closing_en: 'Sara Mansour (100%)', rule_version: 'RV-2026-Q4', basis_ar: '٤٪ متوقعة عند الاكتمال', basis_en: '4% expected on completion', miqat_comm: 21000, sales_comm: 6000, booking_completed: false, miqat_commission_received: false, company_balance_transferred: false, state: 'earned' },
      { id: 'COM-304', contract_id: 'CNT-504', booking_id: 'BKG-904', employee_id: 'EMP-SLS-01', employee_ar: 'أحمد صبري', employee_en: 'Ahmed Sabry', source_ar: 'إحالة شريك', source_en: 'Partner Referral', closing_ar: 'أحمد صبري (١٠٠٪)', closing_en: 'Ahmed Sabry (100%)', rule_version: 'RV-2026-Q4', basis_ar: '٤٪ من صافي العقد', basis_en: '4% of net contract', miqat_comm: 29400, sales_comm: 8400, booking_completed: true, miqat_commission_received: true, company_balance_transferred: true, state: 'payout_eligible' }
    ],
    accountsStaff: [
      { id: 'ACC-EMP-1', name_ar: 'محمود الشاذلي', name_en: 'Mahmoud El-Shazly', month: '2026-11', fixed_salary: 5000, commission: 0, bonus: 1000, method: 'bank_transfer', status: 'paid', paid_at: '2026-11-30', proof: 'SAL-1101' },
      { id: 'ACC-EMP-2', name_ar: 'نورهان طارق', name_en: 'Nourhan Tarek', month: '2026-11', fixed_salary: 5000, commission: 0, bonus: 0, method: 'bank_transfer', status: 'paid', paid_at: '2026-11-30', proof: 'SAL-1102' },
      { id: 'ACC-EMP-3', name_ar: 'كريم عبد العزيز', name_en: 'Karim Abdelaziz', month: '2026-11', fixed_salary: 5000, commission: 0, bonus: 500, method: 'instapay', status: 'pending', paid_at: null, proof: null },
      { id: 'ACC-EMP-4', name_ar: 'ياسمين فؤاد', name_en: 'Yasmine Fouad', month: '2026-11', fixed_salary: 5000, commission: 0, bonus: 0, method: 'bank_transfer', status: 'paid', paid_at: '2026-11-30', proof: 'SAL-1104' }
    ],
    payouts: [
      { id: 'PAY-401', employee_ar: 'سارة منصور', employee_en: 'Sara Mansour', dept_ar: 'المبيعات', dept_en: 'Sales', type: 'sales_commission', ref_id: 'COM-301', amount: 9600, remaining: 0, method: 'bank_transfer', account_id: 'FA-BANK-CIB', prepared_by: 'ADM-2', approved_by: 'ADM-1', status: 'paid', date: '2026-11-18', proof: 'TRX-PAY-401' },
      { id: 'PAY-402', employee_ar: 'أحمد صبري', employee_en: 'Ahmed Sabry', dept_ar: 'المبيعات', dept_en: 'Sales', type: 'sales_commission', ref_id: 'COM-304', amount: 8400, remaining: 8400, method: 'bank_transfer', account_id: 'FA-BANK-CIB', prepared_by: 'ADM-2', approved_by: null, status: 'awaiting_approval', date: '2026-12-01', proof: 'REQ-PAY-402' },
      { id: 'PAY-403', employee_ar: 'محمود الشاذلي', employee_en: 'Mahmoud El-Shazly', dept_ar: 'الحسابات', dept_en: 'Accounts', type: 'employee_bonus', ref_id: 'ACC-EMP-1', amount: 1000, remaining: 0, method: 'instapay', account_id: 'FA-INSTAPAY', prepared_by: 'ADM-2', approved_by: 'ADM-1', status: 'paid', date: '2026-11-30', proof: 'IPN-BON-403' }
    ],
    settlements: [
      { id: 'SET-601', company_ar: 'شركة النور للسياحة الدينية', company_en: 'Al-Nour Religious Travel', customer_ar: 'طارق العتيبي', customer_en: 'Tariq Al-Otaibi', booking_id: 'BKG-901', program_ar: 'عمرة النخبة ٥ نجوم', program_en: 'VIP 5-Star Umrah', miqat_emp_ar: 'محمود الشاذلي', miqat_emp_en: 'Mahmoud El-Shazly', company_rep_ar: 'خالد الغامدي', company_rep_en: 'Khalid Al-Ghamdi', expected_amount: 204000, transferred_amount: 204000, company_confirmed_amount: 204000, account_id: 'FA-BANK-CIB', method: 'bank_transfer', prepared_by: 'ACC-EMP-1', reviewed_by: 'ADM-2', approved_by: 'ADM-1', status: 'completed', date: '2026-10-20', proof: 'WIRE-601' },
      { id: 'SET-602', company_ar: 'شركة الرحمة للحج والعمرة', company_en: 'Al-Rahma Hajj & Umrah', customer_ar: 'محمود عبد الفتاح', customer_en: 'Mahmoud Abdel Fattah', booking_id: 'BKG-902', program_ar: 'عمرة رجب العائلية', program_en: 'Rajab Family Umrah', miqat_emp_ar: 'نورهان طارق', miqat_emp_en: 'Nourhan Tarek', company_rep_ar: 'منى الدسوقي', company_rep_en: 'Mona El-Desouky', expected_amount: 154800, transferred_amount: 100000, company_confirmed_amount: 100000, account_id: 'FA-BANK-CIB', method: 'bank_transfer', prepared_by: 'ACC-EMP-2', reviewed_by: 'ADM-2', approved_by: null, status: 'awaiting_approval', date: '2026-11-28', proof: 'WIRE-602-PART' }
    ],
    refunds: [
      { id: 'REF-701', customer_ar: 'خالد عبد الرحمن', customer_en: 'Khalid Abdelrahman', booking_id: 'BKG-904', company_ar: 'شركة المروة للسياحة', company_en: 'Al-Marwa Travel', employee_ar: 'أحمد صبري', employee_en: 'Ahmed Sabry', paid_original: 210000, prev_refunds: 0, requested_amount: 15000, reason_code: 'offer_mismatch', reason_ar: 'اختلاف مواصفات الفندق عن العرض المعلن', reason_en: 'Hotel specification mismatch vs offer', responsibility: 'company', evidence_ar: 'خطاب مطابقة ومحادثة العميل الموثقة', evidence_en: 'Inspection memo and documented chat', status: 'approved', profit_impact: -15000, proof: 'REF-TRX-701' },
      { id: 'REF-702', customer_ar: 'فاطمة الزهراء حسن', customer_en: 'Fatima Hassan', booking_id: 'BKG-903', company_ar: 'شركة النور للسياحة الدينية', company_en: 'Al-Nour Religious Travel', employee_ar: 'سارة منصور', employee_en: 'Sara Mansour', paid_original: 90000, prev_refunds: 0, requested_amount: 10000, reason_code: 'customer_cancellation', reason_ar: 'إلغاء جزئي من العميلة قبل إصدار التأشيرة', reason_en: 'Partial customer cancellation before visa issuance', responsibility: 'customer', evidence_ar: 'طلب إلغاء موقع من العميلة', evidence_en: 'Signed cancellation request', status: 'pending', profit_impact: -2500, proof: 'REQ-REF-702' }
    ],
    expenses: [
      { id: 'EXP-801', category_ar: 'حملات تسويق رقمي', category_en: 'Digital Marketing', amount: 18500, date: '2026-11-15', dept_ar: 'التسويق والمبيعات', dept_en: 'Marketing & Sales', employee_ar: 'سارة منصور', employee_en: 'Sara Mansour', contract_id: null, reason_ar: 'حملة إعلانات عمرة رجب وشعبان', reason_en: 'Rajab & Shaban Umrah ad campaign', status: 'approved', payment_state: 'paid', approved_by: 'ADM-1', proof: 'INV-MKT-801' },
      { id: 'EXP-802', category_ar: 'مصروفات إدارية وتشغيلية', category_en: 'Administrative & Ops', amount: 4200, date: '2026-11-29', dept_ar: 'الإدارة والتشغيل', dept_en: 'Admin & Operations', employee_ar: 'محمود الشاذلي', employee_en: 'Mahmoud El-Shazly', contract_id: null, reason_ar: 'تجديد اشتراكات الأنظمة السحابية (بانتظار موافقة مدير النظام الأعلى)', reason_en: 'Cloud tools renewal (Awaiting Super Admin approval)', status: 'pending', payment_state: 'pending', approved_by: null, proof: 'INV-OPS-802' }
    ],
    reconciliations: [
      { id: 'REC-901', type_ar: 'فرق توقيت ومبلغ تحويل شركة', type_en: 'Company Transfer Amount & Timing Difference', records: 'CNT-502 ↔ SET-602', expected: 154800, actual: 100000, diff: -54800, owner_ar: 'نورهان طارق', owner_en: 'Nourhan Tarek', reason_ar: 'تحويل دفعة أولى فقط للشركة ويتبقى ٥٤,٨٠٠ ج.م', reason_en: 'First tranche transferred; 54,800 EGP remaining', status: 'discrepancy' },
      { id: 'REC-902', type_ar: 'تحصيل نقدي بانتظار التوثيق البنكي', type_en: 'Cash Receipt Pending Bank Verification', records: 'BKG-903 ↔ REV-1003', expected: 90000, actual: 90000, diff: 0, owner_ar: 'محمود الشاذلي', owner_en: 'Mahmoud El-Shazly', reason_ar: 'إيصال نقدي مسجل وبانتظار مطابقة الخزينة', reason_en: 'Cash receipt logged awaiting vault verification', status: 'pending' }
    ],
    auditLogs: []
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && Array.isArray(p.contracts) && Array.isArray(p.commissions)) return p;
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

  function isCommissionPayoutEligible(c) {
    return !!(c.booking_completed && c.miqat_commission_received && c.company_balance_transferred);
  }

  function computeSummary(periodFilter) {
    var st = load();
    var contracts = st.contracts;
    var totalSigned = contracts.reduce(function (s, c) { return s + c.signed_value; }, 0);
    var collected = st.revenues.reduce(function (s, r) { return s + r.amount; }, 0);
    var earnedMiqat = contracts.filter(function (c) { return c.execution_status === 'completed' && c.miqat_commission_received; })
      .reduce(function (s, c) { return s + c.miqat_commission; }, 0);
    var outstanding = totalSigned - collected;
    var companyDues = contracts.reduce(function (s, c) { return s + (c.company_dues - c.company_transferred); }, 0);
    var approvedRefunds = st.refunds.filter(function (r) { return r.status === 'approved'; }).reduce(function (s, r) { return s + r.requested_amount; }, 0);
    var approvedExpenses = st.expenses.filter(function (e) { return e.status === 'approved'; }).reduce(function (s, e) { return s + e.amount; }, 0);
    var salesCommTotal = st.commissions.reduce(function (s, c) { return s + c.sales_comm; }, 0);
    var accountsFixed = st.accountsStaff.reduce(function (s, a) { return s + a.fixed_salary; }, 0);
    var bonuses = st.accountsStaff.reduce(function (s, a) { return s + (a.bonus || 0); }, 0);
    var cashLiquidity = st.financialAccounts.reduce(function (s, f) { return s + f.balance; }, 0);
    // No invented overhead line: the prototype subtracted a flat 2,000 here,
    // which made a real total wrong by a number nobody could trace.
    var netProfit = earnedMiqat - approvedExpenses - salesCommTotal - accountsFixed - bonuses;

    return {
      totalSigned: totalSigned,
      collected: collected,
      earnedMiqat: earnedMiqat,
      outstanding: outstanding,
      companyDues: companyDues,
      approvedRefunds: approvedRefunds,
      approvedExpenses: approvedExpenses,
      salesCommTotal: salesCommTotal,
      accountsFixed: accountsFixed,
      bonuses: bonuses,
      cashLiquidity: cashLiquidity,
      netProfit: netProfit,
      pendingApprovals: st.expenses.filter(function (e) { return e.status === 'pending' || e.status === 'draft' || e.status === 'pending_approval'; }).length +
        st.settlements.filter(function (s) { return s.status === 'awaiting_approval'; }).length +
        st.refunds.filter(function (r) { return r.status === 'pending'; }).length +
        st.payouts.filter(function (p) { return p.status === 'awaiting_approval'; }).length
    };
  }

  /* -------------------------------------------------------------------------
     The four money decisions ask the server.

     Each one used to find the row in localStorage, change its status and save,
     which is a screen agreeing with itself: the database never heard about it,
     the row came back on the next sync, and nothing recorded who decided.
     They now post to the route that owns the rule, wait for its answer, and
     re-read. A refused call changes nothing and the row stays where it was, so
     the failure is visible instead of being a quiet local edit.
     ------------------------------------------------------------------------- */

  function apiPost(path, body) {
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) {
      return Promise.reject(new Error('NO_API'));
    }
    return window.AdminWorkspace.apiFetch(path, { method: 'POST', body: JSON.stringify(body || {}) });
  }

  function decided(res, err) {
    if (err) return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' };
    return { ok: true, synced: res === true };
  }

  // Approving a refund pays it: the accounts route posts the ledger entry and
  // marks the refund paid in one transaction, so the screen never shows an
  // approval the money did not follow.
  function decideRefund(id, decision, isSuperAdmin, note) {
    if (!isSuperAdmin) return Promise.resolve({ ok: false, error: 'SUPER_ADMIN_REQUIRED' });
    if (decision !== 'approved' && decision !== 'rejected') {
      return Promise.resolve({ ok: false, error: 'DECISION_NOT_SUPPORTED' });
    }
    return apiPost('/api/accounts/portal/refunds/' + encodeURIComponent(id) + '/decision',
      { approved: decision === 'approved', note: note || null })
      .then(syncFromBackend).then(function (r) { return decided(r, null); }, function (e) { return decided(null, e); });
  }

  function approveSettlement(id, isSuperAdmin, note) {
    if (!isSuperAdmin) return Promise.resolve({ ok: false, error: 'SUPER_ADMIN_REQUIRED' });
    return apiPost('/api/accounts/portal/settlements/' + encodeURIComponent(id) + '/approve', { note: note || null })
      .then(syncFromBackend).then(function (r) { return decided(r, null); }, function (e) { return decided(null, e); });
  }

  function approveExpense(id, isSuperAdmin, note) {
    if (!isSuperAdmin) return Promise.resolve({ ok: false, error: 'SUPER_ADMIN_REQUIRED' });
    return apiPost('/api/admin/profits/expenses/' + encodeURIComponent(id) + '/decision', { approved: true, note: note || null })
      .then(syncFromBackend).then(function (r) { return decided(r, null); }, function (e) { return decided(null, e); });
  }

  // A payout approval is the administrator's decision on a draft row, recorded
  // through the profits payout route. Approving does not pay: the row moves to
  // approved and the commission's remaining balance is read back from the rows.
  function approvePayout(id) {
    if (!id) return Promise.resolve({ ok: false, error: 'NOT_FOUND' });
    return apiPost('/api/admin/profits/payouts/' + encodeURIComponent(id) + '/decision', { approved: true })
      .then(syncFromBackend)
      .then(function (r) { return decided(r, null); }, function (e) { return decided(null, e); });
  }

  // A payout is recorded against the commissions it draws on. The amount is the
  // sum of the chosen items and is never typed on its own, so the row and its
  // items cannot disagree.
  function recordPayout(payload) {
    if (!payload || !payload.employee_user_id || !(payload.items || []).length) {
      return Promise.resolve({ ok: false, error: 'PAYOUT_ITEMS_REQUIRED' });
    }
    return apiPost('/api/admin/profits/payouts', payload)
      .then(syncFromBackend)
      .then(function (r) { return decided(r, null); }, function (e) { return decided(null, e); });
  }

  // A draft that was not approved can be deleted. An approved or paid row cannot,
  // and the refusal names the state.
  function deletePayout(id) {
    if (!id) return Promise.resolve({ ok: false, error: 'NOT_FOUND' });
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return Promise.resolve({ ok: false, error: 'NO_API' });
    return window.AdminWorkspace.apiFetch('/api/admin/profits/payouts/' + encodeURIComponent(id), { method: 'DELETE' })
      .then(syncFromBackend)
      .then(function (r) { return decided(r, null); }, function (e) { return decided(null, e); });
  }

  // resolveReconciliation flipped the local row and saved it; the write-off route
  // that records the decision existed and nothing called it.

  var EMPLOYEE_META = {
    'EMP-SLS-02': {
      id: 'EMP-SLS-02', name_ar: 'سارة منصور', name_en: 'Sara Mansour',
      role_ar: 'قائدة فريق النخبة VIP', role_en: 'VIP Elite Team Lead',
      team_ar: 'فريق النخبة والعمرة المميزة', team_en: 'Elite & VIP Umrah Team',
      assigned_customers: 48
    },
    'EMP-SLS-01': {
      id: 'EMP-SLS-01', name_ar: 'أحمد صبري', name_en: 'Ahmed Sabry',
      role_ar: 'قائد فريق مبيعات أول', role_en: 'Senior Sales Team Lead',
      team_ar: 'فريق برامج الحج والعائلات', team_en: 'Hajj & Family Packages Team',
      assigned_customers: 42
    }
  };

  function computeFilteredSummary(filters) {
    var st = load();
    var f = filters || {};
    var contracts = st.contracts.filter(function (c) {
      if (f.company_id && f.company_id !== 'all' && c.company_id !== f.company_id) return false;
      if (f.program && f.program !== 'all' && c.program_ar !== f.program) return false;
      if (f.employee_id && f.employee_id !== 'all' && c.employee_id !== f.employee_id) return false;
      if (f.date_from && c.signed_at < f.date_from) return false;
      if (f.date_to && c.signed_at > f.date_to) return false;
      return true;
    });
    var contractIds = {};
    contracts.forEach(function (c) { contractIds[c.id] = true; });

    var revenues = st.revenues.filter(function (r) {
      if (!contractIds[r.contract_id]) return false;
      if (f.payment_method && f.payment_method !== 'all' && r.method !== f.payment_method) return false;
      return true;
    });
    var commissions = st.commissions.filter(function (c) { return !!contractIds[c.contract_id]; });
    var refunds = st.refunds.filter(function (rf) {
      return contracts.some(function (c) { return c.booking_id === rf.booking_id; });
    });
    var settlements = st.settlements.filter(function (s) {
      return contracts.some(function (c) { return c.booking_id === s.booking_id; });
    });

    var totalSigned = contracts.reduce(function (s, c) { return s + c.signed_value; }, 0);
    var collected = revenues.reduce(function (s, r) { return s + r.amount; }, 0);
    var earnedMiqat = contracts.filter(function (c) { return c.execution_status === 'completed' && c.miqat_commission_received; })
      .reduce(function (s, c) { return s + c.miqat_commission; }, 0);
    var outstanding = Math.max(0, totalSigned - collected);
    var companyDues = contracts.reduce(function (s, c) { return s + Math.max(0, c.company_dues - c.company_transferred); }, 0);
    var approvedRefunds = refunds.filter(function (r) { return r.status === 'approved'; }).reduce(function (s, r) { return s + r.requested_amount; }, 0);
    var approvedExpenses = st.expenses.filter(function (e) { return e.status === 'approved'; }).reduce(function (s, e) { return s + e.amount; }, 0);
    var salesCommTotal = commissions.reduce(function (s, c) { return s + c.sales_comm; }, 0);
    var accountsFixed = st.accountsStaff.reduce(function (s, a) { return s + a.fixed_salary; }, 0);
    var bonuses = st.accountsStaff.reduce(function (s, a) { return s + (a.bonus || 0); }, 0);
    var cashLiquidity = st.financialAccounts.reduce(function (s, fa) { return s + fa.balance; }, 0);
    var adj = contracts.reduce(function (s, c) { return s + (c.adjustments || 0); }, 0);
    var netProfit = earnedMiqat - approvedExpenses - salesCommTotal - accountsFixed - bonuses + adj;

    // Donut 1: Revenue by Payment Method
    var methodBuckets = { bank_transfer: 0, instapay: 0, cash: 0, ewallet: 0 };
    revenues.forEach(function (r) { methodBuckets[r.method] = (methodBuckets[r.method] || 0) + r.amount; });

    // Donut 2: Expenses & Compensation Composition
    var expComp = [
      { key: 'accounts_salaries', ar: 'رواتب الحسابات الثابتة', en: 'Accounts Fixed Salaries', val: accountsFixed, color: 'var(--color-primary)' },
      { key: 'sales_comm', ar: 'عمولات المبيعات', en: 'Sales Commissions', val: salesCommTotal, color: 'var(--color-accent)' },
      { key: 'op_expenses', ar: 'المصروفات التشغيلية', en: 'Operating Expenses', val: approvedExpenses, color: 'var(--color-secondary-blue)' },
      { key: 'bonuses', ar: 'المكافآت', en: 'Staff Bonuses', val: bonuses, color: 'var(--color-warning)' }
    ];

    // Donut 3: Commission Eligibility Mix
    var commMix = [
      { key: 'paid', ar: 'مصروف', en: 'Paid', count: commissions.filter(function (c) { return c.state === 'paid'; }).length, color: 'var(--color-primary)' },
      { key: 'payout_eligible', ar: 'مستحق للصرف', en: 'Payout-Eligible', count: commissions.filter(function (c) { return c.state === 'payout_eligible'; }).length, color: 'var(--color-accent)' },
      { key: 'not_eligible', ar: 'غير مستحق بعد', en: 'Not Yet Eligible', count: commissions.filter(function (c) { return c.state === 'not_eligible'; }).length, color: 'var(--color-warning)' },
      { key: 'earned', ar: 'مكتسب قيد الاستكمال', en: 'Earned / In Progress', count: commissions.filter(function (c) { return c.state === 'earned'; }).length, color: 'var(--color-secondary-blue)' }
    ];

    // Company Performance
    var compMap = {};
    contracts.forEach(function (c) {
      if (!compMap[c.company_id]) {
        compMap[c.company_id] = {
          id: c.company_id, name_ar: c.company_ar, name_en: c.company_en,
          signed: 0, collected: 0, dues: 0, miqat_comm: 0, refunds: 0, net_profit: 0, completed: 0, total: 0
        };
      }
      var m = compMap[c.company_id];
      m.signed += c.signed_value;
      m.collected += c.collected_amount;
      m.dues += Math.max(0, c.company_dues - c.company_transferred);
      m.miqat_comm += c.miqat_commission;
      m.refunds += c.refunds;
      m.total += 1;
      if (c.execution_status === 'completed') m.completed += 1;
      if (c.execution_status === 'completed' && c.miqat_commission_received) {
        m.net_profit += (c.miqat_commission - c.sales_commission - c.expenses + c.adjustments);
      }
    });

    // Sales Employee Performance ranked by Realized Net Profit
    var empMap = {};
    contracts.forEach(function (c) {
      var meta = EMPLOYEE_META[c.employee_id] || { id: c.employee_id, name_ar: c.employee_ar, name_en: c.employee_en, role_ar: 'مستشار مبيعات', role_en: 'Sales Consultant', team_ar: 'المبيعات', team_en: 'Sales', assigned_customers: 12 };
      if (!empMap[c.employee_id]) {
        empMap[c.employee_id] = {
          id: meta.id, name_ar: meta.name_ar, name_en: meta.name_en,
          role_ar: meta.role_ar, role_en: meta.role_en, team_ar: meta.team_ar, team_en: meta.team_en,
          assigned_customers: meta.assigned_customers,
          total_bookings: 0, completed_bookings: 0, in_progress_bookings: 0,
          collected: 0, outstanding: 0, miqat_comm: 0, sales_comm: 0, refunds: 0, net_profit: 0
        };
      }
      var e = empMap[c.employee_id];
      e.total_bookings += 1;
      if (c.execution_status === 'completed') e.completed_bookings += 1;
      else e.in_progress_bookings += 1;
      e.collected += c.collected_amount;
      e.outstanding += Math.max(0, c.signed_value - c.collected_amount);
      e.miqat_comm += c.miqat_commission;
      e.sales_comm += c.sales_commission;
      e.refunds += c.refunds;
      if (c.execution_status === 'completed' && c.miqat_commission_received) {
        e.net_profit += (c.miqat_commission - c.sales_commission - c.expenses + c.adjustments);
      }
    });
    var employeeRanking = Object.keys(empMap).map(function (k) { return empMap[k]; })
      .sort(function (a, b) { return b.net_profit - a.net_profit; });

    return {
      contracts: contracts,
      revenues: revenues,
      commissions: commissions,
      refunds: refunds,
      settlements: settlements,
      totalSigned: totalSigned,
      collected: collected,
      earnedMiqat: earnedMiqat,
      outstanding: outstanding,
      companyDues: companyDues,
      approvedRefunds: approvedRefunds,
      approvedExpenses: approvedExpenses,
      salesCommTotal: salesCommTotal,
      accountsFixed: accountsFixed,
      bonuses: bonuses,
      cashLiquidity: cashLiquidity,
      netProfit: netProfit,
      pendingSettlementsCount: settlements.filter(function (s) { return s.status === 'awaiting_approval'; }).length,
      pendingApprovals: st.expenses.filter(function (e) { return e.status === 'pending' || e.status === 'draft' || e.status === 'pending_approval'; }).length +
        st.settlements.filter(function (s) { return s.status === 'awaiting_approval'; }).length +
        st.refunds.filter(function (r) { return r.status === 'pending'; }).length +
        st.payouts.filter(function (p) { return p.status === 'awaiting_approval'; }).length,
      // The expenses list is the database's, not a prototype list: the overview
      // carries every expense row, and the approve control posts its real id.
      // It comes from the same state every other list here comes from; the name
      // `data` was never in scope, which is what stopped the whole summary.
      expenses: (st.expenses || []).map(function (e) {
        return {
          id: e.id,
          category_ar: e.category || '—',
          category_en: e.category || '—',
          amount: Number(e.amount || 0),
          reason_ar: e.description || '—',
          reason_en: e.description || '—',
          dept_ar: e.paid_by_name || '—',
          dept_en: e.paid_by_name || '—',
          date: e.spent_on || null,
          proof: null,
          status: e.status,
          db_status: e.status
        };
      }),
      methodBuckets: methodBuckets,
      expComp: expComp,
      commMix: commMix,
      companyPerformance: Object.keys(compMap).map(function (k) { return compMap[k]; }).sort(function (a, b) { return b.net_profit - a.net_profit; }),
      employeeRanking: employeeRanking
    };
  }

  function getEmployeeDetails(empId) {
    var st = load();
    var meta = EMPLOYEE_META[empId] || { id: empId, name_ar: empId, name_en: empId, role_ar: 'موظف مبيعات', role_en: 'Sales Employee', team_ar: 'المبيعات', team_en: 'Sales', assigned_customers: 0 };
    var contracts = st.contracts.filter(function (c) { return c.employee_id === empId; });
    var comms = st.commissions.filter(function (c) { return c.employee_id === empId; });
    return { meta: meta, contracts: contracts, commissions: comms };
  }

  function getDashboardPrefs() {
    var st = load();
    return st.dashboardPrefs || {
      activeViewName: 'Executive View',
      hiddenSections: [],
      savedFilters: []
    };
  }

  function saveDashboardPrefs(prefs) {
    var st = load();
    st.dashboardPrefs = prefs;
    save(st);
    return { ok: true };
  }

  // ------------------------------------------------------------------
  // The profits area as the database holds it. Every list below is mapped
  // from /api/admin/profits/overview; a value the tables do not carry stays
  // null so the page can show a dash instead of a fabricated number.
  // ------------------------------------------------------------------
  function txt(v, fallback) { return (v === null || v === undefined || v === '') ? (fallback || '—') : v; }
  function num(v) { return (v === null || v === undefined || v === '') ? null : Number(v); }
  function d(iso) { return iso ? String(iso).slice(0, 10) : null; }

  function mapProfits(data) {
    var revenues = (data.revenues || []).map(function (r) {
      return {
        id: r.id,
        booking_id: r.booking_id,
        booking_reference: txt(r.booking_reference),
        customer_ar: txt(r.customer_name),
        customer_en: txt(r.customer_name),
        company_ar: txt(r.company_ar),
        company_en: txt(r.company_en),
        program_ar: txt(r.program_ar),
        program_en: txt(r.program_en),
        employee_ar: txt(r.employee_ar),
        employee_en: txt(r.employee_en),
        method: txt(r.method),
        account_id: null,
        amount: num(r.amount),
        received_at: r.paid_at || r.created_at || null,
        status: r.verification_status === 'verified' ? 'verified' : 'pending',
        proof: txt(r.reference)
      };
    });

    var contracts = (data.contracts || []).map(function (c) {
      var collected = num(c.collected) || 0;
      var commission = num(c.miqat_commission) || 0;
      return {
        id: c.id,
        contract_number: txt(c.contract_number),
        booking_id: c.booking_id,
        booking_reference: txt(c.booking_reference),
        customer_ar: txt(c.customer_name),
        customer_en: txt(c.customer_name),
        company_ar: txt(c.company_ar),
        company_en: txt(c.company_en),
        program_ar: txt(c.program_ar),
        program_en: txt(c.program_en),
        employee_ar: txt(c.employee_ar),
        employee_en: txt(c.employee_en),
        signed_value: num(c.signed_value),
        collected_amount: collected,
        miqat_commission: commission,
        miqat_commission_received: c.status === 'executed' || c.status === 'completed',
        company_dues: (num(c.signed_value) || 0) - commission,
        company_transferred: 0,
        sales_commission: null,
        expenses: null,
        refunds: num(c.refunded) || 0,
        adjustments: 0,
        execution_status: c.booking_status === 'completed' ? 'completed' : 'confirmed',
        closure_status: c.status === 'signed' || c.status === 'executed' ? 'closed' : 'open',
        signed_at: d(c.signed_at)
      };
    });

    var commissions = (data.commissions || []).map(function (c) {
      return {
        id: c.id,
        booking_id: c.booking_id,
        booking_reference: txt(c.booking_reference),
        employee_ar: txt(c.employee_ar),
        employee_en: txt(c.employee_en),
        miqat_comm: num(c.miqat_commission),
        sales_comm: num(c.amount),
        booking_completed: Boolean(c.booking_completed_at),
        miqat_commission_received: Boolean(c.miqat_commission_received_at),
        company_balance_transferred: Boolean(c.company_transfer_completed_at),
        state: txt(c.status),
        // What is left of this commission is read from the items paid against
        // it, so a commission can be paid in parts and the balance still adds up.
        paid: num(c.paid),
        remaining: num(c.remaining),
        employee_user_id: c.sales_user_id || null,
        created_at: d(c.created_at),
        basis_ar: 'محتسبة من جدول مستحقات العمولات',
        basis_en: 'From the sales commission accrual row',
        rule_version: null
      };
    });

    var payouts = (data.payouts || []).map(function (p) {
      return {
        id: p.id,
        employee_ar: txt(p.employee_ar),
        employee_en: txt(p.employee_en),
        dept_ar: 'المبيعات',
        dept_en: 'Sales',
        type: 'sales_commission',
        ref_id: txt(p.id),
        amount: num(p.total),
        // The remaining commission balance is computed from the commission the
        // payout draws from minus what is committed to it, never a stored
        // figure: a draft has not taken its amount out yet, an approved or paid
        // one has.
        remaining: Math.max(0, num(p.commission) - num(p.committed) - (p.status === 'draft' ? 0 : num(p.total))),
        commission: num(p.commission),
        method: null,
        account_id: null,
        prepared_by: null,
        approved_by: null,
        status: p.status === 'paid' ? 'paid' : (p.status === 'approved' ? 'approved' : 'awaiting_approval'),
        db_status: txt(p.status),
        date: d(p.paid_at || p.created_at),
        period_start: p.period_start || null,
        period_end: p.period_end || null,
        proof: txt(p.period_start) + ' → ' + txt(p.period_end)
      };
    });

    var accountsStaff = (data.accounts_staff || []).map(function (r) {
      var month = r.period_year && r.period_month
        ? String(r.period_year) + '-' + String(r.period_month).padStart(2, '0') : null;
      return {
        id: r.id,
        name_ar: txt(r.user_name),
        name_en: txt(r.user_name),
        month: month,
        fixed_salary: num(r.salary),
        commission: 0,
        bonus: num(r.bonus) || 0,
        method: null,
        status: r.status === 'paid' ? 'paid' : 'pending',
        paid_at: d(r.paid_at),
        proof: null
      };
    });

    var settlements = (data.settlements || []).map(function (s) {
      var done = s.status === 'executed' || s.status === 'completed';
      return {
        id: s.id,
        reference: txt(s.reference),
        company_ar: txt(s.company_ar),
        company_en: txt(s.company_en),
        customer_ar: txt(s.customer_name),
        customer_en: txt(s.customer_name),
        booking_id: s.booking_id,
        booking_reference: txt(s.booking_reference),
        program_ar: txt(s.program_ar),
        program_en: txt(s.program_en),
        miqat_emp_ar: null,
        miqat_emp_en: null,
        company_rep_ar: null,
        company_rep_en: null,
        expected_amount: num(s.amount),
        transferred_amount: done ? num(s.amount) : 0,
        company_confirmed_amount: done ? num(s.amount) : 0,
        account_id: null,
        method: null,
        prepared_by: null,
        reviewed_by: null,
        approved_by: null,
        status: done ? 'completed' : 'awaiting_approval',
        db_status: txt(s.status),
        date: d(s.executed_at || s.created_at),
        proof: txt(s.bank_reference)
      };
    });

    var refunds = (data.refunds || []).map(function (r) {
      var done = r.status === 'executed' || r.status === 'transferred';
      return {
        id: r.id,
        reference: txt(r.reference),
        customer_ar: txt(r.customer_name),
        customer_en: txt(r.customer_name),
        booking_id: r.booking_id,
        booking_reference: txt(r.booking_reference),
        company_ar: txt(r.company_ar),
        company_en: txt(r.company_en),
        employee_ar: null,
        employee_en: null,
        paid_original: null,
        prev_refunds: null,
        requested_amount: num(r.amount),
        reason_code: txt(r.refund_type),
        reason_ar: txt(r.reason),
        reason_en: txt(r.reason),
        responsibility: null,
        evidence_ar: null,
        evidence_en: null,
        status: done ? 'approved' : (r.status === 'approved' ? 'approved' : 'pending'),
        db_status: txt(r.status),
        date: d(r.executed_at || r.transferred_at || r.created_at),
        profit_impact: done ? -(num(r.amount) || 0) : 0,
        proof: null
      };
    });

    var expenses = (data.expenses || []).map(function (e) {
      var approved = e.status === 'approved' || e.status === 'paid';
      return {
        id: e.id,
        category_ar: txt(e.category),
        category_en: txt(e.category),
        amount: num(e.amount),
        date: d(e.spent_on),
        dept_ar: null,
        dept_en: null,
        employee_ar: txt(e.paid_by_name),
        employee_en: txt(e.paid_by_name),
        contract_id: null,
        reason_ar: txt(e.description),
        reason_en: txt(e.description),
        status: approved ? 'approved' : 'pending',
        db_status: txt(e.status),
        payment_state: e.status === 'paid' ? 'paid' : 'pending',
        approved_by: null,
        proof: null
      };
    });

    var financialAccounts = (data.financial_accounts || []).map(function (a) {
      return {
        id: a.code,
        name_ar: txt(a.name_ar),
        name_en: txt(a.name_en),
        type: txt(a.kind),
        balance: num(a.balance),
        currency: 'EGP'
      };
    });

    var ruleVersions = (data.rule_versions || []).map(function (r) {
      return {
        id: r.id,
        // The agreement this rule belongs to: a new version is published against
        // it, so the dialog needs the id, not only the title it prints.
        agreement_id: r.agreement_id || null,
        name_ar: txt(r.agreement_title),
        name_en: txt(r.agreement_title),
        scope_ar: txt(r.company_ar),
        scope_en: txt(r.company_en),
        miqat_pct: r.rate_bp === null || r.rate_bp === undefined ? null : Number(r.rate_bp) / 100,
        sales_pct: null,
        effective_from: d(r.effective_from),
        effective_to: d(r.effective_to),
        status: r.effective_to ? 'archived' : 'active'
      };
    });

    var kindLabel = {
      booking: { ar: 'فرق مطابقة حجز', en: 'Booking reconciliation' },
      payment: { ar: 'فرق مطابقة دفعة', en: 'Payment reconciliation' },
      transfer: { ar: 'فرق تحويل شركة', en: 'Company transfer difference' },
      refund: { ar: 'فرق مطابقة استرداد', en: 'Refund reconciliation' },
      expense: { ar: 'فرق مطابقة مصروف', en: 'Expense reconciliation' },
      payroll: { ar: 'فرق مطابقة رواتب', en: 'Payroll reconciliation' }
    };
    var reconStatus = { open: 'discrepancy', investigating: 'pending', resolved: 'resolved', written_off: 'resolved' };
    var reconciliations = (data.reconciliation_cases || []).map(function (r) {
      var lbl = kindLabel[r.kind] || { ar: txt(r.kind), en: txt(r.kind) };
      var ref = r.booking_id || r.payment_id || r.settlement_id || null;
      return {
        id: r.id,
        type_ar: lbl.ar,
        type_en: lbl.en,
        records: txt(ref),
        expected: null,
        actual: null,
        diff: num(r.difference),
        owner_ar: txt(r.owner_name),
        owner_en: txt(r.owner_name),
        reason_ar: txt(r.explanation),
        reason_en: txt(r.explanation),
        status: reconStatus[r.status] || txt(r.status),
        db_status: txt(r.status),
        resolved_at: r.resolved_at || null,
        created_at: r.created_at || null
      };
    });

    return {
      revenues: revenues,
      reconciliations: reconciliations,
      contracts: contracts,
      commissions: commissions,
      payouts: payouts,
      accountsStaff: accountsStaff,
      settlements: settlements,
      refunds: refunds,
      expenses: expenses,
      financialAccounts: financialAccounts,
      ruleVersions: ruleVersions,
      totals: data.totals || {},
      live: {
        revenues: true, contracts: true, commissions: true, payouts: true,
        accountsStaff: true, settlements: true, refunds: true, expenses: true,
        financialAccounts: true, ruleVersions: true, reconciliations: true
      }
    };
  }

  async function syncFromBackend() {
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return false;
    try {
      var data = await window.AdminWorkspace.apiFetch('/api/admin/profits/overview', { method: 'GET' });
      if (!data || !data.success) {
        window.ADMIN_PROFITS_LIVE = 'failed';
        try { if (window.AdminWorkspace && window.AdminWorkspace.refresh) window.AdminWorkspace.refresh(); } catch (_) {}
        return false;
      }
      window.ADMIN_PROFITS_LIVE = 'ok';
      var st = load();
      var mapped = mapProfits(data);
      Object.keys(mapped).forEach(function (k) { st[k] = mapped[k]; });
      st.lastUpdated = data.generated_at || new Date().toISOString();
      save(st);
      if (window.AdminWorkspace.refresh) window.AdminWorkspace.refresh();
      return true;
    } catch (err) {
      // A refused read is not an empty page: the shell draws the failure line
      // and no figure at all.
      window.ADMIN_PROFITS_LIVE = 'failed';
      try { if (window.AdminWorkspace && window.AdminWorkspace.refresh) window.AdminWorkspace.refresh(); } catch (_) {}
      console.warn('[AdminProfitsData] syncFromBackend failed:', err && err.message);
      return false;
    }
  }

  window.AdminProfitsData = {
    getState: load,
    syncFromBackend: syncFromBackend,
    mapProfits: mapProfits,
    resetState: function () { var d = clone(DEFAULT_DATA); save(d); return d; },
    isCommissionPayoutEligible: isCommissionPayoutEligible,
    computeSummary: computeSummary,
    computeFilteredSummary: computeFilteredSummary,
    getEmployeeDetails: getEmployeeDetails,
    getDashboardPrefs: getDashboardPrefs,
    saveDashboardPrefs: saveDashboardPrefs,
    approveExpense: approveExpense,
    approveSettlement: approveSettlement,
    decideRefund: decideRefund,
    approvePayout: approvePayout,
    recordPayout: recordPayout,
    deletePayout: deletePayout
  };
  // Read the database as soon as the page is ready; the shell redraws on refresh.
  function bootSync() { try { syncFromBackend(); } catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootSync);
  else bootSync();
})();
