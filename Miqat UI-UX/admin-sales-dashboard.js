/* ==========================================================================
   Miqat Admin Workspace — Page 3: Complete Hybrid Sales Dashboard
   ========================================================================== */
(function () {
  'use strict';

  var AW = window.AdminWorkspace;
  var D = window.AdminSalesData;
  var SH = window.AdminSalesShell;
  if (!AW || !D || !SH) return;

  var ui = {
    search: '',
    team: 'all',
    status: 'all',
    sortKey: 'sales_volume',
    showCustPanel: false
  };

  // The lists on this page come from the API, but the install plants the first
  // employee and the first customers, so a card says which it is showing.
  function rowsBadge(seededInfo, whatAr, whatEn) {
    var en = AW.isEn();
    if (!seededInfo || !seededInfo.total) {
      return '<span class="adm-live-badge" title="' + AW.esc(en ? 'Read from the database; the table is empty.' : 'مقروء من قاعدة البيانات، والجدول فاضي.') + '">' + (en ? 'Live data' : 'بيانات حقيقية') + '</span>';
    }
    if (seededInfo.seeded >= seededInfo.total) {
      return '<span class="adm-demo-badge" title="' + AW.esc((en ? 'All ' : 'كل الـ') + seededInfo.total + ' ' + (en ? whatEn : whatAr) + (en ? ' rows were planted by the install as demo rows.' : ' صف زرعهم التنصيب كصفوف تجريبية.')) + '">' + (en ? 'Demo rows in the database' : 'صفوف تجريبية في قاعدة البيانات') + '</span>';
    }
    if (seededInfo.seeded > 0) {
      return '<span class="adm-demo-badge" title="' + AW.esc(seededInfo.seeded + (en ? ' of ' : ' من ') + seededInfo.total + (en ? ' rows are install demo rows.' : ' صف صفوف تجريبية من التنصيب.')) + '">' + (en ? 'Mixed: demo and real rows' : 'مختلط: صفوف تجريبية وحقيقية') + '</span>';
    }
    return '<span class="adm-live-badge" title="' + AW.esc(en ? 'Read from the database.' : 'مقروء من قاعدة البيانات.') + '">' + (en ? 'Live data' : 'بيانات حقيقية') + '</span>';
  }

  function render() {
    var root = document.getElementById('sls-page-root');
    if (!root) return;
    var en = AW.isEn();
    var st = D.getState();
    var emps = D.getEmployees();
    var teams = D.getTeams();
    var cases = D.getCases();
    var customers = D.getCustomers ? D.getCustomers() : [];
    var calls = D.getCalls ? D.getCalls() : [];
    var followups = D.getFollowups ? D.getFollowups() : [];
    var alerts12h = D.getNoContactAlerts ? D.getNoContactAlerts(12) : [];
    var funnel = D.getFunnelStats ? D.getFunnelStats() : [];
    var compContrib = D.getCompanyContribution ? D.getCompanyContribution() : [];

    var activeLayout = st.savedLayouts.find(function (l) { return l.id === st.activeLayout; }) || st.savedLayouts[1];
    var hidden = (activeLayout && activeLayout.hiddenWidgets) || [];

    document.title = en ? 'Sales Management | Miqat Control Center' : 'إدارة المبيعات | مركز تحكم ميقات';
    SH.renderSubnav('admin-sales-dashboard.html');

    var activeEmps = emps.filter(function (e) { return e.status === 'active'; }).length;
    var onLeave = emps.filter(function (e) { return e.status === 'on_leave'; }).length;
    var inactive = emps.filter(function (e) { return e.employment_status === 'suspended' || e.status === 'offline'; }).length;
    var newEmps = emps.filter(function (e) { return e.is_new; }).length;
    var totalCustomers = customers.length;
    var notContactedCount = customers.filter(function (c) { return !c.last_contact_at; }).length;
    var overdueFuCount = followups.filter(function (f) { return f.status === 'overdue'; }).length;
    var dueFuCount = followups.filter(function (f) { return f.status === 'due'; }).length;
    var answeredCalls = calls.filter(function (c) { return c.status === 'answered'; }).length;
    var missedCalls = calls.filter(function (c) { return c.status !== 'answered'; }).length;
    var avgCallMin = calls.length ? Math.round(calls.reduce(function (s, c) { return s + (c.duration_sec || 0); }, 0) / calls.length / 60) : 0;
    var totalBookings = emps.reduce(function (s, e) { return s + e.bookings; }, 0);
    var totalContracts = emps.reduce(function (s, e) { return s + e.contracts; }, 0);
    var totalSales = emps.reduce(function (s, e) { return s + e.sales_volume; }, 0);
    // The monthly target in the database counts activities (contacts, bookings,
    // contracts), not pounds, so dividing sales money by it printed 157,292%.
    // The per-employee activity percentage is shown in the table, from the API.
    var openCases = cases.filter(function (c) { return c.status !== 'resolved'; }).length;

    var kpiGroups = [
      {
        title: en ? 'Workforce & Attendance' : 'القوى العاملة والحضور',
        items: [
          { label: en ? 'Total Sales Staff' : 'إجمالي موظفي المبيعات', val: AW.formatNumber(emps.length), sub: (en ? 'Active: ' : 'نشط: ') + AW.formatNumber(activeEmps) + ' • ' + (en ? 'New: ' : 'جديد: ') + AW.formatNumber(newEmps), href: 'admin-sales-employees.html' },
          { label: en ? 'Leave / Inactive' : 'إجازة / غير نشط', val: AW.formatNumber(onLeave) + ' / ' + AW.formatNumber(inactive), sub: en ? 'Backup coverage tracked' : 'التغطية البديلة مفعّلة', href: 'admin-sales-workflows.html' }
        ]
      },
      {
        title: en ? 'Customers & 12h Rule' : 'العملاء وقاعدة الـ ١٢ ساعة',
        items: [
          { label: en ? 'Assigned Customers' : 'العملاء المسندون', val: AW.formatNumber(totalCustomers), sub: (en ? 'Awaiting contact: ' : 'بانتظار التواصل: ') + AW.formatNumber(notContactedCount), href: 'admin-sales-customers.html' },
          { label: en ? '12h No-Contact Alerts' : 'تنبيهات ١٢ ساعة بلا تواصل', val: AW.formatNumber(alerts12h.length), sub: (en ? 'Overdue Follow-ups: ' : 'متابعات متأخرة: ') + AW.formatNumber(overdueFuCount), href: 'admin-sales-customers.html?tab=alerts12h' }
        ]
      },
      {
        title: en ? 'Calls & Follow-up Activity' : 'المكالمات والمتابعات',
        items: [
          { label: en ? 'Calls (Answered / Missed)' : 'المكالمات (مجابة / فائتة)', val: AW.formatNumber(answeredCalls) + ' / ' + AW.formatNumber(missedCalls), sub: (en ? 'Avg Duration: ' : 'متوسط المدة: ') + AW.formatNumber(avgCallMin) + (en ? 'm' : ' د'), href: 'admin-sales-customers.html?tab=calls' },
          { label: en ? 'Follow-ups (Due / Overdue)' : 'المتابعات (مستحقة / متأخرة)', val: AW.formatNumber(dueFuCount) + ' / ' + AW.formatNumber(overdueFuCount), sub: en ? 'Tracked per employee' : 'متابعة حسب كل موظف', href: 'admin-sales-customers.html?tab=followups' }
        ]
      },
      {
        title: en ? 'Results & Governance' : 'النتائج والحوكمة',
        items: [
          { label: en ? 'Recorded Sales Volume' : 'حجم المبيعات المسجل', val: AW.formatNumber(totalSales), sub: (en ? 'Bookings: ' : 'حجوزات: ') + AW.formatNumber(totalBookings) + ' • ' + (en ? 'Contracts: ' : 'عقود: ') + AW.formatNumber(totalContracts) + (en ? ' • target % is per employee' : ' • نسبة الهدف لكل موظف'), href: 'admin-sales-compensation.html' },
          { label: en ? 'Admin Interventions' : 'حالات تتطلب تدخل الإدارة', val: AW.formatNumber(openCases), sub: en ? 'Command Center queue' : 'طابور مركز القيادة', href: 'admin-sales-command.html' }
        ]
      }
    ];

    var statusCounts = ['active', 'idle', 'on_break', 'offline', 'not_started', 'on_leave'].map(function (sk) {
      return { key: sk, count: emps.filter(function (e) { return e.status === sk; }).length };
    });

    var filtered = emps.filter(function (e) {
      if (ui.team !== 'all' && e.team_id !== ui.team) return false;
      if (ui.status !== 'all' && e.status !== ui.status) return false;
      if (ui.search.trim()) {
        var q = ui.search.trim().toLowerCase();
        var hay = [e.id, e.name_ar, e.name_en, e.title_ar, e.title_en, e.username].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }).sort(function (a, b) {
      return (b[ui.sortKey] || 0) - (a[ui.sortKey] || 0);
    });

    var maxFunnel = Math.max.apply(null, funnel.map(function (f) { return f.count; }).concat([1]));
    var stageNames = {
      new: en ? 'New Customer' : 'عميل جديد',
      not_contacted: en ? 'Awaiting First Contact' : 'بانتظار أول تواصل',
      contacted: en ? 'Contact Established' : 'تم التواصل',
      follow_up: en ? 'Active Follow-up' : 'متابعة جارية',
      booked: en ? 'Booking Confirmed' : 'حجز مؤكد',
      contract_completed: en ? 'Completed Contract' : 'عقد مكتمل'
    };

    root.innerHTML =
      '<section class="sls-card adm-command-header">' +
        '<div class="adm-cmd-section adm-cmd-section-identity">' +
          '<div class="adm-cmd-identity">' +
            '<h1 class="adm-cmd-greeting">' + (en ? 'Sales Management Dashboard — Executive & Operational Hub' : 'لوحة إدارة المبيعات — القيادة التنفيذية والتشغيلية') + '</h1>' +
            '<p class="adm-cmd-datetime">' + (en ? 'Live monitoring of Sales teams, assigned customers, 12h no-contact alerts, calls, follow-ups, and targets. Every number below is read from the database; the cards that still hold prototype rows say so on the card.' : 'مراقبة حية لفرق المبيعات، العملاء المسندين، تنبيهات ١٢ ساعة بلا تواصل، المكالمات، المتابعات، والأهداف. كل رقم تحت مقروء من قاعدة البيانات، والكروت اللي لسه فيها صفوف تجريبية مكتوب عليها كده.') + '</p>' +
          '</div>' +
          '<div class="adm-cmd-status-group">' +
            '<a href="admin-sales-onboarding.html" class="acc-btn acc-btn-primary acc-btn-sm">' + (en ? '+ Create Sales Employee' : '+ إضافة موظف مبيعات') + '</a>' +
            '<a href="admin-sales-command.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Command Center (' + openCases + ')' : 'مركز القيادة (' + AW.formatNumber(openCases) + ')') + '</a>' +
          '</div>' +
        '</div>' +
        '<div class="adm-cmd-section adm-cmd-section-actions">' +
          '<div class="adm-acc-row-actions">' +
            '<label class="adm-acc-filter-lbl" for="sls-layout-sel">' + (en ? 'Saved View:' : 'العرض المحفوظ:') + '</label>' +
            '<select id="sls-layout-sel" class="acc-filter-select" style="width:auto;">' +
              st.savedLayouts.map(function (l) {
                return '<option value="' + AW.esc(l.id) + '"' + (l.id === st.activeLayout ? ' selected' : '') + '>' + AW.esc(en ? l.name_en : l.name_ar) + '</option>';

              }).join('') +
            '</select>' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="sls-toggle-cust">' + (en ? 'Customize Widgets' : 'تخصيص اللوحة') + '</button>' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="sls-reset-demo">' + (en ? 'Reset Demo' : 'استعادة الافتراضي') + '</button>' +
          '</div>' +
        '</div>' +
        (ui.showCustPanel ? (
          '<div class="adm-acc-filters-body">' +
            '<strong>' + (en ? 'Toggle Dashboard Widgets' : 'إظهار / إخفاء أقسام اللوحة') + '</strong>' +
            '<div class="adm-acc-row-actions">' +
              [
                { id: 'live_stream', ar: 'المراقبة الحية للموظفين', en: 'Live Employee Monitor' },
                { id: 'cmd_preview', ar: 'معاينة مركز القيادة', en: 'Command Center Preview' }
              ].map(function (w) {
                var chk = hidden.indexOf(w.id) === -1 ? ' checked' : '';
                return '<label class="adm-sls-perm-row"><input type="checkbox" data-toggle-widget="' + w.id + '"' + chk + '><span>' + AW.esc(en ? w.en : w.ar) + '</span></label>';
              }).join('') +
            '</div>' +
          '</div>'
        ) : '') +
      '</section>' +

      '<section class="sls-card adm-sls-section">' +
        '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Executive Overview' : 'الملخص التنفيذي للمبيعات') + '</h2></div></div>' +
        '<div class="adm-sls-kpi-groups">' +
          '<div class="adm-sls-2col">' +
            kpiGroups.map(function (g) {
              return '<div class="adm-sls-kpi-group">' +
                '<h3 class="adm-sls-kpi-group-title">' + AW.esc(g.title) + '</h3>' +
                '<div class="adm-sls-2col">' +
                  g.items.map(function (k) {
                    return '<a href="' + k.href + '" class="adm-acc-kpi-card" style="text-decoration:none;">' +
                      '<div class="adm-acc-kpi-head"><span class="adm-acc-kpi-label">' + AW.esc(k.label) + '</span></div>' +
                      '<div class="adm-acc-kpi-value">' + AW.esc(k.val) + '</div>' +
                      '<div class="adm-acc-kpi-sub">' + AW.esc(k.sub) + '</div>' +
                    '</a>';
                  }).join('') +
                '</div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</div>' +
      '</section>' +

      '<div class="adm-sls-2col">' +
        '<section class="sls-card adm-sls-section">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Sales Conversion Funnel' : 'قمع التحويل البيعي (Conversion Funnel)') + '</h2><p class="sls-card-desc">' + (en ? 'Progression across actual customer stages.' : 'تدرج العملاء الفعلي عبر مراحل المبيعات.') + '</p></div><a href="admin-sales-customers.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Inspect Customers' : 'فحص العملاء') + '</a></div>' +
          '<div class="adm-sls-funnel">' +
            funnel.map(function (f) {
              var pct = Math.round((f.count / maxFunnel) * 100);
              return '<div class="adm-sls-funnel-step">' +
                '<div class="adm-acc-bar-meta"><span>' + AW.esc(stageNames[f.stage] || f.stage) + '</span><span>' + AW.formatNumber(f.count) + '</span></div>' +
                '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill" style="width:' + pct + '%"></div></div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>' +
        '<section class="sls-card adm-sls-section">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? '12-Hour No-Contact Alerts & Overdue Follow-ups' : 'تنبيهات ١٢ ساعة بلا تواصل والمتابعات المتأخرة') + '</h2><p class="sls-card-desc">' + (en ? 'Based on actual recorded contact timestamps, not scheduled tasks.' : 'تُحسب من آخر تواصل فعلي مسجل وليس من مجرد جدولة متابعة.') + '</p></div><a href="admin-sales-customers.html?tab=alerts12h" class="acc-btn acc-btn-primary acc-btn-sm">' + (en ? 'Open Alerts (' + alerts12h.length + ')' : 'فتح التنبيهات (' + AW.formatNumber(alerts12h.length) + ')') + '</a></div>' +
          '<div class="adm-acc-feed-list">' +
            alerts12h.map(function (a) {
              var emp = D.getEmployee(a.customer.employee_id);
              return '<div class="adm-acc-feed-item">' +
                '<div class="adm-acc-feed-top">' + SH.statusPill('overdue', en) + '<span>' + AW.formatNumber(a.elapsed_hours) + (en ? 'h elapsed' : ' ساعة بدون تواصل') + '</span></div>' +
                '<strong>' + AW.esc(en ? a.customer.name_en : a.customer.name_ar) + '</strong>' +
                '<div class="adm-acc-kpi-sub">' + (en ? 'Assigned to: ' : 'الموظف المسؤول: ') + AW.esc(emp ? (en ? emp.name_en : emp.name_ar) : '—') + ' • ' + AW.esc(en ? a.customer.last_result_en : a.customer.last_result_ar) + '</div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>' +
      '</div>' +

      '<section class="sls-card adm-sls-section">' +
        '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Customer Assignment Overview per Employee' : 'توزيع العملاء المسندين وأداء المتابعة لكل موظف') + '</h2><p class="sls-card-desc">' + (en ? 'Direct access to each employee\'s assigned customers, calls, and overdue follow-ups.' : 'وصول مباشر لقائمة العملاء المسندين والمكالمات والمتابعات المتأخرة لكل موظف.') + '</p></div><a href="admin-sales-customers.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'All Assignments & Timelines' : 'كل العملاء والجداول الزمنية') + '</a></div>' +
        '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr>' +
          '<th>' + (en ? 'Employee' : 'الموظف') + '</th>' +
          '<th>' + (en ? 'Assigned' : 'المسندون') + '</th>' +
          '<th>' + (en ? 'Awaiting Contact' : 'بانتظار التواصل') + '</th>' +
          '<th>' + (en ? 'Overdue Follow-ups' : 'متابعات متأخرة') + '</th>' +
          '<th>' + (en ? 'Bookings / Contracts' : 'حجوزات / عقود') + '</th>' +
          '<th>' + (en ? 'Actions' : 'إجراءات') + '</th>' +
        '</tr></thead><tbody>' +
          emps.filter(function (e) { return e.employment_status === 'active'; }).map(function (e) {
            var eCusts = customers.filter(function (c) { return c.employee_id === e.id; });
            var eAwait = eCusts.filter(function (c) { return !c.last_contact_at; }).length;
            var eOverdue = followups.filter(function (f) { return f.employee_id === e.id && f.status === 'overdue'; }).length;
            return '<tr>' +
              '<td><a class="adm-acc-link" href="admin-sales-employee-360.html?id=' + e.id + '">' + AW.esc(en ? e.name_en : e.name_ar) + '</a></td>' +
              '<td class="adm-acc-num">' + AW.formatNumber(eCusts.length) + '</td>' +
              '<td class="adm-acc-num">' + AW.formatNumber(eAwait) + '</td>' +
              '<td class="adm-acc-num">' + AW.formatNumber(eOverdue) + '</td>' +
              '<td class="adm-acc-num">' + AW.formatNumber(e.bookings) + ' / ' + AW.formatNumber(e.contracts) + '</td>' +
              '<td><a class="acc-btn acc-btn-secondary acc-btn-sm" href="admin-sales-customers.html?emp=' + e.id + '">' + (en ? 'View Customers' : 'عرض العملاء') + '</a></td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>' +

      '<div class="adm-sls-2col">' +
        '<section class="sls-card adm-sls-section">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Team Performance Comparison' : 'مقارنة أداء فرق المبيعات') + '</h2></div></div>' +
          '<div class="adm-acc-bars">' +
            teams.map(function (t) {
              // Share of the sales volume the teams actually recorded, which is
              // the only comparison these two numbers can honestly make.
              var share = totalSales ? Math.round(((t.sales || 0) / totalSales) * 100) : 0;
              return '<div class="adm-acc-bar-row"><div class="adm-acc-bar-meta"><span>' + AW.esc(en ? t.name_en : t.name_ar) + ' • ' + AW.formatNumber(t.members) + (en ? ' employees' : ' موظف') + '</span><span>' + AW.formatNumber(t.sales || 0) + ' (' + AW.formatNumber(share) + (en ? '% of sales)' : '٪ من المبيعات)') + '</span></div><div class="adm-acc-bar-track"><div class="adm-acc-bar-fill" style="width:' + Math.min(100, share) + '%"></div></div></div>';
            }).join('') +
          '</div>' +
        '</section>' +
        '<section class="sls-card adm-sls-section">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Sales Contribution by Partner Company' : 'مساهمة المبيعات حسب الشركة السياحية') + rowsBadge(st.seeded && st.seeded.customers, 'عميل', 'customer') + '</h2><p class="sls-card-desc">' + (en ? 'Counted from the company name on each customer row the sales API returns.' : 'محسوبة من اسم الشركة في صفوف العملاء اللي بترجعها واجهة المبيعات.') + '</p></div></div>' +
          '<div class="adm-acc-bars">' +
            compContrib.map(function (cc) {
              return '<div class="adm-acc-bar-row"><div class="adm-acc-bar-meta"><span>' + AW.esc(en ? cc.name_en : cc.name_ar) + '</span><span>' + AW.formatNumber(cc.customers) + (en ? ' cust • ' : ' عملاء • ') + AW.formatNumber(cc.value) + '</span></div><div class="adm-acc-bar-track"><div class="adm-acc-bar-fill is-accent" style="width:' + Math.min(100, cc.customers * 28) + '%"></div></div></div>';
            }).join('') +
          '</div>' +
        '</section>' +
      '</div>' +

      (hidden.indexOf('live_stream') === -1 ? (
        '<section class="sls-card adm-sls-section">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Live Employee Monitor (Click Status to Filter)' : 'المراقبة الحية لموظفي المبيعات (اضغط للتصفية)') + rowsBadge(st.seeded && st.seeded.employees, 'موظف', 'employee') + '</h2><p class="sls-card-desc">' + (en ? 'Status of each Sales account as the sales API returns it.' : 'حالة كل حساب مبيعات زي ما واجهة المبيعات بترجعها.') + '</p></div></div>' +
          '<div class="adm-sls-status-strip">' +
            statusCounts.map(function (sc) {
              var activeCls = ui.status === sc.key ? ' is-active' : '';
              return '<button type="button" class="adm-sls-status-box' + activeCls + '" data-status-box="' + sc.key + '">' +
                SH.statusPill(sc.key, en) +
                '<strong>' + AW.formatNumber(sc.count) + '</strong>' +
              '</button>';
            }).join('') +
          '</div>' +
        '</section>'
      ) : '') +

      '<section class="sls-card adm-sls-section">' +
        '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Sales Employee Performance Table' : 'جدول أداء موظفي المبيعات التفصيلي') + '</h2></div><a href="admin-sales-employees.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Full Directory & Teams' : 'الدليل والفرق الكاملة') + '</a></div>' +
        '<div class="adm-acc-filters-body" style="margin-bottom:1rem;">' +
          '<div class="adm-acc-search-box">' +
            '<span class="adm-acc-search-icon" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg></span>' +
            '<input type="search" id="sls-dash-search" class="adm-nl-input" value="' + AW.esc(ui.search) + '" placeholder="' + (en ? 'Search employee name, ID, title, or username...' : 'ابحث باسم الموظف، الكود، المسمى، أو اسم المستخدم...') + '">' +
          '</div>' +
          '<div class="adm-acc-filter-groups" style="grid-template-columns:repeat(3,minmax(0,1fr));">' +
            '<div class="adm-acc-filter-group"><label class="adm-acc-filter-lbl" for="sls-dash-team">' + (en ? 'Team' : 'الفريق') + '</label><select id="sls-dash-team" class="acc-filter-select"><option value="all">' + (en ? 'All Teams' : 'كل الفرق') + '</option>' + teams.map(function (t) { return '<option value="' + t.id + '"' + (ui.team === t.id ? ' selected' : '') + '>' + AW.esc(en ? t.name_en : t.name_ar) + '</option>'; }).join('') + '</select></div>' +
            '<div class="adm-acc-filter-group"><label class="adm-acc-filter-lbl" for="sls-dash-sort">' + (en ? 'Sort By' : 'الترتيب حسب') + '</label><select id="sls-dash-sort" class="acc-filter-select">' +
              '<option value="sales_volume"' + (ui.sortKey === 'sales_volume' ? ' selected' : '') + '>' + (en ? 'Sales Volume' : 'حجم المبيعات') + '</option>' +
              '<option value="target_pct"' + (ui.sortKey === 'target_pct' ? ' selected' : '') + '>' + (en ? 'Target %' : 'تحقيق الهدف %') + '</option>' +
              '<option value="conversion_pct"' + (ui.sortKey === 'conversion_pct' ? ' selected' : '') + '>' + (en ? 'Conversion %' : 'معدل التحويل %') + '</option>' +
              '<option value="bookings"' + (ui.sortKey === 'bookings' ? ' selected' : '') + '>' + (en ? 'Bookings' : 'الحجوزات') + '</option>' +
            '</select></div>' +
            '<div class="adm-acc-filter-group"><label class="adm-acc-filter-lbl">&nbsp;</label><button type="button" id="sls-dash-clear" class="acc-btn acc-btn-secondary">' + (en ? 'Reset Filters' : 'إعادة تعيين الفلاتر') + '</button></div>' +
          '</div>' +
        '</div>' +
        '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr>' +
          '<th>' + (en ? 'Employee' : 'الموظف') + '</th>' +
          '<th>' + (en ? 'Status' : 'الحالة') + '</th>' +
          '<th>' + (en ? 'Team' : 'الفريق') + '</th>' +
          '<th>' + (en ? 'Calls / Bookings' : 'مكالمات / حجوزات') + '</th>' +
          '<th>' + (en ? 'Conversion' : 'التحويل') + '</th>' +
          '<th>' + (en ? 'Sales (activity target %)' : 'المبيعات (ونسبة هدف النشاط)') + '</th>' +
          '<th>' + (en ? 'Actions' : 'إجراءات') + '</th>' +
        '</tr></thead><tbody>' +
          filtered.map(function (e) {
            var team = D.getTeam(e.team_id);
            return '<tr>' +
              '<td><a class="adm-acc-link" href="admin-sales-employee-360.html?id=' + encodeURIComponent(e.id) + '">' + AW.esc(en ? e.name_en : e.name_ar) + '</a><div class="adm-acc-kpi-sub">' + AW.esc(en ? e.title_en : e.title_ar) + '</div></td>' +
              '<td>' + SH.statusPill(e.status, en) + '</td>' +
              '<td>' + AW.esc(team ? (en ? team.name_en : team.name_ar) : '—') + '</td>' +
              '<td class="adm-acc-num">' + AW.formatNumber(e.calls_count) + ' / ' + AW.formatNumber(e.bookings) + '</td>' +
              '<td class="adm-acc-num">' + AW.formatNumber(e.conversion_pct) + '%</td>' +
              '<td class="adm-acc-num">' + AW.formatNumber(e.sales_volume) + '<div style="font-size:0.72rem;color:var(--color-text-muted);">' + (en ? 'activity target ' : 'هدف النشاط ') + AW.formatNumber(e.target_pct) + '%</div></td>' +
              '<td><div class="adm-acc-row-actions">' +
                '<a class="acc-btn acc-btn-primary acc-btn-sm" href="admin-sales-employee-360.html?id=' + encodeURIComponent(e.id) + '">' + (en ? '360' : 'ملف ٣٦٠') + '</a>' +
                '<a class="acc-btn acc-btn-secondary acc-btn-sm" href="admin-sales-customers.html?emp=' + encodeURIComponent(e.id) + '">' + (en ? 'Customers' : 'العملاء') + '</a>' +
              '</div></td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>';

    var sInp = document.getElementById('sls-dash-search');
    if (sInp) sInp.addEventListener('input', function () { ui.search = sInp.value; render(); });
    var tSel = document.getElementById('sls-dash-team');
    if (tSel) tSel.addEventListener('change', function () { ui.team = tSel.value; render(); });
    var soSel = document.getElementById('sls-dash-sort');
    if (soSel) soSel.addEventListener('change', function () { ui.sortKey = soSel.value; render(); });
    var clr = document.getElementById('sls-dash-clear');
    if (clr) clr.addEventListener('click', function () { ui.search = ''; ui.team = 'all'; ui.status = 'all'; render(); });

    var laySel = document.getElementById('sls-layout-sel');
    if (laySel) laySel.addEventListener('change', function () { st.activeLayout = laySel.value; D.save(); render(); });
    var custBtn = document.getElementById('sls-toggle-cust');
    if (custBtn) custBtn.addEventListener('click', function () { ui.showCustPanel = !ui.showCustPanel; render(); });
    var rstBtn = document.getElementById('sls-reset-demo');
    if (rstBtn) rstBtn.addEventListener('click', function () { D.resetAll(); render(); AW.showToast(en ? 'Sales demo data restored.' : 'تمت استعادة بيانات المبيعات الافتراضية.'); });

    root.querySelectorAll('[data-status-box]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sk = btn.getAttribute('data-status-box');
        ui.status = (ui.status === sk) ? 'all' : sk;
        render();
      });
    });
    root.querySelectorAll('[data-toggle-widget]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        var wid = chk.getAttribute('data-toggle-widget');
        var idx = activeLayout.hiddenWidgets.indexOf(wid);
        if (chk.checked && idx !== -1) activeLayout.hiddenWidgets.splice(idx, 1);
        if (!chk.checked && idx === -1) activeLayout.hiddenWidgets.push(wid);
        D.save();
        render();
      });
    });
  }

  AW.init().then(function () {
    render();
    AW.onRefresh(render);
  }).catch(function () {});

  // Record where each card's figures came from, once, at load. customers,
  // followups, calls and employees are filled by admin-sales-data.js from
  // /api/admin/sales/overview, and the funnel and the 12-hour alerts are computed
  // from those same lists. Recorded by heading so a re-render keeps the record.
  if (window.MiqatCardSources) {
    var SALES_LIVE_LISTS = ['customers', 'followups', 'calls', 'employees', 'alerts'];
    [
      'قمع التحويل البيعي', 'Sales Conversion Funnel',
      'تنبيهات ١٢ ساعة بلا تواصل والمتابعات المتأخرة', '12-Hour No-Contact Alerts',
      'الملخص التنفيذي للمبيعات', 'Executive Overview',
      'القوى العاملة والحضور', 'Workforce & Attendance',
      'العملاء وقاعدة الـ ١٢ ساعة', 'Customers & the 12-Hour Rule',
      'المكالمات والمتابعات', 'Calls & Follow-ups',
      'النتائج والحوكمة', 'Results & Governance',
      'توزيع العملاء المسندين وأداء المتابعة لكل موظف', 'Customer Assignment Overview per Employee',
      'مقارنة أداء فرق المبيعات', 'Team Performance Comparison',
      'جدول أداء موظفي المبيعات التفصيلي', 'Sales Employee Performance Table'
    ].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: SALES_LIVE_LISTS, prototype: [] });
    });
  }
})();
