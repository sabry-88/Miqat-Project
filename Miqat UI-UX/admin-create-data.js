/* ==========================================================================
   Miqat Admin Workspace — Page 8: Add Account Connected Data & Sync Engine
   Syncs created accounts, persons & companies with Page 5 (AdminUsersData).
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'miqat_adm_crt_state_v1';

  var PERMISSION_CATALOG = {
    modules: [
      { id: 'control_center', ar: 'مركز التحكم', en: 'Control Center', pages: ['admin-control-center.html', 'admin-system-health.html'], sections: ['kpi_overview', 'live_feed', 'system_alerts'], sensitive: false },
      { id: 'accounts', ar: 'إدارة الحسابات والمالية', en: 'Accounts & Finance', pages: ['admin-accounts-dashboard.html', 'admin-transactions.html', 'admin-payments-ledger.html'], sections: ['collections', 'deposits', 'refunds', 'settlements', 'backups'], sensitive: true },
      { id: 'sales', ar: 'إدارة المبيعات', en: 'Sales Management', pages: ['admin-sales-dashboard.html', 'admin-sales-customers.html', 'admin-sales-compensation.html'], sections: ['targets', 'commissions', 'customer_directory', 'bookings'], sensitive: false },
      { id: 'companies', ar: 'الشركات والبرامج', en: 'Companies & Programs', pages: ['admin-companies-dashboard.html', 'admin-companies-contracts.html', 'admin-companies-programs.html'], sections: ['company_profile', 'branches', 'agreements', 'licenses'], sensitive: false },
      { id: 'users_gov', ar: 'المستخدمون والحوكمة', en: 'Users & Governance', pages: ['admin-users-dashboard.html', 'admin-users-roles.html', 'admin-create-account.html'], sections: ['user_directory', 'role_matrix', 'permission_builder', 'security_audit'], sensitive: true }
    ],
    actions: [
      { id: 'view', ar: 'عرض', en: 'View' },
      { id: 'create', ar: 'إنشاء', en: 'Create' },
      { id: 'edit', ar: 'تعديل', en: 'Edit' },
      { id: 'approve', ar: 'اعتماد', en: 'Approve' },
      { id: 'delete_archive', ar: 'حذف / أرشفة', en: 'Delete / Archive' },
      { id: 'export', ar: 'تصدير', en: 'Export' },
      { id: 'print', ar: 'طباعة', en: 'Print' },
      { id: 'share', ar: 'مشاركة', en: 'Share' },
      { id: 'execute', ar: 'تنفيذ', en: 'Execute' }
    ],
    fields: [
      { id: 'phone_whatsapp', ar: 'الهاتف والواتساب', en: 'Phone & WhatsApp' },
      { id: 'salary_allowances', ar: 'الراتب والبدلات', en: 'Salary & Allowances' },
      { id: 'commissions_bonuses', ar: 'العمولات والمكافآت', en: 'Commissions & Bonuses' },
      { id: 'company_contracts', ar: 'عقود واتفاقيات الشركات', en: 'Company Contracts' },
      { id: 'customer_identity', ar: 'بيانات هوية العميل', en: 'Customer Identity' },
      { id: 'audit_reasons', ar: 'أسباب التدقيق والتعليق', en: 'Audit & Suspension Reasons' }
    ]
  };

  var DEFAULT_STATE = {
    drafts: [
      {
        id: 'DRF-801',
        type: 'sales_employee',
        step: 2,
        title_ar: 'مسودة حساب: كريم عبدالمجيد (مبيعات)',
        title_en: 'Draft: Karim Abdelmageed (Sales)',
        updated_at: '2026-12-01 16:20',
        owner_ar: 'عبدالرحمن المنصور',
        owner_en: 'Abdulrahman Al-Mansour',
        data: {
          full_name_ar: 'كريم عبدالمجيد',
          full_name_en: 'Karim Abdelmageed',
          email: 'karim.sales@miqat.local',
          phone: '01099887766',
          whatsapp: '01099887766',
          job_title_ar: 'أخصائي مبيعات عمرة',
          job_title_en: 'Umrah Sales Specialist',
          department: 'DEP-SLS',
          team: 'فريق الحج والعائلات',
          fixed_salary: 6500,
          monthly_target: 180000
        }
      },
      {
        id: 'DRF-802',
        type: 'company',
        step: 3,
        title_ar: 'مسودة شركة: شركة الفردوس للسياحة',
        title_en: 'Draft: Al-Ferdous Travel Co.',
        updated_at: '2026-12-02 09:45',
        owner_ar: 'عبدالرحمن المنصور',
        owner_en: 'Abdulrahman Al-Mansour',
        data: {
          legal_name_ar: 'شركة الفردوس للسياحة الدينية ش.م.م',
          legal_name_en: 'Al-Ferdous Religious Travel LLC',
          display_name_ar: 'الفردوس للسياحة',
          display_name_en: 'Al-Ferdous Travel',
          cr_number: 'CR-449812',
          tax_id: 'TAX-90123341',
          official_email: 'ops@alferdous.local'
        }
      }
    ],
    templates: [
      {
        id: 'TPL-EXEC',
        name_ar: 'قالب المشرف التنفيذي',
        name_en: 'Executive Admin Template',
        type: 'admin',
        sensitive: true,
        modules: ['control_center', 'sales', 'companies', 'users_gov'],
        actions: ['view', 'create', 'edit', 'approve', 'export'],
        scope: 'organization',
        fieldStates: { phone_whatsapp: 'editable', salary_allowances: 'readonly', commissions_bonuses: 'readonly', company_contracts: 'editable', customer_identity: 'readonly', audit_reasons: 'editable' }
      },
      {
        id: 'TPL-ACC',
        name_ar: 'قالب موظف الحسابات',
        name_en: 'Accounts Employee Template',
        type: 'accounts_employee',
        sensitive: true,
        modules: ['accounts', 'companies'],
        actions: ['view', 'create', 'edit', 'export', 'print'],
        scope: 'department',
        fieldStates: { phone_whatsapp: 'readonly', salary_allowances: 'readonly', commissions_bonuses: 'hidden', company_contracts: 'readonly', customer_identity: 'readonly', audit_reasons: 'editable' }
      },
      {
        id: 'TPL-SLS',
        name_ar: 'قالب موظف المبيعات',
        name_en: 'Sales Employee Template',
        type: 'sales_employee',
        sensitive: false,
        modules: ['sales'],
        actions: ['view', 'create', 'edit', 'share'],
        scope: 'assigned_customers',
        fieldStates: { phone_whatsapp: 'editable', salary_allowances: 'hidden', commissions_bonuses: 'readonly', company_contracts: 'hidden', customer_identity: 'editable', audit_reasons: 'hidden' }
      },
      {
        id: 'TPL-CMP',
        name_ar: 'قالب حساب الشركة المعزول',
        name_en: 'Isolated Company Portal Template',
        type: 'company',
        sensitive: false,
        modules: ['companies'],
        actions: ['view', 'create', 'print'],
        scope: 'company_isolated',
        fieldStates: { phone_whatsapp: 'editable', salary_allowances: 'hidden', commissions_bonuses: 'hidden', company_contracts: 'readonly', customer_identity: 'readonly', audit_reasons: 'hidden' }
      }
    ],
    approvals: [
      {
        id: 'APR-901',
        account_id: 'ACC-PEND-01',
        name_ar: 'عمر السعدني',
        name_en: 'Omar El-Saadany',
        type: 'sales_employee',
        sensitivity: 'standard',
        status: 'under_review',
        requested_by_ar: 'عبدالرحمن المنصور',
        requested_by_en: 'Abdulrahman Al-Mansour',
        created_at: '2026-11-28',
        reason_ar: 'تعيين أخصائي مبيعات جديد مع قاعدة عمولة ٢٪ بعد استيفاء الشروط الثلاثة',
        reason_en: 'New sales specialist onboarding with 2% commission rule (3 conditions enforced)'
      },
      {
        id: 'APR-902',
        account_id: 'CMP-FJR',
        name_ar: 'شركة الفجر للعمرة (حساب شركة)',
        name_en: 'Al-Fajr Umrah Co. (Company)',
        type: 'company',
        sensitivity: 'high',
        status: 'needs_info',
        requested_by_ar: 'نجلاء السبيعي',
        requested_by_en: 'Najla Al-Subaie',
        created_at: '2026-12-01',
        reason_ar: 'بانتظار رفع تجديد السجل التجاري قبل التفعيل النهائي',
        reason_en: 'Awaiting commercial registration renewal upload prior to final activation'
      }
    ],
    invitations: [
      {
        id: 'INV-701',
        account_id: 'ACC-PEND-01',
        name_ar: 'عمر السعدني',
        name_en: 'Omar El-Saadany',
        type: 'sales_employee',
        channel: 'email_whatsapp',
        status: 'sent_expiring',
        expires_at: '2026-12-03 23:59',
        mfa_required: false,
        contact_verified: false
      },
      {
        id: 'INV-702',
        account_id: 'ACC-ADM-02',
        name_ar: 'نجلاء السبيعي',
        name_en: 'Najla Al-Subaie',
        type: 'admin',
        channel: 'email',
        status: 'activated',
        expires_at: '2026-03-20 12:00',
        mfa_required: true,
        contact_verified: true
      }
    ],
    sessions: [
      { id: 'SES-101', account_id: 'ACC-ADM-01', user_ar: 'عبدالرحمن المنصور', user_en: 'Abdulrahman Al-Mansour', device: 'Edge • Windows 11 (Cairo)', ip: '197.54.12.88', last_seen: '2026-12-02 16:50', status: 'active' },
      { id: 'SES-102', account_id: 'ACC-ADM-02', user_ar: 'نجلاء السبيعي', user_en: 'Najla Al-Subaie', device: 'Chrome • macOS (Cairo)', ip: '197.54.18.14', last_seen: '2026-12-02 14:15', status: 'active' },
      { id: 'SES-103', account_id: 'ACC-ACC-01', user_ar: 'محمود الشاذلي', user_en: 'Mahmoud El-Shazly', device: 'Edge • Windows 10 (Office)', ip: '10.20.4.19', last_seen: '2026-12-02 13:05', status: 'active' }
    ],
    commissionHistory: [
      { id: 'COM-H1', target_ar: 'أحمد صبري', target_en: 'Ahmed Sabry', rule_ar: '٢٫٥٪ على برامج الحج المباشرة', rule_en: '2.5% on direct Hajj programs', effective_from: '2026-01-01', effective_to: '2026-09-30', status: 'historical_locked' },
      { id: 'COM-H2', target_ar: 'أحمد صبري', target_en: 'Ahmed Sabry', rule_ar: '٣٪ على برامج الحج + ١٪ حافز تجاوز الهدف', rule_en: '3.0% on Hajj + 1.0% target-exceeded incentive', effective_from: '2026-10-01', effective_to: '', status: 'active' }
    ],
    audit: [
      { id: 'AUD-801', ts: '2026-12-02 11:20', actor_ar: 'عبدالرحمن المنصور', actor_en: 'Abdulrahman Al-Mansour', account_ar: 'عمر السعدني', account_en: 'Omar El-Saadany', type: 'sales_employee', action_ar: 'إرسال دعوة تفعيل (بريد + واتساب)', action_en: 'Activation invitation sent (Email + WhatsApp)', reason_ar: 'استكمال التعيين التجريبي', reason_en: 'Onboarding trial completion', prev_val: 'draft', new_val: 'pending_activation', result: 'success' },
      { id: 'AUD-802', ts: '2026-12-01 15:10', actor_ar: 'عبدالرحمن المنصور', actor_en: 'Abdulrahman Al-Mansour', account_ar: 'منى الدسوقي', account_en: 'Mona El-Desouky', type: 'company', action_ar: 'تقييد نطاق البيانات وعزل الشركات', action_en: 'Restricted data scope & company isolation', reason_ar: 'منع تداخل بيانات شركتين', reason_en: 'Prevent cross-company data exposure', prev_val: 'active', new_val: 'restricted', result: 'approved' },
      { id: 'AUD-803', ts: '2026-11-30 10:05', actor_ar: 'عبدالرحمن المنصور', actor_en: 'Abdulrahman Al-Mansour', account_ar: 'نجلاء السبيعي', account_en: 'Najla Al-Subaie', type: 'admin', action_ar: 'تفعيل المصادقة الثنائية الإلزامية MFA', action_en: 'Enforced mandatory MFA policy', reason_ar: 'حوكمة الحسابات الإدارية الحساسة', reason_en: 'Sensitive admin account governance', prev_val: 'optional', new_val: 'mandatory_mfa', result: 'success' }
    ],
    trend: [
      { ar: 'أغسطس', en: 'Aug', admin: 0, accounts: 1, sales: 2, company: 1 },
      { ar: 'سبتمبر', en: 'Sep', admin: 0, accounts: 0, sales: 3, company: 2 },
      { ar: 'أكتوبر', en: 'Oct', admin: 1, accounts: 1, sales: 2, company: 1 },
      { ar: 'نوفمبر', en: 'Nov', admin: 0, accounts: 1, sales: 4, company: 2 }
    ]
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return clone(DEFAULT_STATE);
      var parsed = JSON.parse(raw);
      return Object.assign(clone(DEFAULT_STATE), parsed);
    } catch (e) {
      return clone(DEFAULT_STATE);
    }
  }

  function save(st) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(st)); } catch (e) {}
    return st;
  }

  function mapPage5Category(cat) {
    if (cat === 'admin') return 'admin';
    if (cat === 'accounts_employee') return 'accounts_employee';
    if (cat === 'sales_employee' || cat === 'pending_applicant') return 'sales_employee';
    if (cat === 'company_rep' || cat === 'company') return 'company';
    return 'other';
  }

  function getUnifiedAccounts(filters) {
    var st = load();
    var uState = window.AdminUsersData ? window.AdminUsersData.getState() : { accounts: [], persons: [], companies: [], roles: [], departments: [] };
    var pMap = {}, rMap = {}, dMap = {}, cMap = {};
    (uState.persons || []).forEach(function (p) { pMap[p.id] = p; });
    (uState.roles || []).forEach(function (r) { rMap[r.id] = r; });
    (uState.departments || []).forEach(function (d) { dMap[d.id] = d; });
    (uState.companies || []).forEach(function (c) { cMap[c.id] = c; });

    var rows = (uState.accounts || []).map(function (a) {
      var p = pMap[a.person_id] || {};
      var r = rMap[a.role_id] || {};
      var d = dMap[a.department_id] || {};
      var c = cMap[a.company_id] || {};
      var mappedType = mapPage5Category(a.category);
      var inv = st.invitations.find(function (i) { return i.account_id === a.id; });
      return {
        id: a.id,
        name_ar: p.name_ar || a.username || a.id,
        name_en: p.name_en || a.username || a.id,
        email: p.email || '',
        phone: p.phone || '',
        type: mappedType,
        role_ar: r.name_ar || a.sub_type || '-',
        role_en: r.name_en || a.sub_type || '-',
        department_id: a.department_id || '',
        department_ar: d.name_ar || '-',
        department_en: d.name_en || '-',
        company_id: a.company_id || '',
        company_ar: c.name_ar || '-',
        company_en: c.name_en || '-',
        status: a.status || 'active',
        activation: a.status === 'pending_activation' ? 'pending' : (a.status === 'no_login' ? 'none' : 'activated'),
        sensitivity: r.sensitive || a.risk === 'high' ? 'high' : 'standard',
        created_at: a.created_at || '2026-11-01',
        invitation_status: inv ? inv.status : (a.status === 'pending_activation' ? 'sent_expiring' : 'activated'),
        mfa: !!a.mfa
      };
    });

    if (!filters) return rows;
    var q = (filters.q || '').trim().toLowerCase();
    return rows.filter(function (row) {
      if (q && (row.name_ar + ' ' + row.name_en + ' ' + row.email + ' ' + row.phone + ' ' + row.id + ' ' + row.role_ar + ' ' + row.role_en).toLowerCase().indexOf(q) === -1) return false;
      if (filters.type && filters.type !== 'all' && row.type !== filters.type) return false;
      if (filters.status && filters.status !== 'all') {
        if (filters.status === 'suspended_restricted' && row.status !== 'suspended' && row.status !== 'restricted') return false;
        else if (filters.status !== 'suspended_restricted' && row.status !== filters.status) return false;
      }
      if (filters.department && filters.department !== 'all' && row.department_id !== filters.department) return false;
      if (filters.company && filters.company !== 'all' && row.company_id !== filters.company) return false;
      if (filters.activation && filters.activation !== 'all' && row.activation !== filters.activation) return false;
      if (filters.sensitivity && filters.sensitivity !== 'all' && row.sensitivity !== filters.sensitivity) return false;
      if (filters.dateFrom && row.created_at < filters.dateFrom) return false;
      if (filters.dateTo && row.created_at > filters.dateTo) return false;
      return true;
    });
  }

  function computeDashboard(filters) {
    var st = load();
    var all = getUnifiedAccounts({});
    var filtered = getUnifiedAccounts(filters || {});
    var byType = { admin: 0, accounts_employee: 0, sales_employee: 0, company: 0, other: 0 };
    var active = 0, pendingRev = 0, pendingAct = 0, suspRest = 0;

    filtered.forEach(function (r) {
      byType[r.type] = (byType[r.type] || 0) + 1;
      if (r.status === 'active') active++;
      if (r.status === 'pending_activation') pendingAct++;
      if (r.status === 'suspended' || r.status === 'restricted') suspRest++;
    });

    pendingRev = st.approvals.filter(function (a) { return a.status === 'under_review' || a.status === 'needs_info'; }).length;
    var expiringInv = st.invitations.filter(function (i) { return i.status === 'sent_expiring'; }).length;

    return {
      totalAll: all.length,
      totalFiltered: filtered.length,
      active: active,
      pendingReview: pendingRev,
      pendingActivation: pendingAct,
      draftsCount: st.drafts.length,
      suspendedRestricted: suspRest,
      expiringInvitations: expiringInv,
      byType: byType,
      rows: filtered,
      approvals: st.approvals,
      invitations: st.invitations,
      drafts: st.drafts,
      audit: st.audit,
      trend: st.trend
    };
  }

  function saveDraft(draft) {
    var st = load();
    var now = new Date().toISOString().slice(0, 16).replace('T', ' ');
    var idx = st.drafts.findIndex(function (d) { return d.id === draft.id; });
    var rec = Object.assign({}, draft, { updated_at: now });
    if (!rec.id) rec.id = 'DRF-' + (800 + st.drafts.length + 1);
    if (idx >= 0) st.drafts[idx] = rec;
    else st.drafts.unshift(rec);
    st.audit.unshift({
      id: 'AUD-' + Date.now().toString().slice(-4),
      ts: now,
      actor_ar: 'عبدالرحمن المنصور',
      actor_en: 'Abdulrahman Al-Mansour',
      account_ar: rec.title_ar,
      account_en: rec.title_en,
      type: rec.type,
      action_ar: 'حفظ مسودة إنشاء حساب',
      action_en: 'Saved account creation draft',
      reason_ar: 'استكمال لاحق',
      reason_en: 'Save for later completion',
      prev_val: '-',
      new_val: 'draft',
      result: 'saved'
    });
    save(st);
    return rec;
  }

  function deleteDraft(id) {
    var st = load();
    st.drafts = st.drafts.filter(function (d) { return d.id !== id; });
    save(st);
  }

  function savePage5State(uSt) {
    try { localStorage.setItem('miqat_adm_usr_state_v1', JSON.stringify(uSt)); } catch (e) {}
  }

  function submitAccountCreation(payload) {
    var st = load();
    var now = new Date().toISOString().slice(0, 16).replace('T', ' ');
    var today = now.slice(0, 10);
    var accId = 'ACC-' + payload.type.slice(0, 3).toUpperCase() + '-' + String(Math.floor(100 + Math.random() * 900));
    var perId = 'PER-' + String(Math.floor(100 + Math.random() * 900));

    // Sync into Page 5 (AdminUsersData) cleanly without duplicates
    if (window.AdminUsersData && window.AdminUsersData.getState) {
      var uSt = window.AdminUsersData.getState();
      uSt.persons.unshift({
        id: perId,
        name_ar: payload.name_ar,
        name_en: payload.name_en || payload.name_ar,
        phone: payload.phone || '',
        email: payload.email || '',
        city_ar: payload.city_ar || 'القاهرة',
        city_en: payload.city_en || 'Cairo',
        lifecycle: payload.requiresApproval ? 'pending' : 'active',
        duplicate_flag: false,
        joined_at: today,
        notes_ar: payload.notes || 'تم إنشاؤه عبر مساحة عمل إنشاء الحساب (صفحة ٨).',
        notes_en: payload.notes || 'Created via Page 8 Add Account workspace.'
      });

      var p5Cat = payload.type === 'company' ? 'company_rep' : payload.type;
      uSt.accounts.unshift({
        id: accId,
        person_id: perId,
        username: payload.username || accId.toLowerCase(),
        category: p5Cat,
        sub_type: payload.sub_type || payload.type,
        role_id: payload.role_id || 'ROL-SLS-AGENT',
        status: payload.requiresApproval ? 'pending_activation' : 'active',
        department_id: payload.department_id || 'DEP-SLS',
        secondary_departments: [],
        company_id: payload.company_id || null,
        branch_ids: [],
        access_level: payload.sensitivity === 'high' ? 'high' : 'standard',
        mfa: !!payload.mfa,
        risk: payload.sensitivity === 'high' ? 'medium' : 'low',
        last_login: null,
        created_at: today,
        attr_mode: 'individual'
      });

      if (payload.type === 'company' && payload.companyObj) {
        uSt.companies.unshift(payload.companyObj);
      }
      savePage5State(uSt);
    }

    if (payload.requiresApproval) {
      st.approvals.unshift({
        id: 'APR-' + Date.now().toString().slice(-4),
        account_id: accId,
        name_ar: payload.name_ar,
        name_en: payload.name_en || payload.name_ar,
        type: payload.type,
        sensitivity: payload.sensitivity || 'standard',
        status: 'under_review',
        requested_by_ar: 'عبدالرحمن المنصور',
        requested_by_en: 'Abdulrahman Al-Mansour',
        created_at: today,
        reason_ar: payload.approvalReasonAr || 'مراجعة واعتماد إنشاء حساب جديد',
        reason_en: payload.approvalReasonEn || 'New account creation review & approval'
      });
    }

    if (payload.sendInvite) {
      st.invitations.unshift({
        id: 'INV-' + Date.now().toString().slice(-4),
        account_id: accId,
        name_ar: payload.name_ar,
        name_en: payload.name_en || payload.name_ar,
        type: payload.type,
        channel: payload.inviteChannel || 'email_whatsapp',
        status: 'sent_expiring',
        expires_at: '2026-12-05 23:59',
        mfa_required: !!payload.mfa,
        contact_verified: false
      });
    }

    if (payload.draftId) {
      st.drafts = st.drafts.filter(function (d) { return d.id !== payload.draftId; });
    }

    // Never store plaintext password in audit log
    st.audit.unshift({
      id: 'AUD-' + Date.now().toString().slice(-4),
      ts: now,
      actor_ar: 'عبدالرحمن المنصور',
      actor_en: 'Abdulrahman Al-Mansour',
      account_ar: payload.name_ar,
      account_en: payload.name_en || payload.name_ar,
      type: payload.type,
      action_ar: 'إنشاء حساب جديد (مع تعيين كلمة مرور أولية آمنة)',
      action_en: 'Created new account (manual initial password set securely)',
      reason_ar: payload.requiresApproval ? 'بانتظار الاعتماد والتفعيل' : 'مفعّل مباشرة',
      reason_en: payload.requiresApproval ? 'Pending approval & activation' : 'Activated immediately',
      prev_val: '-',
      new_val: payload.requiresApproval ? 'pending_activation' : 'active',
      result: 'success'
    });

    save(st);
    return {
      accountId: accId,
      name_ar: payload.name_ar,
      name_en: payload.name_en || payload.name_ar,
      type: payload.type,
      status: payload.requiresApproval ? 'pending_activation' : 'active',
      approvalStatus: payload.requiresApproval ? 'under_review' : 'auto_approved',
      inviteStatus: payload.sendInvite ? 'sent_expiring' : 'manual_activation'
    };
  }

  function detectPermissionConflicts(permConfig, actorIsSuperAdmin) {
    var conflicts = [];
    var mods = permConfig.modules || [];
    var acts = permConfig.actions || [];
    if (!actorIsSuperAdmin && (mods.indexOf('users_gov') >= 0 || acts.indexOf('approve') >= 0)) {
      conflicts.push({
        severity: 'block',
        ar: 'تجاوز سقف التفويض: لا يمكن لغير المشرف العام (Super Admin) منح صلاحيات الحوكمة أو الاعتماد.',
        en: 'Delegation ceiling exceeded: Only Super Admin may grant Governance or Approval permissions.'
      });
    }
    if (mods.indexOf('accounts') >= 0 && acts.indexOf('delete_archive') >= 0) {
      conflicts.push({
        severity: 'warn',
        ar: 'تنبيه حوكمة: الجمع بين وحدة الحسابات وصلاحية الحذف/الأرشفة يتطلب موافقة استثنائية من المشرف العام.',
        en: 'Governance warning: Combining Accounts module with Delete/Archive requires Super Admin exception.'
      });
    }
    if (permConfig.type === 'accounts_employee' && permConfig.allowSalesCommission) {
      conflicts.push({
        severity: 'block',
        ar: 'مخالفة قاعدة عمل: موظفو الحسابات يتقاضون رواتب ثابتة ومكافآت فقط ولا يستحقون عمولات مبيعات.',
        en: 'Business rule violation: Accounts employees receive fixed salary and bonuses only, never Sales commissions.'
      });
    }
    return conflicts;
  }

  function updateApproval(id, nextStatus) {
    var st = load();
    var item = st.approvals.find(function (a) { return a.id === id; });
    if (!item) return;
    var prev = item.status;
    item.status = nextStatus;
    if (nextStatus === 'approved' && window.AdminUsersData) {
      var uSt = window.AdminUsersData.getState();
      var acc = uSt.accounts.find(function (a) { return a.id === item.account_id; });
      if (acc) { acc.status = 'active'; savePage5State(uSt); }
    }
    st.audit.unshift({
      id: 'AUD-' + Date.now().toString().slice(-4),
      ts: new Date().toISOString().slice(0, 16).replace('T', ' '),
      actor_ar: 'عبدالرحمن المنصور',
      actor_en: 'Abdulrahman Al-Mansour',
      account_ar: item.name_ar,
      account_en: item.name_en,
      type: item.type,
      action_ar: nextStatus === 'approved' ? 'اعتماد طلب إنشاء الحساب' : 'رفض/تعديل طلب إنشاء الحساب',
      action_en: nextStatus === 'approved' ? 'Approved account creation request' : 'Rejected/returned account request',
      reason_ar: item.reason_ar,
      reason_en: item.reason_en,
      prev_val: prev,
      new_val: nextStatus,
      result: nextStatus
    });
    save(st);
  }

  function updateInvitation(id, action) {
    var st = load();
    var inv = st.invitations.find(function (i) { return i.id === id; });
    if (!inv) return;
    if (action === 'resend') inv.status = 'sent_expiring';
    else if (action === 'verify') inv.contact_verified = true;
    else if (action === 'activate') { inv.status = 'activated'; inv.contact_verified = true; }
    save(st);
  }

  function revokeSession(id) {
    var st = load();
    var ses = st.sessions.find(function (s) { return s.id === id; });
    if (ses) ses.status = 'revoked';
    save(st);
  }

  function saveTemplate(tpl) {
    var st = load();
    var idx = st.templates.findIndex(function (t) { return t.id === tpl.id; });
    if (idx >= 0) st.templates[idx] = tpl;
    else st.templates.push(tpl);
    save(st);
  }

  function translateEnum(val, en) {
    var map = {
      email_whatsapp: { ar: 'البريد + واتساب', en: 'Email + WhatsApp' },
      email: { ar: 'البريد الإلكتروني', en: 'Email' },
      whatsapp: { ar: 'واتساب', en: 'WhatsApp' },
      global: { ar: 'شامل (كل البيانات)', en: 'Global (All Data)' },
      organization: { ar: 'على مستوى المنظومة', en: 'Organization-Wide' },
      department: { ar: 'القسم فقط', en: 'Department Only' },
      assigned_customers: { ar: 'العملاء المسندون فقط', en: 'Assigned Customers Only' },
      company_isolated: { ar: 'شركة واحدة معزولة', en: 'Isolated Single Company' },
      draft: { ar: 'مسودة', en: 'Draft' },
      pending_activation: { ar: 'بانتظار التفعيل', en: 'Pending Activation' },
      active: { ar: 'نشط', en: 'Active' },
      restricted: { ar: 'مقيد', en: 'Restricted' },
      suspended: { ar: 'معلق', en: 'Suspended' },
      approved: { ar: 'معتمد', en: 'Approved' },
      rejected: { ar: 'مرفوض', en: 'Rejected' },
      optional: { ar: 'اختيارية', en: 'Optional' },
      mandatory_mfa: { ar: 'MFA إلزامية', en: 'Mandatory MFA' },
      historical_locked: { ar: 'مقفل تاريخياً', en: 'Historical Locked' }
    };
    var hit = map[val];
    return hit ? (en ? hit.en : hit.ar) : String(val || '-');
  }

  window.AdminCreateData = {
    CATALOG: PERMISSION_CATALOG,
    translateEnum: translateEnum,
    getState: load,
    saveState: save,
    getUnifiedAccounts: getUnifiedAccounts,
    computeDashboard: computeDashboard,
    saveDraft: saveDraft,
    deleteDraft: deleteDraft,
    submitAccountCreation: submitAccountCreation,
    detectPermissionConflicts: detectPermissionConflicts,
    updateApproval: updateApproval,
    updateInvitation: updateInvitation,
    revokeSession: revokeSession,
    saveTemplate: saveTemplate
  };
})();
