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
      { id: 'EXP-802', category_ar: 'مصروفات إدارية وتشغيلية', category_en: 'Administrative & Ops', amount: 4200, date: '2026-11-29', dept_ar: 'الإدارة والتشغيل', dept_en: 'Admin & Operations', employee_ar: 'محمود الشاذلي', employee_en: 'Mahmoud El-Shazly', contract_id: null, reason_ar: 'تجديد اشتراكات الأنظمة السحابية (بانتظار موافقة المشرف العام)', reason_en: 'Cloud tools renewal (Awaiting Super Admin approval)', status: 'pending', payment_state: 'pending', approved_by: null, proof: 'INV-OPS-802' }
    ],
    reconciliations: [
      { id: 'REC-901', type_ar: 'فرق توقيت ومبلغ تحويل شركة', type_en: 'Company Transfer Amount & Timing Difference', records: 'CNT-502 ↔ SET-602', expected: 154800, actual: 100000, diff: -54800, owner_ar: 'نورهان طارق', owner_en: 'Nourhan Tarek', reason_ar: 'تحويل دفعة أولى فقط للشركة ويتبقى ٥٤,٨٠٠ ج.م', reason_en: 'First tranche transferred; 54,800 EGP remaining', status: 'discrepancy' },
      { id: 'REC-902', type_ar: 'تحصيل نقدي بانتظار التوثيق البنكي', type_en: 'Cash Receipt Pending Bank Verification', records: 'BKG-903 ↔ REV-1003', expected: 90000, actual: 90000, diff: 0, owner_ar: 'محمود الشاذلي', owner_en: 'Mahmoud El-Shazly', reason_ar: 'إيصال نقدي مسجل وبانتظار مطابقة الخزينة', reason_en: 'Cash receipt logged awaiting vault verification', status: 'pending' }
    ],
    auditLogs: [
      { id: 'AUD-P01', actor_ar: 'المشرف العام للنظام', actor_en: 'Super Admin', action_ar: 'اعتماد تسوية شركة النور بمبلغ ٢٠٤,٠٠٠ ج.م', action_en: 'Approved Al-Nour settlement of 204,000 EGP', target: 'SET-601', prev_val: 'awaiting_approval', new_val: 'completed', reason_ar: 'تطابق إشعار التحويل البنكي', reason_en: 'Bank wire matched', at: '2026-10-20T15:00:00.000Z', simulated: true },
      { id: 'AUD-P02', actor_ar: 'المشرف العام للنظام', actor_en: 'Super Admin', action_ar: 'اعتماد مصروف حملة التسويق الرقمي ١٨,٥٠٠ ج.م', action_en: 'Approved Digital Marketing expense 18,500 EGP', target: 'EXP-801', prev_val: 'pending', new_val: 'approved', reason_ar: 'مراجعة الفاتورة الرسمية', reason_en: 'Official invoice verified', at: '2026-11-15T12:30:00.000Z', simulated: true }
    ]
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

  function addAudit(st, actorAr, actorEn, actionAr, actionEn, target, prevVal, newVal, reasonAr, reasonEn) {
    st.auditLogs.unshift({
      id: 'AUD-P' + String(st.auditLogs.length + 10),
      actor_ar: actorAr, actor_en: actorEn,
      action_ar: actionAr, action_en: actionEn,
      target: target, prev_val: prevVal || '-', new_val: newVal || '-',
      reason_ar: reasonAr || '-', reason_en: reasonEn || '-',
      at: new Date().toISOString(), simulated: true
    });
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
    var netProfit = earnedMiqat - approvedExpenses - salesCommTotal - accountsFixed - bonuses - 2000;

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
      pendingApprovals: st.expenses.filter(function (e) { return e.status === 'pending'; }).length +
        st.settlements.filter(function (s) { return s.status === 'awaiting_approval'; }).length +
        st.refunds.filter(function (r) { return r.status === 'pending'; }).length +
        st.payouts.filter(function (p) { return p.status === 'awaiting_approval'; }).length
    };
  }

  function approveExpense(id, isSuperAdmin, reason) {
    if (!isSuperAdmin) return { ok: false, error: 'SUPER_ADMIN_REQUIRED' };
    var st = load();
    var ex = st.expenses.find(function (x) { return x.id === id; });
    if (!ex) return { ok: false };
    var prev = ex.status;
    ex.status = 'approved';
    ex.payment_state = 'paid';
    ex.approved_by = 'ADM-1';
    addAudit(st, 'المشرف العام للنظام', 'Super Admin', 'اعتماد مصروف ' + id, 'Approved expense ' + id, id, prev, 'approved', reason || 'معتمد', reason || 'Approved');
    save(st);
    return { ok: true };
  }

  function approveSettlement(id, isSuperAdmin, reason) {
    if (!isSuperAdmin) return { ok: false, error: 'SUPER_ADMIN_REQUIRED' };
    var st = load();
    var s = st.settlements.find(function (x) { return x.id === id; });
    if (!s) return { ok: false };
    var prev = s.status;
    s.status = 'completed';
    s.approved_by = 'ADM-1';
    addAudit(st, 'المشرف العام للنظام', 'Super Admin', 'اعتماد تسوية شركة ' + id, 'Approved company settlement ' + id, id, prev, 'completed', reason || 'معتمد', reason || 'Approved');
    save(st);
    return { ok: true };
  }

  function decideRefund(id, decision, isSuperAdmin, reason) {
    if (!isSuperAdmin) return { ok: false, error: 'SUPER_ADMIN_REQUIRED' };
    var st = load();
    var r = st.refunds.find(function (x) { return x.id === id; });
    if (!r) return { ok: false };
    var prev = r.status;
    r.status = decision;
    addAudit(st, 'المشرف العام للنظام', 'Super Admin', 'قرار استرداد ' + id + ': ' + decision, 'Refund decision ' + id + ': ' + decision, id, prev, decision, reason || '-', reason || '-');
    save(st);
    return { ok: true };
  }

  function approvePayout(id, isSuperAdmin, actorId) {
    if (!isSuperAdmin) return { ok: false, error: 'SUPER_ADMIN_REQUIRED' };
    var st = load();
    var p = st.payouts.find(function (x) { return x.id === id; });
    if (!p) return { ok: false };
    if (p.prepared_by === actorId) return { ok: false, error: 'SOD_VIOLATION' };
    var prev = p.status;
    p.status = 'paid';
    p.remaining = 0;
    p.approved_by = actorId || 'ADM-1';
    var com = st.commissions.find(function (c) { return c.id === p.ref_id; });
    if (com) com.state = 'paid';
    addAudit(st, 'المشرف العام للنظام', 'Super Admin', 'اعتماد وصرف ' + id + ' بمبلغ ' + p.amount, 'Approved & paid ' + id + ' (' + p.amount + ')', id, prev, 'paid', 'استيفاء الشروط الثلاثة', '3 eligibility conditions met');
    save(st);
    return { ok: true };
  }

  function resolveReconciliation(id, note) {
    var st = load();
    var r = st.reconciliations.find(function (x) { return x.id === id; });
    if (!r) return { ok: false };
    var prev = r.status;
    r.status = 'resolved';
    addAudit(st, 'المشرف العام للنظام', 'Super Admin', 'تسوية فرق مطابقة ' + id, 'Resolved reconciliation ' + id, id, prev, 'resolved', note || 'تمت المراجعة', note || 'Reviewed');
    save(st);
    return { ok: true };
  }

  function createRuleVersion(nameAr, nameEn, miqatPct, salesPct) {
    var st = load();
    st.ruleVersions.forEach(function (rv) { if (rv.status === 'active') rv.status = 'archived'; });
    var id = 'RV-' + Date.now().toString().slice(-4);
    st.ruleVersions.unshift({
      id: id, name_ar: nameAr, name_en: nameEn,
      scope_ar: 'القاعدة النشطة الجديدة (لا تعدل السجلات التاريخية)',
      scope_en: 'New active rule (historical records preserved)',
      miqat_pct: Number(miqatPct) || 15, sales_pct: Number(salesPct) || 4,
      effective_from: new Date().toISOString().slice(0, 10), effective_to: null, status: 'active'
    });
    addAudit(st, 'المشرف العام للنظام', 'Super Admin', 'إصدار قاعدة عمولة جديدة ' + id + ' دون تعديل التاريخ', 'Created commission rule version ' + id + ' preserving history', id, '-', 'active', 'تحديث سياسة العمولات', 'Rule update');
    save(st);
    return { ok: true };
  }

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
      pendingApprovals: st.expenses.filter(function (e) { return e.status === 'pending'; }).length +
        st.settlements.filter(function (s) { return s.status === 'awaiting_approval'; }).length +
        st.refunds.filter(function (r) { return r.status === 'pending'; }).length +
        st.payouts.filter(function (p) { return p.status === 'awaiting_approval'; }).length,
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

  window.AdminProfitsData = {
    getState: load,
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
    resolveReconciliation: resolveReconciliation,
    createRuleVersion: createRuleVersion
  };
})();
