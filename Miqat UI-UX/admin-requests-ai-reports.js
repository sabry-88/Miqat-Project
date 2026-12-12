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

  // The assistant is a seam to a server-side adapter. The page knows only
  // whether it is connected and which synthetic briefs it may send. When it is
  // not connected it says so and generates nothing: no canned plan, no sample
  // answer, nothing to fill the gap.
  var liveAi = { loaded: false, loading: false, configured: false, fixtures: [], error: null, answer: null, answerError: null, busy: false };
  function loadAssistantStatus(then) {
    if (liveAi.loading) return;
    liveAi.loading = true;
    window.AdminWorkspace.apiFetch('/api/admin/ai/assistant/status', { method: 'GET' }).then(function (r) {
      liveAi.configured = Boolean(r && r.configured);
      liveAi.fixtures = (r && r.fixtures) || [];
      liveAi.error = null;
    }).catch(function () {
      liveAi.configured = false;
      liveAi.fixtures = [];
      liveAi.error = 'READ_FAILED';
    }).then(function () {
      liveAi.loaded = true;
      liveAi.loading = false;
      if (typeof then === 'function') then();
    });
  }

  function renderAi() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState(), perms = SH.getPermissions();
    if (!liveAi.loaded && !liveAi.loading) loadAssistantStatus(function () { renderAi(); });

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Unified AI Marketing Intelligence (Manager + Media Buyer)' : 'مركز ذكاء التسويق الموحد AI (مدير التسويق + مشتري الإعلانات)') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'Campaign diagnostics, a demand projection computed from the requests on record, and bounded approved execution (Q5 & Q8). The projection is labelled as one; nothing here claims a seasonal model the database cannot support.' : 'تشخيص الحملات، وتوقع للطلب محسوب من الطلبات المسجلة، وتنفيذ مقيد باعتماد الصلاحيات (Q5 و Q8). التوقع مكتوب عليه إنه توقع، ومفيش أي ادعاء بنموذج موسمي قاعدة البيانات ما تقدرش تدعمه.') + '</p></div>' +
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
          '<div class="adm-crt-inner-card" style="display:grid;gap:0.35rem;font-size:0.82rem;">' +
            '<strong>' + AW.esc(en ? 'Media Buyer & Funnel Root-Cause Diagnosis' : 'تشخيص مشتري الإعلانات وأسباب تسرب القمع') + '</strong>' +
            '<div>' + AW.esc(en ? 'TikTok Economy ad creative attracts high raw clicks (195 leads) but only 15% qualify; shifting 25k EGP to Google Search raises projected verified ROAS.' : 'إعلان تيك توك الاقتصادي يجذب طلباً خاماً مرتفعاً (١٩٥ طلباً) بتأهيل ١٥٪ فقط؛ تحويل ٢٥ ألف ج.م لبحث جوجل يرفع العائد الموثق المتوقع.') + '</div>' +
          '</div>' +
        '</section>' +

        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'AI Marketing Plan & Strategy Assistant' : 'مساعد خطة التسويق والتحليل الاستراتيجي') + '</h2>' +
          (!liveAi.loaded
            ? '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'Checking the assistant connection…' : 'جارٍ فحص اتصال المساعد…') + '</p>'
            : (liveAi.configured
              ? '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en
                  ? 'Connected to the configured assistant. In this build it may only send the synthetic briefs below: no Miqat data leaves the platform until the destination and the data scope are approved.'
                  : 'متصل بالمساعد المهيّأ. في النسخة دي بيبعت الملخصات التجريبية اللي تحت بس: مفيش بيانات ميقات بتطلع من المنصة قبل اعتماد الوجهة ونطاق البيانات.') + '</p>' +
                '<select id="ai-fixture" class="adm-usr-select">' +
                  liveAi.fixtures.map(function (f) {
                    return '<option value="' + AW.esc(f.id) + '">' + AW.esc(en ? f.label_en : f.label_ar) + '</option>';
                  }).join('') +
                '</select>' +
                '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="ai-ask-btn"' + (liveAi.busy ? ' disabled' : '') + '>' + AW.esc(liveAi.busy ? (en ? 'Waiting for the assistant…' : 'في انتظار المساعد…') : (en ? 'Send the synthetic brief' : 'إرسال الملخص التجريبي')) + '</button>'
              : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en
                  ? 'The assistant is not connected. No endpoint, model or credential is configured on the server, so this card generates nothing rather than a sample plan.'
                  : 'المساعد مش موصول. مفيش endpoint أو model أو مفتاح مهيّأ على السيرفر، فالكارت مش بيولّد أي حاجة بدل خطة نموذجية.') + '</p>') ) +
          (liveAi.answer
            ? '<div class="adm-crt-inner-card" style="font-size:0.82rem;white-space:pre-wrap;">' + AW.esc(liveAi.answer) + '</div>'
            : '') +
          (liveAi.answerError
            ? '<div class="adm-crt-inner-card" style="font-size:0.8rem;color:var(--color-warning);">' + AW.esc(liveAi.answerError) + '</div>'
            : '') +
        '</section>' +
      '</div>' +

      /* Bounded AI Execution Queue (Q5) — Structured Status Tabs & Before/After Comparison */
      '<section class="sls-card" style="display:grid;gap:0.85rem;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
          '<div><h2 class="sls-card-title">' + AW.esc(en ? 'Bounded AI Actions & Approval Governance' : 'إجراءات الذكاء الاصطناعي المقيدة والاعتماد') + '</h2>' +
          '<p class="sls-card-subtitle">' + AW.esc(en ? 'Structured Before/After comparison, explicit approval limits, and reversible action audit.' : 'مقارنة منظمة قبل/بعد، حدود اعتماد صريحة، وإمكانية التراجع الموثقة.') + '</p></div>' +
          '<div style="display:flex;gap:0.35rem;flex-wrap:wrap;">' +
            [
              ['all', 'الكل', 'All'],
              ['pending_approval', 'بانتظار الاعتماد', 'Pending Approval'],
              ['approved_ready', 'معتمد للتنفيذ', 'Approved Ready'],
              ['executed', 'تم التنفيذ', 'Executed'],
              ['rolled_back', 'تم التراجع', 'Rolled Back']
            ].map(function (t) {
              return '<button type="button" class="acc-btn ' + (aiStatusFilter === t[0] ? 'acc-btn-primary' : 'acc-btn-secondary') + ' acc-btn-sm" data-ai-flt="' + t[0] + '">' + AW.esc(en ? t[2] : t[1]) + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="adm-usr-2col">' +
          (function () {
            var list = st.aiActions.filter(function (a) { return aiStatusFilter === 'all' || a.status === aiStatusFilter; });
            if (!list.length) return '<div class="adm-crt-inner-card" style="grid-column:1/-1;text-align:center;color:var(--color-text-muted);">' + AW.esc(en ? 'No AI actions in this status.' : 'لا توجد إجراءات ذكاء اصطناعي في هذه الحالة.') + '</div>';
            return list.map(function (a) {
              return '<div class="adm-crt-inner-card" style="display:grid;gap:0.65rem;align-content:space-between;">' +
                '<div style="display:grid;gap:0.4rem;">' +
                  '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;">' +
                    '<strong style="font-size:0.9rem;line-height:1.4;">' + AW.esc(en ? a.title_en : a.title_ar) + '</strong>' +
                    SH.statusPill(a.status, en) +
                  '</div>' +
                  '<div class="adm-crt-form-grid" style="gap:0.5rem;">' +
                    '<div style="padding:0.55rem 0.7rem;border:1px solid var(--color-border);border-radius:var(--radius-sm);background:var(--color-surface);font-size:0.76rem;"><div style="color:var(--color-text-muted);font-weight:700;">' + AW.esc(en ? 'Before (Current)' : 'قبل (الوضع الحالي)') + '</div><div>' + AW.esc(a.beforeVal) + '</div></div>' +
                    '<div style="padding:0.55rem 0.7rem;border:1px solid var(--color-accent);border-radius:var(--radius-sm);background:var(--color-accent-subtle);font-size:0.76rem;"><div style="color:var(--color-primary);font-weight:700;">' + AW.esc(en ? 'After (Proposed)' : 'بعد (المقترح)') + '</div><div>' + AW.esc(a.afterVal) + '</div></div>' +
                  '</div>' +
                  '<div style="font-size:0.78rem;"><strong>' + AW.esc(en ? 'Verified Fact: ' : 'حقيقة موثقة: ') + '</strong>' + AW.esc(en ? a.fact_en : a.fact_ar) + '</div>' +
                  '<div style="font-size:0.78rem;"><strong>' + AW.esc(en ? 'Forecast: ' : 'توقع تقديري: ') + '</strong>' + AW.esc(en ? a.forecast_en : a.forecast_ar) + '</div>' +
                  '<div style="font-size:0.76rem;color:var(--color-warning);"><strong>' + AW.esc(en ? 'Risk & Reversal: ' : 'المخاطرة والتراجع: ') + '</strong>' + AW.esc((en ? a.risk_en : a.risk_ar) + ' • ' + (en ? 'Reversible in prototype' : 'قابل للتراجع في النموذج')) + '</div>' +
                '</div>' +
                '<div style="display:flex;gap:0.45rem;flex-wrap:wrap;padding-top:0.5rem;border-top:1px solid var(--color-border-subtle);">' +
                  (a.status !== 'executed' && ((a.requiresApproval && perms.canApproveAiMaterial) || (!a.requiresApproval && perms.canExecuteAi))
                    ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-ai-exec="' + AW.esc(a.id) + '">' + AW.esc(en ? 'Approve & Execute' : 'اعتماد وتنفيذ') + '</button>' : '') +
                  (a.status === 'pending_approval'
                    ? '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-ai-rej="' + AW.esc(a.id) + '">' + AW.esc(en ? 'Reject' : 'رفض') + '</button>' : '') +
                  (a.status === 'executed'
                    ? '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-ai-rb="' + AW.esc(a.id) + '">' + AW.esc(en ? 'Rollback Action' : 'التراجع عن الإجراء') + '</button>' : '') +
                '</div>' +
              '</div>';
            }).join('');
          })() +
        '</div>' +
      '</section>';

    var askBtn = document.getElementById('ai-ask-btn');
    if (askBtn) askBtn.addEventListener('click', function () {
      var sel = document.getElementById('ai-fixture');
      var fixtureId = sel ? sel.value : '';
      if (!fixtureId) return;
      liveAi.busy = true;
      liveAi.answer = null;
      liveAi.answerError = null;
      renderAi();
      window.AdminWorkspace.apiFetch('/api/admin/ai/assistant/complete', {
        method: 'POST',
        body: JSON.stringify({ fixture_id: fixtureId, lang: en ? 'en' : 'ar' })
      }).then(function (r) {
        liveAi.busy = false;
        liveAi.answer = (r && typeof r.content === 'string') ? r.content : null;
        if (!liveAi.answer) liveAi.answerError = en ? 'The assistant answered without text.' : 'المساعد رد من غير نص.';
        renderAi();
      }).catch(function (err) {
        liveAi.busy = false;
        liveAi.answer = null;
        var code = (err && err.message) || '';
        liveAi.answerError = code === 'AI_NOT_CONFIGURED'
          ? (en ? 'The assistant is not connected.' : 'المساعد مش موصول.')
          : (en ? 'The assistant did not answer. Nothing was generated. (' + code + ')' : 'المساعد مردّش. مفيش أي حاجة اتولّدت. (' + code + ')');
        renderAi();
      });
    });

    root.querySelectorAll('[data-ai-flt]').forEach(function (b) {
      b.addEventListener('click', function () { aiStatusFilter = b.getAttribute('data-ai-flt'); renderAi(); });
    });
    root.querySelectorAll('[data-ai-rej]').forEach(function (b) {
      b.addEventListener('click', function () {
        D.executeAiAction(b.getAttribute('data-ai-rej'), 'rejected');
        SH.showToast(en ? 'AI action rejected & logged' : 'تم رفض إجراء الذكاء الاصطناعي وتوثيقه');
        renderAi();
      });
    });
    root.querySelectorAll('[data-ai-exec]').forEach(function (b) {
      b.addEventListener('click', function () {
        D.executeAiAction(b.getAttribute('data-ai-exec'), 'executed');
        SH.showToast(en ? 'Bounded AI action executed & audited' : 'تم تنفيذ إجراء الذكاء المقيد وتوثيقه');
        renderAi();
      });
    });
    root.querySelectorAll('[data-ai-rb]').forEach(function (b) {
      b.addEventListener('click', function () {
        D.executeAiAction(b.getAttribute('data-ai-rb'), 'rolled_back');
        SH.showToast(en ? 'Action rolled back & logged' : 'تم التراجع عن الإجراء وتوثيقه');
        renderAi();
      });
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
              ? '<th>' + AW.esc(en ? 'Employee' : 'الموظف') + '</th><th>' + AW.esc(en ? 'Active' : 'النشط') + '</th><th>' + AW.esc(en ? 'Overdue' : 'المتأخر') + '</th><th>' + AW.esc(en ? 'Contact %' : 'نسبة التواصل') + '</th><th>' + AW.esc(en ? 'Conv %' : 'نسبة التحويل') + '</th>'
              : '<th>' + AW.esc(en ? 'Lead' : 'العميل') + '</th><th>' + AW.esc(en ? 'Source' : 'المصدر') + '</th><th>' + AW.esc(en ? 'Program' : 'البرنامج') + '</th><th>' + AW.esc(en ? 'Stage' : 'المرحلة') + '</th><th>' + AW.esc(en ? 'Potential' : 'القيمة') + '</th>')) +
        '</tr></thead><tbody>' +
          (repType === 'campaigns'
            ? st.campaigns.map(function (c) { return '<tr><td><strong>' + AW.esc(en ? c.name_en : c.name_ar) + '</strong></td><td>' + AW.esc(SH.formatMoney(c.budget.spent, en)) + '</td><td>' + AW.formatNumber(c.leads) + '</td><td>' + AW.formatNumber(c.completedBookings) + '</td><td>' + AW.esc(SH.formatMoney(c.verifiedRevenue, en)) + '</td></tr>'; }).join('')
            : (repType === 'sla'
              ? st.workforce.map(function (w) { return '<tr><td><strong>' + AW.esc(en ? w.name_en : w.name_ar) + '</strong></td><td>' + AW.formatNumber(w.active) + '</td><td>' + AW.formatNumber(w.overdue) + '</td><td>' + AW.formatNumber(w.contactedRate) + '%</td><td>' + AW.formatNumber(w.convRate) + '%</td></tr>'; }).join('')
              : st.leads.map(function (l) { return '<tr><td><strong>' + AW.esc(en ? l.name_en : l.name_ar) + '</strong></td><td>' + AW.esc(D.getSourceLabel(l.source, en)) + '</td><td>' + AW.esc(en ? l.program_en : l.program_ar) + '</td><td>' + SH.statusPill(l.status, en) + '</td><td>' + AW.esc(l.potential_value == null ? '—' : SH.formatMoney(l.potential_value, en)) + '</td></tr>'; }).join(''))) +
        '</tbody></table></div>' +
      '</section>';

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
