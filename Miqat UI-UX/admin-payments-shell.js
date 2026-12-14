/* ==========================================================================
   Miqat Admin Workspace — Page 7: Payment Records & Backup Shared Hybrid Shell
   Reuses AdminWorkspace; preserves shared Admin Navbar, Sidebar & Theme/Lang.
   ========================================================================== */
(function () {
  'use strict';

  var GROUPS = [
    {
      id: 'overview', ar: '١. القيادة والدفتر المالي', en: '1. Dashboard & Ledger',
      links: [
        { href: 'admin-transactions.html', ar: 'لوحة المدفوعات والتحليلات', en: 'Financial Analytics Dashboard' },
        { href: 'admin-payments-ledger.html', ar: 'الدفتر المالي المركزي', en: 'Central Financial Ledger' },
        { href: 'admin-payments-compare.html', ar: 'مقارنة الفترات', en: 'Period Comparison' }
      ]
    },
    {
      id: 'entities', ar: '٢. الشركات والعمولات والمكافآت', en: '2. Companies, Commissions & Bonuses',
      links: [
        { href: 'admin-payments-companies.html', ar: 'السجلات المالية للشركات', en: 'Company Financial Records' },
        { href: 'admin-payments-commissions.html', ar: 'عمولات المبيعات', en: 'Sales Commissions' },
        { href: 'admin-payments-bonuses.html', ar: 'مكافآت الموظفين', en: 'Employee Bonuses' }
      ]
    },
    {
      id: 'control', ar: '٣. المطابقة والنزاعات والتقارير', en: '3. Reconciliation, Disputes & Reports',
      links: [
        { href: 'admin-payments-reconciliation.html', ar: 'المطابقة والنزاعات', en: 'Reconciliation & Disputes' },
        { href: 'admin-payments-reports.html', ar: 'مركز التقارير', en: 'Reports Center' }
      ]
    },
    {
      id: 'backup', ar: '٤. النسخ الاحتياطي والتنبيهات', en: '4. Backup & Alerts',
      links: [
        { href: 'admin-payments-backup.html', ar: 'النسخ الاحتياطي والأرشيف', en: 'Backup & Archive' },
        { href: 'admin-payments-alerts.html', ar: 'التنبيهات والإشعارات', en: 'Alerts & Notifications' }
      ]
    }
  ];

  var EXTRA_TITLES = {
    'admin-payments-company-profile.html': { ar: 'الملف المالي للشركة', en: 'Company Financial Profile' },
    'admin-payments-employee-profile.html': { ar: 'الملف المالي للموظف', en: 'Employee Financial Profile' },
    'admin-payments-transaction.html': { ar: 'تفاصيل المعاملة والسند', en: 'Transaction Details' }
  };

  var navExpanded = true;

  function isSuperAdmin() {
    var AW = window.AdminWorkspace;
    var u = AW && AW.getUser ? AW.getUser() : null;
    if (!u) return true;
    return u.id === 'ADM-1' || u.sub_type === 'super_admin' || u.is_super_admin === true || u.role === 'admin' || u.role === 'super_admin';
  }

  function renderHybridNav(activeHref) {
    var host = document.getElementById('adm-pay-hybrid-nav');
    if (!host || !window.AdminWorkspace) return;
    var AW = window.AdminWorkspace, en = AW.isEn();

    var activeGroup = GROUPS[0];
    var activeLink = EXTRA_TITLES[activeHref] || GROUPS[0].links[0];
    GROUPS.forEach(function (g) {
      g.links.forEach(function (l) {
        if (l.href === activeHref) { activeGroup = g; activeLink = l; }
      });
    });

    host.innerHTML =
      '<nav class="adm-usr-breadcrumbs" aria-label="Breadcrumb">' +
        '<a href="admin-control-center.html">' + AW.esc(en ? 'Control Center' : 'مركز التحكم') + '</a>' +
        '<span aria-hidden="true">/</span>' +
        '<a href="admin-transactions.html">' + AW.esc(en ? 'Payment Records & Backup' : 'سجلات الدفع والنسخ الاحتياطي') + '</a>' +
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
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="adm-pay-nav-toggle">' +
          (navExpanded ? (en ? 'Collapse Sub-links' : 'طي الروابط الفرعية') : (en ? 'Expand Sub-links' : 'توسيع الروابط الفرعية')) +
        '</button>' +
      '</div>' +
      '<div class="adm-usr-sublinks' + (navExpanded ? '' : ' is-collapsed') + '">' +
        activeGroup.links.map(function (l) {
          var cur = l.href === activeHref;
          return '<a href="' + l.href + '" class="adm-sec-link' + (cur ? ' is-active' : '') + '"' + (cur ? ' aria-current="page"' : '') + '>' + AW.esc(en ? l.en : l.ar) + '</a>';
        }).join('') +
      '</div>';

    var btn = document.getElementById('adm-pay-nav-toggle');
    if (btn) btn.addEventListener('click', function () { navExpanded = !navExpanded; renderHybridNav(activeHref); });
  }

  function formatMoney(amount, en, currency) {
    var AW = window.AdminWorkspace;
    var cur = currency || 'EGP';
    var curAr = cur === 'SAR' ? 'ر.س' : (cur === 'USD' ? 'دولار' : 'ج.م');
    return AW.formatNumber(Math.round(Number(amount || 0))) + ' ' + (en ? cur : curAr);
  }

  function statusPill(status, en) {
    var map = {
      verified: { ar: 'موثق ومطابق', en: 'Verified', cls: 'status-pill-navy' },
      paid: { ar: 'مدفوع / مصروف', en: 'Paid', cls: 'status-pill-navy' },
      approved: { ar: 'معتمد', en: 'Approved', cls: 'status-pill-navy' },
      completed: { ar: 'مكتمل', en: 'Completed', cls: 'status-pill-navy' },
      success: { ar: 'ناجح', en: 'Success', cls: 'status-pill-navy' },
      payout_eligible: { ar: 'مستحق للصرف', en: 'Payout-Eligible', cls: 'status-pill-navy' },
      resolved: { ar: 'محلول', en: 'Resolved', cls: 'status-pill-navy' },
      pending: { ar: 'قيد المراجعة', en: 'Pending', cls: 'status-pill-blue' },
      partial: { ar: 'مدفوع جزئياً', en: 'Partially Paid', cls: 'status-pill-blue' },
      earned: { ar: 'مكتسب', en: 'Earned', cls: 'status-pill-blue' },
      unverified: { ar: 'غير موثق', en: 'Unverified', cls: 'status-pill-amber' },
      overdue: { ar: 'متأخر', en: 'Overdue', cls: 'status-pill-amber' },
      due: { ar: 'مستحق', en: 'Due', cls: 'status-pill-blue' },
      partially_paid: { ar: 'مدفوع جزئياً', en: 'Partially paid', cls: 'status-pill-blue' },
      paid: { ar: 'مدفوع', en: 'Paid', cls: 'status-pill-navy' },
      not_eligible: { ar: 'غير مستحق للصرف بعد', en: 'Not Yet Eligible', cls: 'status-pill-amber' },
      discrepancy: { ar: 'فرق مطابقة', en: 'Discrepancy', cls: 'status-pill-amber' },
      open: { ar: 'مفتوح', en: 'Open', cls: 'status-pill-amber' },
      failed: { ar: 'فشل', en: 'Failed', cls: 'status-pill-amber' },
      high: { ar: 'عالي', en: 'High', cls: 'status-pill-amber' },
      medium: { ar: 'متوسط', en: 'Medium', cls: 'status-pill-blue' },
      low: { ar: 'منخفض', en: 'Low', cls: 'status-pill-navy' },
      rejected: { ar: 'مرفوض', en: 'Rejected', cls: 'status-pill-slate' },
      active: { ar: 'نشطة', en: 'Active', cls: 'status-pill-navy' },
      inactive: { ar: 'غير نشطة', en: 'Inactive', cls: 'status-pill-slate' },
      suspended: { ar: 'موقوفة', en: 'Suspended', cls: 'status-pill-amber' },
      correction: { ar: 'قيد تصحيحي', en: 'Correction', cls: 'status-pill-blue' }
    };
    var m = map[status] || { ar: status, en: status, cls: 'status-pill-slate' };
    return '<span class="status-pill ' + m.cls + '">' + window.AdminWorkspace.esc(en ? m.en : m.ar) + '</span>';
  }

  function renderSearchBox(id, value, placeholder) {
    var AW = window.AdminWorkspace;
    return '<div class="adm-usr-search-wrap">' +
      '<span class="adm-usr-search-icon" aria-hidden="true"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg></span>' +
      '<input type="search" id="' + AW.esc(id) + '" class="adm-usr-search-input" value="' + AW.esc(value || '') + '" placeholder="' + AW.esc(placeholder) + '" aria-label="' + AW.esc(placeholder) + '">' +
      (value ? '<button type="button" class="adm-usr-search-clear" id="' + AW.esc(id + '-clear') + '" aria-label="Clear">&#10005;</button>' : '') +
    '</div>';
  }

  function ensureModal() {
    var dlg = document.getElementById('adm-pay-modal');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'adm-pay-modal';
    dlg.className = 'adm-usr-dialog';
    dlg.setAttribute('aria-labelledby', 'adm-pay-modal-title');
    dlg.innerHTML =
      '<div class="adm-usr-dialog-head">' +
        '<h1 id="adm-pay-modal-title" class="sls-card-title">--</h1>' +
        '<button type="button" class="acc-btn acc-btn-secondary acc-btn-sm" id="adm-pay-modal-x">&#10005;</button>' +
      '</div>' +
      '<div class="adm-usr-dialog-body" id="adm-pay-modal-body"></div>' +
      '<div class="adm-usr-dialog-foot" id="adm-pay-modal-foot"></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('close', function () { dlg.returnValue = ''; });
    dlg.querySelector('#adm-pay-modal-x').addEventListener('click', function () { dlg.close('cancel'); });
    return dlg;
  }

  function openModal(title, bodyHtml, footHtml, onMount) {
    var dlg = ensureModal();
    dlg.querySelector('#adm-pay-modal-title').textContent = title;
    dlg.querySelector('#adm-pay-modal-body').innerHTML = bodyHtml;
    dlg.querySelector('#adm-pay-modal-foot').innerHTML = footHtml || '';
    if (typeof onMount === 'function') onMount(dlg);
    if (!dlg.open) dlg.showModal();
  }

  function closeModal() {
    var dlg = document.getElementById('adm-pay-modal');
    if (dlg && dlg.open) dlg.close('close');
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
      try { await AW.init({ pageTitleAr: 'سجلات الدفع والنسخ الاحتياطي | مركز تحكم ميقات', pageTitleEn: 'Payment Records & Backup | Miqat Admin' }); } catch (_) {}
      function draw() {
        renderHybridNav(routeHref);
        if (typeof renderFn === 'function') renderFn();
      }
      AW.onRefresh(draw);
      draw();
    });
  }

  window.AdminPaymentsShell = {
    GROUPS: GROUPS,
    isSuperAdmin: isSuperAdmin,
    renderHybridNav: renderHybridNav,
    formatMoney: formatMoney,
    statusPill: statusPill,
    renderSearchBox: renderSearchBox,
    openModal: openModal,
    closeModal: closeModal,
    downloadCsv: downloadCsv,
    mountPage: mountPage
  };
})();
