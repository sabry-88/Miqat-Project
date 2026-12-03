/* ==========================================================================
   Miqat Admin Workspace — Page 9: Executive Dashboard
   Acquisition, Workforce, Marketing, Conversion Funnel & Executive AI Alerts
   ========================================================================== */
(function () {
  'use strict';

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
    var overdueCount = leads.filter(function (l) { return l.sla_overdue; }).length;
    var qualCount = leads.filter(function (l) { return ['qualified', 'opportunity', 'booking_in_progress', 'booked', 'completed'].indexOf(l.status) >= 0; }).length;
    var bookedCount = leads.filter(function (l) { return l.status === 'booked' || l.status === 'completed'; }).length;
    var completedCount = leads.filter(function (l) { return l.status === 'completed'; }).length;
    var verifiedRev = leads.reduce(function (s, l) { return s + (l.verified_financial_outcome || 0); }, 0);
    var potentialVal = leads.reduce(function (s, l) { return s + (l.potential_value || 0); }, 0);

    var availCount = st.workforce.filter(function (w) { return w.status === 'available'; }).length;
    var busyCount = st.workforce.filter(function (w) { return w.status === 'busy'; }).length;
    var awayOffCount = st.workforce.filter(function (w) { return w.status === 'away' || w.status === 'offline'; }).length;

    var totalSpend = st.campaigns.reduce(function (s, c) { return s + c.budget.spent; }, 0);
    var totalMktLeads = st.campaigns.reduce(function (s, c) { return s + c.leads; }, 0);
    var totalMktQual = st.campaigns.reduce(function (s, c) { return s + c.qualified; }, 0);
    var totalVerifiedMktRev = st.campaigns.reduce(function (s, c) { return s + c.verifiedRevenue; }, 0);
    var cpl = totalMktLeads ? Math.round(totalSpend / totalMktLeads) : 0;
    var qualCpl = totalMktQual ? Math.round(totalSpend / totalMktQual) : 0;

    var kpis = [
      { key: 'all', val: leads.length, ar: 'إجمالي الطلبات', en: 'Total Leads', subAr: AW.formatNumber(hotCount) + ' ساخن • ' + AW.formatNumber(qualCount) + ' مؤهل', subEn: hotCount + ' Hot • ' + qualCount + ' Qualified', pct: 100, act: function () { SH.navigate('leads'); } },
      { key: 'unassigned', val: unassignedCount, ar: 'طلبات غير موزعة', en: 'Unassigned Leads', subAr: 'توزيع يدوي مبدئي (Q4)', subEn: 'Manual distribution queue', pct: Math.round((unassignedCount / Math.max(1, leads.length)) * 100), act: function () { SH.navigate('distribution'); } },
      { key: 'overdue', val: overdueCount, ar: 'متجاوزة لـ SLA (ساعتان)', en: '2h SLA Overdue', subAr: 'تتطلب استرداد وإعادة توزيع', subEn: 'Requires reclaim / reassign', pct: Math.round((overdueCount / Math.max(1, leads.length)) * 100), act: function () { SH.navigate('distribution'); } },
      { key: 'booked', val: bookedCount, ar: 'حجوزات وفرص مكتملة', en: 'Booked & Completed', subAr: AW.formatNumber(completedCount) + ' مكتمل فعلياً', subEn: completedCount + ' verified completed', pct: Math.round((bookedCount / Math.max(1, leads.length)) * 100), act: function () { SH.navigate('leads'); } },
      { key: 'spend', val: SH.formatMoney(totalSpend, en), ar: 'الإنفاق الإعلاني الفعلي', en: 'Ad Spend (Demo)', subAr: (en ? 'CPL: ' : 'تكلفة الطلب: ') + SH.formatMoney(cpl, en), subEn: 'CPL: ' + SH.formatMoney(cpl, en), pct: 66, act: function () { SH.navigate('marketing'); } },
      { key: 'verified', val: SH.formatMoney(verifiedRev + totalVerifiedMktRev, en), ar: 'عائد مالي موثق (صفحة ٦/٧)', en: 'Verified Financial Outcome', subAr: (en ? 'Potential: ' : 'محتمل: ') + SH.formatMoney(potentialVal, en), subEn: 'Potential: ' + SH.formatMoney(potentialVal, en), pct: 74, act: function () { window.location.href = 'admin-profits-dashboard.html'; } }
    ];

    var funnelSteps = [
      { ar: '١. إجمالي الطلبات', en: '1. Total Leads', n: Math.max(leads.length, 1) * 12, pct: 100 },
      { ar: '٢. تم التواصل المؤهل', en: '2. Contacted (Qualifying)', n: Math.round(leads.length * 10), pct: 82 },
      { ar: '٣. عميل مؤهل', en: '3. Qualified Lead', n: Math.round(qualCount * 10), pct: 61 },
      { ar: '٤. فرصة بيعية', en: '4. Opportunity', n: Math.round(qualCount * 7), pct: 44 },
      { ar: '٥. حجز مبدئي', en: '5. Booked', n: Math.max(bookedCount * 8, 12), pct: 26 },
      { ar: '٦. مكتمل وموثق مالياً', en: '6. Completed & Verified', n: Math.max(completedCount * 8, 8), pct: 17 }
    ];

    var maxTrend = Math.max(10, Math.max.apply(null, st.trend.map(function (t) { return t.leads; })));

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div>' +
          '<div style="font-size:0.75rem;color:var(--color-text-muted);margin-bottom:0.2rem;">' + AW.esc(en ? 'Control Center / Daily Requests / Executive Dashboard' : 'مركز التحكم / الطلبات اليومية / لوحة التحكم التنفيذية') + '</div>' +
          '<h1 class="acc-page-title">' + AW.esc(en ? 'Daily Requests — Acquisition, SLA & AI Marketing Command' : 'الطلبات اليومية — مركز الاستحواذ والتوزيع والذكاء التسويقي') + '</h1>' +
          '<p class="acc-page-subtitle">' + AW.esc((en ? 'Role Scope: ' : 'نطاق الصلاحية: ') + (en ? perms.roleLabelEn : perms.roleLabelAr) + ' • ' + (en ? '2-Working-Hour SLA Active • Manual Distribution Mode (Demo Data)' : 'قاعدة ساعتين عمل SLA نشطة • التوزيع اليدوي مبدئياً (بيانات عرض تجريبية)')) + '</p>' +
        '</div>' +
        '<div class="adm-usr-header-actions">' +
          '<a href="admin-requests-distribution.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Distribution & SLA (' + overdueCount + ')' : 'مركز التوزيع وSLA (' + AW.formatNumber(overdueCount) + ')') + '</a>' +
          '<a href="admin-requests-ai.html" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Unified AI Marketing' : 'ذكاء التسويق الموحد AI') + '</a>' +
        '</div>' +
      '</div>' +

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
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="rf-camp">' + AW.esc(en ? 'Campaign' : 'الحملة') + '</label><select id="rf-camp" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All Campaigns' : 'كل الحملات') + '</option>' +
            st.campaigns.map(function (c) { return '<option value="' + c.id + '"' + (dashFilters.campaign === c.id ? ' selected' : '') + '>' + AW.esc(en ? c.name_en : c.name_ar) + '</option>'; }).join('') +
          '</select></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="rf-owner">' + AW.esc(en ? 'Sales Employee' : 'موظف المبيعات') + '</label><select id="rf-owner" class="adm-usr-select"><option value="all">' + AW.esc(en ? 'All Employees' : 'كل الموظفين') + '</option><option value="unassigned"' + (dashFilters.owner === 'unassigned' ? ' selected' : '') + '>' + AW.esc(en ? 'Unassigned' : 'غير موزع') + '</option>' +
            st.workforce.map(function (w) { return '<option value="' + w.id + '"' + (dashFilters.owner === w.id ? ' selected' : '') + '>' + AW.esc(en ? w.name_en : w.name_ar) + '</option>'; }).join('') +
          '</select></div>' +
        '</div>' +
      '</section>' +

      /* A. Acquisition & Outcome KPI Strip (Page 6/7 Pattern) */
      '<section class="sls-card" style="padding:0.95rem 1.1rem;"><div class="adm-acc-kpi-grid">' +
        kpis.map(function (k) {
          return '<button type="button" class="adm-acc-kpi-card" data-req-kpi="' + k.key + '" data-tip-title="' + AW.esc(en ? k.en : k.ar) + '" data-tip-body="' + AW.esc(en ? k.subEn : k.subAr) + '">' +
            '<div class="adm-acc-kpi-head"><span class="adm-acc-kpi-label">' + AW.esc(en ? k.en : k.ar) + '</span><span class="status-pill status-pill-gold">' + AW.formatNumber(k.pct) + '%</span></div>' +
            '<div class="adm-acc-kpi-value">' + AW.esc(typeof k.val === 'number' ? AW.formatNumber(k.val) : k.val) + '</div>' +
            '<div class="adm-acc-kpi-spark"><div class="adm-acc-kpi-spark-fill" style="width:' + Math.min(100, k.pct) + '%;"></div></div>' +
            '<div class="adm-acc-kpi-foot"><span class="adm-acc-kpi-sub">' + AW.esc(en ? k.subEn : k.subAr) + '</span></div>' +
          '</button>';
        }).join('') +
      '</div></section>' +

      /* B & C: Workforce Capacity + Marketing & Conversion Funnel */
      '<div class="adm-crt-2col-split">' +
        '<section class="sls-card" style="display:grid;gap:0.8rem;align-content:start;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
            '<div><h2 class="sls-card-title">' + AW.esc(en ? 'Conversion & Revenue Journey' : 'رحلة التحويل والعائد المالي') + '</h2>' +
            '<p class="sls-card-subtitle">' + AW.esc(en ? 'Distinguishes forecast potential from verified Page 6/7 financial outcomes.' : 'يفصل بوضوح بين القيمة المتوقعة والعائد الفعلي الموثق في صفحة ٦ و٧.') + '</p></div>' +
          '</div>' +
          '<div class="adm-req-funnel">' +
            funnelSteps.map(function (fs) {
              return '<div class="adm-req-funnel-row">' +
                '<span style="font-weight:600;">' + AW.esc(en ? fs.en : fs.ar) + '</span>' +
                '<div style="height:10px;border-radius:99px;background:var(--color-surface-secondary);overflow:hidden;"><div style="height:100%;width:' + fs.pct + '%;background:var(--color-primary);"></div></div>' +
                '<strong style="text-align:end;font-variant-numeric:tabular-nums;">' + AW.formatNumber(fs.n) + ' (' + AW.formatNumber(fs.pct) + '%)</strong>' +
              '</div>';
            }).join('') +
          '</div>' +
          '<div style="border-top:1px solid var(--color-border-subtle);padding-top:0.65rem;">' +
            '<h3 class="sls-card-title" style="font-size:0.92rem;margin-bottom:0.45rem;">' + AW.esc(en ? 'Leads & Bookings Trend (Last 4 Weeks)' : 'اتجاه الطلبات والحجوزات (آخر ٤ أسابيع)') + '</h3>' +
            '<svg viewBox="0 0 360 115" style="width:100%;height:auto;" role="img" aria-label="Leads Trend">' +
              '<line x1="28" y1="92" x2="345" y2="92" stroke="var(--color-border)"></line>' +
              st.trend.map(function (t, i) {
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
            '<h2 class="sls-card-title">' + AW.esc(en ? 'Workforce Availability & Workload' : 'جاهزية فريق المبيعات وتوازن الحمل') + '</h2>' +
            '<a href="admin-requests-distribution.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Manage Distribution' : 'إدارة التوزيع') + '</a>' +
          '</div>' +
          '<div style="display:flex;gap:0.45rem;flex-wrap:wrap;font-size:0.78rem;">' +
            '<span class="status-pill status-pill-navy">' + AW.esc((en ? 'Available: ' : 'متاح: ') + AW.formatNumber(availCount)) + '</span>' +
            '<span class="status-pill status-pill-gold">' + AW.esc((en ? 'Busy: ' : 'مشغول: ') + AW.formatNumber(busyCount)) + '</span>' +
            '<span class="status-pill status-pill-neutral">' + AW.esc((en ? 'Away/Offline: ' : 'بالخارج/غير متصل: ') + AW.formatNumber(awayOffCount)) + '</span>' +
          '</div>' +
          st.workforce.map(function (w) {
            var pct = Math.round((w.active / Math.max(1, w.capacity)) * 100);
            return '<div class="adm-crt-inner-card" style="display:grid;gap:0.3rem;padding:0.65rem 0.8rem;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;">' +
                '<strong>' + AW.esc(en ? w.name_en : w.name_ar) + '</strong>' + SH.statusPill(w.status, en) +
              '</div>' +
              '<div style="display:flex;justify-content:space-between;font-size:0.74rem;color:var(--color-text-muted);">' +
                '<span>' + AW.esc((en ? 'Active: ' : 'نشط: ') + AW.formatNumber(w.active) + '/' + AW.formatNumber(w.capacity)) + '</span>' +
                '<span>' + AW.esc((en ? 'Overdue: ' : 'متأخر: ') + AW.formatNumber(w.overdue) + ' • ' + (en ? 'Conv: ' : 'تحويل: ') + AW.formatNumber(w.convRate) + '%') + '</span>' +
              '</div>' +
              '<div class="adm-acc-kpi-spark"><div class="adm-acc-kpi-spark-fill" style="width:' + Math.min(100, pct) + '%;"></div></div>' +
            '</div>';
          }).join('') +
        '</section>' +
      '</div>' +

      /* E. Executive Alerts & AI Recommendations */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
          '<div><h2 class="sls-card-title">' + AW.esc(en ? 'Executive Alerts & Unified AI Recommendations' : 'التنبيهات التنفيذية وتوصيات الذكاء التسويقي AI') + '</h2>' +
          '<p class="sls-card-subtitle">' + AW.esc(en ? 'Marketing Manager + Media Buyer insights with explicit approval & confidence labels.' : 'تحليلات مدير التسويق ومشتري الإعلانات في نظام موحد مع توضيح الثقة والاعتماد.') + '</p></div>' +
          '<a href="admin-requests-ai.html" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Open AI Command Center' : 'فتح مركز الذكاء الاصطناعي') + '</a>' +
        '</div>' +
        '<div class="adm-usr-2col">' +
          st.aiActions.map(function (a) {
            return '<div class="adm-crt-inner-card" style="display:grid;gap:0.4rem;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.4rem;"><strong>' + AW.esc(en ? a.title_en : a.title_ar) + '</strong>' + SH.statusPill(a.status, en) + '</div>' +
              '<div style="font-size:0.78rem;"><strong>' + AW.esc(en ? 'Fact: ' : 'حقيقة موثقة: ') + '</strong>' + AW.esc(en ? a.fact_en : a.fact_ar) + '</div>' +
              '<div style="font-size:0.76rem;color:var(--color-text-muted);"><strong>' + AW.esc(en ? 'Forecast: ' : 'توقع تقديري: ') + '</strong>' + AW.esc(en ? a.forecast_en : a.forecast_ar) + '</div>' +
            '</div>';
          }).join('') +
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
  }

  window.AdminRequestsShell.register('dashboard', render);
})();
