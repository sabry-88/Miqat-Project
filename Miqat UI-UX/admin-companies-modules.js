/* ==========================================================================
   Miqat Admin Workspace — Companies & Programs Standalone Modules Controller
   Phases 3-11: Applications, Portfolio, Comprehensive Profile, Branches/Docs,
                Contracts/Agreements, Programs/Trips, Governance/Reports/Search
   ========================================================================== */
(function () {
  'use strict';

  var AW = window.AdminWorkspace;
  var D = window.AdminCompaniesData;
  var SH = window.AdminCompaniesShell;
  if (!AW || !D || !SH) return;

  var route = document.body.getAttribute('data-cmp-route') || 'admin-companies-portfolio.html';
  var ui = {
    view: 'table',
    search: '',
    status: 'all',
    profileTab: 'overview',
    ctrTab: 'contracts',
    prgTab: 'programs',
    govTab: new URLSearchParams(window.location.search).get('tab') || 'performance',
    cmpA: 'CMP-NOUR',
    cmpB: 'CMP-RAHMA'
  };

  function header(titleAr, titleEn, descAr, descEn, actionsHtml) {
    var en = AW.isEn();
    return '<section class="sls-card adm-command-header">' +
      '<div class="adm-cmd-section adm-cmd-section-identity">' +
        '<div class="adm-cmd-identity">' +
          '<h1 class="adm-cmd-greeting">' + AW.esc(en ? titleEn : titleAr) + '</h1>' +
          '<p class="adm-cmd-datetime">' + AW.esc(en ? descEn : descAr) + '</p>' +
        '</div>' +
        '<div class="adm-cmd-status-group">' +
          (actionsHtml || '') +
          '<a href="admin-companies-dashboard.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? '← Back to Companies Hub' : '→ لوحة الشركات والبرامج') + '</a>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  /* -------------------- PHASE 3: APPLICATIONS & QUALIFICATION -------------------- */
  function renderApplications(root) {
    var en = AW.isEn();
    var st = D.getState();
    var appSearch = ui.appSearch || '';
    var appStage = ui.appStage || 'all';
    var appRisk = ui.appRisk || 'all';
    var appOverdue = ui.appOverdue || 'all';

    var filteredApps = st.applications.filter(function (a) {
      if (appStage !== 'all' && a.stage !== appStage) return false;
      if (appRisk !== 'all' && a.risk_level !== appRisk) return false;
      if (appOverdue === 'overdue' && !a.overdue) return false;
      if (appSearch.trim()) {
        var q = appSearch.trim().toLowerCase();
        if ([a.id, a.company_name_ar, a.company_name_en, a.license_no, a.city_ar, a.city_en].join(' ').toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });

    root.innerHTML =
      header(
        'طلبات الانضمام والتأهيل والمراجعة',
        'Company Applications & Qualification',
        'مراجعة طلبات الشركات، تعيين المراجع الأساسي والبديل، تقييم المخاطر، كشف التكرار، والاعتماد.',
        'Review applications, assign primary/backup reviewers, score qualification & risk, detect duplicates, and decide.'
      ) +
      '<section class="sls-card">' +
        '<div class="adm-acc-filters-body" style="margin-bottom:1rem;">' +
          '<div class="adm-acc-search-box">' +
            '<span class="adm-acc-search-icon" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg></span>' +
            '<input type="search" id="app-search" class="adm-nl-input" value="' + AW.esc(appSearch) + '" placeholder="' + (en ? 'Search applications by company, ID, or license...' : 'ابحث باسم الشركة، رقم الطلب، أو الترخيص...') + '">' +
          '</div>' +
          '<div class="adm-acc-filter-groups" style="grid-template-columns:repeat(4,minmax(0,1fr));">' +
            '<div class="adm-acc-filter-group"><label class="adm-acc-filter-lbl" for="app-stage-flt">' + (en ? 'Stage' : 'مرحلة المراجعة') + '</label><select id="app-stage-flt" class="acc-filter-select">' +
              '<option value="all"' + (appStage === 'all' ? ' selected' : '') + '>' + (en ? 'All Stages' : 'كل المراحل') + '</option>' +
              '<option value="pending_decision"' + (appStage === 'pending_decision' ? ' selected' : '') + '>' + (en ? 'Pending Decision' : 'بانتظار القرار') + '</option>' +
              '<option value="waiting_docs"' + (appStage === 'waiting_docs' ? ' selected' : '') + '>' + (en ? 'Waiting Docs' : 'بانتظار المستندات') + '</option>' +
              // Its own filter line, so a flagged licence can be found rather than
              // sitting inside the ordinary pending decision.
              '<option value="license_review"' + (appStage === 'license_review' ? ' selected' : '') + '>' + (en ? 'License Review' : 'مراجعة ترخيص') + '</option>' +
              '<option value="approved"' + (appStage === 'approved' ? ' selected' : '') + '>' + (en ? 'Approved' : 'معتمد') + '</option>' +
              '<option value="rejected"' + (appStage === 'rejected' ? ' selected' : '') + '>' + (en ? 'Rejected' : 'مرفوض') + '</option>' +
            '</select></div>' +
            '<div class="adm-acc-filter-group"><label class="adm-acc-filter-lbl" for="app-risk-flt">' + (en ? 'Risk Level' : 'مستوى المخاطر') + '</label><select id="app-risk-flt" class="acc-filter-select">' +
              '<option value="all"' + (appRisk === 'all' ? ' selected' : '') + '>' + (en ? 'All Levels' : 'كل المستويات') + '</option>' +
              '<option value="low"' + (appRisk === 'low' ? ' selected' : '') + '>' + (en ? 'Low' : 'منخفض') + '</option>' +
              '<option value="medium"' + (appRisk === 'medium' ? ' selected' : '') + '>' + (en ? 'Medium' : 'متوسط') + '</option>' +
              '<option value="high"' + (appRisk === 'high' ? ' selected' : '') + '>' + (en ? 'High' : 'عالي') + '</option>' +
            '</select></div>' +
            '<div class="adm-acc-filter-group"><label class="adm-acc-filter-lbl" for="app-overdue-flt">' + (en ? 'SLA Status' : 'حالة التأخير') + '</label><select id="app-overdue-flt" class="acc-filter-select">' +
              '<option value="all"' + (appOverdue === 'all' ? ' selected' : '') + '>' + (en ? 'All' : 'الكل') + '</option>' +
              '<option value="overdue"' + (appOverdue === 'overdue' ? ' selected' : '') + '>' + (en ? 'Overdue Only' : 'المتأخرة فقط') + '</option>' +
            '</select></div>' +
            '<div class="adm-acc-filter-group"><label class="adm-acc-filter-lbl">&nbsp;</label><button type="button" id="app-flt-reset" class="acc-btn acc-btn-secondary">' + (en ? 'Reset Filters' : 'إعادة تعيين') + '</button></div>' +
          '</div>' +
        '</div>' +
        '<div class="adm-cmp-apps-grid">' +
          (filteredApps.length ? filteredApps.map(function (a) {
            var dup = D.detectDuplicateCompany(a.company_name_ar, a.license_no);
            return '<article class="adm-cmp-app-card">' +
              '<div class="adm-cmp-app-head">' +
                '<div>' +
                  '<h2 class="adm-cmp-app-title">' + AW.esc(en ? a.company_name_en : a.company_name_ar) + '</h2>' +
                  '<p class="adm-acc-kpi-sub">' + AW.esc(a.id + ' • ' + (a.license_no || '—') + ' • ' + ((en ? a.city_en : a.city_ar) || '—')) + '</p>' +
                '</div>' +
                '<div class="adm-acc-row-actions">' + SH.statusPill(a.stage, en) + SH.statusPill(a.risk_level, en) + (a.overdue ? '<span class="status-pill status-pill-amber">' + (en ? 'Overdue' : 'متأخر') + '</span>' : '') + '</div>' +
              '</div>' +
              '<div class="adm-cmp-app-meta">' +
                '<div class="adm-acc-mini-stat"><span>' + (en ? 'Reviewer' : 'المراجع') + '</span><strong>' + AW.esc(en ? a.reviewer_en : a.reviewer_ar) + '</strong></div>' +
                '<div class="adm-acc-mini-stat"><span>' + (en ? 'Qualification' : 'درجة التأهيل') + '</span><strong>' + AW.formatNumber(a.qualification_score) + '%</strong></div>' +
                '<div class="adm-acc-mini-stat"><span>' + (en ? 'Docs Complete' : 'اكتمال المستندات') + '</span><strong>' + AW.formatNumber(a.docs_complete_pct) + '%</strong></div>' +
              '</div>' +
              (dup ? '<div class="adm-acc-emp-task">' + (en ? 'Duplicate match in active directory: ' : 'تطابق محتمل مع شركة مسجلة: ') + AW.esc(dup.id) + '</div>' : '') +
              '<ul class="adm-det-checklist">' +
                a.checklist.map(function (c) {
                  return '<li><span>' + AW.esc(en ? c.en : c.ar) + '</span>' + SH.statusPill(c.done ? 'valid' : 'waiting_docs', en) + '</li>';
                }).join('') +
              '</ul>' +
              '<div class="adm-cmp-app-actions">' +
                '<div class="adm-acc-row-actions">' +
                  '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-app-dec="approved" data-app-id="' + a.id + '">' + (en ? 'Approve & Activate' : 'اعتماد وتفعيل') + '</button>' +
                  '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-app-dec="waiting_docs" data-app-id="' + a.id + '">' + (en ? 'Request Docs' : 'استكمال مستندات') + '</button>' +
                '</div>' +
                '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-app-dec="rejected" data-app-id="' + a.id + '">' + (en ? 'Reject' : 'رفض') + '</button>' +
              '</div>' +
            '</article>';
          }).join('') : '<p class="sls-card-desc">' + (en ? 'No applications match the active filters.' : 'لا توجد طلبات مطابقة للفلاتر الحالية.') + '</p>') +
        '</div>' +
      '</section>';

    document.getElementById('app-search').addEventListener('input', function (e) { ui.appSearch = e.target.value; renderApplications(root); });
    document.getElementById('app-stage-flt').addEventListener('change', function (e) { ui.appStage = e.target.value; renderApplications(root); });
    document.getElementById('app-risk-flt').addEventListener('change', function (e) { ui.appRisk = e.target.value; renderApplications(root); });
    document.getElementById('app-overdue-flt').addEventListener('change', function (e) { ui.appOverdue = e.target.value; renderApplications(root); });
    document.getElementById('app-flt-reset').addEventListener('click', function () { ui.appSearch = ''; ui.appStage = 'all'; ui.appRisk = 'all'; ui.appOverdue = 'all'; renderApplications(root); });

    root.querySelectorAll('[data-app-dec]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        btn.disabled = true;
        D.actOnApplication(btn.getAttribute('data-app-id'), btn.getAttribute('data-app-dec'), en ? 'Decision recorded by Admin' : 'قرار مسجل من الإدارة').then(function (res) {
          btn.disabled = false;
          if (res && res.ok) {
            AW.showToast(en ? 'Application decision recorded.' : 'تم تسجيل القرار على الطلب.');
          } else {
            AW.showToast((en ? 'The decision was not recorded: ' : 'لم يُسجَّل القرار: ') + ((res && res.error) || 'REQUEST_FAILED'));
          }
          renderApplications(root);
        });
      });
    });
  }

  /* -------------------- PHASE 4A: PORTFOLIO & COMPARISON -------------------- */
  function renderPortfolio(root) {
    var en = AW.isEn();
    var st = D.getState();
    var list = st.companies.filter(function (c) {
      if (ui.status !== 'all' && c.status !== ui.status) return false;
      if (ui.search.trim()) {
        var q = ui.search.trim().toLowerCase();
        if ([c.id, c.name_ar, c.name_en, c.license_no, c.city_ar, c.city_en].join(' ').toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });
    var cA = D.getCompany(ui.cmpA) || st.companies[0];
    var cB = D.getCompany(ui.cmpB) || st.companies[1] || st.companies[0];

    root.innerHTML =
      // One line at the top of the page: the company rows and their status are
      // read from the table, the scores beside them are not.
      '<p class="sls-item-meta" style="margin:0 0 0.75rem;">' +
        AW.esc(en
          ? 'Companies and their status come from the companies table, and the quality score comes from the company quality table (companies with no measured score say "not recorded"). Risk level and compliance have no table, so the page says that instead of showing a score.'
          : 'الشركات وحالتها من جدول الشركات، ودرجة الجودة من جدول درجات جودة الشركات (والشركة التي لا يوجد لها قياس مكتوب عليها «غير مسجلة»). أما مستوى المخاطر والامتثال فلا توجد جداول تسجلهما، فالصفحة تقول ذلك بدلاً من عرض درجة.') +
      '</p>' +
      header(
        'دليل الشركات والمحفظة والمقارنة',
        'Company Portfolio, Classifications & Comparison',
        'عرض الجدول والبطاقات والشبكة، الفلاتر، إضافة شركة جديدة، ومقارنة أداء الشركات.',
        'Table, cards & grid views, filters, Add Company modal with duplicate check, and company comparison.',
        '<button type="button" id="cmp-open-add-modal" class="acc-btn acc-btn-primary acc-btn-sm">' + (en ? '+ Add Company' : '+ إضافة شركة جديدة') + '</button>'
      ) +
      '<section class="sls-card">' +
        '<div class="adm-acc-filters-body" style="margin-bottom:1rem;">' +
          '<div class="adm-acc-search-box">' +
            '<span class="adm-acc-search-icon" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg></span>' +
            '<input type="search" id="cmp-port-search" class="adm-nl-input" value="' + AW.esc(ui.search) + '" placeholder="' + (en ? 'Search companies by name, license, or city...' : 'ابحث باسم الشركة، رقم الترخيص، أو المدينة...') + '">' +
          '</div>' +
          '<div class="adm-acc-row-actions" style="justify-content:space-between;">' +
            '<select id="cmp-port-status" class="acc-filter-select" style="width:auto;">' +
              '<option value="all"' + (ui.status === 'all' ? ' selected' : '') + '>' + (en ? 'All Statuses' : 'كل الحالات') + '</option>' +
              '<option value="active"' + (ui.status === 'active' ? ' selected' : '') + '>' + (en ? 'Active' : 'نشطة') + '</option>' +
              '<option value="suspended"' + (ui.status === 'suspended' ? ' selected' : '') + '>' + (en ? 'Suspended' : 'موقوفة') + '</option>' +
            '</select>' +
            '<div class="adm-acc-row-actions">' +
              ['table', 'cards'].map(function (v) {
                return '<button type="button" class="acc-btn ' + (ui.view === v ? 'acc-btn-primary' : 'acc-btn-secondary') + ' acc-btn-sm" data-port-view="' + v + '">' + (v === 'table' ? (en ? 'Table' : 'جدول') : (en ? 'Cards' : 'بطاقات')) + '</button>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>' +
        (ui.view === 'table' ? (
          '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr><th>' + (en ? 'Company' : 'الشركة') + '</th><th>' + (en ? 'License' : 'الترخيص') + '</th><th>' + (en ? 'Quality' : 'الجودة') + '</th><th>' + (en ? 'Risk' : 'المخاطر') + '</th><th>' + (en ? 'Status' : 'الحالة') + '</th><th>' + (en ? 'Profile' : 'الملف الشامل') + '</th></tr></thead><tbody>' +
            list.map(function (c) {
              return '<tr><td><strong>' + AW.esc(en ? c.name_en : c.name_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc(c.id + ' • ' + (en ? c.city_en : c.city_ar)) + '</div></td><td>' + AW.esc(c.license_no) + '</td><td class="adm-acc-num">' + qualityCell(c, en) + '</td><td>' + (window.MiqatDevNotice ? window.MiqatDevNotice(AW.esc(en ? 'no table records risk' : 'لا يوجد جدول يسجل المخاطر')) : '') + '</td><td>' + SH.statusPill(c.status, en) + '</td><td><a class="acc-btn acc-btn-primary acc-btn-sm" href="admin-company-profile.html?id=' + c.id + '">' + (en ? 'Comprehensive Profile' : 'الملف الشامل للشركة') + '</a></td></tr>';
            }).join('') +
          '</tbody></table></div>'
        ) : (
          '<div class="adm-acc-emp-grid">' +
            list.map(function (c) {
              return '<article class="adm-acc-emp-card adm-cmp-card-hover"><div class="adm-acc-emp-head"><div><h3 class="adm-acc-emp-name">' + AW.esc(en ? c.name_en : c.name_ar) + '</h3><p class="adm-acc-emp-role">' + AW.esc(c.license_no + ' • ' + (en ? c.city_en : c.city_ar)) + '</p></div>' + SH.statusPill(c.status, en) + '</div><div class="adm-acc-emp-foot"><span>' + (en ? 'Quality: ' : 'الجودة: ') + AW.formatNumber(c.quality_score) + '%</span><a class="acc-btn acc-btn-primary acc-btn-sm" href="admin-company-profile.html?id=' + c.id + '">' + (en ? 'Comprehensive Profile' : 'الملف الشامل للشركة') + '</a></div></article>';
            }).join('') +
          '</div>'
        )) +
      '</section>' +
      '<section class="sls-card">' +
        '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Side-by-Side Company Comparison' : 'مقارنة الشركات جنباً إلى جنب') + '</h2></div></div>' +
        '<div class="adm-acc-form-grid" style="margin-bottom:0.85rem;">' +
          '<select id="port-cmp-a" class="acc-filter-select">' + st.companies.map(function (c) { return '<option value="' + c.id + '"' + (c.id === cA.id ? ' selected' : '') + '>' + AW.esc(en ? c.name_en : c.name_ar) + '</option>'; }).join('') + '</select>' +
          '<select id="port-cmp-b" class="acc-filter-select">' + st.companies.map(function (c) { return '<option value="' + c.id + '"' + (c.id === cB.id ? ' selected' : '') + '>' + AW.esc(en ? c.name_en : c.name_ar) + '</option>'; }).join('') + '</select>' +
        '</div>' +
        '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr><th>' + (en ? 'Indicator' : 'المؤشر') + '</th><th>' + AW.esc(en ? cA.name_en : cA.name_ar) + '</th><th>' + AW.esc(en ? cB.name_en : cB.name_ar) + '</th></tr></thead><tbody>' +
          [
            [en ? 'Quality Score' : 'درجة الجودة', AW.formatNumber(cA.quality_score) + '%', AW.formatNumber(cB.quality_score) + '%'],
            [en ? 'Compliance Score' : 'الامتثال', AW.formatNumber(cA.compliance_score) + '%', AW.formatNumber(cB.compliance_score) + '%'],
            [en ? 'Bookings' : 'الحجوزات', AW.formatNumber(cA.bookings_count), AW.formatNumber(cB.bookings_count)],
            [en ? 'Active Branches' : 'الفروع النشطة', AW.formatNumber(cA.active_branches), AW.formatNumber(cB.active_branches)]
          ].map(function (r) { return '<tr><td>' + r[0] + '</td><td class="adm-acc-num">' + r[1] + '</td><td class="adm-acc-num">' + r[2] + '</td></tr>'; }).join('') +
        '</tbody></table></div>' +
      '</section>' +
      '<dialog id="cmp-add-dialog" class="sls-dialog adm-wide-dialog" aria-labelledby="cmp-add-title">' +
        '<div class="adm-dialog-head"><h2 id="cmp-add-title" class="sls-card-title">' + (en ? 'Add New Partner Company' : 'إضافة شركة سياحية جديدة') + '</h2><button type="button" id="cmp-add-close" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Close' : 'إغلاق') + '</button></div>' +
        '<form id="cmp-add-form" class="adm-dialog-body">' +
          '<div class="adm-acc-form-grid">' +
            '<div class="adm-acc-form-row"><label class="adm-acc-label" for="add-cmp-ar">' + (en ? 'Arabic Name *' : 'اسم الشركة (عربي) *') + '</label><input id="add-cmp-ar" type="text" class="adm-nl-input" required></div>' +
            '<div class="adm-acc-form-row"><label class="adm-acc-label" for="add-cmp-en">' + (en ? 'English Name' : 'اسم الشركة (إنجليزي)') + '</label><input id="add-cmp-en" type="text" class="adm-nl-input"></div>' +
            '<div class="adm-acc-form-row"><label class="adm-acc-label" for="add-cmp-lic">' + (en ? 'Tourism License *' : 'رقم الترخيص السياحي *') + '</label><input id="add-cmp-lic" type="text" class="adm-nl-input" required placeholder="TR-EG-..."></div>' +
            '<div class="adm-acc-form-row"><label class="adm-acc-label" for="add-cmp-city">' + (en ? 'City' : 'المدينة') + '</label><input id="add-cmp-city" type="text" class="adm-nl-input" value="' + (en ? 'Cairo' : 'القاهرة') + '"></div>' +
            // The account the route creates needs a phone and a first password;
            // the form asked for neither, so the company could never have been
            // created through it.
            '<div class="adm-acc-form-row"><label class="adm-acc-label" for="add-cmp-phone">' + (en ? 'Phone *' : 'رقم الهاتف *') + '</label><input id="add-cmp-phone" type="tel" class="adm-nl-input" required placeholder="01xxxxxxxxx"></div>' +
            '<div class="adm-acc-form-row"><label class="adm-acc-label" for="add-cmp-email">' + (en ? 'Email' : 'البريد الإلكتروني') + '</label><input id="add-cmp-email" type="email" class="adm-nl-input"></div>' +
            '<div class="adm-acc-form-row"><label class="adm-acc-label" for="add-cmp-pass">' + (en ? 'First password *' : 'كلمة المرور الأولى *') + '</label><input id="add-cmp-pass" type="text" class="adm-nl-input" required></div>' +
          '</div>' +
          '<div class="adm-acc-form-row"><label class="adm-acc-label" for="add-cmp-notes">' + (en ? 'Admin Notes' : 'ملاحظات الإدارة') + '</label><textarea id="add-cmp-notes" class="adm-nl-input adm-acc-textarea" rows="3"></textarea></div>' +
          '<div class="adm-dialog-actions"><button type="button" id="cmp-add-cancel" class="acc-btn acc-btn-secondary">' + (en ? 'Cancel' : 'إلغاء') + '</button><button type="submit" class="acc-btn acc-btn-primary">' + (en ? 'Create Company' : 'حفظ وإضافة الشركة') + '</button></div>' +
        '</form>' +
      '</dialog>';

    document.getElementById('cmp-port-search').addEventListener('input', function (e) { ui.search = e.target.value; renderPortfolio(root); });
    document.getElementById('cmp-port-status').addEventListener('change', function (e) { ui.status = e.target.value; renderPortfolio(root); });
    root.querySelectorAll('[data-port-view]').forEach(function (b) { b.addEventListener('click', function () { ui.view = b.getAttribute('data-port-view'); renderPortfolio(root); }); });
    document.getElementById('port-cmp-a').addEventListener('change', function (e) { ui.cmpA = e.target.value; renderPortfolio(root); });
    document.getElementById('port-cmp-b').addEventListener('change', function (e) { ui.cmpB = e.target.value; renderPortfolio(root); });

    var dlg = document.getElementById('cmp-add-dialog');
    document.getElementById('cmp-open-add-modal').addEventListener('click', function () { dlg.showModal(); });
    document.getElementById('cmp-add-close').addEventListener('click', function () { dlg.close(); });
    document.getElementById('cmp-add-cancel').addEventListener('click', function () { dlg.close(); });
    document.getElementById('cmp-add-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = e.target.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      D.createCompany({
        name_ar: document.getElementById('add-cmp-ar').value,
        name_en: document.getElementById('add-cmp-en').value,
        license_no: document.getElementById('add-cmp-lic').value,
        city: document.getElementById('add-cmp-city').value,
        phone: document.getElementById('add-cmp-phone').value,
        email: document.getElementById('add-cmp-email').value,
        password: document.getElementById('add-cmp-pass').value
      }).then(function (res) {
        if (btn) btn.disabled = false;
        if (!res || !res.ok) {
          AW.showToast((en ? 'Not created: ' : 'لم تُضف: ') + companyFailure(res && res.error, en));
          return;
        }
        dlg.close();
        AW.showToast(en ? 'Company created and recorded.' : 'تمت إضافة الشركة وتوثيقها.');
        renderPortfolio(root);
      });
    });
  }

  // What a refused company write says. The server's code is the truth.
  function companyFailure(code, en) {
    var AR = {
      COMPANY_NAME_REQUIRED: 'اسم الشركة مطلوب.',
      INVALID_PHONE: 'رقم الهاتف غير صحيح.',
      PHONE_EXISTS: 'رقم الهاتف مسجل لحساب آخر.',
      EMAIL_EXISTS: 'البريد الإلكتروني مسجل لحساب آخر.',
      LICENSE_EXISTS: 'رقم الترخيص مسجل لشركة أخرى.',
      INVALID_COMMISSION_RATE: 'نسبة العمولة غير صحيحة.',
      INVALID_DEPOSIT_PERCENT: 'نسبة التأمين غير صحيحة.',
      COMPANY_NOT_FOUND: 'لا توجد شركة بهذا الرقم.',
      INVALID_STATUS: 'حالة غير معروفة.',
      STATUS_UNCHANGED: 'الحالة الحالية هي نفسها المطلوبة.',
      PROGRAM_NOT_FOUND: 'لا يوجد برنامج بهذا الرقم.',
      PROGRAM_NOT_AWAITING_APPROVAL: 'هذا البرنامج ليس في مرحلة تنتظر الاعتماد.',
      TRIP_NOT_FOUND: 'لا توجد رحلة بهذا الرقم.',
      TRIP_HAS_NO_CAPACITY: 'هذه الرحلة بلا سعة مسجلة، فلا يمكن حجز مقاعد عليها.',
      OVERSELLING_PREVENTED: 'المقاعد المتبقية لا تكفي.',
      INVALID_SEATS: 'عدد المقاعد غير صحيح.',
      COMPANY_REQUIRED: 'اختر الشركة أولاً.',
      TITLE_REQUIRED: 'اسم البرنامج مطلوب.',
      INVALID_CATEGORY: 'نوع البرنامج غير معروف.',
      NO_API: 'تعذّر الوصول إلى الخادم.',
      REQUEST_FAILED: 'رفض الخادم الطلب.'
    };
    var EN = {
      COMPANY_NAME_REQUIRED: 'the company name is required.',
      INVALID_PHONE: 'the phone number is not valid.',
      PHONE_EXISTS: 'that phone number already belongs to an account.',
      EMAIL_EXISTS: 'that email already belongs to an account.',
      LICENSE_EXISTS: 'that licence number belongs to another company.',
      COMPANY_NOT_FOUND: 'no company with that id.',
      INVALID_STATUS: 'unknown status.',
      STATUS_UNCHANGED: 'the company is already in that state.',
      PROGRAM_NOT_FOUND: 'no program with that id.',
      PROGRAM_NOT_AWAITING_APPROVAL: 'that program is not waiting for approval.',
      TRIP_NOT_FOUND: 'no trip with that id.',
      TRIP_HAS_NO_CAPACITY: 'that trip has no recorded capacity.',
      OVERSELLING_PREVENTED: 'not enough seats left.',
      INVALID_SEATS: 'the seat count is not valid.',
      COMPANY_REQUIRED: 'choose the company first.',
      TITLE_REQUIRED: 'the program title is required.',
      INVALID_CATEGORY: 'unknown program category.',
      NO_API: 'the server was unreachable.',
      REQUEST_FAILED: 'the server refused the request.'
    };
    var map = en ? EN : AR;
    return map[code] || ((en ? 'refused (' : 'رُفض الطلب (') + (code || 'REQUEST_FAILED') + ')');
  }

  /* -------------------- PHASE 4B: COMPANY COMPREHENSIVE PROFILE -------------------- */
  function renderProfile(root) {
    var en = AW.isEn();
    var st = D.getState();
    var id = new URLSearchParams(window.location.search).get('id') || st.companies[0].id;
    var c = D.getCompany(id) || st.companies[0];
    var branches = st.branches.filter(function (b) { return b.company_id === c.id; });
    var docs = st.documents.filter(function (d) { return d.company_id === c.id; });
    var contracts = st.contracts.filter(function (x) { return x.company_id === c.id; });
    var agreements = st.agreements.filter(function (x) { return x.company_id === c.id; });
    var programs = st.programs.filter(function (p) { return p.company_id === c.id; });

    var tabs = [
      { id: 'overview', ar: '١. الملخص والقانونية', en: '1. Overview & Legal' },
      { id: 'branches', ar: '٢. الفروع والمستندات', en: '2. Branches & Docs' },
      { id: 'contracts', ar: '٣. العقود والاتفاقيات', en: '3. Contracts & Agreements' },
      { id: 'programs', ar: '٤. البرامج والرحلات', en: '4. Programs & Trips' },
      { id: 'notes', ar: '٥. القرارات والملاحظات', en: '5. Decisions & Notes' }
    ];

    var body = '';
    if (ui.profileTab === 'overview') {
      body = '<div class="adm-det-kv-grid">' +
        '<div class="adm-det-kv"><span>' + (en ? 'License / Tax ID' : 'الترخيص / البطاقة الضريبية') + '</span><strong>' + AW.esc(c.license_no + ' • ' + c.tax_id) + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Quality / Compliance' : 'الجودة / الامتثال') + '</span><strong>' + AW.formatNumber(c.quality_score) + '% / ' + AW.formatNumber(c.compliance_score) + '%</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'City / Classification' : 'المدينة / التصنيف') + '</span><strong>' + AW.esc((en ? c.city_en : c.city_ar) + ' • ' + c.classification) + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Risk Level' : 'مستوى المخاطر') + '</span><strong>' + SH.statusPill(c.risk_level, en) + '</strong></div>' +
      '</div>';
    } else if (ui.profileTab === 'branches') {
      body = '<ul class="adm-det-checklist">' +
        branches.map(function (b) { return '<li><span>' + AW.esc(en ? b.name_en : b.name_ar) + ' — ' + AW.esc(en ? b.manager_en : b.manager_ar) + '</span>' + SH.statusPill(b.status, en) + '</li>'; }).join('') +
        docs.map(function (d) { return '<li><span>' + AW.esc(en ? d.title_en : d.title_ar) + ' (' + AW.esc(AW.formatDate(d.expires_at)) + ')</span>' + SH.statusPill(d.status, en) + '</li>'; }).join('') +
      '</ul>';
    } else if (ui.profileTab === 'contracts') {
      body = '<ul class="adm-det-checklist">' +
        contracts.map(function (x) { return '<li><span>' + AW.esc(en ? x.title_en : x.title_ar) + ' (' + AW.esc(x.version) + ')</span>' + SH.statusPill(x.status, en) + '</li>'; }).join('') +
        agreements.map(function (a) { return '<li><span>' + AW.esc(en ? a.title_en : a.title_ar) + ' (' + a.rate_pct + '%)</span>' + SH.statusPill(a.status, en) + '</li>'; }).join('') +
      '</ul>';
    } else if (ui.profileTab === 'programs') {
      body = '<ul class="adm-det-checklist">' +
        programs.map(function (p) { return '<li><span>' + AW.esc(en ? p.title_en : p.title_ar) + ' — ' + AW.formatNumber(p.base_price) + '</span>' + SH.statusPill(p.status, en) + '</li>'; }).join('') +
      '</ul>';
    } else {
      body = '<div class="adm-acc-form-row"><label class="adm-acc-label" for="prof-note">' + (en ? 'Admin Notes' : 'ملاحظات الإدارة على الشركة') + '</label><textarea id="prof-note" class="adm-nl-input adm-acc-textarea" rows="4">' + AW.esc(en ? c.notes_en : c.notes_ar) + '</textarea></div>' +
        '<div class="adm-acc-row-actions" style="margin-top:0.85rem;">' +
          '<button type="button" id="prof-save-note" class="acc-btn acc-btn-primary acc-btn-sm">' + (en ? 'Save Note' : 'حفظ الملاحظة') + '</button>' +
          '<button type="button" id="prof-toggle-st" class="acc-btn acc-btn-secondary acc-btn-sm">' + (c.status === 'active' ? (en ? 'Suspend Company' : 'تعليق الشركة مؤقتاً') : (en ? 'Reactivate Company' : 'إعادة تفعيل الشركة')) + '</button>' +
        '</div>';
    }

    root.innerHTML =
      header(
        'الملف الشامل للشركة — ' + c.name_ar,
        'Company Comprehensive Profile — ' + c.name_en,
        c.id + ' • ' + c.license_no + ' • ' + c.city_ar,
        c.id + ' • ' + c.license_no + ' • ' + c.city_en,
        SH.statusPill(c.status, en)
      ) +
      '<div class="adm-sls-emp360-layout">' +
        '<aside class="adm-sls-emp360-nav">' +
          tabs.map(function (t) { return '<button type="button" class="' + (ui.profileTab === t.id ? 'is-active' : '') + '" data-prof-tab="' + t.id + '">' + AW.esc(en ? t.en : t.ar) + '</button>'; }).join('') +
        '</aside>' +
        '<section class="sls-card">' + body + '</section>' +
      '</div>';

    root.querySelectorAll('[data-prof-tab]').forEach(function (b) {
      b.addEventListener('click', function () { ui.profileTab = b.getAttribute('data-prof-tab'); renderProfile(root); });
    });
    var sn = document.getElementById('prof-save-note');
    if (sn) sn.addEventListener('click', function () {
      var val = document.getElementById('prof-note').value;
      c.notes_ar = val; c.notes_en = val;
      D.addAudit(c.id, 'تحديث ملاحظة الملف الشامل للشركة', 'Updated Company Comprehensive Profile note', '', '', val);
      AW.showToast(en ? 'Note saved.' : 'تم حفظ الملاحظة.');
    });
    var ts = document.getElementById('prof-toggle-st');
    if (ts) ts.addEventListener('click', function () {
      if (ts.disabled) return;
      ts.disabled = true;
      D.toggleCompanyStatus(c.id, en ? 'Profile status toggle' : 'تغيير الحالة من الملف الشامل').then(function (res) {
        ts.disabled = false;
        if (res && res.ok) AW.showToast(en ? 'Company status updated.' : 'تم تحديث حالة الشركة.');
        else AW.showToast((en ? 'Not changed: ' : 'لم تتغير الحالة: ') + companyFailure(res && res.error, en));
        renderProfile(root);
      });
    });
  }

  /* -------------------- PHASE 5: BRANCHES, CONTACTS & DOCUMENTS -------------------- */
  // The company files the database holds, from the documents table.
  function renderLiveCompanyDocs(el, AW, SH, en) {
    if (!el) return;
    var KIND_AR = { license: 'رخصة', commercial_registry: 'سجل تجاري', passport: 'جواز سفر', visa: 'تأشيرة',
      contract: 'عقد', receipt: 'إيصال', transfer_proof: 'إثبات تحويل', expense_invoice: 'فاتورة مصروف',
      program_document: 'مستند برنامج', other: 'أخرى' };
    // The signed company agreement is the Super Admin's decision, so its kind is not
    // offered to an account that cannot upload it.
    var UPLOAD_KINDS = ['license', 'commercial_registry', 'contract', 'receipt', 'transfer_proof', 'expense_invoice', 'other']
      .filter(function (k) {
        if (k !== 'contract') return true;
        return !(window.AdminWorkspace && window.AdminWorkspace.can) || window.AdminWorkspace.can('agreements.upload');
      });
    function size(b) { return b == null ? '—' : (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'); }
    function readAsDataUrl(file) {
      return new Promise(function (resolve, reject) {
        var fr = new FileReader();
        fr.onload = function () { resolve(String(fr.result || '')); };
        fr.onerror = function () { reject(new Error('READ_FAILED')); };
        fr.readAsDataURL(file);
      });
    }
    function download(id, name) {
      var tok = '';
      try { tok = localStorage.getItem('miqat_token') || ''; } catch (_) {}
      fetch('/api/admin/documents/' + encodeURIComponent(id) + '/file', { headers: tok ? { Authorization: 'Bearer ' + tok } : {} })
        .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
        .then(function (blob) {
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = name || 'document';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        })
        .catch(function () { toast(en ? 'Could not open the file.' : 'تعذر فتح الملف.'); });
    }

    Promise.all([
      AW.apiFetch('/api/admin/companies/documents', { method: 'GET' }).catch(function () { return {}; }),
      AW.apiFetch('/api/admin/companies', { method: 'GET' }).catch(function () { return {}; })
    ]).then(function (both) {
      var res = both[0] || {};
      var rows = (res && res.data) || [];
      var sum = (res && res.summary) || {};
      var companies = ((both[1] && both[1].data) || []).filter(function (c) { return c && c.company_name; });
      var companyOptions = companies.map(function (c) {
        var label = en ? (c.company_name_en || c.company_name) : (c.company_name || c.company_name_en);
        return '<option value="' + AW.esc(c.id) + '">' + AW.esc(label) + '</option>';
      }).join('');
      function toast(message) {
        if (AW && typeof AW.showToast === 'function') AW.showToast(message);
      }

      el.innerHTML =
        '<section class="sls-card" style="display:grid;gap:0.75rem;">' +
          '<h2 class="sls-card-title">' + AW.esc(en ? 'Files in the database' : 'الملفات في قاعدة البيانات') +
          '<p class="sls-card-desc">' + AW.esc(en
            ? AW.formatNumber(sum.total || 0) + ' document(s): ' + AW.formatNumber(sum.miqat || 0) + ' of Miqat\'s own, ' + AW.formatNumber(sum.companies || 0) + ' company/companies. ' + AW.formatNumber(sum.pending || 0) + ' waiting for your approval.'
            : AW.formatNumber(sum.total || 0) + ' مستنداً: ' + AW.formatNumber(sum.miqat || 0) + ' لميقات نفسها، و' + AW.formatNumber(sum.companies || 0) + ' شركة، و' + AW.formatNumber(sum.pending || 0) + ' بانتظار اعتمادك. كل شركة لا ترى إلا مستنداتها.') + '</p>' +

          '<form id="adm-doc-upload-form" style="display:flex;flex-wrap:wrap;gap:0.6rem;align-items:end;border:1px solid var(--color-border);border-radius:10px;padding:0.75rem;">' +
            '<label style="display:grid;gap:0.25rem;font-size:0.85rem;">' + AW.esc(en ? 'Whose document' : 'مستند مَن') +
              '<select id="adm-doc-scope" class="adm-select" style="min-width:14rem;">' +
                '<option value="miqat">' + AW.esc(en ? 'Miqat\'s own documents' : 'مستندات ميقات') + '</option>' +
                companyOptions +
              '</select></label>' +
            '<label style="display:grid;gap:0.25rem;font-size:0.85rem;">' + AW.esc(en ? 'Document type' : 'نوع المستند') +
              '<select id="adm-doc-kind" class="adm-select">' +
                UPLOAD_KINDS.map(function (k) {
                  return '<option value="' + k + '">' + AW.esc(en ? k : (KIND_AR[k] || k)) + '</option>';
                }).join('') +
              '</select></label>' +
            '<label style="display:grid;gap:0.25rem;font-size:0.85rem;">' + AW.esc(en ? 'File (PDF or image, up to 10 MB)' : 'الملف (PDF أو صورة، حتى ١٠ ميجابايت)') +
              '<input type="file" id="adm-doc-file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.txt,.csv"></label>' +
            '<button type="submit" class="btn btn-primary" id="adm-doc-submit">' + AW.esc(en ? 'Upload' : 'رفع المستند') + '</button>' +
          '</form>' +
          '<p id="adm-doc-msg" style="font-size:0.85rem;margin:0;color:var(--color-text-muted);"></p>' +

          (rows.length
            ? '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr>' +
                '<th>' + AW.esc(en ? 'Owner' : 'الجهة') + '</th>' +
                '<th>' + AW.esc(en ? 'Document' : 'المستند') + '</th>' +
                '<th>' + AW.esc(en ? 'File' : 'الملف') + '</th>' +
                '<th>' + AW.esc(en ? 'Size' : 'الحجم') + '</th>' +
                '<th>' + AW.esc(en ? 'Uploaded by' : 'رفعه') + '</th>' +
                '<th>' + AW.esc(en ? 'Uploaded' : 'تاريخ الرفع') + '</th>' +
                '<th>' + AW.esc(en ? 'Approval' : 'الاعتماد') + '</th>' +
                '<th>' + AW.esc(en ? 'Open' : 'فتح') + '</th>' +
              '</tr></thead><tbody>' +
              rows.map(function (d) {
                var name = d.owner_label === 'miqat'
                  ? (en ? 'Miqat' : 'ميقات')
                  : (en ? (d.company_name_en || d.company_name_ar || d.owner_id) : (d.company_name_ar || d.owner_id));
                return '<tr>' +
                  '<td><strong>' + AW.esc(name) + '</strong></td>' +
                  '<td>' + AW.esc(en ? d.kind : (KIND_AR[d.kind] || d.kind)) + '</td>' +
                  '<td><bdi dir="ltr">' + AW.esc(String(d.file_path || '').split('/').pop()) + '</bdi></td>' +
                  '<td>' + AW.esc(size(d.byte_size)) + '</td>' +
                  '<td>' + AW.esc(en ? (d.uploader_name_en || d.uploader_name || '—') : (d.uploader_name || '—')) + '</td>' +
                  '<td>' + AW.esc(AW.formatDateTime(d.created_at)) + '</td>' +
                  '<td>' + (d.review_status === 'pending'
                    ? ((d.review_started_at
                        ? '<span class="status-pill status-pill-blue">' + AW.esc(en ? 'Review started' : 'المراجعة بدأت') + '</span>' +
                          '<div class="adm-acc-kpi-sub">' + AW.esc((d.review_started_by_name || '') + ' • ' + AW.formatDateTime(d.review_started_at)) + '</div>'
                        : '<button type="button" class="btn btn-outline" data-doc-start="' + AW.esc(d.id) + '">' + AW.esc(en ? 'Start review' : 'بدء المراجعة') + '</button>') +
                      '<button type="button" class="btn btn-primary" style="margin-inline-start:0.4rem;" data-doc-approve="' + AW.esc(d.id) + '">' + AW.esc(en ? 'Approve' : 'اعتماد') + '</button>' +
                      '<div class="adm-acc-kpi-sub">' + AW.esc(en ? 'Waiting for you' : 'بانتظار اعتمادك') + '</div>')
                    : '<span class="status-pill status-pill-navy">' + AW.esc(en ? 'Approved' : 'معتمد') + '</span>' +
                      '<div class="adm-acc-kpi-sub">' + AW.esc(d.reviewed_at ? AW.formatDateTime(d.reviewed_at) : '—') + '</div>') + '</td>' +
                  '<td><button type="button" class="btn btn-outline" data-doc-dl="' + AW.esc(d.id) + '" data-doc-name="' + AW.esc(String(d.file_path || '').split('/').pop()) + '">' + AW.esc(en ? 'Download' : 'تحميل') + '</button></td>' +
                '</tr>';
              }).join('') +
            '</tbody></table></div>'
            : '<div class="adm-crt-inner-card" style="color:var(--color-text-muted);">' + AW.esc(en ? 'No document in the database yet.' : 'لا توجد مستندات في قاعدة البيانات بعد.') + '</div>') +
        '</section>';

      el.querySelectorAll('[data-doc-start]').forEach(function (b) {
        b.addEventListener('click', function () {
          b.disabled = true;
          AW.apiFetch('/api/admin/documents/' + encodeURIComponent(b.getAttribute('data-doc-start')) + '/review', { method: 'POST' })
            .then(function () {
              toast(en ? 'Review started and recorded.' : 'بدأت المراجعة وسُجلت.');
              renderLiveCompanyDocs(el, AW, SH, en);
            })
            .catch(function () { b.disabled = false; });
        });
      });
      el.querySelectorAll('[data-doc-approve]').forEach(function (b) {
        b.addEventListener('click', function () {
          b.disabled = true;
          AW.apiFetch('/api/admin/documents/' + encodeURIComponent(b.getAttribute('data-doc-approve')) + '/approve', { method: 'POST' })
            .then(function () {
              toast(en ? 'Document approved and recorded.' : 'تم اعتماد المستند وتسجيله.');
              renderLiveCompanyDocs(el, AW, SH, en);
            })
            .catch(function (err) {
              b.disabled = false;
              var code = err && err.message ? err.message : '';
              var text = {
                DOCUMENT_ALREADY_APPROVED: en ? 'That document is already approved.' : 'المستند معتمد بالفعل.',
                DOCUMENT_NOT_FOUND: en ? 'That document no longer exists.' : 'المستند غير موجود.'
              }[code];
              var msg = el.querySelector('#adm-doc-msg');
              if (msg) msg.textContent = text || ((en ? 'Not approved: ' : 'لم يتم الاعتماد: ') + code);
            });
        });
      });

      el.querySelectorAll('[data-doc-dl]').forEach(function (b) {
        b.addEventListener('click', function () {
          download(b.getAttribute('data-doc-dl'), b.getAttribute('data-doc-name'));
        });
      });

      var form = el.querySelector('#adm-doc-upload-form');
      if (form) {
        form.addEventListener('submit', function (ev) {
          ev.preventDefault();
          var scopeSel = el.querySelector('#adm-doc-scope');
          var kindSel = el.querySelector('#adm-doc-kind');
          var fileInput = el.querySelector('#adm-doc-file');
          var submit = el.querySelector('#adm-doc-submit');
          var msg = el.querySelector('#adm-doc-msg');
          var file = fileInput && fileInput.files && fileInput.files[0];
          if (!file) {
            msg.textContent = en ? 'Choose a file first.' : 'اختر ملفاً أولاً.';
            return;
          }
          submit.disabled = true;
          msg.textContent = en ? 'Uploading…' : 'جارٍ الرفع…';
          var scopeValue = scopeSel ? scopeSel.value : 'miqat';
          var payload = {
            scope: scopeValue === 'miqat' ? 'miqat' : 'company',
            companyId: scopeValue === 'miqat' ? null : scopeValue,
            kind: kindSel ? kindSel.value : 'other',
            filename: file.name
          };
          readAsDataUrl(file).then(function (dataUrl) {
            payload.data = dataUrl;
            return AW.apiFetch('/api/admin/documents', { method: 'POST', body: JSON.stringify(payload) });
          }).then(function () {
            toast(en ? 'Document uploaded and recorded.' : 'تم رفع المستند وتسجيله.');
            renderLiveCompanyDocs(el, AW, SH, en);
            // The page lists documents twice: this panel, and the repository list in
            // the branches section. Only the panel was refreshed, so the repository
            // still said "no documents recorded" right after a successful upload.
            var pageRoot = document.getElementById('cmp-page-root');
            if (pageRoot) loadBranchesDocs(pageRoot, en);
          }).catch(function (err) {
            submit.disabled = false;
            var code = err && err.message ? err.message : '';
            var reason = {
              UNSUPPORTED_FILE_TYPE: en ? 'This file type is not accepted.' : 'نوع هذا الملف غير مقبول.',
              FILE_TOO_LARGE: en ? 'The file is larger than 10 MB.' : 'حجم الملف أكبر من ١٠ ميجابايت.',
              EMPTY_FILE: en ? 'The file is empty.' : 'الملف فارغ.',
              INVALID_FILE_DATA: en ? 'The file could not be read.' : 'تعذر قراءة الملف.',
              INVALID_KIND: en ? 'Choose a document type.' : 'اختر نوع المستند.',
              COMPANY_NOT_FOUND: en ? 'Choose the company the document belongs to.' : 'اختر الشركة التي يخصها المستند.'
            }[code];
            msg.textContent = reason || (en ? 'Not uploaded: ' : 'لم يتم الرفع: ') + code;
          });
        });
      }
    }).catch(function () {
      el.innerHTML = '<section class="sls-card"><p class="sls-card-desc">' + AW.esc(en ? 'Could not read the company documents.' : 'تعذر قراءة مستندات الشركات.') + '</p></section>';
    });
  }

  function renderBranchesDocs(root) {
    var en = AW.isEn();
    var st = D.getState();

    root.innerHTML =
      header(
        'الفروع وجهات الاتصال ومستودع المستندات',
        'Branches, Contact Directory & Central Document Repository',
        'إدارة فروع الشركات وجهات الاتصال الأساسية والاحتياطية ومستنداتها. جدول المستندات مابيسجلش تاريخ انتهاء، فلا توجد مراقبة انتهاء هنا.',
        'Manage company branches, primary/backup contacts and their documents. The documents table records no expiry date, so nothing here monitors expiry.'
      ) +
      '<div id="adm-docs-live"></div>' +
      '<p class="sls-card-desc" id="bd-note" style="margin:0 0 0.75rem;">' + AW.esc(en
        ? 'Branches, contacts and data-update requests are read from the database. An empty list means nothing has been entered yet.'
        : 'الفروع وجهات الاتصال وطلبات تحديث البيانات مقروءة من قاعدة البيانات. والقائمة الفارغة تعني أنه لا يوجد شيء مسجل بعد.') + '</p>' +
      '<div class="adm-sls-2col">' +
        '<section class="sls-card"><div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Branches' : 'الفروع') + '</h2></div></div>' +
          '<ul class="adm-det-checklist" id="bd-branches"><li class="sls-card-desc">' + (en ? 'Loading...' : 'جارٍ التحميل...') + '</li></ul>' +
        '</section>' +
        '<section class="sls-card"><div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Document Repository' : 'مستودع المستندات') + '</h2></div><p class="sls-card-desc">' + (en ? 'Read from the documents table below; the repository holds the files that exist there.' : 'مقروء من جدول المستندات تحت؛ المستودع فيه الملفات الموجودة فعلاً.') + '</p></div>' +
          '<ul class="adm-det-checklist" id="bd-docs"><li class="sls-card-desc">' + (en ? 'Loading...' : 'جارٍ التحميل...') + '</li></ul>' +
        '</section>' +
      '</div>' +
      '<section class="sls-card"><div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Company Data Update Requests' : 'طلبات تحديث بيانات الشركات') + '</h2></div></div>' +
        '<ul class="adm-det-checklist" id="bd-updates"><li class="sls-card-desc">' + (en ? 'Loading...' : 'جارٍ التحميل...') + '</li></ul>' +
      '</section>' +
      '<section class="sls-card"><div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Contact Directory' : 'دليل جهات الاتصال') + '</h2></div></div>' +
        '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr><th>' + (en ? 'Name' : 'الاسم') + '</th><th>' + (en ? 'Company' : 'الشركة') + '</th><th>' + (en ? 'Role' : 'الدور') + '</th><th>' + (en ? 'Phone' : 'الهاتف') + '</th><th>' + (en ? 'Email' : 'البريد') + '</th></tr></thead><tbody id="bd-contacts"><tr><td colspan="5" class="sls-card-desc">' + (en ? 'Loading...' : 'جارٍ التحميل...') + '</td></tr></tbody></table></div>' +
      '</section>';

    renderLiveCompanyDocs(document.getElementById('adm-docs-live'), AW, SH, en);
    loadBranchesDocs(root, en);
  }

  // The branches, contacts and data-update lists, filled from the route. A list
  // with no rows says so in words instead of showing a prototype entry.
  function loadBranchesDocs(root, en) {
    var put = function (id, html) { var el = document.getElementById(id); if (el) el.innerHTML = html; };
    var empty = function (msg) { return '<li class="sls-card-desc">' + AW.esc(msg) + '</li>'; };
    AW.apiFetch('/api/admin/companies/branches-docs', { method: 'GET' }).then(function (res) {
      var d = (res && res.data) || res || {};
      window.MiqatCompaniesBranchesLive = true;
      var branches = d.branches || [];
      var contacts = d.contacts || [];
      var updates = d.update_requests || [];

      put('bd-branches', branches.length ? branches.map(function (b) {
        return '<li><div><strong>' + AW.esc(en ? (b.name_en || b.name_ar) : b.name_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc((en ? (b.manager_en || b.manager_ar || '—') : (b.manager_ar || '—')) + ' • ' + (b.phone || '—') + ' • ' + (en ? (b.company_name_en || b.company_id) : b.company_name_ar)) + '</div></div>' + SH.statusPill(b.status, en) + '</li>';
      }).join('') : empty(en ? 'No branches recorded.' : 'لا توجد فروع مسجلة.'));

      put('bd-updates', updates.length ? updates.map(function (u) {
        var label = en ? (u.field_label_en || u.field_name) : (u.field_label_ar || u.field_name);
        var act = u.status === 'pending_approval'
          ? '<div class="adm-acc-row-actions"><button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-upd-dec="approved" data-upd-id="' + AW.esc(u.id) + '">' + (en ? 'Approve' : 'اعتماد') + '</button><button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-upd-dec="rejected" data-upd-id="' + AW.esc(u.id) + '">' + (en ? 'Reject' : 'رفض') + '</button></div>'
          : '';
        return '<li><div><strong>' + AW.esc(label) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc((en ? (u.company_name_en || u.company_id) : u.company_name_ar) + ' • ' + (u.new_value || '')) + '</div></div><div class="adm-acc-row-actions">' + SH.statusPill(u.status, en) + act + '</div></li>';
      }).join('') : empty(en ? 'No data update requests.' : 'لا توجد طلبات تحديث بيانات.'));

      var docRows = (d.documents || []);
      put('bd-docs', docRows.length ? docRows.map(function (x) {
        return '<li><div><strong>' + AW.esc(x.filename || x.id) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc((x.kind || '') + ' • ' + (x.review_status || '')) + '</div></div></li>';
      }).join('') : empty(en ? 'No documents on file.' : 'لا توجد مستندات مسجلة.'));
      put('bd-contacts', contacts.length ? contacts.map(function (c) {
        return '<tr><td><strong>' + AW.esc(en ? (c.name_en || c.name_ar) : c.name_ar) + '</strong></td><td>' + AW.esc(en ? (c.company_name_en || c.company_id) : c.company_name_ar) + '</td><td>' + AW.esc(en ? (c.role_en || c.role_ar || '—') : (c.role_ar || '—')) + '</td><td>' + AW.esc(c.phone || '—') + '</td><td>' + AW.esc(c.email || '—') + '</td></tr>';
      }).join('') : '<tr><td colspan="5" class="sls-card-desc">' + (en ? 'No contacts recorded.' : 'لا توجد جهات اتصال مسجلة.') + '</td></tr>');

      root.querySelectorAll('[data-upd-dec]').forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-upd-id');
          var decision = b.getAttribute('data-upd-dec');
          b.disabled = true;
          AW.apiFetch('/api/admin/companies/data-update-requests/' + encodeURIComponent(id) + '/decision', { method: 'POST', body: JSON.stringify({ decision: decision }) })
            .then(function () {
              AW.showToast(decision === 'approved' ? (en ? 'Update approved.' : 'تم اعتماد التحديث.') : (en ? 'Update rejected.' : 'تم رفض التحديث.'));
              loadBranchesDocs(root, en);
            })
            .catch(function (err) {
              b.disabled = false;
              AW.showToast((err && err.message) || (en ? 'Could not record the decision.' : 'تعذر تسجيل القرار.'));
            });
        });
      });
    }).catch(function () {
      window.MiqatCompaniesBranchesLive = false;
      put('bd-branches', empty(en ? 'Could not read the branches.' : 'تعذر قراءة الفروع.'));
      put('bd-updates', empty(en ? 'Could not read the update requests.' : 'تعذر قراءة طلبات التحديث.'));
      put('bd-contacts', '<tr><td colspan="5" class="sls-card-desc">' + (en ? 'Could not read the contacts.' : 'تعذر قراءة جهات الاتصال.') + '</td></tr>');
    });
  }

  /* -------------------- PHASES 6 & 7: CONTRACTS & FINANCIAL AGREEMENTS -------------------- */
  // The approve route answers with a code, never with the database's sentence:
  // two active agreements may not share a scope and window, and an Arabic screen
  // must not print SQLite's English message.
  function agreementFailure(code, en) {
    if (code === 'AGREEMENT_OVERLAP') return en ? 'an agreement for the same scope is already in force for that period' : 'توجد اتفاقية سارية لنفس النطاق في نفس الفترة';
    if (code === 'ONLY_A_DRAFT_AGREEMENT_CAN_BE_APPROVED') return en ? 'only a draft agreement can be approved' : 'الاعتماد متاح لاتفاقية مسودة فقط';
    if (code === 'NOT_FOUND') return en ? 'the agreement no longer exists' : 'الاتفاقية غير موجودة';
    if (code === 'CAPABILITY_HIDDEN') return en ? 'your role cannot approve agreements' : 'دورك لا يملك اعتماد الاتفاقيات';
    return en ? 'the agreement was not approved' : 'تعذّر اعتماد الاتفاقية';
  }

  function renderContractsAgreements(root) {
    var en = AW.isEn();
    var st = D.getState();
    var conflicts = D.detectAgreementConflicts();
    // The Super Admin is the active administrator: role 'admin' is the only role
    // the admin API admits, and the server enforces the same rule on the route.
    var me = (AW.getUser && AW.getUser()) || null;
    var canApprove = !!me && (me.role === 'admin' || me.role === 'super_admin') && (me.status || 'active') === 'active';

    root.innerHTML =
      header(
        'سجل العقود والاتفاقيات المالية وقواعد العمولات',
        'Contracts & Financial Agreements Workspace',
        'إدارة العقود والتوقيعات والإصدارات، ومحرك قواعد العمولات وكشف التعارضات ونشر القواعد المعتمدة للحسابات.',
        'Contract register, signatures & versions, plus commission rules engine, conflict detection, and Accounts publication.'
      ) +
      '<section class="sls-card">' +
        '<div class="adm-acc-tabs">' +
          '<button type="button" class="adm-acc-tab' + (ui.ctrTab === 'contracts' ? ' is-active' : '') + '" data-ctr-tab="contracts">' + (en ? 'Contracts Register' : 'سجل العقود') + '</button>' +
          '<button type="button" class="adm-acc-tab' + (ui.ctrTab === 'agreements' ? ' is-active' : '') + '" data-ctr-tab="agreements">' + (en ? 'Financial Agreements & Conflicts (' + conflicts.length + ')' : 'الاتفاقيات المالية وكشف التعارض (' + AW.formatNumber(conflicts.length) + ')') + '</button>' +
        '</div>' +
        (ui.ctrTab === 'contracts' ? (
          '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr><th>ID</th><th>' + (en ? 'Title' : 'العقد') + '</th><th>' + (en ? 'Version' : 'الإصدار') + '</th><th>' + (en ? 'End Date' : 'الانتهاء') + '</th><th>' + (en ? 'Status' : 'الحالة') + '</th><th>' + (en ? 'Action' : 'إجراء') + '</th></tr></thead><tbody>' +
            st.contracts.map(function (c) {
              return '<tr><td>' + AW.esc(c.id) + '</td><td>' + AW.esc(en ? c.title_en : c.title_ar) + '</td><td>' + AW.esc(c.version) + '</td><td>' + AW.esc(AW.formatDate(c.end_date)) + '</td><td>' + SH.statusPill(c.status, en) + '</td><td>' +
                ((c.status === 'pending_approval' || c.status === 'draft') && c.signature_status !== 'signed'
                  ? '<span class="status-pill status-pill-amber">' + (en ? 'Awaiting signature' : 'بانتظار التوقيع') + '</span>' +
                    '<div class="sls-item-meta" style="margin-top:0.3rem;">' + (en
                      ? 'A draft with no signature recorded. Activation needs the signed agreement.'
                      : 'مسودة بلا توقيع مسجل. التفعيل يحتاج نسخة موقعة من الاتفاقية.') + '</div>'
                  : c.status === 'pending_approval'
                  ? (canApprove
                    ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-capability="agreements.approve" data-approve-agr="' + AW.esc(c.id) + '">' + (en ? 'Approve and activate' : 'اعتماد وتفعيل') + '</button>'
                    : '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" disabled aria-disabled="true">' + (en ? 'Approve and activate' : 'اعتماد وتفعيل') + '</button>' +
                      '<div class="sls-item-meta" style="margin-top:0.3rem;">' + (en
                        ? 'Only the Super Admin may approve a company contract.'
                        : 'الاعتماد متاح لمدير النظام الأعلى فقط.') + '</div>')
                  : '—') +
              '</td></tr>';
            }).join('') +
          '</tbody></table></div>'
        ) : (
          (conflicts.length ? (
            '<div class="adm-acc-emp-task" style="margin-bottom:0.9rem;">' +
              '<strong>' + (en ? 'Conflict Alert: ' : 'تنبيه تعارض قواعد: ') + '</strong>' +
              AW.esc(conflicts[0].a.id + ' vs ' + conflicts[0].b.id + ' (' + conflicts[0].a.company_id + ')') +
            '</div>'
          ) : '') +
          '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr><th>ID</th><th>' + (en ? 'Rule' : 'القاعدة') + '</th><th>' + (en ? 'Rate / Priority' : 'النسبة / الأولوية') + '</th><th>' + (en ? 'Accounts Sync' : 'ربط الحسابات') + '</th><th>' + (en ? 'Status' : 'الحالة') + '</th><th>' + (en ? 'Action' : 'إجراء') + '</th></tr></thead><tbody>' +
            st.agreements.map(function (a) {
              return '<tr><td>' + AW.esc(a.id) + '</td><td>' + AW.esc(en ? a.title_en : a.title_ar) + '</td><td class="adm-acc-num">' + ((a.rate_pct == null || a.rate_pct === '—') ? '—' : a.rate_pct + '%') + ' / ' + ((a.priority == null || a.priority === '—') ? '—' : 'P' + a.priority) + '</td><td>' + (a.published_to_accounts ? (en ? 'Published (Read-Only)' : 'منشورة للحسابات') : (en ? 'Draft' : 'مسودة')) + '</td><td>' + SH.statusPill(a.status, en) + '</td><td>' +
                ((a.status === 'pending_approval' || a.status === 'draft') && a.signature_status !== 'signed'
                  ? '<span class="status-pill status-pill-amber">' + (en ? 'Awaiting signature' : 'بانتظار التوقيع') + '</span>' +
                    '<div class="sls-item-meta" style="margin-top:0.3rem;">' + (en
                      ? 'A draft with no signature recorded. Publishing needs the signed agreement.'
                      : 'مسودة بلا توقيع مسجل. النشر يحتاج نسخة موقعة من الاتفاقية.') + '</div>'
                  : a.status === 'pending_approval'
                  ? (canApprove
                    ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-capability="agreements.approve" data-approve-agr="' + AW.esc(a.id) + '">' + (en ? 'Approve & Publish' : 'اعتماد ونشر') + '</button>'
                    : '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" disabled aria-disabled="true">' + (en ? 'Approve & Publish' : 'اعتماد ونشر') + '</button>' +
                      '<div class="sls-item-meta" style="margin-top:0.3rem;">' + (en
                        ? 'Only the Super Admin may approve and publish an agreement.'
                        : 'الاعتماد والنشر متاحان لمدير النظام الأعلى فقط.') + '</div>')
                  : '—') +
              '</td></tr>';
            }).join('') +
          '</tbody></table></div>'
        )) +
      '</section>';

    root.querySelectorAll('[data-ctr-tab]').forEach(function (b) { b.addEventListener('click', function () { ui.ctrTab = b.getAttribute('data-ctr-tab'); renderContractsAgreements(root); }); });

    root.querySelectorAll('[data-approve-agr]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-approve-agr');
        if (!id) return;
        b.disabled = true;
        AW.apiFetch('/api/admin/companies/agreements/' + encodeURIComponent(id) + '/approve', { method: 'POST' })
          .then(function () {
            AW.showToast(en ? 'Agreement approved and in force' : 'تم اعتماد الاتفاقية وسريانها');
            return D.syncFromBackend();
          })
          .then(function () {
            // The shell may have replaced the container during the sync, so paint
            // into whichever one is on the page now.
            var live = document.getElementById('cmp-page-root') || root;
            renderContractsAgreements(live);
          })
          .catch(function (err) {
            b.disabled = false;
            AW.showToast((en ? 'Not approved: ' : 'لم يُعتمد: ') + agreementFailure(err && err.message, en));
          });
      });
    });
  }

  /* -------------------- PHASE 8: PROGRAMS & TRIPS -------------------- */
  function renderProgramsTrips(root) {
    var en = AW.isEn();
    var st = D.getState();

    root.innerHTML =
      header(
        'إدارة البرامج والرحلات والسعة التشغيلية',
        'Programs Library & Operational Trips',
        'فصل واضح بين البرنامج (الباقة والقواعد) والرحلة (التواريخ والسعة ومنع الحجز الزائد).',
        'Distinct Program entities (packages/rules) and Trip instances (dates, seats, waitlists, overselling prevention).',
        '<button type="button" id="prg-open-add" class="acc-btn acc-btn-primary acc-btn-sm">' + (en ? '+ New Program' : '+ إنشاء برنامج جديد') + '</button>'
      ) +
      '<section class="sls-card">' +
        '<div class="adm-acc-tabs">' +
          '<button type="button" class="adm-acc-tab' + (ui.prgTab === 'programs' ? ' is-active' : '') + '" data-prg-tab="programs">' + (en ? 'Programs Library' : 'مكتبة البرامج') + '</button>' +
          '<button type="button" class="adm-acc-tab' + (ui.prgTab === 'trips' ? ' is-active' : '') + '" data-prg-tab="trips">' + (en ? 'Trips & Capacity Register' : 'سجل الرحلات والسعة') + '</button>' +
        '</div>' +
        (ui.prgTab === 'programs' ? (
          '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr><th>ID</th><th>' + (en ? 'Program' : 'البرنامج') + '</th><th>' + (en ? 'Hotel' : 'الفندق') + '</th><th>' + (en ? 'Base Price' : 'السعر الأساسي') + '</th><th>' + (en ? 'Status' : 'الحالة') + '</th><th>' + (en ? 'Action' : 'إجراء') + '</th></tr></thead><tbody>' +
            st.programs.map(function (p) {
              return '<tr><td>' + AW.esc(p.id) + '</td><td><strong>' + AW.esc(en ? p.title_en : p.title_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc((p.taxonomy || '—') + ' • ' + (p.version || '—')) + '</div></td><td>' + AW.esc(en ? p.hotel_en : p.hotel_ar) + '</td><td class="adm-acc-num">' + AW.formatNumber(p.base_price) + '</td><td>' + SH.statusPill(p.status, en) + '</td><td>' +
                (p.approval_status === 'pending_approval' ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-app-prg="' + p.id + '">' + (en ? 'Approve' : 'اعتماد') + '</button>' : '—') +
              '</td></tr>';
            }).join('') +
          '</tbody></table></div>'
        ) : (
          '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr><th>ID</th><th>' + (en ? 'Dates' : 'الموعد') + '</th><th>' + (en ? 'Reserved / Total' : 'المحجوز / السعة') + '</th><th>' + (en ? 'Waitlist' : 'الانتظار') + '</th><th>' + (en ? 'Status' : 'الحالة') + '</th><th>' + (en ? 'Seat Check' : 'اختبار حجز') + '</th></tr></thead><tbody>' +
            st.trips.map(function (t) {
              return '<tr><td>' + AW.esc(t.id) + '</td><td>' + AW.esc(t.departure_date + ' → ' + t.return_date) + '</td><td class="adm-acc-num">' + AW.formatNumber(t.reserved_seats) + ' / ' + AW.formatNumber(t.total_capacity) + '</td><td class="adm-acc-num">' + AW.formatNumber(t.waitlist_count) + '</td><td>' + SH.statusPill(t.status, en) + '</td><td><button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-res-trip="' + t.id + '">' + (en ? 'Reserve +5' : 'حجز +٥') + '</button></td></tr>';
            }).join('') +
          '</tbody></table></div>'
        )) +
      '</section>' +
      '<dialog id="prg-add-dialog" class="sls-dialog adm-wide-dialog" aria-labelledby="prg-add-title">' +
        '<div class="adm-dialog-head"><h2 id="prg-add-title" class="sls-card-title">' + (en ? 'Program Builder' : 'منشئ البرنامج السياحي') + '</h2><button type="button" id="prg-add-close" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? 'Close' : 'إغلاق') + '</button></div>' +
        '<form id="prg-add-form" class="adm-dialog-body">' +
          '<div class="adm-acc-form-grid">' +
            '<div class="adm-acc-form-row"><label class="adm-acc-label" for="new-prg-title">' + (en ? 'Program Title *' : 'اسم البرنامج *') + '</label><input id="new-prg-title" type="text" class="adm-nl-input" required></div>' +
            '<div class="adm-acc-form-row"><label class="adm-acc-label" for="new-prg-cmp">' + (en ? 'Company' : 'الشركة') + '</label><select id="new-prg-cmp" class="acc-filter-select">' + st.companies.map(function (c) { return '<option value="' + c.id + '">' + AW.esc(en ? c.name_en : c.name_ar) + '</option>'; }).join('') + '</select></div>' +
            '<div class="adm-acc-form-row"><label class="adm-acc-label" for="new-prg-hotel">' + (en ? 'Hotel' : 'الفندق') + '</label><input id="new-prg-hotel" type="text" class="adm-nl-input" value="' + (en ? 'Makkah Towers' : 'أبراج مكة') + '"></div>' +
            '<div class="adm-acc-form-row"><label class="adm-acc-label" for="new-prg-price">' + (en ? 'Base Price' : 'السعر الأساسي') + '</label><input id="new-prg-price" type="number" class="adm-nl-input" value="65000"></div>' +
          '</div>' +
          '<div class="adm-dialog-actions"><button type="button" id="prg-add-cancel" class="acc-btn acc-btn-secondary">' + (en ? 'Cancel' : 'إلغاء') + '</button><button type="submit" class="acc-btn acc-btn-primary">' + (en ? 'Submit for Approval' : 'إنشاء وإرسال للاعتماد') + '</button></div>' +
        '</form>' +
      '</dialog>';

    root.querySelectorAll('[data-prg-tab]').forEach(function (b) { b.addEventListener('click', function () { ui.prgTab = b.getAttribute('data-prg-tab'); renderProgramsTrips(root); }); });
    root.querySelectorAll('[data-app-prg]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.disabled) return;
        b.disabled = true;
        D.approveProgram(b.getAttribute('data-app-prg')).then(function (res) {
          if (res && res.ok) AW.showToast(en ? 'Program approved.' : 'تم اعتماد البرنامج.');
          else AW.showToast((en ? 'Not approved: ' : 'لم يُعتمد: ') + companyFailure(res && res.error, en));
          renderProgramsTrips(root);
        });
      });
    });
    root.querySelectorAll('[data-res-trip]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.disabled) return;
        b.disabled = true;
        D.reserveTripSeats(b.getAttribute('data-res-trip'), 5).then(function (res) {
          if (res && res.ok) AW.showToast(en ? '5 seats reserved.' : 'تم حجز ٥ مقاعد.');
          else if (res && res.error === 'OVERSELLING_PREVENTED') AW.showToast(en ? 'Overselling prevented: not enough seats left.' : 'تم منع الحجز الزائد: المقاعد المتبقية لا تكفي.');
          else AW.showToast((en ? 'Not reserved: ' : 'لم تُحجز المقاعد: ') + companyFailure(res && res.error, en));
          renderProgramsTrips(root);
        });
      });
    });

    var dlg = document.getElementById('prg-add-dialog');
    document.getElementById('prg-open-add').addEventListener('click', function () { dlg.showModal(); });
    document.getElementById('prg-add-close').addEventListener('click', function () { dlg.close(); });
    document.getElementById('prg-add-cancel').addEventListener('click', function () { dlg.close(); });
    document.getElementById('prg-add-form').addEventListener('submit', function (e) {
      e.preventDefault();
      D.createProgram({
        title: document.getElementById('new-prg-title').value,
        company_id: document.getElementById('new-prg-cmp').value,
        hotel: document.getElementById('new-prg-hotel').value
      }).then(function (res) {
        if (!res || !res.ok) {
          AW.showToast((en ? 'Not created: ' : 'لم يُنشأ: ') + companyFailure(res && res.error, en));
          return;
        }
        dlg.close();
        AW.showToast(en ? 'Program created.' : 'تم إنشاء البرنامج بنجاح.');
        renderProgramsTrips(root);
      });
    });
  }

  /* -------------------- PHASES 9-11: GOVERNANCE, RISK, CASES, REPORTS & SEARCH -------------------- */
  function renderGovernance(root) {
    var en = AW.isEn();
    var st = D.getState();
    if (!liveGov.loaded && !liveGov.loading) {
      loadGovLive(function () { if (window.location.pathname.indexOf('admin-companies-governance') !== -1) renderGovernance(root); });
    }
    if (!liveQuality.loaded) loadQualityLive();
    if (!liveRisk.loaded && !liveRisk.loading) {
      loadRiskLive(function () { if (window.location.pathname.indexOf('admin-companies-governance') !== -1) renderGovernance(root); });
    }

    var tabs = [
      { id: 'performance', ar: 'الأداء والجودة', en: 'Performance & Quality' },
      { id: 'risk', ar: 'المخاطر والقيود', en: 'Risk & Restrictions' },
      { id: 'cases', ar: 'التواصل والحالات', en: 'Cases & CAPA' },
      { id: 'tasks', ar: 'المهام والالتزامات', en: 'Tasks & Obligations' },
      { id: 'approvals', ar: 'مركز الموافقات', en: 'Approvals Center' },
      { id: 'audit', ar: 'مركز التدقيق', en: 'Audit Center' },
      { id: 'reports', ar: 'التقارير والتصدير', en: 'Reports & Export' },
      { id: 'search', ar: 'البحث الشامل وجودة البيانات', en: 'Global Search & Data Quality' }
    ];

    var body = '';
    if (ui.govTab === 'performance') {
      body = '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr><th>' + (en ? 'Company' : 'الشركة') + '</th><th>' + (en ? 'Quality' : 'الجودة') + '</th><th>' + (en ? 'Compliance' : 'الامتثال') + '</th><th>' + (en ? 'Status' : 'الحالة') + '</th></tr></thead><tbody>' +
        (liveGov.companies.length ? liveGov.companies.map(function (c) {
          return '<tr><td>' + AW.esc(en ? (c.name_en || c.name_ar) : c.name_ar) + '</td><td class="adm-acc-num">' + qualityCell(c, en) + '</td>' +
            '<td class="adm-acc-kpi-sub">' + AW.esc(en ? 'nothing records it' : 'لا شيء يسجله') + '</td><td>' + SH.statusPill(c.status, en) + '</td></tr>';
        }).join('') : '<tr><td colspan="4" class="sls-card-desc">' + (en ? 'No companies on file.' : 'لا توجد شركات مسجلة.') + '</td></tr>') +
      '</tbody></table></div>';
    } else if (ui.govTab === 'risk') {
      var counts = (liveRisk.signals && liveRisk.signals.counts) || {};
      var events = (liveRisk.signals && liveRisk.signals.events) || [];
      var ratings = liveRisk.ratings || [];
      var RATING = { low: en ? 'Low' : 'منخفض', medium: en ? 'Medium' : 'متوسط', high: en ? 'High' : 'مرتفع' };
      body =
        '<p class="sls-card-desc" style="margin:0 0 0.75rem;">' + AW.esc(en
          ? 'Security rating, not a commercial one: it comes from denied access attempts, suspected injection against the database or against JavaScript, and request volume above a threshold in a short window, over the last 30 days. A company with no signal is low. A signal whose caller belongs to no company counts on the platform-wide side only and enters no company rating.'
          : 'تقييم أمني وليس تجارياً: يُبنى من محاولات الوصول المرفوضة، ومحاولات الحقن على قاعدة البيانات أو على JavaScript، وارتفاع عدد الطلبات فوق حد في وقت قصير، خلال آخر ٣٠ يوم. والشركة التي لا إشارات لها تقييمها منخفض. والإشارة التي تأتي من مصدر غير تابع لأي شركة تُحسب على مستوى المنصة فقط، ولا تدخل في تقييم أي شركة.') + '</p>' +
        (ratings.length
          ? '<div class="adm-acc-table-wrap" style="margin-bottom:0.9rem;"><table class="adm-acc-table"><thead><tr>' +
              '<th>' + (en ? 'Company' : 'الشركة') + '</th><th>' + (en ? 'Rating' : 'التقييم') + '</th>' +
              '<th>' + (en ? 'Denied access' : 'وصول مرفوض') + '</th><th>' + (en ? 'DB injection' : 'حقن قاعدة بيانات') + '</th>' +
              '<th>' + (en ? 'JS injection' : 'حقن JavaScript') + '</th><th>' + (en ? 'Volume spikes' : 'ارتفاع الطلبات') + '</th>' +
            '</tr></thead><tbody>' + ratings.map(function (r) {
              return '<tr><td><strong>' + AW.esc(en ? r.company_name_en : r.company_name_ar) + '</strong></td>' +
                '<td>' + SH.statusPill(r.rating === 'high' ? 'high' : (r.rating === 'medium' ? 'medium' : 'low'), en) + ' ' + AW.esc(RATING[r.rating] || r.rating) + '</td>' +
                '<td class="adm-acc-num">' + AW.formatNumber(r.denied_count) + '</td>' +
                '<td class="adm-acc-num">' + AW.formatNumber(r.injection_db_count) + '</td>' +
                '<td class="adm-acc-num">' + AW.formatNumber(r.injection_js_count) + '</td>' +
                '<td class="adm-acc-num">' + AW.formatNumber(r.volume_count) + '</td></tr>';
            }).join('') + '</tbody></table></div>'
          : '<p class="sls-card-desc" style="margin:0 0 0.6rem;">' + AW.esc(en ? 'No rating has been computed yet. Computing it reads the recorded signals and writes one row per company.' : 'لا يوجد تقييم محسوب بعد. حسابه يقرأ الإشارات المسجلة ويكتب صفاً لكل شركة.') + '</p>' +
            '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="cmp-risk-recompute" style="margin-bottom:0.9rem;">' + AW.esc(en ? 'Compute ratings now' : 'احسب التقييمات الآن') + '</button>') +
        '<div class="adm-det-kv-grid" style="margin-bottom:0.75rem;">' +
          '<div class="adm-det-kv"><span>' + (en ? 'Denied access attempts (30 days)' : 'محاولات وصول مرفوضة (٣٠ يوم)') + '</span><strong>' + AW.formatNumber(counts.denied_access || 0) + '</strong></div>' +
          '<div class="adm-det-kv"><span>' + (en ? 'Database injection attempts' : 'محاولات حقن قاعدة البيانات') + '</span><strong>' + AW.formatNumber(counts.injection_db || 0) + '</strong></div>' +
          '<div class="adm-det-kv"><span>' + (en ? 'JavaScript injection attempts' : 'محاولات حقن JavaScript') + '</span><strong>' + AW.formatNumber(counts.injection_js || 0) + '</strong></div>' +
          '<div class="adm-det-kv"><span>' + (en ? 'Request volume spikes' : 'ارتفاعات عدد الطلبات') + '</span><strong>' + AW.formatNumber(counts.volume_spike || 0) + '</strong></div>' +
        '</div>' +
        (events.length
          ? '<div class="adm-acc-feed-list">' + events.slice(0, 6).map(function (e) {
              return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top"><span class="status-pill status-pill-slate">' + AW.esc(e.kind) + '</span><span>' + AW.esc(AW.formatDateTime(e.created_at)) + '</span></div>' +
                '<div style="font-size:0.78rem;">' + AW.esc((e.path || '') + (e.detail ? ' — ' + e.detail : '')) + '</div></div>';
            }).join('') + '</div>'
          : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No security signal has been recorded in the last 30 days.' : 'لا توجد إشارات أمنية مسجلة في آخر ٣٠ يوماً.') + '</p>');
    } else if (ui.govTab === 'cases') {
      body = '<p class="sls-card-desc" style="margin:0 0 0.75rem;">' + AW.esc(en
        ? 'Cases are read from the company_cases table. A corrective action plan (CAPA) is not recorded anywhere yet, so none is shown.'
        : 'الحالات مقروءة من جدول company_cases. خطة الإجراء التصحيحي (CAPA) غير مسجلة في أي مكان بعد، فلا شيء معروض.') + '</p>' +
        (liveGov.cases.length ? '<div class="adm-acc-feed-list">' + liveGov.cases.map(function (c) {
          return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top">' + SH.statusPill(c.severity, en) + SH.statusPill(c.status, en) + '<span>' + AW.esc(en ? (c.company_name_en || c.company_id) : c.company_name_ar) + '</span></div><strong>' + AW.esc(en ? (c.title_en || c.title_ar) : c.title_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc(AW.formatDate(c.opened_at) + ' • ' + c.kind) + '</div></div>';
        }).join('') + '</div>' : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No cases are open or recorded.' : 'لا توجد حالات مفتوحة أو مسجلة.') + '</p>');
    } else if (ui.govTab === 'tasks') {
      var tasks = liveGov.tasks || [];
      body = tasks.length ? '<ul class="adm-det-checklist">' + tasks.map(function (t) {
        return '<li><div><strong>' + AW.esc(t.title) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc((t.assignee_name || (en ? 'Unassigned' : 'غير مسندة')) + ' • ' + AW.formatDate(t.due_at || t.created_at)) + '</div></div><div class="adm-acc-row-actions">' + SH.statusPill(t.status, en) + '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-done-task="' + AW.esc(t.id) + '">' + (en ? 'Complete' : 'إتمام') + '</button></div></li>';
      }).join('') + '</ul>' : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No open tasks in the tasks table.' : 'لا توجد مهام مفتوحة في جدول المهام.') + '</p>';
    } else if (ui.govTab === 'approvals') {
      var approvals = liveGov.approvals || [];
      body = approvals.length ? '<ul class="adm-det-checklist">' + approvals.map(function (a) {
        return '<li><div><strong>' + AW.esc(a.target_type + ' • ' + (a.target_id || '')) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc((a.note || '') + ' • ' + AW.formatDateTime(a.created_at) + (a.requested_by_name ? ' • ' + a.requested_by_name : '')) + '</div></div><div class="adm-acc-row-actions">' + SH.statusPill(a.status, en) + '</div></li>';
      }).join('') + '</ul>' : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No approvals recorded. Approving or rejecting an approval here is not wired yet; the decisions happen on the page that owns each request.' : 'لا توجد موافقات مسجلة. اعتماد الموافقة أو رفضها من هنا غير موصول بعد؛ القرار يُتخذ في الصفحة التي تخص الطلب.') + '</p>';
    } else if (ui.govTab === 'audit') {
      var acts = liveGov.activity || [];
      body = acts.length ? '<div class="adm-acc-feed-list">' + acts.map(function (a) {
        return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top"><span>' + AW.esc(a.actor_name || (en ? 'System' : 'النظام')) + '</span><span>' + AW.esc(AW.formatDateTime(a.created_at)) + '</span></div><strong>' + AW.esc(a.description || a.action) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc((a.entity_type || '') + (a.entity_id ? ' • ' + a.entity_id : '')) + '</div></div>';
      }).join('') + '</div>' : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No activity recorded yet.' : 'لا يوجد نشاط مسجل بعد.') + '</p>';
    } else if (ui.govTab === 'reports') {
      body = '<p class="sls-card-desc" style="margin-bottom:0.85rem;">' + (en ? 'Export permission-aware Companies & Programs CSV report.' : 'تصدير تقرير الشركات والبرامج بصيغة CSV متوافقة مع العربية.') + '</p>' +
        '<button type="button" id="cmp-export-csv" class="acc-btn acc-btn-primary acc-btn-sm">' + (en ? 'Export Companies CSV' : 'تصدير تقرير الشركات CSV') + '</button>';
    } else {
      var gq = ui.govSearch || '';
      var hits = liveGov.hits || [];
      body = '<div class="adm-acc-search-box" style="margin-bottom:0.85rem;">' +
          '<span class="adm-acc-search-icon" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg></span>' +
          '<input type="search" id="gov-global-search" class="adm-nl-input" value="' + AW.esc(gq) + '" placeholder="' + (en ? 'Global search across companies, applications, contracts, programs...' : 'بحث شامل في الشركات والطلبات والعقود والبرامج...') + '">' +
        '</div>' +
        (hits.length ? '<ul class="adm-det-checklist" style="margin-bottom:0.85rem;">' + hits.map(function (h) {
          return '<li><a class="adm-acc-link" href="' + h.href + '">' + AW.esc(en ? h.title_en : h.title_ar) + '</a>' + SH.statusPill(h.kind, en) + '</li>';
        }).join('') + '</ul>' : '') +
        '<div class="adm-det-kv-grid">' +
          '<div class="adm-det-kv"><span>' + (en ? 'Company data completeness' : 'اكتمال بيانات الشركات') + '</span><strong id="gov-completeness-value">' + (en ? 'Loading...' : 'جارٍ التحميل...') + '</strong><div class="adm-acc-kpi-sub" id="gov-completeness-note">' + (en ? 'Companies with licence, commercial registry, responsible person, phone and email all filled.' : 'الشركات اللي عندها رقم ترخيص وسجل تجاري ومسؤول ورقم هاتف وبريد كلهم مسجلين.') + '</div></div>' +
          '<div class="adm-det-kv"><span>' + (en ? 'Expiring / expired documents' : 'مستندات منتهية أو قريبة الانتهاء') + '</span><strong>' + (en ? 'Not recorded' : 'غير مسجل') + '</strong><div class="adm-acc-kpi-sub">' + (en ? 'The documents table records no expiry date, so there is nothing to count.' : 'جدول المستندات مابيسجلش تاريخ انتهاء، فلا شيء يُحسب.') + '</div></div>' +
          '<div class="adm-det-kv"><span>' + (en ? 'Company documents on file' : 'مستندات الشركات المسجلة') + '</span><strong id="gov-docs-value">' + (en ? 'Loading...' : 'جارٍ التحميل...') + '</strong><div class="adm-acc-kpi-sub" id="gov-docs-note">' + (en ? 'Read from the documents table, with how many are awaiting review.' : 'مقروءة من جدول المستندات، ومعاها عدد المستندات اللي مستنية مراجعة.') + '</div></div>' +
        '</div>' +
        '<p class="sls-card-desc" style="margin:0.85rem 0 0;">' + AW.esc(en
          ? 'Search matches companies, applications, contract numbers and program titles that exist in the database.'
          : 'البحث بيطابق الشركات وطلبات الانضمام وأرقام العقود وأسماء البرامج الموجودة في قاعدة البيانات.') + '</p>';
    }

    root.innerHTML =
      header(
        'الأداء والمخاطر والحوكمة والتقارير والبحث',
        'Performance, Risk, Cases, Governance, Reports & Data Quality',
        'إطار متكامل للرقابة، التقييم، إدارة المخاطر والشكاوى، الموافقات، التدقيق، التقارير، وجودة البيانات.',
        'Integrated quality scorecards, risk register, CAPA cases, central approvals, audit log, reports, and data quality.'
      ) +
      '<section class="sls-card">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.6rem;">' + AW.esc(en ? 'Performance, risk and governance cards' : 'الأداء والمخاطر والحوكمة') + '</h2>' +
        '<p class="sls-card-desc" style="margin:0 0 0.6rem;">' + AW.esc(en
          ? 'Every tab is read from the database: the risk rating and the security signals, the quality scores, the cases, the tasks, the approvals, the activity trail, the report export and the global search. Where a value has no table behind it - a compliance score, a corrective action plan - the tab says so instead of showing a figure.'
          : 'كل تبويب مقروء من قاعدة البيانات: التقييم الأمني وإشارات الأمن، ودرجات الجودة، والحالات، والمهام، والموافقات، وسجل النشاط، وتصدير التقرير، والبحث الشامل. وأي قيمة لا جدول وراءها — زي درجة الامتثال وخطة الإجراء التصحيحي — التبويب بيقول كده بدل ما يعرض رقم.') + '</p>' +
        '<div class="adm-acc-tabs">' +
          tabs.map(function (t) { return '<button type="button" class="adm-acc-tab' + (ui.govTab === t.id ? ' is-active' : '') + '" data-gov-tab="' + t.id + '">' + AW.esc(en ? t.en : t.ar) + '</button>'; }).join('') +
        '</div>' +
        body +
      '</section>';

    root.querySelectorAll('[data-gov-tab]').forEach(function (b) { b.addEventListener('click', function () { ui.govTab = b.getAttribute('data-gov-tab'); renderGovernance(root); }); });
    var docsEl = document.getElementById('gov-docs-value');
    if (docsEl) {
      AW.apiFetch('/api/admin/companies/documents', { method: 'GET' }).then(function (r) {
        var el = document.getElementById('gov-docs-value');
        var note = document.getElementById('gov-docs-note');
        if (!el) return;
        var sum = (r && r.summary) || {};
        var total = Number(sum.total || 0);
        var pending = Number(sum.pending || 0);
        el.textContent = AW.formatNumber(total);
        if (note) note.textContent = (en ? 'Awaiting review: ' : 'مستنية مراجعة: ') + AW.formatNumber(pending);
      }).catch(function () {
        var el = document.getElementById('gov-docs-value');
        if (el) el.textContent = en ? 'Not loaded' : 'لم تُقرأ';
      });
    }
    var compEl = document.getElementById('gov-completeness-value');
    if (compEl) {
      AW.apiFetch('/api/admin/companies/data-completeness', { method: 'GET' }).then(function (r) {
        var d = (r && r.data) || r || {};
        var el = document.getElementById('gov-completeness-value');
        var note = document.getElementById('gov-completeness-note');
        if (!el) return;
        if (d.pct === null || d.pct === undefined) {
          el.textContent = en ? 'Nothing recorded' : 'غير مسجل';
          if (note) note.textContent = en ? 'No companies on file yet, so there is no figure to compute.' : 'لا توجد شركات مسجلة بعد، فلا رقم يُحسب.';
        } else {
          el.textContent = AW.formatNumber(d.pct) + '%';
          if (note) note.textContent = (en ? 'Companies with licence, commercial registry, responsible person, phone and email all filled: ' : 'الشركات اللي عندها رقم ترخيص وسجل تجاري ومسؤول ورقم هاتف وبريد كلهم مسجلين: ') + AW.formatNumber(d.complete) + ' / ' + AW.formatNumber(d.total);
        }
      }).catch(function () {
        var el = document.getElementById('gov-completeness-value');
        if (el) el.textContent = en ? 'Not loaded' : 'لم يُقرأ';
      });
    }
    var rcBtn = document.getElementById('cmp-risk-recompute');
    if (rcBtn) rcBtn.addEventListener('click', function () {
      rcBtn.disabled = true;
      AW.apiFetch('/api/admin/company-risk-ratings/recompute', { method: 'POST', body: JSON.stringify({ windowDays: 30 }) })
        .then(function (r) {
          if (r && r.success && Array.isArray(r.ratings)) liveRisk.ratings = r.ratings;
          AW.showToast(en ? 'Ratings computed from the recorded signals.' : 'اتحسب التقييم من الإشارات المسجلة.');
          renderGovernance(root);
        })
        .catch(function () { rcBtn.disabled = false; AW.showToast(en ? 'Could not compute the ratings.' : 'تعذر حساب التقييم.'); });
    });
    root.querySelectorAll('[data-done-task]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-done-task');
        b.disabled = true;
        AW.apiFetch('/api/admin/admin-tasks/' + encodeURIComponent(id) + '/complete', { method: 'POST' })
          .then(function () {
            AW.showToast(en ? 'Task completed.' : 'تم إتمام المهمة.');
            liveGov.loaded = false;
            loadGovLive(function () { renderGovernance(root); });
          })
          .catch(function (err) {
            b.disabled = false;
            AW.showToast((err && err.message) || (en ? 'Could not complete the task.' : 'تعذر إتمام المهمة.'));
          });
      });
    });
    var gsInp = document.getElementById('gov-global-search');
    if (gsInp) {
      // The box searches the database: the term goes to the route and the hits
      // come back as rows that exist. Typing redraws the results only, so the
      // box keeps focus.
      var searchTimer = null;
      gsInp.addEventListener('input', function (e) {
        ui.govSearch = e.target.value;
        var term = ui.govSearch.trim();
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () {
          if (!term) { liveGov.hits = []; renderGovernance(root); return; }
          AW.apiFetch('/api/admin/companies/search?q=' + encodeURIComponent(term), { method: 'GET' })
            .then(function (r) { liveGov.hits = (r && (r.hits || (r.data && r.data.hits))) || []; })
            .catch(function () { liveGov.hits = []; })
            .then(function () { renderGovernance(root); });
        }, 300);
      });
    }
    var expBtn = document.getElementById('cmp-export-csv');
    if (expBtn) expBtn.addEventListener('click', function () {
      var rows = (liveGov.companies || []);
      var q = function (v) { var t = (v == null ? '' : String(v)); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
      var csv = '\uFEFFID,Name_AR,Name_EN,License,Quality,Status\n' + rows.map(function (c) {
        return [c.id, c.name_ar, c.name_en, c.license_number || '', (c.score_pct == null ? '' : c.score_pct), c.status].map(q).join(',');
      }).join('\n');
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'miqat-companies-report.csv';
      a.click();
      AW.showToast(en ? 'CSV exported.' : 'تم تصدير التقرير بنجاح.');
    });
  }

  function render() {
    var root = document.getElementById('cmp-page-root');
    if (!root) return;
    // No prototype row before the read answers.
    if (SH.gate(root, AW.isEn())) return;
    SH.renderHybridNav(route);
    if (route === 'admin-companies-applications.html') renderApplications(root);
    else if (route === 'admin-companies-portfolio.html') renderPortfolio(root);
    else if (route === 'admin-company-profile.html') renderProfile(root);
    else if (route === 'admin-companies-branches-docs.html') renderBranchesDocs(root);
    else if (route === 'admin-companies-contracts.html') renderContractsAgreements(root);
    else if (route === 'admin-companies-programs.html') renderProgramsTrips(root);
    else renderGovernance(root);
  }

  // The quality score of each company comes from company_quality_scores. A
  // company with no row prints "not recorded"; the risk level has no table at
  // all, so it says so instead of showing a coloured pill.
  // The per-company security rating and the platform-wide indicators.
  // The governance page's other tabs: companies with their quality score, every
  // case, the approvals and the activity trail, plus the open admin tasks.
  var liveGov = { loaded: false, loading: false, companies: [], cases: [], approvals: [], activity: [], tasks: [] };
  function loadGovLive(then) {
    if (liveGov.loading) return;
    liveGov.loading = true;
    var p1 = AW.apiFetch('/api/admin/companies/governance', { method: 'GET' }).then(function (r) {
      var d = (r && r.data) || r || {};
      liveGov.companies = d.companies || [];
      liveGov.cases = d.cases || [];
      liveGov.approvals = d.approvals || [];
      liveGov.activity = d.activity || [];
    }).catch(function () {});
    var p2 = AW.apiFetch('/api/admin/admin-tasks', { method: 'GET' }).then(function (r) {
      liveGov.tasks = (r && (r.tasks || (r.data && r.data.tasks))) || [];
    }).catch(function () { liveGov.tasks = []; });
    Promise.all([p1, p2]).then(function () {
      liveGov.loaded = true;
      liveGov.loading = false;
      window.MiqatCompaniesGovLive = true;
      if (typeof then === 'function') then();
    });
  }

  var liveRisk = { loaded: false, loading: false, ratings: null, signals: null };
  function loadRiskLive(then) {
    if (liveRisk.loading) return;
    liveRisk.loading = true;
    var p1 = AW.apiFetch('/api/admin/company-risk-ratings', { method: 'GET' }).then(function (r) {
      liveRisk.ratings = (r && r.success && Array.isArray(r.ratings)) ? r.ratings : [];
    }).catch(function () { liveRisk.ratings = []; });
    var p2 = AW.apiFetch('/api/admin/security-signals?days=30', { method: 'GET' }).then(function (r) {
      liveRisk.signals = (r && r.success) ? { counts: r.counts || {}, events: r.events || [] } : { counts: {}, events: [] };
    }).catch(function () { liveRisk.signals = { counts: {}, events: [] }; });
    Promise.all([p1, p2]).then(function () {
      liveRisk.loaded = true;
      liveRisk.loading = false;
      window.MiqatCompaniesRiskLive = true;
      if (typeof then === 'function') then();
    });
  }

  var liveQuality = { loaded: false, scores: null };
  function loadQualityLive(then) {
    if (liveQuality.loaded) { if (then) then(); return; }
    AW.apiFetch('/api/admin/company-quality', { method: 'GET' }).then(function (r) {
      liveQuality.scores = (r && r.success && r.scores) ? r.scores : {};
    }).catch(function () { liveQuality.scores = {}; }).then(function () {
      liveQuality.loaded = true;
      window.MiqatCompanyQualityLive = true;
      if (then) then();
    });
  }
  function qualityCell(c, en) {
    var q = (liveQuality.scores || {})[c.id];
    return q
      ? '<span class="adm-acc-num">' + AW.formatNumber(q.score_pct) + '%</span>'
      : '<span class="adm-acc-kpi-sub">' + AW.esc(en ? 'not recorded' : 'غير مسجلة') + '</span>';
  }

  AW.init().then(function () {
    loadQualityLive(render);
    AW.onRefresh(render);
  }).catch(function () {});

  // The side-by-side comparison picks from st.companies, which the companies
  // module syncs from the companies route.
  if (window.MiqatCardSources) {
    ['مقارنة الشركات جنباً إلى جنب', 'Side-by-Side Company Comparison'].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: ['companies'], prototype: [] });
    });
  }
})();
