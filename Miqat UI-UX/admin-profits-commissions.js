/* ==========================================================================
   Miqat Admin Workspace — Page 6: Workspaces 04, 05 & 06
   Commissions (3-Condition Eligibility), Staff Compensation (4x5000, 0% Comm),
   and Dedicated Commission & Bonus Payouts.
   ========================================================================== */
(function () {
  'use strict';

  var route = document.body.getAttribute('data-prf-route') || '';

  function hdr(ar, enT, sAr, sEn, act) {
    var AW = window.AdminWorkspace, en = AW.isEn();
    return '<div class="sls-card adm-usr-header">' +
      '<div><h1 class="acc-page-title">' + AW.esc(en ? enT : ar) + '</h1>' +
      '<p class="acc-page-subtitle">' + AW.esc(en ? sEn : sAr) + '</p></div>' +
      '<div class="adm-usr-header-actions">' + (act || '') + '</div></div>';
  }

  function renderCommissions() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      hdr('إدارة العمولات وأهلية الصرف', 'Commission Management & Payout Eligibility',
        'تستحق عمولة المبيعات للصرف فقط عند تحقق الشروط الثلاثة معاً: اكتمال الحجز، استلام ميقات لعمولتها فعلياً، وتحويل المتبقي للشركة.',
        'Sales commission becomes payout-eligible only when all 3 conditions hold: booking completed, Miqat commission received, and remaining balance transferred to company.',
        '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="com-new-rule">+ ' + AW.esc(en ? 'New Rule Version' : 'إصدار قاعدة عمولة جديدة') + '</button>') +
      '<section class="sls-card">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.75rem;">' + AW.esc(en ? 'Commission Ledger & 3-Condition Eligibility' : 'سجل العمولات ومصفوفة شروط الصرف الثلاثة') + '</h2>' +
        '<div class="adm-usr-table-wrap" tabindex="0" role="region" aria-label="Commissions Table"><table class="adm-usr-table">' +
          '<thead><tr>' +
            '<th>' + AW.esc(en ? 'Employee / Attribution' : 'الموظف / الإسناد') + '</th>' +
            '<th>' + AW.esc(en ? 'Miqat / Sales Comm' : 'عمولة ميقات / المبيعات') + '</th>' +
            '<th>' + AW.esc(en ? '1. Booking Completed' : '١. اكتمال الحجز') + '</th>' +
            '<th>' + AW.esc(en ? '2. Miqat Comm Received' : '٢. استلام عمولة ميقات') + '</th>' +
            '<th>' + AW.esc(en ? '3. Transferred to Company' : '٣. التحويل للشركة') + '</th>' +
            '<th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th>' +
            '<th>' + AW.esc(en ? 'Record' : 'التفاصيل') + '</th>' +
          '</tr></thead><tbody>' +
          st.commissions.map(function (c) {
            var eligible = D.isCommissionPayoutEligible(c);
            return '<tr>' +
              '<td data-label="' + AW.esc(en ? 'Employee' : 'الموظف') + '"><strong>' + AW.esc(en ? c.employee_en : c.employee_ar) + '</strong><div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc((en ? c.source_en : c.source_ar) + ' • ' + (en ? c.closing_en : c.closing_ar)) + '</div></td>' +
              '<td data-label="' + AW.esc(en ? 'Amounts' : 'المبالغ') + '">' + AW.esc(SH.formatMoney(c.miqat_comm, en)) + ' / <strong>' + AW.esc(SH.formatMoney(c.sales_comm, en)) + '</strong></td>' +
              '<td data-label="' + AW.esc(en ? 'Completed' : 'الاكتمال') + '">' + SH.statusPill(c.booking_completed ? 'verified' : 'pending', en) + '</td>' +
              '<td data-label="' + AW.esc(en ? 'Miqat Received' : 'استلام ميقات') + '">' + SH.statusPill(c.miqat_commission_received ? 'verified' : 'pending', en) + '</td>' +
              '<td data-label="' + AW.esc(en ? 'Transferred' : 'التحويل') + '">' + SH.statusPill(c.company_balance_transferred ? 'verified' : 'not_eligible', en) + '</td>' +
              '<td data-label="' + AW.esc(en ? 'Status' : 'الحالة') + '">' + SH.statusPill(c.state, en) + (eligible ? '' : '<div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(en ? '3 conditions required' : 'بانتظار الشروط الثلاثة') + '</div>') + '</td>' +
              '<td data-label="' + AW.esc(en ? 'Record' : 'التفاصيل') + '"><a href="admin-profits-record.html?type=commission&id=' + c.id + '" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Inspect' : 'عرض') + '</a></td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>' +
      '<section class="sls-card">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.75rem;">' + AW.esc(en ? 'Historical Commission Rule Versions' : 'الإصدارات التاريخية لقواعد العمولات') + '</h2>' +
        '<div class="adm-usr-2col">' +
          st.ruleVersions.map(function (rv) {
            return '<div class="adm-usr-feed-item">' +
              '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? rv.name_en : rv.name_ar) + '</strong>' + SH.statusPill(rv.status === 'active' ? 'approved' : 'rejected', en) + '</div>' +
              '<div style="font-size:0.8rem;color:var(--color-text-muted);">' + AW.esc((en ? rv.scope_en : rv.scope_ar) + ' • ' + (rv.miqat_pct == null ? '—' : rv.miqat_pct + '%') + ' / ' + (rv.sales_pct == null ? '—' : rv.sales_pct + '%')) + '</div>' +
              '<div style="font-size:0.75rem;">' + AW.esc((en ? 'Effective: ' : 'تاريخ السريان: ') + AW.formatDate(rv.effective_from)) + '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>';

    document.getElementById('com-new-rule').addEventListener('click', function () {
      SH.openModal(en ? 'Create Historical Commission Rule Version' : 'إصدار نسخة قاعدة عمولات جديدة',
        '<p class="sls-card-desc" style="margin-bottom:0.75rem;">' + AW.esc(en ? 'Historical bookings are never silently recalculated when a new rule version is issued.' : 'لا يتم إعادة احتساب الحجوزات التاريخية تلقائياً عند إصدار قاعدة جديدة.') + '</p>' +
        '<div style="display:grid;gap:0.65rem;">' +
          '<input id="rv-ar" class="adm-usr-search-input" style="padding-inline-start:0.75rem;" placeholder="' + AW.esc(en ? 'Rule name (AR)' : 'اسم القاعدة بالعربية') + '">' +
          '<div class="adm-usr-2col"><input id="rv-m" type="number" class="adm-usr-search-input" style="padding-inline-start:0.75rem;" value="15"><input id="rv-s" type="number" class="adm-usr-search-input" style="padding-inline-start:0.75rem;" value="4"></div>' +
        '</div>',
        '<button type="button" class="acc-btn acc-btn-secondary" id="rv-x">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
        '<button type="button" class="acc-btn acc-btn-primary" id="rv-ok">' + AW.esc(en ? 'Publish Version' : 'إصدار القاعدة') + '</button>',
        function (dlg) {
          dlg.querySelector('#rv-x').addEventListener('click', SH.closeModal);
          dlg.querySelector('#rv-ok').addEventListener('click', function () {
            var n = dlg.querySelector('#rv-ar').value.trim() || (en ? 'Updated Commission Policy' : 'لائحة عمولات محدثة');
            D.createRuleVersion(n, n, dlg.querySelector('#rv-m').value, dlg.querySelector('#rv-s').value);
            SH.closeModal();
            AW.showToast(en ? 'New rule version published.' : 'تم إصدار النسخة الجديدة للقاعدة.');
            renderCommissions();
          });
        }
      );
    });
  }

  function renderCompensation() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState(), cfg = st.accountsCompConfig;
    var totalFixed = st.accountsStaff.reduce(function (s, a) { return s + a.fixed_salary; }, 0);
    var totalBonus = st.accountsStaff.reduce(function (s, a) { return s + (a.bonus || 0); }, 0);

    root.innerHTML =
      hdr('تعويضات ورواتب موظفي الحسابات', 'Staff Compensation — Accounts Department',
        '٤ موظفي حسابات براتب شهري ثابت ٥,٠٠٠ ج.م لكل موظف (إجمالي ٢٠,٠٠٠ ج.م شهرياً) بدون أي عمولة مع إتاحة المكافآت المنفصلة.',
        '4 Accounts employees at 5,000 EGP fixed monthly salary each (20,000 EGP total). Zero commission; bonuses tracked separately.',
        '<a href="admin-profits-payouts.html" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Open Payouts Workspace' : 'فتح صفحة صرف العمولات والمكافآت') + '</a>') +
      '<section class="sls-card"><div class="adm-usr-3col">' +
        '<div class="adm-usr-kpi-card"><div class="adm-usr-kpi-label">' + AW.esc(en ? 'Current Accounts Headcount' : 'عدد موظفي الحسابات الحالي') + '</div><div class="adm-usr-kpi-val">' + AW.formatNumber(cfg.headcount) + '</div><div class="adm-usr-kpi-sub">' + AW.esc(en ? 'Configurable & versioned' : 'قابل للتعديل والإصدار التاريخي') + '</div></div>' +
        '<div class="adm-usr-kpi-card"><div class="adm-usr-kpi-label">' + AW.esc(en ? 'Total Monthly Fixed Salaries' : 'إجمالي الرواتب الشهرية الثابتة') + '</div><div class="adm-usr-kpi-val">' + AW.esc(SH.formatMoney(totalFixed, en)) + '</div><div class="adm-usr-kpi-sub">' + AW.esc(en ? '5,000 EGP × 4 employees' : '٥,٠٠٠ ج.م × ٤ موظفين') + '</div></div>' +
        '<div class="adm-usr-kpi-card"><div class="adm-usr-kpi-label">' + AW.esc(en ? 'Accounts Commission / Bonuses' : 'عمولة الحسابات / المكافآت') + '</div><div class="adm-usr-kpi-val">' + AW.esc(SH.formatMoney(0, en)) + ' / ' + AW.esc(SH.formatMoney(totalBonus, en)) + '</div><div class="adm-usr-kpi-sub">' + AW.esc(en ? 'Accounts commission permanently disabled (0%)' : 'عمولة الحسابات ملغاة تماماً (٠٪)') + '</div></div>' +
      '</div></section>' +
      '<section class="sls-card"><div class="adm-usr-table-wrap" tabindex="0" role="region" aria-label="Accounts Compensation Table"><table class="adm-usr-table">' +
        '<thead><tr><th>' + AW.esc(en ? 'Employee' : 'الموظف') + '</th><th>' + AW.esc(en ? 'Month' : 'الشهر') + '</th><th>' + AW.esc(en ? 'Fixed Salary' : 'الراتب الثابت') + '</th><th>' + AW.esc(en ? 'Commission' : 'العمولة') + '</th><th>' + AW.esc(en ? 'Bonus' : 'المكافأة') + '</th><th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th></tr></thead><tbody>' +
        st.accountsStaff.map(function (a) {
          return '<tr><td data-label="' + AW.esc(en ? 'Employee' : 'الموظف') + '"><strong>' + AW.esc(en ? a.name_en : a.name_ar) + '</strong></td>' +
            '<td data-label="' + AW.esc(en ? 'Month' : 'الشهر') + '">' + AW.esc(AW.formatMonth(a.month)) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Fixed' : 'الثابت') + '">' + AW.esc(SH.formatMoney(a.fixed_salary, en)) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Commission' : 'العمولة') + '">' + AW.esc(SH.formatMoney(0, en)) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Bonus' : 'المكافأة') + '">' + AW.esc(SH.formatMoney(a.bonus, en)) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Status' : 'الحالة') + '">' + SH.statusPill(a.status, en) + '</td></tr>';
        }).join('') +
      '</tbody></table></div></section>';
  }

  function renderPayouts() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();
    var pTypeAr = { sales_commission: 'صرف عمولة مبيعات', employee_bonus: 'صرف مكافأة موظف' };

    root.innerHTML =
      hdr('صفحة صرف العمولات والمكافآت المستقلة', 'Commission & Bonus Payouts Center',
        'سجلات صرف منفصلة عن الرواتب الثابتة، مع إثبات الدفع وحساب المصدر واعتماد المشرف العام.',
        'Dedicated payout ledger separate from fixed salaries, tracking method, source account, proof, and Super Admin approval.') +
      '<section class="sls-card"><div class="adm-usr-table-wrap" tabindex="0" role="region" aria-label="Payouts Table"><table class="adm-usr-table">' +
        '<thead><tr><th>' + AW.esc(en ? 'Employee / Dept' : 'الموظف / القسم') + '</th><th>' + AW.esc(en ? 'Payout Type' : 'نوع الصرف') + '</th><th>' + AW.esc(en ? 'Amount / Remaining' : 'المبلغ / المتبقي') + '</th><th>' + AW.esc(en ? 'Proof / Date' : 'الإثبات / التاريخ') + '</th><th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th><th>' + AW.esc(en ? 'Action' : 'إجراء') + '</th></tr></thead><tbody>' +
        st.payouts.map(function (p) {
          return '<tr><td data-label="' + AW.esc(en ? 'Employee' : 'الموظف') + '"><strong>' + AW.esc(en ? p.employee_en : p.employee_ar) + '</strong><div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(en ? p.dept_en : p.dept_ar) + '</div></td>' +
            '<td data-label="' + AW.esc(en ? 'Type' : 'النوع') + '">' + AW.esc(en ? p.type : (pTypeAr[p.type] || p.type)) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Amount' : 'المبلغ') + '"><strong>' + AW.esc(SH.formatMoney(p.amount, en)) + '</strong> / ' + AW.esc(SH.formatMoney(p.remaining, en)) + '</td>' +
            // The period is the row's own span, printed through the shared
            // date field: a raw 2026-11-01 belongs in the database, not on a screen.
            '<td data-label="' + AW.esc(en ? 'Proof' : 'الإثبات') + '">' + AW.esc((p.period_start ? AW.formatDate(p.period_start) + ' → ' + AW.formatDate(p.period_end) : '—') + ' • ' + AW.formatDate(p.date)) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Status' : 'الحالة') + '">' + SH.statusPill(p.status, en) + '</td>' +
            // A draft payout is the administrator's decision to make, and the
            // decision is recorded on the row: approving does not pay it, it
            // moves the row to approved and takes its amount out of the
            // commission's remaining balance.
            '<td data-label="' + AW.esc(en ? 'Action' : 'إجراء') + '">' + (p.db_status === 'draft'
              ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-approve-payout="' + AW.esc(p.id) + '">' + AW.esc(en ? 'Approve payout' : 'اعتماد الصرف') + '</button>'
              : '<a href="admin-profits-record.html?type=payout&id=' + p.id + '" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Details' : 'التفاصيل') + '</a>') + '</td></tr>';
        }).join('') +
      '</tbody></table></div></section>';

    // The decision goes to the route that owns it. A refusal leaves the row
    // where it was and says why, so a click can never look like an approval
    // that did not happen.
    root.querySelectorAll('[data-approve-payout]').forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true;
        D.approvePayout(b.getAttribute('data-approve-payout')).then(function (res) {
          b.disabled = false;
          if (!res || !res.ok) {
            var code = (res && res.error) || 'REQUEST_FAILED';
            var msg = {
              PAYOUT_ALREADY_DECIDED: en ? 'this payout was already decided.' : 'هذا الصرف تم اعتماده بالفعل.',
              PAYOUT_EXCEEDS_COMMISSION: en ? 'the amount is more than what is left of the commission.' : 'المبلغ أكبر من المتبقي من العمولة.',
              PAYOUT_NOT_FOUND: en ? 'no payout with that id.' : 'لا يوجد صرف بهذا الرقم.',
              SUPER_ADMIN_REQUIRED: en ? 'a sensitive decision needs the Super Admin.' : 'هذا القرار الحساس يتطلب مدير النظام الأعلى.',
              NO_API: en ? 'the server was unreachable.' : 'تعذّر الوصول إلى الخادم.',
              REQUEST_FAILED: en ? 'the server refused the request.' : 'رفض الخادم الطلب.'
            }[code] || ((en ? 'refused (' : 'رُفض الطلب (') + code + ')');
            AW.showToast((en ? 'Not approved: ' : 'لم يُعتمد الصرف: ') + msg);
            return;
          }
          AW.showToast(en ? 'Payout approved; the remaining balance is updated.' : 'تم اعتماد الصرف وتحديث المتبقي من العمولة.');
          renderPayouts();
        });
      });
    });
  }

  function dispatch() {
    if (route === 'admin-profits-commissions.html') renderCommissions();
    else if (route === 'admin-profits-compensation.html') renderCompensation();
    else if (route === 'admin-profits-payouts.html') renderPayouts();
  }

  window.AdminProfitsShell.mountPage(route, dispatch);

  // Both cards read st.commissions and st.ruleVersions, which admin-profits-data.js
  // syncs from /api/admin/profits/overview and names in its live map.
  if (window.MiqatCardSources) {
    ['سجل العمولات ومصفوفة شروط الصرف الثلاثة', 'Commission Ledger',
     'الإصدارات التاريخية لقواعد العمولات', 'Historical Commission Rule Versions'].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: ['commissions', 'ruleVersions'], prototype: [] });
    });
  }
})();
