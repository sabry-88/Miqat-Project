/* ==========================================================================
   Miqat Admin Workspace — Page 9: Unified AI Marketing, Reports & Comparison
   ========================================================================== */
(function () {
  'use strict';

  var DEMO_AR = 'بيانات تجريبية';
  var DEMO_EN = 'Demo data';
  // Opens on the register that is read from the database. The other two
  // datasets are still prototype and cannot be exported.
  var repType = 'leads';
  var aiStatusFilter = 'all';
  // No month is preselected: the page opens on the two newest months that hold requests.
  var cmpPeriodA = null;
  var cmpPeriodB = null;

  function renderAi() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState(), perms = SH.getPermissions();

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Unified AI Marketing Intelligence (Manager + Media Buyer)' : 'مركز ذكاء التسويق الموحد AI (مدير التسويق + مشتري الإعلانات)') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'A demand projection computed from the requests on record, and nothing else: no model is connected, no AI action is stored, and the projection is labelled as one rather than presented as a seasonal model the database cannot support.' : 'توقع للطلب محسوب من الطلبات المسجلة، ولا شيء غيره: لا يوجد نموذج مربوط، ولا إجراء ذكاء اصطناعي مخزَّن، والتوقع مكتوب عليه أنه توقع لا نموذج موسمي لا تدعمه قاعدة البيانات.') + '</p></div>' +
        '<div class="adm-usr-header-actions"><a href="admin-daily-requests.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Back to Dashboard' : 'العودة للوحة') + '</a></div>' +
      '</div>' +

      /* Seasonal Hajj & Umrah Intelligence + Forecasts */
      '<div class="adm-crt-2col-split">' +
        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Demand Projection from Request History (a projection, not a measurement)' : 'توقع الطلب من سجل الطلبات (تقدير وليس قياس)') + '</h2>' +
          (function () {
            // A projection computed from the requests the database returned: the
            // average number of requests per week over the last eight weeks, and
            // the average number that reached a booked status. No seasonal claim
            // is made, because no table records seasonality.
            var reqs = (st.requests || []).filter(function (r) { return r.created_at; });
            if (!reqs.length) {
              return '<div class="adm-crt-inner-card" style="font-size:0.82rem;">' + AW.esc(en ? 'The requests table holds no row yet, so there is nothing to project from.' : 'جدول الطلبات مفيهوش صفوف لسه، فمفيش حاجة يتوقع منها.') + '</div>';
            }
            var now = Date.now();
            var weekMs = 7 * 24 * 60 * 60 * 1000;
            var weeks = 0, total = 0, booked = 0;
            for (var w = 0; w < 8; w++) {
              var from = now - (w + 1) * weekMs;
              var to = now - w * weekMs;
              var inWeek = reqs.filter(function (r) {
                var t = new Date(r.created_at).getTime();
                return t >= from && t < to;
              });
              if (inWeek.length || w < 2) weeks++;
              total += inWeek.length;
              booked += inWeek.filter(function (r) { return String(r.status || '').toLowerCase().indexOf('book') !== -1 || String(r.status || '').toLowerCase() === 'completed'; }).length;
            }
            var perWeek = weeks ? (total / weeks) : 0;
            var bookedPerWeek = weeks ? (booked / weeks) : 0;
            return '<div class="adm-crt-inner-card" style="display:grid;gap:0.35rem;font-size:0.82rem;">' +
              '<strong>' + AW.esc(en ? ('Next four weeks: about ' + Math.round(perWeek * 4) + ' requests') : ('الأربع أسابيع القادمة: حوالي ' + AW.formatNumber(Math.round(perWeek * 4)) + ' طلب')) + '</strong>' +
              '<div>' + AW.esc(en
                ? ('Based on ' + AW.formatNumber(total) + ' requests over ' + weeks + ' week(s), an average of ' + perWeek.toFixed(1) + ' per week, of which ' + bookedPerWeek.toFixed(1) + ' reached a booked status.')
                : ('محسوب من ' + AW.formatNumber(total) + ' طلب على ' + AW.formatNumber(weeks) + ' أسبوع، بمتوسط ' + perWeek.toFixed(1) + ' في الأسبوع، منهم ' + bookedPerWeek.toFixed(1) + ' وصلوا لحالة محجوز.')) + '</div>' +
              '<div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(en ? 'A straight-line average of the recorded weeks, not a seasonal model: no table records seasonality.' : 'متوسط خطي على الأسابيع المسجلة، وليس نموذج موسمي: مفيش جدول بيسجل الموسمية.') + '</div>' +
            '</div>';
          })() +
        '</section>' +

        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'AI Marketing Plan & Strategy Assistant' : 'مساعد خطة التسويق والتحليل الاستراتيجي') + '</h2>' +
          '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en
            ? 'Not shown: no model or provider is connected in this build and no table stores a plan, so this panel produces no recommendation rather than an invented one.'
            : 'غير معروض: لا يوجد نموذج أو مزوّد مربوط في هذا الإصدار ولا جدول يحفظ خطة، فهذه اللوحة لا تُنتج توصية بدلاً من توصية مُختلقة.') + '</p>' +
        '</section>' +
      '</div>' +

      /* Bounded AI actions. There is no actions table and no route behind this
         queue, so it draws no row and offers no control: an approve, reject or
         rollback button here would write nothing. */
      '<section class="sls-card" style="display:grid;gap:0.85rem;">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Bounded AI Actions & Approval Governance' : 'إجراءات الذكاء الاصطناعي المقيدة والاعتماد') + '</h2>' +
        '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en
          ? 'Not shown: no AI actions table and no route exist, so no action can be approved, executed or rolled back from here. Nothing on this screen is an action the database knows about.'
          : 'غير معروض: لا يوجد جدول لإجراءات الذكاء الاصطناعي ولا مسار، فلا يمكن اعتماد إجراء أو تنفيذه أو التراجع عنه من هنا. لا شيء في هذه الشاشة إجراء تعرفه قاعدة البيانات.') + '</p>' +
      '</section>';


  }

  // The sales desk, read from /api/admin/workforce: the same route the live
  // workforce card and the dashboard filter use.
  var liveDesk = { loaded: false, loading: false, rows: null };
  function loadDesk(then) {
    var AW = window.AdminWorkspace;
    if (!AW || !AW.apiFetch || liveDesk.loading) return;
    liveDesk.loading = true;
    AW.apiFetch('/api/admin/workforce', { method: 'GET' }).then(function (res) {
      liveDesk.rows = (res && res.data && Array.isArray(res.data.employees)) ? res.data.employees : [];
    }).catch(function () { liveDesk.rows = null; }).then(function () {
      liveDesk.loaded = true;
      liveDesk.loading = false;
      if (typeof then === 'function') then();
    });
  }

  function renderReports() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState(), perms = SH.getPermissions();

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Acquisition, SLA & Marketing Reports' : 'تقارير الاستحواذ وSLA والأداء التسويقي') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'Custom report builder with working CSV export and print/PDF view.' : 'منشئ تقارير مخصص مع تصدير CSV فعلي وطباعة/حفظ PDF.') + '</p></div>' +
        '<div class="adm-usr-header-actions">' +
          '<a href="admin-requests-compare.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Period Comparison' : 'مقارنة الفترات') + '</a>' +
          (perms.canExport
            ? (repType === 'leads'
              ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="rep-csv">' + AW.esc(en ? 'Export CSV' : 'تصدير CSV') + '</button>'
              : '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="rep-csv" disabled aria-disabled="true" title="' + AW.esc(en ? 'This dataset is still prototype, so there is nothing real to export yet.' : 'هذه المجموعة ما زالت تجريبية، فلا يوجد ما يُصدَّر بعد.') + '">' + AW.esc(en ? 'Export CSV (not available for this dataset)' : 'تصدير CSV (غير متاح لهذه المجموعة)') + '</button>')
            : '') +
          '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="rep-print">' + AW.esc(en ? 'Print / PDF' : 'طباعة / PDF') + '</button>' +
        '</div>' +
      '</div>' +

      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">' +
          '<label class="adm-usr-kpi-label" for="rep-kind">' + AW.esc(en ? 'Report Dataset:' : 'نوع التقرير:') + '</label>' +
          '' +
          '<select id="rep-kind" class="adm-usr-select" style="max-width:260px;">' +
            '<option value="campaigns"' + (repType === 'campaigns' ? ' selected' : '') + '>' + AW.esc(en ? 'Campaigns & Verified ROAS' : 'الحملات والعائد الموثق') + '</option>' +
            '<option value="sla"' + (repType === 'sla' ? ' selected' : '') + '>' + AW.esc(en ? 'Sales Workforce & SLA' : 'أداء الموظفين و SLA') + '</option>' +
            '<option value="leads"' + (repType === 'leads' ? ' selected' : '') + '>' + AW.esc(en ? 'Leads Acquisition Register' : 'سجل الاستحواذ والطلبات') + '</option>' +
          '</select>' +
        '</div>' +
        '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
          (repType === 'campaigns'
            ? '<th>' + AW.esc(en ? 'Campaign' : 'الحملة') + '</th><th>' + AW.esc(en ? 'Spend' : 'الإنفاق') + '</th><th>' + AW.esc(en ? 'Leads' : 'الطلبات') + '</th><th>' + AW.esc(en ? 'Completed' : 'المكتمل') + '</th><th>' + AW.esc(en ? 'Verified Revenue' : 'العائد الموثق') + '</th>'
            : (repType === 'sla'
              ? '<th>' + AW.esc(en ? 'Employee' : 'الموظف') + '</th><th>' + AW.esc(en ? 'Open requests' : 'طلبات مفتوحة') + '</th><th>' + AW.esc(en ? 'Overdue clocks' : 'ساعات متأخرة') + '</th><th>' + AW.esc(en ? 'Calls today' : 'مكالمات اليوم') + '</th><th>' + AW.esc(en ? 'Conversion %' : 'نسبة التحويل') + '</th>'
              : '<th>' + AW.esc(en ? 'Lead' : 'العميل') + '</th><th>' + AW.esc(en ? 'Source' : 'المصدر') + '</th><th>' + AW.esc(en ? 'Program' : 'البرنامج') + '</th><th>' + AW.esc(en ? 'Stage' : 'المرحلة') + '</th><th>' + AW.esc(en ? 'Potential' : 'القيمة') + '</th>')) +
        '</tr></thead><tbody>' +
          (repType === 'campaigns'
            ? st.campaigns.map(function (c) { return '<tr><td><strong>' + AW.esc(en ? c.name_en : c.name_ar) + '</strong></td><td>' + AW.esc(SH.formatMoney(c.budget.spent, en)) + '</td><td>' + AW.formatNumber(c.leads) + '</td><td>' + AW.formatNumber(c.completedBookings) + '</td><td>' + AW.esc(SH.formatMoney(c.verifiedRevenue, en)) + '</td></tr>'; }).join('')
            : (repType === 'sla'
              ? ((liveDesk.rows === null && liveDesk.loaded)
                ? '<tr><td colspan="5">' + AW.esc(en ? 'The sales desk could not be read from the database.' : 'تعذّرت قراءة مكتب المبيعات من قاعدة البيانات.') + '</td></tr>'
                : (!liveDesk.loaded
                  ? '<tr><td colspan="5">' + AW.esc(en ? 'Reading the sales desk…' : 'جارٍ قراءة مكتب المبيعات…') + '</td></tr>'
                  : ((liveDesk.rows || []).length
                    ? liveDesk.rows.map(function (w) {
                        return '<tr><td><strong>' + AW.esc(en ? (w.name_en || w.name_ar) : (w.name_ar || w.name_en)) + '</strong></td>' +
                          '<td>' + AW.esc(w.open_assignments == null ? '—' : String(w.open_assignments)) + '</td>' +
                          '<td>' + AW.esc(w.clocks_overdue == null ? '—' : String(w.clocks_overdue)) + '</td>' +
                          '<td>' + AW.esc(w.calls_today == null ? '—' : String(w.calls_today)) + '</td>' +
                          '<td>' + AW.esc(w.conversion_percent == null ? '—' : w.conversion_percent + '%') + '</td></tr>';
                      }).join('')
                    : '<tr><td colspan="5">' + AW.esc(en ? 'No sales employee on the desk yet.' : 'لا يوجد موظفو مبيعات بعد.') + '</td></tr>')))
              : st.leads.map(function (l) { return '<tr><td><strong>' + AW.esc(en ? l.name_en : l.name_ar) + '</strong></td><td>' + AW.esc(D.getSourceLabel(l.source, en)) + '</td><td>' + AW.esc(en ? l.program_en : l.program_ar) + '</td><td>' + SH.statusPill(l.status, en) + '</td><td>' + AW.esc(l.potential_value == null ? (en ? 'not recorded' : 'غير مسجّل') : SH.formatMoney(l.potential_value, en)) + '</td></tr>'; }).join(''))) +
        '</tbody></table></div>' +
        // The register has no column for what a request is worth: a request names
        // a program, and the program's price lives on its offers. So the column
        // says not recorded instead of showing a figure nothing stores.
        (repType === 'leads'
          ? '<p class="sls-card-desc">' + AW.esc(en
            ? 'The value column is empty because no table stores what a single request is worth: the request names a program, and the program is priced on its offers, not on the request.'
            : 'خانة القيمة فاضية لأن مفيش جدول بيحفظ قيمة الطلب نفسه: الطلب بيسمّي البرنامج، وسعر البرنامج على عروضه مش على الطلب.') + '</p>'
          : '') +
      '</section>';

    if (repType === 'sla' && !liveDesk.loaded && !liveDesk.loading) {
      loadDesk(function () { renderReports(); });
    }
    document.getElementById('rep-kind').addEventListener('change', function (e) { repType = e.target.value; renderReports(); });
    document.getElementById('rep-print').addEventListener('click', function () { window.print(); });
    var csvBtn = document.getElementById('rep-csv');
    if (csvBtn && repType === 'leads') {
      csvBtn.addEventListener('click', function () {
        var csv = '\uFEFFID,Name,Program,Source,Status,Potential\n' + st.leads.map(function (l) {
          return [l.id, '"' + (en ? l.name_en : l.name_ar) + '"', '"' + (en ? l.program_en : l.program_ar) + '"', l.source, l.status, (l.potential_value == null ? '' : l.potential_value)].join(',');
        }).join('\n');
        var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'miqat-daily-requests-' + repType + '.csv';
        a.click();
        SH.showToast(en ? 'CSV exported' : 'تم تصدير ملف CSV بنجاح');
      });
    }
  }

  function renderCompare() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, SH = window.AdminRequestsShell, D = window.AdminRequestsData;
    if (!root || !AW || !SH || !D) return;
    var en = AW.isEn();
    // The periods are the months the requests themselves fall in, and every count
    // is counted from those requests. Nothing here is a stored sample.
    var st = D.getState();
    var MONTH_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    var monthOf = function (iso) {
      var d = new Date(iso);
      return isNaN(d.getTime()) ? null : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    };
    var bucket = {};
    st.leads.forEach(function (l) {
      var key = monthOf(l.created_at);
      if (!key) return;
      var b = bucket[key] || (bucket[key] = { leads: 0, qualified: 0, bookings: 0, completed: 0 });
      b.leads++;
      if (['qualified', 'opportunity', 'booking_in_progress', 'booked', 'completed'].indexOf(l.status) >= 0) b.qualified++;
      if (l.status === 'booked' || l.status === 'completed') b.bookings++;
      if (l.status === 'completed') b.completed++;
    });
    var keys = Object.keys(bucket).sort().reverse();
    var catalog = {};
    keys.forEach(function (k) {
      var parts = k.split('-');
      catalog[k] = Object.assign({}, bucket[k], {
        ar: MONTH_AR[Number(parts[1]) - 1] + ' ' + parts[0],
        en: new Date(Number(parts[0]), Number(parts[1]) - 1, 1).toLocaleString('en-US', { month: 'short' }) + ' ' + parts[0]
      });
    });
    if (!keys.length) {
      root.innerHTML = '<div class="sls-card adm-usr-header"><div><h1 class="acc-page-title">' + AW.esc(en ? 'Period Comparison' : 'مقارنة الفترات') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'No request in the database yet, so there is nothing to compare.' : 'لا يوجد طلب في قاعدة البيانات بعد، فلا شيء للمقارنة.') + '</p></div></div>';
      return;
    }
    var pA = catalog[cmpPeriodA] || catalog[keys[0]];
    var pB = catalog[cmpPeriodB] || catalog[keys[1] || keys[0]];
    var rows = [
      { ar: 'إجمالي الطلبات', en: 'Total requests', a: pA.leads, b: pB.leads, fmt: 'num' },
      { ar: 'مؤهل أو أبعد', en: 'Qualified or further', a: pA.qualified, b: pB.qualified, fmt: 'num' },
      { ar: 'قيد الحجز أو محجوز', en: 'Booking in progress or booked', a: pA.bookings, b: pB.bookings, fmt: 'num' },
      { ar: 'مكتمل', en: 'Completed', a: pA.completed, b: pB.completed, fmt: 'num' }
    ];

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Independent Period Comparison — Acquisition & Marketing' : 'صفحة مقارنة الفترات المستقلة — الاستحواذ والتسويق') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'Compare two selected periods across leads, qualification, completed bookings, spend, and verified outcomes.' : 'مقارنة شاملة بين فترتين عبر الطلبات والتأهيل والحجوزات المكتملة والإنفاق والعائد الموثق.') + '</p></div>' +
        '<div class="adm-usr-header-actions"><a href="admin-daily-requests.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Back to Dashboard' : 'العودة للوحة') + '</a></div>' +
      '</div>' +

      '<section class="sls-card" style="display:grid;gap:0.85rem;">' +
        '<div class="adm-crt-form-grid">' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="cmp-pa">' + AW.esc(en ? 'Selected Period (A)' : 'الفترة المختارة (أ)') + '</label><select id="cmp-pa" class="adm-usr-select">' +
            Object.keys(catalog).map(function (k) { return '<option value="' + k + '"' + (cmpPeriodA === k ? ' selected' : '') + '>' + AW.esc(en ? catalog[k].en : catalog[k].ar) + '</option>'; }).join('') +
          '</select></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label" for="cmp-pb">' + AW.esc(en ? 'Comparison Period (B)' : 'فترة المقارنة (ب)') + '</label><select id="cmp-pb" class="adm-usr-select">' +
            Object.keys(catalog).map(function (k) { return '<option value="' + k + '"' + (cmpPeriodB === k ? ' selected' : '') + '>' + AW.esc(en ? catalog[k].en : catalog[k].ar) + '</option>'; }).join('') +
          '</select></div>' +
        '</div>' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Requests, month against month' : 'الطلبات شهراً مقابل شهر') + '' + '</h2>' +
        '<p class="sls-card-subtitle">' + AW.esc(en ? 'Counted from the requests in each month. Ad spend and verified revenue are not compared here because the database holds neither yet.' : 'محسوبة من الطلبات في كل شهر. لا تُقارن هنا قيمة الإنفاق الإعلاني ولا العائد الموثق لأن قاعدة البيانات لا تحملهما بعد.') + '</p>' +
        '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
          '<th>' + AW.esc(en ? 'Metric' : 'المؤشر') + '</th>' +
          '<th>' + AW.esc(en ? pA.en : pA.ar) + '</th>' +
          '<th>' + AW.esc(en ? pB.en : pB.ar) + '</th>' +
          '<th>' + AW.esc(en ? 'Variance' : 'الفرق والنسبة') + '</th>' +
        '</tr></thead><tbody>' +
          rows.map(function (r) {
            var diff = r.a - r.b;
            var pct = r.b ? Math.round((diff / r.b) * 100) : 0;
            var fmt = function (v) { return r.fmt === 'money' ? SH.formatMoney(v, en) : AW.formatNumber(v); };
            return '<tr><td><strong>' + AW.esc(en ? r.en : r.ar) + '</strong></td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(fmt(r.a)) + '</td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(fmt(r.b)) + '</td>' +
              '<td><span class="status-pill ' + (diff >= 0 ? 'status-pill-navy' : 'status-pill-gold') + '">' + AW.esc((diff >= 0 ? '+' : '') + fmt(diff) + ' (' + (pct >= 0 ? '+' : '') + AW.formatNumber(pct) + '%)') + '</span></td></tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>';

    document.getElementById('cmp-pa').addEventListener('change', function (e) { cmpPeriodA = e.target.value; renderCompare(); });
    document.getElementById('cmp-pb').addEventListener('change', function (e) { cmpPeriodB = e.target.value; renderCompare(); });
  }

  window.AdminRequestsShell.register('ai', renderAi);
  window.AdminRequestsShell.register('reports', renderReports);
  window.AdminRequestsShell.register('compare', renderCompare);

  // The demand projection is computed from st.requests, the rows the requests
  // route returned; the card says on itself that it is a projection, not a
  // measurement.
  if (window.MiqatCardSources) {
    ['توقع الطلب من سجل الطلبات', 'Demand Projection from Request History'].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: ['requests'], prototype: [] });
    });
  }
})();
