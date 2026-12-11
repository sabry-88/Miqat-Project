/* ==========================================================================
   Miqat Admin Workspace — Companies & Programs: Hybrid Executive Dashboard
   All 10 Approved Sections (A-J) + Interactive SVG Trends & Custom Tooltips
   ========================================================================== */
(function () {
  'use strict';

  var AW = window.AdminWorkspace;
  var D = window.AdminCompaniesData;
  var SH = window.AdminCompaniesShell;
  if (!AW || !D || !SH) return;

  var ui = {
    range: '30d',
    showBuilder: false
  };

  function ensureTooltip() {
    var tip = document.getElementById('adm-cmp-tooltip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'adm-cmp-tooltip';
      tip.className = 'adm-acc-chart-tooltip';
      tip.setAttribute('role', 'tooltip');
      tip.setAttribute('aria-hidden', 'true');
      document.body.appendChild(tip);
    }
    if (!window.__admCmpTipBound) {
      window.__admCmpTipBound = true;
      var show = function (target, x, y) {
        var tTitle = target.getAttribute('data-tip-title') || '';
        var tBody = target.getAttribute('data-tip-body') || '';
        if (!tTitle && !tBody) return;
        tip.innerHTML = (tTitle ? '<strong>' + AW.esc(tTitle) + '</strong>' : '') + AW.esc(tBody);
        tip.classList.add('is-visible');
        tip.setAttribute('aria-hidden', 'false');
        var r = tip.getBoundingClientRect();
        tip.style.left = Math.min(window.innerWidth - r.width - 14, Math.max(14, x + 12)) + 'px';
        tip.style.top = Math.min(window.innerHeight - r.height - 14, Math.max(14, y + 12)) + 'px';
      };
      var hide = function () {
        tip.classList.remove('is-visible');
        tip.setAttribute('aria-hidden', 'true');
      };
      document.addEventListener('mouseover', function (e) {
        var t = e.target.closest('[data-tip-title], [data-tip-body]');
        if (t) show(t, e.clientX, e.clientY);
      });
      document.addEventListener('mousemove', function (e) {
        if (!tip.classList.contains('is-visible')) return;
        var t = e.target.closest('[data-tip-title], [data-tip-body]');
        if (t) show(t, e.clientX, e.clientY);
        else hide();
      });
      document.addEventListener('mouseout', function (e) {
        var t = e.target.closest('[data-tip-title], [data-tip-body]');
        if (t && !t.contains(e.relatedTarget)) hide();
      });
    }
  }

  function bindDrawerClose() {
    var bd = document.getElementById('adm-cmp-drawer-bd');
    var cl = document.getElementById('adm-cmp-drawer-close');
    if (bd && !bd.__bound) { bd.__bound = true; bd.addEventListener('click', SH.closeDrawer); }
    if (cl && !cl.__bound) { cl.__bound = true; cl.addEventListener('click', SH.closeDrawer); }
  }

  function render() {
    var root = document.getElementById('cmp-page-root');
    if (!root) return;
    var en = AW.isEn();
    var st = D.getState();
    var ext = D.getExt ? D.getExt() : { tasks: [], trends: [] };
    var conflicts = D.detectAgreementConflicts();
    var activeLayout = st.savedLayouts.find(function (l) { return l.id === st.activeLayout; }) || st.savedLayouts[0];
    var hidden = (activeLayout && activeLayout.hiddenWidgets) || [];

    document.title = en ? 'Companies & Programs | Miqat Control Center' : 'الشركات والبرامج | مركز تحكم ميقات';
    SH.renderHybridNav('admin-companies-dashboard.html');
    bindDrawerClose();
    ensureTooltip();

    var activeCmps = st.companies.filter(function (c) { return c.status === 'active'; }).length;
    var suspendedCmps = st.companies.filter(function (c) { return c.status === 'suspended' || c.risk_level === 'high'; }).length;
    var pendingApps = st.applications.filter(function (a) { return a.stage !== 'approved' && a.stage !== 'rejected'; }).length;
    var activeContracts = st.contracts.filter(function (c) { return c.status === 'active' || c.status === 'near_renewal'; }).length;
    var renewalContracts = st.contracts.filter(function (c) { return c.status === 'near_renewal'; }).length;
    var activePrograms = st.programs.filter(function (p) { return p.status === 'active'; }).length;
    var activeTrips = st.trips.filter(function (t) { return t.status === 'active' || t.status === 'upcoming'; }).length;
    var totalCap = st.trips.reduce(function (s, t) { return s + t.total_capacity; }, 0);
    var totalRes = st.trips.reduce(function (s, t) { return s + t.reserved_seats; }, 0);
    var capPct = totalCap ? Math.round((totalRes / totalCap) * 100) : 0;
    var totalAvailSeats = st.trips.reduce(function (s, t) { return s + Math.max(0, t.total_capacity - t.reserved_seats - t.pending_seats); }, 0);
    var openCases = st.cases.filter(function (c) { return c.status !== 'resolved'; }).length;
    var highRisks = st.risks.filter(function (r) { return r.severity === 'high' && r.status !== 'closed'; }).length;

    var pendingDecisions = [];
    st.applications.filter(function (a) { return a.stage === 'pending_decision'; }).forEach(function (a) {
      pendingDecisions.push({ kind: 'app', id: a.id, title: en ? a.company_name_en : a.company_name_ar, sub: en ? 'Application Approval' : 'اعتماد طلب انضمام', href: 'admin-companies-applications.html' });
    });
    st.contracts.filter(function (c) { return c.status === 'pending_approval'; }).forEach(function (c) {
      pendingDecisions.push({ kind: 'ctr', id: c.id, title: en ? c.title_en : c.title_ar, sub: en ? 'Contract Approval' : 'اعتماد عقد', href: 'admin-companies-contracts.html' });
    });
    st.agreements.filter(function (a) { return a.status === 'pending_approval'; }).forEach(function (a) {
      pendingDecisions.push({ kind: 'agr', id: a.id, title: en ? a.title_en : a.title_ar, sub: en ? 'Financial Agreement' : 'اتفاقية مالية', href: 'admin-companies-contracts.html' });
    });
    st.programs.filter(function (p) { return p.approval_status === 'pending_approval'; }).forEach(function (p) {
      pendingDecisions.push({ kind: 'prg', id: p.id, title: en ? p.title_en : p.title_ar, sub: en ? 'Program Approval' : 'اعتماد برنامج', href: 'admin-companies-programs.html' });
    });

    var iconSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-4"></path></svg>';
    var kpis = [
      { label: en ? 'Total Companies' : 'إجمالي الشركات', val: AW.formatNumber(st.companies.length), trend: '+1 ' + (en ? 'this month' : 'هذا الشهر'), pct: 82, href: 'admin-companies-portfolio.html', tip: en ? 'Click to open Company Portfolio' : 'اضغط لفتح دليل الشركات' },
      { label: en ? 'Active Companies' : 'الشركات النشطة', val: AW.formatNumber(activeCmps), trend: Math.round((activeCmps / Math.max(1, st.companies.length)) * 100) + '% ' + (en ? 'active' : 'نشطة'), pct: Math.round((activeCmps / Math.max(1, st.companies.length)) * 100), href: 'admin-companies-portfolio.html', tip: en ? 'Operating partners' : 'الشركات المعتمدة العاملة' },
      { label: en ? 'Pending Applications' : 'طلبات الانضمام المعلقة', val: AW.formatNumber(pendingApps), trend: en ? 'Review queue' : 'قيد المراجعة', pct: 60, href: 'admin-companies-applications.html', tip: en ? 'Open Applications Management' : 'فتح مراجعة طلبات الانضمام' },
      { label: en ? 'Need Intervention' : 'تتطلب تدخل الإدارة', val: AW.formatNumber(suspendedCmps), trend: en ? 'High priority' : 'أولوية قصوى', pct: 35, href: 'admin-companies-governance.html?tab=risk', tip: en ? 'Suspended or high-risk companies' : 'شركات موقوفة أو عالية المخاطر' },
      { label: en ? 'Active Contracts' : 'العقود السارية', val: AW.formatNumber(activeContracts), trend: AW.formatNumber(renewalContracts) + (en ? ' near renewal' : ' قريب التجديد'), pct: 70, href: 'admin-companies-contracts.html', tip: en ? 'Open Contracts Register' : 'فتح سجل العقود' },
      { label: en ? 'Active Programs' : 'البرامج النشطة', val: AW.formatNumber(activePrograms), trend: AW.formatNumber(activeTrips) + (en ? ' active trips' : ' رحلات نشطة'), pct: 75, href: 'admin-companies-programs.html', tip: en ? 'Open Programs & Trips' : 'فتح البرامج والرحلات' },
      { label: en ? 'Capacity Utilization' : 'استغلال السعة التشغيلية', val: AW.formatNumber(capPct) + '%', trend: AW.formatNumber(totalAvailSeats) + (en ? ' seats left' : ' مقعد متاح'), pct: capPct, href: 'admin-companies-programs.html', tip: en ? 'Reserved vs Total Seats' : 'المقاعد المحجوزة مقابل السعة الكلية' },
      { label: en ? 'Pending Decisions' : 'قرارات بانتظار الإدارة', val: AW.formatNumber(pendingDecisions.length), trend: AW.formatNumber(openCases) + (en ? ' open cases' : ' حالات مفتوحة') + ' • ' + AW.formatNumber(highRisks) + (en ? ' risks' : ' مخاطر'), pct: 55, href: 'admin-companies-governance.html?tab=approvals', tip: en ? 'Open Central Approvals' : 'فتح مركز الموافقات' }
    ];

    var trends = ext.trends || [];
    var maxBook = Math.max.apply(null, trends.map(function (t) { return t.bookings; }).concat([1]));
    var pts = trends.map(function (t, i) {
      var x = trends.length === 1 ? 300 : Math.round((i / (trends.length - 1)) * 500) + 50;
      var y = 148 - Math.round((t.bookings / maxBook) * 105);
      return { x: x, y: y, label: en ? t.label_en : t.label_ar, bookings: t.bookings, contracts: t.contracts, quality: t.quality };
    });
    var poly = pts.map(function (p) { return p.x + ',' + p.y; }).join(' ');

    root.innerHTML =
      '<section class="sls-card adm-command-header">' +
        '<div class="adm-cmd-section adm-cmd-section-identity">' +
          '<div class="adm-cmd-identity">' +
            '<h1 class="adm-cmd-greeting">' + (en ? 'Companies & Programs Management — Command Center' : 'إدارة الشركات والبرامج — مركز القيادة التنفيذي والتشغيلي') + '</h1>' +
            '<p class="adm-cmd-datetime">' + (en ? 'Unified governance for partner companies, applications, contracts, commercial agreements, programs, trips, and risks (Simulated).' : 'حوكمة موحدة للشركات الشريكة، طلبات الانضمام، العقود، الاتفاقيات التجارية، البرامج، الرحلات، والمخاطر (بيانات محاكاة).') + '</p>' +
          '</div>' +
          '<div class="adm-cmd-status-group">' +
            '<a href="admin-companies-governance.html?tab=search" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Global Search' : 'البحث الشامل') + '</a>' +
            '<a href="admin-companies-portfolio.html" class="acc-btn acc-btn-primary acc-btn-sm">' + (en ? 'Company Portfolio' : 'دليل الشركات') + '</a>' +
          '</div>' +
        '</div>' +
        '<div class="adm-cmd-section adm-cmd-section-actions">' +
          '<div class="adm-acc-row-actions">' +
            '<select id="cmp-range-sel" class="acc-filter-select" style="width:auto;" aria-label="Date Range">' +
              '<option value="7d"' + (ui.range === '7d' ? ' selected' : '') + '>' + (en ? 'Last 7 Days' : 'آخر ٧ أيام') + '</option>' +
              '<option value="30d"' + (ui.range === '30d' ? ' selected' : '') + '>' + (en ? 'Last 30 Days' : 'آخر ٣٠ يوماً') + '</option>' +
              '<option value="90d"' + (ui.range === '90d' ? ' selected' : '') + '>' + (en ? 'Last 90 Days' : 'آخر ٩٠ يوماً') + '</option>' +
            '</select>' +
            '<select id="cmp-layout-sel" class="acc-filter-select" style="width:auto;" aria-label="Dashboard Layout">' +
              st.savedLayouts.map(function (l) { return '<option value="' + l.id + '"' + (l.id === st.activeLayout ? ' selected' : '') + '>' + AW.esc(en ? l.name_en : l.name_ar) + '</option>'; }).join('') +
            '</select>' +
            '<button type="button" id="cmp-builder-btn" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Dashboard Builder' : 'تخصيص اللوحة') + '</button>' +
            '<button type="button" id="cmp-reset-btn" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Reset Demo' : 'استعادة الافتراضي') + '</button>' +
          '</div>' +
        '</div>' +
        (ui.showBuilder ? (
          '<div class="adm-acc-filters-body">' +
            '<strong>' + (en ? 'Dashboard Builder — Per-Admin Widget Visibility' : 'منشئ اللوحة — إظهار وإخفاء الأقسام لكل مدير') + '</strong>' +
            '<div class="adm-acc-row-actions">' +
              [
                { id: 'agreements_summary', ar: 'ملخص الاتفاقيات المالية', en: 'Financial Agreements Summary' },
                { id: 'recent_activity', ar: 'سجل النشاط الحديث', en: 'Recent Activity Timeline' }
              ].map(function (w) {
                var chk = hidden.indexOf(w.id) === -1 ? ' checked' : '';
                return '<label class="adm-cmp-check-wrap"><input type="checkbox" class="adm-cmp-check" data-cmp-widget="' + w.id + '"' + chk + '><span>' + AW.esc(en ? w.en : w.ar) + '</span></label>';
              }).join('') +
            '</div>' +
          '</div>'
        ) : '') +
      '</section>' +

      /* A. Executive KPI Overview */
      '<section class="sls-card">' +
        '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'A. Executive Performance Indicators' : 'أ. مؤشرات الأداء التنفيذية للشركات والبرامج') + '</h2></div></div>' +
        '<div class="adm-cmp-4col">' +
          kpis.map(function (k) {
            return '<a href="' + k.href + '" class="adm-acc-kpi-card adm-cmp-card-hover" style="text-decoration:none;" data-tip-title="' + AW.esc(k.label) + '" data-tip-body="' + AW.esc(k.tip) + '">' +
              '<div class="adm-acc-kpi-head"><span class="adm-acc-kpi-label">' + AW.esc(k.label) + '</span><span class="adm-cmp-kpi-icon" aria-hidden="true">' + iconSvg + '</span></div>' +
              '<div class="adm-acc-kpi-value">' + AW.esc(k.val) + '</div>' +
              '<div class="adm-acc-kpi-spark"><div class="adm-acc-kpi-spark-fill" style="width:' + k.pct + '%"></div></div>' +
              '<div class="adm-acc-kpi-foot"><span class="adm-acc-kpi-trend">' + AW.esc(k.trend) + '</span></div>' +
            '</a>';
          }).join('') +
        '</div>' +
      '</section>' +

      /* Interactive Performance Trend + B. Applications Monitoring */
      '<div class="adm-sls-2col">' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Partner Bookings & Quality Trend' : 'اتجاه حجوزات وجودة الشركات الشريكة') + '</h2><p class="sls-card-desc">' + (en ? 'Hover points for exact monthly values (Simulated).' : 'مرر المؤشر على النقاط لعرض القيم الشهرية (محاكاة).') + '</p></div></div>' +
          '<svg class="adm-acc-svg-trend-wide" viewBox="0 0 600 185" role="img" aria-label="Partner Trend">' +
            '<line x1="40" y1="43" x2="560" y2="43" stroke="var(--color-border-subtle)" stroke-dasharray="3 3"></line>' +
            '<line x1="40" y1="95" x2="560" y2="95" stroke="var(--color-border-subtle)" stroke-dasharray="3 3"></line>' +
            '<line x1="40" y1="148" x2="560" y2="148" stroke="var(--color-border)"></line>' +
            '<polyline fill="none" stroke="var(--color-primary)" stroke-width="3.2" points="' + poly + '"></polyline>' +
            pts.map(function (p) {
              var tip = (en ? 'Bookings: ' : 'الحجوزات: ') + AW.formatNumber(p.bookings) + ' • ' + (en ? 'Quality: ' : 'الجودة: ') + AW.formatNumber(p.quality) + '%';
              return '<circle class="adm-acc-hover-target" cx="' + p.x + '" cy="' + p.y + '" r="6.5" fill="var(--color-accent)" stroke="var(--color-surface)" stroke-width="2" data-tip-title="' + AW.esc(p.label) + '" data-tip-body="' + AW.esc(tip) + '"></circle>' +
                '<text x="' + p.x + '" y="172" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--color-text-muted)">' + AW.esc(p.label) + '</text>';
            }).join('') +
          '</svg>' +
        '</section>' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'B. Company Applications Monitoring' : 'ب. مراقبة طلبات انضمام الشركات') + '</h2></div><a href="admin-companies-applications.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Review All' : 'مراجعة الكل') + '</a></div>' +
          '<div class="adm-acc-feed-list">' +
            st.applications.map(function (a) {
              return '<div class="adm-acc-feed-item">' +
                '<div class="adm-acc-feed-top">' + SH.statusPill(a.stage, en) + '<span>' + AW.formatNumber(a.qualification_score) + '% • ' + AW.esc(a.license_no) + '</span></div>' +
                '<strong>' + AW.esc(en ? a.company_name_en : a.company_name_ar) + '</strong>' +
                '<div class="adm-acc-kpi-sub">' + AW.esc(en ? a.notes_en : a.notes_ar) + '</div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>' +
      '</div>' +

      /* C. Contract & Renewal Monitoring + D. Programs & Trips Monitoring */
      '<div class="adm-sls-2col">' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'C. Contract & Renewal Monitoring' : 'ج. مراقبة العقود والتجديدات') + '</h2></div><a href="admin-companies-contracts.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Contracts Register' : 'سجل العقود') + '</a></div>' +
          '<div class="adm-acc-feed-list">' +
            st.contracts.map(function (c) {
              return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top">' + SH.statusPill(c.status, en) + '<span>' + AW.esc(AW.formatDate(c.end_date)) + '</span></div><strong>' + AW.esc(en ? c.title_en : c.title_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc(c.id + ' • ' + c.version) + '</div></div>';
            }).join('') +
          '</div>' +
        '</section>' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'D. Programs & Trips Capacity' : 'د. مراقبة البرامج والرحلات والسعة') + '</h2></div><a href="admin-companies-programs.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Manage Trips' : 'إدارة الرحلات') + '</a></div>' +
          '<div class="adm-acc-bars">' +
            st.trips.map(function (t) {
              var prg = st.programs.find(function (p) { return p.id === t.program_id; });
              var pct = Math.round((t.reserved_seats / t.total_capacity) * 100);
              return '<div class="adm-acc-bar-row adm-cmp-card-hover" style="padding:0.45rem;border-radius:8px;cursor:pointer;" data-inspect-trip="' + t.id + '">' +
                '<div class="adm-acc-bar-meta"><span>' + AW.esc(prg ? (en ? prg.title_en : prg.title_ar) : t.id) + ' (' + AW.esc(AW.formatDate(t.departure_date)) + ')</span><span>' + AW.formatNumber(t.reserved_seats) + '/' + AW.formatNumber(t.total_capacity) + ' (' + AW.formatNumber(pct) + '%)</span></div>' +
                '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill" style="width:' + pct + '%"></div></div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>' +
      '</div>' +

      /* E. Financial Agreements Overview */
      (hidden.indexOf('agreements_summary') === -1 ? (
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'E. Financial Agreements & Accounts Integration' : 'هـ. نظرة عامة على الاتفاقيات المالية والتكامل مع الحسابات') + '</h2><p class="sls-card-desc">' + (en ? 'Commercial visibility only — Accounts executes actual collections and settlements.' : 'رؤية إدارية وتجارية فقط — تتولى إدارة الحسابات التحصيل والتسويات الفعلية.') + '</p></div><a href="admin-companies-contracts.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Open Agreements' : 'فتح الاتفاقيات') + '</a></div>' +
          '<div class="adm-det-kv-grid">' +
            '<div class="adm-det-kv"><span>' + (en ? 'Published to Accounts' : 'اتفاقيات منشورة للحسابات') + '</span><strong>' + AW.formatNumber(D.getPublishedAccountsAgreements().length) + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'Rule Conflicts Detected' : 'تعارضات قواعد مكتشفة') + '</span><strong>' + AW.formatNumber(conflicts.length) + '</strong></div>' +
          '</div>' +
        '</section>'
      ) : '') +

      /* F. Performance & Quality + G. Cases, Risks & Intervention Queue */
      '<div class="adm-sls-2col">' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'F. Company Performance & Quality' : 'و. أداء الشركات ومؤشرات الجودة') + '</h2></div><a href="admin-companies-portfolio.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Portfolio' : 'الدليل') + '</a></div>' +
          '<ul class="adm-det-checklist">' +
            st.companies.map(function (c) {
              return '<li><a class="adm-acc-link" href="admin-company-profile.html?id=' + c.id + '">' + AW.esc(en ? c.name_en : c.name_ar) + '</a><div class="adm-acc-row-actions">' + SH.statusPill(c.status, en) + '<span class="status-pill status-pill-blue">' + AW.formatNumber(c.quality_score) + '%</span></div></li>';
            }).join('') +
          '</ul>' +
        '</section>' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'G. Cases, Risks & Intervention Queue' : 'ز. طابور الحالات والمخاطر والتدخلات') + '</h2></div><a href="admin-companies-governance.html?tab=risk" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Risk & Cases' : 'المخاطر والحالات') + '</a></div>' +
          '<div class="adm-acc-feed-list">' +
            st.risks.map(function (r) {
              return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top">' + SH.statusPill(r.severity, en) + '<span>' + AW.esc(r.company_id) + '</span></div><strong>' + AW.esc(en ? r.title_en : r.title_ar) + '</strong></div>';
            }).join('') +
            st.cases.map(function (c) {
              return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top">' + SH.statusPill(c.status, en) + '<span>' + AW.esc(c.id) + '</span></div><strong>' + AW.esc(en ? c.title_en : c.title_ar) + '</strong></div>';
            }).join('') +
          '</div>' +
        '</section>' +
      '</div>' +

      /* H. Pending Admin Decisions + I. Recent Activity */
      '<div class="adm-sls-2col">' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'H. Pending Admin Decisions' : 'ح. قرارات بانتظار اعتماد الإدارة') + '</h2></div><a href="admin-companies-governance.html?tab=approvals" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Approvals Center' : 'مركز الموافقات') + '</a></div>' +
          '<ul class="adm-det-checklist">' +
            (pendingDecisions.length ? pendingDecisions.map(function (d) {
              return '<li><div><strong>' + AW.esc(d.title) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc(d.sub) + '</div></div><a class="acc-btn acc-btn-primary acc-btn-sm" href="' + d.href + '">' + (en ? 'Review' : 'مراجعة') + '</a></li>';
            }).join('') : '<li class="sls-card-desc">' + (en ? 'No pending decisions.' : 'لا توجد قرارات معلقة.') + '</li>') +
          '</ul>' +
        '</section>' +
        (hidden.indexOf('recent_activity') === -1 ? (
          '<section class="sls-card">' +
            '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'I. Recent Activity Timeline' : 'ط. سجل النشاط الحديث') + '</h2></div><a href="admin-companies-governance.html?tab=audit" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Audit Center' : 'مركز التدقيق') + '</a></div>' +
            '<div class="adm-acc-feed-list">' +
              st.auditLog.slice(0, 5).map(function (a) {
                return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top"><span>' + AW.esc(en ? a.actor_en : a.actor_ar) + '</span><span>' + AW.esc(AW.formatDateTime(a.time_iso)) + '</span></div><strong>' + AW.esc(en ? a.action_en : a.action_ar) + '</strong></div>';
              }).join('') +
            '</div>' +
          '</section>'
        ) : '') +
      '</div>';

    document.getElementById('cmp-range-sel').addEventListener('change', function (e) { ui.range = e.target.value; render(); });
    document.getElementById('cmp-layout-sel').addEventListener('change', function (e) { st.activeLayout = e.target.value; D.save(); render(); });
    document.getElementById('cmp-builder-btn').addEventListener('click', function () { ui.showBuilder = !ui.showBuilder; render(); });
    document.getElementById('cmp-reset-btn').addEventListener('click', function () { D.resetAll(); render(); AW.showToast(en ? 'Demo restored.' : 'تمت استعادة البيانات الافتراضية.'); });

    root.querySelectorAll('[data-cmp-widget]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        var wid = chk.getAttribute('data-cmp-widget');
        var idx = activeLayout.hiddenWidgets.indexOf(wid);
        if (chk.checked && idx !== -1) activeLayout.hiddenWidgets.splice(idx, 1);
        if (!chk.checked && idx === -1) activeLayout.hiddenWidgets.push(wid);
        D.save();
        render();
      });
    });

    root.querySelectorAll('[data-inspect-trip]').forEach(function (el) {
      el.addEventListener('click', function () {
        var tid = el.getAttribute('data-inspect-trip');
        var trp = st.trips.find(function (t) { return t.id === tid; });
        var prg = trp ? st.programs.find(function (p) { return p.id === trp.program_id; }) : null;
        if (!trp) return;
        SH.openDrawer(
          (en ? 'Trip Quick Inspection: ' : 'معاينة سريعة للرحلة: ') + trp.id,
          '<div class="adm-det-kv-grid">' +
            '<div class="adm-det-kv"><span>' + (en ? 'Program' : 'البرنامج') + '</span><strong>' + AW.esc(prg ? (en ? prg.title_en : prg.title_ar) : '—') + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'Departure' : 'المغادرة') + '</span><strong>' + AW.esc(AW.formatDate(trp.departure_date)) + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'Reserved / Total' : 'المحجوز / الإجمالي') + '</span><strong>' + AW.formatNumber(trp.reserved_seats) + ' / ' + AW.formatNumber(trp.total_capacity) + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'Waitlist' : 'قائمة الانتظار') + '</span><strong>' + AW.formatNumber(trp.waitlist_count) + '</strong></div>' +
          '</div>' +
          '<a href="admin-companies-programs.html" class="acc-btn acc-btn-primary acc-btn-sm">' + (en ? 'Open Programs & Trips Workspace' : 'فتح إدارة البرامج والرحلات') + '</a>'
        );
      });
    });
  }

  AW.init().then(function () {
    render();
    AW.onRefresh(render);
  }).catch(function () {});
})();
