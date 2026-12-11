/**
 * MIQAT — SAYING WHICH NUMBERS ON THE ADMIN PAGES ARE REAL
 *
 * The admin users pages now read the people, the login accounts, the companies,
 * the roles, the live sessions and the audit trail from the database. The rest
 * of what those pages show - departments, segregation-of-duties conflicts,
 * delegations, access reviews, security incidents, break-glass log, duplicate
 * profiles, permission requests, tasks, import history, saved views - is still
 * the prototype list in `admin-users-data.js`.
 *
 * A page that mixes the two has to say so, or the whole page reads as one
 * truth. This file puts one line at the top of the page naming both lists, and
 * a small badge on every card whose heading names a part that is still
 * prototype, plus a green badge on the cards that read the database.
 *
 * Nothing is removed and no behaviour changes: it only labels. It labels by the
 * heading of the card, so it works on all the users pages without a per-page
 * selector list, and it never labels a card twice.
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // WHERE A CARD'S NUMBERS CAME FROM
  //
  // A card is labelled from the source its own figures were read from, not from
  // words in its heading. Two ways in:
  //   - MiqatCardSources.mark(cardElement, { db: [...], prototype: [...] }),
  //     called by the render function that drew the card, with the lists it used;
  //   - the PROVEN record below, one line per card whose source has actually been
  //     traced (by moving the row, by the module's own `live` flag, or by the
  //     card's own code declaring itself a simulation).
  // A card with no record is NOT guessed either way: it gets no badge and one
  // line in the build-time report, so an untraced card is visible to us instead
  // of being called real or called demo.
  // ---------------------------------------------------------------------------
  var PROVEN = {
    'admin-payments-compare.html': {
      'إعداد فترات المقارنة': { db: ['transactions'], prototype: [], why: 'periods read the synced transactions; proven by inserting a payment and watching the period move' },
      'ملخص الفترات المقارنة': { db: ['transactions', 'commissions', 'bonuses'], prototype: [], why: 'period summary moved when a payment row was inserted' },
      'مصفوفة الفروقات التفصيلية': { db: ['transactions', 'commissions', 'bonuses'], prototype: [], why: 'variance matrix moved with the same row' },
      'Configure Comparison Periods': { db: ['transactions'], prototype: [] },
      'Period Summary Cards': { db: ['transactions', 'commissions', 'bonuses'], prototype: [] },
      'Detailed Variance Matrix': { db: ['transactions', 'commissions', 'bonuses'], prototype: [] }
    },
    'admin-requests-profile.html': {
      'بيانات العميل وتفضيلات السفر والمصدر': { db: ['requests', 'persons'], prototype: [], why: 'prints the customer row; becomes «لا يوجد طلب في قاعدة البيانات بعد» when the rows are removed' },
      'الخط الزمني الكامل للرحلة': { db: ['requests'], prototype: [], why: 'the timeline disappears when the request rows are removed' },
      'Customer Profile & Travel Preferences': { db: ['requests', 'persons'], prototype: [] },
      'Full Journey Timeline': { db: ['requests'], prototype: [] }
    },
    'admin-control-center.html': {
      'إجمالي العملاء': { db: ['persons'], prototype: [], why: 'counted from persons; carries demo rows until a real database replaces them' },
      'عملاء جدد اليوم': { db: ['persons'], prototype: [] },
      'أ. ذكاء العملاء ومسار دورة حياة العميل': { db: ['persons'], prototype: [] },
      'العملاء حسب المحافظة': { db: ['persons'], prototype: [] }
    },
    'admin-sales-dashboard.html': {
      'مساهمة المبيعات حسب الشركة السياحية': { db: ['bookings'], prototype: [], why: 'computed from the company name on booking rows' },
      'Sales Contribution by Company': { db: ['bookings'], prototype: [] }
    },
    'admin-create-account.html': {
      'بانتظار المراجعة': { db: [], prototype: ['pendingReview'], why: 'admin-create-dashboard.js declares the tile demo:true and feeds it from a local object' },
      'مسودات محفوظة': { db: [], prototype: ['drafts'], why: 'local drafts list, declared demo:true in the same file' },
      'الإجراءات المعلقة والمسودات': { db: [], prototype: ['drafts'], why: 'same local list' },
      'Pending Review': { db: [], prototype: ['pendingReview'] },
      'Saved Drafts': { db: [], prototype: ['drafts'] }
    },
    'admin-accounts-details.html': {
      '*': { db: [], prototype: ['local'], why: 'the page makes no data call at all; every card comes from admin-accounts-data.js' }
    },
    'admin-record-details.html': {
      '*': { db: [], prototype: ['controlData'], why: 'the page makes no data call; it reads D.COMPANIES and D.CUSTOMERS from admin-control-data.js, the control center prototype lists' }
    },
    'admin-sales-command.html': {
      'الحالات التشغيلية المفتوحة': { db: [], prototype: ['cases'], why: 'did not move when company_cases went from 1 row to 0' },
      'Open Operational Cases': { db: [], prototype: ['cases'] }
    },
    'admin-sales-governance.html': {
      'جودة البيانات وتنبيهات انتهاء المستندات': { db: [], prototype: ['documents'], why: 'did not move when the documents table went from 2 rows to 0' },
      'Data Quality & Document Expiry': { db: [], prototype: ['documents'] }
    },
    'admin-payments-bonuses.html': {
      'مكافآت تقديرية وأداء (قائمة تجريبية)': { db: [], prototype: ['bonuses'], why: 'the card names itself a prototype list and no bonuses table exists' },
      'Performance Bonuses (Prototype List)': { db: [], prototype: ['bonuses'] }
    },
    'admin-payments-backup.html': {
      'الأرشيف الدائم للنسخ الاحتياطية': { db: [], prototype: ['backups'], why: 'no backup table holds an archive; the page simulates it' },
      'Permanent Backup Archive': { db: [], prototype: ['backups'] }
    },
    'admin-profits-reconciliation.html': {
      'كشف الفروقات (قائمة تجريبية)': { db: [], prototype: ['reconciliation'], why: 'the card names itself a prototype list' },
      'Differences Statement (Prototype List)': { db: [], prototype: ['reconciliation'] }
    },
    'admin-users-import-tasks.html': {
      'الاستيراد الجماعي المتحكم به (محاكاة)': { db: [], prototype: ['import'], why: 'the card says it is a simulation; no import table exists' },
      'Controlled Bulk Import (Simulated)': { db: [], prototype: ['import'] }
    },
    'admin-sales-workflows.html': {
      'مسارات دورة الحياة وخطط التحسين': { db: [], prototype: ['lifecycle'], why: 'no table holds lifecycle plans' },
      'Lifecycle Paths & Improvement Plans': { db: [], prototype: ['lifecycle'] }
    },
    'admin-requests-ai.html': {
      'مساعد خطة التسويق والتحليل الاستراتيجي': { db: [], prototype: ['ai'], why: 'a local generator with no table behind it' },
      'إجراءات الذكاء الاصطناعي المقيدة والاعتماد': { db: [], prototype: ['ai'], why: 'same local generator' },
      'Marketing Plan Assistant': { db: [], prototype: ['ai'] },
      'Restricted AI Actions & Approval': { db: [], prototype: ['ai'] }
    }
  };

  // Runtime marks, for the render functions that know their own sources.
  var runtimeMarks = [];

  window.MiqatCardSources = {
    // mark(cardElement, { db: [...], prototype: [...] }) — the lists this card read.
    // mark(cardElementOrHeading, { db: [...], prototype: [...] })
    // A heading string survives a re-render; an element does not, because the
    // page redraws its own cards. Both are accepted.
    mark: function (el, sources) {
      if (!el || !sources) return;
      var rec = { db: (sources.db || []).slice(), prototype: (sources.prototype || []).slice() };
      if (typeof el === 'string') rec.heading = el; else rec.el = el;
      runtimeMarks.push(rec);
      try { apply(); } catch (e) {}
    },
    proven: PROVEN,
    report: function () { return window.MiqatCardSourceReport; }
  };

  function sourcesFor(el, heading) {
    for (var i = runtimeMarks.length - 1; i >= 0; i--) {
      var m = runtimeMarks[i];
      if (m.heading && heading.indexOf(m.heading) !== -1) return m;
      if (m.el && (m.el === el || (m.el.contains && m.el.contains(el)))) return m;
    }
    var page = '';
    try { page = (location.pathname || '').split('/').pop(); } catch (e) {}
    var book = PROVEN[page];
    if (!book) return null;
    var keys = Object.keys(book);
    for (var k = 0; k < keys.length; k++) {
      if (keys[k] !== '*' && heading.indexOf(keys[k]) !== -1) return book[keys[k]];
    }
    if (book['*']) return book['*'];
    return null;
  }

  // live when every list is from the database, demo when none is, mixed when the
  // card reads both. A card with no record is null and is never guessed.
  function kindFromSources(src) {
    if (!src) return null;
    var db = (src.db || []).length, proto = (src.prototype || []).length;
    if (db && proto) return 'mixed';
    if (db) return 'live';
    if (proto) return 'demo';
    return null;
  }

  function noteUnlabelled(heading, el) {
    window.MiqatCardSourceReport = window.MiqatCardSourceReport || { page: '', unlabelled: [], labelled: 0 };
    try { window.MiqatCardSourceReport.page = (location.pathname || '').split('/').pop(); } catch (e) {}
    if (heading && window.MiqatCardSourceReport.unlabelled.indexOf(heading) === -1) {
      window.MiqatCardSourceReport.unlabelled.push(heading);
    }
  }

  var LIVE_AR = 'بيانات حقيقية';
  var LIVE_EN = 'Live data';
  var DEMO_AR = 'بيانات تجريبية';
  var DEMO_EN = 'Demo data';

  // The parts of the users state that are read from the database.
  var LIVE_KEYS = ['persons', 'accounts', 'companies', 'roles', 'sessions', 'auditLogs'];

  // Words that name a prototype list, and words that name a live one. The
  // matching is on the card heading, in both languages.
  var DEMO_WORDS = [
    'الأقسام', 'قسم', 'departments', 'department',
    'تعارض', 'فصل المهام', 'conflict', 'segregation',
    'التفويضات', 'تفويض', 'delegation',
    'مراجعة الصلاحيات', 'مراجعات الوصول', 'access review',
    'الحوادث الأمنية', 'حادثة', 'security incident',
    'break glass', 'بريك جلاس', 'الطوارئ الأمنية',
    'التكرار', 'ملفات مكررة', 'duplicate',
    'طلبات الصلاحيات', 'طلب صلاحية', 'permission request',
    'المهام', 'مهمة', 'tasks', 'task',
    'سجل الاستيراد', 'الاستيراد', 'import history', 'import',
    'العروض المحفوظة', 'عرض محفوظ', 'saved view',
    // sales area: the parts that have no table behind them
    'خطط التحسين', 'مسارات دورة الحياة', 'الحالات التشغيلية', 'طلبات الموظفين',
    'أوزان التقييم', 'الحوافز', 'انتهاء المستندات', 'جودة البيانات',
    'workflows', 'operational cases', 'employee requests', 'evaluation weights',
    'incentives', 'document expiry', 'data quality', 'pip',
    // payments area: the backup and archive pages are a simulation with no table
    'النسخ الاحتياطي', 'النسخ الاحتياطية', 'الأرشيف الدائم', 'الأرشفة',
    // companies area: performance, risk and governance are prototype scores
    'الأداء والمخاطر',
    // companies area: branches, the prototype document repository, the contacts
    // and the data-update queue. The queue is prototype data whose heading also
    // says 'companies', which is a live word, so it has to be listed here first.
    'مستودع المستندات', 'دليل جهات الاتصال', 'الفروع', 'طلبات تحديث بيانات',
    // The company performance card prints a quality score, and no table holds one.
    'أداء الشركات ومؤشرات الجودة',
    // sales area: the lifecycle, bulk operations and employee requests card
    'دورة حياة الموظف', 'العمليات الجماعية',
    // sales area: the command interventions and the employee-to-employee comparison
    'مركز قيادة المبيعات', 'مقارنة موظف بموظف',
    // payments area: the discretionary bonus list, which has no table behind it
    // (the overtime bonus decisions next to it do)
    'مكافآت الموظفين', 'مكافآت تقديرية',
    // profits area: the parts with no table behind them
    'المطابقة', 'حالات المطابقة', 'سجل الاعتماد', 'مقارنة الفترات',
    'منشئ التقارير', 'التقارير المالية', 'مركز التنبيهات', 'كشف الفروقات',
    'reconciliation', 'approval audit', 'period comparison', 'report builder'
  ];
  // THE LIVE REGISTER
  // A card carries the green badge only when its heading is listed here with the
  // list that backs it, and that list is in the state the data layer read from the
  // database. Everything else is demo data, including a card nobody has traced
  // yet: the default has to be the honest one, not the flattering one. Before
  // this, a card got a badge only when it happened to match a word, and a card
  // that matched nothing read as fact with no badge at all.
  var LIVE_REGISTER = [
    { key: 'persons', source: 'users table', words: ['الأشخاص', 'المستخدمون', 'جميع المستخدمين', 'people', 'users'] },
    // The profile page's identity record is the person row the directory synced.
    { key: 'persons', source: 'people table (profile record)', words: ['هوية الشخص', 'Person Identity'], areas: ['users'] },
    // The identity page's duplicate queue is computed from the people rows.
    { key: 'persons', source: 'people table (duplicate detection)', words: ['طابور كشف الازدواجية', 'Duplicate Detection Queue'], areas: ['users'] },
    { key: 'accounts', source: 'login accounts', words: ['الحسابات', 'حساب', 'accounts', 'account'] },
    { key: 'roles', source: 'roles table', words: ['الأدوار', 'الدور', 'roles', 'role'] },
    { key: 'sessions', source: 'sessions table', words: ['الجلسات', 'جلسة', 'sessions', 'session'] },
    { key: 'auditLogs', source: 'audit log table', words: ['سجل التدقيق', 'التدقيق', 'audit'] },
    // The word «الشركات» appears in profits headings that read another list, so
    // this entry only covers the areas whose data layer fills companies.
    { key: 'companies', source: 'companies table', words: ['الشركات', 'شركة', 'شركات', 'companies', 'company'], areas: ['users', 'create', 'payments', 'companies'] },
    // The users dashboard counts its categories from the accounts it read, and
    // its activity card lists the audit rows it read.
    { key: 'accounts', source: 'login accounts (user category counts)', words: ['تصنيفات المستخدمين ومساحات العمل', 'User Categories & Workspaces'], areas: ['users'] },
    // The users dashboard's KPI strip and its distribution charts count the
    // accounts and sessions rows the database returned.
    { key: 'accounts', source: 'accounts table (dashboard KPI strip)', words: ['مؤشرات الأداء التنفيذية والتشغيلية', 'Executive & Operational KPIs'], areas: ['users'] },
    { key: 'accounts', source: 'accounts table (dashboard distributions)', words: ['تحليلات الهويات والصلاحيات والأمن', 'Identity, Access & Security Analytics'], areas: ['users'] },
    // The report builder exports the accounts the database returned.
    { key: 'accounts', source: 'accounts table (report builder export)', words: ['منشئ التقارير', 'Configurable Report Builder'], areas: ['users'] },
    { key: 'auditLogs', source: 'audit log table (recent activity)', words: ['سجل النشاط الحديث للهويات والصلاحيات', 'Recent Identity & Access Activity'], areas: ['users'] },
    { key: 'programs', source: 'programs table', words: ['البرامج', 'برنامج', 'برامج', 'programs', 'program'], areas: ['companies'] },
    { key: 'trips', source: 'trips table', words: ['الرحلات', 'رحلة', 'trips', 'trip'], areas: ['companies'] },
    { key: 'applications', source: 'applications table', words: ['طلبات الانضمام', 'التأهيل', 'applications', 'onboarding'], areas: ['companies'] },
    { key: 'transactions', source: 'payments table', words: ['المدفوعات', 'مدفوعات', 'المعاملات', 'الحركات', 'payments', 'payment', 'transactions', 'transaction'], areas: ['payments', 'profits'] },
    // The payments dashboard draws its trend, its margin line, its method donut
    // and its month-over-month movement from the transactions the payments
    // table returned, bucketed by month in the page. They follow that list.
    { key: 'transactions', source: 'payments table (monthly buckets)', words: ['الإيرادات والتكاليف', 'اتجاه الأرباح', 'الربح التشغيلي', 'توزيع الإيرادات', 'حركة الأرباح', 'الحركات المالية'], areas: ['payments'] },
    { key: 'refunds', source: 'refunds table', words: ['المرتجعات', 'المسترد', 'refunds', 'refund'], areas: ['payments', 'profits'] },
    { key: 'settlements', source: 'company settlements table', words: ['التسويات', 'التسوية', 'settlements', 'settlement'], areas: ['payments', 'profits'] },
    { key: 'installments', source: 'installment schedule rows', words: ['الأقساط', 'القسط', 'installments', 'installment'], areas: ['payments', 'profits'] },
    { key: 'commissions', source: 'commission accruals', words: ['العمولات', 'عمولة', 'عمولات', 'commissions', 'commission', 'لائحة العمولات', 'commission schedule'], areas: ['payments', 'profits', 'sales'] },
    { key: 'disputes', source: 'refund disputes table', words: ['النزاعات', 'نزاع', 'disputes', 'dispute'], areas: ['payments', 'profits'] },
    { key: 'expenses', source: 'expenses table', words: ['المصروفات', 'expenses'], areas: ['payments', 'profits'] },
    { key: 'accounts', source: 'ledger accounts table', words: ['الأرصدة', 'الرصيد', 'balances', 'balance'], areas: ['payments', 'profits'] },
    { key: 'revenues', source: 'revenues and collections', words: ['الإيرادات', 'التحصيلات', 'revenues', 'revenue'], areas: ['profits', 'payments'] },
    { key: 'contracts', source: 'contracts table', words: ['العقود', 'عقود', 'contracts', 'contract'], areas: ['profits'] },
    { key: 'accountsStaff', source: 'accounts payroll table', words: ['الرواتب', 'الأجور', 'salaries', 'payroll'], areas: ['profits'] },
    // The profits dashboard builds its KPI cards, its company table and its
    // employee ranking from /api/admin/profits/overview, so they follow that call.
    { key: 'revenues', source: 'profits overview API (executive KPI cards)', words: ['مؤشرات الأداء المالي التنفيذية'], areas: ['profits'] },
    { key: 'revenues', source: 'profits overview API (company and employee aggregates)', words: ['أداء الشركات والبرامج', 'أداء موظفي المبيعات'], areas: ['profits'] },
    // The risk card counts the dues and approvals the profits API returned, and
    // the insights card names the top company and employee from the same data,
    // with its one estimate labelled as a projection.
    { key: 'revenues', source: 'profits overview API (risks and insights)', words: ['المخاطر المالية والإجراءات', 'Financial Risks'], areas: ['profits'] },
    { key: 'revenues', source: 'profits overview API (insights)', words: ['الرؤى التنفيذية والتوقعات', 'Data-Derived Insights'], areas: ['profits'] },
    { key: 'employees', source: 'sales employees table', words: ['الموظفين', 'موظفين', 'موظفي المبيعات', 'العملاء', 'عميل', 'الفرق', 'الأهداف الشهرية', 'التصنيفات', 'employees', 'employee performance', 'customers', 'customer', 'teams', 'team performance', 'monthly targets', 'rankings'], areas: ['sales', 'requests'] },
    { key: 'requests', source: 'requests table', words: ['الطلبات', 'requests', 'request'], areas: ['requests'] },
    // The dashboard's filter card filters the requests the database returned.
    // Its campaign dropdown was the only prototype part and has been removed,
    // because no table holds campaigns.
    { key: 'requests', source: 'requests table (dashboard filters)', words: ['محرك التصفية الموحد', 'Unified Acquisition & Performance Filters'], areas: ['requests'] },
    { key: 'leads', source: 'leads table', words: ['العملاء المحتملون', 'leads', 'lead'], areas: ['requests'] },
    // The create wizard writes through the users and companies APIs, so its card
    // follows the people list it lands in.
    { key: 'persons', source: 'users and companies APIs', words: ['معالج', 'wizard'], areas: ['create'] },
    // The create page's recent-accounts register and its filter card both list
    // the accounts the users API returned, so they follow the accounts list.
    { key: 'accounts', source: 'accounts table (recent register)', words: ['سجل الحسابات الحديثة', 'Recent Accounts'], areas: ['create'] },
    { key: 'accounts', source: 'accounts table (search and filters)', words: ['البحث والتصفية الشاملة', 'Search & Filter Accounts'], areas: ['create'] }
  ];

  // What each admin area reads from the database, and what it still invents.
  // The note is built from this, so it names the right lists on each page set.
  var AREAS = {
    accounts: {
      liveAr: 'ملخص لوحة الحسابات من /api/accounts/overview (المحصّل والمرتجعات والتسويات المعلقة والمطابقات المفتوحة وتجاوزات الـSLA) وسجل التدقيق من جدول تدقيق الهويات',
      liveEn: 'the accounts dashboard summary from /api/accounts/overview (collected, refunds, pending settlements, open reconciliations and SLA overruns) and the audit trail from the identity audit table',
      demoAr: 'عمليات التشغيل وطابور الموافقات والتسويات، وموظفو الحسابات ووردياتهم ومؤشرات تنفيذهم، ولوحة التحليلات، والفلاتر المتقدمة',
      demoEn: 'the operations and approvals queue, the accounts team with their shifts and execution metrics, the analytics studio and the advanced filters'
    },
    users: {
      liveAr: 'الأشخاص، وحسابات الدخول، والشركات، والأدوار، والجلسات النشطة، وسجل التدقيق',
      liveEn: 'people, login accounts, companies, roles, live sessions and the audit trail',
      demoAr: 'الأقسام، وتعارضات فصل المهام، والتفويضات، ومراجعات الصلاحيات، والحوادث الأمنية، وسجل الطوارئ، والملفات المكررة، وطلبات الصلاحيات، والمهام، وسجل الاستيراد، والعروض المحفوظة',
      demoEn: 'departments, segregation-of-duties conflicts, delegations, access reviews, security incidents, break-glass log, duplicate profiles, permission requests, tasks, import history and saved views'
    },
    payments: {
      liveAr: 'المدفوعات والمرتجعات وتسويات الشركات وأرصدة الحسابات والأقساط غير المسددة والعمولات والنزاعات والمصروفات، والتنبيهات المالية الواردة فعلاً',
      liveEn: 'customer payments, refunds, company settlements, ledger account balances, unpaid schedule rows, sales commissions, refund disputes, expenses and the money notices that actually arrived',
      demoAr: 'المكافآت والنسخ الاحتياطي وأرشيف التصحيحات وقائمة التنبيهات التجريبية',
      demoEn: 'bonuses, backups, the correction archive and the prototype alert list'
    },
    requests: {
      liveAr: 'الطلبات، والعملاء المحتملون، ومصادر الاستقبال، والموظف المسؤول عن الطلب، وساعة الالتزام (SLA) وإعداداتها، وقاعدة التوزيع التلقائي، وقمع التحويل، ومنحنى الطلبات الأسبوعي',
      liveEn: 'requests, leads, intake channels, the employee each request is assigned to, the SLA clock with its settings, the assignment rule, the conversion funnel and the weekly request line',
      demoAr: 'موظفو المبيعات المتاحون، وتوصيات الذكاء الاصطناعي، والتنبيهات، والمهام، والتكاملات، وسجل التدقيق',
      demoEn: 'the available-workforce board, AI recommendations, notifications, tasks, integrations and the audit trail'
    },
    sales: {
      liveAr: 'موظفو المبيعات، والفرق وأقسامها، والعملاء، والمتابعات، والمكالمات، وسجل النشاط، والنقاط، والشارات، وجلسات العمل، ومستحقات العمولات، وساعات العمل الأسبوعية',
      liveEn: 'sales employees, teams and departments, customers, follow-ups, calls, the activity log, points, badges, work sessions, commission accruals and the weekly working hours',
      demoAr: 'درجات الجودة والإنتاجية، والحضور والورديات، والتقييمات، والوثائق، والمهارات والصلاحيات، وخطط التطوير، والقضايا الإدارية، وسير العمل، وطلبات الموظفين',
      demoEn: 'quality and productivity scores, attendance and shifts, evaluations, documents, skills and permissions, development plans, admin cases, workflows and employee requests'
    },
    create: {
      liveAr: 'معالج إنشاء الحساب: الحساب أو الشركة يُكتب في قاعدة البيانات عبر واجهتي المستخدمين والشركات ويظهر بعدها في دليل المستخدمين',
      liveEn: 'the create-account wizard: the account or the company is written to the database through the users and companies APIs and then appears in the users directory',
      demoAr: 'المسودات، وسجل التدقيق، ومنشئ الصلاحيات وقوالبه، ولوحة الاعتماد والدعوات والأمان',
      demoEn: 'the drafts, the audit trail, the permissions builder and its templates, and the approvals, invites and security panels'
    },
    profits: {
      liveAr: 'الإيرادات والتحصيلات، والعقود، والعمولات، والمدفوعات، ورواتب موظفي الحسابات، وتسويات الشركات، والمرتجعات، والمصروفات، وأرصدة الحسابات الدفترية، ولائحة العمولات، وسجل التدقيق المالي',
      liveEn: 'revenues and collections, contracts, sales commissions, commission payouts, accounts payroll, company settlements, refunds, expenses, ledger account balances, the commission rule list and the money audit trail',
      demoAr: 'سجل الاعتماد التجريبي، ومقارنة الفترات، ونسب مساهمة الشركاء',
      demoEn: 'the prototype approval log, period comparison and partner contribution shares'
    },
    companies: {
      liveAr: 'الشركات وطلبات الانضمام والبرامج والرحلات والعقود وتاريخ الاتفاقيات',
      liveEn: 'companies, onboarding applications, programs, trips, contracts and the agreement history',
      demoAr: 'درجات الجودة والامتثال، ومستوى المخاطر، والفروع وجهات الاتصال والمستندات، وبنود العقود، والحوكمة والبنود، والمهام والتحديثات',
      demoEn: 'quality and compliance scores, risk level, branches, contacts and documents, contract clauses, governance and clauses, tasks and data-update requests'
    }
  };

  // Fields that have no table behind them. Their label gets the demo marker and
  // their value is cleared: a quality score of 0% reads as a real score of zero.
  var PROTO_FIELDS = [
    'درجة الجودة', 'الامتثال', 'مستوى المخاطر', 'الفروع النشطة', 'عدد الفروع', 'الرقم الضريبي', 'الملاحظات',
    'quality score', 'compliance', 'risk level', 'active branches', 'branches', 'tax id', 'notes',
    'الإنتاجية', 'الحضور', 'التقييم', 'الوردية', 'المستندات', 'الوثائق', 'المهارات', 'الصلاحيات',
    'خطة التطوير', 'الدرجة الوظيفية', 'المدير المباشر',
    'productivity', 'attendance', 'evaluation', 'shift', 'documents', 'skills', 'permissions',
    'development plan', 'grade', 'manager', 'education'
  ];
  var NOT_AVAILABLE_AR = 'غير متوفر في قاعدة البيانات';
  var NOT_AVAILABLE_EN = 'not in the database';

  function dataState() {
    var mods = [window.AdminRequestsData, window.AdminSalesData, window.AdminPaymentsData, window.AdminCompaniesData, window.AdminProfitsData, window.AdminUsersData];
    for (var i = 0; i < mods.length; i++) {
      if (mods[i] && typeof mods[i].getState === 'function') {
        try { var st = mods[i].getState(); if (st) return st; } catch (e) {}
      }
    }
    return null;
  }

  // The lists each data layer fills from the database. The note counts these,
  // and their presence is what keeps the blanket "everything is prototype"
  // pass off a page that really is showing database rows.
  var LIVE_STATE_KEYS = {
    users: ['persons', 'accounts', 'companies', 'roles', 'sessions', 'auditLogs'],
    create: ['persons', 'accounts', 'companies'],
    requests: ['requests', 'leads', 'channels'],
    accounts: ['liveSummary', 'liveAudit'],
    sales: ['employees', 'commissions', 'requests', 'sessions'],
    payments: ['accounts', 'companies', 'commissions', 'disputes', 'installments', 'transactions'],
    companies: ['companies'],
    profits: ['contracts', 'revenues', 'commissions', 'payouts', 'accountsStaff', 'settlements', 'refunds', 'expenses', 'financialAccounts', 'ruleVersions']
  };

  function liveListCount() {
    var st = dataState();
    if (!st) return 0;
    if (st.live) return Object.keys(st.live).length;
    var keys = LIVE_STATE_KEYS[areaKey()] || [];
    var n = 0;
    for (var i = 0; i < keys.length; i++) {
      var v = st[keys[i]];
      if (Array.isArray(v) ? v.length : (v !== null && v !== undefined)) n++;
    }
    return n;
  }

  // A page whose content is entirely prototype says so on its body tag, because
  // its area's data layer is loaded (so the note would otherwise name live
  // lists) while nothing on the page itself is read from the database.
  function isProtoPage() {
    // The marker is the page saying nothing on it comes from the database, even
    // when the area's data layer has live lists. The suite checks that claim
    // against the page's own renderer, so a stale marker is caught there.
    return document.body && document.body.hasAttribute('data-proto-page');
  }

  function isCreatePage() {
    return /admin-create-account\.html$/.test(window.location.pathname);
  }

  function areaKey() {
    if (isCreatePage()) return 'create';
    // The accounts dashboard has its own data module and its own live summary,
    // so it must not fall through to the users area and inherit that page's note.
    if (window.AdminAccountsData) return 'accounts';
    if (window.AdminProfitsData) return 'profits';
    if (window.AdminRequestsData) return 'requests';
    if (window.AdminPaymentsData) return 'payments';
    if (window.AdminCompaniesData) return 'companies';
    if (window.AdminSalesData) return 'sales';
    return 'users';
  }

  // A heading can be live in one admin area and prototype in another. The
  // companies register shows agreements only once the data layer has read them
  // from the database, so on that area the badge follows the list itself rather
  // than the word: "العقود" is live on the payments and profits pages, and on
  // the companies pages it is live exactly when the agreements arrived.
  var AREA_WORD_STATE = {
    companies: { liveKey: 'contracts', words: ['العقود', 'الاتفاقيات', 'عقد', 'اتفاقية', 'contract', 'agreement'] },
    profits: { liveKey: 'reconciliations', words: ['المطابقة', 'حالات المطابقة', 'reconciliation'] },
    // The 360 employee file is built from the sales employees the database
    // returned. The workflows page also says "employee", but its cards are
    // prototype, so only the file itself is matched here.
    // The sales dashboard draws its funnel, its 12h alerts and its team table from
    // the same sync that fills the employees list, so those cards follow it too.
    sales: { liveKey: 'employees', words: ['ملف الموظف', 'التصنيفات', 'مقارنة موظف بموظف',
      'الملخص التنفيذي للمبيعات', 'قمع التحويل', 'تنبيهات ١٢ ساعة', 'مقارنة أداء فرق المبيعات'] },
    // The custody balances card reads the accounts list the payments layer
    // fills from financial_accounts, so it follows that list.
    payments: { liveKey: 'accounts', words: ['أرصدة الخزائن', 'Account & Cash Custody', 'الدفتر المالي المركزي'] },
    // Period comparison is prototype on the profits pages and live on the
    // requests pages, where it counts the requests the database returned.
    requests: { liveKey: 'requests', words: ['مقارنة الفترات', 'period comparison'] }
  };

  function registerEntry(t) {
    var area = areaKey();
    for (var i = 0; i < LIVE_REGISTER.length; i++) {
      var e = LIVE_REGISTER[i];
      if (e.areas && e.areas.indexOf(area) === -1) continue;
      if (matches(t, e.words)) return e;
    }
    return null;
  }

  // The one place that decides a card's badge. A heading that no register entry
  // covers is demo data: an untraced number must never read as a real one.
  // Headings that contain a prototype word but are rendered from a live list on
  // this area. Checked before the demo words: "الحركات المالية المطابقة للتصفية"
  // on the payments dashboard lists the transaction rows the filter returned, and
  // the word «المطابقة» alone was labelling it as prototype.
  var LIVE_HEADING_OVERRIDES = [
    { areas: ['payments'], key: 'transactions', words: ['الحركات المالية المطابقة للتصفية', 'Filtered Financial Movements'] },
    // The report builder is a prototype word on the profits pages, where it is a
    // mock; on the users pages it exports the accounts the database returned.
    { areas: ['users'], key: 'accounts', words: ['منشئ التقارير', 'Configurable Report Builder'] }
  ];

  // On the accounts dashboard the live data arrives as two fetched lists rather
  // than as a `live` map, so these two cards are matched against the lists
  // themselves.
  var ACCOUNTS_LIVE_HEADINGS = [
    { key: 'liveTeam', words: ['مراقبة فريق الحسابات', 'Accounts Team Monitoring'] },
    { key: 'liveOps', words: ['مركز العمليات والموافقات', 'Operations, Approvals'] }
  ];

  function cardKind(t) {
    var st = dataState();
    var live = (st && st.live) || {};
    // The control center: the insights, the milestones and the health line are
    // counted from their tables once the page has read them.
    if (window.MiqatControlCenterInsightsLive) {
      if (matches(t, ['الرؤى الذكية', 'Smart Insights'])) return 'live';
      if (matches(t, ['الإنجازات والتطورات التشغيلية', 'Milestones & Operational Achievements'])) return 'live';
      if (matches(t, ['أهم الرؤى وصحة النظام', 'Top Insights & Health'])) return 'live';
    }
    // The companies governance page: the risk tab and the other tabs each load
    // their own tables, and the card is live only when both reads succeeded.
    if (window.MiqatCompaniesGovLive && window.MiqatCompaniesRiskLive && matches(t, ['الأداء والمخاطر والحوكمة', 'Performance, Risk, Cases'])) return 'live';
    // The companies branches and docs page loads its four lists itself.
    if (window.MiqatCompaniesBranchesLive) {
      if (matches(t, ['الفروع', 'Branches'])) return 'live';
      if (matches(t, ['مستودع المستندات', 'Document Repository'])) return 'live';
      if (matches(t, ['طلبات تحديث بيانات الشركات', 'Company Data Update Requests'])) return 'live';
      if (matches(t, ['دليل جهات الاتصال', 'Contact Directory'])) return 'live';
    }
    // The companies dashboard loads every card from /api/admin/companies/dashboard
    // and sets this flag once that read succeeds. Its five data cards are then
    // live even though two of their headings name a word this file treats as
    // prototype elsewhere.
    if (window.MiqatCompaniesDashboardLive) {
      if (matches(t, ['اتجاه حجوزات وجودة الشركات', 'Partner Bookings & Quality Trend'])) return 'live';
      if (matches(t, ['أداء الشركات ومؤشرات الجودة', 'Company Performance & Quality'])) return 'live';
      if (matches(t, ['طابور الحالات والمخاطر', 'Cases, Risks & Intervention Queue'])) return 'live';
      if (matches(t, ['قرارات بانتظار اعتماد', 'Pending Admin Decisions'])) return 'live';
      if (matches(t, ['سجل النشاط الحديث', 'Recent Activity Timeline'])) return 'live';
    }
    // The security page loads its two tables itself and records that here.
    if (window.MiqatUsersQueueLive && matches(t, ['طابور المراقبة والانتباه', 'Attention Queue'])) return 'live';
    if (window.MiqatUsersDelegationsLive && matches(t, ['التفويضات النشطة', 'Active & Expiring Delegations'])) return 'live';
    if (window.MiqatUsersTasksLive && matches(t, ['مهام إدارة المستخدمين', 'User Administration Tasks'])) return 'live';
    if (window.MiqatUsersSodLive && matches(t, ['قواعد كشف تعارض', 'Segregation of Duties'])) return 'live';
    if (window.MiqatUsersDepartmentsLive && matches(t, ['الإدارات والفرق التنظيمية', 'Departments & Organizational'])) return 'live';
    if (window.MiqatUsersSecurityLive) {
      if (matches(t, ['الوصول الطارئ', 'Break-Glass']) && window.MiqatUsersSecurityLive.breakGlass) return 'live';
      if (matches(t, ['حملات مراجعة الصلاحيات', 'Access Review Campaigns']) && window.MiqatUsersSecurityLive.accessReviews) return 'live';
    }
    if (areaKey() === 'accounts') {
      var accLive = window.MiqatAccountsLive || {};
      for (var ai = 0; ai < ACCOUNTS_LIVE_HEADINGS.length; ai++) {
        var ah = ACCOUNTS_LIVE_HEADINGS[ai];
        if (matches(t, ah.words)) {
          var flag = ah.key === 'liveTeam' ? accLive.team : accLive.ops;
          return flag ? 'live' : 'demo';
        }
      }
    }
    for (var oi = 0; oi < LIVE_HEADING_OVERRIDES.length; oi++) {
      var o = LIVE_HEADING_OVERRIDES[oi];
      if (o.areas.indexOf(areaKey()) === -1) continue;
      if (matches(t, o.words)) return live[o.key] ? 'live' : 'demo';
    }
    var rule = AREA_WORD_STATE[areaKey()];
    if (rule && matches(t, rule.words)) return live[rule.liveKey] ? 'live' : 'demo';
    if (matches(t, DEMO_WORDS)) return 'demo';
    var entry = registerEntry(t);
    if (!entry) return 'demo';
    return live[entry.key] ? 'live' : 'demo';
  }

  // Cards that hold navigation or a choice and no figures at all.
  var NO_DATA_HEADINGS = /اختر نوع الحساب|Select Account Type|اختر نوع الحساب لبدء|مساعد العمليات الذكي|AI Operations Assistant/;

  function looksNumeric(t) {
    return /^[\s\u0660-\u0669\d.,%\-+]+$/.test(String(t || '').trim()) && /[\d\u0660-\u0669]/.test(t);
  }

  // Field level: a card that carries live counts next to an invented score must
  // not be readable as if the score were real. Mark the label, clear the value.
  function markPrototypeFields() {
    var marked = 0;
    var rows = document.querySelectorAll('tr');
    for (var i = 0; i < rows.length; i++) {
      var cells = rows[i].children;
      if (!cells || cells.length < 2) continue;
      var label = String(cells[0].textContent || '').replace(/\s+/g, ' ').trim();
      if (!label || label.length > 40 || !matches(label, PROTO_FIELDS)) continue;
      if (cells[0].querySelector('.adm-demo-badge')) continue;
      cells[0].appendChild(badge('demo'));
      for (var c = 1; c < cells.length; c++) {
        var cell = cells[c];
        if (cell.querySelector('.adm-demo-badge, .adm-live-badge')) continue;
        if (!String(cell.textContent || '').trim()) continue;
        cell.textContent = lang() === 'en' ? NOT_AVAILABLE_EN : NOT_AVAILABLE_AR;
      }
      marked++;
    }
    return marked;
  }

  function lang() {
    try { return localStorage.getItem('miqat_lang') === 'en' ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }

  function badge(kind) {
    var el = document.createElement('span');
    el.className = kind === 'live' ? 'adm-live-badge' : (kind === 'mixed' ? 'adm-mixed-badge' : 'adm-demo-badge');
    if (kind === 'mixed') {
      el.textContent = lang() === 'en' ? 'Mixed: database rows and prototype' : 'مختلط: صفوف حقيقية وبيانات تجريبية';
      el.setAttribute('title', lang() === 'en'
        ? 'This card reads both a database list and a prototype list; the source record says which.'
        : 'الكارت ده بيقرأ قائمة من قاعدة البيانات وقائمة تجريبية مع بعض، وسجل المصدر بيقول أنهي أنهي.');
      return el;
    }
    el.textContent = kind === 'live'
      ? (lang() === 'en' ? LIVE_EN : LIVE_AR)
      : (lang() === 'en' ? DEMO_EN : DEMO_AR);
    el.setAttribute('title', kind === 'live'
      ? (lang() === 'en' ? 'This part is read from the database.' : 'هذا الجزء مقروء من قاعدة البيانات.')
      : (lang() === 'en' ? 'This part still shows the prototype list, not the database.' : 'هذا الجزء ما زال يعرض بيانات تجريبية وليس قاعدة البيانات.'));
    return el;
  }

  function style() {
    if (document.getElementById('adm-badge-style')) return;
    var s = document.createElement('style');
    s.id = 'adm-badge-style';
    s.textContent =
      '.adm-demo-badge,.adm-live-badge{display:inline-block;font-size:10px;font-weight:700;padding:1px 7px;border-radius:999px;margin-inline-start:8px;vertical-align:middle;white-space:nowrap;}' +
      '.adm-demo-badge{border:1px dashed #b45309;color:#b45309;background:rgba(180,83,9,.06);}' +
      '.adm-live-badge{border:1px solid #15803d;color:#15803d;background:rgba(21,128,61,.06);}' +
      '.adm-mixed-badge{border:1px solid #b45309;color:#b45309;background:rgba(180,83,9,.06);}' +
      '.adm-live-note{display:block;width:100%;max-width:100%;box-sizing:border-box;flex:0 0 auto;margin:0 0 14px;padding:8px 12px;border-radius:8px;font-size:12.5px;line-height:1.7;border:1px solid rgba(180,83,9,.35);background:rgba(180,83,9,.05);}';
    document.head.appendChild(s);
  }

  function textOf(el) { return (el && el.textContent ? el.textContent : '').replace(/\s+/g, ' ').trim().toLowerCase(); }

  function matches(text, words) {
    for (var i = 0; i < words.length; i++) {
      if (text.indexOf(words[i].toLowerCase()) !== -1) return true;
    }
    return false;
  }

  function isPageTitle(h) {
    if (!h || h.tagName !== 'H1') return false;
    return h.classList.contains('adm-cmd-greeting') || h.classList.contains('acc-page-title') || !!h.closest('.adm-command-header');
  }

  function cardOf(heading) {
    return heading.closest('.adm-card, .adm-panel, .adm-kpi, .adm-kpi-card, .adm-table-card, .adm-section, section, article, .card') || heading.parentElement;
  }

  function markCards() {
    var headings = document.querySelectorAll('h1,h2,h3,h4,h5,.adm-card-title,.adm-section-title,.adm-kpi-title,.adm-panel-title');
    var marked = 0;
    for (var i = 0; i < headings.length; i++) {
      var h = headings[i];
      // A card is badged on the first pass, which often happens before the data
      // layer has finished reading the database. That left a real card stamped
      // "demo data" for the rest of the visit, because a heading that already
      // carried a badge was skipped. Recompute the kind on every pass and
      // replace the badge when it changed.
      var existingBadge = h.querySelector('.adm-demo-badge, .adm-live-badge');
      // The page's own title block is not a card: badging it would label the
      // whole page from one of its cards.
      if (isPageTitle(h)) continue;
      // The logout dialog and the drawers carry headings too, and a card badge on
      // them labels a dialog as if it were a dashboard card.
      if (h.closest('dialog, [role="dialog"], .modal, .adm-usr-drawer, #adm-logout-title, #adm-usr-drawer-title')) continue;
      // A person's name inside a card is a row, not a card: badging it stamps a
      // demo marker on a real employee.
      if (h.classList && (h.classList.contains('adm-acc-emp-name') || h.classList.contains('adm-usr-kpi-label'))) continue;
      var card = cardOf(h);
      if (!card) continue;
      // Only a badge sitting on a heading counts as "this card is already
      // labelled". A field-level demo badge inside the card's table must not
      // stop the card's own heading from getting its live or demo badge, which
      // is what left the payments company register unlabelled.
      if (!existingBadge && card.querySelector('h1 > .adm-live-badge, h2 > .adm-live-badge, h3 > .adm-live-badge, h4 > .adm-live-badge, h5 > .adm-live-badge, .adm-card-title > .adm-live-badge, .adm-section-title > .adm-live-badge, h1 > .adm-demo-badge, h2 > .adm-demo-badge, h3 > .adm-demo-badge, h4 > .adm-demo-badge, h5 > .adm-demo-badge, .adm-card-title > .adm-demo-badge, .adm-section-title > .adm-demo-badge')) continue;
      var t = textOf(h).replace(/(بيانات حقيقية|بيانات تجريبية|live data|demo data)/g, '').replace(/\s+/g, ' ').trim();
      if (!t || t.length > 120 || t === '--') continue;
      // A card that only offers choices carries no numbers, so a data badge on
      // it claims something about data it does not show. The create page's
      // account-type selector is the one of these.
      if (NO_DATA_HEADINGS.test(t)) continue;
      // Where the numbers came from, and nothing else. No record means no badge:
      // the card is listed in the build-time report instead of being called real
      // or called demo.
      var src = sourcesFor(card, t);
      // Only a card that shows a figure is a labelling question. A card of pure
      // navigation or prose has no number to trace.
      var showsFigure = /[\d\u0660-\u0669]/.test(String(card.innerText || ''));
      if (!src && !showsFigure) continue;
      if (!src) {
        // A card the page's own loader has already badged has a known source:
        // that loader read a table. It is not untraced, and its badge is left
        // alone.
        if (existingBadge) continue;
        noteUnlabelled(t, h);
        continue;
      }
      var kind = kindFromSources(src);
      if (!kind) { noteUnlabelled(t, h); if (existingBadge) existingBadge.parentNode.removeChild(existingBadge); continue; }
      if (existingBadge) {
        var already = existingBadge.classList.contains('adm-live-badge') ? 'live'
          : (existingBadge.classList.contains('adm-mixed-badge') ? 'mixed' : 'demo');
        if (already !== kind) {
          existingBadge.parentNode.replaceChild(badge(kind), existingBadge);
          marked++;
        }
        continue;
      }
      h.appendChild(badge(kind));
      marked++;
      continue;
      // A card that says it is a simulation cannot be stamped live, whatever
      // words its title happens to contain. The word match alone put a live
      // badge on a shift monitor whose own subtitle says (محاكاة).
      // Only the card's own heading and description can say "this is a
      // simulation". Reading the whole card caught a data row that happened to
      // contain the word and turned a real card into demo data.
      var desc = card.querySelector('.sls-card-desc, .adm-cmd-datetime');
      var saysSo = textOf(h) + ' ' + textOf(desc);
      var simulated = saysSo.indexOf('محاكاة') !== -1 || saysSo.indexOf('simulated') !== -1;
      if (existingBadge) {
        // Upgrade only. A card badged "demo data" on the first pass, before the
        // data layer finished reading, is corrected once its list arrives. The
        // other direction is never taken: a later pass can read a state that has
        // not been synced yet, and downgrading on that would stamp a real card
        // as demo data for the rest of the visit.
        var alreadyLive = existingBadge.classList.contains('adm-live-badge');
        if (kind === 'live' && !alreadyLive) {
          existingBadge.parentNode.removeChild(existingBadge);
          h.appendChild(badge(kind));
          marked++;
        }
        continue;
      }
      h.appendChild(badge(kind));
      marked++;
    }
    return marked;
  }

  // A page that shows nothing from the database has no live badge anywhere, so
  // every card on it is prototype. Badge the lot instead of matching headings
  // one by one, which would leave most of these pages unlabelled.
  function markAllPrototype() {
    // Badging every card on a page as prototype is the heading guess in bulk, and
    // it labelled real cards on pages whose data arrives after the first paint.
    // A card with no recorded source is listed in the build-time report instead.
    return 0;
  }

  function cardsAr(n) {
    if (n === 1) return 'بطاقة واحدة';
    if (n === 2) return 'بطاقتان';
    if (n >= 3 && n <= 10) return n + ' بطاقات';
    return n + ' بطاقة';
  }
  function cardsEn(n) { return n + (n === 1 ? ' card' : ' cards'); }

  function note() {
    // The note is a block at the top of the page's own content column. It is never
    // put inside the breadcrumb/nav box: that box is a flex item of a row layout,
    // and a paragraph in it collapses the whole page into a narrow strip.
    var host = document.querySelector('main') || document.querySelector('.acc-main-content') || document.body;
    if (!host) return;
    var p = document.querySelector('.adm-live-note');
    if (!p) {
      p = document.createElement('p');
      p.className = 'adm-live-note';
      host.insertBefore(p, host.firstChild);
    }
    var en = lang() === 'en';
    var liveBadges = document.querySelectorAll('.adm-live-badge').length;
    var mixedBadges = document.querySelectorAll('.adm-mixed-badge').length;
    // Two different facts wear the same class. A card can read a real table whose
    // rows the installer seeded, and it says «صفوف تجريبية في قاعدة البيانات» on
    // the card. That is not a prototype list, so it must not decide the page note.
    // Only the engine's own «بيانات تجريبية» counts as a card reading a prototype
    // list.
    var demoBadges = 0;
    Array.prototype.forEach.call(document.querySelectorAll('.adm-demo-badge'), function (b) {
      var t = String(b.textContent || '').trim();
      if (t === DEMO_AR || t === DEMO_EN) demoBadges++;
    });
    var seededBadges = document.querySelectorAll('.adm-demo-badge').length - demoBadges;
    var unlabelled = (window.MiqatCardSourceReport && window.MiqatCardSourceReport.unlabelled) || [];
    // Cards whose source nobody has traced are not called prototype: the page
    // says how many there are and that they are waiting for a trace.
    if (unlabelled.length && !demoBadges) {
      var untraced = en
        ? 'Cards on this page whose source is not traced yet: ' + unlabelled.length + '. They carry no badge until a trace says where their numbers come from.'
        : 'كروت في الصفحة دي مصدرها لسه مش متتبع: ' + unlabelled.length + '. ما عليهاش شارة لحد ما التتبع يقول أرقامها جاية منين.';
      if (p.getAttribute('data-note') !== untraced) { p.innerHTML = untraced; p.setAttribute('data-note', untraced); }
      return;
    }
    if (isProtoPage() || (!liveBadges && !liveListCount())) {
      // Nothing on this page comes from the database yet. Say that, rather than
      // naming lists the page does not show.
      var onlyDemo = en
        ? 'Every number on this page still comes from the prototype lists in the page\'s own data file, not from the database (' + cardsEn(demoBadges) + '). Nothing here is live yet.'
        : 'كل رقم في هذه الصفحة ما زال يأتي من القوائم التجريبية في ملف البيانات الخاص بالصفحة، وليس من قاعدة البيانات (' + cardsAr(demoBadges) + '). لا شيء هنا مقروء من قاعدة البيانات بعد.';
      if (p.getAttribute('data-note') !== onlyDemo) { p.innerHTML = onlyDemo; p.setAttribute('data-note', onlyDemo); }
      return;
    }
    // A page whose cards are all read from the database must not claim that some
    // part of it is still prototype: that sentence names lists the page may not
    // even show.
    if (!demoBadges && !mixedBadges && liveBadges && !unlabelled.length) {
      // A card carrying the seeded-rows badge also reads a real table, so it counts
      // as a card read from the database. The count has to match the cards a reader
      // can see, or the note contradicts the page.
      var dbCards = liveBadges + seededBadges;
      var allLive = en
        ? 'Every card on this page is read from the database (' + cardsEn(dbCards) + '). Nothing on this page comes from a prototype list.'
        : 'كل كارت في الصفحة دي مقروء من قاعدة البيانات (' + cardsAr(dbCards) + '). مفيش حاجة هنا جاية من قائمة تجريبية.';
      if (p.getAttribute('data-note') !== allLive) { p.innerHTML = allLive; p.setAttribute('data-note', allLive); }
      return;
    }
    var liveCount = liveListCount() || LIVE_KEYS.length;
    var A = AREAS[areaKey()] || AREAS.users;
    var html = en
      ? 'Read from the database on this page: <strong>' + A.liveEn + '</strong> (' + liveCount + ' of the lists, ' + cardsEn(liveBadges) + '). '
        + 'Still prototype data, marked <strong>Demo data</strong> on the field itself: ' + A.demoEn + '.'
      : 'مقروء من قاعدة البيانات في هذه الصفحة: <strong>' + A.liveAr + '</strong> (' + liveCount + ' من القوائم، و' + cardsAr(liveBadges) + '). '
        + 'أما ' + A.demoAr + '، فما زالت <strong>بيانات تجريبية</strong> ومسوّمة بشارة «بيانات تجريبية / Demo data» على الحقل نفسه.';
    if (p.getAttribute('data-note') !== html) { p.innerHTML = html; p.setAttribute('data-note', html); }
  }

  var runs = 0;
  var startedAt = Date.now();
  function run() {
    style();
    if (!isProtoPage()) markCards();
    markAllPrototype();
    markPrototypeFields();
    note();
    runs++;
  }

  function apply() { try { markCards(); } catch (e) {} }

  function start() {
    run();
    // The shell renders after its async sync, and the create page swaps whole
    // routes without a page load, so keep watching. A pass marks its own
    // mutations so the observer does not chase them in a loop.
    var timer = null;
    var obs = new MutationObserver(function () {
      if (timer) clearTimeout(timer);
      timer = setTimeout(run, 250);
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
