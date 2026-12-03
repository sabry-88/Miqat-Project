/* ==========================================================================
   Miqat Admin Workspace — Page 9: Distribution & SLA, Marketing, Automation & Integrations
   ========================================================================== */
(function () {
  'use strict';

  function renderDistribution() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState(), perms = SH.getPermissions();
    var unassigned = st.leads.filter(function (l) { return !l.owner_id; });
    var overdue = st.leads.filter(function (l) { return l.sla_overdue; });

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Lead Distribution Center & 2-Hour Working SLA' : 'مركز توزيع العملاء ومراقبة مهلة ساعتين عمل SLA') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'Manual assignment active (Q4). Automatic assignment rules remain configurable for later activation.' : 'وضع التشغيل الحالي: التوزيع اليدوي (Q4). قواعد التوزيع التلقائي محفوظة وجاهزة للتفعيل لاحقاً.') + '</p></div>' +
        '<div class="adm-usr-header-actions"><a href="admin-daily-requests.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Back to Dashboard' : 'العودة للوحة') + '</a></div>' +
      '</div>' +

      /* Working Hours & SLA Policy */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Working Hours, SLA & Acceptance Window Configuration' : 'إعدادات ساعات العمل ومهلة SLA ونافذة القبول') + '</h2>' +
          '<span class="status-pill status-pill-navy">' + AW.esc(st.slaConfig.autoAssignEnabled ? (en ? 'Auto-Assign: ON' : 'التوزيع التلقائي: مفعل') : (en ? 'Mode: Manual Assignment (Approved Start)' : 'الوضع: توزيع يدوي مبدئياً')) + '</span>' +
        '</div>' +
        '<div class="adm-crt-filter-grid">' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label">' + AW.esc(en ? 'SLA Threshold (Working Hours)' : 'مهلة الرد (ساعات عمل)') + '</label><input type="number" id="sla-hrs" class="adm-usr-input" value="' + st.slaConfig.slaHours + '"></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label">' + AW.esc(en ? 'Acceptance Window (Min)' : 'نافذة القبول (دقيقة)') + '</label><input type="number" id="sla-win" class="adm-usr-input" value="' + st.slaConfig.acceptanceWindowMin + '"></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label">' + AW.esc(en ? 'Work Start' : 'بداية الدوام') + '</label><input type="text" id="sla-ws" class="adm-usr-input" value="' + AW.esc(st.slaConfig.workStart) + '"></div>' +
          '<div class="adm-crt-field"><label class="adm-usr-kpi-label">' + AW.esc(en ? 'Work End' : 'نهاية الدوام') + '</label><input type="text" id="sla-we" class="adm-usr-input" value="' + AW.esc(st.slaConfig.workEnd) + '"></div>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
          '<label class="adm-usr-check-label" style="display:inline-flex;align-items:center;gap:0.4rem;width:auto;"><input type="checkbox" class="adm-usr-check" id="sla-auto"' + (st.slaConfig.autoAssignEnabled ? ' checked' : '') + '><span>' + AW.esc(en ? 'Enable Future Automatic Assignment Rules (Inactive by default)' : 'تفعيل التوزيع التلقائي المستقبلي (معطل افتراضياً حسب القرار ٤)') + '</span></label>' +
          '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="sla-save">' + AW.esc(en ? 'Save Policy' : 'حفظ السياسة') + '</button>' +
        '</div>' +
      '</section>' +

      /* Unassigned & Overdue Queues */
      '<div class="adm-crt-2col-split">' +
        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Unassigned Queue (' + unassigned.length + ')' : 'طابور الطلبات غير الموزعة (' + AW.formatNumber(unassigned.length) + ')') + '</h2>' +
          (unassigned.length === 0 ? '<div class="adm-crt-inner-card" style="color:var(--color-text-muted);">' + AW.esc(en ? 'All leads assigned.' : 'جميع الطلبات موزعة حالياً.') + '</div>' :
          unassigned.map(function (l) {
            return '<div class="adm-crt-inner-card" style="display:grid;gap:0.45rem;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;"><strong>' + AW.esc(en ? l.name_en : l.name_ar) + '</strong>' + SH.statusPill(l.quality, en) + '</div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(D.getSourceLabel(l.source, en) + ' • ' + (en ? l.program_en : l.program_ar) + ' • ' + SH.formatMoney(l.potential_value, en)) + '</div>' +
              '<div style="font-size:0.76rem;color:var(--color-accent);">' + AW.esc(en ? l.ai_owner_rec_en : l.ai_owner_rec_ar) + '</div>' +
              (perms.canAssignLeads ? '<div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;">' +
                '<select class="adm-usr-select" style="flex:1;min-width:150px;" data-asg-emp="' + AW.esc(l.id) + '">' +
                  st.workforce.map(function (w) { return '<option value="' + w.id + '">' + AW.esc((en ? w.name_en : w.name_ar) + ' (' + w.active + '/' + w.capacity + ')') + '</option>'; }).join('') +
                '</select>' +
                '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-asg-btn="' + AW.esc(l.id) + '">' + AW.esc(en ? 'Assign Lead' : 'إسناد يدوي') + '</button>' +
              '</div>' : '') +
            '</div>';
          }).join('')) +
        '</section>' +

        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Overdue 2h SLA Queue (' + overdue.length + ')' : 'الطلبات المتجاوزة لمهلة ساعتين عمل (' + AW.formatNumber(overdue.length) + ')') + '</h2>' +
          (overdue.length === 0 ? '<div class="adm-crt-inner-card" style="color:var(--color-text-muted);">' + AW.esc(en ? 'No overdue leads.' : 'لا توجد طلبات متأخرة حالياً.') + '</div>' :
          overdue.map(function (l) {
            return '<div class="adm-crt-inner-card" style="display:grid;gap:0.45rem;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;"><strong>' + AW.esc(en ? l.name_en : l.name_ar) + '</strong><span class="status-pill status-pill-gold">' + AW.esc(AW.formatNumber(l.sla_working_mins) + (en ? 'm elapsed' : ' د عمل')) + '</span></div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? l.last_activity_en : l.last_activity_ar) + '</div>' +
              (perms.canReclaimOverdue ? '<div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;">' +
                '<select class="adm-usr-select" style="flex:1;min-width:150px;" data-rec-emp="' + AW.esc(l.id) + '">' +
                  st.workforce.map(function (w) { return '<option value="' + w.id + '">' + AW.esc(en ? w.name_en : w.name_ar) + '</option>'; }).join('') +
                '</select>' +
                '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-rec-btn="' + AW.esc(l.id) + '">' + AW.esc(en ? 'Reclaim & Reassign' : 'استرداد وإعادة إسناد') + '</button>' +
              '</div>' : '') +
            '</div>';
          }).join('')) +
        '</section>' +
      '</div>' +

      /* Workforce Table */
      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Sales Workforce Availability & Capacity' : 'حالة فريق المبيعات والسعة التشغيلية') + '</h2>' +
        '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
          '<th>' + AW.esc(en ? 'Employee' : 'الموظف') + '</th>' +
          '<th>' + AW.esc(en ? 'Availability' : 'الحالة') + '</th>' +
          '<th>' + AW.esc(en ? 'Workload' : 'الحمل الحالي') + '</th>' +
          '<th>' + AW.esc(en ? 'Contact / Conv' : 'التواصل / التحويل') + '</th>' +
          '<th>' + AW.esc(en ? 'Programs & Languages' : 'التخصص واللغات') + '</th>' +
          '<th>' + AW.esc(en ? 'Last Heartbeat' : 'آخر نبضة نشاط') + '</th>' +
        '</tr></thead><tbody>' +
          st.workforce.map(function (w) {
            return '<tr>' +
              '<td><strong>' + AW.esc(en ? w.name_en : w.name_ar) + '</strong><div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(en ? w.team_en : w.team_ar) + '</div></td>' +
              '<td>' + SH.statusPill(w.status, en) + '</td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.formatNumber(w.active) + ' / ' + AW.formatNumber(w.capacity) + (w.overdue ? ' (' + AW.formatNumber(w.overdue) + (en ? ' overdue)' : ' متأخر)') : '') + '</td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.formatNumber(w.contactedRate) + '% / ' + AW.formatNumber(w.convRate) + '%</td>' +
              '<td>' + AW.esc(w.programs.join(', ') + ' • [' + w.langs.join(', ') + ']') + '</td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(w.lastHeartbeat) + '</td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>';

    document.getElementById('sla-save').addEventListener('click', function () {
      st.slaConfig.slaHours = Number(document.getElementById('sla-hrs').value) || 2;
      st.slaConfig.acceptanceWindowMin = Number(document.getElementById('sla-win').value) || 15;
      st.slaConfig.workStart = document.getElementById('sla-ws').value || '09:00';
      st.slaConfig.workEnd = document.getElementById('sla-we').value || '18:00';
      st.slaConfig.autoAssignEnabled = document.getElementById('sla-auto').checked;
      D.saveState(st);
      SH.showToast(en ? 'SLA & Distribution policy saved' : 'تم حفظ سياسة SLA والتوزيع');
      renderDistribution();
    });

    root.querySelectorAll('[data-asg-btn]').forEach(function (b) {
      b.addEventListener('click', function () {
        var lid = b.getAttribute('data-asg-btn');
        var empId = root.querySelector('[data-asg-emp="' + lid + '"]').value;
        D.assignLead(lid, empId, en ? 'Manual distribution center assignment' : 'توزيع يدوي من مركز التوزيع', false);
        SH.showToast(en ? 'Lead assigned & acceptance window started' : 'تم إسناد الطلب وبدأت نافذة القبول');
        renderDistribution();
      });
    });

    root.querySelectorAll('[data-rec-btn]').forEach(function (b) {
      b.addEventListener('click', function () {
        var lid = b.getAttribute('data-rec-btn');
        var empId = root.querySelector('[data-rec-emp="' + lid + '"]').value;
        D.assignLead(lid, empId, en ? 'Reclaimed after 2-working-hour SLA breach' : 'استرداد وإعادة توزيع بعد تجاوز مهلة ساعتين عمل', true);
        SH.showToast(en ? 'Lead reclaimed & audited' : 'تم استرداد الطلب وإعادة توزيعه مع التوثيق');
        renderDistribution();
      });
    });
  }

  function renderMarketing() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Marketing & Campaign Management' : 'التسويق وإدارة الحملات والميزانيات') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'Hierarchy: Campaign -> Ad Set -> Ad -> Creative, full budget lifecycle & verified ROAS.' : 'التسلسل: الحملة ← المجموعة الإعلانية ← الإعلان ← المحتوى، مع دورة الميزانية والعائد الموثق.') + '</p></div>' +
        '<div class="adm-usr-header-actions"><a href="admin-requests-ai.html" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'AI Diagnostics' : 'تشخيص الذكاء الاصطناعي') + '</a></div>' +
      '</div>' +

      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Campaigns, Budget Lifecycle & Verified Outcomes' : 'الحملات ودورة الميزانية والنتائج الموثقة') + '</h2>' +
        '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
          '<th>' + AW.esc(en ? 'Campaign & Platform' : 'الحملة والمنصة') + '</th>' +
          '<th>' + AW.esc(en ? 'Budget (Approved / Spent)' : 'الميزانية (المعتمدة / المنفق)') + '</th>' +
          '<th>' + AW.esc(en ? 'Leads / Qualified' : 'الطلبات / المؤهل') + '</th>' +
          '<th>' + AW.esc(en ? 'Completed Bookings' : 'الحجوزات المكتملة') + '</th>' +
          '<th>' + AW.esc(en ? 'Attributed vs Verified' : 'المقدر مقابل الموثق') + '</th>' +
          '<th>' + AW.esc(en ? 'ROAS & Status' : 'العائد والحالة') + '</th>' +
        '</tr></thead><tbody>' +
          st.campaigns.map(function (c) {
            return '<tr>' +
              '<td><strong>' + AW.esc(en ? c.name_en : c.name_ar) + '</strong><div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(c.platform + ' • ' + c.start + ' → ' + c.end) + '</div></td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(SH.formatMoney(c.budget.approved, en) + ' / ' + SH.formatMoney(c.budget.spent, en)) + '</td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.formatNumber(c.leads) + ' / ' + AW.formatNumber(c.qualified) + '</td>' +
              '<td style="font-variant-numeric:tabular-nums;"><strong>' + AW.formatNumber(c.completedBookings) + '</strong> (' + AW.formatNumber(c.bookings) + (en ? ' booked)' : ' مبدئي)') + '</td>' +
              '<td style="font-variant-numeric:tabular-nums;">' + AW.esc(SH.formatMoney(c.attributedRevenue, en) + ' / ') + '<strong>' + AW.esc(SH.formatMoney(c.verifiedRevenue, en)) + '</strong></td>' +
              '<td><strong>' + AW.formatNumber(c.roas) + 'x</strong> ' + SH.statusPill(c.status, en) + '</td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>';
  }

  function renderAutomation() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Notifications, Tasks & Automation' : 'مركز الإشعارات والمهام والأتمتة') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'SLA overdue alerts, hot unassigned leads, follow-up tasks, and policy-compliant automation.' : 'تنبيهات تأخر SLA، الطلبات الساخنة غير الموزعة، مهام المتابعة، وقواعد الأتمتة.') + '</p></div>' +
      '</div>' +
      '<div class="adm-crt-2col-split">' +
        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Notification Center (' + st.notifications.length + ')' : 'مركز الإشعارات (' + AW.formatNumber(st.notifications.length) + ')') + '</h2>' +
          st.notifications.map(function (n) {
            return '<div class="adm-crt-inner-card" style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">' +
              '<div><strong style="font-size:0.82rem;">' + AW.esc(en ? n.en : n.ar) + '</strong><div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(n.ts) + '</div></div>' +
              '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-ntf-tog="' + AW.esc(n.id) + '">' + AW.esc(n.read ? (en ? 'Read' : 'مقروء') : (en ? 'Mark Read' : 'تحديد كمقروء')) + '</button>' +
            '</div>';
          }).join('') +
        '</section>' +
        '<section class="sls-card" style="display:grid;gap:0.75rem;align-content:start;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Follow-Up Tasks (' + st.tasks.length + ')' : 'مهام المتابعة المجدولة (' + AW.formatNumber(st.tasks.length) + ')') + '</h2>' +
          st.tasks.map(function (t) {
            return '<div class="adm-crt-inner-card" style="display:grid;gap:0.35rem;">' +
              '<div style="display:flex;justify-content:space-between;"><strong>' + AW.esc(en ? t.title_en : t.title_ar) + '</strong>' + SH.statusPill(t.status === 'overdue' ? 'attention_needed' : 'active', en) + '</div>' +
              '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc((en ? t.owner_en : t.owner_ar) + ' • ' + t.due) + '</div>' +
            '</div>';
          }).join('') +
        '</section>' +
      '</div>';

    root.querySelectorAll('[data-ntf-tog]').forEach(function (b) {
      b.addEventListener('click', function () {
        var n = st.notifications.find(function (x) { return x.id === b.getAttribute('data-ntf-tog'); });
        if (n) { n.read = !n.read; D.saveState(st); renderAutomation(); }
      });
    });
  }

  function renderIntegrations() {
    var root = document.getElementById('req-page-root');
    var AW = window.AdminWorkspace, D = window.AdminRequestsData, SH = window.AdminRequestsShell;
    if (!root || !AW || !D || !SH) return;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      '<div class="sls-card adm-usr-header">' +
        '<div><h1 class="acc-page-title">' + AW.esc(en ? 'Integrations, Historical Import & Security Audit' : 'التكاملات والاستيراد التاريخي وسجل التدقيق') + '</h1>' +
        '<p class="acc-page-subtitle">' + AW.esc(en ? 'Honest integration readiness status, historical CSV/XLSX import reconciliation, and full audit trail.' : 'حالة ربط المنصات بوضوح وشفافية، استيراد ومطابقة البيانات التاريخية، وسجل التدقيق الأمني.') + '</p></div>' +
      '</div>' +

      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<h2 class="sls-card-title">' + AW.esc(en ? 'Platform Integrations Status' : 'حالة تكامل المنصات والقنوات') + '</h2>' +
        '<div class="adm-usr-2col">' +
          st.integrations.map(function (i) {
            return '<div class="adm-crt-inner-card" style="display:grid;gap:0.35rem;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;"><strong>' + AW.esc(en ? i.name_en : i.name_ar) + '</strong>' + SH.statusPill(i.state, en) + '</div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? i.detail_en : i.detail_ar) + '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>' +

      '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Historical Data Import & Reconciliation' : 'استيراد ومطابقة البيانات التاريخية (Q10)') + '</h2>' +
          '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="int-sim-imp">' + AW.esc(en ? 'Simulate Historical Reconciliation' : 'محاكاة مطابقة ملف تاريخي') + '</button>' +
        '</div>' +
        '<div class="adm-pay-compact-table-wrap"><table class="adm-pay-compact-table"><thead><tr>' +
          '<th>' + AW.esc(en ? 'Timestamp' : 'الوقت') + '</th>' +
          '<th>' + AW.esc(en ? 'Actor' : 'المنفذ') + '</th>' +
          '<th>' + AW.esc(en ? 'Target' : 'الهدف') + '</th>' +
          '<th>' + AW.esc(en ? 'Action' : 'الإجراء') + '</th>' +
          '<th>' + AW.esc(en ? 'Reason' : 'السبب') + '</th>' +
        '</tr></thead><tbody>' +
          st.audit.map(function (a) {
            return '<tr><td>' + AW.esc(a.ts) + '</td><td>' + AW.esc(en ? a.actor_en : a.actor_ar) + '</td><td><strong>' + AW.esc(a.target) + '</strong></td><td>' + AW.esc(en ? a.action_en : a.action_ar) + '</td><td>' + AW.esc(en ? a.reason_en : a.reason_ar) + '</td></tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>';

    document.getElementById('int-sim-imp').addEventListener('click', function () {
      st.audit.unshift({
        id: 'AUD-' + Date.now().toString().slice(-4),
        ts: new Date().toISOString().slice(0, 16).replace('T', ' '),
        actor_ar: 'مدير النظام', actor_en: 'System Admin',
        target: 'HIST-2026-Q3',
        action_ar: 'فحص جودة ومطابقة ٢٤٠ سجلاً تاريخياً (كشف ١٢ مكرر)',
        action_en: 'Validated & reconciled 240 historical records (12 duplicates flagged)',
        prev: 'raw', next: 'reconciled',
        reason_ar: 'توحيد الهويات ومنع الكتابة فوق السجلات القائمة',
        reason_en: 'Identity matching without silent overwrite'
      });
      D.saveState(st);
      SH.showToast(en ? 'Historical import reconciliation simulated & audited' : 'تمت محاكاة مطابقة البيانات التاريخية وتسجيلها');
      renderIntegrations();
    });
  }

  window.AdminRequestsShell.register('distribution', renderDistribution);
  window.AdminRequestsShell.register('marketing', renderMarketing);
  window.AdminRequestsShell.register('automation', renderAutomation);
  window.AdminRequestsShell.register('integrations', renderIntegrations);
})();
