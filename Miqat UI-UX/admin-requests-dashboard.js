/* ==========================================================================
   Miqat Admin Workspace — Page 9: Executive Dashboard
   Acquisition, Workforce, Marketing, Conversion Funnel & Executive AI Alerts
   ========================================================================== */
(function () {
  'use strict';

  var DEMO_AR = 'بيانات تجريبية';
  var DEMO_EN = 'Demo data';
  var PERIOD_KEY = 'miqat_adm_req_period_v1';
  function loadDashFilters() {
    var def = { dateFrom: '', dateTo: '', source: 'all', campaign: 'all', owner: 'all', status: 'all', quality: 'all' };
    try {
      var raw = localStorage.getItem(PERIOD_KEY);
      return raw ? Object.assign(def, JSON.parse(raw)) : def;
    } catch (e) { return def; }
  }
  function saveDashFilters(f) {
    try { localStorage.setItem(PERIOD_KEY, JSON.stringify(f)); } catch (e) {}
  }
  var dashFilters = loadDashFilters();

  // The sales desk, read from /api/admin/workforce: the same route the live
  // workforce card uses. The owner filter lists the employees that route returns,
  // so a name in the filter is a person the database knows about.
  var liveWorkforce = { loaded: false, loading: false, rows: null };
  function loadWorkforce(then) {
    var AW = window.AdminWorkspace;
    if (!AW || !AW.apiFetch || liveWorkforce.loading) return;
    liveWorkforce.loading = true;
    AW.apiFetch('/api/admin/workforce', { method: 'GET' }).then(function (r) {
      liveWorkforce.rows = (r && r.data && Array.isArray(r.data.employees)) ? r.data.employees : [];
    }).catch(function () { liveWorkforce.rows = null; }).then(function () {
      liveWorkforce.loaded = true;
      liveWorkforce.loading = false;
      if (typeof then === 'function') then();
    });
  }

  function render() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;

    var en = AW.isEn();
    var st = D.getState();
    var perms = SH.getPermissions();
    var leads = D.filterLeads(dashFilters);

    var hotCount = leads.filter(function (l) { return l.quality === 'hot'; }).length;
    var unassignedCount = leads.filter(function (l) { return !l.owner_id; }).length;
    // One number for the request clock, computed once on the server with the
    // same predicate as the SLA card, so the dashboard and the card agree.
    var overdueCount = (st.totals && typeof st.totals.sla_overdue === 'number')
      ? st.totals.sla_overdue
      : leads.filter(function (l) { return l.sla_overdue; }).length;
    var qualCount = leads.filter(function (l) { return ['qualified', 'opportunity', 'booking_in_progress', 'booked', 'completed'].indexOf(l.status) >= 0; }).length;
    var bookedCount = leads.filter(function (l) { return l.status === 'booked' || l.status === 'completed'; }).length;
    var completedCount = leads.filter(function (l) { return l.status === 'completed'; }).length;



    var kpis = [
      { key: 'all', val: leads.length, ar: 'إجمالي الطلبات', en: 'Total Leads', subAr: AW.formatNumber(hotCount) + ' ساخن • ' + AW.formatNumber(qualCount) + ' مؤهل', subEn: hotCount + ' Hot • ' + qualCount + ' Qualified', pct: 100, act: function () { SH.navigate('leads'); } },
      { key: 'unassigned', val: unassignedCount, ar: 'طلبات غير موزعة', en: 'Unassigned Leads', subAr: 'توزيع يدوي مبدئي (Q4)', subEn: 'Manual distribution queue', pct: Math.round((unassignedCount / Math.max(1, leads.length)) * 100), act: function () { SH.navigate('distribution'); } },
      { key: 'overdue', val: overdueCount, ar: 'متجاوزة لمهلة الطلب (ساعتان عمل)', en: 'Past the request deadline (two working hours)', subAr: 'تتطلب استرداد وإعادة توزيع', subEn: 'Requires reclaim / reassign', pct: Math.round((overdueCount / Math.max(1, leads.length)) * 100), act: function () { SH.navigate('distribution'); } },
      { key: 'booked', val: bookedCount, ar: 'حجوزات وفرص مكتملة', en: 'Booked & Completed', subAr: AW.formatNumber(completedCount) + ' مكتمل فعلياً', subEn: completedCount + ' verified completed', pct: Math.round((bookedCount / Math.max(1, leads.length)) * 100), act: function () { SH.navigate('leads'); } },
      { key: 'completed', val: completedCount, ar: 'مكتملة', en: 'Completed', subAr: 'من حالة الطلب في قاعدة البيانات', subEn: 'From the request status in the database', pct: Math.round((completedCount / Math.max(1, leads.length)) * 100), act: function () { SH.navigate('leads'); } }
    ];

    // The funnel is the request statuses as the database counts them, each step
    // being "at least this far along". No step is multiplied or estimated.
    var statusCounts = st.requestStatusCounts || {};
    var atLeast = function (names) { return names.reduce(function (sum, n) { return sum + (statusCounts[n] || 0); }, 0); };
    var totalReqs = (st.totals && typeof st.totals.requests === 'number') ? st.totals.requests : atLeast(Object.keys(statusCounts));
    var stepPct = function (n) { return totalReqs ? Math.round((n / totalReqs) * 100) : null; };
    var funnelSteps = [
      { ar: '١. إجمالي الطلبات', en: '1. All requests', n: totalReqs, pct: totalReqs ? 100 : null },
      { ar: '٢. تم التواصل', en: '2. Contacted or further', n: atLeast(['contacted', 'qualified', 'opportunity', 'booking_in_progress', 'booked', 'completed']) },
      { ar: '٣. مؤهل', en: '3. Qualified or further', n: atLeast(['qualified', 'opportunity', 'booking_in_progress', 'booked', 'completed']) },
      { ar: '٤. فرصة بيعية', en: '4. Opportunity or further', n: atLeast(['opportunity', 'booking_in_progress', 'booked', 'completed']) },
      { ar: '٥. قيد الحجز أو محجوز', en: '5. Booking in progress or booked', n: atLeast(['booking_in_progress', 'booked', 'completed']) },
      { ar: '٦. مكتمل', en: '6. Completed', n: atLeast(['completed']) }
    ].map(function (step) { return Object.assign(step, { pct: step.pct === null ? null : (step.pct === undefined ? stepPct(step.n) : step.pct) }); });

    // The trend counts the requests themselves, week by week, from their dates.
    var trendWeeks = (function () {
      var nowMs = Date.now();
      var buckets = [];
      for (var i = 3; i >= 0; i--) {
        var start = nowMs - (i + 1) * 7 * 86400000;
        var end = nowMs - i * 86400000;
        var d = new Date(start);
        buckets.push({ start: start, end: end, leads: 0, bookings: 0, ar: d.getDate() + '/' + (d.getMonth() + 1), en: d.getDate() + '/' + (d.getMonth() + 1) });
      }
      leads.forEach(function (l) {
        var t = Date.parse(l.created_at);
        if (!t) return;
        for (var b = 0; b < buckets.length; b++) {
          if (t >= buckets[b].start && t < buckets[b].end) {
            buckets[b].leads++;
            if (l.status === 'booked' || l.status === 'completed') buckets[b].bookings++;
            break;
          }
        }
      });
      return buckets;
    })();
    var maxTrend = Math.max(1, Math.max.apply(null, trendWeeks.map(function (t) { return t.leads; })));

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div>' +
          '<div style="font-size:0.75rem;color:var(--color-text-muted);margin-bottom:0.2rem;">' + AW.esc(en ? 'Control Center / Daily Requests / Executive Dashboard' : 'مركز التحكم / الطلبات اليومية / لوحة التحكم التنفيذية') + '</div>' +
          '<h1 class="acc-page-title">' + AW.esc(en ? 'Daily Requests — Acquisition, SLA & AI Marketing Command' : 'الطلبات اليومية — مركز الاستحواذ والتوزيع والذكاء التسويقي') + '</h1>' +
          '<p class="acc-page-subtitle">' + AW.esc((en ? 'Role Scope: ' : 'نطاق الصلاحية: ') + (en ? perms.roleLabelEn : perms.roleLabelAr) + ' • ' + (en ? 'The request clock, the assignment rule, the funnel and the trend line are counted from the requests table; the AI recommendation panel below is page data, not the database.' : 'ساعة الطلبات وقاعدة التوزيع والقمع ومنحنى الاتجاه محسوبة من جدول الطلبات؛ أما لوحة توصيات الذكاء الاصطناعي أدناه فلا تعرض شيئاً، لأنه لا يوجد جدول إجراءات ولا مسار لها.')) + '</p>' +
        '</div>' +
        '<div class="adm-usr-header-actions">' +
          '<a href="admin-requests-distribution.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Distribution and request deadline (' + overdueCount + ')' : 'مركز التوزيع ومهلة الطلب (' + AW.formatNumber(overdueCount) + ')') + '</a>' +
          '<a href="admin-requests-ai.html" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Unified AI Marketing' : 'ذكاء التسويق الموحد AI') + '</a>' +
        '</div>' +
      '</div>' +

      /* Workforce numbers from /api/admin/workforce, the card the control centre uses. */
      '<div id="adm-wf-live"></div>' +

      /* The executive alerts card reads the same notifications table the
         control centre reads; the prototype recommendation list stays below. */
      '<div id="adm-notif-wrap-dash"></div>' +

      /* Shared Dashboard Filters (User-Controlled Period) */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
          '<div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">' +
            '<h2 class="sls-card-title">' + AW.esc(en ? 'Unified Acquisition & Performance Filters' : 'محرك التصفية الموحد للاستحواذ والأداء') + '</h2>' +
            '<span class="status-pill status-pill-navy">' + AW.esc(
              (dashFilters.dateFrom || dashFilters.dateTo)
                ? ((dashFilters.dateFrom || '...') + ' → ' + (dashFilters.dateTo || '...'))
                : (en ? 'All Available Data (No Fixed Period)' : 'جميع البيانات المتاحة (بدون فرض فترة)')
            ) + '</span>' +
          '</div>' +
          '<div style="display:flex;gap:0.45rem;flex-wrap:wrap;">' +
            '<a href="admin-requests-compare.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Compare Periods' : 'مقارنة الفترات') + '</a>' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="req-flt-rst">' + AW.esc(en ? 'Reset' : 'إعادة ضبط') + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="adm-crt-filter-grid" style="grid-template-columns:repeat(5,minmax(0,1fr));">' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="rf-from">' + AW.esc(en ? 'From Date' : 'من تاريخ') + '</label><input id="rf-from" type="date" class="adm-usr-input" value="' + AW.esc(dashFilters.dateFrom) + '"></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="rf-to">' + AW.esc(en ? 'To Date' : 'إلى تاريخ') + '</label><input id="rf-to" type="date" class="adm-usr-input" value="' + AW.esc(dashFilters.dateTo) + '"></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="rf-source">' + AW.esc(en ? 'Platform / Source' : 'المنصة / المصدر') + '</label><select id="rf-source" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All Sources' : 'كل المصادر') + '</option>' +
            D.SOURCES.map(function (s) { return '<option value="' + s.id + '"' + (dashFilters.source === s.id ? ' selected' : '') + '>' + AW.esc(en ? s.en : s.ar) + '</option>'; }).join('') +
          '</select></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="rf-owner">' + AW.esc(en ? 'Sales Employee' : 'موظف المبيعات') + '</label><select id="rf-owner" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All Employees' : 'كل الموظفين') + '</option><option value="unassigned"' + (dashFilters.owner === 'unassigned' ? ' selected' : '') + '>' + AW.esc(en ? 'Unassigned' : 'غير موزع') + '</option>' +
            (liveWorkforce.rows || []).map(function (w) { return '<option value="' + AW.esc(w.user_id) + '"' + (dashFilters.owner === w.user_id ? ' selected' : '') + '>' + AW.esc(en ? (w.name_en || w.name_ar) : (w.name_ar || w.name_en)) + '</option>'; }).join('') +
          '</select></div>' +
        '</div>' +
      '</section>' +

      /* A. Acquisition & Outcome KPI Strip (Page 6/7 Pattern) */
      '<section class="sls-card" style="padding:0.95rem 1.1rem;"><div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.6rem;"><h2 class="sls-card-title">' + AW.esc(en ? 'Acquisition & Outcome KPIs' : 'مؤشرات الاستحواذ والنتائج') + '' + '</h2></div><div class="adm-acc-kpi-grid">' +
        kpis.map(function (k) {
          return '<button type="button" class="adm-acc-kpi-card" data-req-kpi="' + k.key + '" data-tip-title="' + AW.esc(en ? k.en : k.ar) + '" data-tip-body="' + AW.esc(en ? k.subEn : k.subAr) + '">' +
            '<div class="adm-acc-kpi-head"><span class="adm-acc-kpi-label">' + AW.esc(en ? k.en : k.ar) + '</span>' + (k.demo ? '' : '') + '<span class="status-pill status-pill-gold">' + AW.formatNumber(k.pct) + '%</span></div>' +
            '<div class="adm-acc-kpi-value">' + AW.esc(typeof k.val === 'number' ? AW.formatNumber(k.val) : k.val) + '</div>' +
            '<div class="adm-acc-kpi-spark"><div class="adm-acc-kpi-spark-fill" style="width:' + Math.min(100, k.pct) + '%;"></div></div>' +
            '<div class="adm-acc-kpi-foot"><span class="adm-acc-kpi-sub">' + AW.esc(en ? k.subEn : k.subAr) + '</span></div>' +
          '</button>';
        }).join('') +
      '</div>' +
        (window.MiqatDevNotice ? window.MiqatDevNotice('<p class="sls-card-desc" style="margin:0.6rem 0 0;">' + AW.esc(en
          ? 'Ad spend and a verified financial outcome per request have no table, so they are not shown here as figures.'
          : 'الإنفاق الإعلاني والعائد المالي الموثق لكل طلب ليس لهما جدول في قاعدة البيانات، فما يُعرضا هنا كأرقام.') + '</p>') : '') +
      '</section>' +

      /* B & C: Workforce Capacity + Marketing & Conversion Funnel */
      '<div class="adm-crt-2col-split">' +
        '<section class="sls-card" style="display:grid;gap:0.8rem;align-content:start;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
            '<div><h2 class="sls-card-title">' + AW.esc(en ? 'Conversion Funnel' : 'قمع التحويل') + '' + '</h2>' +
            '<p class="sls-card-subtitle">' + AW.esc(en ? 'Each step counts the requests that reached it or further, from their status in the database.' : 'كل خطوة تعد الطلبات التي وصلت إليها أو أبعد، من حالتها في قاعدة البيانات.') + '</p></div>' +
          '</div>' +
          '<div class="adm-req-funnel">' +
            funnelSteps.map(function (fs) {
              return '<div class="adm-req-funnel-row">' +
                '<span style="font-weight:600;">' + AW.esc(en ? fs.en : fs.ar) + '</span>' +
                '<div style="height:10px;border-radius:99px;background:var(--color-surface-secondary);overflow:hidden;"><div style="height:100%;width:' + (fs.pct || 0) + '%;background:var(--color-primary);"></div></div>' +
                '<strong style="text-align:end;font-variant-numeric:tabular-nums;">' + AW.formatNumber(fs.n) + ' (' + (fs.pct == null ? '—' : AW.formatNumber(fs.pct) + '%') + ')</strong>' +
              '</div>';
            }).join('') +
          '</div>' +
          '<div style="border-top:1px solid var(--color-border-subtle);padding-top:0.65rem;">' +
            '<h3 class="sls-card-title" style="font-size:0.92rem;margin-bottom:0.45rem;">' + AW.esc(en ? 'Requests & Bookings by Week (Last 4 Weeks)' : 'الطلبات والحجوزات أسبوعياً (آخر ٤ أسابيع)') + '' + '</h3>' +
            '<svg viewBox="0 0 360 115" style="width:100%;height:auto;" role="img" aria-label="Leads Trend">' +
              '<line x1="28" y1="92" x2="345" y2="92" stroke="var(--color-border)"></line>' +
              trendWeeks.map(function (t, i) {
                var x = 48 + i * 76;
                var hL = Math.max(8, Math.round((t.leads / maxTrend) * 68));
                var hB = Math.max(6, Math.round((t.bookings / maxTrend) * 68));
                return '<g>' +
                  '<rect x="' + x + '" y="' + (92 - hL) + '" width="18" height="' + hL + '" rx="3" fill="var(--color-primary)"><title>' + AW.esc((en ? t.en : t.ar) + ': ' + t.leads) + '</title></rect>' +
                  '<rect x="' + (x + 22) + '" y="' + (92 - hB) + '" width="18" height="' + hB + '" rx="3" fill="var(--color-accent)"><title>' + AW.esc((en ? 'Bookings: ' : 'حجوزات: ') + t.bookings) + '</title></rect>' +
                  '<text x="' + (x + 20) + '" y="108" text-anchor="middle" font-size="9" fill="var(--color-text-muted)">' + AW.esc(en ? t.en : t.ar) + '</text>' +
                '</g>';
              }).join('') +
            '</svg>' +
          '</div>' +
        '</section>' +

        '<section class="sls-card" style="display:grid;gap:0.8rem;align-content:start;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
            '<h2 class="sls-card-title">' + AW.esc(en ? 'Workforce Availability & Workload' : 'جاهزية فريق المبيعات وتوازن الحمل') + '' + '</h2>' +
            '<a href="admin-requests-distribution.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Manage Distribution' : 'إدارة التوزيع') + '</a>' +
          '</div>' +
          '<div id="adm-dash-wf-live"></div>' +
        '</section>' +
      '</div>' +

      /* E. Executive Alerts & AI Recommendations */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
          '<div><h2 class="sls-card-title">' + AW.esc(en ? 'Executive Alerts & Unified AI Recommendations' : 'التنبيهات التنفيذية وتوصيات الذكاء التسويقي AI') + '' + '</h2>' +
          '<p class="sls-card-subtitle">' + AW.esc(en ? 'Marketing Manager + Media Buyer insights with explicit approval & confidence labels.' : 'تحليلات مدير التسويق ومشتري الإعلانات في نظام موحد مع توضيح الثقة والاعتماد.') + '</p></div>' +
          '<a href="admin-requests-ai.html" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Open AI Command Center' : 'فتح مركز الذكاء الاصطناعي') + '</a>' +
        '</div>' +
        '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en
          ? 'Not shown: no AI actions table and no route exist, so this panel lists nothing rather than prototype recommendations. The projection on the AI screen is computed from the requests on record.'
          : 'غير معروض: لا يوجد جدول لإجراءات الذكاء الاصطناعي ولا مسار، فهذه اللوحة لا تعرض شيئاً بدلاً من توصيات نموذجية. أما التوقع في شاشة الذكاء فيُحسب من الطلبات المسجلة.') + '</p>' +
        '</div>' +
      '</section>';

    root.querySelectorAll('[data-req-kpi]').forEach(function (btn) {
      var kObj = kpis.find(function (x) { return x.key === btn.getAttribute('data-req-kpi'); });
      if (kObj) btn.addEventListener('click', kObj.act);
    });

    function bind(id, key) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('change', function () { dashFilters[key] = el.value; saveDashFilters(dashFilters); SH.dispatch(); });
    }
    bind('rf-from', 'dateFrom');
    bind('rf-to', 'dateTo');
    bind('rf-source', 'source');
    bind('rf-camp', 'campaign');
    bind('rf-owner', 'owner');
    document.getElementById('req-flt-rst').addEventListener('click', function () {
      dashFilters = { dateFrom: '', dateTo: '', source: 'all', campaign: 'all', owner: 'all', status: 'all', quality: 'all' };
      saveDashFilters(dashFilters);
      SH.dispatch();
    });

    if (window.AdminWorkforceLive && typeof window.AdminWorkforceLive.mount === 'function') {
      window.AdminWorkforceLive.mount(document.getElementById('adm-dash-wf-live'), { bare: true });
    }
    if (window.AdminNotifications && typeof window.AdminNotifications.mount === 'function') {
      window.AdminNotifications.mount(document.getElementById('adm-notif-wrap-dash'));
    }
    if (!liveWorkforce.loaded && !liveWorkforce.loading) {
      loadWorkforce(function () { if (document.getElementById('req-page-root')) window.AdminRequestsShell.dispatch(); });
    }
  }

  window.AdminRequestsShell.register('dashboard', render);
})();
