/* ==========================================================================
   Miqat Admin Workspace — Page 3: Shared Sales Sub-Navigation & Shell Helper
   ========================================================================== */
(function () {
  'use strict';

  var ROUTES = [
    { href: 'admin-sales-dashboard.html', ar: 'لوحة المبيعات الرئيسية', en: 'Sales Dashboard' },
    { href: 'admin-sales-command.html', ar: 'مركز قيادة المبيعات', en: 'Command Center' },
    { href: 'admin-sales-customers.html', ar: 'العملاء والمتابعات والمكالمات', en: 'Customers & Follow-ups' },
    { href: 'admin-sales-employees.html', ar: 'إدارة الموظفين والفرق', en: 'Employees & Teams' },
    { href: 'admin-sales-onboarding.html', ar: 'إضافة موظف مبيعات', en: 'Create Sales Employee' },
    { href: 'admin-sales-analytics.html', ar: 'التحليلات والتصنيفات', en: 'Analytics & Rankings' },
    { href: 'admin-sales-compensation.html', ar: 'الأهداف والعمولات والحوافز', en: 'Targets & Commissions' },
    { href: 'admin-sales-workflows.html', ar: 'دورة حياة الموظف والطلبات', en: 'Lifecycle & Requests' },
    { href: 'admin-sales-governance.html', ar: 'الحوكمة والتدقيق والإعدادات', en: 'Governance & Config' }
  ];

  function renderSubnav(activeHref) {
    var host = document.getElementById('adm-sls-subnav');
    if (!host || !window.AdminWorkspace) return;
    var AW = window.AdminWorkspace;
    var en = AW.isEn();
    host.innerHTML = ROUTES.map(function (r) {
      var isCurrent = r.href === activeHref;
      return '<a href="' + r.href + '" class="adm-sec-link' + (isCurrent ? ' is-active' : '') + '"' + (isCurrent ? ' aria-current="page"' : '') + '>' +
        AW.esc(en ? r.en : r.ar) +
      '</a>';
    }).join('');
  }

  function statusPill(status, en) {
    var map = {
      active: { ar: 'نشط', en: 'Active', cls: 'status-pill-navy' },
      approved: { ar: 'معتمد', en: 'Approved', cls: 'status-pill-navy' },
      resolved: { ar: 'محلولة', en: 'Resolved', cls: 'status-pill-navy' },
      valid: { ar: 'ساري', en: 'Valid', cls: 'status-pill-navy' },
      completed: { ar: 'مكتملة', en: 'Completed', cls: 'status-pill-navy' },
      answered: { ar: 'مكالمة مجابة', en: 'Answered', cls: 'status-pill-navy' },
      contract_completed: { ar: 'عقد مكتمل', en: 'Contract Completed', cls: 'status-pill-navy' },
      booked: { ar: 'تم الحجز', en: 'Booked', cls: 'status-pill-blue' },
      contacted: { ar: 'تم التواصل', en: 'Contacted', cls: 'status-pill-blue' },
      follow_up: { ar: 'قيد المتابعة', en: 'Follow-up', cls: 'status-pill-blue' },
      new: { ar: 'عميل جديد', en: 'New', cls: 'status-pill-blue' },
      not_contacted: { ar: 'لم يُتصل به', en: 'Not Contacted', cls: 'status-pill-amber' },
      due: { ar: 'مستحقة', en: 'Due', cls: 'status-pill-blue' },
      overdue: { ar: 'متأخرة', en: 'Overdue', cls: 'status-pill-amber' },
      rescheduled: { ar: 'مؤجلة', en: 'Rescheduled', cls: 'status-pill-slate' },
      cancelled: { ar: 'ملغاة', en: 'Cancelled', cls: 'status-pill-slate' },
      no_answer: { ar: 'لم يرد', en: 'No Answer', cls: 'status-pill-amber' },
      missed: { ar: 'فائتة', en: 'Missed', cls: 'status-pill-amber' },
      idle: { ar: 'خامل', en: 'Idle', cls: 'status-pill-amber' },
      on_break: { ar: 'في استراحة', en: 'On Break', cls: 'status-pill-amber' },
      on_leave: { ar: 'في إجازة', en: 'On Leave', cls: 'status-pill-blue' },
      not_started: { ar: 'لم يبدأ', en: 'Not Started', cls: 'status-pill-slate' },
      offline: { ar: 'غير متصل', en: 'Offline', cls: 'status-pill-slate' },
      suspended: { ar: 'موقوف', en: 'Suspended', cls: 'status-pill-amber' },
      locked: { ar: 'مقيد', en: 'Locked', cls: 'status-pill-amber' },
      pending: { ar: 'معلق', en: 'Pending', cls: 'status-pill-blue' },
      review: { ar: 'قيد المراجعة', en: 'In Review', cls: 'status-pill-blue' },
      preliminary: { ar: 'مبدئي', en: 'Preliminary', cls: 'status-pill-slate' },
      objection: { ar: 'اعتراض', en: 'Objection', cls: 'status-pill-amber' },
      paid: { ar: 'مصروفة', en: 'Paid', cls: 'status-pill-navy' },
      reversed: { ar: 'معكوسة', en: 'Reversed', cls: 'status-pill-amber' },
      escalated: { ar: 'مُصعّد', en: 'Escalated', cls: 'status-pill-amber' },
      critical: { ar: 'حرج', en: 'Critical', cls: 'status-pill-amber' },
      high: { ar: 'عالي', en: 'High', cls: 'status-pill-amber' },
      medium: { ar: 'متوسط', en: 'Medium', cls: 'status-pill-blue' },
      expiring_soon: { ar: 'قارب الانتهاء', en: 'Expiring Soon', cls: 'status-pill-amber' },
      expired: { ar: 'منتهي', en: 'Expired', cls: 'status-pill-amber' },
      in_progress: { ar: 'قيد التنفيذ', en: 'In Progress', cls: 'status-pill-blue' },
      verification: { ar: 'قيد التحقق', en: 'Verification', cls: 'status-pill-blue' },
      active_hold: { ar: 'إيقاف نشط', en: 'Active Hold', cls: 'status-pill-amber' },
      rejected: { ar: 'مرفوض', en: 'Rejected', cls: 'status-pill-amber' },
      // The commission ladder, one word per state the accruals table can hold.
      pending_booking_completion: { ar: 'بانتظار إكمال الحجز', en: 'Awaiting booking completion', cls: 'status-pill-slate' },
      pending_miqat_commission: { ar: 'بانتظار عمولة ميقات', en: 'Awaiting Miqat commission', cls: 'status-pill-slate' },
      pending_company_transfer: { ar: 'بانتظار تحويل الشركة', en: 'Awaiting company transfer', cls: 'status-pill-blue' },
      eligible: { ar: 'مستحقة', en: 'Eligible', cls: 'status-pill-blue' },
      awaiting_approval: { ar: 'بانتظار الاعتماد', en: 'Awaiting approval', cls: 'status-pill-amber' }
    };
    // An unknown key is never printed raw on an Arabic page.
    var m = map[status] || { ar: 'حالة غير معروفة', en: 'Unknown status', cls: 'status-pill-slate' };
    return '<span class="status-pill ' + m.cls + '">' + window.AdminWorkspace.esc(en ? m.en : m.ar) + '</span>';
  }

  window.AdminSalesShell = {
    ROUTES: ROUTES,
    renderSubnav: renderSubnav,
    statusPill: statusPill
  };
})();
