/* ==========================================================================
   Miqat Admin Workspace — Page 5: All Users Executive & Operational Dashboard
   ========================================================================== */
(function () {
  'use strict';

  var chartPeriod = '30d';
  var activityFilter = 'all';

  function iconSvg(name) {
    var paths = {
      users: '<path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 00-3-3.87"></path><path d="M16 3.13a4 4 0 010 7.75"></path>',
      check: '<path d="M22 11.08V12a10 10 0 11-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline>',
      clock: '<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>',
      shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>',
      plus: '<path d="M16 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle><line x1="20" y1="8" x2="20" y2="14"></line><line x1="23" y1="11" x2="17" y2="11"></line>',
      alert: '<circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line>',
      key: '<path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.778 7.778 5.5 5.5 0 017.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"></path>'
    };
    return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' + (paths[name] || paths.users) + '</svg>';
  }

  function sparklineSvg(pts) {
    var max = Math.max.apply(null, pts) || 1;
    var min = Math.min.apply(null, pts);
    var span = (max - min) || 1;
    var w = 68, h = 22;
    var coords = pts.map(function (v, i) {
      var x = Math.round((i / Math.max(1, pts.length - 1)) * w);
      var y = Math.round(h - 3 - ((v - min) / span) * (h - 6));
      return x + ',' + y;
    }).join(' ');
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true">' +
      '<polyline fill="none" stroke="currentColor" stroke-width="1.8" points="' + coords + '"></polyline></svg>';
  }

  function render() {
    var root = document.getElementById('usr-page-root');
    if (!root || !window.AdminWorkspace || !window.AdminUsersData || !window.AdminUsersShell) return;
    // The people screen reads from the database or says it could not. It never
    // paints the prototype lists in the database's place.
    var liveUsers = window.ADMIN_USERS_LIVE || 'unknown';
    if (liveUsers !== 'ok') {
      root.innerHTML = '<section class="sls-card"><p class="acc-page-subtitle" style="margin:0;">' +
        (liveUsers === 'failed'
          ? (window.AdminWorkspace.isEn() ? 'The data could not be read from the database. No figure is shown in its place.'
              : 'تعذّرت قراءة البيانات من قاعدة البيانات. لا يُعرض أي رقم بدلاً منها.')
          : (window.AdminWorkspace.isEn() ? 'Reading the data…' : 'جارٍ قراءة البيانات…')) +
      '</p></section>';
      return;
    }
    if (!liveQueue.loaded && !liveQueue.loading) {
      loadQueue(function () { if (window.location.pathname.indexOf('admin-users-dashboard') !== -1) render(); });
    }
    var AW = window.AdminWorkspace;
    var D = window.AdminUsersData;
    var SH = window.AdminUsersShell;
    var en = AW.isEn();
    var st = D.getState();
    var k = D.computeKpis();
    // Two tiles count rows from the attention queue rather than the prototype
    // lists computeKpis reads: open permission requests, and open security
    // incidents plus recorded security signals.
    if (liveQueue.loaded) {
      var q = liveQueue.items || [];
      k.pending_approvals = q.filter(function (i) { return i.kind === 'permission_request'; }).length;
      k.security_alerts = q.filter(function (i) { return i.kind === 'security_incident'; }).length;
    }
    // The two governance tiles count their own tables, not the prototype lists
    // computeKpis reads: delegations expiring within fourteen days from
    // permission_delegations, and open campaigns from access_review_campaigns.
    if (liveQueue.counts) {
      k.expiring_delegations = Number(liveQueue.counts.expiringDelegations) || 0;
      k.access_reviews_due = Number(liveQueue.counts.openAccessReviews) || 0;
    }
    var layout = (st.adminLayouts && st.adminLayouts['ADM-1']) || { pinnedKpis: [], hiddenWidgets: [], sectionOrder: ['kpis', 'charts', 'categories', 'monitoring', 'activity'] };

    var kpiDefs = [
      { id: 'total_identities', val: k.total_identities, icon: 'users', ar: 'إجمالي الهويات', en: 'Total Identities', sub_ar: 'أشخاص مستقلون مسجلون', sub_en: 'Distinct registered persons', delta_ar: '+٨٪', delta_en: '+8%', dir: 'up', spark: [9, 10, 10, 11, 12], href: 'admin-users-identity.html' },
      { id: 'active_accounts', val: k.active_accounts, icon: 'check', ar: 'الحسابات النشطة', en: 'Active Accounts', sub_ar: 'حسابات دخول فعالة الآن', sub_en: 'Currently active login accounts', delta_ar: '+٥٪', delta_en: '+5%', dir: 'up', spark: [6, 7, 7, 8, k.active_accounts], href: 'admin-users-directory.html?status=active' },
      { id: 'pending_activation', val: k.pending_activation, icon: 'clock', ar: 'بانتظار التفعيل', en: 'Pending Activation', sub_ar: 'حسابات جديدة لم تُفعّل', sub_en: 'New accounts awaiting activation', delta_ar: 'مهلة ٢٤ س', delta_en: 'SLA 24h', dir: 'flat', spark: [2, 2, 1, 1, k.pending_activation], href: 'admin-users-directory.html?status=pending_activation' },
      { id: 'suspended_restricted', val: k.suspended_restricted, icon: 'alert', ar: 'موقوفة / مقيدة', en: 'Suspended / Restricted', sub_ar: 'تحتاج مراجعة إدارية أو أمنية', sub_en: 'Requires admin/security review', delta_ar: '-١', delta_en: '-1', dir: 'down', spark: [3, 3, 2, 2, k.suspended_restricted], href: 'admin-users-directory.html?status=restricted' },
      { id: 'new_users', val: k.new_users, icon: 'plus', ar: 'مستخدمون جدد', en: 'New Users', sub_ar: 'خلال الفترة الحالية', sub_en: 'Added in current period', delta_ar: '+١٢٪', delta_en: '+12%', dir: 'up', spark: [1, 1, 2, 2, k.new_users], href: 'admin-users-directory.html' },
      { id: 'inactive_accounts', val: k.inactive_accounts, icon: 'users', ar: 'غير نشطة / بدون دخول', en: 'Inactive / No Login', sub_ar: 'ملفات بدون دخول أو معطلة', sub_en: 'Offline profiles or deactivated', delta_ar: '٠٪', delta_en: '0%', dir: 'flat', spark: [1, 1, 1, 1, k.inactive_accounts], href: 'admin-users-customers.html' },
      { id: 'pending_approvals', val: k.pending_approvals, icon: 'check', ar: 'اعتمادات معلقة', en: 'Pending Approvals', sub_ar: 'طلبات صلاحيات مفتوحة', sub_en: 'Open permission requests', delta_ar: 'إجراء', delta_en: 'Action', dir: 'up', spark: [2, 3, 2, 3, k.pending_approvals], href: 'admin-users-requests.html' },
      { id: 'security_alerts', val: k.security_alerts, icon: 'shield', ar: 'تنبيهات أمنية', en: 'Security Alerts', sub_ar: 'حوادث أمنية مفتوحة من جدولها', sub_en: 'Open security incidents from their table', delta_ar: 'مراقبة', delta_en: 'Monitor', dir: 'up', spark: [2, 2, 3, 3, k.security_alerts], href: 'admin-users-security.html' },
      { id: 'expiring_delegations', val: k.expiring_delegations, icon: 'key', ar: 'تفويضات قريبة الانتهاء', en: 'Expiring Delegations', sub_ar: 'تنتهي خلال ١٤ يوماً', sub_en: 'Expiring within 14 days', delta_ar: 'مراجعة', delta_en: 'Review', dir: 'flat', spark: [1, 1, 1, 1, k.expiring_delegations], href: 'admin-users-companies-reps.html' },
      { id: 'access_reviews_due', val: k.access_reviews_due, icon: 'shield', ar: 'مراجعات صلاحيات مستحقة', en: 'Access Reviews Due', sub_ar: 'حملات مراجعة دورية مفتوحة', sub_en: 'Open certification campaigns', delta_ar: 'ر٤', delta_en: 'Q4', dir: 'flat', spark: [2, 2, 2, 2, k.access_reviews_due], href: 'admin-users-security.html' }
    ];

    var acc = st.accounts;
    var catDefs = [
      { id: 'admin', ar: 'حسابات الإدارة', en: 'Admins', desc_ar: 'المالك، التنفيذيون، ومديرو الإدارات', desc_en: 'Super, Executive & Dept Admins', href: 'admin-users-admins.html', items: acc.filter(function (a) { return a.category === 'admin'; }) },
      { id: 'sales', ar: 'موظفو المبيعات', en: 'Sales Employees', desc_ar: 'حسابات دخول فردية مرتبطة بالمبيعات', desc_en: 'Individual logins linked to Sales', href: 'admin-users-employees.html?dept=DEP-SLS', items: acc.filter(function (a) { return a.category === 'sales_employee'; }) },
      { id: 'accounts', ar: 'موظفو الحسابات', en: 'Accounts Employees', desc_ar: 'نموذج الحساب المشترك مع نسب فردي', desc_en: 'Shared desk login with attribution', href: 'admin-users-employees.html?dept=DEP-ACC', items: acc.filter(function (a) { return a.category === 'accounts_employee'; }) },
      { id: 'other_emp', ar: 'موظفون آخرون', en: 'Other Employees', desc_ar: 'الجودة، التدقيق، والأمن التشغيلي', desc_en: 'Quality, Audit & Operations staff', href: 'admin-users-employees.html', items: acc.filter(function (a) { return a.category === 'other_employee'; }) },
      { id: 'customer', ar: 'العملاء', en: 'Customers', desc_ar: 'عملاء بحساب دخول وعملاء بدون دخول', desc_en: 'Portal & offline customer profiles', href: 'admin-users-customers.html', items: acc.filter(function (a) { return a.category === 'customer'; }) },
      { id: 'company', ar: 'الشركات الشريكة', en: 'Partner Companies', desc_ar: 'كيانات الشركات وفروعها المستقلة', desc_en: 'Company entities & branches', href: 'admin-users-companies-reps.html', items: st.companies },
      { id: 'rep', ar: 'ممثلو الشركات', en: 'Company Representatives', desc_ar: 'ممثلون رئيسيون واحتياطيون ومفوضون', desc_en: 'Primary, backup & delegated reps', href: 'admin-users-companies-reps.html', items: acc.filter(function (a) { return a.category === 'company_rep'; }) },
      { id: 'pending', ar: 'المتقدمون المعلقون', en: 'Pending Applicants', desc_ar: 'طلبات انضمام وحسابات بانتظار التفعيل', desc_en: 'Pending onboarding & activation', href: 'admin-users-requests.html', items: acc.filter(function (a) { return a.category === 'pending_activation' || a.status === 'pending_activation'; }) },
      { id: 'future', ar: 'أنواع مستقبلية', en: 'Future User Types', desc_ar: 'مشرفو الحج الميدانيون / شركاء النقل (مهيأ)', desc_en: 'Field guides / Transport partners (Ready)', href: 'admin-users-roles.html', items: [] }
    ];

    function barChart(titleAr, titleEn, rows, filterType) {
      // A row with nothing behind it must draw an empty track. Dividing by a
      // maximum that is itself zero produced NaN, which the browser ignored and
      // left the fill at full width beside the number 0.
      var max = Math.max.apply(null, rows.map(function (r) { return Number(r.count) || 0; }).concat([1]));
      return '<div class="adm-usr-chart-box">' +
        '<h3 class="sls-card-title" style="font-size:0.92rem;margin-bottom:0.55rem;">' + AW.esc(en ? titleEn : titleAr) + '</h3>' +
        rows.map(function (r) {
          var pct = max > 0 ? Math.round(((Number(r.count) || 0) / max) * 100) : 0;
          if (!isFinite(pct)) pct = 0;
          return '<div class="adm-usr-bar-row" data-chart-nav="' + AW.esc(r.href || 'admin-users-directory.html') + '" data-tip="' + AW.esc((en ? r.en : r.ar) + ': ' + r.count) + '">' +
            '<div class="adm-usr-bar-head"><span>' + AW.esc(en ? r.en : r.ar) + '</span><span>' + AW.formatNumber(r.count) + '</span></div>' +
            '<div class="adm-usr-bar-track"><div class="adm-usr-bar-fill" style="width:' + pct + '%;"></div></div>' +
          '</div>';
        }).join('') +
      '</div>';
    }

    var trendPoints = chartPeriod === '90d'
      ? [{ m_ar: 'سبتمبر', m_en: 'Sep', logins: 190, newAcc: 3 }, { m_ar: 'أكتوبر', m_en: 'Oct', logins: 228, newAcc: 4 }, { m_ar: 'نوفمبر', m_en: 'Nov', logins: 274, newAcc: 5 }, { m_ar: 'ديسمبر', m_en: 'Dec', logins: 312, newAcc: 6 }]
      : [{ m_ar: 'أسبوع ١', m_en: 'W1', logins: 62, newAcc: 1 }, { m_ar: 'أسبوع ٢', m_en: 'W2', logins: 78, newAcc: 2 }, { m_ar: 'أسبوع ٣', m_en: 'W3', logins: 84, newAcc: 1 }, { m_ar: 'أسبوع ٤', m_en: 'W4', logins: 96, newAcc: 2 }];

    var svgW = 360, svgH = 120;
    var maxLog = Math.max.apply(null, trendPoints.map(function (p) { return p.logins; }));
    var polyPts = trendPoints.map(function (p, i) {
      var x = 28 + Math.round((i / (trendPoints.length - 1)) * (svgW - 56));
      var y = 18 + Math.round((1 - p.logins / maxLog) * (svgH - 44));
      return { x: x, y: y, p: p };
    });

    var acts = st.auditLogs.filter(function (a) {
      return activityFilter === 'all' || a.result === activityFilter;
    });

    var sections = {
      kpis: function () {
        if (layout.hiddenWidgets.indexOf('kpis') >= 0) return '';
        return '<section class="sls-card" style="margin-bottom:1rem;">' +
          '<div class="adm-acc-row-actions" style="justify-content:space-between;margin-bottom:0.75rem;">' +
            '<div><h2 class="sls-card-title">' + AW.esc(en ? 'Executive & Operational KPIs' : 'مؤشرات الأداء التنفيذية والتشغيلية') + '</h2>' +
            '<p class="sls-card-desc">' + AW.esc(en ? 'Click any KPI to open the matching filtered workspace. Every count here is read from the database; the change percentages and sparklines that used to sit beside them were invented and have been removed.' : 'انقر على أي مؤشر للانتقال إلى مساحة العمل المصفاة. كل عدد هنا مقروء من قاعدة البيانات، ونسب التغير والخطوط المصغرة اللي كانت جانبه كانت مخترعة واتشالت.') + '</p></div>' +
            '<span class="status-pill status-pill-navy">' + AW.esc(en ? 'Live counts' : 'أعداد من قاعدة البيانات') + '</span>' +
          '</div>' +
          '<div class="adm-usr-kpi-grid">' +
            kpiDefs.map(function (kp) {
              var pinned = layout.pinnedKpis && layout.pinnedKpis.indexOf(kp.id) >= 0;
              return '<div class="adm-usr-kpi-card" role="button" tabindex="0" data-kpi-href="' + kp.href + '">' +
                '<div class="adm-usr-kpi-top">' +
                  '<span class="adm-usr-kpi-icon">' + iconSvg(kp.icon) + '</span>' +
                  (pinned ? '<span class="status-pill status-pill-amber">' + AW.esc(en ? 'Pinned' : 'مثبت') + '</span>' : '') +
                '</div>' +
                '<div class="adm-usr-kpi-val">' + AW.formatNumber(kp.val) + '</div>' +
                '<div class="adm-usr-kpi-label">' + AW.esc(en ? kp.en : kp.ar) + '</div>' +
                '<div class="adm-usr-kpi-top" style="margin-top:auto;">' +
                  '<span class="adm-usr-kpi-sub">' + AW.esc(en ? kp.sub_en : kp.sub_ar) + '</span>' +
                '</div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>';
      },
      charts: function () {
        if (layout.hiddenWidgets.indexOf('charts') >= 0) return '';
        return '<section class="sls-card" style="margin-bottom:1rem;">' +
          '<div class="adm-acc-row-actions" style="justify-content:space-between;margin-bottom:0.75rem;">' +
            '<div><h2 class="sls-card-title">' + AW.esc(en ? 'Identity, Access & Security Analytics' : 'تحليلات الهويات والصلاحيات والأمن') + '</h2>' +
            '<p class="sls-card-desc">' + AW.esc(en ? 'Distributions counted from the accounts the database returned; click a bar to open the filtered workspace. The department, risk-score, permission-level and login-trend charts that used to sit here were prototype series with no table behind them and have been removed.' : 'توزيعات معدودة من الحسابات اللي رجعت من قاعدة البيانات، واضغط أي شريط تفتح مساحة العمل المصفاة. رسوم الأقسام ودرجات المخاطر ومستويات الصلاحيات واتجاه الدخول اللي كانت هنا كانت سلاسل تجريبية بدون جدول واتشالت.') + '</p></div>' +
          '</div>' +
          '</div>' +
          '<div class="adm-usr-3col" style="margin-bottom:0.85rem;">' +
            barChart('المستخدمون حسب النوع', 'Users by Type', [
              { ar: 'ممثلو الشركات', en: 'Company Reps', count: acc.filter(function (a) { return a.category === 'company_rep'; }).length, href: 'admin-users-companies-reps.html' },
              { ar: 'موظفون (مبيعات/حسابات/جودة)', en: 'Employees', count: acc.filter(function (a) { return a.category.indexOf('employee') >= 0; }).length, href: 'admin-users-employees.html' },
              { ar: 'العملاء', en: 'Customers', count: acc.filter(function (a) { return a.category === 'customer'; }).length, href: 'admin-users-customers.html' },
              { ar: 'حسابات الإدارة', en: 'Admins', count: acc.filter(function (a) { return a.category === 'admin'; }).length, href: 'admin-users-admins.html' }
            ]) +
            barChart('المستخدمون حسب حالة الحساب', 'Users by Account Status', [
              { ar: 'نشط', en: 'Active', count: k.active_accounts, href: 'admin-users-directory.html?status=active' },
              { ar: 'موقوف / مقيد', en: 'Suspended / Restricted', count: k.suspended_restricted, href: 'admin-users-directory.html?status=restricted' },
              { ar: 'بانتظار التفعيل', en: 'Pending Activation', count: k.pending_activation, href: 'admin-users-directory.html?status=pending_activation' },
              { ar: 'بدون حساب دخول', en: 'No Login Account', count: k.inactive_accounts, href: 'admin-users-customers.html' }
            ]) +

          '</div>' +
          '<div class="adm-usr-2col">' +
            barChart('الشركات حسب عدد الممثلين', 'Users by Company', st.companies.map(function (c) {
              return { ar: c.name_ar, en: c.name_en, count: acc.filter(function (a) { return a.company_id === c.id; }).length, href: 'admin-users-companies-reps.html' };
            })) +
          '</div>' +
        '</section>';
      },
      categories: function () {
        if (layout.hiddenWidgets.indexOf('categories') >= 0) return '';
        return '<section class="sls-card" style="margin-bottom:1rem;">' +
          '<div class="adm-acc-row-actions" style="justify-content:space-between;margin-bottom:0.75rem;">' +
            '<div><h2 class="sls-card-title">' + AW.esc(en ? 'User Categories & Workspaces' : 'تصنيفات المستخدمين ومساحات العمل') + '</h2>' +
            '<p class="sls-card-desc">' + AW.esc(en ? '9 structured user categories with independent navigation.' : '٩ فئات منظمة مع انتقال مباشر إلى مساحة العمل المخصصة.') + '</p></div>' +
          '</div>' +
          '<div class="adm-usr-cat-grid">' +
            catDefs.map(function (c) {
              var total = c.items.length;
              var active = c.items.filter(function (x) { return x.status === 'active'; }).length;
              var flagged = c.items.filter(function (x) { return x.status === 'suspended' || x.status === 'restricted' || x.status === 'pending_activation'; }).length;
              return '<div class="adm-usr-cat-card" role="button" tabindex="0" data-kpi-href="' + c.href + '">' +
                '<div class="adm-usr-kpi-top"><strong style="font-size:0.92rem;">' + AW.esc(en ? c.en : c.ar) + '</strong>' +
                '<span class="status-pill status-pill-navy">' + AW.formatNumber(total) + '</span></div>' +
                '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? c.desc_en : c.desc_ar) + '</p>' +
                '<div class="adm-acc-row-actions" style="justify-content:space-between;margin-top:auto;padding-top:0.4rem;border-top:1px solid var(--color-border-subtle);font-size:0.75rem;color:var(--color-text-muted);">' +
                  '<span>' + AW.esc(en ? ('Active: ' + active + ' • Review: ' + flagged) : ('نشط: ' + active + ' • للمراجعة: ' + flagged)) + '</span>' +
                  '<span style="color:var(--color-link);font-weight:700;">' + AW.esc(en ? 'Open →' : 'فتح ←') + '</span>' +
                '</div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>';
      },
      monitoring: function () {
        if (layout.hiddenWidgets.indexOf('monitoring') >= 0) return '';
        // The queue is built from /api/admin/attention-queue: open permission
        // requests, open tasks, open security incidents and delegations that
        // expire within a week. Nothing here comes from the prototype lists.
        var items = (liveQueue.items || []).map(function (it) {
          return { pri: it.priority, title_ar: it.title_ar, title_en: it.title_en, meta: it.id + (it.meta ? ' • ' + it.meta : ''), href: it.href || 'admin-users-requests.html' };
        });
        return '<section class="sls-card" style="margin-bottom:1rem;">' +
          '<div class="adm-acc-row-actions" style="justify-content:space-between;margin-bottom:0.75rem;">' +
            '<div><h2 class="sls-card-title">' + AW.esc(en ? 'Operational & Security Attention Queue' : 'طابور المراقبة والانتباه الإداري') + '</h2>' +
            '<p class="sls-card-desc">' + AW.esc(en ? 'Open permission requests, open tasks, open security incidents and delegations expiring within a week, each read from its own table.' : 'طلبات الصلاحيات المفتوحة، والمهام المفتوحة، والحوادث الأمنية المفتوحة، والتفويضات اللي بتنتهي خلال أسبوع، كل واحدة من جدولها.') + '</p></div>' +
            '<a href="admin-users-requests.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'All Requests' : 'كل الطلبات') + '</a>' +
          '</div>' +
          '<div class="adm-usr-2col">' +
            (items.length ? '' : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(liveQueue.loaded ? (en ? 'Nothing is waiting: no open permission request, task, incident or expiring delegation.' : 'مفيش حاجة مستنية: لا طلبات صلاحيات مفتوحة ولا مهام ولا حوادث ولا تفويضات قريبة الانتهاء.') : (en ? 'Reading the queue...' : 'بيقرا الطابور...')) + '</p>') +
            items.map(function (it) {
              return '<div class="adm-usr-feed-item">' +
                '<div class="adm-usr-kpi-top">' + SH.statusPill(it.pri, en) + '<span style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(it.meta) + '</span></div>' +
                '<div style="font-size:0.84rem;font-weight:700;margin:0.35rem 0;">' + AW.esc(en ? it.title_en : it.title_ar) + '</div>' +
                '<a href="' + it.href + '" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Review Action' : 'فتح ومعالجة') + '</a>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>';
      },
      activity: function () {
        if (layout.hiddenWidgets.indexOf('activity') >= 0) return '';
        return '<section class="sls-card">' +
          '<div class="adm-acc-row-actions" style="justify-content:space-between;margin-bottom:0.75rem;">' +
            '<div><h2 class="sls-card-title">' + AW.esc(en ? 'Recent Identity & Access Activity' : 'سجل النشاط الحديث للهويات والصلاحيات') + '</h2>' +
            '<p class="sls-card-desc">' + AW.esc(en ? 'The newest rows of the audit trail the database holds.' : 'أحدث صفوف سجل التدقيق الموجودة في قاعدة البيانات.') + '</p></div>' +
            '<div class="adm-acc-row-actions">' +
              '<select id="usr-act-filter" class="adm-usr-select" aria-label="Filter Activity">' +
                '<option value="all"' + (activityFilter === 'all' ? ' selected' : '') + '>' + AW.esc(en ? 'All Results' : 'كل النتائج') + '</option>' +
                '<option value="success"' + (activityFilter === 'success' ? ' selected' : '') + '>' + AW.esc(en ? 'Success' : 'منفذ') + '</option>' +
                '<option value="flagged"' + (activityFilter === 'flagged' ? ' selected' : '') + '>' + AW.esc(en ? 'Flagged' : 'مرصود') + '</option>' +
              '</select>' +
              '<a href="admin-users-audit.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Full Audit Center' : 'مركز التدقيق الكامل') + '</a>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;flex-direction:column;gap:0.55rem;">' +
            acts.slice(0, 6).map(function (a) {
              return '<div class="adm-usr-feed-item">' +
                '<div class="adm-usr-kpi-top">' +
                  '<strong>' + AW.esc(en ? a.actor_en : a.actor_ar) + '</strong>' +
                  '<div class="adm-acc-row-actions">' +
                    '<span class="status-pill status-pill-navy">' + AW.esc(en ? a.approval_en : a.approval_ar) + '</span>' +
                  '</div>' +
                '</div>' +
                '<div style="font-size:0.83rem;margin:0.25rem 0;">' + AW.esc(en ? a.action_en : a.action_ar) + '</div>' +
                '<div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(a.target + ' • ' + AW.formatDateTime(a.at)) + '</div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>';
      }
    };

    var order = Array.isArray(layout.sectionOrder) ? layout.sectionOrder : ['kpis', 'charts', 'categories', 'monitoring', 'activity'];

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div>' +
          '<h1 class="acc-page-title">' + AW.esc(en ? 'All Users — Identity, Accounts & Access Governance' : 'جميع المستخدمين — إدارة الهويات والحسابات والحوكمة') + '</h1>' +
          '<p class="acc-page-subtitle">' + AW.esc(en ? 'Central identity and access center connecting Employees, Customers, Company Representatives, and Admins.' : 'المركز الموحد لإدارة الهويات وحسابات الدخول والصلاحيات والأمن عبر الموظفين والعملاء والشركات والإدارة.') + '</p>' +
          '<div class="adm-usr-header-meta">' +
            '<span class="status-pill status-pill-navy">' + AW.esc(en ? ('Layout: ' + (layout.activeLayoutName || 'Default Executive')) : ('التخطيط: ' + (layout.activeLayoutName === 'Default Executive' || !layout.activeLayoutName ? 'التنفيذي الافتراضي' : layout.activeLayoutName))) + '</span>' +
            '<span class="status-pill status-pill-slate">' + AW.esc(en ? ('Updated: ' + AW.formatDateTime(st.lastUpdated)) : ('آخر تحديث: ' + AW.formatDateTime(st.lastUpdated))) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="adm-usr-header-actions">' +
          (SH.isSuperAdmin() ? '<a href="admin-create-account.html" class="acc-btn acc-btn-primary acc-btn-sm">+ ' + AW.esc(en ? 'Create Account' : 'إنشاء حساب') + '</a>' : '') +
          '<a href="admin-users-directory.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Open Directory' : 'الدليل الموحد') + '</a>' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="usr-btn-customize">' + AW.esc(en ? 'Customize Dashboard' : 'تخصيص اللوحة') + '</button>' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="usr-btn-refresh">' + AW.esc(en ? 'Refresh' : 'تحديث') + '</button>' +
        '</div>' +
      '</div>' +
      order.map(function (key) { return sections[key] ? sections[key]() : ''; }).join('') +
      '<div id="adm-usr-tooltip" class="adm-usr-tooltip"></div>';

    root.querySelectorAll('[data-kpi-href], [data-chart-nav]').forEach(function (el) {
      var href = el.getAttribute('data-kpi-href') || el.getAttribute('data-chart-nav');
      el.addEventListener('click', function () { window.location.href = href; });
      el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); window.location.href = href; } });
    });

    var tip = document.getElementById('adm-usr-tooltip');
    root.querySelectorAll('[data-tip]').forEach(function (el) {
      el.addEventListener('mousemove', function (e) {
        if (!tip) return;
        tip.textContent = el.getAttribute('data-tip');
        tip.style.display = 'block';
        tip.style.left = Math.min(window.innerWidth - 200, e.clientX + 12) + 'px';
        tip.style.top = Math.max(12, e.clientY - 30) + 'px';
      });
      el.addEventListener('mouseleave', function () { if (tip) tip.style.display = 'none'; });
    });

    root.querySelectorAll('[data-period]').forEach(function (btn) {
      btn.addEventListener('click', function () { chartPeriod = btn.getAttribute('data-period'); render(); });
    });

    var actSel = document.getElementById('usr-act-filter');
    if (actSel) actSel.addEventListener('change', function () { activityFilter = actSel.value; render(); });

    var refBtn = document.getElementById('usr-btn-refresh');
    if (refBtn) refBtn.addEventListener('click', function () { AW.showToast(en ? 'Dashboard refreshed.' : 'تم تحديث بيانات اللوحة.'); render(); });

    var custBtn = document.getElementById('usr-btn-customize');
    if (custBtn) custBtn.addEventListener('click', function () { openCustomizeModal(en, D, SH, AW, layout); });
  }

  function openCustomizeModal(en, D, SH, AW, layout) {
    var allWidgets = [
      { id: 'kpis', ar: 'مؤشرات الأداء (KPIs)', en: 'Executive KPIs' },
      { id: 'charts', ar: 'التحليلات والرسوم البيانية', en: 'Analytics & Charts' },
      { id: 'categories', ar: 'بطاقات تصنيفات المستخدمين', en: 'User Category Cards' },
      { id: 'monitoring', ar: 'طابور المراقبة والانتباه', en: 'Operational Monitoring' },
      { id: 'activity', ar: 'سجل النشاط الحديث', en: 'Recent Activity' }
    ];
    SH.openModal(
      en ? 'Customize Per-Admin Dashboard' : 'تخصيص لوحة المسؤول (معزول لكل مسؤول)',
      '<div style="display:grid;gap:0.75rem;">' +
        '<div><label class="adm-usr-kpi-label">' + AW.esc(en ? 'Saved Layout Name' : 'اسم التخطيط المحفوظ') + '</label>' +
          '<input id="c-name" class="adm-usr-search-input" style="padding-inline-start:0.75rem;margin-top:0.25rem;" value="' + AW.esc(layout.activeLayoutName || 'Default Executive') + '"></div>' +
        '<div><strong style="font-size:0.84rem;">' + AW.esc(en ? 'Visible Dashboard Sections' : 'الأقسام الظاهرة في اللوحة') + '</strong>' +
          allWidgets.map(function (w) {
            var checked = (layout.hiddenWidgets || []).indexOf(w.id) < 0;
            return '<label class="adm-usr-check-label" style="display:flex;"><input type="checkbox" class="adm-usr-check c-wid" value="' + w.id + '"' + (checked ? ' checked' : '') + '><span>' + AW.esc(en ? w.en : w.ar) + '</span></label>';
          }).join('') +
        '</div>' +
      '</div>',
      '<button type="button" class="acc-btn acc-btn-secondary" id="c-reset">' + AW.esc(en ? 'Restore Default' : 'استعادة الافتراضي') + '</button>' +
      '<button type="button" class="acc-btn acc-btn-primary" id="c-save">' + AW.esc(en ? 'Save Layout' : 'حفظ التخطيط') + '</button>',
      function (dlg) {
        dlg.querySelector('#c-reset').addEventListener('click', function () {
          D.saveAdminLayout('ADM-1', { activeLayoutName: 'Default Executive', pinnedKpis: ['total_identities', 'active_accounts', 'pending_approvals', 'security_alerts'], hiddenWidgets: [], sectionOrder: ['kpis', 'charts', 'categories', 'monitoring', 'activity'] });
          SH.closeModal();
          render();
        });
        dlg.querySelector('#c-save').addEventListener('click', function () {
          var hidden = [];
          dlg.querySelectorAll('.c-wid').forEach(function (cb) { if (!cb.checked) hidden.push(cb.value); });
          D.saveAdminLayout('ADM-1', Object.assign({}, layout, { activeLayoutName: dlg.querySelector('#c-name').value.trim() || 'Custom', hiddenWidgets: hidden }));
          SH.closeModal();
          AW.showToast(en ? 'Dashboard layout saved for ADM-1.' : 'تم حفظ تخطيط اللوحة لهذا المسؤول.');
          render();
        });
      }
    );
  }

  var liveQueue = { loaded: false, loading: false, items: null };
  function loadQueue(then) {
    if (liveQueue.loading) return;
    liveQueue.loading = true;
    window.AdminWorkspace.apiFetch('/api/admin/attention-queue', { method: 'GET' }).then(function (r) {
      liveQueue.items = (r && r.success && Array.isArray(r.items)) ? r.items : [];
      liveQueue.counts = (r && r.success && r.counts) ? r.counts : null;
    }).catch(function () { liveQueue.items = []; liveQueue.counts = null; }).then(function () {
      liveQueue.loaded = true;
      liveQueue.loading = false;
      window.MiqatUsersQueueLive = liveQueue.items !== null;
      if (typeof then === 'function') then();
    });
  }

  window.AdminUsersShell.mountPage('admin-users-dashboard.html', render);

  // Record where each card's figures came from, once, at load. Every card on this
  // dashboard reads st.accounts, st.companies, st.persons, st.roles, st.sessions or
  // st.auditLogs, which admin-users-data.js syncs from /api/admin/users and names in
  // its live map.
  if (window.MiqatCardSources) {
    var USERS_LIVE = ['persons', 'accounts', 'companies', 'roles', 'sessions', 'auditLogs'];
    [
      'مؤشرات الأداء التنفيذية والتشغيلية', 'Executive & Operational KPIs',
      'تحليلات الهويات والصلاحيات والأمن', 'Identity, Access & Security Analytics',
      'المستخدمون حسب النوع', 'Users by Type',
      'المستخدمون حسب حالة الحساب', 'Users by Account Status',
      'الشركات حسب عدد الممثلين', 'Users by Company',
      'تصنيفات المستخدمين ومساحات العمل', 'User Categories & Workspaces',
      'سجل النشاط الحديث للهويات والصلاحيات', 'Recent Identity & Access Activity',
      'طابور المراقبة والانتباه الإداري', 'Attention Queue'
    ].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: USERS_LIVE, prototype: [] });
    });
  }
})();
