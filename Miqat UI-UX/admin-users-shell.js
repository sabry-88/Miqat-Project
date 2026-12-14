/* ==========================================================================
   Miqat Admin Workspace — Page 5: All Users Shared Hybrid Shell & UI Primitives
   Reuses AdminWorkspace; never duplicates global Navbar, Sidebar, Theme, or Auth.
   ========================================================================== */
(function () {
  'use strict';

  var GROUPS = [
    {
      id: 'overview', ar: '١. القيادة والدليل', en: '1. Dashboard & Directory',
      links: [
        { href: 'admin-users-dashboard.html', ar: 'لوحة جميع المستخدمين', en: 'All Users Dashboard' },
        { href: 'admin-users-directory.html', ar: 'الدليل الموحد للمستخدمين', en: 'Unified Users Directory' }
      ]
    },
    {
      id: 'categories', ar: '٢. مساحات الفئات', en: '2. Category Workspaces',
      links: [
        { href: 'admin-users-employees.html', ar: 'مساحة الموظفين', en: 'Employees Workspace' },
        { href: 'admin-users-customers.html', ar: 'مساحة العملاء', en: 'Customers Workspace' },
        { href: 'admin-users-companies-reps.html', ar: 'الشركات والممثلون', en: 'Companies & Reps' },
        { href: 'admin-users-admins.html', ar: 'حسابات الإدارة', en: 'Admin Accounts' }
      ]
    },
    {
      id: 'identity', ar: '٣. الهوية والصلاحيات', en: '3. Identity & Permissions',
      links: [
        { href: 'admin-user-profile.html', ar: 'الملف الشامل والهوية', en: 'Identity & Account Profile' },
        { href: 'admin-users-identity.html', ar: 'إدارة الهويات والازدواجية', en: 'Identity & Duplicate Mgmt' },
        { href: 'admin-users-roles.html', ar: 'الأدوار والصلاحيات', en: 'Roles & Permissions Center' }
      ]
    },
    {
      id: 'security', ar: '٤. الأمن والحوكمة', en: '4. Security & Governance',
      links: [
        { href: 'admin-users-security.html', ar: 'الأمن والجلسات', en: 'Security & Sessions' },
        { href: 'admin-users-audit.html', ar: 'النشاط والتدقيق', en: 'Activity & Audit Center' }
      ]
    },
    {
      id: 'ops', ar: '٥. الطلبات والتقارير والمهام', en: '5. Requests, Reports & Tasks',
      links: [
        { href: 'admin-users-requests.html', ar: 'الطلبات والاعتمادات', en: 'Requests & Approvals' },
        { href: 'admin-users-reports.html', ar: 'التقارير والتحليلات', en: 'Reports & Analytics' },
        { href: 'admin-users-import-tasks.html', ar: 'الاستيراد الجماعي والمهام', en: 'Bulk Import & Tasks' }
      ]
    }
  ];

  var navExpanded = true;

  function renderHybridNav(activeHref) {
    var host = document.getElementById('adm-usr-hybrid-nav');
    if (!host || !window.AdminWorkspace) return;
    var AW = window.AdminWorkspace;
    var en = AW.isEn();

    var activeGroup = GROUPS[0];
    var activeLink = GROUPS[0].links[0];
    GROUPS.forEach(function (g) {
      g.links.forEach(function (l) {
        if (l.href === activeHref) { activeGroup = g; activeLink = l; }
      });
    });
    if (activeHref === 'admin-create-account.html') {
      activeLink = { href: 'admin-create-account.html', ar: 'إنشاء حساب جديد', en: 'Create New Account' };
    }

    host.innerHTML =
      '<nav class="adm-usr-breadcrumbs" aria-label="Breadcrumb">' +
        '<a href="admin-control-center.html">' + AW.esc(en ? 'Control Center' : 'مركز التحكم') + '</a>' +
        '<span aria-hidden="true">/</span>' +
        '<a href="admin-users-dashboard.html">' + AW.esc(en ? 'All Users' : 'جميع المستخدمين') + '</a>' +
        '<span aria-hidden="true">/</span>' +
        '<span>' + AW.esc(en ? activeLink.en : activeLink.ar) + '</span>' +
      '</nav>' +
      '<div class="adm-acc-row-actions" style="justify-content:space-between;">' +
        '<div class="adm-usr-group-bar">' +
          GROUPS.map(function (g) {
            var act = g.id === activeGroup.id ? ' is-active' : '';
            return '<a href="' + g.links[0].href + '" class="adm-usr-group-btn' + act + '">' + AW.esc(en ? g.en : g.ar) + '</a>';
          }).join('') +
        '</div>' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="adm-usr-nav-toggle">' +
          (navExpanded ? (en ? 'Collapse Sub-links' : 'طي الروابط الفرعية') : (en ? 'Expand Sub-links' : 'توسيع الروابط الفرعية')) +
        '</button>' +
      '</div>' +
      '<div class="adm-usr-sublinks' + (navExpanded ? '' : ' is-collapsed') + '">' +
        activeGroup.links.map(function (l) {
          var cur = l.href === activeHref;
          return '<a href="' + l.href + '" class="adm-sec-link' + (cur ? ' is-active' : '') + '"' + (cur ? ' aria-current="page"' : '') + '>' + AW.esc(en ? l.en : l.ar) + '</a>';
        }).join('') +
      '</div>';

    var btn = document.getElementById('adm-usr-nav-toggle');
    if (btn) btn.addEventListener('click', function () { navExpanded = !navExpanded; renderHybridNav(activeHref); });
  }

  function statusPill(status, en) {
    var map = {
      active: { ar: 'نشط', en: 'Active', cls: 'status-pill-navy' },
      approved: { ar: 'معتمد', en: 'Approved', cls: 'status-pill-navy' },
      completed: { ar: 'مكتمل', en: 'Completed', cls: 'status-pill-navy' },
      low: { ar: 'منخفض', en: 'Low', cls: 'status-pill-navy' },
      pending: { ar: 'قيد الانتظار', en: 'Pending', cls: 'status-pill-blue' },
      pending_activation: { ar: 'بانتظار التفعيل', en: 'Pending Activation', cls: 'status-pill-blue' },
      in_review: { ar: 'قيد المراجعة', en: 'In Review', cls: 'status-pill-blue' },
      no_login: { ar: 'بدون حساب دخول', en: 'No Login Account', cls: 'status-pill-slate' },
      suspended: { ar: 'موقوف مؤقتاً', en: 'Suspended', cls: 'status-pill-amber' },
      restricted: { ar: 'مقيد', en: 'Restricted', cls: 'status-pill-amber' },
      locked: { ar: 'مقفل أمنياً', en: 'Locked', cls: 'status-pill-amber' },
      expiring: { ar: 'قارب الانتهاء', en: 'Expiring', cls: 'status-pill-amber' },
      high: { ar: 'عالي', en: 'High', cls: 'status-pill-amber' },
      deactivated: { ar: 'معطل', en: 'Deactivated', cls: 'status-pill-slate' },
      closed: { ar: 'مغلق', en: 'Closed', cls: 'status-pill-slate' },
      rejected: { ar: 'مرفوض', en: 'Rejected', cls: 'status-pill-slate' },
      revoked: { ar: 'مسحوب', en: 'Revoked', cls: 'status-pill-slate' }
    };
    // The waiting states are the ones this card meets most: a request is 'open'
    // until somebody decides it, a case runs through in_progress, escalated and
    // resolved, a task is open until it is completed. An unknown key is never
    // printed raw: it is humanised, and the Arabic side says it is unknown
    // rather than showing an English key on an Arabic page.
    var extra = {
      open: { ar: 'مفتوح', en: 'Open', cls: 'status-pill-blue' },
      in_progress: { ar: 'قيد التنفيذ', en: 'In Progress', cls: 'status-pill-blue' },
      escalated: { ar: 'مُصعَّد', en: 'Escalated', cls: 'status-pill-amber' },
      resolved: { ar: 'تم حله', en: 'Resolved', cls: 'status-pill-navy' },
      new_lead: { ar: 'عميل محتمل جديد', en: 'New Lead', cls: 'status-pill-blue' },
      assigned: { ar: 'مُسند', en: 'Assigned', cls: 'status-pill-blue' },
      waiting: { ar: 'بالانتظار', en: 'Waiting', cls: 'status-pill-blue' },
      expired: { ar: 'منتهي', en: 'Expired', cls: 'status-pill-slate' },
      paid: { ar: 'مدفوع', en: 'Paid', cls: 'status-pill-navy' },
      draft: { ar: 'مسودة', en: 'Draft', cls: 'status-pill-slate' },
      archived: { ar: 'مؤرشف', en: 'Archived', cls: 'status-pill-slate' },
      inactive: { ar: 'غير نشط', en: 'Inactive', cls: 'status-pill-slate' },
      failed: { ar: 'فاشل', en: 'Failed', cls: 'status-pill-amber' },
      unread: { ar: 'غير مقروء', en: 'Unread', cls: 'status-pill-blue' },
      read: { ar: 'مقروء', en: 'Read', cls: 'status-pill-slate' },
      success: { ar: 'ناجح', en: 'Success', cls: 'status-pill-navy' },
      disabled: { ar: 'معطّل', en: 'Disabled', cls: 'status-pill-slate' },
      blocked: { ar: 'محظور', en: 'Blocked', cls: 'status-pill-amber' },
      validated: { ar: 'مُتحقَّق منها', en: 'Validated', cls: 'status-pill-blue' },
      committed: { ar: 'منفَّذة', en: 'Committed', cls: 'status-pill-navy' },
      sent: { ar: 'مُرسلة', en: 'Sent', cls: 'status-pill-blue' },
      accepted: { ar: 'مقبولة', en: 'Accepted', cls: 'status-pill-navy' }
    };
    Object.keys(extra).forEach(function (k) { if (!map[k]) map[k] = extra[k]; });
    function humanise(key) {
      var words = String(key || '').replace(/[_-]+/g, ' ').trim();
      return words ? words.charAt(0).toUpperCase() + words.slice(1) : '—';
    }
    var m = map[status];
    if (!m) {
      m = { ar: 'حالة غير معروفة', en: humanise(status), cls: 'status-pill-slate' };
    }
    return '<span class="status-pill ' + m.cls + '"' + (map[status] ? '' : ' title="' + window.AdminWorkspace.esc(humanise(status)) + '"') + '>' +
      window.AdminWorkspace.esc(en ? m.en : m.ar) + '</span>';
  }

  function renderSearchBox(id, value, placeholder, clearId) {
    var AW = window.AdminWorkspace;
    return '<div class="adm-usr-search-wrap">' +
      '<span class="adm-usr-search-icon" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg></span>' +
      '<input type="search" id="' + AW.esc(id) + '" class="adm-usr-search-input" value="' + AW.esc(value || '') + '" placeholder="' + AW.esc(placeholder) + '" aria-label="' + AW.esc(placeholder) + '">' +
      (value ? '<button type="button" class="adm-usr-search-clear" id="' + AW.esc(clearId || (id + '-clear')) + '" aria-label="Clear">&#10005;</button>' : '') +
    '</div>';
  }

  function ensureModal() {
    var dlg = document.getElementById('adm-usr-modal');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'adm-usr-modal';
    dlg.className = 'adm-usr-dialog';
    dlg.setAttribute('aria-labelledby', 'adm-usr-modal-title');
    dlg.innerHTML =
      '<div class="adm-usr-dialog-head">' +
        '<h1 id="adm-usr-modal-title" class="sls-card-title">--</h1>' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="adm-usr-modal-x">&#10005;</button>' +
      '</div>' +
      '<div class="adm-usr-dialog-body" id="adm-usr-modal-body"></div>' +
      '<div class="adm-usr-dialog-foot" id="adm-usr-modal-foot"></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('close', function () { dlg.returnValue = ''; });
    dlg.querySelector('#adm-usr-modal-x').addEventListener('click', function () { dlg.close('cancel'); });
    return dlg;
  }

  function openModal(title, bodyHtml, footHtml, onMount) {
    var dlg = ensureModal();
    dlg.querySelector('#adm-usr-modal-title').textContent = title;
    dlg.querySelector('#adm-usr-modal-body').innerHTML = bodyHtml;
    dlg.querySelector('#adm-usr-modal-foot').innerHTML = footHtml || '';
    if (typeof onMount === 'function') onMount(dlg);
    if (!dlg.open) dlg.showModal();
  }

  function closeModal() {
    var dlg = document.getElementById('adm-usr-modal');
    if (dlg && dlg.open) dlg.close('close');
  }

  function openDrawer(title, bodyHtml) {
    var bd = document.getElementById('adm-usr-drawer-bd');
    var dr = document.getElementById('adm-usr-drawer');
    var tt = document.getElementById('adm-usr-drawer-title');
    var bb = document.getElementById('adm-usr-drawer-body');
    if (!bd || !dr || !tt || !bb) return;
    tt.textContent = title;
    bb.innerHTML = bodyHtml;
    bd.classList.add('is-open');
    dr.classList.add('is-open');
  }

  function closeDrawer() {
    var bd = document.getElementById('adm-usr-drawer-bd');
    var dr = document.getElementById('adm-usr-drawer');
    if (bd) bd.classList.remove('is-open');
    if (dr) dr.classList.remove('is-open');
  }

  function downloadCsv(filename, rows) {
    var csv = rows.map(function (r) {
      return r.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\r\n');
    var blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  }

  function mountPage(routeHref, renderFn) {
    document.addEventListener('DOMContentLoaded', async function () {
      var AW = window.AdminWorkspace;
      if (!AW) return;
      try { await AW.init({ pageTitleAr: 'جميع المستخدمين | مركز تحكم ميقات', pageTitleEn: 'All Users | Miqat Admin' }); } catch (_) {}
      if (window.AdminUsersData && typeof window.AdminUsersData.syncFromBackend === 'function') {
        try { await window.AdminUsersData.syncFromBackend(); } catch (_) {}
      }
      var bd = document.getElementById('adm-usr-drawer-bd');
      var cl = document.getElementById('adm-usr-drawer-close');
      if (bd) bd.addEventListener('click', closeDrawer);
      if (cl) cl.addEventListener('click', closeDrawer);
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });

      // One gate for every page in this module: the people and permission
      // screens read from the database or say they could not. A page never
      // paints prototype rows in the place of a read that did not answer.
      function draw() {
        renderHybridNav(routeHref);
        var live = window.ADMIN_USERS_LIVE || 'unknown';
        if (live !== 'ok') {
          var root = document.getElementById('usr-page-root');
          if (root) {
            var en = window.AdminWorkspace.isEn();
            root.innerHTML = '<section class="sls-card"><p class="acc-page-subtitle" style="margin:0;">' +
              (live === 'failed'
                ? (en ? 'The data could not be read from the database. No figure is shown in its place.'
                      : 'تعذّرت قراءة البيانات من قاعدة البيانات. لا يُعرض أي رقم بدلاً منها.')
                : (en ? 'Reading the data…' : 'جارٍ قراءة البيانات…')) +
            '</p></section>';
          }
          return;
        }
        if (typeof renderFn === 'function') renderFn();
      }
      AW.onRefresh(draw);
      draw();
    });
  }

  // The tier is 'super_admin' and nothing else. This used to answer true for any
  // administrator, so every admin was offered the Super Admin's controls and was
  // refused on press.
  function isSuperAdmin() {
    var AW = window.AdminWorkspace;
    var u = AW && AW.getUser ? AW.getUser() : null;
    if (!u) return true;
    return u.id === 'ADM-1' || u.sub_type === 'super_admin' || u.is_super_admin === true || u.role === 'super_admin';
  }

  window.AdminUsersShell = {
    GROUPS: GROUPS,
    isSuperAdmin: isSuperAdmin,
    renderHybridNav: renderHybridNav,
    statusPill: statusPill,
    renderSearchBox: renderSearchBox,
    openModal: openModal,
    closeModal: closeModal,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
    downloadCsv: downloadCsv,
    mountPage: mountPage
  };
})();
