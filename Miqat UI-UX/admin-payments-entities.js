/* ==========================================================================
   Miqat Admin Workspace — Page 7: Companies, Profiles, Commissions & Bonuses
   ========================================================================== */
(function () {
  'use strict';

  var route = document.body.getAttribute('data-pay-route') || '';
  var compQ = '', compView = 'cards', activeTab = 'overview';

  function hdr(ar, enT, sAr, sEn, act) {
    var AW = window.AdminWorkspace, en = AW.isEn();
    return '<div class="sls-card adm-usr-header"><div><h1 class="acc-page-title">' + AW.esc(en ? enT : ar) + '</h1><p class="acc-page-subtitle">' + AW.esc(en ? sEn : sAr) + '</p></div><div class="adm-usr-header-actions">' + (act || '') + '</div></div>';
  }

  function renderCompanies() {
    var root = document.getElementById('pay-page-root');
    var AW = window.AdminWorkspace, D = window.AdminPaymentsData, SH = window.AdminPaymentsShell;
    var en = AW.isEn(), st = D.getState();
    var list = st.companies.filter(function (c) {
      if (!compQ) return true;
      return (c.name_ar + ' ' + c.name_en + ' ' + c.city_ar).toLowerCase().indexOf(compQ.toLowerCase()) >= 0;
    });

    root.innerHTML =
      hdr('السجلات المالية للشركات', 'Company Financial Records',
        'دليل الشركات الشريكة مع المتحصلات والمحول والمستحقات وعمولة ميقات، والانتقال للملف المالي الكامل.',
        'Partner company directory with collections, transfers, dues, and drill-down to 11-tab Company Financial Profile.') +
      '<section class="sls-card"><div class="adm-acc-row-actions" style="justify-content:space-between;flex-wrap:wrap;gap:0.6rem;margin-bottom:0.85rem;">' +
        SH.renderSearchBox('cmp7-q', compQ, en ? 'Search company...' : 'ابحث باسم الشركة...') +
        '<div class="adm-acc-row-actions">' +
          '<button type="button" class="acc-btn acc-btn-sm ' + (compView === 'cards' ? 'acc-btn-primary' : 'acc-btn-secondary') + '" data-cv="cards">' + AW.esc(en ? 'Cards' : 'بطاقات') + '</button>' +
          '<button type="button" class="acc-btn acc-btn-sm ' + (compView === 'table' ? 'acc-btn-primary' : 'acc-btn-secondary') + '" data-cv="table">' + AW.esc(en ? 'Table' : 'جدول') + '</button>' +
        '</div></div>' +
        (compView === 'cards' ? (
          '<div class="adm-usr-2col">' + list.map(function (c) {
            return '<div class="adm-usr-dir-card"><div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? c.name_en : c.name_ar) + '</strong>' + SH.statusPill(c.status, en) + '</div>' +
              '<div style="font-size:0.8rem;color:var(--color-text-muted);">' + AW.esc((en ? 'Collected: ' : 'المحصل: ') + SH.formatMoney(c.customer_paid, en) + ' • ' + (en ? 'Transferred: ' : 'المحول: ') + SH.formatMoney(c.transferred, en)) + '</div>' +
              '<div style="font-size:0.8rem;">' + AW.esc((en ? 'Remaining Dues: ' : 'المتبقي للشركة: ') + SH.formatMoney(Math.max(0, c.expected_dues - c.transferred), en)) + '</div>' +
              '<a href="admin-payments-company-profile.html?id=' + c.id + '" class="acc-btn acc-btn-primary acc-btn-sm" style="align-self:flex-start;">' + AW.esc(en ? 'Open Financial Profile' : 'فتح الملف المالي') + '</a></div>';
          }).join('') + '</div>'
        ) : (
          '<div class="adm-usr-table-wrap" tabindex="0"><table class="adm-usr-table"><thead><tr><th>' + AW.esc(en ? 'Company' : 'الشركة') + '</th><th>' + AW.esc(en ? 'Paid' : 'المحصل') + '</th><th>' + AW.esc(en ? 'Transferred' : 'المحول') + '</th><th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th><th>' + AW.esc(en ? 'Action' : 'إجراء') + '</th></tr></thead><tbody>' +
          list.map(function (c) {
            return '<tr><td data-label="' + AW.esc(en ? 'Company' : 'الشركة') + '"><strong>' + AW.esc(en ? c.name_en : c.name_ar) + '</strong></td><td data-label="' + AW.esc(en ? 'Paid' : 'المحصل') + '">' + AW.esc(SH.formatMoney(c.customer_paid, en)) + '</td><td data-label="' + AW.esc(en ? 'Transferred' : 'المحول') + '">' + AW.esc(SH.formatMoney(c.transferred, en)) + '</td><td data-label="' + AW.esc(en ? 'Status' : 'الحالة') + '">' + SH.statusPill(c.status, en) + '</td><td data-label="' + AW.esc(en ? 'Action' : 'إجراء') + '"><a href="admin-payments-company-profile.html?id=' + c.id + '" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Open' : 'فتح') + '</a></td></tr>';
          }).join('') + '</tbody></table></div>'
        )) +
      '</section>';

    var q = document.getElementById('cmp7-q');
    if (q) q.addEventListener('input', function () { compQ = q.value; renderCompanies(); });
    root.querySelectorAll('[data-cv]').forEach(function (b) { b.addEventListener('click', function () { compView = b.getAttribute('data-cv'); renderCompanies(); }); });
  }

  function renderCompanyProfile() {
    var root = document.getElementById('pay-page-root');
    var AW = window.AdminWorkspace, D = window.AdminPaymentsData, SH = window.AdminPaymentsShell;
    var en = AW.isEn(), st = D.getState(), qs = new URLSearchParams(window.location.search);
    var cid = qs.get('id') || st.companies[0].id;
    var c = st.companies.find(function (x) { return x.id === cid; }) || st.companies[0];
    var txns = st.transactions.filter(function (t) { return t.company_id === c.id; });
    var tabs = [
      { k: 'overview', ar: 'نظرة عامة', en: 'Overview' }, { k: 'payments', ar: 'مدفوعات العملاء', en: 'Customer Payments' },
      { k: 'transfers', ar: 'التحويلات للشركة', en: 'Company Transfers' }, { k: 'commissions', ar: 'عمولات ميقات', en: 'Miqat Commissions' },
      { k: 'refunds', ar: 'المرتجعات', en: 'Refunds' }, { k: 'cancellations', ar: 'الإلغاءات', en: 'Cancellations' },
      { k: 'modifications', ar: 'تعديلات البرامج', en: 'Program Modifications' }, { k: 'reconciliation', ar: 'المطابقة', en: 'Reconciliation' },
      { k: 'disputes', ar: 'النزاعات', en: 'Disputes' }, { k: 'timeline', ar: 'السجل الزمني', en: 'Activity Timeline' },
      { k: 'reports', ar: 'التقارير', en: 'Reports' }
    ];

    root.innerHTML =
      hdr(en ? c.name_en : c.name_ar, c.name_en, 'الملف المالي الشامل للشركة بجميع التبويبات الـ ١١.', 'Complete 11-tab Company Financial Profile.',
        '<a href="admin-payments-companies.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Back to Companies' : 'العودة للشركات') + '</a>') +
      '<section class="sls-card"><div class="adm-usr-sublinks" style="margin-top:0;padding-top:0;border-top:none;margin-bottom:0.9rem;">' +
        tabs.map(function (t) { return '<button type="button" class="adm-sec-link' + (activeTab === t.k ? ' is-active' : '') + '" data-ctab="' + t.k + '">' + AW.esc(en ? t.en : t.ar) + '</button>'; }).join('') +
      '</div>' +
      '<div class="adm-usr-3col" style="margin-bottom:0.85rem;">' +
        '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Customer Payments' : 'مدفوعات العملاء') + '</span><strong>' + AW.esc(SH.formatMoney(c.customer_paid, en)) + '</strong></div>' +
        '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Transferred to Company' : 'المحول للشركة') + '</span><strong>' + AW.esc(SH.formatMoney(c.transferred, en)) + '</strong></div>' +
        '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Miqat Comm Due / Received' : 'عمولة ميقات المستحقة / المستلمة') + '</span><strong>' + AW.esc(SH.formatMoney(c.miqat_comm_due, en) + ' / ' + SH.formatMoney(c.miqat_comm_received, en)) + '</strong></div>' +
      '</div>' +
      (txns.length ? txns.map(function (t) {
        return '<div class="adm-usr-feed-item" style="margin-bottom:0.45rem;"><div class="adm-usr-kpi-top"><strong>' + AW.esc(t.ref + ' • ' + (en ? t.customer_en : t.customer_ar)) + '</strong>' + SH.statusPill(t.status, en) + '</div><div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(SH.formatMoney(t.amount_egp, en) + ' • ' + (en ? t.employee_en : t.employee_ar)) + '</div></div>';
      }).join('') : '<p class="sls-card-desc">' + AW.esc(en ? 'No records in this tab for current company.' : 'لا توجد سجلات إضافية في هذا التبويب حالياً.') + '</p>') +
      '</section>';

    root.querySelectorAll('[data-ctab]').forEach(function (b) { b.addEventListener('click', function () { activeTab = b.getAttribute('data-ctab'); renderCompanyProfile(); }); });
  }

  function renderCommissions() {
    var root = document.getElementById('pay-page-root');
    var AW = window.AdminWorkspace, D = window.AdminPaymentsData, SH = window.AdminPaymentsShell;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      hdr('عمولات المبيعات — قاعدة الشروط الثلاثة', 'Sales Commissions & 3-Condition Eligibility',
        'لا تستحق عمولة المبيعات للصرف إلا عند تحقق الشروط الثلاثة: اكتمال الحجز، استلام ميقات لعمولتها، وتحويل المتبقي للشركة.',
        'Payout-eligible only when: (1) Booking completed, (2) Miqat commission received, (3) Remaining transferred to company.') +
      '<section class="sls-card"><div class="adm-usr-table-wrap" tabindex="0"><table class="adm-usr-table"><thead><tr><th>' + AW.esc(en ? 'Sales Employee' : 'موظف المبيعات') + '</th><th>' + AW.esc(en ? 'Amount' : 'المبلغ') + '</th><th>' + AW.esc(en ? '1. Completed' : '١. الاكتمال') + '</th><th>' + AW.esc(en ? '2. Miqat Comm' : '٢. عمولة ميقات') + '</th><th>' + AW.esc(en ? '3. Transferred' : '٣. التحويل') + '</th><th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th></tr></thead><tbody>' +
      (st.commissions.length ? st.commissions.map(function (c) {
        return '<tr><td data-label="' + AW.esc(en ? 'Employee' : 'الموظف') + '"><a href="admin-payments-employee-profile.html?id=' + c.employee_id + '" style="font-weight:700;color:var(--color-link);">' + AW.esc(en ? c.employee_en : c.employee_ar) + '</a><div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(en ? c.company_en : c.company_ar) + '</div></td>' +
          '<td data-label="' + AW.esc(en ? 'Amount' : 'المبلغ') + '"><strong>' + AW.esc(SH.formatMoney(c.amount, en)) + '</strong></td>' +
          '<td data-label="' + AW.esc(en ? 'Completed' : 'الاكتمال') + '">' + SH.statusPill(c.booking_completed ? 'verified' : 'pending', en) + '</td>' +
          '<td data-label="' + AW.esc(en ? 'Miqat Comm' : 'عمولة ميقات') + '">' + SH.statusPill(c.miqat_commission_received ? 'verified' : 'pending', en) + '</td>' +
          '<td data-label="' + AW.esc(en ? 'Transferred' : 'التحويل') + '">' + SH.statusPill(c.company_balance_transferred ? 'verified' : 'not_eligible', en) + '</td>' +
          '<td data-label="' + AW.esc(en ? 'Status' : 'الحالة') + '">' + SH.statusPill(c.status, en) + '</td></tr>';
      }).join('') : '<tr><td colspan="6" style="padding:0.9rem;color:var(--color-text-muted);">' + AW.esc(en ? 'No sales commission is recorded yet.' : 'لا توجد عمولات مبيعات مسجلة حتى الآن.') + '</td></tr>') + '</tbody></table></div></section>';
  }

  function renderEmployeeProfile() {
    var root = document.getElementById('pay-page-root');
    var AW = window.AdminWorkspace, D = window.AdminPaymentsData, SH = window.AdminPaymentsShell;
    var en = AW.isEn(), st = D.getState(), qs = new URLSearchParams(window.location.search);
    var eid = qs.get('id') || '';
    var isAccounts = eid.indexOf('ACC-') === 0;
    var comms = isAccounts ? [] : st.commissions.filter(function (c) { return c.employee_id === eid; });
    var bons = st.bonuses.filter(function (b) { return b.employee_id === eid; });
    var empName = (comms[0] && (en ? comms[0].employee_en : comms[0].employee_ar)) || (bons[0] && (en ? bons[0].employee_en : bons[0].employee_ar)) || (en ? 'Employee' : 'موظف');

    root.innerHTML =
      hdr(empName, empName, isAccounts ? 'ملف موظف حسابات (راتب ثابت + مكافآت فقط، بدون عمولات مبيعات).' : 'الملف المالي لموظف المبيعات (العمولات والمكافآت المرتبطة).',
        isAccounts ? 'Accounts employee profile: fixed salary & bonuses only — never Sales commissions.' : 'Sales employee financial profile: commissions & bonuses.',
        '<a href="admin-payments-commissions.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Back' : 'عودة') + '</a>') +
      '<section class="sls-card"><h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(isAccounts ? (en ? 'Bonuses (Accounts: 0% Sales Commission)' : 'المكافآت (الحسابات: ٠٪ عمولة مبيعات)') : (en ? 'Commissions & Bonuses' : 'العمولات والمكافآت')) + '</h2>' +
        (comms.concat(bons).length ? comms.concat(bons).map(function (it) {
          return '<div class="adm-usr-feed-item" style="margin-bottom:0.45rem;"><div class="adm-usr-kpi-top"><strong>' + AW.esc(SH.formatMoney(it.amount, en)) + '</strong>' + SH.statusPill(it.status, en) + '</div><div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc((it.reason_ar || it.company_ar || '') + ' • ' + AW.formatDate(it.date)) + '</div></div>';
        }).join('') : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No commission or bonus is recorded for this employee yet.' : 'لا توجد عمولات أو مكافآت مسجلة لهذا الموظف حتى الآن.') + '</p>') +
      '</section>';
  }

  function renderBonuses() {
    var root = document.getElementById('pay-page-root');
    var AW = window.AdminWorkspace, SH = window.AdminPaymentsShell;
    var en = AW.isEn();

    // No table holds a discretionary or performance bonus. shift_bonuses exists
    // but it records an overtime decision against one work session (seconds and
    // an amount), which is a different thing from this card's claim, so it is
    // not used to fill it.
    root.innerHTML =
      hdr('مكافآت الموظفين (المبيعات والحسابات)', 'Employee Bonuses (Sales & Accounts)',
        'مكافآت تقديرية وأداء منفصلة عن عمولات المبيعات.',
        'Discretionary and performance bonuses, separate from Sales commissions.') +
      '<section class="sls-card"><h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(en ? 'Discretionary and performance bonuses' : 'مكافآت تقديرية وأداء') + '</h2>' +
        '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en
          ? 'No bonus is recorded yet. The card shows no amount because no row exists for one.'
          : 'لا توجد مكافآت مسجلة حتى الآن. لا تعرض هذه البطاقة أي مبلغ لعدم توفر بيانات مسجلة.') + '</p>' +
      '</section>';
  }

  function dispatch() {
    if (route === 'admin-payments-companies.html') renderCompanies();
    else if (route === 'admin-payments-company-profile.html') renderCompanyProfile();
    else if (route === 'admin-payments-commissions.html') renderCommissions();
    else if (route === 'admin-payments-employee-profile.html') renderEmployeeProfile();
    else if (route === 'admin-payments-bonuses.html') renderBonuses();
  }

  window.AdminPaymentsShell.mountPage(route, dispatch);

  // The employee profile's commission card reads st.commissions, which the payments
  // module syncs from /api/admin/payments/overview.
  if (window.MiqatCardSources) {
    ['العمولات والمكافآت', 'Commissions & Bonuses', 'المكافآت (الحسابات'].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: ['commissions'], prototype: [] });
    });
  }
})();
