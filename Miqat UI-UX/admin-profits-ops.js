/* ==========================================================================
   Miqat Admin Workspace — Page 6: Workspaces 02, 03, 07, 08, 09 & 10
   Revenue, Profitability, Settlements, Refunds, Contracts & Expenses
   ========================================================================== */
(function () {
  'use strict';

  var route = document.body.getAttribute('data-prf-route') || '';
  var revQ = '', revMethod = 'all';

  function hdr(ar, enT, sAr, sEn, act) {
    var AW = window.AdminWorkspace, en = AW.isEn();
    return '<div class="sls-card adm-usr-header">' +
      '<div><h1 class="acc-page-title">' + AW.esc(en ? enT : ar) + '</h1>' +
      '<p class="acc-page-subtitle">' + AW.esc(en ? sEn : sAr) + '</p></div>' +
      '<div class="adm-usr-header-actions">' + (act || '') + '</div></div>';
  }

  function methodLabel(m, en) {
    var map = { bank_transfer: { ar: 'تحويل بنكي', en: 'Bank Transfer' }, instapay: { ar: 'إنستا باي', en: 'InstaPay' }, cash: { ar: 'نقدي', en: 'Cash' }, ewallet: { ar: 'محفظة إلكترونية', en: 'E-Wallet' } };
    return (map[m] && (en ? map[m].en : map[m].ar)) || m;
  }

  function renderRevenue() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();
    var list = st.revenues.filter(function (r) {
      if (revMethod !== 'all' && r.method !== revMethod) return false;
      if (revQ) {
        var hay = [r.id, r.booking_id, r.customer_ar, r.customer_en, r.company_ar, r.company_en, r.proof].join(' ').toLowerCase();
        if (hay.indexOf(revQ.toLowerCase()) < 0) return false;
      }
      return true;
    });

    root.innerHTML =
      hdr('مركز الإيرادات والتحصيل', 'Revenue & Income Center',
        'تسجيل وتوثيق جميع المتحصلات (بنك، إنستا باي، نقدي، محافظ) وربطها بالحجز والعقد وحساب الاستقبال.',
        'All incoming receipts across bank, InstaPay, cash, and e-wallets linked to bookings and receiving accounts.') +
      '<section class="sls-card">' +
        '<div class="adm-acc-row-actions" style="flex-wrap:wrap;gap:0.55rem;margin-bottom:0.85rem;">' +
          SH.renderSearchBox('rev-q', revQ, en ? 'Search receipt, customer, company, proof...' : 'ابحث بالإيصال، العميل، الشركة، أو رقم المرجع...') +
          '<select id="rev-mth" class="adm-usr-select" aria-label="Payment Method">' +
            '<option value="all">' + AW.esc(en ? 'All Methods' : 'كل وسائل الدفع') + '</option>' +
            ['bank_transfer', 'instapay', 'cash', 'ewallet'].map(function (m) {
              return '<option value="' + m + '"' + (revMethod === m ? ' selected' : '') + '>' + AW.esc(methodLabel(m, en)) + '</option>';
            }).join('') +
          '</select>' +
        '</div>' +
        '<div class="adm-usr-table-wrap" tabindex="0" role="region" aria-label="Revenue Table"><table class="adm-usr-table">' +
          '<thead><tr><th>' + AW.esc(en ? 'Customer / Company' : 'العميل / الشركة') + '</th><th>' + AW.esc(en ? 'Program / Employee' : 'البرنامج / الموظف') + '</th><th>' + AW.esc(en ? 'Method / Proof' : 'الوسيلة / الإثبات') + '</th><th>' + AW.esc(en ? 'Amount' : 'المبلغ') + '</th><th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th><th>' + AW.esc(en ? 'Record' : 'التفاصيل') + '</th></tr></thead><tbody>' +
          list.map(function (r) {
            return '<tr><td data-label="' + AW.esc(en ? 'Customer' : 'العميل') + '"><strong>' + AW.esc(en ? r.customer_en : r.customer_ar) + '</strong><div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(en ? r.company_en : r.company_ar) + '</div></td>' +
              '<td data-label="' + AW.esc(en ? 'Program' : 'البرنامج') + '">' + AW.esc(en ? r.program_en : r.program_ar) + '<div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(en ? r.employee_en : r.employee_ar) + '</div></td>' +
              '<td data-label="' + AW.esc(en ? 'Method' : 'الوسيلة') + '">' + AW.esc(methodLabel(r.method, en) + ' • ' + r.proof) + '</td>' +
              '<td data-label="' + AW.esc(en ? 'Amount' : 'المبلغ') + '"><strong>' + AW.esc(SH.formatMoney(r.amount, en)) + '</strong></td>' +
              '<td data-label="' + AW.esc(en ? 'Status' : 'الحالة') + '">' + SH.statusPill(r.status, en) + '</td>' +
              '<td data-label="' + AW.esc(en ? 'Record' : 'التفاصيل') + '"><a href="admin-profits-record.html?type=revenue&id=' + r.id + '" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Inspect' : 'عرض') + '</a></td></tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>';

    var rq = document.getElementById('rev-q');
    if (rq) rq.addEventListener('input', function () { revQ = rq.value; renderRevenue(); });
    var rqc = document.getElementById('rev-q-clear');
    if (rqc) rqc.addEventListener('click', function () { revQ = ''; renderRevenue(); });
    var rm = document.getElementById('rev-mth');
    if (rm) rm.addEventListener('change', function () { revMethod = rm.value; renderRevenue(); });
  }

  function renderProfitability() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();

    // Rank sales employees by REALIZED NET PROFIT generated for Miqat (not gross volume alone)
    var empMap = {};
    st.contracts.forEach(function (c) {
      var k = c.employee_id;
      if (!empMap[k]) empMap[k] = { name_ar: c.employee_ar, name_en: c.employee_en, gross: 0, net_miqat: 0, comm: 0, refunds: 0 };
      empMap[k].gross += c.signed_value;
      empMap[k].comm += c.sales_commission;
      empMap[k].refunds += c.refunds;
      if (c.execution_status === 'completed' && c.miqat_commission_received) {
        empMap[k].net_miqat += (c.miqat_commission - c.sales_commission - c.expenses + c.adjustments);
      }
    });
    var emps = Object.keys(empMap).map(function (k) { return empMap[k]; }).sort(function (a, b) { return b.net_miqat - a.net_miqat; });

    root.innerHTML =
      hdr('تحليل الربحية الشامل', 'Profitability Analysis',
        'ترتيب موظفي المبيعات حسب صافي الربح المحقق فعلياً لميقات وليس إجمالي المبيعات فقط، مع تحليل الشركات والبرامج والعروض.',
        'Sales employee ranking prioritized by realized net profit generated for Miqat, plus Company, Program, and Contract profitability.') +
      '<section class="sls-card">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.75rem;">' + AW.esc(en ? 'Sales Employees Ranked by Realized Net Profit' : 'ترتيب موظفي المبيعات حسب صافي الربح المحقق لميقات') + '</h2>' +
        '<div class="adm-usr-2col">' +
          emps.map(function (e, idx) {
            return '<div class="adm-usr-dir-card">' +
              '<div class="adm-usr-kpi-top"><strong>#' + (idx + 1) + ' ' + AW.esc(en ? e.name_en : e.name_ar) + '</strong><span class="status-pill status-pill-navy">' + AW.esc(SH.formatMoney(e.net_miqat, en)) + '</span></div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? ('Gross Signed: ' + SH.formatMoney(e.gross, en) + ' • Sales Comm: ' + SH.formatMoney(e.comm, en)) : ('إجمالي العقود: ' + SH.formatMoney(e.gross, en) + ' • عمولات المبيعات: ' + SH.formatMoney(e.comm, en))) + '</div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>';
  }

  function renderSettlements() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      hdr('تسويات وتحويلات الشركات', 'Company Settlements & Transfers',
        'تتطلب جميع تسويات وتحويلات الشركات موافقة المشرف العام مع تتبع المبلغ المحول مقابل المؤكد من الشركة.',
        'Requires Super Admin approval; tracks expected, Miqat-transferred, and company-confirmed amounts separately.') +
      '<section class="sls-card"><div class="adm-usr-table-wrap" tabindex="0" role="region" aria-label="Settlements Table"><table class="adm-usr-table">' +
        '<thead><tr><th>' + AW.esc(en ? 'Company / Customer' : 'الشركة / العميل') + '</th><th>' + AW.esc(en ? 'Expected / Transferred / Confirmed' : 'المستحق / المحول / المؤكد') + '</th><th>' + AW.esc(en ? 'Prepared / Reviewed' : 'الإعداد / المراجعة') + '</th><th>' + AW.esc(en ? 'Status' : 'الحالة') + '</th><th>' + AW.esc(en ? 'Approval' : 'الاعتماد') + '</th></tr></thead><tbody>' +
        st.settlements.map(function (s) {
          return '<tr><td data-label="' + AW.esc(en ? 'Company' : 'الشركة') + '"><strong>' + AW.esc(en ? s.company_en : s.company_ar) + '</strong><div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc((en ? s.customer_en : s.customer_ar) + ' • ' + s.booking_id) + '</div></td>' +
            '<td data-label="' + AW.esc(en ? 'Amounts' : 'المبالغ') + '">' + AW.esc(SH.formatMoney(s.expected_amount, en)) + ' / <strong>' + AW.esc(SH.formatMoney(s.transferred_amount, en)) + '</strong> / ' + AW.esc(SH.formatMoney(s.company_confirmed_amount, en)) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Staff' : 'الموظفون') + '">' + AW.esc((en ? s.miqat_emp_en : s.miqat_emp_ar) + ' ↔ ' + (en ? s.company_rep_en : s.company_rep_ar)) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Status' : 'الحالة') + '">' + SH.statusPill(s.status, en) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Action' : 'الإجراء') + '">' + (s.status === 'awaiting_approval' ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-set-app="' + s.id + '">' + AW.esc(en ? 'Super Admin Approve' : 'اعتماد المشرف العام') + '</button>' : '<a href="admin-profits-record.html?type=settlement&id=' + s.id + '" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Inspect' : 'عرض') + '</a>') + '</td></tr>';
        }).join('') +
      '</tbody></table></div></section>';

    root.querySelectorAll('[data-set-app]').forEach(function (b) {
      b.addEventListener('click', function () {
        D.approveSettlement(b.getAttribute('data-set-app'), SH.isSuperAdmin(), 'Super Admin approval');
        AW.showToast(en ? 'Settlement approved.' : 'تم اعتماد تسوية الشركة.');
        renderSettlements();
      });
    });
  }

  function renderRefunds() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();
    var respAr = { company: 'الشركة', customer: 'العميل', sales_employee: 'موظف المبيعات', miqat: 'ميقات', external: 'سبب خارجي' };

    root.innerHTML =
      hdr('مركز المرتجعات والخسائر المالية', 'Refunds & Financial Losses Center',
        'مراجعة الأدلة وتقييم المسؤولية دون إسناد تلقائي، مع اشتراط موافقة المشرف العام قبل أي صرف.',
        'Evidence-backed responsibility assessment with mandatory Super Admin approval before payout.') +
      '<section class="sls-card"><div class="adm-usr-2col">' +
        st.refunds.map(function (r) {
          return '<div class="adm-usr-dir-card">' +
            '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? r.customer_en : r.customer_ar) + '</strong>' + SH.statusPill(r.status, en) + '</div>' +
            '<div style="font-size:0.82rem;">' + AW.esc(en ? r.reason_en : r.reason_ar) + '</div>' +
            '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? ('Requested: ' + SH.formatMoney(r.requested_amount, en) + ' • Responsibility: ' + r.responsibility) : ('المطلوب: ' + SH.formatMoney(r.requested_amount, en) + ' • المسؤولية: ' + (respAr[r.responsibility] || r.responsibility))) + '</div>' +
            '<div style="font-size:0.76rem;">' + AW.esc(en ? ('Evidence: ' + r.evidence_en) : ('الدليل: ' + r.evidence_ar)) + '</div>' +
            (r.status === 'pending' ? '<div class="adm-acc-row-actions">' +
              '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-ref="' + r.id + '" data-dec="approved">' + AW.esc(en ? 'Approve' : 'اعتماد') + '</button>' +
              '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-ref="' + r.id + '" data-dec="returned">' + AW.esc(en ? 'Return' : 'إرجاع') + '</button>' +
              '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-ref="' + r.id + '" data-dec="rejected">' + AW.esc(en ? 'Reject' : 'رفض') + '</button>' +
            '</div>' : '') +
          '</div>';
        }).join('') +
      '</div></section>';

    root.querySelectorAll('[data-ref]').forEach(function (b) {
      b.addEventListener('click', function () {
        D.decideRefund(b.getAttribute('data-ref'), b.getAttribute('data-dec'), SH.isSuperAdmin(), 'Super Admin decision');
        AW.showToast(en ? 'Refund decision saved.' : 'تم تسجيل قرار الاسترداد.');
        renderRefunds();
      });
    });
  }

  function renderContracts() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      hdr('العقود والالتزامات المالية', 'Contracts & Financial Obligations',
        'توقيع العقد لا يعني التحصيل أو الاكتساب تلقائياً؛ عرض القيمة الموقعة والمحصلة وعمولة ميقات والمبيعات وصافي الربح.',
        'Signed value is distinct from collected and earned amounts; tracks Miqat/Sales commissions and net profit.') +
      '<section class="sls-card"><div class="adm-usr-table-wrap" tabindex="0" role="region" aria-label="Contracts Table"><table class="adm-usr-table">' +
        '<thead><tr><th>' + AW.esc(en ? 'Contract / Customer' : 'العقد / العميل') + '</th><th>' + AW.esc(en ? 'Signed / Collected / Remaining' : 'الموقع / المحصل / المتبقي') + '</th><th>' + AW.esc(en ? 'Miqat / Sales Comm' : 'عمولة ميقات / المبيعات') + '</th><th>' + AW.esc(en ? 'Execution' : 'التنفيذ') + '</th><th>' + AW.esc(en ? 'Details' : 'التفاصيل') + '</th></tr></thead><tbody>' +
        st.contracts.map(function (c) {
          return '<tr><td data-label="' + AW.esc(en ? 'Contract' : 'العقد') + '"><strong>' + AW.esc(en ? c.customer_en : c.customer_ar) + '</strong><div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc((en ? c.company_en : c.company_ar) + ' • ' + (en ? c.program_en : c.program_ar)) + '</div></td>' +
            '<td data-label="' + AW.esc(en ? 'Values' : 'القيم') + '">' + AW.esc(SH.formatMoney(c.signed_value, en)) + ' / <strong>' + AW.esc(SH.formatMoney(c.collected_amount, en)) + '</strong> / ' + AW.esc(SH.formatMoney(c.signed_value - c.collected_amount, en)) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Commissions' : 'العمولات') + '">' + AW.esc(SH.formatMoney(c.miqat_commission, en)) + ' / ' + AW.esc(SH.formatMoney(c.sales_commission, en)) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Status' : 'الحالة') + '">' + SH.statusPill(c.execution_status, en) + '</td>' +
            '<td data-label="' + AW.esc(en ? 'Details' : 'التفاصيل') + '"><a href="admin-profits-record.html?type=contract&id=' + c.id + '" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Inspect' : 'عرض') + '</a></td></tr>';
        }).join('') +
      '</tbody></table></div></section>';
  }

  function renderExpenses() {
    var root = document.getElementById('prf-page-root');
    var AW = window.AdminWorkspace, D = window.AdminProfitsData, SH = window.AdminProfitsShell;
    var en = AW.isEn(), st = D.getState();

    root.innerHTML =
      hdr('المصروفات التشغيلية', 'Operating Expenses',
        'تتطلب جميع اعتمادات المصروفات موافقة المشرف العام حصراً دون أي استثناء أو حد أدنى.',
        'All operating expense approvals strictly require Super Admin approval with zero threshold bypasses.') +
      '<section class="sls-card"><div class="adm-usr-2col">' +
        st.expenses.map(function (ex) {
          return '<div class="adm-usr-dir-card">' +
            '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? ex.category_en : ex.category_ar) + '</strong>' + SH.statusPill(ex.status, en) + '</div>' +
            '<div style="font-size:1.05rem;font-weight:800;">' + AW.esc(SH.formatMoney(ex.amount, en)) + '</div>' +
            '<div style="font-size:0.8rem;">' + AW.esc(en ? ex.reason_en : ex.reason_ar) + '</div>' +
            '<div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc((en ? ex.dept_en : ex.dept_ar) + ' • ' + ex.date + ' • ' + ex.proof) + '</div>' +
            (ex.status === 'pending' ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-exp-app="' + ex.id + '">' + AW.esc(en ? 'Super Admin Approve' : 'اعتماد المشرف العام') + '</button>' : '') +
          '</div>';
        }).join('') +
      '</div></section>';

    root.querySelectorAll('[data-exp-app]').forEach(function (b) {
      b.addEventListener('click', function () {
        D.approveExpense(b.getAttribute('data-exp-app'), SH.isSuperAdmin(), 'Super Admin expense approval');
        AW.showToast(en ? 'Expense approved.' : 'تم اعتماد المصروف.');
        renderExpenses();
      });
    });
  }

  function dispatch() {
    if (route === 'admin-profits-revenue.html') renderRevenue();
    else if (route === 'admin-profits-profitability.html') renderProfitability();
    else if (route === 'admin-profits-settlements.html') renderSettlements();
    else if (route === 'admin-profits-refunds.html') renderRefunds();
    else if (route === 'admin-profits-contracts.html') renderContracts();
    else if (route === 'admin-profits-expenses.html') renderExpenses();
  }

  window.AdminProfitsShell.mountPage(route, dispatch);
})();
