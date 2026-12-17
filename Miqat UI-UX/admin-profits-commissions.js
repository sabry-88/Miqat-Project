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
              '<td data-label="' + AW.esc(en ? 'Employee' : 'الموظف') + '"><strong>' + AW.esc(en ? c.employee_en : c.employee_ar) + '</strong><div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc((en ? c.source_en : c.source_ar) && (en ? c.closing_en : c.closing_ar)
                ? (en ? c.source_en : c.source_ar) + ' • ' + (en ? c.closing_en : c.closing_ar)
                : (c.booking_reference || (en ? 'Not recorded' : 'غير مسجّل'))) + '</div></td>' +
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
              '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? rv.name_en : rv.name_ar) + '</strong>' + SH.statusPill(rv.status === 'active' ? 'approved' : 'superseded', en) + '</div>' +
              '<div style="font-size:0.8rem;color:var(--color-text-muted);">' + AW.esc((en ? rv.scope_en : rv.scope_ar) + ' • ' + (rv.miqat_pct == null ? '—' : rv.miqat_pct + '%') + ' / ' + (rv.sales_pct == null ? '—' : rv.sales_pct + '%')) + '</div>' +
              '<div style="font-size:0.75rem;">' + AW.esc((en ? 'Effective: ' : 'تاريخ السريان: ') + AW.formatDate(rv.effective_from)) + '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>';

    document.getElementById('com-new-rule').addEventListener('click', function () {
      var st = D.getState();
      var rules = (st.ruleVersions || []).filter(function (r) { return r.agreement_id; });
      var seen = {};
      var agreements = [];
      rules.forEach(function (r) {
        if (seen[r.agreement_id]) return;
        seen[r.agreement_id] = true;
        agreements.push({ id: r.agreement_id, label: (AW.isEn() ? r.name_en : r.name_ar) + ' — ' + (AW.isEn() ? r.scope_en : r.scope_ar) });
      });
      var options = agreements.map(function (a) {
        return '<option value="' + AW.esc(a.id) + '">' + AW.esc(a.label) + '</option>';
      }).join('');
      SH.openModal(en ? 'New commission rule version' : 'إصدار نسخة قاعدة عمولات جديدة',
        '<p class="sls-card-desc" style="margin-bottom:0.75rem;">' + AW.esc(en
          ? 'A version carries an effective date. The version it replaces ends the day before that date, and a date inside an existing version is refused. Nothing recalculates a commission already posted.'
          : 'النسخة ليها تاريخ سريان، والنسخة اللي قبلها تقف اليوم اللي قبله، وأي تاريخ جوه نسخة قائمة بيترفض. مفيش أي عمولة مصروفة بتُعاد حسبة.') + '</p>' +
        '<div id="rv-badge" style="border:1px solid var(--color-border, #d8d2c4);border-radius:0.6rem;padding:0.65rem 0.75rem;margin-bottom:0.75rem;background:rgba(0,0,0,0.02);">' +
          '<strong style="display:block;margin-bottom:0.35rem;">' + AW.esc(en ? 'What this dialog still cannot do' : 'اللي الشاشة دي لسه مش بتعمله') + '</strong>' +
          '<span class="sls-card-desc">' + AW.esc(en
            ? 'It versions an agreement that already has a rule. An agreement with no rule at all is not offered here, because that is a first rule rather than a version and nobody has said where it is entered.'
            : 'النسخ بيتم لاتفاقية ليها قاعدة بالفعل. الاتفاقية اللي مفيهاش قاعدة أصلاً مش معروضة هنا، لأن دي قاعدة أولى وليست نسخة، ومحدش قال بتتدخل منين.') + '</span>' +
        '</div>' +
        '<div style="display:grid;gap:0.65rem;">' +
          '<label class="adm-acc-label" for="rv-agr">' + AW.esc(en ? 'Agreement' : 'الاتفاقية') + '</label>' +
          '<select id="rv-agr" class="adm-usr-search-input" style="padding-inline-start:0.75rem;">' + (options || '<option value="">' + AW.esc(en ? 'No agreement has a rule yet' : 'لا توجد اتفاقية لها قاعدة بعد') + '</option>') + '</select>' +
          '<label class="adm-acc-label" for="rv-rate">' + AW.esc(en ? 'Rate (%)' : 'النسبة (٪)') + '</label>' +
          '<input id="rv-rate" type="number" min="0" max="100" step="0.01" class="adm-usr-search-input" style="padding-inline-start:0.75rem;" value="5">' +
          '<label class="adm-acc-label" for="rv-from">' + AW.esc(en ? 'Effective from' : 'سارية من') + '</label>' +
          '<input id="rv-from" type="date" class="adm-usr-search-input" style="padding-inline-start:0.75rem;">' +
        '</div>',
        '<button type="button" class="acc-btn acc-btn-secondary" id="rv-x">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
        '<button type="button" class="acc-btn acc-btn-primary" id="rv-ok">' + AW.esc(en ? 'Publish Version' : 'إصدار القاعدة') + '</button>',
        function (dlg) {
          dlg.querySelector('#rv-x').addEventListener('click', SH.closeModal);
          dlg.querySelector('#rv-ok').addEventListener('click', async function () {
            var btn = dlg.querySelector('#rv-ok');
            var agreementId = (dlg.querySelector('#rv-agr') || {}).value;
            var ratePct = Number((dlg.querySelector('#rv-rate') || {}).value);
            var from = (dlg.querySelector('#rv-from') || {}).value;
            if (!agreementId) { AW.showToast(en ? 'Choose an agreement.' : 'اختر الاتفاقية.'); return; }
            if (!from) { AW.showToast(en ? 'An effective date is required.' : 'تاريخ السريان مطلوب.'); return; }
            btn.disabled = true;
            // Read the response body rather than going through AW.apiFetch: that
            // helper throws the error code, and the route answers a refused date
            // with the sentence the admin needs to read.
            var tok = '';
            try { tok = localStorage.getItem('miqat_token') || ''; } catch (e) {}
            try {
              var res = await fetch('/api/admin/companies/agreements/' + encodeURIComponent(agreementId) + '/commission-rules', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok },
                body: JSON.stringify({ rate_bp: Math.round(ratePct * 100), effective_from: from })
              });
              var data = await res.json().catch(function () { return {}; });
              if (res.ok && data && data.success) {
                AW.showToast(en ? 'Version published.' : 'تم إصدار النسخة.');
                SH.closeModal();
                await D.syncFromBackend();
                renderCommissions();
              } else {
                AW.showToast((en ? 'The version was not published: ' : 'لم تُصدر النسخة: ') + ((data && (data.message || data.error)) || ('HTTP ' + res.status)));
              }
            } catch (err) {
              AW.showToast((en ? 'The version was not published: ' : 'لم تُصدر النسخة: ') + ((err && err.message) || 'REQUEST_FAILED'));
            } finally {
              btn.disabled = false;
            }
          });
        }
      );
    });
  }

  // Both captions are computed from the payroll rows the total comes from. They used
  // to state "4 employees at 5,000 EGP" whatever the table held.
  function staffRows(state) { return (state && state.accountsStaff) || []; }
  function compensationCaption(isEn, state, totalFixed) {
    var staff = staffRows(state);
    var AW = window.AdminWorkspace, SH = window.AdminProfitsShell;
    if (!staff.length) return isEn ? 'No payroll row is on file for any Accounts employee, so the count and the salary total are zero: the rows are missing, not the staff.' : 'مفيش صف رواتب مسجل لأي موظف حسابات، فالعدد وإجمالي الرواتب صفر لأن الصفوف ناقصة، مش لأن الموظفين مش موجودين.';
    return isEn
      ? staff.length + ' Accounts staff, fixed monthly salaries totalling ' + SH.formatMoney(totalFixed, true) + '. Zero commission; bonuses tracked separately.'
      : AW.formatNumber(staff.length) + ' موظفي حسابات، إجمالي الرواتب الشهرية الثابتة ' + SH.formatMoney(totalFixed, false) + '. بدون أي عمولة، والمكافآت منفصلة.';
  }
  function salaryMixCaption(isEn, state) {
    var AW = window.AdminWorkspace;
    var staff = staffRows(state);
    if (!staff.length) return isEn ? 'Nothing recorded' : 'غير مسجل';
    var amounts = staff.map(function (a) { return Number(a.fixed_salary) || 0; });
    var same = amounts.every(function (a) { return a === amounts[0]; });
    if (!same) return isEn ? 'Fixed salaries differ per person' : 'الرواتب الثابتة مختلفة بين الأشخاص';
    return AW.formatNumber(Math.round(amounts[0] / 100)) + (isEn ? ' EGP × ' : ' ج.م × ') + AW.formatNumber(staff.length) + (isEn ? ' employees' : ' موظفين');
  }

  function renderCompensation() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState(), cfg = st.accountsCompConfig;
    var totalFixed = st.accountsStaff.reduce(function (s, a) { return s + a.fixed_salary; }, 0);
    var totalBonus = st.accountsStaff.reduce(function (s, a) { return s + (a.bonus || 0); }, 0);

    root.innerHTML =
      hdr('تعويضات ورواتب موظفي الحسابات', 'Staff Compensation — Accounts Department',
        compensationCaption(false, st, totalFixed),
        compensationCaption(true, st, totalFixed),
        '<a href="admin-profits-payouts.html" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Open Payouts Workspace' : 'فتح صفحة صرف العمولات والمكافآت') + '</a>') +
      '<section class="sls-card"><div class="adm-usr-3col">' +
        // The count and the table below it are the same rows. This card used to print a
        // configurable headcount of 4 while the table under it held none and the caption said
        // no staff were on file: three answers to one question on one screen.
        '<div class="adm-usr-kpi-card"><div class="adm-usr-kpi-label">' + AW.esc(en ? 'Accounts Payroll Rows' : 'صفوف رواتب موظفي الحسابات') + '</div><div class="adm-usr-kpi-val">' + AW.formatNumber(st.accountsStaff.length) + '</div><div class="adm-usr-kpi-sub">' + AW.esc(en ? 'The rows drawn in the table below' : 'نفس الصفوف المرسومة في الجدول تحت') + '</div></div>' +
        '<div class="adm-usr-kpi-card"><div class="adm-usr-kpi-label">' + AW.esc(en ? 'Total Monthly Fixed Salaries' : 'إجمالي الرواتب الشهرية الثابتة') + '</div><div class="adm-usr-kpi-val">' + AW.esc(SH.formatMoney(totalFixed, en)) + '</div><div class="adm-usr-kpi-sub">' + AW.esc(salaryMixCaption(en, st)) + '</div></div>' +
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
    // Every commission that still has something left in it, grouped by employee:
    // that is the pool a payout can draw on.
    var openCommissions = (st.commissions || []).filter(function (c) {
      return c.employee_user_id && c.remaining > 0 && (c.state === 'approved' || c.state === 'eligible');
    });
    var employees = [];
    openCommissions.forEach(function (c) {
      if (!employees.some(function (e) { return e.id === c.employee_user_id; })) {
        employees.push({ id: c.employee_user_id, name_ar: c.employee_ar, name_en: c.employee_en });
      }
    });

    root.innerHTML =
      hdr('صفحة صرف العمولات والمكافآت المستقلة', 'Commission & Bonus Payouts Center',
        'سجلات صرف منفصلة عن الرواتب الثابتة، مع إثبات الدفع وحساب المصدر واعتماد مدير النظام الأعلى.',
        'Dedicated payout ledger separate from fixed salaries, tracking method, source account, proof, and Super Admin approval.') +
      // A payout is recorded against the commissions it draws on, and a
      // commission can be paid in parts: what is left of each one is printed
      // beside it, read from the items already paid against it.
      '<section class="sls-card">' +
        '<h3 class="adm-acc-chart-title">' + AW.esc(en ? 'Record a payout' : 'تسجيل صرف') + '</h3>' +
        '<p class="sls-card-desc">' + AW.esc(en
          ? 'Choose the employee and the period, then the commissions this payout draws on. The amount is the sum of what you enter, and no commission can be paid past what is left of it.'
          : 'اختر الموظف والفترة ثم العمولات التي يُصرف منها هذا الصرف. المبلغ هو مجموع ما تُدخله، ولا يمكن صرف أكثر من المتبقي من أي عمولة.') + '</p>' +
        '<div class="adm-acc-form-grid">' +
          '<label class="adm-acc-label" for="pay-emp">' + AW.esc(en ? 'Employee' : 'الموظف') + '</label>' +
          '<select id="pay-emp" class="acc-filter-select">' + employees.map(function (e) {
            return '<option value="' + AW.esc(e.id) + '">' + AW.esc(en ? e.name_en : e.name_ar) + '</option>';
          }).join('') + '</select>' +
          '<label class="adm-acc-label" for="pay-start">' + AW.esc(en ? 'Period start' : 'بداية الفترة') + '</label>' +
          '<input id="pay-start" type="date" class="adm-nl-input">' +
          '<label class="adm-acc-label" for="pay-end">' + AW.esc(en ? 'Period end' : 'نهاية الفترة') + '</label>' +
          '<input id="pay-end" type="date" class="adm-nl-input">' +
        '</div>' +
        '<div id="pay-accruals"></div>' +
        '<div class="adm-acc-row-actions"><button type="button" id="pay-record" class="acc-btn acc-btn-primary acc-btn-sm">' +
          AW.esc(en ? 'Record payout' : 'تسجيل الصرف') + '</button></div>' +
      '</section>' +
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
              ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-capability="payouts.approve" data-approve-payout="' + AW.esc(p.id) + '">' + AW.esc(en ? 'Approve payout' : 'اعتماد الصرف') + '</button>' +
                '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-capability="payouts.delete" data-delete-payout="' + AW.esc(p.id) + '" style="margin-inline-start:0.4rem;">' + AW.esc(en ? 'Delete draft' : 'حذف المسودة') + '</button>'
              : '<a href="admin-profits-record.html?type=payout&id=' + p.id + '" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Details' : 'التفاصيل') + '</a>') + '</td></tr>';
        }).join('') +
      '</tbody></table></div></section>';

    // The commissions the chosen employee can still be paid from, each with the
    // amount that is left of it. A typed amount above the remaining one is
    // clamped to it here, and the route refuses it anyway if it slips through.
    function renderAccrualPicker() {
      var box = document.getElementById('pay-accruals');
      if (!box) return;
      var sel = document.getElementById('pay-emp');
      var mine = openCommissions.filter(function (c) { return c.employee_user_id === (sel && sel.value); });
      if (!mine.length) {
        box.innerHTML = '<p class="acc-page-subtitle" style="margin:0.6rem 0 0;">' +
          AW.esc(en ? 'This employee has no commission left to pay.' : 'لا توجد عمولة متبقية لهذا الموظف.') + '</p>';
        return;
      }
      // One line per commission, its figures in the line's own text and the
      // amount to take in a field beside it. The figures sit in a single run of
      // text so nothing clips them at a narrow width.
      box.innerHTML = '<div style="display:flex;flex-direction:column;gap:0.35rem;margin:0.6rem 0;">' +
        mine.map(function (c) {
          return '<label style="display:flex;gap:1rem;align-items:center;padding:0.45rem 0;border-top:1px solid var(--color-border-subtle);">' +
            '<span style="flex:1;min-width:12rem;">' + AW.esc(c.booking_reference || c.id) +
              ' — ' + AW.esc(en ? 'amount' : 'المبلغ') + ' ' + AW.esc(SH.formatMoney(c.sales_comm, en)) +
              ' · ' + AW.esc(en ? 'remaining' : 'المتبقي') + ' ' + AW.esc(SH.formatMoney(c.remaining, en)) +
            '</span>' +
            '<input type="number" class="adm-nl-input" style="max-width:8rem;" min="0" max="' + c.remaining + '" step="0.01" ' +
              'data-pay-accrual="' + AW.esc(c.id) + '" data-pay-left="' + c.remaining + '" value="0">' +
          '</label>';
        }).join('') +
      '</div>';
    }
    renderAccrualPicker();
    var payEmp = document.getElementById('pay-emp');
    if (payEmp) payEmp.addEventListener('change', renderAccrualPicker);
    var payRecord = document.getElementById('pay-record');
    if (payRecord) payRecord.addEventListener('click', function () {
      var emp = document.getElementById('pay-emp');
      var start = document.getElementById('pay-start');
      var end = document.getElementById('pay-end');
      var items = [];
      root.querySelectorAll('[data-pay-accrual]').forEach(function (inp) {
        var left = Number(inp.getAttribute('data-pay-left')) || 0;
        var want = Number(inp.value) || 0;
        if (want > 0) items.push({ accrual_id: inp.getAttribute('data-pay-accrual'), amount_piastres: Math.round(Math.min(want, left) * 100) });
      });
      if (!items.length) {
        AW.showToast(en ? 'Enter an amount against at least one commission.' : 'أدخل مبلغاً على عمولة واحدة على الأقل.');
        return;
      }
      if (!start.value || !end.value) {
        AW.showToast(en ? 'The payout needs its period.' : 'الصرف يحتاج فترته.');
        return;
      }
      payRecord.disabled = true;
      D.recordPayout({ employee_user_id: emp.value, period_start: start.value, period_end: end.value, items: items }).then(function (res) {
        payRecord.disabled = false;
        if (!res || !res.ok) {
          var code = (res && res.error) || 'REQUEST_FAILED';
          var msg = {
            PAYOUT_EXCEEDS_ACCRUAL: en ? 'one amount is more than what is left of its commission.' : 'أحد المبالغ أكبر من المتبقي من عمولته.',
            ACCRUAL_NOT_PAYABLE: en ? 'a chosen commission has not reached the point where it can be paid.' : 'إحدى العمولات المختارة لم تصل بعد إلى حالة تسمح بصرفها.',
            ACCRUAL_NOT_THIS_EMPLOYEE: en ? 'a chosen commission belongs to another employee.' : 'إحدى العمولات المختارة تخص موظفاً آخر.',
            PAYOUT_ITEMS_REQUIRED: en ? 'the payout needs at least one commission.' : 'الصرف يحتاج عمولة واحدة على الأقل.',
            NO_API: en ? 'the server was unreachable.' : 'تعذّر الوصول إلى الخادم.',
            REQUEST_FAILED: en ? 'the server refused the request.' : 'رفض الخادم الطلب.'
          }[code] || ((en ? 'refused (' : 'رُفض الطلب (') + code + ')');
          AW.showToast((en ? 'Not recorded: ' : 'لم يُسجل الصرف: ') + msg);
          return;
        }
        AW.showToast(en ? 'Payout recorded as a draft; approve it below.' : 'تم تسجيل الصرف كمسودة، واعتمده من الجدول.');
        renderPayouts();
      });
    });

    // A draft that was not approved can be deleted; an approved or paid row
    // cannot, and the refusal names its state.
    root.querySelectorAll('[data-delete-payout]').forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true;
        D.deletePayout(b.getAttribute('data-delete-payout')).then(function (res) {
          b.disabled = false;
          if (!res || !res.ok) {
            var code = (res && res.error) || 'REQUEST_FAILED';
            var msg = {
              PAYOUT_NOT_DELETABLE: en ? 'this payout is already approved, so it cannot be deleted.' : 'هذا الصرف معتمد بالفعل، ولا يمكن حذفه.',
              PAYOUT_NOT_FOUND: en ? 'no payout with that id.' : 'لا يوجد صرف بهذا الرقم.',
              NO_API: en ? 'the server was unreachable.' : 'تعذّر الوصول إلى الخادم.',
              REQUEST_FAILED: en ? 'the server refused the request.' : 'رفض الخادم الطلب.'
            }[code] || ((en ? 'refused (' : 'رُفض الطلب (') + code + ')');
            AW.showToast((en ? 'Not deleted: ' : 'لم يُحذف الصرف: ') + msg);
            return;
          }
          AW.showToast(en ? 'Draft payout deleted.' : 'تم حذف مسودة الصرف.');
          renderPayouts();
        });
      });
    });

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
