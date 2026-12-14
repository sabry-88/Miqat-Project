/* ==========================================================================
   Miqat Admin Workspace — Page 3: Standalone Operational Modules Controller
   Handles: Command Center, Employees/Teams, Employee 360, Analytics/Rankings,
            Compensation/Targets, Workflows/Lifecycle, Governance/Audit
   ========================================================================== */
(function () {
  'use strict';

  // A percentage with no value behind it is a dash, never a zero.
  // A people screen whose read failed says so in one line. It does not paint
  // a table of prototype rows in its place.
  function salesGate(root, en) {
    var live = window.ADMIN_SALES_LIVE || 'unknown';
    if (live === 'ok') return false;
    if (root) {
      root.innerHTML = '<section class="sls-card"><p class="acc-page-subtitle" style="margin:0;">' +
        (live === 'failed'
          ? (en ? 'The data could not be read from the database. No figure is shown in its place.'
                : 'تعذّرت قراءة البيانات من قاعدة البيانات. لا يُعرض أي رقم بدلاً منها.')
          : (en ? 'Reading the data…' : 'جارٍ قراءة البيانات…')) +
      '</p></section>';
    }
    return true;
  }

  // What a refused people write says. The server's code is the truth.
  function salesFailure(code, en) {
    var AR = {
      NO_API: 'تعذّر الوصول إلى الخادم.',
      REQUEST_FAILED: 'رفض الخادم الطلب.',
      NOT_FOUND: 'لا يوجد سجل بهذا الرقم.',
      INVALID_PHONE: 'رقم الهاتف غير صحيح.',
      PHONE_EXISTS: 'رقم الهاتف مسجل لحساب آخر.',
      EMAIL_EXISTS: 'البريد الإلكتروني مسجل لحساب آخر.',
      INVALID_ROLE: 'الدور غير معروف.',
      WEAK_PASSWORD: 'كلمة المرور لا تحقق الحد الأدنى المطلوب.',
      NO_USER_FOR_EMPLOYEE: 'لا يوجد حساب مستخدم مرتبط بهذا الموظف.',
      USER_NOT_FOUND: 'لا يوجد مستخدم بهذا الرقم.',
      CUSTOMER_NOT_FOUND: 'لا يوجد عميل بهذا الرقم.',
      EMPLOYEE_NOT_FOUND: 'لا يوجد موظف مبيعات بهذا الرقم.',
      EMPLOYEE_REQUIRED: 'اختر الموظف الذي ينتقل إليه العميل.',
      ALREADY_OWNED: 'العميل مسجل بالفعل على هذا الموظف.'
    };
    var EN = {
      NO_API: 'the server was unreachable.',
      REQUEST_FAILED: 'the server refused the request.',
      NOT_FOUND: 'no record with that id.',
      INVALID_PHONE: 'the phone number is not valid.',
      PHONE_EXISTS: 'that phone number already belongs to an account.',
      EMAIL_EXISTS: 'that email already belongs to an account.',
      INVALID_ROLE: 'unknown role.',
      WEAK_PASSWORD: 'the password does not meet the minimum policy.',
      NO_USER_FOR_EMPLOYEE: 'this employee has no user account linked.',
      USER_NOT_FOUND: 'no user with that id.',
      CUSTOMER_NOT_FOUND: 'no customer with that id.',
      EMPLOYEE_NOT_FOUND: 'no sales employee with that id.',
      EMPLOYEE_REQUIRED: 'pick the employee the customer moves to.',
      ALREADY_OWNED: 'that employee already owns this customer.'
    };
    var map = en ? EN : AR;
    return map[code] || ((en ? 'refused (' : 'رُفض الطلب (') + (code || 'REQUEST_FAILED') + ')');
  }

  function pctCell(v) {
    if (v === null || v === undefined || v === '') return '\u2014';
    return window.AdminWorkspace.formatNumber(v) + '%';
  }

  var AW = window.AdminWorkspace;
  var D = window.AdminSalesData;
  var SH = window.AdminSalesShell;
  if (!AW || !D || !SH) return;

  var route = document.body.getAttribute('data-sls-route') || 'admin-sales-command.html';
  var localState = {
    empView: 'table',
    empSearch: '',
    empTab: 'directory',
    e360Tab: 'overview',
    compEmpA: 'EMP-SLS-02',
    compEmpB: 'EMP-SLS-01',
    rankMetric: 'sales_volume',
    cmdSeverity: 'all'
  };

  function headerCard(titleAr, titleEn, descAr, descEn, actionHtml) {
    var en = AW.isEn();
    return '<section class="sls-card adm-command-header">' +
      '<div class="adm-cmd-section adm-cmd-section-identity">' +
        '<div class="adm-cmd-identity">' +
          '<h1 class="adm-cmd-greeting">' + AW.esc(en ? titleEn : titleAr) + '</h1>' +
          '<p class="adm-cmd-datetime">' + AW.esc(en ? descEn : descAr) + '</p>' +
        '</div>' +
        '<div class="adm-cmd-status-group">' +
          (actionHtml || '') +
          '<a href="admin-sales-dashboard.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + (en ? '← Back to Sales Dashboard' : '→ لوحة المبيعات') + '</a>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  /* -------------------- 1. SALES COMMAND CENTER -------------------- */
  // The cases the command centre shows come from company_cases. Nothing on this
  // card is page data: an empty table shows an empty state, not a prototype list.
  var liveCmd = { loaded: false, loading: false, cases: [], assignees: [], error: null };
  function loadCommandCases(then) {
    if (liveCmd.loading) return;
    liveCmd.loading = true;
    var q = (localState.cmdSeverity && localState.cmdSeverity !== 'all') ? ('?severity=' + encodeURIComponent(localState.cmdSeverity)) : '';
    AW.apiFetch('/api/admin/sales-command/cases' + q, { method: 'GET' }).then(function (r) {
      liveCmd.cases = (r && r.cases) || [];
      liveCmd.assignees = (r && r.assignees) || [];
      liveCmd.error = null;
    }).catch(function () {
      liveCmd.cases = [];
      liveCmd.error = 'READ_FAILED';
    }).then(function () {
      liveCmd.loaded = true;
      liveCmd.loading = false;
      if (typeof then === 'function') then();
    });
  }

  function renderCommandCenter(root) {
    var en = AW.isEn();
    var cases = liveCmd.cases;
    if (!liveCmd.loaded && !liveCmd.loading) loadCommandCases(function () { render(); });

    root.innerHTML =
      headerCard(
        'مركز قيادة المبيعات والتدخلات الإدارية',
        'Sales Command Center & Admin Interventions',
        'متابعة الحالات الحرجة، التصعيدات، تأخر المتابعات، وتنفيذ قرارات الإدارة الموثقة في سجل التدقيق.',
        'Manage critical operational cases, escalations, overdue follow-ups, and auditable Admin interventions.'
      ) +
      '<section class="sls-card">' +
        '<div class="sls-card-head">' +
          '<div><h2 class="sls-card-title">' + (en ? 'Active Operational Cases' : 'الحالات التشغيلية المفتوحة') + '</h2></div>' +
          '<select id="cmd-sev-filter" class="acc-filter-select" style="width:auto;">' +
            '<option value="all"' + (localState.cmdSeverity === 'all' ? ' selected' : '') + '>' + (en ? 'All Severities' : 'كل مستويات الخطورة') + '</option>' +
            '<option value="high"' + (localState.cmdSeverity === 'high' ? ' selected' : '') + '>' + (en ? 'High' : 'عالي') + '</option>' +
            '<option value="medium"' + (localState.cmdSeverity === 'medium' ? ' selected' : '') + '>' + (en ? 'Medium' : 'متوسط') + '</option>' +
            '<option value="low"' + (localState.cmdSeverity === 'low' ? ' selected' : '') + '>' + (en ? 'Low' : 'منخفض') + '</option>' +
          '</select>' +
        '</div>' +
        '<div class="adm-acc-feed-list" style="max-height:none;">' +
          (!liveCmd.loaded
            ? '<p class="sls-card-desc" style="margin:0;">' + (en ? 'Reading open cases from the database…' : 'جارٍ قراءة الحالات المفتوحة من قاعدة البيانات…') + '</p>'
            : (liveCmd.error
              ? '<p class="sls-card-desc" style="margin:0;">' + (en ? 'The cases could not be read from the database. Reload to try again.' : 'تعذّرت قراءة الحالات من قاعدة البيانات. أعد تحميل الصفحة للمحاولة مرة أخرى.') + '</p>'
              : (cases.length
                ? cases.map(function (c) {
                    var sevPill = SH.statusPill(c.severity === 'high' ? 'critical' : (c.severity === 'medium' ? 'medium' : 'low'), en);
                    return '<div class="adm-acc-feed-item" data-case-row="' + AW.esc(c.id) + '">' +
                      '<div class="adm-acc-feed-top">' +
                        '<div class="adm-acc-row-actions">' + sevPill + SH.statusPill(c.status, en) + '</div>' +
                        '<span>' + AW.esc(String(c.opened_at || '').slice(0, 10)) + '</span>' +
                      '</div>' +
                      '<strong>' + AW.esc(en ? (c.title_en || c.title_ar) : c.title_ar) + '</strong>' +
                      '<p class="sls-card-desc">' + (en ? 'Company: ' : 'الشركة: ') + AW.esc(en ? (c.company_name_en || c.company_name_ar) : c.company_name_ar) + ' • ' + AW.esc(c.kind || '') +
                        ' • ' + (en ? 'Owner: ' : 'المسؤول: ') + (c.assigned_to_user_id ? AW.esc(en ? (c.assignee_name_en || c.assignee_name) : c.assignee_name) : (en ? 'unassigned' : 'غير مُسند')) + '</p>' +
                      '<div class="adm-acc-row-actions" style="margin-top:0.4rem;">' +
                        '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-case-resolve="' + AW.esc(c.id) + '">' + (en ? 'Mark Resolved' : 'اعتماد الحل') + '</button>' +
                        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-case-escalate="' + AW.esc(c.id) + '">' + (en ? 'Escalate' : 'تصعيد') + '</button>' +
                        '<select class="acc-filter-select" style="width:auto;" data-case-assign="' + AW.esc(c.id) + '">' +
                          '<option value="">' + (en ? 'Reassign to...' : 'إعادة إسناد إلى...') + '</option>' +
                          liveCmd.assignees.map(function (u) {
                            return '<option value="' + AW.esc(u.id) + '"' + (u.id === c.assigned_to_user_id ? ' selected' : '') + '>' + AW.esc(en ? (u.name_en || u.name) : u.name) + '</option>';
                          }).join('') +
                        '</select>' +
                      '</div>' +
                    '</div>';
                  }).join('')
                : '<p class="sls-card-desc" style="margin:0;">' + (en ? 'No open cases. The company_cases table has nothing in the open or in-progress state.' : 'لا توجد حالات مفتوحة. جدول company_cases لا يحتوي على أي صف مفتوح أو قيد التنفيذ.') + '</p>'))) +
        '</div>' +
      '</section>';

    var sev = document.getElementById('cmd-sev-filter');
    if (sev) sev.addEventListener('change', function () { localState.cmdSeverity = sev.value; liveCmd.loaded = false; render(); });
    root.querySelectorAll('[data-case-escalate]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        btn.disabled = true;
        AW.apiFetch('/api/admin/company-cases/' + encodeURIComponent(btn.getAttribute('data-case-escalate')) + '/escalate',
          { method: 'POST', body: JSON.stringify({ note: en ? 'Escalated from Command Center' : 'تصعيد من مركز القيادة' }) })
          .then(function () {
            AW.showToast(en ? 'Case escalated to high severity and audited.' : 'تم تصعيد الحالة إلى خطورة عالية وتوثيقها.');
            liveCmd.loaded = false;
            render();
          })
          .catch(function () {
            btn.disabled = false;
            AW.showToast(en ? 'The case could not be escalated.' : 'تعذّر تصعيد الحالة.');
          });
      });
    });
    root.querySelectorAll('[data-case-assign]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        if (!sel.value) return;
        sel.disabled = true;
        AW.apiFetch('/api/admin/company-cases/' + encodeURIComponent(sel.getAttribute('data-case-assign')) + '/assign',
          { method: 'POST', body: JSON.stringify({ user_id: sel.value, note: en ? 'Reassigned from Command Center' : 'إعادة إسناد من مركز القيادة' }) })
          .then(function () {
            AW.showToast(en ? 'Case reassigned and audited.' : 'تمت إعادة الإسناد وتوثيقه.');
            liveCmd.loaded = false;
            render();
          })
          .catch(function () {
            sel.disabled = false;
            AW.showToast(en ? 'The case could not be reassigned.' : 'تعذّرت إعادة إسناد الحالة.');
          });
      });
    });
    root.querySelectorAll('[data-case-resolve]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        btn.disabled = true;
        AW.apiFetch('/api/admin/company-cases/' + encodeURIComponent(btn.getAttribute('data-case-resolve')) + '/status',
          { method: 'POST', body: JSON.stringify({ status: 'resolved', note: en ? 'Resolved from Command Center' : 'اعتماد الحل من مركز القيادة' }) })
          .then(function () {
            AW.showToast(en ? 'Case resolved and audited.' : 'تم اعتماد الحل وتوثيقه في سجل التدقيق.');
            liveCmd.loaded = false;
            render();
          })
          .catch(function () {
            btn.disabled = false;
            AW.showToast(en ? 'The case could not be updated.' : 'تعذّر تحديث الحالة.');
          });
      });
    });
  }

  /* -------------------- 2. EMPLOYEE MANAGEMENT -------------------- */
  function renderEmployeesPage(root) {
    var en = AW.isEn();
    if (salesGate(root, en)) return;
    var emps = D.getEmployees();
    var teams = D.getTeams();
    var filtered = emps.filter(function (e) {
      if (!localState.empSearch.trim()) return true;
      var q = localState.empSearch.trim().toLowerCase();
      return [e.id, e.name_ar, e.name_en, e.username, e.title_ar, e.title_en].join(' ').toLowerCase().indexOf(q) !== -1;
    });

    root.innerHTML =
      headerCard(
        'إدارة موظفي المبيعات والفرق والصلاحيات',
        'Sales Employees, Teams, Accounts & Permissions',
        'دليل الموظفين، الحسابات الفردية المستقلة، الفرق (فريق واحد لكل موظف)، الصلاحيات التفصيلية، والحضور والورديات.',
        'Directory, independent employee accounts, single-team assignments, granular permissions, and attendance.'
      ) +
      '<section class="sls-card">' +
        '<div class="adm-acc-tabs">' +
          [
            { id: 'directory', ar: 'دليل الموظفين', en: 'Directory' },
            { id: 'teams', ar: 'الفرق والقادة', en: 'Teams' },
            { id: 'accounts', ar: 'الحسابات والأمان', en: 'Accounts & Security' },
            { id: 'permissions', ar: 'مصفوفة الصلاحيات', en: 'Permissions Matrix' },
            { id: 'attendance', ar: 'الحضور والورديات', en: 'Attendance & Shifts' }
          ].map(function (t) {
            return '<button type="button" class="adm-acc-tab' + (localState.empTab === t.id ? ' is-active' : '') + '" data-emp-tab="' + t.id + '">' + AW.esc(en ? t.en : t.ar) + '</button>';
          }).join('') +
        '</div>' +
        '<div id="emp-mgmt-body"></div>' +
      '</section>';

    var body = document.getElementById('emp-mgmt-body');
    if (localState.empTab === 'directory') {
      body.innerHTML =
        '<div class="adm-acc-row-actions" style="margin-bottom:0.85rem;justify-content:space-between;">' +
          '<input type="search" id="emp-dir-search" class="adm-nl-input" style="max-width:360px;" value="' + AW.esc(localState.empSearch) + '" placeholder="' + (en ? 'Search employees...' : 'ابحث في الموظفين...') + '">' +
          '<div class="adm-acc-row-actions">' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="emp-toggle-view">' + (localState.empView === 'table' ? (en ? 'Cards View' : 'عرض البطاقات') : (en ? 'Table View' : 'عرض الجدول')) + '</button>' +
            '<a href="admin-sales-onboarding.html" class="acc-btn acc-btn-primary acc-btn-sm">' + (en ? '+ Create Sales Employee' : '+ إضافة موظف مبيعات') + '</a>' +
          '</div>' +
        '</div>' +
        (localState.empView === 'table' ? (
          '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr><th>' + (en ? 'Employee' : 'الموظف') + '</th><th>' + (en ? 'Username' : 'الحساب') + '</th><th>' + (en ? 'Team' : 'الفريق') + '</th><th>' + (en ? 'Status' : 'الحالة') + '</th><th>' + (en ? 'Target %' : 'الهدف %') + '</th><th>360</th></tr></thead><tbody>' +
            filtered.map(function (e) {
              var tm = D.getTeam(e.team_id);
              return '<tr><td><strong>' + AW.esc(en ? e.name_en : e.name_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc(e.id) + '</div></td><td>' + AW.esc(e.username) + '</td><td>' + AW.esc(tm ? (en ? tm.name_en : tm.name_ar) : '—') + '</td><td>' + SH.statusPill(e.status, en) + '</td><td class="adm-acc-num">' + AW.formatNumber(e.target_pct) + '%</td><td><div class="adm-acc-row-actions"><a class="acc-btn acc-btn-secondary acc-btn-sm" href="admin-sales-employee-360.html?id=' + e.id + '">' + (en ? 'Open 360' : 'ملف ٣٦٠') + '</a><a class="acc-btn acc-btn-secondary acc-btn-sm" href="admin-sales-customers.html?emp=' + e.id + '">' + (en ? 'Customers' : 'العملاء') + '</a></div></td></tr>';
            }).join('') +
          '</tbody></table></div>'
        ) : (
          '<div class="adm-acc-emp-grid">' +
            filtered.map(function (e) {
              return '<article class="adm-acc-emp-card"><div class="adm-acc-emp-head"><div><h3 class="adm-acc-emp-name">' + AW.esc(en ? e.name_en : e.name_ar) + '</h3><p class="adm-acc-emp-role">' + AW.esc(en ? e.title_en : e.title_ar) + '</p></div>' + SH.statusPill(e.status, en) + '</div><div class="adm-acc-emp-foot"><span>' + AW.esc(e.username) + '</span><a class="acc-btn acc-btn-primary acc-btn-sm" href="admin-sales-employee-360.html?id=' + e.id + '">' + (en ? 'Open 360' : 'ملف ٣٦٠') + '</a></div></article>';
            }).join('') +
          '</div>'
        )) +
        '<form id="emp-create-form" class="adm-acc-filters-body" style="margin-top:1rem;display:none;">' +
          '<strong>' + (en ? 'Create Independent Sales Employee Account' : 'إنشاء حساب موظف مبيعات مستقل') + '</strong>' +
          '<div class="adm-acc-form-grid">' +
            '<input type="text" id="new-emp-name" class="adm-nl-input" required placeholder="' + (en ? 'Full Name' : 'الاسم الكامل') + '">' +
            '<input type="text" id="new-emp-user" class="adm-nl-input" required placeholder="' + (en ? 'Username (e.g. sls_tariq)' : 'اسم المستخدم (مثال: sls_tariq)') + '">' +
            '<select id="new-emp-team" class="acc-filter-select">' + teams.map(function (t) { return '<option value="' + t.id + '">' + AW.esc(en ? t.name_en : t.name_ar) + '</option>'; }).join('') + '</select>' +
            '<input type="number" id="new-emp-target" class="adm-nl-input" value="400000" min="50000" step="10000">' +
          '</div>' +
          '<div class="adm-acc-row-actions"><button type="submit" class="acc-btn acc-btn-primary acc-btn-sm">' + (en ? 'Create Account' : 'إنشاء وتفعيل') + '</button></div>' +
        '</form>';

      var ds = document.getElementById('emp-dir-search');
      if (ds) ds.addEventListener('input', function () { localState.empSearch = ds.value; renderEmployeesPage(root); });
      var tv = document.getElementById('emp-toggle-view');
      if (tv) tv.addEventListener('click', function () { localState.empView = localState.empView === 'table' ? 'cards' : 'table'; renderEmployeesPage(root); });
      var ab = document.getElementById('emp-add-btn');
      var cf = document.getElementById('emp-create-form');
      if (ab && cf) ab.addEventListener('click', function () { cf.style.display = cf.style.display === 'none' ? 'flex' : 'none'; });
      // This form carried no phone and no first password, and the users route
      // needs both. It now sends the admin to the wizard that asks for them.
      if (cf) cf.addEventListener('submit', function (ev) {
        ev.preventDefault();
        window.location.href = 'admin-sales-onboarding.html';
      });
    } else if (localState.empTab === 'teams') {
      body.innerHTML = '<div class="adm-sls-3col">' + teams.map(function (t) {
        var members = emps.filter(function (e) { return e.team_id === t.id; });
        var leader = D.getEmployee(t.leader_id);
        var pct = Math.round((t.achieved / t.monthly_target) * 100);
        return '<div class="adm-acc-chart-card"><h3 class="adm-acc-chart-title">' + AW.esc(en ? t.name_en : t.name_ar) + '</h3>' +
          '<p class="sls-card-desc">' + (en ? 'Leader: ' : 'القائد: ') + AW.esc(leader ? (en ? leader.name_en : leader.name_ar) : '—') + ' • ' + AW.formatNumber(members.length) + (en ? ' members' : ' أعضاء') + '</p>' +
          '<div class="adm-acc-bar-meta"><span>' + AW.formatNumber(t.achieved) + ' / ' + AW.formatNumber(t.monthly_target) + '</span><span>' + AW.formatNumber(pct) + '%</span></div>' +
          '<div class="adm-acc-bar-track"><div class="adm-acc-bar-fill" style="width:' + pct + '%"></div></div>' +
        '</div>';
      }).join('') + '</div>';
    } else if (localState.empTab === 'accounts') {
      body.innerHTML = '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr><th>' + (en ? 'Employee' : 'الموظف') + '</th><th>' + (en ? 'Username' : 'اسم المستخدم') + '</th><th>MFA</th><th>' + (en ? 'Account' : 'حالة الحساب') + '</th><th>' + (en ? 'Action' : 'إجراء') + '</th></tr></thead><tbody>' +
        emps.map(function (e) {
          return '<tr><td>' + AW.esc(en ? e.name_en : e.name_ar) + '</td><td><code>' + AW.esc(e.username) + '</code></td><td>' + (e.mfa_enabled ? (en ? 'Enabled' : 'مفعّل') : (en ? 'Pending' : 'غير مفعّل')) + '</td><td>' + SH.statusPill(e.account_status, en) + '</td><td><button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-lock-emp="' + e.id + '">' + (e.account_status === 'active' ? (en ? 'Lock Account' : 'تقييد الحساب') : (en ? 'Unlock Account' : 'فك التقييد')) + '</button></td></tr>';
        }).join('') + '</tbody></table></div>';
      body.querySelectorAll('[data-lock-emp]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (btn.disabled) return;
          btn.disabled = true;
          D.toggleAccountLock(btn.getAttribute('data-lock-emp')).then(function (res) {
            if (res && res.ok) AW.showToast(en ? 'Account security state updated.' : 'تم تحديث حالة أمان الحساب.');
            else AW.showToast((en ? 'Not changed: ' : 'لم تتغير الحالة: ') + salesFailure(res && res.error, en));
            renderEmployeesPage(root);
          });
        });
      });
    } else if (localState.empTab === 'permissions') {
      var permKeys = [
        { k: 'customer_pii', ar: 'بيانات العملاء', en: 'Customer PII' },
        { k: 'export_reports', ar: 'تصدير التقارير', en: 'Export Reports' },
        { k: 'edit_deals', ar: 'تعديل الصفقات', en: 'Edit Deals' },
        { k: 'sensitive_finance', ar: 'البيانات المالية الحساسة', en: 'Sensitive Finance' },
        { k: 'bulk_reassign', ar: 'إعادة الإسناد الجماعي', en: 'Bulk Reassign' }
      ];
      body.innerHTML = '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr><th>' + (en ? 'Employee' : 'الموظف') + '</th>' +
        permKeys.map(function (p) { return '<th>' + AW.esc(en ? p.en : p.ar) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        emps.map(function (e) {
          return '<tr><td>' + AW.esc(en ? e.name_en : e.name_ar) + '</td>' + permKeys.map(function (p) {
            return '<td><input type="checkbox" disabled data-perm-emp="' + e.id + '" data-perm-key="' + p.k + '"' + (e.permissions[p.k] ? ' checked' : '') + '></td>';
          }).join('') + '</tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="acc-page-subtitle" style="margin:0.6rem 0 0;">' +
          (en ? 'Per-employee permissions are not stored: the schema keeps permissions on the role, not on the employee, so these toggles are read-only.'
                : 'صلاحيات الموظف الفردية غير محفوظة: قاعدة البيانات تخزّن الصلاحيات على الدور لا على الموظف، ولذلك هذه المفاتيح للعرض فقط.') +
        '</p>';
    } else {
      body.innerHTML = '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr><th>' + (en ? 'Employee' : 'الموظف') + '</th><th>' + (en ? 'Shift' : 'الوردية') + '</th><th>' + (en ? 'Check-in' : 'الحضور') + '</th><th>' + (en ? 'Worked / Break' : 'العمل / الاستراحة') + '</th><th>' + (en ? 'Commitment' : 'الالتزام') + '</th></tr></thead><tbody>' +
        emps.map(function (e) {
          return '<tr><td>' + AW.esc(en ? e.name_en : e.name_ar) + '</td><td>' + AW.esc(e.shift_window) + '</td><td>' + AW.esc(e.checkin_time) + '</td><td class="adm-acc-num">' + AW.formatNumber(e.worked_min) + 'm / ' + AW.formatNumber(e.break_min) + 'm</td><td class="adm-acc-num">' + AW.formatNumber(e.attendance_pct) + '%</td></tr>';
        }).join('') + '</tbody></table></div>';
    }

    root.querySelectorAll('[data-emp-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () { localState.empTab = btn.getAttribute('data-emp-tab'); renderEmployeesPage(root); });
    });
  }

  /* -------------------- 3. STANDALONE EMPLOYEE 360 -------------------- */
  function renderEmployee360(root) {
    var en = AW.isEn();
    var params = new URLSearchParams(window.location.search);
    var emp = D.getEmployee(params.get('id')) || D.getEmployees()[0];
    // With no sales employee on file there is nothing to show. This used to
    // throw on emp.team_id and leave the page blank, which is worse than saying
    // plainly that nobody is recorded.
    if (!emp) {
      root.innerHTML = headerCard(
        'ملف الموظف ٣٦٠',
        'Employee 360',
        'مفيش موظف مبيعات مسجل، فمفيش ملف يتعرض.',
        'No sales employee is recorded, so there is no record to show.',
        '<a href="admin-sales-employees.html" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Open the employees list' : 'افتح قائمة الموظفين') + '</a>'
      ) + '<section class="sls-card"><p class="sls-card-desc">' + AW.esc(en
        ? 'The sales employees table returned no rows. Create an employee and this page will show their record.'
        : 'جدول موظفي المبيعات رجّع صفر صفوف. أضف موظفاً والصفحة هتعرض ملفه.') + '</p></section>';
      return;
    }
    var team = D.getTeam(emp.team_id);

    var sections = [
      { id: 'overview', ar: '١. البيانات الشخصية والمهنية', en: '1. Personal & Career' },
      { id: 'performance', ar: '٢. الأداء والنشاط والجودة', en: '2. Performance & Quality' },
      { id: 'finance', ar: '٣. الأهداف والعمولات (مقيد)', en: '3. Targets & Commissions' },
      { id: 'attendance', ar: '٤. الحضور والورديات', en: '4. Attendance & Shifts' },
      { id: 'docs', ar: '٥. المستندات والتقييم والتطوير', en: '5. Docs, Eval & Dev Plan' },
      { id: 'security', ar: '٦. الحساب والأمان والصلاحيات', en: '6. Security & Permissions' },
      { id: 'notes', ar: '٧. الملاحظات والتحكم الإداري', en: '7. Notes & Admin Controls' }
    ];

    var secBody = '';
    if (localState.e360Tab === 'overview') {
      secBody = '<div class="adm-det-kv-grid">' +
        '<div class="adm-det-kv"><span>' + (en ? 'Full Name' : 'الاسم') + '</span><strong>' + AW.esc(en ? emp.name_en : emp.name_ar) + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Title / Grade' : 'المسمى / الدرجة') + '</span><strong>' + AW.esc(en ? emp.title_en : emp.title_ar) + ' (' + AW.esc(emp.grade) + ')</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Team & Manager' : 'الفريق والمدير') + '</span><strong>' + AW.esc(team ? (en ? team.name_en : team.name_ar) : '—') + ' • ' + AW.esc(en ? emp.manager_en : emp.manager_ar) + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Phone / Email' : 'الهاتف / البريد') + '</span><strong>' + AW.esc(emp.phone + ' • ' + emp.email) + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Education' : 'التعليم') + '</span><strong>' + AW.esc(en ? emp.education_en : emp.education_ar) + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Skills' : 'المهارات') + '</span><strong>' + AW.esc(emp.skills.join(' • ')) + '</strong></div>' +
      '</div>';
    } else if (localState.e360Tab === 'performance') {
      secBody = '<div class="adm-det-kv-grid">' +
        '<div class="adm-det-kv"><span>' + (en ? 'Assigned Customers' : 'العملاء المسندون') + '</span><strong>' + AW.formatNumber(emp.assigned_customers) + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Bookings / Contracts' : 'الحجوزات / العقود') + '</span><strong>' + AW.formatNumber(emp.bookings) + ' / ' + AW.formatNumber(emp.contracts) + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Conversion Rate' : 'معدل التحويل') + '</span><strong>' + AW.formatNumber(emp.conversion_pct) + '%</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Productivity / Quality' : 'الإنتاجية / الجودة') + '</span><strong>' + AW.formatNumber(emp.productivity_score) + '% / ' + AW.formatNumber(emp.quality_score) + '%</strong></div>' +
      '</div><div class="adm-acc-emp-task" style="margin-top:0.85rem;">' + AW.esc(en ? emp.last_action_en : emp.last_action_ar) + '</div>';
    } else if (localState.e360Tab === 'finance') {
      secBody = '<div class="adm-det-kv-grid">' +
        '<div class="adm-det-kv"><span>' + (en ? 'Monthly Sales Volume (Sim)' : 'حجم المبيعات الشهري') + '</span><strong>' + AW.formatNumber(emp.sales_volume) + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Monthly Target' : 'الهدف الشهري') + '</span><strong>' + AW.formatNumber(emp.monthly_target) + ' (' + AW.formatNumber(emp.target_pct) + '%)</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Commission Earned (Restricted)' : 'العمولة المستحقة (مقيد)') + '</span><strong>' + AW.formatNumber(emp.commission_earned) + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Sensitive Finance Access' : 'صلاحية المالية الحساسة') + '</span><strong>' + (emp.permissions.sensitive_finance ? (en ? 'Granted' : 'ممنوحة') : (en ? 'Restricted' : 'مقيدة')) + '</strong></div>' +
      '</div>';
    } else if (localState.e360Tab === 'attendance') {
      secBody = '<div class="adm-det-kv-grid">' +
        '<div class="adm-det-kv"><span>' + (en ? 'Shift Window' : 'نافذة الوردية') + '</span><strong>' + AW.esc(emp.shift_window) + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Check-in Time' : 'تسجيل الدخول') + '</span><strong>' + AW.esc(emp.checkin_time) + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Worked / Break Minutes' : 'دقائق العمل / الاستراحة') + '</span><strong>' + AW.formatNumber(emp.worked_min) + ' / ' + AW.formatNumber(emp.break_min) + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Attendance Compliance' : 'نسبة الالتزام') + '</span><strong>' + AW.formatNumber(emp.attendance_pct) + '%</strong></div>' +
      '</div>';
    } else if (localState.e360Tab === 'docs') {
      secBody = '<ul class="adm-det-checklist">' + emp.docs.map(function (d) {
        return '<li><span>' + AW.esc(en ? d.name_en : d.name_ar) + ' (' + AW.esc(d.expires) + ')</span>' + SH.statusPill(d.status, en) + '</li>';
      }).join('') + '</ul>' +
      (function () {
        var score = (liveEval.scores || {})[emp.id];
        var plans = (liveEval.plans || []).filter(function (p) { return p.user_id === emp.id; });
        var plan = plans[0] || null;
        return '<div class="adm-det-kv-grid" style="margin-top:0.85rem;">' +
          '<div class="adm-det-kv"><span>' + (en ? 'Latest evaluation score' : 'آخر نتيجة تقييم') + '</span><strong>' +
            AW.esc(score ? AW.formatNumber(score.score_pct) + '%' : (en ? 'not recorded' : 'غير مسجلة')) + '</strong></div>' +
          '<div class="adm-det-kv"><span>' + (en ? 'Evaluation period ends' : 'نهاية فترة التقييم') + '</span><strong>' +
            AW.esc(score && score.period_end ? AW.formatDate(score.period_end) : '—') + '</strong></div>' +
          '<div class="adm-det-kv"><span>' + (en ? 'Warnings' : 'الإنذارات والمخالفات') + '</span><strong>' +
            AW.esc(en ? 'nothing records it' : 'مفيش حاجة بتسجّلها') + '</strong></div>' +
        '</div>' +
        '<div class="adm-acc-emp-task" style="margin-top:0.85rem;">' +
          (plan
            ? AW.esc((en ? plan.title_en : plan.title_ar) + ' • ' + plan.status + (plan.target_date ? ' • ' + AW.formatDate(plan.target_date) : ''))
            : AW.esc(en ? 'No development plan on record.' : 'مفيش خطة تطوير مسجلة.')) +
        '</div>' +
        (plans.length > 1 ? '<ul class="adm-det-checklist" style="margin-top:0.5rem;">' + plans.slice(1).map(function (pl) {
          return '<li><span>' + AW.esc(en ? pl.title_en : pl.title_ar) + '</span>' + SH.statusPill(pl.status, en) + '</li>';
        }).join('') + '</ul>' : '');
      })();
    } else if (localState.e360Tab === 'security') {
      secBody = '<div class="adm-det-kv-grid">' +
        '<div class="adm-det-kv"><span>' + (en ? 'Independent Username' : 'اسم المستخدم المستقل') + '</span><strong>' + AW.esc(emp.username) + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Account Status' : 'حالة الحساب') + '</span><strong>' + AW.esc(emp.account_status) + '</strong></div>' +
      '</div><div class="adm-acc-row-actions" style="margin-top:0.85rem;"><button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="e360-lock-btn">' + (emp.account_status === 'active' ? (en ? 'Temporary Lock' : 'تقييد مؤقت') : (en ? 'Reactivate Account' : 'إعادة تفعيل الحساب')) + '</button></div>';
    } else {
      secBody = '<div class="adm-acc-form-row"><label class="adm-acc-label" for="e360-note-box">' + (en ? 'Admin Private / Shared Note' : 'ملاحظات الإدارة على الموظف') + '</label>' +
        '<textarea id="e360-note-box" class="adm-nl-input adm-acc-textarea" rows="4">' + AW.esc(en ? emp.notes_en : emp.notes_ar) + '</textarea></div>' +
        '<div class="adm-acc-row-actions" style="margin-top:0.75rem;"><button type="button" id="e360-save-note" class="acc-btn acc-btn-primary acc-btn-sm">' + (en ? 'Save Note' : 'حفظ الملاحظة') + '</button></div>';
    }

    root.innerHTML =
      headerCard(
        'ملف الموظف ٣٦٠ — ' + emp.name_ar,
        'Employee 360 — ' + emp.name_en,
        emp.title_ar + ' • ' + emp.id + ' • ' + emp.username,
        emp.title_en + ' • ' + emp.id + ' • ' + emp.username,
        SH.statusPill(emp.status, en)
      ) +
      '<div class="adm-sls-emp360-layout">' +
        '<aside class="adm-sls-emp360-nav" aria-label="Employee 360 Sections">' +
          sections.map(function (s) {
            return '<button type="button" class="' + (localState.e360Tab === s.id ? 'is-active' : '') + '" data-e360-tab="' + s.id + '">' + AW.esc(en ? s.en : s.ar) + '</button>';
          }).join('') +
        '</aside>' +
        '<section class="sls-card">' + secBody + '</section>' +
      '</div>';

    root.querySelectorAll('[data-e360-tab]').forEach(function (b) {
      b.addEventListener('click', function () { localState.e360Tab = b.getAttribute('data-e360-tab'); renderEmployee360(root); });
    });
    var lb = document.getElementById('e360-lock-btn');
    if (lb) lb.addEventListener('click', function () { D.toggleAccountLock(emp.id); AW.showToast(en ? 'Account status updated.' : 'تم تحديث حالة الحساب.'); renderEmployee360(root); });
    var sn = document.getElementById('e360-save-note');
    if (sn) sn.addEventListener('click', function () {
      var val = document.getElementById('e360-note-box').value;
      emp.notes_ar = val; emp.notes_en = val;
      D.addAudit(emp.id, 'تحديث ملاحظة ملف الموظف ٣٦٠', 'Updated Employee 360 note', val);
      AW.showToast(en ? 'Note saved to audit trail.' : 'تم حفظ الملاحظة وتوثيقها.');
    });
  }

  /* -------------------- 4. ANALYTICS, COMPARISONS & RANKINGS -------------------- */
  function renderAnalyticsPage(root) {
    var en = AW.isEn();
    var emps = D.getEmployees().filter(function (e) { return e.employment_status !== 'suspended'; });
    var empA = D.getEmployee(localState.compEmpA) || emps[0] || null;
    // With one employee in the database there is no second person to compare
    // against. The page used to throw here and render nothing at all.
    var empB = D.getEmployee(localState.compEmpB) || emps[1] || empA;
    if (!empA) {
      root.innerHTML = headerCard(
        'تحليلات أداء المبيعات والمقارنات والتصنيفات',
        'Sales Performance Analytics, Comparisons & Rankings',
        'لا يوجد موظف مبيعات في قاعدة البيانات بعد، فلا يوجد ما يُقارن.',
        'There is no sales employee in the database yet, so there is nothing to compare.'
      ) + '<section class="sls-card"><h2 class="sls-card-title">' + AW.esc(en ? 'No sales employee in the database yet' : 'لا يوجد موظف مبيعات في قاعدة البيانات بعد') + '</h2></section>';
      return;
    }
    // A metric the database has no value for is not a zero: it sorts last and
    // shows a dash, so the ranking never invents a number, and a metric no
    // employee has is not offered in the picker at all.
    var numOf = function (v) {
      if (v === null || v === undefined || v === '' || v === '—') return null;
      var n = Number(v);
      return isNaN(n) ? null : n;
    };
    var st0 = (D && typeof D.getState === 'function') ? D.getState() : null;
    var rankIsLive = !!(st0 && st0.live && st0.live.employees);
    var rankMetrics = [
      { key: 'sales_volume', ar: 'حجم المبيعات', en: 'Sales Volume' },
      { key: 'conversion_pct', ar: 'معدل التحويل %', en: 'Conversion %' },
      { key: 'target_pct', ar: 'تحقيق الهدف %', en: 'Target Achievement %' },
      { key: 'quality_score', ar: 'جودة التواصل', en: 'Communication Quality' }
    ].filter(function (m) { return emps.some(function (e) { return numOf(e[m.key]) !== null; }); });
    if (!rankMetrics.some(function (m) { return m.key === localState.rankMetric; })) {
      localState.rankMetric = rankMetrics.length ? rankMetrics[0].key : 'sales_volume';
    }
    var ranked = emps.slice().sort(function (a, b) {
      var av = numOf(a[localState.rankMetric]), bv = numOf(b[localState.rankMetric]);
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      return bv - av;
    });

    root.innerHTML =
      headerCard(
        'تحليلات أداء المبيعات والمقارنات والتصنيفات',
        'Sales Performance Analytics, Comparisons & Rankings',
        'مقارنة موظف بموظف، الفريق بالفريق، وتصنيفات شفافة تعرض المعيار والفترة وحجم العينة.',
        'Employee-vs-employee comparisons, team benchmarks, and transparent rankings with metric, period, and sample size.'
      ) +
      '<div class="adm-sls-2col">' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Employee vs Employee Comparison' : 'مقارنة موظف بموظف') + '</h2></div></div>' +
          '<div class="adm-acc-form-grid" style="margin-bottom:0.85rem;">' +
            '<select id="cmp-emp-a" class="acc-filter-select">' + emps.map(function (e) { return '<option value="' + e.id + '"' + (e.id === empA.id ? ' selected' : '') + '>' + AW.esc(en ? e.name_en : e.name_ar) + '</option>'; }).join('') + '</select>' +
            '<select id="cmp-emp-b" class="acc-filter-select">' + emps.map(function (e) { return '<option value="' + e.id + '"' + (e.id === empB.id ? ' selected' : '') + '>' + AW.esc(en ? e.name_en : e.name_ar) + '</option>'; }).join('') + '</select>' +
          '</div>' +
          '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr><th>' + (en ? 'Metric' : 'المعيار') + '</th><th>' + AW.esc(en ? empA.name_en : empA.name_ar) + '</th><th>' + AW.esc(en ? empB.name_en : empB.name_ar) + '</th></tr></thead><tbody>' +
            [
              { ar: 'حجم المبيعات', en: 'Sales Volume', a: AW.formatNumber(empA.sales_volume), b: AW.formatNumber(empB.sales_volume), ra: numOf(empA.sales_volume), rb: numOf(empB.sales_volume) },
              { ar: 'الحجوزات', en: 'Bookings', a: AW.formatNumber(empA.bookings), b: AW.formatNumber(empB.bookings), ra: numOf(empA.bookings), rb: numOf(empB.bookings) },
              { ar: 'التحويل %', en: 'Conversion %', a: pctCell(empA.conversion_pct), b: pctCell(empB.conversion_pct), ra: numOf(empA.conversion_pct), rb: numOf(empB.conversion_pct) },
              { ar: 'تحقيق الهدف %', en: 'Target %', a: pctCell(empA.target_pct), b: pctCell(empB.target_pct), ra: numOf(empA.target_pct), rb: numOf(empB.target_pct) },
              { ar: 'جودة التواصل', en: 'Quality Score', a: pctCell(empA.quality_score), b: pctCell(empB.quality_score), ra: numOf(empA.quality_score), rb: numOf(empB.quality_score) }
            ].filter(function (r) { return r.ra !== null || r.rb !== null; })
             .map(function (r) { return '<tr><td>' + AW.esc(en ? r.en : r.ar) + '</td><td class="adm-acc-num">' + r.a + '</td><td class="adm-acc-num">' + r.b + '</td></tr>'; }).join('') +
          '</tbody></table></div>' +
        '</section>' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Rankings (n = ' + emps.length + ')' : 'التصنيفات (العينة: ' + AW.formatNumber(emps.length) + ')') + '</h2>' +
            '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(en
              ? (rankIsLive ? 'Period: everything recorded in the database.' : 'Period: November 2026 (prototype data).')
              : (rankIsLive ? 'الفترة: كل ما سُجّل في قاعدة البيانات.' : 'الفترة: نوفمبر ٢٠٢٦ (بيانات تجريبية).')) + '</div></div>' +
            '<select id="rank-metric-sel" class="acc-filter-select" style="width:auto;">' +
              rankMetrics.map(function (m) {
                return '<option value="' + m.key + '"' + (localState.rankMetric === m.key ? ' selected' : '') + '>' + AW.esc(en ? m.en : m.ar) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<ul class="adm-det-checklist">' +
            ranked.map(function (e, i) {
              return '<li><span><strong>#' + AW.formatNumber(i + 1) + '</strong> <a class="adm-acc-link" href="admin-sales-employee-360.html?id=' + e.id + '">' + AW.esc(en ? e.name_en : e.name_ar) + '</a></span><span class="status-pill status-pill-navy">' + AW.formatNumber(e[localState.rankMetric]) + '</span></li>';
            }).join('') +
          '</ul>' +
        '</section>' +
      '</div>';

    document.getElementById('cmp-emp-a').addEventListener('change', function (ev) { localState.compEmpA = ev.target.value; renderAnalyticsPage(root); });
    document.getElementById('cmp-emp-b').addEventListener('change', function (ev) { localState.compEmpB = ev.target.value; renderAnalyticsPage(root); });
    document.getElementById('rank-metric-sel').addEventListener('change', function (ev) { localState.rankMetric = ev.target.value; renderAnalyticsPage(root); });
  }

  /* -------------------- 5. TARGETS, COMMISSIONS & INCENTIVES -------------------- */
  function renderCompensationPage(root) {
    var en = AW.isEn();
    var emps = D.getEmployees();
    var comms = D.getCommissions();
    var st = D.getState();

    root.innerHTML =
      headerCard(
        'الأهداف والعمولات والتقييمات والحوافز',
        'Targets, Commissions Engine, Evaluations & Incentives',
        'تعديل الأهداف مع سجل التغييرات، دورة حياة العمولة الكاملة، أوزان التقييم، ولوحة الحوافز والمنافسات.',
        'Target adjustments with audit trail, 6-stage commission lifecycle, evaluation weights, and incentive leaderboards.'
      ) +
      '<section class="sls-card" id="sales-targets-card">' +
        '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Active Monthly Targets (Editable with Audit History)' : 'الأهداف الشهرية النشطة (تعديل موثق بسجل التدقيق)') + '</h2></div></div>' +
        '<p class="sls-card-desc" style="margin:0;">' + (en
          ? 'Read from sales_employees.monthly_target, a whole number of bookings, the same number the employee performance figures compare against. Each change writes an audit row carrying the previous value and the reason.'
          : 'تُقرأ من عمود monthly_target في جدول sales_employees، وهو عدد صحيح من الحجوزات، وهو الرقم نفسه الذي تُقارن به أرقام أداء الموظف. وكل تعديل يكتب صف تدقيق يحمل القيمة السابقة والسبب.') + '</p>' +
        '<div id="sales-targets-body"><p class="sls-card-desc" style="margin:0;">' + (en ? 'Reading the targets…' : 'جارٍ قراءة الأهداف…') + '</p></div>' +
      '</section>' +
      '<section class="sls-card" id="sales-commissions-card">' +
        '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Commission Calculation Ledger & Lifecycle' : 'سجل احتساب العمولات ودورة الاعتماد') + '</h2></div></div>' +
        '<p class="sls-card-desc" style="margin:0;">' + (en
          ? 'Read from sales_commission_accruals. A commission moves down its ladder when the evidence lands: the booking completes, Miqat receives its commission, the company transfer is executed. Nothing here moves a stage by hand.'
          : 'تُقرأ من جدول sales_commission_accruals. تنتقل العمولة في سلمها عندما يصل دليلها: إكمال الحجز، ثم استلام ميقات لعمولتها، ثم تنفيذ تحويل الشركة. ولا يُحرَّك أي مرحلة يدوياً من هنا.') + '</p>' +
        '<div id="sales-commissions-body"><p class="sls-card-desc" style="margin:0;">' + (en ? 'Reading the ledger…' : 'جارٍ قراءة السجل…') + '</p></div>' +
      '</section>' +
      '<section class="sls-card">' +
        '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Evaluation Weights & Incentives' : 'أوزان التقييم ونظام الحوافز') + '</h2></div></div>' +
        '<p class="sls-card-desc" style="margin:0;">' + (en
          ? 'No evaluation weights are stored yet. No table holds them, so the four weights are not shown rather than printed from the page.'
          : 'مفيش أوزان تقييم مخزّنة لحد الآن. مفيش جدول بيحفظها، فالأوزان الأربعة مش معروضة بدل ما تتطبع من الصفحة.') + '</p>' +
      '</section>';

    mountTargetsCard(root, en);
    mountCommissionsCard(en);
  }

  // The ledger is a read: the ladder moves when its evidence lands, never from a
  // control on this page.
  function mountCommissionsCard(en) {
    var host = document.getElementById('sales-commissions-body');
    if (!host || !AW.apiFetch) return;
    AW.apiFetch('/api/admin/sales/commissions', { method: 'GET' }).then(function (r) {
      var list = (r && Array.isArray(r.accruals)) ? r.accruals : [];
      if (!list.length) {
        host.innerHTML = '<p class="sls-card-desc" style="margin:0;">' + (en
          ? 'No commission accrual is recorded yet. A row appears when a booking completes and its commission conditions are met.'
          : 'لا يوجد استحقاق عمولة مسجل بعد. يظهر الصف عندما يكتمل حجز وتتحقق شروط عمولته.') + '</p>';
        return;
      }
      host.innerHTML = '<div style="overflow-x:auto;"><table class="sls-table"><thead><tr>' +
          '<th>' + (en ? 'Booking' : 'الحجز') + '</th>' +
          '<th>' + (en ? 'Employee' : 'الموظف') + '</th>' +
          '<th>' + (en ? 'Amount' : 'المبلغ') + '</th>' +
          '<th>' + (en ? 'Stage' : 'المرحلة') + '</th>' +
        '</tr></thead><tbody>' + list.map(function (a) {
          var who = en ? (a.employee_en || a.employee_ar || '—') : (a.employee_ar || a.employee_en || '—');
          var amount = Math.round(Number(a.amount_piastres) || 0) / 100;
          return '<tr><td>' + AW.esc(a.booking_reference || a.booking_id) + '</td>' +
            '<td>' + AW.esc(who) + '</td>' +
            '<td class="adm-acc-num">' + AW.esc(AW.formatNumber(amount) + ' ' + (en ? 'EGP' : 'ج.م')) + '</td>' +
            '<td>' + SH.statusPill(a.status, en) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }).catch(function () {
      host.innerHTML = '<p class="sls-card-desc" style="margin:0;">' + (en
        ? 'The commission ledger could not be read from the database.'
        : 'تعذّرت قراءة سجل العمولات من قاعدة البيانات.') + '</p>';
    });
  }

  // The monthly target lives on the employee's row, so the card reads the list and
  // writes back through the route; nothing here keeps a copy of the number.
  function mountTargetsCard(root, en) {
    var host = document.getElementById('sales-targets-body');
    if (!host || !AW.apiFetch) return;
    var draw = function (list, failed) {
      if (failed) {
        host.innerHTML = '<p class="sls-card-desc" style="margin:0;">' + (en
          ? 'The employee targets could not be read from the database.'
          : 'تعذّرت قراءة أهداف الموظفين من قاعدة البيانات.') + '</p>';
        return;
      }
      if (!list.length) {
        host.innerHTML = '<p class="sls-card-desc" style="margin:0;">' + (en
          ? 'No sales employee is recorded, so there is no target to show.'
          : 'لا يوجد موظف مبيعات مسجل، فلا يوجد هدف يُعرض.') + '</p>';
        return;
      }
      host.innerHTML = '<div style="overflow-x:auto;"><table class="sls-table"><thead><tr>' +
          '<th>' + (en ? 'Employee' : 'الموظف') + '</th>' +
          '<th>' + (en ? 'Monthly target (bookings)' : 'الهدف الشهري (حجوزات)') + '</th>' +
          '<th>' + (en ? 'New target' : 'الهدف الجديد') + '</th>' +
          '<th>' + (en ? 'Reason' : 'السبب') + '</th>' +
          '<th>' + (en ? 'Save' : 'حفظ') + '</th>' +
        '</tr></thead><tbody>' + list.map(function (e2) {
          var who = en ? (e2.name_en || e2.name_ar) : e2.name_ar;
          return '<tr><td><strong>' + AW.esc(who) + '</strong><div style="font-size:0.72rem;color:var(--color-text-muted);">' + AW.esc(e2.employee_code || '') + '</div></td>' +
            '<td class="adm-acc-num">' + AW.esc(AW.formatNumber(e2.monthly_target)) + '</td>' +
            '<td><input type="number" min="1" step="1" class="acc-filter-select" style="width:7rem;" data-tgt-input="' + AW.esc(e2.id) + '" value="' + AW.esc(e2.monthly_target) + '"></td>' +
            '<td><input type="text" class="acc-filter-select" style="width:14rem;" data-tgt-reason="' + AW.esc(e2.id) + '" placeholder="' + AW.esc(en ? 'optional' : 'اختياري') + '"></td>' +
            '<td><button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-tgt-save="' + AW.esc(e2.id) + '">' + AW.esc(en ? 'Save' : 'حفظ') + '</button></td></tr>';
        }).join('') + '</tbody></table></div>';
      host.querySelectorAll('[data-tgt-save]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-tgt-save');
          var input = host.querySelector('[data-tgt-input="' + id + '"]');
          var reason = host.querySelector('[data-tgt-reason="' + id + '"]');
          var value = input ? Number(input.value) : NaN;
          if (!Number.isInteger(value) || value < 1) {
            AW.showToast(en ? 'The target must be a whole number of at least 1.' : 'يجب أن يكون الهدف عدداً صحيحاً لا يقل عن ١.');
            return;
          }
          btn.disabled = true;
          AW.apiFetch('/api/admin/sales/employees/' + encodeURIComponent(id) + '/target', {
            method: 'POST',
            body: JSON.stringify({ target: value, reason: reason ? reason.value : '' })
          }).then(function (res) {
            var d = (res && res.data) || {};
            AW.showToast(d.changed
              ? (en ? ('Target changed from ' + AW.formatNumber(d.previous_target) + ' to ' + AW.formatNumber(d.new_target) + '.')
                    : ('تغيّر الهدف من ' + AW.formatNumber(d.previous_target) + ' إلى ' + AW.formatNumber(d.new_target) + '.'))
              : (en ? 'That is the current target already.' : 'هذا هو الهدف الحالي بالفعل.'));
            mountTargetsCard(root, en);
          }).catch(function (err) {
            btn.disabled = false;
            AW.showToast((en ? 'Not saved: ' : 'لم يُحفظ: ') + ((err && err.message) || '—'));
          });
        });
      });
    };
    AW.apiFetch('/api/admin/sales/employees', { method: 'GET' }).then(function (r) {
      draw((r && Array.isArray(r.employees)) ? r.employees : [], false);
    }).catch(function () { draw([], true); });
  }

  /* -------------------- 6. WORKFLOWS, LIFECYCLE & REQUESTS -------------------- */
  function renderWorkflowsPage(root) {
    var en = AW.isEn();
    var wfs = D.getWorkflows();
    var reqs = D.getRequests();

    root.innerHTML =
      headerCard(
        'دورة حياة الموظف والعمليات الجماعية والطلبات',
        'Employee Lifecycle, Bulk Operations & Requests',
        'التأهيل، الإيقاف، إنهاء الخدمة، خطط تحسين الأداء (PIP)، التغطية البديلة، وطلبات الموظفين.',
        'Onboarding, suspension, offboarding, rehire, PIPs, temporary backup coverage, and employee requests.'
      ) +
      '<div class="adm-sls-2col">' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Active Lifecycle & PIP Workflows' : 'مسارات دورة الحياة وخطط التحسين') + '</h2></div></div>' +
          '<ul class="adm-det-checklist">' + wfs.map(function (w) {
            var emp = D.getEmployee(w.employee_id);
            return '<li><div><strong>' + AW.esc(en ? w.title_en : w.title_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc(emp ? (en ? emp.name_en : emp.name_ar) : w.employee_id) + ' • ' + AW.esc(AW.formatDate(w.due)) + '</div></div>' + SH.statusPill(w.stage, en) + '</li>';
          }).join('') + '</ul>' +
        '</section>' +
        '<section class="sls-card">' +
          '<div class="adm-acc-feed-list">' + (reqs.length ? reqs.map(function (r) {
            var emp = D.getEmployee(r.employee_id);
            var empName = r.employee_name_ar
              ? (en ? (r.employee_name_en || r.employee_name_ar) : r.employee_name_ar)
              : (emp ? (en ? emp.name_en : emp.name_ar) : r.employee_id);
            return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top">' + SH.statusPill(r.status, en) + '<span>' + AW.esc(empName) + '</span></div><strong>' + AW.esc(en ? r.title_en : r.title_ar) + '</strong>' +
              (r.status === 'pending' ? '<div class="adm-acc-row-actions" style="margin-top:0.35rem;"><button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-req-dec="approved" data-req-id="' + r.id + '">' + (en ? 'Approve' : 'موافقة') + '</button><button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-req-dec="rejected" data-req-id="' + r.id + '">' + (en ? 'Reject' : 'رفض') + '</button></div>' : '') +
            '</div>';
          }).join('') : '<p class="adm-acc-kpi-sub">' + (en ? 'No employee requests are waiting.' : 'لا توجد طلبات موظفين حالياً.') + '</p>') + '</div>' +
        '</section>' +
      '</div>';

    root.querySelectorAll('[data-req-dec]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        btn.disabled = true;
        D.actOnRequest(btn.getAttribute('data-req-id'), btn.getAttribute('data-req-dec'), '').then(function (res) {
          btn.disabled = false;
          if (!res || !res.ok) {
            AW.showToast((en ? 'Not decided: ' : 'لم يُحفظ القرار: ') + salesFailure(res && res.error, en));
            return;
          }
          AW.showToast(en ? 'Request decision saved.' : 'تم حفظ القرار على الطلب.');
          renderWorkflowsPage(root);
        });
      });
    });
  }

  /* -------------------- 7. GOVERNANCE, AUDIT & CONFIGURATION -------------------- */
  // The document half of the data-quality card reads the documents table. The
  // expiry half has no column behind it, so it says so instead of listing rows.
  var liveDocs = { loaded: false, loading: false, rows: [], summary: null, error: null };
  function loadDocuments(then) {
    if (liveDocs.loading) return;
    liveDocs.loading = true;
    AW.apiFetch('/api/admin/companies/documents', { method: 'GET' }).then(function (r) {
      liveDocs.rows = (r && r.data) || [];
      liveDocs.summary = (r && r.summary) || null;
      liveDocs.error = null;
    }).catch(function () {
      liveDocs.rows = [];
      liveDocs.summary = null;
      liveDocs.error = 'READ_FAILED';
    }).then(function () {
      liveDocs.loaded = true;
      liveDocs.loading = false;
      if (typeof then === 'function') then();
    });
  }

  function renderGovernancePage(root) {
    var en = AW.isEn();
    var audit = D.getAuditLog();
    if (!liveDocs.loaded && !liveDocs.loading) loadDocuments(function () { renderGovernancePage(root); });

    var docsBody;
    if (!liveDocs.loaded) {
      docsBody = '<p class="sls-card-desc" style="margin:0;">' + (en ? 'Reading the documents table…' : 'جارٍ قراءة جدول المستندات…') + '</p>';
    } else if (liveDocs.error) {
      docsBody = '<p class="sls-card-desc" style="margin:0;">' + (en ? 'The documents could not be read. Reload to try again.' : 'تعذّرت قراءة المستندات. أعد تحميل الصفحة للمحاولة مرة أخرى.') + '</p>';
    } else if (liveDocs.rows.length) {
      docsBody = '<p class="sls-card-desc" style="margin:0 0 0.5rem;">' + (en
        ? liveDocs.rows.length + ' documents, ' + ((liveDocs.summary && liveDocs.summary.pending) || 0) + ' waiting for review.'
        : AW.formatNumber(liveDocs.rows.length) + ' مستند، منها ' + AW.formatNumber((liveDocs.summary && liveDocs.summary.pending) || 0) + ' بانتظار المراجعة.') + '</p>' +
        '<div class="adm-acc-feed-list">' + liveDocs.rows.slice(0, 12).map(function (d) {
          var owner = d.owner_type === 'internal_request' ? (en ? 'Miqat' : 'ميقات') : (en ? (d.company_name_en || d.company_name_ar || d.owner_id) : (d.company_name_ar || d.owner_id));
          var uploader = d.uploader_name
            ? ((en ? 'Uploaded by ' : 'رفعه ') + (en ? (d.uploader_name_en || d.uploader_name) : d.uploader_name))
            : (en ? 'Uploader not recorded' : 'المرفوع بواسطة غير مسجل');
          return '<div class="adm-acc-feed-item">' +
            '<div class="adm-acc-feed-top"><span>' + AW.esc(owner) + '</span>' + SH.statusPill(d.review_status === 'pending' ? 'pending' : 'approved', en) + '</div>' +
            '<strong>' + AW.esc(d.kind) + '</strong>' +
            '<p class="sls-card-desc">' + AW.esc(uploader + ' • ' + AW.formatDateTime(d.created_at)) + '</p>' +
          '</div>';
        }).join('') + '</div>';
    } else {
      docsBody = '<p class="sls-card-desc" style="margin:0;">' + (en ? 'No documents yet. The documents table is empty.' : 'لا توجد مستندات بعد. جدول documents فاضي.') + '</p>';
    }
    var docsCard = '<section class="sls-card">' +
      '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Data Quality & Document Expiry Alerts' : 'جودة البيانات وتنبيهات انتهاء المستندات') + '</h2></div></div>' +
      docsBody +
      '<p class="sls-card-desc" style="margin:0.6rem 0 0;">' + (en
        ? 'Expiry alerts: no document carries an expiry date, because the documents table has no expiry column. Nothing is shown rather than a guessed date.'
        : 'تنبيهات الانتهاء: مفيش مستند عليه تاريخ انتهاء، لأن جدول documents مالوش عمود انتهاء. مش معروض أي تنبيه بدل تاريخ مخمّن.') + '</p>' +
    '</section>';

    root.innerHTML =
      headerCard(
        'الحوكمة وسجل التدقيق وجودة البيانات والإعدادات',
        'Governance, Audit Center, Data Quality & Configuration',
        'سجل التدقيق الموحد، تنبيهات جودة البيانات وانتهاء المستندات، وإعدادات التصعيد والتقييم.',
        'Unified audit trail, data quality & document expiry flags, and escalation/evaluation configuration.'
      ) +
      '<div class="adm-sls-2col">' +
        '<section class="sls-card">' +
          '<div class="sls-card-head"><div><h2 class="sls-card-title">' + (en ? 'Unified Audit Center' : 'مركز التدقيق الموحد (Audit Center)') + '</h2></div></div>' +
          '<div class="adm-acc-feed-list">' + audit.slice(0, 12).map(function (a) {
            return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top"><span>' + AW.esc(en ? a.actor_en : a.actor_ar) + '</span><span>' + AW.esc(AW.formatDateTime(a.time_iso)) + '</span></div><strong>' + AW.esc(en ? a.action_en : a.action_ar) + '</strong>' + (a.note ? '<p class="sls-card-desc">' + AW.esc(a.note) + '</p>' : '') + '</div>';
          }).join('') + '</div>' +
        '</section>' +
        docsCard +
      '</div>';
  }

  /* -------------------- 8. CUSTOMERS, TIMELINES, FOLLOW-UPS, 12H ALERTS & CALLS -------------------- */
  function renderCustomersPage(root) {
    var en = AW.isEn();
    var params = new URLSearchParams(window.location.search);
    var empFilter = localState.custEmp || params.get('emp') || 'all';
    var tab = localState.custTab || params.get('tab') || 'assigned';
    var emps = D.getEmployees();
    var customers = D.getCustomers().filter(function (c) {
      return empFilter === 'all' || c.employee_id === empFilter;
    });
    var calls = D.getCalls().filter(function (cl) {
      return empFilter === 'all' || cl.employee_id === empFilter;
    });
    var followups = D.getFollowups().filter(function (f) {
      return empFilter === 'all' || f.employee_id === empFilter;
    });
    var alerts12h = D.getNoContactAlerts(12).filter(function (a) {
      return empFilter === 'all' || a.customer.employee_id === empFilter;
    });
    var selectedCust = D.getCustomer(localState.timelineCustId) || customers[0] || D.getCustomers()[0];

    root.innerHTML =
      headerCard(
        'العملاء المسندون والمتابعات والمكالمات وتنبيهات ١٢ ساعة',
        'Assigned Customers, Follow-ups, Calls & 12h Alerts',
        'تتبع تفصيلي للعملاء المسندين لكل موظف، السجل الزمني الكامل للتفاعل، المتابعات المتأخرة، قاعدة ١٢ ساعة بلا تواصل، وزمن الإغلاق.',
        'Per-employee customer workload, chronological interaction timelines, overdue follow-ups, 12-hour no-contact rule, and time-to-close.'
      ) +
      '<section class="sls-card">' +
        '<div class="adm-acc-row-actions" style="justify-content:space-between;margin-bottom:0.9rem;">' +
          '<div class="adm-acc-tabs" style="margin:0;border:none;padding:0;">' +
            [
              { id: 'assigned', ar: 'العملاء المسندون', en: 'Assigned Customers' },
              { id: 'followups', ar: 'إدارة المتابعات', en: 'Follow-ups' },
              { id: 'alerts12h', ar: 'متابعة العملاء: تنبيهات ١٢ ساعة (' + AW.formatNumber(alerts12h.length) + ')', en: 'Customer follow-up: 12-hour alerts (' + alerts12h.length + ')' },
              { id: 'calls', ar: 'سجل المكالمات', en: 'Calls Monitor' }
            ].map(function (t) {
              return '<button type="button" class="adm-acc-tab' + (tab === t.id ? ' is-active' : '') + '" data-cust-tab="' + t.id + '">' + AW.esc(en ? t.en : t.ar) + '</button>';
            }).join('') +
          '</div>' +
          '<select id="cust-emp-filter" class="acc-filter-select" style="width:auto;">' +
            '<option value="all">' + (en ? 'All Sales Employees' : 'جميع موظفي المبيعات') + '</option>' +
            emps.map(function (e) {
              return '<option value="' + e.id + '"' + (empFilter === e.id ? ' selected' : '') + '>' + AW.esc(en ? e.name_en : e.name_ar) + '</option>';
            }).join('') +
          '</select>' +
        '</div>' +
        '<div id="cust-tab-body"></div>' +
      '</section>' +
      (selectedCust ? (
        '<section class="sls-card">' +
          '<div class="sls-card-head">' +
            '<div><h2 class="sls-card-title">' + (en ? 'Customer Interaction Timeline: ' : 'السجل الزمني الكامل للعميل: ') + AW.esc(en ? selectedCust.name_en : selectedCust.name_ar) + '</h2>' +
            '<p class="sls-card-desc">' + AW.esc(en ? selectedCust.program_en : selectedCust.program_ar) + ' • ' + (en ? 'First Response: ' : 'أول استجابة: ') + (selectedCust.first_response_min != null ? (AW.formatNumber(selectedCust.first_response_min) + (en ? 'm' : ' د')) : (en ? 'Not contacted' : 'لم يتم التواصل')) + ' • ' + (en ? 'Time to Close: ' : 'زمن الإغلاق: ') + (selectedCust.time_to_close_hours != null ? (AW.formatNumber(selectedCust.time_to_close_hours) + (en ? 'h' : ' ساعة')) : (en ? 'In Progress' : 'قيد التنفيذ')) + '</p></div>' +
            '<div class="adm-acc-row-actions">' +
              '<select id="cust-reassign-sel" class="acc-filter-select" style="width:auto;">' +
                '<option value="">' + (en ? 'Reassign customer to...' : 'إعادة إسناد العميل إلى...') + '</option>' +
                emps.filter(function (e) { return e.employment_status === 'active' && e.id !== selectedCust.employee_id; }).map(function (e) {
                  return '<option value="' + e.id + '">' + AW.esc(en ? e.name_en : e.name_ar) + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div class="adm-sls-timeline">' +
            D.getCustomerTimeline(selectedCust.id).map(function (ev) {
              return '<div class="adm-sls-tl-item">' +
                '<div class="adm-acc-feed-top">' + SH.statusPill(ev.completed ? 'completed' : 'due', en) + '<span>' + AW.esc(AW.formatDateTime(ev.time)) + ' • ' + AW.esc(en ? ev.actor_en : ev.actor_ar) + '</span></div>' +
                '<strong>' + AW.esc(en ? ev.title_en : ev.title_ar) + '</strong>' +
                '<div class="adm-acc-kpi-sub">' + AW.esc(en ? ev.detail_en : ev.detail_ar) + '</div>' +
              '</div>';
            }).join('') +
          '</div>' +
        '</section>'
      ) : '');

    var body = document.getElementById('cust-tab-body');
    if (tab === 'assigned') {
      body.innerHTML = '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr>' +
        '<th>' + (en ? 'Customer' : 'العميل') + '</th><th>' + (en ? 'Employee' : 'الموظف') + '</th><th>' + (en ? 'Stage' : 'المرحلة') + '</th><th>' + (en ? 'First Resp / Close' : 'أول رد / إغلاق') + '</th><th>' + (en ? 'Last Result' : 'آخر نتيجة') + '</th><th>' + (en ? 'Timeline' : 'السجل') + '</th></tr></thead><tbody>' +
        customers.map(function (c) {
          var emp = D.getEmployee(c.employee_id);
          return '<tr><td><strong>' + AW.esc(en ? c.name_en : c.name_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc(c.id + ' • ' + (en ? c.source_en : c.source_ar)) + '</div></td>' +
            '<td>' + AW.esc(emp ? (en ? emp.name_en : emp.name_ar) : '—') + '</td>' +
            '<td>' + SH.statusPill(c.stage, en) + '</td>' +
            '<td class="adm-acc-num">' + (c.first_response_min != null ? AW.formatNumber(c.first_response_min) + (en ? 'm' : 'د') : '—') + ' / ' + (c.time_to_close_hours != null ? AW.formatNumber(c.time_to_close_hours) + (en ? 'h' : 'س') : '—') + '</td>' +
            '<td>' + AW.esc(en ? c.last_result_en : c.last_result_ar) + '</td>' +
            '<td><button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-view-tl="' + c.id + '">' + (en ? 'View Timeline' : 'عرض السجل') + '</button></td></tr>';
        }).join('') + '</tbody></table></div>';
    } else if (tab === 'followups') {
      body.innerHTML = '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr>' +
        '<th>' + (en ? 'Follow-up' : 'المتابعة') + '</th><th>' + (en ? 'Customer' : 'العميل') + '</th><th>' + (en ? 'Employee' : 'الموظف') + '</th><th>' + (en ? 'Status' : 'الحالة') + '</th><th>' + (en ? 'Delay' : 'التأخير') + '</th><th>' + (en ? 'Action' : 'إجراء') + '</th></tr></thead><tbody>' +
        followups.map(function (f) {
          var cu = D.getCustomer(f.customer_id);
          var emp = D.getEmployee(f.employee_id);
          return '<tr><td><strong>' + AW.esc(en ? f.type_en : f.type_ar) + '</strong><div class="adm-acc-kpi-sub">' + AW.esc(AW.formatDateTime(f.scheduled_at)) + '</div></td>' +
            '<td>' + AW.esc(cu ? (en ? cu.name_en : cu.name_ar) : f.customer_id) + '</td>' +
            '<td>' + AW.esc(emp ? (en ? emp.name_en : emp.name_ar) : f.employee_id) + '</td>' +
            '<td>' + SH.statusPill(f.status, en) + '</td>' +
            '<td class="adm-acc-num">' + (f.delay_hours ? AW.formatNumber(f.delay_hours) + (en ? 'h' : ' ساعة') : '—') + '</td>' +
            '<td>' + (f.status !== 'completed' ? '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" data-complete-fu="' + f.id + '">' + (en ? 'Complete' : 'إتمام المتابعة') + '</button>' : '—') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    } else if (tab === 'alerts12h') {
      body.innerHTML = alerts12h.length ? ('<div class="adm-acc-feed-list" style="max-height:none;">' + alerts12h.map(function (a) {
        var emp = D.getEmployee(a.customer.employee_id);
        return '<div class="adm-acc-feed-item"><div class="adm-acc-feed-top">' + SH.statusPill('overdue', en) + '<span>' + AW.formatNumber(a.elapsed_hours) + (en ? 'Customer follow-up: hours with no contact (rule: 12 hours)' : ' متابعة العميل: ساعة بلا تواصل (القاعدة ١٢ ساعة)') + '</span></div>' +
          '<strong>' + AW.esc(en ? a.customer.name_en : a.customer.name_ar) + '</strong>' +
          '<p class="sls-card-desc">' + (en ? 'Employee: ' : 'الموظف المسؤول: ') + AW.esc(emp ? (en ? emp.name_en : emp.name_ar) : '—') + ' • ' + AW.esc(en ? a.customer.last_result_en : a.customer.last_result_ar) + '</p>' +
          '<div class="adm-acc-row-actions"><button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-view-tl="' + a.customer.id + '">' + (en ? 'Inspect & Reassign' : 'فحص وإعادة إسناد') + '</button></div></div>';
      }).join('') + '</div>') : '<p class="sls-card-desc">' + (en ? 'No customers exceed the 12-hour no-contact threshold.' : 'لا يوجد عملاء تجاوزوا ١٢ ساعة بدون تواصل فعلي.') + '</p>';
    } else {
      body.innerHTML = '<div class="adm-acc-table-wrap"><table class="adm-acc-table"><thead><tr>' +
        '<th>' + (en ? 'Call' : 'المكالمة') + '</th><th>' + (en ? 'Customer' : 'العميل') + '</th><th>' + (en ? 'Employee' : 'الموظف') + '</th><th>' + (en ? 'Status / Duration' : 'الحالة / المدة') + '</th><th>' + (en ? 'Outcome' : 'النتيجة') + '</th><th>' + (en ? 'Recording' : 'التسجيل') + '</th></tr></thead><tbody>' +
        calls.map(function (cl) {
          var cu = D.getCustomer(cl.customer_id);
          var emp = D.getEmployee(cl.employee_id);
          return '<tr><td>' + AW.esc(cl.id) + ' (' + (cl.direction === 'inbound' ? (en ? 'In' : 'واردة') : (en ? 'Out' : 'صادرة')) + ')</td>' +
            '<td>' + AW.esc(cu ? (en ? cu.name_en : cu.name_ar) : cl.customer_id) + '</td>' +
            '<td>' + AW.esc(emp ? (en ? emp.name_en : emp.name_ar) : cl.employee_id) + '</td>' +
            '<td>' + SH.statusPill(cl.status, en) + ' • ' + AW.formatNumber(cl.duration_sec) + (en ? 's' : 'ث') + '</td>' +
            '<td>' + AW.esc(en ? cl.outcome_en : cl.outcome_ar) + '</td>' +
            '<td><span class="status-pill status-pill-slate">' + (en ? 'Recorded' : 'مسجلة') + '</span></td></tr>';
        }).join('') + '</tbody></table></div>';
    }

    document.getElementById('cust-emp-filter').addEventListener('change', function (ev) { localState.custEmp = ev.target.value; renderCustomersPage(root); });
    root.querySelectorAll('[data-cust-tab]').forEach(function (b) {
      b.addEventListener('click', function () { localState.custTab = b.getAttribute('data-cust-tab'); renderCustomersPage(root); });
    });
    root.querySelectorAll('[data-view-tl]').forEach(function (b) {
      b.addEventListener('click', function () { localState.timelineCustId = b.getAttribute('data-view-tl'); renderCustomersPage(root); });
    });
    root.querySelectorAll('[data-complete-fu]').forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true;
        D.updateFollowupStatus(b.getAttribute('data-complete-fu'), 'completed', en ? 'Completed by Admin review' : 'تمت المتابعة وإثباتها إدارياً').then(function (res) {
          b.disabled = false;
          if (res && res.ok) AW.showToast(en ? 'Follow-up marked completed.' : 'تم إتمام المتابعة وتحديث آخر تواصل.');
          else AW.showToast((en ? 'The follow-up was not completed: ' : 'لم تُكتمل المتابعة: ') + ((res && res.error) || 'REQUEST_FAILED'));
          renderCustomersPage(root);
        });
      });
    });
    var ras = document.getElementById('cust-reassign-sel');
    if (ras && selectedCust) {
      ras.addEventListener('change', function () {
        if (!ras.value) return;
        ras.disabled = true;
        D.reassignCustomer(selectedCust.id, ras.value, en ? 'Admin reassignment from Customers workspace' : 'إعادة إسناد إدارية مع حفظ سجل الموظف السابق').then(function (res) {
          ras.disabled = false;
          if (!res || !res.ok) {
            AW.showToast((en ? 'Not moved: ' : 'لم يُنقل العميل: ') + salesFailure(res && res.error, en));
            return;
          }
          AW.showToast(en ? 'Customer moved; prior employee history preserved.' : 'تم نقل العميل مع حفظ سجل الموظف السابق.');
          renderCustomersPage(root);
        });
      });
    }
  }

  /* -------------------- 9. 6-STEP CREATE SALES EMPLOYEE ONBOARDING WIZARD -------------------- */
  function renderOnboardingPage(root) {
    var en = AW.isEn();
    var step = localState.wizStep || 1;
    var wiz = localState.wizData || { name: '', phone: '', address: '', title: 'أخصائي مبيعات', grade: 'G2', teamId: 'TEAM-DIGITAL', shift: '09:00 – 17:00', username: '', password: '', target: 400000, permTemplate: 'standard', docsReady: true, trainingReady: true };
    localState.wizData = wiz;
    var teams = D.getTeams();

    var stepLabels = [
      { n: 1, ar: '١. البيانات الشخصية', en: '1. Personal Info' },
      { n: 2, ar: '٢. التوظيف والفريق', en: '2. Employment & Team' },
      { n: 3, ar: '٣. إعداد الحساب', en: '3. Account Setup' },
      { n: 4, ar: '٤. الصلاحيات', en: '4. Permissions' },
      { n: 5, ar: '٥. الأهداف والمهام', en: '5. Targets & Assignments' },
      { n: 6, ar: '٦. المراجعة والتفعيل', en: '6. Review & Activate' }
    ];

    var stepBody = '';
    if (step === 1) {
      stepBody = '<div class="adm-acc-form-grid">' +
        '<div class="adm-acc-form-row"><label class="adm-acc-label" for="wiz-name">' + (en ? 'Full Name *' : 'الاسم الكامل *') + '</label><input id="wiz-name" type="text" class="adm-nl-input" value="' + AW.esc(wiz.name) + '" placeholder="' + (en ? 'e.g. Tarek Hassan' : 'مثال: طارق حسن') + '"></div>' +
        '<div class="adm-acc-form-row"><label class="adm-acc-label" for="wiz-phone">' + (en ? 'Phone Number *' : 'رقم الهاتف *') + '</label><input id="wiz-phone" type="text" class="adm-nl-input" value="' + AW.esc(wiz.phone) + '" placeholder="010..."></div>' +
        '<div class="adm-acc-form-row"><label class="adm-acc-label" for="wiz-addr">' + (en ? 'Address' : 'العنوان') + '</label><input id="wiz-addr" type="text" class="adm-nl-input" value="' + AW.esc(wiz.address) + '"></div>' +
        // The account the route creates needs a first password. Asking the admin
        // for it invents no rule, and the account is created with must-change on.
        '<div class="adm-acc-form-row"><label class="adm-acc-label" for="wiz-password">' + (en ? 'First password *' : 'كلمة المرور الأولى *') + '</label><input id="wiz-password" type="text" class="adm-nl-input" value="' + AW.esc(wiz.password) + '"></div>' +
      '</div>';
    } else if (step === 2) {
      stepBody = '<div class="adm-acc-form-grid">' +
        '<div class="adm-acc-form-row"><label class="adm-acc-label" for="wiz-title">' + (en ? 'Job Title' : 'المسمى الوظيفي') + '</label><input id="wiz-title" type="text" class="adm-nl-input" value="' + AW.esc(wiz.title) + '"></div>' +
        '<div class="adm-acc-form-row"><label class="adm-acc-label" for="wiz-team">' + (en ? 'Assigned Team (1 team max)' : 'الفريق (فريق واحد للموظف)') + '</label><select id="wiz-team" class="acc-filter-select">' + teams.map(function (t) { return '<option value="' + t.id + '"' + (wiz.teamId === t.id ? ' selected' : '') + '>' + AW.esc(en ? t.name_en : t.name_ar) + '</option>'; }).join('') + '</select></div>' +
        '<div class="adm-acc-form-row"><label class="adm-acc-label" for="wiz-shift">' + (en ? 'Shift Schedule' : 'جدول الوردية') + '</label><input id="wiz-shift" type="text" class="adm-nl-input" value="' + AW.esc(wiz.shift) + '"></div>' +
      '</div>';
    } else if (step === 3) {
      stepBody = '<div class="adm-acc-form-grid">' +
        '<div class="adm-acc-form-row"><label class="adm-acc-label" for="wiz-user">' + (en ? 'Independent Username *' : 'اسم المستخدم المستقل *') + '</label><input id="wiz-user" type="text" class="adm-nl-input" value="' + AW.esc(wiz.username) + '" placeholder="sls_username"></div>' +
        '<div class="adm-acc-form-row"><label class="adm-acc-label">' + (en ? 'Password Policy' : 'سياسة كلمة المرور') + '</label><p class="sls-card-desc">' + (en ? 'Force password reset on first login (no plaintext password stored in browser).' : 'إلزام بتغيير كلمة المرور عند أول دخول (لا تُخزن كلمات مرور نصية في المتصفح).') + '</p></div>' +
      '</div>';
    } else if (step === 4) {
      stepBody = '<div class="adm-acc-form-row"><label class="adm-acc-label" for="wiz-perm">' + (en ? 'Permission Template' : 'قالب الصلاحيات') + '</label><select id="wiz-perm" class="acc-filter-select" style="max-width:360px;">' +
        '<option value="standard"' + (wiz.permTemplate === 'standard' ? ' selected' : '') + '>' + (en ? 'Standard Sales Advisor' : 'مستشار مبيعات قياسي') + '</option>' +
        '<option value="lead"' + (wiz.permTemplate === 'lead' ? ' selected' : '') + '>' + (en ? 'Team Lead (Reports & Reassign)' : 'قائد فريق (تقارير وإعادة إسناد)') + '</option>' +
      '</select></div>';
    } else if (step === 5) {
      stepBody = '<div class="adm-acc-form-grid">' +
        '<div class="adm-acc-form-row"><label class="adm-acc-label" for="wiz-target">' + (en ? 'Initial Monthly Target (EGP)' : 'الهدف الشهري المبدئي (ج.م)') + '</label><input id="wiz-target" type="number" class="adm-nl-input" value="' + AW.esc(wiz.target) + '" step="10000"></div>' +
        '<div class="adm-acc-form-row"><label class="adm-acc-label">' + (en ? 'Documents & Training' : 'المستندات والتأهيل') + '</label><label class="adm-sls-perm-row"><input id="wiz-docs" type="checkbox"' + (wiz.docsReady ? ' checked' : '') + '><span>' + (en ? 'Onboarding documents & training verified' : 'تم التحقق من مسوغات التعيين والتدريب المبدئي') + '</span></label></div>' +
      '</div>';
    } else {
      var tm = D.getTeam(wiz.teamId);
      stepBody = '<div class="adm-det-kv-grid">' +
        '<div class="adm-det-kv"><span>' + (en ? 'Employee Name' : 'اسم الموظف') + '</span><strong>' + AW.esc(wiz.name || '--') + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Independent Username' : 'اسم المستخدم المستقل') + '</span><strong>' + AW.esc(wiz.username || '--') + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Team' : 'الفريق') + '</span><strong>' + AW.esc(tm ? (en ? tm.name_en : tm.name_ar) : '—') + '</strong></div>' +
        '<div class="adm-det-kv"><span>' + (en ? 'Monthly Target' : 'الهدف الشهري') + '</span><strong>' + AW.formatNumber(wiz.target) + '</strong></div>' +
      '</div>';
    }

    root.innerHTML =
      headerCard(
        'إضافة موظف مبيعات — معالج التأهيل والتفعيل',
        'Create Sales Employee — Onboarding Wizard',
        'إنشاء حساب موظف مبيعات مستقل وتعيين الفريق والصلاحيات والأهداف عبر ٦ خطوات منظمة.',
        'Create an independent Sales employee account, team, permissions, and targets in 6 structured steps.'
      ) +
      '<section class="sls-card">' +
        '<div class="adm-sls-wizard-steps">' +
          stepLabels.map(function (s) {
            var cls = s.n === step ? ' is-active' : (s.n < step ? ' is-done' : '');
            return '<button type="button" class="adm-sls-wiz-step' + cls + '" data-wiz-jump="' + s.n + '">' + AW.esc(en ? s.en : s.ar) + '</button>';
          }).join('') +
        '</div>' +
        stepBody +
        '<div class="adm-acc-row-actions" style="margin-top:1.15rem;justify-content:space-between;">' +
          '<button type="button" id="wiz-prev" class="acc-btn acc-btn-secondary"' + (step === 1 ? ' disabled' : '') + '>' + (en ? 'Previous' : 'السابق') + '</button>' +
          (step < 6
            ? '<button type="button" id="wiz-next" class="acc-btn acc-btn-primary">' + (en ? 'Next Step' : 'الخطوة التالية') + '</button>'
            : '<button type="button" id="wiz-activate" class="acc-btn acc-btn-primary">' + (en ? 'Activate Sales Employee' : 'تفعيل موظف المبيعات') + '</button>') +
        '</div>' +
      '</section>';

    function syncStepFields() {
      var g = function (id) { var el = document.getElementById(id); return el ? el.value : null; };
      if (g('wiz-name') !== null) wiz.name = g('wiz-name');
      if (g('wiz-phone') !== null) wiz.phone = g('wiz-phone');
      if (g('wiz-password') !== null) wiz.password = g('wiz-password');
      if (g('wiz-addr') !== null) wiz.address = g('wiz-addr');
      if (g('wiz-title') !== null) wiz.title = g('wiz-title');
      if (g('wiz-team') !== null) wiz.teamId = g('wiz-team');
      if (g('wiz-shift') !== null) wiz.shift = g('wiz-shift');
      if (g('wiz-user') !== null) wiz.username = g('wiz-user');
      if (g('wiz-perm') !== null) wiz.permTemplate = g('wiz-perm');
      if (g('wiz-target') !== null) wiz.target = g('wiz-target');
      var dc = document.getElementById('wiz-docs');
      if (dc) wiz.docsReady = dc.checked;
    }

    root.querySelectorAll('[data-wiz-jump]').forEach(function (b) {
      b.addEventListener('click', function () { syncStepFields(); localState.wizStep = Number(b.getAttribute('data-wiz-jump')); renderOnboardingPage(root); });
    });
    var prevBtn = document.getElementById('wiz-prev');
    if (prevBtn) prevBtn.addEventListener('click', function () { syncStepFields(); localState.wizStep = Math.max(1, step - 1); renderOnboardingPage(root); });
    var nextBtn = document.getElementById('wiz-next');
    if (nextBtn) nextBtn.addEventListener('click', function () {
      syncStepFields();
      if (step === 1 && !wiz.name.trim()) { AW.showToast(en ? 'Please enter employee name.' : 'يرجى إدخال اسم الموظف.'); return; }
      if (step === 3 && !wiz.username.trim()) { AW.showToast(en ? 'Please enter username.' : 'يرجى إدخال اسم المستخدم.'); return; }
      localState.wizStep = Math.min(6, step + 1);
      renderOnboardingPage(root);
    });
    var actBtn = document.getElementById('wiz-activate');
    if (actBtn) actBtn.addEventListener('click', function () {
      if (!wiz.name.trim()) { AW.showToast(en ? 'Employee name is required.' : 'اسم الموظف مطلوب قبل التفعيل.'); return; }
      if (!wiz.password.trim()) { AW.showToast(en ? 'The first password is required.' : 'كلمة المرور الأولى مطلوبة.'); return; }
      actBtn.disabled = true;
      D.createEmployee({ name: wiz.name, phone: wiz.phone, title: wiz.title, teamId: wiz.teamId, username: wiz.username || ('sls_' + Date.now()), password: wiz.password, target: wiz.target }).then(function (res) {
        actBtn.disabled = false;
        if (!res || !res.ok) {
          AW.showToast((en ? 'Not created: ' : 'لم يُنشأ الحساب: ') + salesFailure(res && res.error, en));
          return;
        }
        AW.showToast(en ? 'Sales employee activated.' : 'تم تفعيل حساب موظف المبيعات بنجاح.');
        window.location.href = 'admin-sales-employee-360.html?id=' + encodeURIComponent(res.user_id || ''); 
      });
    });
  }

  function render() {
    var root = document.getElementById('sls-page-root');
    if (!root) return;
    SH.renderSubnav(route);
    // A page that throws while drawing used to end up blank with the error
    // swallowed. Say so on the page instead: a blank page reads as "nothing to
    // show", which is a lie.
    try {
      if (route === 'admin-sales-command.html') renderCommandCenter(root);
      else if (route === 'admin-sales-customers.html') renderCustomersPage(root);
      else if (route === 'admin-sales-onboarding.html') renderOnboardingPage(root);
      else if (route === 'admin-sales-employees.html') renderEmployeesPage(root);
      else if (route === 'admin-sales-employee-360.html') renderEmployee360(root);
      else if (route === 'admin-sales-analytics.html') renderAnalyticsPage(root);
      else if (route === 'admin-sales-compensation.html') renderCompensationPage(root);
      else if (route === 'admin-sales-workflows.html') renderWorkflowsPage(root);
      else renderGovernancePage(root);
    } catch (err) {
      root.innerHTML = '<section class="sls-card"><h2 class="sls-card-title">' + AW.esc(AW.isEn() ? 'This page failed to draw' : 'تعذر رسم هذه الصفحة') + '</h2>' +
        '<p style="font-size:0.85rem;color:var(--color-text-muted);">' + AW.esc(String((err && err.message) || err)) + '</p></section>';
      if (window.console && console.warn) console.warn('[admin-sales-modules] render failed:', err);
    }
  }

  // Evaluation scores and development plans come from employee_evaluations and
  // employee_development_plans. Anything with no row prints "not recorded".
  var liveEval = { loaded: false, scores: null, plans: null };
  function loadEvalLive(then) {
    if (liveEval.loaded) { if (then) then(); return; }
    var p1 = AW.apiFetch('/api/admin/employee-scores', { method: 'GET' }).then(function (r) {
      liveEval.scores = (r && r.success && r.scores) ? r.scores : {};
    }).catch(function () { liveEval.scores = {}; });
    var p2 = AW.apiFetch('/api/admin/development-plans', { method: 'GET' }).then(function (r) {
      liveEval.plans = (r && r.success && Array.isArray(r.plans)) ? r.plans : [];
    }).catch(function () { liveEval.plans = []; });
    Promise.all([p1, p2]).then(function () { liveEval.loaded = true; if (then) then(); });
  }
  window.MiqatSalesEvalLive = liveEval;

  AW.init().then(function () {
    loadEvalLive(function () {
      window.MiqatSalesEvalReady = true;
      render();
    });
    AW.onRefresh(render);
  }).catch(function () {});

  // These three cards read the sales module's own local lists: the targets, the
  // evaluation weights in st.config, and state.auditLog. admin-sales-data.js
  // syncs employees, teams, commissions, points, badges, sessions and activity,
  // and names none of these, so the cards stay prototype.
  if (window.MiqatCardSources) {
    ['الأهداف الشهرية النشطة', 'Active Monthly Targets',
     'أوزان التقييم ونظام الحوافز', 'Evaluation Weights & Incentives',
     'مركز التدقيق الموحد', 'Unified Audit Center'].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: [], prototype: ['targets', 'evalWeights', 'auditLog'] });
    });
  }
})();
