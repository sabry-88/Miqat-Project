/* ==========================================================================
   Miqat Admin Workspace — Companies & Programs Data & State Engine
   NOTE: Interconnected simulated/prototype data persisted in localStorage.
   Integration: Reuses CMP-* IDs; publishes commercial agreements to Accounts.
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'miqat_adm_cmp_state_v1';

  var DEFAULT_COMPANIES = [
    {
      id: 'CMP-NOUR', name_ar: 'شركة النور للسياحة الدينية', name_en: 'Al-Nour Religious Travel',
      type: 'umrah_hajj', classification: 'tier_a', status: 'active',
      license_no: 'TR-EG-3101', tax_id: 'TAX-401-882', city_ar: 'القاهرة', city_en: 'Cairo',
      quality_score: 94, compliance_score: 96, risk_level: 'low', bookings_count: 76,
      contracts_count: 2, programs_count: 2, active_branches: 3,
      notes_ar: 'شريك استراتيجي بأعلى معدل التزام وجودة.', notes_en: 'Strategic partner with top compliance and quality.',
      restrictions: []
    },
    {
      id: 'CMP-RAHMA', name_ar: 'شركة الرحمة للحج والعمرة', name_en: 'Al-Rahma Hajj & Umrah',
      type: 'hajj_umrah', classification: 'tier_a', status: 'active',
      license_no: 'TR-EG-3405', tax_id: 'TAX-509-114', city_ar: 'الجيزة', city_en: 'Giza',
      quality_score: 89, compliance_score: 91, risk_level: 'low', bookings_count: 27,
      contracts_count: 1, programs_count: 2, active_branches: 2,
      notes_ar: 'أداء مستقر في برامج الحج والعمرة الاقتصادية.', notes_en: 'Steady performance across Hajj & Economy Umrah.',
      restrictions: []
    },
    {
      id: 'CMP-MARWA', name_ar: 'شركة المروة للسياحة', name_en: 'Al-Marwa Travel',
      type: 'umrah_tourism', classification: 'tier_b', status: 'active',
      license_no: 'TR-EG-4180', tax_id: 'TAX-612-309', city_ar: 'الإسكندرية', city_en: 'Alexandria',
      quality_score: 72, compliance_score: 75, risk_level: 'medium', bookings_count: 20,
      contracts_count: 1, programs_count: 1, active_branches: 1,
      notes_ar: 'يتطلب متابعة سرعة الرد وتحديث مستند الترخيص.', notes_en: 'Requires response SLA monitoring and license renewal.',
      restrictions: ['branch_approval_required']
    },
    {
      id: 'CMP-SAFWA', name_ar: 'شركة الصفوة لكبار الشخصيات', name_en: 'Al-Safwa VIP Tours',
      type: 'vip_umrah', classification: 'tier_b', status: 'suspended',
      license_no: 'TR-EG-4920', tax_id: 'TAX-778-902', city_ar: 'القاهرة', city_en: 'Cairo',
      quality_score: 64, compliance_score: 58, risk_level: 'high', bookings_count: 13,
      contracts_count: 1, programs_count: 1, active_branches: 1,
      notes_ar: 'موقوفة مؤقتاً لمراجعة شكاوى التأخير وتجديد الضمان البنكي.', notes_en: 'Temporarily suspended pending delay review and bank guarantee renewal.',
      restrictions: ['new_bookings_paused', 'program_publish_blocked']
    }
  ];

  var DEFAULT_APPLICATIONS = [
    {
      id: 'CMP-APP-01', company_name_ar: 'شركة الهدى للسياحة', company_name_en: 'Al-Huda Tourism',
      license_no: 'TR-EG-5501', city_ar: 'المنصورة', city_en: 'Mansoura',
      stage: 'pending_decision', reviewer_ar: 'أحمد الإداري', reviewer_en: 'Ahmed Admin',
      backup_reviewer_ar: 'سارة المراجعة', backup_reviewer_en: 'Sara Reviewer',
      qualification_score: 86, risk_level: 'low', docs_complete_pct: 100,
      submitted_at: '2026-11-27T10:00:00.000Z', overdue: false,
      checklist: [
        { ar: 'السجل التجاري ساري', en: 'Valid Commercial Registry', done: true },
        { ar: 'ترخيص وزارة السياحة', en: 'Ministry of Tourism License', done: true },
        { ar: 'التقييم المالي والضمان', en: 'Financial & Guarantee Check', done: true }
      ],
      notes_ar: 'جاهزة للاعتماد النهائي من الإدارة.', notes_en: 'Ready for final Admin approval.'
    },
    {
      id: 'CMP-APP-02', company_name_ar: 'شركة الفردوس للسياحة الدينية', company_name_en: 'Al-Firdous Religious Tours',
      license_no: 'TR-EG-5612', city_ar: 'طنطا', city_en: 'Tanta',
      stage: 'waiting_docs', reviewer_ar: 'سارة المراجعة', reviewer_en: 'Sara Reviewer',
      backup_reviewer_ar: 'أحمد الإداري', backup_reviewer_en: 'Ahmed Admin',
      qualification_score: 68, risk_level: 'medium', docs_complete_pct: 65,
      submitted_at: '2026-11-24T12:00:00.000Z', overdue: true,
      checklist: [
        { ar: 'السجل التجاري ساري', en: 'Valid Commercial Registry', done: true },
        { ar: 'ترخيص وزارة السياحة', en: 'Ministry of Tourism License', done: false },
        { ar: 'بيان الفروع والمندوبين', en: 'Branches & Contacts List', done: true }
      ],
      notes_ar: 'متأخرة منذ ٦ أيام — بانتظار رفع تجديد الترخيص.', notes_en: 'Overdue 6 days — awaiting renewed license upload.'
    },
    {
      id: 'CMP-REJ-01', company_name_ar: 'شركة الأفق للسفريات', company_name_en: 'Al-Ofoq Travel',
      license_no: 'TR-EG-5199', city_ar: 'طنطا', city_en: 'Tanta',
      stage: 'rejected', reviewer_ar: 'أحمد الإداري', reviewer_en: 'Ahmed Admin',
      backup_reviewer_ar: 'سارة المراجعة', backup_reviewer_en: 'Sara Reviewer',
      qualification_score: 42, risk_level: 'high', docs_complete_pct: 40,
      submitted_at: '2026-11-20T09:00:00.000Z', overdue: false,
      checklist: [
        { ar: 'السجل التجاري ساري', en: 'Valid Commercial Registry', done: false }
      ],
      notes_ar: 'مرفوضة لعدم استيفاء الضمان المالي.', notes_en: 'Rejected due to missing financial guarantee.'
    }
  ];

  var DEFAULT_BRANCHES = [
    { id: 'BR-101', company_id: 'CMP-NOUR', name_ar: 'الفرع الرئيسي — مدينة نصر', name_en: 'HQ — Nasr City', manager_ar: 'طارق السيد', manager_en: 'Tarek El-Sayed', phone: '01011122201', status: 'active', programs_count: 2 },
    { id: 'BR-102', company_id: 'CMP-NOUR', name_ar: 'فرع المهندسين', name_en: 'Mohandessin Branch', manager_ar: 'هاني فؤاد', manager_en: 'Hany Fouad', phone: '01011122202', status: 'active', programs_count: 1 },
    { id: 'BR-201', company_id: 'CMP-RAHMA', name_ar: 'الفرع الرئيسي — الدقي', name_en: 'HQ — Dokki', manager_ar: 'نهى محمود', manager_en: 'Noha Mahmoud', phone: '01011122203', status: 'active', programs_count: 2 },
    { id: 'BR-301', company_id: 'CMP-MARWA', name_ar: 'فرع سموحة — الإسكندرية', name_en: 'Smouha — Alexandria', manager_ar: 'وليد حسن', manager_en: 'Walid Hassan', phone: '01011122204', status: 'restricted', programs_count: 1 }
  ];

  var DEFAULT_CONTACTS = [
    { id: 'CNT-01', company_id: 'CMP-NOUR', name_ar: 'م. خالد المنصور', name_en: 'Eng. Khaled El-Mansour', role_ar: 'جهة اتصال رئيسية', role_en: 'Primary Contact', phone: '01099001101', email: 'khaled@alnour.local', primary: true },
    { id: 'CNT-02', company_id: 'CMP-RAHMA', name_ar: 'أ. سمر عبد الله', name_en: 'Samar Abdullah', role_ar: 'مدير العمليات', role_en: 'Operations Manager', phone: '01099001102', email: 'samar@alrahma.local', primary: true },
    { id: 'CNT-03', company_id: 'CMP-MARWA', name_ar: 'أ. كريم شوقي', name_en: 'Karim Shawky', role_ar: 'مسؤول التعاقدات', role_en: 'Contracts Officer', phone: '01099001103', email: 'karim@almarwa.local', primary: true }
  ];

  var DEFAULT_DOCUMENTS = [
    { id: 'DOC-01', company_id: 'CMP-NOUR', title_ar: 'ترخيص وزارة السياحة ٢٠٢٦', title_en: 'Tourism Ministry License 2026', category: 'license', version: 'v2.1', expires_at: '2027-06-30', status: 'valid' },
    { id: 'DOC-02', company_id: 'CMP-MARWA', title_ar: 'السجل التجاري المحدث', title_en: 'Updated Commercial Registry', category: 'legal', version: 'v1.4', expires_at: '2026-12-18', status: 'expiring_soon' },
    { id: 'DOC-03', company_id: 'CMP-SAFWA', title_ar: 'خطاب الضمان البنكي', title_en: 'Bank Guarantee Letter', category: 'financial', version: 'v1.0', expires_at: '2026-11-10', status: 'expired' }
  ];

  var DEFAULT_CONTRACTS = [
    {
      id: 'CTR-CMP-01', company_id: 'CMP-NOUR', type: 'annual_partnership', version: 'v2.0',
      title_ar: 'عقد شراكة استراتيجية — برامج العمرة والحج', title_en: 'Strategic Partnership — Umrah & Hajj',
      status: 'active', signature_status: 'manual_uploaded', start_date: '2026-01-01', end_date: '2026-12-31',
      clauses_count: 14, obligations_due: 0, notes_ar: 'نسخة موقعة ومعتمدة.', notes_en: 'Signed & approved version.'
    },
    {
      id: 'CTR-CMP-02', company_id: 'CMP-MARWA', type: 'seasonal_umrah', version: 'v1.2',
      title_ar: 'عقد موسم عمرة رمضان وشوال', title_en: 'Ramadan & Shawwal Seasonal Contract',
      status: 'near_renewal', signature_status: 'manual_uploaded', start_date: '2026-01-15', end_date: '2026-12-15',
      clauses_count: 11, obligations_due: 1, notes_ar: 'يقترب من موعد التجديد السنوي.', notes_en: 'Approaching annual renewal.'
    },
    {
      id: 'CTR-CMP-03', company_id: 'CMP-RAHMA', type: 'annual_partnership', version: 'v1.0',
      title_ar: 'اتفاقية تشغيل برامج الحج الاقتصادي', title_en: 'Economy Hajj Operations Contract',
      status: 'pending_approval', signature_status: 'awaiting_signature', start_date: '2026-12-01', end_date: '2027-11-30',
      clauses_count: 12, obligations_due: 0, notes_ar: 'بانتظار اعتماد الإدارة النهائي.', notes_en: 'Awaiting final Admin approval.'
    }
  ];

  var DEFAULT_AGREEMENTS = [
    {
      id: 'AGR-01', company_id: 'CMP-NOUR', title_ar: 'عمولة ثابتة ١٠٪ — برامج النور', title_en: 'Fixed 10% Commission — Al-Nour',
      rule_type: 'fixed', rate_pct: 10.0, priority: 1, scope: 'all_programs',
      effective_from: '2026-01-01', effective_to: '2026-12-31', status: 'approved', published_to_accounts: true
    },
    {
      id: 'AGR-02', company_id: 'CMP-MARWA', title_ar: 'عمولة متدرجة ١٢٪ — برامج العائلة', title_en: 'Tiered 12% Commission — Family Packages',
      rule_type: 'tiered', rate_pct: 12.0, priority: 1, scope: 'program_umrah_family',
      effective_from: '2026-02-01', effective_to: '2026-12-31', status: 'approved', published_to_accounts: true
    },
    {
      id: 'AGR-03', company_id: 'CMP-MARWA', title_ar: 'قاعدة ترويجية ١٠.٥٪ — تداخل زمني مع AGR-02', title_en: 'Promo Rule 10.5% — Overlaps with AGR-02',
      rule_type: 'program_based', rate_pct: 10.5, priority: 2, scope: 'program_umrah_family',
      effective_from: '2026-06-01', effective_to: '2026-12-31', status: 'pending_approval', published_to_accounts: false
    }
  ];

  var DEFAULT_PROGRAMS = [
    {
      id: 'PRG-01', company_id: 'CMP-NOUR', taxonomy: 'umrah', version: 'v2.1',
      title_ar: 'عمرة رجب المميزة (٥ نجوم)', title_en: 'Elite Rajab Umrah (5-Star)',
      hotel_ar: 'فندق فيرمونت مكة', hotel_en: 'Fairmont Makkah',
      transport_ar: 'طيران مباشر + حافلات VIP', transport_en: 'Direct Flight + VIP Coaches',
      base_price: 78000, status: 'active', approval_status: 'approved',
      cancellation_ar: 'استرداد كامل قبل ١٤ يوماً', cancellation_en: 'Full refund 14 days prior'
    },
    {
      id: 'PRG-02', company_id: 'CMP-RAHMA', taxonomy: 'hajj', version: 'v1.3',
      title_ar: 'حج ٢٠٢٦ الاقتصادي', title_en: 'Economy Hajj 2026',
      hotel_ar: 'فندق أجياد مكة', hotel_en: 'Ajyad Makkah Hotel',
      transport_ar: 'طيران اقتصادي + نقل جماعي', transport_en: 'Economy Flight + Group Transfer',
      base_price: 145000, status: 'active', approval_status: 'approved',
      cancellation_ar: 'وفق ضوابط وزارة السياحة', cancellation_en: 'Per Ministry of Tourism policy'
    },
    {
      id: 'PRG-03', company_id: 'CMP-MARWA', taxonomy: 'seasonal', version: 'v1.0',
      title_ar: 'باقة رمضان العائلية', title_en: 'Ramadan Family Package',
      hotel_ar: 'فندق صفوة الغفران', hotel_en: 'Safwat Al-Ghufran Hotel',
      transport_ar: 'طيران مباشر', transport_en: 'Direct Flight',
      base_price: 55000, status: 'pending_approval', approval_status: 'pending_approval',
      cancellation_ar: 'خصم ١٥٪ قبل ٧ أيام', cancellation_en: '15% fee within 7 days'
    }
  ];

  var DEFAULT_TRIPS = [
    { id: 'TRP-501', program_id: 'PRG-01', company_id: 'CMP-NOUR', departure_date: '2026-12-15', return_date: '2026-12-25', total_capacity: 45, reserved_seats: 38, pending_seats: 3, waitlist_count: 0, price: 78000, status: 'active' },
    { id: 'TRP-502', program_id: 'PRG-01', company_id: 'CMP-NOUR', departure_date: '2027-01-05', return_date: '2027-01-15', total_capacity: 40, reserved_seats: 40, pending_seats: 0, waitlist_count: 5, price: 79500, status: 'full' },
    { id: 'TRP-503', program_id: 'PRG-02', company_id: 'CMP-RAHMA', departure_date: '2027-05-20', return_date: '2027-06-05', total_capacity: 60, reserved_seats: 24, pending_seats: 6, waitlist_count: 0, price: 145000, status: 'upcoming' },
    { id: 'TRP-504', program_id: 'PRG-03', company_id: 'CMP-MARWA', departure_date: '2027-03-01', return_date: '2027-03-11', total_capacity: 30, reserved_seats: 12, pending_seats: 2, waitlist_count: 0, price: 55000, status: 'suspended' }
  ];

  var DEFAULT_RISKS = [
    { id: 'RSK-01', company_id: 'CMP-SAFWA', category: 'financial', severity: 'high', probability: 'high', title_ar: 'انتهاء خطاب الضمان البنكي وتكرار التأخير', title_en: 'Expired Bank Guarantee & Repeated Delays', owner_ar: 'إدارة المخاطر', owner_en: 'Risk Ops', status: 'open', remediation_ar: 'إيقاف الحجوزات الجديدة لحين تجديد الضمان.', remediation_en: 'Pause new bookings until guarantee is renewed.' },
    { id: 'RSK-02', company_id: 'CMP-MARWA', category: 'operational', severity: 'medium', probability: 'medium', title_ar: 'تأخر استجابة الشركة على طلبات الغرف (>١٨ ساعة)', title_en: 'Partner Room Confirmation SLA Delay (>18h)', owner_ar: 'متابعة الشركاء', owner_en: 'Partner Ops', status: 'monitoring', remediation_ar: 'مراجعة أسبوعية لاتفاقية مستوى الخدمة.', remediation_en: 'Weekly SLA review.' }
  ];

  var DEFAULT_CASES = [
    { id: 'CCASE-01', company_id: 'CMP-SAFWA', type: 'complaint', severity: 'high', status: 'open', title_ar: 'شكوى تأخير تسكين فندقي — مجموعة VIP', title_en: 'VIP Hotel Check-in Delay Complaint', capa_ar: 'إلزام بتوفير بديل فوري وتحقيق تشغيلي.', capa_en: 'Mandatory immediate room upgrade & root-cause CAPA.' },
    { id: 'CCASE-02', company_id: 'CMP-MARWA', type: 'dispute', severity: 'medium', status: 'in_review', title_ar: 'خلاف حول عمولة باقة العائلة', title_en: 'Family Package Commission Rate Dispute', capa_ar: 'مراجعة تعارض AGR-02 و AGR-03.', capa_en: 'Resolve AGR-02 vs AGR-03 rule conflict.' }
  ];

  var DEFAULT_AUDIT = [
    { id: 'CAUD-01', time_iso: '2026-11-30T10:15:00.000Z', actor_ar: 'مدير النظام', actor_en: 'System Admin', entity: 'CMP-SAFWA', action_ar: 'تعليق الشركة مؤقتاً (active -> suspended)', action_en: 'Suspended company (active -> suspended)', before_val: 'active', after_val: 'suspended', reason: 'Expired guarantee' }
  ];

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && Array.isArray(p.companies)) return p;
      }
    } catch (_) {}
    return {
      companies: clone(DEFAULT_COMPANIES),
      applications: clone(DEFAULT_APPLICATIONS),
      branches: clone(DEFAULT_BRANCHES),
      contacts: clone(DEFAULT_CONTACTS),
      documents: clone(DEFAULT_DOCUMENTS),
      contracts: clone(DEFAULT_CONTRACTS),
      agreements: clone(DEFAULT_AGREEMENTS),
      programs: clone(DEFAULT_PROGRAMS),
      trips: clone(DEFAULT_TRIPS),
      risks: clone(DEFAULT_RISKS),
      cases: clone(DEFAULT_CASES),
      auditLog: clone(DEFAULT_AUDIT),
      savedLayouts: [
        { id: 'hybrid', name_ar: 'العرض الهجين المتوازن', name_en: 'Balanced Hybrid View', hiddenWidgets: [] },
        { id: 'exec', name_ar: 'الموجز التنفيذي', name_en: 'Executive Brief', hiddenWidgets: ['recent_activity'] },
        { id: 'risk', name_ar: 'الرقابة والمخاطر', name_en: 'Compliance & Risk', hiddenWidgets: ['agreements_summary'] }
      ],
      activeLayout: 'hybrid'
    };
  }

  var state = loadState();
  function save() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {} }

  function addAudit(entity, actionAr, actionEn, beforeVal, afterVal, reason) {
    state.auditLog.unshift({
      id: 'CAUD-' + Date.now(),
      time_iso: new Date().toISOString(),
      actor_ar: 'مدير النظام (أنت)',
      actor_en: 'System Admin (You)',
      entity: entity,
      action_ar: actionAr,
      action_en: actionEn,
      before_val: beforeVal || '',
      after_val: afterVal || '',
      reason: reason || ''
    });
    if (state.auditLog.length > 50) state.auditLog.length = 50;
    save();
  }

  function detectDuplicateCompany(name, licenseNo) {
    var n = String(name || '').trim().toLowerCase();
    var l = String(licenseNo || '').trim().toLowerCase();
    return state.companies.find(function (c) {
      return (l && c.license_no.toLowerCase() === l) || (n && (c.name_ar.toLowerCase() === n || c.name_en.toLowerCase() === n));
    }) || null;
  }

  function detectAgreementConflicts() {
    var conflicts = [];
    for (var i = 0; i < state.agreements.length; i++) {
      for (var j = i + 1; j < state.agreements.length; j++) {
        var a = state.agreements[i], b = state.agreements[j];
        if (a.company_id === b.company_id && a.scope === b.scope) {
          conflicts.push({ a: a, b: b });
        }
      }
    }
    return conflicts;
  }

  /* -------------------------------------------------------------------------
     Creating and suspending a company ask the server.

     Both used to invent a row here: an id counted from the length of the local
     list, a licence number made up from a running number, a tax id of 'TAX-NEW',
     quality and compliance scores nobody measured. The company was never in the
     database, and the next sync dropped it. They post now and re-read.
     ------------------------------------------------------------------------- */

  function companiesPost(path, body) {
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) {
      return Promise.reject(new Error('NO_API'));
    }
    return window.AdminWorkspace.apiFetch(path, { method: 'POST', body: JSON.stringify(body || {}) });
  }

  function createCompany(input) {
    var payload = {
      name_ar: input.name_ar || null,
      name_en: input.name_en || null,
      license_number: input.license_no || null,
      phone: input.phone || null,
      email: input.email || null,
      governorate: input.city || null,
      password: input.password || null
    };
    return companiesPost('/api/admin/companies', payload)
      .then(function (res) {
        return syncFromBackend().then(function () { return { ok: true, company: (res && res.company) || null }; });
      })
      .then(null, function (err) { return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' }; });
  }

  function toggleCompanyStatus(cmpId, reason) {
    var st = loadState();
    var cmp = (st.companies || []).find(function (c) { return c.id === cmpId; });
    if (!cmp) return Promise.resolve({ ok: false, error: 'COMPANY_NOT_FOUND' });
    var next = cmp.status === 'active' ? 'suspended' : 'active';
    return companiesPost('/api/admin/companies/' + encodeURIComponent(cmpId) + '/status', { status: next, reason: reason || null })
      .then(function () { return syncFromBackend(); })
      .then(function () { return { ok: true, status: next }; })
      .then(null, function (err) { return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' }; });
  }

  // The decision belongs to the application row: its status, the reviewer and the
  // history the table keeps for exactly this. The local version flipped the page's
  // stage, wrote an audit line, and on approval invented a company from the local
  // list - so the page said a decision was recorded while the row never moved.
  function actOnApplication(appId, decision, note) {
    if (!appId) return Promise.resolve({ ok: false, error: 'NOT_FOUND' });
    return companiesPost('/api/admin/companies/applications/' + encodeURIComponent(appId) + '/decision', {
      decision: decision || null,
      note: note || null
    }).then(function () { return syncFromBackend(); })
      .then(function () { return { ok: true }; })
      .then(null, function (err) { return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' }; });
  }

  // The contract row and the agreement row are the same database row, and the
  // register's approve button posts to the agreement route itself. The local
  // status-flip that used to stand in for it is gone: it changed the page and
  // logged an audit line while the row stayed a draft.

  // approveAgreement set the status and published flag on the page's own list and
  // logged it as done. The approve route was already there and nothing called it.
  function approveAgreement(agrId) {
    if (!agrId) return Promise.resolve({ ok: false, error: 'NOT_FOUND' });
    return companiesPost('/api/admin/companies/agreements/' + encodeURIComponent(agrId) + '/approve', {})
      .then(function () { return syncFromBackend(); })
      .then(function () { return { ok: true }; })
      .then(null, function (err) { return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' }; });
  }

  // A program and its trips are database rows. These three wrote rows here:
  // a program id counted from the local list, a default hotel, a direct flight
  // and a 65,000 price nobody entered; an approval that only changed a status
  // string; and seats counted against a capacity field the page kept itself.
  function createProgram(input) {
    return companiesPost('/api/admin/programs', {
      company_id: input.company_id || null,
      category: input.taxonomy === 'hajj' ? 'hajj' : 'umrah',
      title_ar: input.title || null,
      hotel_tier: input.hotel || null
    }).then(function () { return syncFromBackend(); })
      .then(function () { return { ok: true }; })
      .then(null, function (err) { return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' }; });
  }

  function approveProgram(prgId) {
    return companiesPost('/api/admin/programs/' + encodeURIComponent(prgId) + '/approve', {})
      .then(function () { return syncFromBackend(); })
      .then(function () { return { ok: true }; })
      .then(null, function (err) { return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' }; });
  }

  function reserveTripSeats(tripId, seats) {
    return companiesPost('/api/admin/trips/' + encodeURIComponent(tripId) + '/reserve', { seats: Number(seats) })
      .then(function () { return syncFromBackend(); })
      .then(function () { return { ok: true }; })
      .then(null, function (err) { return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' }; });
  }

  function resetAll() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    state = loadState();
    return state;
  }

  // ------------------------------------------------------------------------
  // Reading the real database
  //
  // GET /api/admin/companies/overview returns the companies with their real
  // counts, the onboarding applications, the programs and the trips. The lists
  // are mapped into the shapes these pages already render, and `state.live`
  // records which parts are real. Everything else on these pages (quality
  // scores, risk levels, branches, documents, agreements, governance, clauses)
  // has no table behind it yet and stays the prototype list.
  // ------------------------------------------------------------------------
  var APP_STAGE = {
    approved: 'approved',
    rejected: 'rejected',
    withdrawn: 'rejected',
    needs_information: 'waiting_docs',
    submitted: 'pending_decision',
    under_review: 'pending_decision',
    resubmitted: 'pending_decision',
    draft: 'draft'
  };
  var TRIP_STATUS = { open: 'active', planned: 'upcoming', full: 'full', departed: 'departed', completed: 'completed', cancelled: 'cancelled' };

  // A page stamped as real data must never print "null" or "undefined". Any
  // display value the database does not hold reads as a dash instead.
  function dash(v) { return (v === null || v === undefined || v === '') ? '—' : v; }
  // Whole-row version: any field the database does not hold reads as a dash,
  // so a concatenation like id + ' • ' + city can never print "undefined".
  function dashRow(row) {
    if (!row || typeof row !== 'object') return row;
    Object.keys(row).forEach(function (k) { row[k] = dash(row[k]); });
    return row;
  }

  async function syncFromBackend() {
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return false;
    try {
      var data = await window.AdminWorkspace.apiFetch('/api/admin/companies/overview', { method: 'GET' });
      if (!data || !data.success || !Array.isArray(data.companies)) {
        window.ADMIN_COMPANIES_LIVE = 'failed';
        try { if (window.AdminWorkspace && window.AdminWorkspace.refresh) window.AdminWorkspace.refresh(); } catch (_) {}
        return false;
      }
      window.ADMIN_COMPANIES_LIVE = 'ok';

      var st = loadState();

      st.companies = data.companies.map(function (c) {
        return {
          id: c.id,
          name_ar: c.name_ar,
          name_en: c.name_en || c.name_ar,
          status: c.status,
          license_no: c.license_number,
          license_expires_on: c.license_expires_on || null,
          commercial_registry: c.commercial_registry || null,
          responsible_person: c.responsible_person || null,
          phone: c.phone || null,
          email: c.email || null,
          city_ar: c.governorate || null,
          city_en: c.governorate || null,
          classification: c.partnership_level || null,
          commission_rate_bp: c.commission_rate_bp,
          commission_rate_percent: c.commission_rate_percent,
          default_deposit_percent: c.default_deposit_percent,
          max_installments: c.max_installments,
          bookings_count: c.bookings_count,
          contracts_count: c.agreements_count,
          programs_count: c.programs_count,
          users_count: c.users_count,
          created_at: c.created_at,
          // No table behind these yet.
          type: null, quality_score: null, compliance_score: null, risk_level: null,
          active_branches: null, tax_id: null, notes_ar: null, notes_en: null, restrictions: []
        };
      });

      st.applications = (data.applications || []).map(function (a) {
        return {
          id: a.id,
          company_id: a.company_id || null,
          company_name_ar: a.proposed_name_ar,
          company_name_en: a.proposed_name_en || a.proposed_name_ar,
          license_no: a.license_number || null,
          responsible_person: a.responsible_person || null,
          phone: a.phone || null,
          email: a.email || null,
          stage: APP_STAGE[a.status] || a.status,
          db_status: a.status,
          submitted_at: a.submitted_at || a.created_at,
          reviewed_at: a.reviewed_at || null,
          notes_ar: a.notes || null,
          notes_en: a.notes || null,
          overdue: false,
          checklist: [],
          // No table behind these yet.
          qualification_score: null, risk_level: null, docs_complete_pct: null,
          reviewer_ar: null, reviewer_en: null, backup_reviewer_ar: null, backup_reviewer_en: null
        };
      });

      st.programs = (data.programs || []).map(function (p) {
        return {
          id: p.id,
          company_id: p.company_id,
          title_ar: p.title_ar,
          title_en: p.title_en || p.title_ar,
          category: p.category,
          tier: p.tier,
          status: p.status,
          duration_days: p.duration_days,
          trips_count: p.trips_count,
          min_price_piastres: p.min_price_piastres,
          approval_status: p.status === 'active' ? 'approved' : (p.status === 'archived' ? 'archived' : 'pending_approval')
        };
      });

      st.trips = (data.trips || []).map(function (t) {
        return {
          id: t.id,
          program_id: t.program_id,
          code: t.code,
          departure_date: t.departure_date,
          return_date: t.return_date,
          total_capacity: t.capacity,
          reserved_seats: t.seats_reserved,
          pending_seats: 0,
          waitlist_count: 0,
          status: TRIP_STATUS[t.status] || t.status,
          db_status: t.status
        };
      });

      // Contracts: the agreements table, mapped into the shape this register
      // already renders. A live agreement whose end date falls inside the next
      // 60 days is the one thing this card can honestly call "near renewal".
      var todayIso = new Date().toISOString().slice(0, 10);
      var renewalCut = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
      st.contracts = (data.agreements || []).map(function (a) {
        var status = a.status;
        if (status === 'active' && a.effective_to && a.effective_to >= todayIso && a.effective_to <= renewalCut) status = 'near_renewal';
        if (status === 'draft') status = 'pending_approval';
        return {
          id: a.id,
          company_id: a.company_id,
          company_name_ar: a.company_name_ar || null,
          type: a.scope,
          version: a.contract_number || null,
          title_ar: a.title,
          title_en: a.title,
          status: status,
          db_status: a.status,
          signature_status: a.signed_at ? 'signed' : 'awaiting_signature',
          start_date: a.effective_from,
          end_date: a.effective_to,
          signed_at: a.signed_at || null,
          // No table behind these yet.
          clauses_count: null, obligations_due: null, notes_ar: null, notes_en: null
        };
      });

      // The agreements register reads the same rows, with the commission rate
      // that is in force for the company today and the register's own word for
      // an agreement that is running: approved and published to Accounts.
      var rateByCompanyId = {};
      (data.companies || []).forEach(function (c) { rateByCompanyId[c.id] = c.commission_rate_percent; });
      st.agreements = (data.agreements || []).map(function (a) {
        var status = a.status === 'active' ? 'approved' : (a.status === 'draft' ? 'pending_approval' : a.status);
        return {
          id: a.id,
          company_id: a.company_id,
          company_name_ar: a.company_name_ar || null,
          title_ar: a.title,
          title_en: a.title,
          contract_number: a.contract_number || null,
          scope: a.scope,
          rate_pct: rateByCompanyId[a.company_id] == null ? null : rateByCompanyId[a.company_id],
          priority: null,
          status: status,
          db_status: a.status,
          published_to_accounts: a.status === 'active',
          effective_from: a.effective_from,
          effective_to: a.effective_to
        };
      });

      st.companies.forEach(function (c) { dashRow(c); });
      st.applications.forEach(function (a) { dashRow(a); });
      st.programs.forEach(function (p) { dashRow(p); });
      st.trips.forEach(function (t) { dashRow(t); });
      st.contracts.forEach(function (c) { dashRow(c); });
      st.agreements.forEach(function (a) { dashRow(a); });

      st.live = { companies: true, applications: true, programs: true, trips: true, contracts: true, agreements: true };
      // The page reads the module-level state, so the mapped copy becomes it.
      state = st;
      save();
      if (window.AdminWorkspace.refresh) window.AdminWorkspace.refresh();
      return true;
    } catch (err) {
      // A refused read is not an empty company list. The shell draws the failure
      // line and no figure at all.
      window.ADMIN_COMPANIES_LIVE = 'failed';
      try { if (window.AdminWorkspace && window.AdminWorkspace.refresh) window.AdminWorkspace.refresh(); } catch (_) {}
      console.warn('[AdminCompaniesData] syncFromBackend failed:', err && err.message);
      return false;
    }
  }

  window.AdminCompaniesData = {
    syncFromBackend: syncFromBackend,
    getState: function () { return state; },
    save: save,
    getCompany: function (id) { return state.companies.find(function (c) { return c.id === id; }) || null; },
    detectDuplicateCompany: detectDuplicateCompany,
    detectAgreementConflicts: detectAgreementConflicts,
    createCompany: createCompany,
    toggleCompanyStatus: toggleCompanyStatus,
    actOnApplication: actOnApplication,
    approveAgreement: approveAgreement,
    createProgram: createProgram,
    approveProgram: approveProgram,
    reserveTripSeats: reserveTripSeats,
    // Nothing published a rule as 'approved': the agreements table holds draft and
    // active, and the register reads active. The filter that looked for 'approved'
    // could never match a row, so it is gone with its caller.
    addAudit: addAudit,
    resetAll: resetAll
  };

  // Read the database as soon as the page is ready. The pages render from the
  // state, so a sync that lands before or after their first render ends in the
  // same place: they re-render once the refresh call goes out.
  function bootSync() {
    try { syncFromBackend(); } catch (_) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootSync);
  else bootSync();
})();


/* ==========================================================================
   Companies & Programs Extended Connected Data:
   Tasks, Data Update Requests, Contract Clauses, Trends & Global Search
   ========================================================================== */
(function () {
  'use strict';
  if (!window.AdminCompaniesData) return;

  var EXT_KEY = 'miqat_adm_cmp_ext_v1';

  var DEFAULT_EXT = {
    tasks: [
      { id: 'CMP-TSK-01', company_id: 'CMP-MARWA', title_ar: 'متابعة تجديد السجل التجاري قبل ١٨ ديسمبر', title_en: 'Follow up Commercial Registry renewal before Dec 18', owner_ar: 'سارة المراجعة', owner_en: 'Sara Reviewer', due: '2026-12-10', status: 'overdue' },
      { id: 'CMP-TSK-02', company_id: 'CMP-SAFWA', title_ar: 'مراجعة خطاب الضمان البنكي البديل', title_en: 'Review replacement Bank Guarantee letter', owner_ar: 'إدارة المخاطر', owner_en: 'Risk Ops', due: '2026-12-05', status: 'open' },
      { id: 'CMP-TSK-03', company_id: 'CMP-RAHMA', title_ar: 'توقيع عقد تشغيل الحج الاقتصادي', title_en: 'Finalize Economy Hajj contract signature', owner_ar: 'أحمد الإداري', owner_en: 'Ahmed Admin', due: '2026-12-03', status: 'open' }
    ],
    dataUpdateRequests: [
      { id: 'UPD-01', company_id: 'CMP-MARWA', field_ar: 'تحديث رقم هاتف فرع سموحة', field_en: 'Update Smouha Branch Phone', new_val: '01099881122', status: 'pending_approval' },
      { id: 'UPD-02', company_id: 'CMP-NOUR', field_ar: 'إضافة جهة اتصال احتياطية', field_en: 'Add Backup Contact', new_val: 'أ. ياسر كمال', status: 'pending_approval' }
    ],
    clauses: [
      { id: 'CLS-01', required: true, title_ar: 'بند حماية بيانات المعتمرين والعملاء', title_en: 'Pilgrim & Customer Data Protection Clause' },
      { id: 'CLS-02', required: true, title_ar: 'بند الالتزام بسقف السعة ومنع الحجز الزائد', title_en: 'Capacity Ceiling & Overselling Prevention Clause' },
      { id: 'CLS-03', required: false, title_ar: 'بند الحوافز الموسمية للرحلات المكتملة', title_en: 'Seasonal Full-Trip Incentive Clause' }
    ],
    trends: []
  };

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function loadExt() {
    try {
      var raw = localStorage.getItem(EXT_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && Array.isArray(p.tasks)) return p;
      }
    } catch (_) {}
    return clone(DEFAULT_EXT);
  }

  var ext = loadExt();
  function saveExt() { try { localStorage.setItem(EXT_KEY, JSON.stringify(ext)); } catch (_) {} }

  function completeTask(taskId) {
    var t = ext.tasks.find(function (x) { return x.id === taskId; });
    if (!t) return null;
    t.status = 'completed';
    saveExt();
    window.AdminCompaniesData.addAudit(t.id, 'إتمام المهمة ' + t.id, 'Completed task ' + t.id, 'open', 'completed', '');
    return t;
  }

  function decideDataUpdate(updId, decision) {
    var u = ext.dataUpdateRequests.find(function (x) { return x.id === updId; });
    if (!u) return null;
    u.status = decision;
    saveExt();
    window.AdminCompaniesData.addAudit(u.id, 'قرار طلب تحديث بيانات ' + u.id + ': ' + decision, 'Data update ' + u.id + ': ' + decision, 'pending_approval', decision, '');
    return u;
  }

  function renewDocument(docId, newDate) {
    var st = window.AdminCompaniesData.getState();
    var doc = st.documents.find(function (d) { return d.id === docId; });
    if (!doc) return null;
    doc.expires_at = newDate || '2027-12-31';
    doc.status = 'valid';
    var verNum = parseFloat(String(doc.version).replace(/[^0-9.]/g, '')) || 1;
    doc.version = 'v' + (verNum + 0.1).toFixed(1);
    window.AdminCompaniesData.addAudit(doc.id, 'تجديد المستند ' + doc.id + ' إلى ' + doc.version, 'Renewed document ' + doc.id + ' to ' + doc.version, 'expired', 'valid', '');
    return doc;
  }

  function globalSearch(query) {
    var q = String(query || '').trim().toLowerCase();
    var st = window.AdminCompaniesData.getState();
    var hits = [];
    if (!q) return hits;
    st.companies.forEach(function (c) {
      if ([c.id, c.name_ar, c.name_en, c.license_no].join(' ').toLowerCase().indexOf(q) !== -1) {
        hits.push({ kind: 'company', id: c.id, title_ar: c.name_ar, title_en: c.name_en, href: 'admin-company-profile.html?id=' + c.id });
      }
    });
    st.applications.forEach(function (a) {
      if ([a.id, a.company_name_ar, a.company_name_en, a.license_no].join(' ').toLowerCase().indexOf(q) !== -1) {
        hits.push({ kind: 'application', id: a.id, title_ar: a.company_name_ar, title_en: a.company_name_en, href: 'admin-companies-applications.html' });
      }
    });
    st.contracts.forEach(function (c) {
      if ([c.id, c.title_ar, c.title_en].join(' ').toLowerCase().indexOf(q) !== -1) {
        hits.push({ kind: 'contract', id: c.id, title_ar: c.title_ar, title_en: c.title_en, href: 'admin-companies-contracts.html' });
      }
    });
    st.programs.forEach(function (p) {
      if ([p.id, p.title_ar, p.title_en].join(' ').toLowerCase().indexOf(q) !== -1) {
        hits.push({ kind: 'program', id: p.id, title_ar: p.title_ar, title_en: p.title_en, href: 'admin-companies-programs.html' });
      }
    });
    return hits;
  }

  var baseReset = window.AdminCompaniesData.resetAll;
  window.AdminCompaniesData.getExt = function () { return ext; };
  window.AdminCompaniesData.completeTask = completeTask;
  window.AdminCompaniesData.decideDataUpdate = decideDataUpdate;
  window.AdminCompaniesData.renewDocument = renewDocument;
  window.AdminCompaniesData.globalSearch = globalSearch;
  window.AdminCompaniesData.resetAll = function () {
    try { localStorage.removeItem(EXT_KEY); } catch (_) {}
    ext = loadExt();
    return baseReset();
  };
})();
