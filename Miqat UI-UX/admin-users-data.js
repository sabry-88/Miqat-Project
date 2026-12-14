/* ==========================================================================
   Miqat Admin Workspace — Page 5: All Users Connected Mock Data & State Engine
   NOTE: Interconnected simulated prototype data persisted in localStorage.
   Distinguishes: Person, Login Account, Company Entity, Role Assignment & Relations.
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'miqat_adm_usr_state_v1';

  var DEFAULT_DATA = {
    lastUpdated: '2026-12-01T14:30:00.000Z',
    persons: [
      { id: 'PER-001', name_ar: 'عبدالرحمن المنصور', name_en: 'Abdulrahman Al-Mansour', phone: '01000001001', email: 'abdulrahman@miqat.local', city_ar: 'القاهرة', city_en: 'Cairo', lifecycle: 'active', duplicate_flag: false, joined_at: '2024-01-10', notes_ar: 'المالك والمشرف الأعلى للنظام.', notes_en: 'System Owner and Super Admin.' },
      { id: 'PER-002', name_ar: 'نجلاء السبيعي', name_en: 'Najla Al-Subaie', phone: '01000001002', email: 'najla.exec@miqat.local', city_ar: 'القاهرة', city_en: 'Cairo', lifecycle: 'active', duplicate_flag: false, joined_at: '2024-03-14', notes_ar: 'مدير تنفيذي للحوكمة والاعتمادات.', notes_en: 'Executive Admin for governance and approvals.' },
      { id: 'PER-003', name_ar: 'أحمد صبري', name_en: 'Ahmed Sabry', phone: '01012345001', email: 'ahmed.sabry@miqat.local', city_ar: 'القاهرة', city_en: 'Cairo', lifecycle: 'active', duplicate_flag: false, joined_at: '2024-06-01', notes_ar: 'قائد فريق مبيعات الحج والعائلات.', notes_en: 'Hajj & Family Sales Team Lead.' },
      { id: 'PER-004', name_ar: 'سارة منصور', name_en: 'Sara Mansour', phone: '01012345002', email: 'sara.mansour@miqat.local', city_ar: 'الجيزة', city_en: 'Giza', lifecycle: 'active', duplicate_flag: false, joined_at: '2024-05-18', notes_ar: 'قائدة فريق النخبة VIP.', notes_en: 'VIP Elite Team Lead.' },
      { id: 'PER-005', name_ar: 'محمود الشاذلي', name_en: 'Mahmoud El-Shazly', phone: '01022223001', email: 'mahmoud.acc@miqat.local', city_ar: 'القاهرة', city_en: 'Cairo', lifecycle: 'active', duplicate_flag: false, joined_at: '2024-08-05', notes_ar: 'محاسب أول — يعمل ضمن نموذج تسجيل الحسابات المشترك مع نسبة فردية.', notes_en: 'Senior Accountant — uses shared Accounts login with individual attribution.' },
      { id: 'PER-006', name_ar: 'ليلى عبدالحميد', name_en: 'Laila Abdelhamid', phone: '01022223002', email: 'laila.ops@miqat.local', city_ar: 'الإسكندرية', city_en: 'Alexandria', lifecycle: 'active', duplicate_flag: false, joined_at: '2025-01-20', notes_ar: 'منسقة الجودة والتدقيق الداخلي.', notes_en: 'Quality & Internal Audit Coordinator.' },
      { id: 'PER-007', name_ar: 'طارق العتيبي', name_en: 'Tariq Al-Otaibi', phone: '01033334001', email: 'tariq.cus@example.com', city_ar: 'القاهرة', city_en: 'Cairo', lifecycle: 'active', duplicate_flag: true, joined_at: '2025-04-12', notes_ar: 'عميل نشط وممثل احتياطي لشركة النور (حسابان منفصلان لنفس الشخص).', notes_en: 'Active customer & backup rep at Al-Nour (2 independent linked accounts).' },
      { id: 'PER-008', name_ar: 'فاطمة الزهراء حسن', name_en: 'Fatima Hassan', phone: '01033334002', email: 'fatima.cus@example.com', city_ar: 'المنصورة', city_en: 'Mansoura', lifecycle: 'active', duplicate_flag: false, joined_at: '2025-07-08', notes_ar: 'عميلة مسجلة عبر المبيعات بدون حساب دخول إلكتروني.', notes_en: 'Sales-registered customer without a login account.' },
      { id: 'PER-009', name_ar: 'خالد الغامدي', name_en: 'Khalid Al-Ghamdi', phone: '01044445001', email: 'khalid@alnour-travel.local', city_ar: 'القاهرة', city_en: 'Cairo', lifecycle: 'active', duplicate_flag: false, joined_at: '2024-09-01', notes_ar: 'الممثل الرئيسي لشركة النور للسياحة الدينية.', notes_en: 'Primary Representative of Al-Nour Religious Travel.' },
      { id: 'PER-010', name_ar: 'منى الدسوقي', name_en: 'Mona El-Desouky', phone: '01044445002', email: 'mona@alrahma-hajj.local', city_ar: 'الجيزة', city_en: 'Giza', lifecycle: 'active', duplicate_flag: false, joined_at: '2025-02-11', notes_ar: 'ممثلة مفوضة لشركة الرحمة وشركة المروة (تضارب مصالح محتمل للمراجعة).', notes_en: 'Delegated rep linked to Al-Rahma & Al-Marwa (conflict check flagged).' },
      { id: 'PER-011', name_ar: 'يوسف القحطاني', name_en: 'Youssef Al-Qahtani', phone: '01055556001', email: 'youssef@alsafwa-vip.local', city_ar: 'القاهرة', city_en: 'Cairo', lifecycle: 'active', duplicate_flag: false, joined_at: '2025-09-14', notes_ar: 'ممثل شركة الصفوة (الحساب معلق مؤقتاً).', notes_en: 'Representative for Al-Safwa (account temporarily suspended).' },
      { id: 'PER-012', name_ar: 'عمر السعدني', name_en: 'Omar El-Saadany', phone: '01066667001', email: 'omar.new@miqat.local', city_ar: 'طنطا', city_en: 'Tanta', lifecycle: 'pending', duplicate_flag: false, joined_at: '2026-11-28', notes_ar: 'متقدم جديد لقسم المبيعات بانتظار التفعيل.', notes_en: 'New sales applicant pending activation.' }
    ],
    accounts: [
      { id: 'ACC-ADM-01', person_id: 'PER-001', username: 'owner_abdulrahman', category: 'admin', sub_type: 'super_admin', role_id: 'ROL-SUPER', status: 'active', department_id: 'DEP-EXEC', secondary_departments: ['DEP-SEC'], company_id: null, branch_ids: [], access_level: 'full', mfa: true, risk: 'low', last_login: '2026-12-01T14:15:00.000Z', created_at: '2024-01-10', attr_mode: 'individual' },
      { id: 'ACC-ADM-02', person_id: 'PER-002', username: 'exec_najla', category: 'admin', sub_type: 'executive_admin', role_id: 'ROL-EXEC', status: 'active', department_id: 'DEP-EXEC', secondary_departments: [], company_id: null, branch_ids: [], access_level: 'high', mfa: true, risk: 'low', last_login: '2026-12-01T12:40:00.000Z', created_at: '2024-03-14', attr_mode: 'individual' },
      { id: 'ACC-SLS-01', person_id: 'PER-003', username: 'sls_ahmed_sabry', category: 'sales_employee', sub_type: 'team_lead', role_id: 'ROL-SLS-LEAD', status: 'active', department_id: 'DEP-SLS', secondary_departments: [], company_id: null, branch_ids: [], access_level: 'standard', mfa: true, risk: 'low', last_login: '2026-12-01T11:20:00.000Z', created_at: '2024-06-01', attr_mode: 'individual' },
      { id: 'ACC-SLS-02', person_id: 'PER-004', username: 'sls_sara_mansour', category: 'sales_employee', sub_type: 'team_lead', role_id: 'ROL-SLS-LEAD', status: 'active', department_id: 'DEP-SLS', secondary_departments: ['DEP-VIP'], company_id: null, branch_ids: [], access_level: 'elevated', mfa: true, risk: 'low', last_login: '2026-12-01T10:05:00.000Z', created_at: '2024-05-18', attr_mode: 'individual' },
      { id: 'ACC-ACC-01', person_id: 'PER-005', username: 'acc_shared_desk', category: 'accounts_employee', sub_type: 'shared_desk', role_id: 'ROL-ACC-SR', status: 'active', department_id: 'DEP-ACC', secondary_departments: [], company_id: null, branch_ids: [], access_level: 'financial', mfa: true, risk: 'low', last_login: '2026-12-01T13:10:00.000Z', created_at: '2024-08-05', attr_mode: 'shared_desk_attribution' },
      { id: 'ACC-OTH-01', person_id: 'PER-006', username: 'ops_laila', category: 'other_employee', sub_type: 'quality_auditor', role_id: 'ROL-AUDITOR', status: 'active', department_id: 'DEP-QA', secondary_departments: ['DEP-SEC'], company_id: null, branch_ids: [], access_level: 'read_audit', mfa: true, risk: 'low', last_login: '2026-11-30T16:40:00.000Z', created_at: '2025-01-20', attr_mode: 'individual' },
      { id: 'ACC-CUS-01', person_id: 'PER-007', username: 'cus_tariq_otaibi', category: 'customer', sub_type: 'portal_customer', role_id: 'ROL-CUSTOMER', status: 'active', department_id: null, secondary_departments: [], company_id: null, branch_ids: [], access_level: 'self', mfa: false, risk: 'low', last_login: '2026-11-29T19:00:00.000Z', created_at: '2025-04-12', attr_mode: 'individual' },
      { id: 'ACC-REP-01', person_id: 'PER-007', username: 'rep_tariq_alnour', category: 'company_rep', sub_type: 'backup_rep', role_id: 'ROL-REP-STD', status: 'active', department_id: null, secondary_departments: [], company_id: 'CMP-NOUR', branch_ids: ['BR-NOUR-1'], access_level: 'branch', mfa: true, risk: 'medium', last_login: '2026-11-28T09:45:00.000Z', created_at: '2026-02-01', attr_mode: 'individual' },
      { id: 'ACC-CUS-02', person_id: 'PER-008', username: null, category: 'customer', sub_type: 'offline_customer', role_id: 'ROL-NONE', status: 'no_login', department_id: null, secondary_departments: [], company_id: null, branch_ids: [], access_level: 'none', mfa: false, risk: 'low', last_login: null, created_at: '2025-07-08', attr_mode: 'none' },
      { id: 'ACC-REP-02', person_id: 'PER-009', username: 'rep_khalid_alnour', category: 'company_rep', sub_type: 'primary_rep', role_id: 'ROL-REP-PRI', status: 'active', department_id: null, secondary_departments: [], company_id: 'CMP-NOUR', branch_ids: ['BR-NOUR-1', 'BR-NOUR-2'], access_level: 'company', mfa: true, risk: 'low', last_login: '2026-12-01T09:15:00.000Z', created_at: '2024-09-01', attr_mode: 'individual' },
      { id: 'ACC-REP-03', person_id: 'PER-010', username: 'rep_mona_multi', category: 'company_rep', sub_type: 'delegated_rep', role_id: 'ROL-REP-PRI', status: 'restricted', department_id: null, secondary_departments: [], company_id: 'CMP-RAHMA', branch_ids: ['BR-RAHMA-1', 'BR-MARWA-1'], access_level: 'company', mfa: true, risk: 'high', last_login: '2026-11-25T15:30:00.000Z', created_at: '2025-02-11', attr_mode: 'individual' },
      { id: 'ACC-REP-04', person_id: 'PER-011', username: 'rep_youssef_safwa', category: 'company_rep', sub_type: 'primary_rep', role_id: 'ROL-REP-PRI', status: 'suspended', department_id: null, secondary_departments: [], company_id: 'CMP-SAFWA', branch_ids: ['BR-SAFWA-1'], access_level: 'company', mfa: false, risk: 'high', last_login: '2026-10-18T11:00:00.000Z', created_at: '2025-09-14', attr_mode: 'individual' },
      { id: 'ACC-PEND-01', person_id: 'PER-012', username: 'sls_omar_pending', category: 'pending_applicant', sub_type: 'sales_candidate', role_id: 'ROL-SLS-AGENT', status: 'pending_activation', department_id: 'DEP-SLS', secondary_departments: [], company_id: null, branch_ids: [], access_level: 'pending', mfa: false, risk: 'medium', last_login: null, created_at: '2026-11-28', attr_mode: 'individual' }
    ],
    companies: [
      { id: 'CMP-NOUR', name_ar: 'شركة النور للسياحة الدينية', name_en: 'Al-Nour Religious Travel', status: 'active', branches: [{ id: 'BR-NOUR-1', name_ar: 'فرع القاهرة الرئيسي', name_en: 'Cairo HQ' }, { id: 'BR-NOUR-2', name_ar: 'فرع مدينة نصر', name_en: 'Nasr City Branch' }] },
      { id: 'CMP-RAHMA', name_ar: 'شركة الرحمة للحج والعمرة', name_en: 'Al-Rahma Hajj & Umrah', status: 'active', branches: [{ id: 'BR-RAHMA-1', name_ar: 'فرع الجيزة', name_en: 'Giza Branch' }] },
      { id: 'CMP-MARWA', name_ar: 'شركة المروة للسياحة', name_en: 'Al-Marwa Travel', status: 'active', branches: [{ id: 'BR-MARWA-1', name_ar: 'فرع الإسكندرية', name_en: 'Alexandria Branch' }] },
      { id: 'CMP-SAFWA', name_ar: 'شركة الصفوة لكبار الشخصيات', name_en: 'Al-Safwa VIP Tours', status: 'suspended', branches: [{ id: 'BR-SAFWA-1', name_ar: 'فرع الزمالك', name_en: 'Zamalek Branch' }] }
    ],
    departments: [
      { id: 'DEP-EXEC', name_ar: 'الإدارة التنفيذية', name_en: 'Executive Management', head_id: 'PER-001', teams: ['توجيه واستراتيجية'] },
      { id: 'DEP-SLS', name_ar: 'إدارة المبيعات', name_en: 'Sales Management', head_id: 'PER-003', teams: ['فريق الحج والعائلات', 'فريق النخبة VIP'] },
      { id: 'DEP-ACC', name_ar: 'إدارة الحسابات والمالية', name_en: 'Accounts & Finance', head_id: 'PER-005', teams: ['التسويات والتحصيل'] },
      { id: 'DEP-QA', name_ar: 'الجودة والتدقيق', name_en: 'Quality & Audit', head_id: 'PER-006', teams: ['الامتثال'] },
      { id: 'DEP-SEC', name_ar: 'الأمن والحوكمة', name_en: 'Security & Governance', head_id: 'PER-001', teams: ['مراجعة الصلاحيات'] },
      { id: 'DEP-VIP', name_ar: 'خدمة كبار الشخصيات', name_en: 'VIP Concierge', head_id: 'PER-004', teams: ['برامج 5 نجوم'] }
    ],
    roles: [
      { id: 'ROL-SUPER', name_ar: 'مدير عام النظام (Super Admin)', name_en: 'Super Admin', tier: 'super_admin', sensitive: true, modules: ['all'], scope: 'global', sod_tags: ['approve_super', 'edit_security'] },
      { id: 'ROL-EXEC', name_ar: 'مدير تنفيذي (Executive Admin)', name_en: 'Executive Admin', tier: 'executive_admin', sensitive: true, modules: ['users', 'companies', 'reports', 'approvals'], scope: 'organization', sod_tags: ['approve_ops'] },
      { id: 'ROL-SLS-LEAD', name_ar: 'قائد فريق مبيعات', name_en: 'Sales Team Lead', tier: 'department', sensitive: false, modules: ['sales', 'customers'], scope: 'team', sod_tags: ['sales_edit'] },
      { id: 'ROL-SLS-AGENT', name_ar: 'موظف مبيعات', name_en: 'Sales Agent', tier: 'standard', sensitive: false, modules: ['sales'], scope: 'assigned_customers', sod_tags: ['sales_edit'] },
      { id: 'ROL-ACC-SR', name_ar: 'محاسب أول (حساب مشترك)', name_en: 'Senior Accountant (Shared)', tier: 'department', sensitive: true, modules: ['accounts', 'settlements'], scope: 'financial_desk', sod_tags: ['finance_exec'] },
      { id: 'ROL-AUDITOR', name_ar: 'مدقق جودة وحوكمة', name_en: 'Governance Auditor', tier: 'operations', sensitive: false, modules: ['audit', 'reports', 'security_read'], scope: 'read_all', sod_tags: ['audit_read'] },
      { id: 'ROL-REP-PRI', name_ar: 'ممثل شركة رئيسي', name_en: 'Primary Company Rep', tier: 'external', sensitive: false, modules: ['company_portal', 'programs', 'bookings'], scope: 'company', sod_tags: ['rep_manage'] },
      { id: 'ROL-REP-STD', name_ar: 'ممثل شركة فرعي', name_en: 'Branch Company Rep', tier: 'external', sensitive: false, modules: ['company_portal'], scope: 'branch', sod_tags: ['rep_read'] },
      { id: 'ROL-CUSTOMER', name_ar: 'عميل البوابة', name_en: 'Portal Customer', tier: 'external', sensitive: false, modules: ['customer_portal'], scope: 'self', sod_tags: [] },
      { id: 'ROL-NONE', name_ar: 'ملف بدون دخول', name_en: 'Offline Profile', tier: 'none', sensitive: false, modules: [], scope: 'none', sod_tags: [] }
    ],
    sodConflicts: [
      { id: 'SOD-01', role_a: 'ROL-ACC-SR', role_b: 'ROL-SLS-LEAD', severity: 'high', desc_ar: 'لا يجوز الجمع بين تنفيذ التسويات المالية وإدارة صفقات المبيعات دون موافقة Super Admin.', desc_en: 'Cannot combine Financial Settlements execution with Sales Deals management without Super Admin approval.' },
      { id: 'SOD-02', role_a: 'ROL-AUDITOR', role_b: 'ROL-EXEC', severity: 'high', desc_ar: 'تعارض واجبات: المدقق المستقل لا يملك صلاحية اعتماد العمليات التنفيذية.', desc_en: 'Segregation conflict: Independent Auditor cannot approve operational executions.' }
    ],
    sessions: [
      { id: 'SES-01', account_id: 'ACC-ADM-01', device: 'Edge 135 • Windows 11', ip: '197.45.12.88', location_ar: 'القاهرة، مصر', location_en: 'Cairo, EG', trusted: true, status: 'active', started_at: '2026-12-01T08:30:00.000Z' },
      { id: 'SES-02', account_id: 'ACC-SLS-02', device: 'Chrome 134 • macOS', ip: '41.234.90.14', location_ar: 'الجيزة، مصر', location_en: 'Giza, EG', trusted: true, status: 'active', started_at: '2026-12-01T09:10:00.000Z' },
      { id: 'SES-03', account_id: 'ACC-REP-03', device: 'Safari • iOS 18', ip: '156.210.44.71', location_ar: 'الإسكندرية، مصر', location_en: 'Alexandria, EG', trusted: false, status: 'suspicious', started_at: '2026-11-30T23:18:00.000Z' }
    ],
    delegations: [
      { id: 'DEL-01', account_id: 'ACC-REP-03', company_id: 'CMP-MARWA', title_ar: 'تفويض إدارة فرع الإسكندرية', title_en: 'Alexandria Branch Delegation', expires_at: '2026-12-08', status: 'expiring', scope_ar: 'إدارة البرامج والردود', scope_en: 'Programs & Responses' },
      { id: 'DEL-02', account_id: 'ACC-ADM-02', company_id: null, title_ar: 'تفويض اعتماد تقارير الربع الرابع', title_en: 'Q4 Reports Approval Delegation', expires_at: '2026-12-31', status: 'active', scope_ar: 'اعتماد التقارير الدورية', scope_en: 'Periodic Reports Approval' }
    ],
    accessReviews: [
      { id: 'REV-01', title_ar: 'حملة مراجعة صلاحيات ممثلي الشركات — Q4', title_en: 'Q4 Company Representatives Access Review', owner_ar: 'عبدالرحمن المنصور', owner_en: 'Abdulrahman Al-Mansour', due_date: '2026-12-10', progress: 65, status: 'in_review', total_targets: 4, reviewed_targets: 2 },
      { id: 'REV-02', title_ar: 'مراجعة حسابات الإدارة التنفيذية', title_en: 'Executive Admin Accounts Certification', owner_ar: 'ليلى عبدالحميد', owner_en: 'Laila Abdelhamid', due_date: '2026-12-05', progress: 50, status: 'pending', total_targets: 2, reviewed_targets: 1 }
    ],
    securityIncidents: [
      { id: 'INC-01', severity: 'high', account_id: 'ACC-REP-03', title_ar: 'تسجيل دخول من جهاز غير موثوق + تعدد شركات (محاكاة)', title_en: 'Untrusted device login + multi-company overlap (Simulated)', status: 'open', owner_ar: 'فريق الأمن', owner_en: 'Security Team', created_at: '2026-11-30T23:25:00.000Z' },
      { id: 'INC-02', severity: 'medium', account_id: 'ACC-REP-04', title_ar: 'محاولات دخول متكررة لحساب شركة موقوفة (محاكاة)', title_en: 'Repeated sign-in attempts on suspended company account (Simulated)', status: 'in_review', owner_ar: 'عبدالرحمن المنصور', owner_en: 'Abdulrahman Al-Mansour', created_at: '2026-11-29T14:10:00.000Z' }
    ],
    breakGlassLogs: [
      { id: 'BG-01', actor_ar: 'عبدالرحمن المنصور', actor_en: 'Abdulrahman Al-Mansour', target_id: 'ACC-REP-04', reason_ar: 'فحص طارئ لسجلات حجز متنازع عليه أثناء تعليق الحساب', reason_en: 'Emergency inspection of disputed booking during account suspension', duration_min: 30, status: 'completed', created_at: '2026-11-26T16:00:00.000Z' }
    ],
    duplicates: [
      { id: 'DUP-01', confidence: 'confirmed', person_a: 'PER-007', person_b: 'PER-007', note_ar: 'تم ربط حساب العميل (ACC-CUS-01) وحساب الممثل (ACC-REP-01) تحت نفس الهوية PER-007 مع إبقاء كل حساب مستقلاً.', note_en: 'Customer account (ACC-CUS-01) and Rep account (ACC-REP-01) linked under PER-007 while keeping accounts independent.', status: 'resolved' },
      { id: 'DUP-02', confidence: 'possible', person_a: 'PER-008', person_b: 'PER-012', note_ar: 'تشابه جزئي في رقم الهاتف أو المدينة يتطلب مراجعة إدارية قبل الربط.', note_en: 'Partial phone/city match requires admin review before linking.', status: 'pending' }
    ],
    requests: [
      { id: 'REQ-U01', type: 'account_activation', target_id: 'ACC-PEND-01', requester_ar: 'أحمد صبري', requester_en: 'Ahmed Sabry', requires_super_admin: false, status: 'pending', reason_ar: 'تفعيل حساب موظف مبيعات جديد بعد اجتياز التدريب.', reason_en: 'Activate new sales employee account after onboarding.', created_at: '2026-11-29T10:00:00.000Z' },
      { id: 'REQ-U02', type: 'permission_escalation', target_id: 'ACC-ADM-02', requester_ar: 'نجلاء السبيعي', requester_en: 'Najla Al-Subaie', requires_super_admin: true, status: 'pending', reason_ar: 'طلب صلاحية مؤقتة لإدارة السياسات الأمنية لمدة ٧ أيام.', reason_en: 'Temporary 7-day security policy management permission.', created_at: '2026-11-30T15:00:00.000Z' },
      { id: 'REQ-U03', type: 'delegation_renewal', target_id: 'ACC-REP-03', requester_ar: 'منى الدسوقي', requester_en: 'Mona El-Desouky', requires_super_admin: true, status: 'pending', reason_ar: 'تجديد تفويض فرع الإسكندرية بعد مراجعة تضارب المصالح.', reason_en: 'Renew Alexandria branch delegation after conflict review.', created_at: '2026-12-01T09:00:00.000Z' }
    ],
    tasks: [
      { id: 'UTSK-01', title_ar: 'مراجعة تضارب مصالح ممثلة شركتي الرحمة والمروة', title_en: 'Review multi-company conflict for Al-Rahma & Al-Marwa rep', priority: 'high', due: '2026-12-03', done: false },
      { id: 'UTSK-02', title_ar: 'اعتماد تفعيل حساب عمر السعدني (مبيعات)', title_en: 'Approve activation for Omar El-Saadany (Sales)', priority: 'medium', due: '2026-12-04', done: false },
      { id: 'UTSK-03', title_ar: 'إغلاق مراجعة الصلاحيات الربع سنوية', title_en: 'Close quarterly access review campaign', priority: 'high', due: '2026-12-10', done: false }
    ],
    auditLogs: [
      { id: 'AUD-U01', actor_ar: 'عبدالرحمن المنصور', actor_en: 'Abdulrahman Al-Mansour', action_ar: 'اعتماد ربط هوية PER-007 بحسابين مستقلين', action_en: 'Approved identity link on PER-007 for 2 independent accounts', target: 'PER-007', result: 'success', approval_ar: 'معتمد (Super Admin)', approval_en: 'Approved (Super Admin)', at: '2026-11-29T14:20:00.000Z', simulated: true },
      { id: 'AUD-U02', actor_ar: 'النظام الأمني', actor_en: 'Security Engine', action_ar: 'رصد جلسة من جهاز غير موثوق لحساب ACC-REP-03', action_en: 'Flagged untrusted device session on ACC-REP-03', target: 'ACC-REP-03', result: 'flagged', approval_ar: 'قيد المراجعة', approval_en: 'In Review', at: '2026-11-30T23:20:00.000Z', simulated: true },
      { id: 'AUD-U03', actor_ar: 'نجلاء السبيعي', actor_en: 'Najla Al-Subaie', action_ar: 'إيقاف مؤقت لحساب ممثل شركة الصفوة', action_en: 'Temporarily suspended Al-Safwa rep account', target: 'ACC-REP-04', result: 'success', approval_ar: 'معتمد إدارياً', approval_en: 'Admin Approved', at: '2026-11-28T11:00:00.000Z', simulated: true }
    ],
    importHistory: [
      { id: 'IMP-01', file_name: 'november_sales_onboarding.csv', total: 12, valid: 11, duplicates: 1, errors: 0, status: 'completed', by_ar: 'عبدالرحمن المنصور', by_en: 'Abdulrahman Al-Mansour', at: '2026-11-22T10:15:00.000Z' }
    ],
    savedViews: [
      { id: 'VW-ALL', name_ar: 'جميع الحسابات النشطة', name_en: 'All Active Accounts', filter: { status: 'active' } },
      { id: 'VW-RISK', name_ar: 'الحسابات عالية المخاطر / المقيدة', name_en: 'High Risk / Restricted', filter: { risk: 'high' } }
    ],
    adminLayouts: {
      'ADM-1': {
        activeLayoutName: 'Default Executive',
        pinnedKpis: ['total_identities', 'active_accounts', 'pending_approvals', 'security_alerts'],
        hiddenWidgets: [],
        sectionOrder: ['kpis', 'charts', 'categories', 'monitoring', 'activity']
      }
    }
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && Array.isArray(p.persons) && Array.isArray(p.accounts)) return p;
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

  function getState() { return load(); }

  function resetState() {
    var d = clone(DEFAULT_DATA);
    save(d);
    return d;
  }

  function getPerson(st, personId) {
    return st.persons.find(function (p) { return p.id === personId; }) || null;
  }

  function getRole(st, roleId) {
    return st.roles.find(function (r) { return r.id === roleId; }) || null;
  }

  function getCompany(st, companyId) {
    return st.companies.find(function (c) { return c.id === companyId; }) || null;
  }

  function getDept(st, deptId) {
    return st.departments.find(function (d) { return d.id === deptId; }) || null;
  }

  function addAudit(st, actorAr, actorEn, actionAr, actionEn, target, result, approvalAr, approvalEn) {
    st.auditLogs.unshift({
      id: 'AUD-U' + String(st.auditLogs.length + 10),
      actor_ar: actorAr, actor_en: actorEn,
      action_ar: actionAr, action_en: actionEn,
      target: target, result: result || 'success',
      approval_ar: approvalAr || 'منفذ', approval_en: approvalEn || 'Executed',
      at: new Date().toISOString(), simulated: true
    });
  }

  function computeKpis() {
    var st = load();
    var acc = st.accounts;
    return {
      total_identities: st.persons.length,
      active_accounts: acc.filter(function (a) { return a.status === 'active'; }).length,
      pending_activation: acc.filter(function (a) { return a.status === 'pending_activation'; }).length,
      suspended_restricted: acc.filter(function (a) { return a.status === 'suspended' || a.status === 'restricted' || a.status === 'locked'; }).length,
      new_users: acc.filter(function (a) { return a.created_at >= '2026-11-01'; }).length,
      inactive_accounts: acc.filter(function (a) { return a.status === 'deactivated' || a.status === 'closed' || a.status === 'no_login'; }).length,
      pending_approvals: st.requests.filter(function (r) { return r.status === 'pending'; }).length,
      security_alerts: st.securityIncidents.filter(function (i) { return i.status !== 'closed'; }).length + st.sessions.filter(function (s) { return s.status === 'suspicious'; }).length,
      expiring_delegations: st.delegations.filter(function (d) { return d.status === 'expiring'; }).length,
      access_reviews_due: st.accessReviews.filter(function (r) { return r.status !== 'completed'; }).length
    };
  }

  // The status change asked the server only after it had already changed the
  // row here and saved it, and a refusal was swallowed into console.warn. The
  // screen said the account was suspended whether or not the database agreed.
  // It asks first now, and changes nothing when the answer is a refusal.
  function backendStatusFor(newStatus) {
    if (newStatus === 'pending_activation') return 'pending_review';
    if (newStatus === 'closed' || newStatus === 'deactivated') return 'disabled';
    return newStatus;
  }

  function changeAccountStatus(accountId, newStatus, reason, actorIsSuperAdmin) {
    var st = load();
    var acc = st.accounts.find(function (a) { return a.id === accountId; });
    if (!acc) return Promise.resolve({ ok: false, error: 'NOT_FOUND' });
    if (acc.sub_type === 'super_admin' && !actorIsSuperAdmin) return Promise.resolve({ ok: false, error: 'SUPER_ADMIN_REQUIRED' });
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return Promise.resolve({ ok: false, error: 'NO_API' });

    return window.AdminWorkspace.apiFetch('/api/admin/users/' + encodeURIComponent(accountId) + '/status', {
      method: 'PATCH',
      body: JSON.stringify({ status: backendStatusFor(newStatus), reason: reason || '' })
    }).then(function () {
      return syncFromBackend();
    }).then(function () {
      var after = load();
      var row = after.accounts.find(function (a) { return a.id === accountId; });
      addAudit(after, 'مدير النظام', 'System Owner', 'تغيير حالة الحساب إلى ' + newStatus + (reason ? ' — ' + reason : ''), 'Changed account status to ' + newStatus + (reason ? ' — ' + reason : ''), accountId, 'success', 'معتمد', 'Approved');
      save(after);
      return { ok: true, account: row || acc };
    }).then(null, function (err) {
      return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' };
    });
  }

  function createAccount(payload) {
    var st = load();
    var pId = payload.person_id;
    if (!pId) {
      pId = 'PER-' + String(st.persons.length + 101);
      st.persons.push({
        id: pId,
        name_ar: payload.name_ar || payload.name_en,
        name_en: payload.name_en || payload.name_ar,
        phone: payload.phone || '01000009999',
        email: payload.email || 'user@miqat.local',
        city_ar: payload.city_ar || 'القاهرة',
        city_en: payload.city_en || 'Cairo',
        lifecycle: 'active',
        duplicate_flag: false,
        joined_at: new Date().toISOString().slice(0, 10),
        notes_ar: payload.notes || '',
        notes_en: payload.notes || ''
      });
    }
    var aId = 'ACC-NEW-' + String(st.accounts.length + 1);
    var newAcc = {
      id: aId, person_id: pId,
      username: payload.username || ('usr_' + aId.toLowerCase()),
      category: payload.category || 'customer',
      sub_type: payload.sub_type || 'standard',
      role_id: payload.role_id || 'ROL-CUSTOMER',
      status: payload.status || 'pending_activation',
      department_id: payload.department_id || null,
      secondary_departments: [],
      company_id: payload.company_id || null,
      branch_ids: [],
      access_level: 'standard',
      mfa: !!payload.mfa,
      risk: 'low',
      last_login: null,
      created_at: new Date().toISOString().slice(0, 10),
      attr_mode: payload.category === 'accounts_employee' ? 'shared_desk_attribution' : 'individual'
    };
    st.accounts.unshift(newAcc);
    addAudit(st, 'مدير النظام', 'System Owner', 'إنشاء حساب مستقل جديد ' + aId + ' للهوية ' + pId, 'Created independent account ' + aId + ' for person ' + pId, aId, 'success', 'معتمد', 'Approved');
    save(st);
    return { ok: true, account: newAcc };
  }

  // submitPermissionChange edited the local role and wrote an audit row saying a
  // Super Admin had approved it; a sensitive role queued a request with an id
  // counted off the local list. The role now goes through the users role route.
  function submitPermissionChange(accountId, newRoleId, reason, isSuperAdmin) {
    var st = load();
    var acc = st.accounts.find(function (a) { return a.id === accountId; });
    var role = getRole(st, newRoleId);
    if (!acc || !role) return Promise.resolve({ ok: false, error: 'NOT_FOUND' });
    if (role.sensitive && !isSuperAdmin) return Promise.resolve({ ok: false, error: 'SUPER_ADMIN_REQUIRED' });
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return Promise.resolve({ ok: false, error: 'NO_API' });
    var oldRole = acc.role_id;
    return window.AdminWorkspace.apiFetch('/api/admin/users/' + encodeURIComponent(accountId) + '/role', {
      method: 'PATCH',
      body: JSON.stringify({ role: newRoleId, reason: reason || '' })
    }).then(function () {
      return syncFromBackend();
    }).then(function () {
      var after = load();
      addAudit(after, 'مدير النظام', 'System Owner', 'تعديل الدور من ' + oldRole + ' إلى ' + newRoleId + (reason ? ' — ' + reason : ''), 'Updated role from ' + oldRole + ' to ' + newRoleId + (reason ? ' — ' + reason : ''), accountId, 'success', 'معتمد', 'Approved');
      save(after);
      var row = after.accounts.find(function (a) { return a.id === accountId; });
      return { ok: true, account: row || acc };
    }).then(null, function (err) {
      return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' };
    });
  }

  // decideRequest changed the request row in local state and saved it. The
  // decision route for a permission request existed and nothing called it.
  function decideRequest(reqId, decision, note, isSuperAdmin) {
    if (!reqId) return Promise.resolve({ ok: false, error: 'NOT_FOUND' });
    if (decision !== 'approved' && decision !== 'rejected') return Promise.resolve({ ok: false, error: 'DECISION_NOT_SUPPORTED' });
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return Promise.resolve({ ok: false, error: 'NO_API' });
    return window.AdminWorkspace.apiFetch('/api/admin/permission-requests/' + encodeURIComponent(reqId) + '/decide', {
      method: 'POST',
      body: JSON.stringify({ decision: decision, note: note || null })
    }).then(function () { return syncFromBackend(); })
      .then(function () { return { ok: true }; })
      .then(null, function (err) { return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' }; });
  }

  function revokeSession(sessionId) {
    var st = load();
    var s = st.sessions.find(function (x) { return x.id === sessionId; });
    if (!s) return { ok: false };
    s.status = 'revoked';
    addAudit(st, 'مدير النظام', 'System Owner', 'إنهاء الجلسة ' + sessionId, 'Revoked session ' + sessionId, s.account_id, 'success', 'منفذ', 'Executed');
    save(st);
    return { ok: true };
  }

  // createBreakGlass pushed a row into the page's own log. The route behind it
  // writes break_glass_log for real, which is the table the log card reads.
  function createBreakGlass(targetId, reason, durationMin) {
    if (!String(reason || '').trim()) return Promise.resolve({ ok: false, error: 'REASON_REQUIRED' });
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return Promise.resolve({ ok: false, error: 'NO_API' });
    return window.AdminWorkspace.apiFetch('/api/admin/break-glass', {
      method: 'POST',
      body: JSON.stringify({ targetUserId: targetId || null, reason: String(reason).trim(), minutes: Number(durationMin) || 30 })
    }).then(function (res) { return { ok: true, entry: (res && res.entry) || null }; })
      .then(null, function (err) { return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' }; });
  }

  function executeBulkAction(accountIds, action, reason, isSuperAdmin) {
    var st = load();
    var affected = 0;
    var skippedSuper = 0;
    accountIds.forEach(function (id) {
      var acc = st.accounts.find(function (a) { return a.id === id; });
      if (!acc) return;
      if (acc.sub_type === 'super_admin' && !isSuperAdmin) { skippedSuper++; return; }
      if (action === 'activate') acc.status = 'active';
      else if (action === 'suspend') acc.status = 'suspended';
      else if (action === 'restrict') acc.status = 'restricted';
      affected++;
    });
    addAudit(st, 'مدير النظام', 'System Owner', 'عملية جماعية (' + action + ') على ' + affected + ' حساب' + (reason ? ' — ' + reason : ''), 'Bulk action (' + action + ') on ' + affected + ' accounts', 'BULK-' + affected, 'success', 'معتمد', 'Approved');
    save(st);
    return { ok: true, affected: affected, skippedSuper: skippedSuper };
  }

  function runBulkImport(fileName, rows) {
    var st = load();
    var valid = 0, dups = 0, errs = 0;
    rows.forEach(function (r) {
      if (!r.name_ar || !r.email) { errs++; return; }
      var exists = st.persons.some(function (p) { return p.email === r.email || p.phone === r.phone; });
      if (exists) { dups++; return; }
      createAccount({ name_ar: r.name_ar, name_en: r.name_en || r.name_ar, email: r.email, phone: r.phone, category: r.category || 'customer', role_id: r.role_id || 'ROL-CUSTOMER', status: 'pending_activation' });
      valid++;
    });
    st = load();
    st.importHistory.unshift({ id: 'IMP-' + String(st.importHistory.length + 10), file_name: fileName, total: rows.length, valid: valid, duplicates: dups, errors: errs, status: 'completed', by_ar: 'مدير النظام', by_en: 'System Owner', at: new Date().toISOString() });
    save(st);
    return { ok: true, valid: valid, duplicates: dups, errors: errs };
  }

  function saveAdminLayout(adminId, layoutObj) {
    var st = load();
    st.adminLayouts[adminId || 'ADM-1'] = layoutObj;
    save(st);
    return { ok: true };
  }

  // completeTask marked the import task done in local state. The complete route
  // existed and nothing called it.
  function completeTask(taskId) {
    if (!taskId) return Promise.resolve({ ok: false, error: 'NOT_FOUND' });
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return Promise.resolve({ ok: false, error: 'NO_API' });
    return window.AdminWorkspace.apiFetch('/api/admin/admin-tasks/' + encodeURIComponent(taskId) + '/complete', { method: 'POST' })
      .then(function () { return syncFromBackend(); })
      .then(function () { return { ok: true }; })
      .then(null, function (err) { return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' }; });
  }

  function resolveDuplicate(dupId, action) {
    var st = load();
    var d = st.duplicates.find(function (x) { return x.id === dupId; });
    if (!d) return { ok: false };
    d.status = action;
    addAudit(st, 'مدير النظام', 'System Owner', 'معالجة حالة ازدواجية ' + dupId + ': ' + action, 'Resolved duplicate ' + dupId + ': ' + action, dupId, 'success', 'معتمد', 'Approved');
    save(st);
    return { ok: true };
  }

  function revokeDelegation(delId) {
    var st = load();
    var d = st.delegations.find(function (x) { return x.id === delId; });
    if (!d) return { ok: false };
    d.status = 'revoked';
    addAudit(st, 'مدير النظام', 'System Owner', 'سحب التفويض ' + delId, 'Revoked delegation ' + delId, d.account_id, 'success', 'منفذ', 'Executed');
    save(st);
    return { ok: true };
  }

  async function syncFromBackend() {
    // The people screens paint a refusal line instead of tables when this read
    // has not succeeded. 'ok' is the only value that lets a table stand.
    window.ADMIN_USERS_LIVE = 'loading';
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) { window.ADMIN_USERS_LIVE = 'failed'; return false; }
    try {
      var data = await window.AdminWorkspace.apiFetch('/api/admin/users', { method: 'GET' });
      if (!data || !data.success || !Array.isArray(data.users)) { window.ADMIN_USERS_LIVE = 'failed'; return false; }

      var roleMap = {
        admin: 'ROL-SUPER',
        sales_employee: 'ROL-SLS-LEAD',
        sales_agent: 'ROL-SLS-AGENT',
        accounts_employee: 'ROL-ACC-SR',
        accountant: 'ROL-ACC-SR',
        company: 'ROL-REP-PRI',
        partner_company: 'ROL-REP-PRI',
        new_company: 'ROL-REP-STD',
        customer: 'ROL-CUSTOMER'
      };
      var catMap = {
        admin: 'admin',
        sales_employee: 'sales_employee',
        sales_agent: 'sales_employee',
        accounts_employee: 'accounts_employee',
        accountant: 'accounts_employee',
        company: 'company_rep',
        partner_company: 'company_rep',
        new_company: 'pending_applicant',
        customer: 'customer'
      };
      var statusMap = {
        pending_review: 'pending_activation'
      };

      var st = load();
      var livePersons = [];
      var liveAccounts = [];
      var liveCompanies = [];

      data.users.forEach(function (u) {
        var pid = 'PER-' + u.id;
        livePersons.push({
          id: pid,
          name_ar: u.name || u.company_name || u.phone,
          name_en: u.name_en || u.company_name_en || u.name || u.phone,
          phone: u.phone,
          email: u.email || '—',
          city_ar: u.governorate || 'القاهرة',
          city_en: u.governorate || 'Cairo',
          lifecycle: u.status === 'active' ? 'active' : 'pending',
          duplicate_flag: false,
          joined_at: (u.created_at || '').slice(0, 10),
          notes_ar: u.application_notes || '',
          notes_en: u.application_notes || ''
        });
        var isComp = u.role === 'company' || u.role === 'partner_company' || u.role === 'new_company';
        var compId = isComp ? ('CMP-' + u.id) : null;
        if (isComp) {
          liveCompanies.push({
            id: compId,
            name_ar: u.company_name || u.name,
            name_en: u.company_name_en || u.company_name || u.name,
            status: u.status === 'active' ? 'active' : 'pending',
            branches: []
          });
        }
        liveAccounts.push({
          id: u.id,
          person_id: pid,
          username: u.phone,
          category: catMap[u.role] || 'customer',
          sub_type: u.role === 'admin' ? 'super_admin' : u.role,
          role_id: roleMap[u.role] || 'ROL-CUSTOMER',
          status: statusMap[u.status] || u.status || 'active',
          department_id: (u.role === 'admin' ? 'DEP-EXEC' : (u.role.indexOf('sales') === 0 ? 'DEP-SLS' : (u.role.indexOf('account') === 0 ? 'DEP-ACC' : null))),
          secondary_departments: [],
          company_id: compId,
          branch_ids: [],
          access_level: u.role === 'admin' ? 'full' : 'standard',
          mfa: true,
          risk: u.status === 'suspended' ? 'high' : 'low',
          last_login: u.last_login_at || u.updated_at || u.created_at,
          created_at: (u.created_at || '').slice(0, 10),
          attr_mode: u.role === 'accounts_employee' ? 'shared_desk_attribution' : 'individual'
        });
      });

      if (window.AdminWorkspace && window.AdminWorkspace.dashRows) {
        window.AdminWorkspace.dashRows(livePersons);
        window.AdminWorkspace.dashRows(liveAccounts);
      }
      st.persons = livePersons;
      st.accounts = liveAccounts;
      if (liveCompanies.length) st.companies = liveCompanies;
      // audit_log is the source. An empty table means an empty list, never the
      // three sample rows the page file carries.
      if (Array.isArray(data.auditLogs)) {
        st.auditLogs = data.auditLogs.map(function (l) {
          return {
            id: l.id,
            actor_ar: l.actor_name || l.actor_role || 'النظام',
            actor_en: l.actor_name_en || l.actor_name || l.actor_role || 'System',
            actor_role: l.actor_role || null,
            action_ar: l.action,
            action_en: l.action,
            entity_type: l.entity_type || null,
            entity_id: l.entity_id || null,
            reason: l.reason || null,
            target: l.entity_id || l.target_user_id || '—',
            result: l.status || 'success',
            approval_ar: l.status === 'success' ? 'معتمد' : l.status,
            approval_en: l.status === 'success' ? 'Approved' : l.status,
            at: l.created_at,
            simulated: false
          };
        });
      }
      if (Array.isArray(data.roles) && data.roles.length) {
        st.roles = data.roles.map(function (r) {
          return {
            id: r.id,
            name_ar: r.title_ar,
            name_en: r.title_en || r.title_ar,
            tier: r.workspace || 'standard',
            sensitive: r.workspace === 'admin',
            modules: Array.isArray(r.permissions) ? r.permissions : [],
            scope: r.workspace || 'none',
            sod_tags: []
          };
        });
      }
      if (Array.isArray(data.sessions)) {
        st.sessions = data.sessions.map(function (x) {
          return {
            id: x.id,
            account_id: x.user_id,
            account_name: x.user_name,
            device: x.device || '—',
            ip: x.ip || '—',
            location_ar: '—',
            location_en: '—',
            trusted: true,
            status: 'active',
            started_at: x.started_at,
            last_seen_at: x.last_seen_at || null
          };
        });
      }
      // Which parts of this state are read from the database. Everything not
      // named here is still the prototype list, and the page says so.
      st.live = {
        persons: true,
        accounts: true,
        companies: true,
        roles: true,
        sessions: true,
        auditLogs: true
      };
      save(st);
      window.ADMIN_USERS_LIVE = 'ok';
      return true;
    } catch (err) {
      window.ADMIN_USERS_LIVE = 'failed';
      console.warn('[AdminUsersData] syncFromBackend fallback:', err && err.message);
      return false;
    }
  }

  window.AdminUsersData = {
    syncFromBackend: syncFromBackend,
    getState: getState,
    resetState: resetState,
    getPerson: getPerson,
    getRole: getRole,
    getCompany: getCompany,
    getDept: getDept,
    computeKpis: computeKpis,
    changeAccountStatus: changeAccountStatus,
    createAccount: createAccount,
    submitPermissionChange: submitPermissionChange,
    decideRequest: decideRequest,
    revokeSession: revokeSession,
    createBreakGlass: createBreakGlass,
    executeBulkAction: executeBulkAction,
    runBulkImport: runBulkImport,
    saveAdminLayout: saveAdminLayout,
    completeTask: completeTask,
    resolveDuplicate: resolveDuplicate,
    revokeDelegation: revokeDelegation
  };
})();
