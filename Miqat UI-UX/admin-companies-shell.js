/* ==========================================================================
   Miqat Admin Workspace — Companies & Programs Hybrid Navigation Shell
   ========================================================================== */
(function () {
  'use strict';

  var GROUPS = [
    {
      id: 'overview', ar: '١. النظرة العامة', en: '1. Overview',
      links: [{ href: 'admin-companies-dashboard.html', ar: 'لوحة القيادة والعمليات', en: 'Command Dashboard' }]
    },
    {
      id: 'companies', ar: '٢. إدارة الشركات', en: '2. Company Management',
      links: [
        { href: 'admin-companies-applications.html', ar: 'طلبات الانضمام والتأهيل', en: 'Applications & Qualification' },
        { href: 'admin-companies-portfolio.html', ar: 'دليل الشركات والمقارنة', en: 'Company Portfolio' },
        { href: 'admin-company-profile.html', ar: 'الملف الشامل للشركة', en: 'Company Comprehensive Profile' },
        { href: 'admin-companies-branches-docs.html', ar: 'الفروع وجهات الاتصال والمستندات', en: 'Branches, Contacts & Docs' }
      ]
    },
    {
      id: 'contracts', ar: '٣. العقود والاتفاقيات المالية', en: '3. Contracts & Agreements',
      links: [{ href: 'admin-companies-contracts.html', ar: 'سجل العقود والاتفاقيات المالية', en: 'Contracts & Financial Agreements' }]
    },
    {
      id: 'programs', ar: '٤. البرامج والرحلات', en: '4. Programs & Trips',
      links: [{ href: 'admin-companies-programs.html', ar: 'مكتبة البرامج وسجل الرحلات', en: 'Programs Library & Trips' }]
    },
    {
      id: 'governance', ar: '٥-٧. الأداء والمخاطر والحوكمة والتقارير', en: '5-7. Performance, Risk, Cases & Governance',
      links: [{ href: 'admin-companies-governance.html', ar: 'الأداء والمخاطر والحالات والتدقيق والتقارير', en: 'Performance, Risk, Cases, Audit & Reports' }]
    }
  ];

  var navExpanded = true;

  function renderHybridNav(activeHref) {
    var host = document.getElementById('adm-cmp-hybrid-nav');
    if (!host || !window.AdminWorkspace) return;
    var AW = window.AdminWorkspace;
    var en = AW.isEn();

    var activeGroup = GROUPS[0];
    GROUPS.forEach(function (g) {
      if (g.links.some(function (l) { return l.href === activeHref; })) activeGroup = g;
    });

    host.innerHTML =
      '<div class="adm-acc-row-actions" style="justify-content:space-between;">' +
        '<div class="adm-cmp-group-bar">' +
          GROUPS.map(function (g) {
            var act = g.id === activeGroup.id ? ' is-active' : '';
            return '<a href="' + g.links[0].href + '" class="adm-cmp-group-btn' + act + '">' + AW.esc(en ? g.en : g.ar) + '</a>';
          }).join('') +
        '</div>' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="adm-cmp-nav-toggle">' +
          (navExpanded ? (en ? 'Collapse Sub-links' : 'طي الروابط الفرعية') : (en ? 'Expand Sub-links' : 'توسيع الروابط الفرعية')) +
        '</button>' +
      '</div>' +
      '<div class="adm-cmp-sublinks' + (navExpanded ? '' : ' is-collapsed') + '">' +
        activeGroup.links.map(function (l) {
          var cur = l.href === activeHref;
          return '<a href="' + l.href + '" class="adm-sec-link' + (cur ? ' is-active' : '') + '"' + (cur ? ' aria-current="page"' : '') + '>' + AW.esc(en ? l.en : l.ar) + '</a>';
        }).join('') +
      '</div>';

    var btn = document.getElementById('adm-cmp-nav-toggle');
    if (btn) btn.addEventListener('click', function () { navExpanded = !navExpanded; renderHybridNav(activeHref); });
  }

  function statusPill(status, en) {
    var map = {
      active: { ar: 'نشطة', en: 'Active', cls: 'status-pill-navy' },
      approved: { ar: 'معتمد', en: 'Approved', cls: 'status-pill-navy' },
      valid: { ar: 'ساري', en: 'Valid', cls: 'status-pill-navy' },
      low: { ar: 'منخفض', en: 'Low', cls: 'status-pill-navy' },
      upcoming: { ar: 'قادمة', en: 'Upcoming', cls: 'status-pill-blue' },
      pending_decision: { ar: 'بانتظار القرار', en: 'Pending Decision', cls: 'status-pill-blue' },
      pending_approval: { ar: 'بانتظار الاعتماد', en: 'Pending Approval', cls: 'status-pill-blue' },
      waiting_docs: { ar: 'بانتظار المستندات', en: 'Waiting Docs', cls: 'status-pill-amber' },
      near_renewal: { ar: 'قريب التجديد', en: 'Near Renewal', cls: 'status-pill-amber' },
      expiring_soon: { ar: 'قارب الانتهاء', en: 'Expiring Soon', cls: 'status-pill-amber' },
      expired: { ar: 'منتهي', en: 'Expired', cls: 'status-pill-amber' },
      suspended: { ar: 'موقوفة', en: 'Suspended', cls: 'status-pill-amber' },
      restricted: { ar: 'مقيد', en: 'Restricted', cls: 'status-pill-amber' },
      full: { ar: 'مكتملة السعة', en: 'Full', cls: 'status-pill-amber' },
      high: { ar: 'عالي', en: 'High', cls: 'status-pill-amber' },
      medium: { ar: 'متوسط', en: 'Medium', cls: 'status-pill-blue' },
      open: { ar: 'مفتوحة', en: 'Open', cls: 'status-pill-amber' },
      monitoring: { ar: 'قيد المراقبة', en: 'Monitoring', cls: 'status-pill-blue' },
      in_review: { ar: 'قيد المراجعة', en: 'In Review', cls: 'status-pill-blue' },
      rejected: { ar: 'مرفوض', en: 'Rejected', cls: 'status-pill-slate' },
      submitted: { ar: 'مُقدَّم', en: 'Submitted', cls: 'status-pill-blue' },
      pending: { ar: 'بانتظار المراجعة', en: 'Pending', cls: 'status-pill-blue' },
      pending_review: { ar: 'بانتظار المراجعة', en: 'Pending review', cls: 'status-pill-blue' },
      draft: { ar: 'مسودة', en: 'Draft', cls: 'status-pill-slate' },
      terminated: { ar: 'منتهية', en: 'Terminated', cls: 'status-pill-slate' },
      inactive: { ar: 'غير نشطة', en: 'Inactive', cls: 'status-pill-slate' },
      resolved: { ar: 'محلولة', en: 'Resolved', cls: 'status-pill-navy' },
      written_off: { ar: 'مشطوبة', en: 'Written off', cls: 'status-pill-slate' }
    };
    // A status the map does not know is humanised, never printed as a stored key.
    var m = map[status] || {
      ar: String(status || '').replace(/[_-]+/g, ' ') || '—',
      en: String(status || '').replace(/[_-]+/g, ' ') || '—',
      cls: 'status-pill-slate'
    };
    return '<span class="status-pill ' + m.cls + '">' + window.AdminWorkspace.esc(en ? m.en : m.ar) + '</span>';
  }

  function openDrawer(title, bodyHtml) {
    var bd = document.getElementById('adm-cmp-drawer-bd');
    var dr = document.getElementById('adm-cmp-drawer');
    var tt = document.getElementById('adm-cmp-drawer-title');
    var bb = document.getElementById('adm-cmp-drawer-body');
    if (!bd || !dr || !tt || !bb) return;
    tt.textContent = title;
    bb.innerHTML = bodyHtml;
    bd.classList.add('is-open');
    dr.classList.add('is-open');
  }

  function closeDrawer() {
    var bd = document.getElementById('adm-cmp-drawer-bd');
    var dr = document.getElementById('adm-cmp-drawer');
    if (bd) bd.classList.remove('is-open');
    if (dr) dr.classList.remove('is-open');
  }

  // The live-only gate. Nothing on a companies page may be painted until the
  // overview has answered: the pages used to draw their prototype state at once
  // and keep it when the read failed. Returns true when it painted the
  // unmeasured state, so the caller stops there.
  function gate(root, en) {
    var live = window.ADMIN_COMPANIES_LIVE || 'unknown';
    if (live === 'ok') return false;
    if (root) {
      root.innerHTML =
        '<section class="sls-card"><p class="acc-page-subtitle" style="margin:0;">' +
          escapeText(live === 'failed'
            ? (en ? 'The data could not be read from the database. No figure is shown in its place.'
                  : 'تعذّرت قراءة البيانات من قاعدة البيانات. لا يُعرض أي رقم بدلاً منها.')
            : (en ? 'Reading the data…' : 'جارٍ قراءة البيانات…')) +
        '</p></section>';
    }
    return true;
  }

  function escapeText(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  window.AdminCompaniesShell = {
    GROUPS: GROUPS,
    gate: gate,
    renderHybridNav: renderHybridNav,
    statusPill: statusPill,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer
  };
})();
