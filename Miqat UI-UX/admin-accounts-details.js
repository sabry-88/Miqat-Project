/* ==========================================================================
   Miqat Admin Workspace — Page 2: Accounts Independent Details Controller
   Supports: ?entity=operation|employee|customer|company&id=...
   ========================================================================== */
(function () {
  'use strict';

  var AW = window.AdminWorkspace;
  var D = window.AdminAccountsData;
  if (!AW || !D) return;

  var params = new URLSearchParams(window.location.search);
  var entity = params.get('entity') || 'operation';
  var id = params.get('id') || '';

  function backBar() {
    var en = AW.isEn();
    return '<div class="adm-acc-emp-foot" style="margin-bottom:1rem;">' +
      '<a href="admin-accounts-dashboard.html" class="acc-btn acc-btn-secondary acc-btn-sm">' +
        (en ? '← Back to Accounts Dashboard' : '→ العودة إلى لوحة الحسابات') +
      '</a>' +
    '</div>';
  }

  function renderOperation(op) {
    var en = AW.isEn();
    var cust = D.getCustomer(op.customer_id);
    var comp = D.getCompany(op.company_id);
    var emp = D.getEmployee(op.employee_id);
    var bc = document.getElementById('adm-det-breadcrumb');
    if (bc) bc.textContent = op.ref;

    return backBar() +
      '<div class="adm-det-grid">' +
        '<section class="sls-card">' +
          '<div class="sls-card-head">' +
            '<div>' +
              '<h1 class="sls-card-title">' + AW.esc(en ? op.title_en : op.title_ar) + '</h1>' +
              '<p class="sls-card-desc">' + AW.esc(op.ref) + ' • ' + AW.esc(op.id) + '</p>' +
            '</div>' +
            '<span class="status-pill status-pill-blue">' + AW.esc(op.status.toUpperCase()) + '</span>' +
          '</div>' +
          '<div class="adm-det-kv-grid">' +
            '<div class="adm-det-kv"><span>' + (en ? 'Amount (Simulated)' : 'القيمة المالية (محاكاة)') + '</span><strong>' + AW.formatNumber(op.amount) + ' ' + (en ? 'EGP' : 'ج.م') + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'SLA Remaining' : 'الوقت المتبقي للـ SLA') + '</span><strong>' + AW.formatNumber(op.sla_minutes_left) + (en ? ' min' : ' دقيقة') + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'Customer' : 'العميل') + '</span><strong>' + (cust ? '<a class="adm-acc-link" href="admin-accounts-details.html?entity=customer&id=' + encodeURIComponent(cust.id) + '">' + AW.esc(en ? cust.name_en : cust.name_ar) + '</a>' : '--') + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'Partner Company' : 'الشركة الشريكة') + '</span><strong>' + (comp ? '<a class="adm-acc-link" href="admin-accounts-details.html?entity=company&id=' + encodeURIComponent(comp.id) + '">' + AW.esc(en ? comp.name_en : comp.name_ar) + '</a>' : '--') + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'Assigned Employee' : 'الموظف المسؤول') + '</span><strong>' + (emp ? '<a class="adm-acc-link" href="admin-accounts-details.html?entity=employee&id=' + encodeURIComponent(emp.id) + '">' + AW.esc(en ? emp.name_en : emp.name_ar) + '</a>' : '--') + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'Last Updated' : 'آخر تحديث') + '</span><strong>' + AW.esc(AW.formatDateTime(op.updated_at)) + '</strong></div>' +
          '</div>' +
          '<div class="adm-acc-emp-task" style="margin-top:0.9rem;">' + AW.esc(en ? op.notes_en : op.notes_ar) + '</div>' +
          '<h2 class="adm-acc-chart-title" style="margin:1rem 0 0.55rem;">' + (en ? 'Verification Checklist' : 'قائمة التحقق والمراجعة') + '</h2>' +
          '<ul class="adm-det-checklist">' +
            (op.checklist || []).map(function (c) {
              return '<li><span>' + AW.esc(en ? c.label_en : c.label_ar) + '</span>' +
                '<span class="status-pill ' + (c.done ? 'status-pill-navy' : 'status-pill-amber') + '">' + (c.done ? (en ? 'Verified' : 'مكتمل') : (en ? 'Pending' : 'معلق')) + '</span></li>';
            }).join('') +
          '</ul>' +
        '</section>' +
        '<aside class="sls-card">' +
          '<h2 class="sls-card-title">' + (en ? 'Executive Decision' : 'قرار الإدارة الفوري') + '</h2>' +
          '<p class="sls-card-desc" style="margin-bottom:0.85rem;">' + (en ? 'Actions persist locally and update the Accounts Dashboard immediately.' : 'تُحفظ الإجراءات محلياً وتنعكس فوراً على لوحة الحسابات.') + '</p>' +
          '<div class="adm-acc-form-row" style="margin-bottom:0.8rem;">' +
            '<label class="adm-acc-label" for="det-op-note">' + (en ? 'Decision Note' : 'ملاحظة القرار') + '</label>' +
            '<textarea id="det-op-note" class="adm-nl-input adm-acc-textarea" rows="3" placeholder="' + (en ? 'Add audit note or decision reason...' : 'أدخل ملاحظة التدقيق أو سبب القرار...') + '"></textarea>' +
          '</div>' +
          '<div class="adm-acc-row-actions">' +
            '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-det-act="approve">' + (en ? 'Approve' : 'اعتماد') + '</button>' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-det-act="return">' + (en ? 'Return' : 'إرجاع') + '</button>' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-det-act="escalate">' + (en ? 'Escalate' : 'تصعيد') + '</button>' +
          '</div>' +
        '</aside>' +
      '</div>';
  }

  function renderEmployee(emp) {
    var en = AW.isEn();
    var bc = document.getElementById('adm-det-breadcrumb');
    if (bc) bc.textContent = en ? emp.name_en : emp.name_ar;
    var assignedOps = D.getOperations().filter(function (o) { return o.employee_id === emp.id; });

    return backBar() +
      '<div class="adm-det-grid">' +
        '<section class="sls-card">' +
          '<div class="sls-card-head">' +
            '<div>' +
              '<h1 class="sls-card-title">' + AW.esc(en ? emp.name_en : emp.name_ar) + '</h1>' +
              '<p class="sls-card-desc">' + AW.esc(en ? emp.role_en : emp.role_ar) + ' • ' + AW.esc(en ? emp.desk_mode_en : emp.desk_mode_ar) + '</p>' +
            '</div>' +
            '<span class="status-pill status-pill-navy">' + AW.esc(emp.shift_window) + '</span>' +
          '</div>' +
          '<div class="adm-det-kv-grid">' +
            '<div class="adm-det-kv"><span>' + (en ? 'Completed Today' : 'المنجز اليوم') + '</span><strong>' + AW.formatNumber(emp.completed_today) + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'SLA Compliance' : 'الالتزام بـ SLA') + '</span><strong>' + AW.formatNumber(emp.sla_compliance_pct) + '%</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'Avg Execution' : 'متوسط زمن التنفيذ') + '</span><strong>' + AW.formatNumber(emp.avg_exec_min) + (en ? ' min' : ' دقيقة') + '</strong></div>' +
            '<div class="adm-det-kv"><span>' + (en ? 'Operational Error Rate' : 'معدل الأخطاء') + '</span><strong>' + AW.formatNumber(emp.error_rate_pct) + '%</strong></div>' +
          '</div>' +
          '<h2 class="adm-acc-chart-title" style="margin:1rem 0 0.55rem;">' + (en ? 'Assigned Operations' : 'العمليات المسندة للموظف') + '</h2>' +
          '<ul class="adm-det-checklist">' +
            assignedOps.map(function (o) {
              return '<li><a class="adm-acc-link" href="admin-accounts-details.html?entity=operation&id=' + encodeURIComponent(o.id) + '">' + AW.esc(o.ref) + ' — ' + AW.esc(en ? o.title_en : o.title_ar) + '</a>' +
                '<span class="status-pill status-pill-blue">' + AW.esc(o.status) + '</span></li>';
            }).join('') +
          '</ul>' +
        '</section>' +
        '<aside class="sls-card">' +
          '<h2 class="sls-card-title">' + (en ? 'Shift Timeline' : 'الخط الزمني للوردية') + '</h2>' +
          '<div class="adm-acc-feed-list" style="margin-top:0.75rem;">' +
            (emp.shift_timeline || []).map(function (t) {
              return '<div class="adm-acc-feed-item">' +
                '<div class="adm-acc-feed-top"><span class="status-pill status-pill-' + t.status + '">' + AW.esc(t.time) + '</span></div>' +
                '<div>' + AW.esc(en ? t.label_en : t.label_ar) + '</div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</aside>' +
      '</div>';
  }

  function renderCustomer(cust) {
    var en = AW.isEn();
    var bc = document.getElementById('adm-det-breadcrumb');
    if (bc) bc.textContent = en ? cust.name_en : cust.name_ar;
    var ops = D.getOperations().filter(function (o) { return o.customer_id === cust.id; });

    return backBar() +
      '<section class="sls-card">' +
        '<div class="sls-card-head">' +
          '<div>' +
            '<h1 class="sls-card-title">' + AW.esc(en ? cust.name_en : cust.name_ar) + '</h1>' +
            '<p class="sls-card-desc">' + AW.esc(cust.phone) + ' • ' + AW.esc(en ? cust.governorate_en : cust.governorate_ar) + '</p>' +
          '</div>' +
          '<span class="status-pill status-pill-blue">' + AW.esc(cust.payment_status) + '</span>' +
        '</div>' +
        '<div class="adm-det-kv-grid">' +
          '<div class="adm-det-kv"><span>' + (en ? 'Total Program Value' : 'إجمالي قيمة البرامج') + '</span><strong>' + AW.formatNumber(cust.total_spent) + ' ' + (en ? 'EGP' : 'ج.م') + '</strong></div>' +
          '<div class="adm-det-kv"><span>' + (en ? 'Paid Amount' : 'المدفوع') + '</span><strong>' + AW.formatNumber(cust.paid_amount) + ' ' + (en ? 'EGP' : 'ج.م') + '</strong></div>' +
          '<div class="adm-det-kv"><span>' + (en ? 'Remaining Balance' : 'المتبقي') + '</span><strong>' + AW.formatNumber(cust.remaining) + ' ' + (en ? 'EGP' : 'ج.م') + '</strong></div>' +
          '<div class="adm-det-kv"><span>' + (en ? 'Risk Flag' : 'مؤشر المخاطر') + '</span><strong>' + AW.esc(cust.risk_flag) + '</strong></div>' +
        '</div>' +
        '<h2 class="adm-acc-chart-title" style="margin:1rem 0 0.55rem;">' + (en ? 'Linked Financial Operations' : 'العمليات المالية المرتبطة') + '</h2>' +
        '<ul class="adm-det-checklist">' +
          ops.map(function (o) {
            return '<li><a class="adm-acc-link" href="admin-accounts-details.html?entity=operation&id=' + encodeURIComponent(o.id) + '">' + AW.esc(o.ref) + ' — ' + AW.esc(en ? o.title_en : o.title_ar) + '</a>' +
              '<span class="status-pill status-pill-navy">' + AW.formatNumber(o.amount) + ' ' + (en ? 'EGP' : 'ج.م') + '</span></li>';
          }).join('') +
        '</ul>' +
      '</section>';
  }

  function renderCompany(comp) {
    var en = AW.isEn();
    var bc = document.getElementById('adm-det-breadcrumb');
    if (bc) bc.textContent = en ? comp.name_en : comp.name_ar;
    var ops = D.getOperations().filter(function (o) { return o.company_id === comp.id; });

    return backBar() +
      '<section class="sls-card">' +
        '<div class="sls-card-head">' +
          '<div>' +
            '<h1 class="sls-card-title">' + AW.esc(en ? comp.name_en : comp.name_ar) + '</h1>' +
            '<p class="sls-card-desc">' + AW.esc(comp.license_no) + ' • ' + (en ? 'Commission: ' : 'العمولة: ') + AW.formatNumber(comp.commission_pct) + '%</p>' +
          '</div>' +
          '<span class="status-pill status-pill-amber">' + AW.esc(comp.status) + '</span>' +
        '</div>' +
        '<div class="adm-det-kv-grid">' +
          '<div class="adm-det-kv"><span>' + (en ? 'Gross Volume' : 'إجمالي المبيعات') + '</span><strong>' + AW.formatNumber(comp.gross_volume) + ' ' + (en ? 'EGP' : 'ج.م') + '</strong></div>' +
          '<div class="adm-det-kv"><span>' + (en ? 'Net Payable' : 'صافي المستحق') + '</span><strong>' + AW.formatNumber(comp.net_payable) + ' ' + (en ? 'EGP' : 'ج.م') + '</strong></div>' +
          '<div class="adm-det-kv"><span>' + (en ? 'Pending Payout' : 'المستحق قيد الصرف') + '</span><strong>' + AW.formatNumber(comp.pending_payout) + ' ' + (en ? 'EGP' : 'ج.م') + '</strong></div>' +
          '<div class="adm-det-kv"><span>' + (en ? 'Last Settlement' : 'آخر تسوية') + '</span><strong>' + AW.esc(comp.last_settlement_date) + '</strong></div>' +
        '</div>' +
        '<h2 class="adm-acc-chart-title" style="margin:1rem 0 0.55rem;">' + (en ? 'Related Operations' : 'العمليات المرتبطة بالشركة') + '</h2>' +
        '<ul class="adm-det-checklist">' +
          ops.map(function (o) {
            return '<li><a class="adm-acc-link" href="admin-accounts-details.html?entity=operation&id=' + encodeURIComponent(o.id) + '">' + AW.esc(o.ref) + ' — ' + AW.esc(en ? o.title_en : o.title_ar) + '</a>' +
              '<span class="status-pill status-pill-blue">' + AW.esc(o.status) + '</span></li>';
          }).join('') +
        '</ul>' +
      '</section>';
  }

  function render() {
    var box = document.getElementById('adm-det-container');
    if (!box) return;
    var en = AW.isEn();
    document.title = en ? 'Accounts Details | Miqat Control Center' : 'تفاصيل الحسابات | مركز تحكم ميقات';

    if (entity === 'employee') {
      var emp = D.getEmployee(id) || D.getEmployees()[0];
      box.innerHTML = renderEmployee(emp);
    } else if (entity === 'customer') {
      var cust = D.getCustomer(id) || D.getCustomers()[0];
      box.innerHTML = renderCustomer(cust);
    } else if (entity === 'company') {
      var comp = D.getCompany(id) || D.getCompanies()[0];
      box.innerHTML = renderCompany(comp);
    } else {
      var op = D.getOperation(id) || D.getOperations()[0];
      box.innerHTML = renderOperation(op);
      box.querySelectorAll('[data-det-act]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var noteEl = document.getElementById('det-op-note');
          D.performOperationAction(op.id, btn.getAttribute('data-det-act'), {
            note: noteEl ? noteEl.value : ''
          });
          AW.showToast(en ? 'Decision saved and synced.' : 'تم حفظ القرار ومزامنته بنجاح.');
          render();
        });
      });
    }
  }

  AW.init().then(function () {
    render();
    AW.onRefresh(render);
  }).catch(function () {});
})();
