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
                  '<p class="adm-acc-kpi-sub">' + AW.esc(a.id + ' • ' + a.license_no + ' • ' + (en ? a.city_en : a.city_ar)) + '</p>' +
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
        D.actOnApplication(btn.getAttribute('data-app-id'), btn.getAttribute('data-app-dec'), en ? 'Decision recorded by Admin' : 'قرار مسجل من الإدارة');
        AW.showToast(en ? 'Application decision saved & audited.' : 'تم حفظ القرار وتحديث سجل التدقيق.');
        renderApplications(root);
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
              return '<tr><td><strong>' + AW.esc(en ? c.name_en : c.name_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc(c.id + ' • ' + (en ? c.city_en : c.city_ar)) + '</div></td><td>' + AW.esc(c.license_no) + '</td><td class="adm-acc-num">' + AW.formatNumber(c.quality_score) + '%</td><td>' + SH.statusPill(c.risk_level, en) + '</td><td>' + SH.statusPill(c.status, en) + '</td><td><a class="acc-btn acc-btn-primary acc-btn-sm" href="admin-company-profile.html?id=' + c.id + '">' + (en ? 'Comprehensive Profile' : 'الملف الشامل للشركة') + '</a></td></tr>';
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
      var res = D.createCompany({
        name_ar: document.getElementById('add-cmp-ar').value,
        name_en: document.getElementById('add-cmp-en').value,
        license_no: document.getElementById('add-cmp-lic').value,
        city: document.getElementById('add-cmp-city').value,
        notes: document.getElementById('add-cmp-notes').value
      });
      if (res.error === 'DUPLICATE_COMPANY') {
        AW.showToast(en ? 'Duplicate company or license detected!' : 'تم رصد شركة أو رقم ترخيص مكرر!');
        return;
      }
      dlg.close();
      AW.showToast(en ? 'Company created & audited.' : 'تمت إضافة الشركة وتوثيقها.');
      renderPortfolio(root);
    });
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
        docs.map(function (d) { return '<li><span>' + AW.esc(en ? d.title_en : d.title_ar) + ' (' + AW.esc(d.expires_at) + ')</span>' + SH.statusPill(d.status, en) + '</li>'; }).join('') +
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
      D.toggleCompanyStatus(c.id, en ? 'Profile status toggle' : 'تغيير الحالة من الملف الشامل');
      AW.showToast(en ? 'Company status updated.' : 'تم تحديث حالة الشركة.');
      renderProfile(root);
    });
  }

  /* -------------------- PHASE 5: BRANCHES, CONTACTS & DOCUMENTS -------------------- */
  function renderBranchesDocs(root) {
    var en = AW.isEn();
    var st = D.getState();

    root.innerHTML =
      header(
        'الفروع وجهات الاتصال ومستودع المستندات',
        'Branches, Contact Directory & Central Document Repository',
        'إدارة فروع الشركات، جهات الاتصال الأساسية والاحتياطية، ومراقبة انتهاء المستندات.',
        'Manage company branches, primary/backup contacts, and versioned compliance documents.'
      ) +
      '<div class="adm-sls-2col">' +
        '<section class="sls-card"><div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Branches' : 'الفروع') + '</h2></div></div>' +
          '<ul class="adm-det-checklist">' + st.branches.map(function (b) {
            return '<li><div><strong>' + AW.esc(en ? b.name_en : b.name_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc((en ? b.manager_en : b.manager_ar) + ' • ' + b.phone) + '</div></div>' + SH.statusPill(b.status, en) + '</li>';
          }).join('') + '</ul>' +
        '</section>' +
        '<section class="sls-card"><div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Central Document Repository' : 'مستودع المستندات المركزي') + '</h2></div></div>' +
          '<ul class="adm-det-checklist">' + st.documents.map(function (d) {
            return '<li><div><strong>' + AW.esc(en ? d.title_en : d.title_ar) + ' (' + AW.esc(d.version) + ')</strong><div class="adm-acc-kpi-sub">' + AW.esc(d.expires_at) + '</div></div><div class="adm-acc-row-actions">' + SH.statusPill(d.status, en) + (d.status !== 'valid' ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-renew-doc="' + d.id + '">' + (en ? 'Renew' : 'تجديد') + '</button>' : '') + '</div></li>';
          }).join('') + '</ul>' +
        '</section>' +
      '</div>' +
      '<section class="sls-card"><div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Company Data Update Requests' : 'طلبات تحديث بيانات الشركات') + '</h2></div></div>' +
        '<ul class="adm-det-checklist">' + (D.getExt ? D.getExt().dataUpdateRequests : []).map(function (u) {
          return '<li><div><strong>' + AW.esc(en ? u.field_en : u.field_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc(u.company_id + ' • ' + u.new_val) + '</div></div><div class="adm-acc-row-actions">' + SH.statusPill(u.status, en) + (u.status === 'pending_approval' ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-upd-dec="approved" data-upd-id="' + u.id + '">' + (en ? 'Approve' : 'اعتماد') + '</button>' : '') + '</div></li>';
        }).join('') + '</ul>' +
      '</section>' +
      '<section class="sls-card"><div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Contact Directory' : 'دليل جهات الاتصال') + '</h2></div></div>' +
        '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr><th>' + (en ? 'Name' : 'الاسم') + '</th><th>' + (en ? 'Role' : 'الدور') + '</th><th>' + (en ? 'Phone' : 'الهاتف') + '</th><th>' + (en ? 'Email' : 'البريد') + '</th></tr></thead><tbody>' +
          st.contacts.map(function (cnt) {
            return '<tr><td><strong>' + AW.esc(en ? cnt.name_en : cnt.name_ar) + '</strong></td><td>' + AW.esc(en ? cnt.role_en : cnt.role_ar) + '</td><td>' + AW.esc(cnt.phone) + '</td><td>' + AW.esc(cnt.email) + '</td></tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</section>';

    root.querySelectorAll('[data-renew-doc]').forEach(function (b) {
      b.addEventListener('click', function () {
        D.renewDocument(b.getAttribute('data-renew-doc'), '2027-12-31');
        AW.showToast(en ? 'Document renewed & versioned.' : 'تم تجديد المستند وترقية الإصدار.');
        renderBranchesDocs(root);
      });
    });
    root.querySelectorAll('[data-upd-dec]').forEach(function (b) {
      b.addEventListener('click', function () {
        D.decideDataUpdate(b.getAttribute('data-upd-id'), b.getAttribute('data-upd-dec'));
        AW.showToast(en ? 'Data update approved.' : 'تم اعتماد تحديث البيانات.');
        renderBranchesDocs(root);
      });
    });
  }

  /* -------------------- PHASES 6 & 7: CONTRACTS & FINANCIAL AGREEMENTS -------------------- */
  function renderContractsAgreements(root) {
    var en = AW.isEn();
    var st = D.getState();
    var conflicts = D.detectAgreementConflicts();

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
              return '<tr><td>' + AW.esc(c.id) + '</td><td>' + AW.esc(en ? c.title_en : c.title_ar) + '</td><td>' + AW.esc(c.version) + '</td><td>' + AW.esc(c.end_date) + '</td><td>' + SH.statusPill(c.status, en) + '</td><td>' +
                (c.status === 'pending_approval' ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-app-ctr="' + c.id + '">' + (en ? 'Approve' : 'اعتماد') + '</button>' : '--') +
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
              return '<tr><td>' + AW.esc(a.id) + '</td><td>' + AW.esc(en ? a.title_en : a.title_ar) + '</td><td class="adm-acc-num">' + a.rate_pct + '% / P' + a.priority + '</td><td>' + (a.published_to_accounts ? (en ? 'Published (Read-Only)' : 'منشورة للحسابات') : (en ? 'Draft' : 'مسودة')) + '</td><td>' + SH.statusPill(a.status, en) + '</td><td>' +
                (a.status === 'pending_approval' ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-app-agr="' + a.id + '">' + (en ? 'Approve & Publish' : 'اعتماد ونشر') + '</button>' : '--') +
              '</td></tr>';
            }).join('') +
          '</tbody></table></div>'
        )) +
      '</section>';

    root.querySelectorAll('[data-ctr-tab]').forEach(function (b) { b.addEventListener('click', function () { ui.ctrTab = b.getAttribute('data-ctr-tab'); renderContractsAgreements(root); }); });
    root.querySelectorAll('[data-app-ctr]').forEach(function (b) { b.addEventListener('click', function () { D.approveContract(b.getAttribute('data-app-ctr')); AW.showToast(en ? 'Contract approved.' : 'تم اعتماد العقد.'); renderContractsAgreements(root); }); });
    root.querySelectorAll('[data-app-agr]').forEach(function (b) { b.addEventListener('click', function () { D.approveAgreement(b.getAttribute('data-app-agr')); AW.showToast(en ? 'Agreement published to Accounts.' : 'تم اعتماد الاتفاقية ونشرها للحسابات.'); renderContractsAgreements(root); }); });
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
              return '<tr><td>' + AW.esc(p.id) + '</td><td><strong>' + AW.esc(en ? p.title_en : p.title_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc(p.taxonomy + ' • ' + p.version) + '</div></td><td>' + AW.esc(en ? p.hotel_en : p.hotel_ar) + '</td><td class="adm-acc-num">' + AW.formatNumber(p.base_price) + '</td><td>' + SH.statusPill(p.status, en) + '</td><td>' +
                (p.approval_status === 'pending_approval' ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-app-prg="' + p.id + '">' + (en ? 'Approve' : 'اعتماد') + '</button>' : '--') +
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
    root.querySelectorAll('[data-app-prg]').forEach(function (b) { b.addEventListener('click', function () { D.approveProgram(b.getAttribute('data-app-prg')); AW.showToast(en ? 'Program approved.' : 'تم اعتماد البرنامج.'); renderProgramsTrips(root); }); });
    root.querySelectorAll('[data-res-trip]').forEach(function (b) {
      b.addEventListener('click', function () {
        var res = D.reserveTripSeats(b.getAttribute('data-res-trip'), 5);
        if (res.error === 'OVERSELLING_PREVENTED') {
          AW.showToast((en ? 'Overselling prevented! Available seats: ' : 'تم منع الحجز الزائد! المقاعد المتاحة: ') + res.available);
        } else {
          AW.showToast(en ? '5 seats reserved.' : 'تم حجز ٥ مقاعد.');
          renderProgramsTrips(root);
        }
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
        hotel: document.getElementById('new-prg-hotel').value,
        price: document.getElementById('new-prg-price').value
      });
      dlg.close();
      AW.showToast(en ? 'Program created.' : 'تم إنشاء البرنامج بنجاح.');
      renderProgramsTrips(root);
    });
  }

  /* -------------------- PHASES 9-11: GOVERNANCE, RISK, CASES, REPORTS & SEARCH -------------------- */
  function renderGovernance(root) {
    var en = AW.isEn();
    var st = D.getState();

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
        st.companies.map(function (c) { return '<tr><td>' + AW.esc(en ? c.name_en : c.name_ar) + '</td><td class="adm-acc-num">' + c.quality_score + '%</td><td class="adm-acc-num">' + c.compliance_score + '%</td><td>' + SH.statusPill(c.status, en) + '</td></tr>'; }).join('') +
      '</tbody></table></div>';
    } else if (ui.govTab === 'risk') {
      body = '<div class="adm-acc-feed-list">' + st.risks.map(function (r) {
        return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top">' + SH.statusPill(r.severity, en) + '<span>' + AW.esc(r.company_id) + '</span></div><strong>' + AW.esc(en ? r.title_en : r.title_ar) + '</strong><p class="sls-card-desc">' + AW.esc(en ? r.remediation_en : r.remediation_ar) + '</p></div>';
      }).join('') + '</div>';
    } else if (ui.govTab === 'cases') {
      body = '<div class="adm-acc-feed-list">' + st.cases.map(function (c) {
        return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top">' + SH.statusPill(c.status, en) + '<span>' + AW.esc(c.id) + '</span></div><strong>' + AW.esc(en ? c.title_en : c.title_ar) + '</strong><p class="sls-card-desc">' + AW.esc(en ? c.capa_en : c.capa_ar) + '</p></div>';
      }).join('') + '</div>';
    } else if (ui.govTab === 'tasks') {
      var tasks = D.getExt ? D.getExt().tasks : [];
      body = '<ul class="adm-det-checklist">' + tasks.map(function (t) {
        return '<li><div><strong>' + AW.esc(en ? t.title_en : t.title_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc((en ? t.owner_en : t.owner_ar) + ' • ' + t.due) + '</div></div><div class="adm-acc-row-actions">' + SH.statusPill(t.status, en) + (t.status !== 'completed' ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-done-task="' + t.id + '">' + (en ? 'Complete' : 'إتمام') + '</button>' : '') + '</div></li>';
      }).join('') + '</ul>';
    } else if (ui.govTab === 'approvals') {
      var pendApps = st.applications.filter(function (a) { return a.stage === 'pending_decision'; });
      body = '<ul class="adm-det-checklist">' + pendApps.map(function (a) {
        return '<li><span>' + AW.esc(en ? a.company_name_en : a.company_name_ar) + '</span><a class="acc-btn acc-btn-primary acc-btn-sm" href="admin-companies-applications.html">' + (en ? 'Review' : 'مراجعة') + '</a></li>';
      }).join('') + '</ul>';
    } else if (ui.govTab === 'audit') {
      body = '<div class="adm-acc-feed-list">' + st.auditLog.map(function (a) {
        return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top"><span>' + AW.esc(en ? a.actor_en : a.actor_ar) + '</span><span>' + AW.esc(AW.formatDateTime(a.time_iso)) + '</span></div><strong>' + AW.esc(en ? a.action_en : a.action_ar) + '</strong></div>';
      }).join('') + '</div>';
    } else if (ui.govTab === 'reports') {
      body = '<p class="sls-card-desc" style="margin-bottom:0.85rem;">' + (en ? 'Export permission-aware Companies & Programs CSV report.' : 'تصدير تقرير الشركات والبرامج بصيغة CSV متوافقة مع العربية.') + '</p>' +
        '<button type="button" id="cmp-export-csv" class="acc-btn acc-btn-primary acc-btn-sm">' + (en ? 'Export Companies CSV' : 'تصدير تقرير الشركات CSV') + '</button>';
    } else {
      var expiredDocs = st.documents.filter(function (d) { return d.status !== 'valid'; });
      var gq = ui.govSearch || '';
      var hits = D.globalSearch ? D.globalSearch(gq) : [];
      body = '<div class="adm-acc-search-box" style="margin-bottom:0.85rem;">' +
          '<span class="adm-acc-search-icon" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg></span>' +
          '<input type="search" id="gov-global-search" class="adm-nl-input" value="' + AW.esc(gq) + '" placeholder="' + (en ? 'Global search across companies, applications, contracts, programs...' : 'بحث شامل في الشركات والطلبات والعقود والبرامج...') + '">' +
        '</div>' +
        (hits.length ? '<ul class="adm-det-checklist" style="margin-bottom:0.85rem;">' + hits.map(function (h) {
          return '<li><a class="adm-acc-link" href="' + h.href + '">' + AW.esc(en ? h.title_en : h.title_ar) + '</a>' + SH.statusPill(h.kind, en) + '</li>';
        }).join('') + '</ul>' : '') +
        '<div class="adm-det-kv-grid"><div class="adm-det-kv"><span>' + (en ? 'Data Completeness' : 'اكتمال بيانات الشركات') + '</span><strong>92%</strong></div><div class="adm-det-kv"><span>' + (en ? 'Expiring / Expired Docs' : 'مستندات منتهية أو قريبة الانتهاء') + '</span><strong>' + AW.formatNumber(expiredDocs.length) + '</strong></div></div>';
    }

    root.innerHTML =
      header(
        'الأداء والمخاطر والحوكمة والتقارير والبحث',
        'Performance, Risk, Cases, Governance, Reports & Data Quality',
        'إطار متكامل للرقابة، التقييم، إدارة المخاطر والشكاوى، الموافقات، التدقيق، التقارير، وجودة البيانات.',
        'Integrated quality scorecards, risk register, CAPA cases, central approvals, audit log, reports, and data quality.'
      ) +
      '<section class="sls-card">' +
        '<div class="adm-acc-tabs">' +
          tabs.map(function (t) { return '<button type="button" class="adm-acc-tab' + (ui.govTab === t.id ? ' is-active' : '') + '" data-gov-tab="' + t.id + '">' + AW.esc(en ? t.en : t.ar) + '</button>'; }).join('') +
        '</div>' +
        body +
      '</section>';

    root.querySelectorAll('[data-gov-tab]').forEach(function (b) { b.addEventListener('click', function () { ui.govTab = b.getAttribute('data-gov-tab'); renderGovernance(root); }); });
    root.querySelectorAll('[data-done-task]').forEach(function (b) { b.addEventListener('click', function () { D.completeTask(b.getAttribute('data-done-task')); AW.showToast(en ? 'Task completed.' : 'تم إتمام المهمة.'); renderGovernance(root); }); });
    var gsInp = document.getElementById('gov-global-search');
    if (gsInp) gsInp.addEventListener('input', function (e) { ui.govSearch = e.target.value; renderGovernance(root); });
    var expBtn = document.getElementById('cmp-export-csv');
    if (expBtn) expBtn.addEventListener('click', function () {
      var csv = '\uFEFFID,Name_AR,Name_EN,License,Quality,Status\n' + st.companies.map(function (c) {
        return [c.id, c.name_ar, c.name_en, c.license_no, c.quality_score, c.status].join(',');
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
    SH.renderHybridNav(route);
    if (route === 'admin-companies-applications.html') renderApplications(root);
    else if (route === 'admin-companies-portfolio.html') renderPortfolio(root);
    else if (route === 'admin-company-profile.html') renderProfile(root);
    else if (route === 'admin-companies-branches-docs.html') renderBranchesDocs(root);
    else if (route === 'admin-companies-contracts.html') renderContractsAgreements(root);
    else if (route === 'admin-companies-programs.html') renderProgramsTrips(root);
    else renderGovernance(root);
  }

  AW.init().then(function () {
    render();
    AW.onRefresh(render);
  }).catch(function () {});
})();
