/* ==========================================================================
   Miqat Admin Workspace — Page 5: Directory, Category Workspaces & Identity
   ========================================================================== */
(function () {
  'use strict';

  var route = document.body.getAttribute('data-usr-route') || '';
  var dirState = {
    q: '', cat: 'all', status: 'all', risk: 'all', view: 'table',
    sortKey: 'name', sortDir: 'asc', page: 1, pageSize: 8,
    selected: {}, cols: { type: true, status: true, role: true, org: true, linked: true, risk: true }
  };

  // Pick up URL query filters (e.g. ?status=active)
  try {
    var qs = new URLSearchParams(window.location.search);
    if (qs.get('status')) dirState.status = qs.get('status');
    if (qs.get('cat')) dirState.cat = qs.get('cat');
  } catch (_) {}

  // What a refused account write says. The server's code is the truth.
  function userFailure(code, en) {
    var AR = {
      NOT_FOUND: 'لا يوجد حساب بهذا الرقم.',
      SUPER_ADMIN_REQUIRED: 'هذا التغيير من صلاحية مدير النظام الأعلى.',
      NO_API: 'تعذّر الوصول إلى الخادم.',
      REQUEST_FAILED: 'رفض الخادم الطلب.',
      USER_NOT_FOUND: 'لا يوجد مستخدم بهذا الرقم.',
      INVALID_STATUS: 'حالة غير معروفة.',
      LAST_ADMIN: 'لا يمكن تعطيل آخر حساب إدارة.',
      SELF_STATUS: 'لا يوقف المدير حسابه بنفسه.'
    };
    var EN = {
      NOT_FOUND: 'no account with that id.',
      SUPER_ADMIN_REQUIRED: 'only the Super Admin can make that change.',
      NO_API: 'the server was unreachable.',
      REQUEST_FAILED: 'the server refused the request.',
      USER_NOT_FOUND: 'no user with that id.',
      INVALID_STATUS: 'unknown status.',
      LAST_ADMIN: 'the last administrator account cannot be disabled.',
      SELF_STATUS: 'an administrator cannot lock their own account.'
    };
    var map = en ? EN : AR;
    return map[code] || ((en ? 'refused (' : 'رُفض الطلب (') + (code || 'REQUEST_FAILED') + ')');
  }

  function catLabel(cat, en) {
    var m = {
      admin: { ar: 'إدارة', en: 'Admin' },
      sales_employee: { ar: 'موظف مبيعات', en: 'Sales Employee' },
      accounts_employee: { ar: 'موظف حسابات', en: 'Accounts Employee' },
      other_employee: { ar: 'موظف تشغيلي', en: 'Other Employee' },
      customer: { ar: 'عميل', en: 'Customer' },
      company_rep: { ar: 'ممثل شركة', en: 'Company Rep' },
      pending_applicant: { ar: 'متقدم معلق', en: 'Pending Applicant' }
    };
    return (m[cat] && (en ? m[cat].en : m[cat].ar)) || cat;
  }

  function statusLabel(st, en) {
    var m = {
      active: { ar: 'نشط', en: 'Active' },
      pending_activation: { ar: 'بانتظار التفعيل', en: 'Pending Activation' },
      suspended: { ar: 'موقوف مؤقتاً', en: 'Suspended' },
      restricted: { ar: 'مقيد', en: 'Restricted' },
      locked: { ar: 'مقفل أمنياً', en: 'Locked' },
      deactivated: { ar: 'معطل', en: 'Deactivated' },
      no_login: { ar: 'بدون حساب دخول', en: 'No Login Account' }
    };
    return (m[st] && (en ? m[st].en : m[st].ar)) || st || (en ? '—' : '—');
  }

  function riskLabel(rk, en) {
    var m = {
      low: { ar: 'منخفض', en: 'Low' },
      medium: { ar: 'متوسط', en: 'Medium' },
      high: { ar: 'عالي', en: 'High' }
    };
    return (m[rk] && (en ? m[rk].en : m[rk].ar)) || rk;
  }

  function subTypeLabel(st, en) {
    var m = {
      super_admin: { ar: 'مدير النظام الأعلى', en: 'Super Admin' },
      executive_admin: { ar: 'مدير تنفيذي', en: 'Executive Admin' },
      team_lead: { ar: 'قائد فريق', en: 'Team Lead' },
      shared_desk: { ar: 'مكتب حسابات مشترك', en: 'Shared Accounts Desk' },
      quality_auditor: { ar: 'مدقق جودة', en: 'Quality Auditor' },
      portal_customer: { ar: 'عميل البوابة', en: 'Portal Customer' },
      offline_customer: { ar: 'ملف عميل بدون دخول', en: 'Offline Customer' },
      primary_rep: { ar: 'ممثل رئيسي', en: 'Primary Representative' },
      backup_rep: { ar: 'ممثل احتياطي', en: 'Backup Representative' },
      delegated_rep: { ar: 'ممثل مفوض', en: 'Delegated Representative' },
      sales_candidate: { ar: 'مرشح مبيعات', en: 'Sales Candidate' }
    };
    return (m[st] && (en ? m[st].en : m[st].ar)) || st;
  }

  function viewLabel(v, en) {
    var m = { table: { ar: 'جدول', en: 'Table' }, cards: { ar: 'بطاقات', en: 'Cards' }, grid: { ar: 'شبكة', en: 'Grid' } };
    return (m[v] && (en ? m[v].en : m[v].ar)) || v;
  }

  function renderHeader(titleAr, titleEn, subAr, subEn, actionsHtml) {
    var AW = window.AdminWorkspace;
    var en = AW.isEn();
    return '<div class="sls-card adm-usr-header">' +
      '<div><h1 class="acc-page-title">' + AW.esc(en ? titleEn : titleAr) + '</h1>' +
      '<p class="acc-page-subtitle">' + AW.esc(en ? subEn : subAr) + '</p></div>' +
      '<div class="adm-usr-header-actions">' + (actionsHtml || '') + '</div>' +
    '</div>';
  }

  /* --------------------------------------------------------------------------
     PHASE 3: UNIFIED USERS DIRECTORY
     -------------------------------------------------------------------------- */
  function renderDirectory() {
    var root = document.getElementById('usr-page-root');
    var AW = window.AdminWorkspace, D = window.AdminUsersData, SH = window.AdminUsersShell;
    var en = AW.isEn(), st = D.getState();

    var rows = st.accounts.map(function (a) {
      var p = D.getPerson(st, a.person_id) || {};
      var r = D.getRole(st, a.role_id) || {};
      var comp = a.company_id ? D.getCompany(st, a.company_id) : null;
      var dept = a.department_id ? D.getDept(st, a.department_id) : null;
      var linkedCount = st.accounts.filter(function (x) { return x.person_id === a.person_id; }).length;
      return {
        acc: a, person: p, role: r, comp: comp, dept: dept, linkedCount: linkedCount,
        name: en ? (p.name_en || a.id) : (p.name_ar || a.id),
        org: comp ? (en ? comp.name_en : comp.name_ar) : (dept ? (en ? dept.name_en : dept.name_ar) : (en ? 'Direct / Portal' : 'مباشر / بوابة'))
      };
    });

    var filtered = rows.filter(function (row) {
      if (dirState.cat !== 'all' && row.acc.category !== dirState.cat) return false;
      if (dirState.status !== 'all' && row.acc.status !== dirState.status) return false;
      if (dirState.risk !== 'all' && row.acc.risk !== dirState.risk) return false;
      if (dirState.q) {
        var ql = dirState.q.toLowerCase();
        var hay = [row.acc.id, row.acc.username || '', row.person.name_ar, row.person.name_en, row.person.email, row.person.phone, row.org].join(' ').toLowerCase();
        if (hay.indexOf(ql) < 0) return false;
      }
      return true;
    });

    filtered.sort(function (a, b) {
      var av = dirState.sortKey === 'status' ? a.acc.status : a.name;
      var bv = dirState.sortKey === 'status' ? b.acc.status : b.name;
      var cmp = String(av).localeCompare(String(bv));
      return dirState.sortDir === 'asc' ? cmp : -cmp;
    });

    var totalPages = Math.max(1, Math.ceil(filtered.length / dirState.pageSize));
    if (dirState.page > totalPages) dirState.page = totalPages;
    var slice = filtered.slice((dirState.page - 1) * dirState.pageSize, dirState.page * dirState.pageSize);
    var selIds = Object.keys(dirState.selected).filter(function (id) { return dirState.selected[id]; });

    root.innerHTML =
      renderHeader(
        'الدليل الموحد للمستخدمين والحسابات', 'Unified Users & Accounts Directory',
        'تمييز واضح بين هوية الشخص وحساب الدخول المستقل والشركة، مع عروض الجدول والبطاقات والشبكة.',
        'Clear distinction between Person identity, independent Login Account, and Company entity.',
        (SH.isSuperAdmin() ? '<a href="admin-create-account.html" class="acc-btn acc-btn-primary acc-btn-sm">+ ' + AW.esc(en ? 'Create Account' : 'إنشاء حساب') + '</a>' : '') +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="dir-export">' + AW.esc(en ? 'Export CSV' : 'تصدير بيانات الجدول') + '</button>' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="dir-cols-btn">' + AW.esc(en ? 'Columns' : 'الأعمدة') + '</button>'
      ) +
      '<section class="sls-card" style="margin-bottom:0.9rem;">' +
        '<div class="adm-acc-row-actions" style="flex-wrap:wrap;gap:0.55rem;margin-bottom:0.65rem;">' +
          SH.renderSearchBox('dir-q', dirState.q, en ? 'Search name, email, phone, company...' : 'ابحث بالاسم، البريد، الهاتف، أو الجهة...') +
          '<select id="dir-cat" class="adm-usr-select" aria-label="Category">' +
            '<option value="all">' + AW.esc(en ? 'All Types' : 'كل الأنواع') + '</option>' +
            ['admin', 'sales_employee', 'accounts_employee', 'other_employee', 'customer', 'company_rep', 'pending_applicant'].map(function (c) {
              return '<option value="' + c + '"' + (dirState.cat === c ? ' selected' : '') + '>' + AW.esc(catLabel(c, en)) + '</option>';
            }).join('') +
          '</select>' +
          '<select id="dir-status" class="adm-usr-select" aria-label="Status">' +
            '<option value="all">' + AW.esc(en ? 'All Statuses' : 'كل الحالات') + '</option>' +
            ['active', 'pending_activation', 'suspended', 'restricted', 'no_login'].map(function (s) {
              return '<option value="' + s + '"' + (dirState.status === s ? ' selected' : '') + '>' + AW.esc(statusLabel(s, en)) + '</option>';
            }).join('') +
          '</select>' +
          '<select id="dir-risk" class="adm-usr-select" aria-label="Risk">' +
            '<option value="all">' + AW.esc(en ? 'All Risk Levels' : 'كل مستويات المخاطر') + '</option>' +
            ['low', 'medium', 'high'].map(function (rk) {
              return '<option value="' + rk + '"' + (dirState.risk === rk ? ' selected' : '') + '>' + AW.esc(riskLabel(rk, en)) + '</option>';
            }).join('') +
          '</select>' +
        '</div>' +
        '<div class="adm-acc-row-actions" style="justify-content:space-between;flex-wrap:wrap;gap:0.5rem;">' +
          '<div class="adm-acc-row-actions">' +
            st.savedViews.map(function (vw) {
              return '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-view-id="' + vw.id + '">' + AW.esc(en ? vw.name_en : vw.name_ar) + '</button>';
            }).join('') +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="dir-reset-flt">' + AW.esc(en ? 'Reset' : 'إعادة ضبط') + '</button>' +
          '</div>' +
          '<div class="adm-acc-row-actions">' +
            ['table', 'cards', 'grid'].map(function (v) {
              return '<button type="button" class="acc-btn acc-btn-sm ' + (dirState.view === v ? 'acc-btn-primary' : 'acc-btn-secondary') + '" data-vmode="' + v + '">' + AW.esc(viewLabel(v, en)) + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
      '</section>' +
      (selIds.length ? (
        '<div class="adm-usr-bulk-bar">' +
          '<strong>' + AW.esc(en ? (selIds.length + ' accounts selected') : ('تم تحديد ' + selIds.length + ' حساب')) + '</strong>' +
          '<div class="adm-acc-row-actions">' +
            '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="dir-bulk-btn">' + AW.esc(en ? 'Bulk Actions' : 'إجراءات جماعية') + '</button>' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="dir-bulk-clear">' + AW.esc(en ? 'Clear Selection' : 'إلغاء التحديد') + '</button>' +
          '</div>' +
        '</div>'
      ) : '') +
      '<section class="sls-card">' +
        renderDirectoryBody(slice, dirState, en, SH, AW) +
        '<div class="adm-acc-row-actions" style="justify-content:space-between;margin-top:0.85rem;">' +
          '<span class="sls-card-desc">' + AW.esc(en ? ('Showing ' + slice.length + ' of ' + filtered.length + ' accounts') : ('عرض ' + slice.length + ' من أصل ' + filtered.length + ' حساب')) + '</span>' +
          '<div class="adm-acc-row-actions">' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="dir-prev"' + (dirState.page <= 1 ? ' disabled' : '') + '>' + AW.esc(en ? 'Prev' : 'السابق') + '</button>' +
            '<span style="font-size:0.8rem;font-weight:700;">' + dirState.page + ' / ' + totalPages + '</span>' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="dir-next"' + (dirState.page >= totalPages ? ' disabled' : '') + '>' + AW.esc(en ? 'Next' : 'التالي') + '</button>' +
          '</div>' +
        '</div>' +
      '</section>';

    bindDirectoryEvents(root, slice, filtered, selIds, D, SH, AW, en);
  }

  function renderDirectoryBody(slice, stDir, en, SH, AW) {
    if (!slice.length) {
      return '<div class="adm-usr-feed-item" style="text-align:center;padding:1.5rem;">' + AW.esc(en ? 'No matching user accounts found.' : 'لا توجد حسابات مطابقة لمعايير البحث.') + '</div>';
    }
    if (stDir.view === 'cards' || stDir.view === 'grid') {
      var cls = stDir.view === 'grid' ? 'adm-usr-cards-grid' : 'adm-usr-dir-grid';
      return '<div class="' + cls + '">' +
        slice.map(function (r) {
          var chk = !!stDir.selected[r.acc.id];
          return '<div class="adm-usr-dir-card">' +
            '<div class="adm-usr-kpi-top">' +
              '<label class="adm-usr-check-label"><input type="checkbox" class="adm-usr-check dir-row-cb" value="' + r.acc.id + '"' + (chk ? ' checked' : '') + '><strong>' + AW.esc(r.name) + '</strong></label>' +
              SH.statusPill(r.acc.status, en) +
            '</div>' +
            '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc((r.acc.username || (en ? 'No Login' : 'بدون حساب دخول')) + ' • ' + subTypeLabel(r.acc.sub_type, en)) + '</div>' +
            '<div style="font-size:0.8rem;">' + AW.esc(catLabel(r.acc.category, en) + ' — ' + r.org) + '</div>' +
            '<div class="adm-acc-row-actions" style="margin-top:auto;">' +
              '<a href="admin-user-profile.html?account=' + r.acc.id + '" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Profile' : 'الملف الشامل') + '</a>' +
              '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-capability="users.status" data-quick-status="' + r.acc.id + '">' + AW.esc(en ? 'Status' : 'الحالة') + '</button>' +
            '</div>' +
          '</div>';
        }).join('') +
      '</div>';
    }
    return '<div class="adm-usr-table-wrap" tabindex="0" role="region" aria-label="Users Directory Table">' +
      '<table class="adm-usr-table">' +
        '<thead><tr>' +
          '<th><input type="checkbox" id="dir-sel-all" class="adm-usr-check" aria-label="Select All"></th>' +
          '<th><button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-sort="name">' + AW.esc(en ? 'Person / Account' : 'الشخص / الحساب') + '</button></th>' +
          (stDir.cols.type ? '<th>' + AW.esc(en ? 'Type' : 'النوع') + '</th>' : '') +
          (stDir.cols.status ? '<th><button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-sort="status">' + AW.esc(en ? 'Status' : 'الحالة') + '</button></th>' : '') +
          (stDir.cols.role && SH.isSuperAdmin() ? '<th>' + AW.esc(en ? 'Role' : 'الدور الوظيفي') + '</th>' : '') +
          (stDir.cols.org ? '<th>' + AW.esc(en ? 'Dept / Company' : 'الإدارة / الشركة') + '</th>' : '') +
          (stDir.cols.linked ? '<th>' + AW.esc(en ? 'Linked' : 'مرتبطة') + '</th>' : '') +
          (stDir.cols.risk ? '<th>' + AW.esc(en ? 'Risk' : 'المخاطر') + '</th>' : '') +
          '<th>' + AW.esc(en ? 'Actions' : 'إجراءات') + '</th>' +
        '</tr></thead>' +
        '<tbody>' +
          slice.map(function (r) {
            var chk = !!stDir.selected[r.acc.id];
            return '<tr>' +
              '<td data-label="' + AW.esc(en ? 'Select' : 'تحديد') + '"><input type="checkbox" class="adm-usr-check dir-row-cb" value="' + r.acc.id + '"' + (chk ? ' checked' : '') + '></td>' +
              '<td data-label="' + AW.esc(en ? 'Identity' : 'الهوية') + '"><strong>' + AW.esc(r.name) + '</strong><div style="font-size:0.74rem;color:var(--color-text-muted);">' + AW.esc((r.acc.username || (en ? 'Offline Profile' : 'ملف بدون دخول')) + ' • ' + subTypeLabel(r.acc.sub_type, en)) + '</div></td>' +
              (stDir.cols.type ? '<td data-label="' + AW.esc(en ? 'Type' : 'النوع') + '">' + AW.esc(catLabel(r.acc.category, en)) + '</td>' : '') +
              (stDir.cols.status ? '<td data-label="' + AW.esc(en ? 'Status' : 'الحالة') + '">' + SH.statusPill(r.acc.status, en) + '</td>' : '') +
              (stDir.cols.role && SH.isSuperAdmin() ? '<td data-label="' + AW.esc(en ? 'Role' : 'الدور الوظيفي') + '">' + AW.esc(en ? r.role.name_en : r.role.name_ar) + '</td>' : '') +
              (stDir.cols.org ? '<td data-label="' + AW.esc(en ? 'Org' : 'الجهة') + '">' + AW.esc(r.org) + '</td>' : '') +
              (stDir.cols.linked ? '<td data-label="' + AW.esc(en ? 'Linked' : 'مرتبطة') + '"><span class="status-pill status-pill-slate">' + r.linkedCount + '</span></td>' : '') +
              (stDir.cols.risk ? '<td data-label="' + AW.esc(en ? 'Risk' : 'المخاطر') + '">' + SH.statusPill(r.acc.risk, en) + '</td>' : '') +
              '<td data-label="' + AW.esc(en ? 'Actions' : 'إجراءات') + '"><div class="adm-acc-row-actions">' +
                '<a href="admin-user-profile.html?account=' + r.acc.id + '" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Open' : 'فتح') + '</a>' +
                '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-capability="users.status" data-quick-status="' + r.acc.id + '">' + AW.esc(en ? 'Status' : 'الحالة') + '</button>' +
                // Creating accounts is an explicit grant the Super Admin sets on one
                // administrator at a time. The control exists only where the grant
                // can be given, and the server decides it either way.
                (SH.isSuperAdmin() && r.acc.is_admin
                  ? '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-creation-grant="' + r.acc.id + '" data-granted="' + (r.acc.can_create_accounts ? '1' : '0') + '">' +
                    AW.esc((r.acc.can_create_accounts ? (en ? 'Creation: allowed' : 'إنشاء الحسابات: مسموح') : (en ? 'Creation: not granted' : 'إنشاء الحسابات: غير مسموح'))) + '</button>'
                  : '') +
                // The standard set, applied to this one account in one press. The
                // sets are rows the Super Admin can read and edit; nothing here
                // grants anything automatically.
                (SH.isSuperAdmin() && ['admin', 'sales_employee', 'accounts_employee'].indexOf(r.acc.role_id === 'ROL-SUPER' ? 'admin' : (r.acc.category === 'sales_employee' ? 'sales_employee' : (r.acc.category === 'accounts_employee' ? 'accounts_employee' : ''))) !== -1
                  ? '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-apply-set="' + r.acc.id + '" data-apply-role="' + AW.esc(r.acc.category || 'admin') + '">' +
                    AW.esc(en ? 'Permission set' : 'مجموعة الصلاحيات') + '</button>'
                  : '') +
                // One capability at a time, for the cases a set does not fit.
                (SH.isSuperAdmin() && r.acc.category !== 'customer' && r.acc.category !== 'company_rep' && r.acc.category !== 'pending_applicant'
                  ? '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-edit-grants="' + r.acc.id + '">' +
                    AW.esc(en ? 'Permissions' : 'الصلاحيات') + '</button>'
                  : '') +
              '</div></td>' +
            '</tr>';
          }).join('') +
        '</tbody>' +
      '</table>' +
    '</div>';
  }

  function bindDirectoryEvents(root, slice, filtered, selIds, D, SH, AW, en) {
    var qEl = document.getElementById('dir-q');
    if (qEl) qEl.addEventListener('input', function () { dirState.q = qEl.value; dirState.page = 1; renderDirectory(); });
    var qClr = document.getElementById('dir-q-clear');
    if (qClr) qClr.addEventListener('click', function () { dirState.q = ''; renderDirectory(); });
    ['dir-cat', 'dir-status', 'dir-risk'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('change', function () {
        dirState[id.replace('dir-', '')] = el.value;
        dirState.page = 1;
        renderDirectory();
      });
    });
    root.querySelectorAll('[data-vmode]').forEach(function (b) {
      b.addEventListener('click', function () { dirState.view = b.getAttribute('data-vmode'); renderDirectory(); });
    });
    root.querySelectorAll('[data-sort]').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-sort');
        dirState.sortDir = dirState.sortKey === k && dirState.sortDir === 'asc' ? 'desc' : 'asc';
        dirState.sortKey = k;
        renderDirectory();
      });
    });
    root.querySelectorAll('[data-view-id]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-view-id');
        dirState.status = id === 'VW-ALL' ? 'active' : 'all';
        dirState.risk = id === 'VW-RISK' ? 'high' : 'all';
        dirState.page = 1;
        renderDirectory();
      });
    });
    var rst = document.getElementById('dir-reset-flt');
    if (rst) rst.addEventListener('click', function () { dirState.q = ''; dirState.cat = 'all'; dirState.status = 'all'; dirState.risk = 'all'; dirState.page = 1; renderDirectory(); });

    var prev = document.getElementById('dir-prev'), next = document.getElementById('dir-next');
    if (prev) prev.addEventListener('click', function () { if (dirState.page > 1) { dirState.page--; renderDirectory(); } });
    if (next) next.addEventListener('click', function () { dirState.page++; renderDirectory(); });

    var selAll = document.getElementById('dir-sel-all');
    if (selAll) {
      var onPageSel = slice.filter(function (r) { return !!dirState.selected[r.acc.id]; }).length;
      selAll.checked = slice.length > 0 && onPageSel === slice.length;
      selAll.indeterminate = onPageSel > 0 && onPageSel < slice.length;
      selAll.addEventListener('change', function () {
        slice.forEach(function (r) { dirState.selected[r.acc.id] = selAll.checked; });
        renderDirectory();
      });
    }
    root.querySelectorAll('.dir-row-cb').forEach(function (cb) {
      cb.addEventListener('change', function () { dirState.selected[cb.value] = cb.checked; renderDirectory(); });
    });

    var clrSel = document.getElementById('dir-bulk-clear');
    if (clrSel) clrSel.addEventListener('click', function () { dirState.selected = {}; renderDirectory(); });

    var bulkBtn = document.getElementById('dir-bulk-btn');
    if (bulkBtn) bulkBtn.addEventListener('click', function () {
      SH.openModal(
        en ? 'Bulk Action Preview' : 'معاينة العملية الجماعية',
        '<p class="sls-card-desc">' + AW.esc(en ? ('Selected: ' + selIds.length + ' accounts. Super Admin accounts are protected.') : ('المحدد: ' + selIds.length + ' حساب. حسابات Super Admin محمية ولا تتأثر.')) + '</p>' +
        '<select id="blk-act" class="adm-usr-select" style="width:100%;margin-bottom:0.65rem;">' +
          '<option value="activate">' + AW.esc(en ? 'Activate Selected' : 'تفعيل المحدد') + '</option>' +
          '<option value="suspend">' + AW.esc(en ? 'Temporarily Suspend' : 'إيقاف مؤقت') + '</option>' +
          '<option value="restrict">' + AW.esc(en ? 'Restrict Access' : 'تقييد الوصول') + '</option>' +
        '</select>' +
        '<textarea id="blk-rsn" class="adm-usr-textarea" placeholder="' + AW.esc(en ? 'Administrative reason (logged in audit)...' : 'السبب الإداري (يسجل في التدقيق)...') + '"></textarea>',
        '<button type="button" class="acc-btn acc-btn-secondary" id="blk-x">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
        '<button type="button" class="acc-btn acc-btn-primary" id="blk-go">' + AW.esc(en ? 'Execute Bulk Action' : 'تنفيذ العملية الجماعية') + '</button>',
        function (dlg) {
          dlg.querySelector('#blk-x').addEventListener('click', SH.closeModal);
          dlg.querySelector('#blk-go').addEventListener('click', function () {
            var go = dlg.querySelector('#blk-go');
            go.disabled = true;
            AW.apiFetch('/api/admin/users/bulk', {
              method: 'POST',
              body: JSON.stringify({
                ids: selIds,
                action: dlg.querySelector('#blk-act').value,
                reason: dlg.querySelector('#blk-rsn').value.trim()
              })
            }).then(function (res) {
              dirState.selected = {};
              SH.closeModal();
              var affected = (res && res.affected) || 0;
              var skipped = (res && res.skipped) || 0;
              AW.showToast(en
                ? ('Updated ' + affected + ' accounts' + (skipped ? ', ' + skipped + ' left alone' : '') + '.')
                : ('تم تحديث ' + AW.formatNumber(affected) + ' حساب' + (skipped ? '، وتُركت ' + AW.formatNumber(skipped) + ' دون تغيير' : '') + '.'));
              return D.syncFromBackend().catch(function () {}).then(function () { renderDirectory(); });
            }).catch(function (err) {
              go.disabled = false;
              AW.showToast((en ? 'Not applied: ' : 'لم تُطبَّق: ') + ((err && err.message) || '—'));
            });
          });
        }
      );
    });

    // One capability at a time. The list is the server's own list, with the reserved
    // ones shown and locked, because a reviewer should see what no grant can hand out.
    root.querySelectorAll('[data-edit-grants]').forEach(function (b) {
      b.addEventListener('click', function () {
        var userId = b.getAttribute('data-edit-grants');
        Promise.all([
          AW.apiFetch('/api/admin/permissions/capabilities', { method: 'GET' }),
          AW.apiFetch('/api/admin/permissions/grants?user_id=' + encodeURIComponent(userId), { method: 'GET' })
        ]).then(function (both) {
          var all = (both[0] && both[0].capabilities) || [];
          var held = ((both[1] && both[1].grants) || []).map(function (g) { return g.capability; });
          var groups = {};
          all.forEach(function (c) { (groups[c.group] = groups[c.group] || []).push(c); });
          var body = '<p class="sls-card-desc">' + AW.esc(en
            ? 'A capability is allowed only where a grant says so. The locked ones are the Super Admin\'s own decisions and no grant can hand them out.'
            : 'الصلاحية مسموحة فقط لو فيه منح صريح. المقفولة دي قرارات مدير النظام الأعلى ومفيش منح يسلّمها.') + '</p>';
          Object.keys(groups).sort().forEach(function (g) {
            body += '<div style="margin-top:0.6rem;"><strong style="font-size:0.85rem;">' + AW.esc(g) + '</strong>';
            groups[g].forEach(function (c) {
              var isHeld = held.indexOf(c.name) !== -1;
              body += '<label style="display:flex;gap:0.5rem;align-items:flex-start;margin:0.25rem 0;font-size:0.82rem;">' +
                '<input type="checkbox" data-grant-cap="' + AW.esc(c.name) + '"' + (isHeld ? ' checked' : '') + (c.reserved ? ' disabled' : '') + '>' +
                '<span><strong>' + AW.esc(c.name) + '</strong>' + (c.reserved ? ' ' + AW.esc(en ? '(Super Admin only)' : '(مدير النظام الأعلى فقط)') : '') +
                '<br><span style="opacity:0.75;">' + AW.esc(c.description) + '</span></span></label>';
            });
            body += '</div>';
          });
          SH.openModal(en ? 'Permissions' : 'الصلاحيات', body,
            '<button type="button" class="acc-btn acc-btn-secondary" id="grants-x">' + AW.esc(en ? 'Close' : 'إغلاق') + '</button>' +
            '<button type="button" class="acc-btn acc-btn-primary" id="grants-save">' + AW.esc(en ? 'Save' : 'حفظ') + '</button>',
            function (dlg) {
              dlg.querySelector('#grants-x').addEventListener('click', SH.closeModal);
              dlg.querySelector('#grants-save').addEventListener('click', function () {
                var boxes = Array.from(dlg.querySelectorAll('[data-grant-cap]')).filter(function (x) { return !x.disabled; });
                var wanted = boxes.filter(function (x) { return x.checked; }).map(function (x) { return x.getAttribute('data-grant-cap'); });
                var granted = boxes.filter(function (x) { return x.checked && held.indexOf(x.getAttribute('data-grant-cap')) === -1; }).map(function (x) { return x.getAttribute('data-grant-cap'); });
                var revoked = boxes.filter(function (x) { return !x.checked && held.indexOf(x.getAttribute('data-grant-cap')) !== -1; }).map(function (x) { return x.getAttribute('data-grant-cap'); });
                var work = granted.map(function (cap) {
                  return AW.apiFetch('/api/admin/permissions/grants', { method: 'POST', body: JSON.stringify({ user_id: userId, capability: cap }) });
                }).concat(revoked.map(function (cap) {
                  return AW.apiFetch('/api/admin/permissions/grants/revoke', { method: 'POST', body: JSON.stringify({ user_id: userId, capability: cap }) });
                }));
                Promise.all(work).then(function () {
                  AW.showToast(en ? ('Saved. Held: ' + wanted.length) : ('تم الحفظ. الصلاحيات: ' + wanted.length));
                  SH.closeModal();
                }).catch(function (err) {
                  AW.showToast((en ? 'Not saved: ' : 'لم يُحفظ: ') + ((err && err.message) || 'REQUEST_FAILED'));
                });
              });
            });
        }).catch(function (err) {
          AW.showToast((en ? 'Could not read the permissions: ' : 'تعذّر قراءة الصلاحيات: ') + ((err && err.message) || 'REQUEST_FAILED'));
        });
      });
    });

    // Applying a standard set: one account, one press, the set's own rows.
    root.querySelectorAll('[data-apply-set]').forEach(function (b) {
      b.addEventListener('click', function () {
        var userId = b.getAttribute('data-apply-set');
        var role = b.getAttribute('data-apply-role') || '';
        AW.apiFetch('/api/admin/permissions/sets', { method: 'GET' }).then(function (res) {
          var sets = ((res && res.sets) || []).filter(function (set) {
            // A 'super_admin' row carries no set of its own: the tier holds
            // everything, so only role admin and the two staff roles get one.
            return set.role_id === role || (role === 'admin' && set.role_id === 'admin');
          });
          if (!sets.length) {
            AW.showToast(en ? 'No standard set exists for this role yet.' : 'لا توجد مجموعة صلاحيات قياسية لهذا الدور بعد.');
            return;
          }
          SH.openModal(en ? 'Apply a standard set' : 'تطبيق مجموعة صلاحيات',
            '<p class="sls-card-desc">' + AW.esc(en
              ? 'One account, one press. The set is the list of capabilities this person will hold, and every grant names the set it came from.'
              : 'حساب واحد بضغطة واحدة. المجموعة هي قائمة الصلاحيات التي سيحملها هذا الشخص، وكل منح بيسجل المجموعة اللي جاء منها.') + '</p>' +
            '<select id="apply-set-id" class="adm-usr-select" style="width:100%;">' +
              sets.map(function (set) {
                return '<option value="' + AW.esc(set.id) + '">' + AW.esc((en ? set.title_en : set.title_ar) + ' — ' + set.capabilities.length) + '</option>';
              }).join('') +
            '</select>',
            '<button type="button" class="acc-btn acc-btn-secondary" id="apply-set-x">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
            '<button type="button" class="acc-btn acc-btn-primary" id="apply-set-go">' + AW.esc(en ? 'Apply' : 'تطبيق') + '</button>',
            function (dlg) {
              dlg.querySelector('#apply-set-x').addEventListener('click', SH.closeModal);
              dlg.querySelector('#apply-set-go').addEventListener('click', function () {
                var setId = dlg.querySelector('#apply-set-id').value;
                AW.apiFetch('/api/admin/permissions/sets/' + encodeURIComponent(setId) + '/apply', {
                  method: 'POST', body: JSON.stringify({ user_id: userId })
                }).then(function (out) {
                  var n = ((out && out.result && out.result.granted) || []).length;
                  AW.showToast(en ? ('Granted ' + n + ' capabilities.') : ('تم منح ' + n + ' صلاحية.'));
                  SH.closeModal();
                }).catch(function (err) {
                  AW.showToast((en ? 'Not applied: ' : 'لم تُطبّق: ') + ((err && err.message) || 'REQUEST_FAILED'));
                });
              });
            });
        }).catch(function (err) {
          AW.showToast((en ? 'Could not read the sets: ' : 'تعذّر قراءة المجموعات: ') + ((err && err.message) || 'REQUEST_FAILED'));
        });
      });
    });

    // The creation grant: one press, one administrator, the Super Admin's alone.
    root.querySelectorAll('[data-creation-grant]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-creation-grant');
        var granted = b.getAttribute('data-granted') === '1';
        b.disabled = true;
        AW.apiFetch('/api/admin/users/' + encodeURIComponent(id) + '/creation-permission', {
          method: 'POST',
          body: JSON.stringify({ can_create: !granted })
        }).then(function () {
          AW.showToast(granted
            ? (en ? 'The creation right is withdrawn.' : 'تم سحب صلاحية إنشاء الحسابات.')
            : (en ? 'The creation right is granted.' : 'تم منح صلاحية إنشاء الحسابات.'));
          return D.syncFromBackend();
        }).then(function () {
          renderDirectory();
        }).catch(function (err) {
          b.disabled = false;
          AW.showToast((en ? 'Not changed: ' : 'لم تتغير: ') + ((err && err.message) || 'REQUEST_FAILED'));
        });
      });
    });

    root.querySelectorAll('[data-quick-status]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-quick-status');
        SH.openModal(
          en ? ('Change Account Status — ' + id) : ('تغيير حالة الحساب — ' + id),
          '<select id="qs-st" class="adm-usr-select" style="width:100%;margin-bottom:0.65rem;">' +
            ['active', 'pending_activation', 'suspended', 'restricted', 'deactivated'].map(function (s) { return '<option value="' + s + '">' + AW.esc(statusLabel(s, en)) + '</option>'; }).join('') +
          '</select><textarea id="qs-rsn" class="adm-usr-textarea" placeholder="' + AW.esc(en ? 'Reason for status change...' : 'سبب تغيير الحالة...') + '"></textarea>',
          '<button type="button" class="acc-btn acc-btn-secondary" id="qs-x">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
          '<button type="button" class="acc-btn acc-btn-primary" id="qs-save">' + AW.esc(en ? 'Apply' : 'تطبيق') + '</button>',
          function (dlg) {
            dlg.querySelector('#qs-x').addEventListener('click', SH.closeModal);
            dlg.querySelector('#qs-save').addEventListener('click', function () {
              D.changeAccountStatus(id, dlg.querySelector('#qs-st').value, dlg.querySelector('#qs-rsn').value.trim(), true).then(function (res) {
                if (!res || !res.ok) { AW.showToast((en ? 'Not changed: ' : 'لم تتغير الحالة: ') + userFailure(res && res.error, en)); return; }
                SH.closeModal();
                AW.showToast(en ? 'Status updated.' : 'تم تحديث الحالة.');
                renderDirectory();
              });
            });
          }
        );
      });
    });

    var exp = document.getElementById('dir-export');
    if (exp) exp.addEventListener('click', function () {
      SH.downloadCsv('miqat-users-directory.csv', [['AccountID', 'PersonID', 'Name', 'Category', 'Status', 'Org']].concat(
        filtered.map(function (r) { return [r.acc.id, r.person.id, r.name, r.acc.category, r.acc.status, r.org]; })
      ));
      AW.showToast(en ? 'CSV exported.' : 'تم تصدير ملف CSV.');
    });

    var colsBtn = document.getElementById('dir-cols-btn');
    if (colsBtn) colsBtn.addEventListener('click', function () {
      var colNames = {
        type: en ? 'Type' : 'النوع', status: en ? 'Status' : 'الحالة',
        role: en ? 'Role' : 'الدور الوظيفي', org: en ? 'Dept / Company' : 'الإدارة / الشركة',
        linked: en ? 'Linked Accounts' : 'الحسابات المرتبطة', risk: en ? 'Risk Level' : 'المخاطر'
      };
      SH.openModal(en ? 'Customize Table Columns' : 'تخصيص أعمدة الجدول',
        Object.keys(dirState.cols).filter(function (k) { return k !== 'role' || SH.isSuperAdmin(); }).map(function (k) {
          return '<label class="adm-usr-check-label" style="display:flex;"><input type="checkbox" class="adm-usr-check col-cb" value="' + k + '"' + (dirState.cols[k] ? ' checked' : '') + '><span>' + AW.esc(colNames[k] || k) + '</span></label>';
        }).join(''),
        '<button type="button" class="acc-btn acc-btn-primary" id="col-ok">' + AW.esc(en ? 'Apply' : 'تطبيق') + '</button>',
        function (dlg) {
          dlg.querySelector('#col-ok').addEventListener('click', function () {
            dlg.querySelectorAll('.col-cb').forEach(function (c) { dirState.cols[c.value] = c.checked; });
            SH.closeModal();
            renderDirectory();
          });
        }
      );
    });
  }

  /* --------------------------------------------------------------------------
     PHASE 4: CATEGORY WORKSPACES (Employees, Customers, Companies & Reps, Admins)
     -------------------------------------------------------------------------- */
  function renderEmployees() {
    if (!liveDepts.loaded && !liveDepts.loading) {
      loadDepartments(function () { if (window.location.pathname.indexOf('admin-users-employees') !== -1) renderEmployees(); });
    }
    var root = document.getElementById('usr-page-root');
    var AW = window.AdminWorkspace, D = window.AdminUsersData, SH = window.AdminUsersShell;
    var en = AW.isEn(), st = D.getState();
    var emps = st.accounts.filter(function (a) { return a.category.indexOf('employee') >= 0 || a.category === 'pending_applicant'; });

    root.innerHTML =
      renderHeader('مساحة الموظفين والهيكل التنظيمي', 'Employees Workspace & Org Structure',
        'موظفو المبيعات بحسابات فردية وموظفو الحسابات بنموذج الحساب المشترك والنسب الفردي، مع دعم تعدد الإدارات.',
        'Preserves individual Sales logins and shared Accounts login attribution, supporting multi-department membership.',
        '<a href="admin-sales-employees.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Sales Operations' : 'عمليات المبيعات') + '</a>') +
      '<section class="sls-card" style="margin-bottom:0.9rem;">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(en ? 'Departments & Organizational Teams' : 'الإدارات والفرق التنظيمية') + '</h2>' +
        '<div class="adm-usr-3col">' +
          (liveDepts.loaded
            ? ((liveDepts.items || []).length
              ? liveDepts.items.map(function (d) {
                  return '<div class="adm-usr-cat-card">' +
                    '<strong>' + AW.esc(en ? d.name_en : d.name_ar) + '</strong>' +
                    '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(en ? (d.member_count + ' member(s) recorded') : (AW.formatNumber(d.member_count) + ' عضو مسجل')) + '</div>' +
                  '</div>';
                }).join('')
              : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No department is on record yet.' : 'مفيش إدارات مسجلة لسه.') + '</p>')
            : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'Reading the departments...' : 'بيقرا الإدارات...') + '</p>') +
        '</div>' +
      '</section>' +
      '<section class="sls-card">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(en ? 'Unified Employee Accounts' : 'دليل حسابات الموظفين الموحد') + '</h2>' +
        '<div class="adm-usr-dir-grid">' +
          emps.map(function (a) {
            var p = D.getPerson(st, a.person_id) || {};
            var dep = D.getDept(st, a.department_id);
            var sec = (a.secondary_departments || []).map(function (id) { var sd = D.getDept(st, id); return sd ? (en ? sd.name_en : sd.name_ar) : id; });
            return '<div class="adm-usr-dir-card">' +
              '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? p.name_en : p.name_ar) + '</strong>' + SH.statusPill(a.status, en) + '</div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(a.id + ' • ' + (dep ? (en ? dep.name_en : dep.name_ar) : '-') + (sec.length ? ' (+ ' + sec.join(', ') + ')' : '')) + '</div>' +
              '<div style="font-size:0.78rem;">' + AW.esc(a.attr_mode === 'shared_desk_attribution' ? (en ? 'Shared Accounts Login + Individual Attribution' : 'حساب قسم الحسابات المشترك + نسب فردي') : (en ? 'Individual Login Account' : 'حساب دخول فردي')) + '</div>' +
              '<div class="adm-acc-row-actions"><a href="admin-user-profile.html?account=' + a.id + '" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Employee Profile' : 'ملف الموظف') + '</a></div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>';
  }

  function renderCustomers() {
    var root = document.getElementById('usr-page-root');
    var AW = window.AdminWorkspace, D = window.AdminUsersData, SH = window.AdminUsersShell;
    var en = AW.isEn(), st = D.getState();
    var custs = st.accounts.filter(function (a) { return a.category === 'customer'; });

    root.innerHTML =
      renderHeader('مساحة العملاء وهويات الحجز', 'Customers Workspace',
        'الفصل بين العملاء ذوي حسابات الدخول والعملاء المسجلين بدون حساب دخول، مع ربط الحسابات لاحقاً.',
        'Distinguishes portal customers with login accounts from offline sales-registered customers.',
        '<a href="admin-sales-customers.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Sales CRM Customers' : 'عملاء المبيعات') + '</a>') +
      '<section class="sls-card"><div class="adm-usr-dir-grid">' +
        custs.map(function (a) {
          var p = D.getPerson(st, a.person_id) || {};
          var linked = st.accounts.filter(function (x) { return x.person_id === a.person_id; }).length;
          return '<div class="adm-usr-dir-card">' +
            '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? p.name_en : p.name_ar) + '</strong>' + SH.statusPill(a.status, en) + '</div>' +
            '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(p.phone + ' • ' + p.email) + '</div>' +
            '<div style="font-size:0.78rem;">' + AW.esc(en ? ('Linked Accounts: ' + linked + (a.status === 'no_login' ? ' • Eligible for later login provisioning' : '')) : ('الحسابات المرتبطة: ' + linked + (a.status === 'no_login' ? ' • قابل لإنشاء حساب دخول لاحقاً' : ''))) + '</div>' +
            '<div class="adm-acc-row-actions"><a href="admin-user-profile.html?account=' + a.id + '" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Customer Profile' : 'ملف العميل') + '</a></div>' +
          '</div>';
        }).join('') +
      '</div></section>';
  }

  function renderCompaniesReps() {
    if (!liveDel.loaded && !liveDel.loading) {
      loadDelegations(function () { if (window.location.pathname.indexOf('admin-users-companies-reps') !== -1) renderCompaniesReps(); });
    }
    var root = document.getElementById('usr-page-root');
    var AW = window.AdminWorkspace, D = window.AdminUsersData, SH = window.AdminUsersShell;
    var en = AW.isEn(), st = D.getState();
    var reps = st.accounts.filter(function (a) { return a.category === 'company_rep'; });

    root.innerHTML =
      renderHeader('الشركات والممثلون والتفويضات', 'Companies, Representatives & Delegations',
        'فصل تام بين كيان الشركة وحسابات الممثلين، مع صلاحيات الفروع وتفويضات الممثلين وتضارب المصالح.',
        'Strict separation between Company entities and Representative logins, branch access, and conflict detection.',
        '<a href="admin-companies-portfolio.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Companies Portfolio' : 'دليل الشركات') + '</a>') +
      '<section class="sls-card" style="margin-bottom:0.9rem;">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(en ? 'Company Representatives' : 'ممثلو الشركات') + '</h2>' +
        '<div class="adm-usr-dir-grid">' +
          reps.map(function (a) {
            var p = D.getPerson(st, a.person_id) || {};
            var c = D.getCompany(st, a.company_id) || {};
            return '<div class="adm-usr-dir-card">' +
              '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? p.name_en : p.name_ar) + '</strong>' + SH.statusPill(a.status, en) + '</div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc((en ? c.name_en : c.name_ar) + ' • ' + subTypeLabel(a.sub_type, en)) + '</div>' +
              (a.risk === 'high' ? '<span class="status-pill status-pill-amber">' + AW.esc(en ? 'Conflict / Security Flag' : 'تنبيه تضارب / أمني') + '</span>' : '') +
              '<div class="adm-acc-row-actions"><a href="admin-user-profile.html?account=' + a.id + '" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Manage Rep' : 'إدارة الممثل') + '</a></div>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>' +
      '<section class="sls-card">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(en ? 'Active & Expiring Delegations' : 'التفويضات النشطة وقريبة الانتهاء') + '</h2>' +
        '<div class="adm-usr-2col">' +
          (liveDel.loaded
            ? ((liveDel.items || []).length
              ? liveDel.items.map(function (d) {
                  return '<div class="adm-usr-feed-item">' +
                    '<div class="adm-usr-kpi-top"><strong>' + AW.esc((d.delegator_name || '—') + ' → ' + (d.delegate_name || '—')) + '</strong>' + SH.statusPill(d.status, en) + '</div>' +
                    '<div style="font-size:0.78rem;color:var(--color-text-muted);margin:0.3rem 0;">' + AW.esc((d.scope || '—') + (d.expires_at ? ' • ' + AW.formatDateTime(d.expires_at) : '')) + '</div>' +
                    (d.status === 'active'
                      ? '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" data-rev-del="' + AW.esc(d.id) + '">' + AW.esc(en ? 'Revoke' : 'سحب التفويض') + '</button>'
                      : '') +
                  '</div>';
                }).join('')
              : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No delegation is on record.' : 'لا يوجد تفويض مسجل.') + '</p>')
            : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'Reading the delegations...' : 'جارٍ قراءة التفويضات...') + '</p>') +
        '</div>' +
      '</section>';

    root.querySelectorAll('[data-rev-del]').forEach(function (b) {
      b.addEventListener('click', function () {
        b.disabled = true;
        AW.apiFetch('/api/admin/delegations/' + encodeURIComponent(b.getAttribute('data-rev-del')) + '/revoke', {
          method: 'POST',
          body: JSON.stringify({ reason: '' })
        }).then(function () {
          AW.showToast(en ? 'Delegation revoked.' : 'تم سحب التفويض.');
          // Read the list again so the row shows its new state instead of keeping
          // a revoke button on a delegation that is already revoked.
          liveDel.loaded = false;
          renderCompaniesReps();
        }).catch(function (err) {
          b.disabled = false;
          AW.showToast((en ? 'Not revoked: ' : 'لم يُسحب: ') + ((err && err.message) || '—'));
        });
      });
    });
  }

  function renderAdmins() {
    var root = document.getElementById('usr-page-root');
    var AW = window.AdminWorkspace, D = window.AdminUsersData, SH = window.AdminUsersShell;
    var en = AW.isEn(), st = D.getState();
    var adms = st.accounts.filter(function (a) { return a.category === 'admin'; });

    root.innerHTML =
      renderHeader('حسابات الإدارة والحماية من تصعيد الصلاحيات', 'Admin Accounts & Privilege Protection',
        'حماية تصعيد الصلاحيات: لا يمكن لأي مسؤول عادي منح نفسه صلاحيات أعلى دون اعتماد Super Admin.',
        'Privilege Escalation Protection: regular Admins cannot self-elevate; sensitive changes require Super Admin approval.') +
      '<section class="sls-card"><div class="adm-usr-dir-grid">' +
        adms.map(function (a) {
          var p = D.getPerson(st, a.person_id) || {};
          var r = D.getRole(st, a.role_id) || {};
          return '<div class="adm-usr-dir-card">' +
            '<div class="adm-usr-kpi-top"><strong>' + AW.esc(en ? p.name_en : p.name_ar) + '</strong>' + SH.statusPill(a.status, en) + '</div>' +
            '<div style="font-size:0.8rem;">' + AW.esc(SH.isSuperAdmin() ? (en ? r.name_en : r.name_ar) : subTypeLabel(a.sub_type, en)) + '</div>' +
            '<div style="font-size:0.76rem;color:var(--color-text-muted);">' + AW.esc(en ? ('2FA: ' + (a.mfa ? 'Enabled' : 'Disabled') + ' • ' + (a.sub_type === 'super_admin' ? 'Super Admin Authority' : 'Requires Super Admin for elevation')) : ('التحقق الثنائي: ' + (a.mfa ? 'مفعل' : 'غير مفعل') + ' • ' + (a.sub_type === 'super_admin' ? 'صلاحية مدير النظام الأعلى' : 'الترقية تتطلب موافقة مدير النظام الأعلى'))) + '</div>' +
            '<div class="adm-acc-row-actions"><a href="admin-user-profile.html?account=' + a.id + '" class="acc-btn acc-btn-primary acc-btn-sm">' + AW.esc(en ? 'Admin Profile' : 'ملف المسؤول') + '</a></div>' +
          '</div>';
        }).join('') +
      '</div></section>';
  }

  /* --------------------------------------------------------------------------
     PHASE 5: COMPREHENSIVE PROFILE & IDENTITY MANAGEMENT
     -------------------------------------------------------------------------- */
  function renderProfile() {
    var root = document.getElementById('usr-page-root');
    var AW = window.AdminWorkspace, D = window.AdminUsersData, SH = window.AdminUsersShell;
    var en = AW.isEn(), st = D.getState();
    var accId = null;
    try { accId = new URLSearchParams(window.location.search).get('account'); } catch (_) {}
    var acc = st.accounts.find(function (a) { return a.id === accId; }) || st.accounts[0];
    var person = D.getPerson(st, acc.person_id) || st.persons[0];
    var linkedAccs = st.accounts.filter(function (a) { return a.person_id === person.id; });
    var role = D.getRole(st, acc.role_id) || {};
    var logs = st.auditLogs.filter(function (l) { return l.target === acc.id || l.target === person.id; });

    root.innerHTML =
      renderHeader(
        'الملف الشامل: ' + person.name_ar, 'Identity & Account Profile: ' + person.name_en,
        'عرض موحد لهوية الشخص مع إبقاء كل حساب دخول وسجلاته مستقلة تماماً.',
        'Unified Person view while keeping every linked Login Account and history strictly independent.',
        '<a href="admin-users-directory.html" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Back to Directory' : 'العودة للدليل') + '</a>'
      ) +
      '<div class="adm-usr-2col" style="margin-bottom:0.9rem;">' +
        '<section class="sls-card">' +
          '<h2 class="sls-card-title" style="margin-bottom:0.55rem;">' + AW.esc(en ? 'Person Identity (Record)' : 'هوية الشخص (السجل الأساسي)') + '</h2>' +
          '<div class="adm-usr-2col">' +
            '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Reference ID' : 'المعرف المرجعي') + '</span><strong>' + AW.esc(person.id) + '</strong></div>' +
            '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Phone / Email' : 'الهاتف / البريد') + '</span><strong>' + AW.esc(person.phone + ' • ' + person.email) + '</strong></div>' +
            '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'City' : 'المدينة') + '</span><strong>' + AW.esc(en ? person.city_en : person.city_ar) + '</strong></div>' +
            '<div class="adm-det-kv"><span class="sls-card-desc">' + AW.esc(en ? 'Lifecycle' : 'حالة الهوية') + '</span><strong>' + AW.esc(statusLabel(person.lifecycle, en)) + '</strong></div>' +
          '</div>' +
          '<p class="sls-card-desc" style="margin-top:0.6rem;">' + AW.esc(en ? person.notes_en : person.notes_ar) + '</p>' +
        '</section>' +
        '<section class="sls-card">' +
          '<div class="adm-usr-kpi-top"><h2 class="sls-card-title">' + AW.esc(en ? ('Account: ' + (acc.username || acc.id)) : ('الحساب: ' + (acc.username || 'ملف بدون دخول'))) + '</h2>' + SH.statusPill(acc.status, en) + '</div>' +
          '<div style="font-size:0.82rem;margin:0.5rem 0;">' + AW.esc(catLabel(acc.category, en) + ' • ' + (SH.isSuperAdmin() ? ((role && (en ? role.name_en : role.name_ar)) || subTypeLabel(acc.sub_type, en)) : subTypeLabel(acc.sub_type, en))) + '</div>' +
          '<div class="adm-acc-row-actions" style="flex-wrap:wrap;margin-top:0.65rem;">' +
            '<button type="button" class="acc-btn acc-btn-primary acc-btn-sm" id="prf-status-btn">' + AW.esc(en ? 'Lifecycle Transition' : 'تغيير حالة الحساب') + '</button>' +
            '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="prf-close-btn">' + AW.esc(en ? 'Closure & Retention Review' : 'إغلاق وحفظ السجلات') + '</button>' +
          '</div>' +
        '</section>' +
      '</div>' +
      '<section class="sls-card" style="margin-bottom:0.9rem;">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.55rem;">' + AW.esc(en ? ('Independent Linked Accounts (' + linkedAccs.length + ')') : ('الحسابات المستقلة المرتبطة بهذه الهوية (' + linkedAccs.length + ')')) + '</h2>' +
        '<div class="adm-usr-dir-grid">' +
          linkedAccs.map(function (la) {
            return '<div class="adm-usr-dir-card">' +
              '<div class="adm-usr-kpi-top"><strong>' + AW.esc(la.id) + '</strong>' + SH.statusPill(la.status, en) + '</div>' +
              '<div style="font-size:0.78rem;color:var(--color-text-muted);">' + AW.esc(catLabel(la.category, en) + ' • ' + (la.username || '-')) + '</div>' +
              '<a href="admin-user-profile.html?account=' + la.id + '" class="acc-btn acc-btn-secondary acc-btn-sm">' + AW.esc(en ? 'Switch View' : 'عرض هذا الحساب') + '</a>' +
            '</div>';
          }).join('') +
        '</div>' +
      '</section>' +
      '<section class="sls-card">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.55rem;">' + AW.esc(en ? 'Account Activity & Audit History' : 'سجل نشاط وتدقيق الحساب') + '</h2>' +
        (logs.length ? logs.map(function (l) {
          return '<div class="adm-usr-feed-item" style="margin-bottom:0.45rem;"><strong>' + AW.esc(en ? l.action_en : l.action_ar) + '</strong><div style="font-size:0.75rem;color:var(--color-text-muted);">' + AW.esc(AW.formatDateTime(l.at)) + '</div></div>';
        }).join('') : '<p class="sls-card-desc">' + AW.esc(en ? 'No recent audit entries for this account.' : 'لا توجد سجلات حديثة لهذا الحساب.') + '</p>') +
      '</section>';

    var stBtn = document.getElementById('prf-status-btn');
    if (stBtn) stBtn.addEventListener('click', function () {
      SH.openModal(en ? 'Account Lifecycle Transition' : 'تغيير حالة دورة حياة الحساب',
        '<select id="lf-st" class="adm-usr-select" style="width:100%;margin-bottom:0.65rem;">' +
          ['active', 'pending_activation', 'suspended', 'restricted', 'locked', 'deactivated'].map(function (s) { return '<option value="' + s + '"' + (acc.status === s ? ' selected' : '') + '>' + s + '</option>'; }).join('') +
        '</select><textarea id="lf-rsn" class="adm-usr-textarea" placeholder="' + AW.esc(en ? 'Reason (does not delete Person or Company)...' : 'السبب (لا يحذف هوية الشخص أو الشركة)...') + '"></textarea>',
        '<button type="button" class="acc-btn acc-btn-secondary" id="lf-x">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
        '<button type="button" class="acc-btn acc-btn-primary" id="lf-ok">' + AW.esc(en ? 'Confirm' : 'تأكيد') + '</button>',
        function (dlg) {
          dlg.querySelector('#lf-x').addEventListener('click', SH.closeModal);
          dlg.querySelector('#lf-ok').addEventListener('click', function () {
            D.changeAccountStatus(acc.id, dlg.querySelector('#lf-st').value, dlg.querySelector('#lf-rsn').value.trim(), true).then(function (res) {
              if (!res || !res.ok) { AW.showToast((en ? 'Not changed: ' : 'لم تتغير الحالة: ') + userFailure(res && res.error, en)); return; }
              SH.closeModal();
              AW.showToast(en ? 'Lifecycle updated.' : 'تم تحديث حالة الحساب.');
              renderProfile();
            });
          });
        }
      );
    });

    var clBtn = document.getElementById('prf-close-btn');
    if (clBtn) clBtn.addEventListener('click', function () {
      SH.openModal(en ? 'Account Closure & Data Retention Check' : 'مراجعة الإغلاق والاحتفاظ بالسجلات',
        '<p class="sls-card-desc">' + AW.esc(en ? 'Mandatory pre-closure policy: financial, booking, and audit records are preserved. Closing a representative account never closes the Company.' : 'سياسة ما قبل الإغلاق: يتم حفظ السجلات المالية والحجوزات والتدقيق، ولا يؤدي إغلاق حساب الممثل إلى إغلاق الشركة.') + '</p>' +
        '<textarea id="cl-rsn" class="adm-usr-textarea" placeholder="' + AW.esc(en ? 'Mandatory closure reason...' : 'سبب الإغلاق الإلزامي...') + '"></textarea>',
        '<button type="button" class="acc-btn acc-btn-secondary" id="cl-x">' + AW.esc(en ? 'Cancel' : 'إلغاء') + '</button>' +
        '<button type="button" class="acc-btn acc-btn-primary" id="cl-ok">' + AW.esc(en ? 'Close Account (Preserve Records)' : 'إغلاق الحساب مع حفظ السجلات') + '</button>',
        function (dlg) {
          dlg.querySelector('#cl-x').addEventListener('click', SH.closeModal);
          dlg.querySelector('#cl-ok').addEventListener('click', function () {
            var rsn = dlg.querySelector('#cl-rsn').value.trim();
            if (!rsn) { AW.showToast(en ? 'Reason is required.' : 'سبب الإغلاق إلزامي.'); return; }
            D.changeAccountStatus(acc.id, 'closed', rsn, true).then(function (res) {
              if (!res || !res.ok) { AW.showToast((en ? 'Not closed: ' : 'لم يُغلق الحساب: ') + userFailure(res && res.error, en)); return; }
              SH.closeModal();
              AW.showToast(en ? 'Account closed with retention preserved.' : 'تم إغلاق الحساب مع حفظ السجلات.');
              renderProfile();
            });
          });
        }
      );
    });
  }

  function renderIdentity() {
    var root = document.getElementById('usr-page-root');
    var AW = window.AdminWorkspace, D = window.AdminUsersData, SH = window.AdminUsersShell;
    var en = AW.isEn(), st = D.getState();

    // The duplicate queue is computed from the people the database returned:
    // two identities sharing a phone number are a confirmed duplicate, two
    // sharing an email are a possible one. The prototype queue this replaced
    // listed invented pairs with a stored decision that no table holds, so the
    // merge buttons are gone; recording a decision needs a table of its own.
    function normPhone(v) { return String(v || '').replace(/[^0-9]/g, '').replace(/^20/, ''); }
    function normEmail(v) { return String(v || '').trim().toLowerCase(); }
    var people = (st.persons || []);
    var dups = [];
    var byPhone = {}, byEmail = {};
    people.forEach(function (p) {
      var ph = normPhone(p.phone);
      if (ph) { (byPhone[ph] = byPhone[ph] || []).push(p); }
      var em = normEmail(p.email);
      if (em) { (byEmail[em] = byEmail[em] || []).push(p); }
    });
    Object.keys(byPhone).forEach(function (ph) {
      if (byPhone[ph].length < 2) return;
      dups.push({ kind: 'confirmed', a: byPhone[ph][0], b: byPhone[ph][1], field: en ? ('phone ' + ph) : ('الهاتف ' + ph) });
    });
    Object.keys(byEmail).forEach(function (em) {
      if (byEmail[em].length < 2) return;
      dups.push({ kind: 'possible', a: byEmail[em][0], b: byEmail[em][1], field: en ? ('email ' + em) : ('البريد ' + em) });
    });

    root.innerHTML =
      renderHeader('إدارة الهويات وكشف الازدواجية', 'Identity Management & Duplicate Detection',
        'الازدواجية هنا محسوبة من بيانات الأشخاص المحفوظة: نفس رقم الهاتف أو نفس البريد. لا دمج تلقائي ولا قرار محفوظ.',
        'Duplicates are computed from the stored people: the same phone number or the same email. No automatic merging and no stored decision.') +
      '<section class="sls-card">' +
        '<h2 class="sls-card-title" style="margin-bottom:0.65rem;">' + AW.esc(en ? ('Duplicate Detection Queue (' + dups.length + ')') : ('طابور كشف الازدواجية (' + AW.formatNumber(dups.length) + ')')) + '</h2>' +
        '<p class="sls-card-desc" style="margin:0 0 0.6rem;">' + AW.esc(en ? 'Read from the people table: a shared phone is a confirmed duplicate, a shared email a possible one. Recording a merge decision needs its own table, so there are no action buttons here.' : 'مقروء من جدول الأشخاص: نفس الهاتف ازدواج مؤكد، ونفس البريد ازدواج محتمل. تسجيل قرار الدمج محتاج جدول خاص بيه، فمفيش أزرار إجراء هنا.') + '</p>' +
        (dups.length
          ? '<div class="adm-usr-2col">' + dups.map(function (d) {
              return '<div class="adm-usr-feed-item">' +
                '<div class="adm-usr-kpi-top"><strong>' + AW.esc((d.kind === 'confirmed' ? (en ? 'Confirmed match' : 'تطابق مؤكد') : (en ? 'Possible match' : 'تطابق محتمل'))) + '</strong>' +
                  '<span class="status-pill ' + (d.kind === 'confirmed' ? 'status-pill-amber' : 'status-pill-slate') + '">' + AW.esc(d.field) + '</span></div>' +
                '<p class="sls-card-desc" style="margin:0.35rem 0;">' + AW.esc((en ? (d.a.name_en || d.a.name_ar) : (d.a.name_ar || d.a.name_en)) + ' (' + (d.a.id || '') + ') — ' + (en ? (d.b.name_en || d.b.name_ar) : (d.b.name_ar || d.b.name_en)) + ' (' + (d.b.id || '') + ')') + '</p>' +
              '</div>';
            }).join('') + '</div>'
          : '<p class="sls-card-desc" style="margin:0;">' + AW.esc(en ? 'No two people share a phone number or an email.' : 'مفيش شخصين بيتشاركوا نفس رقم الهاتف أو نفس البريد.') + '</p>') +
      '</section>';
  }

  function dispatch() {
    if (route === 'admin-users-directory.html') renderDirectory();
    else if (route === 'admin-users-employees.html') renderEmployees();
    else if (route === 'admin-users-customers.html') renderCustomers();
    else if (route === 'admin-users-companies-reps.html') renderCompaniesReps();
    else if (route === 'admin-users-admins.html') renderAdmins();
    else if (route === 'admin-user-profile.html') renderProfile();
    else if (route === 'admin-users-identity.html') renderIdentity();
  }

  // Delegations come from permission_delegations. The revoke button is gone with
  // the prototype list: revoking needs a write route that does not exist yet.
  var liveDel = { loaded: false, loading: false, items: null };
  function loadDelegations(then) {
    if (liveDel.loading) return;
    liveDel.loading = true;
    window.AdminWorkspace.apiFetch('/api/admin/delegations', { method: 'GET' }).then(function (r) {
      liveDel.items = (r && r.success && Array.isArray(r.delegations)) ? r.delegations : [];
    }).catch(function () { liveDel.items = []; }).then(function () {
      liveDel.loaded = true;
      liveDel.loading = false;
      window.MiqatUsersDelegationsLive = liveDel.items !== null;
      if (typeof then === 'function') then();
    });
  }

  // Departments, read from the departments table. No column on users holds a
  // department yet, so the member count is the table's own count (zero today).
  var liveDepts = { loaded: false, loading: false, items: null };
  function loadDepartments(then) {
    if (liveDepts.loading) return;
    liveDepts.loading = true;
    window.AdminWorkspace.apiFetch('/api/admin/departments', { method: 'GET' }).then(function (r) {
      liveDepts.items = (r && r.success && Array.isArray(r.departments)) ? r.departments : [];
    }).catch(function () { liveDepts.items = []; }).then(function () {
      liveDepts.loaded = true;
      liveDepts.loading = false;
      window.MiqatUsersDepartmentsLive = liveDepts.items !== null;
      if (typeof then === 'function') then();
    });
  }

  window.AdminUsersShell.mountPage(route, dispatch);

  // The unified employee directory reads st.accounts, synced from /api/admin/users.
  if (window.MiqatCardSources) {
    ['دليل حسابات الموظفين الموحد', 'Unified Employee Accounts'].forEach(function (h) {
      window.MiqatCardSources.mark(h, { db: ['accounts'], prototype: [] });
    });
  }
})();
