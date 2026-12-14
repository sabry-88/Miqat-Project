/* ==========================================================================
   Miqat Admin Workspace — Page 3: Sales Management Data & State Engine
   NOTE: Prototype/simulated data persisted locally in localStorage.
   ========================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'miqat_adm_sales_state_v1';

  var TEAMS = [
    { id: 'TEAM-ELITE', name_ar: 'فريق النخبة (VIP والعمرة المميزة)', name_en: 'Elite Team (VIP & Premium Umrah)', leader_id: 'EMP-SLS-02', monthly_target: 1800000, achieved: 1540000 },
    { id: 'TEAM-HAJJ', name_ar: 'فريق برامج الحج والعائلات', name_en: 'Hajj & Family Packages Team', leader_id: 'EMP-SLS-01', monthly_target: 1450000, achieved: 1120000 },
    { id: 'TEAM-DIGITAL', name_ar: 'فريق المبيعات الرقمية والاستجابة السريعة', name_en: 'Digital & Rapid Response Sales', leader_id: 'EMP-SLS-04', monthly_target: 950000, achieved: 640000 }
  ];

  var DEFAULT_EMPLOYEES = [
    {
      id: 'EMP-SLS-01', name_ar: 'أحمد صبري', name_en: 'Ahmed Sabry',
      title_ar: 'قائد فريق مبيعات أول', title_en: 'Senior Sales Team Lead', grade: 'G4',
      team_id: 'TEAM-HAJJ', manager_ar: 'مدير إدارة المبيعات', manager_en: 'Sales Director',
      status: 'active', employment_status: 'active', is_new: false,
      phone: '01012345001', email: 'ahmed.sabry@miqat.local',
      username: 'sls_ahmed_sabry', account_status: 'active', mfa_enabled: true,
      shift_window: '09:00 – 17:00', checkin_time: '08:56', worked_min: 340, break_min: 14, attendance_pct: 97,
      assigned_customers: 42, calls_count: 14, call_duration_min: 68, followups_done: 18, followups_pending: 3,
      bookings: 7, contracts: 5, conversion_pct: 27.8, sales_volume: 620000, monthly_target: 700000,
      target_pct: 88.6, commission_earned: 18600, productivity_score: 91, quality_score: 94,
      alerts_count: 1, last_activity_iso: '2026-11-30T11:30:00.000Z',
      last_action_ar: 'مراجعة عقد عمرة رجب للعميل محمود عبد الفتاح', last_action_en: 'Reviewed Rajab Umrah contract for Mahmoud Abdel Fattah',
      education_ar: 'بكالوريوس إدارة أعمال — جامعة القاهرة', education_en: 'B.Sc. Business Administration — Cairo University',
      skills: ['VIP Negotiation', 'Umrah Contracts', 'CRM'],
      permissions: { customer_pii: true, export_reports: true, edit_deals: true, sensitive_finance: false, bulk_reassign: true },
      docs: [
        { name_ar: 'الرقم القومي', name_en: 'National ID', expires: '2029-05-12', status: 'valid' },
        { name_ar: 'عقد العمل السنوي', name_en: 'Annual Employment Contract', expires: '2027-01-15', status: 'valid' }
      ],
      warnings: 0, eval_score: 92, dev_plan_ar: 'إعداد خطة تدريب للقيادة التنفيذية الربع الأول', dev_plan_en: 'Q1 Executive Leadership coaching track',
      notes_ar: 'أداء ثابت والتزام ممتاز بمواعيد المتابعة.', notes_en: 'Consistent delivery and strong follow-up punctuality.'
    },
    {
      id: 'EMP-SLS-02', name_ar: 'سارة منصور', name_en: 'Sara Mansour',
      title_ar: 'قائدة فريق النخبة VIP', title_en: 'VIP Elite Team Lead', grade: 'G5',
      team_id: 'TEAM-ELITE', manager_ar: 'مدير إدارة المبيعات', manager_en: 'Sales Director',
      status: 'on_break', employment_status: 'active', is_new: false,
      phone: '01012345002', email: 'sara.mansour@miqat.local',
      username: 'sls_sara_mansour', account_status: 'active', mfa_enabled: true,
      shift_window: '09:00 – 17:00', checkin_time: '08:52', worked_min: 310, break_min: 18, attendance_pct: 99,
      assigned_customers: 48, calls_count: 19, call_duration_min: 82, followups_done: 21, followups_pending: 1,
      bookings: 9, contracts: 7, conversion_pct: 33.3, sales_volume: 910000, monthly_target: 950000,
      target_pct: 95.8, commission_earned: 27300, productivity_score: 96, quality_score: 97,
      alerts_count: 0, last_activity_iso: '2026-11-30T11:12:00.000Z',
      last_action_ar: 'تأكيد حجوزات باقة شعبان ٥ نجوم', last_action_en: 'Confirmed Shaban 5-Star Umrah bookings',
      education_ar: 'ماجستير تسويق سياحي', education_en: 'M.Sc. Tourism Marketing',
      skills: ['VIP Accounts', '5-Star Packages', 'Mentoring'],
      permissions: { customer_pii: true, export_reports: true, edit_deals: true, sensitive_finance: true, bulk_reassign: true },
      docs: [
        { name_ar: 'الرقم القومي', name_en: 'National ID', expires: '2028-11-01', status: 'valid' },
        { name_ar: 'شهادة الجودة السياحية', name_en: 'Tourism Quality Cert', expires: '2026-12-20', status: 'expiring_soon' }
      ],
      warnings: 0, eval_score: 96, dev_plan_ar: 'توسيع محفظة عملاء الشركات الكبرى', dev_plan_en: 'Expand corporate VIP portfolio',
      notes_ar: 'أعلى معدل تحويل في الإدارة لهذا الشهر.', notes_en: 'Highest conversion rate in Sales this month.'
    },
    {
      id: 'EMP-SLS-03', name_ar: 'عمر طارق', name_en: 'Omar Tarek',
      title_ar: 'أخصائي مبيعات برامج عمرة', title_en: 'Umrah Sales Specialist', grade: 'G2',
      team_id: 'TEAM-HAJJ', manager_ar: 'أحمد صبري', manager_en: 'Ahmed Sabry',
      status: 'idle', employment_status: 'active', is_new: false,
      phone: '01012345003', email: 'omar.tarek@miqat.local',
      username: 'sls_omar_tarek', account_status: 'active', mfa_enabled: false,
      shift_window: '09:00 – 17:00', checkin_time: '09:28', worked_min: 165, break_min: 48, attendance_pct: 79,
      assigned_customers: 29, calls_count: 6, call_duration_min: 24, followups_done: 7, followups_pending: 8,
      bookings: 2, contracts: 1, conversion_pct: 11.1, sales_volume: 185000, monthly_target: 450000,
      target_pct: 41.1, commission_earned: 4200, productivity_score: 62, quality_score: 68,
      alerts_count: 3, last_activity_iso: '2026-11-30T10:05:00.000Z',
      last_action_ar: 'متابعة متأخرة للعميل إيهاب فاروق', last_action_en: 'Overdue follow-up for Ehab Farouk',
      education_ar: 'بكالوريوس سياحة وفنادق', education_en: 'B.A. Tourism & Hospitality',
      skills: ['Inbound Calls', 'Economy Packages'],
      permissions: { customer_pii: true, export_reports: false, edit_deals: false, sensitive_finance: false, bulk_reassign: false },
      docs: [
        { name_ar: 'الرقم القومي', name_en: 'National ID', expires: '2027-08-19', status: 'valid' },
        { name_ar: 'مسوغات التعيين', name_en: 'Onboarding Dossier', expires: '2026-11-15', status: 'expired' }
      ],
      warnings: 2, eval_score: 64, dev_plan_ar: 'خطة تحسين أداء (PIP) لمدة ٣٠ يوماً لرفع سرعة الاستجابة', dev_plan_en: '30-day PIP focused on response speed & follow-up closure',
      notes_ar: 'يتطلب متابعة يومية بسبب تأخر الردود.', notes_en: 'Requires daily coaching due to delayed follow-ups.'
    },
    {
      id: 'EMP-SLS-04', name_ar: 'نورهان عادل', name_en: 'Nourhan Adel',
      title_ar: 'قائدة المبيعات الرقمية', title_en: 'Digital Sales Lead', grade: 'G4',
      team_id: 'TEAM-DIGITAL', manager_ar: 'مدير إدارة المبيعات', manager_en: 'Sales Director',
      status: 'active', employment_status: 'active', is_new: false,
      phone: '01012345004', email: 'nourhan.adel@miqat.local',
      username: 'sls_nourhan_adel', account_status: 'active', mfa_enabled: true,
      shift_window: '10:00 – 18:00', checkin_time: '09:55', worked_min: 280, break_min: 10, attendance_pct: 96,
      assigned_customers: 39, calls_count: 16, call_duration_min: 71, followups_done: 19, followups_pending: 2,
      bookings: 6, contracts: 5, conversion_pct: 29.4, sales_volume: 495000, monthly_target: 580000,
      target_pct: 85.3, commission_earned: 14850, productivity_score: 89, quality_score: 92,
      alerts_count: 0, last_activity_iso: '2026-11-30T11:38:00.000Z',
      last_action_ar: 'توزيع طلبات واتساب الصباحية على الفريق الرقمي', last_action_en: 'Distributed morning WhatsApp leads to Digital team',
      education_ar: 'بكالوريوس إعلام وتسويق رقمي', education_en: 'B.A. Digital Marketing',
      skills: ['WhatsApp CRM', 'Lead Routing', 'Analytics'],
      permissions: { customer_pii: true, export_reports: true, edit_deals: true, sensitive_finance: false, bulk_reassign: true },
      docs: [{ name_ar: 'الرقم القومي', name_en: 'National ID', expires: '2030-03-01', status: 'valid' }],
      warnings: 0, eval_score: 90, dev_plan_ar: 'أتمتة قوالب الرد السريع', dev_plan_en: 'Automate rapid response templates',
      notes_ar: 'أداء رقمي متميز وسرعة استجابة أقل من ٤ دقائق.', notes_en: 'Strong digital conversion with <4m response time.'
    },
    {
      id: 'EMP-SLS-05', name_ar: 'خالد وليد', name_en: 'Khaled Walid',
      title_ar: 'أخصائي مبيعات VIP', title_en: 'VIP Sales Specialist', grade: 'G3',
      team_id: 'TEAM-ELITE', manager_ar: 'سارة منصور', manager_en: 'Sara Mansour',
      status: 'active', employment_status: 'active', is_new: true,
      phone: '01012345005', email: 'khaled.walid@miqat.local',
      username: 'sls_khaled_walid', account_status: 'active', mfa_enabled: true,
      shift_window: '09:00 – 17:00', checkin_time: '09:01', worked_min: 315, break_min: 15, attendance_pct: 94,
      assigned_customers: 24, calls_count: 11, call_duration_min: 52, followups_done: 13, followups_pending: 2,
      bookings: 4, contracts: 3, conversion_pct: 22.0, sales_volume: 380000, monthly_target: 450000,
      target_pct: 84.4, commission_earned: 11400, productivity_score: 84, quality_score: 88,
      alerts_count: 0, last_activity_iso: '2026-11-30T11:22:00.000Z',
      last_action_ar: 'إرسال عرض باقة فيرمونت لعائلة الدسوقي', last_action_en: 'Sent Fairmont package proposal to El-Desouky family',
      education_ar: 'بكالوريوس تجارة إنجليزي', education_en: 'B.Com English Section',
      skills: ['Consultative Sales', 'VIP Follow-up'],
      permissions: { customer_pii: true, export_reports: false, edit_deals: true, sensitive_finance: false, bulk_reassign: false },
      docs: [{ name_ar: 'الرقم القومي', name_en: 'National ID', expires: '2029-09-10', status: 'valid' }],
      warnings: 0, eval_score: 86, dev_plan_ar: 'إتمام برنامج تأهيل المبيعات المتقدمة', dev_plan_en: 'Complete advanced consultative sales track',
      notes_ar: 'موظف جديد يتقدم بسرعة ملحوظة.', notes_en: 'New hire ramping up rapidly.'
    },
    {
      id: 'EMP-SLS-06', name_ar: 'منى السعيد', name_en: 'Mona El-Saeed',
      title_ar: 'أخصائية حجوزات ومبيعات', title_en: 'Bookings & Sales Specialist', grade: 'G3',
      team_id: 'TEAM-DIGITAL', manager_ar: 'نورهان عادل', manager_en: 'Nourhan Adel',
      status: 'on_leave', employment_status: 'on_leave', is_new: false,
      phone: '01012345006', email: 'mona.elsaeed@miqat.local',
      username: 'sls_mona_elsaeed', account_status: 'active', mfa_enabled: true,
      shift_window: '10:00 – 18:00', checkin_time: '--', worked_min: 0, break_min: 0, attendance_pct: 91,
      assigned_customers: 18, calls_count: 0, call_duration_min: 0, followups_done: 0, followups_pending: 4,
      bookings: 3, contracts: 2, conversion_pct: 24.5, sales_volume: 245000, monthly_target: 400000,
      target_pct: 61.3, commission_earned: 7350, productivity_score: 78, quality_score: 89,
      alerts_count: 1, last_activity_iso: '2026-11-29T17:45:00.000Z',
      last_action_ar: 'في إجازة سنوية — مغطاة بـ نورهان عادل', last_action_en: 'On annual leave — covered by Nourhan Adel',
      education_ar: 'بكالوريوس ألسن', education_en: 'B.A. Al-Alsun Languages',
      skills: ['Bilingual Support', 'Booking Recovery'],
      permissions: { customer_pii: true, export_reports: false, edit_deals: true, sensitive_finance: false, bulk_reassign: false },
      docs: [{ name_ar: 'الرقم القومي', name_en: 'National ID', expires: '2028-04-22', status: 'valid' }],
      warnings: 0, eval_score: 85, dev_plan_ar: 'تطوير مهارات البيع الإضافي', dev_plan_en: 'Upselling & cross-selling skills',
      notes_ar: 'تم تفعيل التغطية المؤقتة خلال الإجازة.', notes_en: 'Temporary backup coverage active during leave.'
    },
    {
      id: 'EMP-SLS-07', name_ar: 'ياسين محمود', name_en: 'Yassin Mahmoud',
      title_ar: 'مستشار مبيعات مسائي', title_en: 'Evening Sales Advisor', grade: 'G2',
      team_id: 'TEAM-HAJJ', manager_ar: 'أحمد صبري', manager_en: 'Ahmed Sabry',
      status: 'not_started', employment_status: 'active', is_new: true,
      phone: '01012345007', email: 'yassin.mahmoud@miqat.local',
      username: 'sls_yassin_mahmoud', account_status: 'active', mfa_enabled: false,
      shift_window: '14:00 – 22:00', checkin_time: '--', worked_min: 0, break_min: 0, attendance_pct: 88,
      assigned_customers: 15, calls_count: 0, call_duration_min: 0, followups_done: 0, followups_pending: 3,
      bookings: 2, contracts: 1, conversion_pct: 18.0, sales_volume: 155000, monthly_target: 320000,
      target_pct: 48.4, commission_earned: 4650, productivity_score: 76, quality_score: 82,
      alerts_count: 0, last_activity_iso: '2026-11-29T21:50:00.000Z',
      last_action_ar: 'الوردية المسائية تبدأ ١٤:٠٠', last_action_en: 'Evening shift starts at 14:00',
      education_ar: 'بكالوريوس نظم معلومات', education_en: 'B.Sc. Information Systems',
      skills: ['Evening Inbound', 'CRM Entry'],
      permissions: { customer_pii: true, export_reports: false, edit_deals: false, sensitive_finance: false, bulk_reassign: false },
      docs: [{ name_ar: 'الرقم القومي', name_en: 'National ID', expires: '2030-01-11', status: 'valid' }],
      warnings: 0, eval_score: 80, dev_plan_ar: 'تفعيل المصادقة الثنائية MFA', dev_plan_en: 'Enable 2FA security policy',
      notes_ar: 'ملتزم بورديته المسائية.', notes_en: 'Reliable evening shift coverage.'
    },
    {
      id: 'EMP-SLS-08', name_ar: 'هبة الله فريد', name_en: 'Heba Farid',
      title_ar: 'مستشارة مبيعات (موقوفة مؤقتاً)', title_en: 'Sales Advisor (Suspended)', grade: 'G2',
      team_id: 'TEAM-DIGITAL', manager_ar: 'نورهان عادل', manager_en: 'Nourhan Adel',
      status: 'offline', employment_status: 'suspended', is_new: false,
      phone: '01012345008', email: 'heba.farid@miqat.local',
      username: 'sls_heba_farid', account_status: 'locked', mfa_enabled: true,
      shift_window: '09:00 – 17:00', checkin_time: '--', worked_min: 0, break_min: 0, attendance_pct: 71,
      assigned_customers: 0, calls_count: 0, call_duration_min: 0, followups_done: 0, followups_pending: 0,
      bookings: 0, contracts: 0, conversion_pct: 0, sales_volume: 0, monthly_target: 350000,
      target_pct: 0, commission_earned: 0, productivity_score: 52, quality_score: 60,
      alerts_count: 2, last_activity_iso: '2026-11-25T16:10:00.000Z',
      last_action_ar: 'حساب مقيد مؤقتاً لحين انتهاء التحقيق الإداري', last_action_en: 'Temporarily suspended pending administrative review',
      education_ar: 'بكالوريوس آداب', education_en: 'B.A. Arts',
      skills: ['Customer Outreach'],
      permissions: { customer_pii: false, export_reports: false, edit_deals: false, sensitive_finance: false, bulk_reassign: false },
      docs: [{ name_ar: 'الرقم القومي', name_en: 'National ID', expires: '2028-02-14', status: 'valid' }],
      warnings: 3, eval_score: 58, dev_plan_ar: 'مراجعة إدارية قبل العودة للعمل', dev_plan_en: 'Admin compliance review prior to reinstatement',
      notes_ar: 'تم سحب الجلسات وإعادة توزيع العملاء.', notes_en: 'Sessions revoked and customers reassigned.'
    }
  ];

  var DEFAULT_CASES = [
    {
      id: 'CASE-301', severity: 'critical', status: 'open',
      title_ar: 'تأخر متابعة ٤ عملاء VIP لدى عمر طارق (>١٨ ساعة)',
      title_en: '4 VIP Customer Follow-ups Overdue at Omar Tarek (>18h)',
      employee_id: 'EMP-SLS-03', customer_ar: 'إيهاب فاروق + ٣ آخرين', customer_en: 'Ehab Farouk + 3 others',
      wait_hours: 19, impact_ar: 'احتمال فقدان حجوزات بقيمة ٢١٠,٠٠٠ ج.م', impact_en: 'At-risk bookings worth 210,000 EGP',
      assigned_admin_ar: 'مدير النظام', assigned_admin_en: 'System Admin',
      notes_ar: 'يتطلب إعادة إسناد فوري أو تعديل خطة المتابعة.', notes_en: 'Requires immediate reassignment or follow-up plan update.'
    },
    {
      id: 'CASE-302', severity: 'high', status: 'escalated',
      title_ar: 'تغطية عملاء منى السعيد أثناء الإجازة السنوية',
      title_en: 'Customer Coverage for Mona El-Saeed During Annual Leave',
      employee_id: 'EMP-SLS-06', customer_ar: '٤ متابعات معلقة', customer_en: '4 pending follow-ups',
      wait_hours: 8, impact_ar: 'تأخر استجابة باقة شعبان الاقتصادية', impact_en: 'Delayed Shaban Economy response',
      assigned_admin_ar: 'نورهان عادل', assigned_admin_en: 'Nourhan Adel',
      notes_ar: 'تأكيد استلام المهام من الموظفة البديلة.', notes_en: 'Confirm backup handoff completion.'
    },
    {
      id: 'CASE-303', severity: 'medium', status: 'pending_decision',
      title_ar: 'اعتراض على احتساب عمولة عقد #MQ-CTR-2026-012',
      title_en: 'Commission Calculation Objection — #MQ-CTR-2026-012',
      employee_id: 'EMP-SLS-01', customer_ar: 'محمود عبد الفتاح', customer_en: 'Mahmoud Abdel Fattah',
      wait_hours: 5, impact_ar: 'فارق عمولة ١,٨٥٠ ج.م قيد المراجعة', impact_en: '1,850 EGP commission variance under review',
      assigned_admin_ar: 'مدير النظام', assigned_admin_en: 'System Admin',
      notes_ar: 'مراجعة الشريحة التراكمية للهدف الشهري.', notes_en: 'Verify monthly cumulative tier rate.'
    },
    {
      id: 'CASE-304', severity: 'high', status: 'open',
      title_ar: 'انتهاء صلاحية مستند تعيين لموظف نشط (EMP-SLS-03)',
      title_en: 'Expired Onboarding Dossier for Active Employee (EMP-SLS-03)',
      employee_id: 'EMP-SLS-03', customer_ar: 'حوكمة الموارد البشرية', customer_en: 'HR Governance',
      wait_hours: 36, impact_ar: 'تنبيه جودة بيانات وامتثال', impact_en: 'Data quality & compliance flag',
      assigned_admin_ar: 'مدير النظام', assigned_admin_en: 'System Admin',
      notes_ar: 'إرسال إشعار استيفاء المستند خلال ٤٨ ساعة.', notes_en: 'Issue 48h document renewal notice.'
    }
  ];

  var DEFAULT_COMMISSIONS = [
    { id: 'COM-801', employee_id: 'EMP-SLS-02', period: '2026-11', bookings: 9, contracts: 7, gross_sales: 910000, rate_pct: 3.0, bonus: 3500, deduction: 0, net_amount: 30800, stage: 'approved' },
    { id: 'COM-802', employee_id: 'EMP-SLS-01', period: '2026-11', bookings: 7, contracts: 5, gross_sales: 620000, rate_pct: 3.0, bonus: 1500, deduction: 0, net_amount: 20100, stage: 'objection' },
    { id: 'COM-803', employee_id: 'EMP-SLS-04', period: '2026-11', bookings: 6, contracts: 5, gross_sales: 495000, rate_pct: 3.0, bonus: 1000, deduction: 0, net_amount: 15850, stage: 'review' },
    { id: 'COM-804', employee_id: 'EMP-SLS-05', period: '2026-11', bookings: 4, contracts: 3, gross_sales: 380000, rate_pct: 2.5, bonus: 0, deduction: 0, net_amount: 9500, stage: 'preliminary' },
    { id: 'COM-805', employee_id: 'EMP-SLS-03', period: '2026-11', bookings: 2, contracts: 1, gross_sales: 185000, rate_pct: 2.0, bonus: 0, deduction: 500, net_amount: 3200, stage: 'review' }
  ];

  // The employee requests queue reads the employee_requests table through
  // admin-live-employee-requests.js; the four prototype rows are gone.
  var DEFAULT_REQUESTS = [];

  var DEFAULT_WORKFLOWS = [
    { id: 'WF-201', kind: 'pip', employee_id: 'EMP-SLS-03', title_ar: 'خطة تحسين أداء (PIP) — ٣٠ يوماً', title_en: '30-Day Performance Improvement Plan', stage: 'in_progress', due: '2026-12-28', owner_ar: 'أحمد صبري', owner_en: 'Ahmed Sabry' },
    { id: 'WF-202', kind: 'onboarding', employee_id: 'EMP-SLS-05', title_ar: 'استكمال تأهيل موظف مبيعات VIP', title_en: 'VIP Sales Onboarding Track', stage: 'verification', due: '2026-12-05', owner_ar: 'سارة منصور', owner_en: 'Sara Mansour' },
    { id: 'WF-203', kind: 'suspension', employee_id: 'EMP-SLS-08', title_ar: 'إيقاف مؤقت وسحب جلسات الدخول', title_en: 'Temporary Suspension & Session Revoke', stage: 'active_hold', due: '2026-12-10', owner_ar: 'مدير النظام', owner_en: 'System Admin' }
  ];

  function deepClone(v) { return JSON.parse(JSON.stringify(v)); }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.employees)) return parsed;
      }
    } catch (_) {}
    return {
      employees: deepClone(DEFAULT_EMPLOYEES),
      teams: deepClone(TEAMS),
      cases: deepClone(DEFAULT_CASES),
      commissions: deepClone(DEFAULT_COMMISSIONS),
      requests: deepClone(DEFAULT_REQUESTS),
      workflows: deepClone(DEFAULT_WORKFLOWS),
      targetHistory: [],
      auditLog: [
        { id: 'SAUD-1', time_iso: '2026-11-30T10:30:00.000Z', actor_ar: 'مدير النظام', actor_en: 'System Admin', entity: 'EMP-SLS-06', action_ar: 'تفعيل التغطية المؤقتة بواسطة نورهان عادل', action_en: 'Activated backup coverage via Nourhan Adel', note: '' }
      ],
      savedLayouts: [
        { id: 'executive', name_ar: 'العرض التنفيذي', name_en: 'Executive View', hiddenWidgets: ['live_stream'], pinnedKpis: ['sales', 'conversion', 'targets'] },
        { id: 'operations', name_ar: 'عمليات المبيعات', name_en: 'Sales Operations', hiddenWidgets: [], pinnedKpis: ['followups', 'calls', 'cases'] },
        { id: 'performance', name_ar: 'التركيز على الأداء', name_en: 'Performance Focus', hiddenWidgets: ['cmd_preview'], pinnedKpis: ['bookings', 'contracts', 'commissions'] }
      ],
      activeLayout: 'operations',
      config: {
        evalWeights: { quantitative: 45, quality: 25, commitment: 15, collaboration: 15 },
        escalationHours: 12
      }
    };
  }

  var state = loadState();
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
  }

  function addAudit(entity, actionAr, actionEn, note) {
    state.auditLog.unshift({
      id: 'SAUD-' + Date.now(),
      time_iso: new Date().toISOString(),
      actor_ar: 'مدير النظام (أنت)',
      actor_en: 'System Admin (You)',
      entity: entity,
      action_ar: actionAr,
      action_en: actionEn,
      note: note || ''
    });
    if (state.auditLog.length > 40) state.auditLog.length = 40;
    save();
  }

  function getEmployee(id) {
    return state.employees.find(function (e) { return e.id === id; }) || null;
  }

  function getTeam(id) {
    return state.teams.find(function (t) { return t.id === id; }) || null;
  }

  function actOnCase(caseId, action, note, reassignEmpId) {
    var c = state.cases.find(function (x) { return x.id === caseId; });
    if (!c) return null;
    if (action === 'resolve') c.status = 'resolved';
    else if (action === 'escalate') { c.status = 'escalated'; c.severity = 'critical'; }
    else if (action === 'reassign' && reassignEmpId) {
      c.employee_id = reassignEmpId;
      c.status = 'in_progress';
    }
    if (note) { c.notes_ar = note; c.notes_en = note; }
    addAudit(c.id, 'إجراء على الحالة ' + c.id + ': ' + action, 'Case action ' + c.id + ': ' + action, note);
    return c;
  }

  function updateEmployeeTarget(empId, newTarget, reason) {
    var emp = getEmployee(empId);
    if (!emp) return null;
    var prev = emp.monthly_target;
    emp.monthly_target = Number(newTarget) || prev;
    emp.target_pct = emp.monthly_target ? Number(((emp.sales_volume / emp.monthly_target) * 100).toFixed(1)) : 0;
    state.targetHistory.unshift({
      id: 'TGT-' + Date.now(),
      time_iso: new Date().toISOString(),
      emp_id: emp.id,
      prev_val: prev,
      new_val: emp.monthly_target,
      reason: reason || ''
    });
    addAudit(emp.id, 'تعديل هدف المبيعات من ' + prev + ' إلى ' + emp.monthly_target, 'Updated sales target from ' + prev + ' to ' + emp.monthly_target, reason);
    return emp;
  }

  function updateCommissionStage(comId, newStage, note) {
    var com = state.commissions.find(function (x) { return x.id === comId; });
    if (!com) return null;
    com.stage = newStage;
    addAudit(com.id, 'تغيير مرحلة العمولة ' + com.id + ' إلى ' + newStage, 'Commission ' + com.id + ' stage -> ' + newStage, note);
    return com;
  }

  // actOnRequest set the request status on the page's own list. The decision
  // route for an employee request existed and nothing called it.
  function actOnRequest(reqId, decision, note) {
    if (!reqId) return Promise.resolve({ ok: false, error: 'NOT_FOUND' });
    if (decision !== 'approved' && decision !== 'rejected') return Promise.resolve({ ok: false, error: 'DECISION_NOT_SUPPORTED' });
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return Promise.resolve({ ok: false, error: 'NO_API' });
    return window.AdminWorkspace.apiFetch('/api/admin/employee-requests/' + encodeURIComponent(reqId) + '/decide', {
      method: 'POST',
      body: JSON.stringify({ decision: decision, note: note || null })
    }).then(function () { return window.AdminSalesData.syncFromBackend(); })
      .then(function () { return { ok: true }; })
      .then(null, function (err) { return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' }; });
  }

  // The lock flipped a local status and said so. It asks the users route now:
  // the accounts table allows active, pending_review, restricted, suspended,
  // disabled, blocked and rejected, and 'locked' is not one of them.
  function toggleAccountLock(empId) {
    var emp = getEmployee(empId);
    if (!emp) return Promise.resolve({ ok: false, error: 'NOT_FOUND' });
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return Promise.resolve({ ok: false, error: 'NO_API' });
    // The sales list is keyed by the sales_employees row; the status route takes
    // the user behind it.
    var userId = emp.user_id || emp.id;
    if (!emp.user_id) return Promise.resolve({ ok: false, error: 'NO_USER_FOR_EMPLOYEE' });
    var next = emp.account_status === 'active' ? 'suspended' : 'active';
    return window.AdminWorkspace.apiFetch('/api/admin/users/' + encodeURIComponent(userId) + '/status', {
      method: 'PATCH',
      body: JSON.stringify({ status: next, reason: 'تبديل حالة الحساب من إدارة المبيعات' })
    }).then(function () { return window.AdminSalesData.syncFromBackend(); })
      .then(function () { return { ok: true, status: next }; })
      .then(null, function (err) { return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' }; });
  }

  // The permissions table used to toggle a per-employee flag on the local row
  // and log it as done. The schema stores permissions per role
  // (roles.permissions_json), not per employee, so there is nothing to write.
  function updatePermission(empId, permKey, val) {
    return { ok: false, error: 'PER_EMPLOYEE_PERMISSIONS_NOT_STORED' };
  }

  // createEmployee invented an employee row, an id from the local list, a
  // username@miqat.local address and an account status, and said the employee
  // was activated. The account now comes from the users route, with the first
  // password the admin types and must-change set on the account.
  function createEmployee(input) {
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return Promise.resolve({ ok: false, error: 'NO_API' });
    return window.AdminWorkspace.apiFetch('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify({
        name: input.name || null,
        phone: input.phone || null,
        role: 'sales_employee',
        password: input.password || null,
        governorate: 'cairo',
        must_change_password: true
      })
    }).then(function (res) {
      return window.AdminSalesData.syncFromBackend().then(function () {
        return { ok: true, user_id: (res && res.user && res.user.id) || null };
      });
    }).then(null, function (err) {
      return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' };
    });
  }

  function resetAll() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
    state = loadState();
    return state;
  }

  window.AdminSalesData = {
    getState: function () { return state; },
    save: save,
    getEmployees: function () { return state.employees; },
    getTeams: function () { return state.teams; },
    getCases: function () { return state.cases; },
    getCommissions: function () { return state.commissions; },
    getRequests: function () { return state.requests; },
    getWorkflows: function () { return state.workflows; },
    getAuditLog: function () { return state.auditLog; },
    getEmployee: getEmployee,
    getTeam: getTeam,
    actOnCase: actOnCase,
    updateEmployeeTarget: updateEmployeeTarget,
    updateCommissionStage: updateCommissionStage,
    actOnRequest: actOnRequest,
    toggleAccountLock: toggleAccountLock,
    updatePermission: updatePermission,
    createEmployee: createEmployee,
    addAudit: addAudit,
    resetAll: resetAll
  };
})();


/* ==========================================================================
   Page 3 Extension: Customer Assignments, Calls, Follow-ups,
   Interaction Timelines, Time-to-Close & 12-Hour No-Contact Alert Engine
   ========================================================================== */
(function () {
  'use strict';
  if (!window.AdminSalesData) return;

  var CRM_KEY = 'miqat_adm_sales_crm_v1';
  var NO_CONTACT_RULE_HOURS = 12;
  var REF_NOW_MS = new Date('2026-11-30T12:00:00.000Z').getTime();

  var DEFAULT_CUSTOMERS = [
    {
      id: 'CUS-S-101', name_ar: 'محمود عبد الفتاح', name_en: 'Mahmoud Abdel Fattah',
      phone: '01022114401', source_ar: 'حجز إلكتروني', source_en: 'Web Lead',
      employee_id: 'EMP-SLS-01', company_ar: 'شركة النور للسياحة الدينية', company_en: 'Al-Nour Religious Travel',
      program_ar: 'عمرة رجب المميزة', program_en: 'Elite Rajab Umrah', trip_type: 'umrah_vip',
      stage: 'contract_completed', booking_status: 'confirmed', contract_status: 'signed',
      assigned_at: '2026-11-26T09:00:00.000Z', first_contact_at: '2026-11-26T09:06:00.000Z',
      last_contact_at: '2026-11-30T09:30:00.000Z', booked_at: '2026-11-27T14:00:00.000Z',
      contract_at: '2026-11-28T16:00:00.000Z', first_response_min: 6, time_to_close_hours: 55,
      deal_value: 145000, last_result_ar: 'تم توقيع العقد وسداد الدفعة الكاملة', last_result_en: 'Contract signed & full payment settled',
      assignment_history: [{ from_id: null, to_id: 'EMP-SLS-01', at: '2026-11-26T09:00:00.000Z', reason_ar: 'توزيع تلقائي', reason_en: 'Auto-assigned' }]
    },
    {
      id: 'CUS-S-102', name_ar: 'سلوى حسن محمود', name_en: 'Salwa Hassan Mahmoud',
      phone: '01022114402', source_ar: 'واتساب', source_en: 'WhatsApp',
      employee_id: 'EMP-SLS-02', company_ar: 'شركة الرحمة للحج والعمرة', company_en: 'Al-Rahma Hajj & Umrah',
      program_ar: 'حج ٢٠٢٦ الاقتصادي', program_en: 'Economy Hajj 2026', trip_type: 'hajj_economy',
      stage: 'contract_completed', booking_status: 'confirmed', contract_status: 'signed',
      assigned_at: '2026-11-25T10:00:00.000Z', first_contact_at: '2026-11-25T10:04:00.000Z',
      last_contact_at: '2026-11-30T10:15:00.000Z', booked_at: '2026-11-26T15:30:00.000Z',
      contract_at: '2026-11-27T18:00:00.000Z', first_response_min: 4, time_to_close_hours: 56,
      deal_value: 290000, last_result_ar: 'عقد مكتمل ومؤكد', last_result_en: 'Completed & confirmed contract',
      assignment_history: [{ from_id: null, to_id: 'EMP-SLS-02', at: '2026-11-25T10:00:00.000Z', reason_ar: 'توزيع VIP', reason_en: 'VIP routing' }]
    },
    {
      id: 'CUS-S-103', name_ar: 'كريم عادل السيد', name_en: 'Karim Adel El-Sayed',
      phone: '01022114403', source_ar: 'حملة إعلانية', source_en: 'Ad Campaign',
      employee_id: 'EMP-SLS-02', company_ar: 'شركة النور للسياحة الدينية', company_en: 'Al-Nour Religious Travel',
      program_ar: 'عمرة شعبان ٥ نجوم', program_en: 'Shaban 5-Star Umrah', trip_type: 'umrah_5star',
      stage: 'booked', booking_status: 'deposit_paid', contract_status: 'pending',
      assigned_at: '2026-11-28T08:30:00.000Z', first_contact_at: '2026-11-28T08:35:00.000Z',
      last_contact_at: '2026-11-30T11:00:00.000Z', booked_at: '2026-11-29T13:00:00.000Z',
      contract_at: null, first_response_min: 5, time_to_close_hours: null,
      deal_value: 180000, last_result_ar: 'تم سداد العربون — بانتظار توقيع العقد', last_result_en: 'Deposit paid — awaiting contract signature',
      assignment_history: [{ from_id: null, to_id: 'EMP-SLS-02', at: '2026-11-28T08:30:00.000Z', reason_ar: 'توزيع تلقائي', reason_en: 'Auto-assigned' }]
    },
    {
      id: 'CUS-S-104', name_ar: 'إيهاب فاروق', name_en: 'Ehab Farouk',
      phone: '01022114404', source_ar: 'اتصال وارد', source_en: 'Inbound Call',
      employee_id: 'EMP-SLS-03', company_ar: 'شركة المروة للسياحة', company_en: 'Al-Marwa Travel',
      program_ar: 'باقة رمضان العائلية', program_en: 'Ramadan Family Package', trip_type: 'umrah_family',
      stage: 'follow_up', booking_status: 'none', contract_status: 'none',
      assigned_at: '2026-11-28T12:00:00.000Z', first_contact_at: '2026-11-28T12:25:00.000Z',
      last_contact_at: '2026-11-29T16:00:00.000Z', booked_at: null,
      contract_at: null, first_response_min: 25, time_to_close_hours: null,
      deal_value: 110000, last_result_ar: 'طلب عرض أسعار عائلي — لم يُتصل به منذ ٢٠ ساعة', last_result_en: 'Requested family quote — no contact for 20h',
      assignment_history: [{ from_id: null, to_id: 'EMP-SLS-03', at: '2026-11-28T12:00:00.000Z', reason_ar: 'توزيع وردية صباحية', reason_en: 'Morning shift routing' }]
    },
    {
      id: 'CUS-S-105', name_ar: 'هدى إبراهيم', name_en: 'Hoda Ibrahim',
      phone: '01022114405', source_ar: 'واتساب', source_en: 'WhatsApp',
      employee_id: 'EMP-SLS-03', company_ar: 'شركة المروة للسياحة', company_en: 'Al-Marwa Travel',
      program_ar: 'باقة رمضان العائلية', program_en: 'Ramadan Family Package', trip_type: 'umrah_family',
      stage: 'not_contacted', booking_status: 'none', contract_status: 'none',
      assigned_at: '2026-11-29T19:00:00.000Z', first_contact_at: null,
      last_contact_at: null, booked_at: null,
      contract_at: null, first_response_min: null, time_to_close_hours: null,
      deal_value: 95000, last_result_ar: 'لم يتم التواصل الفعلي منذ الإسناد (١٧ ساعة)', last_result_en: 'No actual contact since assignment (17h)',
      assignment_history: [{ from_id: null, to_id: 'EMP-SLS-03', at: '2026-11-29T19:00:00.000Z', reason_ar: 'توزيع تلقائي', reason_en: 'Auto-assigned' }]
    },
    {
      id: 'CUS-S-106', name_ar: 'ياسر فتحي', name_en: 'Yasser Fathi',
      phone: '01022114406', source_ar: 'حجز إلكتروني', source_en: 'Web Lead',
      employee_id: 'EMP-SLS-04', company_ar: 'شركة النور للسياحة الدينية', company_en: 'Al-Nour Religious Travel',
      program_ar: 'عمرة شعبان الاقتصادية', program_en: 'Economy Shaban Umrah', trip_type: 'umrah_economy',
      stage: 'contacted', booking_status: 'none', contract_status: 'none',
      assigned_at: '2026-11-30T08:00:00.000Z', first_contact_at: '2026-11-30T08:03:00.000Z',
      last_contact_at: '2026-11-30T10:45:00.000Z', booked_at: null,
      contract_at: null, first_response_min: 3, time_to_close_hours: null,
      deal_value: 68000, last_result_ar: 'مكالمة تعريفية ناجحة ومراجعة المواعيد', last_result_en: 'Successful intro call & schedule review',
      assignment_history: [{ from_id: null, to_id: 'EMP-SLS-04', at: '2026-11-30T08:00:00.000Z', reason_ar: 'المبيعات الرقمية', reason_en: 'Digital queue' }]
    },
    {
      id: 'CUS-S-107', name_ar: 'نادية فؤاد العطار', name_en: 'Nadia Fouad El-Attar',
      phone: '01022114407', source_ar: 'توصية عميل', source_en: 'Referral',
      employee_id: 'EMP-SLS-05', company_ar: 'شركة الصفوة لكبار الشخصيات', company_en: 'Al-Safwa VIP Tours',
      program_ar: 'عمرة VIP المباشرة', program_en: 'Direct VIP Umrah', trip_type: 'umrah_vip',
      stage: 'follow_up', booking_status: 'none', contract_status: 'none',
      assigned_at: '2026-11-29T11:00:00.000Z', first_contact_at: '2026-11-29T11:09:00.000Z',
      last_contact_at: '2026-11-30T09:10:00.000Z', booked_at: null,
      contract_at: null, first_response_min: 9, time_to_close_hours: null,
      deal_value: 210000, last_result_ar: 'مراجعة عرض الغرف المطلة على الحرم', last_result_en: 'Reviewing Haram-view suite offer',
      assignment_history: [{ from_id: null, to_id: 'EMP-SLS-05', at: '2026-11-29T11:00:00.000Z', reason_ar: 'توزيع VIP', reason_en: 'VIP routing' }]
    },
    {
      id: 'CUS-S-108', name_ar: 'طارق جمال', name_en: 'Tarek Gamal',
      phone: '01022114408', source_ar: 'اتصال وارد', source_en: 'Inbound Call',
      employee_id: 'EMP-SLS-06', company_ar: 'شركة الرحمة للحج والعمرة', company_en: 'Al-Rahma Hajj & Umrah',
      program_ar: 'عمرة شعبان الاقتصادية', program_en: 'Economy Shaban Umrah', trip_type: 'umrah_economy',
      stage: 'new', booking_status: 'none', contract_status: 'none',
      assigned_at: '2026-11-29T20:00:00.000Z', first_contact_at: null,
      last_contact_at: null, booked_at: null,
      contract_at: null, first_response_min: null, time_to_close_hours: null,
      deal_value: 72000, last_result_ar: 'بانتظار التغطية البديلة (١٦ ساعة بدون تواصل)', last_result_en: 'Awaiting backup coverage (16h no contact)',
      assignment_history: [{ from_id: null, to_id: 'EMP-SLS-06', at: '2026-11-29T20:00:00.000Z', reason_ar: 'توزيع تلقائي', reason_en: 'Auto-assigned' }]
    }
  ];

  var DEFAULT_CALLS = [
    { id: 'CALL-501', customer_id: 'CUS-S-101', employee_id: 'EMP-SLS-01', direction: 'outbound', status: 'answered', duration_sec: 420, timestamp: '2026-11-30T09:30:00.000Z', outcome_ar: 'تأكيد استلام العقد الموقع', outcome_en: 'Confirmed signed contract receipt', notes_ar: 'العميل راضٍ عن الترتيبات.', notes_en: 'Customer satisfied with arrangements.', recording_status: 'simulated_unavailable' },
    { id: 'CALL-502', customer_id: 'CUS-S-102', employee_id: 'EMP-SLS-02', direction: 'outbound', status: 'answered', duration_sec: 510, timestamp: '2026-11-30T10:15:00.000Z', outcome_ar: 'تأكيد جدول الرحلة', outcome_en: 'Confirmed flight schedule', notes_ar: 'تمت مراجعة التأشيرات.', notes_en: 'Visas reviewed.', recording_status: 'simulated_unavailable' },
    { id: 'CALL-503', customer_id: 'CUS-S-103', employee_id: 'EMP-SLS-02', direction: 'inbound', status: 'answered', duration_sec: 315, timestamp: '2026-11-30T11:00:00.000Z', outcome_ar: 'استفسار عن موعد القسط الثاني', outcome_en: 'Inquiry about second installment', notes_ar: 'تم إرسال جدول السداد.', notes_en: 'Payment schedule sent.', recording_status: 'simulated_unavailable' },
    { id: 'CALL-504', customer_id: 'CUS-S-104', employee_id: 'EMP-SLS-03', direction: 'outbound', status: 'no_answer', duration_sec: 0, timestamp: '2026-11-29T16:00:00.000Z', outcome_ar: 'لم يرد العميل — يتطلب إعادة محاولة', outcome_en: 'No answer — retry required', notes_ar: 'لم تتم معاودة الاتصال بعد.', notes_en: 'Not retried yet.', recording_status: 'simulated_unavailable' },
    { id: 'CALL-505', customer_id: 'CUS-S-106', employee_id: 'EMP-SLS-04', direction: 'outbound', status: 'answered', duration_sec: 285, timestamp: '2026-11-30T10:45:00.000Z', outcome_ar: 'اهتمام مبدئي بباقة شعبان', outcome_en: 'Initial interest in Shaban package', notes_ar: 'يرغب في مقارنة فندقين.', notes_en: 'Wants to compare two hotels.', recording_status: 'simulated_unavailable' },
    { id: 'CALL-506', customer_id: 'CUS-S-107', employee_id: 'EMP-SLS-05', direction: 'outbound', status: 'answered', duration_sec: 390, timestamp: '2026-11-30T09:10:00.000Z', outcome_ar: 'إرسال عرض السعر المعدل', outcome_en: 'Sent revised VIP quote', notes_ar: 'متابعة غداً صباحاً.', notes_en: 'Follow up tomorrow morning.', recording_status: 'simulated_unavailable' }
  ];

  var DEFAULT_FOLLOWUPS = [
    { id: 'FU-701', customer_id: 'CUS-S-103', employee_id: 'EMP-SLS-02', type_ar: 'متابعة توقيع العقد', type_en: 'Contract Signature Follow-up', scheduled_at: '2026-11-30T14:00:00.000Z', completed_at: null, status: 'due', priority: 'high', delay_hours: 0, outcome_ar: 'بانتظار الإجراء', outcome_en: 'Pending action', notes_ar: 'التأكد من توقيع العقد الإلكتروني.', notes_en: 'Verify e-contract signature.' },
    { id: 'FU-702', customer_id: 'CUS-S-104', employee_id: 'EMP-SLS-03', type_ar: 'معاودة اتصال عرض الأسعار', type_en: 'Quote Callback Follow-up', scheduled_at: '2026-11-29T18:00:00.000Z', completed_at: null, status: 'overdue', priority: 'critical', delay_hours: 18, outcome_ar: 'متأخرة بدون نتيجة مسجلة', outcome_en: 'Overdue without recorded outcome', notes_ar: 'لم يقم الموظف بالمتابعة في الموعد.', notes_en: 'Employee missed scheduled window.' },
    { id: 'FU-703', customer_id: 'CUS-S-105', employee_id: 'EMP-SLS-03', type_ar: 'تواصل أولي', type_en: 'Initial Contact', scheduled_at: '2026-11-29T20:00:00.000Z', completed_at: null, status: 'overdue', priority: 'critical', delay_hours: 16, outcome_ar: 'متأخرة — لم يتم التواصل', outcome_en: 'Overdue — never contacted', notes_ar: 'تجاوزت قاعدة ١٢ ساعة.', notes_en: 'Exceeded 12h rule.' },
    { id: 'FU-704', customer_id: 'CUS-S-106', employee_id: 'EMP-SLS-04', type_ar: 'مقارنة الفنادق', type_en: 'Hotel Comparison Call', scheduled_at: '2026-12-01T11:00:00.000Z', completed_at: null, status: 'due', priority: 'medium', delay_hours: 0, outcome_ar: 'مجدولة للغد', outcome_en: 'Scheduled tomorrow', notes_ar: 'إرسال مقارنة مسافة الحرم.', notes_en: 'Send Haram distance comparison.' },
    { id: 'FU-705', customer_id: 'CUS-S-101', employee_id: 'EMP-SLS-01', type_ar: 'تأكيد ما بعد التعاقد', type_en: 'Post-Contract Confirmation', scheduled_at: '2026-11-30T09:00:00.000Z', completed_at: '2026-11-30T09:30:00.000Z', status: 'completed', priority: 'medium', delay_hours: 0, outcome_ar: 'مكتملة بنجاح', outcome_en: 'Completed successfully', notes_ar: 'تم تأكيد كافة المستندات.', notes_en: 'All documents confirmed.' },
    { id: 'FU-706', customer_id: 'CUS-S-107', employee_id: 'EMP-SLS-05', type_ar: 'تأجيل بناءً على طلب العميل', type_en: 'Rescheduled per Customer Request', scheduled_at: '2026-12-01T15:00:00.000Z', completed_at: null, status: 'rescheduled', priority: 'medium', delay_hours: 0, outcome_ar: 'مؤجلة لـ ١ ديسمبر', outcome_en: 'Rescheduled to Dec 1', notes_ar: 'العميلة مسافرة اليوم.', notes_en: 'Customer traveling today.' }
  ];

  function clone(v) { return JSON.parse(JSON.stringify(v)); }

  function loadCrm() {
    try {
      var raw = localStorage.getItem(CRM_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && Array.isArray(p.customers)) return p;
      }
    } catch (_) {}
    return {
      customers: clone(DEFAULT_CUSTOMERS),
      calls: clone(DEFAULT_CALLS),
      followups: clone(DEFAULT_FOLLOWUPS)
    };
  }

  var crm = loadCrm();
  function saveCrm() {
    try { localStorage.setItem(CRM_KEY, JSON.stringify(crm)); } catch (_) {}
  }

  function getNoContactAlerts(thresholdHours) {
    var limit = Number(thresholdHours) || NO_CONTACT_RULE_HOURS;
    return crm.customers.filter(function (c) {
      if (c.stage === 'contract_completed' || c.stage === 'cancelled') return false;
      var refIso = c.last_contact_at || c.assigned_at;
      if (!refIso) return false;
      var hours = (REF_NOW_MS - new Date(refIso).getTime()) / 3600000;
      return hours >= limit;
    }).map(function (c) {
      var refIso = c.last_contact_at || c.assigned_at;
      var hours = Math.round((REF_NOW_MS - new Date(refIso).getTime()) / 3600000);
      return {
        customer: c,
        elapsed_hours: hours,
        never_contacted: !c.last_contact_at
      };
    });
  }

  function getCustomerTimeline(customerId) {
    var cust = crm.customers.find(function (c) { return c.id === customerId; });
    if (!cust) return [];
    var events = [];

    (cust.assignment_history || []).forEach(function (ah) {
      var emp = window.AdminSalesData.getEmployee(ah.to_id);
      events.push({
        time: ah.at,
        kind: 'assignment',
        completed: true,
        actor_ar: emp ? emp.name_ar : ah.to_id,
        actor_en: emp ? emp.name_en : ah.to_id,
        title_ar: ah.from_id ? ('إعادة إسناد العميل إلى ' + (emp ? emp.name_ar : ah.to_id)) : ('إسناد العميل إلى ' + (emp ? emp.name_ar : ah.to_id)),
        title_en: ah.from_id ? ('Reassigned customer to ' + (emp ? emp.name_en : ah.to_id)) : ('Assigned customer to ' + (emp ? emp.name_en : ah.to_id)),
        detail_ar: ah.reason_ar,
        detail_en: ah.reason_en
      });
    });

    crm.calls.filter(function (cl) { return cl.customer_id === customerId; }).forEach(function (cl) {
      var emp = window.AdminSalesData.getEmployee(cl.employee_id);
      events.push({
        time: cl.timestamp,
        kind: 'call',
        completed: true,
        actor_ar: emp ? emp.name_ar : cl.employee_id,
        actor_en: emp ? emp.name_en : cl.employee_id,
        title_ar: (cl.direction === 'inbound' ? 'مكالمة واردة' : 'مكالمة صادرة') + ' (' + cl.duration_sec + ' ثانية)',
        title_en: (cl.direction === 'inbound' ? 'Inbound Call' : 'Outbound Call') + ' (' + cl.duration_sec + 's)',
        detail_ar: cl.outcome_ar + ' — ' + cl.notes_ar,
        detail_en: cl.outcome_en + ' — ' + cl.notes_en
      });
    });

    crm.followups.filter(function (fu) { return fu.customer_id === customerId; }).forEach(function (fu) {
      var emp = window.AdminSalesData.getEmployee(fu.employee_id);
      events.push({
        time: fu.completed_at || fu.scheduled_at,
        kind: 'followup',
        completed: fu.status === 'completed',
        actor_ar: emp ? emp.name_ar : fu.employee_id,
        actor_en: emp ? emp.name_en : fu.employee_id,
        title_ar: (fu.status === 'completed' ? 'متابعة مكتملة: ' : 'متابعة مجدولة/معلقة: ') + fu.type_ar,
        title_en: (fu.status === 'completed' ? 'Completed Follow-up: ' : 'Scheduled/Pending Follow-up: ') + fu.type_en,
        detail_ar: fu.outcome_ar + ' — ' + fu.notes_ar,
        detail_en: fu.outcome_en + ' — ' + fu.notes_en
      });
    });

    if (cust.booked_at) {
      events.push({
        time: cust.booked_at,
        kind: 'booking',
        completed: true,
        actor_ar: cust.company_ar,
        actor_en: cust.company_en,
        title_ar: 'إنشاء حجز مؤكد',
        title_en: 'Confirmed Booking Created',
        detail_ar: cust.program_ar,
        detail_en: cust.program_en
      });
    }

    if (cust.contract_at) {
      events.push({
        time: cust.contract_at,
        kind: 'contract',
        completed: true,
        actor_ar: cust.company_ar,
        actor_en: cust.company_en,
        title_ar: 'توقيع وإتمام العقد',
        title_en: 'Contract Signed & Completed',
        detail_ar: cust.program_ar,
        detail_en: cust.program_en
      });
    }

    return events.sort(function (a, b) { return new Date(b.time) - new Date(a.time); });
  }

  // reassignCustomer moved the customer on the local list and wrote an audit
  // line, and the server never heard of it. It now posts the single move to the
  // sales CRM route and re-reads.
  function reassignCustomer(customerId, toEmpId, reason) {
    if (!customerId || !toEmpId) return Promise.resolve({ ok: false, error: 'EMPLOYEE_REQUIRED' });
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) return Promise.resolve({ ok: false, error: 'NO_API' });
    return window.AdminWorkspace.apiFetch('/api/admin/sales/customers/' + encodeURIComponent(customerId) + '/reassign', {
      method: 'POST',
      body: JSON.stringify({ to_employee_id: toEmpId, reason: reason || '' })
    }).then(function (res) {
      return window.AdminSalesData.syncFromBackend().then(function () {
        var cust = (crm.customers || []).filter(function (c) { return c.id === customerId; })[0] || null;
        return { ok: true, customer: cust, from: res && res.from, to: res && res.to };
      });
    }).then(null, function (err) {
      return { ok: false, error: (err && err.message) || 'REQUEST_FAILED' };
    });
  }

  function updateFollowupStatus(fuId, newStatus, outcomeText) {
    var fu = crm.followups.find(function (f) { return f.id === fuId; });
    if (!fu) return null;
    fu.status = newStatus;
    if (newStatus === 'completed') {
      fu.completed_at = new Date().toISOString();
      fu.delay_hours = 0;
      var cust = crm.customers.find(function (c) { return c.id === fu.customer_id; });
      if (cust) cust.last_contact_at = fu.completed_at;
    }
    if (outcomeText) {
      fu.outcome_ar = outcomeText;
      fu.outcome_en = outcomeText;
    }
    saveCrm();
    window.AdminSalesData.addAudit(fu.id, 'تحديث حالة المتابعة ' + fu.id + ' إلى ' + newStatus, 'Updated follow-up ' + fu.id + ' to ' + newStatus, outcomeText);
    return fu;
  }

  // The funnel used to match the prototype stage names only ('new',
  // 'not_contacted', 'booked'), so every customer the database stored as
  // fresh_lead or booked_pending_contract fell out of the chart and the card
  // printed zero for them. The buckets below are the stages the CRM really
  // stores, and a stage nobody mapped is counted under its own name instead of
  // disappearing.
  var FUNNEL_BUCKETS = {
    new: 'new', fresh_lead: 'new',
    not_contacted: 'not_contacted', awaiting_contact: 'not_contacted',
    contacted: 'contacted',
    follow_up: 'follow_up',
    booked: 'booked', booked_pending_contract: 'booked', booked_pending_payment: 'booked',
    contract_completed: 'contract_completed'
  };

  function getFunnelStats() {
    var order = ['new', 'not_contacted', 'contacted', 'follow_up', 'booked', 'contract_completed'];
    var counts = {};
    crm.customers.forEach(function (c) {
      var raw = c.stage || 'unrecorded';
      var key = FUNNEL_BUCKETS[raw] || raw;
      counts[key] = (counts[key] || 0) + 1;
    });
    Object.keys(counts).forEach(function (k) {
      if (order.indexOf(k) === -1) order.push(k);
    });
    return order.map(function (st) { return { stage: st, count: counts[st] || 0 }; });
  }

  function getCompanyContribution() {
    var map = {};
    crm.customers.forEach(function (c) {
      if (!map[c.company_ar]) {
        map[c.company_ar] = { name_ar: c.company_ar, name_en: c.company_en, customers: 0, bookings: 0, contracts: 0, value: 0 };
      }
      map[c.company_ar].customers += 1;
      if (c.booking_status === 'confirmed' || c.booking_status === 'deposit_paid') map[c.company_ar].bookings += 1;
      if (c.contract_status === 'signed') map[c.company_ar].contracts += 1;
      map[c.company_ar].value += c.deal_value || 0;
    });
    return Object.keys(map).map(function (k) { return map[k]; });
  }

  var baseReset = window.AdminSalesData.resetAll;
  window.AdminSalesData.NO_CONTACT_RULE_HOURS = NO_CONTACT_RULE_HOURS;
  // The sales area as the database holds it. Each person's workload is counted
  // from their own customers, calls and follow-ups; anything the tables do not
  // carry reads as a dash so the page can label it instead of inventing it.
  function txt(v, fb) { return (v === null || v === undefined || v === '') ? (fb || '—') : v; }
  function slug(v) { return String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }

  function mapEmployee(e, api) {
    var acts = (api.activity || []).filter(function (a) { return a.employee_id === e.id; });
    var workedSec = (api.sessions || []).filter(function (x) { return x.employee_id === e.id; })
      .reduce(function (a, x) { return a + Number(x.worked_seconds || 0); }, 0);
    return {
      id: e.id, user_id: e.user_id || null, name_ar: txt(e.name_ar), name_en: txt(e.name_en),
      title_ar: txt(e.role_title_ar), title_en: txt(e.role_title_en), grade: '—',
      team_id: 'TEAM-' + slug(e.department_en || 'sales'),
      manager_ar: '—', manager_en: '—',
      status: e.status || '—', employment_status: e.status || '—', is_new: false,
      phone: txt(e.phone), email: txt(e.email), whatsapp: txt(e.whatsapp, e.phone),
      username: txt(e.phone), account_status: txt(e.user_status), mfa_enabled: false,
      shift_window: '—', checkin_time: '—',
      worked_min: Math.round(workedSec / 60), break_min: 0, attendance_pct: '—',
      assigned_customers: e.customers_count, calls_count: e.calls_count,
      call_duration_min: e.call_minutes,
      followups_done: e.followups_done, followups_pending: e.followups_pending,
      bookings: e.bookings_count, contracts: e.contracts_count,
      conversion_pct: e.customers_count ? Math.round((e.bookings_count / e.customers_count) * 1000) / 10 : '—',
      sales_volume: e.sales_volume_egp, monthly_target: e.monthly_target,
      // The admin overview carries the monthly target as a count of activity,
      // and the server measures it against distinct contacted customers plus
      // bookings plus contracts - not against sales volume. Dividing the volume
      // by that target printed a 157,000% achievement, so the page shows a dash
      // and leaves the percentage to the employee's own performance screen.
      target_pct: '—',
      commission_earned: Math.round(Number(e.commission_piastres || 0) / 100),
      points: e.points, badges_count: e.badges_count,
      productivity_score: '—', quality_score: '—', alerts_count: e.followups_overdue,
      last_activity_iso: txt(e.last_login_at),
      last_action_ar: acts[0] ? txt(acts[0].desc_ar) : '—',
      last_action_en: acts[0] ? txt(acts[0].desc_en) : '—',
      education_ar: '—', education_en: '—', skills: [], permissions: {}, docs: [],
      warnings: '—', eval_score: '—', dev_plan_ar: '—', dev_plan_en: '—',
      notes_ar: '—', notes_en: '—'
    };
  }

  function mapTeams(employees) {
    var by = {};
    employees.forEach(function (e) {
      var k = e.team_id;
      // The team card compares teams by the sales volume they actually made.
      // It used to divide that money by the employees' monthly target, and that
      // target counts activities, not pounds: the card printed 157,292%.
      by[k] = by[k] || {
        id: k,
        name_ar: e.department_ar && e.department_ar !== '—' ? e.department_ar : 'بدون قسم مسجل',
        name_en: e.department_en && e.department_en !== '—' ? e.department_en : 'No department recorded',
        leader_id: e.id, monthly_target: 0, activity_target: 0, sales: 0, achieved: 0, members: 0
      };
      by[k].monthly_target += Number(e.monthly_target || 0);
      by[k].activity_target += Number(e.monthly_target || 0);
      by[k].sales += Number(e.sales_volume || 0);
      by[k].members += 1;
    });
    return Object.keys(by).map(function (k) { return by[k]; });
  }

  function mapCustomer(c) {
    return {
      id: c.id, name_ar: txt(c.name_ar), name_en: txt(c.name_en), phone: txt(c.phone),
      source_ar: txt(c.source), source_en: txt(c.source),
      employee_id: c.owner_employee_id, company_ar: txt(c.company_name_ar), company_en: txt(c.company_name_en),
      program_ar: txt(c.program_ar), program_en: txt(c.program_en), trip_type: '—',
      stage: c.stage || '—',
      booking_status: Number(c.booking_completed) === 1 ? 'confirmed' : 'not_booked',
      contract_status: Number(c.contract_signed) === 1 ? 'signed' : 'not_signed',
      payment_status: Number(c.payment_confirmed) === 1 ? 'confirmed' : 'pending',
      assigned_at: c.created_at, first_contact_at: '—', last_contact_at: '—',
      booked_at: '—', contract_at: '—', first_response_min: '—', time_to_close_hours: '—',
      deal_value: Number(c.total_amount_egp || 0), paid_value: Number(c.paid_amount_egp || 0),
      governorate: txt(c.governorate), referrer_ar: txt(c.referrer_name), referrer_en: txt(c.referrer_name),
      last_result_ar: '—', last_result_en: '—', assignment_history: []
    };
  }

  function mapFollowup(f) {
    return {
      id: f.id, employee_id: f.employee_id, customer_id: f.customer_id,
      due_at: f.due_at, status: f.status || '—', priority: f.priority || '—',
      purpose: txt(f.purpose), notes: txt(f.notes, ''),
      completed_at: f.completed_at || null, completed_via: txt(f.completed_via),
      customer_name_ar: txt(f.customer_name_ar), customer_name_en: txt(f.customer_name_en),
      customer_phone: txt(f.customer_phone),
      owner_name_ar: txt(f.owner_name_ar), owner_name_en: txt(f.owner_name_en)
    };
  }

  function mapCall(c) {
    return {
      id: c.id, employee_id: c.employee_id, customer_id: c.customer_id,
      direction: c.direction || '—', duration_seconds: Number(c.duration_seconds || 0),
      outcome: txt(c.outcome), notes: txt(c.notes, ''),
      started_at: c.started_at || c.created_at, ended_at: c.ended_at || null,
      customer_name_ar: txt(c.customer_name_ar), customer_name_en: txt(c.customer_name_en),
      customer_phone: txt(c.customer_phone),
      owner_name_ar: txt(c.owner_name_ar), owner_name_en: txt(c.owner_name_en)
    };
  }

  async function syncFromBackend() {
    // The people screens paint a refusal line instead of tables when this read
    // has not succeeded. 'ok' is the only value that lets a table stand.
    window.ADMIN_SALES_LIVE = 'loading';
    if (!window.AdminWorkspace || !window.AdminWorkspace.apiFetch) { window.ADMIN_SALES_LIVE = 'failed'; return false; }
    try {
      var api = await window.AdminWorkspace.apiFetch('/api/admin/sales/overview', { method: 'GET' });
      if (!api || !api.success) { window.ADMIN_SALES_LIVE = 'failed'; return false; }

      var employees = (api.employees || []).map(function (e) { return mapEmployee(e, api); });
      var st = window.AdminSalesData.getState();
      st.employees = employees;
      st.teams = mapTeams(employees);
      st.commissions = (api.commissions || []).map(function (c) {
        return {
          id: c.id, employee_id: c.sales_user_id, booking_reference: txt(c.booking_reference),
          period: String(c.created_at || '').slice(0, 7), status: c.status || '—',
          amount: Math.round(Number(c.amount_piastres || 0) / 100),
          amount_piastres: Number(c.amount_piastres || 0),
          eligible_at: c.eligible_at || null, paid_at: c.paid_at || null,
          owner_name_ar: txt(c.owner_name_ar), owner_name_en: txt(c.owner_name_en)
        };
      });
      st.requests = (api.points || []).map(function (p) {
        return { id: p.id, employee_id: p.employee_id, type: 'points', points: Number(p.points || 0),
          title_ar: txt(p.reason_ar), title_en: txt(p.reason_en), status: 'recorded', created_at: p.created_at };
      });
      st.badges = api.badges || [];
      st.badgeCatalogue = api.badgeCatalogue || [];
      st.sessions = api.sessions || [];
      st.activity = api.activity || [];
      st.totals = api.totals || {};
      st.seeded = api.seeded || null;
      st.live = { employees: true, teams: true, commissions: true, points: true, badges: true, sessions: true, activity: true };
      window.AdminSalesData.save(st);

      crm.customers = (api.customers || []).map(mapCustomer);
      crm.followups = (api.followups || []).map(mapFollowup);
      crm.calls = (api.calls || []).map(mapCall);
      saveCrm();

      window.ADMIN_SALES_LIVE = 'ok';
      if (window.AdminWorkspace.refresh) window.AdminWorkspace.refresh();
      return true;
    } catch (err) {
      window.ADMIN_SALES_LIVE = 'failed';
      console.warn('[AdminSalesData] syncFromBackend fallback:', err && err.message);
      return false;
    }
  }

  window.AdminSalesData.syncFromBackend = syncFromBackend;
  function bootSync() { try { syncFromBackend(); } catch (_) {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootSync);
  else bootSync();

  window.AdminSalesData.getCustomers = function () { return crm.customers; };
  window.AdminSalesData.getCustomer = function (id) { return crm.customers.find(function (c) { return c.id === id; }) || null; };
  window.AdminSalesData.getCalls = function () { return crm.calls; };
  window.AdminSalesData.getFollowups = function () { return crm.followups; };
  window.AdminSalesData.getNoContactAlerts = getNoContactAlerts;
  window.AdminSalesData.getCustomerTimeline = getCustomerTimeline;
  window.AdminSalesData.reassignCustomer = reassignCustomer;
  window.AdminSalesData.updateFollowupStatus = updateFollowupStatus;
  window.AdminSalesData.getFunnelStats = getFunnelStats;
  window.AdminSalesData.getCompanyContribution = getCompanyContribution;
  window.AdminSalesData.resetAll = function () {
    try { localStorage.removeItem(CRM_KEY); } catch (_) {}
    crm = loadCrm();
    return baseReset();
  };
})();
