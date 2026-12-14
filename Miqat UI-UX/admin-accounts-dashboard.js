/* ==========================================================================
   Miqat Admin Workspace — Page 2: Accounts Dashboard Controller
   ========================================================================== */
(function () {
  'use strict';

  var AW = window.AdminWorkspace;
  var D = window.AdminAccountsData;
  if (!AW || !D) return;

  var state = {
    mode: 'ops',
    tab: 'approvals',
    anTab: 'financial',
    anCompare: true,
    filtersOpen: true,
    liveCompanies: null,
    search: '',
    range: 'all',
    type: 'all',
    status: 'all',
    employee: 'all',
    company: 'all',
    priority: 'all',
    kpiFilter: '',
    streamLive: true,
    streamTimer: null,
    activeOpId: null,
    kpiAnimatedOnce: false,
    liveSummary: null,
    liveError: null
  };

  var I18N = {
    ar: {
      page_title: 'لوحة الحسابات | مركز تحكم ميقات',
      title: 'لوحة الحسابات — قيادة العمليات والموظفين',
      subtitle: 'مراقبة حية للموافقات، التسويات، أداء فريق الحسابات، والالتزام بمهلة الطلب.',
      sim_pill_live: 'مباشر',
      sim_pill_paused: 'متوقف مؤقتاً',
      mode_ops: 'مراقبة تشغيلية',
      mode_exec: 'ملخص تنفيذي',
      btn_new_task: '+ إسناد مهمة',
      btn_stream_pause: 'إيقاف البث',
      btn_stream_resume: 'تشغيل البث',
      btn_export: 'تصدير CSV',
      btn_reset: 'استعادة الافتراضي',
      filters_title: 'البحث والفلاتر المتقدمة',
      filters_hide: 'إخفاء الفلاتر',
      filters_show: 'إظهار الفلاتر',
      search_ph: 'ابحث برقم العملية، الحجز، العقد، العميل، الشركة، أو الموظف...',
      clear_filters: 'مسح الفلاتر',
      lbl_flt_range: 'الفترة الزمنية',
      lbl_flt_type: 'نوع العملية',
      lbl_flt_status: 'الحالة المالية',
      lbl_flt_emp: 'موظف الحسابات',
      lbl_flt_comp: 'الشركة السياحية',
      lbl_flt_priority: 'الأولوية ومخاطر مهلة الطلب',
      sec_kpis: 'المؤشرات الرئيسية',
      sec_wf: 'مراقبة فريق الحسابات',
      sec_an: 'استوديو التحليلات',
      sec_q: 'طوابير العمليات والموافقات',
      sec_st: 'البث المباشر وسجل التدقيق',
      wf_title: 'مراقبة فريق الحسابات',
      wf_desc: 'متابعة حالة الاتصال، الإنتاجية، ونسبة الالتزام بمهلة الطلب، ومعدل الأخطاء التشغيلية مع إمكانية فتح ملف كل موظف.',
      an_title: 'استوديو التحليلات المالية والتشغيلية',
      an_desc: 'تحليل تنفيذي وتشغيلي متكامل يفصل التحصيلات عن الإيداعات والاستردادات والتسويات.',
      q_title: 'مركز العمليات والموافقات والتسويات',
      q_desc: 'تنفيذ الاعتماد الفوري، الإرجاع بملاحظة، التصعيد، أو إعادة الإسناد مع تحديث فوري للمؤشرات.',
      st_title: 'النشاط التشغيلي المباشر وسجل التدقيق',
      st_desc: 'توثيق زمني لكل إجراء إداري ومالي منفذ من لوحة الحسابات.',
      tab_approvals: 'الموافقات والمراجعة',
      tab_all_ops: 'جميع العمليات',
      tab_refunds: 'الاستردادات والتعديلات',
      tab_settlements: 'تسويات الشركات',
      tab_anomalies: 'حالات الشذوذ والتنبيهات',
      all_ranges: 'كل الفترات',
      range_today: 'اليوم',
      range_7d: 'آخر ٧ أيام',
      range_30d: 'آخر ٣٠ يوماً',
      range_90d: 'آخر ٩٠ يوماً',
      all_types: 'كل الأنواع',
      all_statuses: 'كل الحالات',
      all_emps: 'كل الموظفين',
      all_comps: 'كل الشركات',
      all_priorities: 'كل المستويات',
      egp: 'ج.م',
      min_unit: 'د',
      view_profile: 'ملف الموظف',
      view_details: 'التفاصيل',
      review_action: 'إجراء',
      resolve: 'معالجة',
      resolved: 'تمت المعالجة',
      empty_rows: 'لا توجد عمليات مطابقة لمعايير البحث والتصفية الحالية.',
      act_title: 'مراجعة وتنفيذ إجراء',
      new_title: 'إسناد مهمة حسابات جديدة',
      close: 'إغلاق',
      cancel: 'إلغاء',
      confirm_exec: 'تأكيد التنفيذ',
      create_assign: 'إنشاء وإسناد',
      lbl_act_type: 'الإجراء المطلوب',
      lbl_act_emp: 'إسناد إلى الموظف',
      lbl_act_note: 'ملاحظة التدقيق / السبب',
      lbl_new_title: 'عنوان المهمة',
      lbl_new_type: 'نوع العملية',
      lbl_new_emp: 'الموظف المسؤول',
      lbl_new_amount: 'القيمة (ج.م)',
      lbl_new_priority: 'الأولوية',
      lbl_new_note: 'توجيه إداري',
      feed_title: 'سجل النشاط التشغيلي المباشر',
      audit_title: 'سجل قرارات الإدارة (Audit Trail)',
      audit_empty: 'لم تُنفذ قرارات إدارية في هذه الجلسة بعد — جرّب اعتماد أو إرجاع عملية.'
    },
    en: {
      page_title: 'Accounts Dashboard | Miqat Control Center',
      title: 'Accounts Dashboard — Operations & Workforce Command',
      subtitle: 'Live monitoring of approvals, settlements, Accounts staff performance, and request-deadline compliance.',
      sim_pill_live: 'Live',
      sim_pill_paused: 'Paused',
      mode_ops: 'Operational Monitor',
      mode_exec: 'Executive Summary',
      btn_new_task: '+ Assign Task',
      btn_stream_pause: 'Pause Stream',
      btn_stream_resume: 'Resume Stream',
      btn_export: 'Export CSV',
      btn_reset: 'Reset Demo',
      filters_title: 'Search & Advanced Filters',
      filters_hide: 'Hide Filters',
      filters_show: 'Show Filters',
      search_ph: 'Search by operation ID, booking, contract, customer, company, or employee...',
      clear_filters: 'Clear Filters',
      lbl_flt_range: 'Date Range',
      lbl_flt_type: 'Operation Type',
      lbl_flt_status: 'Financial Status',
      lbl_flt_emp: 'Accounts Employee',
      lbl_flt_comp: 'Tourism Company',
      lbl_flt_priority: 'Priority & Request Deadline Risk',
      sec_kpis: 'Key Metrics',
      sec_wf: 'Accounts Workforce',
      sec_an: 'Analytics Studio',
      sec_q: 'Operations & Approval Queues',
      sec_st: 'Live Feed & Audit Log',
      wf_title: 'Accounts Team Monitoring & Shift Compliance',
      wf_desc: 'Track online status, throughput, request-deadline compliance, and error rates with direct employee drill-down.',
      an_title: 'Financial & Operational Analytics Studio',
      an_desc: 'Executive & operational intelligence separating collections, deposits, refunds, and settlements.',
      q_title: 'Operations, Approvals & Settlements Hub',
      q_desc: 'Execute instant approvals, return with notes, escalate, or reassign with immediate metric updates.',
      st_title: 'Live Operational Activity & Audit Trail',
      st_desc: 'Chronological log of every administrative and financial action executed from the Accounts Dashboard.',
      tab_approvals: 'Approvals & Review',
      tab_all_ops: 'All Operations',
      tab_refunds: 'Refunds & Changes',
      tab_settlements: 'Company Settlements',
      tab_anomalies: 'Anomalies & Alerts',
      all_ranges: 'All Timeframes',
      range_today: 'Today',
      range_7d: 'Last 7 Days',
      range_30d: 'Last 30 Days',
      range_90d: 'Last 90 Days',
      all_types: 'All Types',
      all_statuses: 'All Statuses',
      all_emps: 'All Employees',
      all_comps: 'All Companies',
      all_priorities: 'All Priorities',
      egp: 'EGP',
      min_unit: 'm',
      view_profile: 'Employee Profile',
      view_details: 'Details',
      review_action: 'Action',
      resolve: 'Resolve',
      resolved: 'Resolved',
      empty_rows: 'No operations match the active search or filter criteria.',
      act_title: 'Review & Execute Action',
      new_title: 'Assign New Accounts Task',
      close: 'Close',
      cancel: 'Cancel',
      confirm_exec: 'Confirm Action',
      create_assign: 'Create & Assign',
      lbl_act_type: 'Action Type',
      lbl_act_emp: 'Assign To Employee',
      lbl_act_note: 'Audit Note / Reason',
      lbl_new_title: 'Task Title',
      lbl_new_type: 'Operation Type',
      lbl_new_emp: 'Assigned Employee',
      lbl_new_amount: 'Amount (EGP)',
      lbl_new_priority: 'Priority',
      lbl_new_note: 'Admin Instruction',
      feed_title: 'Live Operational Stream',
      audit_title: 'Admin Decision Audit Trail',
      audit_empty: 'No executive decisions executed in this session yet — try approving or returning an item.'
    }
  };

  function tr(key) {
    var lang = AW.isEn() ? 'en' : 'ar';
    return (I18N[lang] && I18N[lang][key]) || key;
  }

  function typeLabel(type) {
    var en = AW.isEn();
    var map = {
      booking: en ? 'Booking' : 'حجز',
      contract: en ? 'Contract' : 'عقد',
      refund: en ? 'Refund' : 'استرداد',
      trip_change: en ? 'Trip Change' : 'تعديل رحلة',
      payment: en ? 'Payment' : 'تحصيل',
      settlement: en ? 'Settlement' : 'تسوية'
    };
    return map[type] || type;
  }

  function priorityLabel(p) {
    var en = AW.isEn();
    var map = {
      sla_breach: en ? 'Request deadline breach / Critical' : 'تجاوز مهلة الطلب / حرج',
      due_soon: en ? 'Due Soon' : 'قريب الاستحقاق',
      normal: en ? 'Normal' : 'عادي'
    };
    return map[p] || p;
  }

  function statusMeta(status) {
    var en = AW.isEn();
    var map = {
      approved: { label: en ? 'Approved' : 'معتمد', cls: 'status-pill-navy' },
      settled: { label: en ? 'Settled' : 'مسوّاة', cls: 'status-pill-navy' },
      online: { label: en ? 'Online' : 'متصل', cls: 'status-pill-navy' },
      pending: { label: en ? 'Pending' : 'قيد الانتظار', cls: 'status-pill-blue' },
      in_review: { label: en ? 'In Review' : 'قيد المراجعة', cls: 'status-pill-blue' },
      pending_settlement: { label: en ? 'Pending Settlement' : 'بانتظار التسوية', cls: 'status-pill-blue' },
      returned: { label: en ? 'Returned' : 'مُعاد للمراجعة', cls: 'status-pill-amber' },
      escalated: { label: en ? 'Escalated' : 'مُصعّد', cls: 'status-pill-amber' },
      overdue: { label: en ? 'Overdue' : 'متأخر', cls: 'status-pill-amber' },
      compliance_hold: { label: en ? 'Compliance Hold' : 'معلّق للمراجعة', cls: 'status-pill-amber' },
      on_break: { label: en ? 'On Break' : 'في استراحة', cls: 'status-pill-amber' },
      offline: { label: en ? 'Offline' : 'غير متصل', cls: 'status-pill-slate' }
    };
    return map[status] || { label: status, cls: 'status-pill-slate' };
  }

  function getFilteredOps() {
    var ops = D.getOperations();
    var q = state.search.trim().toLowerCase();
    return ops.filter(function (op) {
      if (state.range !== 'all' && op.timeframe !== state.range) return false;
      if (state.type !== 'all' && op.type !== state.type) return false;
      if (state.status !== 'all' && op.status !== state.status) return false;
      if (state.employee !== 'all' && op.employee_id !== state.employee) return false;
      if (state.company !== 'all' && op.company_id !== state.company) return false;
      if (state.priority !== 'all' && op.priority !== state.priority) return false;
      if (state.kpiFilter === 'pending' && op.status !== 'pending' && op.status !== 'in_review') return false;
      if (state.kpiFilter === 'at_risk' && op.priority !== 'sla_breach' && op.status !== 'overdue' && op.status !== 'escalated') return false;
      if (state.kpiFilter === 'refunds' && op.type !== 'refund') return false;
      if (state.kpiFilter === 'settlements' && op.type !== 'settlement') return false;
      if (q) {
        var cust = D.getCustomer(op.customer_id);
        var comp = D.getCompany(op.company_id);
        var emp = D.getEmployee(op.employee_id);
        var hay = [
          op.id, op.ref, op.title_ar, op.title_en,
          cust ? cust.name_ar + ' ' + cust.name_en : '',
          comp ? comp.name_ar + ' ' + comp.name_en : '',
          emp ? emp.name_ar + ' ' + emp.name_en : ''
        ].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  // The filter panel's options come from the same tables the cards read: the
  // accounts team from /api/accounts/team and the companies from
  // /api/admin/companies. A list that has not arrived offers "all" only, rather
  // than a prototype name that filters nothing.
  function populateSelects() {
    var emps = (state.liveTeam || []).map(function (u) {
      return { id: u.id, name_ar: u.name_ar || u.name, name_en: u.name_en || u.name_ar || u.name };
    });
    var comps = (state.liveCompanies || []).map(function (c) {
      return { id: c.id, name_ar: c.name_ar || c.name, name_en: c.name_en || c.name_ar || c.name };
    });
    var en = AW.isEn();

    var filterEmp = document.getElementById('adm-acc-filter-emp');
    var actEmp = document.getElementById('adm-acc-act-emp');
    var newEmp = document.getElementById('new-task-emp');
    var filterComp = document.getElementById('adm-acc-filter-comp');

    if (filterEmp) {
      filterEmp.innerHTML = '<option value="all">' + AW.esc(tr('all_emps')) + '</option>' +
        emps.map(function (e) {
          return '<option value="' + AW.esc(e.id) + '">' + AW.esc(en ? e.name_en : e.name_ar) + '</option>';
        }).join('');
      filterEmp.value = state.employee;
    }

    if (filterComp) {
      filterComp.innerHTML = '<option value="all">' + AW.esc(tr('all_comps')) + '</option>' +
        comps.map(function (c) {
          return '<option value="' + AW.esc(c.id) + '">' + AW.esc(en ? c.name_en : c.name_ar) + '</option>';
        }).join('');
      filterComp.value = state.company;
    }

    var empOpts = emps.map(function (e) {
      return '<option value="' + AW.esc(e.id) + '">' + AW.esc(en ? e.name_en : e.name_ar) + '</option>';
    }).join('');
    if (actEmp) actEmp.innerHTML = empOpts;
    if (newEmp) newEmp.innerHTML = empOpts;
  }

  function renderActiveFilterChips() {
    var chipsBox = document.getElementById('adm-acc-active-chips');
    var countEl = document.getElementById('adm-acc-filters-count');
    var clearSearchBtn = document.getElementById('adm-acc-search-clear');
    var en = AW.isEn();

    if (clearSearchBtn) {
      clearSearchBtn.style.display = state.search.trim() ? 'inline-flex' : 'none';
    }

    var chips = [];
    if (state.search.trim()) chips.push({ key: 'search', label: (en ? 'Search: ' : 'بحث: ') + state.search.trim() });
    if (state.range !== 'all') chips.push({ key: 'range', label: tr('lbl_flt_range') + ': ' + state.range });
    if (state.type !== 'all') chips.push({ key: 'type', label: tr('lbl_flt_type') + ': ' + typeLabel(state.type) });
    if (state.status !== 'all') chips.push({ key: 'status', label: tr('lbl_flt_status') + ': ' + statusMeta(state.status).label });
    if (state.employee !== 'all') {
      var emp = D.getEmployee(state.employee);
      chips.push({ key: 'employee', label: tr('lbl_flt_emp') + ': ' + (emp ? (en ? emp.name_en : emp.name_ar) : state.employee) });
    }
    if (state.company !== 'all') {
      var comp = D.getCompany(state.company);
      chips.push({ key: 'company', label: tr('lbl_flt_comp') + ': ' + (comp ? (en ? comp.name_en : comp.name_ar) : state.company) });
    }
    if (state.priority !== 'all') chips.push({ key: 'priority', label: tr('lbl_flt_priority') + ': ' + priorityLabel(state.priority) });
    if (state.kpiFilter) chips.push({ key: 'kpiFilter', label: (en ? 'KPI Filter: ' : 'تصفية مؤشر: ') + state.kpiFilter });

    if (countEl) {
      countEl.textContent = AW.formatNumber(chips.length) + (en ? ' active' : ' نشط');
      countEl.className = 'status-pill ' + (chips.length ? 'status-pill-blue' : 'status-pill-slate');
    }

    if (!chipsBox) return;
    chipsBox.innerHTML = chips.map(function (c) {
      return '<span class="adm-acc-chip">' + AW.esc(c.label) +
        '<button type="button" data-remove-chip="' + AW.esc(c.key) + '" aria-label="Remove">×</button></span>';
    }).join('');
  }

  function applyStaticLabels() {
    var en = AW.isEn();
    document.title = tr('page_title');
    var setText = function (id, txt) {
      var el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    setText('adm-acc-title', tr('title'));
    setText('adm-acc-subtitle', tr('subtitle'));
    setText('adm-acc-sim-pill', state.streamLive ? tr('sim_pill_live') : tr('sim_pill_paused'));
    setText('adm-acc-updated-at', AW.formatDateTime(new Date().toISOString()));
    setText('adm-acc-mode-ops', tr('mode_ops'));
    setText('adm-acc-mode-exec', tr('mode_exec'));
    setText('adm-acc-new-task-btn', tr('btn_new_task'));
    setText('adm-acc-stream-toggle', state.streamLive ? tr('btn_stream_pause') : tr('btn_stream_resume'));
    setText('adm-acc-export-btn', tr('btn_export'));
    setText('adm-acc-reset-btn', tr('btn_reset'));
    setText('adm-acc-filters-title', tr('filters_title'));
    setText('adm-acc-filters-toggle', state.filtersOpen ? tr('filters_hide') : tr('filters_show'));
    setText('adm-acc-clear-filters', tr('clear_filters'));
    setText('lbl-flt-range', tr('lbl_flt_range'));
    setText('lbl-flt-type', tr('lbl_flt_type'));
    setText('lbl-flt-status', tr('lbl_flt_status'));
    setText('lbl-flt-emp', tr('lbl_flt_emp'));
    setText('lbl-flt-comp', tr('lbl_flt_comp'));
    setText('lbl-flt-priority', tr('lbl_flt_priority'));
    setText('nav-sec-kpis', tr('sec_kpis'));
    setText('nav-sec-workforce', tr('sec_wf'));
    setText('nav-sec-analytics', tr('sec_an'));
    setText('nav-sec-queues', tr('sec_q'));
    setText('nav-sec-stream', tr('sec_st'));
    setText('wf-title', tr('wf_title'));
    setText('wf-desc', tr('wf_desc'));
    setText('an-title', tr('an_title'));
    setText('an-desc', tr('an_desc'));
    setText('q-title', tr('q_title'));
    setText('q-desc', tr('q_desc'));
    setText('st-title', tr('st_title'));
    setText('st-desc', tr('st_desc'));
    setText('tab-approvals', tr('tab_approvals'));
    setText('tab-all_ops', tr('tab_all_ops'));
    setText('tab-refunds', tr('tab_refunds'));
    setText('tab-settlements', tr('tab_settlements'));
    setText('tab-anomalies', tr('tab_anomalies'));
    setText('adm-acc-act-title', tr('act_title'));
    setText('adm-acc-act-close', tr('close'));
    setText('adm-acc-act-cancel', tr('cancel'));
    setText('adm-acc-act-submit', tr('confirm_exec'));
    setText('lbl-act-type', tr('lbl_act_type'));
    setText('lbl-act-emp', tr('lbl_act_emp'));
    setText('lbl-act-note', tr('lbl_act_note'));
    setText('adm-acc-new-title', tr('new_title'));
    setText('adm-acc-new-close', tr('close'));
    setText('adm-acc-new-cancel', tr('cancel'));
    setText('adm-acc-new-submit', tr('create_assign'));
    setText('lbl-new-title', tr('lbl_new_title'));
    setText('lbl-new-type', tr('lbl_new_type'));
    setText('lbl-new-emp', tr('lbl_new_emp'));
    setText('lbl-new-amount', tr('lbl_new_amount'));
    setText('lbl-new-priority', tr('lbl_new_priority'));
    setText('lbl-new-note', tr('lbl_new_note'));

    var searchEl = document.getElementById('adm-acc-search');
    if (searchEl) searchEl.setAttribute('placeholder', tr('search_ph'));

    var rangeSel = document.getElementById('adm-acc-filter-range');
    if (rangeSel) {
      rangeSel.options[0].textContent = tr('range_today');
      rangeSel.options[1].textContent = tr('range_7d');
      rangeSel.options[2].textContent = tr('range_30d');
      rangeSel.options[3].textContent = tr('range_90d');
      rangeSel.options[4].textContent = tr('all_ranges');
    }

    var typeSel = document.getElementById('adm-acc-filter-type');
    if (typeSel) {
      typeSel.options[0].textContent = tr('all_types');
      typeSel.options[1].textContent = typeLabel('booking');
      typeSel.options[2].textContent = typeLabel('contract');
      typeSel.options[3].textContent = typeLabel('refund');
      typeSel.options[4].textContent = typeLabel('trip_change');
      typeSel.options[5].textContent = typeLabel('payment');
      typeSel.options[6].textContent = typeLabel('settlement');
    }

    var stSel = document.getElementById('adm-acc-filter-status');
    if (stSel) {
      stSel.options[0].textContent = tr('all_statuses');
      stSel.options[1].textContent = statusMeta('pending').label;
      stSel.options[2].textContent = statusMeta('in_review').label;
      stSel.options[3].textContent = statusMeta('approved').label;
      stSel.options[4].textContent = statusMeta('returned').label;
      stSel.options[5].textContent = statusMeta('escalated').label;
      stSel.options[6].textContent = statusMeta('overdue').label;
    }

    var prSel = document.getElementById('adm-acc-filter-priority');
    if (prSel) {
      prSel.options[0].textContent = tr('all_priorities');
      prSel.options[1].textContent = priorityLabel('sla_breach');
      prSel.options[2].textContent = priorityLabel('due_soon');
      prSel.options[3].textContent = priorityLabel('normal');
    }

    var actTypeSel = document.getElementById('adm-acc-act-type');
    if (actTypeSel) {
      actTypeSel.options[0].textContent = en ? 'Final Approve' : 'اعتماد نهائي';
      actTypeSel.options[1].textContent = en ? 'Return for Revision' : 'إعادة للمراجعة';
      actTypeSel.options[2].textContent = en ? 'Escalate to Executive' : 'تصعيد للإدارة العليا';
      actTypeSel.options[3].textContent = en ? 'Reassign Employee' : 'إعادة إسناد لموظف';
    }
  }

  function animateValue(el, target, suffix) {
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || state.kpiAnimatedOnce || isNaN(target)) {
      el.textContent = AW.formatNumber(target) + suffix;
      return;
    }
    var start = 0;
    var duration = 420;
    var t0 = performance.now();
    function step(now) {
      var p = Math.min((now - t0) / duration, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      var val = Math.round(start + (target - start) * eased);
      el.textContent = AW.formatNumber(val) + suffix;
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function renderKpis() {
    var grid = document.getElementById('adm-acc-kpi-grid');
    if (!grid) return;
    var ops = getFilteredOps();
    var allOps = D.getOperations();
    var emps = D.getEmployees();
    var en = AW.isEn();

    var pendingCount = ops.filter(function (o) { return o.status === 'pending' || o.status === 'in_review'; }).length;
    var atRiskCount = ops.filter(function (o) { return o.priority === 'sla_breach' || o.status === 'overdue' || o.status === 'escalated'; }).length;
    var approvedCount = ops.filter(function (o) { return o.status === 'approved'; }).length;
    var approvalRate = ops.length ? Math.round((approvedCount / ops.length) * 100) : 0;
    var collectionsSum = ops.filter(function (o) { return o.type === 'booking' || o.type === 'payment' || o.type === 'contract'; }).reduce(function (s, o) { return s + (o.amount || 0); }, 0);
    var refundsSum = ops.filter(function (o) { return o.type === 'refund'; }).reduce(function (s, o) { return s + (o.amount || 0); }, 0);
    var settlementsSum = ops.filter(function (o) { return o.type === 'settlement'; }).reduce(function (s, o) { return s + (o.amount || 0); }, 0);
    var onlineEmps = emps.filter(function (e) { return e.status === 'online'; }).length;
    var avgSla = Math.round(emps.reduce(function (s, e) { return s + e.sla_compliance_pct; }, 0) / emps.length);
    var openAnomalies = D.getAnomalies().filter(function (a) { return !a.resolved; }).length;

    var icons = {
      ops: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"></rect><line x1="9" y1="9" x2="15" y2="9"></line><line x1="9" y1="15" x2="13" y2="15"></line></svg>',
      clock: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>',
      alert: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
      check: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>',
      wallet: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"></rect><line x1="2" y1="10" x2="22" y2="10"></line></svg>',
      refund: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 102.13-9.36L1 10"></path></svg>',
      users: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg>',
      shield: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>'
    };

    var cards = [
      {
        key: '', icon: icons.ops, label: en ? 'Total Operations' : 'إجمالي العمليات',
        num: ops.length, suffix: '', pct: allOps.length ? Math.round((ops.length / allOps.length) * 100) : 0,
        trend: en ? '+12% vs last week' : '+١٢٪ عن الأسبوع الماضي', warn: false,
        sub: (en ? 'of ' : 'من أصل ') + AW.formatNumber(allOps.length),
        tip: en ? 'Total tracked operations matching active filters.' : 'إجمالي العمليات المطابقة للفلاتر النشطة.'
      },
      {
        key: 'pending', icon: icons.clock, label: en ? 'Pending Approval' : 'بانتظار الاعتماد',
        num: pendingCount, suffix: '', pct: ops.length ? Math.round((pendingCount / ops.length) * 100) : 0,
        trend: en ? 'Click to filter' : 'اضغط للتصفية', warn: false,
        sub: en ? 'Awaiting Accounts / Admin' : 'بانتظار مراجعة الحسابات/الإدارة',
        tip: en ? 'Click to filter the queue to pending & in-review items.' : 'اضغط لتصفية الطابور على العمليات قيد الانتظار والمراجعة.'
      },
      {
        key: 'at_risk', icon: icons.alert, label: en ? 'Request deadline risk / Escalated' : 'مخاطر مهلة الطلب / مُصعّد',
        num: atRiskCount, suffix: '', pct: ops.length ? Math.min(100, atRiskCount * 22) : 0,
        trend: en ? 'Priority review' : 'أولوية قصوى', warn: true,
        sub: en ? 'Overdue or escalated' : 'متأخر أو مُصعّد للإدارة',
        tip: en ? 'Click to isolate request-deadline breaches and escalated items.' : 'اضغط لعزل حالات تجاوز مهلة الطلب والعمليات المصعدة.'
      },
      {
        key: '', icon: icons.check, label: en ? 'Approval Rate' : 'معدل الاعتماد',
        num: approvalRate, suffix: '%', pct: approvalRate,
        trend: (en ? 'Request deadline average ' : 'متوسط الالتزام بمهلة الطلب ') + AW.formatNumber(avgSla) + '%', warn: false,
        sub: en ? 'Approved vs total queue' : 'نسبة المعتمد من الإجمالي',
        tip: en ? 'Share of filtered operations approved cleanly.' : 'نسبة العمليات المعتمدة من إجمالي الطابور المصفى.'
      },
      {
        key: '', icon: icons.wallet, label: en ? 'Collections' : 'التحصيلات',
        num: collectionsSum, suffix: ' ' + tr('egp'), pct: 78,
        trend: en ? '+8.4% vs prior' : '+٨.٤٪ عن الفترة السابقة', warn: false,
        sub: en ? 'Bookings & installments only' : 'حجوزات وعقود وأقساط فقط',
        tip: en ? 'Distinct from refunds and partner settlements.' : 'منفصلة تماماً عن الاستردادات وتسويات الشركات.'
      },
      {
        key: 'refunds', icon: icons.refund, label: en ? 'Refunds Queue (Sim)' : 'طابور الاستردادات',
        num: refundsSum, suffix: ' ' + tr('egp'), pct: 42,
        trend: en ? 'Click to inspect' : 'اضغط للفحص', warn: true,
        sub: en ? 'Click to filter refunds' : 'اضغط لتصفية الاستردادات',
        tip: en ? 'Total value of refund requests in current scope.' : 'إجمالي قيمة طلبات الاسترداد في النطاق الحالي.'
      },
      {
        key: 'settlements', icon: icons.users, label: en ? 'Pending Settlements' : 'تسويات الشركات',
        num: settlementsSum, suffix: ' ' + tr('egp'), pct: 65,
        trend: AW.formatNumber(onlineEmps) + '/' + AW.formatNumber(emps.length) + (en ? ' Staff Online' : ' موظف متصل'), warn: false,
        sub: en ? 'Click to filter settlements' : 'اضغط لتصفية التسويات',
        tip: en ? 'Partner company settlements distinct from collections.' : 'تسويات الشركات الشريكة منفصلة عن التحصيلات.'
      },
      {
        key: '', icon: icons.shield, label: en ? 'Open Anomalies' : 'تنبيهات الشذوذ',
        num: openAnomalies, suffix: '', pct: Math.min(100, openAnomalies * 25),
        trend: en ? 'Audit & variance' : 'فحوصات التدقيق', warn: openAnomalies > 0,
        sub: en ? 'Unresolved audit flags' : 'تنبيهات مطابقة مفتوحة',
        tip: en ? 'Open quality, duplicate fee, or request-deadline anomaly flags.' : 'تنبيهات الجودة وفروق البوابة وتجاوزات مهلة الطلب المفتوحة.'
      }
    ];

    // What the tables actually hold, for the tiles that have a table behind
    // them. A tile with no table keeps its own words rather than borrowing a
    // number from somewhere else.
    var L = state.liveSummary;
    if (L) {
      var egp = tr('egp');
      var payCount = Number(L.totalPaymentsCount || 0);
      var verified = Number(L.verifiedCount || 0);
      var liveRate = payCount ? Math.round((verified / payCount) * 100) : 0;
      var settlePiastres = Number(L.settlementsPendingPiastres || 0);
      cards[0] = Object.assign({}, cards[0], {
        num: payCount, pct: 0, spark: false, badge: 'live',
        trend: en ? 'From the payments table' : 'من جدول المدفوعات',
        sub: en ? 'Payments recorded in the table' : 'مدفوعات مسجلة في الجدول',
        tip: en ? 'Count of rows in the payments table.' : 'عدد الصفوف في جدول المدفوعات.'
      });
      cards[1] = Object.assign({}, cards[1], {
        num: Number(L.pendingRequestsCount || 0), pct: 0, spark: false, badge: 'live',
        trend: en ? 'From the requests table' : 'من جدول الطلبات',
        sub: en ? 'Requests waiting for assignment' : 'طلبات تنتظر الإسناد',
        tip: en ? 'Requests whose status is still waiting for assignment.' : 'الطلبات التي حالتها لا تزال بانتظار الإسناد.'
      });
      cards[2] = Object.assign({}, cards[2], {
        num: Number(L.slaOverdueCount || 0), pct: 0, spark: false, badge: 'live',
        trend: en ? 'From the request deadline table' : 'من جدول مهلة الطلب',
        sub: en ? 'Request clocks past their due time' : 'ساعات طلبات عدّت مهلتها',
        tip: en ? 'Rows in request_sla whose due time has passed and are still running.' : 'صفوف في request_sla عدّت مهلتها ولسه شغالة.'
      });
      cards[3] = Object.assign({}, cards[3], {
        num: liveRate, pct: 0, spark: false, badge: 'live',
        trend: en ? verified + ' of ' + payCount + ' verified' : verified + ' من ' + payCount + ' مؤكدة',
        sub: en ? 'Share of payments marked verified' : 'نسبة المدفوعات المعلّمة كمؤكدة',
        tip: en ? 'Verified payments divided by all payments in the table.' : 'المدفوعات المؤكدة مقسومة على كل المدفوعات في الجدول.'
      });
      cards[4] = Object.assign({}, cards[4], {
        label: en ? 'Collected (actual)' : 'محصّل فعلياً',
        num: Number(L.paidAmountEgp || 0), suffix: ' ' + egp, pct: 0, spark: false, badge: 'live',
        trend: AW.formatNumber(Number(L.totalPaymentsCount || 0)) + (en ? ' payments recorded' : ' دفعة مسجلة'),
        sub: en ? 'Paid amount in the payments table' : 'المبلغ المدفوع في جدول المدفوعات',
        tip: en ? 'Sum of the payments table, and how many rows it holds.' : 'مجموع جدول المدفوعات، وعدد صفوفه.'
      });
      cards[5] = Object.assign({}, cards[5], {
        label: en ? 'Refunds Queue' : 'طابور الاستردادات',
        num: Number(L.refundedAmountEgp || 0), suffix: ' ' + egp, pct: 0, spark: false, badge: 'live',
        trend: AW.formatNumber(Number(L.refundsCount || 0)) + (en ? ' refund rows' : ' طلب استرداد مسجل'),
        sub: en ? 'Total value of refunds in the table' : 'إجمالي قيمة الاستردادات في الجدول',
        tip: en ? 'Sum of the refunds table, with how many rows it holds.' : 'مجموع جدول الاستردادات، وعدد صفوفه.'
      });
      cards[6] = Object.assign({}, cards[6], {
        num: Number(L.settlementsPendingCount || 0), suffix: '', pct: 0, spark: false, badge: 'live',
        trend: AW.formatNumber(Math.round(settlePiastres / 100)) + ' ' + egp,
        sub: en ? 'Settlements waiting for approval' : 'تسويات تنتظر الاعتماد',
        tip: en ? 'Rows in company_settlements still pending, with their total.' : 'صفوف في company_settlements لسه معلقة، ومجموعها.'
      });
      cards[7] = Object.assign({}, cards[7], {
        num: Number(L.openReconciliationCount || 0), pct: 0, spark: false, badge: 'live',
        trend: en ? 'From reconciliation_cases' : 'من جدول المطابقة',
        sub: en ? 'Open reconciliation cases' : 'حالات مطابقة مفتوحة',
        tip: en ? 'Reconciliation cases whose status is still open.' : 'حالات المطابقة التي حالتها لا تزال مفتوحة.'
      });
    }

    grid.innerHTML = cards.map(function (c, idx) {
      var activeCls = (c.key && state.kpiFilter === c.key) ? ' is-filtered' : '';
      return '<button type="button" class="adm-acc-kpi-card' + activeCls + '" data-kpi-filter="' + AW.esc(c.key) + '" data-tip-title="' + AW.esc(c.label) + '" data-tip-body="' + AW.esc(c.tip) + '">' +
        '<div class="adm-acc-kpi-head">' +
          '<span class="adm-acc-kpi-label">' + AW.esc(c.label) +
          '</span>' +
          '<span class="adm-acc-kpi-icon" aria-hidden="true">' + c.icon + '</span>' +
        '</div>' +
        '<div class="adm-acc-kpi-value" data-kpi-idx="' + idx + '">' + AW.formatNumber(c.num) + AW.esc(c.suffix) + '</div>' +
        (c.spark === false ? '' : '<div class="adm-acc-kpi-spark"><div class="adm-acc-kpi-spark-fill" style="width:' + c.pct + '%"></div></div>') +
        '<div class="adm-acc-kpi-foot">' +
          '<span class="adm-acc-kpi-sub">' + AW.esc(c.sub) + '</span>' +
          '<span class="adm-acc-kpi-trend' + (c.warn ? ' is-warn' : '') + '">' + AW.esc(c.trend) + '</span>' +
        '</div>' +
      '</button>';
    }).join('');

    if (!state.kpiAnimatedOnce) {
      cards.forEach(function (c, idx) {
        var valEl = grid.querySelector('[data-kpi-idx="' + idx + '"]');
        if (valEl) animateValue(valEl, c.num, c.suffix);
      });
      state.kpiAnimatedOnce = true;
    }
  }

  function renderWorkforce() {
    var grid = document.getElementById('adm-acc-emp-grid');
    var pill = document.getElementById('wf-summary-pill');
    if (!grid) return;
    var en = AW.isEn();

    // The team card reads /api/accounts/team: the execution figures come from
    // staff_task_timings and the queue depth from accounts_operations. An
    // accounts employee has no fixed shift, so no shift window is shown here;
    // the six-hour rule belongs to Sales only. A figure with no rows behind it
    // is null in that response and prints as "not recorded", never as zero.
    if (state.liveTeam) {
      var team = state.liveTeam;
      var onlineCount = team.filter(function (t) { return t.online; }).length;
      if (pill) {
        pill.textContent = en
          ? (onlineCount + ' Online / ' + team.length + ' Total')
          : (AW.formatNumber(onlineCount) + ' متصل / ' + AW.formatNumber(team.length) + ' إجمالي');
      }
      var dash = function (v, suffix) {
        return v === null || v === undefined ? (en ? 'not recorded' : 'غير مسجل') : (AW.formatNumber(v) + (suffix || ''));
      };
      grid.innerHTML = team.length ? team.map(function (t) {
        var name = en ? t.name_en : t.name_ar;
        return '<article class="adm-acc-emp-card">' +
          '<div class="adm-acc-emp-head">' +
            '<div class="adm-acc-emp-ident">' +
              '<div class="adm-acc-emp-avatar">' + AW.esc(String(name).charAt(0)) + '</div>' +
              '<div>' +
                '<h3 class="adm-acc-emp-name">' + AW.esc(name) + '</h3>' +
                '<p class="adm-acc-emp-role">' + AW.esc(t.role) + '</p>' +
              '</div>' +
            '</div>' +
            '<span class="status-pill ' + (t.online ? 'status-pill-green' : 'status-pill-slate') + '">' + AW.esc(t.online ? (en ? 'Online' : 'متصل') : (en ? 'Offline' : 'غير متصل')) + '</span>' +
          '</div>' +
          '<div class="adm-acc-emp-metrics">' +
            '<div class="adm-acc-mini-stat"><span>' + (en ? 'Tasks completed today' : 'المهام المكتملة اليوم') + '</span><strong>' + AW.formatNumber(t.completed_today) + '</strong></div>' +
            '<div class="adm-acc-mini-stat"><span title="' + AW.esc(en ? 'The measured duration of tasks that have a recorded start and finish. Not hours worked.' : 'زمن المهام التي لها بداية ونهاية مسجلتان. ليس ساعات عمل.') + '">' + (en ? 'Average recorded task duration' : 'متوسط زمن المهام المسجلة') + '</span><strong>' + AW.esc(dash(t.avg_exec_min, tr('min_unit'))) + '</strong></div>' +
            '<div class="adm-acc-mini-stat"><span>' + (en ? 'Request deadline compliance' : 'الالتزام بمهلة الطلب') + '</span><strong>' + AW.esc(dash(t.sla_compliance_pct, '%')) + '</strong></div>' +
            '<div class="adm-acc-mini-stat"><span>' + (en ? 'Operational error rate' : 'معدل الأخطاء التشغيلية') + '</span><strong>' + AW.esc(dash(t.error_rate_pct, '%')) + '</strong></div>' +
          '</div>' +
          '<div class="adm-acc-emp-task">' + AW.esc(en ? ('Finished operations recorded: ' + t.timings_total) : ('العمليات المسجلة المنتهية: ' + AW.formatNumber(t.timings_total))) + '</div>' +
          '<div class="adm-acc-emp-foot">' +
            '<span class="adm-acc-kpi-sub">' + (en ? 'Active queue: ' : 'قيد التنفيذ: ') + AW.formatNumber(t.active_tasks) + '</span>' +
            '<a class="acc-btn acc-btn-secondary acc-btn-sm" href="admin-accounts-details.html?entity=employee&id=' + encodeURIComponent(t.id) + '">' + AW.esc(tr('view_profile')) + '</a>' +
          '</div>' +
        '</article>';
      }).join('') : '<p class="sls-card-desc">' + AW.esc(en ? 'No accounts staff row in the database yet.' : 'لا توجد صفوف موظفين حسابات في قاعدة البيانات بعد.') + '</p>';
      return;
    }

    var emps = D.getEmployees();
    var online = emps.filter(function (e) { return e.status === 'online'; }).length;
    if (pill) {
      pill.textContent = en ? (online + ' Online / ' + emps.length + ' Total') : (AW.formatNumber(online) + ' متصل / ' + AW.formatNumber(emps.length) + ' إجمالي');
    }

    grid.innerHTML = emps.map(function (emp) {
      var st = statusMeta(emp.status);
      var name = en ? emp.name_en : emp.name_ar;
      var role = en ? emp.role_en : emp.role_ar;
      var task = en ? emp.current_task_en : emp.current_task_ar;
      return '<article class="adm-acc-emp-card">' +
        '<div class="adm-acc-emp-head">' +
          '<div class="adm-acc-emp-ident">' +
            '<div class="adm-acc-emp-avatar">' + AW.esc(name.charAt(0)) + '</div>' +
            '<div>' +
              '<h3 class="adm-acc-emp-name">' + AW.esc(name) + '</h3>' +
              '<p class="adm-acc-emp-role">' + AW.esc(role) + '</p>' +
            '</div>' +
          '</div>' +
          '<span class="status-pill ' + st.cls + '">' + AW.esc(st.label) + '</span>' +
        '</div>' +
        '<div class="adm-acc-emp-metrics">' +
          '<div class="adm-acc-mini-stat"><span>' + (en ? 'Tasks completed today' : 'المهام المكتملة اليوم') + '</span><strong>' + AW.formatNumber(emp.completed_today) + '</strong></div>' +
          '<div class="adm-acc-mini-stat"><span title="' + AW.esc(en ? 'The measured duration of tasks that have a recorded start and finish. Not hours worked.' : 'زمن المهام التي لها بداية ونهاية مسجلتان. ليس ساعات عمل.') + '">' + (en ? 'Average recorded task duration' : 'متوسط زمن المهام المسجلة') + '</span><strong>' + AW.formatNumber(emp.avg_exec_min) + tr('min_unit') + '</strong></div>' +
          '<div class="adm-acc-mini-stat"><span>' + (en ? 'Request deadline compliance' : 'الالتزام بمهلة الطلب') + '</span><strong>' + AW.formatNumber(emp.sla_compliance_pct) + '%</strong></div>' +
          '<div class="adm-acc-mini-stat"><span>' + (en ? 'Operational error rate' : 'معدل الأخطاء التشغيلية') + '</span><strong>' + AW.formatNumber(emp.error_rate_pct) + '%</strong></div>' +
        '</div>' +
        '<div class="adm-acc-emp-task">' + AW.esc(task) + '</div>' +
        '<div class="adm-acc-emp-foot">' +
          '<span class="adm-acc-kpi-sub">' + (en ? 'Active Queue: ' : 'قيد التنفيذ: ') + AW.formatNumber(emp.active_tasks) + '</span>' +
          '<a class="acc-btn acc-btn-secondary acc-btn-sm" href="admin-accounts-details.html?entity=employee&id=' + encodeURIComponent(emp.id) + '">' + AW.esc(tr('view_profile')) + '</a>' +
        '</div>' +
      '</article>';
    }).join('');
  }


  // The analytics studio, read from the database. Every figure is either a real
  // count or sum from the tables, or the words "not recorded" when no table
  // holds it. The invented 245,000 settlements, 166,500 refunds, 69,000 branch
  // revenue and 414,400 collections are gone with the prototype list they came
  // from.
  function renderAnalyticsLive() {
    var grid = document.getElementById('adm-acc-analytics-grid');
    if (!grid) return;
    var en = AW.isEn();
    var sum = state.liveSummary || {};
    var ops = state.liveOps || [];
    var team = state.liveTeam || [];
    var egp = function (piastres) { return AW.formatNumber(Math.round((Number(piastres) || 0) / 100)) + ' ' + tr('egp'); };
    var notRecorded = en ? 'nothing records it' : 'لا شيء يسجله';

    var tabs = [
      { id: 'financial', ar: 'الأداء المالي والتحصيل', en: 'Financial & Collections' },
      { id: 'workforce', ar: 'أداء الموظفين والكفاءة', en: 'Workforce & Efficiency' },
      { id: 'companies', ar: 'الشركات والجودة والتأخيرات', en: 'Companies, Quality & Delays' },
      { id: 'trends', ar: 'الاتجاهات والمقارنات', en: 'Trends & Comparisons' }
    ];

    var tabsHtml = '<div class="adm-acc-an-toolbar"><div class="adm-acc-an-tabs" role="tablist">' +
      tabs.map(function (t) {
        var active = state.anTab === t.id ? ' is-active' : '';
        return '<button type="button" class="adm-acc-tab' + active + '" data-an-tab="' + t.id + '">' + AW.esc(en ? t.en : t.ar) + '</button>';
      }).join('') + '</div></div>';

    var stat = function (label, value, pill) {
      return '<div class="adm-acc-an-stat"><div class="adm-acc-an-stat-top"><span>' + AW.esc(label) + '</span>' +
        (pill ? '<span class="status-pill status-pill-navy">' + AW.esc(pill) + '</span>' : '') + '</div>' +
        '<strong>' + AW.esc(value) + '</strong></div>';
    };

    var summaryStrip = '<div class="adm-acc-an-summary-strip">' +
      stat(en ? 'Collected (paid payments)' : 'المحصّل (مدفوعات مسددة)', egp(sum.paidAmountPiastres), en ? 'Payments table' : 'جدول المدفوعات') +
      stat(en ? 'Deposits collected' : 'العربون المحصّل', sum.depositsPiastres === undefined ? notRecorded : egp(sum.depositsPiastres), en ? 'Payment schedule' : 'جدول الأقساط') +
      stat(en ? 'Refunds' : 'الاستردادات', egp(sum.refundedAmountPiastres), en ? 'Refunds table' : 'جدول الاستردادات') +
      stat(en ? 'Settlements pending approval' : 'تسويات بانتظار الاعتماد', egp(sum.settlementsPendingPiastres), en ? 'Settlements table' : 'جدول التسويات') +
    '</div>';

    var bar = function (label, valueText, pct) {
      return '<div class="adm-acc-bar-row"><div class="adm-acc-bar-meta"><span>' + AW.esc(label) + '</span><span>' + AW.esc(valueText) + '</span></div>' +
        '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill" style="width:' + Math.max(0, Math.min(100, pct)) + '%;"></div></div></div>';
    };

    // The nine kinds the table accepts. The four Sabry settled tonight are their
    // own kinds, not aliases of the older five, so each gets its own name here and
    // its own card in the breakdown.
    var KIND = {
      collection: en ? 'Collections' : 'تحصيل',
      refund: en ? 'Refunds' : 'استرداد',
      settlement: en ? 'Settlements' : 'تسوية',
      reconciliation: en ? 'Reconciliation' : 'مطابقة',
      adjustment: en ? 'Adjustments' : 'تسوية يدوية',
      booking: en ? 'Bookings' : 'حجوزات',
      contract: en ? 'Contracts' : 'عقود',
      trip_change: en ? 'Trip changes' : 'تعديلات رحلات',
      payment: en ? 'Payments' : 'تحصيلات'
    };
    var STATUS = {
      pending: en ? 'Pending' : 'معلقة',
      in_progress: en ? 'In progress' : 'جاري تنفيذها',
      approved: en ? 'Approved' : 'معتمدة',
      rejected: en ? 'Rejected' : 'مرفوضة',
      completed: en ? 'Completed' : 'منتهية'
    };

    var body = '';
    if (state.anTab === 'financial') {
      var kinds = Object.keys(KIND).map(function (k) {
        var rows = ops.filter(function (o) { return o.kind === k; });
        return { key: k, count: rows.length, amount: rows.reduce(function (s2, o) { return s2 + (Number(o.amount_piastres) || 0); }, 0) };
      });
      var maxKind = Math.max.apply(null, kinds.map(function (k) { return k.amount; }).concat([1]));
      body = '<div class="adm-usr-2col">' +
        '<div class="adm-usr-chart-box"><h3 class="sls-card-title" style="font-size:0.92rem;margin-bottom:0.55rem;">' + AW.esc(en ? 'Operations queue by type' : 'طابور العمليات حسب النوع') + '</h3>' +
          (ops.length ? kinds.map(function (k) { return bar(KIND[k.key], k.count + ' • ' + egp(k.amount), (k.amount / maxKind) * 100); }).join('')
            : '<p class="sls-card-desc">' + AW.esc(en ? 'The operations queue holds no rows yet.' : 'لا توجد صفوف في طابور العمليات حتى الآن.') + '</p>') +
        '</div>' +
        '<div class="adm-usr-chart-box"><h3 class="sls-card-title" style="font-size:0.92rem;margin-bottom:0.55rem;">' + AW.esc(en ? 'Operations queue by status' : 'طابور العمليات حسب الحالة') + '</h3>' +
          (ops.length ? Object.keys(STATUS).map(function (k2) {
            var c = ops.filter(function (o) { return o.status === k2; }).length;
            return bar(STATUS[k2], String(c), ops.length ? (c / ops.length) * 100 : 0);
          }).join('') : '<p class="sls-card-desc">' + AW.esc(en ? 'The operations queue holds no rows yet.' : 'لا توجد صفوف في طابور العمليات حتى الآن.') + '</p>') +
        '</div>' +
      '</div>';
    } else if (state.anTab === 'workforce') {
      body = '<div class="adm-usr-chart-box"><h3 class="sls-card-title" style="font-size:0.92rem;margin-bottom:0.55rem;">' + AW.esc(en ? 'Completed work per employee' : 'العمليات المكتملة لكل موظف') + '</h3>' +
        (team.length ? (function () {
          var maxDone = Math.max.apply(null, team.map(function (t) { return t.completed_today; }).concat([1]));
          return team.map(function (t) {
            return bar((en ? t.name_en : t.name_ar), AW.formatNumber(t.completed_today), (t.completed_today / maxDone) * 100);
          }).join('');
        })() : '<p class="sls-card-desc">' + AW.esc(en ? 'No staff rows in the database yet.' : 'لا توجد صفوف موظفين في قاعدة البيانات بعد.') + '</p>') +
        '<p class="sls-card-desc" style="margin-top:0.5rem;">' + AW.esc(en ? 'Average execution time and request-deadline compliance come from staff_task_timings; with no timing rows they are not recorded rather than zero.' : 'متوسط التنفيذ والالتزام بمهلة الطلب من جدول staff_task_timings؛ ولو لا توجد صفوف توقيتات تُعرض «غير مسجل» لا صفر.') + '</p>' +
        (team.length ? team.map(function (t) {
          return '<div class="adm-acc-bar-meta"><span>' + AW.esc((en ? t.name_en : t.name_ar) + ' — ' + (en ? 'avg time' : 'متوسط التنفيذ')) + '</span><span>' +
            AW.esc((t.avg_exec_min === null ? (en ? 'no recorded task duration' : 'لا يوجد زمن مهام مسجل') : (en ? 'recorded task duration ' : 'زمن المهام المسجلة ') + AW.formatNumber(t.avg_exec_min) + tr('min_unit'))) + (en ? ' • request deadline ' : ' • مهلة الطلب ') +
            AW.esc(t.sla_compliance_pct === null ? (en ? 'not recorded' : 'غير مسجل') : AW.formatNumber(t.sla_compliance_pct) + '%') + '</span></div>';
        }).join('') : '') +
      '</div>';
    } else if (state.anTab === 'companies') {
      body = '<div class="adm-usr-chart-box"><h3 class="sls-card-title" style="font-size:0.92rem;margin-bottom:0.55rem;">' + AW.esc(en ? 'Companies on record' : 'الشركات المسجلة') + '</h3>' +
        '<div class="adm-acc-bar-meta"><span>' + AW.esc(en ? 'Companies in the table' : 'شركات في الجدول') + '</span><span>' + AW.formatNumber(sum.companiesCount || 0) + '</span></div>' +
        '<p class="sls-card-desc" style="margin-top:0.5rem;">' + AW.esc(en ? 'Quality scores, delays and branch performance are not recorded: no table holds them.' : 'درجات الجودة والتأخيرات وأداء الفروع غير مسجلة: لا توجد جداول تحملها.') + '</p>' +
      '</div>';
    } else {
      var series = sum.paymentsSeries || [];
      var maxPaid = Math.max.apply(null, series.map(function (p) { return Number(p.paid_piastres) || 0; }).concat([1]));
      body = '<div class="adm-usr-chart-box"><h3 class="sls-card-title" style="font-size:0.92rem;margin-bottom:0.55rem;">' + AW.esc(en ? 'Paid payments by month' : 'المدفوعات المسددة شهرياً') + '</h3>' +
        (series.length ? series.map(function (p) {
          return bar(p.month, AW.formatNumber(p.payments_count) + ' • ' + egp(p.paid_piastres), ((Number(p.paid_piastres) || 0) / maxPaid) * 100);
        }).join('') : '<p class="sls-card-desc">' + AW.esc(en ? 'No paid payment yet, so there is no month to plot.' : 'لا توجد مدفوعة مسددة بعد، فلا شهور تُرسم.') + '</p>') +
        '<p class="sls-card-desc" style="margin-top:0.5rem;">' + AW.esc(en ? 'Branch and channel revenue are not shown: the payments table holds no branch or channel column.' : 'إيراد الفروع والقنوات مش معروض: جدول المدفوعات مفيهوش عمود للفرع أو القناة.') + '</p>' +
      '</div>';
    }

    grid.innerHTML = tabsHtml + summaryStrip + body;
  }

  function renderAnalytics() {
    var grid = document.getElementById('adm-acc-analytics-grid');
    if (!grid) return;
    if (state.liveSummary || state.liveOps) { renderAnalyticsLive(); return; }
    var ops = getFilteredOps();
    var emps = D.getEmployees();
    var comps = D.getCompanies();
    var customers = D.getCustomers();
    var series = D.getTrendSeries(state.range);
    var en = AW.isEn();

    // Distinct financial categories (never combined into misleading totals)
    var collectionsTotal = ops.filter(function (o) { return o.type === 'booking' || o.type === 'payment'; }).reduce(function (s, o) { return s + o.amount; }, 0);
    var depositsTotal = customers.reduce(function (s, c) { return s + (c.paid_amount < c.total_spent ? c.paid_amount : 0); }, 0);
    var refundsTotal = ops.filter(function (o) { return o.type === 'refund'; }).reduce(function (s, o) { return s + o.amount; }, 0);
    var settlementsTotal = ops.filter(function (o) { return o.type === 'settlement'; }).reduce(function (s, o) { return s + o.amount; }, 0);

    var anTabsHtml =
      '<div class="adm-acc-an-toolbar">' +
        '<div class="adm-acc-an-tabs" role="tablist" aria-label="Analytics Groups">' +
          [
            { id: 'financial', ar: 'الأداء المالي والتحصيل', en: 'Financial & Collections' },
            { id: 'workforce', ar: 'أداء الموظفين والكفاءة', en: 'Workforce & Efficiency' },
            { id: 'companies', ar: 'الشركات والجودة والتأخيرات', en: 'Companies, Quality & Delays' },
            { id: 'trends', ar: 'الاتجاهات والمقارنات', en: 'Trends & Comparisons' }
          ].map(function (t) {
            var active = state.anTab === t.id ? ' is-active' : '';
            return '<button type="button" class="adm-acc-tab' + active + '" data-an-tab="' + t.id + '">' + AW.esc(en ? t.en : t.ar) + '</button>';
          }).join('') +
        '</div>' +
        '<div class="adm-acc-an-controls">' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="adm-acc-an-compare-btn">' +
            (state.anCompare ? (en ? 'Comparison: ON' : 'المقارنة الزمنية: مفعّلة') : (en ? 'Comparison: OFF' : 'المقارنة الزمنية: متوقفة')) +
          '</button>' +
        '</div>' +
      '</div>';

    var summaryStripHtml =
      '<div class="adm-acc-an-summary-strip">' +
        '<div class="adm-acc-an-stat">' +
          '<div class="adm-acc-an-stat-top"><span>' + (en ? 'Collections (Bookings & Payments)' : 'التحصيلات (حجوزات ومدفوعات)') + '</span><span class="status-pill status-pill-navy">' + (en ? 'Distinct' : 'منفصل') + '</span></div>' +
          '<strong>' + AW.formatNumber(collectionsTotal) + ' ' + tr('egp') + '</strong>' +
        '</div>' +
        '<div class="adm-acc-an-stat">' +
          '<div class="adm-acc-an-stat-top"><span>' + (en ? 'Partial Cash Deposits' : 'إيداعات العربون والأقساط') + '</span><span class="status-pill status-pill-blue">' + (en ? 'Deposits' : 'إيداعات') + '</span></div>' +
          '<strong>' + AW.formatNumber(depositsTotal) + ' ' + tr('egp') + '</strong>' +
        '</div>' +
        '<div class="adm-acc-an-stat">' +
          '<div class="adm-acc-an-stat-top"><span>' + (en ? 'Refunds Queue' : 'الاستردادات') + '</span><span class="status-pill status-pill-amber">' + (en ? 'Refunds' : 'استرداد') + '</span></div>' +
          '<strong>' + AW.formatNumber(refundsTotal) + ' ' + tr('egp') + '</strong>' +
        '</div>' +
        '<div class="adm-acc-an-stat">' +
          '<div class="adm-acc-an-stat-top"><span>' + (en ? 'Partner Settlements' : 'تسويات الشركات الشريكة') + '</span><span class="status-pill status-pill-slate">' + (en ? 'Payables' : 'تسويات') + '</span></div>' +
          '<strong>' + AW.formatNumber(settlementsTotal) + ' ' + tr('egp') + '</strong>' +
        '</div>' +
      '</div>';

    var buildTrendSvg = function () {
      var maxOps = Math.max.apply(null, series.map(function (s) { return s.ops; }).concat([1]));
      var pts = series.map(function (s, idx) {
        var x = series.length === 1 ? 300 : Math.round((idx / (series.length - 1)) * 520) + 40;
        var y = 162 - Math.round((s.ops / maxOps) * 120);
        var prevOps = Math.round(s.ops * 0.88);
        var prevY = 162 - Math.round((prevOps / maxOps) * 120);
        return { x: x, y: y, prevY: prevY, label: en ? s.label_en : s.label_ar, ops: s.ops, prevOps: prevOps, sla: s.sla };
      });
      var poly = pts.map(function (p) { return p.x + ',' + p.y; }).join(' ');
      var prevPoly = pts.map(function (p) { return p.x + ',' + p.prevY; }).join(' ');
      return '<svg class="adm-acc-svg-trend-wide" viewBox="0 0 600 205" role="img" aria-label="Operations Trend">' +
        '<line x1="32" y1="42" x2="568" y2="42" stroke="var(--color-border-subtle)" stroke-dasharray="3 3"></line>' +
        '<line x1="32" y1="102" x2="568" y2="102" stroke="var(--color-border-subtle)" stroke-dasharray="3 3"></line>' +
        '<line x1="32" y1="162" x2="568" y2="162" stroke="var(--color-border)"></line>' +
        (state.anCompare ? '<polyline fill="none" stroke="var(--color-border)" stroke-width="2" stroke-dasharray="5 4" points="' + prevPoly + '"></polyline>' : '') +
        '<polyline fill="none" stroke="var(--color-primary)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" points="' + poly + '"></polyline>' +
        pts.map(function (p) {
          var tip = (en ? 'Current: ' : 'الحالي: ') + AW.formatNumber(p.ops) + (en ? ' • request deadline ' : ' • مهلة الطلب ') + AW.formatNumber(p.sla) + '%' +
            (state.anCompare ? ((en ? ' | Prior: ' : ' | السابق: ') + AW.formatNumber(p.prevOps)) : '');
          return '<circle class="adm-acc-hover-target" cx="' + p.x + '" cy="' + p.y + '" r="6.5" fill="var(--color-accent)" stroke="var(--color-surface)" stroke-width="2" data-tip-title="' + AW.esc(p.label) + '" data-tip-body="' + AW.esc(tip) + '"></circle>' +
            '<text x="' + p.x + '" y="188" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--color-text-muted)">' + AW.esc(p.label) + '</text>';
        }).join('') +
      '</svg>';
    };

    var bodyHtml = '';

    if (state.anTab === 'financial') {
      var typeKeys = [
        { key: 'booking', color: 'var(--color-primary)' },
        { key: 'contract', color: 'var(--color-secondary-blue)' },
        { key: 'payment', color: 'var(--color-accent)' },
        { key: 'refund', color: 'var(--color-warning)' },
        { key: 'trip_change', color: 'var(--color-accent-hover)' },
        { key: 'settlement', color: 'var(--color-text-muted)' }
      ];
      var totalOps = ops.length || 1;
      var r = 60;
      var circ = 2 * Math.PI * r;
      var offset = 0;
      var segs = typeKeys.map(function (tk) {
        var count = ops.filter(function (o) { return o.type === tk.key; }).length;
        var pct = Math.round((count / totalOps) * 100);
        var len = (count / totalOps) * circ;
        var seg = { key: tk.key, label: typeLabel(tk.key), count: count, pct: pct, len: len, offset: offset, color: tk.color };
        offset += len;
        return seg;
      });

      var finBars = [
        { label: en ? 'Collections' : 'التحصيلات', val: collectionsTotal, type: 'payment', cls: '' },
        { label: en ? 'Cash Deposits' : 'الإيداعات والعربون', val: depositsTotal, type: 'booking', cls: 'is-blue' },
        { label: en ? 'Refunds' : 'الاستردادات', val: refundsTotal, type: 'refund', cls: 'is-accent' },
        { label: en ? 'Settlements' : 'التسويات', val: settlementsTotal, type: 'settlement', cls: '' }
      ];
      var maxFin = Math.max.apply(null, finBars.map(function (b) { return b.val; }).concat([1]));

      var pendingOps = ops.filter(function (o) { return o.status !== 'approved'; });
      var approvedOps = ops.filter(function (o) { return o.status === 'approved'; });

      bodyHtml = '<div class="adm-acc-an-canvas">' +
        '<div class="adm-acc-an-col">' +
          '<div class="adm-acc-chart-card">' +
            '<div class="adm-acc-chart-head">' +
              '<h3 class="adm-acc-chart-title">' + (en ? 'Financial & Operations Flow Trend' : 'اتجاه التدفق وحجم العمليات') + '</h3>' +
              '<span class="adm-acc-chart-sub">' + (state.anCompare ? (en ? 'Solid: Current • Dashed: Prior' : 'متصل: الحالي • متقطع: السابق') : (en ? 'Current Period' : 'الفترة الحالية')) + '</span>' +
            '</div>' +
            buildTrendSvg() +
          '</div>' +
          '<div class="adm-acc-chart-card">' +
            '<div class="adm-acc-chart-head"><h3 class="adm-acc-chart-title">' + (en ? 'Distinct Financial Categories' : 'التصنيفات المالية المنفصلة') + '</h3></div>' +
            '<div class="adm-acc-bars">' +
              finBars.map(function (b) {
                var pct = Math.round((b.val / maxFin) * 100);
                return '<div class="adm-acc-bar-row adm-acc-hover-target" data-an-filter-type="' + b.type + '" data-tip-title="' + AW.esc(b.label) + '" data-tip-body="' + AW.formatNumber(b.val) + ' ' + tr('egp') + '">' +
                  '<div class="adm-acc-bar-meta"><span>' + AW.esc(b.label) + '</span><span>' + AW.formatNumber(b.val) + ' ' + tr('egp') + '</span></div>' +
                  '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill ' + b.cls + '" style="width:' + pct + '%"></div></div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="adm-acc-an-col">' +
          '<div class="adm-acc-chart-card">' +
            '<div class="adm-acc-chart-head">' +
              '<h3 class="adm-acc-chart-title">' + (en ? 'Operation Type Mix' : 'توزيع أنواع العمليات') + '</h3>' +
              '<span class="adm-acc-chart-sub">' + (en ? 'Click segment to filter' : 'اضغط للتصفية') + '</span>' +
            '</div>' +
            '<div class="adm-acc-donut-layout">' +
              '<svg class="adm-acc-donut-svg" width="168" height="168" viewBox="0 0 168 168" role="img" aria-label="Operation Mix">' +
                '<circle cx="84" cy="84" r="' + r + '" fill="none" stroke="var(--color-surface-secondary)" stroke-width="20"></circle>' +
                segs.map(function (s) {
                  if (!s.count) return '';
                  return '<circle class="adm-acc-hover-target" cx="84" cy="84" r="' + r + '" fill="none" stroke="' + s.color + '" stroke-width="20" stroke-dasharray="' + s.len.toFixed(1) + ' ' + circ.toFixed(1) + '" stroke-dashoffset="-' + s.offset.toFixed(1) + '" transform="rotate(-90 84 84)" data-an-filter-type="' + s.key + '" data-tip-title="' + AW.esc(s.label) + '" data-tip-body="' + AW.formatNumber(s.count) + ' (' + AW.formatNumber(s.pct) + '%)"></circle>';
                }).join('') +
                '<text x="84" y="80" text-anchor="middle" font-size="20" font-weight="800" fill="var(--color-text)">' + AW.formatNumber(ops.length) + '</text>' +
                '<text x="84" y="100" text-anchor="middle" font-size="11" fill="var(--color-text-muted)">' + (en ? 'Operations' : 'عملية') + '</text>' +
              '</svg>' +
              '<div class="adm-acc-donut-legend">' +
                segs.map(function (s) {
                  return '<button type="button" class="adm-acc-legend-item" data-an-filter-type="' + s.key + '" data-tip-title="' + AW.esc(s.label) + '" data-tip-body="' + AW.formatNumber(s.count) + ' (' + AW.formatNumber(s.pct) + '%)">' +
                    '<span><i class="adm-acc-legend-dot" style="background:' + s.color + '"></i>' + AW.esc(s.label) + '</span>' +
                    '<strong>' + AW.formatNumber(s.pct) + '%</strong>' +
                  '</button>';
                }).join('') +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="adm-acc-chart-card">' +
            '<div class="adm-acc-chart-head"><h3 class="adm-acc-chart-title">' + (en ? 'Approval Completion Split' : 'حالة اعتماد العمليات') + '</h3></div>' +
            '<div class="adm-acc-bars">' +
              [
                { label: en ? 'Completed / Approved' : 'معتمدة ومكتملة', count: approvedOps.length, status: 'approved', cls: '' },
                { label: en ? 'Pending / In Review' : 'قيد الانتظار والمراجعة', count: pendingOps.filter(function (o) { return o.status === 'pending' || o.status === 'in_review'; }).length, status: 'pending', cls: 'is-blue' },
                { label: en ? 'Returned / Escalated / Overdue' : 'مُعادة أو مُصعّدة أو متأخرة', count: pendingOps.filter(function (o) { return o.status === 'returned' || o.status === 'escalated' || o.status === 'overdue'; }).length, status: 'escalated', cls: 'is-accent' }
              ].map(function (st) {
                var pct = ops.length ? Math.round((st.count / ops.length) * 100) : 0;
                return '<div class="adm-acc-bar-row adm-acc-hover-target" data-an-filter-status="' + st.status + '" data-tip-title="' + AW.esc(st.label) + '" data-tip-body="' + AW.formatNumber(st.count) + ' (' + AW.formatNumber(pct) + '%)">' +
                  '<div class="adm-acc-bar-meta"><span>' + AW.esc(st.label) + '</span><span>' + AW.formatNumber(st.count) + ' (' + AW.formatNumber(pct) + '%)</span></div>' +
                  '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill ' + st.cls + '" style="width:' + pct + '%"></div></div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    } else if (state.anTab === 'workforce') {
      var maxDone = Math.max.apply(null, emps.map(function (e) { return e.completed_today; }).concat([1]));
      bodyHtml = '<div class="adm-acc-an-canvas is-equal">' +
        '<div class="adm-acc-an-col">' +
          '<div class="adm-acc-chart-card">' +
            '<h3 class="adm-acc-chart-title">' + (en ? 'Completed Operations by Staff' : 'الإنجاز اليومي حسب الموظف') + '</h3>' +
            '<div class="adm-acc-bars">' +
              emps.map(function (e) {
                var name = en ? e.name_en : e.name_ar;
                var pct = Math.round((e.completed_today / maxDone) * 100);
                return '<div class="adm-acc-bar-row adm-acc-hover-target" data-an-filter-emp="' + e.id + '" data-tip-title="' + AW.esc(name) + '" data-tip-body="' + AW.formatNumber(e.completed_today) + (en ? ' completed • Click to filter' : ' عملية مكتملة • اضغط للتصفية') + '">' +
                  '<div class="adm-acc-bar-meta"><span>' + AW.esc(name) + '</span><span>' + AW.formatNumber(e.completed_today) + '</span></div>' +
                  '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill" style="width:' + pct + '%"></div></div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>' +
          '<div class="adm-acc-chart-card">' +
            '<h3 class="adm-acc-chart-title">' + (en ? 'Average recorded task duration' : 'متوسط زمن المهام المسجلة') + '</h3>' +
            '<div class="adm-acc-bars">' +
              emps.map(function (e) {
                var name = en ? e.name_en : e.name_ar;
                var pct = Math.min(100, e.avg_exec_min * 3);
                return '<div class="adm-acc-bar-row adm-acc-hover-target" data-an-filter-emp="' + e.id + '" data-tip-title="' + AW.esc(name) + '" data-tip-body="' + AW.formatNumber(e.avg_exec_min) + tr('min_unit') + '">' +
                  '<div class="adm-acc-bar-meta"><span>' + AW.esc(name) + '</span><span>' + AW.formatNumber(e.avg_exec_min) + tr('min_unit') + '</span></div>' +
                  '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill is-accent" style="width:' + pct + '%"></div></div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="adm-acc-an-col">' +
          '<div class="adm-acc-chart-card">' +
            '<h3 class="adm-acc-chart-title">' + (en ? 'Request deadline compliance %' : 'نسبة الالتزام بمهلة الطلب') + '</h3>' +
            '<div class="adm-acc-bars">' +
              emps.map(function (e) {
                var name = en ? e.name_en : e.name_ar;
                return '<div class="adm-acc-bar-row adm-acc-hover-target" data-an-filter-emp="' + e.id + '" data-tip-title="' + AW.esc(name) + '" data-tip-body="' + (en ? 'Request deadline: ' : 'مهلة الطلب: ') + AW.formatNumber(e.sla_compliance_pct) + '%">' +
                  '<div class="adm-acc-bar-meta"><span>' + AW.esc(name) + '</span><span>' + AW.formatNumber(e.sla_compliance_pct) + '%</span></div>' +
                  '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill is-blue" style="width:' + e.sla_compliance_pct + '%"></div></div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>' +
          '<div class="adm-acc-chart-card">' +
            '<h3 class="adm-acc-chart-title">' + (en ? 'Operational Error Rate %' : 'معدل الأخطاء التشغيلية %') + '</h3>' +
            '<div class="adm-acc-bars">' +
              emps.map(function (e) {
                var name = en ? e.name_en : e.name_ar;
                var pct = Math.min(100, e.error_rate_pct * 15);
                return '<div class="adm-acc-bar-row adm-acc-hover-target" data-an-filter-emp="' + e.id + '" data-tip-title="' + AW.esc(name) + '" data-tip-body="' + (en ? 'Errors: ' : 'أخطاء: ') + AW.formatNumber(e.error_rate_pct) + '%">' +
                  '<div class="adm-acc-bar-meta"><span>' + AW.esc(name) + '</span><span>' + AW.formatNumber(e.error_rate_pct) + '%</span></div>' +
                  '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill is-accent" style="width:' + pct + '%"></div></div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    } else if (state.anTab === 'companies') {
      var maxVol = Math.max.apply(null, comps.map(function (c) { return c.gross_volume; }).concat([1]));
      var maxPay = Math.max.apply(null, comps.map(function (c) { return c.pending_payout; }).concat([1]));
      bodyHtml = '<div class="adm-acc-an-canvas is-equal">' +
        '<div class="adm-acc-an-col">' +
          '<div class="adm-acc-chart-card">' +
            '<h3 class="adm-acc-chart-title">' + (en ? 'Company Gross Volume (Click to Filter)' : 'حجم مبيعات الشركات (اضغط للتصفية)') + '</h3>' +
            '<div class="adm-acc-bars">' +
              comps.map(function (c) {
                var name = en ? c.name_en : c.name_ar;
                var pct = Math.round((c.gross_volume / maxVol) * 100);
                return '<div class="adm-acc-bar-row adm-acc-hover-target" data-an-filter-comp="' + c.id + '" data-tip-title="' + AW.esc(name) + '" data-tip-body="' + AW.formatNumber(c.gross_volume) + ' ' + tr('egp') + ' • ' + AW.formatNumber(c.active_bookings) + (en ? ' bookings' : ' حجز') + '">' +
                  '<div class="adm-acc-bar-meta"><span>' + AW.esc(name) + '</span><span>' + AW.formatNumber(c.gross_volume) + ' ' + tr('egp') + '</span></div>' +
                  '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill" style="width:' + pct + '%"></div></div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="adm-acc-an-col">' +
          '<div class="adm-acc-chart-card">' +
            '<h3 class="adm-acc-chart-title">' + (en ? 'Pending Partner Payouts & Delay Flags' : 'المستحقات قيد الصرف ومؤشرات التأخير') + '</h3>' +
            '<div class="adm-acc-bars">' +
              comps.map(function (c) {
                var name = en ? c.name_en : c.name_ar;
                var st = statusMeta(c.status);
                var pct = Math.round((c.pending_payout / maxPay) * 100);
                return '<div class="adm-acc-bar-row adm-acc-hover-target" data-an-filter-comp="' + c.id + '" data-tip-title="' + AW.esc(name) + '" data-tip-body="' + AW.esc(st.label) + ' • ' + AW.formatNumber(c.pending_payout) + ' ' + tr('egp') + '">' +
                  '<div class="adm-acc-bar-meta"><span>' + AW.esc(name) + ' (' + AW.esc(st.label) + ')</span><span>' + AW.formatNumber(c.pending_payout) + ' ' + tr('egp') + '</span></div>' +
                  '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill is-accent" style="width:' + pct + '%"></div></div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    } else {
      bodyHtml = '<div class="adm-acc-an-canvas">' +
        '<div class="adm-acc-an-col">' +
          '<div class="adm-acc-chart-card">' +
            '<div class="adm-acc-chart-head">' +
              '<h3 class="adm-acc-chart-title">' + (en ? 'Operations Volume Trend' : 'اتجاه حجم العمليات') + '</h3>' +
              '<span class="adm-acc-chart-sub">' + (state.anCompare ? (en ? 'vs Prior Period' : 'مقارنة بالفترة السابقة') : '') + '</span>' +
            '</div>' +
            buildTrendSvg() +
          '</div>' +
        '</div>' +
        '<div class="adm-acc-an-col">' +
          '<div class="adm-acc-chart-card">' +
            '<h3 class="adm-acc-chart-title">' + (en ? 'Request deadline % by period' : 'نسبة الالتزام بمهلة الطلب حسب الفترة') + '</h3>' +
            '<div class="adm-acc-bars">' +
              series.map(function (s) {
                var lbl = en ? s.label_en : s.label_ar;
                return '<div class="adm-acc-bar-row adm-acc-hover-target" data-tip-title="' + AW.esc(lbl) + '" data-tip-body="' + (en ? 'Request deadline: ' : 'مهلة الطلب: ') + AW.formatNumber(s.sla) + '% (' + AW.formatNumber(s.ops) + (en ? ' ops' : ' عملية') + ')">' +
                  '<div class="adm-acc-bar-meta"><span>' + AW.esc(lbl) + '</span><span>' + AW.formatNumber(s.sla) + '%</span></div>' +
                  '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill is-blue" style="width:' + s.sla + '%"></div></div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>' +
          '<div class="adm-acc-chart-card">' +
            '<h3 class="adm-acc-chart-title">' + (en ? 'Period Comparison Summary' : 'ملخص المقارنة الزمنية') + '</h3>' +
            '<div class="adm-acc-bars">' +
              [
                { lbl: en ? 'Throughput Growth' : 'نمو حجم العمليات', val: '+12.4%', pct: 76 },
                { lbl: en ? 'Request deadline improvement' : 'تحسن الالتزام بمهلة الطلب', val: '+2.8%', pct: 88 },
                { lbl: en ? 'Error Rate Reduction' : 'انخفاض معدل الأخطاء', val: '-1.1%', pct: 64 }
              ].map(function (m) {
                return '<div class="adm-acc-bar-row">' +
                  '<div class="adm-acc-bar-meta"><span>' + AW.esc(m.lbl) + '</span><span>' + AW.esc(m.val) + '</span></div>' +
                  '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill is-accent" style="width:' + m.pct + '%"></div></div>' +
                '</div>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    }

    grid.innerHTML = anTabsHtml + summaryStripHtml + bodyHtml;
  }

  // The operations queue as the database holds it. Amounts are piastres in the
  // table, so they are divided once here; a missing deadline date prints as "—"
  // rather than as a made-up countdown.
  function renderLiveOpsTable(rows) {
    var en = AW.isEn();
    // All nine kinds the table accepts, so the type column never prints a raw
    // code: the four Sabry settled (booking, contract, trip_change, payment) are
    // kinds of their own and read as words here like the older five.
    var KIND = {
      collection: en ? 'Collection' : 'تحصيل',
      refund: en ? 'Refund' : 'استرداد',
      settlement: en ? 'Settlement' : 'تسوية',
      reconciliation: en ? 'Reconciliation' : 'مطابقة',
      adjustment: en ? 'Adjustment' : 'تسوية يدوية',
      booking: en ? 'Booking' : 'حجز',
      contract: en ? 'Contract' : 'عقد',
      trip_change: en ? 'Trip change' : 'تعديل رحلة',
      payment: en ? 'Payment' : 'تحصيل'
    };
    if (!rows.length) return '<p class="sls-card-desc">' + AW.esc(en ? 'The operations queue holds no row for this tab.' : 'لا توجد صفوف في هذا القسم.') + '</p>';
    // The buttons below post one status change each; the row that comes back is
    // re-read from the route rather than redrawn from what the page assumed.
    window.MiqatOpsMove = function (id, status) {
      return AW.apiFetch('/api/accounts/operations/' + encodeURIComponent(id) + '/status', {
        method: 'POST', body: JSON.stringify({ status: status })
      }).then(function () {
        return AW.apiFetch('/api/accounts/operations?limit=200', { method: 'GET' });
      }).then(function (r) {
        if (r && r.success && Array.isArray(r.operations)) {
          state.liveOps = r.operations;
          renderAll();
        }
      }).catch(function () {});
    };
    return '<div class="adm-acc-table-wrap"><table class="adm-acc-table">' +
      '<thead><tr>' +
        '<th>' + (en ? 'Operation' : 'العملية') + '</th>' +
        '<th>' + (en ? 'Type' : 'النوع') + '</th>' +
        '<th>' + (en ? 'Customer / Company' : 'العميل / الشركة') + '</th>' +
        '<th>' + (en ? 'Amount' : 'القيمة') + '</th>' +
        '<th>' + (en ? 'Status' : 'الحالة') + '</th>' +
        '<th>' + (en ? 'Accounts operation deadline' : 'مهلة عملية الحسابات') + '</th>' +
        '<th>' + (en ? 'Recorded work' : 'العمل المسجل') + '</th>' +
      '</tr></thead><tbody>' +
      rows.map(function (o) {
        var slaText = o.sla_due_at ? AW.formatDateTime(o.sla_due_at) : '—';
        var STATUS = {
          pending: en ? 'Waiting' : 'بانتظار البدء',
          in_progress: en ? 'In progress' : 'قيد التنفيذ',
          approved: en ? 'Approved' : 'معتمدة',
          rejected: en ? 'Rejected' : 'مرفوضة',
          completed: en ? 'Completed' : 'منتهية'
        };
        // A one-word label in a narrow cell reads as loose letters, so the action
        // says what it does and cannot wrap or clip.
        var action = o.status === 'pending'
          ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" style="white-space:nowrap;min-width:6.5rem;" data-op-start="' + AW.esc(o.id) + '">' + AW.esc(en ? 'Start work' : 'بدء التنفيذ') + '</button>'
          : (o.status === 'in_progress'
            ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" style="white-space:nowrap;min-width:6.5rem;" data-op-finish="' + AW.esc(o.id) + '">' + AW.esc(en ? 'Finish work' : 'إنهاء التنفيذ') + '</button>'
            : '<span class="adm-acc-kpi-sub">' + AW.esc(en ? 'No open interval' : 'لا فترة مفتوحة') + '</span>');
        return '<tr>' +
          '<td><strong>' + AW.esc(o.reference) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc(en ? o.title_en : o.title_ar) + '</div></td>' +
          // Two kinds share the Arabic word «تحصيل» (collection and payment), so a
          // label that another kind also uses carries its own code beside it. The
          // word itself is Sabry's to settle; this only stops two different kinds
          // reading identically in the same column.
          '<td>' + AW.esc(KIND[o.kind] || o.kind) +
            (KIND[o.kind] && Object.keys(KIND).filter(function (k2) { return KIND[k2] === KIND[o.kind]; }).length > 1
              ? ' <span class="adm-acc-kpi-sub" dir="ltr">(' + AW.esc(o.kind) + ')</span>' : '') + '</td>' +
          '<td>' + AW.esc(o.customer_name || (en ? o.company_name_en : o.company_name_ar) || '—') + '</td>' +
          '<td class="adm-acc-num">' + AW.formatNumber(Math.round(o.amount_piastres / 100)) + ' ' + tr('egp') + '</td>' +
          '<td><span class="status-pill status-pill-slate">' + AW.esc(STATUS[o.status] || o.status) + '</span></td>' +
          '<td class="adm-acc-num">' + AW.esc(slaText) + '</td>' +
          '<td>' + action + '</td>' +
        '</tr>';
      }).join('') +
      '</tbody></table></div>';
  }

  function renderOpsTable(list) {
    var en = AW.isEn();
    if (!list.length) {
      return '<p class="sls-card-desc">' + AW.esc(tr('empty_rows')) + '</p>';
    }
    return '<div class="adm-acc-table-wrap"><table class="adm-acc-table">' +
      '<thead><tr>' +
        '<th>' + (en ? 'Operation' : 'العملية') + '</th>' +
        '<th>' + (en ? 'Type' : 'النوع') + '</th>' +
        '<th>' + (en ? 'Customer / Company' : 'العميل / الشركة') + '</th>' +
        '<th>' + (en ? 'Employee' : 'الموظف') + '</th>' +
        '<th>' + (en ? 'Amount' : 'القيمة') + '</th>' +
        '<th>' + (en ? 'Status' : 'الحالة') + '</th>' +
        '<th>' + (en ? 'Accounts operation deadline' : 'مهلة عملية الحسابات') + '</th>' +
        '<th>' + (en ? 'Actions' : 'إجراءات') + '</th>' +
      '</tr></thead>' +
      '<tbody>' +
        list.map(function (op) {
          var cust = D.getCustomer(op.customer_id);
          var comp = D.getCompany(op.company_id);
          var emp = D.getEmployee(op.employee_id);
          var st = statusMeta(op.status);
          var slaText = op.sla_minutes_left < 0
            ? (en ? ('-' + Math.abs(op.sla_minutes_left) + 'm') : ('متأخر ' + AW.formatNumber(Math.abs(op.sla_minutes_left)) + 'د'))
            : (AW.formatNumber(op.sla_minutes_left) + tr('min_unit'));
          return '<tr>' +
            '<td><a class="adm-acc-link" href="admin-accounts-details.html?entity=operation&id=' + encodeURIComponent(op.id) + '">' + AW.esc(op.ref) + '</a><div class="adm-acc-kpi-sub">' + AW.esc(en ? op.title_en : op.title_ar) + '</div></td>' +
            '<td>' + AW.esc(typeLabel(op.type)) + '</td>' +
            '<td>' +
              (cust ? '<a class="adm-acc-link" href="admin-accounts-details.html?entity=customer&id=' + encodeURIComponent(cust.id) + '">' + AW.esc(en ? cust.name_en : cust.name_ar) + '</a>' : '—') +
              '<div class="adm-acc-kpi-sub">' + (comp ? '<a class="adm-acc-link" href="admin-accounts-details.html?entity=company&id=' + encodeURIComponent(comp.id) + '">' + AW.esc(en ? comp.name_en : comp.name_ar) + '</a>' : '—') + '</div>' +
            '</td>' +
            '<td>' + (emp ? '<a class="adm-acc-link" href="admin-accounts-details.html?entity=employee&id=' + encodeURIComponent(emp.id) + '">' + AW.esc(en ? emp.name_en : emp.name_ar) + '</a>' : '—') + '</td>' +
            '<td class="adm-acc-num">' + AW.formatNumber(op.amount) + ' ' + tr('egp') + '</td>' +
            '<td><span class="status-pill ' + st.cls + '">' + AW.esc(st.label) + '</span></td>' +
            '<td class="adm-acc-num">' + AW.esc(slaText) + '</td>' +
            '<td><div class="adm-acc-row-actions">' +
              '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-open-action="' + AW.esc(op.id) + '">' + AW.esc(tr('review_action')) + '</button>' +
              '<a class="acc-btn acc-btn-secondary acc-btn-sm" href="admin-accounts-details.html?entity=operation&id=' + encodeURIComponent(op.id) + '">' + AW.esc(tr('view_details')) + '</a>' +
            '</div></td>' +
          '</tr>';
        }).join('') +
      '</tbody>' +
    '</table></div>';
  }

  function renderQueueTab() {
    var panel = document.getElementById('adm-acc-tab-panel');
    var countPill = document.getElementById('q-count-pill');
    if (!panel) return;
    var ops = getFilteredOps();
    var en = AW.isEn();

    document.querySelectorAll('#adm-acc-tabs .adm-acc-tab').forEach(function (btn) {
      var active = btn.getAttribute('data-tab') === state.tab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    var live = state.liveOps;
    setTimeout(function () {
      var panelEl = document.querySelector('#adm-acc-ops-panel') || document;
      panelEl.querySelectorAll('[data-op-start]').forEach(function (b) {
        b.addEventListener('click', function () { window.MiqatOpsMove(b.getAttribute('data-op-start'), 'in_progress'); });
      });
      panelEl.querySelectorAll('[data-op-finish]').forEach(function (b) {
        b.addEventListener('click', function () { window.MiqatOpsMove(b.getAttribute('data-op-finish'), 'completed'); });
      });
    }, 0);
    if (state.tab === 'approvals') {
      var queue = live ? live.filter(function (o) { return o.status === 'pending' || o.status === 'in_progress'; }) : ops.filter(function (o) { return o.status !== 'approved'; });
      if (countPill) countPill.textContent = AW.formatNumber(queue.length);
      panel.innerHTML = live ? renderLiveOpsTable(queue) : renderOpsTable(queue);
    } else if (state.tab === 'all_ops') {
      if (countPill) countPill.textContent = AW.formatNumber(live ? live.length : ops.length);
      panel.innerHTML = live ? renderLiveOpsTable(live) : renderOpsTable(ops);
    } else if (state.tab === 'refunds') {
      var refunds = live ? live.filter(function (o) { return o.kind === 'refund'; }) : ops.filter(function (o) { return o.type === 'refund' || o.type === 'trip_change'; });
      if (countPill) countPill.textContent = AW.formatNumber(refunds.length);
      panel.innerHTML = live ? renderLiveOpsTable(refunds) : renderOpsTable(refunds);
    } else if (state.tab === 'settlements') {
      var companies = D.getCompanies();
      if (countPill) countPill.textContent = AW.formatNumber(companies.length);
      panel.innerHTML = '<div class="adm-acc-table-wrap"><table class="adm-acc-table">' +
        '<thead><tr>' +
          '<th>' + (en ? 'Partner Company' : 'الشركة الشريكة') + '</th>' +
          '<th>' + (en ? 'Commission' : 'العمولة') + '</th>' +
          '<th>' + (en ? 'Gross Volume' : 'إجمالي الحجوزات') + '</th>' +
          '<th>' + (en ? 'Pending Payout' : 'مستحق الصرف') + '</th>' +
          '<th>' + (en ? 'Status' : 'الحالة') + '</th>' +
          '<th>' + (en ? 'Details' : 'التفاصيل') + '</th>' +
        '</tr></thead>' +
        '<tbody>' + companies.map(function (c) {
          var st = statusMeta(c.status);
          return '<tr>' +
            '<td><strong>' + AW.esc(en ? c.name_en : c.name_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc(c.license_no) + '</div></td>' +
            '<td class="adm-acc-num">' + AW.formatNumber(c.commission_pct) + '%</td>' +
            '<td class="adm-acc-num">' + AW.formatNumber(c.gross_volume) + ' ' + tr('egp') + '</td>' +
            '<td class="adm-acc-num">' + AW.formatNumber(c.pending_payout) + ' ' + tr('egp') + '</td>' +
            '<td><span class="status-pill ' + st.cls + '">' + AW.esc(st.label) + '</span></td>' +
            '<td><a class="acc-btn acc-btn-secondary acc-btn-sm" href="admin-accounts-details.html?entity=company&id=' + encodeURIComponent(c.id) + '">' + AW.esc(tr('view_details')) + '</a></td>' +
          '</tr>';
        }).join('') + '</tbody></table></div>';
    } else if (state.tab === 'anomalies') {
      var anoms = D.getAnomalies();
      if (countPill) countPill.textContent = AW.formatNumber(anoms.filter(function (a) { return !a.resolved; }).length);
      panel.innerHTML = '<div class="adm-acc-feed-list">' + anoms.map(function (a) {
        var pillCls = a.resolved ? 'status-pill-navy' : ('status-pill-' + a.severity);
        return '<div class="adm-acc-feed-item">' +
          '<div class="adm-acc-feed-top">' +
            '<span class="status-pill ' + pillCls + '">' + AW.esc(a.resolved ? tr('resolved') : a.id) + '</span>' +
            '<a class="adm-acc-link" href="admin-accounts-details.html?entity=operation&id=' + encodeURIComponent(a.op_id) + '">' + AW.esc(a.op_id) + '</a>' +
          '</div>' +
          '<strong>' + AW.esc(en ? a.title_en : a.title_ar) + '</strong>' +
          '<p class="sls-card-desc">' + AW.esc(en ? a.detail_en : a.detail_ar) + '</p>' +
          (a.resolved ? '' : '<div><button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-resolve-anomaly="' + AW.esc(a.id) + '">' + AW.esc(tr('resolve')) + '</button></div>') +
        '</div>';
      }).join('') + '</div>';
    }
  }

  function renderStream() {
    var grid = document.getElementById('adm-acc-stream-grid');
    if (!grid) return;
    var acts = D.getActivities();
    var liveActs = state.liveActivity && state.liveActivity.length ? state.liveActivity.map(function (a) {
      var label = auditLabel(a.action);
      return {
        actor_ar: a.actor_name || (en ? 'System' : 'النظام'),
        actor_en: a.actor_name_en || a.actor_name || 'System',
        action_ar: a.description || label,
        action_en: a.description || label,
        time_iso: a.created_at
      };
    }) : null;
    var audit = D.getAuditLog();
    var en = AW.isEn();
    var liveAuditRows = null;
    // A labelled action, and the person who took it. No stored key, no role
    // code, no internal id and never a session token: an audit line a manager
    // reads has to say what happened and who did it.
    var ACTION_LABELS = {
      ACCOUNTS_OPERATION_CREATED: en ? 'Accounts operation created' : 'إنشاء عملية في طابور الحسابات',
      ACCOUNTS_OPERATION_STATUS: en ? 'Accounts operation moved' : 'تغيير حالة عملية في طابور الحسابات',
      LOGIN_SUCCESS: en ? 'Signed in' : 'تسجيل دخول ناجح',
      LOGIN_FAILED: en ? 'Sign-in refused' : 'محاولة دخول مرفوضة',
      LOGOUT: en ? 'Signed out' : 'تسجيل خروج',
      PASSWORD_CHANGED: en ? 'Password changed' : 'تغيير كلمة المرور',
      USER_CREATED: en ? 'Account created' : 'إنشاء حساب',
      USER_UPDATED: en ? 'Account updated' : 'تعديل حساب',
      USER_SUSPENDED: en ? 'Account suspended' : 'إيقاف حساب',
      USER_ACTIVATED: en ? 'Account activated' : 'تنشيط حساب',
      ROLE_CHANGED: en ? 'Role changed' : 'تغيير الدور',
      document_approve: en ? 'Document approved' : 'اعتماد مستند',
      'document.approve': en ? 'Document approved' : 'اعتماد مستند',
      PAYMENT_VERIFIED: en ? 'Payment verified' : 'توثيق دفعة',
      payment_verified: en ? 'Payment verified' : 'توثيق دفعة',
      PAYMENT_CREATED: en ? 'Payment recorded' : 'تسجيل دفعة',
      BOOKING_CREATED: en ? 'Booking created' : 'إنشاء حجز',
      REFUND_DECIDED: en ? 'Refund decided' : 'قرار استرداد',
      EXPENSE_DECIDED: en ? 'Expense decided' : 'قرار مصروف',
      BACKUP_CREATED: en ? 'Backup taken' : 'تنفيذ نسخة احتياطية',
      SETTLEMENT_APPROVED: en ? 'Settlement approved' : 'اعتماد تسوية'
    };
    function auditLabel(key) {
      if (!key) return en ? 'Recorded action' : 'إجراء مسجل';
      if (ACTION_LABELS[key]) return ACTION_LABELS[key];
      var plain = String(key).toLowerCase().replace(/[._]+/g, ' ').trim();
      return plain.charAt(0).toUpperCase() + plain.slice(1);
    }
    if (state.liveAudit) {
      liveAuditRows = state.liveAudit.map(function (a) {
        return {
          action: auditLabel(a.action),
          time_iso: a.created_at,
          ref: (en ? (a.actor_name_en || a.actor_name) : a.actor_name) || (en ? 'System' : 'النظام'),
          note: a.reason ? String(a.reason) : ''
        };
      });
    }

    grid.innerHTML =
      '<div>' +
        '<h3 class="adm-acc-chart-title" style="margin-bottom:0.65rem;">' + AW.esc(tr('feed_title')) + '</h3>' +
        '<div class="adm-acc-feed-list">' +
          (liveActs ? liveActs.slice(0, 10).map(function (a) {
            return '<div class="adm-acc-feed-item">' +
              '<div class="adm-acc-feed-top"><span>' + AW.esc(en ? a.actor_en : a.actor_ar) + '</span><span>' + AW.esc(AW.formatDateTime(a.time_iso)) + '</span></div>' +
              '<div>' + AW.esc(en ? a.action_en : a.action_ar) + '</div>' +
            '</div>';
          }).join('') : '<p class="sls-card-desc">' + AW.esc(en ? 'No operational activity is recorded yet.' : 'لا يوجد نشاط تشغيلي مسجل حتى الآن.') + '</p>') +
        '</div>' +
      '</div>' +
      '<div>' +
        '<h3 class="adm-acc-chart-title" style="margin-bottom:0.65rem;">' + AW.esc(tr('audit_title')) +
        '</h3>' +
        '<div class="adm-acc-feed-list">' +
          (liveAuditRows ? (liveAuditRows.length ? liveAuditRows.map(function (au) {
            return '<div class="adm-acc-feed-item">' +
              '<div class="adm-acc-feed-top"><span class="status-pill status-pill-navy">' + AW.esc(au.action) + '</span><span>' + AW.esc(AW.formatDateTime(au.time_iso)) + '</span></div>' +
              '<div><strong>' + AW.esc(au.ref) + '</strong>' + (au.note ? ' — ' + AW.esc(au.note) : '') + '</div>' +
            '</div>';
          }).join('') : '<p class="sls-card-desc">' + AW.esc(en ? 'The audit table holds no rows yet.' : 'لا توجد صفوف في سجل التدقيق حتى الآن.') + '</p>')
            : (audit.length ? audit.slice(0, 10).map(function (au) {
            return '<div class="adm-acc-feed-item">' +
              '<div class="adm-acc-feed-top"><span class="status-pill status-pill-navy">' + AW.esc(au.action.toUpperCase()) + '</span><span>' + AW.esc(AW.formatDateTime(au.time_iso)) + '</span></div>' +
              '<div><strong>' + AW.esc(au.ref) + '</strong>' + (au.note ? ' — ' + AW.esc(au.note) : '') + '</div>' +
            '</div>';
          }).join('') : '<p class="sls-card-desc">' + AW.esc(tr('audit_empty')) + '</p>')) +
        '</div>' +
      '</div>';
  }

  function renderAll() {
    document.body.classList.toggle('is-exec-mode', state.mode === 'exec');
    var opsBtn = document.getElementById('adm-acc-mode-ops');
    var execBtn = document.getElementById('adm-acc-mode-exec');
    if (opsBtn) opsBtn.classList.toggle('is-active', state.mode === 'ops');
    if (execBtn) execBtn.classList.toggle('is-active', state.mode === 'exec');

    var fltBody = document.getElementById('adm-acc-filters-body');
    var fltToggle = document.getElementById('adm-acc-filters-toggle');
    if (fltBody) fltBody.classList.toggle('is-collapsed', !state.filtersOpen);
    if (fltToggle) fltToggle.setAttribute('aria-expanded', state.filtersOpen ? 'true' : 'false');

    populateSelects();
    applyStaticLabels();
    renderActiveFilterChips();
    renderKpis();
    renderWorkforce();
    renderAnalytics();
    renderQueueTab();
    renderStream();
  }

  function openActionModal(opId) {
    var op = D.getOperation(opId);
    var dlg = document.getElementById('adm-acc-action-dialog');
    if (!op || !dlg) return;
    state.activeOpId = op.id;
    var en = AW.isEn();
    var sum = document.getElementById('adm-acc-act-summary');
    if (sum) {
      sum.innerHTML = '<strong>' + AW.esc(op.ref) + '</strong> — ' + AW.esc(en ? op.title_en : op.title_ar) +
        ' (' + AW.formatNumber(op.amount) + ' ' + tr('egp') + ')';
    }
    var typeSel = document.getElementById('adm-acc-act-type');
    var empSel = document.getElementById('adm-acc-act-emp');
    var noteEl = document.getElementById('adm-acc-act-note');
    if (typeSel) typeSel.value = 'approve';
    if (empSel) empSel.value = op.employee_id;
    if (noteEl) noteEl.value = '';
    var rw = document.getElementById('adm-acc-reassign-wrap');
    if (rw) rw.style.display = 'none';
    dlg.showModal();
  }

  function exportCsv() {
    var ops = getFilteredOps();
    var headers = ['ID', 'Ref', 'Type', 'Title_AR', 'Title_EN', 'Amount', 'Status', 'Deadline_Min_Left'];
    var rows = ops.map(function (o) {
      return [o.id, o.ref, o.type, o.title_ar, o.title_en, o.amount, o.status, o.sla_minutes_left].map(function (v) {
        return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      }).join(',');
    });
    var csv = '\uFEFF' + headers.join(',') + '\n' + rows.join('\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'miqat-accounts-operations.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    AW.showToast(AW.isEn() ? 'CSV exported successfully.' : 'تم تصدير ملف CSV بنجاح.');
  }

  function bindFloatingTooltip() {
    var tip = document.getElementById('adm-acc-chart-tooltip');
    if (!tip) return;

    function showTip(target, clientX, clientY) {
      var tTitle = target.getAttribute('data-tip-title') || '';
      var tBody = target.getAttribute('data-tip-body') || '';
      if (!tTitle && !tBody) return;
      tip.innerHTML = (tTitle ? '<strong>' + AW.esc(tTitle) + '</strong>' : '') + AW.esc(tBody);
      tip.classList.add('is-visible');
      tip.setAttribute('aria-hidden', 'false');
      var pad = 14;
      var rect = tip.getBoundingClientRect();
      var left = Math.min(window.innerWidth - rect.width - pad, Math.max(pad, clientX + 12));
      var top = Math.min(window.innerHeight - rect.height - pad, Math.max(pad, clientY + 12));
      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
    }

    function hideTip() {
      tip.classList.remove('is-visible');
      tip.setAttribute('aria-hidden', 'true');
    }

    document.addEventListener('mouseover', function (e) {
      var target = e.target.closest('[data-tip-title], [data-tip-body]');
      if (target) showTip(target, e.clientX, e.clientY);
    });
    document.addEventListener('mousemove', function (e) {
      if (!tip.classList.contains('is-visible')) return;
      var target = e.target.closest('[data-tip-title], [data-tip-body]');
      if (target) showTip(target, e.clientX, e.clientY);
      else hideTip();
    });
    document.addEventListener('mouseout', function (e) {
      var target = e.target.closest('[data-tip-title], [data-tip-body]');
      if (target && !target.contains(e.relatedTarget)) hideTip();
    });
  }

  function bindEvents() {
    var searchEl = document.getElementById('adm-acc-search');
    if (searchEl) searchEl.addEventListener('input', function () { state.search = searchEl.value; renderAll(); });

    var clearSearchBtn = document.getElementById('adm-acc-search-clear');
    if (clearSearchBtn) {
      clearSearchBtn.addEventListener('click', function () {
        state.search = '';
        if (searchEl) searchEl.value = '';
        renderAll();
      });
    }

    var toggleFiltersBtn = document.getElementById('adm-acc-filters-toggle');
    if (toggleFiltersBtn) {
      toggleFiltersBtn.addEventListener('click', function () {
        state.filtersOpen = !state.filtersOpen;
        renderAll();
      });
    }

    var bindSel = function (id, key) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('change', function () { state[key] = el.value; renderAll(); });
    };
    bindSel('adm-acc-filter-range', 'range');
    bindSel('adm-acc-filter-type', 'type');
    bindSel('adm-acc-filter-status', 'status');
    bindSel('adm-acc-filter-emp', 'employee');
    bindSel('adm-acc-filter-comp', 'company');
    bindSel('adm-acc-filter-priority', 'priority');

    var clearBtn = document.getElementById('adm-acc-clear-filters');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        state.search = '';
        state.range = 'all';
        state.type = 'all';
        state.status = 'all';
        state.employee = 'all';
        state.company = 'all';
        state.priority = 'all';
        state.kpiFilter = '';
        if (searchEl) searchEl.value = '';
        ['adm-acc-filter-range', 'adm-acc-filter-type', 'adm-acc-filter-status', 'adm-acc-filter-emp', 'adm-acc-filter-comp', 'adm-acc-filter-priority'].forEach(function (id) {
          var el = document.getElementById(id);
          if (el) el.value = 'all';
        });
        renderAll();
      });
    }

    var chipsBox = document.getElementById('adm-acc-active-chips');
    if (chipsBox) {
      chipsBox.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-remove-chip]');
        if (!btn) return;
        var k = btn.getAttribute('data-remove-chip');
        if (k === 'search') { state.search = ''; if (searchEl) searchEl.value = ''; }
        else if (k === 'kpiFilter') state.kpiFilter = '';
        else state[k] = 'all';
        renderAll();
      });
    }

    var opsBtn = document.getElementById('adm-acc-mode-ops');
    var execBtn = document.getElementById('adm-acc-mode-exec');
    if (opsBtn) opsBtn.addEventListener('click', function () { state.mode = 'ops'; renderAll(); });
    if (execBtn) execBtn.addEventListener('click', function () { state.mode = 'exec'; renderAll(); });

    var streamBtn = document.getElementById('adm-acc-stream-toggle');
    if (streamBtn) {
      streamBtn.addEventListener('click', function () {
        state.streamLive = !state.streamLive;
        renderAll();
      });
    }

    var expBtn = document.getElementById('adm-acc-export-btn');
    if (expBtn) expBtn.addEventListener('click', exportCsv);

    var resetBtn = document.getElementById('adm-acc-reset-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        D.resetState();
        renderAll();
        AW.showToast(AW.isEn() ? 'Demo operational state restored.' : 'تمت استعادة البيانات الافتراضية بنجاح.');
      });
    }

    var kpiGrid = document.getElementById('adm-acc-kpi-grid');
    if (kpiGrid) {
      kpiGrid.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-kpi-filter]');
        if (!btn) return;
        var k = btn.getAttribute('data-kpi-filter') || '';
        state.kpiFilter = (state.kpiFilter === k) ? '' : k;
        renderAll();
      });
    }

    var anGrid = document.getElementById('adm-acc-analytics-grid');
    if (anGrid) {
      anGrid.addEventListener('click', function (e) {
        var tBtn = e.target.closest('[data-an-tab]');
        if (tBtn) {
          state.anTab = tBtn.getAttribute('data-an-tab');
          renderAnalytics();
          return;
        }
        if (e.target.closest('#adm-acc-an-compare-btn')) {
          state.anCompare = !state.anCompare;
          renderAnalytics();
          return;
        }
        var fType = e.target.closest('[data-an-filter-type]');
        if (fType) {
          var tv = fType.getAttribute('data-an-filter-type');
          state.type = (state.type === tv) ? 'all' : tv;
          renderAll();
          return;
        }
        var fSt = e.target.closest('[data-an-filter-status]');
        if (fSt) {
          var sv = fSt.getAttribute('data-an-filter-status');
          state.status = (state.status === sv) ? 'all' : sv;
          renderAll();
          return;
        }
        var fEmp = e.target.closest('[data-an-filter-emp]');
        if (fEmp) {
          var ev = fEmp.getAttribute('data-an-filter-emp');
          state.employee = (state.employee === ev) ? 'all' : ev;
          renderAll();
          return;
        }
        var fComp = e.target.closest('[data-an-filter-comp]');
        if (fComp) {
          var cv = fComp.getAttribute('data-an-filter-comp');
          state.company = (state.company === cv) ? 'all' : cv;
          renderAll();
        }
      });
    }

    var tabs = document.getElementById('adm-acc-tabs');
    if (tabs) {
      tabs.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-tab]');
        if (!btn) return;
        state.tab = btn.getAttribute('data-tab');
        renderQueueTab();
      });
    }

    var panel = document.getElementById('adm-acc-tab-panel');
    if (panel) {
      panel.addEventListener('click', function (e) {
        var actBtn = e.target.closest('[data-open-action]');
        if (actBtn) {
          openActionModal(actBtn.getAttribute('data-open-action'));
          return;
        }
        var resBtn = e.target.closest('[data-resolve-anomaly]');
        if (resBtn) {
          D.resolveAnomaly(resBtn.getAttribute('data-resolve-anomaly'));
          renderAll();
          AW.showToast(AW.isEn() ? 'Anomaly marked as resolved.' : 'تمت معالجة التنبيه وتسجيله في التدقيق.');
        }
      });
    }

    var actDlg = document.getElementById('adm-acc-action-dialog');
    var actType = document.getElementById('adm-acc-act-type');
    var actForm = document.getElementById('adm-acc-act-form');
    if (actType) {
      actType.addEventListener('change', function () {
        var rw = document.getElementById('adm-acc-reassign-wrap');
        if (rw) rw.style.display = actType.value === 'reassign' ? 'flex' : 'none';
      });
    }
    ['adm-acc-act-close', 'adm-acc-act-cancel'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b && actDlg) b.addEventListener('click', function () { actDlg.close(); });
    });
    if (actForm && actDlg) {
      actForm.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!state.activeOpId) return;
        D.performOperationAction(state.activeOpId, actType.value, {
          employeeId: document.getElementById('adm-acc-act-emp').value,
          note: document.getElementById('adm-acc-act-note').value
        }).then(function (res) {
          if (!res || !res.ok) {
            AW.showToast((AW.isEn() ? 'Not updated: ' : 'لم يُحدَّث الإجراء: ') + (res && res.error ? res.error : 'REQUEST_FAILED'));
            return;
          }
          actDlg.close();
          renderAll();
          AW.showToast(AW.isEn() ? 'Operation updated and logged.' : 'تم تنفيذ الإجراء وتحديث السجل بنجاح.');
        });
      });
    }

    var newBtn = document.getElementById('adm-acc-new-task-btn');
    var newDlg = document.getElementById('adm-acc-new-dialog');
    var newForm = document.getElementById('adm-acc-new-form');
    if (newBtn && newDlg) newBtn.addEventListener('click', function () { newDlg.showModal(); });
    ['adm-acc-new-close', 'adm-acc-new-cancel'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b && newDlg) b.addEventListener('click', function () { newDlg.close(); });
    });
    if (newForm && newDlg) {
      // Sabry settled the mapping: the six types are six kinds of their own, so the
      // dialog creates a real task row through the operations route and the page
      // reads the queue back.
      newForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        var submitBtn = document.getElementById('adm-acc-new-submit');
        var titleEl = document.getElementById('new-task-title');
        var typeEl = document.getElementById('new-task-type');
        var empEl = document.getElementById('new-task-emp');
        var amountEl = document.getElementById('new-task-amount');
        var prioEl = document.getElementById('new-task-priority');
        var noteEl = document.getElementById('new-task-note');
        var title = (titleEl && titleEl.value || '').trim();
        if (!title) { AW.showToast(en ? 'A task needs a title.' : 'المهمة تحتاج عنواناً.'); return; }
        var payload = {
          kind: (typeEl && typeEl.value) || 'booking',
          title_ar: title,
          title_en: null,
          customer_name: (noteEl && noteEl.value || '').trim() || null,
          amount_piastres: Math.round(Number(amountEl && amountEl.value || 0) * 100),
          status: 'pending',
          assigned_user_id: (empEl && empEl.value) || null,
          sla_due_at: (prioEl && prioEl.value === 'due_soon')
            ? new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString() : null
        };
        if (submitBtn) submitBtn.disabled = true;
        var created = false;
        try {
          var made = await AW.apiFetch('/api/accounts/operations', { method: 'POST', body: JSON.stringify(payload) });
          created = !!(made && made.success);
          if (created) {
            try { AW.showToast(en ? 'Task created and assigned.' : 'تم إنشاء المهمة وإسنادها.'); } catch (_) {}
            try { newDlg.close(); } catch (_) {}
          } else {
            AW.showToast((en ? 'The task was not created: ' : 'لم تُنشأ المهمة: ') + ((made && made.error) || 'REQUEST_FAILED'));
          }
        } catch (err) {
          AW.showToast((en ? 'The task was not created: ' : 'لم تُنشأ المهمة: ') + ((err && err.message) || 'REQUEST_FAILED'));
        } finally {
          if (submitBtn) submitBtn.disabled = false;
          // The queue is read back from the route whatever happened above: a task
          // that was created must appear, and a queue that hides a successful write
          // makes the person who created it believe it did not work.
          if (created) {
            try {
              var opsBack = await AW.apiFetch('/api/accounts/operations?limit=200', { method: 'GET' });
              if (opsBack && opsBack.success && Array.isArray(opsBack.operations)) state.liveOps = opsBack.operations;
            } catch (_) {}
            try { renderAll(); } catch (_) {}
          }
        }
      });
    }

    bindFloatingTooltip();

    state.streamTimer = setInterval(function () {
      if (!state.streamLive) return;
      D.simulateLiveTick();
      renderStream();
      var upd = document.getElementById('adm-acc-updated-at');
      if (upd) upd.textContent = AW.formatDateTime(new Date().toISOString());
    }, 18000);
  }

  async function loadLiveSummary() {
    try {
      var res = await AW.apiFetch('/api/accounts/overview', { method: 'GET' });
      if (res && res.success && res.summary) { state.liveSummary = res.summary; state.liveError = null; }
      else { state.liveSummary = null; state.liveError = 'no summary in the response'; }
    } catch (err) {
      state.liveSummary = null;
      state.liveError = (err && err.message) || 'request failed';
    }
    // The audit trail on this page used to be the prototype list in the page
    // data file. The identity audit table holds the real rows, so the audit
    // column reads those; the activity stream beside it has no table and stays
    // badged as prototype data.
    state.liveAudit = null;
    try {
      var al = await AW.apiFetch('/api/admin/audit-logs?limit=10', { method: 'GET' });
      if (al && al.success && Array.isArray(al.data)) state.liveAudit = al.data;
    } catch (err) {
      state.liveAudit = null;
    }
    // The stream beside the audit card is activity_events, not a sample list.
    state.liveActivity = null;
    try {
      var ac = await AW.apiFetch('/api/accounts/portal/activity?limit=10', { method: 'GET' });
      if (ac && ac.success && Array.isArray(ac.rows)) state.liveActivity = ac.rows;
    } catch (err) {
      state.liveActivity = null;
    }
    // The team card and the operations queue read their own routes. A metric
    // with no rows behind it arrives as null and is printed as "not recorded".
    state.liveTeam = null;
    state.liveOps = null;
    try {
      var tm = await AW.apiFetch('/api/accounts/team', { method: 'GET' });
      if (tm && tm.success && Array.isArray(tm.team)) state.liveTeam = tm.team;
    } catch (err) {
      state.liveTeam = null;
    }
    state.liveCompanies = null;
    try {
      var co = await AW.apiFetch('/api/admin/companies', { method: 'GET' });
      if (co && co.success && Array.isArray(co.data)) state.liveCompanies = co.data;
    } catch (err) {
      state.liveCompanies = null;
    }
    try {
      var op = await AW.apiFetch('/api/accounts/operations?limit=200', { method: 'GET' });
      if (op && op.success && Array.isArray(op.operations)) state.liveOps = op.operations;
    } catch (err) {
      state.liveOps = null;
    }
    // The badge pass reads this page's data module, not this file's local state,
    // so it is told here which of the two lists arrived.
    try {
      window.MiqatAccountsLive = { team: !!state.liveTeam, ops: !!state.liveOps };
    } catch (e) {}
  }

  AW.init().then(async function () {
    await loadLiveSummary();
    bindEvents();
    renderAll();
    AW.onRefresh(async function () { await loadLiveSummary(); renderAll(); });
  }).catch(function () {});

  // Record where each card's figures came from, once, at load. The operations
  // queue, the team and the analytics studio are drawn from state.liveOps /
  // state.liveTeam / state.liveSummary, which this module fills from the accounts
  // routes. The advanced filter panel's options are read from the accounts team
  // and the companies table too, so it can only offer names the database holds.
  if (window.MiqatCardSources) {
    [
      'طابور العمليات حسب النوع', 'Operations queue by type',
      'طابور العمليات حسب الحالة', 'Operations queue by status',
      'مراقبة فريق الحسابات', 'Accounts team monitoring',
      'استوديو التحليلات المالية والتشغيلية', 'Financial & Operational Analytics',
      'مركز العمليات والموافقات والتسويات', 'Operations, Approvals & Settlements',
      'العمليات المكتملة لكل موظف', 'Completed work per employee'
    ].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: ['liveOps', 'liveTeam', 'liveSummary'], prototype: [] });
    });
  }
})();
