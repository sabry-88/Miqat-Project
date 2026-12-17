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

  // The page's data, read from the database. Nothing on this dashboard falls
  // back to the prototype lists: a failed read shows an error line, and a card
  // with no rows says it has none.
  var live = { data: null, error: false };

  function loadLive() {
    return AW.apiFetch('/api/admin/companies/dashboard', { method: 'GET' }).then(function (res) {
      live.data = (res && res.data) || res || {};
      live.error = false;
      window.MiqatCompaniesDashboardLive = true;
    }).catch(function () {
      live.data = null;
      live.error = true;
      window.MiqatCompaniesDashboardLive = false;
    });
  }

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
    // No prototype figure before the read answers.
    if (SH.gate(root, en)) return;
    var st = D.getState();
    var ext = D.getExt ? D.getExt() : { tasks: [], trends: [] };
    var conflicts = D.detectAgreementConflicts();
    var activeLayout = st.savedLayouts.find(function (l) { return l.id === st.activeLayout; }) || st.savedLayouts[0];
    var hidden = (activeLayout && activeLayout.hiddenWidgets) || [];

    document.title = en ? 'Companies & Programs | Miqat Control Center' : 'الشركات والبرامج | مركز تحكم ميقات';
    SH.renderHybridNav('admin-companies-dashboard.html');
    bindDrawerClose();
    ensureTooltip();

    // Every number on this page comes from the database through
    // /api/admin/companies/dashboard. Until that answers, the page shows a
    // loading line rather than a prototype figure.
    if (live.error) {
      root.innerHTML = '<section class="sls-card"><h2 class="sls-card-title">' + AW.esc(en ? 'Companies dashboard' : 'لوحة الشركات والبرامج') + '</h2><p class="sls-card-desc">' + AW.esc(en ? 'Could not read the companies dashboard from the database. Nothing is shown rather than a prototype figure.' : 'تعذر قراءة لوحة الشركات من قاعدة البيانات. فلا تُعرض أرقام بدلاً من أرقام تجريبية.') + '</p></section>';
      return;
    }
    var L = live.data || {};
    var K = L.kpis || {};
    var n = function (v) { return typeof v === 'number' ? v : 0; };

    var companiesTotal = n(K.companies_total);
    var activeCmps = n(K.companies_active);
    var suspendedCmps = n(K.companies_suspended);
    var pendingApps = n(K.applications_pending);
    var activeContracts = n(K.contracts_active);
    var renewalContracts = n(K.contracts_near_renewal);
    var activePrograms = n(K.programs_active);
    var activeTrips = n(K.trips_active);
    var capPct = typeof K.capacity_pct === 'number' ? K.capacity_pct : null;
    var totalAvailSeats = n(K.capacity_seats_left);
    var openCases = n(K.cases_open);
    var highRisks = n(K.risks_high);
    var mediumRisks = n(K.risks_medium);
    var approvalsPending = n(K.approvals_pending);
    var qualityMeasured = n(K.quality_measured);
    var needsIntervention = suspendedCmps + highRisks + mediumRisks;

    // The list is built from the same two sources the counter adds up: approval rows waiting
    // and company applications waiting for a decision. It used to read approvals alone, so the
    // card said 1 and the list under it said «لا توجد قرارات معلقة» on the same screen.
    var openApplications = (L.applications || []);
    var pendingDecisions = (L.approvals || []).map(function (a) {
      return {
        kind: a.target_type || 'approval',
        id: a.id,
        title: (a.target_type || '') + ' • ' + (a.target_id || ''),
        sub: a.note || (en ? 'Awaiting approval' : 'بانتظار الاعتماد'),
        href: 'admin-companies-governance.html?tab=approvals'
      };
    }).concat(openApplications.map(function (a) {
      return {
        kind: 'company_application',
        id: a.id,
        title: (en ? 'Company application: ' : 'طلب انضمام شركة: ') + (a.proposed_name_ar || a.proposed_name_en || a.id),
        sub: (en ? 'Waiting on an admin decision' : 'بانتظار قرار الإدارة') + (a.submitted_at ? ' • ' + String(a.submitted_at).slice(0, 10) : ''),
        href: 'admin-companies-applications.html'
      };
    }));

    // Arabic counts need their own wording per number: 0 حالات, 1 حالة, 2 حالتين,
    // 3-10 حالات, 11+ حالة. English keeps the plural.
    var arCount = function (num, one, two, few, many) {
      if (en) return AW.formatNumber(num);
      var nv = Math.abs(num) % 100;
      var word = (nv === 1) ? one : (nv === 2) ? two : (nv >= 3 && nv <= 10) ? few : many;
      return AW.formatNumber(num) + ' ' + word;
    };

    // A count and its label are separated by a comma, never by a bullet: the
    // Arabic-Indic zero (٠) is itself a dot, so a "•" between two counts left a
    // reader unable to tell a zero from a separator.
    var sep = en ? ', ' : '، ';
    var joinCounts = function (parts) { return parts.join(sep); };

    var iconSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-4"></path></svg>';
    var kpis = [
      { label: en ? 'Total Companies' : 'إجمالي الشركات', val: AW.formatNumber(companiesTotal), trend: en ? 'On file' : 'مسجلة في قاعدة البيانات', pct: companiesTotal ? 100 : 0, href: 'admin-companies-portfolio.html', tip: en ? 'Click to open Company Portfolio' : 'اضغط لفتح دليل الشركات' },
      { label: en ? 'Active Companies' : 'الشركات النشطة', val: AW.formatNumber(activeCmps), trend: companiesTotal > 0 ? Math.round((activeCmps / companiesTotal) * 100) + '% ' + (en ? 'active' : 'نشطة') : (en ? 'No companies on file yet' : 'لا توجد شركات مسجلة بعد'), pct: companiesTotal > 0 ? Math.round((activeCmps / companiesTotal) * 100) : 0, href: 'admin-companies-portfolio.html', tip: en ? 'Operating partners' : 'الشركات المعتمدة العاملة' },
      { label: en ? 'Pending Applications' : 'طلبات الانضمام المعلقة', val: AW.formatNumber(pendingApps), trend: en ? 'Review queue' : 'قيد المراجعة', pct: pendingApps ? 60 : 0, href: 'admin-companies-applications.html', tip: en ? 'Open Applications Management' : 'فتح مراجعة طلبات الانضمام' },
      { label: en ? 'Need Intervention' : 'تتطلب تدخل الإدارة', val: AW.formatNumber(needsIntervention), trend: joinCounts([(en ? AW.formatNumber(highRisks) + ' high risk' : arCount(highRisks, 'خطر مرتفع', 'خطرين مرتفعين', 'مخاطر مرتفعة', 'خطر مرتفع')), (en ? AW.formatNumber(mediumRisks) + ' medium' : arCount(mediumRisks, 'متوسط', 'متوسطين', 'متوسطة', 'متوسط')), (en ? AW.formatNumber(suspendedCmps) + ' suspended' : arCount(suspendedCmps, 'موقوفة', 'موقوفتين', 'موقوفة', 'موقوفة'))]), pct: needsIntervention ? 35 : 0, href: 'admin-companies-governance.html?tab=risk', tip: en ? 'Suspended companies plus companies rated medium or high risk' : 'الشركات الموقوفة زائد الشركات بتقييم متوسط أو مرتفع' },
      { label: en ? 'Active Contracts' : 'العقود السارية', val: AW.formatNumber(activeContracts), trend: AW.formatNumber(renewalContracts) + (en ? ' near renewal' : ' قريب التجديد'), pct: activeContracts ? 70 : 0, href: 'admin-companies-contracts.html', tip: en ? 'Open Contracts Register' : 'فتح سجل العقود' },
      { label: en ? 'Active Programs' : 'البرامج النشطة', val: AW.formatNumber(activePrograms), trend: AW.formatNumber(activeTrips) + (en ? ' active trips' : ' رحلات نشطة'), pct: activePrograms ? 75 : 0, href: 'admin-companies-programs.html', tip: en ? 'Open Programs & Trips' : 'فتح البرامج والرحلات' },
      { label: en ? 'Capacity Utilization' : 'استغلال السعة التشغيلية', val: capPct === null ? (en ? 'Not recorded' : 'غير مسجل') : AW.formatNumber(capPct) + '%', trend: capPct === null ? (en ? 'No trips on file' : 'لا توجد رحلات مسجلة') : AW.formatNumber(totalAvailSeats) + (en ? ' seats left' : ' مقعد متاح'), pct: capPct === null ? 0 : capPct, href: 'admin-companies-programs.html', tip: en ? 'Reserved vs total seats on open trips' : 'المقاعد المحجوزة مقابل السعة الكلية في الرحلات المفتوحة' },
      { label: en ? 'Pending Decisions' : 'قرارات بانتظار الإدارة', val: AW.formatNumber(approvalsPending), trend: joinCounts([(en ? AW.formatNumber(openCases) + ' open cases' : arCount(openCases, 'حالة مفتوحة', 'حالتين مفتوحتين', 'حالات مفتوحة', 'حالة مفتوحة')), (en ? AW.formatNumber(highRisks) + ' risks' : arCount(highRisks, 'خطر', 'خطرين', 'مخاطر', 'خطر'))]), pct: approvalsPending ? 55 : 0, href: 'admin-companies-governance.html?tab=approvals', tip: en ? 'Open Central Approvals' : 'فتح مركز الموافقات' }
    ];

    // Six months of bookings from the bookings table, oldest first. A month with
    // no bookings is a real zero and is drawn at the baseline.
    var bookMap = {};
    ((L.trend && L.trend.bookings) || []).forEach(function (r) { bookMap[r.ym] = Number(r.n || 0); });
    var qualMap = {};
    ((L.trend && L.trend.quality) || []).forEach(function (r) { qualMap[r.ym] = Number(r.pct); });
    var series = [];
    var nowD = new Date();
    for (var mi = 5; mi >= 0; mi--) {
      var d = new Date(nowD.getFullYear(), nowD.getMonth() - mi, 1);
      var ym = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2);
      series.push({
        ym: ym,
        label: d.toLocaleDateString(en ? 'en-GB' : 'ar-EG', { month: 'short' }),
        bookings: bookMap[ym] || 0,
        quality: Object.prototype.hasOwnProperty.call(qualMap, ym) ? qualMap[ym] : null
      });
    }
    var maxBook = Math.max.apply(null, series.map(function (t) { return t.bookings; }).concat([1]));
    var pts = series.map(function (t, i) {
      var x = series.length === 1 ? 300 : Math.round((i / (series.length - 1)) * 500) + 50;
      var y = 148 - Math.round((t.bookings / maxBook) * 105);
      return { x: x, y: y, label: t.label, bookings: t.bookings, quality: t.quality };
    });
    var poly = pts.map(function (p) { return p.x + ',' + p.y; }).join(' ');
    var anyBookings = series.some(function (t) { return t.bookings > 0; });

    root.innerHTML =
      '<section class="sls-card adm-command-header">' +
        '<div class="adm-cmd-section adm-cmd-section-identity">' +
          '<div class="adm-cmd-identity">' +
            '<h1 class="adm-cmd-greeting">' + (en ? 'Companies & Programs Management — Command Center' : 'إدارة الشركات والبرامج — مركز القيادة التنفيذي والتشغيلي') + '</h1>' +
            '<p class="adm-cmd-datetime">' + (en ? 'Unified governance for partner companies, applications, contracts, commercial agreements, programs, trips, and risks. Every figure on this page is read from the database; a card with no rows says so.' : 'حوكمة موحدة للشركات الشريكة، طلبات الانضمام، العقود، الاتفاقيات التجارية، البرامج، الرحلات، والمخاطر. كل رقم في الصفحة مقروء من قاعدة البيانات، والبطاقة التي لا صفوف وراءها تقول ذلك.') + '</p>' +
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
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Partner Bookings & Quality Trend' : 'اتجاه حجوزات وجودة الشركات الشريكة') + '</h2><p class="sls-card-desc">' + (en ? 'Bookings per month from the bookings table. Quality is drawn only for months that hold a measured score.' : 'عدد الحجوزات كل شهر من جدول الحجوزات. والجودة تُرسم فقط في الشهور التي فيها درجة مقاسة.') + '</p></div></div>' +
          (anyBookings ? '' : '<p class="sls-card-desc" style="margin:0 0 0.6rem;">' + (en ? 'No bookings are recorded in the last six months, so the line sits at zero.' : 'لا توجد حجوزات مسجلة في آخر ستة أشهر، فالخط عند الصفر.') + '</p>') +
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
            ((L.applications || []).length ? (L.applications || []).map(function (a) {
              var nm = en ? (a.company_name_en || a.proposed_name_en || a.proposed_name_ar) : (a.company_name_ar || a.proposed_name_ar);
              return '<div class="adm-acc-feed-item">' +
                '<div class="adm-acc-feed-top">' + SH.statusPill(a.status, en) + '<span>' + AW.esc(a.license_number || '—') + '</span></div>' +
                '<strong>' + AW.esc(nm || a.id) + '</strong>' +
                '<div class="adm-acc-kpi-sub">' + AW.esc(a.notes || AW.formatDate(a.submitted_at)) + '</div>' +
              '</div>';
            }).join('') : '<div class="adm-acc-feed-item"><strong>' + (en ? 'No applications waiting' : 'لا توجد طلبات انضمام معلقة') + '</strong></div>') +
          '</div>' +
        '</section>' +
      '</div>' +

      /* C. Contract & Renewal Monitoring + D. Programs & Trips Monitoring */
      '<div class="adm-sls-2col">' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'C. Contract & Renewal Monitoring' : 'ج. مراقبة العقود والتجديدات') + '</h2></div><a href="admin-companies-contracts.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Contracts Register' : 'سجل العقود') + '</a></div>' +
          '<div class="adm-acc-feed-list">' +
            ((L.contracts || []).length ? (L.contracts || []).map(function (c) {
              var nm = en ? (c.company_name_en || c.contract_number) : (c.company_name_ar || c.contract_number);
              return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top">' + SH.statusPill(c.status, en) + '<span>' + AW.esc(AW.formatDate(c.signed_at || c.created_at)) + '</span></div><strong>' + AW.esc(nm || c.id) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc(c.contract_number || c.id) + '</div></div>';
            }).join('') : '<div class="adm-acc-feed-item"><strong>' + (en ? 'No contracts on file' : 'لا توجد عقود مسجلة') + '</strong></div>') +
          '</div>' +
        '</section>' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'D. Programs & Trips Capacity' : 'د. مراقبة البرامج والرحلات والسعة') + '</h2></div><a href="admin-companies-programs.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Manage Trips' : 'إدارة الرحلات') + '</a></div>' +
          '<div class="adm-acc-bars">' +
            ((L.trips || []).length ? (L.trips || []).map(function (t) {
              var cap2 = Number(t.capacity || 0);
              var res2 = Number(t.seats_reserved || 0);
              var pct = cap2 ? Math.round((res2 / cap2) * 100) : 0;
              var title = en ? (t.program_title_en || t.code || t.id) : (t.program_title_ar || t.code || t.id);
              return '<div class="adm-acc-bar-row adm-cmp-card-hover" style="padding:0.45rem;border-radius:8px;cursor:pointer;" data-inspect-trip="' + AW.esc(t.id) + '">' +
                '<div class="adm-acc-bar-meta"><span>' + AW.esc(title) + ' (' + AW.esc(AW.formatDate(t.departure_date)) + ')</span><span>' + AW.formatNumber(res2) + '/' + AW.formatNumber(cap2) + ' (' + AW.formatNumber(pct) + '%)</span></div>' +
                '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill" style="width:' + pct + '%"></div></div>' +
              '</div>';
            }).join('') : '<div class="adm-acc-feed-item"><strong>' + (en ? 'No trips on file' : 'لا توجد رحلات مسجلة') + '</strong></div>') +
          '</div>' +
        '</section>' +
      '</div>' +

      /* E. Financial Agreements Overview */
      (hidden.indexOf('agreements_summary') === -1 ? (
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'E. Financial Agreements & Accounts Integration' : 'هـ. نظرة عامة على الاتفاقيات المالية والتكامل مع الحسابات') + '</h2><p class="sls-card-desc">' + (en ? 'Commercial visibility only — Accounts executes actual collections and settlements.' : 'رؤية إدارية وتجارية فقط — تتولى إدارة الحسابات التحصيل والتسويات الفعلية.') + '</p></div><a href="admin-companies-contracts.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Open Agreements' : 'فتح الاتفاقيات') + '</a></div>' +
          '<div class="adm-det-kv-grid">' +
            '<div class="adm-det-kv"><span>' + (en ? 'Contracts signed or active' : 'عقود موقعة أو سارية') + '</span><strong>' + AW.formatNumber((L.agreements || {}).published || 0) + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'Rule conflicts detected' : 'تعارضات قواعد مكتشفة') + '</span><strong>' + (en ? 'Not recorded' : 'غير مسجل') + '</strong><div class="adm-acc-kpi-sub">' + (en ? 'Nothing records rule conflicts yet.' : 'لا شيء يسجل تعارضات القواعد بعد.') + '</div></div>' +
          '</div>' +
        '</section>'
      ) : '') +

      /* F. Performance & Quality + G. Cases, Risks & Intervention Queue */
      '<div class="adm-sls-2col">' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'F. Company Performance & Quality' : 'و. أداء الشركات ومؤشرات الجودة') + '</h2></div><a href="admin-companies-portfolio.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Portfolio' : 'الدليل') + '</a></div>' +
          ((L.companies || []).length ? '<ul class="adm-det-checklist">' +
            L.companies.map(function (c) {
              var score = (typeof c.score_pct === 'number') ? AW.formatNumber(c.score_pct) + '%' : (en ? 'Not recorded' : 'غير مسجلة');
              return '<li><a class="adm-acc-link" href="admin-company-profile.html?id=' + c.id + '">' + AW.esc(en ? (c.name_en || c.name_ar) : c.name_ar) + '</a><div class="adm-acc-row-actions">' + SH.statusPill(c.status, en) + '<span class="status-pill status-pill-blue">' + AW.esc(score) + '</span></div></li>';
            }).join('') +
          '</ul>' : '<p class="sls-card-desc">' + (en ? 'No companies on file.' : 'لا توجد شركات مسجلة.') + '</p>') +
          '<p class="sls-card-desc" style="margin:0.6rem 0 0;">' + AW.esc(en
            ? 'Open question for Sabry: how a company quality score is earned has not been defined yet, so only scores already recorded in company_quality_scores are shown; ' + qualityMeasured + ' of ' + companiesTotal + ' companies have one.'
            : 'سؤال مفتوح لصبري: طريقة حساب درجة جودة الشركة لسه ما اتحددتش، فالمعروض بس الدرجات المسجلة في company_quality_scores، وعددها ' + AW.formatNumber(qualityMeasured) + ' من ' + AW.formatNumber(companiesTotal) + ' شركة.') + '</p>' +
        '</section>' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'G. Cases, Risks & Intervention Queue' : 'ز. طابور الحالات والمخاطر والتدخلات') + '</h2></div><a href="admin-companies-governance.html?tab=risk" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Risk & Cases' : 'المخاطر والحالات') + '</a></div>' +
          '<div class="adm-acc-feed-list">' +
            (L.risks || []).map(function (r) {
              var counts = AW.formatNumber(r.denied_count) + ' / ' + AW.formatNumber(r.injection_db_count + r.injection_js_count) + ' / ' + AW.formatNumber(r.volume_count);
              return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top">' + SH.statusPill(r.rating === 'high' ? 'high' : 'medium', en) + '<span>' + AW.esc(en ? (r.name_en || r.company_id) : r.name_ar) + '</span></div><strong>' + AW.esc(en ? 'Security rating' : 'التقييم الأمني') + ': ' + AW.esc(en ? r.rating : ({ low: 'منخفض', medium: 'متوسط', high: 'مرتفع' }[r.rating] || r.rating)) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc((en ? 'denied / injection / volume: ' : 'مرفوض / حقن / ارتفاع الطلبات: ') + counts) + '</div></div>';
            }).join('') +
            (L.cases || []).map(function (c) {
              return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top">' + SH.statusPill(c.severity, en) + '<span>' + AW.esc(en ? (c.company_name_en || c.company_id) : c.company_name_ar) + '</span></div><strong>' + AW.esc(en ? (c.title_en || c.title_ar) : c.title_ar) + '</strong><div class="adm-acc-kpi-sub">' + SH.statusPill(c.status, en) + '</div></div>';
            }).join('') +
            ((L.risks || []).length || (L.cases || []).length ? '' : '<div class="adm-acc-feed-item"><strong>' + (en ? 'Nothing in the queue' : 'لا شيء في الطابور') + '</strong><div class="adm-acc-kpi-sub">' + (en ? 'No company is rated medium or high risk, and no case is open.' : 'لا شركة بتقييم متوسط أو مرتفع، ولا حالة مفتوحة.') + '</div></div>') +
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
              ((L.activity || []).length ? (L.activity || []).map(function (a) {
                return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top"><span>' + AW.esc(a.actor_name || (en ? 'System' : 'النظام')) + '</span><span>' + AW.esc(AW.formatDateTime(a.created_at)) + '</span></div><strong>' + AW.esc(a.description || a.action) + '</strong></div>';
              }).join('') : '<div class="adm-acc-feed-item"><strong>' + (en ? 'No activity recorded yet' : 'لا يوجد نشاط مسجل بعد') + '</strong></div>') +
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
        var trp = ((L.trips) || []).find(function (t) { return t.id === tid; });
        var prg = trp || null;
        if (!trp) return;
        SH.openDrawer(
          (en ? 'Trip Quick Inspection: ' : 'معاينة سريعة للرحلة: ') + trp.id,
          '<div class="adm-det-kv-grid">' +
            '<div class="adm-det-kv"><span>' + (en ? 'Program' : 'البرنامج') + '</span><strong>' + AW.esc(prg ? (en ? (prg.program_title_en || prg.code) : (prg.program_title_ar || prg.code)) : '—') + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'Departure' : 'المغادرة') + '</span><strong>' + AW.esc(AW.formatDate(trp.departure_date)) + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'Reserved / Total' : 'المحجوز / الإجمالي') + '</span><strong>' + AW.formatNumber(trp.seats_reserved) + ' / ' + AW.formatNumber(trp.capacity) + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'Status' : 'الحالة') + '</span><strong>' + AW.esc(trp.status) + '</strong></div>' +
          '</div>' +
          '<a href="admin-companies-programs.html" class="acc-btn acc-btn-primary acc-btn-sm">' + (en ? 'Open Programs & Trips Workspace' : 'فتح إدارة البرامج والرحلات') + '</a>'
        );
      });
    });
  }

  AW.init().then(function () {
    return loadLive().then(render);
  }).then(function () {
    AW.onRefresh(function () { loadLive().then(render); });
  }).catch(function () {});

  // Record where each card's figures came from, once, at load. The dashboard is
  // computed from the companies overview the module fetches: companies, programs,
  // trips, applications, contracts, agreements and the measured quality scores.
  if (window.MiqatCardSources) {
    var CO_LIVE = ['companies', 'programs', 'trips', 'applications', 'contracts', 'agreements', 'quality'];
    [
      'أ. مؤشرات الأداء التنفيذية للشركات والبرامج', 'A. Executive Performance Indicators',
      'د. مراقبة البرامج والرحلات والسعة', 'D. Programs & Trips Capacity',
      'هـ. نظرة عامة على الاتفاقيات المالية والتكامل مع الحسابات', 'E. Financial Agreements & Accounts Integration',
      'و. أداء الشركات ومؤشرات الجودة', 'F. Company Performance & Quality',
      'اتجاه حجوزات وجودة الشركات الشريكة', 'Partner Bookings & Quality Trend'
    ].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: CO_LIVE, prototype: [] });
    });
  }
})();
