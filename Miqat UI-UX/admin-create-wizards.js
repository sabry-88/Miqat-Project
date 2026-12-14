/* ==========================================================================
   Miqat Admin Workspace — Page 8: 4 Dedicated Account Creation Wizards
   Admin, Accounts Employee, Sales Employee, and Company Account
   ========================================================================== */
(function () {
  'use strict';

  var WIZ_CONFIGS = {
    admin: {
      ar: 'معالج إنشاء حساب إداري',
      en: 'Admin Account Creation Wizard',
      steps: [
        { ar: 'الهوية الشخصية', en: 'Identity' },
        { ar: 'الهوية الإدارية والنطاق', en: 'Admin & Org Scope' },
        { ar: 'التوظيف والمالية', en: 'Employment & Finance' },
        { ar: 'الصلاحيات وسقف التفويض', en: 'Admin Permissions' },
        { ar: 'الأمان والمراجعة', en: 'Security & Review' }
      ],
      defaults: {
        name_ar: '', name_en: '', email: '', phone: '', whatsapp: '', address: '',
        admin_title: 'مدير عمليات تنفيذي', admin_class: 'executive_admin', job_desc: '',
        departments: ['DEP-EXEC'], manager: 'عبدالرحمن المنصور', supervisor: 'نجلاء السبيعي',
        assigned_companies: ['CMP-NOUR', 'CMP-RAHMA'],
        start_date: '2026-12-10', probation: '90', review_date: '2027-03-10', emp_status: 'active',
        salary: 18000, allowances: 3000, bonuses: 0, deductions: 0, pay_schedule: 'monthly', effective_date: '2026-12-10',
        approval_limit: 50000, delegation_ceiling: 'department_only', sensitivity: 'high',
        mfa: true, invite_channel: 'email', init_pass: '', notes: ''
      }
    },
    accounts_employee: {
      ar: 'معالج إنشاء موظف حسابات',
      en: 'Accounts Employee Creation Wizard',
      steps: [
        { ar: 'الملف الشخصي والوثائق', en: 'Personal & Docs' },
        { ar: 'بيانات التوظيف', en: 'Employment Details' },
        { ar: 'المالية (راتب ومكافآت)', en: 'Salary & Bonuses' },
        { ar: 'النطاق التشغيلي والمالي', en: 'Operational Scope' },
        { ar: 'الأمان والمراجعة', en: 'Security & Review' }
      ],
      defaults: {
        name_ar: '', name_en: '', email: '', phone: '', whatsapp: '', address: '', emergency_contact: '', docs_ref: 'ID + Contract',
        job_title: 'محاسب تسويات وتحصيل', job_functions: ['collections', 'settlements'], department: 'DEP-ACC', team: 'التسويات والتحصيل',
        manager: 'محمود الشاذلي', supervisor: 'نجلاء السبيعي', start_date: '2026-12-10', probation: '90', review_date: '2027-03-10',
        fixed_salary: 11000, allowances: 1500, bonuses: 1000, deductions: 0, pay_schedule: 'monthly',
        op_access: ['collections', 'deposits', 'refunds', 'settlements', 'records', 'reports'],
        custody_source: 'الخزينة الرئيسية + CIB', scope_companies: ['CMP-NOUR'], temp_perm_expiry: '',
        emp_fin_visibility: 'readonly', sensitivity: 'high',
        mfa: true, invite_channel: 'email_whatsapp', init_pass: '', notes: ''
      }
    },
    sales_employee: {
      ar: 'معالج إنشاء موظف مبيعات',
      en: 'Sales Employee Creation Wizard',
      steps: [
        { ar: 'الملف الشخصي والتوظيف', en: 'Profile & Employment' },
        { ar: 'التعيينات والنطاق', en: 'Assignments' },
        { ar: 'الأهداف والمؤشرات', en: 'Targets & KPIs' },
        { ar: 'قواعد العمولات والشروط الثلاثة', en: 'Commissions & 3 Rules' },
        { ar: 'صلاحيات المبيعات', en: 'Sales Permissions' },
        { ar: 'الأمان والمراجعة', en: 'Security & Review' }
      ],
      defaults: {
        name_ar: '', name_en: '', email: '', phone: '', whatsapp: '', docs_ref: 'National ID + Sales Agreement',
        job_title: 'أخصائي مبيعات حج وعمرة', team: 'فريق الحج والعائلات', manager: 'أحمد صبري', supervisor: 'سارة منصور', backup_rep: 'سارة منصور',
        companies: ['CMP-NOUR', 'CMP-RAHMA'], programs: 'الحج الاقتصادي، العمرة المميزة', trips: 'رحلة شعبان، رحلة رمضان', effective_date: '2026-12-10',
        daily_target: 15000, weekly_target: 75000, monthly_target: 250000, booking_target: 18,
        fixed_salary: 6500, comm_rate: 2.5, comm_cap: 25000, perf_bonus: 2000, bonus_cap: 8000,
        cond_booking_completed: true, cond_miqat_received: true, cond_company_transferred: true,
        cust_vis: 'assigned_only', field_access: 'standard', allow_export: false, sensitivity: 'standard',
        mfa: false, invite_channel: 'email_whatsapp', init_pass: '', notes: ''
      }
    },
    company: {
      ar: 'معالج إنشاء حساب شركة',
      en: 'Company Account Creation Wizard',
      steps: [
        { ar: 'هوية الشركة', en: 'Company Identity' },
        { ar: 'المقر الرئيسي والفروع', en: 'HQ & Branches' },
        { ar: 'الممثلون والمفوضون', en: 'Representatives' },
        { ar: 'التراخيص والوثائق', en: 'Licenses & Docs' },
        { ar: 'الاتفاقيات والعزل المالي', en: 'Agreements & Isolation' },
        { ar: 'الاعتماد والمراجعة', en: 'Approval & Review' }
      ],
      defaults: {
        name_ar: '', name_en: '', display_name: '', company_type: 'religious_tourism', cr_number: '', tax_id: '', phone: '', email: '', website: '',
        hq_address: '', city: 'القاهرة',
        branches: [{ name: 'الفرع الرئيسي', contact: '01000000000', ops: 'استقبال وتفويج' }],
        reps: [{ name: '', role: 'primary_rep', phone: '', whatsapp: '', email: '', effective: '2026-12-10' }],
        license_no: 'LIC-2026-88', license_expiry: '2027-11-30', renewal_alert: true, doc_status: 'under_review',
        assigned_programs: 'برامج العمرة 4 و 5 نجوم', miqat_share: 12, collection_terms: 'تحصيل إلكتروني خلال 48 ساعة', transfer_terms: 'تحويل أسبوعي بعد تأكيد الرحلة',
        company_logins: 'حساب الممثل الرئيسي + حساب محاسب الشركة', strict_isolation: true,
        workflow_status: 'under_review', sensitivity: 'high',
        mfa: true, invite_channel: 'email_whatsapp', init_pass: '', notes: ''
      }
    }
  };

  var wizState = {
    type: 'admin',
    step: 0,
    draftId: null,
    data: {},
    err: '',
    confirmed: null
  };

  function getLocalizedDefaults(type, en) {
    var base = JSON.parse(JSON.stringify((WIZ_CONFIGS[type] || WIZ_CONFIGS.admin).defaults));
    if (!en) return base;
    var enOverrides = {
      admin: {
        admin_title: 'Executive Operations Director',
        manager: 'Abdulrahman Al-Mansour',
        supervisor: 'Najla Al-Subaie'
      },
      accounts_employee: {
        job_title: 'Settlements & Collections Accountant',
        team: 'Settlements & Collections',
        manager: 'Mahmoud El-Shazly',
        supervisor: 'Najla Al-Subaie',
        custody_source: 'Main Treasury + CIB'
      },
      sales_employee: {
        job_title: 'Hajj & Umrah Sales Specialist',
        team: 'Hajj & Family Sales Team',
        manager: 'Ahmed Sabry',
        supervisor: 'Sara Mansour',
        backup_rep: 'Sara Mansour',
        programs: 'Economy Hajj, Premium Umrah',
        trips: 'Shaban Trip, Ramadan Trip'
      },
      company: {
        city: 'Cairo',
        branches: [{ name: 'Main Branch', contact: '01000000000', ops: 'Reception & Dispatch' }],
        assigned_programs: '4 & 5 Star Umrah Programs',
        collection_terms: 'Electronic collection within 48 hours',
        transfer_terms: 'Weekly transfer after trip confirmation',
        company_logins: 'Primary Representative + Company Accountant'
      }
    };
    return Object.assign(base, enOverrides[type] || {});
  }

  function initWizard(type, draftId) {
    var cfg = WIZ_CONFIGS[type] || WIZ_CONFIGS.admin;
    var en = window.AdminWorkspace && window.AdminWorkspace.isEn();
    wizState.type = type;
    wizState.step = 0;
    wizState.draftId = draftId || null;
    wizState.err = '';
    wizState.confirmed = null;
    wizState.data = getLocalizedDefaults(type, en);

    if (draftId && window.AdminCreateData) {
      var dr = window.AdminCreateData.getState().drafts.find(function (d) { return d.id === draftId; });
      if (dr) {
        wizState.step = Math.min(cfg.steps.length - 1, Math.max(0, dr.step || 0));
        Object.assign(wizState.data, dr.data || {});
        if (dr.data && dr.data.full_name_ar) wizState.data.name_ar = dr.data.full_name_ar;
        if (dr.data && dr.data.full_name_en) wizState.data.name_en = dr.data.full_name_en;
        if (dr.data && dr.data.legal_name_ar) wizState.data.name_ar = dr.data.legal_name_ar;
        if (dr.data && dr.data.legal_name_en) wizState.data.name_en = dr.data.legal_name_en;
        if (dr.data && dr.data.official_email) wizState.data.email = dr.data.official_email;
      }
    }
  }

  function fld(id, label, val, type, ph, req) {
    var AW = window.AdminWorkspace;
    return '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="' + id + '">' + AW.esc(label) + (req ? ' *' : '') + '</label>' +
      '<input id="' + id + '" data-wiz-f="' + id + '" type="' + (type || 'text') + '" class="adm-usr-input" value="' + AW.esc(val == null ? '' : String(val)) + '" placeholder="' + AW.esc(ph || '') + '"></div>';
  }

  function sel(id, label, val, opts) {
    var AW = window.AdminWorkspace;
    return '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="' + id + '">' + AW.esc(label) + '</label>' +
      '<select id="' + id + '" data-wiz-f="' + id + '" class="adm-usr-select">' +
      opts.map(function (o) { return '<option value="' + AW.esc(o.v) + '"' + (val === o.v ? ' selected' : '') + '>' + AW.esc(o.l) + '</option>'; }).join('') +
      '</select></div>';
  }

  function txt(id, label, val, ph) {
    var AW = window.AdminWorkspace;
    return '<div class="adm-crt-field adm-crt-field-full"><label class="adm-usr-kpi-label" for="' + id + '">' + AW.esc(label) + '</label>' +
      '<textarea id="' + id + '" data-wiz-f="' + id + '" class="adm-crt-textarea" placeholder="' + AW.esc(ph || '') + '">' + AW.esc(val || '') + '</textarea></div>';
  }

  function renderStepBody(en) {
    var AW = window.AdminWorkspace, D = window.AdminCreateData, st = wizState.data, t = wizState.type, s = wizState.step;
    var cfg = WIZ_CONFIGS[t];
    var isLast = s === cfg.steps.length - 1;

    if (isLast) {
      return '<div style="display:grid;gap:0.85rem;">' +
        '<div class="adm-crt-inner-card" style="display:grid;gap:0.65rem;">' +
          '<h3 class="sls-card-title">' + AW.esc(en ? 'Credentials, MFA & Invitation' : 'بيانات الدخول والمصادقة والدعوة') + '</h3>' +
          '<div class="adm-crt-form-grid">' +
            fld('init_pass', en ? 'Initial Password (Super Admin Manual Entry)' : 'كلمة المرور الأولية (إدخال يدوي للمشرف العام)', st.init_pass, 'password', en ? 'Minimum 10 characters (never logged)' : '١٠ أحرف على الأقل (لا تُحفظ في السجلات)', true) +
            sel('invite_channel', en ? 'Invitation Channel' : 'قناة إرسال الدعوة', st.invite_channel, [
              { v: 'email_whatsapp', l: en ? 'Email + WhatsApp (Expiring Link)' : 'البريد الإلكتروني + واتساب (رابط مؤقت)' },
              { v: 'email', l: en ? 'Email Only' : 'البريد الإلكتروني فقط' },
              { v: 'whatsapp', l: en ? 'WhatsApp Only' : 'واتساب فقط' }
            ]) +
          '</div>' +
          '<label class="adm-usr-check-label" style="display:inline-flex;align-items:center;gap:0.45rem;width:auto;">' +
            '<input type="checkbox" class="adm-usr-check" id="wiz-mfa"' + (st.mfa ? ' checked' : '') + (t === 'admin' ? ' disabled' : '') + '>' +
            '<span>' + AW.esc(t === 'admin'
              ? (en ? 'Mandatory MFA Enabled (Required for Admin accounts)' : 'المصادقة الثنائية MFA إلزامية للحسابات الإدارية')
              : (en ? 'Require Two-Factor Authentication (MFA)' : 'تفعيل المصادقة الثنائية (MFA) عند التفعيل')) + '</span>' +
          '</label>' +
        '</div>' +
        '<div class="adm-crt-inner-card" style="display:grid;gap:0.85rem;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
            '<h3 class="sls-card-title">' + AW.esc(en ? 'Pre-Submission Review Summary' : 'ملخص المراجعة النهائية قبل الإنشاء') + '</h3>' +
            '<span class="status-pill status-pill-navy">' + AW.esc(window.AdminCreateShell.typeLabel(t, en)) + '</span>' +
          '</div>' +
          '<div class="adm-crt-form-grid">' +
            '<div style="padding:0.75rem;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-surface);display:grid;gap:0.35rem;font-size:0.82rem;">' +
              '<strong style="color:var(--color-primary);">' + AW.esc(en ? '1. Identity & Contact' : '١. الهوية وبيانات التواصل') + '</strong>' +
              '<div><span style="color:var(--color-text-muted);">' + AW.esc(en ? 'Name: ' : 'الاسم: ') + '</span><strong>' + AW.esc(st.name_ar || st.name_en || '-') + '</strong></div>' +
              '<div><span style="color:var(--color-text-muted);">' + AW.esc(en ? 'Email: ' : 'البريد: ') + '</span>' + AW.esc(st.email || '-') + '</div>' +
              '<div><span style="color:var(--color-text-muted);">' + AW.esc(en ? 'Phone: ' : 'الهاتف: ') + '</span>' + AW.esc(st.phone || '-') + '</div>' +
            '</div>' +
            '<div style="padding:0.75rem;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-surface);display:grid;gap:0.35rem;font-size:0.82rem;">' +
              '<strong style="color:var(--color-primary);">' + AW.esc(en ? '2. Governance & Security Policy' : '٢. الحوكمة وسياسة الأمان') + '</strong>' +
              '<div><span style="color:var(--color-text-muted);">' + AW.esc(en ? 'Sensitivity: ' : 'الحساسية: ') + '</span>' + AW.esc(st.sensitivity === 'high' ? (en ? 'High (Requires Review)' : 'عالية (يتطلب مراجعة)') : (en ? 'Standard' : 'قياسية')) + '</div>' +
              '<div><span style="color:var(--color-text-muted);">' + AW.esc(en ? 'MFA Policy: ' : 'المصادقة الثنائية: ') + '</span>' + AW.esc(st.mfa ? (en ? 'Required' : 'إلزامية') : (en ? 'Optional' : 'اختيارية')) + '</div>' +
              '<div><span style="color:var(--color-text-muted);">' + AW.esc(en ? 'Invitation: ' : 'الدعوة: ') + '</span>' + AW.esc(D.translateEnum(st.invite_channel, en)) + '</div>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:0.45rem;padding-top:0.5rem;border-top:1px solid var(--color-border-subtle);">' +
            cfg.steps.slice(0, -1).map(function (stObj, idx) {
              return '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-wiz-jump="' + idx + '">' + AW.esc((en ? 'Edit: ' : 'تعديل: ') + (en ? stObj.en : stObj.ar)) + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
      '</div>';
    }

    if (t === 'admin') {
      if (s === 0) return '<div class="adm-crt-form-grid">' +
        fld('name_ar', en ? 'Full Name (Arabic)' : 'الاسم الكامل (بالعربية)', st.name_ar, 'text', en ? 'e.g. Tariq Al-Mansour' : 'مثال: طارق المنصور', true) +
        fld('name_en', en ? 'Full Name (English)' : 'الاسم الكامل (بالإنجليزية)', st.name_en, 'text', 'Tariq Al-Mansour') +
        fld('email', en ? 'Official Email' : 'البريد الإلكتروني الرسمي', st.email, 'email', 'admin@miqat.local', true) +
        fld('phone', en ? 'Phone Number' : 'رقم الهاتف', st.phone, 'tel', '01000000000', true) +
        fld('whatsapp', en ? 'WhatsApp Number' : 'رقم الواتساب', st.whatsapp, 'tel', '01000000000') +
        fld('address', en ? 'Address' : 'العنوان', st.address, 'text', en ? 'Cairo, Egypt' : 'القاهرة، مصر') +
      '</div>';
      if (s === 1) return '<div class="adm-crt-form-grid">' +
        fld('admin_title', en ? 'Administrative Title' : 'المسمى الإداري', st.admin_title, 'text', '') +
        sel('admin_class', en ? 'Admin Classification' : 'التصنيف الإداري', st.admin_class, [
          { v: 'executive_admin', l: en ? 'Executive Admin' : 'مدير تنفيذي' },
          { v: 'operations_admin', l: en ? 'Operations Admin' : 'مدير عمليات' },
          { v: 'governance_admin', l: en ? 'Governance Admin' : 'مشرف حوكمة' }
        ]) +
        fld('manager', en ? 'Direct Manager' : 'المدير المباشر', st.manager, 'text', '') +
        fld('supervisor', en ? 'Supervisor' : 'المشرف', st.supervisor, 'text', '') +
        txt('job_desc', en ? 'Responsibilities & Job Description' : 'المسؤوليات والوصف الوظيفي', st.job_desc, en ? 'Describe administrative responsibilities and operational areas...' : 'اذكر المسؤوليات الإدارية والنطاق التشغيلي...') +
      '</div>';
      if (s === 2) return '<div class="adm-crt-form-grid">' +
        fld('start_date', en ? 'Start Date' : 'تاريخ البدء', st.start_date, 'date') +
        fld('probation', en ? 'Probation (Days)' : 'فترة التجربة (أيام)', st.probation, 'number') +
        fld('review_date', en ? 'Review Date' : 'تاريخ التقييم', st.review_date, 'date') +
        fld('salary', en ? 'Base Salary (EGP)' : 'الراتب الأساسي (ج.م)', st.salary, 'number') +
        fld('allowances', en ? 'Allowances (EGP)' : 'البدلات (ج.م)', st.allowances, 'number') +
        fld('deductions', en ? 'Deductions (EGP)' : 'الاستقطاعات (ج.م)', st.deductions, 'number') +
      '</div>';
      if (s === 3) return '<div style="display:grid;gap:0.75rem;">' +
        '<div class="adm-crt-inner-card"><strong>' + AW.esc(en ? 'Super Admin Governance Rule:' : 'قاعدة الحوكمة الإلزامية:') + '</strong> ' +
        AW.esc(en ? 'Only Super Admin creates Admin accounts and sets delegation ceilings.' : 'مدير النظام الأعلى فقط ينشئ الحسابات الإدارية ويحدد سقف التفويض، ولا يمكن لأي مشرف منح صلاحية تتجاوز صلاحياته.') + '</div>' +
        '<div class="adm-crt-form-grid">' +
          fld('approval_limit', en ? 'Financial Approval Limit (EGP)' : 'حد الاعتماد المالي (ج.م)', st.approval_limit, 'number') +
          sel('delegation_ceiling', en ? 'Delegation Ceiling' : 'سقف التفويض', st.delegation_ceiling, [
            { v: 'department_only', l: en ? 'Assigned Departments Only' : 'الأقسام المعينة فقط' },
            { v: 'organization', l: en ? 'Organization Wide (Requires Super Admin)' : 'على مستوى المنظومة (يتطلب اعتماد مدير النظام الأعلى)' }
          ]) +
        '</div>' +
      '</div>';
    }

    if (t === 'accounts_employee') {
      if (s === 0) return '<div class="adm-crt-form-grid">' +
        fld('name_ar', en ? 'Full Name (Arabic)' : 'الاسم الكامل (بالعربية)', st.name_ar, 'text', '', true) +
        fld('name_en', en ? 'Full Name (English)' : 'الاسم الكامل (بالإنجليزية)', st.name_en, 'text', '') +
        fld('email', en ? 'Email' : 'البريد الإلكتروني', st.email, 'email', '', true) +
        fld('phone', en ? 'Phone' : 'الهاتف', st.phone, 'tel', '', true) +
        fld('whatsapp', en ? 'WhatsApp' : 'واتساب', st.whatsapp, 'tel', '') +
        fld('emergency_contact', en ? 'Emergency Contact' : 'جهة اتصال الطوارئ', st.emergency_contact, 'text', '') +
      '</div>';
      if (s === 1) return '<div class="adm-crt-form-grid">' +
        fld('job_title', en ? 'Job Title' : 'المسمى الوظيفي', st.job_title, 'text') +
        fld('team', en ? 'Team' : 'الفريق', st.team, 'text') +
        fld('manager', en ? 'Manager' : 'المدير', st.manager, 'text') +
        fld('supervisor', en ? 'Supervisor' : 'المشرف', st.supervisor, 'text') +
        fld('start_date', en ? 'Start Date' : 'تاريخ التعيين', st.start_date, 'date') +
        fld('probation', en ? 'Probation (Days)' : 'فترة التجربة (أيام)', st.probation, 'number') +
      '</div>';
      if (s === 2) return '<div style="display:grid;gap:0.75rem;">' +
        '<div class="adm-crt-inner-card"><strong>' + AW.esc(en ? 'Mandatory Compensation Policy:' : 'سياسة التعويضات الإلزامية:') + '</strong> ' +
        AW.esc(en ? 'Accounts employees receive fixed salaries and may receive bonuses. Sales commissions are permanently disabled for Accounts roles.' : 'موظفو الحسابات يتقاضون رواتب ثابتة وقد يحصلون على مكافآت، ولا يستحقون عمولات مبيعات نهائياً.') + '</div>' +
        '<div class="adm-crt-form-grid">' +
          fld('fixed_salary', en ? 'Fixed Salary (EGP)' : 'الراتب الثابت (ج.م)', st.fixed_salary, 'number') +
          fld('allowances', en ? 'Allowances (EGP)' : 'البدلات (ج.م)', st.allowances, 'number') +
          fld('bonuses', en ? 'Eligible Performance Bonus (EGP)' : 'المكافآت التقديرية (ج.م)', st.bonuses, 'number') +
          fld('deductions', en ? 'Deductions (EGP)' : 'الاستقطاعات (ج.م)', st.deductions, 'number') +
        '</div>' +
      '</div>';
      if (s === 3) return '<div class="adm-crt-form-grid">' +
        fld('custody_source', en ? 'Cash Custody & Financial Accounts' : 'مصادر العهدة والحسابات المالية', st.custody_source, 'text') +
        sel('emp_fin_visibility', en ? 'Employee Financial Data Visibility' : 'صلاحية الاطلاع على رواتب الموظفين', st.emp_fin_visibility, [
          { v: 'hidden', l: en ? 'Hidden' : 'مخفي' },
          { v: 'readonly', l: en ? 'Read-Only' : 'للقراءة فقط' }
        ]) +
        fld('temp_perm_expiry', en ? 'Temporary Permission Expiry (Optional)' : 'انتهاء الصلاحية المؤقتة (اختياري)', st.temp_perm_expiry, 'date') +
        txt('notes', en ? 'Operational Scope Notes (Collections, Refunds, Settlements, Backups)' : 'ملاحظات النطاق التشغيلي (التحصيل، المرتجعات، التسويات، النسخ الاحتياطي)', st.notes) +
      '</div>';
    }

    if (t === 'sales_employee') {
      if (s === 0) return '<div class="adm-crt-form-grid">' +
        fld('name_ar', en ? 'Full Name (Arabic)' : 'الاسم الكامل (بالعربية)', st.name_ar, 'text', '', true) +
        fld('name_en', en ? 'Full Name (English)' : 'الاسم الكامل (بالإنجليزية)', st.name_en, 'text', '') +
        fld('email', en ? 'Email' : 'البريد الإلكتروني', st.email, 'email', '', true) +
        fld('phone', en ? 'Phone' : 'الهاتف', st.phone, 'tel', '', true) +
        fld('whatsapp', en ? 'WhatsApp' : 'واتساب', st.whatsapp, 'tel', '') +
        fld('job_title', en ? 'Sales Title' : 'المسمى البيعي', st.job_title, 'text') +
        fld('team', en ? 'Sales Team' : 'فريق المبيعات', st.team, 'text') +
        fld('backup_rep', en ? 'Backup Coverage' : 'الموظف البديل عند الإجازة', st.backup_rep, 'text') +
      '</div>';
      if (s === 1) return '<div class="adm-crt-form-grid">' +
        fld('programs', en ? 'Assigned Programs' : 'البرامج المسندة', st.programs, 'text') +
        fld('trips', en ? 'Assigned Trips' : 'الرحلات المسندة', st.trips, 'text') +
        fld('effective_date', en ? 'Assignment Effective Date' : 'تاريخ سريان التعيين', st.effective_date, 'date') +
        txt('notes', en ? 'Customer & Booking Assignment Rules' : 'قواعد إسناد العملاء والحجوزات', st.notes) +
      '</div>';
      if (s === 2) return '<div class="adm-crt-form-grid">' +
        fld('daily_target', en ? 'Daily Target (EGP)' : 'الهدف اليومي (ج.م)', st.daily_target, 'number') +
        fld('weekly_target', en ? 'Weekly Target (EGP)' : 'الهدف الأسبوعي (ج.م)', st.weekly_target, 'number') +
        fld('monthly_target', en ? 'Monthly Target (EGP)' : 'الهدف الشهري (ج.م)', st.monthly_target, 'number') +
        fld('booking_target', en ? 'Monthly Booking Count Target' : 'هدف عدد الحجوزات الشهري', st.booking_target, 'number') +
      '</div>';
      if (s === 3) {
        var hist = D.getState().commissionHistory;
        return '<div style="display:grid;gap:0.85rem;">' +
          '<div class="adm-crt-form-grid">' +
            fld('fixed_salary', en ? 'Fixed Salary (EGP)' : 'الراتب الثابت (ج.م)', st.fixed_salary, 'number') +
            fld('comm_rate', en ? 'Sales Commission Rate (%)' : 'نسبة عمولة المبيعات (%)', st.comm_rate, 'number') +
            fld('comm_cap', en ? 'Commission Cap (EGP)' : 'سقف العمولة (ج.م)', st.comm_cap, 'number') +
            fld('perf_bonus', en ? 'Separate Performance Bonus (EGP)' : 'مكافأة الأداء المنفصلة (ج.م)', st.perf_bonus, 'number') +
          '</div>' +
          '<div class="adm-crt-inner-card" style="display:grid;gap:0.45rem;">' +
            '<h3 class="sls-card-title">' + AW.esc(en ? 'Mandatory Commission Eligibility Conditions (All 3 Required)' : 'شروط استحقاق عمولة المبيعات الإلزامية (يجب تحقق الثلاثة معاً)') + '</h3>' +
            '<label class="adm-usr-check-label" style="display:flex;align-items:center;gap:0.45rem;width:auto;"><input type="checkbox" class="adm-usr-check" data-cond="cond_booking_completed"' + (st.cond_booking_completed ? ' checked' : '') + '><span>' + AW.esc(en ? '1. The booking is actually completed.' : '١. إتمام الحجز فعلياً.') + '</span></label>' +
            '<label class="adm-usr-check-label" style="display:flex;align-items:center;gap:0.45rem;width:auto;"><input type="checkbox" class="adm-usr-check" data-cond="cond_miqat_received"' + (st.cond_miqat_received ? ' checked' : '') + '><span>' + AW.esc(en ? '2. Miqat has actually received its own commission.' : '٢. استلام شركة ميقات لعمولتها فعلياً.') + '</span></label>' +
            '<label class="adm-usr-check-label" style="display:flex;align-items:center;gap:0.45rem;width:auto;"><input type="checkbox" class="adm-usr-check" data-cond="cond_company_transferred"' + (st.cond_company_transferred ? ' checked' : '') + '><span>' + AW.esc(en ? '3. The remaining booking amount has been transferred to the signed company.' : '٣. تحويل باقي مبلغ الحجز إلى الشركة التي تعاقد معها العميل.') + '</span></label>' +
          '</div>' +
          '<div class="adm-crt-inner-card" style="display:grid;gap:0.4rem;">' +
            '<strong style="font-size:0.82rem;">' + AW.esc(en ? 'Historical Commission Rules (Preserved by Effective Date)' : 'سجل قواعد العمولات التاريخية (محفوظة ولا تُمس بأثر رجعي)') + '</strong>' +
            '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr><th>' + AW.esc(en ? 'Rule' : 'القاعدة') + '</th><th>' + AW.esc(en ? 'From' : 'من') + '</th><th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th></tr></thead><tbody>' +
              hist.map(function (h) { return '<tr><td>' + AW.esc(en ? h.rule_en : h.rule_ar) + '</td><td>' + AW.esc(AW.formatDate(h.effective_from)) + '</td><td>' + AW.esc(D.translateEnum(h.status, en)) + '</td></tr>'; }).join('') +
            '</tbody></table></div>' +
          '</div>' +
        '</div>';
      }
      if (s === 4) return '<div class="adm-crt-form-grid">' +
        sel('cust_vis', en ? 'Customer Visibility Scope' : 'نطاق رؤية العملاء', st.cust_vis, [
          { v: 'assigned_only', l: en ? 'Assigned Customers Only' : 'العملاء المسندون فقط' },
          { v: 'team', l: en ? 'Team Customers' : 'عملاء الفريق' }
        ]) +
        sel('field_access', en ? 'Customer Field Access' : 'صلاحية حقول العميل', st.field_access, [
          { v: 'standard', l: en ? 'Standard (Phone & Email Editable)' : 'قياسي (الهاتف والبريد قابلان للتعديل)' },
          { v: 'masked', l: en ? 'Masked Contact Info' : 'إخفاء بيانات التواصل المباشر' }
        ]) +
      '</div>';
    }

    if (t === 'company') {
      if (s === 0) return '<div class="adm-crt-form-grid">' +
        fld('name_ar', en ? 'Legal Company Name (Arabic)' : 'الاسم القانوني للشركة (عربي)', st.name_ar, 'text', '', true) +
        fld('name_en', en ? 'Legal Company Name (English)' : 'الاسم القانوني للشركة (إنجليزي)', st.name_en, 'text', '') +
        fld('display_name', en ? 'Display Name' : 'الاسم التجاري الظاهر', st.display_name, 'text') +
        fld('cr_number', en ? 'Commercial Registration' : 'السجل التجاري', st.cr_number, 'text', '', true) +
        fld('tax_id', en ? 'Tax Identifier' : 'الرقم الضريبي', st.tax_id, 'text') +
        fld('email', en ? 'Official Email' : 'البريد الرسمي', st.email, 'email', '', true) +
        fld('phone', en ? 'Official Phone' : 'الهاتف الرسمي', st.phone, 'tel', '', true) +
        fld('website', en ? 'Website' : 'الموقع الإلكتروني', st.website, 'url', 'https://') +
      '</div>';
      if (s === 1) return '<div style="display:grid;gap:0.75rem;">' +
        '<div class="adm-crt-form-grid">' +
          fld('hq_address', en ? 'Headquarters Address' : 'عنوان المقر الرئيسي', st.hq_address, 'text') +
          fld('city', en ? 'City' : 'المدينة', st.city, 'text') +
        '</div>' +
        '<div class="adm-crt-inner-card" style="display:grid;gap:0.5rem;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;"><strong>' + AW.esc(en ? 'Company Branches (' + st.branches.length + ')' : 'فروع الشركة (' + AW.formatNumber(st.branches.length) + ')') + '</strong>' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="wiz-add-branch">' + AW.esc(en ? '+ Add Branch' : '+ إضافة فرع') + '</button></div>' +
          st.branches.map(function (b, idx) {
            return '<div style="font-size:0.8rem;padding:0.4rem 0.6rem;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-surface);">' +
              AW.esc((idx + 1) + '. ' + b.name + ' — ' + b.contact + ' (' + b.ops + ')') + '</div>';
          }).join('') +
        '</div>' +
      '</div>';
      if (s === 2) return '<div style="display:grid;gap:0.75rem;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;"><strong>' + AW.esc(en ? 'Authorized Representatives (' + st.reps.length + ')' : 'الممثلون والمفوضون (' + AW.formatNumber(st.reps.length) + ')') + '</strong>' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="wiz-add-rep">' + AW.esc(en ? '+ Add Representative' : '+ إضافة ممثل') + '</button></div>' +
        st.reps.map(function (r, idx) {
          return '<div class="adm-crt-inner-card adm-crt-form-grid">' +
            '<div><label class="adm-usr-kpi-label">' + AW.esc(en ? 'Representative Name #' + (idx + 1) : 'اسم الممثل #' + AW.formatNumber(idx + 1)) + '</label><input type="text" class="adm-usr-input" data-rep-idx="' + idx + '" data-rep-k="name" value="' + AW.esc(r.name) + '"></div>' +
            '<div><label class="adm-usr-kpi-label">' + AW.esc(en ? 'Role' : 'الصفة') + '</label><select class="adm-usr-select" data-rep-idx="' + idx + '" data-rep-k="role"><option value="primary_rep"' + (r.role === 'primary_rep' ? ' selected' : '') + '>' + AW.esc(en ? 'Primary Representative' : 'ممثل رئيسي') + '</option><option value="alternate_rep"' + (r.role === 'alternate_rep' ? ' selected' : '') + '>' + AW.esc(en ? 'Alternate Representative' : 'ممثل بديل') + '</option><option value="legal_delegate"' + (r.role === 'legal_delegate' ? ' selected' : '') + '>' + AW.esc(en ? 'Legal Delegate' : 'مفوض قانوني') + '</option></select></div>' +
            '<div><label class="adm-usr-kpi-label">' + AW.esc(en ? 'Phone / WhatsApp' : 'الهاتف / واتساب') + '</label><input type="tel" class="adm-usr-input" data-rep-idx="' + idx + '" data-rep-k="phone" value="' + AW.esc(r.phone) + '"></div>' +
            '<div><label class="adm-usr-kpi-label">' + AW.esc(en ? 'Email' : 'البريد') + '</label><input type="email" class="adm-usr-input" data-rep-idx="' + idx + '" data-rep-k="email" value="' + AW.esc(r.email) + '"></div>' +
          '</div>';
        }).join('') +
      '</div>';
      if (s === 3) return '<div class="adm-crt-form-grid">' +
        fld('license_no', en ? 'Tourism License Number' : 'رقم الترخيص السياحي', st.license_no, 'text') +
        fld('license_expiry', en ? 'License Expiry Date' : 'تاريخ انتهاء الترخيص', st.license_expiry, 'date') +
        sel('doc_status', en ? 'Document Review Status' : 'حالة مراجعة الوثائق', st.doc_status, [
          { v: 'under_review', l: en ? 'Under Review' : 'قيد المراجعة' },
          { v: 'approved', l: en ? 'Approved' : 'معتمد' },
          { v: 'needs_info', l: en ? 'Needs Information' : 'يحتاج استكمال' }
        ]) +
      '</div>';
      if (s === 4) return '<div style="display:grid;gap:0.75rem;">' +
        '<div class="adm-crt-inner-card"><strong>' + AW.esc(en ? 'Strict Company Data Isolation:' : 'سياسة عزل بيانات الشركات:') + '</strong> ' +
        AW.esc(en ? 'Company login accounts are strictly isolated and can never access another company\'s bookings, contracts, or financial records.' : 'حسابات دخول الشركة معزولة تماماً ولا يمكن لأي شركة الاطلاع على بيانات أو عقود أو مدفوعات شركة أخرى.') + '</div>' +
        '<div class="adm-crt-form-grid">' +
          fld('assigned_programs', en ? 'Assigned Programs & Trips' : 'البرامج والرحلات المسندة', st.assigned_programs, 'text') +
          fld('miqat_share', en ? 'Miqat Commission Share (%)' : 'نسبة عمولة ميقات (%)', st.miqat_share, 'number') +
          fld('collection_terms', en ? 'Collection Terms' : 'شروط التحصيل', st.collection_terms, 'text') +
          fld('transfer_terms', en ? 'Transfer & Reconciliation Terms' : 'شروط التحويل والمطابقة', st.transfer_terms, 'text') +
        '</div>' +
      '</div>';
    }
    return '';
  }

  // Every account is written to the database through the API, never to
  // localStorage. The company POST creates the company, its company-scope
  // agreement and its first commission rule in one transaction; the staff POST
  // creates the person, the login, the role and the role profile row in one
  // transaction.
  var WIZ_ROLE = { admin: 'admin', super_admin: 'admin', accounts_employee: 'accounts_employee', sales_employee: 'sales_employee' };

  function submitAccountToServer(en) {
    if (wizState.type === 'company') { submitCompanyToServer(en); return; }
    submitStaffToServer(en);
  }

  function submitCompanyToServer(en) {
    var AW = window.AdminWorkspace, SH = window.AdminCreateShell;
    var d = wizState.data;
    var rep = (d.reps && d.reps[0]) || {};
    var btn = document.getElementById('wiz-submit');
    if (btn) { btn.disabled = true; btn.textContent = en ? 'Saving to database...' : 'جارٍ الحفظ في قاعدة البيانات...'; }
    wizState.err = '';
    AW.apiFetch('/api/admin/companies', {
      method: 'POST',
      body: JSON.stringify({
        name_ar: d.name_ar,
        name_en: d.name_en || d.name_ar,
        license_number: d.license_no || null,
        commercial_registry: d.cr_number || null,
        responsible_person: rep.name || d.name_ar,
        phone: d.phone || rep.phone,
        email: d.email || rep.email || null,
        whatsapp: rep.whatsapp || d.phone,
        governorate: d.city || null,
        address: d.hq_address || null,
        commission_percent: d.miqat_share != null && d.miqat_share !== '' ? Number(d.miqat_share) : 5,
        deposit_percent: 30,
        password: d.init_pass,
        account_name: d.name_ar
      })
    }).then(function (res) {
      wizState.confirmed = {
        accountId: (res.agreement && res.agreement.contract_number) || (res.company && res.company.id),
        name_ar: res.company.name_ar,
        name_en: res.company.name_en || res.company.name_ar,
        status: res.company.status,
        inviteStatus: null,
        company_id: res.company.id,
        rate_percent: res.commission_rate_percent
      };
      SH.showToast(en ? 'Company saved to the database' : 'تم حفظ الشركة في قاعدة البيانات');
      renderWizard();
    }).catch(function (err) {
      wizState.err = (en ? 'Server: ' : 'الخادم: ') + (err && err.message ? err.message : 'REQUEST_FAILED');
      renderWizard();
    });
  }

  function submitStaffToServer(en) {
    var AW = window.AdminWorkspace, SH = window.AdminCreateShell;
    var d = wizState.data;
    var btn = document.getElementById('wiz-submit');
    if (btn) { btn.disabled = true; btn.textContent = en ? 'Saving to database...' : 'جارٍ الحفظ في قاعدة البيانات...'; }
    wizState.err = '';
    AW.apiFetch('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({
        name: d.name_ar,
        nameEn: d.name_en || d.name_ar,
        phone: d.phone,
        email: d.email || null,
        governorate: d.city || d.governorate || 'cairo',
        role: WIZ_ROLE[wizState.type] || 'customer',
        password: d.init_pass,
        status: 'active'
      })
    }).then(function (res) {
      wizState.confirmed = {
        accountId: res.user.id,
        name_ar: res.user.name,
        name_en: res.user.name_en || res.user.name,
        status: res.user.status || 'active',
        inviteStatus: 'sent_expiring',
        company_id: null,
        rate_percent: null
      };
      SH.showToast(en ? 'Account saved to the database' : 'تم حفظ الحساب في قاعدة البيانات');
      renderWizard();
    }).catch(function (err) {
      wizState.err = (en ? 'Server: ' : 'الخادم: ') + (err && err.message ? err.message : 'REQUEST_FAILED');
      renderWizard();
    });
  }

  function renderWizard() {
    var root = document.getElementById('crt-page-root');
    var AW = window.AdminWorkspace, D = window.AdminCreateData, SH = window.AdminCreateShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn();
    var cfg = WIZ_CONFIGS[wizState.type];

    if (wizState.confirmed) {
      var c = wizState.confirmed;
      root.innerHTML =
        '<section class="sls-card" style="display:grid;gap:0.9rem;max-width:760px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;"><h1 class="acc-page-title">' + AW.esc(en ? 'Account Created Successfully' : 'تم إنشاء الحساب بنجاح') + '</h1><span class="status-pill status-pill-navy">' + AW.esc(c.accountId) + '</span></div>' +
          '<p class="acc-page-subtitle">' + AW.esc(en ? 'The new account has been synchronized with Page 5 (All Users) and recorded in the security audit log without exposing credentials.' : 'تمت مزامنة الحساب الجديد مع صفحة جميع المستخدمين وتسجيل الحدث في سجل التدقيق الأمني دون إظهار كلمة المرور.') + '</p>' +
          '<div class="adm-crt-inner-card adm-crt-form-grid" style="font-size:0.84rem;">' +
            '<div><strong>' + AW.esc(en ? 'Account Reference: ' : 'المرجع: ') + '</strong>' + AW.esc(c.accountId) + '</div>' +
            '<div><strong>' + AW.esc(en ? 'Identity: ' : 'الاسم: ') + '</strong>' + AW.esc(en ? c.name_en : c.name_ar) + '</div>' +
            '<div><strong>' + AW.esc(en ? 'Status: ' : 'الحالة: ') + '</strong>' + SH.statusPill(c.status, en) + '</div>' +
            (c.rate_percent != null
              ? '<div><strong>' + AW.esc(en ? 'Miqat commission: ' : 'عمولة ميقات: ') + '</strong>' + AW.esc(String(c.rate_percent) + '%') + '</div>'
              : '<div><strong>' + AW.esc(en ? 'Invitation: ' : 'الدعوة: ') + '</strong>' + SH.statusPill(c.inviteStatus, en) + '</div>') +
          '</div>' +
          '<div style="display:flex;gap:0.5rem;flex-wrap:wrap;">' +
            '<button type="button" class="acc-btn acc-btn-primary" id="wiz-done-dash">' + AW.esc(en ? 'Back to Dashboard' : 'العودة للوحة الإنشاء') + '</button>' +
            '<button type="button" class="acc-btn acc-btn-secondary" id="wiz-done-ops">' + AW.esc(en ? 'Open Approvals & Invites' : 'إدارة الاعتمادات والدعوات') + '</button>' +
            '<a href="admin-users-directory.html" class="acc-btn acc-btn-secondary">' + AW.esc(en ? 'View in Page 5 Directory' : 'عرض في صفحة ٥') + '</a>' +
          '</div>' +
        '</section>';
      document.getElementById('wiz-done-dash').addEventListener('click', function () { SH.navigate('dashboard'); });
      document.getElementById('wiz-done-ops').addEventListener('click', function () { SH.navigate('ops'); });
      return;
    }

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? cfg.en : cfg.ar) + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'Step ' + (wizState.step + 1) + ' of ' + cfg.steps.length : 'الخطوة ' + AW.formatNumber(wizState.step + 1) + ' من ' + AW.formatNumber(cfg.steps.length)) + '</p></div>' +
        '<div class="adm-usr-header-actions">' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="wiz-save-draft">' + AW.esc(en ? 'Save Draft' : 'حفظ كمسودة') + '</button>' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="wiz-cancel">' + AW.esc(en ? 'Back to Dashboard' : 'العودة للوحة') + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="adm-crt-stepper">' +
        cfg.steps.map(function (stObj, idx) {
          var cls = idx === wizState.step ? ' is-active' : (idx < wizState.step ? ' is-done' : '');
          return '<button type="button" class="adm-crt-step' + cls + '" data-wiz-step="' + idx + '">' +
            '<span>' + AW.formatNumber(idx + 1) + '.</span><span>' + AW.esc(en ? stObj.en : stObj.ar) + '</span></button>';
        }).join('') +
      '</div>' +
      (wizState.err ? '<div class="sls-card" style="border-color:var(--color-warning);background:var(--color-accent-subtle);color:var(--color-warning);font-weight:700;font-size:0.84rem;">' + AW.esc(wizState.err) + '</div>' : '') +
      '<section class="sls-card" style="display:grid;gap:1rem;">' +
        renderStepBody(en) +
        '<div style="display:flex;justify-content:space-between;align-items:center;padding-top:0.75rem;border-top:1px solid var(--color-border-subtle);flex-wrap:wrap;gap:0.5rem;">' +
          '<button type="button" class="acc-btn acc-btn-secondary" id="wiz-prev"' + (wizState.step === 0 ? ' disabled' : '') + '>' + AW.esc(en ? 'Previous' : 'السابق') + '</button>' +
          (wizState.step < cfg.steps.length - 1
            ? '<button type="button" class="acc-btn acc-btn-primary" id="wiz-next">' + AW.esc(en ? 'Next Step' : 'الخطوة التالية') + '</button>'
            : '<button type="button" class="acc-btn acc-btn-primary" id="wiz-submit">' + AW.esc(en ? 'Create Account & Sync' : 'إنشاء الحساب والمزامنة') + '</button>') +
        '</div>' +
      '</section>';

    function syncInputs() {
      root.querySelectorAll('[data-wiz-f]').forEach(function (el) {
        wizState.data[el.getAttribute('data-wiz-f')] = el.value;
      });
      var mfaEl = document.getElementById('wiz-mfa');
      if (mfaEl) wizState.data.mfa = mfaEl.checked;
      root.querySelectorAll('[data-cond]').forEach(function (cb) {
        wizState.data[cb.getAttribute('data-cond')] = cb.checked;
      });
      root.querySelectorAll('[data-rep-idx]').forEach(function (el) {
        var idx = Number(el.getAttribute('data-rep-idx'));
        var k = el.getAttribute('data-rep-k');
        if (wizState.data.reps && wizState.data.reps[idx]) wizState.data.reps[idx][k] = el.value;
      });
    }

    root.querySelectorAll('[data-wiz-step]').forEach(function (b) {
      b.addEventListener('click', function () { syncInputs(); wizState.err = ''; wizState.step = Number(b.getAttribute('data-wiz-step')); renderWizard(); });
    });
    root.querySelectorAll('[data-wiz-jump]').forEach(function (b) {
      b.addEventListener('click', function () { syncInputs(); wizState.err = ''; wizState.step = Number(b.getAttribute('data-wiz-jump')); renderWizard(); });
    });

    var addBr = document.getElementById('wiz-add-branch');
    if (addBr) addBr.addEventListener('click', function () { syncInputs(); wizState.data.branches.push({ name: en ? 'New Branch' : 'فرع إضافي', contact: '01000000001', ops: en ? 'Sales & Docs' : 'مبيعات ووثائق' }); renderWizard(); });
    var addRep = document.getElementById('wiz-add-rep');
    if (addRep) addRep.addEventListener('click', function () { syncInputs(); wizState.data.reps.push({ name: '', role: 'alternate_rep', phone: '', whatsapp: '', email: '', effective: '2026-12-10' }); renderWizard(); });

    document.getElementById('wiz-cancel').addEventListener('click', function () { SH.navigate('dashboard'); });
    document.getElementById('wiz-prev').addEventListener('click', function () { syncInputs(); wizState.err = ''; if (wizState.step > 0) wizState.step--; renderWizard(); });

    var nextBtn = document.getElementById('wiz-next');
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        syncInputs();
        if (wizState.step === 0 && !(wizState.data.name_ar || '').trim()) {
          wizState.err = en ? 'Please enter the Arabic name before continuing.' : 'يرجى إدخال الاسم بالعربية قبل الانتقال للخطوة التالية.';
          renderWizard();
          return;
        }
        wizState.err = '';
        wizState.step++;
        renderWizard();
      });
    }

    document.getElementById('wiz-save-draft').addEventListener('click', function () {
      syncInputs();
      var saved = D.saveDraft({
        id: wizState.draftId,
        type: wizState.type,
        step: wizState.step,
        title_ar: (wizState.data.name_ar || 'مسودة جديدة') + ' (' + SH.typeLabel(wizState.type, false) + ')',
        title_en: (wizState.data.name_en || wizState.data.name_ar || 'New Draft') + ' (' + SH.typeLabel(wizState.type, true) + ')',
        data: wizState.data
      });
      wizState.draftId = saved.id;
      SH.showToast(en ? 'Draft saved (' + saved.id + ')' : 'تم حفظ المسودة (' + saved.id + ')');
    });

    var subBtn = document.getElementById('wiz-submit');
    if (subBtn) {
      subBtn.addEventListener('click', function () {
        syncInputs();
        if (!(wizState.data.name_ar || '').trim()) {
          wizState.err = en ? 'Account name is required.' : 'اسم الحساب مطلوب.';
          renderWizard();
          return;
        }
        if (wizState.type === 'sales_employee' && !(wizState.data.cond_booking_completed && wizState.data.cond_miqat_received && wizState.data.cond_company_transferred)) {
          wizState.err = en ? 'All 3 mandatory Sales commission eligibility conditions must remain enabled.' : 'يجب تفعيل شروط استحقاق عمولة المبيعات الثلاثة الإلزامية.';
          renderWizard();
          return;
        }
        if ((wizState.data.init_pass || '').length < 6) {
          wizState.err = en ? 'Super Admin must set an initial password (min 6 chars).' : 'يجب على مدير النظام الأعلى إدخال كلمة المرور الأولية (٦ أحرف على الأقل).';
          renderWizard();
          return;
        }
        if (wizState.type === 'company' || wizState.type === 'admin' || wizState.type === 'accounts_employee' || wizState.type === 'sales_employee') {
          var pw = String(wizState.data.init_pass || '');
          if (pw.length < 9 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw) || !/[^A-Za-z0-9\s]/.test(pw)) {
            wizState.err = en ? 'The login password needs 9+ characters with a letter, a number and a symbol.' : 'كلمة مرور الدخول تحتاج ٩ أحرف على الأقل مع حرف ورقم ورمز.';
            renderWizard();
            return;
          }
          if (!String(wizState.data.phone || '').trim()) {
            wizState.err = en ? 'The phone is required: it is the login.' : 'رقم الهاتف مطلوب: هو اسم الدخول.';
            renderWizard();
            return;
          }
          submitAccountToServer(en);
          return;
        }
        // Every wizard type returns above and saves through the API, so there is
        // no localStorage path left here on purpose.
      });
    }
  }

  ['admin', 'accounts_employee', 'sales_employee', 'company'].forEach(function (t) {
    var route = t === 'admin' ? 'wizard_admin' : (t === 'accounts_employee' ? 'wizard_accounts' : (t === 'sales_employee' ? 'wizard_sales' : 'wizard_company'));
    window.AdminCreateShell.register(route, function (ctx) {
      if (!ctx || !ctx.isRefresh || wizState.type !== t) {
        initWizard(t, ctx && ctx.draftId);
      }
      renderWizard();
    });
  });
})();
