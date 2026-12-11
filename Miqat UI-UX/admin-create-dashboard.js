/* ==========================================================================
   Miqat Admin Workspace — Page 8: Account Creation Dashboard
   Interactive KPIs, 4 Account-Type Entry Cards, Synchronized Analytics & Filters
   ========================================================================== */
(function () {
  'use strict';

  var filters = {
    q: '',
    type: 'all',
    status: 'all',
    department: 'all',
    company: 'all',
    activation: 'all',
    sensitivity: 'all',
    dateFrom: '',
    dateTo: ''
  };
  var activeKpiKey = 'all';
  var sortKey = 'created_at';
  var sortDir = 'desc';

  function activeFilterCount() {
    var n = 0;
    if (filters.q) n++;
    if (filters.type !== 'all') n++;
    if (filters.status !== 'all') n++;
    if (filters.department !== 'all') n++;
    if (filters.company !== 'all') n++;
    if (filters.activation !== 'all') n++;
    if (filters.sensitivity !== 'all') n++;
    if (filters.dateFrom || filters.dateTo) n++;
    return n;
  }

  function render() {
    var root = document.getElementById('crt-page-root');
    var AW = window.AdminWorkspace, D = window.AdminCreateData, SH = window.AdminCreateShell;
    if (!root || !AW || !D || !SH) return;

    var en = AW.isEn();
    var dash = D.computeDashboard(filters);
    var uSt = window.AdminUsersData ? window.AdminUsersData.getState() : { departments: [], companies: [] };
    var totalBase = Math.max(1, dash.totalAll);

    // Sort rows
    var rows = dash.rows.slice().sort(function (a, b) {
      var av = String(a[sortKey] || ''), bv = String(b[sortKey] || '');
      return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
    });

    var kpis = [
      { key: 'all', val: dash.totalFiltered, ar: 'إجمالي الحسابات', en: 'Total Accounts', subAr: 'من أصل ' + AW.formatNumber(dash.totalAll), subEn: 'of ' + dash.totalAll + ' total', pct: Math.round((dash.totalFiltered / totalBase) * 100), icon: 'users', action: function () { filters.status = 'all'; filters.type = 'all'; activeKpiKey = 'all'; render(); } },
      { key: 'active', val: dash.active, ar: 'حسابات نشطة', en: 'Active Accounts', subAr: AW.formatNumber(Math.round((dash.active / Math.max(1, dash.totalFiltered)) * 100)) + '٪ من المصفى', subEn: Math.round((dash.active / Math.max(1, dash.totalFiltered)) * 100) + '% of filtered', pct: Math.round((dash.active / Math.max(1, dash.totalFiltered)) * 100), icon: 'check', action: function () { filters.status = filters.status === 'active' ? 'all' : 'active'; activeKpiKey = filters.status === 'active' ? 'active' : 'all'; render(); } },
      { key: 'pending_review', val: dash.pendingReview, demo: true, ar: 'بانتظار المراجعة', en: 'Pending Review', subAr: 'طلبات اعتماد مفتوحة', subEn: 'Open approval requests', pct: Math.min(100, dash.pendingReview * 20), icon: 'clock', action: function () { SH.navigate('ops'); } },
      { key: 'pending_activation', val: dash.pendingActivation, ar: 'بانتظار التفعيل', en: 'Pending Activation', subAr: AW.formatNumber(dash.expiringInvitations) + ' دعوة قريبة الانتهاء', subEn: dash.expiringInvitations + ' expiring invites', pct: Math.min(100, dash.pendingActivation * 25), icon: 'mail', action: function () { filters.status = filters.status === 'pending_activation' ? 'all' : 'pending_activation'; activeKpiKey = filters.status === 'pending_activation' ? 'pending_activation' : 'all'; render(); } },
      { key: 'drafts', val: dash.draftsCount, demo: true, ar: 'مسودات محفوظة', en: 'Saved Drafts', subAr: 'قابلة للاستكمال الفوري', subEn: 'Ready to resume', pct: Math.min(100, dash.draftsCount * 25), icon: 'file', action: function () { SH.navigate('audit'); } },
      { key: 'suspended_restricted', val: dash.suspendedRestricted, ar: 'موقوفة / مقيدة', en: 'Suspended / Restricted', subAr: 'تتطلب مراجعة حوكمة', subEn: 'Needs governance review', pct: Math.round((dash.suspendedRestricted / Math.max(1, dash.totalFiltered)) * 100), icon: 'shield', action: function () { filters.status = filters.status === 'suspended_restricted' ? 'all' : 'suspended_restricted'; activeKpiKey = filters.status === 'suspended_restricted' ? 'suspended_restricted' : 'all'; render(); } }
    ];

    var typeCards = [
      { route: 'wizard_admin', count: dash.byType.admin || 0, ar: 'إنشاء حساب إداري', en: 'Admin Account', descAr: 'صلاحيات عليا، تعدد الأقسام، وسقف التفويض للمشرف العام.', descEn: 'Executive identity, multi-department scope & Super Admin delegation ceilings.', badgeAr: 'مصادقة ثنائية إلزامية', badgeEn: 'Mandatory MFA' },
      { route: 'wizard_accounts', count: dash.byType.accounts_employee || 0, ar: 'إنشاء موظف حسابات', en: 'Accounts Employee', descAr: 'راتب ثابت ومكافآت فقط (بدون عمولات مبيعات) ونطاق مالي محدد.', descEn: 'Fixed salary & bonuses only (no Sales commissions) with financial scope.', badgeAr: 'عزل عمولات المبيعات', badgeEn: 'No Sales Commission' },
      { route: 'wizard_sales', count: dash.byType.sales_employee || 0, ar: 'إنشاء موظف مبيعات', en: 'Sales Employee', descAr: 'أهداف بيعية وقواعد عمولات تاريخية بشروط الاستحقاق الثلاثة.', descEn: 'Sales targets, historical commission rules & 3 mandatory eligibility checks.', badgeAr: '٣ شروط استحقاق', badgeEn: '3 Eligibility Rules' },
      { route: 'wizard_company', count: dash.byType.company || 0, ar: 'إنشاء حساب شركة', en: 'Company Account', descAr: 'الفروع، الممثلون، التراخيص، الاتفاقيات المالية وعزل بيانات الشركة.', descEn: 'Branches, representatives, licenses, financial terms & strict data isolation.', badgeAr: 'عزل بيانات الشركات', badgeEn: 'Strict Isolation' }
    ];

    // Donut geometry
    var rDon = 44, circ = 2 * Math.PI * rDon, off = 0;
    var donData = [
      { key: 'admin', val: dash.byType.admin || 0, ar: 'إداري', en: 'Admin', color: 'var(--color-primary)' },
      { key: 'accounts_employee', val: dash.byType.accounts_employee || 0, ar: 'حسابات', en: 'Accounts', color: 'var(--color-accent)' },
      { key: 'sales_employee', val: dash.byType.sales_employee || 0, ar: 'مبيعات', en: 'Sales', color: 'var(--color-warning)' },
      { key: 'company', val: dash.byType.company || 0, ar: 'شركات', en: 'Companies', color: 'var(--color-text-muted)' }
    ];
    var donTotal = Math.max(1, donData.reduce(function (s, x) { return s + x.val; }, 0));
    var donSegs = donData.map(function (d) {
      var len = (d.val / donTotal) * circ;
      var seg = Object.assign({}, d, { len: len, off: off, pct: Math.round((d.val / donTotal) * 100) });
      off += len;
      return seg;
    });

    // The four-month creation trend, counted from the accounts the database
    // returned by their created_at month. It used to be a hard-coded series in
    // the page data file while the card sat inside a page that reports live data.
    var trendReal = (function () {
      var namesAr = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
      var namesEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      var months = [];
      for (var mi = 3; mi >= 0; mi--) {
        var d0 = new Date();
        d0.setDate(1);
        d0.setMonth(d0.getMonth() - mi);
        months.push({ y: d0.getFullYear(), m: d0.getMonth(), ar: namesAr[d0.getMonth()], en: namesEn[d0.getMonth()], admin: 0, accounts: 0, sales: 0, company: 0 });
      }
      (uSt.accounts || []).forEach(function (a) {
        var key = String(a.created_at || '').slice(0, 7);
        if (!key) return;
        var bucket = null;
        for (var i = 0; i < months.length; i++) {
          if (key === months[i].y + '-' + ('0' + (months[i].m + 1)).slice(-2)) { bucket = months[i]; break; }
        }
        if (!bucket) return;
        if (a.category === 'admin') bucket.admin++;
        else if (a.category === 'accounts_employee') bucket.accounts++;
        else if (a.category === 'sales_employee') bucket.sales++;
        else if (a.category === 'company') bucket.company++;
      });
      return months;
    })();
    var maxTrend = Math.max(4, Math.max.apply(null, trendReal.map(function (t) { return t.admin + t.accounts + t.sales + t.company; })));

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div>' +
          '<div style="font-size:0.75rem;color:var(--color-text-muted);margin-bottom:0.2rem;">' + AW.esc(en ? 'Control Center / Add Account / Dashboard' : 'مركز التحكم / إنشاء حساب / لوحة الإنشاء') + '</div>' +
          '<h1 class="acc-page-title">' + AW.esc(en ? 'Add Account — Identity & Onboarding Workspace' : 'إنشاء حساب — مساحة عمل التأسيس والحوكمة') + '</h1>' +
          '<p class="acc-page-subtitle">' + AW.esc(en ? 'Dedicated creation workflows for Admins, Accounts, Sales & Companies with Permission Builder & Page 5 sync.' : 'مسارات إنشاء مستقلة للإدارة والحسابات والمبيعات والشركات مع منشئ الصلاحيات والمزامنة المباشرة مع صفحة جميع المستخدمين.') + '</p>' +
        '</div>' +
        '<div class="adm-usr-header-actions">' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="crt-go-perm">' + AW.esc(en ? 'Permission Builder' : 'منشئ الصلاحيات') + '</button>' +
          '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="crt-go-ops">' + AW.esc(en ? 'Approvals & Invites (' + dash.pendingReview + ')' : 'الاعتمادات والدعوات (' + AW.formatNumber(dash.pendingReview) + ')') + '</button>' +
        '</div>' +
      '</div>' +

      /* B. Interactive KPI Strip (Page 7 Visual Pattern) */
      '<section class="sls-card" style="padding:0.95rem 1.1rem;" aria-label="' + AW.esc(en ? 'Account Creation KPIs' : 'مؤشرات إنشاء الحسابات') + '"><div class="adm-acc-kpi-grid">' +
        kpis.map(function (k) {
          var actCls = activeKpiKey === k.key ? ' is-filtered' : '';
          return '<button type="button" class="adm-acc-kpi-card' + actCls + '" data-crt-kpi="' + k.key + '" data-tip-title="' + AW.esc(en ? k.en : k.ar) + '" data-tip-body="' + AW.esc(en ? k.subEn : k.subAr) + '">' +
            '<div class="adm-acc-kpi-head">' +
              '<span class="adm-acc-kpi-label">' + AW.esc(en ? k.en : k.ar) +
                (k.demo ? '<span class="adm-demo-badge" title="' + AW.esc(en ? 'This count comes from the prototype approvals and drafts lists, not the database.' : 'هذا العدد من قوائم الاعتمادات والمسودات التجريبية، وليس من قاعدة البيانات.') + '">' + AW.esc(en ? 'Demo data' : 'بيانات تجريبية') + '</span>' : '') + '</span>' +
              '<span class="adm-crt-kpi-icon">' + kpiSvg(k.icon) + '</span>' +
            '</div>' +
            '<div class="adm-acc-kpi-value">' + AW.formatNumber(k.val) + '</div>' +
            '<div class="adm-acc-kpi-spark"><div class="adm-acc-kpi-spark-fill" style="width:' + k.pct + '%;"></div></div>' +
            '<div class="adm-acc-kpi-foot"><span class="adm-acc-kpi-sub">' + AW.esc(en ? k.subEn : k.subAr) + '</span></div>' +
          '</button>';
        }).join('') +
      '</div></section>' +

      /* F. 4 Dedicated Account-Type Entry Cards */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
          '<div><h2 class="sls-card-title">' + AW.esc(en ? 'Select Account Type to Create' : 'اختر نوع الحساب لبدء مسار الإنشاء المستقل') + '</h2>' +
          '<p class="sls-card-subtitle">' + AW.esc(en ? 'Each account type opens its own specialized multi-step wizard and business rules.' : 'كل فئة حساب تفتح معالج إنشاء مستقل بحقولها وقواعد عملها الخاصة.') + '</p></div>' +
          '<span class="status-pill status-pill-navy">' + AW.esc(en ? 'Super Admin Authorized' : 'مصرح للمشرف العام فقط') + '</span>' +
        '</div>' +
        '<div class="adm-crt-type-grid">' +
          typeCards.map(function (tc) {
            return '<button type="button" class="adm-crt-type-card" data-crt-launch="' + tc.route + '">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">' +
                '<strong style="font-size:0.95rem;color:var(--color-text);">' + AW.esc(en ? tc.en : tc.ar) + '</strong>' +
                '<span class="status-pill status-pill-gold">' + AW.formatNumber(tc.count) + '</span>' +
              '</div>' +
              '<p style="margin:0;font-size:0.78rem;line-height:1.5;color:var(--color-text-muted);">' + AW.esc(en ? tc.descEn : tc.descAr) + '</p>' +
              '<div style="display:flex;justify-content:space-between;align-items:center;padding-top:0.35rem;border-top:1px solid var(--color-border-subtle);font-size:0.74rem;font-weight:700;color:var(--color-accent);">' +
                '<span>' + AW.esc(en ? tc.badgeEn : tc.badgeAr) + '</span>' +
                '<span>' + AW.esc(en ? 'Start →' : 'ابدأ ←') + '</span>' +
              '</div>' +
            '</button>';
          }).join('') +
        '</div>' +
      '</section>' +

      /* C. Synchronized Distribution Analytics */
      '<section class="adm-crt-analytics-grid">' +
        '<div class="sls-card" style="display:grid;gap:0.65rem;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;"><h2 class="sls-card-title">' + AW.esc(en ? 'Accounts by Type' : 'توزيع الحسابات حسب النوع') +
          '<span class="adm-live-badge" title="' + AW.esc(en ? 'Counted from the accounts the database returned.' : 'معدود من الحسابات التي رجعتها قاعدة البيانات.') + '">' + AW.esc(en ? 'Live data' : 'بيانات حقيقية') + '</span></h2><span style="font-size:0.74rem;color:var(--color-text-muted);">' + AW.esc(en ? 'Click to filter' : 'انقر للتصفية') + '</span></div>' +
          '<div class="adm-acc-donut-layout">' +
            '<svg width="112" height="112" viewBox="0 0 112 112" role="img" aria-label="Account Distribution">' +
              '<circle cx="56" cy="56" r="' + rDon + '" fill="none" stroke="var(--color-surface-secondary)" stroke-width="14"></circle>' +
              donSegs.map(function (s) {
                if (!s.val) return '';
                return '<circle cx="56" cy="56" r="' + rDon + '" fill="none" stroke="' + s.color + '" stroke-width="14" stroke-dasharray="' + s.len.toFixed(1) + ' ' + circ.toFixed(1) + '" stroke-dashoffset="-' + s.off.toFixed(1) + '" transform="rotate(-90 56 56)"></circle>';
              }).join('') +
              '<text x="56" y="54" text-anchor="middle" font-size="15" font-weight="800" fill="var(--color-text)">' + AW.formatNumber(dash.totalFiltered) + '</text>' +
              '<text x="56" y="70" text-anchor="middle" font-size="9" fill="var(--color-text-muted)">' + AW.esc(en ? 'Accounts' : 'حساب') + '</text>' +
            '</svg>' +
            '<div class="adm-acc-donut-legend">' +
              donSegs.map(function (s) {
                return '<button type="button" class="adm-acc-legend-item" data-crt-dtype="' + s.key + '"><span><i class="adm-acc-legend-dot" style="background:' + s.color + '"></i>' + AW.esc(en ? s.en : s.ar) + '</span><strong>' + AW.formatNumber(s.val) + ' (' + AW.formatNumber(s.pct) + '%)</strong></button>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="sls-card" style="display:grid;gap:0.65rem;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Activation & Governance Status' : 'تقدم التفعيل وحالة الحوكمة') +
            '<span class="adm-live-badge" title="' + AW.esc(en ? 'The activation counts are read from the accounts the database returned.' : 'أعداد التفعيل مقروءة من الحسابات التي رجعتها قاعدة البيانات.') + '">' + AW.esc(en ? 'Live data' : 'بيانات حقيقية') + '</span></h2>' +
          [
            { ar: 'نشط ومفعّل', en: 'Active & Activated', v: dash.active, col: 'var(--color-primary)' },
            { ar: 'بانتظار التفعيل', en: 'Pending Activation', v: dash.pendingActivation, col: 'var(--color-accent)' },
            // The review queue is the prototype approvals list, so its count is
            // labelled demo on the row itself rather than passing as real.
            { ar: 'بانتظار المراجعة', en: 'Pending Review', v: dash.pendingReview, col: 'var(--color-warning)', demo: true },
            { ar: 'موقوف / مقيد', en: 'Suspended / Restricted', v: dash.suspendedRestricted, col: 'var(--color-text-muted)' }
          ].map(function (bar) {
            var p = Math.round((bar.v / Math.max(1, dash.totalFiltered)) * 100);
            return '<div style="display:grid;gap:0.25rem;">' +
              '<div style="display:flex;justify-content:space-between;font-size:0.78rem;"><span>' + AW.esc(en ? bar.en : bar.ar) +
                (bar.demo ? '<span class="adm-demo-badge" title="' + AW.esc(en ? 'This count comes from the prototype approvals list, not the database.' : 'هذا العدد من قائمة الموافقات التجريبية وليس من قاعدة البيانات.') + '">' + AW.esc(en ? 'Demo data' : 'بيانات تجريبية') + '</span>' : '') +
              '</span><strong>' + AW.formatNumber(bar.v) + ' (' + AW.formatNumber(p) + '%)</strong></div>' +
              '<div style="height:6px;border-radius:99px;background:var(--color-surface-secondary);overflow:hidden;"><div style="height:100%;width:' + Math.min(100, p) + '%;background:' + bar.col + ';"></div></div>' +
            '</div>';
          }).join('') +
        '</div>' +

        '<div class="sls-card" style="display:grid;gap:0.55rem;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;"><h2 class="sls-card-title">' + AW.esc(en ? 'Account Creation Trend' : 'اتجاه إنشاء الحسابات') +
            '<span class="adm-live-badge" title="' + AW.esc(en ? 'Counted from the accounts the database returned, grouped by their created_at month.' : 'معدود من الحسابات التي رجعتها قاعدة البيانات، مجمّعة على شهر الإنشاء.') + '">' + AW.esc(en ? 'Live data' : 'بيانات حقيقية') + '</span></h2><span style="font-size:0.74rem;color:var(--color-text-muted);">' + AW.esc(en ? 'Last 4 Months' : 'آخر ٤ أشهر') + '</span></div>' +
          '<svg viewBox="0 0 320 120" style="width:100%;height:auto;" role="img" aria-label="Account Creation Trend">' +
            '<line x1="28" y1="96" x2="306" y2="96" stroke="var(--color-border)"></line>' +
            '<text x="24" y="22" text-anchor="end" font-size="8.5" fill="var(--color-text-muted)">' + AW.formatNumber(maxTrend) + '</text>' +
            '<text x="24" y="96" text-anchor="end" font-size="8.5" fill="var(--color-text-muted)">' + AW.formatNumber(0) + '</text>' +
            trendReal.map(function (t, i) {
              var tot = t.admin + t.accounts + t.sales + t.company;
              var h = Math.max(8, Math.round((tot / maxTrend) * 74));
              var x = 52 + i * 68;
              return '<g><rect x="' + x + '" y="' + (96 - h) + '" width="26" height="' + h + '" rx="4" fill="var(--color-primary)"><title>' + AW.esc((en ? t.en : t.ar) + ': ' + tot) + '</title></rect>' +
                '<text x="' + (x + 13) + '" y="' + (91 - h) + '" text-anchor="middle" font-size="9" font-weight="700" fill="var(--color-text)">' + AW.formatNumber(tot) + '</text>' +
                '<text x="' + (x + 13) + '" y="112" text-anchor="middle" font-size="9.5" fill="var(--color-text-muted)">' + AW.esc(en ? t.en : t.ar) + '</text></g>';
            }).join('') +
          '</svg>' +
        '</div>' +
      '</section>' +

      /* Global Search & Multi-Dimension Filters */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
          '<div style="display:flex;align-items:center;gap:0.5rem;"><h2 class="sls-card-title">' + AW.esc(en ? 'Search & Filter Accounts' : 'البحث والتصفية الشاملة للحسابات') + '</h2>' +
          '<span class="status-pill status-pill-gold">' + AW.esc((en ? 'Active Filters: ' : 'فلاتر نشطة: ') + AW.formatNumber(activeFilterCount())) + '</span></div>' +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="crt-flt-reset">' + AW.esc(en ? 'Clear All Filters' : 'مسح جميع الفلاتر') + '</button>' +
        '</div>' +
        '<div class="adm-crt-filter-grid">' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="crt-f-q">' + AW.esc(en ? 'Search' : 'بحث نصي') + '</label>' + SH.renderSearchInput('crt-f-q', filters.q, en ? 'Name, email, phone, ID...' : 'الاسم، البريد، الهاتف، المعرف...') + '</div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="crt-f-type">' + AW.esc(en ? 'Account Type' : 'نوع الحساب') + '</label><select id="crt-f-type" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All Types' : 'كل الأنواع') + '</option><option value="admin"' + (filters.type === 'admin' ? ' selected' : '') + '>' + AW.esc(en ? 'Admin' : 'إداري') + '</option><option value="accounts_employee"' + (filters.type === 'accounts_employee' ? ' selected' : '') + '>' + AW.esc(en ? 'Accounts Employee' : 'موظف حسابات') + '</option><option value="sales_employee"' + (filters.type === 'sales_employee' ? ' selected' : '') + '>' + AW.esc(en ? 'Sales Employee' : 'موظف مبيعات') + '</option><option value="company"' + (filters.type === 'company' ? ' selected' : '') + '>' + AW.esc(en ? 'Company' : 'شركة') + '</option></select></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="crt-f-status">' + AW.esc(en ? 'Status' : 'الحالة') + '</label><select id="crt-f-status" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All Statuses' : 'كل الحالات') + '</option><option value="active"' + (filters.status === 'active' ? ' selected' : '') + '>' + AW.esc(en ? 'Active' : 'نشط') + '</option><option value="pending_activation"' + (filters.status === 'pending_activation' ? ' selected' : '') + '>' + AW.esc(en ? 'Pending Activation' : 'بانتظار التفعيل') + '</option><option value="suspended_restricted"' + (filters.status === 'suspended_restricted' ? ' selected' : '') + '>' + AW.esc(en ? 'Suspended / Restricted' : 'معلق / مقيد') + '</option></select></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="crt-f-dept">' + AW.esc(en ? 'Department' : 'القسم') + '</label><select id="crt-f-dept" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All Departments' : 'كل الأقسام') + '</option>' + (uSt.departments || []).map(function (d) { return '<option value="' + d.id + '"' + (filters.department === d.id ? ' selected' : '') + '>' + AW.esc(en ? d.name_en : d.name_ar) + '</option>'; }).join('') + '</select></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="crt-f-comp">' + AW.esc(en ? 'Company' : 'الشركة') + '</label><select id="crt-f-comp" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All Companies' : 'كل الشركات') + '</option>' + (uSt.companies || []).map(function (c) { return '<option value="' + c.id + '"' + (filters.company === c.id ? ' selected' : '') + '>' + AW.esc(en ? c.name_en : c.name_ar) + '</option>'; }).join('') + '</select></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="crt-f-act">' + AW.esc(en ? 'Activation' : 'حالة التفعيل') + '</label><select id="crt-f-act" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All' : 'الكل') + '</option><option value="activated"' + (filters.activation === 'activated' ? ' selected' : '') + '>' + AW.esc(en ? 'Activated' : 'مفعّل') + '</option><option value="pending"' + (filters.activation === 'pending' ? ' selected' : '') + '>' + AW.esc(en ? 'Pending' : 'بانتظار التفعيل') + '</option></select></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="crt-f-sens">' + AW.esc(en ? 'Sensitivity' : 'حساسية الصلاحيات') + '</label><select id="crt-f-sens" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All' : 'الكل') + '</option><option value="high"' + (filters.sensitivity === 'high' ? ' selected' : '') + '>' + AW.esc(en ? 'High Sensitivity' : 'حساسية عالية') + '</option><option value="standard"' + (filters.sensitivity === 'standard' ? ' selected' : '') + '>' + AW.esc(en ? 'Standard' : 'قياسي') + '</option></select></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="crt-f-from">' + AW.esc(en ? 'Created From' : 'تاريخ الإنشاء من') + '</label><input id="crt-f-from" type="date" class="adm-usr-input" value="' + AW.esc(filters.dateFrom) + '"></div>' +
        '</div>' +
      '</section>' +

      /* D & E: Recent Account Activity Table + Pending Actions & Drafts */
      '<div class="adm-crt-2col-split">' +
        '<section class="sls-card" style="display:grid;gap:0.85rem;align-content:start;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
            '<div><h2 class="sls-card-title">' + AW.esc(en ? 'Recent Accounts & Onboarding Register (' + rows.length + ')' : 'سجل الحسابات الحديثة (' + AW.formatNumber(rows.length) + ')') + '</h2>' +
            '<p class="sls-card-subtitle">' + AW.esc(en ? 'Synchronized with Page 5 Directory. Click View to inspect identity and MFA state.' : 'متزامن مع دليل صفحة ٥. اضغط عرض لمعاينة تفاصيل الهوية والمصادقة.') + '</p></div>' +
            '<a href="admin-users-directory.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Open Page 5 Directory' : 'فتح الدليل في صفحة ٥') + '</a>' +
          '</div>' +
          (rows.length === 0
            ? '<div class="adm-crt-inner-card" style="text-align:center;color:var(--color-text-muted);">' + AW.esc(en ? 'No accounts match the selected filters.' : 'لا توجد حسابات مطابقة للفلاتر المحددة.') + '</div>'
            : '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
                '<th><button type="button" class="adm-crt-sort-btn" data-crt-sort="name_ar">' + AW.esc(en ? 'Account' : 'الحساب') + ' ⇅</button></th>' +
                '<th>' + AW.esc(en ? 'Type' : 'النوع') + '</th>' +
                '<th>' + AW.esc(en ? 'Role' : 'الدور') + '</th>' +
                '<th><button type="button" class="adm-crt-sort-btn" data-crt-sort="created_at">' + AW.esc(en ? 'Created' : 'الإنشاء') + ' ⇅</button></th>' +
                '<th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th>' +
                '<th>' + AW.esc(en ? 'Inspect' : 'معاينة') + '</th>' +
              '</tr></thead><tbody>' +
                rows.slice(0, 8).map(function (r) {
                  return '<tr>' +
                    '<td><strong>' + AW.esc(en ? r.name_en : r.name_ar) + '</strong><div style="font-size:0.72rem;color:var(--color-text-muted);font-variant-numeric:tabular-nums;">' + AW.esc(r.id) + '</div></td>' +
                    '<td style="white-space:nowrap;">' + AW.esc(SH.typeLabel(r.type, en)) + '</td>' +
                    '<td>' + AW.esc(en ? r.role_en : r.role_ar) + '</td>' +
                    '<td style="white-space:nowrap;font-variant-numeric:tabular-nums;">' + AW.esc(AW.formatDate(r.created_at)) + '</td>' +
                    '<td style="white-space:nowrap;">' + SH.statusPill(r.status, en) + '</td>' +
                    '<td><button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-crt-inspect="' + AW.esc(r.id) + '">' + AW.esc(en ? 'View' : 'عرض') + '</button></td>' +
                  '</tr>';
                }).join('') +
              '</tbody></table></div>') +
        '</section>' +

        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;"><h2 class="sls-card-title">' + AW.esc(en ? 'Pending Actions, Alerts & Drafts' : 'الإجراءات المعلقة والمسودات') + '</h2><button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="crt-view-all-ops">' + AW.esc(en ? 'Manage All' : 'إدارة الكل') + '</button></div>' +
          dash.approvals.slice(0, 2).map(function (a) {
            return '<div class="adm-crt-inner-card" style="display:grid;gap:0.35rem;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;"><strong>' + AW.esc(en ? a.name_en : a.name_ar) + '</strong>' + SH.statusPill(a.status, en) + '</div>' +
              '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(en ? a.reason_en : a.reason_ar) + '</div>' +
            '</div>';
          }).join('') +
          '<div style="font-size:0.78rem;font-weight:700;color:var(--color-text-muted);padding-top:0.25rem;">' + AW.esc(en ? 'Saved Drafts (' + dash.drafts.length + ')' : 'المسودات المحفوظة (' + AW.formatNumber(dash.drafts.length) + ')') + '</div>' +
          dash.drafts.slice(0, 2).map(function (d) {
            return '<div class="adm-crt-inner-card" style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">' +
              '<div><strong style="font-size:0.82rem;">' + AW.esc(en ? d.title_en : d.title_ar) + '</strong><div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(AW.formatDate(d.updated_at)) + '</div></div>' +
              '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-crt-resume="' + AW.esc(d.id) + '" data-crt-rtype="' + AW.esc(d.type) + '">' + AW.esc(en ? 'Resume' : 'استكمال') + '</button>' +
            '</div>';
          }).join('') +
        '</section>' +
      '</div>';

    // Bind events
    document.getElementById('crt-go-perm').addEventListener('click', function () { SH.navigate('permissions'); });
    document.getElementById('crt-go-ops').addEventListener('click', function () { SH.navigate('ops'); });
    document.getElementById('crt-view-all-ops').addEventListener('click', function () { SH.navigate('ops'); });

    root.querySelectorAll('[data-crt-kpi]').forEach(function (btn) {
      var kObj = kpis.find(function (x) { return x.key === btn.getAttribute('data-crt-kpi'); });
      if (kObj) btn.addEventListener('click', kObj.action);
    });
    root.querySelectorAll('[data-crt-launch]').forEach(function (btn) {
      btn.addEventListener('click', function () { SH.navigate(btn.getAttribute('data-crt-launch')); });
    });
    root.querySelectorAll('[data-crt-dtype]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = btn.getAttribute('data-crt-dtype');
        filters.type = filters.type === t ? 'all' : t;
        render();
      });
    });

    function bindSel(id, key) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('change', function () { filters[key] = el.value; render(); });
    }
    var qEl = document.getElementById('crt-f-q');
    if (qEl) qEl.addEventListener('input', function () { filters.q = qEl.value; render(); });
    bindSel('crt-f-type', 'type');
    bindSel('crt-f-status', 'status');
    bindSel('crt-f-dept', 'department');
    bindSel('crt-f-comp', 'company');
    bindSel('crt-f-act', 'activation');
    bindSel('crt-f-sens', 'sensitivity');
    bindSel('crt-f-from', 'dateFrom');

    document.getElementById('crt-flt-reset').addEventListener('click', function () {
      filters = { q: '', type: 'all', status: 'all', department: 'all', company: 'all', activation: 'all', sensitivity: 'all', dateFrom: '', dateTo: '' };
      activeKpiKey = 'all';
      render();
    });

    root.querySelectorAll('[data-crt-sort]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var k = btn.getAttribute('data-crt-sort');
        sortDir = (sortKey === k && sortDir === 'desc') ? 'asc' : 'desc';
        sortKey = k;
        render();
      });
    });

    root.querySelectorAll('[data-crt-resume]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = btn.getAttribute('data-crt-rtype');
        var rMap = { admin: 'wizard_admin', accounts_employee: 'wizard_accounts', sales_employee: 'wizard_sales', company: 'wizard_company' };
        SH.navigate(rMap[t] || 'wizard_sales', { draftId: btn.getAttribute('data-crt-resume') });
      });
    });

    root.querySelectorAll('[data-crt-inspect]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var acc = rows.find(function (r) { return r.id === btn.getAttribute('data-crt-inspect'); });
        if (!acc) return;
        SH.openModal(en ? acc.name_en : acc.name_ar,
          '<div style="display:grid;gap:0.55rem;font-size:0.84rem;">' +
            '<div><strong>' + AW.esc(en ? 'Account ID: ' : 'معرف الحساب: ') + '</strong>' + AW.esc(acc.id) + '</div>' +
            '<div><strong>' + AW.esc(en ? 'Type: ' : 'النوع: ') + '</strong>' + AW.esc(SH.typeLabel(acc.type, en)) + '</div>' +
            '<div><strong>' + AW.esc(en ? 'Role: ' : 'الدور: ') + '</strong>' + AW.esc(en ? acc.role_en : acc.role_ar) + '</div>' +
            '<div><strong>' + AW.esc(en ? 'Department: ' : 'القسم: ') + '</strong>' + AW.esc(en ? acc.department_en : acc.department_ar) + '</div>' +
            '<div><strong>' + AW.esc(en ? 'Email / Phone: ' : 'البريد / الهاتف: ') + '</strong>' + AW.esc((acc.email || '-') + ' • ' + (acc.phone || '-')) + '</div>' +
            '<div><strong>' + AW.esc(en ? 'MFA: ' : 'المصادقة الثنائية: ') + '</strong>' + AW.esc(acc.mfa ? (en ? 'Enabled' : 'مفعلة') : (en ? 'Optional' : 'اختيارية')) + '</div>' +
            '<div><strong>' + AW.esc(en ? 'Status: ' : 'الحالة: ') + '</strong>' + SH.statusPill(acc.status, en) + '</div>' +
          '</div>',
          '<button type="button" class="acc-btn acc-btn-secondary" id="crt-m-close">' + AW.esc(en ? 'Close' : 'إغلاق') + '</button>',
          function (dlg) { dlg.querySelector('#crt-m-close').addEventListener('click', SH.closeModal); }
        );
      });
    });
  }

  function kpiSvg(name) {
    var icons = {
      users: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 00-3-3.87"></path></svg>',
      check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>',
      clock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>',
      mail: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>',
      file: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>',
      shield: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>'
    };
    return icons[name] || icons.users;
  }

  window.AdminCreateShell.register('dashboard', render);

  // The account register and its search panel read the accounts that
  // admin-users-data.js syncs from /api/admin/users (its live map names accounts).
  if (window.MiqatCardSources) {
    ['البحث والتصفية الشاملة للحسابات', 'Search & Filter Accounts',
     'سجل الحسابات الحديثة', 'Recent Accounts & Onboarding Register'].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: ['accounts'], prototype: [] });
    });
  }
})();
